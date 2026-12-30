<script>
	import { fromStored } from '$lib/she/stored-values';
	import { onMount } from 'svelte';
	import { requireUser } from '$lib/auth-guard';
	import TableFilter from '$lib/components/she/TableFilter.svelte';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';
	import { travelRows, travelState, travelError, loadTravel } from '$lib/she/travel';
	import { formatDMYTime } from '$lib/she/dates';
	import { matchesSearch, inDateRange } from '$lib/she/table-filter';

	onMount(async () => {
		if (!(await requireUser())) return;
		loadTravel({ force: true });
	});

	let filter = $state('All actions');
	let query = $state('');
	let from = $state('');
	let to = $state('');
	let page = $state(1);

	const audit = $derived(
		$travelRows
			.flatMap((x) =>
				(x.history ?? []).map((h) => ({ ...h, ref: x.ref, kind: x.kind, site: x.site, requestor: x.requestor, status: x.status }))
			)
			.sort((a, b) => String(b.time).localeCompare(String(a.time)))
	);
	const actions = $derived(['All actions', ...new Set(audit.map((a) => a.action))]);
	const list = $derived(
		audit.filter(
			(a) =>
				(filter === 'All actions' || a.action === filter) &&
				inDateRange(a.time, from, to) &&
				matchesSearch([a.ref, a.kind, a.action, a.actor, a.requestor, a.note, a.site, a.status], query)
		)
	);
</script>

<div class="hse-page">
	<section class="hse-card">
		<div class="hse-table-head">
			<h3 class="hse-card-title">History Records</h3>
			<TableFilter bind:query bind:from bind:to placeholder="Search history" onchange={() => (page = 1)}>
				<select class="hse-input" bind:value={filter} onchange={() => (page = 1)} aria-label="Action">
					{#each actions as a (a)}<option value={a}>{a}</option>{/each}
				</select>
			</TableFilter>
		</div>
		{#if $travelError}<p class="hse-notice danger">{$travelError}</p>{/if}
		<div class="hse-table-wrap">
			<table class="hse-table">
				<thead><tr><th>Time</th><th>Reference</th><th>Type</th><th>Action</th><th>By</th><th>Role</th><th>Reason / Note</th><th>Current Status</th></tr></thead>
				<tbody>
					{#each pageSlice(list, page, 25) as a, i (a.ref + a.time + i)}
						<tr>
							<td class="nowrap">{formatDMYTime(a.time)}</td>
							<td data-no-translate>{a.ref}</td>
							<td>{a.kind}</td>
							<td><b>{a.action}</b></td>
							<td data-no-translate>{a.actor}</td>
							<td>{fromStored(a.role) ?? '—'}</td>
							<td data-no-translate>{a.note || '—'}</td>
							<td>{a.status}</td>
						</tr>
					{:else}
						<tr><td colspan="8" class="hse-empty">{$travelState === 'loading' ? 'Loading…' : query || from || to || filter !== 'All actions' ? 'No records match the search or dates.' : 'No history yet.'}</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
		<Pagination bind:page totalItems={list.length} pageSize={25} />
	</section>
</div>

<style>
	.nowrap {
		white-space: nowrap;
	}
</style>