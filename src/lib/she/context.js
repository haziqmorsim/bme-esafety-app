import { derived, get, writable } from 'svelte/store';
import { browser } from '$app/environment';
import { getSupabase } from '$lib/supabase';
import { hasAdminDepartment } from '$lib/admin';
import { appSettings } from '$lib/settings';
import { accessRole, userType } from '$lib/she/access';
import { fromStored } from '$lib/she/stored-values';

export const ALL_SITES = 'All Sites';
export const ALL_AREAS = 'All Areas';
export const DEVELOPER = 'Developer';
export const SHE_ROLES = ['Viewer', 'Submitter', 'Site Admin', 'SHE Admin', 'Subcontractor', 'Project Engineer', DEVELOPER];
export const VIEW_AS_ROLES = ['SHE Admin', 'Site Admin', 'Project Engineer', 'Subcontractor', 'Submitter', 'Viewer'];
export const PTW_PORTAL_ROLES = ['Subcontractor', 'Project Engineer'];

export const sheProfile = writable(null);

function persisted(key, initial) {
	let start = initial;
	if (browser) {
		try {
			start = localStorage.getItem(key) ?? initial;
		} catch {
			// storage blocked
		}
	}
	const store = writable(start);
	if (browser) {
		store.subscribe((value) => {
			try {
				localStorage.setItem(key, value);
			} catch {
				// storage blocked
			}
		});
	}
	return store;
}

export const selectedSite = persisted('bme-hse-site', ALL_SITES);
export const selectedArea = persisted('bme-hse-area', ALL_AREAS);

export const projectList = writable([]);

function isCurrent(start, end, day) {
	return (!start || String(start).slice(0, 10) <= day) && (!end || String(end).slice(0, 10) >= day);
}

export function assignedTo(project, profile, day = new Date().toISOString().slice(0, 10)) {
	if (!project || !profile) return false;
	const name = String(profile.name ?? '').trim().toLowerCase();
	const people = [
		...(project.people ?? []),
		...(project.additional ?? []).map((p) => ({ ...p, role: 'Additional' }))
	];
	return people.some(
		(p) =>
			((p.profileId && p.profileId === profile.id) || (name && String(p.name ?? '').trim().toLowerCase() === name)) &&
			isCurrent(p.start, p.end, day)
	);
}

export const projectOptions = derived([projectList, sheProfile, appSettings], ([$projects, $profile, $settings]) => {
	const list = $projects.length
		? $projects.filter((p) => p.status !== 'Completed')
		: ($settings.hse_sites ?? []).map((name) => ({ id: name, code: '', name, people: [], additional: [] }));
	if (!$profile || $profile.isAdmin) return list;
	const allowed = list.filter((p) => assignedTo(p, $profile) || ($profile.sites ?? []).includes(p.name));
	return allowed.length ? allowed : list;
});

export const siteOptions = derived(projectOptions, ($options) => [...new Set($options.map((p) => p.name))]);

export const areaOptions = derived([appSettings, sheProfile], ([$settings, $profile]) => {
	const all = $settings.hse_areas ?? [];
	if (!$profile || $profile.isAdmin || !$profile.areas?.length) return all;
	const allowed = all.filter((area) => $profile.areas.includes(area));
	return allowed.length ? allowed : all;
});

export function reconcileSelection() {
	if (!get(projectList).length) return;
	const sites = get(siteOptions);
	const areas = get(areaOptions);
	const site = get(selectedSite);
	const area = get(selectedArea);
	if (site !== ALL_SITES && !sites.includes(site)) selectedSite.set(sites.length === 1 ? sites[0] : ALL_SITES);
	else if (site === ALL_SITES && sites.length === 1 && !get(sheProfile)?.isManager && get(projectList).some((p) => p.name === sites[0])) {
		selectedSite.set(sites[0]);
	}
	if (area !== ALL_AREAS && !areas.includes(area)) selectedArea.set(ALL_AREAS);
}

export function displayName(profile, fallback = '') {
	const full = String(profile?.full_name ?? '').trim();
	return full || profile?.nickname || profile?.email || fallback;
}

const BASIC_COLUMNS = 'id, email, full_name, nickname, department, position';
const FULL_COLUMNS = `${BASIC_COLUMNS}, hse_role, hse_sites, hse_areas`;
const COLUMN_SETS = [`${FULL_COLUMNS}, is_developer, employee_no`, `${FULL_COLUMNS}, is_developer`, FULL_COLUMNS, BASIC_COLUMNS];

