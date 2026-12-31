<script>
	import Eye from '@lucide/svelte/icons/eye';
	import Printer from '@lucide/svelte/icons/printer';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import Check from '@lucide/svelte/icons/check';
	import X from '@lucide/svelte/icons/x';
	import Paperclip from '@lucide/svelte/icons/paperclip';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import Lock from '@lucide/svelte/icons/lock';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Modal from '$lib/components/Modal.svelte';
	import TableFilter from '$lib/components/she/TableFilter.svelte';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';
	import SignaturePad from '$lib/components/she/SignaturePad.svelte';
	import DocUpload from '$lib/components/she/DocUpload.svelte';
	import PhotoThumb from '$lib/components/she/PhotoThumb.svelte';
	import PtwDocCheck from '$lib/components/she/PtwDocCheck.svelte';
	import { updateRecord, uploadFiles, photoUrl, ptwAction, ptwReview } from '$lib/she/data';
	import { hasDocuments, requestPtwCheck } from '$lib/she/ptw-check';
	import { originalTemplateKey, exportOriginalPtw } from '$lib/she/ptw-original';
	import { sheProfile } from '$lib/she/context';
	import { clock } from '$lib/she/deadlines';
	import { formatDMY, formatDMYTime } from '$lib/she/dates';
	import {
		PTW_DOC_LABELS,
		STATUS_FILTERS,
		LIFTING_DOCS,
		HEAVY_LIFT_DOCS,
		PENDING_PE,
		PENDING_SSS,
		liftingDocsFor,
		isSubmitted,
		closureStep,
		permitStatus,
		statusTone,
		countdown
	} from '$lib/she/ptw';
	import { matchesSearch, inDateRange } from '$lib/she/table-filter';
	import { toast } from '$lib/stores/toast';
	import { flagInvalid, clearFieldError } from '$lib/validation';

	/**
	 * @type {{ records: any[], role: 'admin' | 'engineer' | 'subcontractor' | 'sss', deleted?: any[], canDelete?: boolean, canVerify?: boolean }}
	 */
	let { records, role, deleted = [], canDelete = false, canVerify = false } = $props();

	const TITLES = {
		admin: 'Administration — PTW Register',
		engineer: 'Project Engineer — PTW Approval',
		sss: 'SSS — PTW Verification',
		subcontractor: 'My Permit Submissions'
	};
	const LIFT_KEYS = [...LIFTING_DOCS, ...HEAVY_LIFT_DOCS];

	let query = $state('');
	let from = $state('');
	let to = $state('');
	let filter = $state('All');
	let page = $state(1);
	let selectedId = $state(null);

	const now = $derived($clock.getTime());
	const list = $derived(
		records.filter(
			(x) =>
				inDateRange(x.date, from, to) &&
				matchesSearch([x.no, x.site, x.area, x.contractorName, x.by, x.scope, x.type, x.sub], query) &&
				(filter === 'All' || permitStatus(x, now).startsWith(filter))
		)
	);
	const r = $derived(records.find((x) => x.id === selectedId) ?? null);
	const fmt = (t) => formatDMYTime(new Date(t).toISOString());

	let scope = $state('');
	let load = $state('');
	let docs = $state({});
	let name = $state('');
	let signature = $state('');
	let reason = $state('');
	let busy = $state(false);

	let docCheck = $state(null);
	const confirmProblems = (action) =>
		docCheck?.status !== 'done' ||
		!docCheck.problems ||
		confirm(`The document check found ${docCheck.problems} problem(s). ${action} this permit anyway?`);

	let correcting = $state(false);
	let closeName = $state('');
	let closeSig = $state('');

	const isLifting = $derived(r?.type === 'High Risk' && r?.sub === 'Lifting');
	const requiredDocs = $derived(liftingDocsFor(load));
	const canReview = $derived(role === 'engineer' && r?.status === PENDING_PE && isSubmitted(r));
	const verifyOpen = $derived(role === 'sss' && canVerify && r?.status === PENDING_SSS);
	const closure = $derived(closureStep(r, role));
	const viewOnly = $derived(Boolean($sheProfile?.viewAs) && !$sheProfile?.isDeveloper);

	function open(x) {
		selectedId = x.id;
		docCheck = null;
		scope = x.scope || '';
		load = x.liftingTonnes == null ? '' : String(x.liftingTonnes);
		docs = Object.fromEntries(Object.keys(PTW_DOC_LABELS).map((k) => [k, x.documents?.[k] ?? null]));
		name = $sheProfile?.name ?? '';
		signature = '';
		reason = '';
		correcting = false;
		closeName = $sheProfile?.name ?? '';
		closeSig = '';
	}

	const REVIEW_FIELDS = ['#ptw-scope', '#ptw-load', '#ptw-docs', '#ptw-name', '#ptw-sign', '#ptw-validity', '#ptw-reason', '#ptw-vname', '#ptw-vsign', '#ptw-vreason', '#ptw-cname', '#ptw-csign'];
	function clearErrors() {
		for (const sel of REVIEW_FIELDS) {
			const el = document.querySelector(sel);
			if (el) clearFieldError(el);
		}
	}

	async function act(approve) {
		if (!r || busy) return;
		clearErrors();
		if (approve) {
			if (!scope.trim()) return flagInvalid('#ptw-scope', 'Complete the scope of work before approval.');
			if (isLifting && !(Number(load) > 0)) return flagInvalid('#ptw-load', 'Enter the load to be lifted (tonnes).');
			if (isLifting && requiredDocs.some((k) => !docs[k])) return flagInvalid('#ptw-docs', 'Upload all mandatory lifting documents before approval.');
		}
		if (!name.trim()) return flagInvalid('#ptw-name', 'Project Engineer Name is required.');
		if (approve) {
			if (!signature) return flagInvalid('#ptw-sign', 'Project Engineer Signature is required. Sign inside the box.');
			if (!Number.isFinite(Date.parse(r.vto)) || Date.parse(r.vto) <= Date.now()) {
				return flagInvalid('#ptw-validity', 'Permit validity has expired or is missing.');
			}
		} else if (!reason.trim()) {
			return flagInvalid('#ptw-reason', 'Enter the decline reason.');
		}
		if (approve && !confirmProblems('Approve')) return;
		busy = true;
		try {
			const documents = { ...(r.documents ?? {}) };
			let original = r.originalLifting ?? null;
			let recheck = false;
			if (approve && isLifting) {
				const changed = Number(load) !== Number(r.liftingTonnes) || LIFT_KEYS.some((k) => docs[k]?.file || (!docs[k] && r.documents?.[k]));
				recheck = changed;
				if (changed && !original) {
					original = { liftingTonnes: r.liftingTonnes ?? null, ...Object.fromEntries(LIFT_KEYS.map((k) => [k, r.documents?.[k] ?? null])) };
				}
				for (const key of LIFT_KEYS) {
					const d = docs[key];
					if (!requiredDocs.includes(key)) {
						delete documents[key];
						continue;
					}
					if (d?.file) {
						const [path] = await uploadFiles('ptw', [d.file]);
						documents[key] = { name: d.name, path };
					}
				}
			}
			const id = r.id;
			await ptwReview(id, approve, {
				name: name.trim(),
				signature: approve ? signature : '',
				reason: reason.trim(),
				scope: scope.trim(),
				documents: approve ? documents : null,
				liftingTonnes: isLifting && approve ? Number(load) : null,
				originalLifting: approve ? original : null
			});
			if (recheck) requestPtwCheck(id);
			toast.success(approve ? 'Permit approved. It now waits for SSS verification before work starts.' : 'Permit declined.');
			selectedId = null;
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			busy = false;
		}
	}

	async function verify(ok) {
		if (!r || busy) return;
		clearErrors();
		if (!name.trim()) return flagInvalid('#ptw-vname', 'Verifier name is required.');
		if (ok && !signature) return flagInvalid('#ptw-vsign', 'SSS signature is required. Sign inside the box.');
		if (!ok && !reason.trim()) return flagInvalid('#ptw-vreason', 'Enter the reason this permit is incomplete.');
		if (ok && !(Date.parse(r.vto) > Date.now())) return flagInvalid('#ptw-vsign', 'Permit validity has expired or is missing.');
		if (ok && !confirmProblems('Verify')) return;
		busy = true;
		try {
			await ptwAction(r.id, ok ? 'verify' : 'reject', { name: name.trim(), signature: ok ? signature : '', reason: reason.trim() });
			toast.success(ok ? 'Permit verified. Work may start within the validity period.' : 'Permit rejected as incomplete.');
			selectedId = null;
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			busy = false;
		}
	}

	async function closePermit() {
		if (!r || busy || !closure) return;
		clearErrors();
		if (!closeName.trim()) return flagInvalid('#ptw-cname', 'Name is required.');
		if (!closeSig) return flagInvalid('#ptw-csign', 'Signature is required. Sign inside the box.');
		if (!confirm(closure === 'request' ? 'Confirm work is completed and request closure?' : 'Confirm work completion has been verified?')) return;
		busy = true;
		try {
			await ptwAction(r.id, closure === 'request' ? 'request_closure' : 'confirm_closure', { name: closeName.trim(), signature: closeSig });
			toast.success(closure === 'request' ? 'Closure requested. The Project Engineer verifies completion.' : 'Permit closed — work completed.');
			selectedId = null;
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			busy = false;
		}
	}

	let exportingPdf = $state(false);
	async function exportPdf() {
		if (!r || exportingPdf) return;
		exportingPdf = true;
		try {
			await exportOriginalPtw(r);
		} catch (error) {
			toast.error(error?.message ?? 'Unable to export original permit.');
		} finally {
			exportingPdf = false;
		}
	}

	async function remove() {
		if (!r || busy) return;
		const why = prompt('Enter the reason for deleting this permit:');
		if (!why || !why.trim()) return;
		if (!confirm('Delete this permit from all operational records, charts and exports?')) return;
		busy = true;
		try {
			await updateRecord(
				'ptw',
				r.id,
				{ deleted_at: new Date().toISOString(), deleted_by_name: $sheProfile?.name ?? null, delete_reason: why.trim() },
				'Deleted permit'
			);
			toast.success('Permit deleted. It is kept in the deletion audit trail.');
			selectedId = null;
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			busy = false;
		}
	}

	async function openDoc(doc) {
		const url = await photoUrl({ bucket: 'hse_uploads', path: doc.path });
		if (url) window.open(url, '_blank', 'noopener');
		else toast.error('The file is not available.');
	}

	const sections = (x) => [
		[
			'Permit Information',
			[
				['Project Site', x.site],
				['Area', x.area],
				['Permit Type', x.type],
				['High-Risk Category', x.sub],
				['Scope of Work', x.scope],
				['Control Measures', x.controlMeasure],
				['Original Scope of Work', x.originalScope],
				['Remarks', x.formRemarks],
				['Issue Date', formatDMY(x.date)]
			]
		],
		[
			'Validity Period',
			[
				['Valid From', x.vfrom ? formatDMYTime(x.vfrom) : ''],
				['Valid Until', x.vto ? formatDMYTime(x.vto) : ''],
				['Expired At', x.expiredAt ? formatDMYTime(x.expiredAt) : ''],
				['Closure Reason', x.closureReason],
				['Closure Requested At', x.closureRequestedAt ? formatDMYTime(x.closureRequestedAt) : ''],
				['Closure Requested By', x.closureRequestedBy],
				['Closed At', x.closedAt ? formatDMYTime(x.closedAt) : ''],
				['Closed By', x.closedBy],
				['Gas Detector Calibration Validity', x.calibrationValidity ? formatDMY(x.calibrationValidity) : ''],
				['Load (tonnes)', x.liftingTonnes ?? '']
			]
		],
		[
			'Submission & Approval',
			[
				['Subcontractor', x.contractorName || (x.clientEvidence ? 'Client permit (photo evidence)' : '')],
				['Legacy SSS Submitter', x.contractorName ? '' : x.by],
				['Signatory', x.supervisorName],
				['Submitted At', x.submittedAt ? formatDMYTime(x.submittedAt) : ''],
				['Project Engineer Name', x.engineerName],
				['Reviewed At', x.reviewedAt ? formatDMYTime(x.reviewedAt) : ''],
				['Review Comments', x.reviewReason],
				['SSS Verifier', x.verifiedBy],
				['SSS Verification Date', x.verifiedAt ? formatDMYTime(x.verifiedAt) : ''],
				['SSS Verification Comments', x.verificationReason]
			]
		]
	];
