import { derived, get, writable } from 'svelte/store';
import { getSupabase } from '$lib/supabase';
import { sheProfile, ALL_SITES, ALL_AREAS } from '$lib/she/context';
import { fromStored } from '$lib/she/stored-values';
import { classifyIncident } from '$lib/she/constants';
import { PHOTO_CHECK_MODULES, requestPhotoCheck } from '$lib/she/photo-check';
import { hasDocuments, requestPtwCheck } from '$lib/she/ptw-check';
import { scopeRecords } from '$lib/she/access';
import { recheckSubmissions } from '$lib/she/overdue';
import { formatWorkingTime, shortTime } from '$lib/she/working-time';

const PAGE = 1000;

const num = (v) => {
	const n = Number(v);
	return Number.isFinite(n) ? n : 0;
};
const sumValues = (obj) => Object.values(obj ?? {}).reduce((s, v) => s + num(v), 0);

export function mytDate(ts) {
	if (!ts) return '';
	const d = new Date(new Date(ts).getTime() + 8 * 3600 * 1000);
	return d.toISOString().slice(0, 10);
}

const photo = (bucket, path) => (path ? [{ bucket, path }] : []);
const photos = (bucket, paths) => (paths ?? []).filter(Boolean).map((path) => ({ bucket, path }));
const attachments = (bucket, paths, single) => (paths?.length ? photos(bucket, paths) : photo(bucket, single));
export const isPdfPath = (path) => /\.pdf$/i.test(String(path ?? ''));

function base(r) {
	return {
		id: r.id,
		createdAt: r.created_at,
		createdBy: r.created_by ?? null,
		by: r.created_by_name ?? '',
		site: r.site || r.project_name || 'Unspecified',
		area: r.area || r.location || '',
		formRemarks: r.form_remarks ?? ''
	};
}

const remarksOf = (v) => (String(v.formRemarks ?? '').trim() ? { form_remarks: String(v.formRemarks).trim() } : {});

export function remarksPatch(next, previous = '') {
	const text = String(next ?? '').trim();
	return text || previous ? { form_remarks: text || null } : {};
}

export function manhoursOf(x) {
	return x?.manhours === undefined || x?.manhours === null ? num(x?.heads) * num(x?.hours) : num(x.manhours);
}

