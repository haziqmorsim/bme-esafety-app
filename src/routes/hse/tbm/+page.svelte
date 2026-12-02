<script>
	import { onMount, untrack } from 'svelte';
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import Users from '@lucide/svelte/icons/users';
	import Timer from '@lucide/svelte/icons/timer';
	import Send from '@lucide/svelte/icons/send';
	import { requireUser } from '$lib/auth-guard';
	import FieldGrid from '$lib/components/hse/FieldGrid.svelte';
	import SubmitTarget from '$lib/components/hse/SubmitTarget.svelte';
	import PhotoCapture from '$lib/components/hse/PhotoCapture.svelte';
	import ChartBox from '$lib/components/hse/ChartBox.svelte';
	import RecordsTable from '$lib/components/hse/RecordsTable.svelte';
	import { countUp } from '$lib/actions/countUp';
	import { records, loadModules, loadState, loadErrors, filterBySite, createRecord, uploadImages, requireSite } from '$lib/hse/data';
	import { selectedSite, selectedArea, hseProfile } from '$lib/hse/context';
	import { CHARTS, manhourStats } from '$lib/hse/metrics';
	import { mytToday } from '$lib/hse/deadlines';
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
		{ k: 'location', l: 'Site / Location', placeholder: 'e.g. Bay 1' },
		{ k: 'supervisor', l: 'Conducted by' },
		{ k: 'attendees', l: 'Attendees', t: 'number', min: 1, step: 1 }
	];
	const blankTbm = () => ({ date: mytToday(), time: '08:00', topic: '', location: '', supervisor: $hseProfile?.name ?? '', attendees: '' });
	let tbm = $state(blankTbm());

	$effect(() => {
		const name = $hseProfile?.name;
		if (name) untrack(() => {
			if (!tbm.supervisor) tbm.supervisor = name;
		});
	});
	let tbmArea = $state('');
	let photo = $state(null);
	let savingTbm = $state(false);

	async function submitTbm(event) {
		event.preventDefault();
		if (savingTbm) return;
		try {
			requireSite($selectedSite);
			if (!photo) throw new Error('A live camera photo is required.');
			savingTbm = true;
			const photoPaths = await uploadImages('tbm', [photo.blob]);
			await createRecord('tbm', { ...tbm, site: $selectedSite, area: tbmArea, photoPaths });
			toast.success('Toolbox meeting submitted.');
			tbm = blankTbm();
			photo = null;
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			savingTbm = false;
		}
	}

	const MH_FIELDS = [
		{ k: 'date', l: 'Date', t: 'date' },
		{ k: 'staff', l: 'Staff (heads)', t: 'number', step: 1 },
		{ k: 'staffH', l: 'Staff hrs/person', t: 'number', max: 24 },
		{ k: 'direct', l: 'Direct Workers', t: 'number', step: 1 },
		{ k: 'directH', l: 'Direct hrs/person', t: 'number', max: 24 },
		{ k: 'sub', l: 'Subcontractors', t: 'number', step: 1 },
		{ k: 'subH', l: 'Sub hrs/person', t: 'number', max: 24 }
	];
	const blankMh = () => ({ date: mytToday(), staff: '', staffH: '8', direct: '', directH: '9', sub: '', subH: '9' });
	let mh = $state(blankMh());
	let mhArea = $state('');
	let savingMh = $state(false);
	const mhTotal = $derived(
		(Number(mh.staff) || 0) * (Number(mh.staffH) || 0) +
			(Number(mh.direct) || 0) * (Number(mh.directH) || 0) +
			(Number(mh.sub) || 0) * (Number(mh.subH) || 0)
	);
	const stats = $derived(manhourStats(D.mh, D.inc, mytToday().slice(0, 7), $appSettings.hse_safe_manhours_baseline));

	async function submitMh(event) {
		event.preventDefault();
		if (savingMh) return;
		try {
			requireSite($selectedSite);
			savingMh = true;
			await createRecord('mh', { ...mh, site: $selectedSite, area: mhArea });
			toast.success(`Manhours saved: ${mhTotal.toLocaleString('en-MY')} hours.`);
			mh = blankMh();
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			savingMh = false;
		}
	}
</script>

