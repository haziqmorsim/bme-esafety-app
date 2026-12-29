export const WORKER_TYPES = ['After Sales', 'Normal', 'Special Project'];

export function normaliseType(value) {
	const t = String(value ?? '').trim().toLowerCase();
	if (t === 'after sales' || t === 'afer sales') return 'After Sales';
	if (t === 'special' || t === 'special project' || t === 'special projects') return 'Special Project';
	if (t === 'normal' || t === 'project' || t === 'core project') return 'Normal';
	return '';
}

const address = (r, c) => {
	let name = '';
	for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
	return `${name}${r + 1}`;
};

export function sheetReader(ws, cells = {}) {
	let lastRow = 0;
	let lastCol = 0;
	for (const a of [...Object.keys(ws ?? {}), ...Object.keys(cells)]) {
		const m = /^([A-Z]+)(\d+)$/.exec(a);
		if (!m) continue;
		let c = 0;
		for (const ch of m[1]) c = c * 26 + (ch.charCodeAt(0) - 64);
		lastRow = Math.max(lastRow, Number(m[2]) - 1);
		lastCol = Math.max(lastCol, c - 1);
	}
	const read = (r, c) => {
		const a = address(r, c);
		return Object.prototype.hasOwnProperty.call(cells, a) ? cells[a] : (ws?.[a]?.v ?? '');
	};
	return { read, lastRow, lastCol };
}

export function dailyColumns({ read, lastRow, lastCol }) {
	const headers = Array.from({ length: lastCol + 1 }, (_, c) => String(read(0, c)).trim());
	const find = (pattern) => headers.findIndex((h) => pattern.test(h));
	const date = find(/meeting date/i);
	let total = find(/^total/i);
	if (total < 0) total = 8;
	let contractor = find(/contractor.?s? name/i);
	if (contractor < 0) {
		contractor = headers.reduce((last, h, c) => (h ? c : last), total) + 1;
		const used = (c) => Array.from({ length: lastRow }, (_, i) => i + 1).some((r) => read(r, c) !== '');
		while (contractor <= lastCol && used(contractor)) contractor++;
	}
	return { date, total, contractor };
}

export function dailyRows(reader) {
	const { read, lastRow } = reader;
	const columns = dailyColumns(reader);
	const rows = [];
	for (let r = 1; r <= lastRow; r++) {
		const id = String(read(r, 0)).trim();
		const name = String(read(r, 1)).trim();
		if (!id || !name || id === 'Project ID') continue;
		const stored = read(r, columns.total);
		const total =
			stored === '' ? [4, 5, 6, 7].reduce((s, c) => s + (Number(read(r, c)) || 0), 0) : Number(stored) || 0;
		const serial = columns.date < 0 ? NaN : Number(read(r, columns.date) || NaN);
		rows.push({
			row: r,
			id,
			name,
			type: normaliseType(read(r, 2)),
			contractor: String(read(r, columns.contractor)).trim(),
			serial: Number.isFinite(serial) ? serial : null,
			total
		});
	}
	return rows;
}

const monthKey = (y, m) => `${y}-${String(m).padStart(2, '0')}`;

export function serialMonth(serial) {
	const value = Number(serial);
	if (!Number.isFinite(value) || value <= 0) return '';
	const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000);
	return monthKey(d.getUTCFullYear(), d.getUTCMonth() + 1);
}

export function sheetMonth(name, rows) {
	const short = /^eTBM_(\d{2})(0[1-9]|1[0-2])\s*$/i.exec(name);
	if (short) return monthKey(2000 + Number(short[1]), Number(short[2]));
	const counts = {};
	for (const row of rows) {
		const key = serialMonth(row.serial);
		if (key) counts[key] = (counts[key] ?? 0) + 1;
	}
	const common = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
	if (common) return common[0];
	const long = /^eTBM_\d{2}(\d{2})(\d{4})\s*$/i.exec(name);
	if (!long) return '';
	const d = new Date(Date.UTC(Number(long[2]), Number(long[1]) - 2, 1));
	return monthKey(d.getUTCFullYear(), d.getUTCMonth() + 1);
}

export function projectAverages(rows) {
	const projects = new Map();
	for (const row of rows) {
		const key = row.id.toUpperCase();
		if (!projects.has(key)) projects.set(key, { id: row.id, name: row.name, type: '', contractors: new Map() });
		const project = projects.get(key);
		project.type ||= row.type;
		const contractor = row.serial ? '' : row.contractor.toLowerCase();
		if (!project.contractors.has(contractor)) project.contractors.set(contractor, []);
		if (row.total > 0) project.contractors.get(contractor).push(row.total);
	}
	return [...projects.values()].map(({ id, name, type, contractors }) => ({
		id,
		name,
		type,
		workers: Math.round(
			[...contractors.values()].reduce(
				(sum, days) => sum + (days.length ? days.reduce((a, b) => a + b, 0) / days.length : 0),
				0
			)
		)
	}));
}

export function groupByType(projects) {
	return Object.fromEntries(
		WORKER_TYPES.map((type) => {
			const list = projects
				.filter((p) => p.type === type && p.workers > 0)
				.sort((a, b) => a.id.localeCompare(b.id));
			const total = list.reduce((s, p) => s + p.workers, 0);
			return [type, { projects: list, total, average: list.length ? Math.round(total / list.length) : 0 }];
		})
	);
}

export function monthlyWorkers(sheets) {
	const types = {};
	const months = {};
	for (const { name, ws, cells } of sheets) {
		if (!/^eTBM/i.test(name)) continue;
		const rows = dailyRows(sheetReader(ws, cells));
		for (const row of rows) if (row.type) types[row.id.toUpperCase()] ??= row.type;
		const month = sheetMonth(name, rows);
		if (month) (months[month] ??= []).push(...rows);
	}
	return Object.fromEntries(
		Object.entries(months)
			.filter(([, rows]) => rows.length)
			.map(([month, rows]) => [
				month,
				groupByType(projectAverages(rows.map((row) => ({ ...row, type: row.type || types[row.id.toUpperCase()] || '' }))))
			])
	);
}

export function periodSheets(sheets) {
	const out = {};
	const add = (month, kind, name, filled) => {
		out[month] ??= { records: [], summary: [], filled: false };
		out[month][kind].push(name);
		out[month].filled ||= filled;
	};
	for (const { name, ws, cells } of sheets) {
		if (/^eTBM/i.test(name)) {
			const rows = dailyRows(sheetReader(ws, cells));
			const month = sheetMonth(name, rows);
			if (month) add(month, 'records', name, rows.length > 0);
			continue;
		}
		const match = /^Headcount.*?(\d{2})(0[1-9]|1[0-2])\s*$/i.exec(name);
		if (match) add(`20${match[1]}-${match[2]}`, 'summary', name, false);
	}
	return out;
}