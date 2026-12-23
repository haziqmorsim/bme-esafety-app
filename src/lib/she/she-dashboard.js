export const SECTION_LABELS = {
    A: 'Legal & CIDB',
	B: 'SHE Mgmt System',
	C: 'Site Control/Housekeeping',
	D: 'Working at Height',
	E: 'Lifting',
	F: 'Electrical',
	G: 'Confined Space',
	H: 'Excavation',
	I: 'Chemicals',
	J: 'Ergonomics',
	K: 'Noise',
	L: 'Plant & Machinery',
	M: 'PPE & Welfare',
	N: 'Emergency Prep',
	O: 'Incident Mgmt',
	P: 'Environmental'
};

export const LEVELS = ['Initial', 'Reactive', 'Defined', 'Managed', 'Optimised'];
export const DEPARTMENTS = ['Project', 'Special Project', 'Aftersales'];
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const TARGET = 80;

export const round1 = (x) => Math.round(x * 10) / 10;

export function levelOf(score) {
    const x = round1(score);
    return x < 50 ? 1 : x < 65 ? 2 : x < TARGET ? 3 : x < 96 ? 4 : 5;
}

export function departmentOf(type) {
    const t = String(type ?? '').trim();
    if (!t) return 'Not set';
    if (/^af(t)?er[\s-]*sales$/i.test(t)) return 'Aftersales';
	if (/^special(\s*project)?$/i.test(t)) return 'Special Project';
	if (/^(normal|project|core project)$/i.test(t)) return 'Project';
    return t;
}

export function scoreAudit(audit) {
    const count = { Yes: 0, Partial: 0, No: 0 };
    const findings = {};
    const items = audit.items ?? [];
    for (const item of items) {
        if (count[item?.status] === undefined) continue;
        count[item.status]++;
        if (item.status !== 'Yes') {
            const section = String(item.section ?? '').trim().charAt(0).toUpperCase();
            findings[section] = (findings[section] ?? 0) + 1;
        }
    }
    if (!items.length) {
        for (const key of Object.keys(count)) count[key] = Number(audit.summary?.[key]) || 0;
    }
    const applicable = count.Yes + count.Partial + count.No;
    return {
        score: applicable ? ((count.Yes + count.Partial * 0.5) / applicable) * 100 : null,
        total: count.Partial + count.No,
        findings
    };
}

export function auditRows(audits, projects) {
    const byCode = new Map(projects.filter((p) => p.code).map((p) => [p.code, p]));
    const byName = new Map(projects.map((p) => [p.name, p]));
    return (audits ?? [])
        .filter((a) => a.date)
        .map((a) => {
            const project = byCode.get(a.linked?.projectCode) ?? byName.get(a.project) ?? byName.get(a.site);
            const month = Number(String(a.date).slice(5, 7)) - 1;
            const id = project?.code || a.linked?.projectCode || project?.name || a.project || a.site || 'Unknown';
            return {
                ...scoreAudit(a),
                id,
                name: project?.name || a.project || a.site || '',
				dept: departmentOf(project?.type),
				location: project?.region || project?.location || 'Not set',
				date: String(a.date),
				createdAt: String(a.createdAt ?? ''),
				year: Number(String(a.date).slice(0, 4)),
				month,
				quarter: Math.floor(month / 3) + 1
            };
        });
}

export function average(rows) {
	const scored = rows.filter((r) => r.score != null);
	return scored.length ? scored.reduce((sum, r) => sum + r.score, 0) / scored.length : null;
}

function groupBy(rows, key) {
	const out = new Map();
	for (const row of rows) {
		if (!out.has(row[key])) out.set(row[key], []);
		out.get(row[key]).push(row);
	}
	return out;
}

export function summarise(rows) {
	const sites = [...groupBy(rows, 'id')].map(([id, list]) => {
		const ordered = list
			.filter((r) => r.score != null)
			.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
		const quarters = groupBy(list, 'quarter');
		return {
			id,
			name: list[0].name,
			dept: list[0].dept,
			location: list[0].location,
			score: average(list),
			quarters: [1, 2, 3, 4].map((q) => average(quarters.get(q) ?? [])),
			change: ordered.length > 1 ? ordered.at(-1).score - ordered[0].score : null
		};
	});
	sites.sort((a, b) => (a.score ?? 101) - (b.score ?? 101) || String(a.id).localeCompare(String(b.id)));
	const scoredSites = sites.filter((s) => s.score != null);

	const findings = {};
	for (const row of rows) {
		for (const [section, n] of Object.entries(row.findings)) findings[section] = (findings[section] ?? 0) + n;
	}

	const months = groupBy(rows, 'month');
	const depts = groupBy(rows, 'dept');
	const quarters = groupBy(rows, 'quarter');
	const otherDepts = [...depts.keys()].filter((d) => !DEPARTMENTS.includes(d)).sort();

	return {
		sites,
		audits: rows.length,
		overall: average(rows),
		belowTarget: scoredSites.filter((s) => round1(s.score) < TARGET).length,
		totalFindings: rows.reduce((sum, r) => sum + r.total, 0),
		months: MONTHS.map((_, m) => average(months.get(m) ?? [])),
		top: Object.entries(findings)
			.map(([section, count]) => ({ label: SECTION_LABELS[section] ?? section, count }))
			.sort((a, b) => b.count - a.count)
			.slice(0, 8),
		levels: LEVELS.map((_, i) => scoredSites.filter((s) => levelOf(s.score) === i + 1).length),
		departments: [...DEPARTMENTS, ...otherDepts]
			.map((label) => ({ label, score: average(depts.get(label) ?? []) }))
			.filter((d) => d.score != null),
		quarters: [1, 2, 3, 4]
			.map((q) => ({ label: `Q${q}`, score: average(quarters.get(q) ?? []) }))
			.filter((q) => q.score != null)
	};
}