<script>
	import History from '@lucide/svelte/icons/history';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import ImageOff from '@lucide/svelte/icons/image-off';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import PhotoThumb from '$lib/components/she/PhotoThumb.svelte';
	import PhotoCompareModal from '$lib/components/she/PhotoCompareModal.svelte';
	import TableFilter from '$lib/components/she/TableFilter.svelte';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';
	import { formatDMY, formatDMYTime, isIsoDate } from '$lib/she/dates';
	import { sheProfile } from '$lib/she/context';
	import { photoChecks, loadPhotoChecks, canReviewPhotos, QUALITY_LABELS } from '$lib/she/photo-check';
	import Download from '@lucide/svelte/icons/download';
	import { exportExcel } from '$lib/she/export';
	import { mytToday } from '$lib/she/deadlines';
	import { matchesSearch, inDateRange } from '$lib/she/table-filter';
	import { toast } from '$lib/stores/toast';

	/**
	 * @type {{
	 *   rows: any[], cols: any[], title?: string, loading?: boolean, error?: string,
	 *   pageSize?: number, empty?: string, actions?: any, statusClass?: (v: any) => string,
	 *   photoCheck?: string, exportName?: string, showTotal?: boolean, dateOf?: (row: any) => string
	 * }}
	 */
	let {
		rows = [],
		cols = [],
		title = 'Recent Records',
		loading = false,
		error = '',
		pageSize = 20,
		empty = 'No records yet for this site and area.',
		actions = undefined,
		photoCheck = '',
		exportName = '',
		showTotal = true,
		dateOf = (row) => row.date || row.createdAt,
		statusClass = (v) => (/open|pending|overdue|unsatisfactory/i.test(String(v)) ? 'bad' : /closed|lifted|approved|active|satisfactory|submitted/i.test(String(v)) ? 'ok' : 'info')
	} = $props();

	let page = $state(1);
	let card = $state();
	let query = $state('');
	let from = $state('');
	let to = $state('');
	const filtering = $derived(Boolean(query.trim() || from || to));
	const filtered = $derived(
		filtering ? rows.filter((row) => inDateRange(dateOf(row), from, to) && matchesSearch(searchText(row), query)) : rows
	);
	const visible = $derived(pageSlice(filtered, page, pageSize));

	const listKey = $derived(`${filtered.length}:${filtered[0]?.id ?? ''}`);
	$effect(() => {
		listKey;
		page = 1;
	});

	function changedPage() {
		const top = card?.getBoundingClientRect().top ?? 0;
		if (top < 0) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}

	const DATE_KEYS = /^(date|time|due|when|issued|validfrom|validto|expiry)$/i;
	const ONE_LINE = /^(\d{2}-\d{2}-\d{4}( \d{2}:\d{2}(:\d{2})?)?|\d{4}-\d{2}(-\d{2})?|\d{1,2}:\d{2}(\s?[AP]M)?)$/i;
	const oneLine = (col, text) => Boolean(col.nowrap) || DATE_KEYS.test(col.key) || ONE_LINE.test(String(text).trim());

	const canReview = $derived(Boolean(photoCheck) && canReviewPhotos($sheProfile));
	const checks = $derived(canReview ? ($photoChecks[photoCheck] ?? {}) : {});
	const pendingCount = $derived(rows.filter((r) => checks[String(r.id)]?.flagged && checks[String(r.id)].status === 'pending').length);
	const poorCount = $derived(rows.filter((r) => checks[String(r.id)]?.quality_flagged).length);
	let openId = $state(null);
	const openCheck = $derived(openId == null ? null : (checks[openId] ?? null));

	$effect(() => {
		if (canReview) loadPhotoChecks(photoCheck, { force: true });
	});

	let exporting = $state(false);
	async function exportAll() {
		if (exporting) return;
		exporting = true;
		try {
			await exportExcel(filtered.map((r) => ({ _module: exportName, ...r })), `Boilermech-${exportName.replace(/[^A-Za-z0-9]+/g, '-')}-${mytToday()}`);
		} catch (e) {
			toast.error(e?.message ?? 'Could not export.');
		} finally {
			exporting = false;
		}
	}

	const ALERT_TEXT = { pending: 'Similar photo', confirmed: 'Re-used photo', dismissed: 'Cleared' };

	function value(row, col) {
		if (col.format) return col.format(row);
		const v = row[col.key];
		if (v == null || v === '') return '-';
		if (Array.isArray(v)) return `${v.length} item${v.length === 1 ? '' : 's'}`;
		if (typeof v === 'number') return v.toLocaleString('en-MY');
		if (typeof v === 'string' && isIsoDate(v)) return v.length > 10 ? formatDMYTime(v) : formatDMY(v);
		return String(v);
	}

	function searchText(row) {
		return [...cols.filter((col) => col.type !== 'photo').flatMap((col) => [value(row, col), col.sub?.(row)]), row.site, row.area, row.by];
	}
