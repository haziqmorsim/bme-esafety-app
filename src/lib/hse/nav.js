import LayoutDashboard from '@lucide/svelte/icons/layout-dashboard';
import FolderKanban from '@lucide/svelte/icons/folder-kanban';
import BadgeCheck from '@lucide/svelte/icons/badge-check';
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
import Plane from '@lucide/svelte/icons/plane';
import FilePenLine from '@lucide/svelte/icons/file-pen-line';
import Receipt from '@lucide/svelte/icons/receipt';
import Wallet from '@lucide/svelte/icons/wallet';
import Inbox from '@lucide/svelte/icons/inbox';
import BriefcaseBusiness from '@lucide/svelte/icons/briefcase-business';
import Stamp from '@lucide/svelte/icons/stamp';
import ListChecks from '@lucide/svelte/icons/list-checks';
import BookOpenCheck from '@lucide/svelte/icons/book-open-check';
import Wrench from '@lucide/svelte/icons/wrench';
import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
import Download from '@lucide/svelte/icons/download';
import DatabaseBackup from '@lucide/svelte/icons/database-backup';
import KeyRound from '@lucide/svelte/icons/key-round';
import UserCog from '@lucide/svelte/icons/user-cog';
import Settings from '@lucide/svelte/icons/settings';
import LayoutGrid from '@lucide/svelte/icons/layout-grid';
import History from '@lucide/svelte/icons/history';
import CalendarDays from '@lucide/svelte/icons/calendar-days';

export const NAV = [
	{ href: '/', label: 'Dashboard', icon: LayoutDashboard, group: 'WORKSPACE', keywords: ['dashboard', 'home', 'overview', 'papan pemuka', 'utama'] },
	{ href: '/projects', label: 'Project Management', icon: FolderKanban, admin: true, keywords: ['project management', 'projects', 'project command centre', 'pengurusan projek'] },
	{ href: '/sss-certification', label: 'SSS/SHO Certification Register', icon: BadgeCheck, admin: true, keywords: ['sss certification', 'sho certification', 'certification register', 'cidb', 'validity'] },
	{
		href: '/hse/tbm',
		label: 'Toolbox Meeting',
		icon: Users,
		group: 'FIELD OPERATIONS',
		deadline: 'tbm',
		keywords: ['toolbox', 'tbm', 'tool box', 'manhour', 'manpower', 'mesyuarat', 'taklimat'],
		children: [
			{ href: '/hse/ptw', label: 'Permit To Work (PTW)', icon: FileBadge, keywords: ['permit', 'ptw', 'permit to work', 'permit kerja'] }
		]
	},
	{ href: '/hse/ppe', label: 'Weekly PPE Checklist', icon: HardHat, deadline: 'ppe', keywords: ['ppe', 'personal protective', 'helmet', 'harness', 'weekly ppe', 'kelengkapan'] },
	{ href: '/hse/hkp', label: 'Housekeeping Inspection', icon: BrushCleaning, deadline: 'hkp', keywords: ['hkp', 'housekeeping', 'kebersihan', 'kemas'] },
	{ href: '/hse/calendar-view', label: 'Calendar View', icon: CalendarDays, keywords: ['calendar', 'calendar view', 'working day', 'working days', 'submission status', 'holiday', 'holidays', 'kalendar', 'hari bekerja', 'cuti'] },
	{ href: '/submission-history', label: 'Submission History', icon: History, hidden: true, keywords: ['submission history', 'my submissions', 'history', 'past submissions', 'sejarah', 'penghantaran saya'] },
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
	{ href: '/hse/inspection', label: 'HSE Inspection', icon: ClipboardCheck, deadline: 'inspection', keywords: ['inspection', 'checklist', 'forklift', 'crane', 'grinder', 'welding', 'harness inspection', 'first aid', 'spill kit', 'pemeriksaan'] },
	{ href: '/hse/training', label: 'HSE Training', icon: GraduationCap, deadline: 'training', keywords: ['training', 'course', 'niosh', 'induction', 'latihan'] },
	{ href: '/hse/she-audit', label: 'SHE Audit', icon: ShieldCheck, deadline: 'she-audit', keywords: ['she audit', 'audit checklist', 'monthly audit', 'audit'] },
	{ href: '/hse/monthly-report', label: 'HSE Monthly Report', icon: FileChartColumn, group: 'REPORTING & MANAGEMENT', keywords: ['monthly report', 'report generator', 'ltifr report', 'she monthly report', 'laporan bulanan'] },
	{
		href: '/travel',
		label: 'Travels & Claims',
		icon: Plane,
		keywords: ['travel', 'claims', 'perjalanan', 'tuntutan'],
		children: [
			{
				href: '/travel/applications',
				label: 'Applications',
				icon: FilePenLine,
				keywords: ['travel applications', 'permohonan'],
				children: [
					{ href: '/travel/trf', label: 'Travel Requisition Form', icon: Plane, keywords: ['trf', 'travel requisition', 'travel request', 'business trip'] },
					{ href: '/travel/claims', label: 'Claims', icon: Receipt, keywords: ['claim', 'site allowance', 'mileage', 'toll', 'tuntutan'] },
					{ href: '/travel/sss-expenses', label: 'SSS Expenses Request', icon: Wallet, keywords: ['sss expenses', 'sss expense', 'room rental', 'home leave', 'flight'] },
					{ href: '/travel/my-submissions', label: 'My Submissions', icon: Inbox, keywords: ['my travel submissions', 'my claims', 'travel status'] }
				]
			},
			{
				href: '/travel/management',
				label: 'Management',
				icon: BriefcaseBusiness,
				admin: true,
				keywords: ['travel management'],
				children: [
					{ href: '/travel/approvals', label: 'Approval Centre', icon: Stamp, admin: true, keywords: ['approval centre', 'approve travel', 'approve claim', 'hod approval'] },
					{ href: '/travel/processing', label: 'Administration Processing', icon: ListChecks, admin: true, keywords: ['administration processing', 'process claim', 'processing'] },
					{ href: '/travel/register', label: 'Travels & Claims Register', icon: BookOpenCheck, admin: true, keywords: ['travel register', 'claims register', 'export travel'] },
					{ href: '/travel/history', label: 'Approval & Deletion History', icon: History, admin: true, keywords: ['approval history', 'deletion history'] }
				]
			}
		]
	},
	{
		href: '/tools',
		label: 'Additional Tools',
		icon: Wrench,
		group: 'SYSTEM TOOLS',
		keywords: ['additional tools', 'tools'],
		children: [
			{ href: '/tools/hazards', label: 'Hazard Database & Review', icon: TriangleAlert, keywords: ['hazard database', 'hazard review', 'hazards', 'suggestion', 'approve hazard'] },
			{ href: '/tools/export', label: 'Data Export Centre', icon: Download, keywords: ['export', 'download', 'excel', 'csv', 'pdf'] },
			{ href: '/tools/audit', label: 'Audit, Backup & Setup', icon: DatabaseBackup, keywords: ['backup', 'restore', 'audit trail', 'setup'] },
			{ href: '/tools/access', label: 'Admin — Access Control', icon: KeyRound, admin: true, keywords: ['access control', 'sites', 'areas', 'roles', 'permission'] },
			{ href: '/admin/user-information', label: 'Admin — User Management', icon: UserCog, admin: true, adminDept: true, keywords: ['user information', 'users', 'staff list', 'edit user', 'add user'] },
			{ href: '/admin/settings', label: 'Settings', icon: Settings, admin: true, keywords: ['settings', 'deadline settings', 'announcement', 'session timeout', 'tetapan'] },
			{ href: '/tools/legacy-forms', label: 'Legacy e-Forms', icon: LayoutGrid, keywords: ['legacy', 'e-form', 'claim', 'e-scf', 'staff claim', 'calendar', 'old menu', 'main menu'] }
		]
	}
];

