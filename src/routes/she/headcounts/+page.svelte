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
	import DateInput from '$lib/components/she/DateInput.svelte';
	import { sheProfile } from '$lib/she/context';
	import {
		BOOKS,
		encodeCell,
		decodeCell,
		decodeRange,
		serialToParts,
		serialToIso,
		isoToSerial,
		monthSerial,
		loadBook,
		aoaToSheet,
		loadSaved,
		saveCells,
		exportBook,
		exportVirtual
	} from '$lib/she/headcounts';
	import { toast } from '$lib/stores/toast';

	const manager = $derived(Boolean($sheProfile?.isManager));
	const PAGE = 25;
	const TYPES = ['Project', 'After Sales', 'Special Project'];

	let workbooks = $state({});
	let saved = $state({});
	let changes = $state({});
	let loadError = $state('');
	let ready = $state(false);

	let book = $state(0);
	let sheet = $state('');
	let page = $state(0);
	let year = $state(String(new Date().getFullYear() + 1));
	let message = $state('');
	let busy = $state(false);

	onMount(async () => {
		if (!(await requireUser())) return;
		try {
			saved = await loadSaved();
			changes = Object.fromEntries(Object.entries(saved).map(([k, v]) => [k, { ...v.cells }]));
		} catch (error) {
			loadError = error?.message ?? String(error);
		}
		await ensureBook(0);
		ready = true;
	});

	async function ensureBook(i) {
		if (workbooks[i]) return;
		try {
			workbooks = { ...workbooks, [i]: await loadBook(i) };
		} catch (error) {
			loadError = error?.message ?? String(error);
		}
	}

	function choose(i) {
		if (groupOpen) return;
		book = i;
		sheet = '';
		page = 0;
		entry = null;
		message = '';
		ensureBook(i);
	}

	const wb = $derived(workbooks[book]);
	const virtual = $derived(
		Object.fromEntries(
			Object.entries(saved)
				.filter(([k, v]) => k.startsWith(`${book}|`) && v.virtual)
				.map(([k, v]) => [k.slice(String(book).length + 1), v.virtual])
		)
	);
	const names = $derived(
		wb ? [...wb.SheetNames, ...Object.keys(virtual).filter((n) => !wb.SheetNames.includes(n))].filter((n) => book !== 0 || n.toLowerCase() !== 'guidelines') : []
	);
	const sn = $derived(names.includes(sheet) ? sheet : (names[0] ?? ''));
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
	const thisMonth = monthSerial(new Date().getFullYear(), new Date().getMonth() + 1);
	const idx = $derived.by(() => {
		if (dates.includes(page)) return page;
		const past = dates.filter((x) => {
			const v = Number(isStats ? read(3, x) : read(x, 0));
			return Number.isFinite(v) && v <= thisMonth;
		});
		return past.length ? past[past.length - 1] : dates[dates.length - 1];
	});
	function monthLabel(x) {
		const v = isStats ? read(3, x) : read(x, 0);
		if (typeof v === 'number' || /^\d{5}(\.\d+)?$/.test(String(v))) {
			const p = serialToParts(v);
			if (p) return new Date(Date.UTC(p.y, p.m - 1, 1)).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
		}
		return String(isStats ? display(3, x) : display(x, 0));
	}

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
			const res = await saveCells(book, sn, patch);
			saved = { ...saved, [key]: { cells: res.cells, virtual: saved[key]?.virtual ?? null } };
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

	async function addPeriod() {
		if (!manager) return;
		const y = Number(year);
		if (!Number.isInteger(y) || y < 2017 || y > 2099) return (message = 'Enter a valid year.');
		if (isStats) {
			const c = dates.find((col) => {
				const p = serialToParts(ws[addr(3, col)].v);
				return p.y === y - 1 && p.m === 4;
			});
			if (c === undefined) return (message = 'Year outside the original OSH template.');
			page = c;
			return;
		}
		if (book === 0) return;
		let name;
		let copy;
		if (book === 1) {
			name = `FY${String(y).slice(-2)}`;
			copy = JSON.parse(JSON.stringify(wb.Sheets[wb.SheetNames[0]]));
			copy.A1 = { t: 's', v: `BSB - Manpower Summary FY ${y}`, w: `BSB - Manpower Summary FY ${y}` };
			for (let r = 8; r < 25; r++) {
				for (let c = 0; c < 7; c++) {
					const a = addr(r, c);
					if (r < 20 && c === 0) {
						const v = monthSerial(y - 1 + Math.floor((3 + r - 8) / 12), ((3 + r - 8) % 12) + 1);
						copy[a] = { ...(copy[a] ?? {}), t: 'n', v, w: String(v), z: 'mmm-yy' };
					} else if (copy[a] && !copy[a].f) {
						delete copy[a];
					}
				}
			}
		} else {
			const m = prompt('Reporting month (1–12)', '1');
			if (!m || !/^([1-9]|1[0-2])$/.test(m)) return;
			name = `${isAvg ? 'Headcount - ' : 'eTBM_'}${String(y).slice(-2)}${m.padStart(2, '0')}`;
			copy = aoaToSheet(
				isAvg
					? [[], ['Project ID', 'Project Name', 'Project Type', 'Average workers']]
					: [['Project ID', 'Project Name', 'Project Type', 'Meeting Date', 'No. Contractor Supervisor (OSH-C)', 'No. Contractor Worker (OSH-C)', 'No. Contractor Supervisor (non OSH-C)', 'No. Contractor Worker (non OSH-C)', 'Total']]
			);
		}
		if (names.includes(name)) {
			sheet = name;
			page = 0;
			return (message = 'Existing reporting period opened.');
		}
		busy = true;
		try {
			const res = await saveCells(book, name, {}, copy);
			saved = { ...saved, [`${book}|${name}`]: { cells: res.cells, virtual: res.virtual ?? copy } };
			sheet = name;
			page = 0;
			message = 'New reporting period created.';
		} catch (error) {
			message = error?.message ?? String(error);
		} finally {
			busy = false;
		}
	}

	let entry = $state(null);
	let search = $state('');
	let typeFilter = $state('');
	const all = $derived(
		isAvg || isDaily
			? Array.from({ length: range.e.r }, (_, i) => i + 1).filter((r) => read(r, 0) && read(r, 1) && String(read(r, 0)) !== 'Project ID')
			: []
	);
	const listRows = $derived(
		all.filter(
			(r) =>
				(!typeFilter || String(read(r, 2)) === typeFilter) &&
				[0, 1, 2, 3].some((c) => String(c === 3 && !isAvg ? serialToIso(read(r, c)) : display(r, c)).toLowerCase().includes(search.trim().toLowerCase()))
		)
	);
	const start = $derived(Math.min(page * PAGE, Math.max(0, Math.floor((listRows.length - 1) / PAGE) * PAGE)));
	const entryTotal = $derived(entry ? (isAvg ? Number(entry.vals[3]) || 0 : [4, 5, 6, 7].reduce((s, c) => s + (Number(entry.vals[c]) || 0), 0)) : 0);

	function openEntry(r, copy = false) {
		if (!manager) return;
		const vals = Array.from({ length: isAvg ? 4 : 8 }, (_, c) => (r == null ? '' : String(!isAvg && c === 3 ? serialToIso(read(r, c)) : read(r, c))));
		if (r == null) vals[2] = 'Project';
		if (copy && !isAvg) vals[3] = '';
		entry = { key, row: copy ? null : r, vals };
		message = '';
	}
	async function commitEntry(remove = false, row = null) {
		if (!manager) return;
		const target = remove ? { row, vals: Array.from({ length: isAvg ? 4 : 8 }, () => '') } : entry;
		if (!target) return;
		const v = target.vals;
		const nums = isAvg ? [3] : [4, 5, 6, 7];
		if (
			!remove &&
			(!v[0].trim() ||
				!v[1].trim() ||
				!v[2] ||
				(!isAvg && !v[3]) ||
				nums.some((c) => v[c] === '' || !Number.isFinite(Number(v[c])) || Number(v[c]) < 0 || (!isAvg && !Number.isInteger(Number(v[c])))))
		) {
			message = 'Complete all fields with valid non-negative figures.';
			return toast.error(message);
		}
		const r = target.row ?? Math.max(isAvg ? 2 : 1, range.e.r + 1);
		const patch = {};
		v.forEach((x, c) => {
			const a = addr(r, c);
			if (!ws[a]?.f) patch[a] = remove ? '' : !isAvg && c === 3 ? isoToSerial(x) : String(x).trim();
		});
		if (!isAvg && !ws[addr(r, 8)]?.f) patch[addr(r, 8)] = remove ? '' : String(nums.reduce((s, c) => s + Number(v[c]), 0));
		if (await persist(remove ? 'Record removed.' : 'Record submitted successfully.', patch)) entry = null;
	}

	const regCols = $derived(isRegister ? Array.from({ length: range.e.c }, (_, i) => i + 1).filter((c) => read(4, c)) : []);
	const regRows = $derived(
		isRegister ? Array.from({ length: Math.max(0, range.e.r - 5) }, (_, i) => i + 6).filter((r) => regCols.some((c) => read(r, c))) : []
	);
	const regRow = $derived(page >= 6 ? page : regRows[0] || 6);

	const statsBars = $derived.by(() => {
		if (!manager) return null;
		let bars = [];
		let metric = '';
		if (isSummary && idx != null) {
			metric = 'Workers by project type';
			bars = ['Special Project', 'After Sales', 'Project'].map((l, i) => ({ l, v: n(idx, 1 + i * 2) + n(idx, 2 + i * 2) }));
		} else if (isStats && idx != null) {
			metric = 'Reported workers by category';
			bars = [4, 26, 48].map((g) => ({ l: String(sr(g, 1)), v: n(g + 1, idx) }));
		} else if (isAvg || isDaily) {
			metric = isAvg ? 'Average workers by project' : 'Average daily recorded workers by project';
			const m = {};
			for (let r = 1; r <= range.e.r; r++) {
				const id = sr(r, 0);
				const name = sr(r, 1);
				if (!id || !name || id === 'Project ID') continue;
				const v = isAvg ? n(r, 3) : [4, 5, 6, 7].reduce((a, c) => a + n(r, c), 0);
				m[id] ??= { l: String(name), sum: 0, count: 0 };
				m[id].sum += v;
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

	async function runExport() {
		busy = true;
		try {
			if (virtual[sn]) await exportVirtual(sn, ws, changes[key]);
			else
				await exportBook(
					book,
					Object.fromEntries(Object.entries(changes).map(([k, cells]) => [k, { cells }]))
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

{#snippet entryControl(label, c, type = 'text')}
	<label class="hse-field">
		<span class="req">{label}</span>
		{#if type === 'select'}
			<select value={entry.vals[c]} onchange={(e) => (entry.vals[c] = e.currentTarget.value)}>
				{#each [...new Set([...TYPES, entry.vals[c]])].filter(Boolean) as x (x)}<option value={x}>{x}</option>{/each}
			</select>
		{:else if type === 'date'}
			<DateInput bind:value={entry.vals[c]} required />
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
	<section class="hse-card">
		<div class="title-row">
			<div>
				<h2 class="hse-card-title"><UsersRound size={18} /> Headcounts</h2>
				<p class="hse-hint">Workforce reporting & OSH statistics</p>
			</div>
			<button type="button" class="hse-btn green" onclick={runExport} disabled={busy || groupOpen || !wb}><Download size={16} /> Excel</button>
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
			<label class="hse-field"><span>Worksheet / Reporting Period</span>
				<select value={sn} disabled={groupOpen} onchange={(e) => { sheet = e.currentTarget.value; page = 0; entry = null; }}>
					{#each names as name (name)}<option value={name}>{name}</option>{/each}
				</select>
			</label>
		</div>

		{#if manager && (isStats || book !== 0)}
			<div class="tools">
				<input class="hse-input year" type="number" min="2017" max="2099" bind:value={year} aria-label="Reporting year" />
				<button type="button" class="hse-btn ghost sm" onclick={addPeriod} disabled={groupOpen || busy}>
					<Plus size={14} /> {isStats ? 'Open financial year' : book === 1 ? 'Add financial year' : 'Add reporting month'}
				</button>
			</div>
		{/if}
		{#if message}<p class="hse-notice" role="status">{message}</p>{/if}
	</section>

	{#if !ready || !wb}
		<p class="hse-hint">Loading workbook…</p>
	{:else if isStats}
		<section class="hse-card">
			<h3 class="hse-card-title">Reporting Details</h3>
			<label class="hse-field month"><span>Reporting Month</span>
				<select value={idx} disabled={groupOpen} onchange={(e) => (page = Number(e.currentTarget.value))}>
					{#each dates as c (c)}<option value={c}>{monthLabel(c)}</option>{/each}
				</select>
			</label>
			{#if manager && !groupOpen}
				<button type="button" class="hse-btn navy add" onclick={beginGroup}><Plus size={14} /> Add / Edit Monthly Data</button>
			{/if}
		</section>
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
		{:else}
			<section class="hse-card">
				<h3 class="hse-card-title">Monthly Report — {monthLabel(idx)}</h3>
				<div class="hse-table-wrap">
					<table class="hse-table stats">
						<thead><tr><th>Description</th>{#each [4, 26, 48] as g (g)}<th>{String(display(g, 1))}</th>{/each}</tr></thead>
						<tbody>
							{#each Array.from({ length: 20 }, (_, i) => 4 + i + 1).filter((r) => read(r, 1)) as r (r)}
								<tr><td>{String(read(r, 1))}</td>{#each [4, 26, 48] as g (g)}<td class="num">{String(display(g + r - 4, idx))}</td>{/each}</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</section>
		{/if}
	{:else if isSummary}
		<section class="hse-card">
			<label class="hse-field month"><span>Reporting Month</span>
				<select value={idx} onchange={(e) => (page = Number(e.currentTarget.value))}>
					{#each dates as r (r)}<option value={r}>{monthLabel(r)}</option>{/each}
				</select>
			</label>
			{#if idx != null}
				{@const total = (c) => [0, 1, 2].reduce((s, i) => s + (Number(read(idx, c + i * 2)) || 0), 0)}
				<div class="summary">
					<div class="sum-head" aria-hidden="true"><span>Project Type</span><span>Local Workers</span><span>International Workers</span><span>Total</span></div>
					{#each ['Special Project', 'After Sales', 'Project'] as x, i (x)}
						<div class="sum-row">
							<b>{x}</b>
							<label><small>Local</small>{@render cellInput(idx, 1 + i * 2, true, `${x} local workers`)}</label>
							<label><small>International</small>{@render cellInput(idx, 2 + i * 2, true, `${x} international workers`)}</label>
							<span class="tot"><small>Total</small>{(Number(read(idx, 1 + i * 2)) || 0) + (Number(read(idx, 2 + i * 2)) || 0)}</span>
						</div>
					{/each}
					<div class="sum-row total">
						<b>Total</b><span><small>Local</small>{total(1)}</span><span><small>International</small>{total(2)}</span><span class="tot"><small>Total</small>{total(1) + total(2)}</span>
					</div>
				</div>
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
						{#if !isAvg}{@render entryControl('Meeting Date', 3, 'date')}{/if}
					</div>
				</section>
				<section class="group">
					<h4>Manpower Details</h4>
					<div class="grid">
						{#if isAvg}
							{@render entryControl('Average Workers', 3, 'number')}
						{:else}
							{#each ['Supervisor (OSH-C)', 'Worker (OSH-C)', 'Supervisor (Non OSH-C)', 'Worker (Non OSH-C)'] as l, i (l)}{@render entryControl(l, i + 4, 'number')}{/each}
						{/if}
					</div>
					<p class="entry-total">{isAvg ? 'Average Workers' : 'Total Manpower'} <b>{entryTotal}</b></p>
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
				<span class="icon-input"><Search size={15} /><input class="hse-input" placeholder="Search project or date" bind:value={search} oninput={() => (page = 0)} /></span>
				<select class="hse-input" bind:value={typeFilter} onchange={() => (page = 0)}>
					<option value="">All project types</option>
					{#each [...new Set(all.map((r) => String(read(r, 2))))].filter(Boolean) as v (v)}<option value={v}>{v}</option>{/each}
				</select>
			</div>
			<div class="recs">
				{#each listRows.slice(start, start + PAGE) as r (r)}
					<article class="rec">
						<div class="rec-head">
							<div><strong data-no-translate>{String(read(r, 1))}</strong><small data-no-translate>{String(read(r, 0))} · {String(read(r, 2))}{isAvg ? '' : ` · ${serialToIso(read(r, 3)) ? serialToIso(read(r, 3)).split('-').reverse().join('-') : String(display(r, 3))}`}</small></div>
							<b class="big">{isAvg ? String(read(r, 3)) : [4, 5, 6, 7].reduce((s, c) => s + (Number(read(r, c)) || 0), 0)}</b>
						</div>
						{#if !isAvg}
							<div class="rec-grid">
								{#each ['Supervisor (OSH-C)', 'Worker (OSH-C)', 'Supervisor (Non OSH-C)', 'Worker (Non OSH-C)'] as l, i (l)}<span><small>{l}</small>{String(read(r, i + 4))}</span>{/each}
							</div>
						{/if}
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
			<div class="pager">
				<button type="button" class="hse-btn ghost sm" onclick={() => (page = Math.max(0, page - 1))} disabled={start === 0}>Previous records</button>
				<span>{listRows.length} records</span>
				<button type="button" class="hse-btn ghost sm" onclick={() => (page = page + 1)} disabled={start + PAGE >= listRows.length}>Next records</button>
			</div>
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

	{#if statsBars && wb}
		<section class="hse-card stats-card">
			<h3 class="hse-card-title">Headcount Statistics</h3>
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
		</section>
	{/if}
</div>

<style>
	.hc {
		display: flex;
		flex-direction: column;
		gap: 14px;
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

	.year {
		width: 110px;
	}

	.month {
		max-width: 320px;
	}

	.add {
		margin-top: 10px;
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

	.stats {
		min-width: 560px;
	}

	.stats td:first-child {
		min-width: 170px;
	}

	.stats td {
		padding: 8px 10px;
		border-bottom: 1px solid var(--line-soft);
	}

	.stats .num {
		text-align: right;
		font-variant-numeric: tabular-nums;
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

	.entry-total {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin: 12px 0 0;
		padding: 12px;
		border-radius: 10px;
		background: var(--surface-alt);
		color: var(--heading);
	}

	.entry-total b {
		font-size: 22px;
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

	.pager {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		margin-top: 10px;
		color: var(--muted);
		font-size: 13px;
	}

	.form {
		margin: 12px 0 18px;
	}

	.hse-kpis.two {
		grid-template-columns: repeat(2, minmax(0, 1fr));
		margin: 10px 0 14px;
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

	@media (max-width: 640px) {
		.filters,
		.filters.two {
			grid-template-columns: minmax(0, 1fr);
		}

		.month {
			max-width: none;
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