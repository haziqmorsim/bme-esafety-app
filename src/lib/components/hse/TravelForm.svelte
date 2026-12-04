<script>
	import Send from '@lucide/svelte/icons/send';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import Paperclip from '@lucide/svelte/icons/paperclip';
	import X from '@lucide/svelte/icons/x';
	import DateInput from '$lib/components/hse/DateInput.svelte';
	import Need from '$lib/components/hse/Need.svelte';
	import { validation } from '$lib/validation';
	import { selectedSite, hseProfile, projectOptions, ALL_SITES } from '$lib/hse/context';
	import { mytToday } from '$lib/hse/deadlines';
	import {
		CLAIM_AMOUNTS,
		PAYERS,
		SITE_ALLOWANCE,
		submitTravel,
		claimTotal,
		sssTotal
	} from '$lib/hse/travel';
	import { toast } from '$lib/stores/toast';

	/** @type {{ kind: 'trf' | 'claim' | 'sss' }} */
	let { kind } = $props();

	const project = $derived($projectOptions.find((p) => p.name === $selectedSite));
	const projectText = $derived($selectedSite === ALL_SITES ? '' : [project?.code, $selectedSite].filter(Boolean).join(' — '));

	let draft = $state({});
	let legs = $state([{}]);
	let extra = $state([]);
	let files = $state([]);
	let saving = $state(false);

	$effect.pre(() => {
		if (kind === 'trf' && legs.length === 1 && !legs[0]['Project name/no.'] && projectText) legs[0]['Project name/no.'] = projectText;
	});

	const total = $derived(kind === 'claim' ? claimTotal(draft) : kind === 'sss' ? sssTotal(draft) : 0);
	const LEG_FIELDS = $derived([
		['From'],
		['To'],
		['Departure date', 'date'],
		['Departure time', 'time'],
		['Purpose of travel'],
		['Project name/no.'],
		...(draft.mode === 'Air' ? [['Preferred Airline'], ['Flight No.'], ['Baggage (kg)'], ['Meal on board']] : [])
	]);
	const OPTIONAL_LEG = ['Preferred Airline', 'Flight No.', 'Baggage (kg)', 'Meal on board'];
	const EXTRA_FIELDS = ['Traveller name', 'Identity reference', 'Department', 'Designation', 'Fare to be borne by'];

	function pickFiles(event) {
		const list = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		const tooBig = list.find((f) => f.size > 12 * 1024 * 1024);
		if (tooBig) return toast.error(`${tooBig.name} is larger than 12 MB.`);
		files = [...files, ...list].slice(0, 10);
	}

	function setAllowance(category) {
		draft = { ...draft, allowanceCategory: category, 'Site Allowance': SITE_ALLOWANCE[category] ?? 0 };
	}

	function reset() {
		draft = {};
		legs = [{ 'Project name/no.': projectText }];
		extra = [];
		files = [];
	}

	async function submit(event) {
		event.preventDefault();
		if (saving) return;
		try {
			saving = true;
			const record = await submitTravel(kind === 'trf' ? 'TRF' : kind === 'claim' ? 'Claim' : 'SSS Expense', {
				site: $selectedSite === ALL_SITES ? '' : $selectedSite,
				projectCode: project?.code ?? '',
				draft: $state.snapshot(draft),
				legs: kind === 'trf' ? $state.snapshot(legs) : [],
				extra: kind === 'trf' ? $state.snapshot(extra) : [],
				files,
				total
			});
			toast.success(`${record.ref || 'Request'} submitted for Administration review.`);
			reset();
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			saving = false;
		}
	}
</script>

