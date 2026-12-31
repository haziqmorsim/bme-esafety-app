<script>
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import Users from '@lucide/svelte/icons/users';
	import Timer from '@lucide/svelte/icons/timer';
	import Send from '@lucide/svelte/icons/send';
	import Copy from '@lucide/svelte/icons/copy';
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import Pencil from '@lucide/svelte/icons/pencil';
	import { requireUser } from '$lib/auth-guard';
	import Need from '$lib/components/she/Need.svelte';
	import FieldGrid from '$lib/components/she/FieldGrid.svelte';
	import SubmitTarget from '$lib/components/she/SubmitTarget.svelte';
	import PhotoCapture from '$lib/components/she/PhotoCapture.svelte';
	import PhotoPicker from '$lib/components/she/PhotoPicker.svelte';
	import RemarksField from '$lib/components/she/RemarksField.svelte';
	import DraftNote from '$lib/components/she/DraftNote.svelte';
	import { createDraft } from '$lib/she/form-draft.svelte.js';
	import DateInput from '$lib/components/she/DateInput.svelte';
	import ChartBox from '$lib/components/she/ChartBox.svelte';
	import RecordsTable from '$lib/components/she/RecordsTable.svelte';
	import { countUp } from '$lib/actions/countUp';
	import {
		visibleRecords,
		loadModules,
		loadState,
		loadErrors,
		filterBySite,
		createRecord,
		updateRecord,
		uploadFiles,
		requireSite,
		manhoursOf,
		remarksPatch
	} from '$lib/she/data';
	import { MH_ROLES, TBM_TOPICS } from '$lib/she/constants';
	import { selectedSite, selectedArea, sheProfile } from '$lib/she/context';
	import { canSee } from '$lib/she/access';
	import { CHARTS, manhourStats } from '$lib/she/metrics';
	import { mytToday } from '$lib/she/deadlines';
	import { formatDMY } from '$lib/she/dates';
	import { appSettings } from '$lib/settings';
	import { toast } from '$lib/stores/toast';
	import { validation, flagInvalid } from '$lib/validation';

	const tab = $derived($page.url.searchParams.get('tab') === 'mh' ? 'mh' : 'tbm');

	onMount(async () => {
		if (!(await requireUser())) return;
		loadModules(['tbm', 'mh', 'inc']);
	});

	function setTab(next) {
		goto(next === 'mh' ? '?tab=mh' : '?', { replaceState: true, noScroll: true, keepFocus: true });
	}

	const isAdmin = $derived(canSee('form-charts', $sheProfile));
	const D = $derived({
		tbm: filterBySite($visibleRecords.tbm, $selectedSite, $selectedArea),
		mh: filterBySite($visibleRecords.mh, $selectedSite, $selectedArea),
		inc: filterBySite($visibleRecords.inc, $selectedSite, $selectedArea)
	});
	const canSubmit = $derived($sheProfile?.canSubmit !== false);

	const TBM_FIELDS = [
		{ k: 'date', l: 'Date', t: 'date' },
		{ k: 'time', l: 'Time', t: 'time' },
		{ k: 'supervisor', l: 'Conducted By' }
	];
	const blankTbm = () => ({ date: mytToday(), time: '08:00', topics: [], otherTopic: '', supervisor: '', formRemarks: '' });
	let tbm = $state(blankTbm());
	let tbmArea = $state('');
	let tbmForms = $state([]);
	let sessionPhotos = $state([]);
	let ptwFiles = $state([]);
	let files = $state([]);
	let savingTbm = $state(false);

	function resetTbm() {
		tbm = blankTbm();
		tbmForms = [];
		sessionPhotos = [];
		ptwFiles = [];
		files = [];
	}

	const tbmDraft = createDraft('tbm', {
		read: () => ({ tbm, area: tbmArea, tbmForms, sessionPhotos, ptwFiles, files }),
		restore: (v) => {
			tbm = { ...blankTbm(), ...v.tbm };
			tbmArea = v.area ?? '';
			tbmForms = v.tbmForms ?? [];
			sessionPhotos = v.sessionPhotos ?? [];
			ptwFiles = v.ptwFiles ?? [];
			files = v.files ?? [];
		},
		reset: resetTbm
	});
	const trackTbm = tbmDraft.track;

	async function submitTbm(event) {
		event.preventDefault();
		if (savingTbm) return;
		try {
			requireSite($selectedSite);
			savingTbm = true;
			const [photoPaths, ptwFormPaths, tbmFormPaths, sessionPaths] = await Promise.all(
				[files, ptwFiles, tbmForms, sessionPhotos].map((list) => uploadFiles('tbm', list))
			);
			await createRecord('tbm', {
				...tbm,
				topics: TBM_TOPICS.filter((topic) => tbm.topics.includes(topic)),
				otherTopic: tbm.otherTopic.trim(),
				site: $selectedSite,
				area: tbmArea,
				photoPaths,
				ptwFormPaths,
				tbmFormPaths,
				sessionPaths
			});
			toast.success('Toolbox meeting submitted.');
			resetTbm();
			tbmDraft.clear();
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			savingTbm = false;
		}
	}

	const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
	const blankRows = () => MH_ROLES.map((designation) => ({ designation, heads: '', manhours: '', remarks: '' }));

	let mhDate = $state(mytToday());
	let mhRows = $state(blankRows());
	let mhArea = $state('');
	let mhRemarks = $state('');
	let oldRemarks = '';
	let editing = $state(null);
	let savingMh = $state(false);

	const heads = $derived(mhRows.reduce((a, x) => a + n(x.heads), 0));
	const manhours = $derived(mhRows.reduce((a, x) => a + n(x.manhours), 0));
	const stats = $derived(manhourStats(D.mh, D.inc, mytToday().slice(0, 7), $appSettings.hse_safe_manhours_baseline));
	const mine = $derived(D.mh.filter((r) => r.createdBy === $sheProfile?.id));

	function resetMh() {
		mhRows = blankRows();
		mhRemarks = '';
		oldRemarks = '';
		editing = null;
		mhDate = mytToday();
	}

	const mhDraft = createDraft('manhours', {
		enabled: () => !editing,
		read: () => ({ mhDate, mhArea, mhRows, mhRemarks }),
		restore: (v) => {
			mhDate = v.mhDate || mhDate;
			mhArea = v.mhArea ?? '';
			mhRows = v.mhRows?.length ? v.mhRows : mhRows;
			mhRemarks = v.mhRemarks ?? '';
		},
		reset: resetMh
	});
	const trackMh = mhDraft.track;

	function load(r) {
		const saved = (r.breakdown ?? []).map((x) => ({
			designation: x.designation ?? '',
			heads: n(x.heads) || manhoursOf(x) ? String(x.heads ?? '') : '',
			manhours: n(x.heads) || manhoursOf(x) ? String(manhoursOf(x)) : '',
			remarks: x.remarks ?? ''
		}));
		const used = new Set();
		const standard = MH_ROLES.map((designation) => {
			const i = saved.findIndex((x, j) => !used.has(j) && x.designation === designation);
			if (i < 0) return { designation, heads: '', manhours: '', remarks: '' };
			used.add(i);
			return saved[i];
		});
		mhRows = [...standard, ...saved.filter((_, i) => !used.has(i))];
	}

	function copyPrevious() {
		const prev = mine
			.filter((r) => r.date < mhDate && Array.isArray(r.breakdown))
			.sort((a, b) => b.date.localeCompare(a.date))[0];
		if (prev) load(prev);
		else toast.info('No earlier detailed entry for this project.');
	}

	function startEdit(r) {
		editing = r.id;
		mhDate = r.date;
		mhRemarks = r.formRemarks;
		oldRemarks = r.formRemarks;
		if (Array.isArray(r.breakdown)) load(r);
		window.scrollTo({ top: 0, behavior: 'smooth' });
	}

	async function submitMh(event) {
		event.preventDefault();
		if (savingMh) return;
		try {
			if (!editing) requireSite($selectedSite);
			if (!editing && D.mh.some((r) => r.createdBy === $sheProfile?.id && r.date === mhDate && r.site === $selectedSite)) {
				return flagInvalid('#mh-date', 'An entry already exists for this date. Edit the existing entry.');
			}
			if (!mhRows.some((x) => String(x.heads ?? '').trim() !== '' && String(x.manhours ?? '').trim() !== '')) {
				return flagInvalid('#mh-heads', 'Enter the heads and manhours for at least one designation.');
			}
			const unpaired = mhRows.findIndex((x) => n(x.heads) > 0 !== n(x.manhours) > 0);
			if (unpaired >= 0) {
				return n(mhRows[unpaired].heads) > 0
					? flagInvalid(`#mh-hours-${unpaired}`, 'Enter the manhours for this designation.')
					: flagInvalid(unpaired ? `#mh-heads-${unpaired}` : '#mh-heads', 'Enter the heads for this designation.');
			}
			const over = mhRows.findIndex((x) => n(x.manhours) > n(x.heads) * 24);
			if (over >= 0) return flagInvalid(`#mh-hours-${over}`, 'Manhours cannot be more than 24 hours per head.');
			savingMh = true;
			const breakdown = mhRows.map((x) => ({
				designation: String(x.designation).trim(),
				heads: n(x.heads),
				manhours: n(x.manhours),
				remarks: x.remarks || ''
			}));
			if (editing) {
				await updateRecord(
					'mh',
					editing,
					{
						breakdown,
						breakdown_heads: heads,
						breakdown_manhours: manhours,
						...remarksPatch(mhRemarks, oldRemarks),
						updated_at: new Date().toISOString()
					},
					'Corrected manhours'
				);
				toast.success('Manhours correction saved.');
			} else {
				await createRecord('mh', { date: mhDate, breakdown, site: $selectedSite, area: mhArea, formRemarks: mhRemarks });
				toast.success(`Manhours saved: ${manhours.toLocaleString('en-MY')} hours.`);
				mhDraft.clear();
			}
			resetMh();
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			savingMh = false;
		}
	}
