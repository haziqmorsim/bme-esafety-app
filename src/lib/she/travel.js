import { writable, get } from "svelte/store";
import { getSupabase } from "$lib/supabase";
import { sheProfile } from "./context";
import { friendlyError, logAudit, uploadFiles } from "./data";
import { formatDMY, formatDMYTime } from "./dates";
import { mytToday } from "./deadlines";

export const KINDS = { trf: 'TRF', claim: 'Claim', sss: 'SSS Expense' };

export const CLAIM_AMOUNTS = [
    'Site Allowance', 
    'Accommodation', 
    'Toll Fare', 
    'Mileage / Petrol / Diesel', 'Site Purchase', 'Other'
];

export const CLAIM_FORM_AMOUNTS = CLAIM_AMOUNTS.filter((k) => k !== 'Other');

export const SSS_AMOUNTS = [
    'Flight amount',
	'Daily commute amount',
	'Home leave amount',
	'Room rental amount',
	'Printing amount',
	'Safety equipment amount',
	'Other amount'
];

export const PAYERS = [
    'BM GreenTech Bhd',
	'Boilermech Sdn Bhd',
	'BM Green Energy Sdn Bhd',
	'Zenith Index Sdn Bhd',
	'Boilermech Oretech Sdn Bhd',
	'PT Boilermech',
	'Others'
];

export const SITE_ALLOWANCE = {
    'Sabah / Sarawak': 65,
	'Klang Valley (KL & Selangor)': 30,
	'Other States in Peninsular': 50
};

export const STATUSES = ['Pending Admin Review', 'Pending HOD', 'Approved', 'Rejected', 'Returned', 'Processing', 'Completed'];

export const travelRows = writable([]);
export const travelState = writable('idle');
export const travelError = writable('');

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function fromTravelRow(r) {
    return {
        id: r.id,
		ref: r.ref_no ?? '',
		createdAt: r.created_at,
		updatedAt: r.updated_at,
		createdBy: r.created_by,
		kind: r.kind,
		site: r.site ?? '',
		projectCode: r.project_code ?? '',
		requestor: r.requestor_name ?? r.created_by_name ?? '',
		draft: r.draft ?? {},
		legs: r.legs ?? [],
		extra: r.extra ?? [],
		attachments: r.attachments ?? [],
		hotelFiles: r.hotel_files ?? [],
		total: num(r.total),
		status: r.status,
		history: r.history ?? [],
		deletedAt: r.deleted_at,
		deletedBy: r.deleted_by_name ?? '',
		deleteReason: r.delete_reason ?? ''
    };
}

export async function loadTravel({ force = false } = {}) {
    if (!force && get(travelState) === 'ready') return get(travelRows);
    const supabase = getSupabase();
    if (!supabase) return [];
    travelState.set('loading');
    const rows = [];
    try {
        for (let from = 0; ; from += 1000) {
            const { data, error } = await supabase
                .from('hse_travel_requests')
                .select('*')
                .order('created_at', { ascending: false })
                .range(from, from + 9999);
            if (error) throw error;
            rows.push(...(data ?? []));
            if (!data || data.length < 1000) break;
        }
        const list = rows.map(fromTravelRow);
        travelRows.set(list);
        travelState.set('ready');
        travelError.set('');
        return list;
    } catch (error) {
        travelState.set('error');
        travelError.set(friendlyError(error));
        return [];
    }
}

function replace(record) {
    travelRows.update((list) => {
        const i = list.findIndex((x) => x.id === record.id);
        return i < 0 ? [record, ...list] : list.map((x) => (x.id === record.id ? record : x));
    });
}

export function travelRole(profile, status) {
	if (!profile) return 'Employee';
	if (status === 'Pending HOD' && profile.isHod) return 'HOD';
	if (profile.isAdministration) return 'Administration';
	if (profile.isHod) return 'HOD';
	return 'Employee';
}

