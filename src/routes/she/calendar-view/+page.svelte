<script>
	import { REGIONS } from '$lib/data/regions';
	import ChevronsLeft from '@lucide/svelte/icons/chevrons-left';
	import Spinner from '$lib/components/Spinner.svelte';
	import ChevronsRight from '@lucide/svelte/icons/chevrons-right';
	import Mails from '@lucide/svelte/icons/mails';
	import Files from '@lucide/svelte/icons/files';
	import FileIcon from '@lucide/svelte/icons/file';
	import Mail from '@lucide/svelte/icons/mail';
	import ArrowDownToLine from '@lucide/svelte/icons/arrow-down-to-line';
	import Download from '@lucide/svelte/icons/download';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import Check from '@lucide/svelte/icons/check';
	import Minus from '@lucide/svelte/icons/minus';
	import X from '@lucide/svelte/icons/x';
	import { onMount } from 'svelte';
	import { supabase } from '$lib/supabase';
	import { requireUser } from '$lib/auth-guard';
	import { toast } from '$lib/stores/toast';
	import Modal from '$lib/components/Modal.svelte';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';
	import { sendReport, downloadReport } from '$lib/make';
	import { DAILY_FORMS, MYDateKey, submissionTiming, mergeTiming } from '$lib/submission-timing';
	import { WEEKLY_PPE_START, shiftDay } from '$lib/she/weekly';
	import { sheProfile } from '$lib/she/context';
	import { scrollToInvalid } from '$lib/validation';
	import { formatWorkingTime } from '$lib/she/working-time';

	const DAY_FORMS = { tbm: DAILY_FORMS.tbm, hkp: DAILY_FORMS.hkp };
	const todayKey = MYDateKey(new Date().toISOString());

	const isMonday = (key) => new Date(`${key}T00:00:00Z`).getUTCDay() === 1;
	const isWeeklyPpe = (key) => key >= WEEKLY_PPE_START;

	const startYear = 2026;
	const endYear = 2028;

	const monthNames = [
		'January',
		'February',
		'March',
		'April',
		'May',
		'June',
		'July',
		'August',
		'September',
		'October',
		'November',
		'December'
	];

	let showSubmissionsModal = $state(false);
	let selectedDay = $state(null);
	let selectedDateKey = $state('');
	let submissionStatus = $state({ tbm: null, ppe: null, hkp: null });
	let selectedIsMonday = $derived(selectedDateKey ? isMonday(selectedDateKey) : false);
	let submissionsLoading = $state(false);
	let submissionsError = $state('');
	let workingTime = $state('');
	let dayStatusByDate = $state({});
	let monthStatusError = $state('');
	let monthLoadToken = 0;

	let users = $state([]);
	let usersLoading = $state(false);
	let selectedUserId = $state('');
	let usersError = $state('');

	let currentUserId = $state('');
	const isAdmin = $derived(Boolean($sheProfile?.isAdminDept));
	let accessError = $state('');

	const viewUserId = $derived(isAdmin ? selectedUserId : currentUserId);

	// @ts-ignore
	const months = [];
	for (let y = startYear; y <= endYear; y++) {
		for (let m = 0; m < 12; m++) {
			months.push({ year: y, month: m });
		}
	}

	const today = new Date();

	const currentIndex = months.findIndex(
		(m) => m.year === today.getFullYear() && m.month === today.getMonth()
	);

	let index = $state(currentIndex !== -1 ? currentIndex : 0);

	const viewYear = $derived(months[index].year);

	let holidays = $state([]);
	let holidaysLoading = $state(false);
	let holidaysError = $state('');
	let holidayLoadToken = 0;

	let showHolidayModal = $state(false);
	let holidayMode = $state('create');
	let editingHoliday = $state(null);
	let holidayForm = $state({ holiday_date: '', name: '', regions: [] });
	let regionPick = $state('');
	let holidayFormError = $state('');
	let fieldErr = $state({});
	let holidaySubmitted = $state(false);
	let holidaySaving = $state(false);

	let showDeleteHolidayModal = $state(false);
	let deletingHoliday = $state(null);
	let holidayDeleting = $state(false);
	let holidayDeleteError = $state('');

	const availableRegions = $derived(REGIONS.filter((r) => !holidayForm.regions.includes(r)));
	const allRegionsSelected = $derived(REGIONS.every((r) => holidayForm.regions.includes(r)));

	const HOLIDAY_PAGE_SIZE = 10;
	let holidayPage = $state(1);

	const pagedHolidays = $derived(pageSlice(holidays, holidayPage, HOLIDAY_PAGE_SIZE));

	const holidayNamesByDate = $derived.by(() => {
		const map = {};
		for (const h of holidays) {
			(map[h.holiday_date] ??= []).push(h.name);
		}
		return map;
	});

	function prev() {
		if (index > 0) index -= 1;
	}

	function next() {
		if (index < months.length - 1) index += 1;
	}

	function isToday(day, year, month) {
		if (!day) return false;
		const today = new Date();
		return today.getFullYear() === year && today.getMonth() === month && today.getDate() === day;
	}

	function getDateKey(year, month, day) {
		const mm = String(month + 1).padStart(2, '0');
		const dd = String(day).padStart(2, '0');
		return `${year}-${mm}-${dd}`;
	}

	function formatSelectedDate(day, year, month) {
		if (!day) return '';
		const date = new Date(year, month, day);
		const weekday = date.toLocaleDateString('en-GB', { weekday: 'long' });
		const dateStr = date.toLocaleDateString('en-GB');
		return `${weekday}, ${dateStr}`;
	}

	// @ts-ignore
	function getWeeks(year, month) {
		const first = new Date(year, month, 1);
		const daysInMonth = new Date(year, month + 1, 0).getDate();
		const weeks = [];
		let week = new Array(7).fill(null);

		let dayOfWeek = (first.getDay() + 6) % 7;
		let dayCounter = 1;

		for (let i = dayOfWeek; i < 7 && dayCounter <= daysInMonth; i++) {
			week[i] = dayCounter++;
		}
		weeks.push(week.slice());

		while (dayCounter <= daysInMonth) {
			week = new Array(7).fill(null);
			for (let i = 0; i < 7 && dayCounter <= daysInMonth; i++) {
				week[i] = dayCounter++;
			}
			weeks.push(week.slice());
		}

		while (weeks.length < 6) {
			weeks.push(new Array(7).fill(null));
		}

		return weeks;
	}

	function statusFor(dateKey, map = dayStatusByDate) {
		const base = map[dateKey] ?? {};
		const status = { tbm: base.tbm ?? null, hkp: base.hkp ?? null };
		if (dateKey && isMonday(dateKey)) {
			status.ppe = base.ppe ?? null;
			if (!status.ppe && isWeeklyPpe(dateKey) && todayKey <= shiftDay(dateKey, 5)) status.ppe = 'pending';
		}
		return status;
	}

	function dayState(status) {
		const required = ['tbm', 'hkp'];
		if ('ppe' in status && status.ppe !== 'pending') required.push('ppe');
		const done = required.filter((key) => status[key] === 'on-time' || status[key] === 'late').length;
		if (done === required.length) return 'working';
		if (done > 0) return 'incomplete';
		return 'not-working';
	}

	const STATE_LABEL = {
		working: 'Working',
		incomplete: 'Incomplete',
		'not-working': 'Not Working'
	};

	function submissionLabel(timing) {
		if (timing === 'pending') return 'Not due yet';
		if (timing === 'late') return 'Submitted (Late)';
		return timing ? 'Submitted' : 'Not submitted';
	}

	function getUserName(user) {
		return `${user.first_name ?? ''} ${user.last_name ?? ''}`.trim() || user.email || '-';
	}

	const openSubmissionsModal = (day) => {
		if (!day) return;
		const year = months[index].year;
		const month = months[index].month;
		selectedDay = day;
		selectedDateKey = getDateKey(year, month, day);
		loadSubmissionStatus(day, year, month);
		showSubmissionsModal = true;
	};

	const handleCellKeydown = (event, day) => {
		if (!day) return;
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			openSubmissionsModal(day);
		}
	};

	const closeSubmissionsModal = () => {
		showSubmissionsModal = false;
	};

	async function fetchStatuses(userId, firstDay, lastDay) {
		const forms = Object.entries(DAY_FORMS).map(async ([key, form]) => {
			const { data, error } = await supabase
				.from(form.table)
				.select(`created_at, ${form.dateColumn}`)
				.eq('created_by', userId)
				.gte(form.dateColumn, firstDay)
				.lte(form.dateColumn, lastDay);
			if (error) throw error;
			return { key, form, data: data ?? [] };
		});

		const weeklyPpe = supabase
			.from('ppe_submissions')
			.select('week_start, on_time')
			.eq('created_by', userId)
			.eq('is_weekly', true)
			.gte('week_start', firstDay)
			.lte('week_start', lastDay);

		const ppeForm = DAILY_FORMS.ppe;
		const legacyPpe =
			firstDay < WEEKLY_PPE_START
				? supabase
						.from(ppeForm.table)
						.select(`created_at, ${ppeForm.dateColumn}`)
						.eq('created_by', userId)
						.gte(ppeForm.dateColumn, firstDay)
						.lt(ppeForm.dateColumn, WEEKLY_PPE_START)
						.lte(ppeForm.dateColumn, lastDay)
				: null;

		const [results, weekly, legacy] = await Promise.all([Promise.all(forms), weeklyPpe, legacyPpe]);
		if (weekly.error) throw weekly.error;
		if (legacy?.error) throw legacy.error;

		const map = {};
		for (const { key, form, data } of results) {
			for (const row of data) {
				const dateKey = String(row[form.dateColumn] ?? '').slice(0, 10);
				if (!dateKey) continue;
				map[dateKey] ??= {};
				map[dateKey][key] = mergeTiming(map[dateKey][key], submissionTiming(row, form.dateColumn));
			}
		}

		for (const row of weekly.data ?? []) {
			const dateKey = String(row.week_start ?? '').slice(0, 10);
			if (!dateKey || !isMonday(dateKey)) continue;
			map[dateKey] ??= {};
			map[dateKey].ppe = mergeTiming(map[dateKey].ppe, row.on_time === false ? 'late' : 'on-time');
		}

		for (const row of legacy?.data ?? []) {
			const dateKey = String(row[ppeForm.dateColumn] ?? '').slice(0, 10);
			if (!dateKey || !isMonday(dateKey)) continue;
			map[dateKey] ??= {};
			map[dateKey].ppe = mergeTiming(map[dateKey].ppe, submissionTiming(row, ppeForm.dateColumn));
		}

		return map;
	}

	async function fetchWorkingTime(userId, dateKey) {
		const { data, error } = await supabase
			.from('hkp_submissions')
			.select('work_in, work_out, break_hours, created_at')
			.eq('created_by', userId)
			.eq('activity_date', dateKey)
			.order('created_at', { ascending: false });
		if (error) {
			console.error(error);
			return 'Could not load';
		}
		const row = (data ?? []).find((r) => r.work_in && r.work_out);
		return row ? formatWorkingTime(row.work_in, row.work_out, row.break_hours) : '';
	}

	const loadSubmissionStatus = async (day, year, month) => {
		submissionsLoading = true;
		submissionsError = '';
		submissionStatus = {};
		workingTime = '';

		try {
			const auth = await requireUser();
			if (!auth) return;

			const userId = isAdmin ? selectedUserId || auth.user.id : auth.user.id;
			const dateKey = getDateKey(year, month, day);
			const [map, worked] = await Promise.all([fetchStatuses(userId, dateKey, dateKey), fetchWorkingTime(userId, dateKey)]);
			workingTime = worked;

			dayStatusByDate = { ...dayStatusByDate, [dateKey]: map[dateKey] ?? {} };
			submissionStatus = statusFor(dateKey, map);
		} catch (error) {
			submissionsError = error?.message ?? String(error);
		} finally {
			submissionsLoading = false;
		}
	};

	const loadMonthStatuses = async (year, month, userId) => {
		const token = ++monthLoadToken;
		monthStatusError = '';
		dayStatusByDate = {};

		if (!userId) return;

		try {
			const firstDay = getDateKey(year, month, 1);
			const lastDay = getDateKey(year, month, new Date(year, month + 1, 0).getDate());
			const map = await fetchStatuses(userId, firstDay, lastDay);
			if (token === monthLoadToken) dayStatusByDate = map;
		} catch (error) {
			if (token === monthLoadToken) monthStatusError = error?.message ?? String(error);
		}
	};

	async function loadUsers() {
		if (!isAdmin) return;
		usersError = '';
		usersLoading = true;

		try {
			const { data, error } = await supabase
				.from('profiles')
				.select('id, first_name, last_name, email')
				.order('first_name');

			if (error) {
				usersError = error.message;
				users = [];
				return;
			}

			users = data ?? [];
			if (!selectedUserId) selectedUserId = currentUserId;
		} finally {
			usersLoading = false;
		}
	}

	onMount(async () => {
		const auth = await requireUser();
		if (!auth) return;

		currentUserId = auth.user.id;
		selectedUserId = auth.user.id;
	});

	$effect(() => {
		if (isAdmin && currentUserId && users.length === 0 && !usersLoading) loadUsers();
	});

	$effect(() => {
		loadMonthStatuses(months[index].year, months[index].month, viewUserId);
	});

	$effect(() => {
		loadHolidays(viewYear);
	});

	$effect(() => {
		holidayForm.holiday_date;
		holidayForm.name;
		holidayForm.regions.length;
		holidayFormError = '';
		if (holidaySubmitted) validateHoliday();
	});

	let reportBusy = $state('');

	async function runReportAction(action, scope) {
		if (reportBusy) return;
		const userId = selectedUserId || currentUserId;
		if (scope === 'one' && !userId) {
			toast.error('Select a user first.');
			return;
		}

		const year = months[index].year;
		const month = months[index].month;
		const period = `${monthNames[month]} ${year}`;
		reportBusy = `${action}-${scope}`;

		try {
			if (action === 'download') {
				toast.info('Preparing the Working Day Record...');
				const res = await downloadReport('working-days', { year, month, userId: scope === 'one' ? userId : null });
				if (res.ok) toast.success(`Downloaded ${res.fileName}`);
				else toast.error(res.error);
				return;
			}

			const res = await sendReport({
				report: 'ot',
				year,
				month,
				userId: scope === 'one' ? userId : null,
				recipient: action // 'staff' | 'me'
			});
			if (!res.ok) {
				toast.error(res.error);
				return;
			}

			const count = res.data?.sent ?? 0;
			const target = action === 'me' ? 'your e-mail' : count === 1 ? "the user's e-mail" : "each user's e-mail";
			toast.success(`${count} OT claim report${count === 1 ? '' : 's'} for ${period} will be sent to ${target} shortly.`);
			if (res.data?.skipped?.length) toast.info(`No e-mail address for: ${res.data.skipped.join(', ')}`);
		} finally {
			reportBusy = '';
		}
	}

	function formatHolidayDate(key) {
		if (!key) return '';
		const [y, m, d] = key.split('-').map(Number);
		const date = new Date(y, m - 1, d);
		const weekday = date.toLocaleDateString('en-GB', { weekday: 'long' });
		return `${weekday}, ${String(d).padStart(2, '0')} ${monthNames[m - 1]} ${y}`;
	}

	async function loadHolidays(year) {
		const token = ++holidayLoadToken;
		holidaysLoading = true;
		holidaysError = '';
		holidayPage = 1;

		try {
			const { data, error } = await supabase
				.from('holidays')
				.select('*')
				.gte('holiday_date', `${year}-01-01`)
				.lte('holiday_date', `${year}-12-31`)
				.order('holiday_date', { ascending: true })
				.order('name', { ascending: true });

			if (token !== holidayLoadToken) return;
			if (error) throw error;

			holidays = data ?? [];
		} catch (error) {
			if (token === holidayLoadToken) holidaysError = error?.message ?? String(error);
		} finally {
			if (token === holidayLoadToken) holidaysLoading = false;
		}
	}

	function sortHolidays(list) {
		return [...list].sort(
			(a, b) => a.holiday_date.localeCompare(b.holiday_date) || a.name.localeCompare(b.name)
		);
	}

	function openCreateHoliday() {
		if (!isAdmin) return;
		holidayMode = 'create';
		editingHoliday = null;
		holidayForm = { holiday_date: '', name: '', regions: [] };
		regionPick = '';
		holidayFormError = '';
		fieldErr = {};
		holidaySubmitted = false;
		showHolidayModal = true;
	}

	function openEditHoliday(holiday) {
		if (!isAdmin) return;
		holidayMode = 'edit';
		editingHoliday = holiday;
		holidayForm = {
			holiday_date: holiday.holiday_date,
			name: holiday.name ?? '',
			regions: [...(holiday.regions ?? [])]
		};
		regionPick = '';
		holidayFormError = '';
		fieldErr = {};
		holidaySubmitted = false;
		showHolidayModal = true;
	}

	function closeHolidayModal() {
		if (holidaySaving) return;
		showHolidayModal = false;
	}

	function addRegion() {
		if (regionPick && !holidayForm.regions.includes(regionPick)) {
			holidayForm.regions = [...holidayForm.regions, regionPick];
		}
		regionPick = '';
	}

	function removeRegion(region) {
		holidayForm.regions = holidayForm.regions.filter((r) => r !== region);
	}

	function toggleAllRegions(event) {
		holidayForm.regions = event.currentTarget.checked ? [...REGIONS] : [];
	}

	function validateHoliday() {
		const e = {};
		if (!holidayForm.holiday_date) e.holiday_date = 'Date is required.';
		if (!holidayForm.name?.trim()) e.name = 'Name is required.';
		if (holidayForm.regions.length === 0) e.regions = 'Region is required.';
		fieldErr = e;
		return Object.keys(e).length === 0;
	}

	async function saveHoliday(event) {
		event.preventDefault();
		if (!isAdmin) return;
		holidayFormError = '';

		holidaySubmitted = true;
		if (!validateHoliday()) return void scrollToInvalid('#holiday-form');

		const name = holidayForm.name.trim();

		holidaySaving = true;

		try {
			const auth = await requireUser();
			if (!auth) return;

			const fields = {
				holiday_date: holidayForm.holiday_date,
				name,
				regions: holidayForm.regions
			};

			let saved;
			if (holidayMode === 'create') {
				const { data, error } = await supabase
					.from('holidays')
					.insert({ ...fields, created_by: auth.user.id })
					.select()
					.single();
				if (error) throw error;
				saved = data;
				holidays = sortHolidays([...holidays, saved]);
			} else {
				const { data, error } = await supabase
					.from('holidays')
					.update(fields)
					.eq('id', editingHoliday.id)
					.select();
				if (error) throw error;
				if (!data || data.length === 0) {
					throw new Error('The holiday was not updated. You may not have permission to edit it.');
				}
				saved = data[0];
				holidays = sortHolidays(holidays.map((h) => (h.id === saved.id ? saved : h)));
			}

			if (!saved.holiday_date.startsWith(String(viewYear))) {
				holidays = holidays.filter((h) => h.id !== saved.id);
			} else {
				const position = holidays.findIndex((h) => h.id === saved.id);
				if (position !== -1) holidayPage = Math.floor(position / HOLIDAY_PAGE_SIZE) + 1;
			}

			const wasCreate = holidayMode === 'create';
			holidaySaving = false;
			closeHolidayModal();

			let message = `Holiday "${saved.name}" ${wasCreate ? 'created' : 'updated'} successfully.`;
			if (!saved.holiday_date.startsWith(String(viewYear))) {
				message += ` It is listed under ${saved.holiday_date.slice(0, 4)}.`;
			}
			toast.success(message);
		} catch (error) {
			const msg = error?.message ?? String(error);
			holidayFormError =
				error?.code === '23505' ? 'A holiday with this name already exists on this date.' : msg;
		} finally {
			holidaySaving = false;
		}
	}

	function openDeleteHoliday(holiday) {
		if (!isAdmin) return;
		deletingHoliday = holiday;
		holidayDeleteError = '';
		showDeleteHolidayModal = true;
	}

	function closeDeleteHoliday() {
		if (holidayDeleting) return;
		showDeleteHolidayModal = false;
		deletingHoliday = null;
	}

	async function deleteHoliday() {
		if (!isAdmin || !deletingHoliday) return;
		holidayDeleting = true;
		holidayDeleteError = '';

		try {
			const { data, error } = await supabase
				.from('holidays')
				.delete()
				.eq('id', deletingHoliday.id)
				.select('id');

			if (error) throw error;
			if (!data || data.length === 0) {
				throw new Error('The holiday was not deleted. You may not have permission to delete it.');
			}

			const removedId = deletingHoliday.id;
			const removedName = deletingHoliday.name;
			holidays = holidays.filter((h) => h.id !== removedId);
			holidayDeleting = false;
			closeDeleteHoliday();
			toast.success(`Holiday "${removedName}" deleted successfully.`);
		} catch (error) {
			holidayDeleteError = error?.message ?? String(error);
		} finally {
			holidayDeleting = false;
		}
	}