</script>

<section class="hse-card records" class:cards={rows.length > 0} bind:this={card}>
	<div class="hse-table-head">
		<h3 class="hse-card-title">
			<History size={18} /> {title}{#if showTotal && !loading}<span class="total">({rows.length} total)</span>{/if}
			{#if pendingCount}
				<span class="flag-count"><TriangleAlert size={13} /> {pendingCount} Similar Photo{pendingCount === 1 ? '' : 's'} to Review</span>
			{/if}
			{#if poorCount}
				<span class="flag-count poor"><ImageOff size={13} /> {poorCount} Unclear Photo{poorCount === 1 ? '' : 's'}</span>
			{/if}
		</h3>
		<TableFilter bind:query bind:from bind:to />
	</div>

	{#if error}
		<p class="hse-notice danger">{error}</p>
	{/if}

	<div class="hse-table-wrap">
		<table class="hse-table">
			<thead>
				<tr>
					{#each cols as col (col.key)}
						<th class:num={col.type === 'num'} class:datecol={oneLine(col, '')}>{col.label}</th>
					{/each}
					{#if actions}<th>Action</th>{/if}
				</tr>
			</thead>
			<tbody>
				{#if loading && !rows.length}
					{#each [0, 1, 2] as i (i)}
						<tr>
							{#each cols as col (col.key)}
								<td><span class="hse-skeleton" style="display:block;width:{60 + ((i * 17) % 30)}%"></span></td>
							{/each}
							{#if actions}<td></td>{/if}
						</tr>
					{/each}
				{:else}
					{#each visible as row, i (row.id ?? i)}
						<tr class="row-in" style="--i:{i}">
							{#each cols as col (col.key)}
								<td data-label={col.label} class:num={col.type === 'num'} class:photo={col.type === 'photo'} class:clipcol={col.clip} class:datecell={oneLine(col, '')}>
									{#if col.type === 'photo'}
										{@const list = row[col.key] ?? []}
										{@const check = checks[String(row.id)]}
										{#if list.length}
											<span class="thumbs">
												{#each list.slice(0, 3) as item (item.path)}
													<PhotoThumb {item} />
												{/each}
												{#if list.length > 3}<span class="more">+{list.length - 3}</span>{/if}
											</span>
										{:else}
											-
										{/if}
										{#if check?.quality_flagged}
											{#each check.quality_issues ?? [] as issue (issue)}
												<span class="poor-photo"><ImageOff size={13} /> <span>{QUALITY_LABELS[issue] ?? issue}</span></span>
											{/each}
										{/if}
										{#if check?.flagged}
											<button
												type="button"
												class="sim-alert {check.status}"
												title="{check.score ?? '-'}% similar to the photo from {formatDMY(check.compared_date) || 'an earlier day'}. Click to compare."
												onclick={() => (openId = String(row.id))}
											>
												{#if check.status === 'dismissed'}<CircleCheck size={13} />{:else}<TriangleAlert size={13} />{/if}
												{ALERT_TEXT[check.status] ?? 'Similar photo'}
											</button>
										{/if}
									{:else if col.type === 'status'}
										<span class="hse-tag {statusClass(row[col.key])}">{value(row, col)}</span>
									{:else}
										{@const text = value(row, col)}
										<span class:clip={col.clip} class:nowrap={oneLine(col, text)}>{text}</span>
										{#if col.sub && col.sub(row)}<div class="sub">{col.sub(row)}</div>{/if}
									{/if}
								</td>
							{/each}
							{#if actions}<td class="actions" data-label="Action">{@render actions(row)}</td>{/if}
						</tr>
					{:else}
						<tr><td colspan={cols.length + (actions ? 1 : 0)} class="hse-empty">{filtering ? 'No records match the search or dates.' : empty}</td></tr>
					{/each}
				{/if}
			</tbody>
		</table>
	</div>

	{#if !(loading && !rows.length)}
		<Pagination bind:page totalItems={filtered.length} {pageSize} onchange={changedPage} />
	{/if}

	{#if exportName}
		<div class="export-row">
			<button type="button" class="hse-btn green" onclick={exportAll} disabled={exporting || !filtered.length}>
				<Download size={16} /> {exporting ? 'Exporting…' : 'Excel'}
			</button>
		</div>
	{/if}
</section>

{#if photoCheck}
	<PhotoCompareModal open={openCheck != null} check={openCheck} {canReview} onclose={() => (openId = null)} />
{/if}

<style>
	.records {
		animation-delay: 120ms;
	}

	.total {
		margin-left: 4px;
		color: var(--muted);
		font-size: 13px;
		font-weight: 600;
	}

	.export-row {
		display: flex;
		justify-content: flex-end;
		margin-top: 14px;
		padding-top: 14px;
		border-top: 1px solid var(--line-soft);
	}

	.flag-count {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 2px 9px;
		border-radius: 999px;
		background: var(--danger-bg);
		color: var(--danger);
		font-size: 12px;
		font-weight: 800;
	}

	.sim-alert {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		margin: 4px 0 0 6px;
		padding: 3px 9px;
		border: 1px solid transparent;
		border-radius: 999px;
		font: inherit;
		font-size: 11.5px;
		font-weight: 800;
		white-space: nowrap;
		cursor: pointer;
		vertical-align: middle;
		transition: transform 0.15s var(--ease);
	}

	.flag-count.poor {
		background: var(--warn-bg);
		color: var(--warn);
	}

	.poor-photo {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		margin: 4px 0 0 6px;
		padding: 3px 9px;
		border-radius: 999px;
		background: var(--warn-bg);
		color: var(--warn);
		font-size: 11.5px;
		font-weight: 800;
		white-space: nowrap;
		vertical-align: middle;
	}

	.sim-alert:hover {
		transform: translateY(-1px);
	}

	.sim-alert.pending {
		background: var(--danger-bg);
		border-color: var(--danger);
		color: var(--danger);
		animation: sim-pulse 1.8s ease-in-out infinite;
	}

	.sim-alert.confirmed {
		background: var(--danger-solid);
		color: #fff;
	}

	.sim-alert.dismissed {
		background: transparent;
		border-color: var(--line-strong);
		color: var(--muted);
	}

	@keyframes sim-pulse {
		0%,
		100% {
			box-shadow: 0 0 0 0 rgba(220, 38, 38, 0.35);
		}
		50% {
			box-shadow: 0 0 0 4px rgba(220, 38, 38, 0);
		}
	}

	.records {
		scroll-margin-top: 80px;
	}

	th.datecol {
		min-width: 92px;
	}

	td.photo {
		text-align: center;
		white-space: nowrap;
	}

	.thumbs {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}

	.more {
		color: var(--muted);
		font-size: 12px;
		font-weight: 700;
	}

	.clip {
		display: -webkit-box;
		max-width: 340px;
		overflow: hidden;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
	}

	.nowrap {
		white-space: nowrap;
	}

	.sub {
		margin-top: 2px;
		color: var(--muted);
		font-size: 11.5px;
	}

	.actions {
		white-space: nowrap;
	}

	.row-in {
		animation: hse-rise 0.35s var(--ease) both;
		animation-delay: calc(min(var(--i), 10) * 25ms);
	}

	@media (max-width: 767px) {
		td:not(.num):not(.photo):not(.actions):not(.datecell) {
			min-width: 132px;
		}

		td.clipcol:not(.num):not(.photo):not(.actions):not(.datecell) {
			min-width: 210px;
		}

		.clip {
			max-width: 260px;
		}

		td.photo {
			min-width: 72px;
			white-space: normal;
		}

		.sim-alert,
		.poor-photo {
			margin: 6px 0 0;
		}
	}

	@media (max-width: 640px) {
		.cards .hse-table-wrap {
			overflow: visible;
		}

		.cards .hse-table thead {
			display: none;
		}

		.cards .hse-table,
		.cards .hse-table tbody {
			display: block;
			min-width: 0;
		}

		.cards .hse-table tbody tr {
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 8px 12px;
			margin-bottom: 10px;
			padding: 12px;
			border: 1px solid var(--line-soft);
			border-radius: 12px;
			background: var(--surface);
		}

		.cards .hse-table tbody td {
			display: flex;
			flex-direction: column;
			gap: 2px;
			min-width: 0 !important;
			padding: 0 !important;
			border: 0 !important;
			background: transparent !important;
			text-align: left !important;
			white-space: normal;
			overflow-wrap: anywhere;
		}

		.cards .hse-table tbody td::before {
			content: attr(data-label);
			color: var(--muted);
			font-size: 10.5px;
			font-weight: 800;
			letter-spacing: 0.04em;
			text-transform: uppercase;
		}

		.cards .hse-table tbody td.clipcol,
		.cards .hse-table tbody td.photo,
		.cards .hse-table tbody td.actions {
			grid-column: 1 / -1;
		}

		.cards .hse-table tbody td.photo {
			align-items: flex-start;
		}

		.cards .clip {
			max-width: none;
		}

		.cards .nowrap {
			white-space: normal;
		}

		.cards .hse-table tbody tr td[colspan] {
			grid-column: 1 / -1;
		}

		.cards .hse-table tbody tr td[colspan]::before {
			content: none;
		}
	}

	@media (max-width: 640px) {
		.export-row .hse-btn {
			width: 100%;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.row-in,
		.sim-alert.pending {
			animation: none;
		}
	}
</style>