<script>
	import { onMount } from 'svelte';
	import Download from '@lucide/svelte/icons/download';
	import Eye from '@lucide/svelte/icons/eye';
	import FileSearch from '@lucide/svelte/icons/file-search';
	import { requireUser } from '$lib/auth-guard';
	import Modal from '$lib/components/Modal.svelte';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';
	import DateInput from '$lib/components/she/DateInput.svelte';
	import PhotoThumb from '$lib/components/she/PhotoThumb.svelte';
	import { sheProfile, projectList, projectOptions } from '$lib/she/context';
	import { loadProjects } from '$lib/she/projects';
	import { formatDMY, formatDMYTime } from '$lib/she/dates';
	import { matchesSearch, inDateRange } from '$lib/she/table-filter';
	import { exportExcel } from '$lib/she/export';
	import { mytToday } from '$lib/she/deadlines';
	import { RECORD_TYPES, fetchRecords, visibleTo, projectNoOf, mapsUrl, summaryOf, detailsOf, toExport } from '$lib/she/records';
	import { toast } from '$lib/stores/toast';

	const PAGE_SIZE = 10;

	let typeKey = $state('');
	let query = $state('');
	let from = $state('');
	let to = $state('');
	let rows = $state.raw([]);
	let loading = $state(false);
	let error = $state('');
	let page = $state(1);
	let current = $state.raw(null);
	let exporting = $state(false);
	let ready = false;
	let token = 0;

	const type = $derived(RECORD_TYPES.find((t) => t.key === typeKey) ?? null);
	const codes = $derived(new Map($projectList.map((p) => [p.name, p.code])));
	const projectNames = $derived(new Set($projectOptions.map((p) => p.name)));
	const visible = $derived(type ? visibleTo(type.key, rows, $sheProfile, projectNames) : []);
	const listed = $derived(
		visible.filter((r) => inDateRange(r.createdAt, from, to) && matchesSearch([projectNoOf(r, codes), r.site, r.by], query))
	);
	const shown = $derived(pageSlice(listed, page, PAGE_SIZE));
	const detail = $derived(current && type ? detailsOf(type.key, current) : null);

	onMount(async () => {
		if (!(await requireUser())) return;
		ready = true;
		loadProjects();
		if (typeKey) load();
	});

	async function load() {
		const mine = ++token;
		const chosen = RECORD_TYPES.find((t) => t.key === typeKey);
		rows = [];
		error = '';
		page = 1;
		current = null;
		loading = Boolean(chosen);
		if (!chosen || !ready) return;
		try {
			const list = await fetchRecords(chosen);
			if (mine === token) rows = list;
		} catch (e) {
			if (mine === token) error = e?.message ?? String(e);
		} finally {
			if (mine === token) loading = false;
		}
	}

	const firstPage = () => (page = 1);

	function titleOf(r) {
		const day = formatDMY(r.date);
		const stamp = day ? day.slice(0, 2) + day.slice(3, 5) + day.slice(8, 10) : '';
		return [projectNoOf(r, codes) || r.site, type.code, stamp].filter(Boolean).join(' ');
	}

	async function exportAll() {
		if (exporting || !type) return;
		if (!listed.length) return void toast.error('There are no records to export.');
		exporting = true;
		try {
			await exportExcel(
				listed.map((r) => toExport(type, r, codes)),
				`SHE_${type.code}_records_${mytToday()}`
			);
			toast.success(`Exported ${listed.length} record${listed.length === 1 ? '' : 's'}.`);
		} catch (e) {
			toast.error(`Could not export: ${e?.message ?? e}`);
		} finally {
			exporting = false;
		}
	}
</script>

