<script>
	import { onMount } from 'svelte';
	import Ear from '@lucide/svelte/icons/ear';
	import Send from '@lucide/svelte/icons/send';
	import Eye from '@lucide/svelte/icons/eye';
	import Search from '@lucide/svelte/icons/search';
	import { requireUser } from '$lib/auth-guard';
	import Modal from '$lib/components/Modal.svelte';
	import DateInput from '$lib/components/she/DateInput.svelte';
	import RemarksField from '$lib/components/she/RemarksField.svelte';
	import DraftNote from '$lib/components/she/DraftNote.svelte';
	import { createDraft } from '$lib/she/form-draft.svelte.js';
	import SignaturePad from '$lib/components/she/SignaturePad.svelte';
	import Need from '$lib/components/she/Need.svelte';
	import TableFilter from '$lib/components/she/TableFilter.svelte';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';
	import { sheProfile, selectedSite, projectOptions, projectList, ALL_SITES } from '$lib/she/context';
	import { loadProjects } from '$lib/she/projects';
	import { mytToday } from '$lib/she/deadlines';
	import { formatDMY, formatDMYTime } from '$lib/she/dates';
	import {
		NOISE_QUESTIONS,
		ANSWERS,
		COVERAGE_STATES,
		REQUIREMENTS,
		screeningResult,
		requirement,
		noiseRows,
		noiseState,
		noiseError,
		loadNoise,
		submitNoise,
		verifyNoise,
		coverage
	} from '$lib/she/noise';
	import { matchesSearch, inDateRange } from '$lib/she/table-filter';
	import { toast } from '$lib/stores/toast';
	import { validation, flagInvalid } from '$lib/validation';

	onMount(async () => {
		if (!(await requireUser())) return;
		loadProjects();
		loadNoise();
	});

	const profile = $derived($sheProfile);
	const manager = $derived(Boolean(profile?.isManager));
	const project = $derived($selectedSite === ALL_SITES ? null : ($projectOptions.find((p) => p.name === $selectedSite) ?? null));
	const canCreate = $derived(Boolean(project) && !manager && profile?.canSubmit === true);

	const fresh = () => ({
		company: 'Boilermech Sdn Bhd',
		dosh: '',
		activity: '',
		location: '',
		date: mytToday(),
		answers: Array(NOISE_QUESTIONS.length).fill(''),
		formRemarks: ''
	});
	let form = $state(fresh());
	let signature = $state('');
	let saving = $state(false);
	function reset() {
		form = fresh();
		signature = '';
	}

	const draft = createDraft('noise', {
		enabled: () => canCreate,
		read: () => ({ form }),
		restore: (v) => (form = { ...fresh(), ...v.form }),
		reset
	});
	const track = draft.track;

	const answered = $derived(form.answers.filter(Boolean).length);

	async function submit(event) {
		event.preventDefault();
		if (saving || !project) return;
		const missing = form.answers.findIndex((a) => !a);
		if (missing >= 0) return flagInvalid(`#nra-q-${missing}`, `Answer question ${missing + 1}.`);
		if (!signature) return flagInvalid('#nra-sign', 'SSS signature is required. Sign inside the box.');
		saving = true;
		try {
			await submitNoise({ ...$state.snapshot(form), code: project.code, site: project.name, signature });
			toast.success('Questionnaire submitted successfully.');
			reset();
			draft.clear();
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			saving = false;
		}
	}

	const visible = $derived(
		$noiseRows.filter((r) => (manager || r.createdBy === profile?.id) && ($selectedSite === ALL_SITES || r.site === $selectedSite))
	);
	let query = $state('');
	let from = $state('');
	let to = $state('');
	const listed = $derived(
		visible.filter(
			(r) =>
				inDateRange(r.date, from, to) &&
				matchesSearch([r.code, r.site, r.date, r.company, r.activity, r.location, r.supervisor, r.status, requirement(r.answers)], query)
		)
	);
	let page = $state(1);
	let openId = $state(null);
	const current = $derived($noiseRows.find((r) => r.id === openId) ?? null);
	let verifySig = $state('');

	async function verify() {
		if (!current || !verifySig) return;
		try {
			await verifyNoise(current, verifySig);
			toast.success('Questionnaire verified successfully.');
			openId = null;
			verifySig = '';
		} catch (error) {
			toast.error(error?.message ?? String(error));
		}
	}

	const cov = $derived(manager ? coverage($projectList, $noiseRows) : []);
	const COLORS = { Verified: '#16806c', 'Pending Verification': '#b7791f', 'Not Conducted': '#b54747' };
	const REQ_COLORS = { 'Required (Additional)': '#b54747', 'No Action Required': '#16806c', 'Further Review Required': '#b7791f', 'Not Determined': '#64748b' };
	let reqFilter = $state('All');
	let stateFilter = $state('All');
	let covSearch = $state('');
	let covPage = $state(1);
	const covRows = $derived(
		cov.filter(
			(p) =>
				(reqFilter === 'All' || p.requirement === reqFilter) &&
				(stateFilter === 'All' || p.state === stateFilter) &&
				`${p.code} ${p.site}`.toLowerCase().includes(covSearch.trim().toLowerCase())
		)
	);
	const pct = (n) => (cov.length ? Math.round((n * 100) / cov.length) : 0);
