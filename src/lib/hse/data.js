import { get, writable } from 'svelte/store';
import { getSupabase } from '$lib/supabase';
import { hseProfile, ALL_SITES, ALL_AREAS } from '$lib/hse/context';
import { classifyIncident } from '$lib/hse/constants';
import { PHOTO_CHECK_MODULES, requestPhotoCheck } from '$lib/hse/photo-check';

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

function base(r) {
	return {
		id: r.id,
		createdAt: r.created_at,
		createdBy: r.created_by ?? null,
		by: r.created_by_name ?? '',
		site: r.site || r.project_name || 'Unspecified',
		area: r.area || r.location || ''
	};
}

export const MODULES = {
	tbm: {
		table: 'tbm_submissions',
		label: 'Toolbox Meeting',
		dateKey: 'date',
		upload: { bucket: 'tbm_uploads', folder: 'tbm_session' },
		select:
			'id, created_at, created_by, created_by_name, site, area, project_name, location, meeting_date, meeting_time, topic, meeting_topics, other_topic, attendees, attendance, conducted_by, tbm_photo_path, entry_source',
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
			photos: photo('tbm_uploads', r.tbm_photo_path),
			legacy: r.entry_source !== 'hse'
		}),
		toRow: (v) => ({
			site: v.site,
			area: v.area || null,
			project_name: v.site,
			location: v.location || null,
			meeting_date: v.date,
			meeting_time: v.time || null,
			topic: v.topic,
			meeting_topics: v.topic ? [v.topic] : [],
			conducted_by: v.supervisor,
			attendees: num(v.attendees),
			tbm_photo_path: v.photoPaths?.[0] ?? null,
			acknowledged: true,
			entry_source: 'hse'
		})
	},

	mh: {
		table: 'hse_manhours',
		label: 'Manhours & Manpower',
		dateKey: 'date',
		select: '*',
		fromRow: (r) => ({
			...base(r),
			date: r.work_date,
			staff: num(r.staff),
			staffH: num(r.staff_hours),
			direct: num(r.direct),
			directH: num(r.direct_hours),
			sub: num(r.subcon),
			subH: num(r.subcon_hours),
			total: num(r.total_manhours)
		}),
		toRow: (v) => ({
			site: v.site,
			area: v.area || null,
			work_date: v.date,
			staff: num(v.staff),
			staff_hours: num(v.staffH),
			direct: num(v.direct),
			direct_hours: num(v.directH),
			subcon: num(v.sub),
			subcon_hours: num(v.subH)
		})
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
			date: r.issue_date,
			status: r.status,
			vfrom: r.valid_from,
			vto: r.valid_to,
			photos: photos('hse_uploads', r.photo_paths)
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
			photo_paths: v.photoPaths ?? []
		})
	},

	ppe: {
		table: 'ppe_submissions',
		label: 'Daily PPE Checklist',
		dateKey: 'date',
		upload: { bucket: 'ppe_uploads', folder: 'ppe_site' },
		select:
			'id, created_at, created_by, created_by_name, site, area, project_name, location, activity_date, department, inspector, helmet, safety_boots, harness, eye_ear, ppe_issued, qty_issued, worker_name, company, inspection_month, good_count, damaged_count, conducted_by, attendance, ppe_photo_path, entry_source',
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
			photos: photo('ppe_uploads', r.ppe_photo_path),
			legacy: r.entry_source !== 'hse'
		}),
		toRow: (v) => {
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
		label: 'Housekeeping',
		dateKey: 'date',
		upload: { bucket: 'hkp_uploads', folder: 'hkp_site' },
		select:
			'id, created_at, created_by, created_by_name, site, area, project_name, location, activity_date, inspector, hk_condition, remarks, report_day, hkp_photo_path, photo_paths, entry_source',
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
			photos: photo('hse_uploads', r.photo_path)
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
			photo_path: v.photoPaths?.[0] ?? null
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
			photos: photo('hse_uploads', r.photo_path)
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
			photo_path: v.photoPaths?.[0] ?? null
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
		label: 'HSE Inspection',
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
			photos: photos('hse_uploads', r.photo_paths)
		}),
		toRow: (v) => {
			const yes = v.answers.filter((a) => a.result === 'Yes').length;
			const no = v.answers.filter((a) => a.result === 'No').length;
			return {
				site: v.site,
				area: v.area || null,
				checklist: v.cat,
				inspection_date: v.date,
				inspector: v.inspector,
				reviewer: v.reviewer || null,
				equipment: v.equipment || null,
				answers: v.answers,
				yes_count: yes,
				no_count: no,
				na_count: v.answers.filter((a) => a.result === 'N/A').length,
				score: yes + no ? Math.round((yes / (yes + no)) * 100) : null,
				photo_paths: v.photoPaths ?? []
			};
		}
	},

	trn: {
		table: 'hse_trainings',
		label: 'HSE Training',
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
			expiry: r.expiry_date ?? ''
		}),
		toRow: (v) => ({
			site: v.site,
			area: v.area || null,
			training_date: v.date,
			topic: v.topic,
			provider_type: v.type || null,
			trainer: v.trainer || null,
			enrolled: num(v.enrolled),
			attended: num(v.attendees),
			hours: num(v.hours),
			expiry_date: v.expiry || null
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
			items: r.items ?? [],
			summary: r.summary ?? {}
		}),
		toRow: (v) => ({
			site: v.site,
			area: v.area || null,
			audit_date: v.date,
			business_unit: v.business || null,
			project: v.project,
			auditor: v.auditor,
			items: v.items,
			summary: v.summary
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
			status: r.status,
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

export function daysBetween(from, to, status = 'Lifted') {
	if (status !== 'Lifted' || !from || !to) return null;
	return Math.max(0, Math.round((new Date(to) - new Date(from)) / 864e5));
}

/** { [moduleKey]: record[] } - every record the user can read, newest first. */
export const records = writable({});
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
	if (/does not exist|schema cache|Could not find the table|column .* does not exist/i.test(msg)) {
		return 'The HSE tables are not set up yet. Run hse_migration.sql in the Supabase SQL Editor.';
	}
	if (/row-level security|permission denied|not allowed/i.test(msg)) {
		return 'You do not have permission to do this. Viewers can only read HSE records.';
	}
	if (/Failed to fetch|NetworkError|timed out/i.test(msg)) {
		return 'Could not reach the server. Check your connection and try again.';
	}
	return msg;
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

export async function uploadImages(key, blobs) {
	const list = (blobs ?? []).filter(Boolean);
	if (!list.length) return [];
	const supabase = getSupabase();
	const profile = get(hseProfile);
	if (!supabase || !profile) throw new Error('You are not signed in.');
	const { bucket, folder } = uploadTarget(key, profile.id);
	return Promise.all(
		list.map(async (blob) => {
			const path = `${folder}/${crypto.randomUUID()}.jpg`;
			const { data, error } = await supabase.storage
				.from(bucket)
				.upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
			if (error) throw error;
			return data.path;
		})
	);
}

export async function logAudit(action, target, detail = '') {
	const supabase = getSupabase();
	const profile = get(hseProfile);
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
	const profile = get(hseProfile);
	if (!supabase || !profile) throw new Error('You are not signed in.');
	if (!profile.canSubmit) throw new Error('Your role is Viewer, so you cannot submit HSE records.');

	const row = { ...mod.toRow(values), created_by: profile.id, created_by_name: profile.name };
	const { data, error } = await supabase.from(mod.table).insert(row).select(mod.select).single();
	if (error) throw new Error(friendlyError(error));

	const record = mod.fromRow(data);
	records.update((r) => ({ ...r, [key]: [record, ...(r[key] ?? [])] }));
	logAudit('Created record', `${key}:${record.id}`, mod.label);
	if (PHOTO_CHECK_MODULES.includes(key) && values.photoPaths?.length) requestPhotoCheck(key, record.id);
	return record;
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

export async function deleteRecord(key, id) {
	const mod = MODULES[key];
	const supabase = getSupabase();
	if (!supabase) throw new Error('You are not signed in.');
	const { data, error } = await supabase.from(mod.table).delete().eq('id', id).select('id');
	if (error) throw new Error(friendlyError(error));
	if (!data?.length) throw new Error('The record was not deleted. Only site or HSE admins can delete records.');
	records.update((r) => ({ ...r, [key]: (r[key] ?? []).filter((x) => x.id !== id) }));
	logAudit('Deleted record', `${key}:${id}`, mod.label);
}

export function requireSite(site) {
	if (!site || site === ALL_SITES) {
		throw new Error('Select a specific site at the top of the page before submitting.');
	}
}