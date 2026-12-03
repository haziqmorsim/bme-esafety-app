<script>
	import { onMount, untrack } from 'svelte';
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
	import FieldGrid from '$lib/components/hse/FieldGrid.svelte';
	import SubmitTarget from '$lib/components/hse/SubmitTarget.svelte';
	import PhotoPicker from '$lib/components/hse/PhotoPicker.svelte';
	import DateInput from '$lib/components/hse/DateInput.svelte';
	import ChartBox from '$lib/components/hse/ChartBox.svelte';
	import RecordsTable from '$lib/components/hse/RecordsTable.svelte';
	import { countUp } from '$lib/actions/countUp';
	import {
		records,
		loadModules,
		loadState,
		loadErrors,
		filterBySite,
		createRecord,
		updateRecord,
		uploadFiles,
		requireSite
	} from '$lib/hse/data';
	import { selectedSite, selectedArea, hseProfile } from '$lib/hse/context';
	import { CHARTS, manhourStats } from '$lib/hse/metrics';
	import { mytToday } from '$lib/hse/deadlines';
	import { formatDMY } from '$lib/hse/dates';
	import { appSettings } from '$lib/settings';
	import { toast } from '$lib/stores/toast';

	const tab = $derived($page.url.searchParams.get('tab') === 'mh' ? 'mh' : 'tbm');

	onMount(async () => {
		if (!(await requireUser())) return;
		loadModules(['tbm', 'mh', 'inc']);
	});

	function setTab(next) {
		goto(next === 'mh' ? '?tab=mh' : '?', { replaceState: true, noScroll: true, keepFocus: true });
	}

	const isAdmin = $derived(Boolean($hseProfile?.isAdmin));
	const D = $derived({
		tbm: filterBySite($records.tbm, $selectedSite, $selectedArea),
		mh: filterBySite($records.mh, $selectedSite, $selectedArea),
		inc: filterBySite($records.inc, $selectedSite, $selectedArea)
	});
	const canSubmit = $derived($hseProfile?.canSubmit !== false);

	const TBM_FIELDS = [
		{ k: 'date', l: 'Date', t: 'date' },
		{ k: 'time', l: 'Time', t: 'time' },
		{ k: 'topic', l: 'Topic', placeholder: 'e.g. Hot work safety' },
		{ k: 'supervisor', l: 'Conducted by' },
		{ k: 'attendees', l: 'Attendees', t: 'number', min: 1, step: 1 }
	];
	const blankTbm = () => ({ date: mytToday(), time: '08:00', topic: '', supervisor: $hseProfile?.name ?? '', attendees: '' });
	let tbm = $state(blankTbm());

	$effect(() => {
		const name = $hseProfile?.name;
		if (name) untrack(() => {
			if (!tbm.supervisor) tbm.supervisor = name;
		});
	});
	let tbmArea = $state('');
	let files = $state([]);
	let savingTbm = $state(false);

	async function submitTbm(event) {
		event.preventDefault();
		if (savingTbm) return;
		try {
			requireSite($selectedSite);
			if (!files.length) throw new Error('Add at least one attachment (photo or PDF).');
			savingTbm = true;
			const photoPaths = await uploadFiles('tbm', files);
			await createRecord('tbm', { ...tbm, site: $selectedSite, area: tbmArea, photoPaths });
			toast.success('Toolbox meeting submitted.');
			tbm = blankTbm();
			files = [];
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			savingTbm = false;
		}
	}

	const MH_ROLES = [
		'Project Manager',
		'Project Engineer',
		'Site Supervisor',
		'Lifting Supervisor',
		'Contractor Supervisor',
		'Rigger',
		'Signalman',
		'Crane Operator',
		'Electrician',
		'Skilled Worker',
		'General Worker'
	];
	const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
	const blankRows = () => MH_ROLES.map((designation) => ({ designation, heads: '', hours: '8', remarks: '' }));

	let mhDate = $state(mytToday());
	let mhRows = $state(blankRows());
	let allHours = $state('8');
	let mhArea = $state('');
	let editing = $state(null);
	let savingMh = $state(false);

	const heads = $derived(mhRows.reduce((a, x) => a + n(x.heads), 0));
	const manhours = $derived(mhRows.reduce((a, x) => a + n(x.heads) * n(x.hours), 0));
	const stats = $derived(manhourStats(D.mh, D.inc, mytToday().slice(0, 7), $appSettings.hse_safe_manhours_baseline));
	const mine = $derived(D.mh.filter((r) => r.createdBy === $hseProfile?.id));

	function resetMh() {
		mhRows = blankRows();
		editing = null;
		mhDate = mytToday();
	}

	function load(r) {
		mhRows = (r.breakdown ?? []).map((x) => ({
			designation: x.designation ?? '',
			heads: String(x.heads ?? ''),
			hours: String(x.hours ?? ''),
			remarks: x.remarks ?? ''
		}));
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
		if (Array.isArray(r.breakdown)) load(r);
		window.scrollTo({ top: 0, behavior: 'smooth' });
	}

	async function submitMh(event) {
		event.preventDefault();
		if (savingMh) return;
		try {
			if (!editing) requireSite($selectedSite);
			const bad = mhRows.some(
				(x) => !Number.isInteger(n(x.heads)) || n(x.heads) < 0 || n(x.hours) < 0 || n(x.hours) > 24
			);
			if (bad) throw new Error('Check headcounts and working hours (0–24 hours per person).');
			if (mhRows.slice(MH_ROLES.length).some((x) => !String(x.designation).trim())) {
				throw new Error('Enter the additional designation.');
			}
			if (!editing && D.mh.some((r) => r.createdBy === $hseProfile?.id && r.date === mhDate && r.site === $selectedSite)) {
				throw new Error('An entry already exists for this date. Edit the existing entry.');
			}
			savingMh = true;
			const breakdown = mhRows.map((x) => ({
				designation: String(x.designation).trim(),
				heads: n(x.heads),
				hours: n(x.hours),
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
						updated_at: new Date().toISOString()
					},
					'Corrected manhours'
				);
				toast.success('Manhours correction saved.');
			} else {
				await createRecord('mh', { date: mhDate, breakdown, site: $selectedSite, area: mhArea });
				toast.success(`Manhours saved: ${manhours.toLocaleString('en-MY')} hours.`);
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
		<p class="hse-notice warn">Your HSE role is Viewer, so you can read records but not submit them.</p>
	{/if}

	{#if tab === 'tbm'}
		<h2 class="hse-title">Toolbox Meeting (TBM)</h2>
		<form class="hse-card accent hse-form" onsubmit={submitTbm}>
			<SubmitTarget bind:area={tbmArea} />
			<FieldGrid fields={TBM_FIELDS} bind:values={tbm} idPrefix="tbm" />
			<PhotoPicker bind:value={files} required />
			<button class="hse-btn navy lg block" disabled={savingTbm || !canSubmit}>
				<Send size={17} /> {savingTbm ? 'Submitting…' : 'Submit Toolbox Meeting'}
			</button>
		</form>

		{#if isAdmin}
			<!-- <h2 class="hse-title">Toolbox Meeting Performance</h2> -->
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
				{ key: 'supervisor', label: 'Conducted by' },
				{ key: 'attendees', label: 'Attendees', type: 'num' },
				{ key: 'photos', label: 'Attachment(s)', type: 'photo' }
			]}
		/>
	{:else}
		<h2 class="hse-title">Manhours & Manpower</h2>
		<div class="hse-kpis three">
			{#each [['Latest Daily Manhours', stats.daily], ['Cumulative Monthly', stats.month], ['Recorded Safe Manhours', stats.safe]] as [label, value], i (label)}
				<div class="hse-kpi {i === 2 ? 'good' : ''}" style="--i:{i}">
					<b use:countUp={value}>{value.toLocaleString('en-MY')}</b>
					<span>{label}</span>
				</div>
			{/each}
		</div>

		<form class="hse-card accent hse-form" onsubmit={submitMh}>
			<h2 class="hse-card-title"><Timer size={18} /> {editing ? 'Correct Daily Entry' : 'Daily Manhours by Designation'}</h2>
			{#if !editing}<SubmitTarget bind:area={mhArea} />{/if}
			<div class="mh-top">
				<label class="hse-field">
					<span class="req">Reporting date</span>
					<DateInput bind:value={mhDate} required disabled={Boolean(editing)} />
				</label>
				<div class="set-all">
					<label class="hse-field">
						<span>Set all hours</span>
						<input type="number" min="0" max="24" step="any" bind:value={allHours} />
					</label>
					<button
						type="button"
						class="hse-btn ghost"
						onclick={() => {
							if (allHours !== '' && n(allHours) >= 0 && n(allHours) <= 24) mhRows = mhRows.map((x) => ({ ...x, hours: allHours }));
						}}>Apply</button
					>
				</div>
				{#if !editing}
					<button type="button" class="hse-btn ghost" onclick={copyPrevious}><Copy size={15} /> Copy Previous Entry</button>
				{/if}
			</div>

			<div class="hse-table-wrap">
				<table class="hse-table mh-table">
					<thead><tr><th>Designation</th><th>Heads</th><th>Hours/person</th><th>Manhours</th><th>Remarks</th></tr></thead>
					<tbody>
						{#each mhRows as r, i (i)}
							<tr>
								<td>
									{#if i < MH_ROLES.length}
										{r.designation}
									{:else}
										<span class="extra">
											<input placeholder="Designation" required bind:value={r.designation} />
											<button type="button" class="hse-btn ghost sm" aria-label="Remove designation" onclick={() => (mhRows = mhRows.filter((_, j) => j !== i))}><X size={14} /></button>
										</span>
									{/if}
								</td>
								<td><input type="number" min="0" step="1" bind:value={r.heads} aria-label="Heads for {r.designation || 'designation'}" /></td>
								<td><input type="number" min="0" max="24" step="any" bind:value={r.hours} aria-label="Hours for {r.designation || 'designation'}" /></td>
								<td class="num">{(n(r.heads) * n(r.hours)).toLocaleString('en-MY')}</td>
								<td><input placeholder="Remarks" bind:value={r.remarks} /></td>
							</tr>
						{/each}
						<tr>
							<td colspan="5">
								<button type="button" class="hse-btn ghost sm" onclick={() => (mhRows = [...mhRows, { designation: '', heads: '', hours: allHours, remarks: '' }])}>
									<Plus size={14} /> Add Designation
								</button>
							</td>
						</tr>
						<tr class="total-row">
							<td>TOTAL</td><td class="num">{heads}</td><td>—</td><td class="num">{manhours.toLocaleString('en-MY')}</td><td>—</td>
						</tr>
					</tbody>
				</table>
			</div>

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
			title="Daily Records"
			loading={$loadState.mh !== 'ready'}
			error={$loadErrors.mh}
			exportName="Manhours"
			cols={[
				{ key: 'date', label: 'Date' },
				{ key: 'site', label: 'Project / Area', sub: (r) => r.area },
				{ key: 'heads', label: 'Manpower', type: 'num' },
				{ key: 'total', label: 'Manhours', type: 'num' },
				{ key: 'by', label: 'Submitted by' }
			]}
		>
			{#snippet actions(r)}
				{#if r.createdBy === $hseProfile?.id && Array.isArray(r.breakdown)}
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

	.set-all {
		display: flex;
		align-items: flex-end;
		gap: 8px;
	}

	.set-all .hse-field {
		width: 120px;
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