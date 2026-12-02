<script>
	import { onMount, untrack } from 'svelte';
	import BrushCleaning from '@lucide/svelte/icons/brush-cleaning';
	import Send from '@lucide/svelte/icons/send';
	import { requireUser } from '$lib/auth-guard';
	import FieldGrid from '$lib/components/hse/FieldGrid.svelte';
	import SubmitTarget from '$lib/components/hse/SubmitTarget.svelte';
	import PhotoPicker from '$lib/components/hse/PhotoPicker.svelte';
	import ChartBox from '$lib/components/hse/ChartBox.svelte';
	import RecordsTable from '$lib/components/hse/RecordsTable.svelte';
	import { records, loadModule, loadState, loadErrors, filterBySite, createRecord, uploadImages, requireSite } from '$lib/hse/data';
	import { selectedSite, selectedArea, hseProfile } from '$lib/hse/context';
	import { HK_CONDITIONS } from '$lib/hse/constants';
	import { CHARTS } from '$lib/hse/metrics';
	import { mytToday } from '$lib/hse/deadlines';
	import { toast } from '$lib/stores/toast';

	onMount(async () => {
		if (!(await requireUser())) return;
		loadModule('hk');
	});

	const D = $derived({ hk: filterBySite($records.hk, $selectedSite, $selectedArea) });
	const canSubmit = $derived($hseProfile?.canSubmit !== false);
	const charts = $derived(D.hk.length ? CHARTS.hk(D, { navy: '', red: '', green: '', amber: '', surface: '' }).length : 1);

	const FIELDS = [
		{ k: 'date', l: 'Inspection Date', t: 'date' },
		{ k: 'inspector', l: 'Inspector' },
		{ k: 'status', l: 'Housekeeping Condition', t: 'select', o: HK_CONDITIONS },
		{ k: 'remarks', l: 'Findings / Corrective Actions', t: 'textarea', opt: true, rows: 4 }
	];
	const blank = () => ({ date: mytToday(), inspector: $hseProfile?.name ?? '', status: 'Satisfactory', remarks: '' });
	let form = $state(blank());

	$effect(() => {
		const name = $hseProfile?.name;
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
			if (!area) throw new Error('Choose the Area / Work Location.');
			if (form.status !== 'Satisfactory' && !form.remarks.trim()) {
				throw new Error('Describe the findings and corrective actions when the condition is not satisfactory.');
			}
			saving = true;
			const photoPaths = await uploadImages('hk', photos.map((p) => p.blob));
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
	<div class="hse-head">
		<div>
			<h1>Housekeeping Inspection</h1>
			<p class="hse-sub">Daily housekeeping condition of each work area, with findings and photos.</p>
		</div>
	</div>

	{#if !canSubmit}
		<p class="hse-notice warn">Your HSE role is Viewer, so you can read records but not submit them.</p>
	{/if}

	<div class="hse-split">
		<form class="hse-card accent hse-form" onsubmit={submit}>
			<h2 class="hse-card-title"><BrushCleaning size={18} /> New Inspection</h2>
			<SubmitTarget bind:area areaRequired areaLabel="Area / Work Location" />
			<FieldGrid fields={FIELDS} bind:values={form} idPrefix="hk" />
			<PhotoPicker bind:value={photos} title="Photo Evidence" />
			<button class="hse-btn navy lg block" disabled={saving || !canSubmit}>
				<Send size={17} /> {saving ? 'Submitting…' : 'Submit Housekeeping Inspection'}
			</button>
		</form>
		<div class="hse-stack">
			{#each Array(charts) as _, i (i)}
				<section class="hse-card" style="--i:{i + 1}">
					<ChartBox build={(P) => CHARTS.hk(D, P)[i]} label="Housekeeping chart" />
				</section>
			{/each}
		</div>
	</div>

	<RecordsTable
		rows={D.hk}
		loading={$loadState.hk !== 'ready'}
		error={$loadErrors.hk}
		photoCheck="hk"
		cols={[
			{ key: 'date', label: 'Date' },
			{ key: 'site', label: 'Site' },
			{ key: 'area', label: 'Area' },
			{ key: 'inspector', label: 'Inspector' },
			{ key: 'status', label: 'Condition', type: 'status' },
			{ key: 'remarks', label: 'Findings', clip: true },
			{ key: 'photos', label: 'Photos', type: 'photo' }
		]}
	/>
</div>