export const MODULES = {
	tbm: {
		table: 'tbm_submissions',
		label: 'Toolbox Meeting',
		dateKey: 'date',
		upload: { bucket: 'tbm_uploads', folder: 'tbm_session' },
		select: '*',
		fromRow: (r) => ({
			...base(r),
			area: r.area || '',
			date: r.meeting_date || mytDate(r.created_at),
			time: (r.meeting_time ?? '').slice(0, 5),
			topic:
				r.topic ||
				[...(r.meeting_topics ?? []), r.other_topic].filter(Boolean).join(', ') ||
				'-',
			location: r.location ?? '',
			supervisor: r.conducted_by ?? '',
			attendees: r.attendees ?? sumValues(r.attendance),
			photos: attachments('tbm_uploads', r.attachment_paths, r.tbm_photo_path),
			tbmForms: attachments('tbm_uploads', r.tbm_form_paths, r.tbm_form_path),
			sessionPhotos: attachments('tbm_uploads', r.tbm_session_paths, null),
			ptwForms: attachments('tbm_uploads', r.ptw_form_paths, r.ptw_form_path),
			legacy: r.entry_source !== 'hse'
		}),
		toRow: (v) => ({
			site: v.site,
			area: v.area || null,
			project_name: v.site,
			location: v.location || null,
			meeting_date: v.date,
			meeting_time: v.time || null,
			topic: [...v.topics, v.otherTopic].filter(Boolean).join(', '),
			meeting_topics: v.otherTopic ? [...v.topics, 'Other'] : v.topics,
			other_topic: v.otherTopic || null,
			conducted_by: v.supervisor,
			tbm_form_path: v.tbmFormPaths?.[0] ?? null,
			...((v.tbmFormPaths?.length ?? 0) > 1 ? { tbm_form_paths: v.tbmFormPaths } : {}),
			...(v.sessionPaths?.length ? { tbm_session_paths: v.sessionPaths } : {}),
			ptw_form_path: v.ptwFormPaths?.[0] ?? null,
			...((v.ptwFormPaths?.length ?? 0) > 1 ? { ptw_form_paths: v.ptwFormPaths } : {}),
			tbm_photo_path: v.photoPaths?.[0] ?? null,
			attachment_paths: v.photoPaths ?? [],
			acknowledged: true,
			entry_source: 'hse'
		})
	},

	mh: {
		table: 'hse_manhours',
		label: 'Manhours & Manpower',
		dateKey: 'date',
		select: '*',
		fromRow: (r) => {
			const detailed = Array.isArray(r.breakdown) && r.breakdown.length > 0;
			return {
				...base(r),
				date: r.work_date,
				staff: num(r.staff),
				staffH: num(r.staff_hours),
				direct: num(r.direct),
				directH: num(r.direct_hours),
				sub: num(r.subcon),
				subH: num(r.subcon_hours),
				breakdown: detailed ? r.breakdown : null,
				heads: detailed ? num(r.breakdown_heads) : num(r.staff) + num(r.direct) + num(r.subcon),
				total: detailed ? num(r.breakdown_manhours) : num(r.total_manhours),
				updatedAt: r.updated_at
			};
		},
		toRow: (v) => {
			const rows = Array.isArray(v.breakdown) ? v.breakdown : null;
			return {
				site: v.site,
				area: v.area || null,
				work_date: v.date,
				staff: num(v.staff),
				staff_hours: num(v.staffH),
				direct: num(v.direct),
				direct_hours: num(v.directH),
				subcon: num(v.sub),
				subcon_hours: num(v.subH),
				breakdown: rows,
				breakdown_heads: rows ? rows.reduce((a, x) => a + num(x.heads), 0) : null,
				breakdown_manhours: rows ? rows.reduce((a, x) => a + manhoursOf(x), 0) : null,
				updated_at: new Date().toISOString()
			};
		}
	},

	ptw: {
		table: 'hse_permits',
		label: 'Permit To Work',
		dateKey: 'date',
		select: '*',
		fromRow: (r) => ({
			...base(r),
			no: r.permit_no ?? '',
			type: r.workflow,
			sub: r.category || '-',
			scope: r.scope ?? '',
			originalScope: r.original_scope ?? '',
			controlMeasure: r.control_measures ?? '',
			date: r.issue_date,
			status: r.status,
			vfrom: r.valid_from,
			vto: r.valid_to,
			photos: photos('hse_uploads', r.photo_paths),
			contractorName: r.contractor_company ?? '',
			supervisorName: r.contractor_rep ?? '',
			contractorSignature: r.contractor_signature ?? '',
			submittedAt: r.submitted_at,
			engineerName: r.engineer_name ?? '',
			engineerSignature: r.engineer_signature ?? '',
			reviewedAt: r.reviewed_at,
			reviewReason: r.review_reason ?? '',
			liftingTonnes: r.lifting_tonnes,
			calibrationValidity: r.calibration_validity ?? '',
			documents: r.documents ?? {},
			aespWorkers: r.aesp_workers ?? [],
			approvalHistory: r.approval_history ?? [],
			closureReason: r.closure_reason ?? '',
			expiredAt: r.expired_at,
			clientEvidence: Boolean(r.client_evidence) || (r.workflow === 'Client' && !r.contractor_signature && (r.photo_paths ?? []).length > 0),
			verifiedBy: r.verified_by_name ?? '',
			verifiedAt: r.verified_at,
			verificationSignature: r.verification_signature ?? '',
			verificationReason: r.verification_reason ?? '',
			closureRequestedAt: r.closure_requested_at,
			closureRequestedBy: r.closure_requested_by ?? '',
			closureRequestSignature: r.closure_request_signature ?? '',
			closedAt: r.closed_at,
			closedBy: r.closed_by ?? '',
			closureSignature: r.closure_signature ?? '',
			originalLifting: r.original_lifting ?? null,
			deletedAt: r.deleted_at,
			deletedBy: r.deleted_by_name ?? '',
			deleteReason: r.delete_reason ?? '',
			updatedAt: r.updated_at
		}),
		toRow: (v) => ({
			site: v.site,
			area: v.area || null,
			permit_no: v.no,
			workflow: v.type,
			category: v.type === 'High Risk' ? v.sub || '-' : '-',
			issue_date: v.date,
			status: v.status,
			valid_from: v.vfrom ? new Date(v.vfrom).toISOString() : null,
			valid_to: v.vto ? new Date(v.vto).toISOString() : null,
			scope: v.scope || null,
			control_measures: v.controlMeasure || null,
			photo_paths: v.photoPaths ?? [],
			contractor_company: v.contractorName || null,
			contractor_rep: v.supervisorName || null,
			contractor_signature: v.contractorSignature || null,
			submitted_at: v.submittedAt || null,
			client_evidence: Boolean(v.clientEvidence),
			lifting_tonnes: v.liftingTonnes === '' || v.liftingTonnes == null ? null : num(v.liftingTonnes),
			calibration_validity: v.calibrationValidity || null,
			documents: v.documents ?? {},
			aesp_workers: v.aespWorkers ?? [],
			approval_history: v.approvalHistory ?? []
		})
	},

	ppe: {
		table: 'ppe_submissions',
		label: 'Weekly PPE Checklist',
		dateKey: 'date',
		upload: { bucket: 'ppe_uploads', folder: 'ppe_site' },
		select: '*',
		fromRow: (r) => ({
			...base(r),
			area: r.area || '',
			dept: r.department || r.company || r.project_name || '-',
			company: r.company ?? '',
			worker: r.worker_name || r.conducted_by || '-',
			inspector: r.inspector ?? '',
			date: r.activity_date || mytDate(r.created_at),
			month: r.inspection_month || (r.activity_date || mytDate(r.created_at)).slice(0, 7),
			helmet: r.helmet,
			boots: r.safety_boots,
			harness: r.harness,
			eyeear: r.eye_ear,
			issued: r.ppe_issued ?? '',
			qty: r.qty_issued,
			good: r.good_count,
			bad: r.damaged_count,
			attendance: sumValues(r.attendance),
			photos: attachments('ppe_uploads', r.attachment_paths, r.ppe_photo_path),
			weekly: Boolean(r.is_weekly),
			week: r.week_start ?? '',
			onTime: r.on_time !== false,
			legacy: r.entry_source !== 'hse'
		}),
		toRow: (v) => {
			if (v.weekly) {
				return {
					site: v.site,
					area: v.area || null,
					project_name: v.site,
					activity_date: v.date,
					inspector: v.inspector,
					conducted_by: v.inspector,
					is_weekly: true,
					week_start: v.week,
					on_time: v.onTime,
					inspection_month: String(v.date ?? '').slice(0, 7),
					ppe_photo_path: v.photoPaths?.[0] ?? null,
					attachment_paths: v.photoPaths ?? [],
					acknowledged: true,
					entry_source: 'hse'
				};
			}
			const checks = [v.helmet, v.boots, v.harness, v.eyeear];
			return {
				site: v.site,
				area: v.area || null,
				project_name: v.site,
				activity_date: v.date,
				department: v.dept,
				inspector: v.inspector,
				helmet: v.helmet,
				safety_boots: v.boots,
				harness: v.harness,
				eye_ear: v.eyeear,
				ppe_issued: v.issued || null,
				qty_issued: v.qty === '' || v.qty == null ? null : num(v.qty),
				worker_name: v.worker,
				company: v.company,
				inspection_month: v.month,
				good_count: checks.filter((c) => c === 'Yes').length,
				damaged_count: checks.filter((c) => c === 'No').length,
				conducted_by: v.inspector,
				ppe_photo_path: v.photoPaths?.[0] ?? null,
				acknowledged: true,
				entry_source: 'hse'
			};
		}
	},

	hk: {
		table: 'hkp_submissions',
		label: 'Housekeeping Inspection',
		dateKey: 'date',
		upload: { bucket: 'hkp_uploads', folder: 'hkp_site' },
		select: '*',
		fromRow: (r) => {
			const day = r.report_day ?? {};
			const paths = r.photo_paths?.length ? r.photo_paths : r.hkp_photo_path ? [r.hkp_photo_path] : [];
			return {
				...base(r),
				date: r.activity_date || mytDate(r.created_at),
				inspector: r.inspector || r.created_by_name || '',
				status: r.hk_condition || (r.entry_source === 'hse' ? '' : 'Daily report'),
				remarks: r.remarks ?? '',
				uaucCount: num(day.uauc),
				gpCount: num(day.good_practice),
				workIn: shortTime(r.work_in),
				workOut: shortTime(r.work_out),
				breakHours: r.break_hours == null ? null : Number(r.break_hours),
				workingTime: formatWorkingTime(r.work_in, r.work_out, r.break_hours),
				photos: photos('hkp_uploads', paths),
				legacy: r.entry_source !== 'hse'
			};
		},
		toRow: (v) => ({
			site: v.site,
			area: v.area || null,
			project_name: v.site,
			location: v.area || null,
			activity_date: v.date,
			inspector: v.inspector,
			work_in: v.workIn || null,
			work_out: v.workOut || null,
			break_hours: v.workIn && v.workOut ? Number(v.breakHours) || 0 : null,
			hk_condition: v.status,
			remarks: v.remarks || null,
			photo_paths: v.photoPaths ?? [],
			hkp_photo_path: v.photoPaths?.[0] ?? null,
			acknowledged: true,
			entry_source: 'hse'
		})
	},

	inc: {
		table: 'hse_incidents',
		label: 'Incident / Accident',
		dateKey: 'date',
		select: '*',
		fromRow: (r) => ({
			...base(r),
			cls: r.classification,
			itype: r.incident_type,
			injsev: r.injury_severity ?? '',
			date: r.incident_date,
			time: (r.incident_time ?? '').slice(0, 5),
			vname: r.victim_name || '-',
			vid: r.victim_id ?? '',
			vrole: r.victim_role ?? '',
			injury: r.injury_type ?? '',
			witness: r.witness ?? '',
			desc: r.description ?? '',
			action: r.immediate_action ?? '',
			rootcause: r.root_cause ?? '',
			corrective: r.corrective_action ?? '',
			due: r.corrective_due ?? '',
			actionStatus: r.corrective_status ?? 'Open',
			photos: attachments('hse_uploads', r.photo_paths, r.photo_path)
		}),
		toRow: (v) => ({
			site: v.site,
			area: v.area || null,
			incident_type: v.itype,
			injury_severity: v.injsev || null,
			classification: classifyIncident(v.itype, v.injsev),
			incident_date: v.date,
			incident_time: v.time || null,
			victim_name: v.vname || null,
			victim_id: v.vid || null,
			victim_role: v.vrole || null,
			injury_type: v.injury || null,
			witness: v.witness || null,
			description: v.desc || null,
			immediate_action: v.action || null,
			root_cause: v.rootcause || null,
			corrective_action: v.corrective || null,
			corrective_due: v.due || null,
			corrective_status: v.actionStatus || 'Open',
			photo_path: v.photoPaths?.[0] ?? null,
			photo_paths: v.photoPaths ?? []
		})
	},

	swo: {
		table: 'hse_stop_work_orders',
		label: 'Stop Work Order',
		dateKey: 'date',
		select: '*',
		fromRow: (r) => ({
			...base(r),
			date: r.date_issued,
			by: r.issuing_officer ?? '',
			submittedBy: r.created_by_name ?? '',
			status: r.status,
			lifted: r.lifted_date ?? '',
			verifier: r.verified_by ?? '',
			hazard: r.hazard_details || r.offence || '',
			offence: r.offence ?? '',
			action: r.corrective_action ?? '',
			days: r.days_to_lift,
			contractor: r.contractor ?? '',
			photos: attachments('hse_uploads', r.photo_paths, r.photo_path)
		}),
		toRow: (v) => ({
			site: v.site,
			area: v.area || null,
			date_issued: v.date,
			issuing_officer: v.by,
			status: v.status,
			lifted_date: v.lifted || null,
			verified_by: v.verifier || null,
			hazard_details: v.hazard || null,
			offence: v.offence || null,
			corrective_action: v.action || null,
			days_to_lift: daysBetween(v.date, v.lifted, v.status),
			contractor: v.contractor || null,
			photo_path: v.photoPaths?.[0] ?? null,
			photo_paths: v.photoPaths ?? []
		})
	},

	uauc: {
		table: 'hse_uauc',
		label: 'UAUC',
		dateKey: 'date',
		select: '*',
		fromRow: (r) => ({
			...base(r),
			no: r.uauc_no ?? '',
			date: r.observation_date,
			classification: r.classification,
			category: r.category,
			description: r.description,
			details: r.details ?? '',
			severity: r.severity ?? '',
			recommendedAction: r.recommended_action ?? '',
			observedBy: r.observed_by ?? '',
			observationPhotos: photos('hse_uploads', r.observation_photos),
			rectification: r.rectification ?? '',
			rectificationPhotos: photos('hse_uploads', r.rectification_photos),
			status: r.status,
			closedAt: r.closed_at,
			updatedAt: r.updated_at
		}),
		toRow: (v) => ({
			uauc_no: v.no,
			site: v.site,
			area: v.area,
			observation_date: v.date,
			classification: v.classification,
			category: v.category,
			description: v.description,
			details: v.details || null,
			...(v.severity ? { severity: v.severity } : {}),
			...(v.recommendedAction ? { recommended_action: v.recommendedAction } : {}),
			observed_by: v.observedBy || null,
			observation_photos: v.observationPaths ?? [],
			rectification: v.rectification || null,
			rectification_photos: v.rectificationPaths ?? [],
			status: (v.rectificationPaths ?? []).length ? 'Closed' : 'Open',
			closed_at: (v.rectificationPaths ?? []).length ? v.closedAt || new Date().toISOString() : null
		})
	},

	insp: {
		table: 'hse_inspections',
		label: 'SHE Inspection',
		dateKey: 'date',
		select: '*',
		fromRow: (r) => ({
			...base(r),
			cat: r.checklist,
			date: r.inspection_date,
			inspector: r.inspector ?? '',
			reviewer: r.reviewer ?? '',
			equipment: r.equipment ?? '',
			answers: r.answers ?? [],
			yes: num(r.yes_count),
			no: num(r.no_count),
			na: num(r.na_count),
			score: r.score ?? null,
			group: r.category_group ?? '',
			fit: r.fit_status ?? '',
			signoff: r.signoff ?? [],
			signatures: r.signatures ?? {},
			inventory: r.inventory ?? null,
			details: r.details ?? null,
			unitType: r.details?.unitType ?? '',
			unit: r.details?.unit ?? '',
			groupId: r.details?.groupId ?? '',
			unitNo: r.details?.unitNo ?? null,
			updatedAt: r.updated_at,
			updatedBy: r.updated_by_name ?? '',
			photos: photos('hse_uploads', r.photo_paths)
		}),
		toRow: (v) => {
			const answers = v.answers ?? [];
			const GOOD = ['Yes', 'OK', 'Normal'];
			const BAD = ['No', 'Not OK', 'Abnormal'];
			const yes = v.yes ?? answers.filter((a) => GOOD.includes(a.result)).length;
			const no = v.no ?? answers.filter((a) => BAD.includes(a.result)).length;
			return {
				site: v.site,
				area: v.area || null,
				checklist: v.cat,
				category_group: v.group || null,
				inspection_date: v.date,
				inspector: v.inspector,
				reviewer: v.reviewer || null,
				equipment: v.equipment || null,
				answers,
				yes_count: yes,
				no_count: no,
				na_count: answers.filter((a) => a.result === 'N/A').length,
				score: yes + no ? Math.round((yes / (yes + no)) * 100) : null,
				fit_status: v.fit || null,
				signoff: v.signoff ?? [],
				signatures: v.signatures ?? {},
				inventory: v.inventory ?? null,
				details: v.details ?? null,
				photo_paths: v.photoPaths ?? []
			};
		}
	},

	trn: {
		table: 'hse_trainings',
		label: 'SHE Training',
		dateKey: 'date',
		select: '*',
		fromRow: (r) => ({
			...base(r),
			date: r.training_date,
			topic: r.topic,
			type: r.provider_type ?? '',
			trainer: r.trainer ?? '',
			enrolled: num(r.enrolled),
			attendees: num(r.attended),
			hours: num(r.hours),
			expiry: r.expiry_date ?? '',
			description: r.description ?? '',
			trainingPhotos: photos('hse_uploads', r.training_photos),
			attendancePhotos: photos('hse_uploads', r.attendance_photos)
		}),
		toRow: (v) => ({
			site: v.site,
			area: v.area || null,
			training_date: v.date,
			topic: v.topic,
			provider_type: v.type || null,
			trainer: v.trainer || null,
			enrolled: num(v.enrolled ?? v.attendees),
			attended: num(v.attendees),
			hours: num(v.hours),
			expiry_date: v.expiry || null,
			description: v.description || null,
			training_photos: v.trainingPaths ?? [],
			attendance_photos: v.attendancePaths ?? []
		})
	},

	sheaudit: {
		table: 'hse_she_audits',
		label: 'SHE Audit',
		dateKey: 'date',
		select: '*',
		fromRow: (r) => ({
			...base(r),
			date: r.audit_date,
			business: r.business_unit ?? '',
			project: r.project,
			auditor: r.auditor,
			items: (r.items ?? []).map((i) => ({ ...i, section: fromStored(i.section), question: fromStored(i.question) })),
			summary: r.summary ?? {},
			linked: r.linked_audit_data ?? null,
			score: r.score_percent ?? auditScore(r.summary)
		}),
		toRow: (v) => ({
			site: v.site,
			area: v.area || null,
			audit_date: v.date,
			business_unit: v.business || null,
			project: v.project,
			auditor: v.auditor,
			items: v.items,
			summary: v.summary,
			linked_audit_data: v.linked ?? null,
			score_percent: auditScore(v.summary)
		})
	},

	haz: {
		table: 'hse_hazards',
		label: 'Hazard',
		dateKey: 'date',
		select: '*',
		fromRow: (r) => ({
			...base(r),
			site: r.site || '',
			date: mytDate(r.created_at),
			kind: r.kind,
			title: r.title,
			category: r.category,
			activity: r.activity ?? '',
			consequence: r.consequence ?? '',
			controls: r.controls ?? [],
			text: r.report_text ?? '',
			similar: r.similar_ids ?? [],
			source: r.source,
			status: fromStored(r.status),
			reviewedBy: r.reviewed_by_name ?? '',
			reviewedAt: r.reviewed_at,
			note: r.review_note ?? ''
		}),
		toRow: (v) => ({
			site: v.site && v.site !== ALL_SITES ? v.site : null,
			area: v.area && v.area !== ALL_AREAS ? v.area : null,
			kind: v.kind,
			title: v.title,
			category: v.category || 'Other',
			activity: v.activity || null,
			consequence: v.consequence || null,
			controls: v.controls ?? [],
			report_text: v.text || null,
			similar_ids: v.similar ?? [],
			source: v.source || 'form'
		})
	}
};

