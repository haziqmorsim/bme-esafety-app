import { derived, get, writable } from 'svelte/store';
import { browser } from '$app/environment';
import { getSupabase } from '$lib/supabase';
import { hasAdminDepartment } from '$lib/admin';
import { appSettings } from '$lib/settings';
import { userType } from '$lib/she/access';
import { fromStored } from '$lib/she/stored-values';

export const ALL_SITES = 'All Sites';
export const ALL_AREAS = 'All Areas';
export const SHE_ROLES = ['Viewer', 'Submitter', 'Site Admin', 'SHE Admin', 'Subcontractor', 'Project Engineer'];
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
	const full = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim();
	return full || profile?.nickname || profile?.email || fallback;
}

const FULL_COLUMNS =
	'id, email, first_name, last_name, nickname, department, position, hse_role, hse_sites, hse_areas';
const BASIC_COLUMNS = 'id, email, first_name, last_name, nickname, department, position';

export async function loadSheProfile(user) {
	if (!user) {
		sheProfile.set(null);
		return null;
	}
	const supabase = getSupabase();
	if (!supabase) return null;

	let { data, error } = await supabase.from('profiles').select(FULL_COLUMNS).eq('id', user.id).maybeSingle();
	if (error) {
		({ data, error } = await supabase.from('profiles').select(BASIC_COLUMNS).eq('id', user.id).maybeSingle());
	}

	const row = data ?? {};
	const adminDept = hasAdminDepartment(row.department);
	const role = SHE_ROLES.includes(fromStored(row.hse_role)) ? fromStored(row.hse_role) : 'Submitter';
	const portal = PTW_PORTAL_ROLES.includes(role);
	const profile = {
		id: user.id,
		email: row.email ?? user.email ?? '',
		firstName: row.first_name ?? '',
		lastName: row.last_name ?? '',
		name: displayName(row, user.email ?? 'User'),
		department: row.department ?? [],
		position: row.position ?? '',
		role: adminDept && role !== 'SHE Admin' && !portal ? 'SHE Admin' : role,
		rawRole: role,
		isAdmin: (adminDept && !portal) || role === 'SHE Admin',
		isManager: (adminDept && !portal) || role === 'SHE Admin',
		isAdminDept: adminDept,
		isAdministration: adminDept && !portal,
		isHod: role === 'SHE Admin',
		isSiteAdmin: role === 'Site Admin',
		isSubcontractor: role === 'Subcontractor',
		isProjectEngineer: role === 'Project Engineer',
		isPortal: portal,
		canSubmit: role !== 'Viewer',
		sites: Array.isArray(row.hse_sites) ? row.hse_sites : [],
		areas: Array.isArray(row.hse_areas) ? row.hse_areas : []
	};
	profile.userType = userType(profile);
	sheProfile.set(profile);
	reconcileSelection();
	return profile;
}

export function clearSheProfile() {
	sheProfile.set(null);
}

export function canManage(profile, record) {
	if (!profile) return false;
	if (profile.isAdmin) return true;
	if (record?.createdBy && record.createdBy === profile.id) return true;
	if (profile.isSiteAdmin) return !profile.sites.length || profile.sites.includes(record?.site);
	return false;
}