import JSZip from 'jszip';
import { photoUrl, isPdfPath } from './data';
import { LISTS, AUTHORITY_FIELDS, REPORT_MONTHS } from './monthly-report';
import { formatDMY } from './dates';

const TEMPLATE = '/templates/she-monthly-report.docx';
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const EMU_PER_CM = 360000;

async function toJpeg(blob) {
	const bitmap = await createImageBitmap(blob);
	const scale = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height));
	const canvas = document.createElement('canvas');
	canvas.width = Math.max(1, Math.round(bitmap.width * scale));
	canvas.height = Math.max(1, Math.round(bitmap.height * scale));
	const ctx = canvas.getContext('2d');
	ctx.fillStyle = '#ffffff';
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
	bitmap.close?.();
	return { data: canvas.toDataURL('image/jpeg', 0.78), width: canvas.width, height: canvas.height };
}

async function loadPhotos(report) {
	const groups = [...report.tbm, ...report.inspections, ...report.observations];
	const jobs = groups.flatMap((group) => group.photos.filter((p) => !isPdfPath(p?.path)));
	const done = new Map();
	let missing = 0;
	let next = 0;
	async function worker() {
		while (next < jobs.length) {
			const item = jobs[next++];
			if (done.has(item.path)) continue;
			done.set(item.path, null);
			try {
				const response = await fetch(await photoUrl(item));
				if (!response.ok) throw new Error(String(response.status));
				done.set(item.path, await toJpeg(await response.blob()));
			} catch {
				missing += 1;
			}
		}
	}
	await Promise.all(Array.from({ length: 6 }, worker));
	const of = (group) => group.photos.map((p) => done.get(p?.path)).filter(Boolean);
	return { of, missing };
}

const text = (v) => String(v ?? '');
const fileName = (head) => `SHE-Monthly-Report-${head.projectCode || 'Report'}-${head.month}`.replace(/[^\w.-]+/g, '-');

function listRows(report, key) {
	const { fields } = LISTS[key];
	const rows = report.lists[key].map((row, i) => [text(i + 1), ...fields.map(([name, , type]) => (type === 'date' ? formatDMY(row[name]) : text(row[name])))]);
	return rows.length ? rows : [['1', ...fields.map(() => '')]];
}

const trainingRows = (report) => (report.training.length ? report.training.map((t, i) => [text(i + 1), t.topic, t.date, text(t.attendees)]) : [['1', '', '', '']]);

async function loadTemplate() {
	const response = await fetch(TEMPLATE);
	if (!response.ok) throw new Error('The Word template could not be loaded.');
	return JSZip.loadAsync(await response.arrayBuffer());
}