export const MODULE_KEYS = Object.keys(MODULES);

export function auditScore(summary) {
	if (!summary) return null;
	const yes = num(summary.Yes);
	const n = yes + num(summary.Partial) + num(summary.No);
	return n ? Math.round((10000 * yes) / n) / 100 : null;
}

export function daysBetween(from, to, status = 'Lifted') {
	if (status !== 'Lifted' || !from || !to) return null;
	return Math.max(0, Math.round((new Date(to) - new Date(from)) / 864e5));
}

/** { [moduleKey]: record[] } */
export const records = writable({});
export const visibleRecords = derived([records, sheProfile], ([$records, $profile]) =>
	Object.fromEntries(Object.entries($records).map(([key, list]) => [key, scopeRecords(key, list, $profile)]))
);
/** { [moduleKey]: 'loading' | 'ready' | 'error' } */
export const loadState = writable({});
/** { [moduleKey]: error message } */
export const loadErrors = writable({});

const inflight = new Map();

async function fetchAllRows(mod) {
	const supabase = getSupabase();
	if (!supabase) return [];
	const rows = [];
	for (let from = 0; ; from += PAGE) {
		const { data, error } = await supabase
			.from(mod.table)
			.select(mod.select)
			.order('created_at', { ascending: false })
			.order('id', { ascending: true })
			.range(from, from + PAGE - 1);
		if (error) throw error;
		rows.push(...(data ?? []));
		if (!data || data.length < PAGE) break;
	}
	return rows;
}

