<script>
	import Send from '@lucide/svelte/icons/send';
	import Printer from '@lucide/svelte/icons/printer';
	import Download from '@lucide/svelte/icons/download';
	import DateInput from '$lib/components/she/DateInput.svelte';
	import DocUpload from '$lib/components/she/DocUpload.svelte';
	import PhotoPicker from '$lib/components/she/PhotoPicker.svelte';
	import SignaturePad from '$lib/components/she/SignaturePad.svelte';
	import RemarksField from '$lib/components/she/RemarksField.svelte';
	import DraftNote from '$lib/components/she/DraftNote.svelte';
	import { createDraft } from '$lib/she/form-draft.svelte.js';
	import Need from '$lib/components/she/Need.svelte';
	import { createRecord, uploadFiles, requireSite } from '$lib/she/data';
	import { selectedSite, sheProfile, ALL_SITES } from '$lib/she/context';
	import { validation, flagInvalid } from '$lib/validation';
	import { PTW_WORKFLOWS, PTW_HIGH_RISK, PTW_CONTROL_MEASURES } from '$lib/she/constants';
	import { mytToday } from '$lib/she/deadlines';
	import { toIsoDate } from '$lib/she/dates';
	import { shiftDay } from '$lib/she/weekly';
	import { newPermitNo, PTW_VALID_DAYS, PTW_DOC_LABELS, CONFINED_DOCS, liftingDocsFor } from '$lib/she/ptw';
	import { toast } from '$lib/stores/toast';

	let { disabled = false } = $props();

	const blank = () => ({
		type: 'General',
		sub: 'Hot Work',
		date: mytToday(),
		scope: '',
		controlMeasure: '',
		formRemarks: ''
	});
	let form = $state(blank());
	const emptyDocs = () => Object.fromEntries(Object.keys(PTW_DOC_LABELS).map((k) => [k, null]));
	let docs = $state(emptyDocs());
	let calibration = $state('');
	let tonnes = $state('');
	let photos = $state([]);
	let company = $state('');
	let rep = $state('');
	let signature = $state('');
	let saving = $state(false);

	const client = $derived(form.type === 'Client');
	const confined = $derived(form.type === 'High Risk' && form.sub === 'Confined Space');
	const lifting = $derived(form.type === 'High Risk' && form.sub === 'Lifting');
	const liftDocs = $derived(lifting ? liftingDocsFor(tonnes) : []);
	const highRisk = $derived(form.type === 'High Risk');
	const validUntil = $derived(toIsoDate(form.date) ? shiftDay(form.date, PTW_VALID_DAYS) : '');
	const heavy = $derived(lifting && Number(tonnes) >= 5);

	function resetDocs() {
		docs = emptyDocs();
		calibration = '';
		tonnes = '';
	}

	function reset() {
		form = blank();
		resetDocs();
		photos = [];
		rep = '';
		signature = '';
	}

	const draft = createDraft('ptw', {
		enabled: () => !disabled,
		read: () => ({ form, docs, calibration, tonnes, photos, company, rep }),
		restore: (v) => {
			form = { ...blank(), ...v.form };
			docs = { ...emptyDocs(), ...v.docs };
			calibration = v.calibration ?? '';
			tonnes = v.tonnes ?? '';
			photos = v.photos ?? [];
			company = v.company ?? '';
			rep = v.rep ?? '';
		},
		reset: () => {
			reset();
			company = '';
		}
	});
	const track = draft.track;

	async function submit(event) {
		event.preventDefault();
		if (saving) return;
		try {
			requireSite($selectedSite);
			const vfrom = `${form.date}T00:00:00+08:00`;
			const vto = `${validUntil}T23:59:59+08:00`;
			if (!(Date.parse(vto) > Date.now())) {
				return flagInvalid('#ptw-date', `The permit would already be expired. Choose an Issue Date within the last ${PTW_VALID_DAYS} days.`);
			}
			if (lifting && !(Number(tonnes) > 0)) return flagInvalid('#ptw-tonnes', 'Enter the lifting load in tonnes.');
			saving = true;
			const documents = {};
			for (const key of confined ? CONFINED_DOCS : liftDocs) {
				const [path] = await uploadFiles('ptw', [docs[key].file]);
				documents[key] = { name: docs[key].name, path };
			}
			const photoPaths = await uploadFiles('ptw', photos);
			const now = new Date().toISOString();
			const by = client ? $sheProfile?.name ?? 'Client permit' : company.trim();
			await createRecord('ptw', {
				...form,
				vfrom,
				vto,
				controlMeasure: client ? '' : form.controlMeasure,
				sub: form.type === 'High Risk' ? form.sub : '-',
				no: newPermitNo(form.type, form.date),
				status: 'Pending Project Engineer',
				site: $selectedSite,
				photoPaths,
				documents,
				calibrationValidity: confined ? calibration : '',
				aespWorkers: confined
					? [{ id: `w${Date.now()}`, name: 'Original AESP worker (name not recorded)', certificate: documents.aesp, addedAt: now }]
					: [],
				liftingTonnes: lifting ? Number(tonnes) : null,
				clientEvidence: client,
				contractorName: client ? '' : company.trim(),
				supervisorName: client ? '' : rep.trim(),
				contractorSignature: client ? '' : signature,
				submittedAt: now,
				approvalHistory: [{ action: client ? 'Client permit evidence submitted' : 'Submitted', by, at: now }]
			});
			toast.success(client ? 'Client permit evidence submitted for Project Engineer review.' : 'Permit submitted for Project Engineer review.');
			reset();
			draft.clear();
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			saving = false;
		}
	}
