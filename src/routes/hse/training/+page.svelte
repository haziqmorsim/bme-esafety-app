<script>
	import { onMount } from 'svelte';
	import GraduationCap from '@lucide/svelte/icons/graduation-cap';
	import Send from '@lucide/svelte/icons/send';
	import { requireUser } from '$lib/auth-guard';
	import FieldGrid from '$lib/components/hse/FieldGrid.svelte';
	import SubmitTarget from '$lib/components/hse/SubmitTarget.svelte';
	import ChartBox from '$lib/components/hse/ChartBox.svelte';
	import RecordsTable from '$lib/components/hse/RecordsTable.svelte';
	import { records, loadModule, loadState, loadErrors, filterBySite, createRecord, requireSite } from '$lib/hse/data';
	import { selectedSite, selectedArea, hseProfile } from '$lib/hse/context';
	import { TRAINING_TOPICS } from '$lib/hse/constants';
	import { CHARTS } from '$lib/hse/metrics';
	import { mytToday } from '$lib/hse/deadlines';
	import { formatDMY } from '$lib/hse/dates';
	import { toast } from '$lib/stores/toast';

	onMount(async () => {
		if (!(await requireUser())) return;
		loadModule('trn');
	});

	const D = $derived({ trn: filterBySite($records.trn, $selectedSite, $selectedArea) });
	const canSubmit = $derived($hseProfile?.canSubmit !== false);
	const today = mytToday();

	const FIELDS = [
		{ k: 'date', l: 'Date', t: 'date' },
		{ k: 'topic', l: 'Training', t: 'select', o: TRAINING_TOPICS },
		{ k: 'type', l: 'Provider / Type', placeholder: 'e.g. Internal' },
		{ k: 'trainer', l: 'Trainer' },
		{ k: 'enrolled', l: 'Enrolled', t: 'number', step: 1 },
		{ k: 'attendees', l: 'Attended', t: 'number', step: 1 },
		{ k: 'hours', l: 'Hours', t: 'number', step: 0.5 },
		{ k: 'expiry', l: 'Expiry Date', t: 'date', opt: true }
	];
	const blank = () => ({ date: today, topic: TRAINING_TOPICS[0], type: 'Internal', trainer: '', enrolled: '', attendees: '', hours: '', expiry: '' });
	let form = $state(blank());
	let area = $state('');
	let saving = $state(false);

	const rate = $derived(Number(form.enrolled) > 0 ? Math.round((Number(form.attendees || 0) / Number(form.enrolled)) * 100) : null);

	async function submit(event) {
		event.preventDefault();
		if (saving) return;
		try {
			requireSite($selectedSite);
			if (Number(form.attendees) > Number(form.enrolled)) throw new Error('Attended cannot be more than Enrolled.');
			if (form.expiry && form.expiry <= form.date) throw new Error('The expiry date must be after the training date.');
			saving = true;
			await createRecord('trn', { ...form, site: $selectedSite, area });
			toast.success('Training record submitted.');
			form = blank();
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
			<h1>HSE Training</h1>
			<p class="hse-sub">Training sessions, attendance, hours and certificate expiry.</p>
		</div>
	</div>

	{#if !canSubmit}
		<p class="hse-notice warn">Your HSE role is Viewer, so you can read records but not submit them.</p>
	{/if}

	<div class="hse-split">
		<form class="hse-card accent hse-form" onsubmit={submit}>
			<h2 class="hse-card-title"><GraduationCap size={18} /> New Training Record</h2>
			<SubmitTarget bind:area />
			<FieldGrid fields={FIELDS} bind:values={form} idPrefix="trn" />
			{#if rate !== null}<div class="hse-total">Completion rate: {rate}%</div>{/if}
			<button class="hse-btn navy lg block" disabled={saving || !canSubmit}>
				<Send size={17} /> {saving ? 'Submitting…' : 'Submit Entry'}
			</button>
		</form>
		<div class="hse-stack">
			<section class="hse-card" style="--i:1"><ChartBox build={(P) => CHARTS.trn(D, P)[0]} label="Training completion rate" /></section>
			<section class="hse-card" style="--i:2"><ChartBox build={(P) => CHARTS.trn(D, P)[1]} label="Training hours" /></section>
		</div>
	</div>

	<RecordsTable
		rows={D.trn}
		loading={$loadState.trn !== 'ready'}
		error={$loadErrors.trn}
		cols={[
			{ key: 'date', label: 'Date' },
			{ key: 'topic', label: 'Topic' },
			{ key: 'trainer', label: 'Trainer' },
			{ key: 'enrolled', label: 'Enrolled', type: 'num' },
			{ key: 'attendees', label: 'Attended', type: 'num' },
			{ key: 'hours', label: 'Hrs', type: 'num' },
			{ key: 'expiry', label: 'Expiry', format: (r) => (r.expiry ? (r.expiry < today ? `${formatDMY(r.expiry)} (expired)` : formatDMY(r.expiry)) : '-') }
		]}
	/>
</div>