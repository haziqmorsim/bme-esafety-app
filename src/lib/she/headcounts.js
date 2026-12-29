import JSZip from "jszip";
import { getSupabase } from "$lib/supabase";
import { friendlyError, logAudit } from "./data";

export const BOOKS = [
    { name: 'OSH Stat & Accident - Site July 2026.xlsx', url: '/templates/headcounts/osh-stat-accident-site.xlsx', label: 'OSH Stat & Accident' },
	{ name: "ESG BSB Site - Contractor's Headcount Summary July 26.xlsx", url: '/templates/headcounts/contractor-headcount-summary.xlsx', label: 'Contractor Headcount Summary' },
	{ name: 'AVERAGE WORKERS BY PROJECT 2026.xlsx', url: '/templates/headcounts/average-workers-by-project.xlsx', label: 'Average Workers by Project' }
];

export function colName(c) {
    let s = '';
    for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
}

export const encodeCell = ({ r, c }) => `${colName(c)}${r + 1}`;
export function decodeCell(a) {
    const m = /^([A-Z]+)(\d+)$/.exec(String(a).replace(/\$/g, '').toUpperCase());
    if (!m) return { r: 0, c: 0 };
    let c = 0;
    for (const ch of m[1]) c = c * 26 + (ch.charCodeAt(0) - 64);
    return { r: Number(m[2]) - 1, c: c - 1 };
}

export function decodeRange(ref) {
    const [a, b] = String(ref || 'A1:A1').split(':');
    return { s: decodeCell(a), e: decodeCell(b || a) };
}
export const encodeRange = (r) => `${encodeCell(r.s)}:${encodeCell(r.e)}`;

const EPOCH = Date.UTC(1899, 11, 30);
export function serialToParts(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return null;
    const d = new Date(EPOCH + Math.floor(n) * 86400000);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
}
export function isoToSerial(iso) {
    return String((Date.parse(`${iso}T00:00:00Z`) - EPOCH) / 86400000);
}

export function serialToIso(v) {
    const p = serialToParts(v);
    return p ? `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}` : '';
}

export function monthSerial(y, m) {
    return (Date.UTC(y, m - 1, 1) - EPOCH) / 86400000;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const BUILTIN_DATES = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57]);
