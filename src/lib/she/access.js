const CHECKS = {
    manager: (p) => Boolean(p.isManager),
    administration: (p) => Boolean(p.isAdministration),
    hod: (p) => Boolean(p.isHod),
    staff: (p) => !p.isPortal && Boolean(p.isManager || p.canSubmit),
    submitter: (p) => !p.isPortal && Boolean(p.canSubmit)
};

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