{#snippet field(label, key, type = 'text', required = true, options = null)}
	<label class="hse-field">
		<span class:req={required}>{label}</span>
		{#if options}
			<select {required} value={draft[key] ?? ''} onchange={(e) => (draft = { ...draft, [key]: e.currentTarget.value })}>
				<option value="">Select</option>
				{#each options as o (o)}<option value={o}>{o}</option>{/each}
			</select>
		{:else if type === 'date'}
			<DateInput {required} bind:value={() => draft[key] ?? '', (v) => (draft = { ...draft, [key]: v })} />
		{:else}
			<input
				{type}
				{required}
				min={type === 'number' ? 0 : undefined}
				step={type === 'number' ? '0.01' : undefined}
				value={draft[key] ?? ''}
				oninput={(e) => (draft = { ...draft, [key]: e.currentTarget.value })}
			/>
		{/if}
	</label>
{/snippet}

<form class="hse-card accent hse-form travel" onsubmit={submit} use:validation>
	<h2 class="hse-card-title">
		{kind === 'trf' ? 'Travel Requisition Form' : kind === 'claim' ? 'Claims' : 'SSS Expenses Request'}
	</h2>

	<section class="hse-panel">
		<h4>Session & access</h4>
		<div class="panel-body">
			<strong data-no-translate>{$hseProfile?.name ?? '—'}</strong>
			<p class="hse-hint">{$hseProfile?.isAdministration ? 'Administration' : $hseProfile?.isHod ? 'HOD' : 'Employee'} · Project: <span data-no-translate>{projectText || 'All Projects'}</span></p>
		</div>
	</section>

	{#if kind === 'trf'}
		<p class="hse-hint">TRF · Revision 3 · Administration review and HOD approval required two weeks before travel.</p>
		<section class="hse-panel"><h4>Requestor information</h4><div class="panel-body hse-grid2">
			{@render field('Requestor company', 'Requestor company')}
			{@render field('Requestor designation', 'Requestor designation')}
			{@render field('Requestor department', 'Requestor department')}
		</div></section>
		<section class="hse-panel"><h4>Traveller information</h4><div class="panel-body hse-grid2">
			{@render field('Traveller name', 'Traveller name')}
			{@render field('Traveller company', 'Traveller company')}
			{@render field('Traveller designation', 'Traveller designation')}
			{@render field('Traveller department', 'Traveller department')}
			{@render field('I/C or passport reference', 'identity', 'text', false)}
			{@render field('Mobile number', 'mobile', 'text', false)}
		</div></section>
		<section class="hse-panel"><h4>Travel arrangements</h4><div class="panel-body hse-grid2">
			{@render field('Mode of travel', 'mode', 'text', true, ['Road', 'Air', 'Others'])}
			{@render field('Vehicle type', 'vehicle', 'text', false, ['Company Vehicle', 'Personal Vehicle', 'Others'])}
			{@render field('Car registration / other details', 'registration', 'text', false)}
			{@render field('Fare to be borne by', 'payer', 'text', true, PAYERS)}
			{@render field('Hotel', 'hotel', 'text', false)}
			{@render field('Hotel No. of Nights', 'hotelNights', 'number', false)}
		</div></section>
		<section class="hse-panel"><h4>Business trip details</h4><div class="panel-body lines">
			<Need ok={legs.length > 0} label="Business trip" message="Add at least one trip." />
			{#each legs as leg, i (i)}
				<div class="line">
					<div class="hse-grid2">
						{#each LEG_FIELDS as [k, t] (k)}
							<label class="hse-field">
								<span class:req={!OPTIONAL_LEG.includes(k)}>{k === 'Project name/no.' ? 'Project Name/No.' : k}</span>
								{#if t === 'date'}
									<DateInput required message="{k} (trip {i + 1}) is required." bind:value={() => leg[k] ?? '', (v) => (legs[i] = { ...legs[i], [k]: v })} />
								{:else}
									<input type={t || 'text'} required={!OPTIONAL_LEG.includes(k)} data-label="{k === 'Project name/no.' ? 'Project Name/No.' : k} (trip {i + 1})" value={leg[k] ?? ''} oninput={(e) => (legs[i] = { ...legs[i], [k]: e.currentTarget.value })} />
								{/if}
							</label>
						{/each}
					</div>
					<button type="button" class="hse-btn ghost sm" onclick={() => (legs = legs.filter((_, j) => j !== i))}><Trash2 size={14} /> Remove row</button>
				</div>
			{/each}
			<button type="button" class="hse-btn navy sm" onclick={() => (legs = [...legs, { 'Project name/no.': projectText }])}><Plus size={14} /> Add row</button>
		</div></section>
		<section class="hse-panel"><h4>Additional travellers</h4><div class="panel-body lines">
			{#each extra as person, i (i)}
				<div class="line">
					<div class="hse-grid2">
						{#each EXTRA_FIELDS as k (k)}
							<label class="hse-field">
								<span class="req">{k}</span>
								{#if k === 'Fare to be borne by'}
									<select required data-label="{k} (traveller {i + 1})" value={person[k] ?? ''} onchange={(e) => (extra[i] = { ...extra[i], [k]: e.currentTarget.value })}>
										<option value="">Select</option>{#each PAYERS as p (p)}<option value={p}>{p}</option>{/each}
									</select>
								{:else}
									<input required data-label="{k} (traveller {i + 1})" value={person[k] ?? ''} oninput={(e) => (extra[i] = { ...extra[i], [k]: e.currentTarget.value })} />
								{/if}
							</label>
						{/each}
					</div>
					<button type="button" class="hse-btn ghost sm" onclick={() => (extra = extra.filter((_, j) => j !== i))}><Trash2 size={14} /> Remove row</button>
				</div>
			{/each}
			<button type="button" class="hse-btn navy sm" onclick={() => (extra = [...extra, {}])}><Plus size={14} /> Add row</button>
		</div></section>
	{:else if kind === 'claim'}
		<section class="hse-panel"><h4>Claim information</h4><div class="panel-body hse-grid2">
			{@render field('Claim date', 'date', 'date')}
			{@render field('Project', 'project')}
			{@render field('Travel Location (From-To)', 'route')}
			{@render field('Related TRF reference', 'trf', 'text', false)}
		</div></section>
		<section class="hse-panel"><h4>Expense breakdown</h4><div class="panel-body hse-grid2">
			<Need ok={total > 0} label="Claim amount" message="Enter the claim amount." />
			<label class="hse-field">
				<span>Site Allowance</span>
				<select value={draft.allowanceCategory ?? ''} onchange={(e) => setAllowance(e.currentTarget.value)}>
					<option value="">No Site Allowance — RM0</option>
					{#each Object.entries(SITE_ALLOWANCE) as [k, v] (k)}<option value={k}>Peninsular (Hometown) to {k} (Site) — RM{v} / Day</option>{/each}
				</select>
				<small class="hse-hint">Automatic allowance: RM {Number(draft['Site Allowance'] || 0).toFixed(2)}</small>
			</label>
			{#each CLAIM_AMOUNTS.slice(1) as k (k)}
				{@render field(`${k} (RM)`, k, 'number', false)}
			{/each}
			{@render field('Remark', 'remark', 'text', false)}
		</div></section>
		<div class="hse-total">Total claim: RM {total.toFixed(2)}</div>
	{:else}
		<section class="hse-panel"><h4>Employee & project</h4><div class="panel-body hse-grid2">
			<Need ok={total > 0} label="Expense amount" message="Enter at least one amount." />
			{@render field('Employee name', 'Employee name')}
			{@render field('Employee number', 'Employee number')}
			{@render field('Project ID', 'Project ID')}
			{@render field('Project name', 'Project name')}
		</div></section>
		<section class="hse-panel"><h4>Flight</h4><div class="panel-body hse-grid2">
			{@render field('Flight from', 'Flight from', 'text', false)}
			{@render field('Outbound date', 'Outbound date', 'date', false)}
			{@render field('Flight to', 'Flight to', 'text', false)}
			{@render field('Return date', 'Return date', 'date', false)}
			{@render field('Return flights', 'Return flights', 'text', false, ['Yes', 'No'])}
			{@render field('Flight amount (RM)', 'Flight amount', 'number', false)}
		</div></section>
		<section class="hse-panel"><h4>Petrol mileage — daily commute</h4><div class="panel-body hse-grid2">
			{@render field('Leave', 'Daily commute from', 'text', false)}
			{@render field('To', 'Daily commute to', 'text', false)}
			{@render field('KM', 'Daily commute km', 'number', false)}
			{@render field('Amount (RM)', 'Daily commute amount', 'number', false)}
		</div></section>
		<section class="hse-panel"><h4>Petrol mileage — home leave</h4><div class="panel-body hse-grid2">
			{@render field('Leave', 'Home leave from', 'text', false)}
			{@render field('To', 'Home leave to', 'text', false)}
			{@render field('KM', 'Home leave km', 'number', false)}
			{@render field('Amount (RM)', 'Home leave amount', 'number', false)}
		</div></section>
		<section class="hse-panel"><h4>Accommodation</h4><div class="panel-body hse-grid2">
			{@render field('Room rental rate', 'Room rental rate', 'number', false)}
			{@render field('Rental rate basis', 'Rental rate basis', 'text', false, ['Per day', 'Per month'])}
			{@render field('Tenure from', 'Tenure from', 'date', false)}
			{@render field('Tenure to', 'Tenure to', 'date', false)}
			{@render field('Room rental amount (RM)', 'Room rental amount', 'number', false)}
		</div></section>
		<section class="hse-panel"><h4>Site expenses</h4><div class="panel-body hse-grid2">
			{@render field('Printing & stationery details and justification', 'Printing & stationery details and justification', 'text', false)}
			{@render field('Printing amount (RM)', 'Printing amount', 'number', false)}
			{@render field('Safety equipment details', 'Safety equipment details', 'text', false)}
			{@render field('Safety equipment amount (RM)', 'Safety equipment amount', 'number', false)}
			{@render field('Other details', 'Other details', 'text', false)}
			{@render field('Other amount (RM)', 'Other amount', 'number', false)}
		</div></section>
		<div class="hse-total">Total requested: RM {total.toFixed(2)}</div>
	{/if}

	<section class="hse-panel">
		<h4>Supporting attachments{kind === 'claim' ? ' (required)' : ''}</h4>
		<div class="panel-body">
			{#if kind === 'claim'}<Need ok={files.length > 0} label="Supporting documents" message="Attach the supporting documents." />{/if}
			<label class="hse-btn ghost sm upload" for="travel-files-{kind}"><Paperclip size={14} /> Upload a File</label>
			<input id="travel-files-{kind}" type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx" onchange={pickFiles} hidden />
			<small class="hse-hint">Photos, PDF, Word or Excel · up to 10 files, 12 MB each</small>
			{#if files.length}
				<ul class="files">
					{#each files as f, i (f.name + i)}
						<li><span data-no-translate>{f.name}</span><button type="button" aria-label="Remove {f.name}" onclick={() => (files = files.filter((_, j) => j !== i))}><X size={13} /></button></li>
					{/each}
				</ul>
			{/if}
		</div>
	</section>

	<button class="hse-btn navy lg block" disabled={saving || !$hseProfile}>
		<Send size={17} /> {saving ? 'Submitting…' : 'Submit for approval'}
	</button>
</form>

<style>
	.panel-body {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 12px;
	}

	.panel-body.hse-grid2 {
		display: grid;
	}

	.lines .line {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 12px;
		border: 1px solid var(--line-soft);
		border-radius: 10px;
		background: var(--surface-alt);
	}

	.lines .line > button,
	.lines > button {
		align-self: flex-start;
	}

	.upload {
		align-self: flex-start;
	}

	.files {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.files li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 6px 10px;
		border: 1px solid var(--line-soft);
		border-radius: 8px;
		font-size: 13px;
	}

	.files button {
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: var(--mist);
		color: var(--muted);
	}
</style>