export function allowedTransitions(profile, r) {
	if (!profile || !r || r.deletedAt) return [];
	if (r.createdBy === profile.id) return r.status === 'Returned' ? [['Resubmit', 'Pending Admin Review']] : [];
	const out = [];
	if (profile.isAdministration && r.status === 'Pending Admin Review') out.push(['Forward to HOD', 'Pending HOD'], ['Return', 'Returned']);
	if (profile.isHod && r.status === 'Pending HOD') out.push(['Approve', 'Approved'], ['Reject', 'Rejected'], ['Return', 'Returned']);
	if (profile.isAdministration && r.status === 'Approved') out.push(['Start Processing', 'Processing']);
	if (profile.isAdministration && r.status === 'Processing') out.push(['Mark Completed', 'Completed']);
	return out;
}

export async function submitTravel(kind, { site, projectCode, draft, legs = [], extra = [], files = [], total = 0 }) {
	const supabase = getSupabase();
	const profile = get(sheProfile);
	if (!supabase || !profile) throw new Error('You are not signed in.');
	const paths = await uploadFiles('travel', files);
	const attachments = paths.map((path, i) => ({ path, name: files[i]?.name ?? `Attachment ${i + 1}`, type: files[i]?.type ?? '' }));
	const time = new Date().toISOString();
	const row = {
		kind,
		site: site || null,
		project_code: projectCode || null,
		requestor_name: profile.name,
		created_by: profile.id,
		created_by_name: profile.name,
		draft,
		legs,
		extra,
		attachments,
		total,
		status: 'Pending Admin Review',
		history: [{ action: 'Submitted', actor: profile.name, role: 'Employee', time }]
	};
	const { data, error } = await supabase.from('hse_travel_requests').insert(row).select('*').single();
	if (error) throw new Error(friendlyError(error));
	const record = fromTravelRow(data);
	replace(record);
	logAudit('Submitted travel request', `travel:${record.id}`, `${record.kind} ${record.ref}`);
	return record;
}

async function patch(r, changes, auditAction) {
	const supabase = getSupabase();
	if (!supabase) throw new Error('You are not signed in.');
	const { data, error } = await supabase.from('hse_travel_requests').update(changes).eq('id', r.id).select('*');
	if (error) throw new Error(/not allowed|own request/i.test(error.message) ? error.message : friendlyError(error));
	if (!data?.length) throw new Error('The record was not changed. You may not have permission to change it.');
	const record = fromTravelRow(data[0]);
	replace(record);
	logAudit(auditAction, `travel:${r.id}`, `${r.kind} ${r.ref}`);
	return record;
}

export async function transitionTravel(r, next, note = '') {
	const profile = get(sheProfile);
	if (!profile) throw new Error('You are not signed in.');
	if (r.createdBy === profile.id && next !== 'Pending Admin Review') throw new Error('Requestor cannot approve own submission.');
	if (['Rejected', 'Returned'].includes(next) && !note.trim()) throw new Error('Enter a reason.');
	if (!allowedTransitions(profile, r).some(([, s]) => s === next)) throw new Error('This status change is not allowed for your role.');
	const entry = { action: next, actor: profile.name, role: travelRole(profile, r.status), note: note.trim(), time: new Date().toISOString() };
	return patch(r, { status: next, history: [...r.history, entry] }, `Travel ${next}`);
}

export async function amendTravel(r, changes, note) {
	const profile = get(sheProfile);
	if (!profile?.isAdministration) throw new Error('Administration role required.');
	if (!note.trim()) throw new Error('Enter the amendment reason.');
	const entry = { action: 'Admin amended — approval reset', actor: profile.name, role: 'Administration', note: note.trim(), time: new Date().toISOString() };
	return patch(
		r,
		{
			requestor_name: changes.requestor,
			site: changes.site,
			draft: changes.draft,
			legs: changes.legs,
			extra: changes.extra,
			total: changes.total,
			status: 'Pending Admin Review',
			history: [...r.history, entry]
		},
		'Amended travel request'
	);
}

