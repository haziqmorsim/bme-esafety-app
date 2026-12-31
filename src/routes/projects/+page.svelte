<script>
	import { onMount } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import LayoutGrid from '@lucide/svelte/icons/layout-grid';
	import GanttChart from '@lucide/svelte/icons/chart-gantt';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import Download from '@lucide/svelte/icons/download';
	import Search from '@lucide/svelte/icons/search';
	import { requireUser } from '$lib/auth-guard';
	import Modal from '$lib/components/Modal.svelte';
	import DraftNote from '$lib/components/she/DraftNote.svelte';
	import { createDraft } from '$lib/she/form-draft.svelte.js';
	import DateInput from '$lib/components/she/DateInput.svelte';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';
	import { getSupabase } from '$lib/supabase';
	import { projectList, sheProfile, displayName } from '$lib/she/context';
	import {
		loadProjects,
		saveProject,
		deleteProject,
		PROJECT_ROLES,
		PROJECT_STATUSES,
		PROJECT_TYPES
	} from '$lib/she/projects';
	import { REGIONS } from '$lib/data/regions';
	import { deployments, loadDeployments, stats as depStats } from '$lib/she/deployment';
	import { mytToday } from '$lib/she/deadlines';
	import { formatDMY } from '$lib/she/dates';
	import { toast } from '$lib/stores/toast';
	import { validation, flagInvalid } from '$lib/validation';

	let loading = $state(true);
	let people = $state([]);

	onMount(async () => {
		if (!(await requireUser())) return;
		await loadProjects({ force: true });
		loading = false;
		loadDeployments();
		const supabase = getSupabase();
		const { data } = (await supabase?.from('profiles').select('id, full_name, nickname, email').order('full_name')) ?? {};
		people = (data ?? []).map((p) => ({ id: p.id, name: displayName(p, p.email) }));
	});

	const today = mytToday();
	const in30 = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
	const ending = (p) => p.end && p.end >= today && p.end <= in30 && p.status !== 'Completed';

	let query = $state('');
	let status = $state('');
	let type = $state('');
	let view = $state('cards');
	let page = $state(1);

	const filtered = $derived(
		$projectList.filter(
			(p) =>
				(!status || p.status === status) &&
				(!type || p.type === type) &&
				[p.code, p.name, p.region, p.location, ...p.people.map((x) => x.name), ...p.additional.map((x) => x.name)]
					.join(' ')
					.toLowerCase()
					.includes(query.trim().toLowerCase())
		)
	);

	const kpis = $derived([
		['Total Projects', $projectList.length],
		['Installation', $projectList.filter((p) => p.status === 'Installation').length],
		['Completed', $projectList.filter((p) => p.status === 'Completed').length],
		['Ending Within 30 Days', $projectList.filter(ending).length]
	]);

	function pct(p) {
		if (!p.start || !p.end) return 0;
		const span = Math.max(864e5, Date.parse(p.end) - Date.parse(p.start));
		return Math.max(0, Math.min(100, Math.round(((Date.parse(today) - Date.parse(p.start)) / span) * 100))) || 0;
	}

	let draft = $state(null);
	const autosave = createDraft('project', {
		enabled: () => Boolean(draft && !draft.id),
		read: () => draft,
		restore: (v) => (draft = { ...draft, ...v, people: draft.people.map((x) => ({ ...x, ...(v.people ?? []).find((y) => y.key === x.key) })) }),
		reset: () => (draft = blank())
	});
	const track = autosave.track;
	let saving = $state(false);

	function blank() {
		return {
			id: null,
			code: '',
			name: '',
			type: 'Normal',
			status: 'Planning',
			region: '',
			location: '',
			start: '',
			end: '',
			cidbNotification: '',
			oshcRegistration: '',
			jkkp12: '',
			people: PROJECT_ROLES.map((r) => ({ role: r.label, key: r.key, name: '', start: '', end: '', email: '' })),
			additional: []
		};
	}

	const sameName = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

	function edit(p) {
		draft = JSON.parse(JSON.stringify(p));
	}

	async function save(event) {
		event.preventDefault();
		if (!draft || saving) return;
		const d = draft;
		if (!d.code.trim()) return flagInvalid('#project-code', 'Project ID is required.');
		if (!d.name.trim()) return flagInvalid('#project-name', 'Project Name is required.');
		if ($projectList.some((p) => p.id !== d.id && p.code.toLowerCase() === d.code.trim().toLowerCase())) {
			return flagInvalid('#project-code', 'This Project ID already exists.');
		}
		saving = true;
		try {
			await saveProject({
				...d,
				additional: d.additional.map((a) => ({ ...a, profileId: people.find((x) => sameName(x.name, a.name))?.id ?? '' }))
			});
			toast.success('Project saved.');
			if (!draft.id) autosave.clear();
			draft = null;
			loadDeployments();
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			saving = false;
		}
	}

	async function remove(p) {
		if (!confirm(`Delete ${p.code} — ${p.name}? Historical SHE records keep the project name.`)) return;
		try {
			await deleteProject(p);
			toast.success('Project deleted.');
		} catch (error) {
			toast.error(error?.message ?? String(error));
		}
	}

	async function exportExcel() {
		const mod = await import('exceljs/dist/exceljs.min.js');
		const ExcelJS = mod.default ?? mod;
		const wb = new ExcelJS.Workbook();
		const sheet = wb.addWorksheet('Projects', { views: [{ state: 'frozen', ySplit: 1 }] });
		const cols = ['Project ID', 'Project Name', 'Type', 'Status', 'Region', 'Location', 'Start Date', 'End Date', 'CIDB Notification Number', 'OSH-C Registration Number', 'JKKP 12 Number'];
		for (const r of PROJECT_ROLES) cols.push(r.label, `${r.label} Email`, `${r.label} Start`, `${r.label} End`);
		cols.push('Additional Personnel');
		sheet.columns = cols.map((h) => ({ header: h, key: h, width: Math.max(14, h.length + 2) }));
		for (const p of filtered) {
			const row = {
				'Project ID': p.code,
				'Project Name': p.name,
				Type: p.type,
				Status: p.status,
				Region: p.region,
				Location: p.location,
				'Start Date': formatDMY(p.start),
				'End Date': formatDMY(p.end),
				'CIDB Notification Number': p.cidbNotification ?? '',
				'OSH-C Registration Number': p.oshcRegistration ?? '',
				'JKKP 12 Number': p.jkkp12 ?? '',
				'Additional Personnel': p.additional.map((a) => `${a.designation ? `${a.designation}: ` : ''}${a.name} (${formatDMY(a.start) || '-'} – ${formatDMY(a.end) || '-'})`).join('; ')
			};
			PROJECT_ROLES.forEach((r, i) => {
				row[r.label] = p.people[i]?.name ?? '';
				row[`${r.label} Email`] = p.people[i]?.email ?? '';
				row[`${r.label} Start`] = formatDMY(p.people[i]?.start);
				row[`${r.label} End`] = formatDMY(p.people[i]?.end);
			});
			sheet.addRow(row);
		}
		const head = sheet.getRow(1);
		head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
		head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF073B70' } };
		const buffer = await wb.xlsx.writeBuffer();
		const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
		const a = Object.assign(document.createElement('a'), { href: url, download: `Boilermech-Projects-${today}.xlsx` });
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 3000);
	}
