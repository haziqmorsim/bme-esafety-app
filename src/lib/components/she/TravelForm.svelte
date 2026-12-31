<script>
	import Send from '@lucide/svelte/icons/send';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import Paperclip from '@lucide/svelte/icons/paperclip';
	import X from '@lucide/svelte/icons/x';
	import Copy from '@lucide/svelte/icons/copy';
	import DateInput from '$lib/components/she/DateInput.svelte';
	import RemarksField from '$lib/components/she/RemarksField.svelte';
	import DraftNote from '$lib/components/she/DraftNote.svelte';
	import { createDraft } from '$lib/she/form-draft.svelte.js';
	import Need from '$lib/components/she/Need.svelte';
	import { validation, flagInvalid } from '$lib/validation';
	import { selectedSite, sheProfile, projectOptions, ALL_SITES } from '$lib/she/context';
	import { mytToday } from '$lib/she/deadlines';
	import {
		CLAIM_FORM_AMOUNTS,
		PAYERS,
		SITE_ALLOWANCE,
		travelRows,
		loadTravel,
		submitTravel,
		claimTotal,
		sssTotal,
		yesterdaysClaim,
		allowanceTaken
	} from '$lib/she/travel';
	import { onMount, untrack } from 'svelte';
	import { titleCase } from '$lib/title-case';
	import { toast } from '$lib/stores/toast';

	/** @type {{ kind: 'trf' | 'claim' | 'sss' }} */
	let { kind } = $props();

	const project = $derived($projectOptions.find((p) => p.name === $selectedSite));
	const projectText = $derived($selectedSite === ALL_SITES ? '' : [project?.code, $selectedSite].filter(Boolean).join(' — '));

	onMount(() => {
		if (kind === 'claim') loadTravel();
	});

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

	const previous = $derived(kind === 'claim' ? yesterdaysClaim($travelRows, $sheProfile?.id, $selectedSite === ALL_SITES ? '' : $selectedSite) : null);
	const otherAmounts = $derived(CLAIM_FORM_AMOUNTS.slice(1).some((k) => Number(draft[k] || 0) > 0));
	const needsFiles = $derived(kind === 'claim' && otherAmounts);

	function copyYesterday() {
		if (!previous) return toast.error('No claim from yesterday for this project.');
		if (Object.keys(draft).length && !confirm('Replace current claim draft?')) return;
		const d = previous.draft ?? {};
		draft = {
			date: mytToday(),
			project: d.project || '',
			route: d.route || '',
			trf: d.trf || '',
			allowanceCategory: d.allowanceCategory || '',
			'Site Allowance': SITE_ALLOWANCE[d.allowanceCategory] ?? 0
		};
		files = [];
		toast.info('Trip details and site allowance copied. Review before submitting.');
	}

	function reset() {
		draft = {};
		legs = [{ 'Project name/no.': projectText }];
		extra = [];
		files = [];
	}

	const autosave = createDraft(untrack(() => `travel-${kind}`), {
		read: () => ({ draft, legs, extra, files }),
		restore: (v) => {
			draft = v.draft ?? {};
			legs = v.legs ?? [{}];
			extra = v.extra ?? [];
			files = v.files ?? [];
		},
		reset
	});
	const track = autosave.track;

	async function submit(event) {
		event.preventDefault();
		if (saving) return;
		if (kind === 'trf' && draft.hotelCheckIn && draft.hotelCheckOut && draft.hotelCheckOut < draft.hotelCheckIn) {
			return flagInvalid('#trf-checkout', 'Check-out must not precede check-in.');
		}
		if (kind === 'claim') {
			if (Number(draft['Site Purchase'] || 0) > 0 && !String(draft['Site Purchase Description'] || '').trim()) {
				return flagInvalid('#claim-purchase-desc', 'Enter the Site Purchase Description.');
			}
			if (Number(draft['Site Allowance'] || 0) > 0 && allowanceTaken($travelRows, $sheProfile?.id, draft.date)) {
				return flagInvalid('#claim-allowance', 'A site allowance claim already exists for this date.');
			}
		}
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
			autosave.clear();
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

<DraftNote draft={autosave} />
<form class="hse-card accent hse-form travel" onsubmit={submit} use:validation use:track>
	<section class="hse-panel">
		<h4>Session & Access</h4>
		<div class="panel-body">
			<strong data-no-translate>{$sheProfile?.name ?? '—'}</strong>
			<p class="hse-hint">{$sheProfile?.isAdministration ? 'Administration' : $sheProfile?.isHod ? 'HOD' : 'Employee'} · Project: <span data-no-translate>{projectText || 'All Projects'}</span></p>
		</div>
	</section>

	{#if kind === 'trf'}
		<p class="hse-hint">TRF · Revision 3 · Administration review and HOD approval required two weeks before travel.</p>
		<section class="hse-panel"><h4>Requestor Information</h4><div class="panel-body hse-grid2">
			{@render field('Requestor Company', 'Requestor company')}
			{@render field('Requestor Designation', 'Requestor designation')}
			{@render field('Requestor Department', 'Requestor department')}
		</div></section>
		<section class="hse-panel"><h4>Traveller Information</h4><div class="panel-body hse-grid2">
			{@render field('Traveller Name', 'Traveller name')}
			{@render field('Traveller Company', 'Traveller company')}
			{@render field('Traveller Designation', 'Traveller designation')}
			{@render field('Traveller Department', 'Traveller department')}
			{@render field('I/C or Passport Reference', 'identity', 'text', false)}
			{@render field('Mobile Number', 'mobile', 'text', false)}
		</div></section>
		<section class="hse-panel"><h4>Travel Arrangements</h4><div class="panel-body hse-grid2">
			{@render field('Mode of Travel', 'mode', 'text', true, ['Road', 'Air', 'Others'])}
			{@render field('Vehicle Type', 'vehicle', 'text', false, ['Company Vehicle', 'Personal Vehicle', 'Others'])}
			{@render field('Car Registration / Other Details', 'registration', 'text', false)}
			{@render field('Hotel', 'hotel', 'text', false)}
			{@render field('Check-In Date', 'hotelCheckIn', 'date', false)}
			<label class="hse-field">
				<span>Check-Out Date</span>
				<DateInput id="trf-checkout" bind:value={() => draft.hotelCheckOut ?? '', (v) => (draft = { ...draft, hotelCheckOut: v })} min={draft.hotelCheckIn || undefined} />
			</label>
			{@render field('Fare to Be Borne By', 'payer', 'text', true, PAYERS)}
		</div></section>
		<section class="hse-panel"><h4>Business Trip Details</h4><div class="panel-body lines">
			<Need ok={legs.length > 0} label="Business trip" message="Add at least one trip." />
			{#each legs as leg, i (i)}
				<div class="line">
					<div class="hse-grid2">
						{#each LEG_FIELDS as [k, t] (k)}
							<label class="hse-field">
								<span class:req={!OPTIONAL_LEG.includes(k)}>{titleCase(k)}</span>
								{#if t === 'date'}
									<DateInput required message="{titleCase(k)} (trip {i + 1}) is required." bind:value={() => leg[k] ?? '', (v) => (legs[i] = { ...legs[i], [k]: v })} />
								{:else if !t}
									<textarea rows="2" required={!OPTIONAL_LEG.includes(k)} data-label="{titleCase(k)} (trip {i + 1})" value={leg[k] ?? ''} oninput={(e) => (legs[i] = { ...legs[i], [k]: e.currentTarget.value })}></textarea>
								{:else}
									<input type={t || 'text'} required={!OPTIONAL_LEG.includes(k)} data-label="{titleCase(k)} (trip {i + 1})" value={leg[k] ?? ''} oninput={(e) => (legs[i] = { ...legs[i], [k]: e.currentTarget.value })} />
								{/if}
							</label>
						{/each}
					</div>
					<button type="button" class="hse-btn ghost sm" onclick={() => (legs = legs.filter((_, j) => j !== i))}><Trash2 size={14} /> Remove Row</button>
				</div>
			{/each}
			<button type="button" class="hse-btn navy sm" onclick={() => (legs = [...legs, { 'Project name/no.': projectText }])}><Plus size={14} /> Add Row</button>
		</div></section>
		<section class="hse-panel"><h4>Additional Travellers</h4><div class="panel-body lines">
			{#each extra as person, i (i)}
				<div class="line">
					<div class="hse-grid2">
						{#each EXTRA_FIELDS as k (k)}
							<label class="hse-field">
								<span class="req">{titleCase(k)}</span>
								{#if k === 'Fare to be borne by'}
									<select required data-label="{titleCase(k)} (traveller {i + 1})" value={person[k] ?? ''} onchange={(e) => (extra[i] = { ...extra[i], [k]: e.currentTarget.value })}>
										<option value="">Select</option>{#each PAYERS as p (p)}<option value={p}>{p}</option>{/each}
									</select>
								{:else}
									<input required data-label="{titleCase(k)} (traveller {i + 1})" value={person[k] ?? ''} oninput={(e) => (extra[i] = { ...extra[i], [k]: e.currentTarget.value })} />
								{/if}
							</label>
						{/each}
					</div>
					<button type="button" class="hse-btn ghost sm" onclick={() => (extra = extra.filter((_, j) => j !== i))}><Trash2 size={14} /> Remove Row</button>
				</div>
			{/each}
			<button type="button" class="hse-btn navy sm" onclick={() => (extra = [...extra, {}])}><Plus size={14} /> Add Row</button>
		</div></section>
	{:else if kind === 'claim'}
		<div class="copy">
			<button type="button" class="hse-btn ghost sm" onclick={copyYesterday} disabled={!previous}><Copy size={14} /> Copy Yesterday's Claim</button>
			<small class="hse-hint">{previous ? 'Copies trip details and site allowance only. Review before submitting.' : 'No claim from yesterday for this project.'}</small>
		</div>
		<section class="hse-panel"><h4>Claim Information</h4><div class="panel-body hse-grid2">
			{@render field('Claim Date', 'date', 'date')}
			{@render field('Project', 'project')}
			{@render field('Travel Location (From-To)', 'route')}
			{@render field('Related TRF Reference', 'trf', 'text', false)}
		</div></section>
		<section class="hse-panel"><h4>Expense Breakdown</h4><div class="panel-body hse-grid2">
			<Need ok={total > 0} label="Claim amount" message="Enter the claim amount." />
			<label class="hse-field">
				<span>Site Allowance</span>
				<select id="claim-allowance" value={draft.allowanceCategory ?? ''} onchange={(e) => setAllowance(e.currentTarget.value)}>
					<option value="">No Site Allowance — RM0</option>
					{#each Object.entries(SITE_ALLOWANCE) as [k, v] (k)}<option value={k}>Peninsular (Hometown) to {k} (Site) — RM{v} / Day</option>{/each}
				</select>
				<small class="hse-hint">Automatic allowance: RM {Number(draft['Site Allowance'] || 0).toFixed(2)}</small>
			</label>
			{#each CLAIM_FORM_AMOUNTS.slice(1) as k (k)}
				{@render field(`${k} (RM)`, k, 'number', false)}
			{/each}
			{#if Number(draft['Site Purchase'] || 0) > 0}
				<label class="hse-field wide">
					<span class="req">Site Purchase Description</span>
					<textarea id="claim-purchase-desc" rows="3" required value={draft['Site Purchase Description'] ?? ''} oninput={(e) => (draft = { ...draft, 'Site Purchase Description': e.currentTarget.value })}></textarea>
				</label>
			{/if}
		</div></section>
		<div class="hse-total">Total claim: RM {total.toFixed(2)}</div>
	{:else}
		<section class="hse-panel"><h4>Employee & Project</h4><div class="panel-body hse-grid2">
			<Need ok={total > 0} label="Expense amount" message="Enter at least one amount." />
			{@render field('Employee Name', 'Employee name')}
			{@render field('Employee Number', 'Employee number')}
			{@render field('Project ID', 'Project ID')}
			{@render field('Project Name', 'Project name')}
		</div></section>
		<section class="hse-panel"><h4>Flight</h4><div class="panel-body hse-grid2">
			{@render field('Flight From', 'Flight from', 'text', false)}
			{@render field('Flight To', 'Flight to', 'text', false)}
			{@render field('Outbound Date', 'Outbound date', 'date', false)}
			{@render field('Return Date', 'Return date', 'date', false)}
			{@render field('Return Flights', 'Return flights', 'text', false, ['Yes', 'No'])}
			{@render field('Flight Amount (RM)', 'Flight amount', 'number', false)}
		</div></section>
		<section class="hse-panel"><h4>Petrol Mileage — Daily Commute</h4><div class="panel-body hse-grid2">
			{@render field('From', 'Daily commute from', 'text', false)}
			{@render field('To', 'Daily commute to', 'text', false)}
			{@render field('KM', 'Daily commute km', 'number', false)}
			{@render field('Amount (RM)', 'Daily commute amount', 'number', false)}
		</div></section>
		<section class="hse-panel"><h4>Petrol Mileage — Home Leave</h4><div class="panel-body hse-grid2">
			{@render field('From', 'Home leave from', 'text', false)}
			{@render field('To', 'Home leave to', 'text', false)}
			{@render field('KM', 'Home leave km', 'number', false)}
			{@render field('Amount (RM)', 'Home leave amount', 'number', false)}
		</div></section>
		<section class="hse-panel"><h4>Accommodation</h4><div class="panel-body hse-grid2">
			{@render field('Room Rental Rate', 'Room rental rate', 'number', false)}
			{@render field('Rental Rate Basis', 'Rental rate basis', 'text', false, ['Per day', 'Per month'])}
			{@render field('Tenure From', 'Tenure from', 'date', false)}
			{@render field('Tenure To', 'Tenure to', 'date', false)}
			{@render field('Room Rental Amount (RM)', 'Room rental amount', 'number', false)}
		</div></section>
		<section class="hse-panel"><h4>Site Expenses</h4><div class="panel-body hse-grid2">
			{@render field('Printing & Stationery Details and Justification', 'Printing & stationery details and justification', 'text', false)}
			{@render field('Printing Amount (RM)', 'Printing amount', 'number', false)}
			{@render field('Safety Equipment Details', 'Safety equipment details', 'text', false)}
			{@render field('Safety Equipment Amount (RM)', 'Safety equipment amount', 'number', false)}
			{@render field('Other Details', 'Other details', 'text', false)}
			{@render field('Other Amount (RM)', 'Other amount', 'number', false)}
		</div></section>
		<div class="hse-total">Total requested: RM {total.toFixed(2)}</div>
	{/if}

	<section class="hse-panel">
		<h4>Supporting Attachments{needsFiles ? ' (Required)' : ''}</h4>
		<div class="panel-body">
			{#if needsFiles}<Need ok={files.length > 0} label="Supporting documents" message="Attach the supporting documents (needed for claims other than site allowance)." />{/if}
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

	<RemarksField bind:value={() => draft.remark ?? '', (v) => (draft = { ...draft, remark: v })} id="travel-remarks" draft={autosave} />
	<button class="hse-btn navy lg block" disabled={saving || !$sheProfile}>
		<Send size={17} /> {saving ? 'Submitting…' : 'Submit for Approval'}
	</button>
</form>

<style>
	.copy {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}

	.wide {
		grid-column: 1 / -1;
	}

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