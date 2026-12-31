<script>
	import { onMount } from 'svelte';
	import UsersRound from '@lucide/svelte/icons/users-round';
	import Download from '@lucide/svelte/icons/download';
	import Plus from '@lucide/svelte/icons/plus';
	import Copy from '@lucide/svelte/icons/copy';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import Search from '@lucide/svelte/icons/search';
	import { requireUser } from '$lib/auth-guard';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';
	import MonthPicker from '$lib/components/she/MonthPicker.svelte';
	import { sheProfile } from '$lib/she/context';
	import {
		BOOKS,
		encodeCell,
		decodeCell,
		decodeRange,
		serialToParts,
		serialToIso,
		monthSerial,
		loadBook,
		aoaToSheet,
		loadSaved,
		saveCells,
		exportBook,
		exportVirtual
	} from '$lib/she/headcounts';
	import {
		WORKER_TYPES,
		normaliseType,
		dailyColumns,
		dailyRows,
		serialMonth,
		sheetMonth,
		projectAverages,
		monthlyWorkers,
		periodSheets
	} from '$lib/she/headcount-workers';
	import { records, loadModules, manhoursOf } from '$lib/she/data';
	import { MH_ROLES } from '$lib/she/constants';
	import { toast } from '$lib/stores/toast';

	const manager = $derived(Boolean($sheProfile?.isManager));
	const PAGE_SIZE = 10;
	const SUMMARY_TYPES = ['Special Project', 'After Sales', 'Normal'];

	let workbooks = $state.raw({});
	let saved = $state.raw({});
	let changes = $state.raw({});
	let loadError = $state('');
	let ready = $state(false);

	let book = $state(0);
	let sheet = $state('');
	let page = $state(0);
	let recPage = $state(1);
	let picked = $state('');
	let view = $state('');
	let message = $state('');
	let busy = $state(false);

	onMount(async () => {
		if (!(await requireUser())) return;
		loadModules(['mh']);
		try {
			saved = await loadSaved();
			changes = Object.fromEntries(Object.entries(saved).map(([k, v]) => [k, { ...v.cells }]));
		} catch (error) {
			loadError = error?.message ?? String(error);
		}
		await Promise.all([ensureBook(0), ensureBook(2)]);
		ready = true;
	});

	async function ensureBook(i) {
		if (workbooks[i]) return;
		try {
			const loaded = await loadBook(i);
			workbooks = { ...workbooks, [i]: loaded };
		} catch (error) {
			loadError = error?.message ?? String(error);
		}
	}

	function choose(i) {
		if (groupOpen) return;
		book = i;
		sheet = '';
		page = 0;
		recPage = 1;
		view = '';
		entry = null;
		message = '';
		ensureBook(i);
	}

	function pickMonth(next) {
		picked = next;
		view = '';
		recPage = 1;
		entry = null;
		message = '';
	}

	const wb = $derived(workbooks[book]);
	const savedVirtual = $derived(
		Object.fromEntries(
			Object.entries(saved)
				.filter(([k, v]) => k.startsWith(`${book}|`) && v.virtual)
				.map(([k, v]) => [k.slice(String(book).length + 1), v.virtual])
		)
	);

	const recordSheets = $derived.by(() => {
		const source = workbooks[2];
		if (!source) return [];
		const added = Object.keys(saved)
			.filter((k) => k.startsWith('2|') && saved[k].virtual)
			.map((k) => k.slice(2));
		return [...new Set([...source.SheetNames, ...added])].map((name) => ({
			name,
			ws: saved[`2|${name}`]?.virtual ?? source.Sheets[name],
			cells: changes[`2|${name}`] ?? {}
		}));
	});
	const workers = $derived(monthlyWorkers(recordSheets));
	const periods = $derived(periodSheets(recordSheets));

	const now = new Date();
	const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
	const month = $derived(picked || Object.keys(workers).filter((m) => m <= today).sort().at(-1) || today);

	const summaryMonths = $derived.by(() => {
		const out = {};
		if (book !== 1 || !wb) return out;
		for (const name of [...wb.SheetNames, ...Object.keys(savedVirtual)]) {
			const sheetData = savedVirtual[name] ?? wb.Sheets[name];
			const cells = changes[`1|${name}`] ?? {};
			const value = (r, c) => {
				const a = encodeCell({ r, c });
				return Object.prototype.hasOwnProperty.call(cells, a) ? cells[a] : (sheetData[a]?.v ?? '');
			};
			for (let r = 8; r < (savedVirtual[name] ? 20 : 25); r++) {
				const key = serialMonth(value(r, 0));
				if (key) out[key] ??= { name, filled: [1, 2, 3, 4, 5, 6].some((c) => Number(value(r, c))) };
			}
		}
		return out;
	});

	const views = $derived.by(() => {
		if (book !== 2 || !wb) return [];
		const found = periods[month] ?? { records: [], summary: [] };
		const records = found.records.length ? found.records : [`eTBM_${month.slice(2, 4)}${month.slice(5)}`];
		return [
			...records.map((name) => ({ name, label: records.length > 1 ? name : 'Records' })),
			...found.summary.map((name) => ({ name, label: 'Workbook Summary' }))
		];
	});

	function draftSheet(name) {
		if (book === 2) {
			return aoaToSheet([['Project ID', 'Project Name', 'Project Type', "Contractor's Name", 'Total Manpower']]);
		}
		const [y, m] = month.split('-').map(Number);
		const end = m >= 4 ? y + 1 : y;
		const copy = JSON.parse(JSON.stringify(wb.Sheets[wb.SheetNames[0]]));
		const title = `BSB - Manpower Summary FY ${end}`;
		copy.A1 = { t: 's', v: title, w: title };
		for (let r = 8; r < 25; r++) {
			for (let c = 0; c < 7; c++) {
				const a = encodeCell({ r, c });
				if (r < 20 && c === 0) {
					const v = monthSerial(end - 1 + Math.floor((3 + r - 8) / 12), ((3 + r - 8) % 12) + 1);
					copy[a] = { ...(copy[a] ?? {}), t: 'n', v, w: String(v), z: 'mmm-yy' };
				} else if (copy[a] && !copy[a].f) {
					delete copy[a];
				}
			}
		}
		return copy;
	}

	const target = $derived.by(() => {
		if (book === 0 || !wb) return { name: '', draft: null };
		let name;
		if (book === 1) {
			const [y, m] = month.split('-').map(Number);
			name = summaryMonths[month]?.name ?? `FY${String(m >= 4 ? y + 1 : y).slice(-2)}`;
		} else {
			name = views.find((v) => v.name === view)?.name ?? views[0]?.name ?? '';
		}
		const exists = wb.SheetNames.includes(name) || Boolean(savedVirtual[name]);
		return { name, draft: exists || !name ? null : draftSheet(name) };
	});

	const virtual = $derived(target.draft ? { ...savedVirtual, [target.name]: target.draft } : savedVirtual);
	const names = $derived(
		wb ? [...wb.SheetNames, ...Object.keys(virtual).filter((n) => !wb.SheetNames.includes(n))].filter((n) => book !== 0 || n.toLowerCase() !== 'guidelines') : []
	);
	const sn = $derived(book === 0 ? (names.includes(sheet) ? sheet : (names[0] ?? '')) : target.name);
	const ws = $derived(virtual[sn] ?? wb?.Sheets?.[sn] ?? { '!ref': 'A1:A1' });
	const key = $derived(`${book}|${sn}`);
	const edits = $derived(changes[key] ?? {});
	const range = $derived.by(() => {
		const r = decodeRange(ws['!ref']);
		for (const a of Object.keys(edits)) {
			const p = decodeCell(a);
			r.e.r = Math.max(r.e.r, p.r);
			r.e.c = Math.max(r.e.c, p.c);
		}
		return r;
	});

	const addr = (r, c) => encodeCell({ r, c });
	const has = (o, a) => Object.prototype.hasOwnProperty.call(o, a);
	const read = (r, c) => {
		const a = addr(r, c);
		return has(edits, a) ? edits[a] : (ws[a]?.v ?? '');
	};
	const display = (r, c) => {
		const a = addr(r, c);
		return has(edits, a) ? edits[a] : (ws[a]?.w ?? ws[a]?.v ?? '');
	};
	const isFormula = (r, c) => Boolean(ws[addr(r, c)]?.f);
	function put(r, c, v) {
		const a = addr(r, c);
		if (!manager || ws[a]?.f) return;
		changes = { ...changes, [key]: { ...(changes[key] ?? {}), [a]: v } };
	}
	const sr = (r, c) => {
		const a = addr(r, c);
		const cells = saved[key]?.cells ?? {};
		return has(cells, a) ? cells[a] : (ws[a]?.v ?? '');
	};
	const n = (r, c) => Number(sr(r, c)) || 0;

	const isStats = $derived(book === 0 && sn === 'Stats (BSB-site)');
	const isSummary = $derived(book === 1);
	const isAvg = $derived(book === 2 && /^Headcount/i.test(sn));
	const isDaily = $derived(book === 2 && !isAvg);
	const isRegister = $derived(book === 0 && !isStats);

	const dates = $derived.by(() => {
		const out = [];
		if (isStats) {
			for (let c = 2; c <= range.e.c; c++) {
				const v = ws[addr(3, c)];
				if (v && typeof v.v === 'number' && v.v > 30000 && v.v < 70000) out.push(c);
			}
		} else if (isSummary) {
			for (let r = 8; r < (virtual[sn] ? 20 : 25); r++) out.push(r);
		}
		return out;
	});
	const monthOf = (x) => serialMonth(isStats ? read(3, x) : read(x, 0));
	const idx = $derived(dates.find((x) => monthOf(x) === month));
	const monthText = $derived(
		new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
	);
	const monthData = $derived(isStats ? workers[month] : null);
	const bounds = $derived(
		isStats && dates.length
			? { min: monthOf(dates[0]), max: monthOf(dates[dates.length - 1]) }
			: { min: '2017-01', max: '2099-12' }
	);
	const marked = $derived(
		isSummary
			? [...new Set([...Object.keys(workers), ...Object.keys(summaryMonths).filter((m) => summaryMonths[m].filled)])]
			: isStats
				? Object.keys(workers)
				: Object.keys(periods).filter((m) => workers[m] || periods[m].filled)
	);
	const localWorkers = (r, i) => {
		const data = workers[serialMonth(read(r, 0))];
		return data ? data[SUMMARY_TYPES[i]].total : Number(read(r, 1 + i * 2)) || 0;
	};
	const intlWorkers = (r, i) => Number(read(r, 2 + i * 2)) || 0;
	function diff() {
		const cells = saved[key]?.cells ?? {};
		return Object.fromEntries(Object.entries(changes[key] ?? {}).filter(([a, v]) => !has(cells, a) || cells[a] !== v));
	}
	async function persist(text = 'Report submitted successfully.', patch = diff()) {
		if (!manager) return false;
		if (!Object.keys(patch).length) {
			message = 'No changes to submit.';
			return true;
		}
		busy = true;
		try {
			const draft = target.draft;
			if (draft) await saveCells(book, sn, {}, draft);
			const res = await saveCells(book, sn, patch);
			saved = { ...saved, [key]: { cells: res.cells, virtual: saved[key]?.virtual ?? draft } };
			if (book !== 0) picked = month;
			changes = { ...changes, [key]: { ...(changes[key] ?? {}), ...patch } };
			message = text;
			toast.success(text);
			return true;
		} catch (error) {
			message = error?.message ?? String(error);
			toast.error(message);
			return false;
		} finally {
			busy = false;
		}
	}

	let groupOpen = $state(false);
	let groupDraft = $state(null);
	function beginGroup() {
		groupDraft = { ...(changes[key] ?? {}) };
		groupOpen = true;
		message = '';
	}
	function cancelGroup() {
		if (groupDraft) changes = { ...changes, [key]: groupDraft };
		groupOpen = false;
		groupDraft = null;
	}
	async function submitGroup() {
		if (await persist()) {
			groupOpen = false;
			groupDraft = null;
		}
	}

	let entry = $state(null);
	let search = $state('');
	let typeFilter = $state('');
	const reader = $derived({ read, lastRow: range.e.r, lastCol: range.e.c });
	const columns = $derived(isDaily ? dailyColumns(reader) : null);
	const daily = $derived(isDaily ? new Map(dailyRows(reader).map((x) => [x.row, x])) : new Map());
	const all = $derived(
		isAvg || isDaily
			? Array.from({ length: range.e.r }, (_, i) => i + 1).filter((r) => read(r, 0) && read(r, 1) && String(read(r, 0)) !== 'Project ID')
			: []
	);
	const typeOf = (r) => normaliseType(read(r, 2)) || String(read(r, 2)).trim();
	const dateText = (r) => {
		const serial = daily.get(r)?.serial;
		return serial ? serialToIso(serial).split('-').reverse().join('-') : '';
	};
	const listRows = $derived.by(() => {
		const query = search.trim().toLowerCase();
		return all.filter((r) => {
			if (typeFilter && typeOf(r) !== typeFilter) return false;
			return [display(r, 0), display(r, 1), typeOf(r), isAvg ? display(r, 3) : (daily.get(r)?.contractor ?? ''), dateText(r)]
				.some((v) => String(v).toLowerCase().includes(query));
		});
	});

	function openEntry(r, copy = false) {
		if (!manager) return;
		let vals = ['', '', 'After Sales', ''];
		if (!isAvg) vals.push('');
		if (r != null) {
			const rec = daily.get(r);
			vals = [String(read(r, 0)), String(read(r, 1)), typeOf(r)];
			if (isAvg) vals.push(String(read(r, 3)));
			else vals.push(rec?.contractor ?? '', String(rec?.total ?? ''));
		}
		entry = { key, row: copy ? null : r, vals };
		message = '';
	}
	async function commitEntry(remove = false, row = null) {
		if (!manager) return;
		if (!remove && !entry) return;
		const v = remove ? [] : entry.vals.map((x) => String(x ?? '').trim());
		const figure = isAvg ? 3 : 4;
		const dated = !remove && !isAvg && Boolean(daily.get(entry.row)?.serial);
		if (
			!remove &&
			(v.some((x, i) => x === '' && !(dated && i === 3)) ||
				!Number.isFinite(Number(v[figure])) ||
				Number(v[figure]) < 0 ||
				(!isAvg && !Number.isInteger(Number(v[figure]))))
		) {
			message = 'Complete all fields with valid non-negative figures.';
			return toast.error(message);
		}
		const target = remove ? row : entry.row;
		const r = target ?? Math.max(isAvg ? 2 : 1, range.e.r + 1);
		const patch = {};
		const set = (c, value) => {
			const a = addr(r, c);
			if (!ws[a]?.f) patch[a] = value;
		};
		if (isAvg) {
			for (let c = 0; c < 4; c++) set(c, remove ? '' : v[c]);
		} else {
			const { contractor, total } = columns;
			if (remove) {
				for (let c = 0; c < Math.max(contractor, total) + 1; c++) set(c, '');
			} else {
				for (let c = 0; c < 3; c++) set(c, v[c]);
				set(contractor, v[3]);
				if (!read(0, contractor)) patch[addr(0, contractor)] = "Contractor's Name";
			}
			patch[addr(r, total)] = remove ? '' : String(Number(v[4]));
		}
		if (await persist(remove ? 'Record removed.' : 'Record submitted successfully.', patch)) {
			entry = null;
			const position = listRows.indexOf(r);
			if (!remove && position >= 0) recPage = Math.floor(position / PAGE_SIZE) + 1;
		}
	}

	const regCols = $derived(isRegister ? Array.from({ length: range.e.c }, (_, i) => i + 1).filter((c) => read(4, c)) : []);
	const regRows = $derived(
		isRegister ? Array.from({ length: Math.max(0, range.e.r - 5) }, (_, i) => i + 6).filter((r) => regCols.some((c) => read(r, c))) : []
	);
	const regRow = $derived(page >= 6 ? page : regRows[0] || 6);

	let manProject = $state('');
	const manEntries = $derived(($records.mh ?? []).filter((r) => String(r.date ?? '').startsWith(month)));
	const manProjects = $derived([...new Set(manEntries.map((r) => r.site))].sort());
	const manpower = $derived.by(() => {
		const entries = manEntries.filter((r) => !manProjects.includes(manProject) || r.site === manProject);
		const map = new Map(MH_ROLES.map((label) => [label.toLowerCase(), { label, heads: 0, manhours: 0, sites: {} }]));
		const days = {};
		for (const entry of entries) {
			(days[entry.site] ??= new Set()).add(entry.date);
			const list = entry.breakdown ?? [{ designation: 'No Designation', heads: entry.heads, manhours: entry.total }];
			for (const x of list) {
				const heads = Number(x.heads) || 0;
				const hours = manhoursOf(x);
				const label = String(x.designation ?? '').trim();
				if (!label || (!heads && !hours)) continue;
				if (!map.has(label.toLowerCase())) map.set(label.toLowerCase(), { label, heads: 0, manhours: 0, sites: {} });
				const row = map.get(label.toLowerCase());
				row.heads += heads;
				row.manhours += hours;
				row.sites[entry.site] = (row.sites[entry.site] ?? 0) + heads;
			}
		}
		const rows = [...map.values()].map((row) => ({
			...row,
			average: Object.entries(row.sites).reduce((a, [site, heads]) => a + heads / days[site].size, 0)
		}));
		const sum = (key) => rows.reduce((a, row) => a + row[key], 0);
		return { rows, entries: entries.length, heads: sum('heads'), average: sum('average'), manhours: sum('manhours') };
	});
	const oneDecimal = (v) => v.toLocaleString('en-MY', { maximumFractionDigits: 1 });

	const statsBars = $derived.by(() => {
		if (!manager) return null;
		let bars = [];
		let metric = '';
		if (isSummary && idx != null) {
			metric = 'Workers by project type';
			bars = SUMMARY_TYPES.map((l, i) => ({ l, v: localWorkers(idx, i) + n(idx, 2 + i * 2) })).sort((a, b) => a.l.localeCompare(b.l));
		} else if (isStats && idx != null) {
			metric = 'Reported workers by category';
			bars = [4, 26, 48].map((g) => ({ l: String(sr(g, 1)), v: n(g + 1, idx) }));
		} else if (isDaily) {
			metric = 'Average workers by project';
			bars = projectAverages(dailyRows(reader))
				.filter((x) => x.workers > 0)
				.map((x) => ({ l: x.name, v: x.workers }))
				.sort((a, b) => b.v - a.v);
		} else if (isAvg) {
			metric = 'Average workers by project';
			const m = {};
			for (let r = 1; r <= range.e.r; r++) {
				const id = sr(r, 0);
				const name = sr(r, 1);
				if (!id || !name || id === 'Project ID') continue;
				m[id] ??= { l: String(name), sum: 0, count: 0 };
				m[id].sum += n(r, 3);
				m[id].count++;
			}
			bars = Object.values(m)
				.map((x) => ({ l: x.l, v: Math.round((x.sum / x.count) * 10) / 10 }))
				.sort((a, b) => b.v - a.v);
		} else {
			metric = 'Recorded register entries';
			let count = 0;
			for (let r = 6; r <= range.e.r; r++) if (sr(r, 1) || sr(r, 4)) count++;
			bars = [{ l: sn, v: count }];
		}
		return { metric, bars, max: Math.max(1, ...bars.map((x) => x.v)) };
	});

	function withLocalWorkers(source) {
		const out = { ...source };
		for (const name of names) {
			const target = virtual[name] ?? wb.Sheets[name];
			const cells = { ...(source[`1|${name}`] ?? {}) };
			const value = (r, c) => (has(cells, addr(r, c)) ? cells[addr(r, c)] : (target[addr(r, c)]?.v ?? ''));
			for (let r = 8; r < (virtual[name] ? 20 : 25); r++) {
				const data = workers[serialMonth(value(r, 0))];
				if (!data) continue;
				SUMMARY_TYPES.forEach((type, i) => (cells[addr(r, 1 + i * 2)] = String(data[type].total)));
				const sum = String(SUMMARY_TYPES.reduce((s, type) => s + data[type].total, 0));
				if (target[addr(r, 9)] && !target[addr(r, 9)].f) cells[addr(r, 9)] = sum;
			}
			out[`1|${name}`] = cells;
		}
		return out;
	}

	async function runExport() {
		busy = true;
		try {
			const all = isSummary ? withLocalWorkers(changes) : changes;
			if (virtual[sn]) await exportVirtual(sn, ws, all[key]);
			else
				await exportBook(
					book,
					Object.fromEntries(Object.entries(all).map(([k, cells]) => [k, { cells }]))
				);
		} catch (error) {
			toast.error(`Export failed: ${error?.message ?? error}`);
		} finally {
			busy = false;
		}
	}
