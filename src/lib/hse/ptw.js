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

export function liftingDocsFor(tonnes) {
    return [...LIFTING_DOCS, ...(Number(tonnes) >= 5 ? HEAVY_LIFT_DOCS : [])];
}

export function permitExpiry(r) {
    const type = String(r?.type ?? '').toLowerCase().replace(/[^a-z]/g, '');
    const hours = type === 'general' ? 168 : type === 'highrisk' ? 24 : 0;
    const at = Date.parse(r?.reviewedAt);
    const end = Date.parse(r?.vto);
    if (!r?.engineerSignature || !r?.contractorSignature) return NaN;
    if (!hours || !Number.isFinite(at)) return Number.isFinite(end) ? end : NaN;
    return Math.min(at + hours * 3600000, Number.isFinite(end) ? end : Infinity);
}

export function shouldExpire(r, now = Date.now()) {
    const end = permitExpiry(r);
    return r?.status === 'Active' && !r.closureReason && Number.isFinite(end) && now >= end;
}

export function permitStatus(r, now = Date.now()) {
    if (r.closureReason === 'Validity Expired') return 'Expired / Closed';
    if (r.status === 'Closed') return 'Closed';
    if (!r.contractorSignature || !r.engineerSignature) {
        if (r.status === 'Declined') return 'Declined';
        if (r.contractorSignature) return 'Pending Project Engineer';
        return 'Unverified legacy permit';
    }
    if (now < Date.parse(r.vfrom)) return 'Approved — not yet valid';
    if (now >= permitExpiry(r)) return 'Expired';
    return 'Approved — within validity period';
}

export const STATUS_FILTERS = ['All', 'Pending Project Engineer', 'Approved', 'Declined', 'Expired', 'Closed', 'Unverified legacy permit'];

export function statusTone(text) {
    if (/^Approved — within/.test(text)) return 'ok';
	if (/Pending|not yet/.test(text)) return 'warn';
	if (/Declined|Expired/.test(text)) return 'bad';
	return 'info';
}

export function countdown(r, now = Date.now(), fmt = (t) => new Date(t).toLocaleString()) {
    const end = permitExpiry(r);
    if (!Number.isFinite(end)) return '';
    if (r.closureReason === 'Validity Expired') return `Expired / Closed — ${fmt(end)}`;
    if (r.status !== 'Active') return '';
    const m = Math.max(0, Math.ceil((end - now) / 60000));
    return `Expires ${fmt(end)} · ${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h ${m % 60}m remaining`;
}

export function newPermitNo(type, day) {
    const code = type === 'High Risk' ? 'HR' : type === 'Client' ? 'CL' : 'GEN';
    return `PTW-${code}-${String(day).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
}