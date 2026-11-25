<script>
	import History from '@lucide/svelte/icons/history';
	import PhotoThumb from '$lib/components/hse/PhotoThumb.svelte';
	import { formatDMY, formatDMYTime, isIsoDate } from '$lib/hse/dates';

	/**
	 * @type {{
	 *   rows: any[], cols: any[], title?: string, loading?: boolean, error?: string,
	 *   initial?: number, empty?: string, actions?: any, statusClass?: (v: any) => string
	 * }}
	 */
	let {
		rows = [],
		cols = [],
		title = 'Recent Records',
		loading = false,
		error = '',
		initial = 6,
		empty = 'No records yet for this site and area.',
		actions = undefined,
		statusClass = (v) => (/open|pending|overdue|unsatisfactory/i.test(String(v)) ? 'bad' : /closed|lifted|approved|active|satisfactory|submitted/i.test(String(v)) ? 'ok' : 'info')
	} = $props();

	let shown = $state(0);
	const limit = $derived(shown || initial);
	const visible = $derived(rows.slice(0, limit));

	function value(row, col) {
		if (col.format) return col.format(row);
		const v = row[col.key];
		if (v == null || v === '') return '-';
		if (Array.isArray(v)) return `${v.length} item${v.length === 1 ? '' : 's'}`;
		if (typeof v === 'number') return v.toLocaleString('en-MY');
		if (typeof v === 'string' && isIsoDate(v)) return v.length > 10 ? formatDMYTime(v) : formatDMY(v);
		return String(v);
	}
</script>

<section class="hse-card records">
	<div class="head">
		<h3 class="hse-card-title"><History size={18} /> {title} <span class="count">{rows.length} total</span></h3>
	</div>

	{#if error}
		<p class="hse-notice danger">{error}</p>
	{/if}

	<div class="hse-table-wrap">
		<table class="hse-table">
			<thead>
				<tr>
					{#each cols as col (col.key)}
						<th class:num={col.type === 'num'}>{col.label}</th>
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
								<td class:num={col.type === 'num'}>
									{#if col.type === 'photo'}
										{@const list = row[col.key] ?? []}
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
									{:else if col.type === 'status'}
										<span class="hse-tag {statusClass(row[col.key])}">{value(row, col)}</span>
									{:else}
										{@const text = value(row, col)}
										<span class:clip={col.clip} class:nowrap={/^\d{4}-\d{2}(-\d{2})?$/.test(text)}>{text}</span>
										{#if col.sub && col.sub(row)}<div class="sub">{col.sub(row)}</div>{/if}
									{/if}
								</td>
							{/each}
							{#if actions}<td class="actions">{@render actions(row)}</td>{/if}
						</tr>
					{:else}
						<tr><td colspan={cols.length + (actions ? 1 : 0)} class="hse-empty">{empty}</td></tr>
					{/each}
				{/if}
			</tbody>
		</table>
	</div>

	{#if rows.length > initial}
		<div class="more-bar">
			{#if limit < rows.length}
				<button type="button" class="hse-btn ghost sm" onclick={() => (shown = Math.min(rows.length, limit + 20))}>
					Show more ({rows.length - limit} left)
				</button>
			{/if}
			{#if limit > initial}
				<button type="button" class="hse-btn ghost sm" onclick={() => (shown = 0)}>Show less</button>
			{/if}
		</div>
	{/if}
</section>

<style>
	.records {
		animation-delay: 120ms;
	}

	.head h3 {
		margin-bottom: 12px;
	}

	.count {
		margin-left: 4px;
		padding: 2px 9px;
		border-radius: 999px;
		background: var(--brand-tint);
		color: var(--link);
		font-size: 12px;
		font-weight: 800;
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
		animation-delay: calc(var(--i) * 30ms);
	}

	.more-bar {
		display: flex;
		justify-content: center;
		gap: 8px;
		margin-top: 12px;
	}

	@media (prefers-reduced-motion: reduce) {
		.row-in {
			animation: none;
		}
	}
</style>