import { getSupabase } from '$lib/supabase';
import { MODULES, friendlyError, manhoursOf } from '$lib/she/data';
import { scopeRecords } from '$lib/she/access';
import { fromNoiseRow, requirement, screeningResult, NOISE_QUESTIONS } from '$lib/she/noise';
import { PTW_DOC_LABELS, permitStatus } from '$lib/she/ptw';
import { formatDMY, formatDMYTime } from '$lib/she/dates';
import { hoursText, workedHours } from '$lib/she/working-time';
import { titleCase } from '$lib/title-case';

export const RECORD_TYPES = [
	{ key: 'tbm', label: 'Toolbox Meeting', code: 'TBM', extra: 'project_no, tbm_form_path, ptw_form_path, other_doc_path, submit_location' },
	{ key: 'mh', label: 'Manhours & Manpower', code: 'MH' },
	{ key: 'ptw', label: 'Permit To Work (PTW)', code: 'PTW' },
	{ key: 'ppe', label: 'Weekly PPE Checklist', code: 'PPE', extra: 'project_no, submit_location' },
	{ key: 'hk', label: 'Housekeeping Inspection', code: 'HKP', extra: 'project_no, submit_location' },
	{ key: 'insp', label: 'SHE Inspection', code: 'INSP' },
	{ key: 'trn', label: 'SHE Training', code: 'TRN' },
	{ key: 'sheaudit', label: 'SHE Audit', code: 'AUDIT' },
	{ key: 'noise', label: 'Noise Risk Assessment', code: 'NRA' }
];

const PAGE = 1000;

function source(type) {
	if (type.key === 'noise') {
		return {
			table: 'hse_noise_assessments',
			select: '*',
			fromRow: (r) => ({ ...fromNoiseRow(r), by: r.created_by_name ?? r.supervisor_name ?? '', area: '' })
		};
	}
	const mod = MODULES[type.key];
	const select = type.extra && mod.select !== '*' ? `${mod.select}, ${type.extra}` : mod.select;
	return { table: mod.table, select, fromRow: mod.fromRow };
}

export async function fetchRecords(type) {
	const supabase = getSupabase();
	if (!supabase) return [];
	const { table, select, fromRow } = source(type);
	const rows = [];
	for (let from = 0; ; from += PAGE) {
		const { data, error } = await supabase
			.from(table)
			.select(select)
			.order('created_at', { ascending: false })
			.order('id', { ascending: true })
			.range(from, from + PAGE - 1);
		if (error) throw new Error(friendlyError(error));
		rows.push(...(data ?? []));
		if (!data || data.length < PAGE) break;
	}
	return rows.map((row) => ({ ...fromRow(row), _raw: row }));
}

export function visibleTo(key, list, profile, projectNames) {
	if (key !== 'ptw') return scopeRecords(key, list, profile);
	const live = list.filter((r) => !r.deletedAt);
	return profile?.isManager ? live : live.filter((r) => projectNames.has(r.site));
}

export function projectNoOf(r, codes) {
	return r._raw.project_no || r._raw.project_code || codes.get(r.site) || '';
}

export function mapsUrl(value) {
	const m = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(String(value ?? ''));
	return m ? `https://www.google.com/maps?q=${m[1]},${m[2]}` : '';
}

const blank = (v) => v === null || v === undefined || v === '' || v === '-';
const pick = (pairs) => pairs.filter(([, v]) => !blank(v));
const yesNo = (v) => (v ? 'Yes' : 'No');
const times = (count, hours) => `${count} × ${hours} h`;
const percent = (v) => (v === null || v === undefined ? '' : `${v}%`);
const label = (key) => titleCase(String(key).replace(/_/g, ' '));

const table = (title, head, rows) => ({ title, head, rows });
const files = (title, items, bucket, name) => ({
	title,
	items: (items ?? [])
		.map((item) => (typeof item === 'string' ? { bucket, path: item } : item))
		.filter((item) => item?.path)
		.map((item, i, all) => ({ bucket: item.bucket ?? bucket, path: item.path, label: all.length > 1 ? `${name} ${i + 1}` : name }))
});
const sign = (title, src, note = '') => ({ title, src, note });

function attendanceTable(attendance) {
	const rows = Object.entries(attendance ?? {})
		.filter(([, count]) => Number(count) > 0)
		.map(([role, count]) => [label(role), count]);
	return table('Attendance', ['Role', 'No.'], rows);
}

