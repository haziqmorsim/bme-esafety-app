<script>
	import { onMount } from 'svelte';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import ChartBar from '@lucide/svelte/icons/chart-bar';
	import Lightbulb from '@lucide/svelte/icons/lightbulb';
	import ListChecks from '@lucide/svelte/icons/list-checks';
	import CalendarCheck from '@lucide/svelte/icons/calendar-check';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import { requireUser } from '$lib/auth-guard';
	import ChartBox from '$lib/components/hse/ChartBox.svelte';
	import AttendanceRecord from '$lib/components/hse/AttendanceRecord.svelte';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';
	import { countUp } from '$lib/actions/countUp';
	import { records, loadModules, filterBySite, loadErrors } from '$lib/hse/data';
	import { selectedSite, selectedArea, hseProfile, ALL_SITES } from '$lib/hse/context';
	import { openActions, hazardInsights, incidentTrend, hazardCategoryChart } from '$lib/hse/metrics';
	import { appSettings } from '$lib/settings';
	import { clock, deadlineStatus, mytToday } from '$lib/hse/deadlines';
	import { formatDMY, formatLocalDMY } from '$lib/hse/dates';
	import { aiStatus, checkAiStatus } from '$lib/hse/assistant';

	const KEYS = ['inc', 'haz', 'uauc', 'swo', 'tbm', 'ppe', 'hk'];
	let ready = $state(false);

	onMount(async () => {
		const auth = await requireUser();
		if (!auth) return;
		checkAiStatus();
		await loadModules(KEYS);
		ready = true;
	});

	const site = $derived($selectedSite);
	const area = $derived($selectedArea);
	const pick = (key) => filterBySite($records[key], site, area);

	const inc = $derived(pick('inc'));
	const uauc = $derived(pick('uauc'));
	const swo = $derived(pick('swo'));
	const haz = $derived($records.haz ?? []);
	const today = $derived(mytToday($clock));

	const actions = $derived(openActions({ uauc, inc, swo }));
	let actionPage = $state(1);
	const actionRows = $derived(pageSlice(actions, actionPage, 20));
	const overdue = $derived(actions.filter((a) => a.due && a.due < today));
	const pending = $derived(haz.filter((h) => h.status === 'Pending HSE Review'));
	const insights = $derived(hazardInsights(haz, uauc, inc));

	const kpis = $derived([
		{ label: 'Total incidents', value: inc.length },
		{ label: 'Near misses', value: inc.filter((r) => r.cls === 'Near Miss').length },
		{ label: 'Hazards submitted', value: haz.filter((h) => h.kind === 'hazard').length },
		{ label: 'Pending hazard approvals', value: pending.length, tone: 'alert' },
		{ label: 'HSE suggestions', value: haz.filter((h) => h.kind === 'suggestion').length },
		{ label: 'Open corrective actions', value: actions.length, tone: 'alert' },
		{ label: 'Overdue actions', value: overdue.length, tone: 'danger' }
	]);

	const daily = $derived(
		[
			{ key: 'tbm', label: 'Toolbox Meeting', href: '/hse/tbm', module: 'tbm' },
			{ key: 'ppe', label: 'Daily PPE Checklist', href: '/hse/ppe', module: 'ppe' },
			{ key: 'hkp', label: 'Housekeeping', href: '/hse/hkp', module: 'hk' }
		].map((d) => ({
			...d,
			done: pick(d.module).filter((r) => r.date === today).length,
			status: deadlineStatus($appSettings.hse_deadlines?.[d.key], $clock)
		}))
	);

	const errors = $derived(KEYS.map((k) => $loadErrors[k]).filter(Boolean));
	const dateLabel = $derived(
		`${new Date().toLocaleDateString('en-MY', { weekday: 'long' })}, ${formatLocalDMY(new Date())}`
	);
</script>

