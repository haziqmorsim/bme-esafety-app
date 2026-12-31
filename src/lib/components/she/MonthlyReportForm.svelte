<script>
	import { onMount } from 'svelte';
	import FileText from '@lucide/svelte/icons/file-text';
	import MonthlyReportSheet from '$lib/components/she/MonthlyReportSheet.svelte';
	import { records } from '$lib/she/data';
	import { projectList, sheProfile } from '$lib/she/context';
	import { loadProjects } from '$lib/she/projects';
	import { canSee } from '$lib/she/access';
	import { loadMonthlyReports, loadSupervisors, ownRecords, previousReport, projectOfSss } from '$lib/she/monthly-report';

	/** @type {{ month: string }} */
	let { month } = $props();

	const editable = $derived(canSee('monthly-report-form', $sheProfile));
	const viewer = $derived(!editable && canSee('monthly-report-profiles', $sheProfile));

	let reports = $state.raw([]);
	let supervisors = $state.raw([]);
	let picked = $state('');
	let problem = $state('');
	let ready = $state(false);

	onMount(async () => {
		if (!editable && !viewer) return;
		await loadProjects();
		try {
			reports = await loadMonthlyReports();
		} catch (error) {
			problem = error?.message ?? String(error);
		}
		if (viewer) supervisors = await loadSupervisors($projectList, reports);
		ready = true;
	});

	const owner = $derived(
		editable ? { id: $sheProfile.id, name: $sheProfile.name, position: $sheProfile.position, key: $sheProfile.id } : supervisors.find((s) => s.key === picked)
	);
	const report = $derived(owner?.id ? (reports.find((r) => r.owner === owner.id && r.month === month) ?? null) : null);
	const previous = $derived(owner?.id ? previousReport(reports, owner.id, month) : null);
	const project = $derived.by(() => {
		if (!owner) return null;
		if (viewer && report) return { code: report.projectCode, name: report.projectName, jkkp12: report.jkkp12 };
		return projectOfSss($projectList, owner.name);
	});
	const own = $derived(owner ? ownRecords($records, owner.id, project?.name) : {});

	function onsaved(saved) {
		reports = [saved, ...reports.filter((r) => r.id !== saved.id)];
	}
</script>

{#if editable || viewer}
	<section class="hse-card accent noprint">
		<h2 class="hse-card-title"><FileText size={18} /> Official SHE Monthly Report — Template Export</h2>
		{#if problem}<p class="hse-notice warn">{problem}</p>{/if}
		{#if viewer}
			<label class="hse-field profile">
				<span>Select Site Safety Supervisor report profile</span>
				<select bind:value={picked} disabled={!ready}>
					<option value="">{ready ? 'Select' : 'Loading…'}</option>
					{#each supervisors as s (s.key)}
						<option value={s.key} data-no-translate>{s.name}{s.project ? ` — ${s.project.code}` : ''}</option>
					{/each}
				</select>
			</label>
		{/if}
		{#if !ready}
			<span class="hse-skeleton" style="display:block;height:160px;margin-top:12px"></span>
		{:else if owner}
			{#key `${owner.key}|${month}|${viewer ? report?.updatedAt : ''}`}
				<MonthlyReportSheet {month} {owner} {project} {report} {previous} {editable} records={own} {onsaved} />
			{/key}
		{/if}
	</section>
{/if}

<style>
	.profile {
		max-width: 520px;
		margin-bottom: 12px;
	}
</style>