<script>
	import { onMount, tick, untrack } from 'svelte';
	import { slide } from 'svelte/transition';
	import Plus from '@lucide/svelte/icons/plus';
	import Eye from '@lucide/svelte/icons/eye';
	import Wrench from '@lucide/svelte/icons/wrench';
	import X from '@lucide/svelte/icons/x';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import Send from '@lucide/svelte/icons/send';
	import { requireUser } from '$lib/auth-guard';
	import RemarksField from '$lib/components/she/RemarksField.svelte';
	import DraftNote from '$lib/components/she/DraftNote.svelte';
	import { createDraft } from '$lib/she/form-draft.svelte.js';
	import PhotoPicker from '$lib/components/she/PhotoPicker.svelte';
	import UaucAssist from '$lib/components/she/UaucAssist.svelte';
	import PhotoThumb from '$lib/components/she/PhotoThumb.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import { countUp } from '$lib/actions/countUp';
	import { visibleRecords, loadModule, loadState, loadErrors, filterBySite, createRecord, updateRecord, deleteRecord, uploadImages, remarksPatch } from '$lib/she/data';
	import { selectedSite, selectedArea, areaOptions, sheProfile, canManage, ALL_SITES, ALL_AREAS } from '$lib/she/context';
	import { UAUC_CATEGORIES, UAUC_SHE, UAUC_CLASSIFICATIONS, UAUC_OTHER, UAUC_SEVERITIES, UAUC_SEVERITY_HINTS } from '$lib/she/constants';
	import { mytToday } from '$lib/she/deadlines';
	import { formatDMY } from '$lib/she/dates';
	import DateInput from '$lib/components/she/DateInput.svelte';
	import TableFilter from '$lib/components/she/TableFilter.svelte';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';
	import { matchesSearch, inDateRange } from '$lib/she/table-filter';
	import { toast } from '$lib/stores/toast';
	import { validation } from '$lib/validation';

	onMount(async () => {
		if (!(await requireUser())) return;
		loadModule('uauc');
	});

	const scoped = $derived(filterBySite($visibleRecords.uauc, $selectedSite, $selectedArea));
	const canSubmit = $derived($sheProfile?.canSubmit !== false);
	const canDelete = (row) =>
		Boolean($sheProfile?.isAdmin || ($sheProfile?.isSiteAdmin && (!$sheProfile.sites.length || $sheProfile.sites.includes(row.site))));

	let showForm = $state(false);
	let editing = $state(null);
	let saving = $state(false);
	let formKey = $state(0);
	let form = $state(blank());
	$effect(() => {
		const name = $sheProfile?.name;
		if (name) untrack(() => {
			if (!editing && !form.observedBy) form.observedBy = name;
		});
	});
	let keptObservation = $state([]);
	let keptRectification = $state([]);
	let newObservation = $state([]);
	let newRectification = $state([]);

	function blank() {
		return {
			site: $selectedSite === ALL_SITES ? '' : $selectedSite,
			area: $selectedArea === ALL_AREAS ? '' : $selectedArea,
			date: mytToday(),
			classification: '',
			category: '',
			description: '',
			details: '',
			severity: '',
			recommendedAction: '',
			observedBy: $sheProfile?.name ?? '',
			rectification: '',
			formRemarks: ''
		};
	}

	const categories = $derived(UAUC_SHE[form.classification] ?? []);
	const descriptions = $derived([...(UAUC_CATEGORIES[form.category] ?? []), UAUC_OTHER]);
	const willClose = $derived(keptRectification.length + newRectification.length > 0);

	let suggested = $state({});
	let severityReason = $state('');
	const isSuggested = (key) => Boolean(suggested[key]) && form[key] === suggested[key];

	function applySuggestion(s) {
		const groups = [
			{ classification: s.classification, category: s.category, description: s.description },
			{ severity: s.severity },
			{ details: s.details },
			{ recommendedAction: s.recommended_action }
		];
		const next = { ...form };
		const marks = { ...suggested };
		let kept = false;
		for (const group of groups) {
			const keys = Object.keys(group);
			if (keys.some((k) => String(form[k] ?? '').trim() && !isSuggested(k))) {
				kept = true;
				continue;
			}
			for (const k of keys) {
				next[k] = group[k] ?? '';
				marks[k] = next[k];
			}
			if ('severity' in group) severityReason = s.severity_reason ?? '';
		}
		form = next;
		suggested = marks;
		return kept;
	}

	function reset() {
		editing = null;
		form = blank();
		suggested = {};
		severityReason = '';
		formKey += 1;
		keptObservation = [];
		keptRectification = [];
		newObservation = [];
		newRectification = [];
	}

	let opened = false;
	const draft = createDraft('uauc', {
		enabled: () => !editing,
		read: () => ({ form, newObservation, newRectification }),
		restore: (v) => {
			form = { ...blank(), ...v.form };
			newObservation = v.newObservation ?? [];
			newRectification = v.newRectification ?? [];
			formKey += 1;
			if (!opened) showForm = true;
		},
		reset
	});
	const track = draft.track;
	draft.ready.then(() => (opened = true));

	async function startNew() {
		if (editing || !draft.savedAt) reset();
		showForm = true;
		await tick();
		document.getElementById('uauc-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}

	async function edit(row) {
		editing = row;
		suggested = {};
		severityReason = '';
		form = {
			site: row.site,
			area: row.area,
			date: row.date,
			classification: row.classification,
			category: row.category,
			description: row.description,
			details: row.details,
			severity: row.severity,
			recommendedAction: row.recommendedAction,
			observedBy: row.observedBy,
			rectification: row.rectification,
			formRemarks: row.formRemarks
		};
		keptObservation = [...row.observationPhotos];
		keptRectification = [...row.rectificationPhotos];
		newObservation = [];
		newRectification = [];
		showForm = true;
		await tick();
		document.getElementById('uauc-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}

	function setClassification(value) {
		form.classification = value;
		form.category = '';
		form.description = '';
	}

	function setCategory(value) {
		form.category = value;
		form.description = '';
	}

	async function save(event) {
		event.preventDefault();
		if (saving) return;
		if (!editing) form.site = $selectedSite === ALL_SITES ? '' : $selectedSite;
		if (!form.area) form.area = 'Unspecified';
		saving = true;
		try {
			const [obsPaths, recPaths] = await Promise.all([
				uploadImages('uauc', newObservation),
				uploadImages('uauc', newRectification)
			]);
			const observationPaths = [...keptObservation.map((p) => p.path), ...obsPaths];
			const rectificationPaths = [...keptRectification.map((p) => p.path), ...recPaths];
			const closed = rectificationPaths.length > 0;

			if (editing) {
				await updateRecord(
					'uauc',
					editing.id,
					{
						site: form.site,
						area: form.area,
						observation_date: form.date,
						classification: form.classification,
						category: form.category,
						description: form.description,
						details: form.details || null,
						...(form.severity || editing.severity ? { severity: form.severity || null } : {}),
						...(form.recommendedAction || editing.recommendedAction ? { recommended_action: form.recommendedAction || null } : {}),
						observed_by: form.observedBy || null,
						observation_photos: observationPaths,
						rectification: form.rectification || null,
						rectification_photos: rectificationPaths,
						...remarksPatch(form.formRemarks, editing.formRemarks),
						status: closed ? 'Closed' : 'Open',
						closed_at: closed ? editing.closedAt || new Date().toISOString() : null
					},
					closed && editing.status !== 'Closed' ? 'Closed UAUC' : 'Updated UAUC'
				);
				toast.success(closed ? `${editing.no} closed with rectification evidence.` : `${editing.no} updated.`);
			} else {
				const no = 'UAUC-' + Date.now().toString(36).toUpperCase();
				await createRecord('uauc', { ...form, no, observationPaths, rectificationPaths });
				toast.success(`${no} submitted (${closed ? 'Closed' : 'Open'}).`);
				draft.clear();
			}
			showForm = false;
			reset();
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			saving = false;
		}
	}

	let toDelete = $state(null);
	let deleting = $state(false);

	async function confirmDelete() {
		if (!toDelete) return;
		deleting = true;
		try {
			await deleteRecord('uauc', toDelete.id);
			toast.success(`${toDelete.no} deleted.`);
			if (editing?.id === toDelete.id) {
				editing = null;
				showForm = false;
			}
			toDelete = null;
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			deleting = false;
		}
	}

	let statusFilter = $state('All');
	let search = $state('');
	let from = $state('');
	let to = $state('');
	let colFilters = $state({});

	const colValue = (r, k) =>
		k === 'siteArea'
			? `${r.site} / ${r.area}`
			: k === 'rectification'
				? r.rectificationPhotos.length
					? 'Evidence submitted'
					: 'Awaiting rectification'
				: String(r[k] ?? '');

	function colOptions(k) {
		if (k === 'classification') return UAUC_CLASSIFICATIONS;
		if (k === 'category') return colFilters.classification ? UAUC_SHE[colFilters.classification] : [];
		if (k === 'description') return colFilters.category ? [...(UAUC_CATEGORIES[colFilters.category] ?? []), UAUC_OTHER] : [];
		if (k === 'status') return ['Open', 'Closed'];
		return [...new Set(scoped.map((r) => colValue(r, k)).filter(Boolean))].sort();
	}

	function setCol(k, v) {
		const next = { ...colFilters, [k]: v };
		if (k === 'classification') {
			next.category = '';
			next.description = '';
		}
		if (k === 'category') next.description = '';
		colFilters = next;
	}

	function clearFilters() {
		colFilters = {};
		statusFilter = 'All';
		search = '';
		from = '';
		to = '';
	}

	const visible = $derived(
		scoped.filter(
			(r) =>
				(statusFilter === 'All' || r.status === statusFilter) &&
				inDateRange(r.date, from, to) &&
				matchesSearch([r.no, r.date, r.classification, r.category, r.description, r.details, r.severity, r.recommendedAction, r.rectification, r.site, r.area, r.status], search) &&
				Object.entries(colFilters).every(([k, v]) => !v || colValue(r, k) === v)
		)
	);

	const PAGE_SIZE = 20;
	let regPage = $state(1);
	let register = $state();
	const pageRows = $derived(pageSlice(visible, regPage, PAGE_SIZE));
	const regKey = $derived(`${visible.length}:${visible[0]?.id ?? ''}`);
	$effect(() => {
		regKey;
		regPage = 1;
	});

	function regPageChanged() {
		if ((register?.getBoundingClientRect().top ?? 0) < 0) register.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}

	const SEVERITY_TONE = { High: 'bad', Medium: 'warn', Low: 'info' };

	const COLS = [
		['date', 'Date / ID'],
		['siteArea', 'Site / Area'],
		['classification', 'SHE Classification'],
		['category', 'UAUC Category'],
		['description', 'Observation Description'],
		['rectification', 'Rectification'],
		['status', 'Status']
	];
</script>

{#snippet mark(key)}
	{#if isSuggested(key)}<small class="mark"><Sparkles size={12} /> <span>Suggested</span></small>{/if}
{/snippet}

<div class="hse-page">
	<div class="hse-head">
		<button type="button" class="hse-btn navy lg" onclick={startNew} disabled={!canSubmit}><Plus size={18} /> New UAUC Observation</button>
	</div>

	<div class="hse-kpis three">
		{#each [['Total', scoped.length, ''], ['Open', scoped.filter((r) => r.status === 'Open').length, 'danger'], ['Closed', scoped.filter((r) => r.status === 'Closed').length, 'good']] as [label, n, tone], i (label)}
			<div class="hse-kpi {tone}" style="--i:{i}"><b use:countUp={n}>{n}</b><span>{label}</span></div>
		{/each}
	</div>

	{#if showForm}
		{#if !editing}<DraftNote {draft} />{/if}
		<form id="uauc-form" class="hse-card accent hse-form" onsubmit={save} use:validation use:track transition:slide={{ duration: 260 }}>
			<h2 class="hse-card-title"><Eye size={18} /> {editing ? `Edit UAUC / Submit Rectification · ${editing.no}` : 'New UAUC Observation'}</h2>
			{#if !editing}
				{#key formKey}<UaucAssist bind:photos={newObservation} onsuggest={applySuggestion} />{/key}
			{/if}
			<div class="hse-fields">
				<label class="hse-field"><span class="req">Project</span>
					<input
						value={editing ? form.site : $selectedSite === ALL_SITES ? '' : $selectedSite}
						placeholder="Select a project in the page banner"
						data-message="Select a project in the page banner before submitting."
						required
						readonly
					/>
				</label>
				<label class="hse-field"><span>Area</span>
					<select bind:value={form.area}>
						<option value="">Unspecified</option>
						{#each $areaOptions as a (a)}<option value={a}>{a}</option>{/each}
					</select>
				</label>
				<label class="hse-field" class:suggested={isSuggested('classification')}><span class="req">SHE Classification</span>
					<select value={form.classification} onchange={(e) => setClassification(e.currentTarget.value)} required>
						<option value="">-- Select --</option>
						{#each UAUC_CLASSIFICATIONS as c (c)}<option value={c}>{c}</option>{/each}
					</select>
					{@render mark('classification')}
				</label>
				<label class="hse-field" class:suggested={isSuggested('category')}><span class="req">UAUC Category</span>
					<select value={form.category} onchange={(e) => setCategory(e.currentTarget.value)} required disabled={!form.classification}>
						<option value="">-- Select --</option>
						{#each categories as c (c)}<option value={c}>{c}</option>{/each}
					</select>
					{@render mark('category')}
				</label>
				<label class="hse-field wide" class:suggested={isSuggested('description')}><span class="req">Observation Description</span>
					<select bind:value={form.description} required disabled={!form.category}>
						<option value="">-- Select --</option>
						{#each descriptions as d (d)}<option value={d}>{d}</option>{/each}
					</select>
					{@render mark('description')}
				</label>
				<label class="hse-field"><span class="req">Date</span><DateInput bind:value={form.date} required /></label>
				<label class="hse-field"><span>Observed By</span><input bind:value={form.observedBy} /></label>
				<label class="hse-field wide" class:suggested={isSuggested('details')}><span class:req={form.description === UAUC_OTHER}>Observation Details / Hazard</span>
					<textarea
						rows="3"
						bind:value={form.details}
						required={form.description === UAUC_OTHER}
						data-message="Describe the observation in the details when you choose &quot;Other&quot;."
						placeholder="Describe what was observed, where and any immediate action"
					></textarea>
					{@render mark('details')}
				</label>
				<label class="hse-field wide" class:suggested={isSuggested('severity')}><span>Severity</span>
					<select bind:value={form.severity}>
						<option value="">-- Select --</option>
						{#each UAUC_SEVERITIES as s (s)}<option value={s}>{s}</option>{/each}
					</select>
					{#if form.severity}<small class="hse-hint">{UAUC_SEVERITY_HINTS[form.severity]}</small>{/if}
					{#if severityReason && isSuggested('severity')}<small class="hse-hint" data-no-translate>{severityReason}</small>{/if}
					{@render mark('severity')}
				</label>
				<label class="hse-field wide" class:suggested={isSuggested('recommendedAction')}><span>Recommended Corrective Action</span>
					<textarea rows="3" bind:value={form.recommendedAction} placeholder="What should be done to make it safe"></textarea>
					{@render mark('recommendedAction')}
				</label>
			</div>

			{#if keptObservation.length}
				<div class="hse-thumbs">
					{#each keptObservation as p, i (p.path)}
						<div class="kept"><PhotoThumb item={p} size={60} /><button type="button" class="hse-link-btn danger" onclick={() => (keptObservation = keptObservation.filter((_, j) => j !== i))}>Remove</button></div>
					{/each}
				</div>
			{/if}
			{#if editing}
				<PhotoPicker bind:value={newObservation} title="Observation Attachment(s) (Optional)" existingCount={keptObservation.length} />
			{/if}

			<div class="hse-form-section rect">
				<p class="hse-form-label ai-label"><Wrench size={14} /> Rectification / Corrective Action</p>
				<div class="hse-fields one">
					<label class="hse-field"><span>Rectification Details</span>
						<textarea rows="3" bind:value={form.rectification} placeholder="Describe the action completed"></textarea>
					</label>
				</div>
				{#if keptRectification.length}
					<div class="hse-thumbs">
						{#each keptRectification as p, i (p.path)}
							<div class="kept"><PhotoThumb item={p} size={60} /><button type="button" class="hse-link-btn danger" onclick={() => (keptRectification = keptRectification.filter((_, j) => j !== i))}>Remove</button></div>
						{/each}
					</div>
				{/if}
				<PhotoPicker bind:value={newRectification} title="Rectification Attachment(s) (Required to Close)" existingCount={keptRectification.length} />
				<p class="auto">
					Automatic status:
					<strong class={willClose ? 'hse-status-closed' : 'hse-status-open'}>{willClose ? 'Closed' : 'Open'}</strong>
					— a rectification attachment is required for automatic closure.
				</p>
			</div>

			<!-- <div class="row">
				<button type="submit" class="hse-btn navy lg" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save Updated Case' : 'Submit Observation'}</button>
				<button type="button" class="hse-btn ghost lg" onclick={() => (showForm = false)} disabled={saving}>Cancel</button>
			</div> -->
			<RemarksField bind:value={form.formRemarks} id="uauc-remarks" draft={editing ? null : draft} />
			<button type="submit" class="hse-btn red lg block" disabled={saving}>
				<Send size={17} /> {saving ? 'Saving…' : editing ? 'Save Updated Case' : 'Submit Observation'}
			</button>
		</form>
	{/if}

	<section class="hse-card register" bind:this={register}>
		<div class="reg-head">
			<h2 class="hse-card-title">UAUC Register — Filter by Column</h2>
			<TableFilter bind:query={search} bind:from bind:to placeholder="Search observations" showClear={false}>
				<select class="hse-input" bind:value={statusFilter} aria-label="Status">
					{#each ['All', 'Open', 'Closed'] as s (s)}<option value={s}>{s}</option>{/each}
				</select>
				<button type="button" class="hse-btn ghost" onclick={clearFilters}><X size={15} /> Clear Filters</button>
			</TableFilter>
		</div>

		{#if $loadErrors.uauc}<p class="hse-notice danger">{$loadErrors.uauc}</p>{/if}

		<div class="hse-table-wrap">
			<table class="hse-table wide">
				<thead>
					<tr>
						{#each COLS as [k, title] (k)}
							<th>
								<div>{title}</div>
								<select
									aria-label="Filter {title}"
									value={colFilters[k] ?? ''}
									disabled={(k === 'category' && !colFilters.classification) || (k === 'description' && !colFilters.category)}
									onchange={(e) => setCol(k, e.currentTarget.value)}
								>
									<option value="">All</option>
									{#each colOptions(k) as v (v)}<option value={v}>{k === 'date' ? formatDMY(v) : v}</option>{/each}
								</select>
							</th>
						{/each}
						<th>Action</th>
					</tr>
				</thead>
				<tbody>
					{#if $loadState.uauc !== 'ready' && !scoped.length}
						<tr><td colspan="8"><span class="hse-skeleton" style="display:block;height:18px"></span></td></tr>
					{:else}
						{#each pageRows as r (r.id)}
							<tr>
								<td class="nowrap">{formatDMY(r.date)}<div class="muted">{r.no}</div></td>
								<td>{r.site}<div class="muted">{r.area}</div></td>
								<td>{r.classification}</td>
								<td>{r.category}</td>
								<td>
									{r.description}
									{#if r.severity}<span class="hse-tag {SEVERITY_TONE[r.severity] ?? ''}">{r.severity}</span>{/if}
									{#if r.details}<div class="muted">{r.details}</div>{/if}
									{#if r.formRemarks}<div class="muted"><b>Remarks</b>: <span data-no-translate>{r.formRemarks}</span></div>{/if}
								</td>
								<td>
									{r.rectification || 'Awaiting rectification'}
									{#if r.recommendedAction && r.status !== 'Closed'}<div class="muted lines"><b>Recommended Action</b><br />{r.recommendedAction}</div>{/if}
									<div class="muted">{r.observationPhotos.length} observation attachment(s) / {r.rectificationPhotos.length} rectification attachment(s)</div>
									{#if r.rectificationPhotos.length}<div class="mini">{#each r.rectificationPhotos.slice(0, 2) as p (p.path)}<PhotoThumb item={p} size={30} />{/each}</div>{/if}
								</td>
								<td class={r.status === 'Closed' ? 'hse-status-closed' : 'hse-status-open'}>{r.status}</td>
								<td>
									<div class="acts">
										{#if canManage($sheProfile, r)}
											<button type="button" class="hse-link-btn" onclick={() => edit(r)}>Edit / Rectify</button>
										{/if}
										{#if canDelete(r)}
											<button type="button" class="hse-link-btn danger" onclick={() => (toDelete = r)}>Delete</button>
										{/if}
									</div>
								</td>
							</tr>
						{:else}
							<tr><td colspan="8" class="hse-empty">No UAUC observations found</td></tr>
						{/each}
					{/if}
				</tbody>
			</table>
		</div>
		{#if !($loadState.uauc !== 'ready' && !scoped.length)}
			<Pagination bind:page={regPage} totalItems={visible.length} pageSize={PAGE_SIZE} onchange={regPageChanged} />
		{/if}
	</section>
</div>

<Modal open={Boolean(toDelete)} title="Delete UAUC" size="sm" busy={deleting} onclose={() => (toDelete = null)}>
	<p>Delete <b>{toDelete?.no}</b> permanently? This cannot be undone. Export a backup first if you need to keep it.</p>
	{#snippet footer()}
		<button type="button" class="hse-btn ghost" onclick={() => (toDelete = null)} disabled={deleting}>Cancel</button>
		<button type="button" class="hse-btn red" onclick={confirmDelete} disabled={deleting}>{deleting ? 'Deleting…' : 'Delete'}</button>
	{/snippet}
</Modal>

<style>
	.hse-head {
		justify-content: end;
	}

	.kept {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
	}

	.rect {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.ai-label {
		display: flex;
		gap: 10px;
		align-items: center;
	}

	.suggested select,
	.suggested textarea {
		border-color: var(--bm-cyan);
	}

	.mark {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: var(--link);
		font-size: 11.5px;
		font-weight: 700;
	}

	.lines {
		white-space: pre-line;
	}

	.auto {
		margin: 0;
		color: var(--ink);
		font-size: 13px;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
	}

	.reg-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 10px;
		margin-bottom: 12px;
	}

	.reg-head h2 {
		margin: 0;
	}

	.hse-table.wide {
		min-width: 1040px;
	}

	.hse-table.wide td:nth-child(2) {
		min-width: 150px;
	}

	.hse-table.wide td:nth-child(4) {
		min-width: 130px;
	}

	.hse-table.wide td:nth-child(5) {
		min-width: 240px;
	}

	.hse-table.wide td:nth-child(6) {
		min-width: 220px;
	}

	.nowrap {
		white-space: nowrap;
	}

	.hse-table th div {
		margin-bottom: 5px;
	}

	.hse-table th select:disabled {
		opacity: 0.6;
	}

	.mini {
		display: flex;
		gap: 4px;
		margin-top: 4px;
	}

	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
	}

	.register {
		scroll-margin-top: 80px;
	}
</style>