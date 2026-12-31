<script>
	import { untrack } from 'svelte';
	import Building2 from '@lucide/svelte/icons/building-2';
	import MapPin from '@lucide/svelte/icons/map-pin';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Need from '$lib/components/she/Need.svelte';
	import { ALL_SITES, ALL_AREAS, selectedSite, selectedArea, areaOptions } from '$lib/she/context';

	/**
	 * @type {{ area: string, areaRequired?: boolean, areaLabel?: string }}
	 */
	let { area = $bindable(''), areaRequired = false, areaLabel = 'Area' } = $props();

	let mounted = false;
	$effect(() => {
		const a = $selectedArea;
		const kept = !mounted && Boolean(untrack(() => area));
		mounted = true;
		if (!kept) area = a === ALL_AREAS ? '' : a;
	});

	const noSite = $derived($selectedSite === ALL_SITES);
</script>

<div class="target" class:warn={noSite}>
	<Need ok={!noSite} label="Project" message="Select a project in the page banner before submitting." />
	<div class="site">
		<Building2 size={16} />
		<span>Project</span>
		{#if noSite}
			<strong class="missing"><TriangleAlert size={14} /> Select a specific project in the page banner</strong>
		{:else}
			<strong>{$selectedSite}</strong>
		{/if}
	</div>
	<label class="area" data-own-star={areaRequired || undefined}>
		<span><MapPin size={16} /> {areaLabel}{#if areaRequired}<em> *</em>{/if}</span>
		<select bind:value={area} required={areaRequired}>
			<option value="">{areaRequired ? '-- Select --' : 'Unspecified'}</option>
			{#each $areaOptions as option (option)}
				<option value={option}>{option}</option>
			{/each}
		</select>
	</label>
</div>

<style>
	.target :global(.field-error) {
		flex-basis: 100%;
		margin: 0;
	}

	.target {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 10px 16px;
		padding: 10px 12px;
		border: 1px solid var(--line-soft);
		border-radius: 11px;
		background: var(--surface-alt);
	}

	.target.warn {
		border-color: rgba(198, 77, 77, 0.4);
		background: var(--danger-bg);
	}

	.site,
	.area span {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		color: var(--muted);
		font-size: 12px;
		font-weight: 700;
	}

	.site strong {
		color: var(--heading);
		font-size: 14px;
	}

	.missing {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: var(--danger) !important;
		font-size: 13px !important;
	}

	.site :global(svg),
	.area :global(svg) {
		color: var(--bm-blue);
	}

	.area {
		display: inline-flex;
		align-items: center;
		gap: 8px;
	}

	em {
		color: var(--bm-red);
		font-style: normal;
	}

	select {
		min-height: 40px;
		min-width: 160px;
		border: 1px solid var(--line);
		border-radius: 9px;
		background-color: var(--surface);
		color: var(--ink);
		font-size: 14px;
	}

	@media (max-width: 640px) {
		.target {
			flex-direction: column;
			align-items: stretch;
			gap: 10px;
			padding: 12px;
		}

		.site {
			flex-wrap: wrap;
			row-gap: 4px;
		}

		.site strong {
			flex-basis: 100%;
			font-size: 14px;
			line-height: 1.35;
		}

		.missing {
			align-items: flex-start;
			font-size: 13px !important;
			line-height: 1.35;
		}

		.missing :global(svg) {
			flex-shrink: 0;
			margin-top: 2px;
			color: var(--danger);
		}

		.area {
			flex-direction: column;
			align-items: stretch;
			gap: 6px;
			width: 100%;
		}

		select {
			width: 100%;
			min-width: 0;
			min-height: 44px;
			font-size: 16px;
		}
	}
</style>