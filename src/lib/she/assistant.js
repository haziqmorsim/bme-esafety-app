import { get, writable } from 'svelte/store';
import { getSupabase } from '$lib/supabase';
import { appSettings, DEADLINE_FORMS } from '$lib/settings';
import { NAV_FLAT, isListed } from '$lib/she/nav';
import { MODULES, loadModule, filterBySite, records } from '$lib/she/data';
import { selectedSite, selectedArea, sheProfile, ALL_SITES, ALL_AREAS } from '$lib/she/context';
import { deadlineStatus, describeDeadline, mytToday } from '$lib/she/deadlines';
import {
	ruleBasedHazard,
	detectLanguage,
	similarity,
	HAZARD_KB,
	PDF_CHECKLISTS,
	CL,
	INCIDENT_TYPES
} from '$lib/she/constants';

export const aiStatus = writable({ checked: false, configured: false });

async function authHeader() {
	const supabase = getSupabase();
	const { data } = (await supabase?.auth.getSession()) ?? {};
	const token = data?.session?.access_token;
	return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function checkAiStatus() {
	if (get(aiStatus).checked) return get(aiStatus);
	try {
		const res = await fetch('/api/she/assistant', { headers: await authHeader() });
		const body = res.ok ? await res.json() : {};
		aiStatus.set({ checked: true, configured: Boolean(body.configured) });
	} catch {
		aiStatus.set({ checked: true, configured: false });
	}
	return get(aiStatus);
}

function aiEnabled() {
	return get(aiStatus).configured && get(appSettings).hse_assistant?.use_ai !== false;
}

async function callAi(payload) {
	const res = await fetch('/api/she/assistant', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
		body: JSON.stringify(payload)
	});
	if (!res.ok) throw new Error(`AI service error (${res.status})`);
	return res.json();
}

export async function analyseHazard(text, kind = 'hazard', similar = []) {
	const lang = detectLanguage(text);
	if (aiEnabled()) {
		try {
			const out = await callAi({
				mode: 'extract',
				kind,
				text,
				similar: similar.map((s) => ({ title: s.title, category: s.category, controls: s.controls }))
			});
			if (out?.title) return { ...out, controls: Array.isArray(out.controls) ? out.controls : [] };
		} catch {
			// fall back below
		}
	}
	return ruleBasedHazard(text, lang);
}

export function similarHazards(text, n = 3) {
	const haz = get(records).haz ?? [];
	return haz
		.filter((h) => h.status !== 'Rejected')
		.map((h) => ({ h, s: similarity(text, `${h.title} ${h.activity} ${h.category} ${h.text ?? ''}`) }))
		.filter((x) => x.s >= 0.15)
		.sort((a, b) => b.s - a.s)
		.slice(0, n);
}

const TX = {
	en: {
		title: 'SHE Assistant',
		placeholder: 'Ask, report a hazard or say "open PTW"…',
		hello:
			'Hello! I can open any SHE page, tell you submission deadlines, count, list and export records, draft hazard controls, and prefill incident or stop work forms for you to review in English or Bahasa Melayu.',
		thinking: 'Thinking…',
		saved: 'Saved as Pending SHE Review.',
		send: 'Send',
		noThanks: 'No Thanks',
		saveHazard: 'Save Hazard',
		saveSuggestion: 'Save as SHE Suggestion',
		fillIncident: 'Open & Fill Incident Form',
		fillSwo: 'Open & Fill Stop Work Order',
		open: 'Open',
		notUnderstood:
			'I can search and extract SHE records, open pages and draft hazard controls. Try: "how many open UAUC", "PPE deadline", "open toolbox meeting", or describe a hazard you saw.'
	},
	ms: {
		title: 'Pembantu SHE',
		placeholder: 'Tanya, laporkan bahaya atau "buka PTW"…',
		hello:
			'Helo! Saya boleh membuka mana-mana halaman SHE, memberitahu tarikh akhir penghantaran, mengira dan mengeksport rekod, mencadangkan kawalan bahaya, dan mengisi borang insiden atau henti kerja untuk anda semak. Bahasa Inggeris atau Bahasa Melayu.',
		thinking: 'Sedang berfikir…',
		saved: 'Disimpan sebagai Menunggu Semakan SHE.',
		send: 'Hantar',
		noThanks: 'Tidak',
		saveHazard: 'Simpan Bahaya',
		saveSuggestion: 'Simpan sebagai Cadangan SHE',
		fillIncident: 'Buka & Isi Borang Insiden',
		fillSwo: 'Buka & Isi Perintah Henti Kerja',
		open: 'Buka',
		notUnderstood:
			'Saya boleh mencari dan mengeksport rekod SHE, membuka halaman dan mencadangkan kawalan bahaya. Cuba: "berapa UAUC terbuka", "tarikh akhir PPE", "buka toolbox meeting", atau terangkan bahaya yang anda lihat.'
	}
};