</script>

<div class="hse-page">
	<div class="hse-kpis four">
		{#each kpis as [label, value], i (label)}
			<div class="hse-kpi left" style="--i:{i}"><span>{label}</span><b>{value}</b></div>
		{/each}
	</div>

	<section class="hse-card">
		<div class="toolbar">
			<button type="button" class="hse-btn navy" onclick={() => (draft = blank())}><Plus size={16} /> New Project</button>
		</div>
		<div class="filters">
			<label class="search"><Search size={15} /><input class="hse-input" placeholder="Search projects or personnel" bind:value={query} oninput={() => (page = 1)} /></label>
			<select class="hse-input" bind:value={status} onchange={() => (page = 1)}>
				<option value="">All Statuses</option>
				{#each PROJECT_STATUSES as s (s)}<option value={s}>{s}</option>{/each}
			</select>
			<select class="hse-input" bind:value={type} onchange={() => (page = 1)}>
				<option value="">All Types</option>
				{#each PROJECT_TYPES as t (t)}<option value={t}>{t}</option>{/each}
			</select>
		</div>
	</section>

	<div class="view-row">
		<div class="view-toggle">
			<button type="button" class="hse-btn" class:navy={view === 'cards'} class:ghost={view !== 'cards'} onclick={() => (view = 'cards')}><LayoutGrid size={16} /> <span class="long">Card View</span><span class="short">Card</span></button>
			<button type="button" class="hse-btn" class:navy={view === 'timeline'} class:ghost={view !== 'timeline'} onclick={() => (view = 'timeline')}><GanttChart size={16} /> <span class="long">Timeline View</span><span class="short">Timeline</span></button>
		</div>
		<button type="button" class="hse-btn green" onclick={exportExcel} disabled={!filtered.length}><Download size={16} /> Excel</button>
	</div>

	{#if loading}
		<p class="hse-hint">Loading projects…</p>
	{:else if !filtered.length}
		<p class="hse-empty">No projects found.</p>
	{:else if view === 'cards'}
		<div class="cards">
			{#each pageSlice(filtered, page, 12) as p (p.id)}
				<article class="hse-card project">
					<small data-no-translate>{p.code}{p.type ? ` · ${p.type}` : ''}</small>
					<h3 data-no-translate>{p.name}</h3>
					<strong>{p.status || '—'}</strong>
					{#if p.region || p.location}<p>{[p.region, p.location].filter(Boolean).join(' · ')}</p>{/if}
					<small>{formatDMY(p.start) || '—'} — {formatDMY(p.end) || '—'}</small>
					<div class="bar"><span style="width:{pct(p)}%"></span></div>
					<small>{pct(p)}% Scheduled Time Elapsed</small>
					{#if ending(p)}<p class="ending">Ending within 30 days</p>{/if}
					{#each $deployments.filter((d) => d.project === p.code) as d (d.id)}
						<p class="dep">
							<b>SSS deployment:</b> <span data-no-translate>{d.owner || 'Unassigned'}</span> — Pre: {depStats(d, 'pre', today).p ?? 'N/A'}{depStats(d, 'pre', today).p == null ? '' : '%'} / Deployment: {depStats(d, 'dep', today).p ?? 'N/A'}{depStats(d, 'dep', today).p == null ? '' : '%'}
						</p>
					{/each}
					<dl>
						{#each p.people as x (x.key)}
							<div><dt>{x.role}:</dt><dd data-no-translate>{x.name || '—'}</dd></div>
						{/each}
						{#each p.additional as a, i (i)}
							<div><dt>{a.designation || 'Personnel'}:</dt><dd data-no-translate>{a.name}</dd></div>
						{/each}
					</dl>
					<div class="actions">
						<button type="button" class="hse-btn navy sm" onclick={() => edit(p)}><Pencil size={14} /> Edit</button>
						<button type="button" class="hse-btn red sm" onclick={() => remove(p)}><Trash2 size={14} /> Delete</button>
					</div>
				</article>
			{/each}
		</div>
		<Pagination bind:page totalItems={filtered.length} pageSize={12} itemLabel="projects" />
	{:else}
		<section class="hse-card timeline">
			{#each pageSlice(filtered, page, 20) as p (p.id)}
				<div class="tl-row">
					<div class="tl-name"><b data-no-translate>{p.code}</b> <span data-no-translate>{p.name}</span><small>{p.status} · {formatDMY(p.start) || '—'} — {formatDMY(p.end) || '—'}</small></div>
					<div class="tl-track"><span style="width:{pct(p)}%"></span><em>{pct(p)}%</em></div>
					<span class="actions">
						<button type="button" class="hse-btn ghost sm" onclick={() => edit(p)} aria-label="Edit {p.code}"><Pencil size={14} /></button>
					</span>
				</div>
			{/each}
			<Pagination bind:page totalItems={filtered.length} pageSize={20} itemLabel="projects" />
		</section>
	{/if}
</div>

<Modal open={Boolean(draft)} title={draft?.id ? `Edit ${draft.code}` : 'New Project'} size="xl" busy={saving} onclose={() => (draft = null)}>
	{#if draft}
		{#if !draft.id}<DraftNote draft={autosave} />{/if}
		<form id="project-form" class="hse-form" onsubmit={save} use:validation use:track>
			<h3 class="hse-card-title">Project Information</h3>
			<div class="hse-grid2">
				<label class="hse-field"><span class="req">Project ID</span><input id="project-code" bind:value={draft.code} required readonly={Boolean(draft.id)} data-label="Project ID" /></label>
				<label class="hse-field"><span class="req">Project Name</span><input id="project-name" bind:value={draft.name} required readonly={Boolean(draft.id)} data-label="Project Name" /></label>
				<label class="hse-field"><span>Project Type</span>
					<select bind:value={draft.type}><option value="">Select</option>{#each PROJECT_TYPES as t (t)}<option value={t}>{t}</option>{/each}</select>
				</label>
				<label class="hse-field"><span>Status</span>
					<select bind:value={draft.status}><option value="">Select</option>{#each PROJECT_STATUSES as s (s)}<option value={s}>{s}</option>{/each}</select>
				</label>
				<label class="hse-field"><span>Region</span>
					<select bind:value={draft.region}><option value="">Select</option>{#each REGIONS as r (r)}<option value={r}>{r}</option>{/each}</select>
				</label>
				<label class="hse-field"><span>Location</span><input bind:value={draft.location} /></label>
				<label class="hse-field"><span class:req={!draft.id}>Start Date</span><DateInput bind:value={draft.start} required={!draft.id} message="Start Date is required." /></label>
				<label class="hse-field"><span class:req={!draft.id}>End Date</span><DateInput bind:value={draft.end} required={!draft.id} min={draft.start || undefined} message="End Date is required." /></label>
				<label class="hse-field"><span>CIDB Notification Number</span><input bind:value={draft.cidbNotification} /></label>
				<label class="hse-field"><span>JKKP 12 Number</span><input bind:value={draft.jkkp12} /></label>
			</div>
			<p class="hse-hint">The Site Safety Supervisor below is linked to SSS Deployment Management; CIDB, OSH-C and JKKP 12 details appear in the SHE Audit.</p>

			<h3 class="hse-card-title">Person In Charge</h3>
			{#each draft.people as x (x.key)}
				<div class="person">
					<strong>{x.role}</strong>
					<div class="person-grid" class:five={x.key === 'project_engineer'}>
						<label class="hse-field"><span>Name</span><input bind:value={x.name} list="project-people" /></label>
						<label class="hse-field"><span>Email Address</span><input type="email" placeholder="name@company.com" bind:value={x.email} data-label="{x.role} email" data-message="Enter a valid email address." /></label>
						{#if x.key === 'project_engineer'}<label class="hse-field"><span>OSH-C Registration Number</span><input bind:value={draft.oshcRegistration} /></label>{/if}
						<label class="hse-field"><span>Start Date</span><DateInput bind:value={x.start} /></label>
						<label class="hse-field"><span>End Date</span><DateInput bind:value={x.end} min={x.start || undefined} /></label>
					</div>
				</div>
			{/each}

			<h3 class="hse-card-title">Additional Personnel</h3>
			{#each draft.additional as a, i (i)}
				<div class="person-grid extra">
					<label class="hse-field"><span class="req">Designation</span><input bind:value={a.designation} required data-label="Designation" /></label>
					<label class="hse-field"><span class="req">Name</span><input bind:value={a.name} required list="project-people" data-label="Name" /></label>
					<label class="hse-field"><span>Start Date</span><DateInput bind:value={a.start} /></label>
					<label class="hse-field"><span>End Date</span><DateInput bind:value={a.end} min={a.start || undefined} /></label>
					<button type="button" class="hse-btn ghost" onclick={() => (draft.additional = draft.additional.filter((_, j) => j !== i))}>Remove</button>
				</div>
			{/each}
			<div><button type="button" class="hse-btn ghost sm" onclick={() => (draft.additional = [...draft.additional, { designation: '', name: '', profileId: '', start: '', end: '' }])}><Plus size={14} /> Add Personnel</button></div>
			<datalist id="project-people">{#each people as x (x.id)}<option value={x.name}></option>{/each}</datalist>
		</form>
	{/if}
	{#snippet footer()}
		<button type="button" class="hse-btn ghost" onclick={() => (draft = null)} disabled={saving}>Cancel</button>
		<button type="submit" form="project-form" class="hse-btn navy" disabled={saving}>{saving ? 'Saving…' : 'Save Project'}</button>
	{/snippet}
</Modal>

<style>
	.hse-kpis.four {
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}

    .hse-btn.sm {
        width: 50%;
    }

	.toolbar,
	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
	}

	.view-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
	}

	.view-toggle .short {
		display: none;
	}

	.view-toggle {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 10px;
	}

	.filters {
		display: grid;
		grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr);
		margin-top: 12px;
	}

	.search {
		position: relative;
		display: flex;
		align-items: center;
	}

	.search :global(svg) {
		position: absolute;
		left: 10px;
		color: var(--muted);
	}

	.search input {
		padding-left: 32px;
	}

	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
		gap: 14px;
	}

	.project {
		display: flex;
		flex-direction: column;
		gap: 6px;
		border-top: 4px solid #0786b4;
	}

	.project .dep {
		margin: 2px 0;
		color: var(--ink);
		font-size: 13px;
	}

	.project h3 {
		margin: 0;
		color: var(--heading);
		font-size: 17px;
	}

	.project small {
		color: var(--muted);
	}

	.project p {
		margin: 0;
		color: var(--muted);
		font-size: 13px;
	}

	.bar,
	.tl-track {
		position: relative;
		height: 8px;
		border-radius: 8px;
		background: var(--mist-2, #dce8f0);
	}

	.bar span,
	.tl-track span {
		display: block;
		height: 8px;
		border-radius: 8px;
		background: #087ca7;
	}

	.ending {
		color: #a16207 !important;
		font-weight: 700;
	}

	dl {
		display: flex;
		flex-direction: column;
		gap: 3px;
		margin: 6px 0;
	}

	dl div {
		display: flex;
		gap: 6px;
		font-size: 13px;
	}

	dt {
		color: var(--muted);
	}

	dd {
		margin: 0;
		color: var(--ink);
		font-weight: 600;
	}

	.actions {
		display: flex;
		gap: 8px;
		margin-top: auto;
	}

	.timeline {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.tl-row {
		display: grid;
		grid-template-columns: minmax(0, 2fr) minmax(0, 3fr) auto;
		align-items: center;
		gap: 12px;
		padding: 8px 0;
		border-bottom: 1px solid var(--line-soft);
	}

	.tl-name {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.tl-name small {
		color: var(--muted);
	}

	.tl-track em {
		position: absolute;
		top: 10px;
		right: 0;
		color: var(--muted);
		font-size: 11px;
		font-style: normal;
	}

	.person {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 12px;
		border-radius: 12px;
		background: var(--surface-alt);
	}

	.person strong {
		color: var(--heading);
	}

	.person-grid {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		align-items: end;
		gap: 10px;
	}

	.person-grid.five {
		grid-template-columns: repeat(5, minmax(0, 1fr));
	}

	.person-grid.extra {
		grid-template-columns: repeat(4, minmax(0, 1fr)) auto;
	}

	@media (max-width: 900px) {
		.hse-kpis.four,
		.person-grid,
		.person-grid.five,
		.person-grid.extra {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.filters {
			grid-template-columns: minmax(0, 1fr);
		}

		.tl-row {
			grid-template-columns: minmax(0, 1fr) auto;
		}

		.tl-track {
			grid-column: 1 / -1;
			grid-row: 2;
		}
	}

	@media (max-width: 560px) {
		.view-row {
			gap: 8px;
		}

		.view-toggle {
			flex-wrap: nowrap;
			gap: 6px;
		}

		.view-row .hse-btn {
			gap: 6px;
			padding: 0 10px;
			font-size: 13px;
		}

		.view-toggle .long {
			display: none;
		}

		.view-toggle .short {
			display: inline;
		}

		.person-grid,
		.person-grid.five,
		.person-grid.extra {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>