const VIEW_AS_KEY = 'bme-view-as';

function savedViewAs() {
	try {
		const role = sessionStorage.getItem(VIEW_AS_KEY);
		return VIEW_AS_ROLES.includes(role) ? role : '';
	} catch {
		return '';
	}
}

export function setViewAs(role) {
	try {
		if (VIEW_AS_ROLES.includes(role)) sessionStorage.setItem(VIEW_AS_KEY, role);
		else sessionStorage.removeItem(VIEW_AS_KEY);
	} catch {
		// storage blocked
	}
	location.reload();
}

export function roleOf(row) {
	const role = SHE_ROLES.includes(fromStored(row?.hse_role)) ? fromStored(row.hse_role) : 'Submitter';
	const admin = role === 'SHE Admin' || (hasAdminDepartment(row?.department) && !PTW_PORTAL_ROLES.includes(role));
	return row?.is_developer && admin ? DEVELOPER : role;
}

export function roleProfile(role) {
	if (role === 'Administration') return roleFlags('Submitter', true);
	if (role === DEVELOPER) return { ...roleFlags('SHE Admin', false), isDeveloper: true };
	return roleFlags(role, false);
}

export async function loadRoleAccess() {
	const { data, error } = await getSupabase().from('hse_role_access').select('role, pages');
	if (error) throw error;
	return Object.fromEntries((data ?? []).map((r) => [r.role, r.pages ?? {}]));
}

function roleFlags(role, adminDept) {
	const portal = PTW_PORTAL_ROLES.includes(role);
	const admin = (adminDept && !portal) || role === 'SHE Admin';
	return {
		role: admin ? 'SHE Admin' : role,
		rawRole: role,
		isAdmin: admin,
		isManager: admin,
		isAdminDept: adminDept,
		isAdministration: adminDept && !portal,
		isHod: role === 'SHE Admin',
		isSiteAdmin: role === 'Site Admin',
		isSubcontractor: role === 'Subcontractor',
		isProjectEngineer: role === 'Project Engineer',
		isPortal: portal,
		canSubmit: role !== 'Viewer'
	};
}

export async function loadSheProfile(user) {
	if (!user) {
		sheProfile.set(null);
		return null;
	}
	const supabase = getSupabase();
	if (!supabase) return null;

	const roleAccess = loadRoleAccess().catch(() => ({}));
	let data = null;
	for (const columns of COLUMN_SETS) {
		const result = await supabase.from('profiles').select(columns).eq('id', user.id).maybeSingle();
		data = result.data;
		if (!result.error) break;
	}

	const row = data ?? {};
	const isDeveloper = roleOf(row) === DEVELOPER;
	const own = roleFlags(isDeveloper ? 'SHE Admin' : roleOf(row), hasAdminDepartment(row.department));
	const canViewAs = isDeveloper || own.isAdmin;
	const ownRole = isDeveloper ? DEVELOPER : own.isAdministration ? 'Administration' : 'SHE Admin';
	const saved = canViewAs ? savedViewAs() : '';
	const viewAs = saved === ownRole ? '' : saved;
	const flags = viewAs ? roleFlags(viewAs, false) : own;
	const profile = {
		id: user.id,
		email: row.email ?? user.email ?? '',
		fullName: row.full_name ?? '',
		name: displayName(row, user.email ?? 'User'),
		department: row.department ?? [],
		position: row.position ?? '',
		employeeNo: String(row.employee_no ?? '').trim(),
		...flags,
		isDeveloper,
		canViewAs,
		ownRole,
		viewAs,
		sites: Array.isArray(row.hse_sites) ? row.hse_sites : [],
		areas: Array.isArray(row.hse_areas) ? row.hse_areas : []
	};
	profile.userType = userType(profile);
	profile.pageAccess = (await roleAccess)[accessRole(profile)] ?? {};
	sheProfile.set(profile);
	reconcileSelection();
	return profile;
}

export function clearSheProfile() {
	try {
		sessionStorage.removeItem(VIEW_AS_KEY);
	} catch {
		// storage blocked
	}
	sheProfile.set(null);
}

export function canManage(profile, record) {
	if (!profile) return false;
	if (profile.isAdmin) return true;
	if (record?.createdBy && record.createdBy === profile.id) return true;
	if (profile.isSiteAdmin) return !profile.sites.length || profile.sites.includes(record?.site);
	return false;
}