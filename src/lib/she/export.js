import { downloadCsv } from '$lib/csv';
import { MODULES } from '$lib/she/data';
import { formatDMY, formatDMYTime, isIsoDate } from '$lib/she/dates';

const SKIP = new Set([
	'photos', 'tbmForms', 'sessionPhotos', 'ptwForms', 'observationPhotos', 'rectificationPhotos', 'trainingPhotos', 'attendancePhotos', 'answers', 'items',
	'createdBy', 'legacy', 'signatures', 'contractorSignature', 'engineerSignature', 'documents', 'groupId', 'unitNo'
]);
const MAIN = ['Module', 'ID', 'Date', 'Site', 'Area', 'Status', 'Classification', 'Category', 'Description'];

function text(v) {
	if (v == null) return '';
	if (typeof v === 'string' && isIsoDate(v)) return v.length > 10 ? formatDMYTime(v) : formatDMY(v);
	if (Array.isArray(v)) return v.map(text).join('; ');
	if (typeof v === 'object') return JSON.stringify(v);
	return String(v);
}

export function flatten(record) {
	const o = {
		Module: record._module ?? '',
		ID: record.no || record.id || '',
		Date: formatDMY(record.date),
		Site: record.site ?? '',
		Area: record.area ?? '',
		Status: record.status ?? record.actionStatus ?? '',
		Classification: record.classification ?? record.cls ?? '',
		Category: record.category ?? record.cat ?? record.sub ?? '',
		Description: record.description ?? record.desc ?? record.title ?? record.topic ?? record.scope ?? record.hazard ?? record.remarks ?? ''
	};
	const taken = new Set(MAIN.map((k) => k.toLowerCase()));
	for (const [k, v] of Object.entries(record)) {
		if (k.startsWith('_') || SKIP.has(k) || taken.has(k.toLowerCase())) continue;
		if (v == null || v === '') continue;
		if (k === 'details' && record.unit) continue;
		o[k] = text(v);
	}
	const photoCount = ['photos', 'observationPhotos', 'rectificationPhotos', 'trainingPhotos', 'attendancePhotos'].reduce((n, k) => n + (record[k]?.length ?? 0), 0);
	if (photoCount) o.photos = String(photoCount);
	return o;
}

export function exportRows(data, keys) {
	return keys.flatMap((key) => (data[key] ?? []).map((r) => ({ _module: MODULES[key]?.label ?? key, ...r })));
}

function columns(flat) {
	const keys = new Set(MAIN);
	for (const r of flat) Object.keys(r).forEach((k) => keys.add(k));
	return [...keys];
}

function countBy(list, f) {
	const m = {};
	for (const r of list) {
		const k = String(f(r) || 'Unclassified');
		m[k] = (m[k] || 0) + 1;
	}
	return m;
}

export function categoryCounts(data) {
	return countBy(data, (r) => r.category || r.cat || r.classification || r.cls || r._module);
}

export function exportCsv(data, name) {
	const flat = data.map(flatten);
	const keys = columns(flat);
	downloadCsv(`${name}.csv`, keys, flat.map((r) => keys.map((k) => r[k] ?? '')));
}

function saveBlob(blob, filename) {
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 3000);
}

export async function exportExcel(data, name) {
	const mod = await import('exceljs/dist/exceljs.min.js');
	const ExcelJS = mod.default ?? mod;
	const wb = new ExcelJS.Workbook();
	wb.creator = 'Boilermech SHE';
	wb.created = new Date();

	const flat = data.map(flatten);
	const keys = columns(flat);
	const sheet = wb.addWorksheet('Records', { views: [{ state: 'frozen', ySplit: 1 }] });
	sheet.columns = keys.map((k) => ({ header: k, key: k, width: Math.min(45, Math.max(14, k.length + 3)) }));
	if (flat.length) sheet.addRows(flat);
	else sheet.addRow({ Module: 'No matching records' });
	styleHeader(sheet);

	const cats = categoryCounts(data);
	const chart = wb.addWorksheet('Chart Data');
	chart.columns = [
		{ header: 'Category', key: 'Category', width: 40 },
		{ header: 'Count', key: 'Count', width: 12 }
	];
	chart.addRows(Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([Category, Count]) => ({ Category, Count })));
	styleHeader(chart);

	const statuses = countBy(data, (r) => r.status || r.actionStatus || 'Not specified');
	const status = wb.addWorksheet('Status Summary');
	status.columns = [
		{ header: 'Status', key: 'Status', width: 30 },
		{ header: 'Count', key: 'Count', width: 12 }
	];
	status.addRows(Object.entries(statuses).map(([Status, Count]) => ({ Status, Count })));
	styleHeader(status);

	const buffer = await wb.xlsx.writeBuffer();
	saveBlob(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${name}.xlsx`);
}

function styleHeader(sheet) {
	const row = sheet.getRow(1);
	row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
	row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF073B70' } };
	row.alignment = { vertical: 'middle' };
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function exportPdf(data, name) {
	const win = window.open('', '_blank');
	if (!win) return false;
	const flat = data.map(flatten);
	const cats = Object.entries(categoryCounts(data)).sort((a, b) => b[1] - a[1]);
	const max = Math.max(1, ...cats.map((c) => c[1]));
	const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(name)}</title>
<style>
body{font:12px Arial,sans-serif;padding:24px;color:#17324d}
h1{color:#073b70;margin:0 0 4px}h2{color:#073b70;font-size:15px;margin-top:22px}
.bar{background:#20b8d5;height:16px;min-width:2px;border-radius:4px}
.row{display:flex;align-items:center;gap:8px;margin:5px 0}.row span{width:220px}
table{border-collapse:collapse;width:100%;font-size:10px}th,td{border:1px solid #c9d6e2;padding:5px;text-align:left;overflow-wrap:anywhere}
th{background:#073b70;color:#fff}tr{break-inside:avoid}
button{background:#0876bd;color:#fff;border:0;border-radius:8px;padding:9px 16px;font-weight:700;cursor:pointer}
@media print{@page{size:A4 landscape;margin:12mm}button{display:none}thead{display:table-header-group}th{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body>
<button onclick="print()">Print / Save as PDF</button>
<h1>Boilermech SHE — ${esc(name)}</h1>
<p>Generated ${esc(formatDMYTime(new Date()))} | ${data.length} record(s)</p>
<h2>Category Chart</h2>
${cats.map(([k, n]) => `<div class="row"><span>${esc(k)}</span><div class="bar" style="width:${Math.round((60 * n) / max)}%"></div><b>${n}</b></div>`).join('')}
<h2>Detailed Records</h2>
<table><thead><tr>${MAIN.map((k) => `<th>${k}</th>`).join('')}</tr></thead><tbody>
${flat.map((r) => `<tr>${MAIN.map((k) => `<td>${esc(String(r[k] ?? '').slice(0, 500))}</td>`).join('')}</tr>`).join('')}
</tbody></table>
<p>Photos are not embedded. Records reflect the data you can access in the app.</p>
</body></html>`;
	win.document.open();
	win.document.write(html);
	win.document.close();
	win.focus();
	return true;
}