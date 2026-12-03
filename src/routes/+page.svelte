<script>
	import { onMount } from 'svelte';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import ChartBar from '@lucide/svelte/icons/chart-bar';
	import Lightbulb from '@lucide/svelte/icons/lightbulb';
	import ListChecks from '@lucide/svelte/icons/list-checks';
	import { requireUser } from '$lib/auth-guard';
	import ChartBox from '$lib/components/hse/ChartBox.svelte';
	import AttendanceRecord from '$lib/components/hse/AttendanceRecord.svelte';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';
	import { countUp } from '$lib/actions/countUp';
	import { records, loadModules, loadErrors } from '$lib/hse/data';
	import { hseProfile } from '$lib/hse/context';
	import { openActions, hazardInsights, incidentTrend, hazardCategoryChart } from '$lib/hse/metrics';
	import { clock, mytToday } from '$lib/hse/deadlines';
	import { formatDMY, formatLocalDMY } from '$lib/hse/dates';
	import { aiStatus, checkAiStatus } from '$lib/hse/assistant';

	const KEYS = ['inc', 'haz', 'uauc', 'swo'];
	let ready = $state(false);

	onMount(async () => {
		const auth = await requireUser();
		if (!auth) return;
		checkAiStatus();
		await loadModules(KEYS);
		ready = true;
	});

	// Admins see every record; everyone else sees the records they submitted (as in the prototype).
	const isAdmin = $derived(Boolean($hseProfile?.isAdmin));
	const pick = (key) => ($records[key] ?? []).filter((r) => isAdmin || r.createdBy === $hseProfile?.id);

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
		{ label: 'Total UAUC', value: uauc.length },
		{ label: 'Hazards submitted', value: haz.filter((h) => h.kind === 'hazard').length },
		{ label: 'Pending hazard approvals', value: pending.length, tone: 'alert' },
		{ label: 'HSE suggestions', value: haz.filter((h) => h.kind === 'suggestion').length },
		{ label: 'Open corrective actions', value: actions.length, tone: 'alert' },
		{ label: 'Overdue actions', value: overdue.length, tone: 'danger' }
	]);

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
	{/if}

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

	<AttendanceRecord />
</div>

<style>
	.hse-kpis {
		grid-template-columns: repeat(4, minmax(0, 1fr));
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