<script>
	import { untrack } from 'svelte';
	import Send from '@lucide/svelte/icons/send';
	import Printer from '@lucide/svelte/icons/printer';
	import FileDown from '@lucide/svelte/icons/file-down';
	import Plus from '@lucide/svelte/icons/plus';
	import Copy from '@lucide/svelte/icons/copy';
	import X from '@lucide/svelte/icons/x';
	import DateInput from '$lib/components/she/DateInput.svelte';
	import DraftNote from '$lib/components/she/DraftNote.svelte';
	import PhotoThumb from '$lib/components/she/PhotoThumb.svelte';
	import { createDraft } from '$lib/she/form-draft.svelte.js';
	import {
		AUTHORITIES,
		AUTHORITY_FIELDS,
		LISTS,
		REPORT_MONTHS,
		blankManual,
		buildReport,
		filledRows,
		resolveManual,
		saveMonthlyReport
	} from '$lib/she/monthly-report';
	import { exportPdf, exportWord } from '$lib/she/monthly-report-export';
	import { formatDMY, formatDMYTime } from '$lib/she/dates';
	import { toast } from '$lib/stores/toast';
	import { validation } from '$lib/validation';

	let { month, owner, project, report, previous, editable, records, onsaved } = $props();

	const copy = (value) => JSON.parse(JSON.stringify(value));
	const emptyRow = (key) => Object.fromEntries(LISTS[key].fields.map(([name]) => [name, '']));
	const fullRows = (key, rows) => (rows?.length ? rows : [{}]).map((row) => ({ ...emptyRow(key), ...row }));
	function start() {
		const values = { ...blankManual(), ...copy(report?.manual ?? {}) };
		for (const name of AUTHORITIES) values.authority[name] ??= {};
		if (editable) for (const key of Object.keys(LISTS)) values[key] = fullRows(key, values[key]);
		return values;
	}

	let manual = $state(untrack(start));
	let date = $state(untrack(() => report?.date ?? ''));
	let designation = $state(untrack(() => report?.designation || owner.position || 'Site Safety Supervisor'));
	let saving = $state(false);
	let exporting = $state('');

	const draft = createDraft(`monthly-report:${untrack(() => month)}`, {
		enabled: () => editable,
		read: () => ({ manual, date }),
		restore: (v) => {
			manual = { ...start(), ...v.manual };
			for (const key of Object.keys(LISTS)) manual[key] = fullRows(key, manual[key]);
			date = v.date ?? '';
		},
		reset: () => {
			manual = start();
			date = report?.date ?? '';
		}
	});
	const track = draft.track;

	const view = $derived(buildReport({ records, month, manual, previous }));
	const head = $derived({
		month,
		projectCode: project?.code ?? '',
		projectName: project?.name ?? '',
		jkkp12: project?.jkkp12 ?? '',
		name: report?.name && !editable ? report.name : owner.name,
		designation,
		date
	});

	function set(section, key, field, value) {
		if (section === 'meetings') manual.meetings = { ...manual.meetings, [field]: value };
		else manual[section] = { ...manual[section], [key]: { ...(manual[section]?.[key] ?? {}), [field]: value } };
	}

	async function submit(event) {
		event.preventDefault();
		if (saving || !project) return;
		saving = true;
		try {
			const saved = await saveMonthlyReport({ month, project, designation, date, manual: resolveManual($state.snapshot(manual), previous) });
			await draft.clear();
			onsaved(saved);
			toast.success('SHE Monthly Report submitted.');
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			saving = false;
		}
	}

	async function run(kind) {
		if (exporting) return;
		exporting = kind;
		try {
			const missing = await (kind === 'word' ? exportWord : exportPdf)(view, head);
			if (missing) toast.info('Some photos could not be loaded and were left out of the report.');
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			exporting = '';
		}
	}
</script>

