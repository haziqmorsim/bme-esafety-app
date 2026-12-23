<script>
	import { onMount } from 'svelte';
	import Siren from '@lucide/svelte/icons/siren';
	import OctagonX from '@lucide/svelte/icons/octagon-x';
	import Eye from '@lucide/svelte/icons/eye';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { requireUser } from '$lib/auth-guard';
	import { visibleRecords, loadModules, filterBySite } from '$lib/she/data';
	import { selectedSite, selectedArea } from '$lib/she/context';
	import { mytToday } from '$lib/she/deadlines';

	onMount(async () => {
		if (!(await requireUser())) return;
		loadModules(['inc', 'swo', 'uauc']);
	});

	const today = mytToday();
	const count = (key, test) => filterBySite($visibleRecords[key], $selectedSite, $selectedArea).filter(test).length;

	const tiles = $derived([
		{
			href: '/she/incident',
			title: 'Incident / Accident Investigation Report',
			text: 'Report injuries, near misses, occupational illness, property damage and environmental incidents. Tracks LTI and LTIFR.',
			icon: Siren,
			tone: 'red',
			stat: `${count('inc', (r) => r.date === today)} today · ${count('inc', (r) => r.actionStatus !== 'Closed' && r.corrective)} open actions`
		},
		{
			href: '/she/swo',
			title: 'Stop Work Order (SWO)',
			text: 'Stop unsafe work, record the offence and corrective action, and lift the order once the area is safe.',
			icon: OctagonX,
			tone: 'amber',
			stat: `${count('swo', (r) => r.status === 'Open')} open`
		},
		{
			href: '/she/uauc',
			title: 'UAUC Observation Report',
			text: 'Unsafe Act & Unsafe Condition register. A UAUC closes when a rectification photo is submitted.',
			icon: Eye,
			tone: '',
			stat: `${count('uauc', (r) => r.status === 'Open')} open · ${count('uauc', (r) => r.status === 'Closed')} closed`
		}
	]);
</script>

<div class="hse-page">
	<div class="hse-head">
		<div>
			<h1>Report of the Day</h1>
			<p class="hse-sub">Select a reporting form below.</p>
		</div>
	</div>

	<div class="hse-tiles">
		{#each tiles as tile, i (tile.href)}
			{@const Icon = tile.icon}
			<a class="hse-tile {tile.tone}" href={tile.href} style="--i:{i}">
				<span class="hse-tile-icon"><Icon size={22} /></span>
				<span>
					<b>{tile.title}</b>
					<small>{tile.text}</small>
					<span class="hse-tag info stat">{tile.stat}</span>
				</span>
				<ChevronRight size={20} class="go" />
			</a>
		{/each}
	</div>
</div>

<style>
	.stat {
		margin-top: 10px;
	}
</style>