export async function loadModule(key, { force = false } = {}) {
	const mod = MODULES[key];
	if (!mod) throw new Error(`Unknown module ${key}`);
	if (!force && get(loadState)[key] === 'ready') return get(records)[key] ?? [];
	if (inflight.has(key)) return inflight.get(key);

	loadState.update((s) => ({ ...s, [key]: 'loading' }));
	const job = (async () => {
		try {
			const rows = await fetchAllRows(mod);
			const list = rows.map(mod.fromRow);
			records.update((r) => ({ ...r, [key]: list }));
			loadState.update((s) => ({ ...s, [key]: 'ready' }));
			loadErrors.update((e) => ({ ...e, [key]: '' }));
			return list;
		} catch (error) {
			records.update((r) => ({ ...r, [key]: r[key] ?? [] }));
			loadState.update((s) => ({ ...s, [key]: 'error' }));
			loadErrors.update((e) => ({ ...e, [key]: friendlyError(error) }));
			return get(records)[key] ?? [];
		} finally {
			inflight.delete(key);
		}
	})();
	inflight.set(key, job);
	return job;
}

export function loadModules(keys, options) {
	return Promise.all(keys.map((key) => loadModule(key, options)));
}

export function clearRecords() {
	records.set({});
	loadState.set({});
	loadErrors.set({});
}

