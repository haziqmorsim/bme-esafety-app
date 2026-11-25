<script>
	import { onMount } from 'svelte';
	import Printer from '@lucide/svelte/icons/printer';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import { requireUser } from '$lib/auth-guard';
	import ChartBox from '$lib/components/hse/ChartBox.svelte';
	import { countUp } from '$lib/actions/countUp';
	import { records, loadModules, filterBySite, MODULE_KEYS } from '$lib/hse/data';
	import { selectedSite, selectedArea, ALL_SITES } from '$lib/hse/context';
	import { CHARTS, inMonth, sum, manhourStats } from '$lib/hse/metrics';
	import { mytToday } from '$lib/hse/deadlines';
	import { appSettings } from '$lib/settings';

	const KEYS = MODULE_KEYS.filter((k) => k !== 'haz');
	let ready = $state(false);

	onMount(async () => {
		if (!(await requireUser())) return;
		await loadModules(KEYS);
		ready = true;
	});

	const all = $derived(Object.fromEntries(KEYS.map((k) => [k, filterBySite($records[k], $selectedSite, $selectedArea)])));
	const months = $derived.by(() => {
		const set = new Set([mytToday().slice(0, 7)]);
		for (const k of KEYS) for (const r of all[k] ?? []) if (r.date) set.add(String(r.date).slice(0, 7));
		return [...set].sort().reverse();
	});
	let month = $state(mytToday().slice(0, 7));

	const X = $derived(Object.fromEntries(KEYS.map((k) => [k, inMonth(all[k], month)])));
	const mh = $derived(sum(X.mh, (r) => r.total));
	const lti = $derived(X.inc.filter((r) => r.cls === 'LTI').length);
	const uaucClosed = $derived(X.uauc.filter((r) => r.status === 'Closed').length);
	const avgScore = $derived.by(() => {
		const scored = X.insp.filter((r) => r.score != null);
		return scored.length ? Math.round(sum(scored, (r) => r.score) / scored.length) : 0;
	});
	const stats = $derived(manhourStats(all.mh, all.inc, month, $appSettings.hse_safe_manhours_baseline));

	const kpis = $derived([
		{ label: 'Total Manhours', value: mh, tone: '' },
		{ label: 'LTI Frequency Rate', value: mh ? (lti * 1e6) / mh : 0, decimals: 2, tone: 'danger' },
		{ label: 'PTWs Issued', value: X.ptw.length, tone: '' },
		{ label: 'UAUC Closure Rate', value: X.uauc.length ? Math.round((uaucClosed / X.uauc.length) * 100) : 0, suffix: '%', tone: 'good' },
		{ label: 'Inspections Completed', value: X.insp.length, tone: 'alert' }
	]);

	const rows = $derived([
		['Toolbox Meetings', X.tbm.length, `${sum(X.tbm, (r) => r.attendees).toLocaleString('en-MY')} attendees`],
		['Permits to Work', X.ptw.length, `${X.ptw.filter((r) => r.type === 'High Risk').length} high-risk`],
		['PPE Inspections', X.ppe.length, `${X.ppe.length} worker checklists`],
		['Housekeeping Inspections', X.hk.length, `${X.hk.filter((r) => r.status === 'Unsatisfactory').length} unsatisfactory`],
		['Incidents', X.inc.length, `${lti} LTI · ${X.inc.filter((r) => r.cls === 'Near Miss').length} near miss`],
		['Stop Work Orders', X.swo.length, `${X.swo.filter((r) => r.status === 'Lifted').length} lifted`],
		['UAUC Observations', X.uauc.length, `${uaucClosed} closed · ${X.uauc.length - uaucClosed} open`],
		['Inspections', X.insp.length, `completed checklists · average score ${avgScore}%`],
		['Trainings', X.trn.length, `${sum(X.trn, (r) => r.attendees)} attendees · ${sum(X.trn, (r) => r.hours * r.attendees)} attendee-hours`],
		['SHE Audits', X.sheaudit.length, X.sheaudit.map((a) => a.project).join(', ') || '-']
	]);

	const CHART_LIST = [
		['tbm', 0],
		['ptw', 0],
		['ptw', 1],
		['ppe', 0],
		['hk', 0],
		['inc', 0],
		['inc', 1],
		['swo', 0],
		['mh', 0],
		['insp', 0],
		['trn', 0],
		['trn', 1]
	];

	const monthLabel = $derived(new Date(month + '-01T00:00:00').toLocaleDateString('en-MY', { month: 'long', year: 'numeric' }));
