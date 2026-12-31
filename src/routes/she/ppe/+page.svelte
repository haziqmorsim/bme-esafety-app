<script>
	import { onMount } from 'svelte';
	import HardHat from '@lucide/svelte/icons/hard-hat';
	import Printer from '@lucide/svelte/icons/printer';
	import Send from '@lucide/svelte/icons/send';
	import Download from '@lucide/svelte/icons/download';
	import { requireUser } from '$lib/auth-guard';
	import RemarksField from '$lib/components/she/RemarksField.svelte';
	import DraftNote from '$lib/components/she/DraftNote.svelte';
	import { createDraft } from '$lib/she/form-draft.svelte.js';
	import SubmitTarget from '$lib/components/she/SubmitTarget.svelte';
	import PhotoPicker from '$lib/components/she/PhotoPicker.svelte';
	import DateInput from '$lib/components/she/DateInput.svelte';
	import PhotoThumb from '$lib/components/she/PhotoThumb.svelte';
	import TableFilter from '$lib/components/she/TableFilter.svelte';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';
	import { records, loadModule, loadState, loadErrors, createRecord, uploadFiles, requireSite } from '$lib/she/data';
	import { selectedSite, sheProfile, projectOptions, assignedTo, ALL_SITES } from '$lib/she/context';
	import { clock, mytToday } from '$lib/she/deadlines';
	import { formatDMY } from '$lib/she/dates';
	import { exportExcel } from '$lib/she/export';
	import { matchesSearch, inDateRange } from '$lib/she/table-filter';
	import { toast } from '$lib/stores/toast';
	import { validation, flagInvalid } from '$lib/validation';
	import { weekStart, shiftDay, WEEKLY_PPE_START } from '$lib/she/weekly';

	onMount(async () => {
		if (!(await requireUser())) return;
		loadModule('ppe');
	});

	const today = $derived(mytToday($clock));
	const week = $derived(weekStart(today));
	const dow = $derived(new Date(today + 'T00:00:00Z').getUTCDay());
	const exempt = $derived(Boolean($sheProfile?.isAdmin));
	const open = $derived(exempt || dow === 5 || dow === 6);
	const canSubmit = $derived($sheProfile?.canSubmit !== false);

	let date = $state(mytToday());
	let area = $state('');
	let files = $state([]);
	let formRemarks = $state('');
	let saving = $state(false);

	function reset() {
		files = [];
		formRemarks = '';
		date = mytToday();
	}

	const draft = createDraft('ppe', {
		read: () => ({ date, area, files, formRemarks }),
		restore: (v) => {
			date = exempt || (v.date && weekStart(v.date) === weekStart(mytToday())) ? v.date : mytToday();
			area = v.area ?? '';
			files = v.files ?? [];
			formRemarks = v.formRemarks ?? '';
		},
		reset
	});
	const track = draft.track;

	const weekly = $derived(($records.ppe ?? []).filter((r) => r.weekly));
	const scoped = $derived(
		weekly.filter(
			(r) =>
				(exempt || r.createdBy === $sheProfile?.id) && ($selectedSite === ALL_SITES || r.site === $selectedSite)
		)
	);

	const missing = $derived.by(() => {
		if (!$sheProfile) return [];
		const weeks = [];
		for (let w = week; w >= WEEKLY_PPE_START; w = shiftDay(w, -7)) weeks.push(w);
		const out = [];
		for (const w of weeks) {
			if (today <= shiftDay(w, 5)) continue;
			for (const p of $projectOptions) {
				if ($selectedSite !== ALL_SITES && p.name !== $selectedSite) continue;
				const sss = p.people?.[3]?.name;
				if (!sss) continue;
				if (!exempt && !assignedTo(p, $sheProfile)) continue;
				const done = weekly.some(
					(x) => x.site === p.name && x.week === w && x.onTime && (exempt || x.createdBy === $sheProfile.id)
				);
				if (!done) out.push({ id: `missing-${p.id}-${w}`, week: w, inspector: exempt ? sss : $sheProfile.name, site: p.name, missing: true });
			}
		}
		return out;
	});

	let query = $state('');
	let from = $state('');
	let to = $state('');
	const statusOf = (r) => (r.missing ? 'No Submission' : r.onTime ? 'Submitted' : 'Late');
	const table = $derived(
		[...scoped, ...missing]
			.filter(
				(r) =>
					inDateRange(r.date || r.week, from, to) &&
					matchesSearch([r.week, shiftDay(r.week, 6), r.inspector || r.by, r.site, r.date, statusOf(r)], query)
			)
			.sort((a, b) => String(b.week).localeCompare(String(a.week)))
	);
	let page = $state(1);

	async function submit(event) {
		event.preventDefault();
		if (saving) return;
		try {
			const now = mytToday();
			const wd = new Date(now + 'T00:00:00Z').getUTCDay();
			if (!exempt && wd !== 5 && wd !== 6) throw new Error('Submission is closed. Weekly PPE checklists are submitted on Friday and Saturday only.');
			requireSite($selectedSite);
			if (!date || date > now || (!exempt && weekStart(date) !== weekStart(now))) {
				return flagInvalid('#ppe-date', 'Select a valid inspection date in the current week.');
			}
			saving = true;
			const photoPaths = await uploadFiles('ppe', files);
			await createRecord('ppe', {
				weekly: true,
				inspector: $sheProfile?.name ?? '',
				date,
				week: weekStart(date),
				onTime: weekStart(date) === weekStart(now) && (wd === 5 || wd === 6),
				site: $selectedSite,
				area,
				photoPaths,
				formRemarks
			});
			toast.success('Weekly PPE checklist submitted.');
			reset();
			draft.clear();
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			saving = false;
		}
	}

	let exporting = $state(false);
	async function exportAll() {
		exporting = true;
		try {
			await exportExcel(
				table.map((r) => ({
					_module: 'Weekly PPE Checklist',
					id: r.id,
					week: `${formatDMY(r.week)} — ${formatDMY(shiftDay(r.week, 6))}`,
					inspector: r.inspector,
					site: r.site,
					date: r.date ?? '',
					status: statusOf(r)
				})),
				`Boilermech-Weekly-PPE-${mytToday()}`
			);
		} finally {
			exporting = false;
		}
	}
