<script>
	import { onMount, untrack } from 'svelte';
	import HardHat from '@lucide/svelte/icons/hard-hat';
	import Camera from '@lucide/svelte/icons/camera';
	import Send from '@lucide/svelte/icons/send';
	import { requireUser } from '$lib/auth-guard';
	import FieldGrid from '$lib/components/hse/FieldGrid.svelte';
	import SubmitTarget from '$lib/components/hse/SubmitTarget.svelte';
	import PhotoCapture from '$lib/components/hse/PhotoCapture.svelte';
	import ChartBox from '$lib/components/hse/ChartBox.svelte';
	import RecordsTable from '$lib/components/hse/RecordsTable.svelte';
	import { records, loadModule, loadState, loadErrors, filterBySite, createRecord, uploadImages, requireSite } from '$lib/hse/data';
	import { selectedSite, selectedArea, hseProfile } from '$lib/hse/context';
	import { DEPTS } from '$lib/hse/constants';
	import { CHARTS } from '$lib/hse/metrics';
	import { mytToday } from '$lib/hse/deadlines';
	import { toast } from '$lib/stores/toast';

	onMount(async () => {
		if (!(await requireUser())) return;
		loadModule('ppe');
	});

	const D = $derived({ ppe: filterBySite($records.ppe, $selectedSite, $selectedArea) });
	const canSubmit = $derived($hseProfile?.canSubmit !== false);

	const YES_NO = ['Yes', 'No'];
	const FIELDS = [
		{ k: 'dept', l: 'Department / Contractor', t: 'select', o: DEPTS },
		{ k: 'date', l: 'Inspection Date', t: 'date' },
		{ k: 'inspector', l: 'Inspector' },
		{ k: 'helmet', l: 'Helmet', t: 'select', o: YES_NO },
		{ k: 'boots', l: 'Safety Boots', t: 'select', o: YES_NO },
		{ k: 'harness', l: 'Harness', t: 'select', o: YES_NO },
		{ k: 'eyeear', l: 'Eye/Ear Protection', t: 'select', o: YES_NO },
		{ k: 'issued', l: 'PPE Issued', placeholder: 'e.g. Safety gloves' },
		{ k: 'qty', l: 'Qty Issued', t: 'number', step: 1 },
		{ k: 'worker', l: 'Worker Name' },
		{ k: 'company', l: 'Company / Contractor' },
		{ k: 'month', l: 'Inspection Month', t: 'month' }
	];

	const blank = () => ({
		dept: DEPTS[0],
		date: mytToday(),
		inspector: $hseProfile?.name ?? '',
		helmet: 'Yes',
		boots: 'Yes',
		harness: 'Yes',
		eyeear: 'Yes',
		issued: '',
		qty: '',
		worker: '',
		company: '',
		month: mytToday().slice(0, 7)
	});
	let form = $state(blank());

	$effect(() => {
		const name = $hseProfile?.name;
		if (name) untrack(() => {
			if (!form.inspector) form.inspector = name;
		});
	});
	let area = $state('');
	let photo = $state(null);
	let saving = $state(false);

	const good = $derived(['helmet', 'boots', 'harness', 'eyeear'].filter((k) => form[k] === 'Yes').length);

	async function submit(event) {
		event.preventDefault();
		if (saving) return;
		try {
			requireSite($selectedSite);
			saving = true;
			const photoPaths = photo ? await uploadImages('ppe', [photo.blob]) : [];
			await createRecord('ppe', { ...form, site: $selectedSite, area, photoPaths });
			toast.success(`PPE checklist submitted: ${good} good, ${4 - good} damaged.`);
			form = blank();
			photo = null;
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
			<h1>Daily PPE Checklist</h1>
			<p class="hse-sub">Daily personal protective equipment inspection for each worker.</p>
		</div>
	</div>

	{#if !canSubmit}
		<p class="hse-notice warn">Your HSE role is Viewer, so you can read records but not submit them.</p>
	{/if}

	<form class="hse-card accent hse-form" onsubmit={submit}>
		<SubmitTarget bind:area />
		<div class="hse-form-section">
			<p class="hse-form-label"><HardHat size={14} /> PPE Inspection Details</p>
			<FieldGrid fields={FIELDS} bind:values={form} idPrefix="ppe" isRequired={(f) => (f.k === 'issued' || f.k === 'qty' ? false : undefined)} />
			<div class="score" aria-live="polite">
				{#each ['helmet', 'boots', 'harness', 'eyeear'] as k (k)}
					<span class="hse-tag {form[k] === 'Yes' ? 'ok' : 'bad'}">{form[k] === 'Yes' ? '/' : 'X'} {FIELDS.find((f) => f.k === k).l}</span>
				{/each}
			</div>
		</div>
		<div class="hse-form-section">
			<p class="hse-form-label"><Camera size={14} /> Photo Evidence</p>
			<PhotoCapture bind:value={photo} title="Photo of PPE" />
		</div>
		<button class="hse-btn navy lg block" disabled={saving || !canSubmit}>
			<Send size={17} /> {saving ? 'Submitting…' : 'Submit PPE Checklist'}
		</button>
	</form>

	<section class="hse-card">
		<ChartBox build={(P) => CHARTS.ppe(D, P)[0]} height={320} label="PPE compliance by company" />
	</section>

	<RecordsTable
		rows={D.ppe}
		loading={$loadState.ppe !== 'ready'}
		error={$loadErrors.ppe}
		photoCheck="ppe"
		cols={[
			{ key: 'dept', label: 'Company' },
			{ key: 'worker', label: 'Worker' },
			{ key: 'date', label: 'Date', sub: (r) => (r.month ? `Month ${r.month}` : '') },
			{ key: 'good', label: 'Good', type: 'num' },
			{ key: 'bad', label: 'Damaged', type: 'num' },
			{ key: 'photos', label: 'Photo', type: 'photo' }
		]}
	/>
</div>

<style>
	.hse-form-label {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.score {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 14px;
	}
</style>