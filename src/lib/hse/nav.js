import LayoutDashboard from '@lucide/svelte/icons/layout-dashboard';
import Users from '@lucide/svelte/icons/users';
import FileBadge from '@lucide/svelte/icons/file-badge';
import HardHat from '@lucide/svelte/icons/hard-hat';
import BrushCleaning from '@lucide/svelte/icons/brush-cleaning';
import ClipboardList from '@lucide/svelte/icons/clipboard-list';
import Siren from '@lucide/svelte/icons/siren';
import OctagonX from '@lucide/svelte/icons/octagon-x';
import Eye from '@lucide/svelte/icons/eye';
import ClipboardCheck from '@lucide/svelte/icons/clipboard-check';
import GraduationCap from '@lucide/svelte/icons/graduation-cap';
import ShieldCheck from '@lucide/svelte/icons/shield-check';
import FileChartColumn from '@lucide/svelte/icons/file-chart-column';
import Wrench from '@lucide/svelte/icons/wrench';
import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
import Download from '@lucide/svelte/icons/download';
import DatabaseBackup from '@lucide/svelte/icons/database-backup';
import KeyRound from '@lucide/svelte/icons/key-round';
import UserCog from '@lucide/svelte/icons/user-cog';
import Settings from '@lucide/svelte/icons/settings';
import LayoutGrid from '@lucide/svelte/icons/layout-grid';
import History from '@lucide/svelte/icons/history';

export const NAV = [
	{ href: '/', label: 'Dashboard', icon: LayoutDashboard, keywords: ['dashboard', 'home', 'overview', 'papan pemuka', 'utama'] },
	{
		href: '/hse/tbm',
		label: 'Toolbox Meeting',
		icon: Users,
		deadline: 'tbm',
		keywords: ['toolbox', 'tbm', 'tool box', 'manhour', 'manpower', 'mesyuarat'],
		children: [
			{ href: '/hse/ptw', label: 'Permit To Work (PTW)', icon: FileBadge, keywords: ['permit', 'ptw', 'permit to work', 'permit kerja'] }
		]
	},
	{ href: '/hse/ppe', label: 'Daily PPE Checklist', icon: HardHat, deadline: 'ppe', keywords: ['ppe', 'personal protective', 'helmet', 'harness', 'kelengkapan'] },
	{ href: '/hse/hkp', label: 'Housekeeping', icon: BrushCleaning, deadline: 'hkp', keywords: ['hkp', 'kebersihan', 'kemas'] },
	{ href: '/submission-history', label: 'Submission History', icon: History, keywords: ['submission history', 'my submissions', 'history', 'past submissions', 'sejarah', 'penghantaran saya'] },
	{
		href: '/hse/report-day',
		label: 'Report of the Day',
		icon: ClipboardList,
		keywords: ['report of the day', 'daily report', 'laporan harian'],
		children: [
			{ href: '/hse/incident', label: 'Incident / Accident Investigation Report', icon: Siren, keywords: ['incident', 'accident', 'near miss', 'injury', 'lti', 'kemalangan', 'insiden'] },
			{ href: '/hse/swo', label: 'Stop Work Order (SWO)', icon: OctagonX, keywords: ['stop work', 'swo', 'henti kerja', 'pemberhentian'] },
			{ href: '/hse/uauc', label: 'UAUC Observation Report', icon: Eye, keywords: ['uauc', 'unsafe act', 'unsafe condition', 'observation', 'rectification'] }
		]
	},
	{ href: '/hse/inspection', label: 'HSE Inspection', icon: ClipboardCheck, deadline: 'inspection', keywords: ['inspection', 'checklist', 'forklift', 'crane', 'grinder', 'welding', 'harness inspection', 'pemeriksaan'] },
	{ href: '/hse/training', label: 'HSE Training', icon: GraduationCap, deadline: 'training', keywords: ['training', 'course', 'niosh', 'induction', 'latihan'] },
	{ href: '/hse/she-audit', label: 'SHE Audit', icon: ShieldCheck, deadline: 'she-audit', keywords: ['she audit', 'audit checklist', 'monthly audit', 'audit'] },
	{ href: '/hse/monthly-report', label: 'HSE Monthly Report', icon: FileChartColumn, keywords: ['monthly report', 'report generator', 'ltifr report', 'laporan bulanan'] },
	{
		href: '/tools',
		label: 'Additional Tools',
		icon: Wrench,
		keywords: ['additional tools', 'tools'],
		children: [
			{ href: '/tools/hazards', label: 'Hazard Database & Review', icon: TriangleAlert, keywords: ['hazard database', 'hazard review', 'hazards', 'suggestion', 'approve hazard'] },
			{ href: '/tools/export', label: 'Data Export Centre', icon: Download, keywords: ['export', 'download', 'excel', 'csv', 'pdf'] },
			{ href: '/tools/audit', label: 'Audit, Backup & Setup', icon: DatabaseBackup, keywords: ['backup', 'restore', 'audit trail', 'setup'] },
			{ href: '/tools/access', label: 'Admin — Access Control', icon: KeyRound, admin: true, keywords: ['access control', 'sites', 'areas', 'roles', 'permission'] },
			{ href: '/admin/user-information', label: 'User Information Management', icon: UserCog, admin: true, adminDept: true, keywords: ['user information', 'users', 'staff list', 'edit user', 'add user'] },
			{ href: '/admin/settings', label: 'Settings', icon: Settings, admin: true, keywords: ['settings', 'deadline settings', 'announcement', 'session timeout', 'tetapan'] },
			{ href: '/tools/legacy-forms', label: 'Legacy e-Forms', icon: LayoutGrid, keywords: ['legacy', 'e-form', 'claim', 'e-scf', 'staff claim', 'calendar', 'old menu', 'main menu'] }
		]
	}
];

export const NAV_FLAT = NAV.flatMap((item) => [
	{ ...item, parent: null },
	...(item.children ?? []).map((child) => ({ ...child, parent: item }))
]);

function matches(href, pathname) {
	if (href === '/') return pathname === '/';
	return pathname === href || pathname.startsWith(href + '/');
}

export function findNav(pathname) {
	let best = null;
	for (const item of NAV_FLAT) {
		if (matches(item.href, pathname) && (!best || item.href.length > best.href.length)) best = item;
	}
	return best;
}

export function isActive(href, pathname) {
	return matches(href, pathname);
}

export function navFor(isAdmin, isAdminDept = false) {
	return NAV.map((item) => ({
		...item,
		children: (item.children ?? []).filter(
			(child) => (!child.admin || isAdmin) && (!child.adminDept || isAdminDept)
		)
	}));
}