<script>
	import ChartColumn from '@lucide/svelte/icons/chart-column';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import { visibleRecords, loadState, loadErrors } from '$lib/she/data';
	import { projectList } from '$lib/she/context';
	import { mytToday } from '$lib/she/deadlines';
	import { auditRows, summarise, levelOf, LEVELS, MONTHS, SECTION_LABELS, TARGET } from '$lib/she/she-dashboard';

	let open = $state(true);
	let year = $state(0);
	let quarter = $state('');
	let month = $state('');
	let dept = $state('');
	let location = $state('');
	let project = $state('');

	const thisYear = Number(mytToday().slice(0, 4));
	const rows = $derived(auditRows($visibleRecords.sheaudit, $projectList));
	const years = $derived([...new Set([thisYear, ...rows.map((r) => r.year)])].sort((a, b) => b - a));
	const activeYear = $derived(year || (rows.some((r) => r.year === thisYear) ? thisYear : (years.find((y) => rows.some((r) => r.year === y)) ?? thisYear)));
	const inYear = $derived(rows.filter((r) => r.year === activeYear));

	const unique = (list) => [...new Set(list)].sort((a, b) => String(a).localeCompare(String(b)));
	const deptOptions = $derived(unique(inYear.map((r) => r.dept)));
	const locationOptions = $derived(unique(inYear.map((r) => r.location)));
	const projectChoices = $derived(
		unique(inYear.filter((r) => (!dept || r.dept === dept) && (!location || r.location === location)).map((r) => r.id))
	);

	const filtered = $derived(
		inYear.filter(
			(r) =>
				(quarter === '' || r.quarter === Number(quarter)) &&
				(month === '' || r.month === Number(month)) &&
				(!dept || r.dept === dept) &&
				(!location || r.location === location) &&
				(!project || r.id === project)
		)
	);
	const data = $derived(summarise(filtered));
	const topItems = $derived(data.top.length ? data.top : Object.values(SECTION_LABELS).slice(0, 8).map((label) => ({ label, count: 0 })));
	const maxFinding = $derived(Math.max(1, ...data.top.map((t) => t.count)));
	const maxLevel = $derived(Math.max(1, ...data.levels));

	const floor = $derived(data.months.includes(null) ? 0 : Math.min(60, ...data.months.map((v) => Math.floor(v / 20) * 20)));
	const x = (m) => 34 + m * 33.5;
	const y = (v) => 186 - ((v - floor) / (100 - floor)) * 164;
	const points = $derived(data.months.map((v, m) => (v == null ? null : { m, v })).filter(Boolean));
	const gridLines = $derived(Array.from({ length: 5 }, (_, i) => Math.round(floor + ((100 - floor) / 4) * i)));

	const pct = (v, digits = 0) => `${(v ?? 0).toFixed(digits)}%`;
	const change = (v) => {
		if (v == null) return '0.0 pp';
		if (Math.abs(v) < 0.05) return '0.0 pp';
		return `${v > 0 ? '▲ +' : '▼ '}${v.toFixed(1)} pp`;
	};

	function setDept(value) {
		dept = value;
		project = '';
	}
	function setLocation(value) {
		location = value;
		project = '';
	}
	function reset() {
		year = 0;
		quarter = month = dept = location = project = '';
	}
	function drill(id) {
		project = project === id ? '' : id;
	}
</script>