</script>

<div class="hse-page">
<div class="project-box">
	<p>
		Note: A Working Day needs a Tool Box Meeting and a Housekeeping Inspection submission. The Weekly PPE
		Checklist (submitted on Friday or Saturday) is shown and counted on the Monday of its week.
	</p>

	{#if isAdmin}
		<div class="user-filter">
			<div>
				<p class="filter-label">User</p>
				<div class="user-select-row">
					<select bind:value={selectedUserId} class="user-select">
						{#if users.length === 0}
							<option value={selectedUserId}>{usersLoading ? '' : 'No users found'}</option>
						{/if}
						{#each users as item (item.id)}
							<option value={item.id}>{getUserName(item)}</option>
						{/each}
					</select>
					{#if usersLoading}
						<Spinner inline size={140} label="Loading users" />
					{/if}
				</div>
			</div>
		</div>
	{/if}

	{#if accessError}
		<p class="status-error">{accessError}</p>
	{/if}
	{#if usersError}
		<p class="status-error">{usersError}</p>
	{/if}
	{#if monthStatusError}
		<p class="status-error">{monthStatusError}</p>
	{/if}

	<div class="calendar">
		<div class="calendar-header">
			<button class="nav" onclick={prev} disabled={index === 0}><ChevronsLeft /></button>
			<div class="month-label">{monthNames[months[index].month]} {months[index].year}</div>
			<button class="nav" onclick={next} disabled={index === months.length - 1}
				><ChevronsRight /></button
			>
		</div>

		<div class="weekdays">
			<div><span class="wd-full">Monday</span><span class="wd-short">Mon</span></div>
			<div><span class="wd-full">Tuesday</span><span class="wd-short">Tue</span></div>
			<div><span class="wd-full">Wednesday</span><span class="wd-short">Wed</span></div>
			<div><span class="wd-full">Thursday</span><span class="wd-short">Thu</span></div>
			<div><span class="wd-full">Friday</span><span class="wd-short">Fri</span></div>
			<div><span class="wd-full">Saturday</span><span class="wd-short">Sat</span></div>
			<div><span class="wd-full">Sunday</span><span class="wd-short">Sun</span></div>
		</div>

		{#each getWeeks(months[index].year, months[index].month) as week}
			<div class="week">
				{#each week as day}
					{@const dateKey = day ? getDateKey(months[index].year, months[index].month, day) : ''}
					{@const cellState = day ? dayState(statusFor(dateKey, dayStatusByDate)) : 'not-working'}
					{@const holidayNames = dateKey ? holidayNamesByDate[dateKey] : undefined}
					<div
						class="cell {day ? `state-${cellState}` : ''}"
						class:today={isToday(day, months[index].year, months[index].month)}
						class:clickable={day}
						role="button"
						tabindex={day ? 0 : -1}
						onclick={() => openSubmissionsModal(day)}
						onkeydown={(event) => handleCellKeydown(event, day)}
					>
						{#if day}
							{#if holidayNames}
								<span
									class="holiday-dot"
									title={holidayNames.join(', ')}
									aria-label={`Public holiday: ${holidayNames.join(', ')}`}
								></span>
							{/if}
							<div
								class="cell-status"
								class:status-ok={cellState === 'working'}
								class:status-incomplete={cellState === 'incomplete'}
								class:status-bad={cellState === 'not-working'}
							>
								<span class="status-full">{STATE_LABEL[cellState]}</span>
								<span class="status-icon" aria-hidden="true">
									{#if cellState === 'working'}
										<Check size={16} strokeWidth={3} />
									{:else if cellState === 'incomplete'}
										<Minus size={16} strokeWidth={3} />
									{:else}
										<X size={16} strokeWidth={3} />
									{/if}
								</span>
							</div>
							<div class="day-num">{String(day).padStart(2, '0')}</div>
						{/if}
					</div>
				{/each}
			</div>
		{/each}
	</div>

	<ul class="legend" aria-label="Calendar legend">
		<li class="legend-state"><span class="legend-swatch state-working"></span>Working</li>
		<li class="legend-state"><span class="legend-swatch state-incomplete"></span>Incomplete</li>
		<li class="legend-state"><span class="legend-swatch state-not-working"></span>Not Working</li>
		<li><span class="legend-dot"></span>Holiday</li>
	</ul>

	{#if isAdmin}
		<div class="action-buttons">
			<button
				class="action-button bg-teal"
				aria-label="Mails"
				title="Send OT Claim Report to All Users' E-mails"
				disabled={!!reportBusy}
				onclick={() => runReportAction('staff', 'all')}
			>
				{#if reportBusy === 'staff-all'}<span class="busy-dot"></span>{:else}<Mails />{/if}
			</button>
			<button
				class="action-button bg-navy"
				aria-label="Files"
				title="Send All OT Claim Reports to My E-mail"
				disabled={!!reportBusy}
				onclick={() => runReportAction('me', 'all')}
			>
				{#if reportBusy === 'me-all'}<span class="busy-dot"></span>{:else}<Files />{/if}
			</button>
			<button
				class="action-button bg-green"
				aria-label="Download"
				title="Download All Users' Working Day Records in Excel"
				disabled={!!reportBusy}
				onclick={() => runReportAction('download', 'all')}
			>
				{#if reportBusy === 'download-all'}<span class="busy-dot"></span>{:else}<Download />{/if}
			</button>
			<button
				class="action-button bg-teal"
				aria-label="Mail"
				title="Send OT Claim Report to This User's E-mail"
				disabled={!!reportBusy}
				onclick={() => runReportAction('staff', 'one')}
			>
				{#if reportBusy === 'staff-one'}<span class="busy-dot"></span>{:else}<Mail />{/if}
			</button>
			<button
				class="action-button bg-navy"
				aria-label="File"
				title="Send This User's OT Claim Report to My E-mail"
				disabled={!!reportBusy}
				onclick={() => runReportAction('me', 'one')}
			>
				{#if reportBusy === 'me-one'}<span class="busy-dot"></span>{:else}<FileIcon />{/if}
			</button>
			<button
				class="action-button bg-green"
				aria-label="Arrow down to line"
				title="Download This User's Working Day Record in Excel"
				disabled={!!reportBusy}
				onclick={() => runReportAction('download', 'one')}
			>
				{#if reportBusy === 'download-one'}<span class="busy-dot"></span>{:else}<ArrowDownToLine />{/if}
			</button>
		</div>
	{/if}

	<section class="holidays">
		<div class="holidays-header">
			<h2>Holidays ({viewYear})</h2>
			{#if isAdmin}
				<button class="button-create" onclick={openCreateHoliday}>
					<Plus size={20} /><span>Add Holiday</span>
				</button>
			{/if}
		</div>

		{#if holidaysError}
			<p class="status-error">{holidaysError}</p>
		{/if}

		<div class="holiday-list" class:is-loading={holidaysLoading}>
			{#each pagedHolidays as holiday, i (holiday.id)}
				<div class="holiday-card">
					<div class="holiday-card-header">
						<h3>{(holidayPage - 1) * HOLIDAY_PAGE_SIZE + i + 1}. {holiday.name}</h3>
						{#if isAdmin}
							<div class="holiday-actions">
								<button
									class="icon-button bg-danger"
									onclick={() => openDeleteHoliday(holiday)}
									aria-label="Delete holiday"
									title="Delete holiday"
								>
									<Trash2 size={18} />
								</button>
								<button
									class="icon-button bg-teal"
									onclick={() => openEditHoliday(holiday)}
									aria-label="Edit holiday"
									title="Edit holiday"
								>
									<Pencil size={18} />
								</button>
							</div>
						{/if}
					</div>
					<div class="holiday-row">
						<span class="holiday-label">Date:</span>
						<span>{formatHolidayDate(holiday.holiday_date)}</span>
					</div>
					<div class="holiday-row">
						<span class="holiday-label">Region(s):</span>
						<span>{(holiday.regions ?? []).join(', ')}</span>
					</div>
				</div>
			{:else}
				{#if holidaysLoading}
					<Spinner inline size={140} label="Loading holidays" />
				{:else}
					<p class="holiday-empty">No public holidays recorded for {viewYear}.</p>
				{/if}
			{/each}
		</div>

		<Pagination
			bind:page={holidayPage}
			totalItems={holidays.length}
			pageSize={HOLIDAY_PAGE_SIZE}
			itemLabel="holidays"
		/>
	</section>

	<Modal
		open={showSubmissionsModal}
		title={formatSelectedDate(selectedDay, months[index].year, months[index].month)}
		size="sm"
		onclose={closeSubmissionsModal}
		closeOnBackdrop
	>
		{#if submissionsError}
			<p class="status-error">{submissionsError}</p>
		{:else if submissionsLoading}
			<Spinner inline size={140} label="Loading submissions" />
		{:else}
			<div class="submissions-info">
				<p>Tool Box Meeting (e-TBM):</p>
				<p
					class:status-ok={submissionStatus.tbm === 'on-time'}
					class:status-late={submissionStatus.tbm === 'late'}
					class:status-bad={!submissionStatus.tbm}
				>
					{submissionLabel(submissionStatus.tbm)}
				</p>
			</div>
			<div class="submissions-info">
				<p>Housekeeping (e-HKP):</p>
				<p
					class:status-ok={submissionStatus.hkp === 'on-time'}
					class:status-late={submissionStatus.hkp === 'late'}
					class:status-bad={!submissionStatus.hkp}
				>
					{submissionLabel(submissionStatus.hkp)}
				</p>
			</div>
			{#if selectedIsMonday}
				<div class="submissions-info">
					<p>{isWeeklyPpe(selectedDateKey) ? 'Weekly PPE Checklist (e-PPE):' : 'PPE Visual Inspections (e-PPE):'}</p>
					<p
						class:status-ok={submissionStatus.ppe === 'on-time'}
						class:status-late={submissionStatus.ppe === 'late'}
						class:status-pending={submissionStatus.ppe === 'pending'}
						class:status-bad={!submissionStatus.ppe}
					>
						{submissionLabel(submissionStatus.ppe)}
					</p>
				</div>
			{/if}
			<div class="submissions-info working-time">
				<p>Working Time:</p>
				<p>{workingTime || '-'}</p>
			</div>
		{/if}
	</Modal>
</div>
</div>

<Modal
	open={isAdmin && showHolidayModal}
	title={holidayMode === 'create' ? 'Add Holiday' : 'Edit Holiday'}
	busy={holidaySaving}
	onclose={closeHolidayModal}
>
	<form id="holiday-form" class="holiday-form" novalidate onsubmit={saveHoliday}>
		<label class="field">
			<span class="label-text">Date <span class="required">*</span></span>
			<input
				type="date"
				bind:value={holidayForm.holiday_date}
				onfocus={(e) => e.currentTarget.showPicker?.()}
				class:invalid={fieldErr.holiday_date}
			/>
			{#if fieldErr.holiday_date}<span class="field-err">{fieldErr.holiday_date}</span>{/if}
		</label>

		<label class="field">
			<span class="label-text">Name <span class="required">*</span></span>
			<input type="text" bind:value={holidayForm.name} class:invalid={fieldErr.name} />
			{#if fieldErr.name}<span class="field-err">{fieldErr.name}</span>{/if}
		</label>

		<div class="field">
			<label for="holiday-region"
				><span class="label-text">Region <span class="required">*</span></span></label
			>
			<select
				id="holiday-region"
				bind:value={regionPick}
				onchange={addRegion}
				disabled={availableRegions.length === 0}
				class:invalid={fieldErr.regions}
			>
				<option value="" disabled>
					{availableRegions.length === 0 ? 'All regions selected' : 'Select a region'}
				</option>
				{#each availableRegions as region (region)}
					<option value={region}>{region}</option>
				{/each}
			</select>
			{#if fieldErr.regions}<span class="field-err">{fieldErr.regions}</span>{/if}

			<label class="checkbox-row">
				<input type="checkbox" checked={allRegionsSelected} onchange={toggleAllRegions} />
				All Regions
			</label>

			{#if holidayForm.regions.length > 0}
				<div class="region-list">
					{#each holidayForm.regions as region, i (region)}
						<div class="region-row">
							<span class="region-no">{i + 1}.</span>
							<span class="region-name">{region}</span>
							<button
								type="button"
								class="icon-button bg-danger"
								onclick={() => removeRegion(region)}
								aria-label={`Remove ${region}`}
								title="Remove region"
							>
								<Trash2 size={16} />
							</button>
						</div>
					{/each}
				</div>
			{/if}
		</div>

		{#if holidayFormError}
			<p class="status-error">{holidayFormError}</p>
		{/if}
	</form>

	{#snippet footer()}
		<button class="button-inverted" onclick={closeHolidayModal} disabled={holidaySaving}>
			Cancel
		</button>
		<button type="submit" form="holiday-form" class="button-confirm" disabled={holidaySaving}>
			{#if holidaySaving}
				Saving...
			{:else}
				{holidayMode === 'create' ? 'Add' : 'Update'}
			{/if}
		</button>
	{/snippet}
</Modal>

<Modal
	open={isAdmin && showDeleteHolidayModal && !!deletingHoliday}
	title="Delete Holiday"
	size="sm"
	busy={holidayDeleting}
	onclose={closeDeleteHoliday}
>
	<p>Are you sure you want to delete this holiday?</p>
	{#if deletingHoliday}
		<div class="delete-summary">
			<p><b>Name:</b> {deletingHoliday.name}</p>
			<p><b>Date:</b> {formatHolidayDate(deletingHoliday.holiday_date)}</p>
			<p>
				<b>Region ({deletingHoliday.regions?.length ?? 0}):</b>
				{(deletingHoliday.regions ?? []).join(', ')}
			</p>
		</div>
	{/if}
	<p class="hint">This action cannot be undone.</p>
	{#if holidayDeleteError}
		<p class="status-error">{holidayDeleteError}</p>
	{/if}

	{#snippet footer()}
		<button class="button-inverted" onclick={closeDeleteHoliday} disabled={holidayDeleting}>
			Cancel
		</button>
		<button class="button-danger" onclick={deleteHoliday} disabled={holidayDeleting}>
			{holidayDeleting ? 'Deleting...' : 'Delete'}
		</button>
	{/snippet}
</Modal>

<style>
	.button-danger:hover {
		background-color: #c62828c7;
	}

	.calendar {
		margin-top: 10px;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-md);
		overflow: hidden;
	}

	.calendar-header {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 12px;
		padding: 10px 0;
		font-weight: 600;
	}

	.calendar-header .month-label {
		font-size: 16px;
	}

	.cell {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 90px;
		padding: 8px;
		border-right: 1px solid var(--line-strong);
		border-bottom: 1px solid var(--line-strong);
		position: relative;
		background: var(--surface);
	}

	.cell.clickable {
		cursor: pointer;
	}

	.cell.today {
		box-shadow: inset 0 0 0 2px var(--ink);
	}

	.cell:last-child {
		border-right: none;
	}

	.day-num {
		position: absolute;
		bottom: 6px;
		right: 8px;
		font-weight: 600;
		color: var(--link);
	}

	.status-icon {
		display: none;
	}

	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 16px;
		list-style: none;
		margin: 10px 0 0;
		padding: 0;
	}

	.legend li {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 12px;
	}

	.legend-swatch {
		width: 14px;
		height: 14px;
		border-radius: var(--r-sm);
		border: 1px solid var(--line-strong);
	}

	.legend-swatch.state-working {
		background-color: var(--success-bg);
		border-color: var(--success);
	}

	.legend-swatch.state-incomplete {
		background-color: var(--warn-bg);
		border-color: var(--warn);
	}

	.legend-swatch.state-not-working {
		background-color: var(--danger-bg);
		border-color: var(--danger);
	}

	.legend-dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background-color: #f57c00;
	}

	.legend-state {
		display: none !important;
	}

	.status-full,
	.status-icon {
		color: inherit;
		font-size: inherit;
		font-weight: inherit;
	}

	.cell-status {
		text-align: center;
		margin-top: 6px;
	}

	.holiday-dot {
		position: absolute;
		top: 6px;
		right: 8px;
		width: 12px;
		height: 12px;
		border-radius: 50%;
		background-color: #f57c00;
	}

	.nav {
		background: none;
		color: var(--link);
		border: none;
		font-size: 18px;
		cursor: pointer;
		padding: 6px 12px;
	}

	.nav:disabled {
		color: #b0b0b0;
		cursor: default;
	}

	.submissions-info {
		display: flex;
		justify-content: space-between;
		margin-bottom: 5px;
	}

	.status-ok {
		color: var(--success);
		font-weight: 600;
	}

	.status-incomplete,
	.status-late {
		color: var(--warn);
		font-weight: 600;
	}

	.status-pending {
		color: var(--ink-soft, #5b6b7a);
		font-weight: 600;
	}

	.status-bad {
		color: var(--danger);
		font-weight: 600;
	}

	.status-error {
		color: var(--danger);
		font-weight: 600;
		margin: 8px 0;
	}

	.hint {
		font-size: 12px;
		color: var(--muted);
		margin: 8px 0 0;
	}

	.weekdays {
		display: grid;
		grid-template-columns: repeat(7, 1fr);
		background: var(--surface-tint);
		border-top: 1px solid var(--line-strong);
		border-bottom: 1px solid var(--line-strong);
	}

	.weekdays > div {
		padding: 10px;
		text-align: center;
		font-weight: 600;
		color: var(--ink);
	}

	.week {
		display: grid;
		grid-template-columns: repeat(7, 1fr);
	}

	.wd-short {
		display: none;
	}

	.user-filter {
		display: flex;
		justify-content: flex-end;
		margin-top: 10px;
	}

	.filter-label {
		margin: 0 0 6px 0;
	}

	.user-select-row {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.user-select-row :global(.spinner-inline) {
		padding: 0;
	}

	.user-select {
		height: 40px;
		width: 350px;
		padding: 0 10px;
		font-size: 14px;
		cursor: pointer;
		background-color: var(--surface);
		color: var(--ink);
	}

	.user-select option {
		background-color: var(--surface);
		color: var(--ink);
	}

	.action-buttons {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		margin-top: 12px;
	}

	.action-button {
		width: 60px;
		height: 44px;
		padding: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		color: #ffffff;
	}

	.action-button:hover,
	.icon-button:hover,
	.button-create:hover {
		opacity: 0.8;
	}

	.action-button:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.busy-dot {
		width: 18px;
		height: 18px;
		border: 2px solid #ffffff;
		border-top-color: transparent;
		border-radius: 50%;
		animation: busy-spin 0.8s linear infinite;
	}

	@keyframes busy-spin {
		to {
			transform: rotate(360deg);
		}
	}

	.bg-teal {
		background-color: var(--brand);
	}

	.bg-navy {
		background-color: var(--fill);
	}

	.bg-green {
		background-color: #31b647;
	}

	.bg-danger {
		background-color: var(--danger-solid);
	}

	.holidays {
		margin-top: 24px;
	}

	.holidays-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
		margin-bottom: 6px;
	}

	.holidays-header h2 {
		margin: 0;
		font-size: 20px;
		font-weight: 600;
	}

	.button-create {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		background-color: var(--brand);
		font-weight: 600;
		padding: 8px 16px;
		color: #ffffff;
	}

	.button-create span {
		color: #ffffff;
	}

	.holiday-list {
		border: 1px solid var(--line);
		border-radius: var(--r-md);
		background-color: var(--surface);
	}

	.holiday-list.is-loading {
		opacity: 0.6;
	}

	.holiday-card {
		padding: 10px 12px;
		border-bottom: 1px solid var(--line);
	}

	.holiday-card:last-child {
		border-bottom: none;
	}

	.holiday-card-header {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 12px;
		margin-bottom: 6px;
	}

	.holiday-card-header h3 {
		margin: 0;
		font-size: 16px;
		font-weight: normal;
	}

	.holiday-actions {
		display: flex;
		gap: 6px;
		flex-shrink: 0;
	}

	.button-confirm {
		background-color: var(--fill);
		font-weight: 600;
		padding: 8px 20px;
	}

	.button-confirm:hover:not(:disabled) {
		background-color: var(--brand);
	}

	.icon-button {
		width: 40px;
		height: 32px;
		padding: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		color: #ffffff;
		flex-shrink: 0;
	}

	.holiday-row {
		display: grid;
		grid-template-columns: 110px 1fr;
		gap: 6px;
		margin-top: 2px;
	}

	.holiday-row span {
		font-size: 13px;
	}

	.holiday-label {
		font-weight: 600;
	}

	.holiday-empty {
		padding: 16px;
		margin: 0;
		text-align: center;
	}

	.holiday-form {
		display: grid;
		gap: 14px;
	}

	.field {
		display: grid;
		gap: 6px;
	}

	.field > span,
	.field > label {
		font-size: 13px;
		font-weight: 600;
	}

	.field input[type='date'],
	.field input[type='text'],
	.field select {
		width: 100%;
		height: 40px;
		border: 1px solid var(--line);
		border-radius: var(--r-md);
		padding: 8px 10px;
		font-size: 14px;
		background-color: var(--surface);
	}

	.field input[type='date'] {
		cursor: pointer;
	}

	.checkbox-row {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 13px;
		cursor: pointer;
		width: fit-content;
	}

	.region-list {
		border: 1px solid var(--line);
		border-radius: var(--r-md);
		max-height: 260px;
		overflow-y: auto;
	}

	.region-row {
		display: grid;
		grid-template-columns: 36px 1fr auto;
		align-items: center;
		gap: 8px;
		padding: 6px 10px;
		border-bottom: 1px solid var(--line-soft);
	}

	.region-row:last-child {
		border-bottom: none;
	}

	.region-row .icon-button {
		width: 32px;
		height: 30px;
	}

	.delete-summary p {
		margin: 2px 0;
		word-break: break-word;
	}

	@media (max-width: 1024px) {
		.project-box p {
			word-break: break-word;
			overflow-wrap: anywhere;
		}

		.calendar {
			overflow-x: auto;
		}

		.calendar-header {
			flex-wrap: wrap;
			gap: 8px;
		}

		.calendar-header .month-label {
			font-size: 15px;
			text-align: center;
			width: 100%;
		}

		.cell {
			min-height: 70px;
			padding: 6px;
		}

		.cell-status {
			font-size: 12px;
			word-break: break-word;
		}

		.day-num {
			font-size: 12px;
		}

		.user-filter {
			justify-content: flex-start;
		}

		.user-filter > div {
			width: 100%;
		}

		.user-select {
			width: 100%;
		}

		.submissions-info {
			gap: 10px;
		}
	}
	@media (max-width: 600px) {
		.calendar-header {
			flex-wrap: nowrap;
			justify-content: space-between;
			gap: 8px;
			padding: 10px 12px;
		}

		.weekdays > div {
			padding: 6px 2px;
			font-size: 11px;
		}

		.week {
			grid-template-columns: repeat(7, minmax(44px, 1fr));
		}

		.wd-full {
			display: none;
		}

		.wd-short {
			display: inline;
		}

		.cell {
			min-height: 60px;
			padding: 4px;
		}

		.status-full {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip: rect(0 0 0 0);
			white-space: nowrap;
		}

		.status-icon {
			display: flex;
			justify-content: center;
		}

		.cell-status {
			margin-top: -10px;
		}

		.cell.state-working {
			background-color: var(--success-bg);
		}

		.cell.state-incomplete {
			background-color: var(--warn-bg);
		}

		.cell.state-not-working {
			background-color: var(--danger-bg);
		}

		.legend-state {
			display: inline-flex !important;
		}

		.day-num {
			font-size: 11px;
			right: 4px;
			bottom: 4px;
		}

		.holiday-dot {
			top: 4px;
			right: 4px;
			width: 9px;
			height: 9px;
		}

		.nav {
			font-size: 16px;
			padding: 4px 8px;
		}

		.action-buttons {
			justify-content: space-between;
		}

		.action-button {
			flex: 1;
			width: auto;
		}

		.holidays-header h2 {
			font-size: 17px;
		}

		.holiday-row {
			grid-template-columns: 1fr;
			gap: 0;
			margin-top: 4px;
		}

		.submissions-info {
			align-items: center;
		}

		.submissions-info p {
			font-size: 13px;
		}
	}
</style>