<div class="hse-page">
	<div class="hse-head">
		<div>
			<h1>{tab === 'mh' ? 'Manhours & Manpower' : 'Toolbox Meeting (TBM)'}</h1>
			<p class="hse-sub">Daily toolbox briefing record, with attendance and a field photo.</p>
		</div>
		<div class="hse-tabs" role="tablist">
			<button type="button" role="tab" aria-selected={tab === 'tbm'} class:on={tab === 'tbm'} onclick={() => setTab('tbm')}>
				<Users size={16} /> Toolbox Meeting
			</button>
			<button type="button" role="tab" aria-selected={tab === 'mh'} class:on={tab === 'mh'} onclick={() => setTab('mh')}>
				<Timer size={16} /> Manhours & Manpower
			</button>
		</div>
	</div>

	{#if !canSubmit}
		<p class="hse-notice warn">Your HSE role is Viewer, so you can read records but not submit them.</p>
	{/if}

	{#if tab === 'tbm'}
		<div class="hse-split">
			<form class="hse-card accent hse-form" onsubmit={submitTbm}>
				<h2 class="hse-card-title"><Users size={18} /> New Toolbox Meeting</h2>
				<SubmitTarget bind:area={tbmArea} />
				<FieldGrid fields={TBM_FIELDS} bind:values={tbm} idPrefix="tbm" />
				<PhotoCapture bind:value={photo} required title="Session Photo" />
				<button class="hse-btn navy lg block" disabled={savingTbm || !canSubmit}>
					<Send size={17} /> {savingTbm ? 'Submitting…' : 'Submit Entry'}
				</button>
			</form>
			<section class="hse-card" style="--i:1">
				<ChartBox build={(P) => CHARTS.tbm(D, P)[0]} height={320} label="Toolbox meeting chart" />
			</section>
		</div>

		<RecordsTable
			rows={D.tbm}
			loading={$loadState.tbm !== 'ready'}
			error={$loadErrors.tbm}
			photoCheck="tbm"
			cols={[
				{ key: 'date', label: 'Date' },
				{ key: 'time', label: 'Time' },
				{ key: 'topic', label: 'Topic', clip: true },
				{ key: 'site', label: 'Site', sub: (r) => r.location || r.area },
				{ key: 'supervisor', label: 'Conducted by' },
				{ key: 'attendees', label: 'Attendees', type: 'num' },
				{ key: 'photos', label: 'Photo', type: 'photo' }
			]}
		/>
	{:else}
		<div class="hse-kpis three">
			{#each [['Latest Daily Manhours', stats.daily], ['Cumulative Monthly', stats.month], ['Safe Manhours w/o LTI', stats.safe]] as [label, value], i (label)}
				<div class="hse-kpi {i === 2 ? 'good' : ''}" style="--i:{i}">
					<b use:countUp={value}>{value.toLocaleString('en-MY')}</b>
					<span>{label}</span>
				</div>
			{/each}
		</div>

		<div class="hse-split">
			<form class="hse-card accent hse-form" onsubmit={submitMh}>
				<h2 class="hse-card-title"><Timer size={18} /> Daily Manhours</h2>
				<SubmitTarget bind:area={mhArea} />
				<FieldGrid fields={MH_FIELDS} bind:values={mh} idPrefix="mh" />
				<div class="hse-total">Total Daily Manhours: {mhTotal.toLocaleString('en-MY')}</div>
				<button class="hse-btn navy lg block" disabled={savingMh || !canSubmit}>
					<Send size={17} /> {savingMh ? 'Saving…' : 'Submit Entry'}
				</button>
			</form>
			<section class="hse-card">
				<ChartBox build={(P) => CHARTS.mh(D, P, $appSettings.hse_safe_manhours_baseline)[0]} height={320} label="Manpower chart" />
			</section>
		</div>

		<RecordsTable
			rows={D.mh}
			loading={$loadState.mh !== 'ready'}
			error={$loadErrors.mh}
			cols={[
				{ key: 'date', label: 'Date' },
				{ key: 'staff', label: 'Staff', type: 'num' },
				{ key: 'direct', label: 'Direct', type: 'num' },
				{ key: 'sub', label: 'Subcon', type: 'num' },
				{ key: 'total', label: 'Manhours', type: 'num' }
			]}
		/>
	{/if}
</div>