</script>

<div class="hse-page report">
	<div class="hse-head noprint">
		<div>
			<h1>Monthly HSE Report Generator</h1>
			<p class="hse-sub">{$selectedSite === ALL_SITES ? 'All sites' : $selectedSite} · choose a month, then print or save as PDF.</p>
		</div>
		<div class="hse-head-actions">
			<select class="hse-input month" bind:value={month} aria-label="Report month">
				{#each months as m (m)}<option value={m}>{m}</option>{/each}
			</select>
			<button type="button" class="hse-btn red" onclick={() => window.print()}><Printer size={17} /> Print / Export Official PDF Report</button>
		</div>
	</div>

	<div class="printonly print-head">
		<div class="ph-brand">BOILERMECH SDN BHD</div>
		<div class="ph-title">MONTHLY HSE MANAGEMENT REPORT – {monthLabel}</div>
		<div class="ph-site">{$selectedSite}{$selectedArea !== 'All Areas' ? ` · ${$selectedArea}` : ''}</div>
	</div>

	<section class="hse-kpis">
		{#each kpis as k, i (k.label)}
			<div class="hse-kpi {k.tone}" style="--i:{i}">
				{#if ready}
					<b use:countUp={{ value: k.value, decimals: k.decimals ?? 0, suffix: k.suffix ?? '' }}>{k.value}</b>
				{:else}
					<b class="hse-skeleton" style="height:30px;width:50%;margin:0 auto"></b>
				{/if}
				<span>{k.label}</span>
			</div>
		{/each}
	</section>

	<section class="hse-card safe">
		<ShieldCheck size={20} />
		<span>Safe manhours without LTI (cumulative): <b>{stats.safe.toLocaleString('en-MY')}</b></span>
	</section>

	<section class="hse-card">
		<h2 class="hse-card-title">Summary — {monthLabel}</h2>
		<div class="hse-table-wrap">
			<table class="hse-table">
				<thead><tr><th>Module</th><th class="num">Records</th><th>Highlights</th></tr></thead>
				<tbody>
					{#each rows as r (r[0])}
						<tr><td><b>{r[0]}</b></td><td class="num">{r[1]}</td><td>{r[2]}</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>

	{#key month}
		<div class="hse-grid-2 charts">
			{#each CHART_LIST as [key, index], i (key + index)}
				<section class="hse-card" style="--i:{i}">
					<ChartBox build={(P) => CHARTS[key](X, P, $appSettings.hse_safe_manhours_baseline)[index]} label="{key} chart" />
				</section>
			{/each}
		</div>
	{/key}

	<div class="printonly signoff">
		{#each ['Prepared by (HSE Officer)', 'Reviewed by (HSE Manager)', 'Approved by (Director)'] as s (s)}
			<div>{s}</div>
		{/each}
	</div>
</div>

<style>
	.month {
		width: 150px;
	}

	.safe {
		display: flex;
		align-items: center;
		gap: 10px;
		color: var(--ink);
		font-size: 14px;
	}

	.safe :global(svg) {
		color: var(--bm-green);
	}

	.print-head {
		padding-bottom: 8px;
		border-bottom: 4px solid #073b70;
	}

	.ph-brand {
		color: #073b70;
		font-size: 22px;
		font-weight: 800;
	}

	.ph-title {
		color: #c64d4d;
		font-weight: 700;
	}

	.ph-site {
		color: #333;
		font-size: 12px;
	}

	.signoff {
		display: grid !important;
		grid-template-columns: repeat(3, 1fr);
		gap: 32px;
		padding-top: 40px;
		font-size: 12px;
	}

	.signoff div {
		padding-top: 4px;
		border-top: 1px solid #000;
	}

	@media screen {
		.signoff {
			display: none !important;
		}
	}

	@media print {
		.charts {
			grid-template-columns: repeat(2, 1fr);
		}

		.report :global(.hse-kpis) {
			grid-template-columns: repeat(5, 1fr);
		}
	}
</style>