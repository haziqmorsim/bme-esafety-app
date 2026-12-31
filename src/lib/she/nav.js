import LayoutDashboard from '@lucide/svelte/icons/layout-dashboard';
import FolderKanban from '@lucide/svelte/icons/folder-kanban';
import BadgeCheck from '@lucide/svelte/icons/badge-check';
import Users from '@lucide/svelte/icons/users';
import FileBadge from '@lucide/svelte/icons/file-badge';
import Database from '@lucide/svelte/icons/database';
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
import Rocket from '@lucide/svelte/icons/rocket';
import Toolbox from '@lucide/svelte/icons/toolbox';
import Ear from '@lucide/svelte/icons/ear';
import ShoppingCart from '@lucide/svelte/icons/shopping-cart';
import { isAllowed } from '$lib/she/access';

export const NAV = [
	{ href: '/', group: 'WORKSPACE', label: 'Dashboard', icon: LayoutDashboard, keywords: ['dashboard', 'home', 'overview', 'papan pemuka', 'utama'] },
	{ href: '/projects', label: 'Project Management', icon: FolderKanban, need: 'manager', keywords: ['project management', 'projects', 'project command centre', 'pengurusan projek', 'cidb', 'jkkp 12', 'osh-c'] },
	{ href: '/sss-certification', label: 'SSS/SHO Certification Register', icon: BadgeCheck, need: 'manager', keywords: ['sss certification', 'sho certification', 'certification register', 'cidb', 'validity'] },
	{
		href: '/she/deployment',
		label: 'SSS Deployment Management',
		icon: Rocket,
		need: 'staff',
		keywords: ['deployment', 'my deployment', 'mobilisation', 'mobilization', 'pre-deployment', 'readiness', 'checklist', 'penempatan']
	},
	{ href: '/she/calendar-view', label: 'Calendar View', icon: CalendarDays, keywords: ['calendar', 'calendar view', 'working day', 'working days', 'submission status', 'holiday', 'holidays', 'kalendar', 'hari bekerja', 'cuti'] },
	{ href: '/she/records', group: 'FIELD OPERATIONS', label: 'SHE e-Form Records', icon: Database, keywords: ['e-form records', 'records', 'site safety', 'e-form information', 'submitted forms', 'rekod'] },
	{
		href: '/she/tbm',
		label: 'Toolbox Meeting',
		icon: Toolbox,
		deadline: 'tbm',
		keywords: ['toolbox', 'tbm', 'tool box', 'manhour', 'manpower', 'mesyuarat', 'taklimat']
		// children: [
		// 	{ href: '/she/ptw', label: 'Permit To Work (PTW)', icon: FileBadge, keywords: ['permit', 'ptw', 'permit to work', 'permit kerja', 'sss verification', 'closure'] }
		// ]
	},
	{ href: '/she/hkp', label: 'Housekeeping Inspection', icon: BrushCleaning, deadline: 'hkp', keywords: ['hkp', 'housekeeping', 'kebersihan', 'kemas'] },
	{ href: '/she/ppe', label: 'Weekly PPE Checklist', icon: HardHat, deadline: 'ppe', keywords: ['ppe', 'personal protective', 'helmet', 'harness', 'weekly ppe', 'kelengkapan'] },
	{
		href: '/she/report-day',
		label: 'Report of the Day',
		icon: ClipboardList,
		keywords: ['report of the day', 'daily report', 'laporan harian'],
		children: [
			{ href: '/she/incident', label: 'Incident / Accident Investigation Report', icon: Siren, keywords: ['incident', 'accident', 'near miss', 'injury', 'lti', 'kemalangan', 'insiden'] },
			{ href: '/she/swo', label: 'Stop Work Order (SWO)', icon: OctagonX, keywords: ['stop work', 'swo', 'henti kerja', 'pemberhentian'] },
			{ href: '/she/uauc', label: 'UAUC Observation Report', icon: Eye, keywords: ['uauc', 'unsafe act', 'unsafe condition', 'observation', 'rectification'] }
		]
	},
	{ href: '/she/inspection', label: 'SHE Inspection', icon: ClipboardCheck, deadline: 'inspection', keywords: ['inspection', 'checklist', 'forklift', 'crane', 'grinder', 'welding', 'harness inspection', 'first aid', 'spill kit', 'pemeriksaan'] },
	{ href: '/she/training', label: 'SHE Training', icon: GraduationCap, deadline: 'training', keywords: ['training', 'course', 'niosh', 'induction', 'electrical', 'latihan'] },
	{ href: '/she/she-audit', label: 'SHE Audit', icon: ShieldCheck, deadline: 'she-audit', keywords: ['she audit', 'audit checklist', 'monthly audit', 'audit'] },
	{ href: '/she/noise-risk', label: 'Noise Risk Assessment', icon: Ear, keywords: ['noise', 'nra', 'noise risk assessment', 'excessive noise', 'hearing', 'dosh appendix 1', 'bunyi bising'] },
	{ href: '/she/monthly-report', group: 'REPORTING & MANAGEMENT', label: 'SHE Monthly Report', icon: FileChartColumn, keywords: ['monthly report', 'report generator', 'ltifr report', 'she monthly report', 'laporan bulanan'] },
	{ href: '/she/headcounts', label: 'Headcounts', icon: Users, need: 'manager', keywords: ['headcount', 'headcounts', 'osh stat', 'accident statistics', 'contractor headcount', 'average workers', 'manpower summary', 'esg'] },
	{ href: '/submission-history', label: 'Submission History', icon: History, hidden: true, keywords: ['submission history', 'my submissions', 'history', 'past submissions', 'sejarah', 'penghantaran saya'] },
	{ href: '/purchasing', group: 'EXPENDITURE', label: 'Purchasing', icon: ShoppingCart, need: 'manager', keywords: ['purchasing', 'purchase', 'supplier', 'tenancy', 'accommodation', 'rental', 'deposit', 'pembelian', 'penginapan'] },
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
				need: 'manager',
				keywords: ['travel management'],
				children: [
					{ href: '/travel/approvals', label: 'Approval Centre', icon: Stamp, need: ['hod', 'administration'], keywords: ['approval centre', 'approve travel', 'approve claim', 'hod approval'] },
					{ href: '/travel/processing', label: 'Administration Processing', icon: ListChecks, need: 'administration', keywords: ['administration processing', 'process claim', 'processing'] },
					{ href: '/travel/register', label: 'Travels & Claims Register', icon: BookOpenCheck, need: 'manager', keywords: ['travel register', 'claims register', 'export travel', 'hotel documents'] },
					{ href: '/travel/history', label: 'Approval & Deletion History', icon: History, need: ['hod', 'administration'], keywords: ['approval history', 'deletion history'] }
				]
			}
		]
	},
	{ href: '/tools/hazards', group: 'SYSTEM TOOLS', label: 'Hazard Database & Review', icon: TriangleAlert, need: 'sheAdmin', keywords: ['hazard database', 'hazard review', 'hazards', 'suggestion', 'approve hazard'] },
	{ href: '/tools/export', label: 'Data Export Centre', icon: Download, need: 'sheAdmin', keywords: ['export', 'download', 'excel', 'csv', 'pdf'] },
	{ href: '/tools/audit', label: 'Audit, Backup & Setup', icon: DatabaseBackup, need: 'sheAdmin', keywords: ['backup', 'restore', 'audit trail', 'setup'] },
	{ href: '/tools/access', label: 'Admin — Access Control', icon: KeyRound, need: 'sheAdmin', keywords: ['access control', 'sites', 'areas', 'roles', 'permission'] },
	{ href: '/admin/user-information', label: 'Admin — User Management', icon: UserCog, need: 'sheAdmin', keywords: ['user information', 'users', 'staff list', 'edit user', 'add user'] },
	{ href: '/admin/settings', label: 'Settings', icon: Settings, need: 'sheAdmin', keywords: ['settings', 'deadline settings', 'announcement', 'session timeout', 'tetapan'] },
	{ href: '/tools/legacy-forms', label: 'Legacy e-Forms', icon: LayoutGrid, need: 'sheAdmin', keywords: ['legacy', 'e-form', 'claim', 'e-scf', 'staff claim', 'calendar', 'old menu', 'main menu'] },
	{ href: '/tools', label: 'System Tools', icon: Wrench, need: 'sheAdmin', hidden: true, keywords: ['system tools', 'tools'] }
];

