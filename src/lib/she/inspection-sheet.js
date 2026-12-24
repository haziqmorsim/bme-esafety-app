import { UNIT_TYPES, checklistLabel, optionsFor } from "./inspection-templates";
import { formatDMY, formatDMYTime } from "./dates";

const MAX_COLUMNS = { 'Cutting Machine': 3, 'Electric Breaker': 3 };
const TITLES = { 'Chain Pully Block': 'Chain Block' };

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const heading = (cat) => cat === 'Full Body Harness' ? 'Personal Protective Equipment' : cat === 'Fire Extinguisher' ? 'Emergency Equipment' : 'Checklist for Machinery & Tools';

export function groupSheets(rows) {
    const groups = new Map();
    for (const r of rows) {
        const key = UNIT_TYPES[r.cat] && r.groupId ? [r.groupId, r.cat, r.site, r.date, r.inspector, r.reviewer].join('|') : r.id;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(r);
    }
    return [...groups.values()].flatMap((list) => {
        list.sort((a, b) => (a.unitNo ?? 0) - (b.unitNo ?? 0));
        const size = MAX_COLUMNS[list[0].cat] ?? 5;
        return Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
    });
}

export function sheetHtml(list, { projectId = '', pictures = [] } = {}) {
    const first = list[0];
    const cat = first.cat;
    const type = UNIT_TYPES[cat];
    const options = optionsFor(cat);
    const span = options.length;
    const columns = 3 + list.length * span;

    let section = '';
    let busy = '';
    (first.answers ?? []).forEach((answer, i) => {
        const text = String(answer.item ?? '');
        const cut = text.indexOf(' — ');
        const group = cut > 0 ? text.slice(0, cut) : '';
        if (group && group !== section) body += `<tr class="group"><td colspan="${columns}">${esc(group)}</td></tr>`;
        section = group;
        const ticks = list
            .map((r) => {
                const result = r.answers?.[i]?.result ?? '';
                const extra = result && !options.includes(result);
                return extra
                    ? `<td class="c" colspan="${span}">${esc(result)}</td>`
                    : options.map((o) => `<td class="c">${result === o ? '✓' : ''}</td>`).join('');
            })
            .join('');
        const remarks = list
            .map((r, n) => {
                const remark = r.answers?.[i]?.remarks;
                if (!remark) return '';
                return list.length > 1 ? `<b>${esc(r.unit || n + 1)}:</b> ${esc(remark)}` : esc(remark);
            })
            .filter(Boolean)
            .join('<br>');
        body += `<tr><td class="c">${i + 1}</td><td>${esc(cut > 0 ? text.slice(cut + 3) : text)}</td>${ticks}<td>${remarks}</td></tr>`;
    });

    const box = (ticked) => (ticked ? '☑' : '☐');
    const status = list
        .map((r) => `<td class="status" colspan="${span}">${box(r.fit === 'Fit')} Fit<br>${box(r.fit === 'Unfit')} Unfit</td>`)
        .join('');

    const signer = (title, name, date, signature) =>
        `<td><b>${esc(title)}</b><br>Name: ${esc(name)}<br>Date: ${esc(date)}<br>Sign: ${signature ? `<img src="${esc(signature)}">` : '<div class="blank"></div>'}</td>`;
    const signed = (first.signoff ?? []).map((s) => signer(s.title.replace(/ by$/i, ' By'), s.name, formatDMY(s.date), first.signatures?.[s.title])).join('');
    const verified = (first.signoff ?? []).some((s) => /verified/i.test(s.title)) ? '' : signer('Verified By', first.reviewer || '', '', '');

    const amended = [...new Set(list.map((r) => r.updatedBy).filter(Boolean))].join(', ');
    const fourth = cat === 'Fire Extinguisher'
		? ['Month', new Date(`${first.date}T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })]
		: ['Company', ''];

	return `<section class="sheet"><div class="fit"><header><img src="/images/bme-logo.png"><div><h1>${esc(heading(cat))}</h1><h2>${esc(TITLES[cat] ?? checklistLabel(cat))}</h2></div></header>
<table class="meta"><tr><th>Project Name</th><td>${esc(first.site)}</td><th>Project ID</th><td>${esc(projectId)}</td><th>${fourth[0]}</th><td>${esc(fourth[1])}</td></tr>
<tr><th>Date</th><td colspan="5">${esc(formatDMY(first.date))}</td></tr></table>
<p class="note">Please tick (✓) ${options.map(esc).join(' or ')} for each inspection item. Record any observations, defects or additional comments in the Remarks column.</p>
<table class="grid"><colgroup><col class="no"><col class="desc">${'<col class="tick">'.repeat(list.length * span)}<col></colgroup>
<thead><tr><th rowspan="2">No</th><th rowspan="2">Description</th>${list
		.map((r) => `<th class="c" colspan="${span}">${esc(type)}: ${esc(r.unit || '-')}<small>Equipment: ${esc(r.equipment || '-')}</small></th>`)
		.join('')}<th rowspan="2">Remarks</th></tr>
<tr>${list.map(() => options.map((o) => `<th class="c">${esc(o)}</th>`).join('')).join('')}</tr></thead>
<tbody>${body}<tr class="result"><td colspan="2"><b>Status</b></td>${status}<td></td></tr></tbody></table>
<table class="sign"><tr>${signed}${verified}</tr></table>
<footer>Submitted by ${esc(first.by)} · ${esc(formatDMYTime(first.createdAt))}${amended ? ` · amended by ${esc(amended)}` : ''}</footer></div>
${pictures.length ? `<div class="pics"><h3>Inspection Picture</h3>${pictures.map((u) => `<img src="${esc(u)}">`).join('')}</div>` : ''}
</section>`;
}

const PAGE_HEIGHT = (190 * 96) / 25.4;
const SMALLEST_SCALE = 0.78;

export function fitSheets(doc) {
    for (const el of doc.querySelectorAll('.sheet .fit')) {
        el.style.zoom = '';
        const scale = PAGE_HEIGHT / el.getBoundingClientRect().height;
        if (scale < 1 && scale >= SMALLEST_SCALE) el.style.zoom = scale.toFixed(3);
    }
}

export const SHEET_STYLES = `
@page sheet{size:A4 landscape;margin:8mm}
.sheet{page:sheet;font-size:8.5pt;line-height:1.15;width:279mm;margin:0 auto}
.sheet .fit{display:flow-root}
.sheet h1{font-size:11pt;text-transform:uppercase}.sheet h2{font-size:13pt;text-transform:uppercase;margin:2px 0 0}
.sheet .meta th{width:11%;white-space:nowrap}.sheet .note{margin:4px 0;font-style:italic}
.sheet .grid{table-layout:fixed}.sheet th,.sheet td{padding:2px 4px}.sheet .grid th,.sheet .grid td{overflow-wrap:anywhere}
.sheet header{margin-bottom:4px;padding-bottom:4px}.sheet header img{width:60px;height:44px;object-fit:contain}.sheet table{margin:4px 0}
.sheet col.no{width:4%}.sheet col.desc{width:30%}.sheet col.tick{width:4.6%}
.sheet .grid small{display:block;font-weight:400}.sheet .grid th.c{text-align:center}
.sheet .group td{background:#f2f5f9;font-weight:700}.sheet .result td{background:#eee}
.sheet .status{font-size:9pt;white-space:nowrap}.sheet tr{break-inside:avoid}
.sheet .sign{break-inside:avoid}.sheet .sign td{width:50%}.sheet .sign img{height:40px;object-fit:contain}.sheet .blank{height:32px}.sheet .pics{break-inside:avoid}.sheet .pics h3{font-size:10pt;margin:6px 0 2px}
.sheet .pics img{width:23%}
@media screen{.sheet{padding:8mm 0}}
@media print{.sheet{padding:0 1px}}`;