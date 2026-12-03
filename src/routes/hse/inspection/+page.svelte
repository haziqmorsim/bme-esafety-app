<script>
	import { onMount, untrack } from 'svelte';
	import ClipboardCheck from '@lucide/svelte/icons/clipboard-check';
	import Send from '@lucide/svelte/icons/send';
	import Download from '@lucide/svelte/icons/download';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import FileDown from '@lucide/svelte/icons/file-down';
	import { requireUser } from '$lib/auth-guard';
	import SubmitTarget from '$lib/components/hse/SubmitTarget.svelte';
	import PhotoPicker from '$lib/components/hse/PhotoPicker.svelte';
	import DateInput from '$lib/components/hse/DateInput.svelte';
	import SignOffBoxes from '$lib/components/hse/SignOffBoxes.svelte';
	import FirstAidForm from '$lib/components/hse/FirstAidForm.svelte';
	import ChartBox from '$lib/components/hse/ChartBox.svelte';
	import RecordsTable from '$lib/components/hse/RecordsTable.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';
	import {
		records,
		loadModule,
		loadState,
		loadErrors,
		filterBySite,
		createRecord,
		updateRecord,
		deleteRecord,
		uploadFiles,
		requireSite,
		photoUrl
	} from '$lib/hse/data';
	import { selectedSite, selectedArea, hseProfile } from '$lib/hse/context';
	import {
		INSPECTION_GROUPS,
		SPILL_KIT_STOCK,
		SIGN_ROLES,
		DEFAULT_SIGN,
		TAGGING_PDF,
		GOOD,
		BAD,
		groupOf,
		checklistLabel,
		itemsFor,
		optionsFor,
		needsFit,
		signoffMissing,
		signoffData
	} from '$lib/hse/inspection-templates';
	import { CHARTS } from '$lib/hse/metrics';
	import { mytToday } from '$lib/hse/deadlines';
	import { formatDMY, formatDMYTime } from '$lib/hse/dates';
	import { exportExcel } from '$lib/hse/export';
	import { toast } from '$lib/stores/toast';

	onMount(async () => {
		if (!(await requireUser())) return;
		loadModule('insp');
	});

	const isAdmin = $derived(Boolean($hseProfile?.isAdmin));
	const D = $derived({ insp: filterBySite($records.insp, $selectedSite, $selectedArea) });
	const canSubmit = $derived($hseProfile?.canSubmit !== false);

	let cat = $state('Chain Pully Block');
	const blankMeta = () => ({ date: mytToday(), inspector: $hseProfile?.name ?? '', reviewer: '', equipment: '' });
	let meta = $state(blankMeta());
	$effect(() => {
		const name = $hseProfile?.name;
		if (name) untrack(() => {
			if (!meta.inspector) meta.inspector = name;
		});
	});

	let answers = $state({});
	let remarks = $state({});
	let stock = $state({});
	let fit = $state('');
	let so = $state({});
	let area = $state('');
	let photos = $state([]);
	let saving = $state(false);

	const spill = $derived(cat === 'Spill Kit');
	const firstAid = $derived(cat === 'First Aid Kit');
	const items = $derived(itemsFor(cat));
	const options = $derived(optionsFor(cat));
	const fitNeeded = $derived(needsFit(cat));
	const signRoles = $derived(SIGN_ROLES[cat] ?? DEFAULT_SIGN);
	const answered = $derived(items.filter((_, i) => answers[i]).length);
	const progress = $derived(items.length ? Math.round((answered / items.length) * 100) : 0);

	function choose(next) {
		cat = next;
		answers = {};
		remarks = {};
		stock = {};
		fit = '';
		so = {};
		photos = [];
	}

	function resetForm() {
		answers = {};
		remarks = {};
		stock = {};
		fit = '';
		so = {};
		photos = [];
		meta = { ...meta, equipment: '', reviewer: '' };
	}

	async function save(values) {
		requireSite($selectedSite);
		saving = true;
		try {
			const photoPaths = await uploadFiles('insp', values.photos ?? []);
			const record = await createRecord('insp', { ...values, site: $selectedSite, area, photoPaths });
			toast.success(`Inspection submitted: ${record.yes} OK, ${record.no} not OK${record.na ? `, ${record.na} N/A` : ''}.`);
			return true;
		} catch (error) {
			toast.error(error?.message ?? String(error));
			return false;
		} finally {
			saving = false;
		}
	}

	async function submit(event) {
		event.preventDefault();
		if (saving) return;
		try {
			requireSite($selectedSite);
		} catch (e) {
			toast.error(e.message);
			return;
		}
		if (spill) {
			const missing = SPILL_KIT_STOCK.some((_, i) => stock[i]?.balance === undefined || stock[i]?.balance === '' || stock[i]?.replenish === undefined || stock[i]?.replenish === '');
			if (missing) return toast.error('Complete all stock quantities.');
			if (signoffMissing(signRoles, so)) return toast.error('Please complete the name and signature for every sign-off box.');
			const inventory = SPILL_KIT_STOCK.map(([item, required], i) => ({
				item,
				required,
				balance: Number(stock[i].balance),
				replenish: Number(stock[i].replenish)
			}));
			const ok = await save({
				...meta,
				cat,
				group: groupOf(cat),
				...signoffData(signRoles, so, meta.date),
				inventory,
				answers: inventory.map((x) => ({ item: x.item, result: x.balance >= x.required ? 'OK' : 'Not OK', remarks: `Balance ${x.balance} / required ${x.required}; replenish ${x.replenish}` })),
				yes: inventory.filter((x) => x.balance >= x.required).length,
				no: inventory.filter((x) => x.balance < x.required).length,
				photos
			});
			if (ok) resetForm();
			return;
		}
		if (answered < items.length) {
			const first = items.findIndex((_, i) => !answers[i]);
			document.getElementById(`item-${first}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
			return toast.error('Please complete every inspection item.');
		}
		if (fitNeeded && (!fit || (fit === 'Fit' && items.some((_, i) => BAD.includes(answers[i]))))) {
			return toast.error('Select a consistent Fit / Unfit status.');
		}
		if (signoffMissing(signRoles, so)) return toast.error('Please complete the name and signature for every sign-off box.');
		const ok = await save({
			...meta,
			cat,
			group: groupOf(cat),
			fit: fitNeeded ? fit : '',
			...signoffData(signRoles, so, meta.date),
			answers: items.map((item, i) => ({ item, result: answers[i], remarks: remarks[i] || '' })),
			photos
		});
		if (ok) resetForm();
	}

	// ---------- Manage records (admins) ----------
	let query = $state('');
	let managePage = $state(1);
	const managed = $derived(
		D.insp.filter((r) => [r.cat, r.site, r.equipment, r.date].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
	);
	let draft = $state(null);
	let busy = $state(false);

	function startEdit(r) {
		draft = {
			id: r.id,
			cat: r.cat,
			date: r.date,
			equipment: r.equipment,
			inspector: r.inspector,
			reviewer: r.reviewer,
			fit: r.fit,
			answers: (r.answers ?? []).map((a) => ({ ...a }))
		};
	}

	async function saveEdit(event) {
		event.preventDefault();
		if (!draft || busy) return;
		const yes = draft.answers.filter((a) => GOOD.includes(a.result)).length;
		const no = draft.answers.filter((a) => BAD.includes(a.result)).length;
		if (draft.fit === 'Fit' && no) return toast.error('Fit status conflicts with failed items.');
		busy = true;
		try {
			await updateRecord(
				'insp',
				draft.id,
				{
					inspection_date: draft.date,
					equipment: draft.equipment || null,
					inspector: draft.inspector || null,
					reviewer: draft.reviewer || null,
					fit_status: draft.fit || null,
					answers: draft.answers,
					yes_count: yes,
					no_count: no,
					na_count: draft.answers.filter((a) => a.result === 'N/A').length,
					score: yes + no ? Math.round((yes / (yes + no)) * 100) : null,
					updated_at: new Date().toISOString(),
					updated_by_name: $hseProfile?.name ?? null
				},
				'Corrected inspection'
			);
			toast.success('Inspection record updated.');
			draft = null;
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			busy = false;
		}
	}

	async function remove(r) {
		if (!confirm('Delete this inspection record?')) return;
		try {
			await deleteRecord('insp', r.id);
			toast.success('Inspection record deleted.');
		} catch (error) {
			toast.error(error?.message ?? String(error));
		}
	}

	// ---------- Template export (PDF) ----------
	let exCat = $state('');
	let exMonth = $state('');
	let exSite = $state('');
	const exCats = $derived([...new Set(D.insp.map((r) => r.cat))].sort());
	const exSites = $derived([...new Set(($records.insp ?? []).map((r) => r.site).filter(Boolean))].sort());
	const exRows = $derived(
		($records.insp ?? [])
			.filter((r) => (!exCat || r.cat === exCat) && (!exSite || r.site === exSite) && (!exMonth || String(r.date).startsWith(exMonth)))
			.sort((a, b) => String(a.date).localeCompare(String(b.date)))
	);

	const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

	async function templateHtml(r) {
		const pics = await Promise.all((r.photos ?? []).filter((p) => !/\.pdf$/i.test(p.path)).slice(0, 4).map((p) => photoUrl(p)));
		const rows = (r.answers ?? [])
			.map((a, i) => `<tr><td>${i + 1}</td><td>${esc(a.item)}</td><td class="c">${esc(a.result)}</td><td>${esc(a.remarks ?? '')}</td></tr>`)
			.join('');
		const sign = (r.signoff ?? [])
			.map((s) => `<td><b>${esc(s.title)}</b> (${esc(s.role)})<br>${r.signatures?.[s.title] ? `<img src="${r.signatures[s.title]}">` : '<div class="blank"></div>'}<br>Name: ${esc(s.name)}<br>Date: ${esc(formatDMY(s.date))}</td>`)
			.join('');
		return `<section><header><img src="/images/bme-logo.png"><div><h1>${esc(checklistLabel(r.cat))} — Inspection Checklist</h1><small>${esc(r.group || '')}</small></div></header>
<table class="meta"><tr><th>Project / Site</th><td>${esc(r.site)}</td><th>Date</th><td>${esc(formatDMY(r.date))}</td></tr>
<tr><th>Equipment name / number</th><td>${esc(r.equipment)}</td><th>Status</th><td>${esc(r.fit || '-')}</td></tr>
<tr><th>Inspected by</th><td>${esc(r.inspector)}</td><th>Reviewed by</th><td>${esc(r.reviewer || '-')}</td></tr></table>
<table class="items"><thead><tr><th>No.</th><th>Item</th><th>Result</th><th>Remarks</th></tr></thead><tbody>${rows}</tbody></table>
${sign ? `<table class="sign"><tr>${sign}</tr></table>` : ''}
${pics.filter(Boolean).length ? `<div class="pics">${pics.filter(Boolean).map((u) => `<img src="${u}">`).join('')}</div>` : ''}
<footer>Submitted by ${esc(r.by)} · ${esc(formatDMYTime(r.createdAt))}${r.updatedBy ? ` · amended by ${esc(r.updatedBy)}` : ''}</footer></section>`;
	}

	async function exportTemplates() {
		if (!exRows.length) return toast.error('No inspection records match the selected filters.');
		const w = window.open('', '_blank');
		if (!w) return toast.error('Allow pop-ups to export PDF.');
		const parts = await Promise.all(exRows.map(templateHtml));
		w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>HSE Inspection Checklists</title><style>
@page{size:A4;margin:10mm}body{font:10pt Arial,Helvetica,sans-serif;color:#111;margin:0}
.bar{padding:10px;text-align:center;background:#eef3f8}.bar button{padding:8px 16px;background:#073b70;color:#fff;border:0;border-radius:6px;font-weight:700}
section{padding:10mm;page-break-after:always}header{display:flex;gap:12px;align-items:center;border-bottom:2px solid #073b70;padding-bottom:6px;margin-bottom:8px}
header img{width:70px}h1{font-size:14pt;color:#073b70;margin:0}table{border-collapse:collapse;width:100%;margin:6px 0}
th,td{border:1px solid #999;padding:4px 6px;text-align:left;vertical-align:top}th{background:#e7eef6}.c{text-align:center;font-weight:700}
.sign td{width:33%}.sign img{max-width:180px;max-height:60px}.blank{height:50px}.pics img{width:45%;margin:4px;border:1px solid #ccc}
footer{font-size:8pt;color:#555;margin-top:6px}@media print{.bar{display:none}}
</style></head><body><div class="bar"><button onclick="print()">Print / Save as PDF</button> &nbsp; ${exRows.length} checklist(s)</div>${parts.join('')}</body></html>`);
		w.document.close();
	}

	let exporting = $state(false);
	async function exportAll() {
		exporting = true;
		try {
			await exportExcel(D.insp.map((r) => ({ _module: 'HSE Inspection', ...r })), `Boilermech-HSE-Inspection-${mytToday()}`);
		} finally {
			exporting = false;
		}
	}
</script>

<div class="hse-page">
	<div class="hse-head">
		<div>
			<h1>HSE Inspections</h1>
			<p class="hse-sub">Tools, PPE, machinery and emergency equipment checklists, with sign-off and attachments.</p>
		</div>
	</div>

	{#if !canSubmit}
		<p class="hse-notice warn">Your HSE role is Viewer, so you can read records but not submit them.</p>
	{/if}

	<section class="hse-card accent hse-form">
		<h2 class="hse-card-title"><ClipboardCheck size={18} /> New Inspection</h2>
		<SubmitTarget bind:area />
		<label class="hse-field wide">
			<span class="req">Inspection Category</span>
			<select value={cat} onchange={(e) => choose(e.currentTarget.value)}>
				{#each Object.entries(INSPECTION_GROUPS) as [group, list] (group)}
					<optgroup label={group === 'Personal Protective Equipment (PPE)' ? 'PPE' : group}>
						{#each list as c (c)}<option value={c}>{checklistLabel(c)}</option>{/each}
					</optgroup>
				{/each}
			</select>
		</label>

		{#if firstAid}
			<FirstAidForm onsave={(v) => save(v)} disabled={!canSubmit} />
		{:else}
			<form class="hse-form" onsubmit={submit}>
				{#if TAGGING_PDF[cat]}
					<div><a class="hse-btn ghost sm" href={TAGGING_PDF[cat]} download><Download size={15} /> Download Tagging (PDF)</a></div>
				{/if}

				<div class="hse-grid2">
					<label class="hse-field"><span class="req">Inspection date</span><DateInput bind:value={meta.date} required /></label>
					<label class="hse-field"><span class="req">Inspected by</span><input bind:value={meta.inspector} required /></label>
					<label class="hse-field"><span>Reviewed by</span><input bind:value={meta.reviewer} /></label>
					<label class="hse-field"><span class="req">Equipment name / number</span><input bind:value={meta.equipment} required /></label>
				</div>

				{#if spill}
					<p class="hse-notice warn">Monthly replenishment is mandatory. Quantity must not be less than required.</p>
					<div class="hse-table-wrap">
						<table class="hse-table">
							<thead><tr><th>Item</th><th>Required</th><th>Balance</th><th>Replenish</th></tr></thead>
							<tbody>
								{#each SPILL_KIT_STOCK as [item, qty], i (item)}
									<tr>
										<td>{item}</td>
										<td class="num">{qty}</td>
										<td><input type="number" min="0" step="1" required value={stock[i]?.balance ?? ''} oninput={(e) => (stock = { ...stock, [i]: { ...stock[i], balance: e.currentTarget.value } })} aria-label="Balance for {item}" /></td>
										<td><input type="number" min="0" step="1" required value={stock[i]?.replenish ?? ''} oninput={(e) => (stock = { ...stock, [i]: { ...stock[i], replenish: e.currentTarget.value } })} aria-label="Replenish for {item}" /></td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{:else}
					<div class="progress-row">
						<div class="progress" role="progressbar" aria-valuenow={progress} aria-valuemin="0" aria-valuemax="100">
							<span style="width:{progress}%"></span>
						</div>
						<span class="hse-hint">{answered}/{items.length} answered</span>
						<button type="button" class="hse-link-btn" onclick={() => (answers = Object.fromEntries(items.map((_, i) => [i, options[0]])))}>All {options[0]}</button>
					</div>

					<ol class="items">
						{#each items as item, i (cat + i)}
							<li id="item-{i}" class:done={answers[i]}>
								<span class="q">{i + 1}. {item}</span>
								<span class="hse-choice">
									{#each options as o (o)}
										<button type="button" class:on={answers[i] === o} class:no={BAD.includes(o)} aria-pressed={answers[i] === o} onclick={() => (answers = { ...answers, [i]: o })}>{o}</button>
									{/each}
								</span>
								<input class="hse-input remark" placeholder="Remarks" value={remarks[i] ?? ''} oninput={(e) => (remarks = { ...remarks, [i]: e.currentTarget.value })} />
							</li>
						{/each}
					</ol>

					{#if fitNeeded}
						<label class="hse-field">
							<span class="req">Status</span>
							<select bind:value={fit} required>
								<option value="">Select status</option>
								<option value="Fit">Fit</option>
								<option value="Unfit">Unfit</option>
							</select>
						</label>
					{/if}
				{/if}

				<SignOffBoxes roles={signRoles} bind:value={so} date={meta.date} />
				<PhotoPicker bind:value={photos} />
				<button class="hse-btn navy lg block" disabled={saving || !canSubmit}>
					<Send size={17} /> {saving ? 'Submitting…' : 'Submit Inspection'}
				</button>
			</form>
		{/if}
	</section>

	{#if isAdmin}
		<section class="hse-card">
			<ChartBox build={(P) => CHARTS.insp(D, P)[0]} height={300} label="Inspections by checklist" />
		</section>

		<section class="hse-card">
			<h3 class="hse-card-title">Manage Inspection Records</h3>
			<input class="hse-input" placeholder="Search checklist, site, equipment or date" bind:value={query} oninput={() => (managePage = 1)} />
			<div class="manage">
				{#each pageSlice(managed, managePage, 12) as r (r.id)}
					<div class="hse-list-row">
						<div>
							<strong>{checklistLabel(r.cat)}</strong>
							<p>{[formatDMY(r.date), r.site, r.equipment].filter(Boolean).join(' · ')}{r.fit ? ` · ${r.fit}` : ''}{r.updatedBy ? ` · amended by ${r.updatedBy}` : ''}</p>
						</div>
						<span class="row-actions">
							<button type="button" class="hse-btn navy sm" onclick={() => startEdit(r)}><Pencil size={14} /> Edit</button>
							<button type="button" class="hse-btn red sm" onclick={() => remove(r)}><Trash2 size={14} /> Delete</button>
						</span>
					</div>
				{:else}
					<p class="hse-empty">{$loadState.insp === 'ready' ? 'No inspection records match.' : 'Loading…'}</p>
				{/each}
			</div>
			<Pagination bind:page={managePage} totalItems={managed.length} pageSize={12} />

			<div class="export">
				<b>Export checklists in template format (PDF)</b>
				<div class="export-grid">
					<label class="hse-field"><span>Checklist</span>
						<select bind:value={exCat}><option value="">All</option>{#each exCats as c (c)}<option value={c}>{checklistLabel(c)}</option>{/each}</select>
					</label>
					<label class="hse-field"><span>Month</span><input type="month" bind:value={exMonth} /></label>
					<label class="hse-field"><span>Site</span>
						<select bind:value={exSite}><option value="">All</option>{#each exSites as s (s)}<option value={s}>{s}</option>{/each}</select>
					</label>
				</div>
				<div class="export-actions">
					<span class="hse-hint">{exRows.length} record(s) selected</span>
					<button type="button" class="hse-btn ghost" disabled={!exRows.length} onclick={exportTemplates}><FileDown size={16} /> Export Checklist (PDF template)</button>
					<button type="button" class="hse-btn navy" disabled={exporting || !D.insp.length} onclick={exportAll}><Download size={16} /> Export to Excel</button>
				</div>
			</div>
		</section>
	{:else}
		<RecordsTable
			rows={D.insp}
			loading={$loadState.insp !== 'ready'}
			error={$loadErrors.insp}
			exportName="HSE Inspection"
			cols={[
				{ key: 'cat', label: 'Checklist', clip: true, format: (r) => checklistLabel(r.cat), sub: (r) => r.equipment },
				{ key: 'date', label: 'Date' },
				{ key: 'inspector', label: 'Inspector' },
				{ key: 'fit', label: 'Status' },
				{ key: 'yes', label: 'OK', type: 'num' },
				{ key: 'no', label: 'Not OK', type: 'num' },
				{ key: 'photos', label: 'Attachment(s)', type: 'photo' }
			]}
		/>
	{/if}
</div>

<Modal open={Boolean(draft)} title={draft ? `Edit ${checklistLabel(draft.cat)}` : ''} size="lg" busy={busy} onclose={() => (draft = null)}>
	{#if draft}
		<form id="insp-edit" class="hse-form" onsubmit={saveEdit}>
			<div class="hse-grid2">
				<label class="hse-field"><span class="req">Inspection date</span><DateInput bind:value={draft.date} required /></label>
				<label class="hse-field"><span>Equipment name / number</span><input bind:value={draft.equipment} /></label>
				<label class="hse-field"><span>Inspected by</span><input bind:value={draft.inspector} /></label>
				<label class="hse-field"><span>Reviewed by</span><input bind:value={draft.reviewer} /></label>
				{#if draft.fit}
					<label class="hse-field"><span>Status</span>
						<select bind:value={draft.fit}><option value="Fit">Fit</option><option value="Unfit">Unfit</option></select>
					</label>
				{/if}
			</div>
			<ol class="items edit">
				{#each draft.answers as a, i (i)}
					<li>
						<span class="q">{i + 1}. {a.item}</span>
						{#if draft.cat === 'Spill Kit' || draft.cat === 'First Aid Kit'}
							<span class="hse-hint">{a.result}{a.remarks ? ` · ${a.remarks}` : ''}</span>
						{:else}
							<select bind:value={a.result} aria-label="Result for item {i + 1}">
								{#each [...new Set([...optionsFor(draft.cat), a.result])] as o (o)}<option value={o}>{o}</option>{/each}
							</select>
							<input class="hse-input remark" placeholder="Remarks" bind:value={a.remarks} />
						{/if}
					</li>
				{/each}
			</ol>
		</form>
	{/if}
	{#snippet footer()}
		<button type="button" class="hse-btn ghost" onclick={() => (draft = null)} disabled={busy}>Cancel</button>
		<button type="submit" form="insp-edit" class="hse-btn navy" disabled={busy}>{busy ? 'Saving…' : 'Save Correction'}</button>
	{/snippet}
</Modal>

<style>
	.progress-row {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.progress {
		flex: 1;
		height: 8px;
		overflow: hidden;
		border-radius: 999px;
		background: var(--mist-2);
	}

	.progress span {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: linear-gradient(90deg, var(--bm-cyan), var(--bm-blue));
		transition: width 0.35s var(--ease);
	}

	.items {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.items li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 8px;
		padding: 10px 12px;
		border: 1px solid var(--line-soft);
		border-left: 3px solid var(--line);
		border-radius: 10px;
		background: var(--surface);
		transition:
			border-color 0.2s ease,
			background-color 0.2s ease;
	}

	.items li.done {
		border-left-color: var(--bm-cyan);
		background: var(--surface-tint);
	}

	.q {
		flex: 1;
		min-width: 180px;
		color: var(--ink);
		font-size: 14px;
	}

	.remark {
		flex-basis: 100%;
		min-height: 36px;
	}

	.items.edit select {
		min-height: 36px;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: var(--surface);
		color: var(--ink);
	}

	.manage {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin: 12px 0;
	}

	.row-actions {
		display: flex;
		gap: 8px;
	}

	.export {
		display: flex;
		flex-direction: column;
		gap: 10px;
		margin-top: 16px;
		padding-top: 14px;
		border-top: 1px solid var(--line-soft);
	}

	.export b {
		color: var(--heading);
		font-size: 14px;
	}

	.export-grid {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 10px;
	}

	.export-actions {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		flex-wrap: wrap;
		gap: 10px;
	}

	@media (max-width: 640px) {
		.export-grid {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>