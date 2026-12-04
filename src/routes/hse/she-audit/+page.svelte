<script>
	import { onMount, tick, untrack } from 'svelte';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import Send from '@lucide/svelte/icons/send';
	import { requireUser } from '$lib/auth-guard';
	import SubmitTarget from '$lib/components/hse/SubmitTarget.svelte';
	import Pagination from '$lib/components/Pagination.svelte';
	import DateInput from '$lib/components/hse/DateInput.svelte';
	import PhotoPicker from '$lib/components/hse/PhotoPicker.svelte';
	import RecordsTable from '$lib/components/hse/RecordsTable.svelte';
	import { records, loadModule, loadState, loadErrors, filterBySite, createRecord, uploadImages, requireSite } from '$lib/hse/data';
	import { selectedSite, selectedArea, hseProfile } from '$lib/hse/context';
	import { SHE_AUDIT_ITEMS, SHE_AUDIT_SECTIONS } from '$lib/hse/she-audit';
	import { mytToday } from '$lib/hse/deadlines';
	import { toast } from '$lib/stores/toast';
	import { validation } from '$lib/validation';

	onMount(async () => {
		if (!(await requireUser())) return;
		loadModule('sheaudit');
	});

	const audits = $derived(filterBySite($records.sheaudit, $selectedSite, $selectedArea));
	const canSubmit = $derived($hseProfile?.canSubmit !== false);
	const STATUSES = ['Yes', 'Partial', 'No', 'N/A'];

	let business = $state('');
	let project = $state('');
	let auditor = $state($hseProfile?.name ?? '');
	$effect(() => {
		const name = $hseProfile?.name;
		if (name) untrack(() => {
			if (!auditor) auditor = name;
		});
	});
	let date = $state(mytToday());
	let area = $state('');
	let answers = $state({});
	let photos = $state({});
	let saving = $state(false);

	const SECTIONS_PER_PAGE = 1;
	let sectionPage = $state(1);
	let top = $state();

	const isAdmin = $derived(Boolean($hseProfile?.isAdmin));
	const summary = $derived(
		Object.values(answers).reduce(
			(s, a) => {
				if (a?.status && s[a.status] !== undefined) s[a.status]++;
				return s;
			},
			{ Yes: 0, Partial: 0, No: 0, 'N/A': 0 }
		)
	);
	const answered = $derived(SHE_AUDIT_ITEMS.filter((_, i) => answers[i]?.status).length);
	const relevant = $derived(summary.Yes + summary.Partial + summary.No);
	const completed = $derived(relevant + summary['N/A']);
	const scoreText = $derived(relevant ? `${((100 * summary.Yes) / relevant).toFixed(2)}%` : 'N/A');
	const progress = $derived(Math.round((answered / SHE_AUDIT_ITEMS.length) * 100));
	const pagedSections = $derived(
		SHE_AUDIT_SECTIONS.slice((sectionPage - 1) * SECTIONS_PER_PAGE, sectionPage * SECTIONS_PER_PAGE)
	);
	const shown = $derived(SHE_AUDIT_ITEMS.map((q, i) => ({ q, i })).filter(({ q }) => pagedSections.includes(q.section)));

	function update(i, key, value) {
		answers = { ...answers, [i]: { ...(answers[i] ?? {}), [key]: value } };
	}

	function needsAction(i) {
		const s = answers[i]?.status;
		return (s === 'No' || s === 'Partial') && !answers[i]?.action?.trim();
	}

	let attempted = $state(false);
	const itemErrors = $derived.by(() => {
		if (!attempted) return {};
		const out = {};
		SHE_AUDIT_ITEMS.forEach((_, i) => {
			if (!answers[i]?.status) out[i] = { status: 'Select the compliance status for this item.' };
			else if (needsAction(i)) out[i] = { action: 'Enter an action item for every Partial or No result.' };
		});
		return out;
	});
	const errorCount = $derived(Object.keys(itemErrors).length);

	function scrollToTop() {
		top?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}

	function goTo(i) {
		sectionPage = Math.floor(SHE_AUDIT_SECTIONS.indexOf(SHE_AUDIT_ITEMS[i].section) / SECTIONS_PER_PAGE) + 1;
		setTimeout(() => document.getElementById(`audit-${i}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
	}

	async function submit(event) {
		event.preventDefault();
		if (saving) return;
		try {
			requireSite($selectedSite);
			attempted = true;
			await tick();
			const first = Object.keys(itemErrors)[0];
			if (first !== undefined) {
				goTo(Number(first));
				return;
			}
			saving = true;
			const evidence = await Promise.all(
				SHE_AUDIT_ITEMS.map((_, i) => uploadImages('sheaudit', photos[i] ?? []))
			);
			const items = SHE_AUDIT_ITEMS.map((q, i) => ({
				...q,
				status: answers[i].status,
				support: answers[i].support ?? '',
				action: answers[i].action ?? '',
				pic: answers[i].pic ?? '',
				target: answers[i].target ?? '',
				evidence: evidence[i]
			}));
			await createRecord('sheaudit', { date, business, project, auditor, items, summary: { ...summary }, site: $selectedSite, area });
			toast.success(isAdmin ? `SHE Audit submitted. Final score: ${scoreText}` : 'SHE Audit submitted successfully.');
			answers = {};
			photos = {};
			attempted = false;
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			saving = false;
		}
	}
</script>

<div class="hse-page">
	<div class="hse-head">
		<div>
			<h2 class="hse-title">Monthly SHE Audit Checklist 2026</h2>
			<p class="hse-sub">
				{SHE_AUDIT_ITEMS.length} checklist requirements from the supplied workbook. Compliance: Yes / Partial / No / N/A. Actions are required for Partial or No.
			</p>
		</div>
	</div>

	{#if !canSubmit}
		<p class="hse-notice warn">Your HSE role is Viewer, so you can read records but not submit them.</p>
	{/if}

	<form class="hse-form" onsubmit={submit} use:validation>
		<section class="hse-card accent details" bind:this={top}>
			<h2 class="hse-card-title"><ShieldCheck size={18} /> Audit Details</h2>
			<SubmitTarget bind:area />
			<div class="hse-fields" style="margin-top:12px">
				<label class="hse-field"><span>Business Unit</span><input bind:value={business} /></label>
				<label class="hse-field"><span class="req">Project Audited</span><input bind:value={project} required /></label>
				<label class="hse-field"><span class="req">Audited By</span><input bind:value={auditor} required /></label>
				<label class="hse-field"><span class="req">Audit Date</span><DateInput bind:value={date} required /></label>
			</div>
			{#if isAdmin}
				<div class="summary">
					<span class="label">Compliance Summary:</span>
					<span class="hse-tag ok">Yes: {summary.Yes}</span>
					<span class="hse-tag warn">Partial: {summary.Partial}</span>
					<span class="hse-tag bad">No: {summary.No}</span>
					<span class="hse-tag">N/A: {summary['N/A']}</span>
				</div>
			{/if}
			<div class="progress-row">
				<div class="progress"><span style="width:{progress}%"></span></div>
				<span class="hse-hint">{answered}/{SHE_AUDIT_ITEMS.length} answered</span>
			</div>
			{#if errorCount}
				<span class="field-error" role="alert">
					{errorCount} audit item{errorCount === 1 ? '' : 's'} still need{errorCount === 1 ? 's' : ''} attention. Complete the compliance status for every item, and an action item for each Partial or No result.
				</span>
			{/if}
		</section>

		<section class="hse-card sticky-filter">
			<label class="hse-field">
				<span>Section</span>
				<select bind:value={sectionPage} onchange={scrollToTop}>
					{#each SHE_AUDIT_SECTIONS as s, n (s)}<option value={n + 1}>{s}</option>{/each}
				</select>
			</label>
			<span class="hse-hint">Page {sectionPage} of {SHE_AUDIT_SECTIONS.length} · {shown.length} item{shown.length === 1 ? '' : 's'}</span>
		</section>

		{#each shown as { q, i } (i)}
			{@const a = answers[i] ?? {}}
			<section id="audit-{i}" class="hse-card item" class:answered={a.status} class:attention={needsAction(i) || itemErrors[i]?.status}>
				<div class="sec">{q.section} · Item {q.number}</div>
				<div class="question">{q.question}</div>
				<div class="ref">Reference PIC: {q.owner || 'Not specified'}{q.phase ? ` | Phase: ${q.phase}` : ''}</div>
				<div class="hse-choice status" role="group" aria-label="Status of Compliance">
					{#each STATUSES as s (s)}
						<button
							type="button"
							class:on={a.status === s}
							class:no={s === 'No'}
							class:partial={s === 'Partial'}
							aria-pressed={a.status === s}
							onclick={() => update(i, 'status', s)}>{s}</button
						>
					{/each}
				</div>
				{#if itemErrors[i]?.status}<span class="field-error" role="alert">{itemErrors[i].status}</span>{/if}
				<div class="hse-fields">
					<label class="hse-field"><span>Details of Supporting Information</span><input value={a.support ?? ''} oninput={(e) => update(i, 'support', e.currentTarget.value)} /></label>
					<label class="hse-field" class:invalid={needsAction(i) || itemErrors[i]?.action}>
						<span class:req={a.status === 'No' || a.status === 'Partial'}>Action Item (required for Partial / No)</span>
						<input value={a.action ?? ''} oninput={(e) => update(i, 'action', e.currentTarget.value)} />
						{#if itemErrors[i]?.action}<span class="field-error" role="alert">{itemErrors[i].action}</span>{/if}
					</label>
					<label class="hse-field"><span>PIC</span><input value={a.pic ?? ''} oninput={(e) => update(i, 'pic', e.currentTarget.value)} /></label>
					<label class="hse-field"><span>Target Date</span><DateInput bind:value={() => a.target ?? '', (v) => update(i, 'target', v)} /></label>
				</div>
				<PhotoPicker bind:value={() => photos[i] ?? [], (v) => (photos = { ...photos, [i]: v })} />
			</section>
		{/each}

		<Pagination
			bind:page={sectionPage}
			totalItems={SHE_AUDIT_SECTIONS.length}
			pageSize={SECTIONS_PER_PAGE}
			showSummary={false}
			onchange={scrollToTop}
		/>

		{#if isAdmin}
			<section class="hse-card score-card">
				<h3 class="hse-card-title">SHE Audit Score</h3>
				<div class="score">{scoreText}</div>
				<p class="hse-hint">{completed === SHE_AUDIT_ITEMS.length ? 'Final calculation' : 'Provisional calculation'} · {completed} / {SHE_AUDIT_ITEMS.length} items answered</p>
				<div class="score-grid">
					{#each Object.entries(summary) as [k, v] (k)}
						<div><span>{k}</span><b>{v}</b></div>
					{/each}
				</div>
				<p class="hse-hint">Marks achieved: {summary.Yes} / {relevant} applicable items. N/A excluded.</p>
				<p class="hse-hint">Score = Yes ÷ (Yes + Partial + No) × 100. Partial and No receive zero marks. All N/A: score not applicable.</p>
			</section>
		{/if}

		<div class="submit-bar">
			<span class="hse-hint">{answered}/{SHE_AUDIT_ITEMS.length} items answered</span>
			<button class="hse-btn navy lg" disabled={saving || !canSubmit}>
				<Send size={17} /> {saving ? 'Submitting…' : 'Submit Monthly SHE Audit'}
			</button>
		</div>
	</form>

	{#if isAdmin}
		<RecordsTable
			title="Submitted SHE Audits"
			rows={audits}
			loading={$loadState.sheaudit !== 'ready'}
			error={$loadErrors.sheaudit}
			exportName="SHE Audit"
			cols={[
				{ key: 'date', label: 'Date' },
				{ key: 'project', label: 'Project' },
				{ key: 'auditor', label: 'Auditor' },
				{ key: 'site', label: 'Site' },
				{ key: 'items', label: 'Audit Items' },
				{ key: 'summary', label: 'Summary', format: (r) => Object.entries(r.summary ?? {}).map(([k, v]) => `${k}: ${v}`).join(' · ') },
				{ key: 'score', label: 'Score', format: (r) => (r.score == null ? (r.summary ? 'N/A' : 'Not recorded') : `${Number(r.score).toFixed(2)}%`) }
			]}
		/>
	{/if}
</div>

<style>
	.details {
		scroll-margin-top: calc(var(--header-h) + 12px);
	}

	.score-card .score {
		color: var(--heading);
		font-size: 32px;
		font-weight: 800;
	}

	.score-grid {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 8px;
		margin: 8px 0;
	}

	.score-grid div {
		display: flex;
		flex-direction: column;
		padding: 10px;
		border: 1px solid var(--line-soft);
		border-radius: 10px;
	}

	.score-grid b {
		color: var(--heading);
		font-size: 20px;
	}

	.summary {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
		margin-top: 14px;
	}

	.summary .label {
		color: var(--heading);
		font-size: 13px;
		font-weight: 800;
	}

	.progress-row {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-top: 12px;
	}

	.progress {
		flex: 1;
		height: 8px;
		overflow: hidden;
		border-radius: 999px;
		background: var(--mist-2);
	}

	.progress span {
		display: block;
		height: 100%;
		background: linear-gradient(90deg, var(--bm-cyan), var(--bm-blue));
		transition: width 0.35s var(--ease);
	}

	.sticky-filter {
		position: sticky;
		top: calc(var(--header-h) + 10px);
		z-index: 5;
		padding: 12px 16px;
	}

	.item {
		display: flex;
		flex-direction: column;
		gap: 10px;
		border-left: 4px solid var(--line);
		animation: none;
	}

	.item.answered {
		border-left-color: var(--bm-cyan);
	}

	.item.attention {
		border-left-color: var(--bm-red);
	}

	.sec {
		color: var(--bm-blue);
		font-size: 12px;
		font-weight: 800;
	}

	.question {
		color: var(--ink);
		font-size: 14px;
		font-weight: 600;
		white-space: pre-line;
	}

	.ref {
		color: var(--muted);
		font-size: 12px;
	}

	.submit-bar {
		bottom: 0;
		z-index: 5;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 12px;
		padding: 12px 0;
		background: linear-gradient(180deg, transparent, var(--mist) 35%);
	}

	@media (max-width: 767px) {
		.sticky-filter {
			top: calc(var(--header-h) + 6px);
		}

		.submit-bar {
			flex-direction: column;
			align-items: stretch;
		}
	}
</style>