export async function deleteTravel(r, reason) {
	const profile = get(sheProfile);
	if (!profile?.isAdministration) throw new Error('Administration role required.');
	if (!reason.trim()) throw new Error('Enter the deletion reason.');
	const time = new Date().toISOString();
	return patch(
		r,
		{
			deleted_at: time,
			deleted_by_name: profile.name,
			delete_reason: reason.trim(),
			history: [...r.history, { action: 'Deleted', actor: profile.name, role: 'Administration', note: reason.trim(), time }]
		},
		'Deleted travel request'
	);
}

export function claimTotal(draft) {
	return CLAIM_FORM_AMOUNTS.reduce((a, k) => a + num(draft[k]), 0);
}

const localDay = (d) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');

export function yesterdaysClaim(rows, profileId, site) {
	const y = new Date();
	y.setDate(y.getDate() - 1);
	const day = localDay(y);
	return rows
		.filter((r) => !r.deletedAt && r.kind === 'Claim' && r.createdBy === profileId && r.site === site && r.draft?.date === day && !['Rejected', 'Returned'].includes(r.status))
		.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0] ?? null;
}

export function allowanceTaken(rows, profileId, date, exceptId = null) {
	return rows.some(
		(r) =>
			r.id !== exceptId &&
			!r.deletedAt &&
			r.kind === 'Claim' &&
			r.createdBy === profileId &&
			r.draft?.date === date &&
			num(r.draft?.['Site Allowance']) > 0 &&
			!['Rejected', 'Returned'].includes(r.status)
	);
}

export async function addHotelFiles(r, files) {
	const profile = get(sheProfile);
	if (!profile?.isManager) throw new Error('SHE manager or Administration role required.');
	const paths = await uploadFiles('travel', files);
	const added = paths.map((path, i) => ({ path, name: files[i]?.name ?? `Hotel document ${i + 1}`, type: files[i]?.type ?? '' }));
	const time = new Date().toISOString();
	return patch(
		r,
		{
			hotel_files: [...(r.hotelFiles ?? []), ...added],
			history: [...r.history, { action: 'Hotel documents uploaded', actor: profile.name, role: profile.isAdministration ? 'Administration' : 'SHE Manager', time }]
		},
		'Uploaded hotel documents'
	);
}

export function sssTotal(draft) {
	return SSS_AMOUNTS.reduce((a, k) => a + num(draft[k]), 0);
}

const approvedEntry = (r) => [...(r.history ?? [])].reverse().find((x) => x.action === 'Approved') ?? {};

