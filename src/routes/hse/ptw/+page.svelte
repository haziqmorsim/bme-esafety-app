<script>
	import { onMount } from 'svelte';
	import FileBadge from '@lucide/svelte/icons/file-badge';
	import Send from '@lucide/svelte/icons/send';
	import { requireUser } from '$lib/auth-guard';
	import FieldGrid from '$lib/components/hse/FieldGrid.svelte';
	import SubmitTarget from '$lib/components/hse/SubmitTarget.svelte';
	import PhotoPicker from '$lib/components/hse/PhotoPicker.svelte';
	import ChartBox from '$lib/components/hse/ChartBox.svelte';
	import RecordsTable from '$lib/components/hse/RecordsTable.svelte';
	import { records, loadModule, loadState, loadErrors, filterBySite, createRecord, updateRecord, uploadImages, requireSite } from '$lib/hse/data';
	import { selectedSite, selectedArea, hseProfile, canManage } from '$lib/hse/context';
	import { PTW_WORKFLOWS, PTW_CATEGORIES, PTW_STATUSES } from '$lib/hse/constants';
	import { CHARTS } from '$lib/hse/metrics';
	import { mytToday } from '$lib/hse/deadlines';
	import { formatDMYTime } from '$lib/hse/dates';
	import { toast } from '$lib/stores/toast';

	onMount(async () => {
		if (!(await requireUser())) return;
		loadModule('ptw');
	});

	const all = $derived($records.ptw ?? []);
	const D = $derived({ ptw: filterBySite(all, $selectedSite, $selectedArea) });
	const canSubmit = $derived($hseProfile?.canSubmit !== false);

	const blank = () => ({
		type: 'General',
		sub: 'Hot Work',
		date: mytToday(),
		status: 'Pending',
		vfrom: '',
		vto: '',
		scope: ''
	});
	let form = $state(blank());
	let area = $state('');
	let photos = $state([]);
	let saving = $state(false);

	const client = $derived(form.type === 'Client');
	const fields = $derived([
		...(form.type === 'High Risk' ? [{ k: 'sub', l: 'High-Risk Category', t: 'select', o: PTW_CATEGORIES.slice(1) }] : []),
		{ k: 'date', l: 'Issue Date', t: 'date' },
		{ k: 'status', l: 'Approval Status', t: 'select', o: PTW_STATUSES },
		{ k: 'vfrom', l: 'Valid From', t: 'datetime-local' },
		{ k: 'vto', l: 'Valid To', t: 'datetime-local' },
		{ k: 'scope', l: 'Scope of Work', t: 'textarea' }
	]);

	function nextNumber(type) {
		const prefix = type === 'General' ? 'GEN' : type === 'Client' ? 'CL' : 'HR';
		return `PTW-${prefix}-${String(all.length + 1).padStart(3, '0')}`;
	}

	async function submit(event) {
		event.preventDefault();
		if (saving) return;
		try {
			requireSite($selectedSite);
			if (client && !photos.length) throw new Error('Client permit photo evidence is required.');
			if (!client && form.vfrom && form.vto && form.vto < form.vfrom) throw new Error('"Valid To" must be after "Valid From".');
			saving = true;
			const photoPaths = await uploadImages('ptw', photos.map((p) => p.blob));
			const values = client
				? { type: 'Client', status: 'Submitted', date: mytToday(), sub: '-', scope: '', vfrom: '', vto: '' }
				: { ...form };
			const record = await createRecord('ptw', { ...values, no: nextNumber(values.type), site: $selectedSite, area, photoPaths });
			toast.success(`${record.no} submitted.`);
			form = blank();
			photos = [];
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			saving = false;
		}
	}

	async function setStatus(row, status) {
		try {
			await updateRecord('ptw', row.id, { status }, `Permit ${status}`);
			toast.success(`${row.no} is now ${status}.`);
		} catch (error) {
			toast.error(error?.message ?? String(error));
		}
	}
</script>

<div class="hse-page">
	<div class="hse-head">
		<div>
			<h1>Permit To Work (PTW)</h1>
			<p class="hse-sub">General, high-risk and client permits with validity period and photo evidence.</p>
		</div>
	</div>

	{#if !canSubmit}
		<p class="hse-notice warn">Your HSE role is Viewer, so you can read records but not submit them.</p>
	{/if}

	<div class="hse-split">
		<form class="hse-card accent hse-form" onsubmit={submit}>
			<h2 class="hse-card-title"><FileBadge size={18} /> New Permit</h2>
			<SubmitTarget bind:area />
			<label class="hse-field wide">
				<span class="req">Permit Workflow</span>
				<select bind:value={form.type}>
					{#each PTW_WORKFLOWS as w (w)}<option value={w}>{w}</option>{/each}
				</select>
			</label>
			{#if !client}
				<FieldGrid {fields} bind:values={form} idPrefix="ptw" isRequired={(f) => (['vfrom', 'vto', 'scope'].includes(f.k) ? false : undefined)} />
			{:else}
				<p class="hse-notice">A client permit is recorded as <b>Submitted</b> with today's date. Attach a clear photo of the client's permit.</p>
			{/if}
			<PhotoPicker bind:value={photos} title={client ? 'Client permit photo evidence' : 'Permit photo evidence (optional)'} required={client} />
			<p class="hse-hint">Permit number: <b>{nextNumber(client ? 'Client' : form.type)}</b> (assigned on submit)</p>
			<button class="hse-btn navy lg block" disabled={saving || !canSubmit}>
				<Send size={17} /> {saving ? 'Submitting…' : client ? 'Submit Client Permit Evidence' : 'Submit Permit'}
			</button>
		</form>
		<div class="hse-stack">
			<section class="hse-card" style="--i:1">
				<ChartBox build={(P) => CHARTS.ptw(D, P)[0]} label="PTW by status" />
			</section>
			<section class="hse-card" style="--i:2">
				<ChartBox build={(P) => CHARTS.ptw(D, P)[1]} label="High-risk PTW by type" />
			</section>
		</div>
	</div>

	<RecordsTable
		rows={D.ptw}
		loading={$loadState.ptw !== 'ready'}
		error={$loadErrors.ptw}
		cols={[
			{ key: 'no', label: 'Permit No' },
			{ key: 'type', label: 'Workflow' },
			{ key: 'sub', label: 'Category' },
			{ key: 'scope', label: 'Scope', clip: true },
			{ key: 'date', label: 'Issued', sub: (r) => (r.vto ? `Valid to ${formatDMYTime(r.vto)}` : '') },
			{ key: 'status', label: 'Status', type: 'status' },
			{ key: 'photos', label: 'Photo', type: 'photo' }
		]}
	>
		{#snippet actions(row)}
			{#if canManage($hseProfile, row) && row.status === 'Pending'}
				<button type="button" class="hse-link-btn" onclick={() => setStatus(row, 'Active')}>Activate</button>
			{:else if canManage($hseProfile, row) && row.status === 'Active'}
				<button type="button" class="hse-link-btn" onclick={() => setStatus(row, 'Closed')}>Close</button>
			{:else}
				<span class="hse-hint">-</span>
			{/if}
		{/snippet}
	</RecordsTable>
</div>