import { get } from 'svelte/store';
import { getSupabase } from '$lib/supabase';
import { friendlyError, logAudit, manhoursOf } from './data';
import { sheProfile, displayName } from './context';
import { INSPECTION_GROUPS, checklistLabel } from './inspection-templates';
import { formatDMY } from './dates';
import { personOf } from './projects';
import { MH_ROLES } from './constants';

const TABLE = 'hse_monthly_reports';
const LABELS = {
	'Project Manager': 'P. MANAGER',
	'Project Engineer': 'P. ENGINEER',
	'Site Safety Supervisor': 'SITE SAFETY SV',
	'Site Supervisor': 'SITE SV',
	'Lifting Supervisor': 'LIFTING SV',
	'Contractor Supervisor': 'CONTRACTOR SV',
	Rigger: 'RIGGER',
	Signalman: 'SIGNALMAN',
	'Crane Operator': 'CRANE OPERATOR',
	Electrician: 'ELECTRICIAN',
	'Skilled Worker': 'SKILL WORKER',
	'General Worker': 'G. WORKER'
};

export const REPORT_MONTHS = ['JAN', 'FEB', 'MAC', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
export const AUTHORITIES = ['DOSH', 'DOE', 'CIDB'];
export const AUTHORITY_FIELDS = [
	['visit', 'No of Visit'],
	['noi', 'No of NOI'],
	['swo', 'No of SWO'],
	['summon', 'Summon (RM)']
];

export const LISTS = {
	hirarc: { title: '8.0 List of HIRARC', fields: [['activity', 'Work Activities'], ['ref', 'HIRARC Ref. No']] },
	plant: {
		title: '9.0 Plant & Machinery with Certificate of Fitness',
		fields: [['machine', 'Description of Machinery'], ['number', 'PMA / PMT No'], ['expiry', 'Expiry Date', 'date']]
	},
	competent: {
		title: '10.0 Competent Person List',
		fields: [['name', 'Name'], ['type', 'Type of Competency'], ['number', 'Competency No']]
	},
	subcon: {
		title: '11.0 List of Sub-Contractor',
		fields: [['company', 'Company Name'], ['scope', 'Job Scope'], ['workers', 'Total Workers', 'number']]
	}
};

const REACTIVE = [
	['fatality', 'Fatality', (r) => /^fatal$/i.test(r.injsev)],
	['permanent', 'Permanent Disabilities'],
	['nonPermanent', 'Non-Permanent Disabilities'],
	['lti', 'Lost Time Injury (LTI)', (r) => r.cls === 'LTI'],
	['dangerous', 'Dangerous Occurrence'],
	['occupational', 'Occupational Disease / Poisoning', (r) => r.itype === 'Occupational Illness'],
	['treated', 'First Aid / Medical Treatment Injuries', (r) => ['First Aid', 'Medical Treatment'].includes(r.cls) && r.itype !== 'Occupational Illness'],
	['nearMiss', 'Near Miss', (r) => r.itype === 'Near Miss'],
	['unsafeAct', 'Unsafe Act'],
	['unsafeCondition', 'Unsafe Condition'],
	['property', 'Property Damage', (r) => r.itype === 'Property Damage'],
	['emergency', 'Emergency Response Incidents']
];

const NON_CONFORMANCE = [
	['ncr', 'No of NCR Issued'],
	['penalty', 'No of Penalty Issued'],
	['swo', 'No of Stop Work Order (SWO) Issued']
];

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const pad = (v) => String(v).padStart(2, '0');
const inMonth = (list, month) => (list ?? []).filter((r) => String(r.date ?? '').startsWith(month));
const beforeMonth = (list, month) => (list ?? []).filter((r) => String(r.date ?? '').startsWith(month.slice(0, 4)) && String(r.date).slice(0, 7) < month);
const byDate = (list) => [...list].sort((a, b) => String(a.date).localeCompare(String(b.date)));

export const blankManual = () => ({
	lost: {},
	reactive: {},
	nc: {},
	authority: {},
	meetings: {},
	hirarc: [{}],
	plant: [{}],
	competent: [{}],
	subcon: [{}]
});

export const filledRows = (rows) => (rows ?? []).filter((row) => Object.values(row ?? {}).some((v) => String(v ?? '').trim()));

export function ownRecords(all, ownerId, site) {
	return Object.fromEntries(
		Object.entries(all).map(([key, list]) => [key, (list ?? []).filter((r) => ownerId && r.createdBy === ownerId && (!site || r.site === site))])
	);
}

const sameName = (a, b) => Boolean(String(a ?? '').trim()) && String(a).trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

export function projectOfSss(projects, name, day = new Date().toISOString().slice(0, 10)) {
	const mine = projects.filter((p) => sameName(personOf(p, 'site_safety_supervisor').name, name));
	const current = (p) => {
		const person = personOf(p, 'site_safety_supervisor');
		return p.status !== 'Completed' && (!person.start || person.start <= day) && (!person.end || person.end >= day);
	};
	return mine.find(current) ?? mine.find((p) => p.status !== 'Completed') ?? mine[0] ?? null;
}

export function previousReport(reports, ownerId, month) {
	return (
		reports
			.filter((r) => r.owner === ownerId && r.month < month && r.month.slice(0, 4) === month.slice(0, 4))
			.sort((a, b) => b.month.localeCompare(a.month))[0] ?? null
	);
}

const blank = (v) => v === undefined || v === null || String(v).trim() === '';

function pairOf(manual, previous, section, key) {
	const mine = section === 'meetings' ? manual.meetings : manual[section]?.[key];
	const old = section === 'meetings' ? previous?.manual.meetings : previous?.manual[section]?.[key];
	const carried = old && !(blank(old.cum) && blank(old.mon)) ? String(num(old.cum) + num(old.mon)) : '';
	const cum = mine?.cum === undefined ? carried : mine.cum;
	const mon = mine?.mon ?? '';
	return { cum, mon, total: blank(cum) && blank(mon) ? '' : num(cum) + num(mon) };
}

export function resolveManual(manual, previous) {
	const out = JSON.parse(JSON.stringify({ ...blankManual(), ...manual }));
	for (const [key, , test] of REACTIVE) if (!test) out.reactive[key] = pick(pairOf(manual, previous, 'reactive', key));
	for (const [key] of NON_CONFORMANCE) out.nc[key] = pick(pairOf(manual, previous, 'nc', key));
	out.meetings = pick(pairOf(manual, previous, 'meetings'));
	out.lost = { ...(previous?.manual.lost ?? {}), ...out.lost };
	for (const key of Object.keys(LISTS)) out[key] = filledRows(out[key]);
	return out;
}
const pick = ({ cum, mon }) => ({ cum: String(cum ?? ''), mon: String(mon ?? '') });

export function buildReport({ records, month, manual, previous = null }) {
	const year = month.slice(0, 4);
	const monthNo = Number(month.slice(5));
	const dayCount = new Date(Date.UTC(Number(year), monthNo, 0)).getUTCDate();
	const days = Array.from({ length: dayCount }, (_, i) => i + 1);

	const mhMonth = inMonth(records.mh, month);
	const known = new Map(MH_ROLES.map((role) => [role.toLowerCase(), role]));
	const heads = new Map(MH_ROLES.map((role) => [role, {}]));
	const total = {};
	for (const entry of mhMonth) {
		const day = Number(String(entry.date).slice(8, 10));
		total[day] = (total[day] ?? 0) + num(entry.heads);
		for (const row of entry.breakdown ?? []) {
			const name = String(row.designation ?? '').trim();
			if (!name || !num(row.heads)) continue;
			const role = known.get(name.toLowerCase()) ?? name;
			if (!heads.has(role)) {
				known.set(name.toLowerCase(), name);
				heads.set(role, {});
			}
			const cells = heads.get(role);
			cells[day] = (cells[day] ?? 0) + num(row.heads);
		}
	}
	const manpower = {
		days,
		rows: [...heads].map(([role, cells]) => ({ label: LABELS[role] ?? role.toUpperCase(), extra: !LABELS[role], values: days.map((d) => cells[d] ?? '') })),
		total: days.map((d) => total[d] ?? '')
	};

	const lostOf = (mm, ltis) => (ltis ? (manual.lost?.[mm] ?? previous?.manual.lost?.[mm] ?? '') : 0);
	const columns = REPORT_MONTHS.map((_, i) => {
		if (i + 1 > monthNo) return null;
		const mm = pad(i + 1);
		const inc = inMonth(records.inc, `${year}-${mm}`);
		const fatal = inc.filter((r) => /^fatal$/i.test(r.injsev)).length;
		const ltis = inc.filter((r) => r.cls === 'LTI').length;
		return { mm, fatal, lti: ltis - fatal, asks: ltis > 0, lost: lostOf(mm, ltis), hours: inMonth(records.mh, `${year}-${mm}`).reduce((a, r) => a + num(r.total), 0) };
	});
	const past = columns.filter(Boolean);
	const add = (key) => past.reduce((a, c) => a + num(c[key]), 0);
	const all = { fatal: add('fatal'), lti: add('lti'), lost: past.some((c) => blank(c.lost)) ? '' : add('lost'), hours: add('hours') };
	const rate = (value, hours) => (hours && !blank(value) ? ((num(value) * 1e6) / hours).toFixed(2) : '');
	const line = (label, value, key) => ({ label, key, values: columns.map((c) => (c ? value(c) : '')), total: value(all) });
	const lti = {
		asks: columns.map((c) => (c?.asks ? c.mm : '')),
		rows: [
			line('LTI (FATAL)', (c) => c.fatal),
			line('LTI (NON-FATAL)', (c) => c.lti),
			line('SHIFT LOST', (c) => c.lost, 'lost'),
			line('MANHOURS', (c) => c.hours),
			line('LTIFR', (c) => rate(c.fatal + c.lti, c.hours)),
			line('SEVERITY RATE', (c) => rate(c.lost, c.hours))
		]
	};

	const linked = (list, test = () => true) => {
		const cum = beforeMonth(list, month).filter(test).length;
		const mon = inMonth(list, month).filter(test).length;
		return { cum, mon, total: cum + mon };
	};
	const reactive = REACTIVE.map(([key, label, test]) =>
		test ? { key, label, linked: true, ...linked(records.inc, test) } : { key, label, linked: false, ...pairOf(manual, previous, 'reactive', key) }
	);
	const nc = NON_CONFORMANCE.map(([key, label]) => ({ key, label, ...pairOf(manual, previous, 'nc', key) }));

	const forms = [];
	const seen = new Set();
	for (const r of records.insp ?? []) {
		const id = r.groupId || r.id;
		if (seen.has(id)) continue;
		seen.add(id);
		forms.push(r);
	}
	const tools = INSPECTION_GROUPS['Tools and Equipment'];
	const programmes = {
		training: [
			{ label: 'Safety Induction', ...linked(records.trn, (r) => /induction/i.test(r.topic)) },
			{ label: 'PPE Inspection', ...linked(records.ppe) },
			{ label: 'Toolbox Meeting', ...linked(records.tbm) }
		],
		inspection: { label: 'Electrical Tools Equipment', ...linked(forms, (r) => tools.includes(r.cat)) },
		meetings: { label: 'SHE & Progress Meetings', ...pairOf(manual, previous, 'meetings') }
	};

	return {
		month,
		year,
		monthName: new Date(Date.UTC(Number(year), monthNo - 1, 1)).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' }),
		manpower,
		lti,
		reactive,
		nc,
		authority: AUTHORITIES.map((name) => ({ name, values: AUTHORITY_FIELDS.map(([key]) => manual.authority?.[name]?.[key] ?? '') })),
		programmes,
		training: byDate(inMonth(records.trn, month)).map((r) => ({ topic: r.topic, date: formatDMY(r.date), attendees: r.attendees })),
		lists: Object.fromEntries(Object.keys(LISTS).map((key) => [key, filledRows(manual[key])])),
		tbm: byDate(inMonth(records.tbm, month)).map((r) => ({
			title: `${formatDMY(r.date)} — ${r.topic || 'Toolbox Meeting'}`,
			photos: [...(r.sessionPhotos ?? []), ...(r.photos ?? [])].slice(0, 3)
		})),
		inspections: byDate(inMonth(forms, month)).map((r) => ({ title: `${formatDMY(r.date)} — ${checklistLabel(r.cat)}`, photos: (r.photos ?? []).slice(0, 3) })),
		observations: byDate(inMonth(records.uauc, month)).map((r) => ({
			location: r.area || r.site,
			finding: r.description ?? '',
			hazard: r.details ?? '',
			activity: r.category ?? '',
			action: r.rectification ?? '',
			photos: [...(r.observationPhotos ?? []).slice(0, 2), ...(r.rectificationPhotos ?? []).slice(0, 2)]
		}))
	};
}

function fromRow(r) {
	return {
		id: r.id,
		owner: r.created_by,
		ownerName: r.created_by_name ?? r.prepared_name ?? '',
		month: r.report_month,
		projectCode: r.project_code ?? '',
		projectName: r.project_name ?? '',
		jkkp12: r.jkkp12 ?? '',
		name: r.prepared_name ?? '',
		designation: r.prepared_designation ?? '',
		date: r.prepared_date ?? '',
		manual: { ...blankManual(), ...(r.details ?? {}) },
		updatedAt: r.updated_at ?? r.created_at
	};
}

function reportError(error) {
	if (/hse_monthly_reports/i.test(error?.message ?? '') && /does not exist|schema cache|could not find/i.test(error.message)) {
		return new Error('The monthly report is not set up yet. Run monthly_report_migration.sql in the Supabase SQL Editor.');
	}
	return new Error(friendlyError(error));
}

export async function loadMonthlyReports() {
	const { data, error } = await getSupabase().from(TABLE).select('*').order('report_month', { ascending: false });
	if (error) throw reportError(error);
	return (data ?? []).map(fromRow);
}

export async function saveMonthlyReport({ month, project, designation, date, manual }) {
	const profile = get(sheProfile);
	const row = {
		created_by: profile.id,
		created_by_name: profile.name,
		report_month: month,
		project_code: project.code,
		project_name: project.name,
		jkkp12: project.jkkp12 || null,
		prepared_name: profile.name,
		prepared_designation: designation,
		prepared_date: date,
		details: manual,
		updated_at: new Date().toISOString()
	};
	const { data, error } = await getSupabase().from(TABLE).upsert(row, { onConflict: 'created_by,report_month' }).select('*').single();
	if (error) throw reportError(error);
	const saved = fromRow(data);
	logAudit('Submitted monthly report', `monthly-report:${saved.id}`, `${month} · ${project.name}`);
	return saved;
}

export async function loadSupervisors(projects, reports) {
	const { data } = await getSupabase().from('profiles').select('id, full_name, nickname, email, position').order('full_name');
	const people = (data ?? []).map((p) => ({ id: p.id, name: displayName(p, p.email), position: p.position ?? '' }));
	const names = new Map();
	for (const p of projects) {
		const name = personOf(p, 'site_safety_supervisor').name?.trim();
		if (name) names.set(name.toLowerCase(), name);
	}
	const list = people.filter(
		(p) => names.has(p.name.trim().toLowerCase()) || /safety supervisor|\bsss\b/i.test(p.position) || reports.some((r) => r.owner === p.id)
	);
	for (const [key, name] of names) if (!list.some((p) => p.name.trim().toLowerCase() === key)) list.push({ id: '', name, position: '' });
	return list
		.map((p) => ({ ...p, key: p.id || `name:${p.name}`, project: projectOfSss(projects, p.name) }))
		.sort((a, b) => a.name.localeCompare(b.name));
}