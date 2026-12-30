<script>
	import { fromStored } from '$lib/she/stored-values';
	import { onMount } from 'svelte';
	import Eye from '@lucide/svelte/icons/eye';
	import Download from '@lucide/svelte/icons/download';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import Paperclip from '@lucide/svelte/icons/paperclip';
	import Modal from '$lib/components/Modal.svelte';
	import TableFilter from '$lib/components/she/TableFilter.svelte';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';
	import { sheProfile, selectedSite, ALL_SITES } from '$lib/she/context';
	import { photoUrl } from '$lib/she/data';
	import { formatDMY, formatDMYTime } from '$lib/she/dates';
	import {
		travelRows,
		travelState,
		travelError,
		loadTravel,
		allowedTransitions,
		transitionTravel,
		amendTravel,
		deleteTravel,
		exportTravel,
		addHotelFiles,
		claimTotal,
		sssTotal,
		CLAIM_AMOUNTS,
		SSS_AMOUNTS
	} from '$lib/she/travel';
	import { matchesSearch, inDateRange } from '$lib/she/table-filter';
	import { titleCase } from '$lib/title-case';
	import { toast } from '$lib/stores/toast';
	import { validation, flagInvalid } from '$lib/validation';

	/** @type {{ mode: 'my' | 'approvals' | 'processing' | 'register' }} */
	let { mode } = $props();

	onMount(() => {
		loadTravel({ force: true });
	});

	const profile = $derived($sheProfile);
	const isAdm = $derived(Boolean(profile?.isAdministration));
	const isHod = $derived(Boolean(profile?.isHod));
	const privileged = $derived(Boolean(profile?.isManager) && mode === 'register');

	const LIST_TITLES = { my: 'My Submissions', approvals: 'Pending Approvals', processing: 'Administration Processing', register: 'Travels & Claims Register' };
	let query = $state('');
	let from = $state('');
	let to = $state('');
	let kindFilter = $state('All');
	let statusFilter = $state('All');
	let siteFilter = $state('All');
	let page = $state(1);

	const base = $derived(
		$travelRows.filter(
			(r) => !r.deletedAt && ($selectedSite === ALL_SITES || r.site === $selectedSite || mode === 'my')
		)
	);
	const queue = $derived(
		base.filter((r) => {
			if (mode === 'my') return r.createdBy === profile?.id;
			if (mode === 'approvals') {
				return (isAdm && r.status === 'Pending Admin Review') || (isHod && r.status === 'Pending HOD');
			}
			if (mode === 'processing') return ['Approved', 'Processing', 'Completed'].includes(r.status);
			return true;
		})
	);
	const list = $derived(
		queue.filter(
			(r) =>
				(kindFilter === 'All' || r.kind === kindFilter) &&
				(statusFilter === 'All' || r.status === statusFilter) &&
				(siteFilter === 'All' || r.site === siteFilter) &&
				inDateRange(r.createdAt, from, to) &&
				matchesSearch(
					[r.ref, r.requestor, r.site, r.kind, r.status, r.draft?.hotel, r.draft?.project, ...(r.legs ?? []).map((l) => l['Project name/no.'])],
					query
				)
		)
	);

	let selectedId = $state(null);
	const r = $derived($travelRows.find((x) => x.id === selectedId) ?? null);
	let note = $state('');
	let busy = $state(false);
	let editing = $state(null);

	function open(x) {
		selectedId = x.id;
		note = '';
		editing = null;
	}

	async function act(next) {
		if (!r || busy) return;
		if (['Rejected', 'Returned'].includes(next) && !note.trim()) {
			return flagInvalid('#travel-note', `Enter the reason for ${next === 'Rejected' ? 'rejecting' : 'returning'} this request.`);
		}
		if (next === 'Approved' && !confirm(`Confirm approval of ${r.ref}?`)) return;
		busy = true;
		try {
			await transitionTravel(r, next, note);
			toast.success(`${r.ref}: ${next}.`);
			note = '';
			if (mode !== 'my' && mode !== 'register') selectedId = null;
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			busy = false;
		}
	}

	function startEdit() {
		editing = JSON.parse(
			JSON.stringify({
				requestor: r.requestor,
				site: r.site,
				draft:
					r.kind === 'TRF'
						? { hotel: '', hotelCheckIn: '', hotelCheckOut: '', travelAmount: '', leakages: '', ...r.draft }
						: r.kind === 'Claim'
							? { 'Site Purchase Description': '', ...r.draft }
							: r.draft,
				legs: r.legs,
				extra: r.extra
			})
		);
	}

	const NUMERIC = new Set([...CLAIM_AMOUNTS, ...SSS_AMOUNTS, 'travelAmount', 'leakages']);
	const DATES = new Set(['hotelCheckIn', 'hotelCheckOut', 'date']);
	const LABELS = {
		travelAmount: 'Hotel / Travel Cost (RM)',
		leakages: 'Leakages (RM)',
		hotelNights: 'Hotel nights (legacy)',
		hotelCheckIn: 'Check-in Date',
		hotelCheckOut: 'Check-out Date',
		allowanceCategory: 'Site Allowance Category',
		route: 'Travel Location (From-To)',
		trf: 'Related TRF',
		mode: 'Mode of travel',
		vehicle: 'Vehicle type',
		registration: 'Vehicle registration',
		payer: 'Fare borne by',
		hotel: 'Hotel',
		remark: 'Remarks',
		date: 'Claim date',
		project: 'Project'
	};
	const editLabel = (k) => titleCase(LABELS[k] ?? k);

	async function saveEdit(event) {
		event.preventDefault();
		if (!r || !editing || busy) return;
		const d = editing.draft;
		if (r.kind === 'TRF' && d.hotelCheckIn && d.hotelCheckOut && d.hotelCheckOut < d.hotelCheckIn) {
			return flagInvalid('#edit-hotelCheckOut', 'Check-out must not precede check-in.');
		}
		if (r.kind === 'Claim' && Number(d['Site Purchase'] || 0) > 0 && !String(d['Site Purchase Description'] || '').trim()) {
			return flagInvalid('#edit-Site-Purchase-Description', 'Enter the Site Purchase Description.');
		}
		busy = true;
		try {
			const total = r.kind === 'Claim' ? claimTotal(editing.draft) : r.kind === 'SSS Expense' ? sssTotal(editing.draft) : 0;
			await amendTravel(r, { ...editing, total }, note);
			toast.success('Amendments saved. The record returns to Pending Admin Review.');
			editing = null;
			note = '';
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			busy = false;
		}
	}

	async function remove() {
		if (!r || busy) return;
		if (!note.trim()) return flagInvalid('#travel-note', 'Enter the deletion reason in the comments box.');
		if (!confirm(`Delete ${r.ref}? It will be kept in the Approval & Deletion History.`)) return;
		busy = true;
		try {
			await deleteTravel(r, note);
			toast.success(`${r.ref} deleted.`);
			selectedId = null;
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			busy = false;
		}
	}

	async function openFile(a) {
		const url = await photoUrl({ bucket: 'hse_uploads', path: a.path });
		if (url) window.open(url, '_blank', 'noopener');
		else toast.error('The file is not available.');
	}

	async function uploadHotel(event) {
		const list = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		if (!r || !list.length) return;
		if (list.some((f) => !/\.(pdf|png|jpe?g|webp)$/i.test(f.name) || f.size > 12 * 1024 * 1024)) {
			return toast.error('Use PDF or images, maximum 12 MB each.');
		}
		busy = true;
		try {
			await addHotelFiles(r, list);
			toast.success('Hotel documents uploaded.');
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			busy = false;
		}
	}

	let exportScope = $state('Approved / Processing / Completed');
	let exporting = $state(false);
	async function runExport(which) {
		exporting = true;
		try {
			const records = base.filter(
				(x) => exportScope === 'All active statuses' || ['Approved', 'Processing', 'Completed'].includes(x.status)
			);
			await exportTravel(which, records);
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			exporting = false;
		}
	}

	const showValue = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? formatDMY(v) : v);
	const amount = (x) => (x.kind === 'TRF' ? '' : ` · RM ${Number(x.total || 0).toFixed(2)}`);
	const tone = (s) => (/Completed|Approved/.test(s) ? 'ok' : /Rejected|Returned/.test(s) ? 'bad' : 'warn');
