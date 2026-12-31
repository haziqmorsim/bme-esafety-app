<script>
	import { onDestroy, onMount, tick, untrack } from 'svelte';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import Send from '@lucide/svelte/icons/send';
	import Plus from '@lucide/svelte/icons/plus';
	import Save from '@lucide/svelte/icons/save';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { requireUser } from '$lib/auth-guard';
	import SubmitTarget from '$lib/components/she/SubmitTarget.svelte';
	import Pagination from '$lib/components/Pagination.svelte';
	import DateInput from '$lib/components/she/DateInput.svelte';
	import RemarksField from '$lib/components/she/RemarksField.svelte';
	import PhotoPicker from '$lib/components/she/PhotoPicker.svelte';
	import RecordsTable from '$lib/components/she/RecordsTable.svelte';
	import SheAuditDashboard from '$lib/components/she/SheAuditDashboard.svelte';
	import { records, visibleRecords, loadModules, loadState, loadErrors, filterBySite, createRecord, uploadImages, requireSite } from '$lib/she/data';
	import { selectedSite, selectedArea, sheProfile, projectOptions, ALL_SITES } from '$lib/she/context';
	import { canSee } from '$lib/she/access';
	import { personOf } from '$lib/she/projects';
	import { SHE_AUDIT_ITEMS, SHE_AUDIT_SECTIONS } from '$lib/she/she-audit';
	import { saveAuditDraft, loadAuditDraft, deleteAuditDraft } from '$lib/she/audit-draft';
	import { certifications, loadCertifications, findSssCertification, validity } from '$lib/she/certifications';
	import { clock, mytToday } from '$lib/she/deadlines';
	import { formatDMY, formatDMYTime } from '$lib/she/dates';
	import { toast } from '$lib/stores/toast';
	import { validation } from '$lib/validation';

	onMount(async () => {
		if (!(await requireUser())) return;
		loadModules(['sheaudit', 'trn', 'tbm']);
		loadCertifications();
	});

	const audits = $derived(filterBySite($visibleRecords.sheaudit, $selectedSite, $selectedArea));
	const canSubmit = $derived($sheProfile?.canSubmit !== false);
	const STATUSES = ['Yes', 'Partial', 'No', 'N/A'];

	let business = $state('');
	let auditors = $state([$sheProfile?.name ?? '']);
	$effect(() => {
		const name = $sheProfile?.name;
		if (name) untrack(() => {
			if (!auditors[0]) auditors[0] = name;
		});
	});

	async function addAuditor() {
		auditors.push('');
		await tick();
		document.getElementById(`auditor-${auditors.length - 1}`)?.focus();
	}
	let date = $state(mytToday());
	let area = $state('');
	let answers = $state({});
	let photos = $state({});
	let formRemarks = $state('');
	let saving = $state(false);

	const SECTIONS_PER_PAGE = 1;
	let sectionPage = $state(1);
	let top = $state();

	const isAdmin = $derived(canSee('she-audit-results', $sheProfile));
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

	const selected = $derived($selectedSite === ALL_SITES ? null : ($projectOptions.find((p) => p.name === $selectedSite) ?? null));
	const period = $derived(String(date || '').slice(0, 7));
	const inMonth = (r) => selected && r.site === selected.name && String(r.date || '').slice(0, 7) === period && String(r.date || '') <= date;
	const linked = $derived.by(() => {
		const training = ($records.trn ?? []).filter(inMonth);
		const tbm = ($records.tbm ?? []).filter(inMonth);
		const isInduction = (r) => /^(safety induction|induction)$/i.test(String(r.topic || ''));
		const induction = training.filter(isInduction);
		const other = training.filter((r) => !isInduction(r));
		const sss = findSssCertification($certifications, personOf(selected, 'site_safety_supervisor').name, $sheProfile);
		return {
			cidbNotification: selected?.cidbNotification || '',
			oshcName: personOf(selected, 'project_engineer').name || '',
			oshcRegistration: selected?.oshcRegistration || '',
			jkkp12: selected?.jkkp12 || '',
			sssRegistration: sss?.registration || '',
			sssValidity: sss?.certExpiry ? `${formatDMY(sss.certExpiry)} (${validity(sss.certExpiry, $clock).label})` : '',
			inductionSessions: induction.length,
			inductionAttendance: induction.reduce((n, r) => n + (Number(r.attendees) || 0), 0),
			trainingSessions: other.length,
			electricalSessions: other.filter((r) => /^electrical$/i.test(String(r.topic || ''))).length,
			tbmSessions: tbm.length
		};
	});
	const LINKED_LABELS = [
		['cidbNotification', 'CIDB Notification Number'],
		['oshcName', 'OSH-C Name'],
		['oshcRegistration', 'OSH-C Registration Number'],
		['jkkp12', 'JKKP 12 Number'],
		['sssRegistration', 'SSS Registration Number'],
		['sssValidity', 'SSS Validity'],
		['inductionSessions', 'Safety Induction Sessions'],
		['electricalSessions', 'Electrical Training'],
		['tbmSessions', 'Toolbox Meetings']
	];
	function supportFor(q) {
		if (!q.section.startsWith('A —') || !selected) return '';
		const L = linked;
		return (
			{
				1: L.cidbNotification,
				4: [L.oshcName, L.oshcRegistration].filter(Boolean).join(' / '),
				5: L.jkkp12,
				8: `${L.inductionAttendance} attendance entries (${L.inductionSessions} sessions)`,
				9: `${L.trainingSessions} training sessions`,
				10: `${L.tbmSessions} TBM sessions`
			}[q.number] || ''
		);
	}

	const actionable = (i) => ['No', 'Partial'].includes(answers[i]?.status);

	function update(i, key, value) {
		const next = { ...(answers[i] ?? {}), [key]: value };
		if (key === 'status' && ['Yes', 'N/A'].includes(value)) Object.assign(next, { action: '', pic: '', target: '' });
		answers = { ...answers, [i]: next };
	}

	function needsAction(i) {
		return actionable(i) && (!answers[i]?.action?.trim() || !answers[i]?.pic?.trim() || !answers[i]?.target);
	}

	let attempted = $state(false);
	const itemErrors = $derived.by(() => {
		if (!attempted) return {};
		const out = {};
		SHE_AUDIT_ITEMS.forEach((_, i) => {
			if (!answers[i]?.status) out[i] = { status: 'Select the compliance status for this item.' };
			else if (needsAction(i)) out[i] = { action: 'Enter the action item, PIC and target date for every Partial or No result.' };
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

	const draftKey = $derived(canSubmit && selected && $sheProfile ? `${$sheProfile.id}|${selected.name}` : '');
	let openKey = '';
	let savedAt = $state('');
	let restored = $state(false);
	let savingDraft = $state(false);
	let draftFailed = $state(false);

	let autoTimer = null;
	const hasEntries = () => Object.values(answers).some((a) => Object.values(a ?? {}).some(Boolean)) || Object.values(photos).some((p) => p?.length) || Boolean(formRemarks.trim());

	function draftValues() {
		return $state.snapshot({ business, auditors, date, area, answers, sectionPage, formRemarks });
	}

	async function storeDraft(key) {
		clearTimeout(autoTimer);
		autoTimer = null;
		savedAt = await saveAuditDraft(key, { ...draftValues(), photos });
		draftFailed = false;
	}

	function clearEntries() {
		clearTimeout(autoTimer);
		autoTimer = null;
		answers = {};
		photos = {};
		formRemarks = '';
		attempted = false;
		savedAt = '';
		restored = false;
	}

	async function openDraft(key) {
		if (openKey && hasEntries()) {
			const from = openKey;
			const values = { ...draftValues(), photos };
			await saveAuditDraft(from, values).catch(() => toast.error('The draft for the previous project could not be saved.'));
		}
		const switching = Boolean(openKey);
		openKey = key;
		if (switching) clearEntries();
		const draft = await loadAuditDraft(key).catch(() => null);
		if (!draft || openKey !== key) return;
		business = draft.business || business;
		auditors = draft.auditors?.length ? draft.auditors : auditors;
		date = draft.date || date;
		area = draft.area ?? area;
		answers = { ...draft.answers, ...answers };
		photos = { ...draft.photos, ...photos };
		formRemarks = draft.formRemarks || formRemarks;
		sectionPage = draft.sectionPage || 1;
		savedAt = draft.savedAt;
		restored = true;
	}

	$effect(() => {
		const key = draftKey;
		if (key && key !== openKey) untrack(() => openDraft(key));
	});

	async function saveDraft() {
		if (savingDraft) return;
		try {
			requireSite($selectedSite);
			if (!draftKey) throw new Error('Select an assigned project in the page banner before saving a draft.');
			savingDraft = true;
			await storeDraft(draftKey);
			toast.success('Draft saved on this device.');
		} catch (error) {
			toast.error(error?.message ?? 'The draft could not be saved.');
		} finally {
			savingDraft = false;
		}
	}

	let lastSection = 1;
	$effect(() => {
		const section = sectionPage;
		if (section === lastSection) return;
		lastSection = section;
		untrack(() => {
			if (openKey && openKey === draftKey && hasEntries() && !saving) storeDraft(openKey).catch(() => {});
		});
	});

	const autoStore = () => storeDraft(openKey).catch(() => (draftFailed = true));
	let lastMark = '';
	$effect(() => {
		const mark = JSON.stringify([draftValues(), Object.entries(photos).map(([i, list]) => [i, list?.map((p) => p.url)])]);
		untrack(() => {
			if (mark === lastMark) return;
			lastMark = mark;
			clearTimeout(autoTimer);
			autoTimer = null;
			if (!openKey || openKey !== draftKey || saving || !hasEntries()) return;
			autoTimer = setTimeout(autoStore, 1200);
		});
	});

	function flushDraft() {
		if (autoTimer && openKey && hasEntries()) autoStore();
	}

	onDestroy(flushDraft);

	async function discardDraft() {
		if (!confirm('Discard this draft? All answers and attachments entered for this audit are removed.')) return;
		await deleteAuditDraft(openKey).catch(() => {});
		clearEntries();
		sectionPage = 1;
		toast.success('Draft discarded.');
	}

	async function submit(event) {
		event.preventDefault();
		if (saving) return;
		try {
			requireSite($selectedSite);
			if (!selected) throw new Error('Select an assigned project in the page banner before submitting.');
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
				linkedSupport: supportFor(q),
				action: actionable(i) ? (answers[i].action ?? '') : '',
				pic: actionable(i) ? (answers[i].pic ?? '') : '',
				target: actionable(i) ? (answers[i].target ?? '') : '',
				evidence: evidence[i]
			}));
			await createRecord('sheaudit', {
				date,
				business,
				project: selected.name,
				auditor: [...new Set(auditors.map((a) => a.trim()).filter(Boolean))].join(', '),
				items,
				summary: { ...summary },
				linked: { ...linked, projectCode: selected.code },
				site: $selectedSite,
				area,
				formRemarks
			});
			toast.success(isAdmin ? `SHE Audit submitted. Final score: ${scoreText}` : 'SHE Audit submitted successfully.');
			clearEntries();
			auditors = [auditors[0]];
			deleteAuditDraft(openKey).catch(() => {});
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			saving = false;
		}
	}
</script>

<svelte:window onpagehide={flushDraft} />

<div class="hse-page">
	{#if canSee('she-audit-dashboard', $sheProfile)}
		<SheAuditDashboard />
	{/if}

	{#if !canSubmit}
		<p class="hse-notice warn">Your SHE role is Viewer, so you can read records but not submit them.</p>
	{/if}

	{#if restored}
		<div class="hse-notice draft-note">
			<span><b>Draft Restored</b> · saved {formatDMYTime(savedAt)} on this device.</span>
			<button type="button" class="hse-btn ghost sm" onclick={discardDraft}><Trash2 size={14} /> Discard Draft</button>
		</div>
	{/if}

	<form class="hse-form" onsubmit={submit} use:validation>
		<section class="hse-card accent details" bind:this={top}>
			<h2 class="hse-card-title"><ShieldCheck size={18} /> Audit Details</h2>
			<SubmitTarget bind:area />
			<div class="hse-fields" style="margin-top:12px">
				<label class="hse-field"><span>Business Unit</span><input bind:value={business} /></label>
				<div class="hse-field">
					<span class="req">Project Audited</span>
					<div class="readonly" data-no-translate>{selected ? [selected.code, selected.name].filter(Boolean).join(' — ') : 'Select an assigned project in the page banner'}</div>
				</div>
				<div class="auditors">
					{#each auditors as _, i (i)}
						<div class="auditor-row">
							<label class="hse-field">
								<span class="req">{i ? `Audited By (${i + 1})` : 'Audited By'}</span>
								<input id="auditor-{i}" bind:value={auditors[i]} required data-label="Audited By" />
							</label>
							{#if i === 0}
								<button type="button" class="hse-btn ghost" onclick={addAuditor}><Plus size={15} /> Add</button>
							{:else}
								<button type="button" class="hse-btn red" onclick={() => auditors.splice(i, 1)} aria-label="Delete auditor {i + 1}"><Trash2 size={15} /> Delete</button>
							{/if}
						</div>
					{/each}
				</div>
				<label class="hse-field"><span class="req">Audit Date</span><DateInput bind:value={date} required /></label>
			</div>
			<div class="linked">
				{#each LINKED_LABELS as [k, label] (k)}
					<div><small>{label}</small><b data-no-translate>{selected ? (linked[k] === '' ? 'Not recorded' : linked[k]) : '—'}</b></div>
				{/each}
			</div>
			<p class="hse-hint">Linked records for the selected project, from the start of the audit month through the audit date. Counts do not establish compliance.</p>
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
					{errorCount} audit item{errorCount === 1 ? '' : 's'} still need{errorCount === 1 ? 's' : ''} attention. Complete the compliance status for every item, and the action item, PIC and target date for each Partial or No result.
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
				{#if supportFor(q)}<p class="linked-note">Linked supporting information: <b data-no-translate>{supportFor(q)}</b></p>{/if}
				<div class="hse-fields">
					<label class="hse-field"><span>Details of Supporting Information</span><input value={a.support ?? ''} oninput={(e) => update(i, 'support', e.currentTarget.value)} /></label>
					{#if actionable(i)}
						<label class="hse-field" class:invalid={itemErrors[i]?.action && !a.action?.trim()}>
							<span class="req">Action Item</span>
							<input value={a.action ?? ''} oninput={(e) => update(i, 'action', e.currentTarget.value)} />
						</label>
						<label class="hse-field" class:invalid={itemErrors[i]?.action && !a.pic?.trim()}>
							<span class="req">PIC</span>
							<input value={a.pic ?? ''} oninput={(e) => update(i, 'pic', e.currentTarget.value)} />
						</label>
						<label class="hse-field" class:invalid={itemErrors[i]?.action && !a.target}>
							<span class="req">Target Date</span>
							<DateInput bind:value={() => a.target ?? '', (v) => update(i, 'target', v)} />
						</label>
					{/if}
				</div>
				{#if itemErrors[i]?.action}<span class="field-error" role="alert">{itemErrors[i].action}</span>{/if}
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

		<section class="hse-card">
			<RemarksField bind:value={formRemarks} id="audit-remarks" draft={{ savedAt, failed: draftFailed }} />
		</section>

		<div class="submit-bar">
			<span class="hse-hint">
				{answered}/{SHE_AUDIT_ITEMS.length} items answered{#if savedAt}{' '}· Draft saved {formatDMYTime(savedAt)}{/if}
			</span>
			<button type="button" class="hse-btn ghost lg" onclick={saveDraft} disabled={savingDraft || saving || !canSubmit}>
				<Save size={17} /> {savingDraft ? 'Saving…' : 'Save as Draft'}
			</button>
			<button class="hse-btn navy lg" disabled={saving || !canSubmit}>
				<Send size={17} /> {saving ? 'Submitting…' : 'Submit SHE Audit'}
			</button>
		</div>
	</form>

	{#if isAdmin}
		<RecordsTable
			title="Recent Records"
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
				{ key: 'formRemarks', label: 'Remarks', clip: true },
				{ key: 'summary', label: 'Summary', format: (r) => Object.entries(r.summary ?? {}).map(([k, v]) => `${k}: ${v}`).join(' · ') },
				{ key: 'score', label: 'Score', format: (r) => (r.score == null ? (r.summary ? 'N/A' : 'Not recorded') : `${Number(r.score).toFixed(2)}%`) }
			]}
		/>
	{/if}
</div>

<style>
	.readonly {
		padding: 10px 12px;
		border: 1px solid var(--line-soft);
		border-radius: 10px;
		background: var(--surface-alt);
		color: var(--heading);
		font-weight: 700;
	}

	.auditors {
		display: flex;
		flex-direction: column;
		gap: 10px;
		min-width: 0;
	}

	.auditor-row {
		display: flex;
		align-items: flex-start;
		gap: 8px;
	}

	.auditor-row .hse-field {
		flex: 1;
	}

	.auditor-row .hse-btn {
		flex-shrink: 0;
		min-width: 96px;
		margin-top: 22px;
	}

	.draft-note {
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
	}

	.linked {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
		gap: 8px;
		margin-top: 12px;
	}

	.linked div {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 10px 12px;
		border: 1px solid var(--line-soft);
		border-radius: 10px;
		background: var(--surface-alt);
	}

	.linked small {
		color: var(--muted);
		font-size: 12px;
	}

	.linked b {
		color: var(--heading);
		overflow-wrap: anywhere;
	}

	.linked-note {
		margin: 8px 0 0;
		padding: 8px 10px;
		border-radius: 8px;
		background: var(--surface-alt);
		color: var(--ink);
		font-size: 13px;
	}

	@media (max-width: 480px) {
		.linked {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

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