const BUILTIN_CODES = { 14: 'dd-mm-yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 22: 'dd-mm-yyyy hh:mm'};

function isDateCode(code) {
    const bare = String(code).replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
    return /[dy]/i.test(bare) || /m{3,}/i.test(bare);
}

function formatValue(v, fmt) {
    if (typeof v !== 'number') return v == null ? '' : String(v);
    if (fmt?.date) {
        const p = serialToParts(v);
        if (!p) return String(v);
        const code = String(fmt.code || '').toLowerCase();
        if (code && !/d/.test(code.replace(/"[^"]*"|\[[^\]]*\]/g, '')) && /m/.test(code)) return `${MONTHS[p.m - 1]}-${String(p.y).slice(-2)}`;
        return `${String(p.d).padStart(2, '0')}-${String(p.m).padStart(2, '0')}-${p.y}`;
    }
    if (fmt?.percent) {
        const dp = /0\.(0+)%/.exec(fmt.code || '')?.[1].length ?? (fmt.code ? 0 : 2);
        return `${(v * 100).toFixed(dp)}%`;
    }
    const section = String(fmt?.code || '').split(';');
    const first = section[0];
    if (/[0#]/.test(first)) {
        if (v === 0 && /"-"/.test(section[2] ?? '')) return '-';
        const dp = /0\.(0+)/.exec(first)?.[1].length ?? 0;
        const text = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp, useGrouping: /#,##/.test(first) });
        return v < 0 ? (/\\\(/.test(section[1] ?? '') ? `(${text})` : `-${text}`) : text;
    }
    return String(+v.toFixed(10));
}

const parseXml = (text) => new DOMParser().parseFromString(text, 'application/xml');
const tags = (node, name) => Array.from(node.getElementsByTagNameNS('*', name));
const textOf = (node) => tags(node, 't').map((t) => t.textContent).join('');
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

async function sheetPaths(zip) {
    const wb = parseXml(await zip.file('xl/workbook.xml').async('string'));
    const rels = parseXml(await zip.file('xl/_rels/workbook.xml.rels').async('string'));
    const byId = Object.fromEntries(tags(rels, 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]));
    return tags(wb, 'sheet').map((sh) => {
        const target = byId[sh.getAttributeNS(REL_NS, 'id') || sh.getAttribute('r:id')] || '';
        return { name: sh.getAttribute('name'), node: sh, path: target.startsWith('/') ? target.slice(1) : `xl/${target}` };
    });
}

export async function readWorkbook(buffer) {
    const zip = await JSZip.loadAsync(buffer);
    const shared = zip.file('xl/sharedStrings.xml')
        ? tags(parseXml(await zip.file('xl/sharedStrings.xml').async('string')), 'si').map(textOf)
        : [];
    const styles = zip.file('xl/styles.xml') ? parseXml(await zip.file('xl/styles.xml').async('string')) : null;
    const custom = styles ? Object.fromEntries(tags(styles, 'numFmt').map((n) => [Number(n.getAttribute('numFmtId')), n.getAttribute('formatCode')])) : {};
    const xfs = styles ? tags(tags(styles, 'cellXfs')[0] ?? styles, 'xf').map((x) => Number(x.getAttribute('numFmtId') || 0)) : [];
    const fmtOf = (s) => {
        const id = xfs[Number(s) || 0] ?? 0;
        const code = custom[id] ?? BUILTIN_CODES[id] ?? '';
        return { code, date: BUILTIN_DATES.has(id) || (code && isDateCode(code)), percent: id === 9 || id === 10 || /%/.test(code) };
    };
    const out = { SheetNames: [], Sheets: {} };
    for (const { name, path } of await sheetPaths(zip)) {
        const doc = parseXml(await zip.file(path).async('string'));
        const ws = {};
        let maxR = 0;
        let maxC = 0;
        const sharedF = {};
        for (const c of tags(doc, 'c')) {
            const addr = c.getAttribute('r');
            const pos = decodeCell(addr);
            const t = c.getAttribute('t') || 'n';
            const vNode = tags(c, 'v')[0];
            const fNode = tags(c, 'f')[0];
            let v;
            if (t === 's') v = shared[Number(vNode?.textContent)] ?? '';
            else if (t === 'inlineStr') v = textOf(c);
            else if (t === 'str' || t === 'e') v = vNode?.textContent ?? '';
            else if (t === 'b') v = vNode?.textContent === '1';
            else v = vNode ? Number(vNode.textContent) : undefined;
            let f = fNode?.textContent || '';
            if (fNode?.getAttribute('t') === 'shared') {
                const si = fNode.getAttribute('si');
                if (f) sharedF[si] = f;
                f = f || sharedF[si] || '=shared';
            }
            if (v === undefined && !f) continue;
            const fmt = fmtOf(c.getAttribute('s'));
            ws[addr] = { t: typeof v === 'number' ? 'n' : typeof v === 'boolean' ? 'b' : 's', v: v ?? '', w: formatValue(v, fmt), ...(f ? { f } : {}), ...(fmt.date ? { z: fmt.code || 'dd-mm-yyyy' } : {}) };
            maxR = Math.max(maxR, pos.r);
            maxC = Math.max(maxC, pos.c);
        }
        const dim = tags(doc, 'dimension')[0]?.getAttribute('ref');
        const range = dim ? decodeRange(dim) : { s: { r: 0, c: 0 }, e: { r: 0, c: 0 } };
        range.e.r = Math.max(range.e.r, maxR);
        range.e.c = Math.max(range.e.c, maxC);
        ws['!ref'] = encodeRange(range);
        out.SheetNames.push(name);
        out.Sheets[name] = ws;
    }
    return out;
}

const cache = new Map();
export function loadBook(i) {
    if (!cache.has(i)) {
        cache.set(
            i,
            fetch(BOOKS[i].url)
                .then((res) => {
                    if (!res.ok) throw new Error(`Template not found: ${BOOKS[i].url}`);
                    return res.arrayBuffer();
                })
                .then(readWorkbook)
                .catch((error) => {
                    cache.delete(i);
                    throw error;
                })
        );
    }
    return cache.get(i);
}

export function aoaToSheet(rows) {
    const ws = {};
    let maxC = 0;
    rows.forEach((row, r) => 
        row.forEach((v, c) => {
            if (v === '' || v == null) return;
            ws[encodeCell({ r, c })] = { t: typeof v === 'number' ? 'n' : 's', v, w: String(v) };
            maxC = Math.max(maxC, c);
        })
    );
    ws['!ref'] = encodeRange({ s: { r: 0, c: 0 }, e: { r: Math.max(0, rows.length - 1), c: maxC } });
    return ws;
}

export async function loadSaved() {
    const supabase = getSupabase();
    if (!supabase) return {};
    const { data, error } = await supabase
        .from('hse_headcount_sheets')
        .select('book, sheet, cells, virtual');
    if (error) {
        throw new Error(
            /hse_headcount|schema cache|does not exist/i.test(error.message ?? '')
				? 'Headcounts is not set up yet. Run hse_v3_migration.sql in the Supabase SQL Editor.'
				: friendlyError(error)
        );
    }
    return Object.fromEntries((data ?? []).map((r) => [`${r.book}|${r.sheet}`, { cells: r.cells ?? {}, virtual: r.virtual ?? null }]));
}

export async function saveCells(book, sheet, cells, virtual = undefined) {
    const supabase = getSupabase();
    if (!supabase) throw new Error('You are not signed in.');
    const { data, error } = await supabase.rpc('hse_headcount_save', {
        p_book: book,
        p_sheet: sheet,
        p_cells: cells ?? {},
        p_virtual: virtual === undefined ? null : virtual
    });
    if (error) throw new Error(friendlyError(error));
    const row = Array.isArray(data) ? data[0] : data;
    logAudit('Saved headcount data', `headcount:${book}|${sheet}`, `${Object.keys(cells ?? {}).length} cell(s)`);
    return { cells: row?.cells ?? cells ?? {}, virtual: row?.virtual ?? virtual ?? null };
}

function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
}

const isNumber = (v) => /^-?(?:\d+\.?\d*|\.\d+)$/.test(v) && !/^0\d/.test(v);

export async function exportBook(book, saved) {
    const res = await fetch(BOOKS[book].url);
    const zip = await JSZip.loadAsync(await res.arrayBuffer());
    const wbPath = 'xl/workbook.xml';
    const w = parseXml(await zip.file(wbPath).async('string'));
    const ns = w.documentElement.namespaceURI;
    const serialize = (x) => new XMLSerializer().serializeToString(x);
    let replacedFormula = false;
    for (const { name, node, path } of await sheetPaths(zip)) {
        if (book === 0 && name.toLowerCase() === 'guidelines') {
            node.remove();
            continue;
        }
        const updates = saved[`${book}|${name}`]?.cells;
        if (!updates || !Object.keys(updates).length) continue;
        const doc = parseXml(await zip.file(path).async('string'));
        const n = doc.documentElement.namespaceURI;
        const sd = tags(doc, 'sheetData')[0];
        for (const [addr, val] of Object.entries(updates)) {
            const pos = decodeCell(addr);
            let row = Array.from(sd.children).find((r) => Number(r.getAttribute('r')) === pos.r + 1);
            if (!row) {
                row = doc.createElementNS(n, 'row');
                row.setAttribute('r', String(pos.r + 1));
                sd.insertBefore(row, Array.from(sd.children).find((r) => Number(r.getAttribute('r')) > pos.r + 1) || null);
            }
            let cell = Array.from(row.children).find((c) => c.getAttribute('r') === addr);
            if (!cell) {
                cell = doc.createElementNS(n, 'c');
                cell.setAttribute('r', addr);
                row.insertBefore(cell, Array.from(row.children).find((c) => c.getAttribute('r') && decodeCell(c.getAttribute('r')).c > pos.c) || null);
            }
            const formula = tags(cell, 'f')[0];
            if (formula) {
                if (book !== 2) continue;
                if (formula.getAttribute('t') === 'shared' && formula.hasAttribute('ref')) {
                    const si = formula.getAttribute('si');
                    for (const other of tags(doc, 'f')) {
                        if (other !== formula && other.getAttribute('t') === 'shared' && other.getAttribute('si') === si) other.remove();
                    }
                }
                replacedFormula = true;
            }
            while (cell.firstChild) cell.removeChild(cell.firstChild);
            cell.removeAttribute('t');
            const text = String(val ?? '');
            if (text === '') continue;
            if (isNumber(text)) {
                const v = doc.createElementNS(n, 'v');
                v.textContent = text;
                cell.appendChild(v);
            } else {
                cell.setAttribute('t', 'inlineStr');
                const is = doc.createElementNS(n, 'is');
                const t = doc.createElementNS(n, 't');
                t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
                t.textContent = text;
                is.appendChild(t);
                cell.appendChild(is);
            }
        }
        const dim = tags(doc, 'dimension')[0];
        if (dim) {
            const rr = decodeRange(dim.getAttribute('ref'));
            for (const a of Object.keys(updates)) {
                const p = decodeCell(a);
                rr.e.r = Math.max(rr.e.r, p.r);
                rr.e.c = Math.max(rr.e.c, p.c);
            }
            dim.setAttribute('ref', encodeRange(rr));
        }
        zip.file(path, serialize(doc));
    }
    if (replacedFormula && zip.file('xl/calcChain.xml')) {
        zip.remove('xl/calcChain.xml');
        for (const file of ['[Content_Types].xml', 'xl/_rels/workbook.xml.rels']) {
            const xml = await zip.file(file).async('string');
            zip.file(file, xml.replace(/<(Override|Relationship)\b[^>]*calcChain[^>]*\/>/g, ''));
        }
    }
    let calc = tags(w, 'calcPr')[0];
    if (!calc) {
        calc = w.createElementNS(ns, 'calcPr');
        w.documentElement.appendChild(calc);
    }
    calc.setAttribute('fullCalcOnLoad', '1');
    calc.setAttribute('forceFullCalc', '1');
    zip.file(wbPath, serialize(w));
    const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    download(blob, BOOKS[book].name.replace('.xlsx', ' - Updated.xlsx'));
}

export async function exportVirtual(name, ws, edits) {
    const mod = await import('exceljs/dist/exceljs.min.js');
    const ExcelJS = mod.default ?? mod;
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet(name.slice(0, 31));
    const cells = { ...ws };
    for (const [a, v] of Object.entries(edits ?? {})) {
        if (cells[a]?.f) continue;
        const text = String(v ?? '');
        cells[a] = { ...(cells[a] ?? {}), v: text !== '' && Number.isFinite(Number(text)) ? Number(text) : text };
    }
    for (const [a, cell] of Object.entries(cells)) {
        if (a.startsWith('!')) continue;
        const target = sheet.getCell(a);
        if (cell.f && cell.f !== '=shared') target.value = { formula: String(cell.f).replace(/^=/, '') };
        else if (cell.v !== '' && cell.v != null) target.value = cell.v;
        if (cell.z && typeof cell.v === 'number') target.numFmt = /m/i.test(cell.z) && !/d/i.test(cell.z) ? 'mmm-yy' : 'dd-mm-yyyy';
    }
    sheet.columns.forEach((c) => (c.width = 18));
    const buffer = await wb.xlsx.writeBuffer();
    download(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${name}.xlsx`);
}