<div class="records">
	<section class="hse-card accent filters" role="search">
		<label class="hse-field">
			<span>e-Form Type</span>
			<select bind:value={typeKey} onchange={load} data-no-validate>
				<option value="">Select e-Form</option>
				{#each RECORD_TYPES as t (t.key)}
					<option value={t.key}>{t.label}</option>
				{/each}
			</select>
		</label>
		<label class="hse-field">
			<span>Project No./Project Name</span>
			<input type="search" placeholder="MP1234" bind:value={query} oninput={firstPage} data-no-validate />
		</label>
		<label class="hse-field">
			<span>From Date</span>
			<DateInput bind:value={from} oninput={firstPage} onchange={firstPage} />
		</label>
		<label class="hse-field">
			<span>To Date</span>
			<DateInput bind:value={to} min={from || undefined} oninput={firstPage} onchange={firstPage} />
		</label>
	</section>

	{#if !type}
		<p class="hse-hint">Please choose an e-Form data.</p>
	{:else if loading}
		<div class="hse-card"><div class="hse-skeleton loading"></div></div>
	{:else if error}
		<p class="hse-notice bad">{error}</p>
	{:else}
		<div class="toolbar">
			<button type="button" class="hse-btn green" onclick={exportAll} disabled={exporting || !listed.length}>
				<Download size={16} /> {exporting ? 'Exporting…' : 'Excel'}
			</button>
		</div>

		{#if !listed.length}
			<div class="hse-card empty"><FileSearch size={26} /><p>No records found.</p></div>
		{/if}

		{#each shown as r (r.id)}
			<article class="hse-card record">
				<header>
					<h3 data-no-translate>{titleOf(r)}</h3>
					<button type="button" class="hse-btn navy sm" onclick={() => (current = r)}><Eye size={14} /> View Details</button>
				</header>
				<dl>
					<div><dt>Project Name</dt><dd data-no-translate>{r.site || '-'}</dd></div>
					<div><dt>Project No.</dt><dd data-no-translate>{projectNoOf(r, codes) || '-'}</dd></div>
					<div><dt>Submitted By</dt><dd data-no-translate>{r.by || '-'}</dd></div>
					<div><dt>Created Date</dt><dd data-no-translate>{formatDMYTime(r.createdAt)}</dd></div>
					<div>
						<dt>Submit Location</dt>
						<dd data-no-translate>
							{#if mapsUrl(r._raw.submit_location)}
								<a href={mapsUrl(r._raw.submit_location)} target="_blank" rel="noopener noreferrer">{r._raw.submit_location}</a>
							{:else}
								{r._raw.submit_location || '-'}
							{/if}
						</dd>
					</div>
					{#each summaryOf(type.key, r) as [name, value] (name)}
						<div><dt>{name}</dt><dd data-no-translate>{value}</dd></div>
					{/each}
				</dl>
			</article>
		{/each}

		<Pagination bind:page totalItems={listed.length} pageSize={PAGE_SIZE} />
	{/if}
</div>

<Modal open={Boolean(detail)} title={current && type ? titleOf(current) : ''} subtitle={type?.label ?? ''} size="lg" onclose={() => (current = null)}>
	{#if detail}
		<div class="detail">
			<dl class="hse-detail">
				<div><dt>Project Name</dt><dd data-no-translate>{current.site || '-'}</dd></div>
				<div><dt>Submitted By</dt><dd data-no-translate>{current.by || '-'}</dd></div>
				<div><dt>Created Date</dt><dd data-no-translate>{formatDMYTime(current.createdAt)}</dd></div>
				{#each detail.fields as [name, value] (name)}
					<div><dt>{name}</dt><dd data-no-translate>{value}</dd></div>
				{/each}
			</dl>

			{#each detail.tables as t (t.title)}
				<section>
					<h4>{t.title}</h4>
					<div class="hse-table-wrap">
						<table class="hse-table">
							<thead>
								<tr>{#each t.head as name (name)}<th>{name}</th>{/each}</tr>
							</thead>
							<tbody>
								{#each t.rows as row, i (i)}
									<tr>{#each row as cell, c (c)}<td><span class="cell-label">{t.head[c]}</span><span data-no-translate>{cell}</span></td>{/each}</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</section>
			{/each}

			{#each detail.files as group (group.title)}
				<section>
					<h4>{group.title}</h4>
					<div class="thumbs">
						{#each group.items as item (item.bucket + item.path)}
							<figure>
								<PhotoThumb {item} size={76} />
								<figcaption>{item.label}</figcaption>
							</figure>
						{/each}
					</div>
				</section>
			{/each}

			{#if detail.signatures.length}
				<section>
					<h4>Signatures</h4>
					<div class="signs">
						{#each detail.signatures as s (s.title)}
							<figure>
								<img src={s.src} alt="Signature of {s.title}" />
								<figcaption><b>{s.title}</b><span data-no-translate>{s.note}</span></figcaption>
							</figure>
						{/each}
					</div>
				</section>
			{/if}
		</div>
	{/if}
	{#snippet footer()}
		<button type="button" class="hse-btn ghost" onclick={() => (current = null)}>Close</button>
	{/snippet}
</Modal>

<style>
	.records {
		display: flex;
		flex-direction: column;
		gap: 14px;
		min-width: 0;
	}

	.filters {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
		gap: 12px;
	}

	.toolbar {
		display: flex;
		align-items: center;
		justify-content: end;
		gap: 10px;
	}

	.loading {
		height: 90px;
	}

	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		color: var(--muted);
	}

	.empty p {
		margin: 0;
	}

	.record header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		margin-bottom: 10px;
	}

	.record h3 {
		margin: 0;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.record header .hse-btn {
		flex-shrink: 0;
	}

	.record dl {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
		gap: 6px 18px;
		margin: 0;
	}

	.record dl div {
		display: flex;
		gap: 6px;
		min-width: 0;
	}

	.record dt {
		flex-shrink: 0;
		color: var(--muted);
		font-weight: 600;
	}

	.record dt::after {
		content: ':';
	}

	.record dd {
		margin: 0;
		min-width: 0;
		color: var(--ink);
		overflow-wrap: anywhere;
	}

	.detail {
		display: flex;
		flex-direction: column;
		gap: 16px;
		min-width: 0;
	}

	.detail .hse-detail {
		margin: 0;
		padding: 0;
	}

	.detail h4 {
		margin: 0 0 8px;
		color: var(--ink);
	}

	.thumbs,
	.signs {
		display: flex;
		flex-wrap: wrap;
		gap: 14px;
	}

	figure {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		margin: 0;
	}

	figcaption {
		display: flex;
		flex-direction: column;
		align-items: center;
		color: var(--muted);
		font-size: 12px;
		text-align: center;
	}

	figcaption b {
		color: var(--ink);
	}

	.signs img {
		width: 180px;
		max-width: 100%;
		height: 80px;
		object-fit: contain;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: #fff;
	}

	.cell-label {
		display: none;
	}

	@media (max-width: 640px) {
		.filters {
			grid-template-columns: 1fr;
		}

		.record dl {
			grid-template-columns: 1fr;
		}

		.detail .hse-detail {
			grid-template-columns: 1fr;
		}

		.detail .hse-table-wrap {
			overflow: visible;
		}

		.detail .hse-table,
		.detail .hse-table tbody,
		.detail .hse-table tr,
		.detail .hse-table td {
			display: block;
			width: 100%;
			min-width: 0;
		}

		.detail .hse-table thead {
			display: none;
		}

		.detail .hse-table tr {
			margin-bottom: 8px;
			padding: 6px 10px;
			border: 1px solid var(--line);
			border-radius: 10px;
		}

		.detail .hse-table td {
			display: flex;
			justify-content: space-between;
			gap: 12px;
			padding: 4px 0;
			border: 0;
			text-align: right;
			white-space: normal;
			overflow-wrap: anywhere;
		}

		.detail .cell-label {
			display: inline;
			flex-shrink: 0;
			color: var(--muted);
			font-weight: 700;
			text-align: left;
		}
	}
</style>