export function words(lang) {
	return TX[lang === 'ms' ? 'ms' : 'en'];
}

export const QUICK_TILES = [
	['uauc', 'Show UAUC records', 'UAUC', 'UAUC'],
	['ptw', 'Show PTW records', 'PTW', 'PTW'],
	['insp', 'Show inspection records', 'Inspections', 'Pemeriksaan'],
	['trn', 'Show training records', 'Training', 'Latihan'],
	['inc', 'Show incident records', 'Incidents', 'Insiden'],
	['all', 'Show all SHE records', 'All Records', 'Semua Rekod']
].filter(([key]) => key !== 'ptw' || isListed('/she/ptw'));

export const QUICK_PROMPTS = [
	'What is due today?',
	'How many open UAUC?',
	'Show incidents this month',
	'Open Permit To Work',
	'Worker grinding without face shield',
	'Checklist for forklift'
].filter((prompt) => prompt !== 'Open Permit To Work' || isListed('/she/ptw'));

const MODULE_WORDS = [
	['tbm', /\b(toolbox|tool box|tbm)\b/i],
	['mh', /\b(manhours?|man-hours?|manpower)\b/i],
	['ptw', /\b(permits?|ptw)\b/i],
	['ppe', /\bppe\b/i],
	['hk', /\bhousekeeping|hkp|kebersihan\b/i],
	['inc', /\b(incidents?|accidents?|near miss(es)?|injur(y|ies)|lti|kemalangan|insiden)\b/i],
	['swo', /\b(stop work|swo|henti kerja)\b/i],
	['uauc', /\b(uauc|unsafe acts?|unsafe conditions?|observations?|rectification)\b/i],
	['insp', /\b(inspections?|pemeriksaan)\b/i],
	['trn', /\b(trainings?|courses?|latihan)\b/i],
	['sheaudit', /\b(she audits?|audits?)\b/i],
	['haz', /\b(hazards?|suggestions?|bahaya)\b/i]
];

const MODULE_PAGE = {
	tbm: '/she/tbm',
	mh: '/she/tbm?tab=mh',
	ptw: '/she/ptw',
	ppe: '/she/ppe',
	hk: '/she/hkp',
	inc: '/she/incident',
	swo: '/she/swo',
	uauc: '/she/uauc',
	insp: '/she/inspection',
	trn: '/she/training',
	sheaudit: '/she/she-audit',
	haz: '/tools/hazards'
};

const DEADLINE_OF = { tbm: 'tbm', ppe: 'ppe', hk: 'hkp', insp: 'inspection', sheaudit: 'she-audit', trn: 'training' };

function detectModule(t) {
	for (const [key, re] of MODULE_WORDS) if (re.test(t)) return key;
	return null;
}

function detectPage(t) {
	const text = t.toLowerCase();
	let best = null;
	for (const item of NAV_FLAT) {
		for (const k of item.keywords ?? []) {
			if (text.includes(k) && (!best || k.length > best.k.length)) best = { item, k };
		}
		if (text.includes(item.label.toLowerCase()) && (!best || item.label.length > best.k.length)) {
			best = { item, k: item.label.toLowerCase() };
		}
	}
	return best?.item ?? null;
}

