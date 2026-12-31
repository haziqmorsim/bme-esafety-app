<script>
	import { onMount, tick, untrack } from 'svelte';
	import ClipboardCheck from '@lucide/svelte/icons/clipboard-check';
	import Printer from '@lucide/svelte/icons/printer';
	import Send from '@lucide/svelte/icons/send';
	import Download from '@lucide/svelte/icons/download';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import { requireUser } from '$lib/auth-guard';
	import SubmitTarget from '$lib/components/she/SubmitTarget.svelte';
	import RemarksField from '$lib/components/she/RemarksField.svelte';
	import DraftNote from '$lib/components/she/DraftNote.svelte';
	import { createDraft } from '$lib/she/form-draft.svelte.js';
	import PhotoPicker from '$lib/components/she/PhotoPicker.svelte';
	import DateInput from '$lib/components/she/DateInput.svelte';
	import SignOffBoxes from '$lib/components/she/SignOffBoxes.svelte';
	import FirstAidForm from '$lib/components/she/FirstAidForm.svelte';
	import ChartBox from '$lib/components/she/ChartBox.svelte';
	import TableFilter from '$lib/components/she/TableFilter.svelte';
	import RecordsTable from '$lib/components/she/RecordsTable.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';
	import {
		visibleRecords,
		loadModule,
		loadState,
		loadErrors,
		filterBySite,
		createRecord,
		createRecords,
		updateRecord,
		deleteRecord,
		uploadFiles,
		requireSite,
		remarksPatch,
		photoUrl
	} from '$lib/she/data';
	import { selectedSite, selectedArea, sheProfile, projectList } from '$lib/she/context';
	import { canSee } from '$lib/she/access';
	import {
		INSPECTION_GROUPS,
		SPILL_KIT_STOCK,
		SIGN_ROLES,
		DEFAULT_SIGN,
		TAGGING_PDF,
		GOOD,
		BAD,
		UNIT_TYPES,
		groupOf,
		checklistLabel,
		itemsFor,
		optionsFor,
		needsFit,
		signoffData
	} from '$lib/she/inspection-templates';
	import { groupSheets, sheetHtml, fitSheets, SHEET_STYLES } from '$lib/she/inspection-sheet';
	import { CHARTS } from '$lib/she/metrics';
	import { mytToday } from '$lib/she/deadlines';
	import { formatDMY, formatDMYTime } from '$lib/she/dates';
	import { exportExcel } from '$lib/she/export';
	import { matchesSearch, inDateRange } from '$lib/she/table-filter';
	import { toast } from '$lib/stores/toast';
	import Need from '$lib/components/she/Need.svelte';
	import { validation, validateForm, flagInvalid } from '$lib/validation';

	onMount(async () => {
		if (!(await requireUser())) return;
		loadModule('insp');
	});

	const isAdmin = $derived(canSee('form-charts', $sheProfile));
	const D = $derived({ insp: filterBySite($visibleRecords.insp, $selectedSite, $selectedArea) });
	const canSubmit = $derived($sheProfile?.canSubmit !== false);

	let cat = $state('Chain Pully Block');
	const blankMeta = () => ({ date: mytToday(), inspector: $sheProfile?.name ?? '', reviewer: '' });
	let meta = $state(blankMeta());
	$effect(() => {
		const name = $sheProfile?.name;
		if (name) untrack(() => {
			if (!meta.inspector) meta.inspector = name;
		});
	});

	let unitSeq = 0;
	const newUnit = (equipment = '') => ({ id: ++unitSeq, name: '', equipment, answers: {}, remarks: {}, fit: '' });
	let units = $state([newUnit()]);
	let active = $state(0);
	let formEl = $state();

	let stock = $state({});
	let so = $state({});
	let area = $state('');
	let photos = $state([]);
	let formRemarks = $state('');
	let saving = $state(false);

	const spill = $derived(cat === 'Spill Kit');
	const firstAid = $derived(cat === 'First Aid Kit');
	const items = $derived(itemsFor(cat));
	const options = $derived(optionsFor(cat));
	const fitNeeded = $derived(needsFit(cat));
	const signRoles = $derived(SIGN_ROLES[cat] ?? DEFAULT_SIGN);
	const unitType = $derived(UNIT_TYPES[cat] ?? '');
	const unit = $derived(units[active] ?? units[0]);
	const answeredIn = (u) => items.filter((_, i) => u.answers[i]).length;
	const answered = $derived(answeredIn(unit));
	const progress = $derived(items.length ? Math.round((answered / items.length) * 100) : 0);

	const hasData = (u) => Boolean(u.name || u.equipment || u.fit || Object.keys(u.answers).length || Object.values(u.remarks).some(Boolean));

	function choose(select) {
		if (units.length > 1 && units.some(hasData) && !confirm('Changing the category clears all tabs. Continue?')) {
			select.value = cat;
			return;
		}
		const equipment = unit.equipment;
		cat = select.value;
		units = [newUnit(equipment)];
		active = 0;
		stock = {};
		so = {};
		photos = [];
	}

	function resetForm() {
		units = [newUnit()];
		active = 0;
		stock = {};
		so = {};
		photos = [];
		formRemarks = '';
		meta = { ...meta, reviewer: '' };
	}

	const unsigned = (boxes) => Object.fromEntries(Object.entries(boxes).map(([i, box]) => [i, { ...box, sig: '' }]));

	const autosave = createDraft('inspection', {
		read: () => ({ cat, area, meta, units, active, stock, so: unsigned(so), photos, formRemarks }),
		restore: (v) => {
			cat = v.cat || cat;
			area = v.area ?? '';
			meta = { ...blankMeta(), ...v.meta };
			units = v.units?.length ? v.units : units;
			unitSeq = Math.max(unitSeq, ...units.map((u) => u.id));
			active = Math.min(v.active ?? 0, units.length - 1);
			stock = v.stock ?? {};
			so = v.so ?? {};
			photos = v.photos ?? [];
			formRemarks = v.formRemarks ?? '';
		},
		reset: resetForm
	});
	const track = autosave.track;

	async function addUnit() {
		units.push(newUnit());
		active = units.length - 1;
		await tick();
		document.getElementById(`insp-unit-${units[active].id}`)?.focus();
	}

	function removeUnit(i) {
		if (hasData(units[i]) && !confirm(`Delete the "${units[i].name || `${unitType} ${i + 1}`}" tab and its answers?`)) return;
		units.splice(i, 1);
		if (i < active || active >= units.length) active = Math.max(0, active - 1);
	}

	const incomplete = (u) =>
		!u.name.trim() ||
		!u.equipment.trim() ||
		answeredIn(u) < items.length ||
		(fitNeeded && (!u.fit || (u.fit === 'Fit' && items.some((_, i) => BAD.includes(u.answers[i])))));

	const fitConflict = 'Status cannot be Fit while an inspection item failed. Select Unfit or correct the item.';

	async function unitsReady() {
		const bad = units.findIndex(incomplete);
		if (bad >= 0) {
			active = bad;
			await tick();
			if (validateForm(formEl)) flagInvalid('#insp-fit', fitConflict);
			return false;
		}
		const numbers = units.map((u) => u.equipment.trim().toLowerCase());
		const repeat = numbers.findIndex((n, i) => numbers.indexOf(n) !== i);
		if (repeat >= 0) {
			active = repeat;
			await tick();
			return flagInvalid('#insp-equipment', `Tab ${numbers.indexOf(numbers[repeat]) + 1} already uses this Equipment Name / Number.`);
		}
		return true;
	}

	async function save(values) {
		requireSite($selectedSite);
		saving = true;
		try {
			const photoPaths = await uploadFiles('insp', values.photos ?? []);
			const record = await createRecord('insp', { ...values, site: $selectedSite, area, photoPaths });
			toast.success(`Inspection submitted: ${record.yes} OK, ${record.no} not OK${record.na ? `, ${record.na} N/A` : ''}.`);
			return true;
		} catch (error) {
			toast.error(error?.message ?? String(error));
			return false;
		} finally {
			saving = false;
		}
	}

	async function saveUnits(shared) {
		requireSite($selectedSite);
		saving = true;
		try {
			const photoPaths = await uploadFiles('insp', photos);
			const groupId = units.length > 1 ? crypto.randomUUID() : '';
			const created = await createRecords(
				'insp',
				units.map((u, i) => ({
					...shared,
					equipment: u.equipment.trim(),
					fit: fitNeeded ? u.fit : '',
					answers: items.map((item, n) => ({ item, result: u.answers[n], remarks: u.remarks[n] || '' })),
					details: { unitType, unit: u.name.trim(), groupId, unitNo: i + 1 },
					site: $selectedSite,
					area,
					photoPaths,
					formRemarks
				}))
			);
			const total = (key) => created.reduce((sum, r) => sum + r[key], 0);
			const na = total('na');
			const what = created.length > 1 ? `${created.length} ${unitType.toLowerCase()}s submitted` : 'Inspection submitted';
			toast.success(`${what}: ${total('yes')} OK, ${total('no')} not OK${na ? `, ${na} N/A` : ''}.`);
			return true;
		} catch (error) {
			toast.error(error?.message ?? String(error));
			return false;
		} finally {
			saving = false;
		}
	}

	function finish() {
		resetForm();
		autosave.clear();
	}

	async function submit(event) {
		event.preventDefault();
		if (saving) return;
		try {
			requireSite($selectedSite);
		} catch (e) {
			toast.error(e.message);
			return;
		}
		if (spill) {
			const inventory = SPILL_KIT_STOCK.map(([item, required], i) => ({
				item,
				required,
				balance: Number(stock[i].balance),
				replenish: Number(stock[i].replenish)
			}));
			const ok = await save({
				...meta,
				equipment: unit.equipment,
				cat,
				group: groupOf(cat),
				...signoffData(signRoles, so, meta.date),
				inventory,
				answers: inventory.map((x) => ({ item: x.item, result: x.balance >= x.required ? 'OK' : 'Not OK', remarks: `Balance ${x.balance} / required ${x.required}; replenish ${x.replenish}` })),
				yes: inventory.filter((x) => x.balance >= x.required).length,
				no: inventory.filter((x) => x.balance < x.required).length,
				photos,
				formRemarks
			});
			if (ok) finish();
			return;
		}
		const shared = { ...meta, cat, group: groupOf(cat), ...signoffData(signRoles, so, meta.date) };
		if (unitType) {
			if (!(await unitsReady())) return;
			if (await saveUnits(shared)) finish();
			return;
		}
		if (fitNeeded && unit.fit === 'Fit' && items.some((_, i) => BAD.includes(unit.answers[i]))) {
			return flagInvalid('#insp-fit', fitConflict);
		}
		const ok = await save({
			...shared,
			equipment: unit.equipment,
			fit: fitNeeded ? unit.fit : '',
			answers: items.map((item, i) => ({ item, result: unit.answers[i], remarks: unit.remarks[i] || '' })),
			photos,
			formRemarks
		});
		if (ok) finish();
	}

	let query = $state('');
	let from = $state('');
	let to = $state('');
	let managePage = $state(1);
	const managed = $derived(
		D.insp.filter((r) => inDateRange(r.date, from, to) && matchesSearch([checklistLabel(r.cat), r.cat, r.site, r.unit, r.equipment, r.inspector, r.fit, r.date], query))
	);
	let draft = $state(null);
	let busy = $state(false);

	function startEdit(r) {
		draft = {
			id: r.id,
			cat: r.cat,
			date: r.date,
			equipment: r.equipment,
			unitType: r.unitType || UNIT_TYPES[r.cat] || '',
			unit: r.unit,
			details: r.details,
			inspector: r.inspector,
			reviewer: r.reviewer,
			formRemarks: r.formRemarks,
			oldRemarks: r.formRemarks,
			fit: r.fit,
			hadFit: Boolean(r.fit),
			answers: (r.answers ?? []).map((a) => ({ ...a }))
		};
	}

	async function saveEdit(event) {
		event.preventDefault();
		if (!draft || busy) return;
		const yes = draft.answers.filter((a) => GOOD.includes(a.result)).length;
		const no = draft.answers.filter((a) => BAD.includes(a.result)).length;
		if (draft.fit === 'Fit' && no) return flagInvalid('#insp-edit-fit', 'Status cannot be Fit while an inspection item failed.');
		busy = true;
		try {
			await updateRecord(
				'insp',
				draft.id,
				{
					inspection_date: draft.date,
					equipment: draft.equipment || null,
					...(draft.unitType ? { details: { ...draft.details, unitType: draft.unitType, unit: draft.unit.trim() } } : {}),
					inspector: draft.inspector || null,
					reviewer: draft.reviewer || null,
					fit_status: draft.fit || null,
					...remarksPatch(draft.formRemarks, draft.oldRemarks),
					answers: draft.answers,
					yes_count: yes,
					no_count: no,
					na_count: draft.answers.filter((a) => a.result === 'N/A').length,
					score: yes + no ? Math.round((yes / (yes + no)) * 100) : null,
					updated_at: new Date().toISOString(),
					updated_by_name: $sheProfile?.name ?? null
				},
				'Corrected inspection'
			);
			toast.success('Inspection record updated.');
			draft = null;
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			busy = false;
		}
	}

	async function remove(r) {
		if (!confirm('Delete this inspection record?')) return;
		try {
			await deleteRecord('insp', r.id);
			toast.success('Inspection record deleted.');
		} catch (error) {
			toast.error(error?.message ?? String(error));
		}
	}

	let exCat = $state('');
	let exMonth = $state('');
	let exSite = $state('');
	const exCats = $derived([...new Set(D.insp.map((r) => r.cat))].sort());
	const exSites = $derived([...new Set(($visibleRecords.insp ?? []).map((r) => r.site).filter(Boolean))].sort());
	const exRows = $derived(
		($visibleRecords.insp ?? [])
			.filter((r) => (!exCat || r.cat === exCat) && (!exSite || r.site === exSite) && (!exMonth || String(r.date).startsWith(exMonth)))
			.sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.groupId.localeCompare(b.groupId) || a.unitNo - b.unitNo)
	);

	const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

	async function picturesOf(list) {
		const unique = new Map(list.flatMap((r) => r.photos ?? []).filter((p) => !/\.pdf$/i.test(p.path)).map((p) => [p.path, p]));
		return (await Promise.all([...unique.values()].slice(0, 4).map((p) => photoUrl(p)))).filter(Boolean);
	}

	async function templateHtml(list) {
		const r = list[0];
		const pics = await picturesOf(list);
		if (UNIT_TYPES[r.cat]) return sheetHtml(list, { projectId: $projectList.find((p) => p.name === r.site)?.code, pictures: pics });
		const rows = (r.answers ?? [])
			.map((a, i) => `<tr><td>${i + 1}</td><td>${esc(a.item)}</td><td class="c">${esc(a.result)}</td><td>${esc(a.remarks ?? '')}</td></tr>`)
			.join('');
		const sign = (r.signoff ?? [])
			.map((s) => `<td><b>${esc(s.title)}</b> (${esc(s.role)})<br>${r.signatures?.[s.title] ? `<img src="${esc(r.signatures[s.title])}">` : '<div class="blank"></div>'}<br>Name: ${esc(s.name)}<br>Date: ${esc(formatDMY(s.date))}</td>`)
			.join('');
		return `<section><header><img src="/images/bme-logo.png"><div><h1>${esc(checklistLabel(r.cat))} — Inspection Checklist</h1><small>${esc(r.group || '')}</small></div></header>
<table class="meta"><tr><th>Project / Site</th><td>${esc(r.site)}</td><th>Date</th><td>${esc(formatDMY(r.date))}</td></tr>
<tr><th>Equipment Name / Number</th><td>${esc(r.equipment)}</td><th>Status</th><td>${esc(r.fit || '-')}</td></tr>
<tr><th>Inspected By</th><td>${esc(r.inspector)}</td><th>Reviewed By</th><td>${esc(r.reviewer || '-')}</td></tr></table>
<table class="items"><thead><tr><th>No.</th><th>Item</th><th>Result</th><th>Remarks</th></tr></thead><tbody>${rows}</tbody></table>
${r.formRemarks ? `<p><b>Remarks:</b> ${esc(r.formRemarks)}</p>` : ''}
${sign ? `<table class="sign"><tr>${sign}</tr></table>` : ''}
${pics.length ? `<div class="pics">${pics.map((u) => `<img src="${esc(u)}">`).join('')}</div>` : ''}
<footer>Submitted by ${esc(r.by)} · ${esc(formatDMYTime(r.createdAt))}${r.updatedBy ? ` · amended by ${esc(r.updatedBy)}` : ''}</footer></section>`;
	}

	async function exportTemplates() {
		if (!exRows.length) return toast.error('No inspection records match the selected filters.');
		const w = window.open('', '_blank');
		if (!w) return toast.error('Allow pop-ups to export PDF.');
		const parts = await Promise.all(groupSheets(exRows).map(templateHtml));
		w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>SHE Inspection Checklists</title><style>
@page{size:A4;margin:10mm}body{font:10pt Arial,Helvetica,sans-serif;color:#111;margin:0}
.bar{padding:10px;text-align:center;background:#eef3f8}.bar button{padding:8px 16px;background:#073b70;color:#fff;border:0;border-radius:6px;font-weight:700}
section{padding:10mm;page-break-after:always}header{display:flex;gap:12px;align-items:center;border-bottom:2px solid #073b70;padding-bottom:6px;margin-bottom:8px}
header img{width:70px}h1{font-size:14pt;color:#073b70;margin:0}table{border-collapse:collapse;width:100%;margin:6px 0}
th,td{border:1px solid #999;padding:4px 6px;text-align:left;vertical-align:top}th{background:#e7eef6}.c{text-align:center;font-weight:700}
.sign td{width:33%}.sign img{max-width:180px;max-height:60px}.blank{height:50px}.pics img{width:45%;margin:4px;border:1px solid #ccc}
footer{font-size:8pt;color:#555;margin-top:6px}section:last-of-type{page-break-after:auto}@media print{.bar{display:none}}${SHEET_STYLES}
</style></head><body><div class="bar"><button onclick="print()">Print / Save as PDF</button> &nbsp; ${parts.length} checklist(s), ${exRows.length} inspection(s)</div>${parts.join('')}</body></html>`);
		w.document.close();
		fitSheets(w.document);
	}

	let exporting = $state(false);
	async function exportAll() {
		exporting = true;
		try {
			await exportExcel(D.insp.map((r) => ({ _module: 'SHE Inspection', ...r })), `Boilermech-SHE-Inspection-${mytToday()}`);
		} finally {
			exporting = false;
		}
	}
</script>

<div class="hse-page">
	{#if !canSubmit}
		<p class="hse-notice warn">Your SHE role is Viewer, so you can read records but not submit them.</p>
	{/if}

	{#if !firstAid}<DraftNote draft={autosave} signed />{/if}

	<section class="hse-card accent hse-form" use:track>
		<h2 class="hse-card-title"><ClipboardCheck size={18} /> New Inspection</h2>
		<SubmitTarget bind:area />
		<label class="hse-field wide">
			<span class="req">Inspection Category</span>
			<select value={cat} onchange={(e) => choose(e.currentTarget)}>
				{#each Object.entries(INSPECTION_GROUPS) as [group, list] (group)}
					<optgroup label={group === 'Personal Protective Equipment (PPE)' ? 'PPE' : group}>
						{#each list as c (c)}<option value={c}>{checklistLabel(c)}</option>{/each}
					</optgroup>
				{/each}
			</select>
		</label>

		{#if firstAid}
			<FirstAidForm onsave={(v) => save(v)} disabled={!canSubmit} />
		{:else}
			<form class="hse-form" bind:this={formEl} onsubmit={submit} use:validation>
				{#if TAGGING_PDF[cat]}
					<div class="hse-doc">
						<span>Tagging</span>
						<a class="hse-btn navy" href={TAGGING_PDF[cat]} download aria-label="Download Tagging (PDF)" title="Download Tagging (PDF)"><Printer size={16} /> PDF</a>
					</div>
				{/if}

				<div class="hse-grid2">
					<label class="hse-field"><span class="req">Inspection Date</span><DateInput bind:value={meta.date} required /></label>
					<label class="hse-field"><span class="req">Inspected By</span><input bind:value={meta.inspector} required /></label>
					<label class="hse-field"><span>Reviewed By</span><input bind:value={meta.reviewer} /></label>
					{#key unit.id}
						<label class="hse-field">
							<span class="req">Equipment Name / Number</span>
							<input id="insp-equipment" bind:value={units[active].equipment} required />
							{#if unitType && units.length > 1}
								<small class="hse-hint">For {unit.name.trim() || `tab ${active + 1}`} only</small>
							{/if}
						</label>
					{/key}
				</div>

				{#if spill}
					<p class="hse-notice warn">Monthly replenishment is mandatory. Quantity must not be less than required.</p>
					<div class="hse-table-wrap">
						<table class="hse-table">
							<thead><tr><th>Item</th><th>Required</th><th>Balance</th><th>Replenish</th></tr></thead>
							<tbody>
								{#each SPILL_KIT_STOCK as [item, qty], i (item)}
									<tr>
										<td>{item}</td>
										<td class="num">{qty}</td>
										<td><input type="number" min="0" step="1" required value={stock[i]?.balance ?? ''} oninput={(e) => (stock = { ...stock, [i]: { ...stock[i], balance: e.currentTarget.value } })} aria-label="Balance for {item}" /></td>
										<td><input type="number" min="0" step="1" required value={stock[i]?.replenish ?? ''} oninput={(e) => (stock = { ...stock, [i]: { ...stock[i], replenish: e.currentTarget.value } })} aria-label="Replenish for {item}" /></td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{:else}
					{#if unitType}
						<div class="unit-bar">
							<div class="unit-tabs">
								{#each units as u, i (u.id)}
									<div class="unit-tab" class:on={i === active}>
										<div class="unit-head">
											<input
												id="insp-unit-{u.id}"
												bind:value={u.name}
												required
												placeholder="{unitType} Name"
												aria-label="{unitType} Name, tab {i + 1}"
												aria-current={i === active ? 'true' : undefined}
												data-message="Enter the {unitType.toLowerCase()} name."
												autocomplete="off"
												onfocus={(e) => {
													active = i;
													e.currentTarget.closest('.unit-tab').scrollIntoView({ block: 'nearest', inline: 'nearest' });
												}}
												onkeydown={(e) => e.key === 'Enter' && e.preventDefault()}
											/>
											{#if units.length > 1}
												<button type="button" class="unit-remove" onclick={() => removeUnit(i)} aria-label="Delete tab {i + 1}"><X size={14} /></button>
											{/if}
										</div>
										<button type="button" class="unit-count" onclick={() => (active = i)} aria-label="Open tab {i + 1}">
											{answeredIn(u)}/{items.length} Answered
										</button>
									</div>
								{/each}
							</div>
							<button type="button" class="unit-add" onclick={addUnit} aria-label="Add another {unitType.toLowerCase()}" title="Add another {unitType.toLowerCase()}"><Plus size={18} /></button>
						</div>
					{/if}

					{#key unit.id}
					<div class="progress-row">
						<div class="progress" role="progressbar" aria-valuenow={progress} aria-valuemin="0" aria-valuemax="100">
							<span style="width:{progress}%"></span>
						</div>
						<span class="hse-hint">{answered}/{items.length} Answered</span>
						<button type="button" class="hse-link-btn" onclick={() => (units[active].answers = Object.fromEntries(items.map((_, i) => [i, options[0]])))}>All {options[0]}</button>
					</div>

					<ol class="items">
						{#each items as item, i (cat + i)}
							<li id="item-{i}" class:done={unit.answers[i]}>
								<Need ok={Boolean(unit.answers[i])} label="Item {i + 1}" message="Select a result for item {i + 1}." />
								<span class="q">{i + 1}. {item}</span>
								<span class="hse-choice">
									{#each options as o (o)}
										<button type="button" class:on={unit.answers[i] === o} class:no={BAD.includes(o)} aria-pressed={unit.answers[i] === o} onclick={() => (units[active].answers = { ...unit.answers, [i]: o })}>{o}</button>
									{/each}
								</span>
								<input class="hse-input remark" placeholder="Remarks" value={unit.remarks[i] ?? ''} oninput={(e) => (units[active].remarks = { ...unit.remarks, [i]: e.currentTarget.value })} />
							</li>
						{/each}
					</ol>

					{#if fitNeeded}
						<label class="hse-field">
							<span class="req">Status</span>
							<select id="insp-fit" bind:value={units[active].fit} required data-label="Status">
								<option value="">Select status</option>
								<option value="Fit">Fit</option>
								<option value="Unfit">Unfit</option>
							</select>
						</label>
					{/if}
					{/key}
				{/if}

				<SignOffBoxes roles={signRoles} bind:value={so} date={meta.date} />
				<PhotoPicker bind:value={photos} />
				<RemarksField bind:value={formRemarks} id="insp-remarks" draft={autosave} />
				<button class="hse-btn navy lg block" disabled={saving || !canSubmit}>
					<Send size={17} /> {saving ? 'Submitting…' : units.length > 1 ? `Submit ${units.length} Inspections` : 'Submit Inspection'}
				</button>
			</form>
		{/if}
	</section>

	{#if isAdmin}
		<section class="hse-card">
			<ChartBox build={(P) => CHARTS.insp(D, P)[0]} height={300} label="Inspections by checklist" />
		</section>

		<section class="hse-card">
			<div class="hse-table-head">
				<h3 class="hse-card-title">Recent Records</h3>
				<TableFilter bind:query bind:from bind:to placeholder="Search inspections" dateLabel="Inspection Date" onchange={() => (managePage = 1)} />
			</div>
			<div class="manage">
				{#each pageSlice(managed, managePage, 12) as r (r.id)}
					<div class="hse-list-row">
						<div>
							<strong>{checklistLabel(r.cat)}</strong>
							<p>{[formatDMY(r.date), r.site, r.unit, r.equipment].filter(Boolean).join(' · ')}{r.fit ? ` · ${r.fit}` : ''}{r.updatedBy ? ` · amended by ${r.updatedBy}` : ''}</p>
						</div>
						<span class="row-actions">
							<button type="button" class="hse-btn navy sm" onclick={() => startEdit(r)}><Pencil size={14} /> Edit</button>
							<button type="button" class="hse-btn red sm" onclick={() => remove(r)}><Trash2 size={14} /> Delete</button>
						</span>
					</div>
				{:else}
					<p class="hse-empty">{$loadState.insp === 'ready' ? 'No inspection records match.' : 'Loading…'}</p>
				{/each}
			</div>
			<Pagination bind:page={managePage} totalItems={managed.length} pageSize={12} />

			<div class="export">
				<b>Export Checklists in Template Format (PDF)</b>
				<div class="export-grid">
					<label class="hse-field"><span>Checklist</span>
						<select bind:value={exCat}><option value="">All</option>{#each exCats as c (c)}<option value={c}>{checklistLabel(c)}</option>{/each}</select>
					</label>
					<label class="hse-field"><span>Month</span><input type="month" bind:value={exMonth} /></label>
					<label class="hse-field"><span>Site</span>
						<select bind:value={exSite}><option value="">All</option>{#each exSites as s (s)}<option value={s}>{s}</option>{/each}</select>
					</label>
				</div>
				<div class="export-actions">
					<span class="hse-hint">{exRows.length} record(s) selected</span>
					<button type="button" class="hse-btn navy" disabled={!exRows.length} onclick={exportTemplates} aria-label="Export Checklist (PDF template)" title="Export Checklist (PDF template)"><Printer size={16} /> PDF</button>
					<button type="button" class="hse-btn green" disabled={exporting || !D.insp.length} onclick={exportAll}><Download size={16} /> Excel</button>
				</div>
			</div>
		</section>
	{:else}
		<RecordsTable
			rows={D.insp}
			loading={$loadState.insp !== 'ready'}
			error={$loadErrors.insp}
			exportName="SHE Inspection"
			cols={[
				{ key: 'cat', label: 'Checklist', clip: true, format: (r) => checklistLabel(r.cat), sub: (r) => [r.unit, r.equipment].filter(Boolean).join(' · ') },
				{ key: 'date', label: 'Date' },
				{ key: 'inspector', label: 'Inspector' },
				{ key: 'fit', label: 'Status' },
				{ key: 'yes', label: 'OK', type: 'num' },
				{ key: 'no', label: 'Not OK', type: 'num' },
				{ key: 'formRemarks', label: 'Remarks', clip: true },
				{ key: 'photos', label: 'Attachment(s)', type: 'photo' }
			]}
		/>
	{/if}
</div>

<Modal open={Boolean(draft)} title={draft ? `Edit ${checklistLabel(draft.cat)}` : ''} size="lg" busy={busy} onclose={() => (draft = null)}>
	{#if draft}
		<form id="insp-edit" class="hse-form" onsubmit={saveEdit} use:validation>
			<div class="hse-grid2">
				<label class="hse-field"><span class="req">Inspection Date</span><DateInput bind:value={draft.date} required /></label>
				{#if draft.unitType}
					<label class="hse-field"><span>{draft.unitType} Name</span><input bind:value={draft.unit} /></label>
				{/if}
				<label class="hse-field"><span>Equipment Name / Number</span><input bind:value={draft.equipment} /></label>
				<label class="hse-field"><span>Inspected By</span><input bind:value={draft.inspector} /></label>
				<label class="hse-field"><span>Reviewed By</span><input bind:value={draft.reviewer} /></label>
				{#if draft.hadFit || needsFit(draft.cat)}
					<label class="hse-field"><span>Status</span>
						<select id="insp-edit-fit" bind:value={draft.fit}>{#if !draft.hadFit}<option value="">Not recorded</option>{/if}<option value="Fit">Fit</option><option value="Unfit">Unfit</option></select>
					</label>
				{/if}
			</div>
			<ol class="items edit">
				{#each draft.answers as a, i (i)}
					<li>
						<span class="q">{i + 1}. {a.item}</span>
						{#if draft.cat === 'Spill Kit' || draft.cat === 'First Aid Kit'}
							<span class="hse-hint">{a.result}{a.remarks ? ` · ${a.remarks}` : ''}</span>
						{:else}
							<select bind:value={a.result} aria-label="Result for item {i + 1}">
								{#each [...new Set([...optionsFor(draft.cat), a.result])] as o (o)}<option value={o}>{o}</option>{/each}
							</select>
							<input class="hse-input remark" placeholder="Remarks" bind:value={a.remarks} />
						{/if}
					</li>
				{/each}
			</ol>
			<RemarksField bind:value={draft.formRemarks} id="insp-edit-remarks" />
		</form>
	{/if}
	{#snippet footer()}
		<button type="button" class="hse-btn ghost" onclick={() => (draft = null)} disabled={busy}>Cancel</button>
		<button type="submit" form="insp-edit" class="hse-btn navy" disabled={busy}>{busy ? 'Saving…' : 'Save Correction'}</button>
	{/snippet}
</Modal>

<style>
	.unit-bar {
		display: flex;
		align-items: flex-start;
		gap: 6px;
		border-bottom: 2px solid var(--line-soft);
	}

	.unit-tabs {
		display: flex;
		flex: 0 1 auto;
		flex-wrap: wrap;
		gap: 6px;
		min-width: 0;
	}

	.unit-tab {
		display: flex;
		flex-direction: column;
		width: 210px;
		min-width: 150px;
		margin-bottom: -2px;
		padding: 6px 6px 4px;
		border: 1px solid var(--line-soft);
		border-bottom: 2px solid var(--line-soft);
		border-radius: 10px 10px 0 0;
		background: var(--surface-alt);
	}

	.unit-tab.on {
		border-color: var(--line);
		border-bottom-color: var(--bm-blue);
		background: var(--surface-tint);
	}

	.unit-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px;
	}

	.unit-head input {
		flex: 1;
		width: 0;
		min-width: 0;
		min-height: 36px;
		padding: 0 8px;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: var(--surface);
		color: var(--ink);
		font-weight: 700;
	}

	.unit-head :global(input[aria-invalid='true']) {
		border-color: var(--danger);
	}

	.unit-head :global(.field-error) {
		order: 1;
		flex-basis: 100%;
		margin: 0;
	}

	.unit-remove,
	.unit-add,
	.unit-count {
		border: 0;
		background: none;
		color: var(--muted);
		cursor: pointer;
	}

	.unit-remove {
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border-radius: 8px;
	}

	.unit-remove:hover {
		background: var(--mist-2);
		color: var(--danger);
	}

	.unit-count {
		align-self: flex-start;
		padding: 3px 2px 0;
		font-size: 12px;
	}

	.unit-add {
		display: grid;
		place-items: center;
		flex: 0 0 40px;
		height: 40px;
		margin-top: 6px;
		border: 1px dashed var(--line);
		border-radius: 10px;
		color: var(--bm-blue);
	}

	.unit-add:hover {
		background: var(--surface-tint);
	}

	@media (max-width: 640px) {
		.unit-tabs {
			flex: 1;
			flex-wrap: nowrap;
			overflow-x: auto;
		}

		.unit-tab {
			flex: 0 0 170px;
			margin-bottom: 0;
		}
	}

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
		margin: 0;
		padding: 0;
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

	.items li :global(.field-error) {
		flex-basis: 100%;
		margin: 0;
	}

	.items li:has(> :global([data-guard][aria-invalid='true'])) {
		border-color: var(--danger);
		border-left-color: var(--danger);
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

	.remark {
		flex-basis: 100%;
		min-height: 40px;
	}

	@media (max-width: 767px) {
		input.remark {
			min-height: 44px;
		}
	}

	.items.edit select {
		min-height: 36px;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: var(--surface);
		color: var(--ink);
	}

	.manage {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin: 12px 0;
	}

	.row-actions {
		display: flex;
		gap: 8px;
	}

	.export {
		display: flex;
		flex-direction: column;
		gap: 10px;
		margin-top: 16px;
		padding-top: 14px;
		border-top: 1px solid var(--line-soft);
	}

	.export b {
		color: var(--heading);
		font-size: 14px;
	}

	.export-grid {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 10px;
	}

	.export-actions {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		flex-wrap: wrap;
		gap: 10px;
	}

	@media (max-width: 640px) {
		.export-grid {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	@media (max-width: 640px) {
		.export-actions .hse-hint,
		.export-actions .hse-btn {
			width: 100%;
		}
	}
</style>