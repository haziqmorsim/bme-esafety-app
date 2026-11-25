<script>
	import { onMount, tick } from 'svelte';
	import Siren from '@lucide/svelte/icons/siren';
	import Camera from '@lucide/svelte/icons/camera';
	import Gauge from '@lucide/svelte/icons/gauge';
	import Send from '@lucide/svelte/icons/send';
	import { requireUser } from '$lib/auth-guard';
	import FieldGrid from '$lib/components/hse/FieldGrid.svelte';
	import SubmitTarget from '$lib/components/hse/SubmitTarget.svelte';
	import PhotoCapture from '$lib/components/hse/PhotoCapture.svelte';
	import ChartBox from '$lib/components/hse/ChartBox.svelte';
	import RecordsTable from '$lib/components/hse/RecordsTable.svelte';
	import { countUp } from '$lib/actions/countUp';
	import { records, loadModules, loadState, loadErrors, filterBySite, createRecord, updateRecord, uploadImages, requireSite } from '$lib/hse/data';
	import { selectedSite, selectedArea, hseProfile, canManage } from '$lib/hse/context';
	import { INCIDENT_TYPES, INJURY_SEVERITIES, ACTION_STATUSES, classifyIncident } from '$lib/hse/constants';
	import { CHARTS, ltifr } from '$lib/hse/metrics';
	import { mytToday, mytTime } from '$lib/hse/deadlines';
	import { formatDMY } from '$lib/hse/dates';
	import { prefill, takePrefill } from '$lib/hse/prefill';
	import { toast } from '$lib/stores/toast';

	const D = $derived({
		inc: filterBySite($records.inc, $selectedSite, $selectedArea),
		mh: filterBySite($records.mh, $selectedSite, $selectedArea)
	});
	const canSubmit = $derived($hseProfile?.canSubmit !== false);

	let multiplier = $state(1000000);
	const rate = $derived(ltifr(D.inc, D.mh, multiplier));

	const blank = () => ({
		itype: 'Near Miss',
		injsev: 'None',
		date: mytToday(),
		time: mytTime(),
		vname: '',
		vid: '',
		vrole: '',
		injury: '',
		witness: '',
		desc: '',
		action: '',
		rootcause: '',
		corrective: '',
		due: '',
		actionStatus: 'Open'
	});
	let form = $state(blank());
	let area = $state('');
	let photo = $state(null);
	let saving = $state(false);
	let filled = $state([]);

	const injury = $derived(form.itype === 'Injury / Accident' || form.itype === 'Occupational Illness');
	const cls = $derived(classifyIncident(form.itype, form.injsev));

	const FIELDS = $derived([
		{ k: 'itype', l: 'Incident Type', t: 'select', o: INCIDENT_TYPES },
		{ k: 'injsev', l: 'Injury Severity', t: 'select', o: INJURY_SEVERITIES },
		{ k: 'date', l: 'Date', t: 'date' },
		{ k: 'time', l: 'Time', t: 'time' },
		{ k: 'vname', l: 'Victim Name', opt: !injury },
		{ k: 'vid', l: 'Victim ID', opt: !injury },
		{ k: 'vrole', l: 'Role', opt: !injury },
		{ k: 'injury', l: 'Injury Type', opt: !injury },
		{ k: 'witness', l: 'Witness Details', opt: true },
		{ k: 'desc', l: 'Brief Description', t: 'textarea' },
		{ k: 'action', l: 'Immediate Action Taken', t: 'textarea' },
		{ k: 'rootcause', l: 'Root Cause', t: 'textarea' },
		{ k: 'corrective', l: 'Corrective / Preventive Actions', t: 'textarea' },
		{ k: 'due', l: 'Target Completion Date', t: 'date', opt: true },
		{ k: 'actionStatus', l: 'Action Status', t: 'select', o: ACTION_STATUSES }
	]);

	$effect(() => {
		if (!injury && form.injsev !== 'None') form.injsev = 'None';
	});

	async function applyPrefill() {
		const fields = takePrefill('inc');
		if (!fields) return;
		const keys = Object.keys(fields).filter((k) => k in form && fields[k] !== '' && fields[k] != null);
		for (const k of keys) form[k] = fields[k];
		filled = keys;
		await tick();
		document.getElementById('incident-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
		toast.info(`HSE Assistant filled ${keys.length} field(s). Review and edit before submitting.`);
	}

	$effect(() => {
		if ($prefill?.target === 'inc') applyPrefill();
	});

	onMount(async () => {
		if (!(await requireUser())) return;
		loadModules(['inc', 'mh']);
	});

	async function submit(event) {
		event.preventDefault();
		if (saving) return;
		try {
			requireSite($selectedSite);
			if (form.due && form.due < form.date) throw new Error('The target completion date cannot be before the incident date.');
			saving = true;
			const photoPaths = photo ? await uploadImages('inc', [photo.blob]) : [];
			const record = await createRecord('inc', { ...form, site: $selectedSite, area, photoPaths });
			toast.success(`Investigation report submitted (${record.cls}).`);
			form = blank();
			photo = null;
			filled = [];
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			saving = false;
		}
	}

	async function closeAction(row) {
		try {
			await updateRecord('inc', row.id, { corrective_status: 'Closed' }, 'Closed corrective action');
			toast.success('Corrective action closed.');
		} catch (error) {
			toast.error(error?.message ?? String(error));
		}
	}

	const clsTone = (v) => (v === 'LTI' ? 'bad' : v === 'Medical Treatment' ? 'warn' : v === 'First Aid' ? 'info' : 'ok');
</script>

<div class="hse-page">
	<div class="hse-head">
		<div>
			<h1>Incident / Accident Investigation Report</h1>
			<p class="hse-sub">Investigation details, root cause and corrective actions, with LTI tracking.</p>
		</div>
	</div>

	<section class="hse-card accent-cyan">
		<h2 class="hse-card-title"><Gauge size={18} /> Lost Time Injury (LTI) & Frequency Rate</h2>
		<p class="hse-hint">LTIFR = (Number of lost time injuries × Multiplier) ÷ Total hours worked. Default multiplier: 1,000,000 hours.</p>
		<div class="lti">
			<div class="hse-kpi danger"><b use:countUp={rate.lti}>{rate.lti}</b><span>Recorded LTIs</span></div>
			<div class="hse-kpi"><b use:countUp={rate.hours}>{rate.hours}</b><span>Recorded Manhours</span></div>
			<label class="hse-field">
				<span>Multiplier</span>
				<select bind:value={multiplier}>
					<option value={1000000}>1,000,000</option>
					<option value={200000}>200,000</option>
				</select>
			</label>
			<div class="hse-kpi alert"><b use:countUp={{ value: rate.rate, decimals: 2 }}>{rate.rate.toFixed(2)}</b><span>LTIFR</span></div>
		</div>
		<p class="hse-hint">Calculated from the incident and manhour records of the selected site. Verify classification and reporting period before official reporting.</p>
	</section>

	{#if !canSubmit}
		<p class="hse-notice warn">Your HSE role is Viewer, so you can read records but not submit them.</p>
	{/if}

	<form id="incident-form" class="hse-card accent-red hse-form" onsubmit={submit}>
		<SubmitTarget bind:area areaLabel="Location / Area" />
		<div class="hse-form-section">
			<p class="hse-form-label"><Siren size={14} /> Incident Investigation Details</p>
			<FieldGrid fields={FIELDS} bind:values={form} {filled} idPrefix="inc" />
			<p class="cls">Classification: <span class="hse-tag {clsTone(cls)}">{cls}</span></p>
		</div>
		<div class="hse-form-section">
			<p class="hse-form-label"><Camera size={14} /> Photo Evidence</p>
			<PhotoCapture bind:value={photo} title="Incident Photo" />
		</div>
		<button class="hse-btn red lg block" disabled={saving || !canSubmit}>
			<Send size={17} /> {saving ? 'Submitting…' : 'Submit Investigation Report'}
		</button>
	</form>

	<div class="hse-grid-2">
		<section class="hse-card" style="--i:1"><ChartBox build={(P) => CHARTS.inc(D, P)[0]} label="Severity breakdown" /></section>
		<section class="hse-card" style="--i:2"><ChartBox build={(P) => CHARTS.inc(D, P)[1]} label="Monthly incident trend" /></section>
	</div>

	<RecordsTable
		rows={D.inc}
		loading={$loadState.inc !== 'ready'}
		error={$loadErrors.inc}
		statusClass={clsTone}
		cols={[
			{ key: 'cls', label: 'Class', type: 'status' },
			{ key: 'itype', label: 'Incident Type', sub: (r) => (r.injsev && r.injsev !== 'None' ? r.injsev : '') },
			{ key: 'date', label: 'Date', sub: (r) => r.time },
			{ key: 'vname', label: 'Person Involved' },
			{ key: 'desc', label: 'Description', clip: true },
			{ key: 'actionStatus', label: 'Action', sub: (r) => (r.due ? `Due ${formatDMY(r.due)}` : '') },
			{ key: 'photos', label: 'Photo', type: 'photo' }
		]}
	>
		{#snippet actions(row)}
			{#if row.corrective && row.actionStatus !== 'Closed' && canManage($hseProfile, row)}
				<button type="button" class="hse-link-btn" onclick={() => closeAction(row)}>Close action</button>
			{:else}
				<span class="hse-hint">-</span>
			{/if}
		{/snippet}
	</RecordsTable>
</div>

<style>
	.lti {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		align-items: center;
		gap: 12px;
		margin: 12px 0;
	}

	.hse-form-label {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.cls {
		margin: 14px 0 0;
		color: var(--muted);
		font-size: 13px;
		font-weight: 700;
	}

	@media (max-width: 767px) {
		.lti {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
</style>