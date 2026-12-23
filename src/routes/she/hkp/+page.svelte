<script>
	import { onMount, untrack } from 'svelte';
	import BrushCleaning from '@lucide/svelte/icons/brush-cleaning';
	import Send from '@lucide/svelte/icons/send';
	import { requireUser } from '$lib/auth-guard';
	import FieldGrid from '$lib/components/she/FieldGrid.svelte';
	import SubmitTarget from '$lib/components/she/SubmitTarget.svelte';
	import PhotoPicker from '$lib/components/she/PhotoPicker.svelte';
	import ChartBox from '$lib/components/she/ChartBox.svelte';
	import RecordsTable from '$lib/components/she/RecordsTable.svelte';
	import { visibleRecords, loadModule, loadState, loadErrors, filterBySite, createRecord, uploadImages, requireSite } from '$lib/she/data';
	import { selectedSite, selectedArea, sheProfile } from '$lib/she/context';
	import { HK_CONDITIONS } from '$lib/she/constants';
	import { CHARTS } from '$lib/she/metrics';
	import { mytToday } from '$lib/she/deadlines';
	import { toast } from '$lib/stores/toast';
	import { validation } from '$lib/validation';

	onMount(async () => {
		if (!(await requireUser())) return;
		loadModule('hk');
	});

	const D = $derived({ hk: filterBySite($visibleRecords.hk, $selectedSite, $selectedArea) });
	const canSubmit = $derived($sheProfile?.canSubmit !== false);
	const charts = $derived(D.hk.length ? CHARTS.hk(D, { navy: '', red: '', green: '', amber: '', surface: '' }).length : 1);

	const blank = () => ({ date: mytToday(), inspector: $sheProfile?.name ?? '', status: 'Satisfactory', remarks: '' });
	let form = $state(blank());

	const FIELDS = $derived([
		{ k: 'date', l: 'Inspection Date', t: 'date' },
		{ k: 'inspector', l: 'Inspector' },
		{ k: 'status', l: 'Housekeeping Condition', t: 'select', o: HK_CONDITIONS },
		{
			k: 'remarks',
			l: 'Findings / Corrective Actions',
			t: 'textarea',
			rows: 4,
			opt: form.status === 'Satisfactory',
			message: 'Describe the findings and corrective actions when the condition is not satisfactory.'
		}
	]);

	$effect(() => {
		const name = $sheProfile?.name;
		if (name) untrack(() => {
			if (!form.inspector) form.inspector = name;
		});
	});
	let area = $state('');
	let photos = $state([]);
	let saving = $state(false);

	async function submit(event) {
		event.preventDefault();
		if (saving) return;
		try {
			requireSite($selectedSite);
			saving = true;
			const photoPaths = await uploadImages('hk', photos);
			await createRecord('hk', { ...form, site: $selectedSite, area, photoPaths });
			toast.success('Housekeeping inspection submitted.');
			form = blank();
			photos = [];
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			saving = false;
		}
	}
</script>

<div class="hse-page">
	{#if !canSubmit}
		<p class="hse-notice warn">Your SHE role is Viewer, so you can read records but not submit them.</p>
	{/if}

	<form class="hse-card accent hse-form" onsubmit={submit} use:validation>
		<h2 class="hse-card-title"><BrushCleaning size={18} /> New Inspection</h2>
		<SubmitTarget bind:area />
		<FieldGrid fields={FIELDS} bind:values={form} idPrefix="hk" />
		<PhotoPicker bind:value={photos} />
		<button class="hse-btn navy lg block" disabled={saving || !canSubmit}>
			<Send size={17} /> {saving ? 'Submitting…' : 'Submit Housekeeping Inspection'}
		</button>
	</form>

	<RecordsTable
		rows={D.hk}
		loading={$loadState.hk !== 'ready'}
		error={$loadErrors.hk}
		photoCheck="hk"
		exportName="Housekeeping"
		cols={[
			{ key: 'date', label: 'Date' },
			{ key: 'site', label: 'Project' },
			{ key: 'inspector', label: 'Inspector' },
			{ key: 'status', label: 'Condition', type: 'status' },
			{ key: 'remarks', label: 'Findings', clip: true },
			{ key: 'photos', label: 'Attachment(s)', type: 'photo' }
		]}
	/>

	{#if $sheProfile?.isAdmin}
		<div class="hse-grid-2">
			{#each Array(charts) as _, i (i)}
				<section class="hse-card" style="--i:{i + 1}">
					<ChartBox build={(P) => CHARTS.hk(D, P)[i]} label="Housekeeping chart" />
				</section>
			{/each}
		</div>
	{/if}
</div>