export function filterBySite(list, site, area) {
	return (list ?? []).filter(
		(r) =>
			(!site || site === ALL_SITES || r.site === site) &&
			(!area || area === ALL_AREAS || r.area === area)
	);
}

export function friendlyError(error) {
	const msg = error?.message ?? String(error ?? 'Unknown error');
	if (/'(severity|recommended_action)' column|column hse_uauc\.(severity|recommended_action) does not exist/i.test(msg)) {
		return 'Severity and Recommended Corrective Action are not set up yet. Run she_uauc_assistant.sql in the Supabase SQL Editor, or clear both fields.';
	}
	if (/tbm_form_paths?|tbm_session_paths/i.test(msg) && /does not exist|schema cache/i.test(msg)) {
		return 'The TBM form and session photo fields are not set up yet. Run monthly_report_migration.sql in the Supabase SQL Editor.';
	}
	if (/form_remarks|ptw_form_paths/i.test(msg) && /does not exist|schema cache/i.test(msg)) {
		return /ptw_form_paths/i.test(msg)
			? 'Several PTW form files are not set up yet. Run form_updates_migration.sql in the Supabase SQL Editor, or attach one file only.'
			: 'Remarks are not set up yet. Run form_updates_migration.sql in the Supabase SQL Editor, or clear the Remarks field.';
	}
	if (/does not exist|schema cache|Could not find the table|column .* does not exist/i.test(msg)) {
		return 'The SHE tables are not set up yet. Run she_migration.sql in the Supabase SQL Editor.';
	}
	if (/row-level security|permission denied|not allowed/i.test(msg)) {
		return 'You do not have permission to do this. Viewers can only read SHE records.';
	}
	if (/Failed to fetch|NetworkError|timed out/i.test(msg)) {
		return 'Could not reach the server. Check your connection and try again.';
	}
	return fromStored(msg);
}