</script>

<section class="hse-card">
	{#if privileged}
		<div class="export">
			<h3 class="hse-card-title"><Download size={17} /> Excel Export</h3>
			<label class="hse-field">
				<span>Records to Export</span>
				<select bind:value={exportScope}>
					<option>Approved / Processing / Completed</option>
					<option>All active statuses</option>
				</select>
			</label>
			<div class="btns">
				{#each ['TRF', 'Claims', 'SSS Expenses', 'TRF and Claims'] as w (w)}
					<button type="button" class="hse-btn green" disabled={exporting} onclick={() => runExport(w)}><Download size={16} /> Export {w} (.xlsx)</button>
				{/each}
			</div>
		</div>
	{/if}

	{#if mode === 'approvals' && !isAdm && !isHod}
		<p class="hse-notice warn">Administration (Admin department) or HOD (SHE Admin role) access is required to approve requests.</p>
	{/if}

	<div class="hse-table-head">
		<h3 class="hse-card-title">{LIST_TITLES[mode]}</h3>
		<TableFilter bind:query bind:from bind:to placeholder="Search requests" dateLabel="Submission Date" onchange={() => (page = 1)} />
	</div>
	<div class="filters">
		<select class="hse-input" bind:value={kindFilter} onchange={() => (page = 1)}>
			<option value="All">All types</option><option value="TRF">TRF</option><option value="Claim">Claim</option><option value="SSS Expense">SSS Expense</option>
		</select>
		{#if mode !== 'approvals'}
			<select class="hse-input" bind:value={statusFilter} onchange={() => (page = 1)}>
				<option value="All">All statuses</option>
				{#each [...new Set(queue.map((x) => x.status))] as s (s)}<option value={s}>{s}</option>{/each}
			</select>
		{/if}
		{#if privileged}
			<select class="hse-input" bind:value={siteFilter} onchange={() => (page = 1)} aria-label="Site / Project">
				<option value="All">All sites / projects</option>
				{#each [...new Set(queue.map((x) => x.site).filter(Boolean))].sort() as s (s)}<option value={s}>{s}</option>{/each}
			</select>
		{/if}
	</div>
	{#if privileged}
		<div class="reg-foot">
			<span class="hse-hint">{list.length} matching records</span>
			<button type="button" class="hse-btn ghost sm" onclick={() => { query = ''; from = ''; to = ''; kindFilter = 'All'; statusFilter = 'All'; siteFilter = 'All'; page = 1; }}>Reset Filters</button>
		</div>
	{/if}
	{#if $travelError}<p class="hse-notice danger">{$travelError}</p>{/if}

	<div class="rows">
		{#each pageSlice(list, page, 15) as x (x.id)}
			<div class="hse-list-row">
				<div>
					<strong><span data-no-translate>{x.ref || x.kind}</span> · <span data-no-translate>{x.requestor}</span></strong>
					<p><span class="hse-tag {tone(x.status)}">{x.status}</span> · {x.kind} · <span data-no-translate>{x.site || '—'}</span>{amount(x)} · {formatDMY(x.createdAt)}</p>
				</div>
				<button type="button" class="hse-btn navy sm" onclick={() => open(x)}><Eye size={14} /> View Record</button>
			</div>
		{:else}
			<p class="hse-empty">{$travelState === 'loading' ? 'Loading…' : query || from || to || kindFilter !== 'All' || statusFilter !== 'All' || siteFilter !== 'All' ? 'No records match the search or dates.' : 'No records in this queue.'}</p>
		{/each}
	</div>
	<Pagination bind:page totalItems={list.length} pageSize={15} />
</section>

<Modal open={Boolean(r)} title={r ? `${r.ref} · ${r.status}` : ''} size="lg" busy={busy} onclose={() => (selectedId = null)}>
	{#if r}
		{#if editing}
			<form id="travel-edit" class="hse-form" onsubmit={saveEdit} use:validation>
				<p class="hse-notice warn">Saving amendments returns this record to Pending Admin Review for fresh approval. Existing attachments are retained.</p>
				<div class="hse-grid2">
					<label class="hse-field"><span class="req">Requestor</span><input bind:value={editing.requestor} required /></label>
					<label class="hse-field"><span>Project / Site</span><input bind:value={editing.site} /></label>
					{#each Object.keys(editing.draft) as k (k)}
						<label class="hse-field">
							<span>{editLabel(k)}</span>
							{#if k === 'Site Purchase Description'}
								<textarea id="edit-Site-Purchase-Description" rows="2" bind:value={editing.draft[k]}></textarea>
							{:else}
								<input id="edit-{k.replace(/[^a-zA-Z0-9]+/g, '-')}" type={NUMERIC.has(k) ? 'number' : DATES.has(k) ? 'date' : 'text'} min={NUMERIC.has(k) ? 0 : undefined} step={NUMERIC.has(k) ? '0.01' : undefined} data-label={editLabel(k)} bind:value={editing.draft[k]} />
							{/if}
						</label>
					{/each}
				</div>
				{#each editing.legs as leg, i (i)}
					<div class="line"><b>Trip {i + 1}</b>
						<div class="hse-grid2">
							{#each Object.keys({ 'Project name/no.': '', ...leg }) as k (k)}
								<label class="hse-field"><span class:req={r.kind === 'TRF' && k === 'Project name/no.'}>{titleCase(k)}</span><input bind:value={editing.legs[i][k]} required={r.kind === 'TRF' && k === 'Project name/no.'} data-label="{titleCase(k)} (trip {i + 1})" /></label>
							{/each}
						</div>
					</div>
				{/each}
				<label class="hse-field"><span class="req">Amendment Reason</span><textarea rows="2" bind:value={note} required data-message="Enter the amendment reason."></textarea></label>
			</form>
		{:else}
			<div class="detail">
				<div class="hse-detail">
					<div><div class="k">Type</div><div class="v">{r.kind}</div></div>
					<div><div class="k">Requestor</div><div class="v" data-no-translate>{r.requestor}</div></div>
					<div><div class="k">Project / Site</div><div class="v" data-no-translate>{[r.projectCode, r.site].filter(Boolean).join(' — ') || '—'}</div></div>
					<div><div class="k">Submitted</div><div class="v">{formatDMYTime(r.createdAt)}</div></div>
					{#if r.kind !== 'TRF'}<div><div class="k">Total (RM)</div><div class="v">{Number(r.total || 0).toFixed(2)}</div></div>{/if}
					{#each Object.entries(r.draft).filter(([, v]) => v !== '' && v != null) as [k, v] (k)}
						<div><div class="k">{editLabel(k)}</div><div class="v" data-no-translate>{showValue(v)}</div></div>
					{/each}
				</div>
				{#each r.legs as leg, i (i)}
					<section class="hse-panel"><h4>Business Trip {i + 1}</h4>
						<div class="hse-detail">
							{#each Object.entries(leg).filter(([, v]) => v) as [k, v] (k)}
								<div><div class="k">{titleCase(k)}</div><div class="v" data-no-translate>{k === 'Departure date' ? formatDMY(v) : v}</div></div>
							{/each}
						</div>
					</section>
				{/each}
				{#each r.extra as person, i (i)}
					<section class="hse-panel"><h4>Additional Traveller {i + 1}</h4>
						<div class="hse-detail">
							{#each Object.entries(person).filter(([, v]) => v) as [k, v] (k)}
								<div><div class="k">{titleCase(k)}</div><div class="v" data-no-translate>{v}</div></div>
							{/each}
						</div>
					</section>
				{/each}
				{#if r.kind === 'TRF' && (r.hotelFiles.length || privileged)}
					<section class="hse-panel"><h4>Hotel Documents</h4>
						<div class="files">
							{#each r.hotelFiles as a (a.path)}
								<button type="button" class="hse-link-btn" onclick={() => openFile(a)}><Paperclip size={14} /> <span data-no-translate>{a.name}</span></button>
							{:else}
								<small class="hse-hint">No hotel documents yet.</small>
							{/each}
							{#if privileged}
								<label class="hse-btn ghost sm upload"><Paperclip size={14} /> Upload Hotel Documents<input type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp" onchange={uploadHotel} disabled={busy} /></label>
							{/if}
						</div>
					</section>
				{/if}
				{#if r.attachments.length}
					<section class="hse-panel"><h4>Supporting Attachments</h4>
						<div class="files">
							{#each r.attachments as a (a.path)}
								<button type="button" class="hse-link-btn" onclick={() => openFile(a)}><Paperclip size={14} /> <span data-no-translate>{a.name}</span></button>
							{/each}
						</div>
					</section>
				{/if}
				<section class="hse-panel"><h4>History</h4>
					<ul class="history">
						{#each r.history as h, i (i)}
							<li><b>{h.action}</b> · <span data-no-translate>{h.actor}</span>{h.role ? ` (${fromStored(h.role)})` : ''} · {formatDMYTime(h.time)}{h.note ? ` · ${h.note}` : ''}</li>
						{/each}
					</ul>
				</section>
				{#if allowedTransitions(profile, r).length || isAdm}
					<label class="hse-field"><span>Review Comments / Reason</span><textarea id="travel-note" rows="2" bind:value={note}></textarea></label>
				{/if}
			</div>
		{/if}
	{/if}
	{#snippet footer()}
		{#if r && editing}
			<button type="button" class="hse-btn ghost" onclick={() => (editing = null)} disabled={busy}>Cancel Edit</button>
			<button type="submit" form="travel-edit" class="hse-btn green" disabled={busy}>Save Amendments</button>
		{:else if r}
			{#if isAdm && mode !== 'my' && r.createdBy !== profile?.id && r.status !== 'Completed'}
				<button type="button" class="hse-btn ghost" onclick={startEdit} disabled={busy}><Pencil size={14} /> Edit Record</button>
				<button type="button" class="hse-btn red" onclick={remove} disabled={busy}><Trash2 size={14} /> Delete Record</button>
			{/if}
			{#each allowedTransitions(profile, r) as [label, next] (next)}
				<button type="button" class="hse-btn {next === 'Rejected' ? 'red' : next === 'Returned' ? 'ghost' : 'green'}" onclick={() => act(next)} disabled={busy}>{label}</button>
			{/each}
			<button type="button" class="hse-btn ghost" onclick={() => (selectedId = null)} disabled={busy}>Close</button>
		{/if}
	{/snippet}
</Modal>

<style>
	.export {
		display: flex;
		flex-direction: column;
		gap: 10px;
		margin-bottom: 16px;
		padding-bottom: 16px;
		border-bottom: 1px solid var(--line-soft);
	}

	.btns {
		display: flex;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 8px;
	}

	.filters {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
		gap: 10px;
		margin-bottom: 12px;
	}

	.rows {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.detail {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.files {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 6px;
		padding: 12px;
	}

	.history {
		margin: 0;
		padding: 10px 12px 10px 28px;
		font-size: 13px;
	}

	.line {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 10px;
		border: 1px solid var(--line-soft);
		border-radius: 10px;
	}

	.reg-foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		margin: -4px 0 10px;
	}

	.upload {
		position: relative;
		overflow: hidden;
		cursor: pointer;
	}

	.upload input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}

	@media (max-width: 640px) {
		.btns {
			flex-direction: column;
		}

		.filters {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>