<script>
	import { onMount } from 'svelte';
	import FileSpreadsheet from '@lucide/svelte/icons/file-spreadsheet';
	import FileText from '@lucide/svelte/icons/file-text';
	import Download from '@lucide/svelte/icons/download';
	import { requireUser } from '$lib/auth-guard';
	import { records, loadModules, loadState, MODULES, MODULE_KEYS, filterBySite } from '$lib/hse/data';
	import { selectedSite, selectedArea, ALL_SITES } from '$lib/hse/context';
	import { exportRows, exportCsv, exportExcel, exportPdf, flatten, categoryCounts } from '$lib/hse/export';
	import DateInput from '$lib/components/hse/DateInput.svelte';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';
	import { toast } from '$lib/stores/toast';

	onMount(async () => {
		if (!(await requireUser())) return;
		loadModules(MODULE_KEYS);
	});

	const OPTIONS = [
		['All', 'All modules', MODULE_KEYS],
		['UAUC', 'UAUC', ['uauc']],
		['PTW', 'Permit To Work', ['ptw']],
		['Incident', 'Incident / Accident', ['inc']],
		['Inspection', 'HSE Inspection', ['insp']],
		['Training', 'HSE Training', ['trn']],
		['Hazard', 'Hazards & suggestions', ['haz']],
		['TBM', 'Toolbox Meeting', ['tbm']],
		['PPE', 'Weekly PPE Checklist', ['ppe']],
		['Housekeeping', 'Housekeeping Inspection', ['hk']],
		['SWO', 'Stop Work Order', ['swo']],
		['Manhours', 'Manhours & Manpower', ['mh']],
		['SHE Audit', 'SHE Audit', ['sheaudit']]
	];

	let mod = $state('All');
	let from = $state('');
	let to = $state('');
	let busy = $state(false);

	const keys = $derived(OPTIONS.find((o) => o[0] === mod)[2]);
	const loading = $derived(keys.some((k) => $loadState[k] !== 'ready'));
	const scoped = $derived(
		Object.fromEntries(
			keys.map((k) => [
				k,
				(k === 'haz' ? ($records.haz ?? []) : filterBySite($records[k], $selectedSite, $selectedArea)).filter(
					(r) => (!from || String(r.date) >= from) && (!to || String(r.date) <= to)
				)
			])
		)
	);
	const data = $derived(exportRows(scoped, keys));
	const counts = $derived(Object.entries(categoryCounts(data)).sort((a, b) => b[1] - a[1]));
	const max = $derived(Math.max(1, ...counts.map((c) => c[1])));
	let previewPage = $state(1);
	const preview = $derived(pageSlice(data, previewPage, 20).map(flatten));
	const previewKey = $derived(`${data.length}:${mod}`);
	$effect(() => {
		previewKey;
		previewPage = 1;
	});
	const name = $derived(
		`Boilermech-HSE-${mod.replace(/\W+/g, '-')}-${$selectedSite === ALL_SITES ? 'All-Sites' : $selectedSite.replace(/\W+/g, '-')}-${new Date().toISOString().slice(0, 10)}`
	);

	async function excel() {
		busy = true;
		try {
			await exportExcel(data, name);
			toast.success('Excel file downloaded.');
		} catch (error) {
			toast.error('Excel export failed. A CSV file was downloaded instead.');
			exportCsv(data, name);
		} finally {
			busy = false;
		}
	}

	function pdf() {
		if (!exportPdf(data, name)) toast.info('Allow pop-ups for this site to open the PDF report.');
	}

	function csv() {
		exportCsv(data, name);
		toast.success('CSV file downloaded.');
	}
</script>

