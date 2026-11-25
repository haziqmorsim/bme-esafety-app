<script>
	import { onMount, untrack } from 'svelte';
	import ClipboardCheck from '@lucide/svelte/icons/clipboard-check';
	import Send from '@lucide/svelte/icons/send';
	import { requireUser } from '$lib/auth-guard';
	import FieldGrid from '$lib/components/hse/FieldGrid.svelte';
	import SubmitTarget from '$lib/components/hse/SubmitTarget.svelte';
	import PhotoPicker from '$lib/components/hse/PhotoPicker.svelte';
	import ChartBox from '$lib/components/hse/ChartBox.svelte';
	import RecordsTable from '$lib/components/hse/RecordsTable.svelte';
	import { records, loadModule, loadState, loadErrors, filterBySite, createRecord, uploadImages, requireSite } from '$lib/hse/data';
	import { selectedSite, selectedArea, hseProfile } from '$lib/hse/context';
	import { INSPECTION_CHECKLISTS, checklistItems } from '$lib/hse/constants';
	import { CHARTS } from '$lib/hse/metrics';
	import { mytToday } from '$lib/hse/deadlines';
	import { toast } from '$lib/stores/toast';

	onMount(async () => {
		if (!(await requireUser())) return;
		loadModule('insp');
	});

	const D = $derived({ insp: filterBySite($records.insp, $selectedSite, $selectedArea) });
	const canSubmit = $derived($hseProfile?.canSubmit !== false);

	const FIELDS = [
		{ k: 'date', l: 'Inspection date', t: 'date' },
		{ k: 'inspector', l: 'Inspected by' },
		{ k: 'reviewer', l: 'Reviewed by', opt: true },
		{ k: 'equipment', l: 'Equipment name / number' }
	];

	let cat = $state(INSPECTION_CHECKLISTS[0]);
	let meta = $state({ date: mytToday(), inspector: $hseProfile?.name ?? '', reviewer: '', equipment: '' });

	$effect(() => {
		const name = $hseProfile?.name;
		if (name) untrack(() => {
			if (!meta.inspector) meta.inspector = name;
		});
	});
	let answers = $state({});
	let area = $state('');
	let photos = $state([]);
	let saving = $state(false);

	const items = $derived(checklistItems(cat));
	const answered = $derived(items.filter((_, i) => answers[i]).length);
	const progress = $derived(items.length ? Math.round((answered / items.length) * 100) : 0);

	function choose(name) {
		cat = name;
		answers = {};
	}

	function setAll(result) {
		answers = Object.fromEntries(items.map((_, i) => [i, result]));
	}

	async function submit(event) {
		event.preventDefault();
		if (saving) return;
		try {
			requireSite($selectedSite);
			if (answered < items.length) {
				const first = items.findIndex((_, i) => !answers[i]);
				document.getElementById(`item-${first}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
				throw new Error('Please select Yes, No or N/A for every inspection item.');
			}
			saving = true;
			const photoPaths = await uploadImages('insp', photos.map((p) => p.blob));
			const record = await createRecord('insp', {
				...meta,
				cat,
				answers: items.map((item, i) => ({ item, result: answers[i] })),
				site: $selectedSite,
				area,
				photoPaths
			});
			toast.success(`Inspection submitted: ${record.yes} Yes, ${record.no} No, ${record.na} N/A.`);
			answers = {};
			photos = [];
			meta = { ...meta, equipment: '', reviewer: '' };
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
			<h1>HSE Inspections</h1>
			<p class="hse-sub">Workplace and equipment checklists (FMHS forms), with photo evidence.</p>
		</div>
	</div>

	{#if !canSubmit}
		<p class="hse-notice warn">Your HSE role is Viewer, so you can read records but not submit them.</p>
	{/if}

	<div class="hse-split">
		<form class="hse-card accent hse-form" onsubmit={submit}>
			<h2 class="hse-card-title"><ClipboardCheck size={18} /> New Inspection</h2>
			<SubmitTarget bind:area />
			<label class="hse-field wide">
				<span class="req">Inspection checklist</span>
				<select value={cat} onchange={(e) => choose(e.currentTarget.value)}>
					{#each INSPECTION_CHECKLISTS as c (c)}<option value={c}>{c}</option>{/each}
				</select>
			</label>
			<FieldGrid fields={FIELDS} bind:values={meta} idPrefix="insp" />

			<div class="progress-row">
				<div class="progress" role="progressbar" aria-valuenow={progress} aria-valuemin="0" aria-valuemax="100">
					<span style="width:{progress}%"></span>
				</div>
				<span class="hse-hint">{answered}/{items.length} answered</span>
				<button type="button" class="hse-link-btn" onclick={() => setAll('Yes')}>All Yes</button>
			</div>

			<ol class="items">
				{#each items as item, i (cat + i)}
					<li id="item-{i}" class:done={answers[i]}>
						<span class="q">{i + 1}. {item}</span>
						<span class="hse-choice">
							{#each ['Yes', 'No', 'N/A'] as o (o)}
								<button
									type="button"
									class:on={answers[i] === o}
									class:no={o === 'No'}
									aria-pressed={answers[i] === o}
									onclick={() => (answers = { ...answers, [i]: o })}>{o}</button
								>
							{/each}
						</span>
					</li>
				{/each}
			</ol>

			<PhotoPicker bind:value={photos} title="Photo evidence (multiple photos)" />
			<button class="hse-btn navy lg block" disabled={saving || !canSubmit}>
				<Send size={17} /> {saving ? 'Submitting…' : 'Submit Inspection'}
			</button>
		</form>

		<section class="hse-card">
			<ChartBox build={(P) => CHARTS.insp(D, P)[0]} height={320} label="Inspections by checklist" />
		</section>
	</div>

	<RecordsTable
		rows={D.insp}
		loading={$loadState.insp !== 'ready'}
		error={$loadErrors.insp}
		cols={[
			{ key: 'cat', label: 'Category', clip: true, sub: (r) => r.equipment },
			{ key: 'date', label: 'Date' },
			{ key: 'area', label: 'Area' },
			{ key: 'inspector', label: 'Inspector' },
			{ key: 'yes', label: 'Yes', type: 'num' },
			{ key: 'no', label: 'No', type: 'num' },
			{ key: 'na', label: 'N/A', type: 'num' },
			{ key: 'score', label: 'Score', format: (r) => (r.score == null ? '-' : `${r.score}%`) },
			{ key: 'photos', label: 'Evidence', type: 'photo' }
		]}
	/>
</div>

<style>
	.progress-row {
		display: flex;
		align-items: center;
		gap: 10px;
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
		border-radius: inherit;
		background: linear-gradient(90deg, var(--bm-cyan), var(--bm-blue));
		transition: width 0.35s var(--ease);
	}

	.items {
		display: flex;
		flex-direction: column;
		gap: 8px;
		max-height: 520px;
		margin: 0;
		padding: 0 4px 0 0;
		overflow-y: auto;
		list-style: none;
	}

	.items li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 8px;
		padding: 10px 12px;
		border: 1px solid var(--line-soft);
		border-left: 3px solid var(--line);
		border-radius: 10px;
		background: var(--surface);
		transition:
			border-color 0.2s ease,
			background-color 0.2s ease;
	}

	.items li.done {
		border-left-color: var(--bm-cyan);
		background: var(--surface-tint);
	}

	.q {
		flex: 1;
		min-width: 180px;
		color: var(--ink);
		font-size: 14px;
	}
</style>