<div class="hse-page">
	<section class="hse-card welcome">
		<span class="logo-tile"><img src="/images/bme-logo.png" alt="Boilermech" /></span>
		<div>
			<h1>HSE Management System</h1>
			<div class="hse-welcome">
				<p>Welcome, <b>{$hseProfile?.name ?? '…'}</b></p>
				<p>{dateLabel}</p>
				<p>AI assistant:	<span class="hse-tag {$aiStatus.configured ? 'ok' : 'info'}">{$aiStatus.configured ? 'connected' : 'rule-based'}</span></p>
				<p>Storage: <span class="hse-tag ok">shared database</span></p>
				<!-- <p class="site-line">
					Showing <b>{site === ALL_SITES ? 'all sites' : site}</b>{area !== 'All Areas' ? ` · ${area}` : ''}
				</p> -->
			</div>
		</div>
	</section>

	{#if errors.length}
		<p class="hse-notice warn">{errors[0]}</p>
	{/if}

	<section class="today">
		{#each daily as d, i (d.key)}
			<a class="today-card" class:done={d.done > 0} class:over={!d.done && d.status?.over} href={d.href} style="--i:{i}">
				<span class="today-icon">
					{#if d.done > 0}<CircleCheck size={22} />{:else}<CalendarCheck size={22} />{/if}
				</span>
				<span class="today-text">
					<b>{d.label}</b>
					<small>
						{#if d.done > 0}
							Submitted today ({d.done})
						{:else if d.status?.over}
							Not submitted · {d.status.text}
						{:else}
							Due in {d.status?.text ?? '-'}
						{/if}
					</small>
				</span>
				<ArrowRight size={18} class="today-go" />
			</a>
		{/each}
	</section>

	<section class="hse-kpis" aria-label="Key figures">
		{#each kpis as k, i (k.label)}
			<div class="hse-kpi {k.tone ?? ''}" style="--i:{i}">
				{#if ready}<b use:countUp={k.value}>{k.value}</b>{:else}<b class="hse-skeleton" style="height:30px;width:50%;margin:0 auto"></b>{/if}
				<span>{k.label}</span>
			</div>
		{/each}
	</section>

	<AttendanceRecord />

	<div class="hse-grid-2">
		<section class="hse-card" style="--i:1">
			<h2 class="hse-card-title"><TrendingUp size={18} /> Monthly Incident Trend</h2>
			{#if inc.length}
				<ChartBox build={(P) => incidentTrend(inc, P)} height={240} label="Monthly incident trend" />
			{:else}
				<p class="hse-empty">No incidents recorded yet.</p>
			{/if}
		</section>
		<section class="hse-card" style="--i:2">
			<h2 class="hse-card-title"><ChartBar size={18} /> Top Recurring Hazards (by category)</h2>
			{#if insights.categories.length}
				<ChartBox build={(P) => hazardCategoryChart(insights.categories, P)} height={240} label="Top hazard categories" />
			{:else}
				<p class="hse-empty">No hazards yet. Use the HSE Assistant or the Hazard Database to submit one.</p>
			{/if}
		</section>
	</div>

	<div class="hse-grid-2">
		<section class="hse-card insights" style="--i:3">
			<h2 class="hse-card-title"><Lightbulb size={18} /> Knowledge Insights</h2>
			<dl>
				<dt>Repeated hazards</dt>
				<dd>{insights.repeated.length ? insights.repeated.map((r) => `${r[0]} ×${r[1]}`).join('; ') : '-'}</dd>
				<dt>Recurring unsafe acts / conditions</dt>
				<dd>{insights.unsafe.length ? insights.unsafe.map((r) => `${r[0]} ×${r[1]}`).join('; ') : '-'}</dd>
				<dt>Common incident causes</dt>
				<dd>{insights.causes.length ? insights.causes.map((r) => `${r[0]} ×${r[1]}`).join(', ') : '-'}</dd>
				<dt>Frequently recommended controls</dt>
				<dd>{insights.controls.length ? insights.controls.map((r) => `${r[0]} ×${r[1]}`).join('; ') : '-'}</dd>
			</dl>
		</section>

		<section class="hse-card" style="--i:4">
			<h2 class="hse-card-title"><ListChecks size={18} /> Outstanding Corrective Actions ({actions.length})</h2>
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

	.logo-tile img {
		width: 70px;
		max-width: none;
	}

	.welcome h1 {
		margin: 0 0 4px;
		color: var(--heading);
		font-size: 21px;
		font-weight: 800;
		letter-spacing: -0.02em;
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

	.today {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 12px;
	}

	.today-card {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 13px 14px;
		border: 1px solid var(--line-soft);
		border-left: 4px solid var(--bm-blue);
		border-radius: 13px;
		background: var(--surface);
		box-shadow: var(--card-shadow);
		color: var(--ink);
		text-decoration: none;
		animation: hse-rise 0.4s var(--ease) both;
		animation-delay: calc(var(--i) * 60ms);
		transition:
			transform 0.2s var(--ease),
			box-shadow 0.2s var(--ease);
	}

	.today-card:hover {
		transform: translateY(-2px);
		box-shadow: var(--card-shadow-hover);
		color: var(--ink);
		text-decoration: none;
	}

	.today-card.done {
		border-left-color: var(--bm-green);
	}

	.today-card.over {
		border-left-color: var(--bm-red);
	}

	.today-icon {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		flex-shrink: 0;
		border-radius: 12px;
		background: var(--brand-tint);
		color: var(--link);
	}

	.done .today-icon {
		background: var(--success-bg);
		color: var(--success);
	}

	.over .today-icon {
		background: var(--danger-bg);
		color: var(--danger);
	}

	.today-text {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
	}

	.today-text b {
		color: var(--heading);
		font-size: 14px;
	}

	.today-text small {
		color: var(--muted);
		font-size: 12px;
		font-variant-numeric: tabular-nums;
	}

	.today-card :global(.today-go) {
		color: var(--muted);
		transition: transform 0.2s var(--ease);
	}

	.today-card:hover :global(.today-go) {
		transform: translateX(4px);
		color: var(--link);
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


	@media (max-width: 900px) {
		.today {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	@media (max-width: 640px) {
		.welcome {
			align-items: flex-start;
		}

		.logo-tile {
			width: 54px;
			height: 48px;
		}

		.logo-tile img {
			width: 52px;
		}

		.welcome h1 {
			font-size: 17px;
		}
	}
</style>