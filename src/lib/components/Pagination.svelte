<script module>
	export function pageSlice(list, page, pageSize) {
		const size = Math.max(1, pageSize);
		const totalPages = Math.max(1, Math.ceil((list?.length ?? 0) / size));
		const current = Math.min(Math.max(1, page), totalPages);
		return (list ?? []).slice((current - 1) * size, current * size);
	}
</script>

<script>
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';

	/**
	 * @type {{
	 *   page?: number, totalItems?: number, pageSize?: number, itemLabel?: string,
	 *   showSummary?: boolean, hideIfSinglePage?: boolean, onchange?: (page: number) => void
	 * }}
	 */
	let {
		page = $bindable(1),
		totalItems = 0,
		pageSize = 10,
		itemLabel = 'records',
		showSummary = true,
		hideIfSinglePage = true,
		onchange = undefined
	} = $props();

	const size = $derived(Math.max(1, pageSize));
	const totalPages = $derived(Math.max(1, Math.ceil(totalItems / size)));
	const current = $derived(Math.min(Math.max(1, page), totalPages));
	const shownCount = $derived(totalItems === 0 ? 0 : Math.min(current * size, totalItems) - (current - 1) * size);
	const showButtons = $derived(!(hideIfSinglePage && totalPages <= 1));

	$effect(() => {
		if (page !== current) page = current;
	});

	let narrow = $state(false);
	$effect(() => {
		const mq = window.matchMedia('(max-width: 480px)');
		const sync = () => (narrow = mq.matches);
		sync();
		mq.addEventListener('change', sync);
		return () => mq.removeEventListener('change', sync);
	});

	const items = $derived.by(() => {
		const list = [];
		const span = narrow ? 0 : 1;
		let previous = 0;
		const keep = (p) => p === 1 || p === totalPages || Math.abs(p - current) <= span;
		for (let p = 1; p <= totalPages; p++) {
			if (keep(p) || (keep(p - 1) && keep(p + 1))) {
				if (previous && p - previous > 1) list.push({ gap: true, key: `gap-${p}` });
				list.push({ page: p, key: `p-${p}` });
				previous = p;
			}
		}
		return list;
	});

	function goTo(next) {
		const target = Math.min(Math.max(1, next), totalPages);
		if (target === current) return;
		page = target;
		onchange?.(target);
	}
</script>

{#if (showSummary && totalItems > 0) || showButtons}
	<nav class="pagination" aria-label="Pagination">
		{#if showSummary && totalItems > 0}
			<p class="pagination-summary" aria-live="polite">
				Showing <b>{shownCount}</b> of <b>{totalItems.toLocaleString('en-MY')}</b>{itemLabel ? ` ${itemLabel}` : ''}
			</p>
		{/if}

		{#if showButtons}
			<div class="pagination-buttons">
				<button type="button" class="page-button" onclick={() => goTo(current - 1)} disabled={current === 1} aria-label="Previous page">
					<ChevronLeft size={18} />
				</button>
				{#each items as item (item.key)}
					{#if item.gap}
						<span class="page-gap" aria-hidden="true">…</span>
					{:else}
						<button
							type="button"
							class="page-button"
							class:active={item.page === current}
							onclick={() => goTo(item.page)}
							aria-label={`Page ${item.page}`}
							aria-current={item.page === current ? 'page' : undefined}
						>
							{item.page}
						</button>
					{/if}
				{/each}
				<button type="button" class="page-button" onclick={() => goTo(current + 1)} disabled={current === totalPages} aria-label="Next page">
					<ChevronRight size={18} />
				</button>
			</div>
		{/if}
	</nav>
{/if}

<style>
	.pagination {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 10px 16px;
		margin-top: 14px;
		font-family: var(--font-sans);
	}

	.pagination-summary {
		margin: 0;
		margin-right: auto;
		color: var(--muted);
		font-size: 13px;
	}

	.pagination-summary b {
		color: var(--ink);
		font-weight: 700;
	}

	.pagination-buttons {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-left: auto;
	}

	.page-button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 34px;
		height: 34px;
		padding: 0 8px;
		border: 1px solid var(--line);
		border-radius: var(--r-md);
		background: var(--surface);
		color: var(--ink);
		font-size: 14px;
		font-weight: 500;
		font-variant-numeric: tabular-nums;
		cursor: pointer;
	}

	.page-button:hover:not(:disabled):not(.active) {
		background: var(--mist);
		border-color: var(--line-strong);
	}

	.page-button.active {
		background: var(--fill);
		border-color: var(--ink);
		color: #ffffff;
		font-weight: 600;
	}

	.page-button:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.page-gap {
		padding: 0 2px;
		color: var(--muted);
	}

	@media (max-width: 600px) {
		.pagination {
			flex-direction: column;
			align-items: stretch;
			gap: 10px;
		}

		.pagination-summary {
			font-size: 12.5px;
		}

		.pagination-buttons {
			justify-content: center;
			gap: 5px;
			margin-left: 0;
		}

		.page-button {
			min-width: 38px;
			height: 38px;
			padding: 0 6px;
		}
	}
</style>