</script>

<div class="hse-page">
	<section class="hse-card window" class:open>
		<strong>
			{#if exempt}Exempt — Anytime Submission{:else if open}Submission Open{:else}Submission Closed{/if}
		</strong>
		<p>Friday and Saturday only · Malaysia time</p>
	</section>

	<section class="hse-card">
		<div class="hse-doc">
			<span>Standard Weekly PPE Checklist</span>
			<a class="hse-btn navy" href="/templates/weekly-ppe-checklist-v4.pdf" download="Weekly PPE Checklist v4.pdf" aria-label="Download Standard Weekly PPE Checklist (PDF)" title="Download Standard Weekly PPE Checklist (PDF)"><Printer size={16} /> PDF</a>
		</div>
		<p class="hse-hint">Complete the template and upload the completed checklist.</p>
	</section>

	{#if !canSubmit}
		<p class="hse-notice warn">Your SHE role is Viewer, so you can read records but not submit them.</p>
	{:else if open}
		<DraftNote {draft} />
		<form class="hse-card accent hse-form" onsubmit={submit} use:validation use:track>
			<h2 class="hse-card-title"><HardHat size={18} /> Inspection Details</h2>
			<SubmitTarget bind:area />
			<div class="hse-grid2">
				<label class="hse-field">
					<span>Inspector Name</span>
					<input value={$sheProfile?.name ?? ''} readonly />
				</label>
				<label class="hse-field">
					<span class="req">Inspection Date</span>
					<DateInput id="ppe-date" bind:value={date} required max={today} min={exempt ? undefined : week} />
				</label>
			</div>
			<PhotoPicker bind:value={files} required quality="ppe" requiredMessage="Upload the completed Weekly PPE Checklist (photo or PDF)." />
			<RemarksField bind:value={formRemarks} id="ppe-remarks" {draft} />
			<button class="hse-btn navy lg block" disabled={saving}>
				<Send size={17} /> {saving ? 'Submitting…' : 'Submit PPE Checklist'}
			</button>
		</form>
	{/if}

	<section class="hse-card">
		<div class="hse-table-head">
			<h3 class="hse-card-title">Recent Records</h3>
			<TableFilter bind:query bind:from bind:to onchange={() => (page = 1)} />
		</div>
		{#if $loadErrors.ppe}<p class="hse-notice danger">{$loadErrors.ppe}</p>{/if}
		<div class="hse-table-wrap">
			<table class="hse-table">
				<thead><tr><th>Week</th><th>Inspector</th><th>Project</th><th>Inspection Date</th><th>Status</th><th>Attachment(s)</th></tr></thead>
				<tbody>
					{#each pageSlice(table, page, 20) as r (r.id)}
						<tr class:missing={r.missing}>
							<td class="nowrap">{formatDMY(r.week)} — {formatDMY(shiftDay(r.week, 6))}</td>
							<td>{r.inspector || r.by}</td>
							<td>{r.site}</td>
							<td class="nowrap">{r.date ? formatDMY(r.date) : '—'}</td>
							<td>
								{#if r.missing}<span class="hse-tag bad">No Submission</span>
								{:else if r.onTime}<span class="hse-tag ok">Submitted</span>
								{:else}<span class="hse-tag warn">Late</span>{/if}
							</td>
							<td>
								{#if r.photos?.length}
									<span class="thumbs">{#each r.photos as item (item.path)}<PhotoThumb {item} />{/each}</span>
								{:else}—{/if}
							</td>
						</tr>
					{:else}
						<tr><td colspan="6" class="hse-empty">{$loadState.ppe !== 'ready' ? 'Loading…' : query || from || to ? 'No records match the search or dates.' : 'No weekly records yet.'}</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
		<Pagination bind:page totalItems={table.length} pageSize={20} />
		<div class="export-row">
			<button type="button" class="hse-btn green" onclick={exportAll} disabled={exporting || !table.length}><Download size={16} /> Excel</button>
		</div>
	</section>
</div>

<style>
	.window {
		border-left: 5px solid var(--bm-amber, #d58a19);
		background: var(--warn-bg, #fff4e5);
	}

	.window.open {
		border-left-color: #16865b;
		background: var(--success-bg, #eaf7f2);
	}

	.window strong {
		color: var(--heading);
		font-size: 15px;
	}

	.window p {
		margin: 4px 0 0;
		color: var(--muted);
	}

	tr.missing td {
		background: var(--danger-bg);
		color: var(--danger);
	}

	.thumbs {
		display: inline-flex;
		gap: 4px;
	}

	.nowrap {
		white-space: nowrap;
	}

	.export-row {
		display: flex;
		justify-content: flex-end;
		margin-top: 14px;
		padding-top: 14px;
		border-top: 1px solid var(--line-soft);
	}

	@media (max-width: 640px) {
		.export-row .hse-btn {
			width: 100%;
		}
	}
</style>