</script>

<div class="hse-page nra">
	{#if $noiseError}<p class="hse-notice danger">{$noiseError}</p>{/if}

	{#if manager}
		<section class="hse-card">
			<h2 class="hse-card-title"><Ear size={18} /> NRA Site Compliance Dashboard</h2>
			<p class="hse-hint">All registered projects · lifetime questionnaire coverage</p>
			<div class="hse-kpis kpis">
				<div class="hse-kpi left"><span>Total Projects</span><b>{cov.length}</b></div>
				{#each COVERAGE_STATES as st, i (st)}
					<div class="hse-kpi left" style="--i:{i + 1}; border-top-color:{COLORS[st]}"><span>{st}</span><b style="color:{COLORS[st]}">{cov.filter((p) => p.state === st).length}</b></div>
				{/each}
			</div>
			<div class="bars">
				<div class="bars-card">
					<h4>Questionnaire Coverage by Status</h4>
					{#each COVERAGE_STATES as st (st)}
						{@const n = cov.filter((p) => p.state === st).length}
						<div class="bar-row">
							<div class="bar-label"><span>{st}</span><b>{n} / {cov.length} ({pct(n)}%)</b></div>
							<div class="bar-track"><span style="width:{pct(n)}%; background:{COLORS[st]}"></span></div>
						</div>
					{/each}
				</div>
				<div class="bars-card">
					<h4>NRA Requirement</h4>
					{#each REQUIREMENTS as st (st)}
						{@const n = cov.filter((p) => p.requirement === st).length}
						<div class="bar-row">
							<div class="bar-label"><span>{st}</span><b>{n}</b></div>
							<div class="bar-track"><span style="width:{pct(n)}%; background:{REQ_COLORS[st]}"></span></div>
						</div>
					{/each}
				</div>
			</div>
			<div class="cov-filters">
				<label class="hse-field"><span>Assessment Requirement</span>
					<select bind:value={reqFilter} onchange={() => (covPage = 1)}><option>All</option>{#each REQUIREMENTS as st (st)}<option>{st}</option>{/each}</select>
				</label>
				<label class="hse-field"><span>Search Project</span>
					<span class="icon-input"><Search size={15} /><input placeholder="Project name or ID" bind:value={covSearch} oninput={() => (covPage = 1)} /></span>
				</label>
				<label class="hse-field"><span>Filter Status</span>
					<select bind:value={stateFilter} onchange={() => (covPage = 1)}><option>All</option>{#each COVERAGE_STATES as st (st)}<option>{st}</option>{/each}</select>
				</label>
			</div>
			<div class="cov-list">
				{#each pageSlice(covRows, covPage, 15) as p (p.code)}
					<div class="cov-row">
						<div><strong data-no-translate>{p.site}</strong><small data-no-translate>{p.code}</small></div>
						<div><small class="lbl">Status</small><b style="color:{COLORS[p.state]}">{p.state}</b></div>
						<div>
							<small class="lbl">NRA Requirement</small><b style="color:{REQ_COLORS[p.requirement]}">{p.requirement}</b>
							{#if p.requirement === 'Required (Additional)'}<small>Appoint registered Noise Risk Assessor</small>{/if}
						</div>
						<div><small class="lbl">Latest Assessment</small>{formatDMY(p.latest) || '—'}</div>
						<div><small class="lbl">Awaiting Verification</small>{p.pending}</div>
					</div>
				{:else}
					<p class="hse-empty">No projects match.</p>
				{/each}
			</div>
			<Pagination bind:page={covPage} totalItems={covRows.length} pageSize={15} itemLabel="projects" />
			<p class="hse-hint">
				A project is Verified if at least one questionnaire has been verified. Any historical Yes stays flagged for management follow-up; an all-No screening is not a permanent exemption. No record does not establish that an assessment never happened outside this system.
			</p>
		</section>
	{/if}

	<DraftNote {draft} signed />
	<form class="hse-card accent hse-form" onsubmit={submit} use:validation use:track>
		<h2 class="hse-card-title"><Ear size={18} /> Noise Risk Assessment — Identification of Excessive Noise</h2>
		<p class="hse-hint">Based on DOSH Appendix 1. N/A and the internal signature workflow are company additions.</p>
		{#if !canCreate}
			<p class="hse-notice">
				{manager
					? 'Questionnaires are completed and signed by the assigned SSS.'
					: profile?.canSubmit === false
						? 'Your SHE role is Viewer, so you can read records but not submit them.'
						: 'Select an assigned project in the page banner to create a questionnaire.'}
			</p>
		{:else}
			<div class="hse-fields">
				<label class="hse-field"><span class="req">Organisation / Company</span><input bind:value={form.company} required /></label>
				<label class="hse-field"><span>DOSH Registration Number</span><input bind:value={form.dosh} /></label>
				<label class="hse-field"><span class="req">Nature of Activities / Business</span><input bind:value={form.activity} required /></label>
				<label class="hse-field"><span class="req">Work Area / Location / Plant / Process</span><input bind:value={form.location} required /></label>
				<label class="hse-field"><span class="req">Assessment Date</span><DateInput bind:value={form.date} required max={mytToday()} /></label>
				<div class="hse-field"><span>Project</span><div class="readonly" data-no-translate>{project.code} — {project.name}</div></div>
			</div>

			<div class="questions">
				{#each NOISE_QUESTIONS as q, i (i)}
					<div class="question" id="nra-q-{i}" class:done={form.answers[i]}>
						<p><b>{i + 1}.</b> {q}</p>
						<div class="hse-choice" role="group" aria-label="Question {i + 1}">
							{#each ANSWERS as a (a)}
								<button
									type="button"
									class:on={form.answers[i] === a}
									class:no={a === 'Yes'}
									class:partial={a === 'N/A'}
									aria-pressed={form.answers[i] === a}
									onclick={() => (form.answers[i] = a)}>{a}</button
								>
							{/each}
						</div>
					</div>
				{/each}
			</div>
			<p class="result" class:flag={form.answers.includes('Yes')}>
				{answered === NOISE_QUESTIONS.length ? screeningResult(form.answers) : `Answered ${answered} of ${NOISE_QUESTIONS.length}`}
			</p>

			<section class="hse-panel">
				<h4>Assessed and Signed by Site Safety Supervisor (SSS)</h4>
				<div class="sign">
					<p>SSS name: <b data-no-translate>{profile?.name}</b></p>
					<div id="nra-sign"><SignaturePad bind:value={signature} label="SSS Signature — Mandatory" required /></div>
				</div>
			</section>
			<Need ok={answered === NOISE_QUESTIONS.length} label="Questionnaire" message="Answer all {NOISE_QUESTIONS.length} questions." />
			<RemarksField bind:value={form.formRemarks} id="nra-remarks" {draft} />
			<button class="hse-btn navy lg block" disabled={saving}><Send size={17} /> {saving ? 'Submitting…' : 'Submit Questionnaire'}</button>
		{/if}
	</form>

	{#if manager || visible.length}
		<section class="hse-card">
			<div class="hse-table-head">
				<h3 class="hse-card-title">{manager ? 'Questionnaire Register' : 'My Questionnaires'}</h3>
				<TableFilter bind:query bind:from bind:to placeholder="Search questionnaires" dateLabel="Assessment Date" onchange={() => (page = 1)} />
			</div>
			<div class="rows">
				{#each pageSlice(listed, page, 15) as r (r.id)}
					<div class="hse-list-row">
						<div>
							<strong data-no-translate>{r.site}</strong> · {formatDMY(r.date)}
							<p><span class="hse-tag {r.status === 'Verified' ? 'ok' : 'warn'}">{r.status}</span> · {requirement(r.answers)}</p>
						</div>
						<button type="button" class="hse-btn navy sm" onclick={() => { openId = r.id; verifySig = ''; }}><Eye size={14} /> Open</button>
					</div>
				{:else}
					<p class="hse-empty">{$noiseState === 'loading' ? 'Loading…' : visible.length ? 'No records match the search or dates.' : 'No questionnaires yet.'}</p>
				{/each}
			</div>
			<Pagination bind:page totalItems={listed.length} pageSize={15} />
		</section>
	{/if}
</div>

<Modal open={Boolean(current)} title={current ? `${current.site} — ${formatDMY(current.date)}` : ''} size="lg" onclose={() => (openId = null)}>
	{#if current}
		<div class="detail">
			<div class="hse-detail">
				<div><div class="k">Project</div><div class="v" data-no-translate>{current.code} — {current.site}</div></div>
				<div><div class="k">Organisation</div><div class="v" data-no-translate>{current.company}</div></div>
				<div><div class="k">DOSH Registration</div><div class="v" data-no-translate>{current.dosh || '—'}</div></div>
				<div><div class="k">Activity</div><div class="v" data-no-translate>{current.activity}</div></div>
				<div><div class="k">Location</div><div class="v" data-no-translate>{current.location}</div></div>
				{#if current.formRemarks}<div><div class="k">Remarks</div><div class="v" data-no-translate>{current.formRemarks}</div></div>{/if}
				<div><div class="k">Result</div><div class="v">{screeningResult(current.answers)}</div></div>
				<div><div class="k">NRA Requirement</div><div class="v">{requirement(current.answers)}</div></div>
				<div><div class="k">{current.signerRole === 'SSS' ? 'SSS' : 'Site Supervisor'}</div><div class="v" data-no-translate>{current.supervisor}</div></div>
				<div><div class="k">Submitted</div><div class="v">{formatDMYTime(current.submittedAt)}</div></div>
			</div>
			<ol class="answers">
				{#each NOISE_QUESTIONS as q, i (i)}<li>{q} — <b>{current.answers[i] || '—'}</b></li>{/each}
			</ol>
			{#if current.signature}<img class="sig" src={current.signature} alt="Signature" />{/if}
			{#if current.status !== 'Verified' && !manager && profile?.canSubmit}
				<section class="hse-panel">
					<h4>SSS Verification — <span data-no-translate>{profile?.name}</span></h4>
					<div class="sign"><SignaturePad bind:value={verifySig} label="SSS Signature" /></div>
				</section>
			{:else if current.status === 'Verified' && current.signerRole !== 'SSS'}
				<p>Verified by <span data-no-translate>{current.verifier}</span> · {formatDMYTime(current.verifiedAt)}</p>
				{#if current.verifySignature}<img class="sig" src={current.verifySignature} alt="Verifier signature" />{/if}
			{/if}
		</div>
	{/if}
	{#snippet footer()}
		<button type="button" class="hse-btn ghost" onclick={() => (openId = null)}>Close Record</button>
		{#if current && current.status !== 'Verified' && !manager && profile?.canSubmit}
			<button type="button" class="hse-btn green" disabled={!verifySig} onclick={verify}>Verify Questionnaire</button>
		{/if}
	{/snippet}
</Modal>

<style>
	.nra {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}

	.kpis {
		grid-template-columns: repeat(4, minmax(0, 1fr));
		margin-top: 10px;
	}

	.bars {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 12px;
		margin-top: 14px;
	}

	.bars-card {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 14px;
		border: 1px solid var(--line-soft);
		border-radius: 12px;
	}

	.bars-card h4 {
		margin: 0;
		color: var(--heading);
	}

	.bar-label {
		display: flex;
		justify-content: space-between;
		gap: 8px;
		margin-bottom: 4px;
		font-size: 13px;
	}

	.bar-track {
		height: 10px;
		overflow: hidden;
		border-radius: 8px;
		background: var(--line-soft);
	}

	.bar-track span {
		display: block;
		height: 100%;
		border-radius: 8px;
	}

	.cov-filters {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 10px;
		margin: 14px 0 10px;
	}

	.icon-input {
		position: relative;
		display: flex;
		align-items: center;
	}

	.icon-input :global(svg) {
		position: absolute;
		left: 10px;
		color: var(--muted);
	}

	.icon-input input {
		width: 100%;
		padding-left: 34px !important;
	}

	.cov-list,
	.rows {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.cov-row {
		display: grid;
		grid-template-columns: minmax(0, 1.6fr) repeat(4, minmax(0, 1fr));
		gap: 10px;
		padding: 12px 14px;
		border: 1px solid var(--line-soft);
		border-radius: 12px;
		font-size: 14px;
	}

	.cov-row > div {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.cov-row small {
		color: var(--muted);
		font-size: 12px;
	}

	.cov-row .lbl {
		font-weight: 700;
		text-transform: uppercase;
		font-size: 10.5px;
		letter-spacing: 0.04em;
	}

	.readonly {
		padding: 10px 12px;
		border: 1px solid var(--line-soft);
		border-radius: 10px;
		background: var(--surface-alt);
		color: var(--heading);
		font-weight: 700;
	}

	.questions {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin-top: 14px;
	}

	.question {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 12px 14px;
		border: 1px solid var(--line-soft);
		border-left: 4px solid var(--line);
		border-radius: 12px;
		background: var(--surface);
	}

	.question.done {
		border-left-color: #146b70;
	}

	.question p {
		flex: 1;
		min-width: 220px;
		margin: 0;
		color: var(--ink);
		line-height: 1.45;
	}

	.question .hse-choice button {
		min-width: 64px;
		min-height: 42px;
	}

	.result {
		margin: 12px 0;
		padding: 12px;
		border-radius: 10px;
		background: var(--surface-alt);
		color: var(--ink);
	}

	.result.flag {
		background: var(--warn-bg);
		font-weight: 700;
	}

	.sign {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 12px;
	}

	.sign p {
		margin: 0;
	}

	.detail {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.answers {
		margin: 0;
		padding-left: 20px;
		color: var(--ink);
		font-size: 13.5px;
		line-height: 1.6;
	}

	.sig {
		max-width: min(300px, 100%);
		border: 1px solid var(--line);
		border-radius: 8px;
		background: #ffffff;
	}

	@media (max-width: 900px) {
		.cov-row {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.cov-row > div:first-child {
			grid-column: 1 / -1;
		}
	}

	@media (max-width: 640px) {
		.kpis {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.bars,
		.cov-filters {
			grid-template-columns: minmax(0, 1fr);
		}

		.question .hse-choice {
			display: grid;
			grid-template-columns: repeat(3, minmax(0, 1fr));
			width: 100%;
		}
	}
</style>