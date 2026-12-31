import { get } from "svelte/store";
import { getSupabase } from "$lib/supabase";
import { projectList, reconcileSelection } from "./context";
import { friendlyError, logAudit } from "./data";

export const PROJECT_ROLES = [
    { key: 'project_engineer', label: 'Project Engineer' },
	{ key: 'project_site_supervisor', label: 'Project Site Supervisor' },
	{ key: 'site_safety_supervisor', label: 'Site Safety Supervisor' },
	{ key: 'contractor', label: 'Contractor' }
];

export const personOf = (project, key) => project?.people?.find((x) => x.key === key) ?? {};

export const PROJECT_STATUSES = [
    'Planning',
	'Factory',
	'Delivery',
	'Installation',
	'Mechanical Completion',
	'Commissioning',
	'On Hold',
	'Completed',
	'N/A'
];

export const PROJECT_TYPES = [
    'Normal',
    'Special Project',
    'After Sales'
];

const norm = (v) => String(v ?? '')
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ')
    .trim();

export function matchStatus(value) {
    return PROJECT_STATUSES.find((s) => norm(s) === norm(value)) ?? (value ? String(value) : '');
}

const matchType = (v) => (/^af(t)?er[\s-]*sales$/i.test(String(v ?? '').trim()) ? 'After Sales' : (v ?? ''));

const day = (v) => (v ? String(v).slice(0, 10) : '');

export function fromProjectRow(r) {
    return {
        id: r.id,
		code: r.project_id ?? '',
		name: r.project_name ?? '',
		type: matchType(r.project_type),
		status: matchStatus(r.status),
		region: r.region ?? '',
		location: r.location ?? '',
		start: day(r.start_date),
		end: day(r.end_date),
		cidbNotification: r.cidb_notification ?? '',
		oshcRegistration: r.oshc_registration ?? '',
		jkkp12: r.jkkp12 ?? '',
		people: PROJECT_ROLES.map((role) => ({
			role: role.label,
			key: role.key,
			name: r[`${role.key}_name`] ?? '',
			start: day(r[`${role.key}_start_date`]),
			end: day(r[`${role.key}_end_date`]),
			email: r[`${role.key}_email`] ?? ''
		})),
		additional: Array.isArray(r.additional_personnel)
			? r.additional_personnel.map((p) => ({
					designation: p?.designation ?? '',
					name: p?.name ?? '',
					profileId: p?.profile_id ?? '',
					start: day(p?.start),
					end: day(p?.end)
				}))
			: [],
		createdAt: r.created_at ?? null
    };
}

export function toProjectRow(p) {
    const row = {
        project_id: p.code.trim(),
		project_name: p.name.trim(),
		project_type: p.type || null,
		status: p.status || null,
		region: p.region || null,
		location: p.location || null,
		start_date: p.start || null,
		end_date: p.end || null,
		cidb_notification: p.cidbNotification?.trim() || null,
		oshc_registration: p.oshcRegistration?.trim() || null,
		jkkp12: p.jkkp12?.trim() || null,
		additional_personnel: (p.additional ?? [])
			.filter((a) => a.name?.trim())
			.map((a) => ({ designation: a.designation?.trim() || null, name: a.name.trim(), profile_id: a.profileId || null, start: a.start || null, end: a.end || null }))
    };
    PROJECT_ROLES.forEach((role) => {
        const person = personOf(p, role.key);
		row[`${role.key}_name`] = person.name?.trim() || null;
		row[`${role.key}_email`] = person.email?.trim() || null;
		row[`${role.key}_start_date`] = person.start || null;
		row[`${role.key}_end_date`] = person.end || null;
    });
    return row;
}

let loading = null;

export async function loadProjects({ force = false } = {}) {
    if (!force && get(projectList).length) return get(projectList);
    if (loading) return loading;
    const supabase = getSupabase();
    if (!supabase) return [];
    loading = (async () => {
        try {
            const rows = [];
            for (let from = 0; ; from += 1000) {
                const { data, error } = await supabase
                    .from('projects')
                    .select('*')
                    .order('project_id', { ascending: true })
                    .range(from, from + 999);
                if (error) throw error;
                rows.push(...(data ?? []));
                if (!data || data.length < 1000) break;
            }
            const list = rows.map(fromProjectRow);
            projectList.set(list);
            reconcileSelection();
            return list;
        } catch (error) {
            console.warn('Could not load projects', error);
            return get(projectList);
        } finally {
            loading = null;
        }
    })();
    return loading;
}

const NEW_COLUMNS = [
    'project_engineer_email',
    'project_site_supervisor_email',
    'contractor_name',
    'contractor_email',
    'contractor_start_date',
    'contractor_end_date'
];

export async function saveProject(project) {
    const supabase = getSupabase();
    if (!supabase) throw new Error('You are not signed in');
    const row = toProjectRow(project);
    const send = (values) => project.id
        ? supabase
            .from('projects')
            .update(values)
            .eq('id', project.id)
            .select('*')
        : supabase
            .from('projects')
            .insert(values)
            .select('*');
    let { data, error } = await send(row);
    if (error && NEW_COLUMNS.some((c) => (error.message ?? '').includes(c))) {
        if (NEW_COLUMNS.some((c) => row[c])) {
            throw new Error('The Contractor and email address fields are not set up yet. Run monthly_report_migration.sql in the Supabase SQL Editor.');
        }
        ({ data, error } = await send(Object.fromEntries(Object.entries(row).filter(([c]) => !NEW_COLUMNS.includes(c)))));
    }
    if (error && /cidb_notification|oshc_registration|jkkp12/.test(error.message ?? '')) {
        throw new Error('The CIDB / OSH-C / JKKP 12 fields are not set up yet. Run hse_v3_migration.sql in the Supabase SQL Editor.');
    }
    if (error) throw new Error(friendlyError(error));
    if (!data?.length) throw new Error('The project was not saved. Only admins can change projects.');
    const saved = fromProjectRow(data[0]);
    projectList.update((list) => project.id
        ? list.map((p) => (p.id === saved.id ? saved : p))
        : [...list, saved].sort((a, b) => a.code.localeCompare(b.code))
    );
    logAudit(project.id ? 'Updated project' : 'Created project', `project:${saved.id}`, `${saved.code} ${saved.name}`);
    return saved;
}

export async function deleteProject(project) {
    const supabase = getSupabase();
    if (!supabase) throw new Error('You are not signed in.');
    const { data, error } = await supabase
        .from('projects')
        .delete()
        .eq('id', project.id)
        .select('id');
    if (error) throw new Error(friendlyError(error));
    if (!data?.length) throw new Error('The project was not deleted. Only admins can delete projects.');
    projectList.update((list) => list.filter((p) => p.id !== project.id));
    logAudit('Deleted project', `project:${project.id}`, `${project.code} ${project.name}`);
}

export function projectLabel(p) {
    return [p.code, p.name].filter(Boolean).join(' — ');
}