<script>
	import { onMount, tick, untrack } from 'svelte';
	import OctagonX from '@lucide/svelte/icons/octagon-x';
	import Camera from '@lucide/svelte/icons/camera';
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
	import Modal from '$lib/components/Modal.svelte';
	import { visibleRecords, loadModule, loadState, loadErrors, filterBySite, createRecord, updateRecord, uploadImages, requireSite, daysBetween } from '$lib/she/data';
	import { selectedSite, selectedArea, sheProfile, canManage } from '$lib/she/context';
	import { canSee } from '$lib/she/access';
	import { SWO_STATUSES, SWO_OFFENCES } from '$lib/she/constants';
	import { CHARTS } from '$lib/she/metrics';
	import { mytToday } from '$lib/she/deadlines';
	import { formatDMY } from '$lib/she/dates';
	import DateInput from '$lib/components/she/DateInput.svelte';
	import { prefill, takePrefill } from '$lib/she/prefill';
	import { toast } from '$lib/stores/toast';
	import { validation, flagInvalid } from '$lib/validation';

	const D = $derived({ swo: filterBySite($visibleRecords.swo, $selectedSite, $selectedArea) });
	const canSubmit = $derived($sheProfile?.canSubmit !== false);

	const blank = () => ({
		date: mytToday(),
		contractor: '',
		by: $sheProfile?.name ?? '',
		status: 'Open',
		lifted: '',
		verifier: '',
		hazard: '',
		offence: '',
		action: '',
		formRemarks: ''
	});
	let form = $state(blank());

	$effect(() => {
		const name = $sheProfile?.name;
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
		{ k: 'lifted', l: 'Lift-Off Date', t: 'date', opt: !lifted },
		{ k: 'verifier', l: 'Clearance Verified By', opt: !lifted },
		{ k: 'hazard', l: 'Hazard Details', t: 'textarea' },
		{ k: 'offence', l: 'Unsafe Act / Condition', t: 'textarea', hint: 'Offence committed, e.g. ' + SWO_OFFENCES[2] },
		{ k: 'action', l: 'Corrective Action Required', t: 'textarea' }
	]);

	function reset() {
		form = blank();
		photos = [];
		filled = [];
	}

	const draft = createDraft('swo', {
		read: () => ({ form, area, photos }),
		restore: (v) => {
			form = { ...blank(), ...v.form };
			area = v.area ?? '';
			photos = v.photos ?? [];
		},
		reset
	});
	const track = draft.track;

	async function applyPrefill() {
		const fields = takePrefill('swo');
		if (!fields) return;
		await draft.ready;
		draft.touch();
		const keys = Object.keys(fields).filter((k) => k in form && fields[k] !== '' && fields[k] != null);
		for (const k of keys) form[k] = fields[k];
		filled = keys;
		await tick();
		document.getElementById('swo-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
		toast.info(`SHE Assistant filled ${keys.length} field(s). Review and edit before submitting.`);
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
			reset();
			draft.clear();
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
		liftVerifier = $sheProfile?.name ?? '';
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
	{#if !canSubmit}
		<p class="hse-notice warn">Your SHE role is Viewer, so you can read records but not submit them.</p>
	{/if}

	<DraftNote {draft} />
	<form id="swo-form" class="hse-card accent-red hse-form" onsubmit={submit} use:validation use:track>
		<SubmitTarget bind:area />
		<div class="hse-form-section">
			<p class="hse-form-label"><OctagonX size={14} /> Stop Work Order Details</p>
			<FieldGrid fields={FIELDS} bind:values={form} {filled} idPrefix="swo" />
		</div>
		<PhotoPicker bind:value={photos} />
		<RemarksField bind:value={form.formRemarks} id="swo-remarks" {draft} />
		<button class="hse-btn red lg block" disabled={saving || !canSubmit}>
			<Send size={17} /> {saving ? 'Submitting…' : 'Submit Stop Work Order'}
		</button>
	</form>

	{#if canSee('form-charts', $sheProfile)}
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
			{ key: 'formRemarks', label: 'Remarks', clip: true },
			{ key: 'photos', label: 'Attachment(s)', type: 'photo' }
		]}
	>
		{#snippet actions(row)}
			{#if row.status === 'Open' && canManage($sheProfile, row)}
				<button type="button" class="hse-link-btn" onclick={() => openLift(row)}>Lift Order</button>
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
			<label class="hse-field"><span class="req">Lift-Off Date</span><DateInput id="swo-lift-date" bind:value={liftDate} required /></label>
			<label class="hse-field"><span class="req">Clearance Verified By</span><input bind:value={liftVerifier} required /></label>
		</form>
	{/if}
	{#snippet footer()}
		<button type="button" class="hse-btn ghost" onclick={() => (liftRow = null)} disabled={lifting}>Cancel</button>
		<button type="submit" form="lift-form" class="hse-btn navy" disabled={lifting}>{lifting ? 'Saving…' : 'Lift Order'}</button>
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