{#snippet number(value, oninput, label)}
	{#if editable}
		<input class="cell" type="number" min="0" step="any" inputmode="decimal" {value} oninput={(e) => oninput(e.currentTarget.value)} aria-label={label} />
	{:else}{value}{/if}
{/snippet}

{#snippet pair(section, row, label)}
	<td class="num">{@render number(row.cum, (v) => set(section, row.key, 'cum', v), `${label} — Cumulative`)}</td>
	<td class="num">{@render number(row.mon, (v) => set(section, row.key, 'mon', v), `${label} — This Month`)}</td>
	<td class="num">{row.total}</td>
{/snippet}

{#snippet list(key)}
	{@const fields = LISTS[key].fields}
	<table class="report-table">
		<thead><tr><th class="no">No</th>{#each fields as f (f[0])}<th>{f[1]}</th>{/each}{#if editable}<th class="no"></th>{/if}</tr></thead>
		<tbody>
			{#each manual[key] as row, i (i)}
				<tr>
					<td>{i + 1}</td>
					{#each fields as [name, label, type] (name)}
						<td>
							{#if !editable}{type === 'date' ? formatDMY(row[name]) : (row[name] ?? '')}
							{:else if type === 'date'}<DateInput bind:value={row[name]} />
							{:else if type === 'number'}<input class="cell" type="number" min="0" step="1" bind:value={row[name]} aria-label={label} />
							{:else}<input class="cell" bind:value={row[name]} aria-label={label} />{/if}
						</td>
					{/each}
					{#if editable}
						<td><button type="button" class="hse-btn ghost sm" aria-label="Remove row" onclick={() => (manual[key] = manual[key].length > 1 ? manual[key].filter((_, j) => j !== i) : [emptyRow(key)])}><X size={14} /></button></td>
					{/if}
				</tr>
			{:else}
				<tr><td colspan={fields.length + 1}>No records.</td></tr>
			{/each}
		</tbody>
	</table>
	{#if editable}
		<div class="row-actions">
			<button type="button" class="hse-btn ghost sm" onclick={() => (manual[key] = [...manual[key], emptyRow(key)])}><Plus size={14} /> Add Row</button>
			{#if filledRows(previous?.manual[key]).length && !filledRows(manual[key]).length}
				<button type="button" class="hse-btn ghost sm" onclick={() => (manual[key] = fullRows(key, copy(filledRows(previous.manual[key]))))}><Copy size={14} /> Copy From Previous Report</button>
			{/if}
		</div>
	{/if}
{/snippet}

{#snippet album(items)}
	{#each items as item, i (i)}
		<div class="album">
			<b>{item.title}</b>
			<div>{#each item.photos as p, j (j)}<PhotoThumb item={p} size={84} />{:else}<small>No photos.</small>{/each}</div>
		</div>
	{:else}
		<p class="hse-hint">No records for this month.</p>
	{/each}
{/snippet}

{#if editable}<DraftNote {draft} />{/if}
{#if !project}
	<p class="hse-notice warn">
		{editable
			? 'You are not assigned to a project yet. Ask a SHE Admin to set you as the Site Safety Supervisor in Project Management.'
			: 'This Site Safety Supervisor is not assigned to a project.'}
	</p>
{/if}
{#if !editable && !report}
	<p class="hse-notice warn">This Site Safety Supervisor has not submitted a report for this month. Only the linked values are shown.</p>
{/if}

<form class="hse-form" onsubmit={submit} use:validation use:track>
	<div class="hse-grid2">
		<label class="hse-field"><span>Project ID</span><input value={head.projectCode} readonly /></label>
		<label class="hse-field"><span>Project Name</span><input value={head.projectName} readonly /></label>
		<label class="hse-field"><span>JKKP 12 No.</span><input value={head.jkkp12} readonly /></label>
		<label class="hse-field"><span>Prepared By — Name</span><input value={head.name} readonly /></label>
		<label class="hse-field"><span>Prepared By — Designation</span><input value={designation} readonly /></label>
		<label class="hse-field"><span class:req={editable}>Prepared Date</span><DateInput id="report-date" bind:value={date} required={editable} disabled={!editable} message="Prepared Date is required." /></label>
	</div>

	<div class="exports">
		<button type="button" class="hse-btn navy" onclick={() => run('pdf')} disabled={Boolean(exporting)}><Printer size={16} /> {exporting === 'pdf' ? 'Preparing…' : 'Export PDF'}</button>
		<button type="button" class="hse-btn" onclick={() => run('word')} disabled={Boolean(exporting)}><FileDown size={16} /> {exporting === 'word' ? 'Preparing…' : 'Export Word (.docx)'}</button>
		{#if report}<small class="hse-hint">Submitted: <span data-no-translate>{formatDMYTime(report.updatedAt)}</span></small>{/if}
	</div>

	<p class="hse-hint">Section values are read-only and linked from form records.</p>

	<div class="sections" data-no-translate>
		<details class="she-section">
			<summary>1.0 Manpower &amp; Working Days</summary>
			<div class="wide">
				<table class="report-table tight">
					<thead><tr><th>Manpower</th>{#each view.manpower.days as d (d)}<th>{d}</th>{/each}</tr></thead>
					<tbody>
						{#each view.manpower.rows as row (row.label)}<tr><td>{row.label}</td>{#each row.values as v, i (i)}<td>{v}</td>{/each}</tr>{/each}
						<tr class="total"><td>TOTAL</td>{#each view.manpower.total as v, i (i)}<td>{v}</td>{/each}</tr>
					</tbody>
				</table>
			</div>
		</details>

		<details class="she-section">
			<summary>2.0 Lost Time Injury Rate &amp; Manhours</summary>
			<div class="wide">
				<table class="report-table tight">
					<thead><tr><th>Category</th>{#each REPORT_MONTHS as m (m)}<th>{m}</th>{/each}<th>TOTAL</th></tr></thead>
					<tbody>
						{#each view.lti.rows as row (row.label)}
							<tr>
								<td>{row.label}</td>
								{#each row.values as v, i (i)}
									<td>
										{#if row.key === 'lost' && view.lti.asks[i]}
											{@render number(v, (x) => (manual.lost = { ...manual.lost, [view.lti.asks[i]]: x }), `Shift lost ${REPORT_MONTHS[i]}`)}
										{:else}{typeof v === 'number' ? v.toLocaleString('en-MY') : v}{/if}
									</td>
								{/each}
								<td><b>{typeof row.total === 'number' ? row.total.toLocaleString('en-MY') : row.total}</b></td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</details>

		<details class="she-section">
			<summary>3.0 Reactive Indicators</summary>
			<div class="wide">
				<table class="report-table">
					<thead><tr><th>Active Indicators</th><th>Cumulative</th><th>This Month Total</th><th>Total</th></tr></thead>
					<tbody>
						{#each view.reactive as row (row.key)}
							<tr>
								<td>{row.label}</td>
								{#if row.linked}<td class="num">{row.cum}</td><td class="num">{row.mon}</td><td class="num">{row.total}</td>
								{:else}{@render pair('reactive', row, row.label)}{/if}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</details>

		<details class="she-section">
			<summary>4.0 SHE Non-Conformance</summary>
			<div class="wide">
				<table class="report-table">
					<thead><tr><th>Description</th><th>Cumulative</th><th>Reporting Month</th><th>Total</th></tr></thead>
					<tbody>{#each view.nc as row (row.key)}<tr><td>{row.label}</td>{@render pair('nc', row, row.label)}</tr>{/each}</tbody>
				</table>
			</div>
		</details>

		<details class="she-section">
			<summary>5.0 Authority Issued</summary>
			<div class="wide">
				<table class="report-table">
					<thead><tr><th>Authority</th>{#each AUTHORITY_FIELDS as f (f[0])}<th>{f[1]}</th>{/each}</tr></thead>
					<tbody>
						{#each AUTHORITIES as name (name)}
							<tr>
								<td>{name}</td>
								{#each AUTHORITY_FIELDS as [key, label] (key)}
									<td class="num">{@render number(manual.authority?.[name]?.[key] ?? '', (v) => set('authority', name, key, v), `${name} — ${label}`)}</td>
								{/each}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</details>

		<details class="she-section">
			<summary>6.0 Safety Programmes &amp; Activities</summary>
			<div class="wide">
				<table class="report-table">
					<thead><tr><th>Description</th><th>Cumulative</th><th>This Month</th><th>Total To Date</th></tr></thead>
					<tbody>
						<tr class="total"><td colspan="4">Training</td></tr>
						{#each view.programmes.training as row (row.label)}<tr><td>{row.label}</td><td class="num">{row.cum}</td><td class="num">{row.mon}</td><td class="num">{row.total}</td></tr>{/each}
						<tr><td><b>Inspection</b> {view.programmes.inspection.label}</td><td class="num">{view.programmes.inspection.cum}</td><td class="num">{view.programmes.inspection.mon}</td><td class="num">{view.programmes.inspection.total}</td></tr>
						<tr><td><b>Meetings</b> {view.programmes.meetings.label}</td>{@render pair('meetings', view.programmes.meetings, view.programmes.meetings.label)}</tr>
					</tbody>
				</table>
			</div>
		</details>

		<details class="she-section">
			<summary>7.0 SHE Training / Campaign</summary>
			<div class="wide">
				<table class="report-table">
					<thead><tr><th class="no">No</th><th>Description of Training</th><th>Date</th><th>Total Participants</th></tr></thead>
					<tbody>
						{#each view.training as row, i (i)}<tr><td>{i + 1}</td><td>{row.topic}</td><td>{row.date}</td><td class="num">{row.attendees}</td></tr>
						{:else}<tr><td colspan="4">No records for this month.</td></tr>{/each}
					</tbody>
				</table>
			</div>
		</details>

		{#each Object.keys(LISTS) as key (key)}
			<details class="she-section">
				<summary>{LISTS[key].title}</summary>
				<div class="wide">{@render list(key)}</div>
			</details>
		{/each}

		<details class="she-section">
			<summary>12.1 Toolbox Meeting</summary>
			<div class="wide">{@render album(view.tbm)}</div>
		</details>
		<details class="she-section">
			<summary>12.2 Tools, Equipment &amp; Machinery Inspection</summary>
			<div class="wide">{@render album(view.inspections)}</div>
		</details>
		<details class="she-section">
			<summary>12.3 Unsafe Act, Unsafe Condition &amp; Good Practice</summary>
			<div class="wide">
				<table class="report-table">
					<thead><tr><th class="no">No.</th><th>Location</th><th>Findings / Activity</th><th>Photos</th></tr></thead>
					<tbody>
						{#each view.observations as o, i (i)}
							<tr>
								<td>{i + 1}</td>
								<td>{o.location}</td>
								<td><b>Findings:</b> {o.finding}<br /><b>Potential Hazard:</b> {o.hazard || '-'}</td>
								<td>
									<div class="thumbs">{#each o.photos as p, j (j)}<PhotoThumb item={p} size={84} />{/each}</div>
									<b>Activity:</b> {o.activity}<br /><b>Action Taken:</b> {o.action || '-'}
								</td>
							</tr>
						{:else}<tr><td colspan="4">No records for this month.</td></tr>{/each}
					</tbody>
				</table>
			</div>
		</details>
	</div>

	{#if editable}
		<button class="hse-btn navy lg block" disabled={saving || !project}><Send size={17} /> {saving ? 'Submitting…' : report ? 'Update SHE Monthly Report' : 'Submit SHE Monthly Report'}</button>
	{/if}
</form>

<style>
	.exports,
	.row-actions {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 10px;
	}

	.row-actions {
		margin-top: 10px;
	}

	.sections {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.she-section {
		overflow: hidden;
		border: 1px solid var(--line);
		border-radius: 11px;
		background: var(--surface);
	}

	summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 13px 16px;
		border-left: 5px solid #0786b4;
		background: rgba(7, 134, 180, 0.12);
		color: var(--heading);
		font-weight: 800;
		cursor: pointer;
		list-style: none;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	summary::after {
		content: '+';
		font-size: 20px;
		line-height: 1;
	}

	details[open] > summary::after {
		content: '−';
	}

	.wide {
		padding: 12px;
		overflow-x: auto;
	}

	.report-table {
		width: 100%;
		border-collapse: collapse;
		font-size: 14px;
	}

	.report-table th,
	.report-table td {
		padding: 8px 10px;
		border: 1px solid var(--line);
		color: var(--ink);
		text-align: left;
		vertical-align: top;
	}

	.report-table thead th {
		background: #073b70;
		color: #ffffff;
	}

	.report-table tbody tr:nth-child(even) {
		background: var(--surface-alt);
	}

	.report-table .num {
		width: 130px;
		min-width: 92px;
		text-align: right;
	}

	.report-table .no {
		width: 48px;
	}

	.report-table .total td {
		font-weight: 800;
	}

	.tight {
		font-size: 12px;
	}

	.tight th,
	.tight td {
		padding: 6px;
		text-align: center;
		white-space: nowrap;
	}

	.tight th:first-child,
	.tight td:first-child {
		position: sticky;
		left: 0;
		background: var(--surface);
		text-align: left;
	}

	.tight thead th:first-child {
		background: #073b70;
	}

	.cell {
		width: 100%;
		min-width: 72px;
		padding: 7px 9px;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: var(--surface);
		color: var(--ink);
		font: inherit;
	}

	.num .cell {
		text-align: right;
	}

	.album {
		padding: 8px 0;
		border-bottom: 1px solid var(--line-soft);
		color: var(--ink);
		font-size: 14px;
	}

	.album div,
	.thumbs {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin: 6px 0;
	}

    .hse-notice.warn {
        margin: 15px 0;
    }
</style>