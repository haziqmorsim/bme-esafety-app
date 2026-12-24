<script>
	import Search from '@lucide/svelte/icons/search';
	import X from '@lucide/svelte/icons/x';
	import DateInput from '$lib/components/she/DateInput.svelte';

	/**
	 * @type {{
	 *   query?: string, from?: string, to?: string, placeholder?: string, dateLabel?: string,
	 *   showClear?: boolean, onchange?: () => void, children?: any
	 * }}
	 */
	let {
		query = $bindable(''),
		from = $bindable(''),
		to = $bindable(''),
		placeholder = 'Search records',
		dateLabel = 'Date',
		showClear = true,
		onchange = undefined,
		children = undefined
	} = $props();

	const active = $derived(Boolean(query || from || to));

	function clear() {
		query = '';
		from = '';
		to = '';
		onchange?.();
	}
</script>

<div class="table-filter noprint" role="search">
	<span class="find">
		<Search size={15} />
		<input class="hse-input" type="search" data-no-validate {placeholder} aria-label={placeholder} bind:value={query} oninput={() => onchange?.()} />
	</span>
	<div class="dates" role="group" aria-label="Filter by {dateLabel}">
		<label class="hse-field"><span>From</span><DateInput bind:value={from} oninput={() => onchange?.()} onchange={() => onchange?.()} /></label>
		<label class="hse-field"><span>To</span><DateInput bind:value={to} min={from || undefined} oninput={() => onchange?.()} onchange={() => onchange?.()} /></label>
	</div>
	{@render children?.()}
	{#if showClear && active}
		<button type="button" class="hse-btn ghost sm" onclick={clear}><X size={14} /> Clear</button>
	{/if}
</div>

<style>
	.table-filter {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: 8px;
		min-width: 0;
		margin-left: auto;
	}

	.find {
		position: relative;
		display: flex;
		align-items: center;
	}

	.find :global(svg) {
		position: absolute;
		left: 10px;
		color: var(--muted);
		pointer-events: none;
	}

	.find input {
		width: 230px;
		padding-left: 32px;
	}

	.dates {
		display: flex;
		gap: 8px;
	}

	.dates .hse-field {
		flex-direction: row;
		align-items: center;
		gap: 6px;
	}

	.dates .hse-field :global(.dinput) {
		width: 148px;
	}

	.table-filter > :global(select.hse-input) {
		width: auto;
		min-width: 130px;
		max-width: 220px;
	}

	.table-filter .hse-btn {
		min-width: 0;
	}

	@media (max-width: 640px) {
		.table-filter {
			width: 100%;
		}

		.find,
		.find input,
		.dates {
			width: 100%;
		}

		.dates .hse-field {
			flex: 1;
			flex-direction: column;
			align-items: stretch;
			gap: 4px;
		}

		.dates .hse-field :global(.dinput) {
			width: 100%;
		}

		.table-filter > :global(select.hse-input) {
			flex: 1 1 45%;
			max-width: none;
		}
	}
</style>