const RE = {
	hello: /^(hi|hello|hey|hai|helo|salam|assalamualaikum|good (morning|afternoon|evening)|help|bantuan|what can you do|apa yang (awak|anda) boleh)\b/i,
	deadline: /\b(deadline|due|late|overdue|countdown|tarikh akhir|bila (perlu|kena|mesti)|lewat|when (should|must|do) i (submit|send))\b/i,
	dueToday: /\b(due today|what('?s| is) due|apa (yang )?perlu dihantar)\b/i,
	data: /\b(how many|count|total|list|show|extract|retrieve|find|search|summary|summari[sz]e|report on|records?|export|download|open|closed|pending|active|lifted|approved|rejected|berapa|senarai|jumlah|tunjuk)\b/i,
	go: /\b(open|go to|goto|take me|navigate|bring me|buka|pergi|show me the .* (page|form)|where (is|do i|can i)|how (do|can) i (submit|fill|report|record))\b/i,
	incident: /\b(incident|accident|injur(ed|y)|near miss|hurt|cut (his|her|their)|fell|fall from|kemalangan|cedera|tercedera|jatuh)\b/i,
	stopWork: /\b(stop work|stop the work|stop all work|hentikan kerja|henti kerja)\b/i,
	hazard: /\b(hazard|unsafe act|unsafe condition|without|not wearing|no (harness|helmet|ppe|guard)|exposed|leak|spill|bahaya|tanpa|tidak memakai|tindakan tidak selamat|keadaan tidak selamat)\b/i,
	report: /\b(saw|see|found|noticed|observed|spotted|there (is|are)|nampak|jumpa|lihat|ada pekerja)\b/i,
	hirarc: /\b(hirarc|risk assessment|penilaian risiko)\b/i,
	checklist: /\b(checklist|senarai semak|what to check|items? to inspect)\b/i,
	ltifr: /\b(ltifr|frequency rate|kadar kekerapan)\b/i
};

const FAQ = [
	{
		re: /close .*uauc|uauc .*clos|tutup .*uauc/i,
		en: 'A UAUC closes automatically when a rectification photo is added. Open the UAUC Observation Report, click "Edit / Rectify" on the record, describe the action and add the rectification photo evidence.',
		ms: 'UAUC ditutup secara automatik apabila foto pembetulan ditambah. Buka UAUC Observation Report, klik "Edit / Rectify", terangkan tindakan dan tambah foto bukti pembetulan.',
		href: '/she/uauc'
	},
	{
		re: /client .*permit|permit .*client/i,
		en: 'For a Client permit choose "Client" as the Permit Workflow and attach a photo of the client permit. The photo is required; the permit is saved as Submitted.',
		ms: 'Untuk permit Klien, pilih "Client" sebagai Permit Workflow dan lampirkan foto permit klien. Foto adalah wajib.',
		href: '/she/ptw'
	},
	{
		re: /partial|she audit .*action|action item/i,
		en: 'In the SHE Audit, every item needs a compliance status (Yes / Partial / No / N/A). An action item is required for every Partial or No result.',
		ms: 'Dalam SHE Audit, setiap item perlu status pematuhan (Yes / Partial / No / N/A). Item tindakan wajib untuk setiap keputusan Partial atau No.',
		href: '/she/she-audit'
	},
	{
		re: /who (can )?approve|approve .*hazard|reject .*hazard/i,
		en: 'Hazards and SHE suggestions are approved or rejected by SHE Admins (the Admin department or users given the SHE Admin role) in System Tools > Hazard Database & Review.',
		ms: 'Bahaya dan cadangan SHE diluluskan atau ditolak oleh SHE Admin di System Tools > Hazard Database & Review.',
		href: '/tools/hazards'
	},
	{
		re: /change (my )?site|select (a )?site|which site|tukar tapak/i,
		en: 'Use "Select site" and "Select area" at the top of every SHE page. Records are saved to the selected site, so pick a specific site (not All Sites) before submitting.',
		ms: 'Gunakan "Select site" dan "Select area" di bahagian atas setiap halaman SHE. Pilih tapak tertentu sebelum menghantar.',
		href: null
	},
	{
		re: /\bsafe manhours?|without lti\b/i,
		en: 'Safe manhours without LTI = the baseline set in Settings plus every manhour recorded since the last Lost Time Injury. Recording an LTI resets the count.',
		ms: 'Jam kerja selamat tanpa LTI = nilai asas dalam Tetapan ditambah semua jam kerja sejak LTI terakhir. LTI baharu menetapkan semula kiraan.',
		href: '/she/tbm?tab=mh'
	}
];

function timeFilter(t, today) {
	const month = today.slice(0, 7);
	if (/\btoday|hari ini\b/i.test(t)) return { label: 'today', test: (d) => d === today };
	if (/\bthis month|bulan ini\b/i.test(t)) return { label: 'this month', test: (d) => String(d).startsWith(month) };
	if (/\blast month|bulan lepas\b/i.test(t)) {
		const [y, m] = month.split('-').map(Number);
		const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
		return { label: 'last month', test: (d) => String(d).startsWith(prev) };
	}
	if (/\bthis week|minggu ini\b/i.test(t)) {
		const start = new Date(today);
		start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
		const from = start.toISOString().slice(0, 10);
		return { label: 'this week', test: (d) => d >= from && d <= today };
	}
	if (/\bthis year|tahun ini\b/i.test(t)) return { label: 'this year', test: (d) => String(d).startsWith(today.slice(0, 4)) };
	return null;
}

function statusFilter(t) {
	const pairs = [
		[/\b(open|unresolved|outstanding|terbuka)\b/i, ['Open', 'In Progress']],
		[/\b(closed|resolved|completed|ditutup)\b/i, ['Closed']],
		[/\bpending\b/i, ['Pending', 'Pending SHE Review']],
		[/\bactive\b/i, ['Active']],
		[/\blifted\b/i, ['Lifted']],
		[/\bapproved\b/i, ['Approved']],
		[/\brejected\b/i, ['Rejected']]
	];
	for (const [re, values] of pairs) if (re.test(t)) return { label: values[0].toLowerCase(), values };
	return null;
}

function statusOf(record) {
	return record.status ?? record.actionStatus ?? '';
}

function breakdown(list) {
	const m = {};
	for (const r of list) {
		const k = r.category || r.cat || r.cls || r.classification || r.topic || r.type || r.status || 'Other';
		m[k] = (m[k] || 0) + 1;
	}
	return Object.entries(m)
		.sort((a, b) => b[1] - a[1])
		.slice(0, 8);
}

function msg(text, extra = {}) {
	return { role: 'assistant', text, ...extra };
}

function navAction(href, label) {
	return { kind: 'nav', href, label };
}

function deadlineAnswer(module, lang) {
	const settings = get(appSettings);
	const now = new Date();
	const forms = module && DEADLINE_OF[module] ? DEADLINE_FORMS.filter((f) => f.key === DEADLINE_OF[module]) : DEADLINE_FORMS;
	const lines = forms.map((f) => {
		const rule = settings.hse_deadlines?.[f.key];
		const s = deadlineStatus(rule, now);
		const state = s.over ? (lang === 'ms' ? `lewat ${s.text.replace('Overdue ', '')}` : s.text.toLowerCase()) : lang === 'ms' ? `baki ${s.text}` : `${s.text} left`;
		return `• ${f.label}: ${describeDeadline(rule)} — ${state}`;
	});
	const head = lang === 'ms' ? 'Tarikh akhir penghantaran (waktu Malaysia):' : 'Submission deadlines (Malaysia time):';
	const actions = forms.length === 1 ? [navAction(NAV_FLAT.find((n) => n.deadline === forms[0].key)?.href ?? '/', `${words(lang).open} ${forms[0].label}`)] : [];
	return msg(`${head}\n${lines.join('\n')}`, { actions });
}

async function dueTodayAnswer(lang) {
	const today = mytToday();
	const site = get(selectedSite);
	const area = get(selectedArea);
	const settings = get(appSettings);
	const checks = [
		['tbm', 'tbm', 'Toolbox Meeting', '/she/tbm'],
		['ppe', 'ppe', 'Weekly PPE Checklist', '/she/ppe'],
		['hk', 'hkp', 'Housekeeping Inspection', '/she/hkp']
	];
	const lines = [];
	const actions = [];
	for (const [module, key, label, href] of checks) {
		const list = filterBySite(await loadModule(module), site, area).filter((r) => r.date === today);
		const s = deadlineStatus(settings.hse_deadlines?.[key]);
		if (list.length) {
			lines.push(`✔ ${label}: ${lang === 'ms' ? 'sudah dihantar' : 'submitted'} (${list.length})`);
		} else {
			lines.push(`• ${label}: ${lang === 'ms' ? 'belum dihantar' : 'not submitted yet'} — ${s.over ? s.text : (lang === 'ms' ? 'baki ' : '') + s.text + (lang === 'ms' ? '' : ' left')}`);
			actions.push(navAction(href, `${words(lang).open} ${label}`));
		}
	}
	const where = site === ALL_SITES ? (lang === 'ms' ? 'semua tapak' : 'all sites') : site;
	return msg(`${lang === 'ms' ? 'Hari ini' : 'Today'} (${today}, ${where}):\n${lines.join('\n')}`, { actions: actions.slice(0, 3) });
}

async function dataAnswer(t, module, lang) {
	const site = get(selectedSite);
	const area = get(selectedArea);
	const today = mytToday();
	let list = await loadModule(module);
	if (module !== 'haz') list = filterBySite(list, site, area);
	const time = timeFilter(t, today);
	if (time) list = list.filter((r) => time.test(r.date));
	const status = statusFilter(t);
	if (status) list = list.filter((r) => status.values.includes(statusOf(r)));

	const label = MODULES[module].label;
	const where = module === 'haz' ? '' : ` · ${site === ALL_SITES ? 'all sites' : site}${area !== ALL_AREAS ? ' / ' + area : ''}`;
	const bits = [status?.label, time?.label].filter(Boolean).join(', ');
	let text = `${label}${bits ? ` (${bits})` : ''} — ${list.length} record${list.length === 1 ? '' : 's'}${where}.`;
	const parts = breakdown(list);
	if (parts.length > 1) text += `\nBreakdown: ${parts.map(([k, n]) => `${k}: ${n}`).join('; ')}`;
	if (module === 'uauc') {
		text += `\nOpen: ${list.filter((r) => r.status === 'Open').length} | Closed: ${list.filter((r) => r.status === 'Closed').length}`;
	}
	if (!list.length) {
		text += lang === 'ms' ? '\nTiada rekod yang sepadan dalam data yang boleh anda akses.' : '\nNo matching records in the data you can access.';
	}
	return msg(text, {
		table: list.length ? { module, label, rows: list } : null,
		actions: isListed(MODULE_PAGE[module]) ? [navAction(MODULE_PAGE[module], `${words(lang).open} ${label}`)] : []
	});
}

async function allRecordsAnswer(t, lang) {
	const site = get(selectedSite);
	const area = get(selectedArea);
	const keys = ['tbm', 'ptw', 'ppe', 'hk', 'inc', 'swo', 'uauc', 'insp', 'trn'];
	const lists = await Promise.all(keys.map((k) => loadModule(k)));
	const time = timeFilter(t, mytToday());
	let total = 0;
	const lines = [];
	const rows = {};
	keys.forEach((k, i) => {
		let list = filterBySite(lists[i], site, area).filter((r) => !r.deletedAt);
		if (time) list = list.filter((r) => time.test(r.date));
		rows[k] = list;
		total += list.length;
		if (list.length) lines.push(`• ${MODULES[k].label}: ${list.length}`);
	});
	const where = `${site === ALL_SITES ? (lang === 'ms' ? 'semua projek' : 'all projects') : site}${area !== ALL_AREAS ? ' / ' + area : ''}`;
	const head =
		lang === 'ms'
			? `Semua rekod SHE${time ? ` (${time.label})` : ''} — ${total} rekod · ${where}.`
			: `All SHE records${time ? ` (${time.label})` : ''} — ${total} record${total === 1 ? '' : 's'} · ${where}.`;
	return msg(`${head}${lines.length ? '\n' + lines.join('\n') : ''}`, {
		table: total ? { module: 'all', label: 'All SHE Records', rows: [], byModule: rows } : null
	});
}

function navigateAnswer(item, lang) {
	return msg(`${lang === 'ms' ? 'Membuka' : 'Opening'} ${item.label}…`, {
		navigate: item.href,
		actions: [navAction(item.href, `${words(lang).open} ${item.label}`)]
	});
}

function hazardReply(h, lang, sims) {
	const L = lang === 'ms';
	return (
		`${L ? 'Bahaya' : 'Hazard'}: ${h.title}\n${L ? 'Aktiviti' : 'Activity'}: ${h.activity}\n` +
		`${L ? 'Akibat berpotensi' : 'Potential consequence'}: ${h.consequence}\n` +
		`${L ? 'Kawalan dicadangkan' : 'Suggested controls'}:\n${h.controls.map((c, i) => `  ${i + 1}. ${c}`).join('\n')}` +
		(sims.length ? `\n${L ? 'Rekod serupa' : 'Similar record'}: ${sims[0].h.title} (${sims[0].h.status})` : '')
	);
}

async function hazardAnswer(text, lang, { incident = false, stopWork = false } = {}) {
	await loadModule('haz');
	const sims = similarHazards(text, 3);
	const h = await analyseHazard(text, 'hazard', sims.map((s) => s.h));
	const w = words(lang);
	const actions = [
		{ kind: 'save-hazard', label: w.saveHazard, hazard: h, text },
		{ kind: 'save-suggestion', label: w.saveSuggestion, hazard: h, text }
	];
	if (incident) {
		actions.unshift({
			kind: 'prefill',
			target: 'inc',
			href: '/she/incident',
			label: w.fillIncident,
			fields: {
				date: mytToday(),
				desc: text,
				itype: /near miss|hampir/i.test(text) ? 'Near Miss' : 'Injury / Accident',
				rootcause: '',
				corrective: h.controls.join('; ')
			}
		});
	}
	if (stopWork) {
		actions.unshift({
			kind: 'prefill',
			target: 'swo',
			href: '/she/swo',
			label: w.fillSwo,
			fields: { date: mytToday(), status: 'Open', hazard: text, offence: h.title, action: h.controls.join('; ') }
		});
	}
	actions.push({ kind: 'dismiss', label: w.noThanks });
	const ask = lang === 'ms' ? '\n\nSimpan untuk semakan SHE?' : '\n\nSave it for SHE review?';
	return msg(hazardReply(h, lang, sims) + ask, { actions });
}

function hirarcAnswer(text, lang) {
	const rules = HAZARD_KB.filter((r) => r.k.test(text));
	const list = rules.length ? rules : HAZARD_KB.slice(0, 3);
	const l = lang === 'ms' ? 1 : 0;
	const lines = list.map((r, i) => {
		const sev = /height|confined|lift/i.test(r.a) ? 5 : 3;
		const like = 3;
		return `${i + 1}. ${r.a} — ${r.h[l]} → ${r.q[l]}\n   Risk: L${like} × S${sev} = ${like * sev} (${like * sev >= 15 ? 'High' : 'Medium'})\n   Recommended controls: ${r.s.map((x) => x[l]).join('; ')}`;
	});
	const head = lang === 'ms' ? 'Draf HIRARC (sila semak di tapak):' : 'HIRARC draft (review on site before use):';
	return msg(`${head}\n${lines.join('\n')}`, { actions: [navAction('/tools/hazards', 'Open Hazard Database')] });
}

function checklistAnswer(text, lang) {
	const names = Object.keys(PDF_CHECKLISTS).concat(Object.keys(CL));
	const t = text.toLowerCase();
	const name =
		names.find((n) => t.includes(n.toLowerCase())) ||
		names.find((n) => n.toLowerCase().split(/[\s/()-]+/).some((w) => w.length > 4 && t.includes(w) && !/checklist|inspection|daily|monthly/.test(w)));
	if (!name) {
		return msg(
			(lang === 'ms' ? 'Senarai semak yang tersedia:\n' : 'Available inspection checklists:\n') + names.map((n) => `• ${n}`).join('\n'),
			{ actions: [navAction('/she/inspection', 'Open SHE Inspection')] }
		);
	}
	const items = PDF_CHECKLISTS[name] ?? CL[name];
	return msg(`${name}:\n${items.map((x, i) => `${i + 1}. ${x}`).join('\n')}`, {
		actions: [navAction('/she/inspection', 'Open SHE Inspection')]
	});
}

function ltifrAnswer(lang) {
	const inc = get(records).inc ?? [];
	const mh = get(records).mh ?? [];
	const hours = mh.reduce((s, r) => s + r.total, 0);
	const lti = inc.filter((r) => r.cls === 'LTI').length;
	const rate = hours ? ((lti * 1e6) / hours).toFixed(2) : '0.00';
	return msg(
		(lang === 'ms'
			? 'LTIFR = (Bilangan LTI × 1,000,000) ÷ Jumlah jam bekerja.'
			: 'LTIFR = (Number of lost time injuries × 1,000,000) ÷ Total hours worked.') +
			(mh.length || inc.length ? `\nCurrent data: ${lti} LTI, ${hours.toLocaleString('en-MY')} manhours → LTIFR ${rate}.` : ''),
		{ actions: [navAction('/she/incident', 'Open Incident Report')] }
	);
}

async function aiAnswer(text, history, lang) {
	const profile = get(sheProfile);
	const settings = get(appSettings);
	const context = {
		user: profile ? { name: profile.name, role: profile.role } : null,
		site: get(selectedSite),
		area: get(selectedArea),
		today: mytToday(),
		pages: NAV_FLAT.map((n) => ({ label: n.label, href: n.href })),
		deadlines: DEADLINE_FORMS.map((f) => `${f.label}: ${describeDeadline(settings.hse_deadlines?.[f.key])}`),
		incidentTypes: INCIDENT_TYPES
	};
	const out = await callAi({ mode: 'chat', text, lang, context, history: history.slice(-8) });
	const reply = String(out?.reply ?? '').trim();
	if (!reply) throw new Error('empty');
	const page = out?.href ? NAV_FLAT.find((n) => n.href === out.href) : null;
	return msg(reply, { actions: page ? [navAction(page.href, `${words(lang).open} ${page.label}`)] : [] });
}

export async function respond(input, history = [], langSetting = 'auto') {
	const text = String(input ?? '').trim();
	const lang = langSetting === 'auto' ? detectLanguage(text) : langSetting;
	const w = words(lang);
	if (!text) return msg(w.notUnderstood);

	if (RE.hello.test(text) && text.length < 40) {
		return msg(w.hello, { chips: QUICK_PROMPTS });
	}

	for (const f of FAQ) {
		if (f.re.test(text)) {
			return msg(lang === 'ms' ? f.ms : f.en, { actions: f.href && isListed(f.href) ? [navAction(f.href, w.open)] : [] });
		}
	}

	if (RE.dueToday.test(text)) return dueTodayAnswer(lang);

	const module = detectModule(text);

	if (RE.deadline.test(text)) return deadlineAnswer(module, lang);
	if (RE.ltifr.test(text)) return ltifrAnswer(lang);
	if (RE.hirarc.test(text)) return hirarcAnswer(text, lang);
	if (RE.checklist.test(text)) return checklistAnswer(text, lang);

	if (RE.go.test(text) && !RE.data.test(text.replace(/\b(open|show)\b/gi, ''))) {
		const page = detectPage(text);
		if (page) return navigateAnswer(page, lang);
	}

	const narrative = RE.report.test(text) || text.split(/\s+/).length >= 6;
	if (RE.stopWork.test(text) && narrative) return hazardAnswer(text, lang, { stopWork: true });
	if (RE.incident.test(text) && narrative && !RE.data.test(text)) return hazardAnswer(text, lang, { incident: true });
	if ((RE.hazard.test(text) || HAZARD_KB.some((r) => r.k.test(text))) && (narrative || RE.hazard.test(text)) && !RE.data.test(text)) {
		return hazardAnswer(text, lang);
	}

	if (/\b(all ((she|hse) )?records|semua rekod)\b/i.test(text)) return allRecordsAnswer(text, lang);
	if (module && RE.data.test(text)) return dataAnswer(text, module, lang);

	const page = detectPage(text);
	if (page && text.split(/\s+/).length <= 4) return navigateAnswer(page, lang);

	if (aiEnabled()) {
		try {
			return await aiAnswer(text, history, lang);
		} catch {
			// fall through to the default answer
		}
	}
	return msg(w.notUnderstood, { chips: QUICK_PROMPTS.slice(0, 4) });
}