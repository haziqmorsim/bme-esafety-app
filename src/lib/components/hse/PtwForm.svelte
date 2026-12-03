<script>
	import Send from '@lucide/svelte/icons/send';
	import Download from '@lucide/svelte/icons/download';
	import DateInput from '$lib/components/hse/DateInput.svelte';
	import DocUpload from '$lib/components/hse/DocUpload.svelte';
	import PhotoPicker from '$lib/components/hse/PhotoPicker.svelte';
	import SignaturePad from '$lib/components/hse/SignaturePad.svelte';
	import { createRecord, uploadFiles, requireSite } from '$lib/hse/data';
	import { selectedSite, hseProfile } from '$lib/hse/context';
	import { PTW_WORKFLOWS, PTW_HIGH_RISK } from '$lib/hse/constants';
	import { mytToday } from '$lib/hse/deadlines';
	import { newPermitNo, PTW_DOC_LABELS } from '$lib/hse/ptw';
	import { toast } from '$lib/stores/toast';

	let { disabled = false } = $props();

	const blank = () => ({
		type: 'General',
		sub: 'Hot Work',
		date: mytToday(),
		vfrom: '',
		vto: '',
		scope: '',
		controlMeasure: ''
	});
	let form = $state(blank());
	let docs = $state({ agt: null, aesp: null, gastest: null, ventilation: null });
	let calibration = $state('');
	let photos = $state([]);
	let company = $state('');
	let rep = $state('');
	let signature = $state('');
	let saving = $state(false);

	const client = $derived(form.type === 'Client');
	const confined = $derived(form.type === 'High Risk' && form.sub === 'Confined Space');
	const lifting = $derived(form.type === 'High Risk' && form.sub === 'Lifting');

	function resetDocs() {
		docs = { agt: null, aesp: null, gastest: null, ventilation: null };
		calibration = '';
	}

	async function submit(event) {
		event.preventDefault();
		if (saving) return;
		try {
			requireSite($selectedSite);
			if (!company.trim() || !rep.trim() || !signature) {
				throw new Error('Subcontractor company, representative and signature are mandatory.');
			}
			const from = Date.parse(form.vfrom);
			const to = Date.parse(form.vto);
			if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to <= Date.now()) {
				throw new Error('Enter a valid permit period (Valid To must be after Valid From and in the future).');
			}
			if (!form.scope.trim()) throw new Error('Describe the scope of work.');
			if (client && !photos.length) throw new Error('Client permit attachment is required.');
			if (confined && (!docs.agt || !docs.aesp || !docs.gastest || !docs.ventilation)) {
				throw new Error('Confined Space PTW requires AGT competency, AESP competency, gas test reading and ventilation plan uploads.');
			}
			if (confined && (!calibration || calibration < mytToday())) {
				throw new Error('Enter a valid gas detector calibration validity date that has not expired.');
			}
			saving = true;
			const documents = {};
			if (confined) {
				for (const key of ['agt', 'aesp', 'gastest', 'ventilation']) {
					const [path] = await uploadFiles('ptw', [docs[key].file]);
					documents[key] = { name: docs[key].name, path };
				}
			}
			const photoPaths = await uploadFiles('ptw', photos);
			const now = new Date().toISOString();
			await createRecord('ptw', {
				...form,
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
				contractorName: company.trim(),
				supervisorName: rep.trim(),
				contractorSignature: signature,
				submittedAt: now,
				approvalHistory: [{ action: 'Submitted', by: company.trim(), at: now }]
			});
			toast.success('Permit submitted for Project Engineer review.');
			form = blank();
			resetDocs();
			photos = [];
			rep = '';
			signature = '';
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			saving = false;
		}
	}
</script>

<form class="hse-card accent hse-form ptw-form" onsubmit={submit}>
	<div class="hse-section-head">
		<strong>01 · Permit Information</strong>
		<small>Select the permit type and complete the work details.</small>
	</div>
	<p class="project">Project: <b data-no-translate>{$selectedSite}</b></p>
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
		<label class="hse-field"><span class="req">Issue Date</span><DateInput bind:value={form.date} required /></label>
		<label class="hse-field"><span class="req">Valid From</span><DateInput time bind:value={form.vfrom} required /></label>
		<label class="hse-field"><span class="req">Valid To</span><DateInput time bind:value={form.vto} required /></label>
		<label class="hse-field wide"><span class="req">Scope of Work</span><textarea rows="3" bind:value={form.scope} required></textarea></label>
		<label class="hse-field wide"><span>Control Measures</span><textarea rows="3" bind:value={form.controlMeasure}></textarea></label>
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
				<a class="hse-download" href="/templates/health-declaration-aesp.pdf" download="Health Declaration AESP.pdf"><Download size={14} /> Download AESP Health Declaration (PDF)</a>
				<a class="hse-download" href="/templates/log-in-log-out.pdf" download="Log In Log Out.pdf"><Download size={14} /> Download Log In & Log Out (PDF)</a>
			</div>
		</div>
	{/if}

	{#if lifting}
		<div class="hse-section-head">
			<strong>02 · Lifting Documents</strong>
			<small>To be completed by the Project Engineer before approval.</small>
		</div>
		<a class="hse-download" href="/templates/lifting-plan-template-bme.xlsx" download="Lifting Plan Template (BME).xlsx">
			<Download size={14} /> Download Lifting Plan Template (BME) (.xlsx)
		</a>
	{/if}

	<div class="hse-section-head">
		<strong>Supporting Evidence</strong>
		<small>Attach permit photographs or PDF where applicable.</small>
	</div>
	<PhotoPicker bind:value={photos} required={client} title={client ? 'Client Permit Attachment(s) (Required)' : 'Attachment(s) (Optional)'} />

	<div class="hse-section-head">
		<strong>Subcontractor Declaration & Signature</strong>
		<small>Subcontractor submits for PE review.</small>
	</div>
	<div class="hse-grid2">
		<label class="hse-field"><span class="req">Subcontractor Company</span><input bind:value={company} required /></label>
		<label class="hse-field"><span class="req">Subcontractor Representative</span><input bind:value={rep} required /></label>
	</div>
	<SignaturePad bind:value={signature} label="Subcontractor Signature — Mandatory" required />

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

	.col {
		display: flex;
		flex-direction: column;
		gap: 8px;
		min-width: 0;
	}
</style>