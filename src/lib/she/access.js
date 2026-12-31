const CHECKS = {
    manager: (p) => Boolean(p.isManager),
    administration: (p) => Boolean(p.isAdministration),
    hod: (p) => Boolean(p.isHod),
    sheAdmin: (p) => Boolean(p.isHod),
    staff: (p) => !p.isPortal && Boolean(p.isManager || p.canSubmit),
    submitter: (p) => !p.isPortal && Boolean(p.canSubmit),
    sss: (p) => p.role === 'Submitter'
};

export const ACCESS_ROLES = [
    { key: 'Administration', label: 'Administration', admin: true },
    { key: 'SHE Admin', label: 'SHE Admin', admin: true },
    { key: 'Developer', label: 'Developer', admin: true },
    { key: 'Site Admin', label: 'Site Admin' },
    { key: 'Submitter', label: 'Submitter (SSS)' },
    { key: 'Viewer', label: 'Viewer' }
];

const LOCKED = ['/', '/tools', '/tools/access'];
const ADMIN_ONLY = ['/admin/user-information', '/admin/settings', '/tools/legacy-forms', 'monthly-report-profiles', 'she-audit-results'];

export const CONTENTS = [
    { key: 'dashboard-trends', label: 'Dashboard — Incident Trends & Top Recurring Hazards', need: 'manager' },
    { key: 'form-charts', label: 'Form Pages — Performance Charts', need: 'manager' },
    { key: 'she-audit-dashboard', label: 'SHE Audit — Monthly Audit Dashboard', need: 'manager' },
    { key: 'she-audit-results', label: 'SHE Audit — Score & Recent Records', need: 'manager' },
    { key: 'monthly-report-form', label: 'SHE Monthly Report — Report Form', need: 'sss', roles: ['Submitter', 'Site Admin'] },
    { key: 'monthly-report-profiles', label: 'SHE Monthly Report — Site Safety Supervisor Report Profile', need: 'sheAdmin' },
    { key: 'monthly-report-charts', label: 'SHE Monthly Report — Charts', need: 'manager' }
];
const CONTENT = new Map(CONTENTS.map((x) => [x.key, x]));

export function accessRole(profile) {
    if (!profile || profile.isPortal) return '';
    if (profile.isDeveloper && !profile.viewAs) return 'Developer';
    if (profile.isHod) return 'SHE Admin';
    if (profile.isAdministration) return 'Administration';
    return profile.role;
}

export function isLocked(key, role) {
    if (LOCKED.includes(key)) return true;
    const only = CONTENT.get(key)?.roles;
    if (only && !only.includes(role)) return true;
    return ADMIN_ONLY.includes(key) && !ACCESS_ROLES.find((r) => r.key === role)?.admin;
}

export function isAllowed(key, need, profile) {
    const saved = profile?.pageAccess?.[key];
    if (typeof saved === 'boolean' && !isLocked(key, accessRole(profile))) return saved;
    return can(profile, need);
}

export function canSee(key, profile) {
    return Boolean(profile) && !profile.isPortal && isAllowed(key, CONTENT.get(key)?.need, profile);
}

export function can(profile, need) {
    if (!need || (Array.isArray(need) && !need.length)) return true;
    if (!profile) return false;
    const needs = Array.isArray(need) ? need : [need];
    return needs.some((n) => CHECKS[n]?.(profile) ?? false);
}

export function userType(profile) {
    if (!profile) return '';
    if (profile.isDeveloper && !profile.viewAs) return 'Developer';
    if (profile.isSubcontractor) return 'Subcontractor';
    if (profile.isProjectEngineer) return 'Project Engineer';
    if (profile.isAdministration) return 'Administration';
    if (profile.isManager) return 'SHE Manager';
    if (profile.isSiteAdmin) return 'Site Admin';
    if (profile.canSubmit) return 'SSS';
    return 'Viewer';
}

const SHARED = new Set(['haz']);

export function scopeRecords(key, list, profile) {
    const rows = list ?? [];
    if (!profile || SHARED.has(key) || key === 'ptw') return rows;
    if (profile.isManager) return rows;
    if (profile.isPortal) return [];
    if (!profile.canSubmit) return rows;
    return rows.filter((r) => (r.createdBy && r.createdBy === profile.id) || (profile.isSiteAdmin && (!profile.sites?.length || profile.sites.includes(r.site))));
}