export const PORTAL_NAV = [
	{ href: '/hse/ptw', label: 'Permit To Work (PTW)', icon: FileBadge, group: 'PTW PORTAL', keywords: ['permit', 'ptw', 'permit to work', 'permit kerja'] }
];

function flatten(items, parent = null) {
	return items.flatMap((item) => [{ ...item, parent }, ...flatten(item.children ?? [], item)]);
}

export const NAV_FLAT = flatten(NAV);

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

function allowed(item, isAdmin, isAdminDept) {
	return (!item.admin || isAdmin) && (!item.adminDept || isAdminDept);
}

// Items flagged `hidden` stay routable and searchable but are not listed in the sidebar.
function prune(items, isAdmin, isAdminDept) {
	return items
		.filter((item) => !item.hidden && allowed(item, isAdmin, isAdminDept))
		.map((item) => ({ ...item, children: prune(item.children ?? [], isAdmin, isAdminDept) }));
}

export function navFor(isAdmin, isAdminDept = false, isPortal = false) {
	if (isPortal) return PORTAL_NAV.map((item) => ({ ...item, children: [] }));
	return prune(NAV, isAdmin, isAdminDept);
}

export function canOpen(pathname, profile) {
	if (!profile) return true;
	if (profile.isPortal) return pathname === '/hse/ptw' || pathname.startsWith('/hse/ptw/');
	const item = findNav(pathname);
	if (!item) return true;
	for (let x = item; x; x = x.parent ? NAV_FLAT.find((n) => n.href === x.parent.href) : null) {
		if (!allowed(x, profile.isAdmin, profile.isAdminDept)) return false;
	}
	return true;
}