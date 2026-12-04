<script>
	import { onMount } from 'svelte';
	import GraduationCap from '@lucide/svelte/icons/graduation-cap';
	import Send from '@lucide/svelte/icons/send';
	import { requireUser } from '$lib/auth-guard';
	import FieldGrid from '$lib/components/hse/FieldGrid.svelte';
	import SubmitTarget from '$lib/components/hse/SubmitTarget.svelte';
	import PhotoPicker from '$lib/components/hse/PhotoPicker.svelte';
	import ChartBox from '$lib/components/hse/ChartBox.svelte';
	import RecordsTable from '$lib/components/hse/RecordsTable.svelte';
	import { records, loadModule, loadState, loadErrors, filterBySite, createRecord, uploadFiles, requireSite } from '$lib/hse/data';
	import { selectedSite, selectedArea, hseProfile } from '$lib/hse/context';
	import { TRAINING_TOPICS } from '$lib/hse/constants';
	import { CHARTS } from '$lib/hse/metrics';
	import { mytToday } from '$lib/hse/deadlines';
	import { formatDMY } from '$lib/hse/dates';
	import { toast } from '$lib/stores/toast';
	import { validation, flagInvalid } from '$lib/validation';

	onMount(async () => {
		if (!(await requireUser())) return;
		loadModule('trn');
	});

	const D = $derived({ trn: filterBySite($records.trn, $selectedSite, $selectedArea) });
	const canSubmit = $derived($hseProfile?.canSubmit !== false);
	const today = mytToday();
	const TOPICS = [...TRAINING_TOPICS.filter((t) => t !== 'Others'), 'Others'];

	const blank = () => ({
		date: today,
		topic: TOPICS[0],
		customTopic: '',
		description: '',
		type: 'In-house',
		trainer: '',
		attendees: '',
		hours: '',
		expiry: ''
	});
	let form = $state(blank());
	let area = $state('');
	let trainingFiles = $state([]);
	let attendanceFiles = $state([]);
	let saving = $state(false);

	const DETAILS = $derived([
		{ k: 'date', l: 'Date', t: 'date' },
		{ k: 'topic', l: 'Training', t: 'select', o: TOPICS },
		...(form.topic === 'Others' ? [{ k: 'customTopic', l: 'Specify Training Name' }] : []),
		{ k: 'description', l: 'Training Description', t: 'textarea', opt: true, rows: 3 }
	]);
	const TRAINER = [
		{ k: 'type', l: 'Provider', t: 'select', o: ['In-house', 'External'] },
		{ k: 'trainer', l: 'Trainer' },
		{ k: 'attendees', l: 'Attended', t: 'number', step: 1, min: 0 },
		{ k: 'hours', l: 'Hours', t: 'number', step: 0.5, min: 0 },
		{ k: 'expiry', l: 'Expiry Date', t: 'date', opt: true }
	];

	async function submit(event) {
		event.preventDefault();
		if (saving) return;
		try {
			requireSite($selectedSite);
			const topic = form.topic === 'Others' ? form.customTopic.trim() : form.topic;
			if (form.expiry && form.expiry <= form.date) {
				return flagInvalid('#trn2-expiry', 'The expiry date must be after the training date.');
			}
			saving = true;
			const [trainingPaths, attendancePaths] = await Promise.all([
				uploadFiles('trn', trainingFiles),
				uploadFiles('trn', attendanceFiles)
			]);
			await createRecord('trn', {
				...form,
				topic,
				enrolled: form.attendees,
				site: $selectedSite,
				area,
				trainingPaths,
				attendancePaths
			});
			toast.success('Training record submitted.');
			form = blank();
			trainingFiles = [];
			attendanceFiles = [];
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			saving = false;
		}
	}
</script>

<div class="hse-page">
	<h2 class="hse-title">HSE Training</h2>

	{#if !canSubmit}
		<p class="hse-notice warn">Your HSE role is Viewer, so you can read records but not submit them.</p>
	{/if}

	<form class="hse-card accent hse-form" onsubmit={submit} use:validation>
		<h2 class="hse-card-title"><GraduationCap size={18} /> New Training Record</h2>
		<SubmitTarget bind:area />
		<div class="hse-form-section">
			<p class="hse-form-label">Training Details</p>
			<FieldGrid fields={DETAILS} bind:values={form} idPrefix="trn" />
		</div>
		<div class="hse-form-section">
			<p class="hse-form-label">Trainer & Attendance</p>
			<FieldGrid fields={TRAINER} bind:values={form} idPrefix="trn2" />
		</div>
		<div class="hse-form-section">
			<p class="hse-form-label">Training Evidence</p>
			<div class="hse-grid2">
				<PhotoPicker bind:value={trainingFiles} title="Training Picture — Attachment(s)" />
				<PhotoPicker bind:value={attendanceFiles} title="Attendance Evidence — Attachment(s)" />
			</div>
		</div>
		<button class="hse-btn navy lg block" disabled={saving || !canSubmit}>
			<Send size={17} /> {saving ? 'Submitting…' : 'Submit Training'}
		</button>
	</form>

	<RecordsTable
		rows={D.trn}
		loading={$loadState.trn !== 'ready'}
		error={$loadErrors.trn}
		exportName="HSE Training"
		cols={[
			{ key: 'date', label: 'Date' },
			{ key: 'topic', label: 'Topic', sub: (r) => r.description },
			{ key: 'type', label: 'Provider' },
			{ key: 'trainer', label: 'Trainer' },
			{ key: 'attendees', label: 'Attended', type: 'num' },
			{ key: 'hours', label: 'Hrs', type: 'num' },
			{ key: 'expiry', label: 'Expiry', format: (r) => (r.expiry ? (r.expiry < today ? `${formatDMY(r.expiry)} (expired)` : formatDMY(r.expiry)) : '-') },
			{ key: 'trainingPhotos', label: 'Training Picture', type: 'photo' },
			{ key: 'attendancePhotos', label: 'Attendance Evidence', type: 'photo' }
		]}
	/>

	{#if $hseProfile?.isAdmin}
		<h2 class="hse-title">Training Performance</h2>
		<div class="hse-grid-2">
			<section class="hse-card" style="--i:1"><ChartBox build={(P) => CHARTS.trn(D, P)[0]} label="Training attendance" /></section>
			<section class="hse-card" style="--i:2"><ChartBox build={(P) => CHARTS.trn(D, P)[1]} label="Training hours" /></section>
		</div>
	{/if}
</div>