function workingBreak(r) {
	return r.breakHours === null || r.breakHours === undefined ? '' : hoursText(r.breakHours);
}

const DESCRIBE = {
	tbm: {
		summary: (r) => [['Meeting Date', formatDMY(r.date)], ['Topic', r.topic], ['Conducted By', r.supervisor]],
		fields: (r) => [
			['Meeting Date', formatDMY(r.date)],
			['Meeting Time', r.time],
			['Area', r.area],
			['Location', r.location],
			['Topic', r.topic],
			['Conducted By', r.supervisor],
			['Attendees', r.attendees || ''],
			['Remarks', r.formRemarks]
		],
		tables: (r) => [attendanceTable(r._raw.attendance)],
		files: (r) => [
			files('Photos of Toolbox Meeting', r.photos, 'tbm_uploads', 'Photo'),
			files('Photos of TBM in Session', r.sessionPhotos, 'tbm_uploads', 'TBM in Session'),
			files('Filled TBM Form', r.tbmForms, 'tbm_uploads', 'TBM Form'),
			files('Filled PTW Form', r.ptwForms, 'tbm_uploads', 'PTW Form'),
			files('Other Document', [r._raw.other_doc_path], 'tbm_uploads', 'Document')
		]
	},

	mh: {
		summary: (r) => [['Work Date', formatDMY(r.date)], ['Manpower', r.heads], ['Total Manhours', r.total]],
		fields: (r) => [
			['Work Date', formatDMY(r.date)],
			['Area', r.area],
			['Staff', times(r.staff, r.staffH)],
			['Direct Workers', times(r.direct, r.directH)],
			['Subcontractors', times(r.sub, r.subH)],
			['Manpower', r.heads],
			['Total Manhours', r.total],
			['Last Updated', r.updatedAt ? formatDMYTime(r.updatedAt) : ''],
			['Remarks', r.formRemarks]
		],
		tables: (r) => [
			table(
				'Manpower Breakdown',
				['Designation', 'Manpower', 'Manhours', 'Remarks'],
				(r.breakdown ?? [])
					.filter((x) => Number(x.heads) > 0 || manhoursOf(x) > 0)
					.map((x) => [x.designation, x.heads, manhoursOf(x), x.remarks || '-'])
			)
		]
	},

	ptw: {
		summary: (r) => [['Permit No.', r.no], ['Workflow', [r.type, r.sub].filter((v) => !blank(v)).join(' · ')], ['Issue Date', formatDMY(r.date)], ['Status', permitStatus(r)]],
		fields: (r) => [
			['Permit No.', r.no],
			['Workflow', r.type],
			['Category', r.sub],
			['Issue Date', formatDMY(r.date)],
			['Status', permitStatus(r)],
			['Valid From', r.vfrom ? formatDMYTime(r.vfrom) : ''],
			['Valid Until', r.vto ? formatDMYTime(r.vto) : ''],
			['Area', r.area],
			['Scope of Work', r.scope],
			['Control Measures', r.controlMeasure],
			['Contractor Company', r.contractorName],
			['Contractor Representative', r.supervisorName],
			['Submitted At', r.submittedAt ? formatDMYTime(r.submittedAt) : ''],
			['Project Engineer', r.engineerName],
			['Reviewed At', r.reviewedAt ? formatDMYTime(r.reviewedAt) : ''],
			['Review Reason', r.reviewReason],
			['Verified By', r.verifiedBy],
			['Verified At', r.verifiedAt ? formatDMYTime(r.verifiedAt) : ''],
			['Verification Reason', r.verificationReason],
			['Closed By', r.closedBy],
			['Closed At', r.closedAt ? formatDMYTime(r.closedAt) : ''],
			['Closure Reason', r.closureReason],
			['Lifting Load (Tonnes)', r.liftingTonnes],
			['Calibration Validity', r.calibrationValidity],
			['Remarks', r.formRemarks]
		],
		tables: (r) => [table('AESP Workers', ['Name', 'Added By'], (r.aespWorkers ?? []).map((w) => [w.name, w.addedBy || '-']))],
		files: (r) => [
			files('Permit Photos', r.photos, 'hse_uploads', 'Photo'),
			...Object.entries(r.documents ?? {}).map(([key, doc]) => files(PTW_DOC_LABELS[key] ?? label(key), [doc?.path], 'hse_uploads', 'Document')),
			files('AESP Worker Certificates', (r.aespWorkers ?? []).map((w) => w.certificate?.path), 'hse_uploads', 'Certificate')
		],
		signatures: (r) => [
			sign('Contractor', r.contractorSignature, r.supervisorName),
			sign('Project Engineer', r.engineerSignature, r.engineerName),
			sign('SSS Verification', r.verificationSignature, r.verifiedBy),
			sign('Closure Request', r.closureRequestSignature, r.closureRequestedBy),
			sign('Closure', r.closureSignature, r.closedBy)
		]
	},

	ppe: {
		summary: (r) => [['Activity Date', formatDMY(r.date)], ['Week Starting', r.week ? formatDMY(r.week) : ''], ['Inspector', r.inspector]],
		fields: (r) => [
			['Activity Date', formatDMY(r.date)],
			['Week Starting', r.week ? formatDMY(r.week) : ''],
			['Submitted on Time', r.weekly ? yesNo(r.onTime) : ''],
			['Area', r.area],
			['Inspector', r.inspector],
			['Worker', r.weekly || r.legacy ? '' : r.worker],
			['Company', r.company],
			['Department', r.weekly || r.legacy ? '' : r.dept],
			['Helmet', r.helmet],
			['Safety Boots', r.boots],
			['Harness', r.harness],
			['Eye & Ear Protection', r.eyeear],
			['PPE Issued', r.issued],
			['Quantity Issued', r.qty],
			['Remarks', r.formRemarks]
		],
		tables: (r) => [attendanceTable(r._raw.attendance)],
		files: (r) => [files(r.weekly ? 'Completed Checklist' : 'Photos of Wearing PPE on Site', r.photos, 'ppe_uploads', 'File')]
	},

	hk: {
		summary: (r) => [['Activity Date', formatDMY(r.date)], ['Condition', r.legacy ? '' : r.status], ['Working Time', r.workingTime]],
		fields: (r) => [
			['Activity Date', formatDMY(r.date)],
			['Area', r.area],
			['Inspector', r.inspector],
			['Condition', r.legacy ? '' : r.status],
			['Working Time', r.workingTime],
			['Total Break Time', workedHours(r.workIn, r.workOut) === null ? '' : workingBreak(r)],
			['Findings / Corrective Actions', r.remarks],
			['UAUC Reported', r.legacy ? r.uaucCount : ''],
			['Good Practices', r.legacy ? r.gpCount : ''],
			['Remarks', r.formRemarks]
		],
		files: (r) => [files('Photos of Housekeeping', r.photos, 'hkp_uploads', 'Photo')]
	},

	insp: {
		summary: (r) => [['Checklist', r.cat], ['Inspection Date', formatDMY(r.date)], ['Equipment', r.equipment], ['Status', r.fit]],
		fields: (r) => [
			['Checklist', r.cat],
			['Category', r.group],
			['Inspection Date', formatDMY(r.date)],
			['Area', r.area],
			['Model / Area / Type', r.unit],
			['Equipment', r.equipment],
			['Inspector', r.inspector],
			['Reviewer', r.reviewer],
			['Status', r.fit],
			['Result', `${r.yes} Yes · ${r.no} No · ${r.na} N/A`],
			['Score', percent(r.score)],
			['Last Updated', r.updatedBy ? `${formatDMYTime(r.updatedAt)} · ${r.updatedBy}` : ''],
			['Remarks', r.formRemarks]
		],
		tables: (r) => [table('Checklist', ['#', 'Item', 'Result', 'Remarks'], (r.answers ?? []).map((a, i) => [i + 1, a.item, a.result || '-', a.remarks || '-']))],
		files: (r) => [files('Inspection Photos', r.photos, 'hse_uploads', 'Photo')],
		signatures: (r) => (r.signoff ?? []).map((s) => sign(s.title, r.signatures?.[s.title], [s.name, s.role, s.date ? formatDMY(s.date) : ''].filter(Boolean).join(' · ')))
	},

	trn: {
		summary: (r) => [['Training Date', formatDMY(r.date)], ['Topic', r.topic], ['Attended / Enrolled', `${r.attendees} / ${r.enrolled}`]],
		fields: (r) => [
			['Training Date', formatDMY(r.date)],
			['Area', r.area],
			['Topic', r.topic],
			['Provider', r.type],
			['Trainer', r.trainer],
			['Enrolled', r.enrolled],
			['Attended', r.attendees],
			['Hours', r.hours],
			['Certificate Expiry', r.expiry ? formatDMY(r.expiry) : ''],
			['Description', r.description],
			['Remarks', r.formRemarks]
		],
		files: (r) => [files('Training Photos', r.trainingPhotos, 'hse_uploads', 'Photo'), files('Attendance', r.attendancePhotos, 'hse_uploads', 'Attendance')]
	},

	sheaudit: {
		summary: (r) => [['Audit Date', formatDMY(r.date)], ['Auditor', r.auditor], ['Score', percent(r.score)]],
		fields: (r) => [
			['Audit Date', formatDMY(r.date)],
			['Project', r.project],
			['Area', r.area],
			['Business Unit', r.business],
			['Auditor', r.auditor],
			['Score', percent(r.score)],
			['Compliance', Object.entries(r.summary ?? {}).map(([k, v]) => `${k}: ${v}`).join(' · ')],
			['Remarks', r.formRemarks]
		],
		tables: (r) => [
			table(
				'Linked Records',
				['Record', 'Value'],
				Object.entries(r.linked ?? {})
					.filter(([, v]) => !blank(v))
					.map(([k, v]) => [label(k.replace(/([a-z0-9])([A-Z])/g, '$1 $2')).replace(/\b(Cidb|Oshc|Jkkp|Sss|Tbm)\b/g, (w) => (w === 'Oshc' ? 'OSH-C' : w.toUpperCase())), v])
			),
			table(
				'Audit Items',
				['Section', 'No.', 'Item', 'Status', 'Supporting Information', 'Action', 'PIC', 'Target Date'],
				(r.items ?? []).map((i) => [
					i.section,
					i.number,
					i.question,
					i.status || '-',
					[i.linkedSupport, i.support].filter(Boolean).join(' · ') || '-',
					i.action || '-',
					i.pic || '-',
					i.target ? formatDMY(i.target) : '-'
				])
			)
		],
		files: (r) => [
			files(
				'Evidence',
				(r.items ?? []).flatMap((i) => i.evidence ?? []),
				'hse_uploads',
				'Evidence'
			)
		]
	},

	noise: {
		summary: (r) => [['Assessment Date', formatDMY(r.date)], ['Activity', r.activity], ['NRA Requirement', requirement(r.answers)], ['Status', r.status]],
		fields: (r) => [
			['Assessment Date', formatDMY(r.date)],
			['Organisation', r.company],
			['DOSH Registration', r.dosh],
			['Activity', r.activity],
			['Location', r.location],
			[r.signerRole === 'SSS' ? 'SSS' : 'Site Supervisor', r.supervisor],
			['Status', r.status],
			['Result', screeningResult(r.answers)],
			['NRA Requirement', requirement(r.answers)],
			['Verified By', r.verifier],
			['Verified At', r.verifiedAt ? formatDMYTime(r.verifiedAt) : ''],
			['Remarks', r.formRemarks]
		],
		tables: (r) => [table('Questionnaire', ['#', 'Question', 'Answer'], NOISE_QUESTIONS.map((q, i) => [i + 1, q, r.answers[i] || '-']))],
		signatures: (r) => [
			sign(r.signerRole === 'SSS' ? 'SSS' : 'Site Supervisor', r.signature, r.supervisor),
			sign('Verifier', r.signerRole === 'SSS' ? '' : r.verifySignature, r.verifier)
		]
	}
};

export function summaryOf(key, r) {
	return DESCRIBE[key].summary(r).map(([name, value]) => [name, blank(value) ? '-' : value]);
}

export function detailsOf(key, r) {
	const d = DESCRIBE[key];
	return {
		fields: pick(d.fields(r)),
		tables: (d.tables?.(r) ?? []).filter((t) => t.rows.length),
		files: (d.files?.(r) ?? []).filter((f) => f.items.length),
		signatures: (d.signatures?.(r) ?? []).filter((s) => s.src)
	};
}

export function toExport(type, r, codes) {
	const row = { _module: type.label, projectNo: projectNoOf(r, codes) };
	for (const [key, value] of Object.entries(r)) {
		if (key === '_raw' || (typeof value === 'string' && value.startsWith('data:'))) continue;
		row[key] = value;
	}
	if (type.key === 'noise') {
		row.requirement = requirement(r.answers);
		r.answers.forEach((answer, i) => (row[`question${i + 1}`] = answer));
	}
	return row;
}