</script>

<DraftNote {draft} signed={!client} />
<form class="hse-card accent hse-form ptw-form" onsubmit={submit} use:validation use:track>
	<div class="hse-section-head">
		<strong>01 · Permit Information</strong>
		<small>Select the permit type and complete the work details.</small>
	</div>
	<div class="hse-need">
		<p class="project">Project: <b data-no-translate>{$selectedSite === ALL_SITES ? 'Not selected' : $selectedSite}</b></p>
		<Need ok={$selectedSite !== ALL_SITES} label="Project" message="Select a project in the page banner before submitting." />
	</div>
	<div class="hse-grid2">
		<label class="hse-field wide">
			<span class="req">Permit Workflow</span>
			<select bind:value={form.type} onchange={resetDocs}>
				{#each PTW_WORKFLOWS as w (w)}<option value={w}>{w}</option>{/each}
			</select>
		</label>
		{#if form.type === 'High Risk'}
			<label class="hse-field">
				<span class="req">High-Risk Category</span>
				<select bind:value={form.sub} onchange={resetDocs}>
					{#each PTW_HIGH_RISK as c (c)}<option value={c}>{c}</option>{/each}
				</select>
			</label>
		{/if}
		<label class="hse-field"><span class="req">Issue Date</span><DateInput id="ptw-date" bind:value={form.date} required /></label>
		<label class="hse-field">
			<span>Valid Until</span>
			<DateInput id="ptw-valid-until" value={validUntil} disabled />
			<small class="hse-hint">
				Set automatically to {PTW_VALID_DAYS} days after the Issue Date.{#if highRisk}{' '}High Risk permits still expire 24 hours after the Project Engineer approves them.{/if}
			</small>
		</label>
		{#if highRisk}
			<p class="hse-notice daily"><span><b>Submission Open Daily.</b> You can submit a High Risk permit every day, even if an earlier permit is still valid.</span></p>
		{/if}
		<label class="hse-field wide"><span class="req">Scope of Work</span><textarea rows="3" bind:value={form.scope} required></textarea></label>
		{#if !client}
			<label class="hse-field wide">
				<span>Control Measures</span>
				<select bind:value={form.controlMeasure}>
					<option value="">-- Select --</option>
					{#each PTW_CONTROL_MEASURES as c (c)}<option value={c}>{c}</option>{/each}
				</select>
			</label>
		{/if}
	</div>

	{#if confined}
		<div class="hse-section-head">
			<strong>02 · Confined Space Documents</strong>
			<small>Mandatory documents and calibration details</small>
		</div>
		<div class="hse-reminder">
			<b>Confined Space Entry — Mandatory Safety Reminders</b>
			<ul>
				<li>Log in before entry and log out immediately after exit. Keep the entry/exit register current for every AESP worker.</li>
				<li>Complete and verify each worker’s health declaration before entry.</li>
				<li>Verify the required medical check-up and Occupational Health Doctor (OHD) approval before entry.</li>
			</ul>
			<small>Reminder only: permit submission does not confirm these entry checks have been completed. Entry must not proceed until all applicable safety requirements are verified.</small>
		</div>
		<div class="hse-grid2">
			<DocUpload bind:value={docs.agt} label={PTW_DOC_LABELS.agt} />
			<DocUpload bind:value={docs.aesp} label={PTW_DOC_LABELS.aesp} />
			<div class="col">
				<DocUpload bind:value={docs.gastest} label={PTW_DOC_LABELS.gastest} />
				<label class="hse-field">
					<span class="req">Gas Detector Calibration Validity Date — Mandatory</span>
					<DateInput bind:value={calibration} required min={mytToday()} />
					<small class="hse-hint">Expiry / valid-until date of the gas detector calibration</small>
				</label>
			</div>
			<div class="col">
				<DocUpload
					bind:value={docs.ventilation}
					label={PTW_DOC_LABELS.ventilation}
					accept=".xlsx"
					check={(f) => (/\.xlsx$/i.test(f.name) ? '' : 'Upload the completed Excel (.xlsx) template.')}
				/>
				<a class="hse-download" href="/templates/bme-ventilation-plan.xlsx" download="BME Ventilation Plan - Password Protected.xlsx">
					<Download size={14} /> Download Standard Ventilation Plan Template (.xlsx)
				</a>
				<small class="hse-hint">Complete the standard Excel template and upload the completed workbook.</small>
				<div class="hse-doc">
					<span>AESP Health Declaration</span>
					<a class="hse-btn navy" href="/templates/health-declaration-aesp.pdf" download="Health Declaration AESP.pdf" aria-label="Download AESP Health Declaration (PDF)" title="Download AESP Health Declaration (PDF)"><Printer size={16} /> PDF</a>
				</div>
				<div class="hse-doc">
					<span>Log In & Log Out</span>
					<a class="hse-btn navy" href="/templates/log-in-log-out.pdf" download="Log In Log Out.pdf" aria-label="Download Log In & Log Out (PDF)" title="Download Log In & Log Out (PDF)"><Printer size={16} /> PDF</a>
				</div>
			</div>
		</div>
	{/if}

	{#if lifting}
		<div class="hse-section-head">
			<strong>02 · Lifting Documents</strong>
			<small>Mandatory documents. A lifting plan, crane logbook and load chart are also needed from 5 tonnes. The Project Engineer reviews them before approval.</small>
		</div>
		<a class="hse-download" href="/templates/lifting-plan-template-bme.xlsx" download="Lifting Plan Template (BME).xlsx">
			<Download size={14} /> Download Lifting Plan Template (BME) (.xlsx)
		</a>
		<div class="hse-grid2">
			<label class="hse-field">
				<span class="req">Lifting Load (Tonnes)</span>
				<input id="ptw-tonnes" type="number" min="0.001" step="any" inputmode="decimal" bind:value={tonnes} required />
			</label>
			{#if heavy}<p class="hse-notice warn heavy">5 tonnes or more: upload the lifting plan, crane logbook and crane load chart as well.</p>{/if}
			{#each liftDocs as key (key)}
				<DocUpload bind:value={docs[key]} label={PTW_DOC_LABELS[key]} accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png" />
			{/each}
		</div>
	{/if}

	<div class="hse-section-head">
		<strong>Supporting Evidence</strong>
		<small>Attach permit photographs or PDF where applicable.</small>
	</div>
	<PhotoPicker bind:value={photos} required={client} title={client ? 'Client Permit Attachment(s) (Required)' : 'Attachment(s) (Optional)'} />

	{#if client}
		<p class="hse-hint">Client permits are submitted as photo or PDF evidence of the client's own permit. No subcontractor signature is needed. The Project Engineer reviews it and the assigned SSS verifies it before work starts.</p>
	{:else}
		<div class="hse-section-head">
			<strong>Subcontractor Declaration & Signature</strong>
			<small>Subcontractor submits for PE review.</small>
		</div>
		<div class="hse-grid2">
			<label class="hse-field"><span class="req">Subcontractor Company</span><input bind:value={company} required autocomplete="organization" /></label>
			<label class="hse-field"><span class="req">Subcontractor Representative</span><input bind:value={rep} required autocomplete="name" /></label>
		</div>
		<SignaturePad bind:value={signature} label="Subcontractor Signature — Mandatory" required />
	{/if}

	<RemarksField bind:value={form.formRemarks} id="ptw-remarks" {draft} />
	<button class="hse-btn navy lg block" disabled={saving || disabled}>
		<Send size={17} /> {saving ? 'Submitting…' : client ? 'Submit Client Permit Evidence' : 'Submit Permit'}
	</button>
</form>

<style>
	.project {
		margin: 0;
		color: var(--muted);
		font-size: 13px;
	}

	.project b {
		color: var(--heading);
	}

	.daily,
	.heavy {
		grid-column: 1 / -1;
		margin: 0;
	}

	.col {
		display: flex;
		flex-direction: column;
		gap: 8px;
		min-width: 0;
	}
</style>