export async function exportTravel(which, records) {
	const mod = await import('exceljs/dist/exceljs.min.js');
	const ExcelJS = mod.default ?? mod;
	const wb = new ExcelJS.Workbook();
	const add = (name, header, rows, widths) => {
		const sheet = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
		sheet.addRow(header);
		rows.forEach((row) => sheet.addRow(row));
		sheet.columns.forEach((c, i) => (c.width = widths?.[i] ?? 18));
		const head = sheet.getRow(1);
		head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
		head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF073B70' } };
	};
	const trf = records.filter((r) => r.kind === 'TRF');
	const claims = records.filter((r) => r.kind === 'Claim');
	const sss = records.filter((r) => r.kind === 'SSS Expense');

	if (['TRF', 'TRF and Claims'].includes(which)) {
		add(
			`TRF ${new Date().getFullYear()}`,
			['TRF #', 'Name', 'Travel', 'Hotel', 'Check-in Date', 'Check-out Date', 'Flight', 'Date In', 'Date Out', 'Amount (RM)', 'Leakages (RM)', 'Project', 'Status', 'Approved By', 'Approval Date', 'Site'],
			trf.map((r) => {
				const d = r.draft ?? {};
				const dates = (r.legs ?? []).map((l) => l['Departure date']).filter(Boolean).sort();
				const ap = approvedEntry(r);
				return [
					r.ref,
					d['Traveller name'] || r.requestor,
					d.vehicle || d.mode || '',
					d.hotel || '',
					formatDMY(d.hotelCheckIn ?? ''),
					formatDMY(d.hotelCheckOut ?? ''),
					(r.legs ?? []).map((l) => l['Flight No.']).filter(Boolean).join(' / '),
					formatDMY(dates[0] ?? ''),
					dates.length > 1 ? formatDMY(dates[dates.length - 1]) : '',
					d.travelAmount === '' || d.travelAmount == null ? '' : num(d.travelAmount),
					d.leakages === '' || d.leakages == null ? '' : num(d.leakages),
					[...new Set((r.legs ?? []).map((l) => l['Project name/no.']).filter(Boolean))].join(' / '),
					r.status,
					ap.actor ?? '',
					ap.time ? formatDMYTime(ap.time) : '',
					r.site
				];
			}),
			[22, 30, 20, 28, 14, 14, 18, 13, 13, 14, 14, 45, 20, 24, 20, 28]
		);
		const LEG = ['From', 'To', 'Departure date', 'Departure time', 'Purpose of travel', 'Project name/no.', 'Preferred Airline', 'Flight No.', 'Baggage (kg)', 'Meal on board'];
		add(
			'TRF Trip Details',
			['TRF #', ...LEG.map((k) => (k === 'Project name/no.' ? 'Project Name/No.' : k))],
			trf.flatMap((r) => (r.legs ?? []).map((l) => [r.ref, ...LEG.map((k) => (k === 'Departure date' ? formatDMY(l[k] ?? '') : l[k] ?? ''))])),
			[22, 22, 22, 14, 12, 32, 36, 18, 14, 12, 14]
		);
	}
	if (['Claims', 'TRF and Claims'].includes(which)) {
		add(
			'Claims',
			['Claim #', 'Name', 'Claim Date', 'Project', 'Travel Location (From-To)', 'Related TRF', 'Site Allowance Category', ...CLAIM_AMOUNTS, 'Site Purchase Description', 'Total (RM)', 'Remarks', 'Status', 'Approved By', 'Approval Date', 'Site'],
			claims.map((r) => {
				const d = r.draft ?? {};
				const ap = approvedEntry(r);
				return [
					r.ref,
					r.requestor,
					formatDMY(d.date ?? ''),
					d.project ?? '',
					d.route ?? '',
					d.trf ?? '',
					d.allowanceCategory ?? '',
					...CLAIM_AMOUNTS.map((k) => num(d[k])),
					d['Site Purchase Description'] ?? '',
					num(r.total),
					d.remark ?? '',
					r.status,
					ap.actor ?? '',
					ap.time ? formatDMYTime(ap.time) : '',
					r.site
				];
			}),
			[22, 28, 13, 30, 30, 18, 26, 14, 14, 12, 18, 14, 12, 36, 12, 30, 20, 24, 20, 28]
		);
	}
	if (which === 'SSS Expenses') {
		add(
			'SSS Expenses',
			['Ref #', 'Employee name', 'Employee number', 'Project ID', 'Project name', ...SSS_AMOUNTS, 'Total (RM)', 'Status', 'Approved By', 'Approval Date', 'Site'],
			sss.map((r) => {
				const d = r.draft ?? {};
				const ap = approvedEntry(r);
				return [
					r.ref,
					d['Employee name'] || r.requestor,
					d['Employee number'] ?? '',
					d['Project ID'] ?? '',
					d['Project name'] ?? '',
					...SSS_AMOUNTS.map((k) => num(d[k])),
					num(r.total),
					r.status,
					ap.actor ?? '',
					ap.time ? formatDMYTime(ap.time) : '',
					r.site
				];
			}),
			[22, 28, 16, 14, 30, 14, 16, 16, 16, 14, 16, 14, 12, 20, 24, 20, 28]
		);
	}
	const buffer = await wb.xlsx.writeBuffer();
	const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
	const a = Object.assign(document.createElement('a'), { href: url, download: `Boilermech-${which.replace(/\s+/g, '-')}-${mytToday()}.xlsx` });
	document.body.appendChild(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 3000);
}