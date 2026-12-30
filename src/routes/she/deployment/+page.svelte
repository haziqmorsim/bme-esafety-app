<script>
	import { onMount, tick } from 'svelte';
	import Rocket from '@lucide/svelte/icons/rocket';
	import Download from '@lucide/svelte/icons/download';
	import Printer from '@lucide/svelte/icons/printer';
	import Paperclip from '@lucide/svelte/icons/paperclip';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import X from '@lucide/svelte/icons/x';
	import Search from '@lucide/svelte/icons/search';
	import { requireUser } from '$lib/auth-guard';
	import { getSupabase } from '$lib/supabase';
	import { sheProfile, displayName } from '$lib/she/context';
	import { uploadFiles, photoUrl } from '$lib/she/data';
	import { mytToday } from '$lib/she/deadlines';
	import { formatDMY } from '$lib/she/dates';
	import Pagination from '$lib/components/Pagination.svelte';
	import {
		DEP_TASKS,
		PHASES,
		sectionsOf,
		val,
		due,
		stats,
		overallStatus,
		deployments,
		deploymentState,
		deploymentError,
		loadDeployments,
		setItem,
		resetChecklist,
		exportDeployments
	} from '$lib/she/deployment';
	import { toast } from '$lib/stores/toast';

	const manager = $derived(Boolean($sheProfile?.isManager));
	const today = mytToday();

	let people = $state([]);
	onMount(async () => {
		if (!(await requireUser())) return;
		await loadDeployments();
		if ($sheProfile?.isManager) {
			const { data } = (await getSupabase()?.from('profiles').select('id, full_name, nickname, email')) ?? {};
			people = data ?? [];
		}
	});

	const nameOf = (r) => {
		const p = people.find((x) => x.id === r.person);
		return p ? displayName(p, p.email) : r.person === $sheProfile?.id ? $sheProfile.name : r.owner || 'Unassigned';
	};

	const visible = $derived(manager ? $deployments : $deployments.filter((r) => r.person === $sheProfile?.id));

	let oq = $state('');
	let op = $state('');
	let os = $state('');
	let ot = $state('');
	let og = $state('');
	const STATUSES = ['Completed', 'Pending HQ verification', 'Overdue', 'In Progress', 'Not Started'];
	const overview = $derived(
		visible
			.filter((r) => {
				const x = stats(r, null, today);
				return (
					`${r.site} ${r.project} ${nameOf(r)}`.toLowerCase().includes(oq.trim().toLowerCase()) &&
					(!op || r.project === op) &&
					(!os || (r.person || 'unassigned') === os) &&
					(!ot || overallStatus(r, today) === ot) &&
					(!og || (og === 'zero' ? x.p === 0 : og === 'full' ? x.p === 100 : x.p > 0 && x.p < 100))
				);
			})
			.sort((a, b) => a.site.localeCompare(b.site))
	);
	const kpis = $derived([
		['Total Deployments', visible.length, 'navy'],
		['Completed', visible.filter((r) => overallStatus(r, today) === 'Completed').length, 'green'],
		['In Progress / Pending', visible.filter((r) => overallStatus(r, today) !== 'Completed').length, 'amber'],
		['With Overdue Tasks', visible.filter((r) => stats(r, null, today).late > 0).length, 'red']
	]);
	const tone = (s) => (s === 'Completed' ? 'ok' : s === 'Overdue' ? 'bad' : s === 'Not Started' ? '' : 'warn');

	const PER_PAGE = 10;
	let ovPage = $state(1);
	let ovCard = $state();
	let selected = $state('');
	let opened = $state(false);
	let phase = $state('pre');
	let section = $state('');
	let statusFilter = $state('');
	let only = $state(false);
	let query = $state('');
	let busy = $state('');
	let panel = $state();

	const rec = $derived(visible.find((r) => r.id === selected) ?? visible[0] ?? null);
	const sections = $derived(sectionsOf(phase));
	const current = $derived(sections.includes(section) ? section : sections[0]);
	const index = $derived(sections.indexOf(current));
	const tasks = $derived(
		rec
			? DEP_TASKS.filter((t) => {
					const x = val(rec, t);
					if (t.phase !== phase || t.group !== current) return false;
					if (!`${t.name} ${t.group}`.toLowerCase().includes(query.trim().toLowerCase())) return false;
					if (manager) {
						if (statusFilter && (x.status || 'Pending') !== statusFilter) return false;
						if (only && ['Completed', 'N/A'].includes(x.status)) return false;
						return true;
					}
					if (statusFilter === 'missing') return !['Completed', 'N/A'].includes(x.status);
					if (statusFilter === 'completed') return x.status === 'Completed';
					if (statusFilter === 'returned') return x.review === 'Returned';
					return true;
				})
			: []
	);

	async function openChecklist(r) {
		selected = r.id;
		opened = true;
		phase = 'pre';
		section = '';
		statusFilter = '';
		await tick();
		panel?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}

	function move(step) {
		const next = index + step;
		if (next >= 0 && next < sections.length) section = sections[next];
		else if (step > 0 && phase === 'pre') {
			phase = 'dep';
			section = '';
		} else if (step < 0 && phase === 'dep') {
			phase = 'pre';
			section = sectionsOf('pre').at(-1);
		}
		panel?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}

	async function change(t, patch, okText = '') {
		if (!rec || busy) return;
		busy = t.id;
		try {
			await setItem(rec.id, t.id, patch);
			if (okText) toast.success(okText);
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			busy = '';
		}
	}

	function answer(t, status) {
		if (status === 'N/A') {
			const reason = prompt('Reason for N/A', val(rec, t).remarks || '');
			if (!reason?.trim()) return;
			return change(t, { status, completed: '', remarks: reason.trim() });
		}
		return change(t, { status, completed: status === 'Completed' ? today : '' });
	}

	async function attach(t, event) {
		const list = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		if (!list.length || !rec) return;
		if (list.some((f) => f.size > 8 * 1024 * 1024 || !(f.type === 'application/pdf' || f.type.startsWith('image/')))) {
			return toast.error('PDF or photos only, maximum 8 MB each.');
		}
		busy = t.id;
		try {
			const paths = await uploadFiles('deployment', list);
			const files = [...(val(rec, t).files ?? []), ...paths.map((path, i) => ({ name: list[i].name, path }))];
			await setItem(rec.id, t.id, { files, review: 'Pending Review', reviewReason: '' });
			toast.success('Evidence attached.');
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			busy = '';
		}
	}

	async function openFile(f) {
		const url = await photoUrl({ bucket: 'hse_uploads', path: f.path });
		if (url) window.open(url, '_blank', 'noopener');
		else toast.error('The file is not available.');
	}

	function returnEvidence(t) {
		const reason = prompt('Reason for return');
		if (reason?.trim()) change(t, { review: 'Returned', reviewReason: reason.trim(), status: 'Pending', completed: '', verified: false });
	}

	async function reset() {
		if (!rec || !confirm('Clear checklist progress and attachments for this assignment?')) return;
		try {
			await resetChecklist(rec);
			toast.success('Checklist reset.');
		} catch (error) {
			toast.error(error?.message ?? String(error));
		}
	}

	let exporting = $state(false);
	async function runExport() {
		exporting = true;
		try {
			await exportDeployments(visible, nameOf, today);
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			exporting = false;
		}
	}

	const details = (t) =>
		[
			t.description,
			manager && t.provider ? `Provided by: ${t.provider}` : '',
			manager && t.soft ? `Softcopy: ${t.soft}` : '',
			manager && t.hard ? `Hardcopy: ${t.hard}` : '',
			t.timeline,
			rec && due(rec, t, today) ? `Due: ${formatDMY(due(rec, t, today))}` : ''
		]
			.filter(Boolean)
			.join('\n');

	const answerNote = (x) =>
		x.status === 'N/A'
			? 'Not applicable — set by HQ'
			: x.verified
				? 'Verified by HQ'
				: x.status === 'Completed'
					? 'Yes — awaiting HQ verification'
					: x.status === 'Pending'
						? 'No — outstanding'
						: 'Not answered';
