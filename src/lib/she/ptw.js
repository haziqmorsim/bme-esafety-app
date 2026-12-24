export const PTW_DOC_LABELS = {
	agt: 'AGT Competency Certificate',
	aesp: 'AESP Competency Certificate',
	gastest: 'Gas Test Reading / Gas Test Report',
	ventilation: 'Ventilation Plan',
	pmaDocument: 'PMA Document',
	competencyDocument: 'Operator / Lifting Personnel Competency Certificate',
	maintenanceRecord: 'Crane Maintenance Record',
	liftingPlan: 'Lifting Plan',
	craneLogbook: 'Crane Logbook',
	craneLoadChart: 'Crane Load Chart'
};

export const LIFTING_DOCS = ['pmaDocument', 'competencyDocument', 'maintenanceRecord'];
export const HEAVY_LIFT_DOCS = ['liftingPlan', 'craneLogbook', 'craneLoadChart'];
export const CONFINED_DOCS = ['agt', 'aesp', 'gastest', 'ventilation'];

export const PTW_VALID_DAYS = 7;

export const PENDING_PE = 'Pending Project Engineer';
export const PENDING_SSS = 'Pending SSS Verification';
export const REJECTED_SSS = 'Rejected by SSS';

export function liftingDocsFor(tonnes) {
	return [...LIFTING_DOCS, ...(Number(tonnes) >= 5 ? HEAVY_LIFT_DOCS : [])];
}

export function isSubmitted(r) {
	return Boolean(r?.contractorSignature || (r?.type === 'Client' && r?.clientEvidence));
}

export function permitExpiry(r) {
	const type = String(r?.type ?? '').toLowerCase().replace(/[^a-z]/g, '');
	const hours = type === 'general' ? 168 : type === 'highrisk' ? 24 : 0;
	const at = Date.parse(r?.reviewedAt);
	const end = Date.parse(r?.vto);
	if (!r?.engineerSignature || !isSubmitted(r)) return NaN;
	if (!hours || !Number.isFinite(at)) return Number.isFinite(end) ? end : NaN;
	return Math.min(at + hours * 3600000, Number.isFinite(end) ? end : Infinity);
}

export function shouldExpire(r, now = Date.now()) {
	const end = permitExpiry(r);
	return ['Active', PENDING_SSS].includes(r?.status) && !r.closureReason && Number.isFinite(end) && now >= end;
}

export function permitStatus(r, now = Date.now()) {
	if (r.status === PENDING_SSS) return PENDING_SSS;
	if (r.status === REJECTED_SSS) return REJECTED_SSS;
	if (r.status === 'Declined') return 'Declined';
	if (r.closureRequestedAt && !r.closedAt && r.status === 'Active') return 'Pending Closure';
	if (r.closureReason === 'Validity Expired' && !r.closedAt) return 'Expired / Closed';
	if (r.status === 'Closed') return 'Closed';
	if (!isSubmitted(r) || !r.engineerSignature) {
		if (isSubmitted(r)) return PENDING_PE;
		return 'Unverified legacy permit';
	}
	if (now < Date.parse(r.vfrom)) return 'Approved — not yet valid';
	if (now >= permitExpiry(r)) return 'Expired';
	return 'Approved — within validity period';
}

export const STATUS_FILTERS = [
	'All',
	PENDING_PE,
	PENDING_SSS,
	REJECTED_SSS,
	'Approved',
	'Pending Closure',
	'Declined',
	'Expired',
	'Closed',
	'Unverified legacy permit'
];

export function statusTone(text) {
	if (/^Approved — within/.test(text)) return 'ok';
	if (/Pending|not yet/.test(text)) return 'warn';
	if (/Declined|Expired|Rejected/.test(text)) return 'bad';
	return 'info';
}

export function countdown(r, now = Date.now(), fmt = (t) => new Date(t).toLocaleString()) {
	const end = permitExpiry(r);
	if (!Number.isFinite(end)) return '';
	if (r.closureReason === 'Validity Expired') return `Expired / Closed — ${fmt(end)}`;
	if (!['Active', PENDING_SSS].includes(r.status)) return '';
	const m = Math.max(0, Math.ceil((end - now) / 60000));
	return `Expires ${fmt(end)} · ${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h ${m % 60}m remaining`;
}

export function closureStep(r, role) {
	if (!r || r.closedAt || r.deletedAt) return null;
	if (!(r.status === 'Active' || r.closureReason === 'Validity Expired')) return null;
	if (role === 'subcontractor' && !r.closureRequestedAt) return 'request';
	if (role === 'engineer' && r.closureRequestedAt) return 'confirm';
	return null;
}

export function newPermitNo(type, day) {
	const code = type === 'High Risk' ? 'HR' : type === 'Client' ? 'CL' : 'GEN';
	return `PTW-${code}-${String(day).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
}