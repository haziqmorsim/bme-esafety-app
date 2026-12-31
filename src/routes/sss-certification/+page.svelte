<script>
	import { onMount } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import Download from '@lucide/svelte/icons/download';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { requireUser } from '$lib/auth-guard';
	import Modal from '$lib/components/Modal.svelte';
	import DraftNote from '$lib/components/she/DraftNote.svelte';
	import { createDraft } from '$lib/she/form-draft.svelte.js';
	import DateInput from '$lib/components/she/DateInput.svelte';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';
	import { getSupabase } from '$lib/supabase';
	import { displayName } from '$lib/she/context';
	import {
		certifications,
		certState,
		certError,
		loadCertifications,
		saveCertification,
		deleteCertification,
		validity,
		CERT_TYPES
	} from '$lib/she/certifications';
	import { clock, mytToday } from '$lib/she/deadlines';
	import { formatDMY } from '$lib/she/dates';
	import { toast } from '$lib/stores/toast';
	import { validation, flagInvalid } from '$lib/validation';

	let users = $state([]);

	onMount(async () => {
		if (!(await requireUser())) return;
		loadCertifications({ force: true });
		const { data } = (await getSupabase()?.from('profiles').select('id, full_name, nickname, email').order('full_name')) ?? {};
		users = (data ?? []).map((p) => ({ id: p.id, name: displayName(p, p.email) }));
	});

	let query = $state('');
	let page = $state(1);
	const rows = $derived(
		$certifications.filter((c) =>
			[c.name, c.employee, c.registration, c.type].join(' ').toLowerCase().includes(query.trim().toLowerCase())
		)
	);

	let draft = $state(null);
	const autosave = createDraft('certification', {
		enabled: () => Boolean(draft && !draft.id),
		read: () => draft,
		restore: (v) => (draft = { ...draft, ...v }),
		reset: () => (draft = blank())
	});
	const track = autosave.track;
	let saving = $state(false);

	const blank = () => ({ id: null, profileId: '', name: '', employee: '', type: 'SSS', registration: '', certExpiry: '', cidbExpiry: '', contractStart: '', contractEnd: '' });

	async function save(event) {
		event.preventDefault();
		if (!draft || saving) return;
		if (!draft.name.trim()) return flagInvalid('#cert-name', 'Employee Name is required.');
		if (!draft.employee.trim()) return flagInvalid('#cert-employee', 'Employee / contractor ID is required.');
		const id = draft.employee.trim().toLowerCase();
		if (id !== 'outsource' && $certifications.some((c) => c.id !== draft.id && c.employee.trim().toLowerCase() === id)) {
			return flagInvalid('#cert-employee', 'Employee ID already exists.');
		}
		if (draft.contractStart && draft.contractEnd && draft.contractEnd < draft.contractStart) {
			return flagInvalid('#cert-contract-end', 'The contract end date must be after the start date.');
		}
		saving = true;
		try {
			await saveCertification(draft);
			toast.success('Record saved.');
			if (!draft.id) autosave.clear();
			draft = null;
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			saving = false;
		}
	}

	async function remove(c) {
		if (!confirm('Delete this profile? Historical SHE records will be retained.')) return;
		try {
			await deleteCertification(c);
			toast.success('Profile deleted.');
		} catch (error) {
			toast.error(error?.message ?? String(error));
		}
	}

	async function exportExcel() {
		const mod = await import('exceljs/dist/exceljs.min.js');
		const ExcelJS = mod.default ?? mod;
		const wb = new ExcelJS.Workbook();
		const sheet = wb.addWorksheet('SSS Validity', { views: [{ state: 'frozen', ySplit: 1 }] });
		sheet.columns = [
			['Name', 34],
			['Employee ID', 14],
			['Certification Type', 18],
			['Registration Number', 24],
			['Certification Expiry', 18],
			['Certification Status', 18],
			['CIDB Expiry', 14],
			['CIDB Status', 14],
			['Contract From', 14],
			['Contract To', 14]
		].map(([header, width]) => ({ header, key: header, width }));
		for (const c of rows) {
			sheet.addRow({
				Name: c.name,
				'Employee ID': c.employee,
				'Certification Type': c.type,
				'Registration Number': c.registration,
				'Certification Expiry': formatDMY(c.certExpiry),
				'Certification Status': validity(c.certExpiry).label,
				'CIDB Expiry': formatDMY(c.cidbExpiry),
				'CIDB Status': validity(c.cidbExpiry).label,
				'Contract From': formatDMY(c.contractStart),
				'Contract To': formatDMY(c.contractEnd)
			});
		}
		const head = sheet.getRow(1);
		head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
		head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF073B70' } };
		const buffer = await wb.xlsx.writeBuffer();
		const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
		Object.assign(document.createElement('a'), { href: url, download: `SSS_Certification_Register_${mytToday()}.xlsx` }).click();
		setTimeout(() => URL.revokeObjectURL(url), 3000);
	}
</script>