export const PORTAL_NAV = [
	{ href: '/she/ptw', label: 'Permit To Work (PTW)', icon: FileBadge, group: 'PTW PORTAL', keywords: ['permit', 'ptw', 'permit to work', 'permit kerja'] }
];

function flatten(items, parent = null) {
	return items.flatMap((item) => [{ ...item, parent }, ...flatten(item.children ?? [], item)]);
}

export const NAV_FLAT = flatten(NAV);

export const isListed = (href) => NAV_FLAT.some((item) => item.href === href.split('?')[0]);

export const TOOLS = NAV.filter((item) => item.href.startsWith('/tools/') || item.href.startsWith('/admin/'));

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

function allowed(item, profile) {
	return isAllowed(item.href, item.need, profile);
}

function prune(items, profile) {
	return items
		.filter((item) => !item.hidden && allowed(item, profile))
		.map((item) => ({ ...item, children: prune(item.children ?? [], profile) }));
}

export function navFor(profile) {
	if (!profile) return [];
	if (profile.isPortal) return PORTAL_NAV.map((item) => ({ ...item, children: [] }));
	const shown = [];
	let group;
	for (const item of NAV) {
		group = item.group ?? group;
		if (item.hidden || !allowed(item, profile)) continue;
		shown.push({ ...item, group, children: prune(item.children ?? [], profile) });
		group = undefined;
	}
	return shown;
}

export function reachable(profile) {
	return NAV_FLAT.filter((item) => canOpen(item.href, profile));
}

export function canOpen(pathname, profile) {
	if (!profile) return true;
	if (profile.isPortal) return pathname === '/she/ptw' || pathname.startsWith('/she/ptw/');
	const item = findNav(pathname);
	if (!item) return true;
	for (let x = item; x; x = x.parent ? NAV_FLAT.find((n) => n.href === x.parent.href) : null) {
		if (!allowed(x, profile)) return false;
	}
	return true;
}