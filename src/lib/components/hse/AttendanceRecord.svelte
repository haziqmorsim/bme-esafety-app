<script>
	import { untrack } from 'svelte';
	import UserCheck from '@lucide/svelte/icons/user-check';
	import Spinner from '$lib/components/Spinner.svelte';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';
	import { getSupabase } from '$lib/supabase';
	import { requireUser } from '$lib/auth-guard';
	import { DAILY_FORMS, submissionTiming, mergeTiming, MYDateKey } from '$lib/submission-timing';
	import DateInput from '$lib/components/hse/DateInput.svelte';
	import { formatDMY } from '$lib/hse/dates';
	import { weekStart, shiftDay, WEEKLY_PPE_START } from '$lib/hse/weekly';

	let selectedDate = $state('');
	let searchText = $state('');
	let rows = $state([]);
	let errorMsg = $state('');
	let loading = $state(false);
	let noNameMatch = $state(false);

	let currentPage = $state(1);
	const pageSize = 20;

	const paginated = $derived(pageSlice(rows, currentPage, pageSize));
	let loadToken = 0;
	let supervisorCache = null;

	function displayName(profile) {
		return `${profile.first_name ?? ''} ${profile.last_name ?? ''}`.trim() || profile.email || '—';
	}

	function formatDate(key) {
		return formatDMY(key);
	}

	async function fetchSubmissions(supabase, table, dateColumn, supervisorIds, date) {
		if (supervisorIds.length === 0) return [];

		const BATCH = 1000;
		const all = [];

		for (let from = 0; ; from += BATCH) {
			let query = supabase
				.from(table)
				.select(`created_by, created_at, ${dateColumn}`)
				.in('created_by', supervisorIds)
				.order('id', { ascending: true })
				.range(from, from + BATCH - 1);

			if (date) query = query.eq(dateColumn, date);

			const { data, error } = await query;
			if (error) throw error;

			all.push(...(data ?? []));
			if ((data ?? []).length < BATCH) break;
		}

		return all;
	}

	function nextDay(key) {
		return new Date(new Date(`${key}T00:00:00Z`).getTime() + 24 * 60 * 60 * 1000)
			.toISOString()
			.slice(0, 10);
	}

	const cellValue = (timing) => (timing === 'on-time' ? 'Yes' : timing === 'late' ? 'Late' : 'No');

	async function fetchWeeklyPpe(supabase, ids, date) {
		const map = new Map();
		if (!ids.length) return map;
		let query = supabase
			.from('ppe_submissions')
			.select('created_by, week_start, on_time')
			.eq('is_weekly', true)
			.in('created_by', ids)
			.limit(5000);
		if (date) query = query.eq('week_start', weekStart(date));
		const { data, error } = await query;
		if (error) throw error;
		for (const r of data ?? []) {
			if (!r.week_start) continue;
			const key = `${r.created_by}|${r.week_start}`;
			map.set(key, mergeTiming(map.get(key), r.on_time === false ? 'late' : 'on-time'));
		}
		return map;
	}

	async function loadSupervisors(supabase) {
		if (supervisorCache) return supervisorCache;

		const { data, error } = await supabase
			.from('profiles')
			.select('id, nickname, first_name, last_name, email, position, created_at')
			.eq('position', 'Site Safety Supervisor')
			.order('first_name', { ascending: true });

		if (error) throw error;

		supervisorCache = data ?? [];
		return supervisorCache;
	}

	async function loadAttendance(date, search) {
		const token = ++loadToken;
		loading = true;
		errorMsg = '';
		noNameMatch = false;
		rows = [];

		try {
			const auth = await requireUser();
			const supabase = getSupabase();
			if (!auth || !supabase || token !== loadToken) return;

			const everyone = await loadSupervisors(supabase);
			if (token !== loadToken) return;

			const needle = search.toLowerCase();
			const supervisors = needle
				? everyone.filter((u) => displayName(u).toLowerCase().includes(needle))
				: everyone;

			if (supervisors.length === 0) {
				noNameMatch = true;
				return;
			}

			const ids = supervisors.map((u) => u.id);

			const weekly = await fetchWeeklyPpe(supabase, ids, date);
			const todayKey = MYDateKey(new Date().toISOString());
			const results = await Promise.all(
				Object.entries(DAILY_FORMS).map(async ([key, form]) => ({
					key,
					dateColumn: form.dateColumn,
					data: await fetchSubmissions(supabase, form.table, form.dateColumn, ids, date)
				}))
			);

			if (token !== loadToken) return;

			const byDay = new Map();
			for (const { key, dateColumn, data } of results) {
				for (const sub of data) {
					const day = String(sub[dateColumn] ?? '').slice(0, 10);
					if (!day) continue;

					const mapKey = `${sub.created_by}|${day}`;
					const entry = byDay.get(mapKey) ?? { tbm: null, ppe: null, hkp: null };
					entry[key] = mergeTiming(entry[key], submissionTiming(sub, dateColumn));
					byDay.set(mapKey, entry);
				}
			}

			const build = (u, day, entry) => {
				const etbm = cellValue(entry.tbm);
				let eppe;
				if (day < WEEKLY_PPE_START) {
					eppe = cellValue(entry.ppe);
				} else {
					const week = weekStart(day);
					const timing = weekly.get(`${u.id}|${week}`);
					eppe = timing ? cellValue(timing) : todayKey > shiftDay(week, 5) ? 'No' : '-';
				}
				const ehkp = cellValue(entry.hkp);

				return {
					id: `${u.id}|${day}`,
					date: day,
					name: displayName(u),
					etbm,
					eppe,
					ehkp,
					status: [etbm, eppe, ehkp].every((v) => v !== 'No') ? 'Present' : 'Absent'
				};
			};

			const empty = { tbm: null, ppe: null, hkp: null };
			let built;

			if (date) {
				built = supervisors.map((u) => build(u, date, byDay.get(`${u.id}|${date}`) ?? empty));
			} else {
				const today = MYDateKey(new Date().toISOString());
				built = [];

				for (const u of supervisors) {
					const days = [...byDay.keys()]
						.filter((k) => k.startsWith(`${u.id}|`))
						.map((k) => k.split('|')[1])
						.sort();

					let start = MYDateKey(u.created_at) || today;
					if (days.length && days[0] < start) start = days[0];

					let end = today;
					if (days.length && days[days.length - 1] > end) end = days[days.length - 1];

					for (let day = start; day <= end; day = nextDay(day)) {
						built.push(build(u, day, byDay.get(`${u.id}|${day}`) ?? empty));
					}
				}
			}

			built.sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));
			rows = built;
		} catch (e) {
			if (token === loadToken) errorMsg = e?.message ?? String(e);
		} finally {
			if (token === loadToken) loading = false;
		}
	}

	$effect(() => {
		const date = selectedDate;
		const search = searchText.trim();
		currentPage = 1;

		if (!date && !search) {
			loadToken++;
			rows = [];
			errorMsg = '';
			noNameMatch = false;
			loading = false;
			return;
		}

		loading = true;
		const timer = setTimeout(() => untrack(() => loadAttendance(date, search)), search ? 300 : 0);
		return () => clearTimeout(timer);
	});