export async function exportWord(report, head) {
	const zip = await loadTemplate();
	const photos = await loadPhotos(report);
	const doc = new DOMParser().parseFromString(await zip.file('word/document.xml').async('string'), 'application/xml');
	const body = doc.getElementsByTagNameNS(W, 'body')[0];
	const kids = (el, name) => Array.from(el.children).filter((x) => x.localName === name);
	const make = (name) => doc.createElementNS(W, `w:${name}`);
	const tables = kids(body, 'tbl');
	const rowsOf = (i) => kids(tables[i], 'tr');

	function run(value, props) {
		const r = make('r');
		if (props) r.appendChild(props.cloneNode(true));
		text(value)
			.split('\n')
			.forEach((part, i) => {
				if (i) r.appendChild(make('br'));
				const t = make('t');
				t.setAttribute('xml:space', 'preserve');
				t.textContent = part;
				r.appendChild(t);
			});
		return r;
	}

	function runProps(p) {
		const r = kids(p, 'r')[0];
		if (r && kids(r, 'rPr')[0]) return kids(r, 'rPr')[0];
		const mark = kids(p, 'pPr')[0] && kids(kids(p, 'pPr')[0], 'rPr')[0];
		if (!mark) return null;
		const props = make('rPr');
		for (const x of Array.from(mark.children)) props.appendChild(x.cloneNode(true));
		return props;
	}

	function write(p, value) {
		const props = runProps(p);
		for (const x of Array.from(p.children)) if (x.localName !== 'pPr') x.remove();
		p.appendChild(run(value, props));
	}

	function fill(cell, value) {
		const paragraphs = kids(cell, 'p');
		const p = paragraphs[0] ?? cell.appendChild(make('p'));
		for (const x of paragraphs.slice(1)) x.remove();
		write(p, value);
	}

	function fillRows(index, values) {
		const rows = rowsOf(index);
		const model = rows[1];
		for (const row of rows.slice(2)) row.remove();
		let last = model;
		values.forEach((cells, i) => {
			const row = i ? model.cloneNode(true) : model;
			if (i) {
				last.after(row);
				last = row;
			}
			kids(row, 'tc').forEach((cell, c) => fill(cell, cells[c]));
		});
	}

	const cover = rowsOf(0);
	[head.projectCode, head.projectName, head.jkkp12, report.monthName, report.year].forEach((v, i) => fill(kids(cover[i], 'tc')[2], v));
	const sign = rowsOf(1);
	[`NAME: ${head.name}`, `DESIGNATION: ${head.designation}`, `DATE: ${formatDMY(head.date)}`].forEach((v, i) => fill(kids(sign[i + 2], 'tc')[0], v));

	const manpower = rowsOf(2);
	const totalRow = manpower[manpower.length - 1];
	report.manpower.rows.forEach((row, i) => {
		let target = manpower[i + 1];
		if (row.extra) {
			target = manpower[manpower.length - 2].cloneNode(true);
			totalRow.before(target);
			fill(kids(target, 'tc')[0], row.label);
		}
		row.values.forEach((v, d) => fill(kids(target, 'tc')[d + 1], v));
	});
	report.manpower.total.forEach((v, d) => fill(kids(totalRow, 'tc')[d + 1], v));
	const month = report.manpower.total.reduce((a, v) => a + (Number(v) || 0), 0);
	for (const t of Array.from(doc.getElementsByTagNameNS(W, 't'))) {
		if (/^\s*Total Manpower:\s*$/.test(t.textContent)) {
			t.setAttribute('xml:space', 'preserve');
			t.textContent = `Total Manpower: ${month}`;
		}
	}

	const lti = rowsOf(3);
	report.lti.rows.forEach((row, i) => [...row.values, row.total].forEach((v, c) => fill(kids(lti[i + 1], 'tc')[c + 1], v)));

	const three = (index, list) => list.forEach((row, i) => [row.cum, row.mon, row.total].forEach((v, c) => fill(kids(rowsOf(index)[i + 1], 'tc')[c + 1], v)));
	three(4, report.reactive);
	three(5, report.nc);
	report.authority.forEach((row, i) => row.values.forEach((v, c) => fill(kids(rowsOf(6)[i + 1], 'tc')[c + 1], v)));

	const programmes = rowsOf(7);
	const spread = (row, list) =>
		['cum', 'mon', 'total'].forEach((key, c) => {
			const cell = kids(row, 'tc')[c + 1];
			list.forEach((item, i) => write(kids(cell, 'p')[i + 1], item[key]));
		});
	spread(programmes[1], report.programmes.training);
	spread(programmes[2], [report.programmes.inspection]);
	spread(programmes[3], [report.programmes.meetings]);

	fillRows(8, trainingRows(report));
	Object.keys(LISTS).forEach((key, i) => fillRows(9 + i, listRows(report, key)));

	const relsPath = 'word/_rels/document.xml.rels';
	const rels = new DOMParser().parseFromString(await zip.file(relsPath).async('string'), 'application/xml');
	let imageNo = 0;
	function picture(image, maxW, maxH) {
		imageNo += 1;
		const id = `rIdReport${imageNo}`;
		const name = `report-photo-${imageNo}.jpg`;
		zip.file(`word/media/${name}`, image.data.split(',')[1], { base64: true });
		const rel = rels.createElementNS('http://schemas.openxmlformats.org/package/2006/relationships', 'Relationship');
		rel.setAttribute('Id', id);
		rel.setAttribute('Type', `${R}/image`);
		rel.setAttribute('Target', `media/${name}`);
		rels.documentElement.appendChild(rel);
		const scale = Math.min(maxW / image.width, maxH / image.height);
		const cx = Math.round(image.width * scale * EMU_PER_CM);
		const cy = Math.round(image.height * scale * EMU_PER_CM);
		const no = 9000 + imageNo;
		const xml = `<w:r xmlns:w="${W}" xmlns:r="${R}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${no}" name="Photo ${imageNo}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${no}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
		return doc.importNode(new DOMParser().parseFromString(xml, 'application/xml').documentElement, true);
	}

	const heading = (label) => kids(body, 'p').find((p) => p.textContent.replace(/\s+/g, ' ').trim().startsWith(label));
	const plainProps = () => {
		const props = make('rPr');
		const fonts = make('rFonts');
		for (const name of ['ascii', 'hAnsi', 'cs']) fonts.setAttributeNS(W, `w:${name}`, 'Times New Roman');
		props.appendChild(fonts);
		return props;
	};
	function pictures(images, maxW, maxH) {
		const p = make('p');
		for (const image of images) {
			p.appendChild(picture(image, maxW, maxH));
			p.appendChild(run(' '));
		}
		return p;
	}
	function attach(label, list) {
		let after = heading(label);
		const push = (node) => {
			after.after(node);
			after = node;
		};
		for (const item of list) {
			const p = make('p');
			const pPr = make('pPr');
			pPr.appendChild(make('keepNext'));
			p.appendChild(pPr);
			p.appendChild(run(item.title, plainProps()));
			push(p);
			const images = photos.of(item);
			if (images.length) push(pictures(images, 5.2, 5));
		}
		if (!list.length) {
			const p = make('p');
			p.appendChild(run('No records for this month.', plainProps()));
			push(p);
		}
	}
	attach('12.1', report.tbm);
	attach('12.2', report.inspections);

	const block = tables[13];
	const blockModel = block.cloneNode(true);
	let last = block;
	report.observations.forEach((item, i) => {
		let table = block;
		if (i) {
			const gap = make('p');
			const pPr = make('pPr');
			pPr.appendChild(make('pageBreakBefore'));
			gap.appendChild(pPr);
			table = blockModel.cloneNode(true);
			last.after(gap, table);
			last = table;
		}
		const cells = kids(kids(table, 'tr')[1], 'tc');
		const starts = (cell, label) => kids(cell, 'p').find((p) => p.textContent.trim().startsWith(label));
		const trim = (cell) => kids(cell, 'p').forEach((p) => !p.textContent.trim() && !p.getElementsByTagNameNS(W, 'drawing').length && kids(cell, 'p').length > 1 && p.remove());
		cells.forEach(trim);
		write(kids(cells[0], 'p')[0], `${i + 1}.`);
		write(kids(cells[1], 'p')[0], item.location);
		write(starts(cells[2], 'Findings'), `Findings:\n${item.finding}\n`);
		write(starts(cells[2], 'Potential'), `Potential Hazard:\n${item.hazard}`);
		const pictureLabel = starts(cells[3], 'Picture');
		const images = photos.of(item);
		if (images.length) pictureLabel.after(pictures(images, images.length > 1 ? 5.2 : 10.5, 8));
		const labelled = (label, value) => {
			const p = starts(cells[3], label);
			const plain = plainProps();
			p.appendChild(run(` ${value}`, plain));
		};
		labelled('Activity', item.activity);
		labelled('Action Taken', item.action);
	});

	const typesPath = '[Content_Types].xml';
	const types = new DOMParser().parseFromString(await zip.file(typesPath).async('string'), 'application/xml');
	if (!Array.from(types.documentElement.children).some((x) => x.getAttribute('Extension') === 'jpg')) {
		const entry = types.createElementNS(types.documentElement.namespaceURI, 'Default');
		entry.setAttribute('Extension', 'jpg');
		entry.setAttribute('ContentType', 'image/jpeg');
		types.documentElement.prepend(entry);
	}
	const out = new XMLSerializer();
	zip.file(typesPath, out.serializeToString(types));
	zip.file(relsPath, out.serializeToString(rels));
	zip.file('word/document.xml', out.serializeToString(doc));
	const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
	const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${fileName(head)}.docx` });
	link.click();
	setTimeout(() => URL.revokeObjectURL(link.href), 3000);
	return photos.missing;
}

