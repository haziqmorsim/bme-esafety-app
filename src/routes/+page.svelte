<script>
	import { onMount } from 'svelte';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import ChartBar from '@lucide/svelte/icons/chart-bar';
	import Lightbulb from '@lucide/svelte/icons/lightbulb';
	import ListChecks from '@lucide/svelte/icons/list-checks';
	import { requireUser } from '$lib/auth-guard';
	import ChartBox from '$lib/components/she/ChartBox.svelte';
	import AttendanceRecord from '$lib/components/she/AttendanceRecord.svelte';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';
	import { countUp } from '$lib/actions/countUp';
	import { visibleRecords, loadModules, loadErrors } from '$lib/she/data';
	import { sheProfile } from '$lib/she/context';
	import { canSee } from '$lib/she/access';
	import {
		openActions,
		hazardInsights,
		incidentTrend,
		hazardCategoryChart,
		INTERVALS,
		DEFAULT_INTERVAL,
		inInterval,
		intervalRange
	} from '$lib/she/metrics';
	import { clock, mytToday } from '$lib/she/deadlines';
	import { formatDMY, formatLocalDMY } from '$lib/she/dates';
	import { aiStatus, checkAiStatus } from '$lib/she/assistant';

	const KEYS = ['inc', 'haz', 'uauc', 'swo'];
	let ready = $state(false);

	onMount(async () => {
		const auth = await requireUser();
		if (!auth) return;
		checkAiStatus();
		await loadModules(KEYS);
		ready = true;
	});

	const isAdmin = $derived(canSee('dashboard-trends', $sheProfile));
	const pick = (key) => $visibleRecords[key] ?? [];

	const inc = $derived(pick('inc'));
	const uauc = $derived(pick('uauc'));
	const swo = $derived(pick('swo'));
	const haz = $derived($visibleRecords.haz ?? []);
	const today = $derived(mytToday($clock));

	let interval = $state(DEFAULT_INTERVAL);
	const range = $derived(intervalRange(interval, today));
	const within = (list) => inInterval(list, interval, today);

	const actions = $derived(openActions({ uauc, inc, swo }));
	let actionPage = $state(1);
	const actionRows = $derived(pageSlice(actions, actionPage, 20));
	const overdue = $derived(actions.filter((a) => a.due && a.due < today));
	const pending = $derived(haz.filter((h) => h.status === 'Pending SHE Review'));
	const insights = $derived(hazardInsights(haz, uauc, inc));

	const incIn = $derived(within(inc));
	const hazIn = $derived(within(haz));

	const kpis = $derived([
		{ label: 'Total Incidents', value: incIn.length },
		{ label: 'Near Misses', value: incIn.filter((r) => r.cls === 'Near Miss').length },
		{ label: 'Total UAUC', value: within(uauc).length },
		{ label: 'Hazards Submitted', value: hazIn.filter((h) => h.kind === 'hazard').length },
		{ label: 'Pending Hazard Approvals', value: hazIn.filter((h) => h.status === 'Pending SHE Review').length, tone: 'alert' },
		{ label: 'SHE Suggestions', value: hazIn.filter((h) => h.kind === 'suggestion').length },
		{ label: 'Open Corrective Actions', value: within(actions).length, tone: 'alert' },
		{ label: 'Overdue Actions', value: within(overdue).length, tone: 'danger' }
	]);

	const errors = $derived(KEYS.map((k) => $loadErrors[k]).filter(Boolean));
	const dateLabel = $derived(
		`${new Date().toLocaleDateString('en-MY', { weekday: 'long' })}, ${formatLocalDMY(new Date())}`
	);
</script>

