<script>
	import { untrack } from 'svelte';
	import Send from '@lucide/svelte/icons/send';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import DateInput from '$lib/components/hse/DateInput.svelte';
	import PhotoPicker from '$lib/components/hse/PhotoPicker.svelte';
	import SignOffBoxes from '$lib/components/hse/SignOffBoxes.svelte';
	import { FIRST_AID_VITALFOUR, DEFAULT_SIGN, signoffMissing, signoffData } from '$lib/hse/inspection-templates';
	import { hseProfile } from '$lib/hse/context';
	import { mytToday } from '$lib/hse/deadlines';

	/**
	 * @type {{ onsave: (values: any) => Promise<boolean>, disabled?: boolean }}
	 */
	let { onsave, disabled = false } = $props();

	const KEY = 'boilermech-first-aid-templates-v1';
	function readTemplates() {
		try {
			const x = JSON.parse(localStorage.getItem(KEY) || '{}');
			return x && typeof x === 'object' && !Array.isArray(x) ? x : {};
		} catch {
			return {};
		}
	}

	let templates = $state(readTemplates());
	let brand = $state('Vitalfour');
	let type = $state('C');
	let editing = $state(false);
	let rows = $state([]);
	let balances = $state({});
	let replenish = $state({});
	let photos = $state([]);
	let so = $state({});
	let saving = $state(false);
	let meta = $state({ date: mytToday(), inspector: '', reviewer: '', equipment: '', receivedBy: '' });

	$effect(() => {
		const name = $hseProfile?.name;
		if (name) untrack(() => {
			if (!meta.inspector) meta.inspector = name;
		});
	});

	const key = $derived(`${brand.trim().toLowerCase() || 'unspecified'}|${type}`);
	const defaults = $derived(brand.trim().toLowerCase() === 'vitalfour' ? FIRST_AID_VITALFOUR : []);
	const current = $derived(Object.prototype.hasOwnProperty.call(templates, key) ? templates[key] : defaults);
	const list = $derived(editing ? rows : current);

	function resetCounts() {
		editing = false;
		balances = {};
		replenish = {};
	}

	function beginEdit() {
		rows = current.map((x) => ({ ...x }));
		editing = true;
	}

	function saveTemplate() {
		if (rows.some((x) => !String(x.item).trim() || !Number.isFinite(Number(x.qty)) || Number(x.qty) < 0)) {
			alert('Please provide an item name and valid required quantity.');
			return;
		}
		const next = { ...templates, [key]: rows.map((x) => ({ ...x, qty: Number(x.qty) })) };
		try {
			localStorage.setItem(KEY, JSON.stringify(next));
		} catch {
			alert('Could not save the inventory template to this browser.');
			return;
		}
		templates = next;
		resetCounts();
	}

	const shortfall = (x, i) => Math.max(0, Number(x.qty) - Number(balances[i] || 0) - Number(replenish[i] || 0));

	async function submit(event) {
		event.preventDefault();
		if (saving) return;
		if (editing) return alert('Save or cancel inventory edits before submitting.');
		if (!current.length) return alert('Add inventory items for this brand and type first.');
		if (current.some((_, i) => balances[i] === '' || balances[i] == null || Number(balances[i]) < 0)) {
			return alert('Enter the current balance for every item.');
		}
		if (signoffMissing(DEFAULT_SIGN, so)) return alert('Please complete the name and signature for every sign-off box.');
		const checked = current.map((x, i) => ({
			item: x.item,
			category: x.category,
			unit: x.unit,
			required: Number(x.qty),
			balance: Number(balances[i]),
			replenish: Number(replenish[i] || 0),
			shortfall: shortfall(x, i),
			result: shortfall(x, i) === 0 ? 'OK' : 'Not OK'
		}));
		saving = true;
		try {
			const ok = await onsave({
				cat: 'First Aid Kit',
				group: 'Emergency Equipments',
				date: meta.date,
				inspector: meta.inspector,
				reviewer: meta.reviewer,
				equipment: meta.equipment,
				...signoffData(DEFAULT_SIGN, so, meta.date),
				answers: checked,
				details: { brand: brand.trim(), kitType: type, receivedBy: meta.receivedBy },
				yes: checked.filter((x) => x.shortfall === 0).length,
				no: checked.filter((x) => x.shortfall > 0).length,
				photos
			});
			if (ok) {
				balances = {};
				replenish = {};
				so = {};
				photos = [];
			}
		} finally {
			saving = false;
		}
	}
</script>