</script>

{#snippet bar(label, p)}
	<div class="meter">
		<div class="meter-head"><span>{label}</span><b>{p == null ? 'N/A' : `${p}%`}</b></div>
		<div class="meter-track"><span class:done={p === 100} style="width:{p || 0}%"></span></div>
	</div>
{/snippet}

{#snippet sectionNav()}
	<div class="nav">
		<button type="button" class="hse-btn ghost sm" disabled={phase === 'pre' && index === 0} onclick={() => move(-1)}><ChevronLeft size={15} /> Previous</button>
		<span>Section {index + 1} of {sections.length}</span>
		<button type="button" class="hse-btn navy sm" disabled={phase === 'dep' && index === sections.length - 1} onclick={() => move(1)}>
			{index === sections.length - 1 && phase === 'pre' ? 'Next: Deployment' : 'Next Section'} <ChevronRight size={15} />
		</button>
	</div>
	<div class="track" aria-hidden="true">
		{#each sections as g, i (g)}<button type="button" tabindex="-1" class:on={i === index} title={g} onclick={() => (section = g)}></button>{/each}
	</div>
{/snippet}

{#snippet taskCard(t)}
	{@const x = val(rec, t)}
	{@const d = due(rec, t, today)}
	<article class="task" class:yes={x.status === 'Completed'} class:no={x.status === 'Pending'} class:na={x.status === 'N/A'} aria-busy={busy === t.id}>
		<strong>{t.name}</strong>
		{#if details(t)}<p class="desc">{details(t)}</p>{/if}
		<div class="hse-choice" role="group" aria-label="Answer for {t.name}">
			{#each manager ? [['Completed', 'Yes'], ['Pending', 'No'], ['In Progress', 'In progress'], ['N/A', 'N/A']] : [['Completed', 'Yes'], ['Pending', 'No']] as [v, l] (v)}
				<button
					type="button"
					class:on={(x.status || '') === v}
					class:no={v === 'Pending'}
					class:partial={v === 'In Progress'}
					aria-pressed={(x.status || '') === v}
					disabled={busy === t.id || (!manager && x.status === 'N/A')}
					onclick={() => answer(t, v)}>{l}</button
				>
			{/each}
		</div>
		<small class="note" class:ok={x.verified}>{answerNote(x)}{x.completed ? ` · Completed ${formatDMY(x.completed)}` : ''}</small>
		{#if d && d < today && !['Completed', 'N/A'].includes(x.status)}<span class="hse-tag bad">Overdue</span>{/if}

		{#if manager}
			<details open={x.status === 'N/A' || x.status === 'Pending' || Boolean(x.remarks)}>
				<summary>Remarks / N/A Reason</summary>
				<textarea rows="2" value={x.remarks || ''} onchange={(e) => change(t, { remarks: e.currentTarget.value })}></textarea>
			</details>
			{#if phase === 'pre'}
				<div class="checks">
					{#each ['Issued', 'Available on site', 'Required to Purchase'] as k (k)}
						<label><input type="checkbox" checked={Boolean(x[k])} onchange={(e) => change(t, { [k]: e.currentTarget.checked })} /> {k.replace('on site', 'on Site')}</label>
					{/each}
				</div>
			{/if}
			<label class="verify">
				<input
					type="checkbox"
					disabled={x.status !== 'Completed' || busy === t.id}
					checked={Boolean(x.verified)}
					onchange={(e) => change(t, { verified: e.currentTarget.checked, verifiedBy: $sheProfile?.name, verifiedAt: new Date().toISOString() })}
				/>
				HQ Verified
			</label>
		{/if}

		<div class="evidence">
			<div class="files">
				<small>
					{x.review === 'Returned'
						? `Returned: ${x.reviewReason || 'Contact HQ'}`
						: x.review === 'Accepted'
							? 'Evidence accepted'
							: (x.files ?? []).length
								? 'Evidence pending review'
								: 'Optional evidence (PDF / photos)'}
				</small>
				{#each x.files ?? [] as f, i (f.path ?? i)}
					<span class="file">
						<button type="button" class="hse-link-btn" onclick={() => openFile(f)}><Paperclip size={13} /> <span data-no-translate>{f.name}</span></button>
						{#if manager}<button type="button" class="x" aria-label="Remove {f.name}" onclick={() => change(t, { files: x.files.filter((_, j) => j !== i) })}><X size={12} /></button>{/if}
					</span>
				{/each}
			</div>
			<label class="hse-btn ghost sm upload">
				<Paperclip size={14} /> Attach PDF / Photos
				<input type="file" multiple accept="application/pdf,image/*" onchange={(e) => attach(t, e)} disabled={busy === t.id} />
			</label>
		</div>
		{#if manager && (x.files ?? []).length}
			<div class="review">
				<button type="button" class="hse-btn green sm" onclick={() => change(t, { review: 'Accepted', reviewReason: '' }, 'Evidence accepted.')}>Accept Evidence</button>
				<button type="button" class="hse-btn ghost sm" onclick={() => returnEvidence(t)}>Return Evidence</button>
			</div>
		{/if}
	</article>
{/snippet}

<div class="hse-page dep">
	{#if $deploymentError}<p class="hse-notice danger">{$deploymentError}</p>{/if}

	{#if manager}
		<section class="hse-card head">
			<div class="head-row">
				<div>
					<h2 class="hse-card-title"><Rocket size={18} /> SSS Deployment Command Centre</h2>
					<p class="hse-hint">Project readiness and mobilisation. Projects and SSS assignments are linked to Project Management.</p>
				</div>
				<div class="tools">
					<button type="button" class="hse-btn green" onclick={runExport} disabled={exporting || !visible.length}><Download size={16} /> Excel</button>
					<button type="button" class="hse-btn navy" onclick={() => window.print()}><Printer size={16} /> PDF</button>
				</div>
			</div>
			<div class="hse-kpis kpis">
				{#each kpis as [label, n, c], i (label)}
					<div class="hse-kpi left {c}" style="--i:{i}"><span>{label}</span><b>{n}</b></div>
				{/each}
			</div>
		</section>

		<section class="hse-card overview-card" bind:this={ovCard}>
			<h3 class="hse-card-title">Project Deployment Overview</h3>
			<div class="filters">
				<label class="hse-field search"><span>Search</span><span class="icon-input"><Search size={15} /><input placeholder="Project, code or SSS" bind:value={oq} oninput={() => (ovPage = 1)} /></span></label>
				<label class="hse-field"><span>Project</span>
					<select bind:value={op} onchange={() => (ovPage = 1)}><option value="">All projects</option>{#each [...new Map(visible.map((r) => [r.project, r.site]))] as [k, l] (k)}<option value={k}>{l} ({k})</option>{/each}</select>
				</label>
				<label class="hse-field"><span>SSS</span>
					<select bind:value={os} onchange={() => (ovPage = 1)}><option value="">All SSS</option>{#each [...new Map(visible.map((r) => [r.person || 'unassigned', r.person ? nameOf(r) : 'Unassigned']))] as [k, l] (k)}<option value={k}>{l}</option>{/each}</select>
				</label>
				<label class="hse-field"><span>Status</span>
					<select bind:value={ot} onchange={() => (ovPage = 1)}><option value="">All statuses</option>{#each STATUSES as s (s)}<option value={s}>{s}</option>{/each}</select>
				</label>
				<label class="hse-field"><span>Progress</span>
					<select bind:value={og} onchange={() => (ovPage = 1)}><option value="">Any progress</option><option value="zero">0%</option><option value="partial">1–99%</option><option value="full">100%</option></select>
				</label>
				<button type="button" class="hse-btn ghost sm clear" onclick={() => { oq = op = os = ot = og = ''; ovPage = 1; }}>Clear Filters</button>
			</div>

			<div class="overview">
				<div class="ov-head" aria-hidden="true"><span>Project</span><span>Deployment Date</span><span>Pre-Deployment</span><span>Deployment</span><span>Owner / Status</span><span></span></div>
				{#each overview as r, n (r.id)}
					{@const pre = stats(r, 'pre', today)}
					{@const dep = stats(r, 'dep', today)}
					{@const st = overallStatus(r, today)}
					<div class="ov-row" class:active={opened && rec?.id === r.id} class:off-page={Math.ceil((n + 1) / PER_PAGE) !== ovPage}>
						<div class="cell site"><strong data-no-translate>{r.site}</strong><small data-no-translate>{r.project}</small></div>
						<div class="cell"><small class="lbl">Deployment Date</small>{formatDMY(r.start) || '—'}</div>
						{#each [[pre, 'pre', 'Pre-Deployment'], [dep, 'dep', 'Deployment']] as [x, p, label] (p)}
							<div class="cell prog">
								<small class="lbl">{label}</small>
								<b>{x.p == null ? 'Not applicable' : `${x.p}%`}</b>
								{#if x.p != null}<div class="meter-track"><span class:done={x.p === 100} style="width:{x.p}%"></span></div>{/if}
								{#if x.p === 100}
									<small class="ok">All requirements completed</small>
								{:else if x.n}
									<details>
										<summary>Outstanding Items ({x.n - x.c})</summary>
										<ul>{#each DEP_TASKS.filter((t) => t.phase === p && !['Completed', 'N/A'].includes(val(r, t).status)) as t (t.id)}<li>{t.name}</li>{/each}</ul>
									</details>
								{/if}
							</div>
						{/each}
						<div class="cell"><span data-no-translate>{nameOf(r)}</span><span class="hse-tag {tone(st)}">{st === 'Overdue' ? `Overdue (${stats(r, null, today).late})` : st}</span></div>
						<div class="cell act"><button type="button" class="hse-btn navy sm" onclick={() => openChecklist(r)}>Open <ChevronRight size={14} /></button></div>
					</div>
				{:else}
					<p class="hse-empty">{$deploymentState === 'loading' ? 'Loading deployments…' : visible.length ? 'No deployments match the filters.' : 'No active projects with an SSS. Assign the Site Safety Supervisor in Project Management.'}</p>
				{/each}
			</div>
			<div class="pager">
				<Pagination bind:page={ovPage} totalItems={overview.length} pageSize={PER_PAGE} itemLabel="deployments" onchange={() => ovCard?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />
			</div>
		</section>
	{/if}

	{#if !manager || opened}
		<section class="hse-card checklist" bind:this={panel} id="deployment-checklist">
			<div class="head-row">
				<h3 class="hse-card-title">{manager ? 'Project Checklist' : 'My Deployment'}</h3>
				{#if manager}<button type="button" class="hse-btn ghost sm" onclick={() => (opened = false)}><X size={14} /> Close Checklist</button>{/if}
			</div>

			{#if visible.length > 1}
				<label class="hse-field">
					<span>{manager ? 'Deployment' : 'Assignment'}</span>
					<select value={rec?.id ?? ''} onchange={(e) => (selected = e.currentTarget.value)}>
						{#each visible as r (r.id)}<option value={r.id}>{r.project} — {manager ? `${nameOf(r)} — ` : ''}{formatDMY(r.start) || 'no start date'}</option>{/each}
					</select>
				</label>
			{/if}

			{#if !rec}
				<p class="hse-empty">{$deploymentState === 'loading' ? 'Loading…' : 'No deployment assigned. Contact HQ.'}</p>
			{:else}
				<div class="who">
					<b data-no-translate>{rec.site}</b>
					<small data-no-translate>{rec.project} · {formatDMY(rec.start) || 'no start date'}{manager ? ` · ${nameOf(rec)}` : ''}</small>
				</div>
				<div class="progress">
					{#if manager}
						{@render bar('SSS completion', stats(rec, phase, today).p)}
						{@render bar('HQ verification', stats(rec, phase, today).h)}
						<p class="hse-hint">{stats(rec, phase, today).late ? `${stats(rec, phase, today).late} overdue requirements` : 'No overdue requirements'}</p>
					{:else}
						{@render bar('Pre-Deployment', stats(rec, 'pre', today).p)}
						{@render bar('Deployment', stats(rec, 'dep', today).p)}
					{/if}
				</div>
				{#if !manager}
					<p class="hse-notice">Select Yes or No for each requirement. PDF / photo evidence is optional. HQ verifies your answers separately.</p>
				{/if}

				<div class="controls">
					<label class="hse-field"><span>Checklist Type</span>
						<select bind:value={phase} onchange={() => { section = ''; statusFilter = ''; }}>
							{#each PHASES as [k, l] (k)}<option value={k}>{l}</option>{/each}
						</select>
					</label>
					<label class="hse-field"><span>Checklist Section</span>
						<select value={current} onchange={(e) => (section = e.currentTarget.value)}>
							{#each sections as g, i (g)}<option value={g}>{i + 1}. {g}</option>{/each}
						</select>
					</label>
					<label class="hse-field"><span>Find Requirement</span><input bind:value={query} placeholder="Type to filter" /></label>
					<label class="hse-field"><span>{manager ? 'Status Filter' : 'Show'}</span>
						<select bind:value={statusFilter}>
							{#if manager}
								<option value="">All statuses</option>
								{#each ['Pending', 'In Progress', 'Completed', 'N/A'] as v (v)}<option value={v}>{v}</option>{/each}
							{:else}
								<option value="">All requirements</option>
								<option value="missing">Outstanding</option>
								<option value="completed">Completed</option>
								<option value="returned">Returned by HQ</option>
							{/if}
						</select>
					</label>
				</div>
				{#if manager}
					<div class="tools-row">
						<label class="only"><input type="checkbox" bind:checked={only} /> Outstanding Only</label>
						<button type="button" class="hse-btn ghost sm" onclick={reset}><RotateCcw size={14} /> Reset Checklist</button>
					</div>
				{/if}

				{@render sectionNav()}
				<h4 class="section-title">{current}</h4>
				<div class="tasks">
					{#each tasks as t (t.id)}
						{@render taskCard(t)}
					{:else}
						<p class="hse-empty">No requirements here. Change the section or filter.</p>
					{/each}
				</div>
				{@render sectionNav()}
			{/if}
		</section>
	{/if}
</div>

<style>
	.dep {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}

	.head-row {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		justify-content: space-between;
		gap: 10px;
	}

	.head-row .hse-card-title {
		margin: 0;
	}

	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.kpis {
		margin-top: 12px;
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}

	.hse-kpi.green {
		border-top-color: #13786d;
	}

	.hse-kpi.amber {
		border-top-color: var(--bm-amber);
	}

	.hse-kpi.red {
		border-top-color: var(--bm-red);
	}

	.filters {
		display: grid;
		grid-template-columns: minmax(0, 2fr) repeat(4, minmax(0, 1fr)) auto;
		align-items: end;
		gap: 10px;
		margin: 6px 0 14px;
	}

	.icon-input {
		position: relative;
		display: flex;
		align-items: center;
	}

	.icon-input :global(svg) {
		position: absolute;
		left: 10px;
		color: var(--muted);
	}

	.icon-input input {
		width: 100%;
		padding-left: 34px !important;
	}

	.overview-card {
		scroll-margin-top: 80px;
	}

	.overview {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.ov-head,
	.ov-row {
		display: grid;
		grid-template-columns: minmax(0, 1.6fr) minmax(0, 0.9fr) minmax(0, 1.2fr) minmax(0, 1.2fr) minmax(0, 1.2fr) 90px;
		gap: 12px;
		align-items: start;
	}

	.ov-head {
		padding: 10px 14px;
		border: 1px solid transparent;
		border-radius: 10px;
		background: var(--surface-alt);
		color: var(--muted);
		font-size: 12px;
		font-weight: 800;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}

	.ov-row {
		padding: 14px;
		border: 1px solid var(--line-soft);
		border-radius: 12px;
		background: var(--surface);
	}

	.ov-row.off-page {
		display: none;
	}

	.ov-row.active {
		border-color: var(--bm-blue);
		box-shadow: 0 0 0 1px var(--bm-blue);
	}

	.cell {
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
		font-size: 14px;
	}

	.cell small {
		color: var(--muted);
	}

	.cell .lbl {
		display: none;
		font-weight: 700;
		text-transform: uppercase;
		font-size: 11px;
		letter-spacing: 0.04em;
	}

	.cell.prog b {
		color: var(--heading);
		font-size: 17px;
	}

	.cell .ok {
		color: #13786d;
	}

	.cell details summary {
		color: #a16207;
		font-size: 12px;
		font-weight: 700;
		cursor: pointer;
	}

	.cell details ul {
		max-height: 160px;
		margin: 6px 0 0;
		padding-left: 16px;
		overflow-y: auto;
		color: var(--muted);
		font-size: 12px;
	}

	.cell .hse-tag {
		align-self: flex-start;
	}

	.meter {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.meter-head {
		display: flex;
		justify-content: space-between;
		color: var(--heading);
		font-size: 13px;
		font-weight: 700;
	}

	.meter-track {
		height: 7px;
		overflow: hidden;
		border-radius: 8px;
		background: var(--line-soft);
	}

	.meter-track span {
		display: block;
		height: 100%;
		border-radius: 8px;
		background: #0877ba;
		transition: width 0.3s var(--ease);
	}

	.meter-track span.done {
		background: #13786d;
	}

	.who {
		display: flex;
		flex-direction: column;
		margin: 8px 0 10px;
	}

	.who b {
		color: var(--heading);
		font-size: 17px;
	}

	.who small {
		color: var(--muted);
	}

	.progress {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 10px 20px;
		padding: 14px;
		border: 1px solid var(--line-soft);
		border-radius: 12px;
		background: var(--surface-alt);
	}

	.progress .hse-hint {
		grid-column: 1 / -1;
		margin: 0;
	}

	.controls {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 10px;
		margin-top: 14px;
	}

	.tools-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		margin-top: 10px;
	}

	.only {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 14px;
	}

	.nav {
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		gap: 10px;
		margin-top: 14px;
		color: var(--muted);
		font-size: 13px;
	}

	.nav > :first-child {
		justify-self: start;
	}

	.nav > :last-child {
		justify-self: end;
	}

	.track {
		display: flex;
		gap: 4px;
		margin: 10px 0 4px;
	}

	.track button {
		flex: 1;
		height: 5px;
		min-height: 0;
		padding: 0;
		border: 0;
		border-radius: 5px;
		background: var(--line-soft);
	}

	.track button.on {
		background: #167b76;
	}

	.section-title {
		margin: 12px 0 8px;
		padding-bottom: 8px;
		border-bottom: 1px solid var(--line-soft);
		color: var(--heading);
		font-size: 16px;
	}

	.tasks {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.task {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 14px;
		border: 1px solid var(--line-soft);
		border-left: 4px solid var(--line);
		border-radius: 12px;
		background: var(--surface);
	}

	.task[aria-busy='true'] {
		opacity: 0.65;
	}

	.task.yes {
		border-left-color: #13786d;
	}

	.task.no {
		border-left-color: var(--bm-red);
	}

	.task.na {
		border-left-color: var(--muted);
	}

	.task strong {
		color: var(--heading);
		line-height: 1.35;
	}

	.desc {
		margin: 0;
		color: var(--muted);
		font-size: 12.5px;
		line-height: 1.55;
		white-space: pre-wrap;
	}

	.task .hse-choice button {
		min-height: 40px;
	}

	.task > .hse-tag {
		align-self: flex-start;
	}

	.note {
		color: var(--muted);
		font-size: 12px;
	}

	.note.ok {
		color: #13786d;
		font-weight: 700;
	}

	.task details summary {
		color: var(--heading);
		font-size: 13px;
		font-weight: 700;
		cursor: pointer;
	}

	.task details textarea {
		width: 100%;
		margin-top: 6px;
	}

	.checks {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 14px;
		font-size: 13px;
	}

	.checks label,
	.verify {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 13px;
	}

	.verify {
		color: var(--heading);
		font-weight: 700;
	}

	.evidence {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding-top: 10px;
		border-top: 1px solid var(--line-soft);
	}

	.files {
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
	}

	.files small {
		color: var(--muted);
		font-size: 12px;
	}

	.file {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font-size: 13px;
	}

	.file .x {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: var(--mist);
		color: var(--muted);
	}

	.upload {
		position: relative;
		flex-shrink: 0;
		overflow: hidden;
		cursor: pointer;
	}

	.upload input {
		position: absolute;
		inset: 0;
		width: 100%;
		opacity: 0;
		cursor: pointer;
	}

	.review {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	@media (min-width: 1101px) {
		.ov-head,
		.ov-row .cell {
			text-align: center;
		}

		.ov-row .cell .hse-tag {
			align-self: center;
		}

		.ov-row .cell details ul {
			text-align: left;
		}

		.ov-row .act {
			align-items: center;
		}
	}

	@media (max-width: 1100px) {
		.filters {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}

		.filters .search {
			grid-column: 1 / -1;
		}

		.ov-head {
			display: none;
		}

		.ov-row {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.ov-row .site,
		.ov-row .act {
			grid-column: 1 / -1;
		}

		.cell .lbl {
			display: block;
		}

		.act .hse-btn {
			width: 100%;
			justify-content: center;
		}
	}

	@media (max-width: 640px) {
		.kpis {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.filters,
		.controls,
		.progress {
			grid-template-columns: minmax(0, 1fr);
		}

		.filters .clear {
			justify-self: start;
		}

		.ov-row {
			grid-template-columns: minmax(0, 1fr);
		}

		.evidence {
			flex-direction: column;
			align-items: stretch;
		}

		.upload {
			justify-content: center;
		}

		.nav {
			grid-template-columns: 1fr 1fr;
		}

		.nav span {
			grid-column: 1 / -1;
			grid-row: 1;
			text-align: center;
		}

		.task .hse-choice {
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

	@media print {
		.filters,
		.tools,
		.act,
		.upload,
		.review,
		.pager {
			display: none !important;
		}

		.ov-row.off-page {
			display: grid;
		}
	}

	@media (max-width: 640px) {
		.tools {
			width: 100%;
		}

		.tools .hse-btn {
			flex: 1;
		}
	}
</style>