const esc = (v) => text(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const grid = (rows, className = '') =>
	`<table class="${className}">${rows.map((row, i) => `<tr>${row.map((v) => `<${i ? 'td' : 'th'}>${esc(v).replace(/\n/g, '<br>')}</${i ? 'td' : 'th'}>`).join('')}</tr>`).join('')}</table>`;

export async function exportPdf(report, head) {
	const win = window.open('', '_blank');
	if (!win) throw new Error('Allow pop-ups for this site to export the PDF.');
	win.document.write('<p style="font:16px sans-serif;padding:24px">Preparing the report…</p>');
	const logo = `data:image/jpeg;base64,${await (await loadTemplate()).file('word/media/image2.jpeg').async('base64')}`;
	const photos = await loadPhotos(report);
	const images = (item) => photos.of(item).map((p) => `<img class="photo" src="${p.data}" alt="">`).join('');
	const three = (first, list) => [first, ...list.map((r) => [r.label, r.cum, r.mon, r.total])];
	const list = (key) => `<h2>${esc(LISTS[key].title)}</h2>${grid([['No', ...LISTS[key].fields.map((f) => f[1])], ...listRows(report, key)])}`;
	const p = report.programmes;
	const stack = (title, items) => [`${title}\n${items.map((x) => x.label).join('\n')}`, ...['cum', 'mon', 'total'].map((k) => `\n${items.map((x) => text(x[k])).join('\n')}`)];
	const page = (html, wide = false) =>
		`<section class="${wide ? 'wide' : ''}"><header><img src="${logo}" alt=""><b>SHE MONTHLY REPORT</b></header>${html}<footer>BME/SHE/MONTHLYREPORT/09/2026</footer></section>`;
	const attach = (items) => (items.length ? items.map((x) => `<div class="item"><p>${esc(x.title)}</p>${images(x)}</div>`).join('') : '<p>No records for this month.</p>');
	const html =
		`<section class="cover"><h1>SAFETY, HEALTH &amp; ENVIRONMENT<br>(SHE) MONTHLY REPORT</h1><img src="${logo}" alt="">` +
		`<table class="plain">${[['PROJECT ID', head.projectCode], ['PROJECT NAME', head.projectName], ['JKKP 12 NO', head.jkkp12], ['MONTH', report.monthName], ['YEAR', report.year]].map(([k, v]) => `<tr><td>${k}</td><td>: ${esc(v)}</td></tr>`).join('')}</table>` +
		`<table class="sign"><tr><th>PREPARED BY</th></tr><tr><td class="space"></td></tr><tr><td>NAME: ${esc(head.name)}</td></tr><tr><td>DESIGNATION: ${esc(head.designation)}</td></tr><tr><td>DATE: ${esc(formatDMY(head.date))}</td></tr></table><footer>BME/SHE/MONTHLYREPORT/09/2026</footer></section>` +
		page(`<h2>1.0 Manpower &amp; Working Days</h2>${grid([['MANPOWER', ...report.manpower.days], ...report.manpower.rows.map((r) => [r.label, ...r.values]), ['TOTAL', ...report.manpower.total]], 'tight')}`, true) +
		page(`<h2>2.0 Lost Time Injury Rate &amp; Manhours</h2>${grid([['CATEGORY', ...REPORT_MONTHS, 'TOTAL'], ...report.lti.rows.map((r) => [r.label, ...r.values, r.total])], 'tight')}<p>LTIFR = Number of LTI × 1,000,000 ÷ Total of Manhours<br>Severity Rate = Number of Day Lost × 1,000,000 ÷ Total of Manhours</p>`, true) +
		page(
			`<h2>3.0 Reactive Indicators</h2>${grid(three(['Active Indicators', 'Cumulative', 'This Month Total', 'Total'], report.reactive))}<h2>4.0 SHE Non-Conformance</h2>${grid(three(['Description', 'Cumulative', 'Reporting Month', 'Total'], report.nc))}<h2>5.0 Authority Issued</h2>${grid([['Authority', ...AUTHORITY_FIELDS.map((f) => f[1])], ...report.authority.map((r) => [r.name, ...r.values])])}`
		) +
		page(
			`<h2>6.0 Safety Programmes &amp; Activities</h2>${grid([['Description', 'Cumulative', 'This Month', 'Total To Date'], stack('Training', p.training), stack('Inspection', [p.inspection]), stack('Meetings', [p.meetings])])}<h2>7.0 SHE Training / Campaign</h2>${grid([['No', 'Description of Training', 'Date', 'Total Participants'], ...trainingRows(report)])}`
		) +
		page(Object.keys(LISTS).map(list).join('')) +
		page(`<h2>12.0 Attachment</h2><h2>12.1 Toolbox Meeting</h2>${attach(report.tbm)}`) +
		page(`<h2>12.2 Tools, Equipment &amp; Machinery Inspection</h2>${attach(report.inspections)}`) +
		page(
			`<h2>12.3 Unsafe Act, Unsafe Condition &amp; Good Practice</h2>${report.observations.length ? report.observations.map((o, i) => `<div class="item">${grid([['No.', 'Location', 'Findings/Activity', 'Action'], [`${i + 1}.`, o.location, `Findings: ${o.finding}\n\nPotential Hazard: ${o.hazard}`, `Activity: ${o.activity}\n\nAction Taken: ${o.action}`]])}${images(o)}</div>`).join('') : '<p>No records for this month.</p>'}`
		);
	win.document.open();
	win.document.write(
		`<!doctype html><html><head><title>${esc(fileName(head))}</title><style>body{margin:0;font:11pt "Times New Roman",serif;color:#111}section{page:portrait;break-after:page;padding:0 0 6mm}section.wide{page:landscape}section:last-child{break-after:auto}header{display:flex;align-items:center;gap:18px;margin-bottom:14px;font-size:18pt}header img{width:80px}h1{margin:60px 0 24px;font-size:20pt;text-align:center;line-height:1.5}h2{margin:16px 0 6px;font-size:11.5pt;text-transform:uppercase;break-after:avoid}table{width:100%;border-collapse:collapse}th,td{padding:4px 6px;border:1px solid #333;vertical-align:top;overflow-wrap:anywhere;text-align:left}th{background:#e8eef4}tr{break-inside:avoid}.tight{table-layout:fixed}.tight th,.tight td{padding:3px 1px;font-size:7.5pt;text-align:center}.tight th:first-child,.tight td:first-child{width:92px;text-align:left}.cover{text-align:center}.cover img{width:170px;margin-bottom:26px}.cover table{text-align:left}.plain td{border:0;font-weight:bold}.plain td:first-child{width:170px}.sign{width:60%!important;margin-top:60px}.space{height:90px}.item{break-inside:avoid;margin-bottom:12px}.item p{margin:6px 0}.photo{max-width:31%;max-height:52mm;margin:4px 6px 4px 0}footer{margin-top:16px;text-align:right;font-size:9pt}@page portrait{size:A4 portrait;margin:12mm}@page landscape{size:A4 landscape;margin:10mm}</style></head><body>${html}</body></html>`
	);
	win.document.close();
	await Promise.all(Array.from(win.document.images).map((img) => img.decode?.().catch(() => {})));
	win.focus();
	win.print();
	return photos.missing;
}