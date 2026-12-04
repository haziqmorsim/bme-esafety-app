<script>
	import { onMount } from 'svelte';
	import HardHat from '@lucide/svelte/icons/hard-hat';
	import Send from '@lucide/svelte/icons/send';
	import Download from '@lucide/svelte/icons/download';
	import { requireUser } from '$lib/auth-guard';
	import SubmitTarget from '$lib/components/hse/SubmitTarget.svelte';
	import PhotoPicker from '$lib/components/hse/PhotoPicker.svelte';
	import DateInput from '$lib/components/hse/DateInput.svelte';
	import PhotoThumb from '$lib/components/hse/PhotoThumb.svelte';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';
	import { records, loadModule, loadState, loadErrors, createRecord, uploadFiles, requireSite } from '$lib/hse/data';
	import { selectedSite, hseProfile, projectOptions, assignedTo, ALL_SITES } from '$lib/hse/context';
	import { clock, mytToday } from '$lib/hse/deadlines';
	import { formatDMY } from '$lib/hse/dates';
	import { exportExcel } from '$lib/hse/export';
	import { toast } from '$lib/stores/toast';
	import { validation, flagInvalid } from '$lib/validation';
	import { weekStart, shiftDay, WEEKLY_PPE_START } from '$lib/hse/weekly';

	onMount(async () => {
		if (!(await requireUser())) return;
		loadModule('ppe');
	});

	const today = $derived(mytToday($clock));
	const week = $derived(weekStart(today));
	const dow = $derived(new Date(today + 'T00:00:00Z').getUTCDay());
	const exempt = $derived(Boolean($hseProfile?.isAdmin));
	const open = $derived(exempt || dow === 5 || dow === 6);
	const canSubmit = $derived($hseProfile?.canSubmit !== false);

	let date = $state(mytToday());
	let area = $state('');
	let files = $state([]);
	let saving = $state(false);

	const weekly = $derived(($records.ppe ?? []).filter((r) => r.weekly));
	const scoped = $derived(
		weekly.filter(
			(r) =>
				(exempt || r.createdBy === $hseProfile?.id) && ($selectedSite === ALL_SITES || r.site === $selectedSite)
		)
	);

	const missing = $derived.by(() => {
		if (!$hseProfile) return [];
		const weeks = [];
		for (let w = week; w >= WEEKLY_PPE_START; w = shiftDay(w, -7)) weeks.push(w);
		const out = [];
		for (const w of weeks) {
			if (today <= shiftDay(w, 5)) continue;
			for (const p of $projectOptions) {
				if ($selectedSite !== ALL_SITES && p.name !== $selectedSite) continue;
				const sss = p.people?.[3]?.name;
				if (!sss) continue;
				if (!exempt && !assignedTo(p, $hseProfile)) continue;
				const done = weekly.some(
					(x) => x.site === p.name && x.week === w && x.onTime && (exempt || x.createdBy === $hseProfile.id)
				);
				if (!done) out.push({ id: `missing-${p.id}-${w}`, week: w, inspector: exempt ? sss : $hseProfile.name, site: p.name, missing: true });
			}
		}
		return out;
	});

	const table = $derived([...scoped, ...missing].sort((a, b) => String(b.week).localeCompare(String(a.week))));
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
				inspector: $hseProfile?.name ?? '',
				date,
				week: weekStart(date),
				onTime: weekStart(date) === weekStart(now) && (wd === 5 || wd === 6),
				site: $selectedSite,
				area,
				photoPaths
			});
			toast.success('Weekly PPE checklist submitted.');
			files = [];
			date = now;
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
					status: r.missing ? 'No Submission' : r.onTime ? 'Submitted' : 'Late'
				})),
				`Boilermech-Weekly-PPE-${mytToday()}`
			);
		} finally {
			exporting = false;
		}
	}
</script>

<div class="hse-page">
	<h2 class="hse-title">Weekly PPE Checklist</h2>

	<section class="hse-card window" class:open>
		<strong>
			{#if exempt}Exempt — Anytime Submission{:else if open}Submission Open{:else}Submission Closed{/if}
		</strong>
		<p>Friday and Saturday only · Malaysia time</p>
	</section>

	<section class="hse-card">
		<a class="hse-download" href="/templates/weekly-ppe-checklist-v4.pdf" download="Weekly PPE Checklist v4.pdf">
			<Download size={15} /> Download Standard Weekly PPE Checklist (PDF)
		</a>
		<p class="hse-hint">Complete the template and upload the completed checklist.</p>
	</section>

	{#if !canSubmit}
		<p class="hse-notice warn">Your HSE role is Viewer, so you can read records but not submit them.</p>
	{:else if open}
		<form class="hse-card accent hse-form" onsubmit={submit} use:validation>
			<h2 class="hse-card-title"><HardHat size={18} /> Inspection Details</h2>
			<SubmitTarget bind:area />
			<div class="hse-grid2">
				<label class="hse-field">
					<span>Inspector Name</span>
					<input value={$hseProfile?.name ?? ''} readonly />
				</label>
				<label class="hse-field">
					<span class="req">Inspection Date</span>
					<DateInput id="ppe-date" bind:value={date} required max={today} min={exempt ? undefined : week} />
				</label>
			</div>
			<PhotoPicker bind:value={files} required requiredMessage="Upload the completed Weekly PPE Checklist (photo or PDF)." />
			<button class="hse-btn navy lg block" disabled={saving}>
				<Send size={17} /> {saving ? 'Submitting…' : 'Submit Weekly Checklist'}
			</button>
		</form>
	{/if}

	<section class="hse-card">
		<h3 class="hse-card-title">Weekly Submission Records</h3>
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
						<tr><td colspan="6" class="hse-empty">{$loadState.ppe === 'ready' ? 'No weekly records yet.' : 'Loading…'}</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
		<Pagination bind:page totalItems={table.length} pageSize={20} />
		<div class="export-row">
			<button type="button" class="hse-btn navy" onclick={exportAll} disabled={exporting || !table.length}><Download size={16} /> Export to Excel</button>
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
</style>