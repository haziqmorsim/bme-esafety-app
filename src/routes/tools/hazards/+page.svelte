<script>
	import { onMount } from 'svelte';
	import { slide } from 'svelte/transition';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import Search from '@lucide/svelte/icons/search';
	import Check from '@lucide/svelte/icons/check';
	import Ban from '@lucide/svelte/icons/ban';
	import { requireUser } from '$lib/auth-guard';
	import Modal from '$lib/components/Modal.svelte';
	import { records, loadModule, loadState, loadErrors, createRecord, updateRecord } from '$lib/hse/data';
	import { selectedSite, selectedArea, hseProfile } from '$lib/hse/context';
	import { HAZARD_CATEGORIES, HAZARD_STATUSES } from '$lib/hse/constants';
	import { analyseHazard, similarHazards, checkAiStatus, aiStatus } from '$lib/hse/assistant';
	import { prefill, takePrefill } from '$lib/hse/prefill';
	import { toast } from '$lib/stores/toast';
	import { flagInvalid } from '$lib/validation';
	import { formatDMYTime } from '$lib/hse/dates';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';

	onMount(async () => {
		if (!(await requireUser())) return;
		checkAiStatus();
		loadModule('haz');
	});

	const all = $derived($records.haz ?? []);
	const isAdmin = $derived(Boolean($hseProfile?.isAdmin));
	const canSubmit = $derived($hseProfile?.canSubmit !== false);

	let kind = $state('hazard');
	let text = $state('');
	let analysing = $state(false);
	let review = $state(null);
	let submitting = $state(false);

	$effect(() => {
		if ($prefill?.target === 'haz') {
			const f = takePrefill('haz');
			if (f?.text) text = f.text;
		}
	});

	async function analyse() {
		const t = text.trim();
		if (!t) return flagInvalid('#haz-text', 'Description is required. Describe what you found or suggest.');
		analysing = true;
		try {
			const sims = similarHazards(t, 3);
			const r = await analyseHazard(t, kind, sims.map((s) => s.h));
			const sims2 = similarHazards(`${t} ${r.title}`, 3);
			review = {
				title: r.title,
				category: HAZARD_CATEGORIES.includes(r.category) ? r.category : 'Other',
				activity: r.activity ?? '',
				consequence: r.consequence ?? '',
				controlsText: (r.controls ?? []).join('\n'),
				similar: sims2
			};
		} catch (error) {
			toast.error(error?.message ?? 'Could not analyse the report.');
		} finally {
			analysing = false;
		}
	}

	const previousControls = $derived.by(() => {
		const list = [];
		for (const s of review?.similar ?? []) for (const c of s.h.controls ?? []) if (!list.includes(c)) list.push(c);
		return list;
	});

	async function submit() {
		if (!review?.title?.trim()) return flagInvalid('#haz-title', 'Title is required.');
		submitting = true;
		try {
			await createRecord('haz', {
				kind,
				title: review.title.trim(),
				category: review.category,
				activity: review.activity,
				consequence: review.consequence,
				controls: review.controlsText.split('\n').map((s) => s.trim()).filter(Boolean),
				text: text.trim(),
				similar: review.similar.map((s) => s.h.id),
				source: 'form',
				site: $selectedSite,
				area: $selectedArea
			});
			toast.success('Saved – Pending HSE Review.');
			review = null;
			text = '';
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			submitting = false;
		}
	}

	let q = $state('');
	let st = $state('All');
	let k = $state('All');

	const rows = $derived(
		all.filter(
			(h) =>
				(st === 'All' || h.status === st) &&
				(k === 'All' || h.kind === k) &&
				(!q || `${h.title} ${h.category} ${h.activity} ${h.controls.join(' ')}`.toLowerCase().includes(q.toLowerCase()))
		)
	);
	const approved = $derived(all.filter((h) => h.status === 'Approved').length);
	const PAGE_SIZE = 20;
	let page = $state(1);
	let listEl = $state();
	const pageRows = $derived(pageSlice(rows, page, PAGE_SIZE));
	const listKey = $derived(`${rows.length}:${rows[0]?.id ?? ''}`);
	$effect(() => {
		listKey;
		page = 1;
	});

	function pageChanged() {
		if ((listEl?.getBoundingClientRect().top ?? 0) < 0) listEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}

	async function approve(h) {
		try {
			await updateRecord('haz', h.id, { status: 'Approved', reviewed_by_name: $hseProfile?.name, review_note: null }, 'Approved hazard');
			toast.success('Approved.');
		} catch (error) {
			toast.error(error?.message ?? String(error));
		}
	}

	let rejecting = $state(null);
	let reason = $state('');
	let busy = $state(false);

	async function confirmReject() {
		busy = true;
		try {
			await updateRecord('haz', rejecting.id, { status: 'Rejected', reviewed_by_name: $hseProfile?.name, review_note: reason.trim() || null }, 'Rejected hazard');
			toast.success('Rejected.');
			rejecting = null;
			reason = '';
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			busy = false;
		}
	}

	const tone = (s) => (s === 'Approved' ? 'ok' : s === 'Rejected' ? 'bad' : 'pending');
	const when = (ts) => (ts ? formatDMYTime(ts) : '');
