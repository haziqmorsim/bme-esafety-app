<script>
	import { onMount, tick, untrack } from 'svelte';
	import OctagonX from '@lucide/svelte/icons/octagon-x';
	import Camera from '@lucide/svelte/icons/camera';
	import Send from '@lucide/svelte/icons/send';
	import { requireUser } from '$lib/auth-guard';
	import FieldGrid from '$lib/components/hse/FieldGrid.svelte';
	import SubmitTarget from '$lib/components/hse/SubmitTarget.svelte';
	import PhotoPicker from '$lib/components/hse/PhotoPicker.svelte';
	import ChartBox from '$lib/components/hse/ChartBox.svelte';
	import RecordsTable from '$lib/components/hse/RecordsTable.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import { records, loadModule, loadState, loadErrors, filterBySite, createRecord, updateRecord, uploadImages, requireSite, daysBetween } from '$lib/hse/data';
	import { selectedSite, selectedArea, hseProfile, canManage } from '$lib/hse/context';
	import { SWO_STATUSES, SWO_OFFENCES } from '$lib/hse/constants';
	import { CHARTS } from '$lib/hse/metrics';
	import { mytToday } from '$lib/hse/deadlines';
	import { formatDMY } from '$lib/hse/dates';
	import DateInput from '$lib/components/hse/DateInput.svelte';
	import { prefill, takePrefill } from '$lib/hse/prefill';
	import { toast } from '$lib/stores/toast';
	import { validation, flagInvalid } from '$lib/validation';

	const D = $derived({ swo: filterBySite($records.swo, $selectedSite, $selectedArea) });
	const canSubmit = $derived($hseProfile?.canSubmit !== false);

	const blank = () => ({
		date: mytToday(),
		contractor: '',
		by: $hseProfile?.name ?? '',
		status: 'Open',
		lifted: '',
		verifier: '',
		hazard: '',
		offence: '',
		action: ''
	});
	let form = $state(blank());

	$effect(() => {
		const name = $hseProfile?.name;
		if (name) untrack(() => {
			if (!form.by) form.by = name;
		});
	});
	let area = $state('');
	let photos = $state([]);
	let saving = $state(false);
	let filled = $state([]);

	const lifted = $derived(form.status === 'Lifted');
	const FIELDS = $derived([
		{ k: 'date', l: 'Date Issued', t: 'date' },
		{ k: 'contractor', l: 'Contractor Involved' },
		{ k: 'by', l: 'Issuing Officer' },
		{ k: 'status', l: 'Status', t: 'select', o: SWO_STATUSES },
		{ k: 'lifted', l: 'Lift-off Date', t: 'date', opt: !lifted },
		{ k: 'verifier', l: 'Clearance Verified By', opt: !lifted },
		{ k: 'hazard', l: 'Hazard Details', t: 'textarea' },
		{ k: 'offence', l: 'Unsafe Act / Condition', t: 'textarea', hint: 'Offence committed, e.g. ' + SWO_OFFENCES[2] },
		{ k: 'action', l: 'Corrective Action Required', t: 'textarea' }
	]);

	async function applyPrefill() {
		const fields = takePrefill('swo');
		if (!fields) return;
		const keys = Object.keys(fields).filter((k) => k in form && fields[k] !== '' && fields[k] != null);
		for (const k of keys) form[k] = fields[k];
		filled = keys;
		await tick();
		document.getElementById('swo-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
		toast.info(`HSE Assistant filled ${keys.length} field(s). Review and edit before submitting.`);
	}

	$effect(() => {
		if ($prefill?.target === 'swo') applyPrefill();
	});

	onMount(async () => {
		if (!(await requireUser())) return;
		loadModule('swo');
	});

	async function submit(event) {
		event.preventDefault();
		if (saving) return;
		try {
			requireSite($selectedSite);
			if (lifted && form.lifted < form.date) {
				return flagInvalid('#swo-lifted', 'The lift-off date cannot be before the date issued.');
			}
			saving = true;
			const photoPaths = await uploadImages('swo', photos);
			await createRecord('swo', { ...form, site: $selectedSite, area, photoPaths });
			toast.success('Stop work order submitted.');
			form = blank();
			photos = [];
			filled = [];
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			saving = false;
		}
	}

	let liftRow = $state(null);
	let liftDate = $state(mytToday());
	let liftVerifier = $state('');
	let lifting = $state(false);

	function openLift(row) {
		liftRow = row;
		liftDate = mytToday();
		liftVerifier = $hseProfile?.name ?? '';
	}

	async function confirmLift(event) {
		event.preventDefault();
		if (!liftRow || lifting) return;
		if (liftDate < liftRow.date) return flagInvalid('#swo-lift-date', 'The lift-off date cannot be before the date issued.');
		lifting = true;
		try {
			await updateRecord(
				'swo',
				liftRow.id,
				{ status: 'Lifted', lifted_date: liftDate, verified_by: liftVerifier.trim(), days_to_lift: daysBetween(liftRow.date, liftDate) },
				'Lifted stop work order'
			);
			toast.success('Stop work order lifted.');
			liftRow = null;
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			lifting = false;
		}
	}
</script>

<div class="hse-page">
	<h2 class="hse-title danger">Stop Work Order (SWO)</h2>

	{#if !canSubmit}
		<p class="hse-notice warn">Your HSE role is Viewer, so you can read records but not submit them.</p>
	{/if}

	<form id="swo-form" class="hse-card accent-red hse-form" onsubmit={submit} use:validation>
		<SubmitTarget bind:area />
		<div class="hse-form-section">
			<p class="hse-form-label"><OctagonX size={14} /> Stop Work Order Details</p>
			<FieldGrid fields={FIELDS} bind:values={form} {filled} idPrefix="swo" />
		</div>
		<div class="hse-form-section">
			<p class="hse-form-label"><Camera size={14} /> Attachment(s)</p>
			<PhotoPicker bind:value={photos} />
		</div>
		<button class="hse-btn red lg block" disabled={saving || !canSubmit}>
			<Send size={17} /> {saving ? 'Submitting…' : 'Submit Stop Work Order'}
		</button>
	</form>

	{#if $hseProfile?.isAdmin}
		<section class="hse-card">
			<ChartBox build={(P) => CHARTS.swo(D, P)[0]} height={300} label="SWO issued vs resolved" />
		</section>
	{/if}

	<RecordsTable
		rows={D.swo}
		loading={$loadState.swo !== 'ready'}
		error={$loadErrors.swo}
		exportName="Stop Work Order"
		cols={[
			{ key: 'date', label: 'Issued' },
			{ key: 'contractor', label: 'Contractor Involved' },
			{ key: 'hazard', label: 'Offence', clip: true },
			{ key: 'by', label: 'Issued By' },
			{ key: 'status', label: 'Status', type: 'status' },
			{ key: 'days', label: 'Days to Lift', type: 'num' },
			{ key: 'photos', label: 'Attachment(s)', type: 'photo' }
		]}
	>
		{#snippet actions(row)}
			{#if row.status === 'Open' && canManage($hseProfile, row)}
				<button type="button" class="hse-link-btn" onclick={() => openLift(row)}>Lift order</button>
			{:else}
				<span class="hse-hint">{row.lifted ? `Lifted ${formatDMY(row.lifted)}` : '-'}</span>
			{/if}
		{/snippet}
	</RecordsTable>
</div>

<Modal open={Boolean(liftRow)} title="Lift Stop Work Order" size="sm" busy={lifting} onclose={() => (liftRow = null)}>
	{#if liftRow}
		<p class="lift-text">{liftRow.contractor || liftRow.area || liftRow.site} · issued {formatDMY(liftRow.date)}</p>
		<form id="lift-form" class="hse-fields one" onsubmit={confirmLift} use:validation>
			<label class="hse-field"><span class="req">Lift-off Date</span><DateInput id="swo-lift-date" bind:value={liftDate} required /></label>
			<label class="hse-field"><span class="req">Clearance Verified By</span><input bind:value={liftVerifier} required /></label>
		</form>
	{/if}
	{#snippet footer()}
		<button type="button" class="hse-btn ghost" onclick={() => (liftRow = null)} disabled={lifting}>Cancel</button>
		<button type="submit" form="lift-form" class="hse-btn navy" disabled={lifting}>{lifting ? 'Saving…' : 'Lift order'}</button>
	{/snippet}
</Modal>

<style>
	.hse-form-label {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.lift-text {
		margin: 0 0 12px;
		color: var(--muted);
	}
</style>