const urlCache = new Map();

export async function photoUrl(item) {
	if (!item?.path) return '';
	const path = String(item.path);
	if (/^https?:\/\//i.test(path)) return path;
	if (path.startsWith('//')) return 'https:' + path;
	const key = `${item.bucket}/${path}`;
	const cached = urlCache.get(key);
	if (cached && cached.expires > Date.now()) return cached.url;
	const supabase = getSupabase();
	if (!supabase) return '';
	const { data, error } = await supabase.storage.from(item.bucket).createSignedUrl(path, 3600);
	if (error || !data?.signedUrl) return '';
	urlCache.set(key, { url: data.signedUrl, expires: Date.now() + 50 * 60 * 1000 });
	return data.signedUrl;
}

function uploadTarget(key, userId) {
	const mod = MODULES[key];
	if (mod?.upload) return { bucket: mod.upload.bucket, folder: mod.upload.folder };
	return { bucket: 'hse_uploads', folder: `${key}/${userId}` };
}

const EXT = {
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp',
	'application/pdf': 'pdf',
	'application/msword': 'doc',
	'application/vnd.ms-excel': 'xls',
	'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
	'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx'
};

function extensionOf(blob) {
	const byType = EXT[blob?.type];
	if (byType) return byType;
	const name = String(blob?.name ?? '');
	const m = name.match(/\.([a-z0-9]{2,5})$/i);
	return m ? m[1].toLowerCase() : 'jpg';
}

export async function uploadFiles(key, items) {
	const list = (items ?? []).map((x) => (x instanceof Blob ? x : x?.blob)).filter(Boolean);
	if (!list.length) return [];
	const supabase = getSupabase();
	const profile = get(sheProfile);
	if (!supabase || !profile) throw new Error('You are not signed in.');
	const { bucket, folder } = uploadTarget(key, profile.id);
	return Promise.all(
		list.map(async (blob) => {
			const path = `${folder}/${crypto.randomUUID()}.${extensionOf(blob)}`;
			const { data, error } = await supabase.storage
				.from(bucket)
				.upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
			if (error) {
				if (/mime|not supported|invalid.*type/i.test(error.message ?? '')) {
					throw new Error('This file type cannot be uploaded yet. Run hse_v2_migration.sql so the storage accepts PDF files.');
				}
				throw error;
			}
			return data.path;
		})
	);
}

export const uploadImages = uploadFiles;

export async function logAudit(action, target, detail = '') {
	const supabase = getSupabase();
	const profile = get(sheProfile);
	if (!supabase || !profile) return;
	try {
		await supabase
			.from('hse_audit_log')
			.insert({ user_id: profile.id, user_name: profile.name, action, target, detail: String(detail ?? '').slice(0, 500) });
	} catch {
		// the audit trail is best-effort
	}
}

export async function createRecord(key, values) {
	const mod = MODULES[key];
	const supabase = getSupabase();
	const profile = get(sheProfile);
	if (!supabase || !profile) throw new Error('You are not signed in.');
	if (!profile.canSubmit) throw new Error('Your role is Viewer, so you cannot submit SHE records.');

	const row = { ...mod.toRow(values), ...remarksOf(values), created_by: profile.id, created_by_name: profile.name };
	const { data, error } = await supabase.from(mod.table).insert(row).select(mod.select).single();
	if (error) throw new Error(friendlyError(error));

	const record = mod.fromRow(data);
	records.update((r) => ({ ...r, [key]: [record, ...(r[key] ?? [])] }));
	recheckSubmissions();
	logAudit('Created record', `${key}:${record.id}`, mod.label);
	if (PHOTO_CHECK_MODULES.includes(key) && values.photoPaths?.some((path) => !isPdfPath(path))) {
		requestPhotoCheck(key, record.id);
	}
	if (key === 'ptw' && hasDocuments(record)) requestPtwCheck(record.id);
	return record;
}

export async function createRecords(key, list) {
	const mod = MODULES[key];
	const supabase = getSupabase();
	const profile = get(sheProfile);
	if (!supabase || !profile) throw new Error('You are not signed in.');
	if (!profile.canSubmit) throw new Error('Your role is Viewer, so you cannot submit SHE records.');

	const rows = list.map((values) => ({ ...mod.toRow(values), ...remarksOf(values), created_by: profile.id, created_by_name: profile.name }));
	const { data, error } = await supabase.from(mod.table).insert(rows).select(mod.select);
	if (error) throw new Error(friendlyError(error));

	const created = (data ?? []).map(mod.fromRow);
	records.update((r) => ({ ...r, [key]: [...created, ...(r[key] ?? [])] }));
	recheckSubmissions();
	for (const record of created) logAudit('Created record', `${key}:${record.id}`, mod.label);
	return created;
}

export async function updateRecord(key, id, patch, auditAction = 'Updated record') {
	const mod = MODULES[key];
	const supabase = getSupabase();
	if (!supabase) throw new Error('You are not signed in.');
	const { data, error } = await supabase.from(mod.table).update(patch).eq('id', id).select(mod.select);
	if (error) throw new Error(friendlyError(error));
	if (!data?.length) throw new Error('The record was not changed. You may not have permission to change it.');

	const record = mod.fromRow(data[0]);
	records.update((r) => ({ ...r, [key]: (r[key] ?? []).map((x) => (x.id === id ? record : x)) }));
	logAudit(auditAction, `${key}:${id}`, mod.label);
	return record;
}

function ptwError(error) {
	const message = error?.message ?? '';
	const profile = get(sheProfile);
	if (profile?.viewAs && /^Only (a Project Engineer|the assigned SSS|the subcontractor)/i.test(message)) {
		return new Error(
			profile.isDeveloper
				? 'Signing permits with a Developer account is not set up yet. Run form_updates_migration.sql in the Supabase SQL Editor.'
				: 'View As only shows the screens of that role. Sign in with an account that has the role to sign a permit.'
		);
	}
	return new Error(friendlyError(error));
}

/**
 * @param {string} id
 * @param {'verify' | 'reject' | 'request_closure' | 'confirm_closure' | 'expire'} action
 * @param {{ name?: string, signature?: string, reason?: string }} [details]
 */
export async function ptwAction(id, action, { name = '', signature = '', reason = '' } = {}) {
	const supabase = getSupabase();
	if (!supabase) throw new Error('You are not signed in.');
	const { data, error } = await supabase.rpc('hse_ptw_action', {
		p_id: id,
		p_action: action,
		p_name: name || null,
		p_signature: signature || null,
		p_reason: reason || null
	});
	if (error) {
		if (/function .*hse_ptw_action|schema cache/i.test(error.message ?? '')) {
			throw new Error('The PTW verification step is not set up yet. Run hse_v3_migration.sql in the Supabase SQL Editor.');
		}
		throw ptwError(error);
	}
	const row = Array.isArray(data) ? data[0] : data;
	if (!row?.id) throw new Error('The permit was not changed.');
	const record = MODULES.ptw.fromRow(row);
	records.update((r) => ({ ...r, ptw: (r.ptw ?? []).map((x) => (x.id === id ? record : x)) }));
	if (action !== 'expire') logAudit(`PTW ${action.replace('_', ' ')}`, `ptw:${id}`, MODULES.ptw.label);
	return record;
}

export async function ptwReview(id, approve, { name, signature = '', reason = '', scope = '', documents = null, liftingTonnes = null, originalLifting = null }) {
	const supabase = getSupabase();
	if (!supabase) throw new Error('You are not signed in.');
	const { data, error } = await supabase.rpc('hse_ptw_review', {
		p_id: id,
		p_approve: approve,
		p_name: name,
		p_signature: signature || null,
		p_reason: reason || null,
		p_scope: scope || null,
		p_documents: documents,
		p_lifting_tonnes: liftingTonnes,
		p_original_lifting: originalLifting
	});
	if (error) {
		if (/function .*hse_ptw_review|schema cache/i.test(error.message ?? '')) {
			throw new Error('The PTW approval step is not set up yet. Run hse_v3_migration.sql in the Supabase SQL Editor.');
		}
		throw ptwError(error);
	}
	const row = Array.isArray(data) ? data[0] : data;
	if (!row?.id) throw new Error('The permit was not changed.');
	const record = MODULES.ptw.fromRow(row);
	records.update((r) => ({ ...r, ptw: (r.ptw ?? []).map((x) => (x.id === id ? record : x)) }));
	logAudit(approve ? 'Approved permit' : 'Declined permit', `ptw:${id}`, MODULES.ptw.label);
	return record;
}

export async function deleteRecord(key, id) {
	const mod = MODULES[key];
	const supabase = getSupabase();
	if (!supabase) throw new Error('You are not signed in.');
	const { data, error } = await supabase.from(mod.table).delete().eq('id', id).select('id');
	if (error) throw new Error(friendlyError(error));
	if (!data?.length) throw new Error('The record was not deleted. Only site or SHE admins can delete records.');
	records.update((r) => ({ ...r, [key]: (r[key] ?? []).filter((x) => x.id !== id) }));
	recheckSubmissions();
	logAudit('Deleted record', `${key}:${id}`, mod.label);
}

export function requireSite(site) {
	if (!site || site === ALL_SITES) {
		throw new Error('Select a specific project in the page banner before submitting.');
	}
}