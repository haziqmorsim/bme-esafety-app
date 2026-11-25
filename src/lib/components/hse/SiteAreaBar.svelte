<script>
	import MapPin from '@lucide/svelte/icons/map-pin';
	import Building2 from '@lucide/svelte/icons/building-2';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import {
		ALL_SITES,
		ALL_AREAS,
		selectedSite,
		selectedArea,
		siteOptions,
		areaOptions,
		hseProfile
	} from '$lib/hse/context';
</script>

<div class="site-bar noprint">
	<label class="pick">
		<span class="pick-label"><Building2 size={15} /> Select site</span>
		<select bind:value={$selectedSite} aria-label="Select site">
			<option value={ALL_SITES}>{ALL_SITES}</option>
			{#each $siteOptions as site (site)}
				<option value={site}>{site}</option>
			{/each}
		</select>
	</label>
	<label class="pick">
		<span class="pick-label"><MapPin size={15} /> Select area</span>
		<select bind:value={$selectedArea} aria-label="Select area">
			<option value={ALL_AREAS}>{ALL_AREAS}</option>
			{#each $areaOptions as area (area)}
				<option value={area}>{area}</option>
			{/each}
		</select>
	</label>
	{#if $hseProfile}
		<div class="role" title="Your HSE access level">
			<ShieldCheck size={16} />
			<span>{$hseProfile.role}</span>
		</div>
	{/if}
</div>

<style>
	.site-bar {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
		align-items: end;
		gap: 12px;
		padding: 14px 16px;
		border: 1px solid var(--line-soft);
		border-radius: var(--r-xl);
		background: var(--surface);
		box-shadow: var(--card-shadow);
		animation: hse-rise 0.4s var(--ease) both;
	}

	.pick {
		display: flex;
		flex-direction: column;
		gap: 5px;
		min-width: 0;
	}

	.pick-label {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		color: var(--heading);
		font-size: 13px;
		font-weight: 700;
	}

	.pick-label :global(svg) {
		color: var(--bm-blue);
	}

	select {
		width: 100%;
		min-height: 40px;
		border: 1px solid var(--line);
		border-radius: 9px;
		background-color: var(--surface);
		color: var(--ink);
		font-size: 14px;
		font-weight: 600;
	}

	select:focus {
		border-color: var(--bm-blue);
		box-shadow: var(--ring);
		outline: none;
	}

	.role {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 40px;
		padding: 0 12px;
		border-radius: 999px;
		background: var(--brand-tint);
		color: var(--link);
		font-size: 12px;
		font-weight: 800;
		white-space: nowrap;
	}

	@media (max-width: 640px) {
		.site-bar {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			padding: 12px;
			gap: 10px;
		}

		.role {
			display: none;
		}

		select {
			min-height: 44px;
			font-size: 16px;
		}
	}
</style>