</script>

{#snippet cellInput(r, c, numeric = false, label = '')}
	{#if isFormula(r, c)}
		<span class="formula" title="Calculated in the workbook">{String(display(r, c))}</span>
	{:else}
		<input
			class="hse-input"
			type={numeric ? 'number' : 'text'}
			min={numeric ? 0 : undefined}
			step={numeric ? 'any' : undefined}
			inputmode={numeric ? 'decimal' : undefined}
			aria-label={label || undefined}
			disabled={!manager}
			value={String(numeric ? read(r, c) : display(r, c))}
			oninput={(e) => put(r, c, e.currentTarget.value)}
		/>
	{/if}
{/snippet}

{#snippet entryControl(label, c, type = 'text', required = true)}
	<label class="hse-field">
		<span class:req={required}>{label}</span>
		{#if type === 'select'}
			<select value={entry.vals[c]} onchange={(e) => (entry.vals[c] = e.currentTarget.value)}>
				{#each [...new Set([...WORKER_TYPES, entry.vals[c]])].filter(Boolean) as x (x)}<option value={x}>{x}</option>{/each}
			</select>
		{:else}
			<input
				{type}
				min={type === 'number' ? 0 : undefined}
				step={type === 'number' ? (isAvg ? 'any' : 1) : undefined}
				inputmode={type === 'number' ? 'decimal' : undefined}
				bind:value={entry.vals[c]}
			/>
		{/if}
	</label>
{/snippet}

<div class="hse-page hc">
	<section class="hse-card head-card">
		<div class="title-row">
			<div>
				<h2 class="hse-card-title"><UsersRound size={18} /> Headcounts</h2>
				<p class="hse-hint">Workforce reporting & OSH statistics</p>
			</div>
			<button type="button" class="hse-btn green" onclick={runExport} disabled={busy || groupOpen || !wb || Boolean(target.draft)}><Download size={16} /> Excel</button>
		</div>

		{#if loadError}<p class="hse-notice danger">{loadError}</p>{/if}

		<div class="filters">
			<label class="hse-field"><span>Headcount Category</span>
				<select value={book === 0 ? 'group' : 'international'} disabled={groupOpen} onchange={(e) => choose(e.currentTarget.value === 'group' ? 0 : 1)}>
					<option value="group">Group Headcount</option>
					<option value="international">International Headcount</option>
				</select>
			</label>
			<label class="hse-field"><span>Report Type</span>
				<select value={book} disabled={groupOpen} onchange={(e) => choose(Number(e.currentTarget.value))}>
					{#each book === 0 ? [[0, 'OSH Stat & Accident']] : [[1, 'Contractor Headcount Summary'], [2, 'Average Workers by Project']] as [v, l] (v)}<option value={v}>{l}</option>{/each}
				</select>
			</label>
			{#if book === 0}
				<label class="hse-field"><span>Worksheet</span>
					<select value={sn} disabled={groupOpen} onchange={(e) => { sheet = e.currentTarget.value; page = 0; entry = null; }}>
						{#each names as name (name)}<option value={name}>{name}</option>{/each}
					</select>
				</label>
			{/if}
		</div>

		{#if ready && wb && (isStats || book !== 0)}
			<div class="period">
				<div class="hse-field picker">
					<span>Reporting Month</span>
					<MonthPicker value={month} {marked} min={bounds.min} max={bounds.max} disabled={groupOpen || busy} onchange={pickMonth} />
				</div>
				{#if isStats && manager && !groupOpen && idx != null}
					<button type="button" class="hse-btn navy add" onclick={beginGroup}><Plus size={14} /> Add / Edit Monthly Data</button>
				{/if}
				{#if views.length > 1}
					<div class="views" role="group" aria-label="Worksheet">
						{#each views as option (option.name)}
							<button type="button" class:active={option.name === sn} aria-pressed={option.name === sn} onclick={() => { view = option.name; recPage = 1; entry = null; }}>{option.label}</button>
						{/each}
					</div>
				{/if}
			</div>
		{/if}
		{#if message}<p class="hse-notice" role="status">{message}</p>{/if}
	</section>

	{#if !ready || !wb}
		<p class="hse-hint">Loading workbook…</p>
	{:else if isStats}
		{#if groupOpen && manager}
			<form class="hse-card accent" onsubmit={(e) => { e.preventDefault(); submitGroup(); }}>
				{#each [4, 26, 48] as g (g)}
					<section class="group">
						<h4>{String(display(g, 1))}</h4>
						<div class="grid">
							{#each Array.from({ length: 20 }, (_, i) => g + i + 1).filter((r) => read(r, 1)) as r (r)}
								<label class="hse-field"><span>{String(read(r, 1))}</span>{@render cellInput(r, idx, r - g < 18, String(read(r, 1)))}</label>
							{/each}
						</div>
					</section>
				{/each}
				<div class="footer">
					<button type="button" class="hse-btn ghost" onclick={cancelGroup} disabled={busy}>Cancel</button>
					<button class="hse-btn navy" disabled={busy}>{busy ? 'Submitting…' : 'Submit Data'}</button>
				</div>
			</form>
		{/if}
		<section class="hse-card">
			<h3 class="hse-card-title">Monthly Average Workers — {monthText}</h3>
			<div class="type-cards">
				{#each WORKER_TYPES as type (type)}
					{@const group = monthData?.[type]}
					<article class="type-card">
						<h4>{type}</h4>
						<b class="type-average">{group?.average ?? 0}</b>
						<span class="type-caption">Average Workers per Project</span>
						<div class="type-totals">
							<span><small>Total Workers</small><b>{group?.total ?? 0}</b></span>
							<span><small>Projects</small><b>{group?.projects.length ?? 0}</b></span>
						</div>
						{#if group?.projects.length}
							<ul class="type-list">
								{#each group.projects as project (project.id)}
									<li>
										<span><b data-no-translate>{project.id}</b><small data-no-translate>{project.name}</small></span>
										<b>{project.workers}</b>
									</li>
								{/each}
							</ul>
						{:else}
							<p class="hse-empty">No records.</p>
						{/if}
					</article>
				{/each}
			</div>
		</section>
	{:else if isSummary}
		<section class="hse-card">
			{#if idx != null}
				{@const sum = (value) => [0, 1, 2].reduce((s, i) => s + value(idx, i), 0)}
				<div class="summary">
					<div class="sum-head" aria-hidden="true"><span>Project Type</span><span>Local Workers</span><span>International Workers</span><span>Total</span></div>
					{#each WORKER_TYPES as x (x)}
						{@const i = SUMMARY_TYPES.indexOf(x)}
						<div class="sum-row">
							<b>{x}</b>
							<span><small>Local</small><span class="formula">{localWorkers(idx, i)}</span></span>
							<label><small>International</small>{@render cellInput(idx, 2 + i * 2, true, `${x} international workers`)}</label>
							<span class="tot"><small>Total</small>{localWorkers(idx, i) + intlWorkers(idx, i)}</span>
						</div>
					{/each}
					<div class="sum-row total">
						<b>Total</b><span><small>Local</small>{sum(localWorkers)}</span><span><small>International</small>{sum(intlWorkers)}</span><span class="tot"><small>Total</small>{sum(localWorkers) + sum(intlWorkers)}</span>
					</div>
				</div>
				<p class="hse-hint">
					{workers[serialMonth(read(idx, 0))]
						? 'Local workers are taken from the Group Headcount total workers for this month.'
						: 'No Group Headcount records for this month. Local workers show the workbook figure.'}
				</p>
				{#if manager}
					<div class="footer">
						<span class="hse-hint">Review your entries before submitting.</span>
						<button type="button" class="hse-btn navy" onclick={() => persist()} disabled={busy}>{busy ? 'Submitting…' : 'Submit'}</button>
					</div>
				{/if}
			{/if}
		</section>
	{:else if isAvg || isDaily}
		{#if manager}
			<div class="tools">
				<button type="button" class="hse-btn navy sm" onclick={() => openEntry(null)}><Plus size={14} /> Add New</button>
				<button type="button" class="hse-btn ghost sm" onclick={() => openEntry(all[0], true)} disabled={!all.length}><Copy size={14} /> Copy Previous Entry</button>
			</div>
		{/if}
		{#if manager && entry && entry.key === key}
			<form class="hse-card accent" onsubmit={(e) => { e.preventDefault(); commitEntry(); }}>
				<section class="group">
					<h4>Project Details</h4>
					<div class="grid">
						{@render entryControl('Project ID', 0)}
						{@render entryControl('Project Name', 1)}
						{@render entryControl('Project Type', 2, 'select')}
					</div>
				</section>
				<section class="group">
					<h4>Manpower Details</h4>
					<div class="grid">
						{#if isAvg}
							{@render entryControl('Average Workers', 3, 'number')}
						{:else}
							{@render entryControl("Contractor's Name", 3, 'text', !daily.get(entry.row)?.serial)}
							{@render entryControl('Total Manpower', 4, 'number')}
						{/if}
					</div>
				</section>
				<div class="footer">
					<button type="button" class="hse-btn ghost" onclick={() => (entry = null)} disabled={busy}>Cancel</button>
					<button class="hse-btn navy" disabled={busy}>{busy ? 'Saving…' : 'Submit Record'}</button>
				</div>
			</form>
		{/if}
		<section class="hse-card">
			<h3 class="hse-card-title">Submitted Records</h3>
			<div class="filters two">
				<span class="icon-input"><Search size={15} /><input class="hse-input" placeholder={isAvg ? 'Search project' : 'Search project or contractor'} bind:value={search} oninput={() => (recPage = 1)} /></span>
				<select class="hse-input" bind:value={typeFilter} onchange={() => (recPage = 1)}>
					<option value="">All project types</option>
					{#each [...new Set(all.map(typeOf))].filter(Boolean).sort() as v (v)}<option value={v}>{v}</option>{/each}
				</select>
			</div>
			<div class="recs">
				{#each pageSlice(listRows, recPage, PAGE_SIZE) as r (r)}
					<article class="rec">
						<div class="rec-head">
							<div>
								<strong data-no-translate>{String(read(r, 1))}</strong>
								<small data-no-translate>{String(read(r, 0))} · {typeOf(r)}{!isAvg && dateText(r) ? ` · ${dateText(r)}` : ''}</small>
								{#if daily.get(r)?.contractor}<small data-no-translate>{daily.get(r).contractor}</small>{/if}
							</div>
							<b class="big">{isAvg ? String(read(r, 3)) : (daily.get(r)?.total ?? 0)}</b>
						</div>
						{#if manager}
							<div class="rec-actions">
								<button type="button" class="hse-btn ghost sm" onclick={() => openEntry(r)}><Pencil size={14} /> Edit</button>
								<button type="button" class="hse-btn red sm" onclick={() => confirm('Remove this record?') && commitEntry(true, r)}><Trash2 size={14} /> Delete</button>
							</div>
						{/if}
					</article>
				{:else}
					<p class="hse-empty">No records.</p>
				{/each}
			</div>
			<Pagination bind:page={recPage} totalItems={listRows.length} pageSize={PAGE_SIZE} />
		</section>
	{:else}
		<section class="hse-card">
			{#if manager && !groupOpen}
				<button type="button" class="hse-btn navy sm" onclick={() => { page = Math.max(6, range.e.r + 1); beginGroup(); }}><Plus size={14} /> Add New</button>
			{/if}
			{#if groupOpen && manager}
				<form class="form" onsubmit={(e) => { e.preventDefault(); submitGroup(); }}>
					<section class="group">
						<h4>{sn === 'Inc-Acc' ? 'Incident & Accident Details' : 'Non-Compliance Details'} — Row {regRow + 1}</h4>
						<div class="grid">
							{#each regCols as c (c)}<label class="hse-field"><span>{String(read(4, c))}</span>{@render cellInput(regRow, c, false, String(read(4, c)))}</label>{/each}
						</div>
					</section>
					<div class="footer">
						<button type="button" class="hse-btn ghost" onclick={cancelGroup} disabled={busy}>Cancel</button>
						<button class="hse-btn navy" disabled={busy}>{busy ? 'Submitting…' : 'Submit Record'}</button>
					</div>
				</form>
			{/if}
			<h3 class="hse-card-title">Submitted Records</h3>
			<div class="recs">
				{#each regRows as row (row)}
					<article class="rec">
						<div class="rec-grid wide">
							{#each regCols as c (c)}{#if read(row, c) !== ''}<span><small>{String(read(4, c))}</small><span data-no-translate>{String(display(row, c))}</span></span>{/if}{/each}
						</div>
						{#if manager}
							<div class="rec-actions"><button type="button" class="hse-btn ghost sm" disabled={groupOpen} onclick={() => { page = row; beginGroup(); }}><Pencil size={14} /> Edit</button></div>
						{/if}
					</article>
				{:else}
					<p class="hse-empty">No records yet.</p>
				{/each}
			</div>
		</section>
	{/if}

	{#if manager && wb && ready}
		<section class="hse-card stats-card">
			<h3 class="hse-card-title">Headcount Statistics</h3>
			<div class="man-head">
				<p class="hse-hint">Heads and manhours by designation from the Manhours & Manpower form · <span data-no-translate>{monthText}</span></p>
				<label class="man-pick">
					<span>Project</span>
					<select class="hse-input" bind:value={manProject}>
						<option value="">All Projects</option>
						{#each manProjects as p (p)}<option value={p} data-no-translate>{p}</option>{/each}
					</select>
				</label>
			</div>
			{#if manpower.entries}
				<div class="hse-table-wrap">
					<table class="hse-table man-table">
						<thead><tr><th>Designation</th><th class="num">Total Heads</th><th class="num">Average Heads per Day</th><th class="num">Manhours</th></tr></thead>
						<tbody>
							{#each manpower.rows as row (row.label)}
								<tr><td>{row.label}</td><td class="num">{row.heads.toLocaleString('en-MY')}</td><td class="num">{oneDecimal(row.average)}</td><td class="num">{row.manhours.toLocaleString('en-MY')}</td></tr>
							{/each}
							<tr class="man-total"><td>TOTAL</td><td class="num">{manpower.heads.toLocaleString('en-MY')}</td><td class="num">{oneDecimal(manpower.average)}</td><td class="num">{manpower.manhours.toLocaleString('en-MY')}</td></tr>
						</tbody>
					</table>
				</div>
			{:else}
				<p class="hse-empty">No manhours records for this month.</p>
			{/if}
			{#if statsBars}
			<p class="hse-hint">Saved / submitted records · {statsBars.metric}</p>
			<div class="hse-kpis two">
				<div class="hse-kpi left"><span>Categories / Projects</span><b>{statsBars.bars.length}</b></div>
				<div class="hse-kpi left"><span>Highest Reported Figure</span><b>{Math.max(0, ...statsBars.bars.map((x) => x.v)).toLocaleString()}</b></div>
			</div>
			<div class="bars">
				{#each statsBars.bars as x, i (i)}
					<div>
						<div class="bar-label"><span data-no-translate>{x.l}</span><b>{x.v.toLocaleString()}</b></div>
						<div class="bar-track"><span style="width:{(x.v / statsBars.max) * 100}%"></span></div>
					</div>
				{/each}
			</div>
			{/if}
		</section>
	{/if}
</div>

<style>
	.hc {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}

	.head-card {
		position: relative;
		z-index: 20;
	}

	.title-row {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		justify-content: space-between;
		gap: 10px;
	}

	.title-row .hse-card-title {
		margin: 0;
	}

	.filters {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 10px;
		margin-top: 12px;
	}

	.filters.two {
		grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
		margin: 0 0 10px;
	}

	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		margin-top: 10px;
	}

	.period {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 10px 12px;
		margin-top: 12px;
	}

	.picker {
		width: 100%;
		max-width: 320px;
		margin: 0;
	}

	.add {
		min-height: 40px;
	}

	.views {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 4px;
		margin-left: auto;
		padding: 4px;
		border: 1px solid var(--line);
		border-radius: var(--r-md);
		background: var(--surface-alt);
	}

	.views button {
		min-height: 30px;
		padding: 0 12px;
		border: 0;
		border-radius: 8px;
		background: transparent;
		color: var(--ink);
		font-size: 13px;
		font-weight: 600;
		cursor: pointer;
	}

	.views button.active {
		background: var(--fill);
		color: #ffffff;
	}

	.group {
		margin-bottom: 14px;
	}

	.group h4 {
		margin: 0 0 10px;
		padding-bottom: 6px;
		border-bottom: 1px solid var(--line-soft);
		color: var(--heading);
	}

	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
		gap: 10px;
	}

	.formula {
		display: block;
		padding: 9px 10px;
		border-radius: 8px;
		background: var(--surface-alt);
		color: #52716e;
		font-variant-numeric: tabular-nums;
	}

	.footer {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: 8px;
		margin-top: 12px;
	}

	.footer .hse-hint {
		margin-right: auto;
	}

	.type-cards {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		align-items: start;
		gap: 12px;
	}

	.type-card {
		display: flex;
		flex-direction: column;
		min-width: 0;
		padding: 14px;
		border: 1px solid var(--line-soft);
		border-top: 4px solid var(--table-head);
		border-radius: 12px;
	}

	.type-card h4 {
		margin: 0 0 8px;
		color: var(--heading);
	}

	.type-average {
		color: var(--heading);
		font-size: 34px;
		line-height: 1.1;
		font-variant-numeric: tabular-nums;
	}

	.type-caption,
	.type-totals small,
	.type-list small {
		color: var(--muted);
		font-size: 12px;
	}

	.type-totals {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px;
		margin-top: 10px;
		padding: 10px;
		border-radius: 10px;
		background: var(--surface-alt);
	}

	.type-totals span {
		display: flex;
		flex-direction: column;
	}

	.type-list {
		margin: 8px 0 0;
		padding: 0;
		list-style: none;
	}

	.type-list li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 8px 2px;
		border-bottom: 1px solid var(--line-soft);
		font-variant-numeric: tabular-nums;
	}

	.type-list li:last-child {
		border-bottom: 0;
	}

	.type-list li > span {
		display: flex;
		flex-direction: column;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.summary {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin-top: 12px;
	}

	.sum-head,
	.sum-row {
		display: grid;
		grid-template-columns: minmax(0, 1.2fr) repeat(2, minmax(0, 1fr)) minmax(0, 0.6fr);
		align-items: center;
		gap: 10px;
	}

	.sum-head {
		padding: 8px 12px;
		border-radius: 9px;
		background: var(--table-head);
		color: #ffffff;
		font-size: 12px;
		font-weight: 700;
	}

	.sum-row {
		padding: 10px 12px;
		border: 1px solid var(--line-soft);
		border-radius: 10px;
	}

	.sum-row small {
		display: none;
		color: var(--muted);
		font-size: 11px;
	}

	.sum-row.total {
		background: var(--surface-alt);
		font-weight: 800;
	}

	.tot {
		color: var(--heading);
		font-weight: 800;
		font-variant-numeric: tabular-nums;
	}

	.icon-input {
		position: relative;
		display: flex;
		align-items: center;
	}

	.icon-input :global(svg) {
		position: absolute;
		left: 10px;
		color: var(--muted);
	}

	.icon-input input {
		width: 100%;
		padding-left: 34px !important;
	}

	.recs {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.rec {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 12px 14px;
		border: 1px solid var(--line-soft);
		border-radius: 12px;
	}

	.rec-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 10px;
	}

	.rec-head > div {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.rec-head strong {
		color: var(--heading);
	}

	.rec-head small {
		color: var(--muted);
	}

	.big {
		color: var(--heading);
		font-size: 20px;
	}

	.rec-grid {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 6px 12px;
		font-size: 13px;
	}

	.rec-grid.wide {
		grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
	}

	.rec-grid > span {
		display: flex;
		flex-direction: column;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.rec-grid small {
		color: var(--muted);
		font-size: 11px;
		font-weight: 700;
	}

	.rec-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.form {
		margin: 12px 0 18px;
	}

	.hse-kpis.two {
		grid-template-columns: repeat(2, minmax(0, 1fr));
		margin: 10px 0 14px;
	}

	.man-head {
		display: flex;
		align-items: end;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 10px;
		margin-bottom: 10px;
	}

	.man-pick {
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-width: min(280px, 100%);
		color: var(--heading);
		font-size: 13px;
		font-weight: 700;
	}

	.man-total td {
		font-weight: 800;
	}

	.stats-card :global(.hse-table-wrap) {
		margin-bottom: 16px;
	}

	.bars {
		display: grid;
		gap: 10px;
		max-height: 420px;
		overflow-y: auto;
	}

	.bar-label {
		display: flex;
		justify-content: space-between;
		gap: 10px;
		font-size: 13px;
	}

	.bar-track {
		height: 9px;
		overflow: hidden;
		border-radius: 8px;
		background: var(--line-soft);
	}

	.bar-track span {
		display: block;
		height: 100%;
		border-radius: 8px;
		background: #34836d;
	}

	@media (max-width: 900px) {
		.type-cards {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	@media (max-width: 640px) {
		.filters,
		.filters.two {
			grid-template-columns: minmax(0, 1fr);
		}

		.picker {
			max-width: none;
		}

		.picker :global(.month-picker) {
			max-width: none;
		}

		.add,
		.views {
			width: 100%;
			justify-content: center;
			margin-left: 0;
		}

		.views button {
			flex: 1;
		}

		.sum-head {
			display: none;
		}

		.sum-row {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}

		.sum-row b {
			grid-column: 1 / -1;
		}

		.sum-row small {
			display: block;
		}

		.rec-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.rec-actions .hse-btn,
		.footer .hse-btn {
			flex: 1;
			justify-content: center;
		}
	}

	@media (max-width: 640px) {
		.title-row .hse-btn {
			width: 100%;
		}
	}
</style>