<form class="fa hse-form" onsubmit={submit}>
	<div class="fa-head">
		<b>First Aid Kit — Monthly Inspection</b>
		<small>Brand- and type-specific inventory. The Vitalfour Types A, B and C start with the same 28-item reference checklist; each brand and type can be edited independently.</small>
	</div>

	<div class="grid2">
		<label class="hse-field">
			<span class="req">Brand</span>
			<input bind:value={brand} required placeholder="e.g. Vitalfour" oninput={resetCounts} />
		</label>
		<label class="hse-field">
			<span>First Aid Kit Type</span>
			<select bind:value={type} onchange={resetCounts}>
				{#each ['A', 'B', 'C'] as t (t)}<option value={t}>Type {t}</option>{/each}
			</select>
		</label>
		<label class="hse-field">
			<span class="req">Inspection Date</span>
			<DateInput bind:value={meta.date} required />
		</label>
		<label class="hse-field">
			<span class="req">Inspected By</span>
			<input bind:value={meta.inspector} required />
		</label>
		<label class="hse-field">
			<span>Reviewed By</span>
			<input bind:value={meta.reviewer} />
		</label>
		<label class="hse-field">
			<span class="req">Kit ID / Location</span>
			<input bind:value={meta.equipment} required />
		</label>
		<label class="hse-field">
			<span>Stock Replenishment Received By</span>
			<input bind:value={meta.receivedBy} />
		</label>
	</div>

	<div class="inv-head">
		<b>Inventory checklist ({list.length} items)</b>
		{#if editing}
			<span class="btns">
				<button type="button" class="hse-btn green sm" onclick={saveTemplate}>Save inventory list</button>
				<button type="button" class="hse-btn ghost sm" onclick={() => (editing = false)}>Cancel</button>
			</span>
		{:else}
			<button type="button" class="hse-btn ghost sm" onclick={beginEdit}><Pencil size={14} /> Edit inventory list</button>
		{/if}
	</div>

	{#if !list.length}
		<p class="hse-notice warn">No inventory template for this brand and type. Click Edit inventory list to add items.</p>
	{:else}
		<div class="hse-table-wrap">
			<table class="hse-table fa-table">
				<thead>
					<tr>
						<th>No.</th><th>Item</th><th>Category</th><th>Required Qty</th><th>Unit</th>
						{#if editing}<th>Action</th>{:else}<th>Balance (B)</th><th>Replenish (R)</th><th>Shortfall</th>{/if}
					</tr>
				</thead>
				<tbody>
					{#each list as x, i (i)}
						<tr>
							<td>{i + 1}</td>
							{#if editing}
								<td><input bind:value={rows[i].item} /></td>
								<td><input bind:value={rows[i].category} /></td>
								<td><input type="number" min="0" step="1" bind:value={rows[i].qty} /></td>
								<td><input bind:value={rows[i].unit} /></td>
								<td>
									<button type="button" class="hse-btn ghost sm" aria-label="Remove item" onclick={() => (rows = rows.filter((_, j) => j !== i))}>
										<Trash2 size={14} />
									</button>
								</td>
							{:else}
								<td data-no-translate>{x.item}</td>
								<td>{x.category}</td>
								<td class="num">{x.qty}</td>
								<td>{x.unit}</td>
								<td><input type="number" min="0" step="1" required bind:value={balances[i]} aria-label="Balance for {x.item}" /></td>
								<td><input type="number" min="0" step="1" bind:value={replenish[i]} aria-label="Replenish for {x.item}" /></td>
								<td class="num" class:short={shortfall(x, i) > 0}>{balances[i] === undefined || balances[i] === '' ? '-' : shortfall(x, i)}</td>
							{/if}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
	{#if editing}
		<button type="button" class="hse-btn ghost sm" onclick={() => (rows = [...rows, { item: '', category: '', qty: 1, unit: 'Pcs' }])}>
			<Plus size={14} /> Add item
		</button>
	{/if}

	<SignOffBoxes roles={DEFAULT_SIGN} bind:value={so} date={meta.date} />
	<PhotoPicker bind:value={photos} />
	<button class="hse-btn navy lg block" disabled={saving || disabled}>
		<Send size={17} /> {saving ? 'Submitting…' : 'Submit First Aid Kit Inspection'}
	</button>
</form>

<style>
	.fa-head {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 14px 16px;
		border: 1px solid var(--line-soft);
		border-radius: 12px;
		background: var(--brand-tint, #eaf5fb);
	}

	.fa-head b {
		color: var(--heading);
		font-size: 16px;
	}

	.fa-head small {
		color: var(--muted);
	}

	.grid2 {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 12px;
	}

	.inv-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 8px;
		color: var(--heading);
	}

	.btns {
		display: flex;
		gap: 8px;
	}

	.fa-table input {
		width: 100%;
		min-width: 70px;
	}

	.short {
		color: var(--danger);
		font-weight: 800;
	}

	@media (max-width: 640px) {
		.grid2 {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>