</script>

<section class="hse-card wda" aria-labelledby="wda-title">
	<h2 id="wda-title" class="hse-card-title"><UserCheck size={18} /> Working Day Attendance Record</h2>

	<div class="date-records">
		<div class="filters">
			<div class="hse-field">
				<label for="wda-search">Search by Name</label>
				<input
					id="wda-search"
					type="text"
					autocomplete="off"
					placeholder="Site safety supervisor name"
					bind:value={searchText}
				/>
			</div>
			<div class="hse-field">
				<label for="wda-date">Filter by Date</label>
				<div class="date-row">
					<div class="filter-date"><DateInput id="wda-date" bind:value={selectedDate} /></div>
					{#if selectedDate}
						<button type="button" class="hse-btn ghost sm" onclick={() => (selectedDate = '')}>Clear</button>
					{/if}
				</div>
			</div>
		</div>
	</div>

	{#if errorMsg}
		<p class="hse-notice warn">{errorMsg}</p>
	{/if}

	<div class="hse-table-wrap">
		<table class="hse-table wda-table">
			<thead>
				<tr>
					<th>Date</th>
					<th>Site Safety Supervisor Name</th>
					<th class="center">eTBM</th>
					<th class="center">ePPE</th>
					<th class="center">eHKP</th>
					<th class="center">Status</th>
				</tr>
			</thead>
			<tbody>
				{#each paginated as r (r.id)}
					<tr>
						<td class="nowrap" data-label="Date">{formatDate(r.date)}</td>
						<td data-label="Supervisor">{r.name}</td>
						<td class="center" class:late={r.etbm === 'Late'} class:miss={r.etbm === 'No'} data-label="eTBM">{r.etbm}</td>
						<td class="center" class:late={r.eppe === 'Late'} class:miss={r.eppe === 'No'} data-label="ePPE">{r.eppe}</td>
						<td class="center" class:late={r.ehkp === 'Late'} class:miss={r.ehkp === 'No'} data-label="eHKP">{r.ehkp}</td>
						<td class="center" data-label="Status">
							<span class="hse-tag {r.status === 'Present' ? 'ok' : 'bad'}">{r.status}</span>
						</td>
					</tr>
				{:else}
					<tr class="empty-row">
						<td colspan="6" class="empty">
							{#if loading}
								<Spinner inline size={110} label="Loading attendance" />
							{:else if !selectedDate && !searchText.trim()}
								Search by Site Safety Supervisor's Name or choose a specific date.
							{:else if noNameMatch}
								No Site Safety Supervisor matches that name.
							{:else}
								No attendance records found.
							{/if}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>

	<Pagination bind:page={currentPage} totalItems={rows.length} {pageSize} />
</section>

<style>
	.date-records {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 12px;
	}

	.filters {
		display: flex;
		align-items: flex-end;
		gap: 16px;
	}

	.filters .hse-field {
		min-width: 0;
	}

	.filters input[type='text'] {
		width: 260px;
	}

	.date-row {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.filter-date {
		cursor: pointer;
	}

	.filter-date::-webkit-calendar-picker-indicator {
		cursor: pointer;
	}

	.wda-table th.center,
	.wda-table td.center {
		text-align: center;
	}

	.nowrap {
		white-space: nowrap;
	}

	.late {
		color: var(--warn);
		font-weight: 800;
	}

	.miss {
		color: var(--muted);
	}

	.empty {
		padding: 22px 16px;
		color: var(--muted);
		text-align: center;
	}

	@media (max-width: 1023px) {
		.date-records {
			flex-wrap: wrap;
			align-items: flex-start;
		}

		.filters {
			flex-wrap: wrap;
		}
	}

	@media (max-width: 600px) {
		.date-records,
		.filters {
			flex-direction: column;
			align-items: stretch;
			width: 100%;
			gap: 10px;
		}

		.filters input[type='text'],
		.filter-date {
			width: 100%;
		}

		.date-row .filter-date {
			flex: 1;
			min-width: 0;
		}

		.wda-table {
			min-width: 0;
		}

		.wda-table thead {
			display: none;
		}

		.wda-table,
		.wda-table tbody,
		.wda-table tr,
		.wda-table td {
			display: block;
			width: 100%;
		}

		.wda-table .empty {
			text-align: center;
		}

		.wda-table tbody tr:not(.empty-row) {
			margin-bottom: 10px;
			padding: 8px 12px;
			border: 1px solid var(--line);
			border-radius: 12px;
			background: var(--surface);
		}

		.wda-table td:not(.empty),
		.wda-table td.center:not(.empty) {
			display: grid;
			grid-template-columns: 96px minmax(0, 1fr);
			gap: 8px;
			align-items: center;
			padding: 4px 0;
			border: none;
			text-align: left;
			white-space: normal;
			overflow-wrap: anywhere;
		}

		.wda-table td:not(.empty)::before {
			content: attr(data-label);
			color: var(--ink);
			font-weight: 700;
		}
	}
</style>