<div class="hse-page">
	<section class="hse-card">
		<div class="toolbar">
			<button type="button" class="hse-btn navy" onclick={() => (draft = blank())}><Plus size={16} /> Add Profile</button>
			<button type="button" class="hse-btn green" onclick={exportExcel} disabled={!rows.length}><Download size={16} /> Excel</button>
		</div>
		<input class="hse-input" placeholder="Search name, ID or registration number" bind:value={query} oninput={() => (page = 1)} />
		{#if $certError}<p class="hse-notice danger">{$certError}</p>{/if}

		<div class="hse-table-wrap">
			<table class="hse-table">
				<thead>
					<tr><th>Employee / ID</th><th>Registration Number</th><th>Certification Expiry</th><th>Certification Status</th><th>CIDB Expiry</th><th>CIDB Status</th><th>Employment Contract</th><th>Actions</th></tr>
				</thead>
				<tbody>
					{#each pageSlice(rows, page, 20) as c (c.id)}
						{@const cv = validity(c.certExpiry, $clock)}
						{@const iv = validity(c.cidbExpiry, $clock)}
						<tr>
							<td><span data-no-translate>{c.name}</span><small class="sub" data-no-translate>{c.employee} · {c.type}</small></td>
							<td data-no-translate>{c.registration || '—'}</td>
							<td class="nowrap">{formatDMY(c.certExpiry) || '—'}</td>
							<td><span class="badge {cv.tone}">{cv.label}</span></td>
							<td class="nowrap">{formatDMY(c.cidbExpiry) || '—'}</td>
							<td><span class="badge {iv.tone}">{iv.label}</span></td>
							<td class="nowrap">{c.contractStart || c.contractEnd ? `${formatDMY(c.contractStart) || '—'} – ${formatDMY(c.contractEnd) || '—'}` : '—'}</td>
							<td class="actions">
								<button type="button" class="hse-btn navy sm" onclick={() => (draft = { ...c })}><Pencil size={14} /> Edit</button>
								<button type="button" class="hse-btn red sm" onclick={() => remove(c)}><Trash2 size={14} /> Delete</button>
							</td>
						</tr>
					{:else}
						<tr><td colspan="8" class="hse-empty">{$certState === 'loading' ? 'Loading…' : query.trim() ? 'No records match.' : 'No profiles in the register yet.'}</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
		<Pagination bind:page totalItems={rows.length} pageSize={20} />
	</section>
</div>

<Modal open={Boolean(draft)} title={draft?.id ? `Edit ${draft.name}` : 'Add Profile'} size="lg" busy={saving} onclose={() => (draft = null)}>
	{#if draft}
		{#if !draft.id}<DraftNote draft={autosave} />{/if}
		<form id="cert-form" class="hse-grid2" onsubmit={save} use:validation use:track>
			<label class="hse-field"><span class="req">Employee Name</span><input id="cert-name" bind:value={draft.name} required list="cert-users" data-label="Employee Name" /></label>
			<label class="hse-field"><span class="req">Employee / Contractor ID</span><input id="cert-employee" bind:value={draft.employee} required data-label="Employee / contractor ID" placeholder="e.g. BM00710 or Outsource" /></label>
			<label class="hse-field"><span>Certification Type</span>
				<select bind:value={draft.type}>{#each CERT_TYPES as t (t)}<option value={t}>{t}</option>{/each}</select>
			</label>
			<label class="hse-field"><span>Linked App User (for the Dashboard Card)</span>
				<select bind:value={draft.profileId}>
					<option value="">Match by name</option>
					{#each users as u (u.id)}<option value={u.id}>{u.name}</option>{/each}
				</select>
			</label>
			<label class="hse-field"><span>{draft.type} Registration Number</span><input bind:value={draft.registration} /></label>
			<label class="hse-field"><span>{draft.type} Validity</span><DateInput bind:value={draft.certExpiry} /></label>
			<label class="hse-field"><span>CIDB Validity</span><DateInput bind:value={draft.cidbExpiry} /></label>
			<fieldset class="contract">
				<legend>Employment Contract Date</legend>
				<label class="hse-field"><span>From</span><DateInput id="cert-contract-start" bind:value={draft.contractStart} /></label>
				<label class="hse-field"><span>To</span><DateInput id="cert-contract-end" bind:value={draft.contractEnd} min={draft.contractStart || undefined} /></label>
			</fieldset>
			<datalist id="cert-users">{#each users as u (u.id)}<option value={u.name}></option>{/each}</datalist>
		</form>
	{/if}
	{#snippet footer()}
		<button type="button" class="hse-btn ghost" onclick={() => (draft = null)} disabled={saving}>Cancel</button>
		<button type="submit" form="cert-form" class="hse-btn green" disabled={saving}>{saving ? 'Saving…' : 'Save Record'}</button>
	{/snippet}
</Modal>

<style>
	.big {
		margin: 0 0 10px;
		font-size: 22px;
	}

	.hse-input {
		margin-bottom: 10px;
	}

	.toolbar {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		margin-bottom: 12px;
	}

	.toolbar .hse-btn.green {
		margin-left: auto;
	}

	.sub {
		display: block;
		color: var(--muted);
		font-size: 11.5px;
	}

	.nowrap {
		white-space: nowrap;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		justify-content: center;
	}

	.hse-btn {
		min-width: 90px;
	}

	.badge {
		display: inline-block;
		padding: 5px 9px;
		border-radius: 8px;
		background: var(--mist);
		font-size: 12.5px;
		font-weight: 800;
		white-space: nowrap;
	}

	.badge.ok {
		color: #15803d;
	}

	.badge.warn {
		color: #a16207;
	}

	.badge.bad {
		color: #b91c1c;
	}

	.badge.muted {
		color: var(--muted);
	}

	:global(:root[data-theme='dark']) .badge.ok {
		color: #4ade80;
	}

	:global(:root[data-theme='dark']) .badge.warn {
		color: #fbbf24;
	}

	:global(:root[data-theme='dark']) .badge.bad {
		color: #f87171;
	}

	.contract {
		display: grid;
		grid-column: 1 / -1;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 12px;
		min-width: 0;
		margin: 0;
		padding: 12px 14px 14px;
		border: 1px solid var(--line-soft);
		border-radius: 12px;
	}

	.contract legend {
		padding: 0 6px;
		color: var(--heading);
		font-size: 13px;
		font-weight: 700;
	}

	@media (max-width: 480px) {
		.contract {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	@media (max-width: 640px) {
		.toolbar .hse-btn {
			flex: 1;
		}
	}
</style>