<div class="hse-page">
	<section class="hse-card welcome">
		<div>
			<div class="hse-welcome">
				<p>Welcome, <b>{$sheProfile?.name ?? '…'}</b></p>
				<p>{dateLabel}</p>
				<p>AI assistant:	<span class="hse-tag {$aiStatus.configured ? 'ok' : 'info'}">{$aiStatus.configured ? 'connected' : 'rule-based'}</span></p>
				<p>Storage: <span class="hse-tag ok">shared database</span></p>
			</div>
		</div>
	</section>

	{#if errors.length}
		<p class="hse-notice warn">{errors[0]}</p>
	{/if}

	<section class="hse-kpis" aria-label="Key figures">
		{#each kpis as k, i (k.label)}
			<div class="hse-kpi {k.tone ?? ''}" style="--i:{i}">
				{#if ready}<b use:countUp={k.value}>{k.value}</b>{:else}<b class="hse-skeleton" style="height:30px;width:50%;margin:0 auto"></b>{/if}
				<span>{k.label}</span>
			</div>
		{/each}
	</section>

	{#if isAdmin}
	<div class="interval-bar">
		<p class="interval-note">
			Showing records from <b>{formatDMY(range.from)}</b> to <b>{formatDMY(range.to)}</b>
		</p>
		<label class="interval-pick">
			<span>Interval</span>
			<select bind:value={interval} aria-label="Metrics interval">
				{#each INTERVALS as opt (opt.key)}
					<option value={opt.key}>{opt.label}</option>
				{/each}
			</select>
		</label>
	</div>
	
	<div class="hse-grid-2">
		<section class="hse-card" style="--i:1">
			<h2 class="hse-card-title"><TrendingUp size={18} /> Incident Trends</h2>
			{#if incIn.length}
				<ChartBox build={(P) => incidentTrend(inc, P, { interval, today })} height={240} label="Incident trends" />
			{:else}
				<p class="hse-empty">No incidents recorded in the selected interval.</p>
			{/if}
		</section>
		<section class="hse-card" style="--i:2">
			<h2 class="hse-card-title"><ChartBar size={18} /> Top Recurring Hazards (By Category)</h2>
			{#if insights.categories.length}
				<ChartBox build={(P) => hazardCategoryChart(insights.categories, P)} height={240} label="Top hazard categories" />
			{:else}
				<p class="hse-empty">No hazards yet. Use the SHE Assistant or the Hazard Database to submit one.</p>
			{/if}
		</section>
	</div>
	{/if}

	<div class="hse-grid-2">
		<section class="hse-card insights" style="--i:3">
			<h2 class="hse-card-title"><Lightbulb size={18} /> Knowledge Insights</h2>
			<dl>
				<dt>Repeated Hazards</dt>
				<dd>{insights.repeated.length ? insights.repeated.map((r) => `${r[0]} ×${r[1]}`).join('; ') : '-'}</dd>
				<dt>Recurring Unsafe Acts / Conditions</dt>
				<dd>{insights.unsafe.length ? insights.unsafe.map((r) => `${r[0]} ×${r[1]}`).join('; ') : '-'}</dd>
				<dt>Common Incident Causes</dt>
				<dd>{insights.causes.length ? insights.causes.map((r) => `${r[0]} ×${r[1]}`).join(', ') : '-'}</dd>
				<dt>Frequently Recommended Controls</dt>
				<dd>{insights.controls.length ? insights.controls.map((r) => `${r[0]} ×${r[1]}`).join('; ') : '-'}</dd>
			</dl>
		</section>

		<section class="hse-card" style="--i:4">
			<h2 class="hse-card-title"><ListChecks size={18} /> Outstanding Corrective Actions</h2>
			{#if actions.length}
				<div class="hse-table-wrap">
					<table class="hse-table">
						<thead><tr><th>Source</th><th>Action</th><th>Due</th></tr></thead>
						<tbody>
							{#each actionRows as a, i (i)}
								<tr>
									<td><a href={a.href}>{a.source}</a></td>
									<td>{a.text}</td>
									<td class="nowrap" class:overdue={a.due && a.due < today}>{a.due ? formatDMY(a.due) : '-'}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				<Pagination bind:page={actionPage} totalItems={actions.length} pageSize={20} itemLabel="actions" />
			{:else}
				<p class="hse-empty">No outstanding corrective actions.</p>
			{/if}
		</section>
	</div>
</div>

<style>
	.hse-kpis {
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}

	.interval-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: -4px;
	}

	.interval-note {
		margin: 0;
		color: var(--muted);
		font-size: 12.5px;
	}

	.interval-pick {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		margin-left: auto;
		color: var(--muted);
		font-size: 12.5px;
		font-weight: 700;
	}

	.interval-pick select {
		min-height: 40px;
		padding: 6px 30px 6px 11px;
		border: 1px solid var(--line);
		border-radius: 9px;
		background-color: var(--surface);
		color: var(--ink);
		font-family: inherit;
		font-size: 14px;
		font-weight: 600;
		cursor: pointer;
	}

	.interval-pick select:focus-visible {
		outline: none;
		border-color: var(--bm-blue);
		box-shadow: var(--ring);
	}

	@media (max-width: 767px) {
		.interval-pick select {
			min-height: 44px;
			font-size: 16px;
		}
	}

	.welcome {
		display: flex;
		align-items: center;
		gap: 16px;
	}

	.logo-tile {
		display: grid;
		place-items: center;
		flex-shrink: 0;
		width: 72px;
		height: 64px;
		overflow: hidden;
		border-radius: 14px;
		background: #ffffff;
		box-shadow: 0 6px 18px rgba(7, 59, 112, 0.16);
	}

	.welcome p {
		margin: 0;
		color: var(--muted);
		font-size: 13px;
		line-height: 1.8;
	}

	.welcome b {
		color: var(--ink);
	}

	.site-line {
		margin-top: 2px !important;
	}

	.insights dl {
		margin: 0;
	}

	.insights dt {
		margin-top: 10px;
		color: var(--heading);
		font-size: 13px;
		font-weight: 800;
	}

	.insights dt:first-child {
		margin-top: 0;
	}

	.insights dd {
		margin: 3px 0 0;
		color: var(--ink);
		font-size: 13px;
		line-height: 1.5;
	}

	.nowrap {
		white-space: nowrap;
	}

	.overdue {
		color: var(--danger);
		font-weight: 800;
	}

	@media (max-width: 640px) {
		.hse-kpis {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.welcome {
			align-items: flex-start;
		}

		.interval-note {
			display: none;
		}

		.logo-tile {
			width: 54px;
			height: 48px;
		}
	}
</style>