</script>

<section class="hse-card ptw-register">
	<div class="hse-table-head">
		<h2 class="hse-card-title">{TITLES[role]}</h2>
		<TableFilter bind:query bind:from bind:to placeholder="Search permits" dateLabel="Issue Date" onchange={() => (page = 1)}>
			<select class="hse-input" bind:value={filter} onchange={() => (page = 1)} aria-label="Status">
				{#each STATUS_FILTERS as f (f)}<option value={f}>{f === 'All' ? 'All Statuses' : f}</option>{/each}
			</select>
		</TableFilter>
	</div>
	<p class="hse-hint">Subcontractors submit permits; Project Engineers approve; the assigned SSS verifies. No PTW — No Work.</p>

	{#if role === 'engineer' && !records.some((x) => x.status === PENDING_PE || closureStep(x, 'engineer'))}
		<p class="hse-notice">No permits waiting for your approval or closure.</p>
	{/if}
	{#if role === 'sss' && canVerify && records.some((x) => x.status === PENDING_SSS)}
		<p class="hse-notice warn">
			<ShieldCheck size={15} /> {records.filter((x) => x.status === PENDING_SSS).length} permit(s) waiting for your SSS verification.
		</p>
	{/if}

	<div class="list">
		{#each pageSlice(list, page, 15) as x (x.id)}
			{@const st = permitStatus(x, now)}
			<div class="hse-list-row">
				<div>
					<strong data-no-translate>{x.no || 'PTW'}</strong>
					<p>
						<span data-no-translate>{x.site || 'Unknown project'}</span> · {x.area || 'Unspecified area'} ·
						<span data-no-translate>{x.contractorName || x.by || 'Legacy submitter'}</span> · {x.type} ·
						<span class="hse-tag {statusTone(st)}">{st}</span>
					</p>
					{#if countdown(x, now, fmt)}<p class="cd">{countdown(x, now, fmt)}</p>{/if}
				</div>
				<button type="button" class="hse-btn navy sm" onclick={() => open(x)}><Eye size={15} /> View Record</button>
			</div>
		{:else}
			<p class="hse-empty">No permits found.</p>
		{/each}
	</div>
	<Pagination bind:page totalItems={list.length} pageSize={15} />

	{#if canDelete}
		<details class="trail">
			<summary>Deletion Audit Trail (Excluded from Records and Charts) ({deleted.length})</summary>
			{#each deleted as x (x.id)}
				<div class="hse-list-row">
					<div>
						<strong data-no-translate>{x.no}</strong>
						<p>Deleted At: {formatDMYTime(x.deletedAt)} · By: {x.deletedBy || '—'}</p>
						<p>Reason: {x.deleteReason}</p>
						<p>Subcontractor: {x.contractorName || '—'}</p>
					</div>
				</div>
			{:else}
				<p class="hse-hint">No deleted permits.</p>
			{/each}
		</details>
	{/if}
</section>

<Modal open={Boolean(r)} title={r ? `${r.no} · ${permitStatus(r, now)}` : ''} size="lg" busy={busy} onclose={() => (selectedId = null)}>
	{#if r}
		<div class="view">
			{#each sections(r) as [title, fields] (title)}
				<section class="hse-panel">
					<h4>{title}</h4>
					<div class="hse-detail">
						{#each fields as [label, value] (label)}
							<div><div class="k">{label}</div><div class="v" data-no-translate>{value === '' || value == null ? '—' : value}</div></div>
						{/each}
					</div>
				</section>
			{/each}

			{#if Object.values(r.documents ?? {}).some(Boolean) || r.photos?.length}
				<section class="hse-panel">
					<h4>Documents & Attachment(s)</h4>
					<div class="docs">
						{#each Object.entries(r.documents ?? {}) as [key, doc] (key)}
							{#if doc?.path}
								<button type="button" class="hse-link-btn" onclick={() => openDoc(doc)}>
									<Paperclip size={14} /> {PTW_DOC_LABELS[key] ?? key}: <span data-no-translate>{doc.name}</span>
								</button>
							{/if}
						{/each}
						{#if r.photos?.length}
							<span class="thumbs">{#each r.photos as item (item.path)}<PhotoThumb {item} />{/each}</span>
						{/if}
					</div>
				</section>
			{/if}

			{#if role !== 'subcontractor' && hasDocuments(r)}
				<PtwDocCheck permit={r} bind:check={docCheck} onopen={openDoc} />
			{/if}

			{#if r.aespWorkers?.length}
				<section class="hse-panel">
					<h4>AESP Workers</h4>
					<div class="docs">
						{#each r.aespWorkers as w (w.id)}
							<span>{w.name}{#if w.certificate?.path} · <button type="button" class="hse-link-btn" onclick={() => openDoc(w.certificate)}>Certificate</button>{/if}</span>
						{/each}
					</div>
				</section>
			{/if}

			{#if role === 'admin' && originalTemplateKey(r)}
				<section class="hse-panel">
					<h4>Original Permit Form</h4>
					<div class="docs">
						<button type="button" class="hse-btn navy" onclick={exportPdf} disabled={exportingPdf}>
							<Printer size={16} /> {exportingPdf ? 'Preparing PDF…' : 'PDF'}
						</button>
						<small class="hse-hint">Record copy on the original {originalTemplateKey(r)} permit form. Checklist answers and fields the system does not record stay blank. Review before official use.</small>
					</div>
				</section>
			{/if}

			<div class="sigs">
				{#each [['contractorSignature', 'Subcontractor Signature'], ['engineerSignature', 'Project Engineer Signature'], ['verificationSignature', 'SSS Verification Signature'], ['closureRequestSignature', 'Subcontractor Closure Signature'], ['closureSignature', 'PE Closure Signature']] as [k, label] (k)}
					{#if r[k]}
						<figure><figcaption>{label}</figcaption><img src={r[k]} alt={label} /></figure>
					{/if}
				{/each}
			</div>

			{#if r.approvalHistory?.length}
				<section class="hse-panel">
					<h4>Approval History</h4>
					<ul class="history">
						{#each r.approvalHistory as h, i (i)}
							<li><b>{h.action}</b> · <span data-no-translate>{h.by}</span> · {formatDMYTime(h.at)} {h.reason ? `· ${h.reason}` : ''}</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if viewOnly && (canReview || verifyOpen || closure)}
				<p class="hse-notice warn">You are using View As, so you can see this step but not sign it. Sign in with an account that has this role.</p>
			{/if}

			{#if canReview}
				<section class="hse-panel review">
					<h4>Scope of Work — Engineer Review</h4>
					<div class="review-body">
						<textarea id="ptw-scope" class="hse-input" rows="3" bind:value={scope} oninput={() => (signature = '')}></textarea>
						{#if scope.trim() !== (r.scope ?? '')}
							<p class="hse-notice warn">Scope changes must be communicated to the SSS and applicable safety checks reverified before work. Original scope is retained.</p>
						{/if}

						{#if isLifting}
							<div class="lift-head">
								<b>Lifting Documents — Review</b>
								<button type="button" class="hse-btn ghost sm" onclick={() => { correcting = !correcting; signature = ''; }}>
									{#if correcting}<Lock size={14} /> Finish Corrections{:else}<Pencil size={14} /> Edit Lifting Details{/if}
								</button>
							</div>
							<label class="hse-field">
								<span class="req">Lifting Load (Tonnes)</span>
								<input id="ptw-load" type="number" min="0.001" step="any" inputmode="decimal" bind:value={load} readonly={!correcting} oninput={() => (signature = '')} />
							</label>
							<div class="hse-grid2" id="ptw-docs">
								{#each requiredDocs as key (key)}
									{#if correcting}
										<DocUpload bind:value={docs[key]} label={PTW_DOC_LABELS[key]} accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png" />
									{:else}
										<div class="doc-view" class:missing={!docs[key]}>
											<span>{PTW_DOC_LABELS[key]}</span>
											{#if docs[key]?.path}
												<button type="button" class="hse-link-btn" onclick={() => openDoc(docs[key])}><Paperclip size={14} /> <span data-no-translate>{docs[key].name}</span></button>
											{:else if docs[key]}
												<span data-no-translate>{docs[key].name}</span>
											{:else}
												<em>Missing — use Edit lifting details to upload it.</em>
											{/if}
										</div>
									{/if}
								{/each}
							</div>
							{#if correcting}<p class="hse-hint">New files are checked after you approve. The SSS sees the new result.</p>{/if}
						{/if}

						<label class="hse-field"><span class="req">Project Engineer Name</span><input id="ptw-name" bind:value={name} /></label>
						<div id="ptw-sign"><SignaturePad bind:value={signature} label="Project Engineer Signature (Required to Approve)" /></div>
						<div id="ptw-validity"></div>
						<label class="hse-field"><span>Decline Reason (Required to Decline)</span><textarea id="ptw-reason" rows="2" bind:value={reason}></textarea></label>
					</div>
				</section>
			{/if}

			{#if verifyOpen}
				<section class="hse-panel review">
					<h4>SSS Verification — No PTW, No Work</h4>
					<div class="review-body">
						<p class="hse-hint">Check the permit, documents and site conditions before signing. Verifying makes the permit active; rejecting returns it as incomplete.</p>
						<label class="hse-field"><span class="req">Verifier Name</span><input id="ptw-vname" bind:value={name} oninput={() => (signature = '')} /></label>
						<div id="ptw-vsign"><SignaturePad bind:value={signature} label="SSS Signature (Required to Verify)" /></div>
						<label class="hse-field"><span>Verification Comments / Rejection Reason (Required to Reject)</span><textarea id="ptw-vreason" rows="2" bind:value={reason}></textarea></label>
					</div>
				</section>
			{/if}

			{#if closure}
				<section class="hse-panel review">
					<h4>{closure === 'request' ? 'Request Closure' : 'Verify & Close'}</h4>
					<div class="review-body">
						<p class="hse-hint">
							{closure === 'request'
								? 'When the work is complete, sign to ask the Project Engineer to close this permit.'
								: 'The subcontractor has requested closure. Verify the work is complete, then sign to close the permit.'}
						</p>
						<label class="hse-field"><span class="req">Name</span><input id="ptw-cname" bind:value={closeName} /></label>
						<div id="ptw-csign"><SignaturePad bind:value={closeSig} label="Signature (Required)" /></div>
					</div>
				</section>
			{/if}
		</div>
	{/if}
	{#snippet footer()}
		{#if r && canDelete}
			<button type="button" class="hse-btn red" onclick={remove} disabled={busy}><Trash2 size={15} /> Delete Permit</button>
		{/if}
		<button type="button" class="hse-btn ghost" onclick={() => (selectedId = null)} disabled={busy}>Close</button>
		{#if canReview}
			<button type="button" class="hse-btn red" onclick={() => act(false)} disabled={busy || viewOnly}><X size={15} /> Decline</button>
			<button type="button" class="hse-btn green" onclick={() => act(true)} disabled={busy || viewOnly || (isLifting && correcting)}><Check size={15} /> Sign & Approve</button>
		{/if}
		{#if verifyOpen}
			<button type="button" class="hse-btn red" onclick={() => verify(false)} disabled={busy || viewOnly}><X size={15} /> Reject Incomplete PTW</button>
			<button type="button" class="hse-btn green" onclick={() => verify(true)} disabled={busy || viewOnly}><ShieldCheck size={15} /> Verify Permit</button>
		{/if}
		{#if closure}
			<button type="button" class="hse-btn navy" onclick={closePermit} disabled={busy || viewOnly}><Check size={15} /> {closure === 'request' ? 'Request Closure' : 'Verify & Close'}</button>
		{/if}
	{/snippet}
</Modal>

<style>
	.list {
		margin-top: 10px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.cd {
		color: var(--heading) !important;
		font-weight: 700;
	}

	.trail {
		margin-top: 14px;
		padding: 12px;
		border: 1px solid var(--line-soft);
		border-radius: 12px;
	}

	.trail summary {
		color: var(--heading);
		font-weight: 800;
		cursor: pointer;
	}

	.trail .hse-list-row {
		margin-top: 8px;
	}

	.view {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.docs {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 6px;
		padding: 12px;
	}

	.thumbs {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.sigs {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
	}

	.sigs figure {
		margin: 0;
	}

	.sigs figcaption {
		color: var(--heading);
		font-size: 13px;
		font-weight: 700;
	}

	.sigs img {
		max-width: 300px;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: #ffffff;
	}

	.history {
		margin: 0;
		padding: 10px 12px 10px 28px;
		color: var(--ink);
		font-size: 13px;
	}

	.review-body {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 12px;
	}

	.lift-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		color: var(--heading);
	}

	.doc-view {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 10px 12px;
		border: 1px solid var(--line-soft);
		border-radius: 10px;
		background: var(--surface-alt);
		font-size: 13px;
	}

	.doc-view > span:first-child {
		color: var(--heading);
		font-weight: 700;
	}

	.doc-view.missing {
		border-color: var(--bm-red, #c64d4d);
	}

	.doc-view em {
		color: var(--bm-red, #c64d4d);
		font-style: normal;
	}

	@media (max-width: 640px) {
		.sigs img {
			max-width: 100%;
		}
	}

	@media (max-width: 640px) {
		.docs .hse-btn {
			align-self: stretch;
		}
	}
</style>