<div class="hse-page">
	<div class="hse-head">
		<div>
			<h1>HSE Data Export Centre</h1>
			<p class="hse-sub">Export records as Excel, CSV or printable PDF with a category graph. Excel includes chart-ready summary sheets.</p>
		</div>
	</div>

	<section class="hse-card accent">
		<div class="hse-fields three">
			<label class="hse-field"><span>Module</span>
				<select bind:value={mod}>{#each OPTIONS as [key, label] (key)}<option value={key}>{label}</option>{/each}</select>
			</label>
			<label class="hse-field"><span>From date</span><DateInput bind:value={from} /></label>
			<label class="hse-field"><span>To date</span><DateInput bind:value={to} /></label>
		</div>
		<p class="hse-hint scope">
			Site and area follow the selection at the top of the page ({$selectedSite}{$selectedArea !== 'All Areas' ? ' · ' + $selectedArea : ''}). Hazards are exported for every site.
		</p>
		<h3 class="count">{loading ? 'Loading…' : `${data.length} matching record${data.length === 1 ? '' : 's'}`}</h3>
		<div class="row">
			<button type="button" class="hse-btn" onclick={excel} disabled={busy || !data.length}><FileSpreadsheet size={16} /> Download Excel</button>
			<button type="button" class="hse-btn navy" onclick={pdf} disabled={!data.length}><FileText size={16} /> PDF + Graph</button>
			<button type="button" class="hse-btn ghost" onclick={csv} disabled={!data.length}><Download size={16} /> Download CSV</button>
		</div>
	</section>

	<section class="hse-card">
		<h2>Category breakdown</h2>
		{#each counts.slice(0, 15) as [label, n], i (label)}
			<div class="bar-row" style="--i:{i}">
				<span class="bar-label">{label}</span>
				<span class="bar"><span style="width:{Math.max(2, (n / max) * 100)}%"></span></span>
				<b>{n}</b>
			</div>
		{:else}
			<p class="hse-empty">No records.</p>
		{/each}
	</section>

	<section class="hse-card">
		<h2>Preview</h2>
		<div class="hse-table-wrap preview">
			<table class="hse-table">
				<thead><tr>{#each ['Module', 'ID', 'Date', 'Site', 'Area', 'Status', 'Classification', 'Category', 'Description'] as h (h)}<th>{h}</th>{/each}</tr></thead>
				<tbody>
					{#each preview as r, i (i)}
						<tr>
							{#each ['Module', 'ID', 'Date', 'Site', 'Area', 'Status', 'Classification', 'Category', 'Description'] as h (h)}
								<td class:clip={h === 'Description'} class:nowrap={h === 'Date'}>{r[h] || '-'}</td>
							{/each}
						</tr>
					{:else}
						<tr><td colspan="9" class="hse-empty">No records.</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
		<Pagination bind:page={previewPage} totalItems={data.length} pageSize={20} />
		<p class="hse-hint note">Photos are not embedded in exports; exports are not a database backup (use Audit, Backup &amp; Setup for that).</p>
	</section>
</div>

<style>
	.scope {
		margin-top: 10px;
	}

	.count {
		margin: 14px 0 10px;
		color: var(--heading);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.bar-row {
		display: grid;
		grid-template-columns: minmax(120px, 260px) 1fr 40px;
		align-items: center;
		gap: 10px;
		margin: 8px 0;
		font-size: 13px;
		animation: hse-rise 0.35s var(--ease) both;
		animation-delay: calc(var(--i) * 30ms);
	}

	.bar-label {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.bar {
		height: 12px;
		overflow: hidden;
		border-radius: 999px;
		background: var(--mist-2);
	}

	.bar span {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: linear-gradient(90deg, var(--bm-cyan), var(--bm-blue));
		animation: grow 0.8s var(--ease) both;
		transform-origin: left;
	}

	@keyframes grow {
		from {
			transform: scaleX(0);
		}
	}

	.preview td {
		min-width: 90px;
	}

	.clip {
		max-width: 320px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.note {
		margin-top: 10px;
	}

	@media (max-width: 640px) {
		.bar-row {
			grid-template-columns: 110px 1fr 32px;
		}
	}
</style>