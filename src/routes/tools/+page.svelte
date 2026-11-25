<script>
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Lock from '@lucide/svelte/icons/lock';
	import { NAV } from '$lib/hse/nav';
	import { hseProfile } from '$lib/hse/context';

	const TEXT = {
		'/tools/hazards': 'Submit hazards and HSE suggestions, get AI-recommended controls, and approve or reject them.',
		'/tools/export': 'Export HSE records as Excel, CSV or a printable PDF with a category graph.',
		'/tools/audit': 'System status, full JSON backup and restore, and the audit trail of every change.',
		'/tools/access': 'Manage sites and areas, and give each user an HSE role and the sites they work on.',
		'/admin/user-information': 'View, add and edit user information: name, department, position, region and contact details.',
		'/admin/settings': 'Submission deadlines, session timeout, announcement banner, HSE Assistant and other settings.',
		'/tools/legacy-forms': 'The earlier e-Safety forms and dashboards: e-SCF claims, calendar, e-forms and project information.'
	};
	const TONES = { '/tools/hazards': 'amber', '/tools/access': 'red', '/tools/legacy-forms': 'green' };

	const tools = NAV.find((n) => n.href === '/tools').children;
	const isAdmin = $derived(Boolean($hseProfile?.isAdmin));
	const isAdminDept = $derived(Boolean($hseProfile?.isAdminDept));
</script>

<div class="hse-page">
	<div class="hse-head">
		<div>
			<h1>Additional Tools</h1>
			<p class="hse-sub">Hazard knowledge, exports, backups and administration.</p>
		</div>
	</div>

	<div class="hse-tiles">
		{#each tools.filter((t) => (!t.admin || isAdmin) && (!t.adminDept || isAdminDept)) as tool, i (tool.href)}
			{@const Icon = tool.icon}
			<a class="hse-tile {TONES[tool.href] ?? ''}" href={tool.href} style="--i:{i}">
				<span class="hse-tile-icon"><Icon size={22} /></span>
				<span>
					<b>{tool.label}</b>
					<small>{TEXT[tool.href]}</small>
					{#if tool.admin}<span class="hse-tag warn admin"><Lock size={11} /> Admin only</span>{/if}
				</span>
				<ChevronRight size={20} class="go" />
			</a>
		{/each}
	</div>
</div>

<style>
	.admin {
		margin-top: 10px;
	}
</style>