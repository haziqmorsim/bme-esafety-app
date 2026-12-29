<script>
	import { onMount } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import { requireUser } from '$lib/auth-guard';
	import PtwForm from '$lib/components/she/PtwForm.svelte';
	import PtwRegister from '$lib/components/she/PtwRegister.svelte';
	import DocUpload from '$lib/components/she/DocUpload.svelte';
	import ChartBox from '$lib/components/she/ChartBox.svelte';
	import RecordsTable from '$lib/components/she/RecordsTable.svelte';
	import { records, loadModule, loadState, loadErrors, filterBySite, updateRecord, uploadFiles, ptwAction } from '$lib/she/data';
	import { selectedSite, selectedArea, sheProfile, projectOptions, ALL_SITES } from '$lib/she/context';
	import { CHARTS } from '$lib/she/metrics';
	import { clock } from '$lib/she/deadlines';
	import { formatDMY } from '$lib/she/dates';
	import { requestPtwCheck } from '$lib/she/ptw-check';
	import { shouldExpire, permitStatus, isSubmitted } from '$lib/she/ptw';
	import { toast } from '$lib/stores/toast';

	onMount(async () => {
		if (!(await requireUser())) return;
		loadModule('ptw');
	});

	const profile = $derived($sheProfile);
	const role = $derived(
		profile?.isSubcontractor ? 'subcontractor' : profile?.isProjectEngineer ? 'engineer' : profile?.isManager ? 'admin' : 'sss'
	);
	const mySites = $derived(new Set($projectOptions.map((p) => p.name)));
	const canVerify = $derived(role === 'sss' && profile?.canSubmit === true);

	const all = $derived(($records.ptw ?? []).filter((r) => !r.deletedAt));
	const deleted = $derived(($records.ptw ?? []).filter((r) => r.deletedAt));
	const scoped = $derived(filterBySite(all, $selectedSite, $selectedArea));
	const visible = $derived(
		role === 'subcontractor'
			? scoped.filter((r) => r.createdBy === profile?.id)
			: role === 'engineer'
				? scoped.filter((r) => isSubmitted(r))
				: role === 'sss'
					? scoped.filter((r) => mySites.has(r.site))
					: scoped
	);
	const D = $derived({ ptw: scoped });

	const closing = new Set();
	$effect(() => {
		if (role === 'subcontractor') return;
		const now = $clock.getTime();
		for (const r of all) {
			if (!shouldExpire(r, now) || closing.has(r.id)) continue;
			closing.add(r.id);
			ptwAction(r.id, 'expire').catch(() => closing.delete(r.id));
		}
	});

	const confined = $derived(all.filter((r) => r.type === 'High Risk' && r.sub === 'Confined Space' && r.status !== 'Declined'));
	let aespPermit = $state('');
	let workerName = $state('');
	let workerCert = $state(null);
	let addingWorker = $state(false);

	async function addWorker() {
		const permit = confined.find((r) => r.id === aespPermit);
		if (!permit || !workerName.trim() || !workerCert) return toast.error('Choose the permit, enter the worker name and upload their AESP competency certificate.');
		if ((permit.aespWorkers ?? []).some((w) => w.name.toLowerCase() === workerName.trim().toLowerCase())) {
			return toast.error('This worker is already registered.');
		}
		addingWorker = true;
		try {
			const [path] = await uploadFiles('ptw', [workerCert.file]);
			await updateRecord(
				'ptw',
				permit.id,
				{
					aesp_workers: [
						...(permit.aespWorkers ?? []),
						{ id: `w${Date.now()}`, name: workerName.trim(), certificate: { name: workerCert.name, path }, addedAt: new Date().toISOString(), addedBy: profile?.name ?? '' }
					],
					updated_at: new Date().toISOString()
				},
				'Added AESP worker'
			);
			requestPtwCheck(permit.id);
			toast.success('AESP worker added.');
			workerName = '';
			workerCert = null;
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			addingWorker = false;
		}
	}
</script>

<div class="hse-page">
	{#if role === 'subcontractor'}
		<section class="hse-card">
			<p class="intro">Subcontractor PTW Portal — choose the project in the banner above, complete the permit and sign it. The Project Engineer reviews and approves it.</p>
		</section>
		{#if $selectedSite === ALL_SITES}
			<p class="hse-notice warn">Select a project in the page banner to raise a permit.</p>
		{:else}
			<PtwForm disabled={profile?.canSubmit === false} />
		{/if}
		<PtwRegister records={visible} role="subcontractor" />
	{:else}
		<section class="hse-card info">
			<p class="intro">
				{#if role === 'engineer'}
					Review and sign permits submitted by subcontractors, then verify completion when closure is requested. The assigned SSS verifies each permit before work starts.
				{:else if role === 'sss'}
					Verify permits approved by the Project Engineer for your projects. No PTW — No Work: a permit is active only after your verification.
				{:else}
					Subcontractors submit permits; Project Engineers approve; the assigned SSS verifies. No PTW — No Work.
				{/if}
			</p>
		</section>

		<PtwRegister records={visible} {role} {deleted} {canVerify} canDelete={Boolean(profile?.isAdministration)} />

		{#if role === 'admin' || role === 'engineer'}
			<section class="hse-card">
				<h3 class="hse-card-title"><Plus size={18} /> Confined Space — AESP Worker Register</h3>
				{#if confined.length}
					<div class="aesp">
						<label class="hse-field">
							<span class="req">Confined Space Permit</span>
							<select bind:value={aespPermit}>
								<option value="">Select permit</option>
								{#each confined as r (r.id)}
									<option value={r.id}>{r.no} · {r.site} · {permitStatus(r, $clock.getTime())} · {(r.aespWorkers ?? []).length} worker(s)</option>
								{/each}
							</select>
						</label>
						<label class="hse-field"><span class="req">Worker Name</span><input bind:value={workerName} /></label>
						<DocUpload bind:value={workerCert} label="AESP Competency Certificate" />
						<button type="button" class="hse-btn navy" onclick={addWorker} disabled={addingWorker}>{addingWorker ? 'Adding…' : 'Add AESP Worker'}</button>
					</div>
				{:else}
					<p class="hse-empty">No confined space permits.</p>
				{/if}
			</section>
		{/if}

		{#if role === 'admin'}
			<div class="hse-grid-2">
				<section class="hse-card"><ChartBox build={(P) => CHARTS.ptw(D, P)[0]} label="PTW issued by status" /></section>
				<section class="hse-card"><ChartBox build={(P) => CHARTS.ptw(D, P)[1]} label="High-risk PTW by type" /></section>
			</div>
		{/if}

		<RecordsTable
			rows={visible}
			loading={$loadState.ptw !== 'ready'}
			error={$loadErrors.ptw}
			exportName="Permit To Work"
			cols={[
				{ key: 'no', label: 'Permit No' },
				{ key: 'type', label: 'Workflow' },
				{ key: 'sub', label: 'Category' },
				{ key: 'scope', label: 'Scope', clip: true },
				{ key: 'controlMeasure', label: 'Control Measures', clip: true },
				{ key: 'date', label: 'Issued', format: (r) => formatDMY(r.date) },
				{ key: 'status', label: 'Status', format: (r) => permitStatus(r, $clock.getTime()) }
			]}
		/>
	{/if}
</div>

<style>
	.intro {
		margin: 0;
		color: var(--ink);
	}

	.info {
		border-top: 4px solid var(--bm-navy);
	}

	.aesp {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		align-items: end;
		gap: 12px;
	}

	@media (max-width: 640px) {
		.aesp {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>