</script>

<div class="hse-page">
	<div class="hse-head">
		<div>
			<h1>Hazard Database &amp; HSE Review</h1>
			<p class="hse-sub">Shared hazard knowledge. Approved records are used by the HSE Assistant for recommendations.</p>
		</div>
	</div>

	<section class="hse-card accent">
		{#if !review}
			<h2 class="hse-card-title"><TriangleAlert size={18} /> Submit a new hazard or HSE suggestion</h2>
			<div class="hse-fields one">
				<label class="hse-field"><span>Type</span>
					<select bind:value={kind}><option value="hazard">Hazard</option><option value="suggestion">HSE Suggestion</option></select>
				</label>
				<label class="hse-field"><span class="req">Description</span>
					<textarea id="haz-text" rows="3" bind:value={text} placeholder="Describe what you found or suggest (English or Bahasa Malaysia)"></textarea>
				</label>
			</div>
			<div class="row">
				<button type="button" class="hse-btn" onclick={analyse} disabled={analysing || !canSubmit}>
					<Sparkles size={16} /> {analysing ? 'Analysing…' : 'Analyse with AI'}
				</button>
				<span class="hse-hint">
					{$aiStatus.configured ? 'AI' : 'The rule-based assistant'} categorises it, finds similar records and recommends controls. You can edit everything before submitting.
				</span>
			</div>
		{:else}
			<div transition:slide={{ duration: 240 }}>
				<h2 class="hse-card-title"><Sparkles size={18} /> Review AI analysis – edit before submitting</h2>
				<div class="hse-fields">
					<label class="hse-field wide"><span class="req">Title</span><input id="haz-title" bind:value={review.title} /></label>
					<label class="hse-field"><span>Category</span>
						<select bind:value={review.category}>{#each HAZARD_CATEGORIES as c (c)}<option value={c}>{c}</option>{/each}</select>
					</label>
					<label class="hse-field"><span>Activity</span><input bind:value={review.activity} /></label>
					<label class="hse-field wide"><span>Potential consequence</span><input bind:value={review.consequence} /></label>
					<label class="hse-field wide"><span>Controls (one per line)</span><textarea rows="5" bind:value={review.controlsText}></textarea></label>
				</div>
				<p class="info">
					<b>Similar existing records:</b>
					{review.similar.length
						? review.similar.map((s) => `${s.h.title} (${s.h.status}, ${Math.round(s.s * 100)}% match)`).join('; ')
						: 'none found – new hazard'}
				</p>
				{#if previousControls.length}<p class="info"><b>Previous control measures:</b> {previousControls.join('; ')}</p>{/if}
				<div class="row">
					<button type="button" class="hse-btn red" onclick={submit} disabled={submitting}>{submitting ? 'Submitting…' : 'Submit for HSE Review'}</button>
					<button type="button" class="hse-btn ghost" onclick={() => (review = null)} disabled={submitting}>Cancel</button>
				</div>
			</div>
		{/if}
	</section>

	<section class="hse-card">
		<div class="filters">
			<label class="search"><Search size={16} /><input class="hse-input" placeholder="Search hazards, controls…" bind:value={q} /></label>
			<select class="hse-input" bind:value={st} aria-label="Status">
				<option value="All">All</option>
				{#each HAZARD_STATUSES as s (s)}<option value={s}>{s}</option>{/each}
			</select>
			<select class="hse-input" bind:value={k} aria-label="Type">
				<option value="All">All types</option><option value="hazard">Hazards</option><option value="suggestion">Suggestions</option>
			</select>
		</div>
		<p class="hse-hint">
			{all.length} records · {approved} approved (searchable by the assistant and used for recommendations) ·
			{isAdmin ? 'You can approve or reject.' : 'Approval needs an HSE Admin.'}
		</p>
	</section>

	{#if $loadErrors.haz}<p class="hse-notice danger">{$loadErrors.haz}</p>{/if}

	<div class="list" bind:this={listEl}>
		{#if $loadState.haz !== 'ready' && !all.length}
			{#each [0, 1, 2] as i (i)}<div class="hse-card"><span class="hse-skeleton" style="display:block;height:60px"></span></div>{/each}
		{:else}
			{#each pageRows as h, i (h.id)}
				<article class="hazard" style="--i:{Math.min(i, 8)}">
					<div class="top">
						<b>{h.title}</b>
						<span class="hse-tag {tone(h.status)}">{h.status}</span>
						<span class="hse-tag">{h.kind === 'suggestion' ? 'Suggestion' : 'Hazard'}</span>
						<span class="hse-tag info">{h.category}</span>
					</div>
					<p>Activity: {h.activity || '-'} · Consequence: {h.consequence || '-'}</p>
					<p><b>Controls:</b> {h.controls.join('; ') || '-'}</p>
					<p class="meta">
						Submitted by {h.by || '-'} on {when(h.createdAt)}{h.site ? ` · ${h.site}` : ''}{h.source === 'assistant' ? ' · via HSE Assistant' : ''}
						{#if h.status !== 'Pending HSE Review'} · {h.status} by {h.reviewedBy || 'HSE Admin'}{h.note ? ` ("${h.note}")` : ''}{/if}
					</p>
					{#if isAdmin}
						<div class="row">
							{#if h.status !== 'Approved'}<button type="button" class="hse-btn sm" onclick={() => approve(h)}><Check size={14} /> Approve</button>{/if}
							{#if h.status !== 'Rejected'}<button type="button" class="hse-btn red sm" onclick={() => (rejecting = h)}><Ban size={14} /> Reject</button>{/if}
						</div>
					{/if}
				</article>
			{:else}
				<div class="hse-card"><p class="hse-empty">No records match.</p></div>
			{/each}
			{#if rows.length}
				<Pagination bind:page totalItems={rows.length} pageSize={PAGE_SIZE} onchange={pageChanged} />
			{/if}
		{/if}
	</div>
</div>

<Modal open={Boolean(rejecting)} title="Reject hazard" size="sm" busy={busy} onclose={() => (rejecting = null)}>
	<p class="reject-title">{rejecting?.title}</p>
	<label class="hse-field"><span>Reason for rejection (optional)</span><textarea rows="3" bind:value={reason}></textarea></label>
	{#snippet footer()}
		<button type="button" class="hse-btn ghost" onclick={() => (rejecting = null)} disabled={busy}>Cancel</button>
		<button type="button" class="hse-btn red" onclick={confirmReject} disabled={busy}>{busy ? 'Saving…' : 'Reject'}</button>
	{/snippet}
</Modal>

<style>
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
		margin-top: 12px;
	}

	.info {
		margin: 12px 0 0;
		color: var(--ink);
		font-size: 13px;
	}

	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-bottom: 8px;
	}

	.filters select {
		flex: 1;
		min-width: 140px;
	}

	.search {
		position: relative;
		display: flex;
		align-items: center;
		flex: 2;
		min-width: 200px;
	}

	.search :global(svg) {
		position: absolute;
		left: 10px;
		color: var(--muted);
	}

	.search input {
		padding-left: 32px;
	}

	.list {
		display: flex;
		flex-direction: column;
		gap: 10px;
		scroll-margin-top: 80px;
	}

	.hazard {
		padding: 14px 16px;
		border: 1px solid var(--line-soft);
		border-left: 4px solid var(--bm-blue);
		border-radius: 11px;
		background: var(--surface);
		box-shadow: var(--card-shadow);
		font-size: 13px;
		animation: hse-rise 0.35s var(--ease) both;
		animation-delay: calc(var(--i) * 35ms);
	}

	.hazard .top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
		margin-bottom: 6px;
	}

	.hazard .top b {
		margin-right: 4px;
		color: var(--heading);
		font-size: 14px;
	}

	.hazard p {
		margin: 3px 0;
		color: var(--ink);
	}

	.meta {
		color: var(--muted) !important;
		font-size: 12px;
	}

	.reject-title {
		margin: 0 0 12px;
		font-weight: 700;
	}
</style>