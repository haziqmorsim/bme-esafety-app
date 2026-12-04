<script>
	import Eye from '@lucide/svelte/icons/eye';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import Check from '@lucide/svelte/icons/check';
	import X from '@lucide/svelte/icons/x';
	import Paperclip from '@lucide/svelte/icons/paperclip';
	import Modal from '$lib/components/Modal.svelte';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';
	import SignaturePad from '$lib/components/hse/SignaturePad.svelte';
	import DocUpload from '$lib/components/hse/DocUpload.svelte';
	import PhotoThumb from '$lib/components/hse/PhotoThumb.svelte';
	import { updateRecord, uploadFiles, photoUrl } from '$lib/hse/data';
	import { hseProfile } from '$lib/hse/context';
	import { clock } from '$lib/hse/deadlines';
	import { formatDMY, formatDMYTime } from '$lib/hse/dates';
	import {
		PTW_DOC_LABELS,
		STATUS_FILTERS,
		liftingDocsFor,
		permitStatus,
		statusTone,
		countdown
	} from '$lib/hse/ptw';
	import { toast } from '$lib/stores/toast';
	import { flagInvalid, clearFieldError } from '$lib/validation';

	/**
	 * @type {{ records: any[], role: 'admin' | 'engineer' | 'subcontractor' | 'sss', deleted?: any[] }}
	 */
	let { records, role, deleted = [] } = $props();

	const TITLES = {
		admin: 'Administration — PTW Register',
		engineer: 'Project Engineer — PTW Approval',
		sss: 'SSS — PTW Monitoring (Read Only)',
		subcontractor: 'My Permit Submissions'
	};

	let query = $state('');
	let filter = $state('All');
	let page = $state(1);
	let selectedId = $state(null);

	const now = $derived($clock.getTime());
	const list = $derived(
		records.filter(
			(x) =>
				[x.no, x.site, x.area, x.contractorName, x.scope].join(' ').toLowerCase().includes(query.trim().toLowerCase()) &&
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

	const isLifting = $derived(r?.type === 'High Risk' && r?.sub === 'Lifting');
	const requiredDocs = $derived(liftingDocsFor(load));
	const canReview = $derived(role === 'engineer' && r?.status === 'Pending Project Engineer' && Boolean(r?.contractorSignature));

	function open(x) {
		selectedId = x.id;
		scope = x.scope || '';
		load = x.liftingTonnes == null ? '' : String(x.liftingTonnes);
		docs = Object.fromEntries(Object.keys(PTW_DOC_LABELS).map((k) => [k, x.documents?.[k] ?? null]));
		name = $hseProfile?.name ?? '';
		signature = '';
		reason = '';
	}

	const REVIEW_FIELDS = ['#ptw-scope', '#ptw-load', '#ptw-docs', '#ptw-name', '#ptw-sign', '#ptw-validity', '#ptw-reason'];

	async function act(approve) {
		if (!r || busy) return;
		for (const sel of REVIEW_FIELDS) {
			const el = document.querySelector(sel);
			if (el) clearFieldError(el);
		}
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
		busy = true;
		try {
			const documents = { ...(r.documents ?? {}) };
			if (approve && isLifting) {
				for (const key of Object.keys(PTW_DOC_LABELS).filter((k) => k in docs && liftingDocsFor(99).includes(k))) {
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
			const at = new Date().toISOString();
			const amended = scope.trim() !== (r.scope ?? '');
			const patch = {
				scope: scope.trim(),
				original_scope: r.originalScope || r.scope || null,
				status: approve ? 'Active' : 'Declined',
				engineer_name: name.trim(),
				engineer_signature: approve ? signature : null,
				reviewed_by: $hseProfile?.id ?? null,
				reviewed_at: at,
				review_reason: reason.trim() || null,
				documents,
				lifting_tonnes: isLifting && approve ? Number(load) : r.liftingTonnes ?? null,
				approval_history: [
					...(r.approvalHistory ?? []),
					{
						action: approve ? 'Approved' : 'Declined',
						by: name.trim(),
						at,
						reason: amended ? `Scope amended: ${r.scope} → ${scope.trim()}` : reason.trim()
					}
				],
				updated_at: at
			};
			if (approve) {
				const hours = r.type === 'General' ? 168 : r.type === 'High Risk' ? 24 : 0;
				const end = Date.parse(r.vto);
				if (hours) patch.valid_to = new Date(Math.min(Date.parse(at) + hours * 3600000, end)).toISOString();
			}
			await updateRecord('ptw', r.id, patch, approve ? 'Approved permit' : 'Declined permit');
			toast.success(approve ? 'Permit approved.' : 'Permit declined.');
			selectedId = null;
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			busy = false;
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
				{ deleted_at: new Date().toISOString(), deleted_by_name: $hseProfile?.name ?? null, delete_reason: why.trim() },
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
				['Issue Date', formatDMY(x.date)]
			]
		],
		[
			'Validity Period',
			[
				['Valid From', x.vfrom ? formatDMYTime(x.vfrom) : ''],
				['Valid To', x.vto ? formatDMYTime(x.vto) : ''],
				['Expired At', x.expiredAt ? formatDMYTime(x.expiredAt) : ''],
				['Closure Reason', x.closureReason],
				['Gas Detector Calibration Validity', x.calibrationValidity ? formatDMY(x.calibrationValidity) : ''],
				['Load (tonnes)', x.liftingTonnes ?? '']
			]
		],
		[
			'Submission & Approval',
			[
				['Subcontractor', x.contractorName],
				['Legacy SSS Submitter', x.contractorName ? '' : x.by],
				['Signatory', x.supervisorName],
				['Submitted At', x.submittedAt ? formatDMYTime(x.submittedAt) : ''],
				['Project Engineer Name', x.engineerName],
				['Reviewed At', x.reviewedAt ? formatDMYTime(x.reviewedAt) : ''],
				['Review Comments', x.reviewReason]
			]
		]
	];
</script>

<section class="hse-card ptw-register">
	<h2 class="hse-card-title">{TITLES[role]}</h2>
	<p class="hse-hint">Approval does not replace site safety verification.</p>

	{#if role === 'engineer' && !records.some((x) => x.status === 'Pending Project Engineer')}
		<p class="hse-notice">No permits pending approval.</p>
	{/if}

	<div class="filters">
		<input class="hse-input" placeholder="Search permit, project, work area or contractor" bind:value={query} oninput={() => (page = 1)} />
		<select class="hse-input" bind:value={filter} onchange={() => (page = 1)}>
			{#each STATUS_FILTERS as f (f)}<option value={f}>{f}</option>{/each}
		</select>
	</div>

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

	{#if role === 'admin'}
		<details class="trail">
			<summary>Deletion Audit Trail (excluded from records and charts) ({deleted.length})</summary>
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

			{#if r.aespWorkers?.length}
				<section class="hse-panel">
					<h4>AESP Workers</h4>
					<div class="docs">
						{#each r.aespWorkers as w (w.id)}
							<span>{w.name}{#if w.certificate?.path} · <button type="button" class="hse-link-btn" onclick={() => openDoc(w.certificate)}>certificate</button>{/if}</span>
						{/each}
					</div>
				</section>
			{/if}

			<div class="sigs">
				{#if r.contractorSignature}
					<figure><figcaption>Subcontractor Signature</figcaption><img src={r.contractorSignature} alt="Subcontractor signature" /></figure>
				{/if}
				{#if r.engineerSignature}
					<figure><figcaption>Project Engineer Signature</figcaption><img src={r.engineerSignature} alt="Project Engineer signature" /></figure>
				{/if}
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

			{#if canReview}
				<section class="hse-panel review">
					<h4>Scope of Work — Engineer Review</h4>
					<div class="review-body">
						<textarea id="ptw-scope" class="hse-input" rows="3" bind:value={scope} oninput={() => (signature = '')}></textarea>
						{#if scope.trim() !== (r.scope ?? '')}
							<p class="hse-notice warn">Scope changes must be communicated to the SSS and applicable safety checks reverified before work. Original scope is retained.</p>
						{/if}

						{#if isLifting}
							<label class="hse-field">
								<span class="req">Load to be lifted (tonnes)</span>
								<input id="ptw-load" type="number" min="0" step="0.01" bind:value={load} />
							</label>
							<div class="hse-grid2" id="ptw-docs">
								{#each requiredDocs as key (key)}
									<DocUpload bind:value={docs[key]} label={PTW_DOC_LABELS[key]} />
								{/each}
							</div>
						{/if}

						<label class="hse-field"><span class="req">Project Engineer Name</span><input id="ptw-name" bind:value={name} /></label>
						<div id="ptw-sign"><SignaturePad bind:value={signature} label="Project Engineer Signature (required to approve)" /></div>
						<div id="ptw-validity"></div>
						<label class="hse-field"><span>Decline reason (required to decline)</span><textarea id="ptw-reason" rows="2" bind:value={reason}></textarea></label>
					</div>
				</section>
			{/if}
		</div>
	{/if}
	{#snippet footer()}
		{#if r && role === 'admin'}
			<button type="button" class="hse-btn red" onclick={remove} disabled={busy}><Trash2 size={15} /> Delete Permit</button>
		{/if}
		<button type="button" class="hse-btn ghost" onclick={() => (selectedId = null)} disabled={busy}>Close</button>
		{#if canReview}
			<button type="button" class="hse-btn red" onclick={() => act(false)} disabled={busy}><X size={15} /> Decline</button>
			<button type="button" class="hse-btn green" onclick={() => act(true)} disabled={busy}><Check size={15} /> Approve</button>
		{/if}
	{/snippet}
</Modal>

<style>
	.filters {
		display: grid;
		grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
		gap: 10px;
		margin: 10px 0;
	}

	.list {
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

	@media (max-width: 640px) {
		.filters {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>