{#snippet tag(score)}
	<span class="level l{levelOf(score)}">L{levelOf(score)}</span>
{/snippet}

{#snippet bar(label, value, max, tone, text)}
	<div class="bar-row">
		<span class="bar-label">{label}</span>
		<div class="track"><i class={tone} style="width:{Math.min(100, (value / max) * 100)}%"></i></div>
		<b data-no-translate>{text}</b>
	</div>
{/snippet}

<section class="dashboard noprint">
	<button type="button" class="head" aria-expanded={open} onclick={() => (open = !open)}>
		<ChartColumn size={22} />
		<span class="titles">
			<strong>SHE Monthly Audit Performance Dashboard</strong>
			<small>Boilermech Sdn. Bhd. · HQ SHE · Management Overview</small>
		</span>
		<span class="chevron" class:open><ChevronDown size={20} /></span>
	</button>

	{#if open}
		{#if $loadErrors.sheaudit}
			<p class="hse-notice warn">{$loadErrors.sheaudit}</p>
		{:else if $loadState.sheaudit !== 'ready'}
			<div class="hse-card empty">Loading audit results…</div>
		{:else}
			<div class="hse-card filters">
				<label class="hse-field"><span>Year</span>
					<select class="hse-input" value={activeYear} onchange={(e) => ((year = Number(e.currentTarget.value)), (project = ''))}>
						{#each years as v (v)}<option value={v}>{v}</option>{/each}
					</select>
				</label>
				<label class="hse-field"><span>Quarter</span>
					<select class="hse-input" bind:value={quarter} onchange={() => (month = '')}>
						<option value="">All</option>
						{#each [1, 2, 3, 4] as q (q)}<option value={String(q)}>Q{q}</option>{/each}
					</select>
				</label>
				<label class="hse-field"><span>Month</span>
					<select class="hse-input" bind:value={month}>
						<option value="">All</option>
						{#each MONTHS as name, m (name)}<option value={String(m)}>{name}</option>{/each}
					</select>
				</label>
				<label class="hse-field"><span>Department</span>
					<select class="hse-input" value={dept} onchange={(e) => setDept(e.currentTarget.value)}>
						<option value="">All</option>
						{#each deptOptions as v (v)}<option value={v}>{v}</option>{/each}
					</select>
				</label>
				<label class="hse-field"><span>Location</span>
					<select class="hse-input" value={location} onchange={(e) => setLocation(e.currentTarget.value)}>
						<option value="">All</option>
						{#each locationOptions as v (v)}<option value={v}>{v}</option>{/each}
					</select>
				</label>
				<label class="hse-field"><span>Project ID</span>
					<select class="hse-input" bind:value={project}>
						<option value="">All</option>
						{#each projectChoices as v (v)}<option value={v}>{v}</option>{/each}
					</select>
				</label>
				<button type="button" class="hse-btn ghost reset" onclick={reset}><RotateCcw size={15} /> Reset</button>
			</div>

			<div class="kpis">
				<div class="hse-card kpi"><span>Unique Sites Assessed</span><b data-kpi="sites">{data.sites.length}</b><small>sites</small></div>
				<div class="hse-card kpi"><span>Total Audit Records</span><b data-kpi="audits">{data.audits}</b><small>audits</small></div>
				<div class="hse-card kpi">
					<span>Overall Average Score</span>
					<b data-kpi="overall">{pct(data.overall, 1)}</b>
					<small>{#if data.overall != null}{@render tag(data.overall)} {LEVELS[levelOf(data.overall) - 1]}{:else}No score yet{/if}</small>
				</div>
				<div class="hse-card kpi"><span>Sites Below {TARGET}%</span><b data-kpi="below">{data.belowTarget}</b><small>require attention</small></div>
				<div class="hse-card kpi"><span>Total Findings</span><b data-kpi="findings">{data.totalFindings}</b><small>Partial/No</small></div>
			</div>

			<div class="panels two">
				<div class="hse-card">
					<h3>Monthly Trend (Vs {TARGET}% Target)</h3>
					<svg viewBox="0 0 420 214" role="img" aria-label="Average audit score by month">
						{#each gridLines as v (v)}
							<text x="0" y={y(v) + 4}>{v}</text>
							<line x1="24" x2="416" y1={y(v)} y2={y(v)} />
						{/each}
						<line class="target" x1="24" x2="416" y1={y(TARGET)} y2={y(TARGET)} />
						<polyline points={points.map((p) => `${x(p.m)},${y(p.v)}`).join(' ')} />
						{#each points as p (p.m)}
							<circle cx={x(p.m)} cy={y(p.v)} r="3.5" />
							<text class="value" x={x(p.m)} y={y(p.v) - 8}>{p.v.toFixed(0)}</text>
						{/each}
						{#each MONTHS as name, m (name)}<text class="month" x={x(m)} y="208">{name}</text>{/each}
						{#each data.months as v, m (m)}
							{#if v == null}<text class="value zero" x={x(m)} y={y(0) - 4}>0</text>{/if}
						{/each}
					</svg>
				</div>
				<div class="hse-card">
					<h3>Top Items Needing Focus (Total Findings)</h3>
					{#each topItems as t (t.label)}
						{@render bar(t.label, t.count, maxFinding, 'focus', t.count)}
					{/each}
				</div>
			</div>

			<div class="panels">
				<div class="hse-card">
					<h3>Performance Level Distribution (By Site)</h3>
					{#each data.levels as n, i (i)}
						{@render bar(`L${i + 1} ${LEVELS[i]}`, n, maxLevel, `l${i + 1}`, n)}
					{/each}
				</div>
				<div class="hse-card">
					<h3>Department Comparison</h3>
					{#each data.departments as d (d.label)}
						{@render bar(d.label, d.score ?? 0, 100, `l${levelOf(d.score ?? 0)}`, pct(d.score))}
					{/each}
				</div>
				<div class="hse-card">
					<h3>Quarterly Performance</h3>
					{#each data.quarters as q (q.label)}
						{@render bar(q.score == null ? q.label : `${q.label} · L${levelOf(q.score)}`, q.score ?? 0, 100, `l${levelOf(q.score ?? 0)}`, pct(q.score))}
					{/each}
				</div>
			</div>

			<div class="hse-card">
				<h3>Project Tracker</h3>
				<p class="hse-hint">Select a project to drill down. Select it again to show all.</p>
				<div class="scroller">
					<table>
						<thead>
							<tr>
								<th>Project ID</th><th>Dept</th><th>Location</th><th>Q1</th><th>Q2</th><th>Q3</th><th>Q4</th><th>Avg</th><th>Level</th><th>Trend</th>
							</tr>
						</thead>
						<tbody>
							{#each data.sites as s (s.id)}
								<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
								<tr class:selected={project === s.id} onclick={() => drill(s.id)}>
									<td data-label="Project ID" class="id">
										<button type="button" title={s.name} onclick={(e) => (e.stopPropagation(), drill(s.id))} aria-pressed={project === s.id} data-no-translate>{s.id}</button>
									</td>
									<td data-label="Dept">{s.dept}</td>
									<td data-label="Location">{s.location}</td>
									{#each s.quarters as q, i (i)}<td data-label="Q{i + 1}" class="q">{pct(q)}</td>{/each}
									<td data-label="Avg"><b>{pct(s.score, 1)}</b></td>
									<td data-label="Level">{#if s.score != null}{@render tag(s.score)}{:else}–{/if}</td>
									<td data-label="Trend" data-no-translate>{change(s.change)}</td>
								</tr>
							{:else}
								<tr class="none">
									<td data-label="Project ID" class="id">–</td>
									<td data-label="Dept">–</td>
									<td data-label="Location">–</td>
									{#each [1, 2, 3, 4] as q (q)}<td data-label="Q{q}" class="q">0%</td>{/each}
									<td data-label="Avg"><b>0.0%</b></td>
									<td data-label="Level">–</td>
									<td data-label="Trend" data-no-translate>0.0 pp</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</div>

			<p class="note">
				L1 Initial &lt;50% | L2 Reactive 50–64% | L3 Defined 65–79% | L4 Managed 80–95% | L5 Optimised 96–100%.
				Dashboard score = (Yes×1 + Partial×0.5) ÷ applicable items, N/A excluded. The individual audit score below gives Partial no marks.
			</p>
		{/if}
	{/if}
</section>

<style>
	.dashboard {
		--l1: #b3261e;
		--l2: #c8641e;
		--l3: #a87c00;
		--l4: #1a8a8f;
		--l5: #0b5c63;
		display: flex;
		flex-direction: column;
		gap: 12px;
		min-width: 0;
	}

	:global(:root[data-theme='dark']) .dashboard {
		--l5: #13777f;
	}

	.head {
		display: flex;
		align-items: center;
		gap: 12px;
		width: 100%;
		padding: 14px 18px;
		border: 0;
		border-bottom: 3px solid #1a8a8f;
		border-radius: 12px;
		background: #14283f;
		color: #fff;
		font-family: inherit;
		text-align: left;
		cursor: pointer;
	}

	.titles {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 3px;
		min-width: 0;
	}

	.titles strong {
		font-size: 16px;
		letter-spacing: 0.02em;
		text-transform: uppercase;
	}

	.titles small {
		color: #c9d6e4;
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.05em;
		text-transform: uppercase;
	}

	.chevron {
		display: flex;
		transition: transform 0.2s ease;
	}

	.chevron.open {
		transform: rotate(180deg);
	}

	.filters {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
		align-items: end;
		gap: 10px;
	}

	.kpis {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
		gap: 10px;
	}

	.kpi {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 14px;
		border-top: 3px solid var(--bm-navy);
	}

	.kpi > span,
	.kpi small {
		color: var(--muted);
		font-size: 12px;
	}

	.kpi b {
		color: var(--heading);
		font-size: 28px;
		line-height: 1.2;
	}

	.panels {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr));
		gap: 12px;
	}

	.panels.two {
		grid-template-columns: repeat(auto-fit, minmax(min(380px, 100%), 1fr));
	}

	.empty {
		color: var(--muted);
		text-align: center;
	}

	.bar-row {
		display: grid;
		grid-template-columns: minmax(92px, 130px) 1fr 40px;
		align-items: center;
		gap: 8px;
		margin: 7px 0;
		font-size: 12px;
		color: var(--ink);
	}

	.bar-row b {
		text-align: right;
	}

	.track {
		height: 12px;
		overflow: hidden;
		border-radius: 6px;
		background: var(--line-soft);
	}

	.track i {
		display: block;
		height: 100%;
	}

	.focus {
		background: var(--l2);
	}

	.l1 {
		background: var(--l1);
	}

	.l2 {
		background: var(--l2);
	}

	.l3 {
		background: var(--l3);
	}

	.l4 {
		background: var(--l4);
	}

	.l5 {
		background: var(--l5);
	}

	.level {
		display: inline-block;
		padding: 1px 7px;
		border-radius: 9px;
		color: #fff;
		font-size: 11px;
		font-weight: 700;
	}

	svg {
		display: block;
		width: 100%;
		height: auto;
		max-height: 320px;
	}

	svg text {
		fill: var(--muted);
		font-size: 11px;
	}

	svg text.value,
	svg text.month {
		text-anchor: middle;
	}

	svg text.value {
		fill: var(--heading);
		font-weight: 700;
	}

	svg text.value.zero {
		fill: var(--muted);
	}

	svg line {
		stroke: var(--line-soft);
	}

	svg line.target {
		stroke: var(--l1);
		stroke-dasharray: 5 4;
	}

	svg polyline {
		fill: none;
		stroke: var(--bm-blue);
		stroke-width: 2.5;
	}

	svg circle {
		fill: var(--bm-blue);
	}

	.scroller {
		max-height: 420px;
		overflow: auto;
		margin-top: 8px;
	}

	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 12px;
		color: var(--ink);
	}

	th,
	td {
		padding: 8px 9px;
		border-bottom: 1px solid var(--line-soft);
		text-align: left;
		white-space: nowrap;
	}

	th {
		position: sticky;
		top: 0;
		background: #14283f;
		color: #fff;
		font-weight: 600;
	}

	tbody tr {
		cursor: pointer;
	}

	tbody tr:nth-child(even) {
		background: var(--surface-alt);
	}

	tbody tr:hover,
	tbody tr.selected {
		background: var(--line-soft);
	}

	tbody tr.none,
	tbody tr.none:hover {
		background: none;
		cursor: default;
	}

	.id button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--bm-blue);
		font: inherit;
		font-weight: 700;
		cursor: pointer;
	}

	.note {
		margin: 0;
		color: var(--muted);
		font-size: 12px;
	}

	@media (max-width: 640px) {
		.filters {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.reset {
			grid-column: 1 / -1;
		}

		.kpis {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.kpi:last-child {
			grid-column: 1 / -1;
		}

		.scroller {
			max-height: 520px;
		}

		thead {
			display: none;
		}

		table,
		tbody {
			display: block;
		}

		tbody tr {
			display: grid;
			grid-template-columns: repeat(4, minmax(0, 1fr));
			gap: 8px;
			margin-bottom: 8px;
			padding: 10px;
			border: 1px solid var(--line-soft);
			border-radius: 10px;
		}

		tbody tr.selected {
			border-color: var(--bm-blue);
		}

		td {
			display: flex;
			flex-direction: column;
			align-items: flex-start;
			gap: 2px;
			padding: 0;
			border: 0;
			white-space: normal;
		}

		td::before {
			content: attr(data-label);
			color: var(--muted);
			font-size: 10px;
			font-weight: 700;
			text-transform: uppercase;
		}

		td.id {
			grid-column: span 2;
			font-size: 14px;
		}

		td:last-child {
			grid-column: span 2;
		}

		td.id button {
			min-height: 24px;
			text-align: left;
		}
	}
</style>