</script>

<div class="hse-page">
	<div class="hse-tabs page-tabs" role="tablist">
		<button type="button" role="tab" aria-selected={tab === 'tbm'} class:on={tab === 'tbm'} onclick={() => setTab('tbm')}>
			<Users size={16} /> Toolbox Meeting
		</button>
		<button type="button" role="tab" aria-selected={tab === 'mh'} class:on={tab === 'mh'} onclick={() => setTab('mh')}>
			<Timer size={16} /> Manhours & Manpower
		</button>
	</div>

	{#if !canSubmit}
		<p class="hse-notice warn">Your SHE role is Viewer, so you can read records but not submit them.</p>
	{/if}

	{#if tab === 'tbm'}
		<DraftNote draft={tbmDraft} />
		<form class="hse-card accent hse-form" onsubmit={submitTbm} use:validation use:trackTbm>
			<SubmitTarget bind:area={tbmArea} />
			<FieldGrid fields={TBM_FIELDS} bind:values={tbm} idPrefix="tbm" />
			<fieldset class="topics">
				<legend>Topics<em> *</em></legend>
				<Need ok={tbm.topics.length > 0 || Boolean(tbm.otherTopic.trim())} label="Topics" message="Select at least one topic, or enter the other topic(s)." />
				<div class="topic-grid">
					{#each TBM_TOPICS as topic (topic)}
						<label class="topic"><input type="checkbox" value={topic} bind:group={tbm.topics} /> <span>{topic}</span></label>
					{/each}
				</div>
				<label class="hse-field" for="tbm-other">
					<span>Other Topic(s)</span>
					<input id="tbm-other" bind:value={tbm.otherTopic} />
				</label>
			</fieldset>
			<PhotoCapture bind:value={tbmForms} multiple title="Filled TBM Form" />
			<PhotoCapture bind:value={sessionPhotos} multiple title="Photos of TBM in Session" />
			<PhotoCapture bind:value={ptwFiles} multiple title="Filled PTW Form" />
			<PhotoPicker bind:value={files} required quality="tbm" />
			<RemarksField bind:value={tbm.formRemarks} id="tbm-remarks" draft={tbmDraft} />
			<button class="hse-btn navy lg block" disabled={savingTbm || !canSubmit}>
				<Send size={17} /> {savingTbm ? 'Submitting…' : 'Submit Toolbox Meeting'}
			</button>
		</form>

		{#if isAdmin}
			<h2 class="hse-card-title">Toolbox Meeting Performance</h2>
			<section class="hse-card">
				<ChartBox build={(P) => CHARTS.tbm(D, P)[0]} height={320} label="Toolbox meeting chart" />
			</section>
		{/if}

		<RecordsTable
			rows={D.tbm}
			loading={$loadState.tbm !== 'ready'}
			error={$loadErrors.tbm}
			photoCheck="tbm"
			exportName="Toolbox Meeting"
			cols={[
				{ key: 'date', label: 'Date' },
				{ key: 'time', label: 'Time' },
				{ key: 'topic', label: 'Topic', clip: true },
				{ key: 'site', label: 'Project', sub: (r) => r.location || r.area },
				{ key: 'supervisor', label: 'Conducted By' },
				{ key: 'formRemarks', label: 'Remarks', clip: true },
				{ key: 'tbmForms', label: 'TBM Form', type: 'photo' },
				{ key: 'sessionPhotos', label: 'TBM in Session', type: 'photo' },
				{ key: 'ptwForms', label: 'PTW Form', type: 'photo' },
				{ key: 'photos', label: 'Attachment(s)', type: 'photo' }
			]}
		/>
	{:else}
		<div class="hse-kpis three">
			{#each [['Latest Daily Manhours', stats.daily], ['Cumulative Monthly', stats.month], ['Recorded Safe Manhours', stats.safe]] as [label, value], i (label)}
				<div class="hse-kpi {i === 2 ? 'good' : ''}" style="--i:{i}">
					<b use:countUp={value}>{value.toLocaleString('en-MY')}</b>
					<span>{label}</span>
				</div>
			{/each}
		</div>

		{#if !editing}<DraftNote draft={mhDraft} />{/if}
		<form class="hse-card accent hse-form" onsubmit={submitMh} use:validation use:trackMh>
			<h2 class="hse-card-title"><Timer size={18} /> {editing ? 'Correct Daily Entry' : 'Daily Manhours by Designation'}</h2>
			{#if !editing}<SubmitTarget bind:area={mhArea} />{/if}
			<div class="mh-top">
				<label class="hse-field">
					<span class="req">Reporting Date</span>
					<DateInput id="mh-date" bind:value={mhDate} required disabled={Boolean(editing)} />
				</label>
				{#if !editing}
					<button type="button" class="hse-btn ghost" onclick={copyPrevious}><Copy size={15} /> Copy Previous Entry</button>
				{/if}
			</div>

			<div class="hse-table-wrap">
				<table class="hse-table mh-table">
					<thead><tr><th>Designation</th><th>Heads</th><th>Manhours</th><th>Remarks</th></tr></thead>
					<tbody>
						{#each mhRows as r, i (i)}
							<tr>
								<td>
									{#if i < MH_ROLES.length}
										{r.designation}
									{:else}
										<span class="extra">
											<input placeholder="Designation" required data-label="Designation" bind:value={r.designation} />
											<button type="button" class="hse-btn ghost sm" aria-label="Remove designation" onclick={() => (mhRows = mhRows.filter((_, j) => j !== i))}><X size={14} /></button>
										</span>
									{/if}
								</td>
								<td><input id={i === 0 ? 'mh-heads' : `mh-heads-${i}`} type="number" min="0" step="1" bind:value={r.heads} aria-label="Heads for {r.designation || 'designation'}" /></td>
								<td><input id="mh-hours-{i}" type="number" min="0" step="any" inputmode="decimal" bind:value={r.manhours} aria-label="Manhours for {r.designation || 'designation'}" /></td>
								<td><input placeholder="Remarks" bind:value={r.remarks} /></td>
							</tr>
						{/each}
						<tr>
							<td colspan="4">
								<button type="button" class="hse-btn ghost sm" onclick={() => (mhRows = [...mhRows, { designation: '', heads: '', manhours: '', remarks: '' }])}>
									<Plus size={14} /> Add Designation
								</button>
							</td>
						</tr>
						<tr class="total-row">
							<td>TOTAL</td><td class="num">{heads}</td><td class="num">{manhours.toLocaleString('en-MY')}</td><td>—</td>
						</tr>
					</tbody>
				</table>
			</div>

			<RemarksField bind:value={mhRemarks} id="mh-remarks" draft={editing ? null : mhDraft} />
			<button class="hse-btn navy lg block" disabled={savingMh || !canSubmit}>
				<Send size={17} /> {savingMh ? 'Saving…' : editing ? 'Save Correction' : 'Submit Manhours & Manpower'}
			</button>
			{#if editing}<button type="button" class="hse-btn ghost block" onclick={resetMh}>Cancel Edit</button>{/if}
		</form>

		{#if isAdmin}
			<section class="hse-card">
				<ChartBox build={(P) => CHARTS.mh(D, P, $appSettings.hse_safe_manhours_baseline)[0]} height={320} label="Manpower chart" />
			</section>
		{/if}

		<RecordsTable
			rows={D.mh}
			title="Recent Records"
			loading={$loadState.mh !== 'ready'}
			error={$loadErrors.mh}
			exportName="Manhours"
			cols={[
				{ key: 'date', label: 'Date' },
				{ key: 'site', label: 'Project / Area', sub: (r) => r.area },
				{ key: 'heads', label: 'Manpower', type: 'num' },
				{ key: 'total', label: 'Manhours', type: 'num' },
				{ key: 'formRemarks', label: 'Remarks', clip: true },
				{ key: 'by', label: 'Submitted By' }
			]}
		>
			{#snippet actions(r)}
				{#if r.createdBy === $sheProfile?.id && Array.isArray(r.breakdown)}
					<button type="button" class="hse-btn ghost sm" onclick={() => startEdit(r)}><Pencil size={14} /> Edit</button>
				{:else}
					<span class="hse-hint">{formatDMY(r.updatedAt) || '-'}</span>
				{/if}
			{/snippet}
		</RecordsTable>
	{/if}
</div>

<style>
	.page-tabs {
		align-self: flex-start;
	}

	.mh-top {
		display: flex;
		align-items: flex-end;
		flex-wrap: wrap;
		gap: 12px;
	}

	.mh-top > .hse-field {
		min-width: 200px;
	}

	.topics {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 12px;
		min-width: 0;
		margin: 0;
		padding: 12px;
		border: 1px solid var(--line);
		border-radius: 12px;
	}

	.topics legend {
		padding: 0 6px;
		color: var(--heading);
		font-size: 13px;
		font-weight: 700;
	}

	.topics legend em {
		color: var(--bm-red);
		font-style: normal;
	}

	.topic-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
		gap: 4px 16px;
	}

	.topic {
		display: flex;
		align-items: center;
		gap: 9px;
		min-height: 36px;
		color: var(--ink);
		font-size: 14px;
		cursor: pointer;
	}

	.topic input {
		flex-shrink: 0;
	}

	@media (max-width: 767px) {
		.topic {
			min-height: 44px;
		}
	}

	.mh-table td:first-child {
		min-width: 170px;
		color: var(--ink);
		font-weight: 600;
	}

	.mh-table td input {
		min-width: 80px;
	}

	.extra {
		display: flex;
		gap: 6px;
	}

	.total-row td {
		background: var(--surface-alt);
		color: var(--heading);
		font-weight: 800;
	}
</style>