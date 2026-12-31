<script>
	import { onMount, untrack } from 'svelte';
	import BrushCleaning from '@lucide/svelte/icons/brush-cleaning';
	import Send from '@lucide/svelte/icons/send';
	import { requireUser } from '$lib/auth-guard';
	import FieldGrid from '$lib/components/she/FieldGrid.svelte';
	import RemarksField from '$lib/components/she/RemarksField.svelte';
	import DraftNote from '$lib/components/she/DraftNote.svelte';
	import { createDraft } from '$lib/she/form-draft.svelte.js';
	import SubmitTarget from '$lib/components/she/SubmitTarget.svelte';
	import PhotoPicker from '$lib/components/she/PhotoPicker.svelte';
	import ChartBox from '$lib/components/she/ChartBox.svelte';
	import RecordsTable from '$lib/components/she/RecordsTable.svelte';
	import { visibleRecords, loadModule, loadState, loadErrors, filterBySite, createRecord, uploadImages, requireSite } from '$lib/she/data';
	import { selectedSite, selectedArea, sheProfile } from '$lib/she/context';
	import { canSee } from '$lib/she/access';
	import { HK_CONDITIONS } from '$lib/she/constants';
	import { CHARTS } from '$lib/she/metrics';
	import { mytToday } from '$lib/she/deadlines';
	import { toast } from '$lib/stores/toast';
	import { validation, flagInvalid } from '$lib/validation';
	import { TIME_OPTIONS, BREAK_OPTIONS, workedHours, hoursText } from '$lib/she/working-time';

	onMount(async () => {
		if (!(await requireUser())) return;
		loadModule('hk');
	});

	const D = $derived({ hk: filterBySite($visibleRecords.hk, $selectedSite, $selectedArea) });
	const canSubmit = $derived($sheProfile?.canSubmit !== false);
	const charts = $derived(D.hk.length ? CHARTS.hk(D, { navy: '', red: '', green: '', amber: '', surface: '' }).length : 1);

	const blank = () => ({ date: mytToday(), inspector: $sheProfile?.name ?? '', status: 'Satisfactory', remarks: '', workIn: '', workOut: '', breakHours: 0, formRemarks: '' });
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

	const hours = $derived(workedHours(form.workIn, form.workOut, form.breakHours));

	function releaseTimeErrors(event) {
		for (const el of event.currentTarget.querySelectorAll('select[data-sticky]')) {
			if (el !== event.target) el.dispatchEvent(new Event('change'));
		}
	}

	$effect(() => {
		const name = $sheProfile?.name;
		if (name) untrack(() => {
			if (!form.inspector) form.inspector = name;
		});
	});
	let area = $state('');
	let photos = $state([]);
	let saving = $state(false);

	function reset() {
		form = blank();
		photos = [];
	}

	const draft = createDraft('hkp', {
		read: () => ({ form, area, photos }),
		restore: (v) => {
			form = { ...blank(), ...v.form };
			area = v.area ?? '';
			photos = v.photos ?? [];
		},
		reset
	});
	const track = draft.track;

	async function submit(event) {
		event.preventDefault();
		if (saving) return;
		if (form.workIn === form.workOut) return flagInvalid('#hk-workOut', 'Out Time cannot be the same as In Time.');
		if (hours <= 0) return flagInvalid('#hk-breakHours', 'Total Break Time must be shorter than the time between In Time and Out Time.');
		try {
			requireSite($selectedSite);
			saving = true;
			const photoPaths = await uploadImages('hk', photos);
			await createRecord('hk', { ...form, site: $selectedSite, area, photoPaths });
			toast.success('Housekeeping inspection submitted.');
			reset();
			draft.clear();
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

	<DraftNote {draft} />
	<form class="hse-card accent hse-form" onsubmit={submit} use:validation use:track>
		<h2 class="hse-card-title"><BrushCleaning size={18} /> New Inspection</h2>
		<SubmitTarget bind:area />
		<FieldGrid fields={FIELDS} bind:values={form} idPrefix="hk" />

		<fieldset class="time-report" onchange={releaseTimeErrors}>
			<legend>Time Reporting for Overtime and Duty Allowance</legend>
			<div class="hse-fields three">
				<label class="hse-field">
					<span class="req">In Time (From)</span>
					<select id="hk-workIn" bind:value={form.workIn} required data-message="Select the In Time.">
						<option value="">Select time</option>
						{#each TIME_OPTIONS as t (t.value)}
							<option value={t.value}>{t.label}</option>
						{/each}
					</select>
				</label>
				<label class="hse-field">
					<span class="req">Out Time (To)</span>
					<select id="hk-workOut" bind:value={form.workOut} required data-message="Select the Out Time.">
						<option value="">Select time</option>
						{#each TIME_OPTIONS as t (t.value)}
							<option value={t.value}>{t.label}</option>
						{/each}
					</select>
				</label>
				<label class="hse-field">
					<span>Total Break Time (Hours)</span>
					<select id="hk-breakHours" bind:value={form.breakHours}>
						{#each BREAK_OPTIONS as b (b)}
							<option value={b}>{b}</option>
						{/each}
					</select>
				</label>
			</div>
			{#if hours > 0 && form.workIn !== form.workOut}
				<p class="worked" aria-live="polite">
					Working Time: <strong>{hoursText(hours)}</strong>{#if form.workOut < form.workIn}&nbsp;(Out Time is on the next day){/if}
				</p>
			{/if}
		</fieldset>

		<PhotoPicker bind:value={photos} quality="hk" />
		<RemarksField bind:value={form.formRemarks} id="hk-form-remarks" {draft} />
		<button class="hse-btn navy lg block" disabled={saving || !canSubmit}>
			<Send size={17} /> {saving ? 'Submitting…' : 'Submit Housekeeping Inspection'}
		</button>
	</form>

	{#if canSee('form-charts', $sheProfile)}
		{#each Array(charts) as _, i (i)}
			<section class="hse-card" style="--i:{i + 1}">
				<ChartBox build={(P) => CHARTS.hk(D, P)[i]} label="Housekeeping chart" />
			</section>
		{/each}
	{/if}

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
			{ key: 'workingTime', label: 'Working Time' },
			{ key: 'status', label: 'Condition', type: 'status' },
			{ key: 'remarks', label: 'Findings', clip: true },
			{ key: 'formRemarks', label: 'Remarks', clip: true },
			{ key: 'photos', label: 'Attachment(s)', type: 'photo' }
		]}
	/>
</div>

<style>
	.time-report {
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	.time-report legend {
		margin-bottom: 10px;
		padding: 0;
		color: var(--ink);
		font-weight: 700;
	}

	.worked {
		margin: 8px 0 0;
		color: var(--muted);
		font-size: 13px;
	}

	.worked strong {
		color: var(--ink);
	}
</style>