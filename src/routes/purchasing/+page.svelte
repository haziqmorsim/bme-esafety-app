<script>
	import { onMount } from 'svelte';
	import ShoppingCart from '@lucide/svelte/icons/shopping-cart';
	import BedDouble from '@lucide/svelte/icons/bed-double';
	import Download from '@lucide/svelte/icons/download';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import Paperclip from '@lucide/svelte/icons/paperclip';
	import Send from '@lucide/svelte/icons/send';
	import { requireUser } from '$lib/auth-guard';
	import RemarksField from '$lib/components/she/RemarksField.svelte';
	import DraftNote from '$lib/components/she/DraftNote.svelte';
	import { createDraft } from '$lib/she/form-draft.svelte.js';
	import DateInput from '$lib/components/she/DateInput.svelte';
	import TableFilter from '$lib/components/she/TableFilter.svelte';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';
	import { projectList } from '$lib/she/context';
	import { loadProjects, personOf } from '$lib/she/projects';
	import { photoUrl } from '$lib/she/data';
	import { formatDMY } from '$lib/she/dates';
	import {
		PAYMENT,
		DELIVERY,
		ACCOMMODATION,
		TENANCY,
		money,
		purchases,
		tenancies,
		purchasingState,
		purchasingError,
		loadPurchasing,
		savePurchase,
		saveTenancy,
		removeRecord,
		exportPurchasing
	} from '$lib/she/purchasing';
	import { matchesSearch, inDateRange } from '$lib/she/table-filter';
	import { toast } from '$lib/stores/toast';
	import { validation, flagInvalid } from '$lib/validation';

	onMount(async () => {
		if (!(await requireUser())) return;
		loadProjects();
		loadPurchasing();
	});

	let tab = $state('purchase');
	const projectNames = $derived([...new Set($projectList.map((p) => p.name).filter(Boolean))].sort());
	function sssFor(projectName) {
		const list = $projectList.filter((p) => !projectName || p.name === projectName);
		return [...new Set(list.flatMap((p) => [personOf(p, 'site_safety_supervisor').name, ...(p.additional ?? []).map((a) => a.name)]).filter(Boolean))].sort();
	}

	const blankPurchase = () => ({
		item: '',
		quantity: 1,
		unitPrice: '',
		totalAmount: '',
		deliveryCharge: '',
		supplier: '',
		paymentStatus: 'Unpaid',
		paymentDate: '',
		deliveryStatus: 'Pending',
		receiveDate: '',
		project: '',
		sss: '',
		formRemarks: ''
	});
	let purchase = $state(blankPurchase());
	let editPurchase = $state(null);
	let savingP = $state(false);
	const purchaseDraft = createDraft('purchase', {
		enabled: () => !editPurchase,
		read: () => ({ purchase }),
		restore: (v) => (purchase = { ...blankPurchase(), ...v.purchase }),
		reset: () => (purchase = blankPurchase())
	});
	const trackPurchase = purchaseDraft.track;
	const lineTotal = $derived((Number(purchase.quantity) || 0) * (Number(purchase.unitPrice) || 0));

	async function submitPurchase(event) {
		event.preventDefault();
		if (savingP) return;
		if (!(Number(purchase.quantity) > 0)) return flagInvalid('#pur-qty', 'Quantity must be more than 0.');
		savingP = true;
		try {
			await savePurchase($state.snapshot(purchase), editPurchase);
			toast.success(editPurchase ? 'Purchase updated.' : 'Purchase submitted.');
			purchase = blankPurchase();
			if (!editPurchase) purchaseDraft.clear();
			editPurchase = null;
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			savingP = false;
		}
	}

	let search = $state('');
	let pFrom = $state('');
	let pTo = $state('');
	let payFilter = $state('All');
	let pPage = $state(1);
	const pVisible = $derived(
		$purchases.filter(
			(r) =>
				(payFilter === 'All' || r.paymentStatus === payFilter) &&
				inDateRange(r.paymentDate || r.receiveDate || r.createdAt, pFrom, pTo) &&
				matchesSearch([r.item, r.supplier, r.project, r.sss, r.paymentStatus, r.deliveryStatus], search)
		)
	);
	const amount = (r) => (Number(r.totalAmount) || 0) + (Number(r.deliveryCharge) || 0);
	const totalSpend = $derived($purchases.reduce((a, r) => a + amount(r), 0));
	const paid = $derived($purchases.filter((r) => r.paymentStatus === 'Paid').reduce((a, r) => a + amount(r), 0));
	const unpaid = $derived(totalSpend - paid);
	const received = $derived($purchases.filter((r) => r.deliveryStatus === 'Received').length);
	const pendingDelivery = $derived($purchases.length - received);

	const blankTenancy = () => ({ project: '', sss: '', type: '', monthlyRental: '', deposit: '', startDate: '', endDate: '', status: 'Open', agreement: null, formRemarks: '' });
	let tenancy = $state(blankTenancy());
	let editTenancy = $state(null);
	let agreementFile = $state(null);
	let savingT = $state(false);

	const tenancyDraft = createDraft('tenancy', {
		enabled: () => !editTenancy,
		read: () => ({ tenancy, agreementFile }),
		restore: (v) => {
			tenancy = { ...blankTenancy(), ...v.tenancy };
			agreementFile = v.agreementFile ?? null;
		},
		reset: () => {
			tenancy = blankTenancy();
			agreementFile = null;
		}
	});
	const trackTenancy = tenancyDraft.track;

	function pickAgreement(event) {
		const f = event.currentTarget.files?.[0];
		event.currentTarget.value = '';
		if (!f) return;
		if (!/\.(pdf|png|jpe?g|webp)$/i.test(f.name) || f.size > 8 * 1024 * 1024) return toast.error('Upload a PDF or image file (maximum 8 MB).');
		agreementFile = f;
	}

	async function submitTenancy(event) {
		event.preventDefault();
		if (savingT) return;
		if (tenancy.startDate && tenancy.endDate && tenancy.endDate < tenancy.startDate) {
			return flagInvalid('#ten-end', 'Check-out date cannot be earlier than check-in date.');
		}
		savingT = true;
		try {
			await saveTenancy($state.snapshot(tenancy), editTenancy, agreementFile);
			toast.success(editTenancy ? 'Tenancy updated.' : 'Tenancy submitted.');
			tenancy = blankTenancy();
			agreementFile = null;
			if (!editTenancy) tenancyDraft.clear();
			editTenancy = null;
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			savingT = false;
		}
	}

	let taSearch = $state('');
	let tFrom = $state('');
	let tTo = $state('');
	let tPage = $state(1);
	const tVisible = $derived(
		$tenancies.filter((r) => inDateRange(r.startDate, tFrom, tTo) && matchesSearch([r.project, r.sss, r.type, r.status], taSearch))
	);
	const open = $derived($tenancies.filter((r) => r.status === 'Open'));
	const rent = $derived(open.reduce((a, r) => a + (Number(r.monthlyRental) || 0), 0));
	const deposits = $derived($tenancies.reduce((a, r) => a + (Number(r.deposit) || 0), 0));

	let formEl = $state();
	function edit(kind, r) {
		if (kind === 'purchase') {
			purchase = { ...blankPurchase(), ...r, oldRemarks: r.formRemarks };
			editPurchase = r.id;
			tab = 'purchase';
		} else {
			tenancy = { ...blankTenancy(), ...r, oldRemarks: r.formRemarks };
			editTenancy = r.id;
			agreementFile = null;
			tab = 'tenancy';
		}
		setTimeout(() => formEl?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
	}

	async function remove(kind, r) {
		if (!confirm('Permanently delete this record?')) return;
		try {
			await removeRecord(kind, r.id);
			toast.success('Record deleted.');
		} catch (error) {
			toast.error(error?.message ?? String(error));
		}
	}

	async function openAgreement(a) {
		const url = await photoUrl({ bucket: 'hse_uploads', path: a.path });
		if (url) window.open(url, '_blank', 'noopener');
		else toast.error('The file is not available.');
	}

	const pct = (v, max) => (max ? Math.max(0, Math.min(100, (v / max) * 100)) : 0);
</script>

{#snippet meter(label, value, max, sub)}
	<div class="meter">
		<div class="meter-head"><span>{label}</span><b>{sub}</b></div>
		<div class="meter-track"><span style="width:{pct(value, max)}%"></span></div>
	</div>
{/snippet}

<div class="hse-page pur">
	{#if $purchasingError}<p class="hse-notice danger">{$purchasingError}</p>{/if}

	<div class="hse-tabs tabs" role="tablist">
		<button type="button" role="tab" class:on={tab === 'purchase'} aria-selected={tab === 'purchase'} onclick={() => (tab = 'purchase')}><ShoppingCart size={16} /> Purchase Management</button>
		<button type="button" role="tab" class:on={tab === 'tenancy'} aria-selected={tab === 'tenancy'} onclick={() => (tab = 'tenancy')}><BedDouble size={16} /> Tenancy & Accommodation</button>
	</div>

	{#if tab === 'purchase'}
		<div class="hse-kpis kpis">
			<div class="hse-kpi left"><span>Total Purchase Value</span><b>{money(totalSpend)}</b><small>{$purchases.length} records</small></div>
			<div class="hse-kpi left"><span>Paid Amount</span><b>{money(paid)}</b></div>
			<div class="hse-kpi left"><span>Outstanding Amount</span><b>{money(unpaid)}</b></div>
			<div class="hse-kpi left"><span>Delivery Status</span><b>{received} received</b><small>{pendingDelivery} pending</small></div>
		</div>

		{#if !editPurchase}<DraftNote draft={purchaseDraft} />{/if}
		<form class="hse-card accent hse-form" onsubmit={submitPurchase} use:validation use:trackPurchase bind:this={formEl}>
			<h3 class="hse-card-title">{editPurchase ? 'Edit Purchase' : 'New Purchase'}</h3>
			<section class="hse-panel"><h4>Purchase Details</h4><div class="panel hse-fields">
				<label class="hse-field"><span class="req">Items</span><input bind:value={purchase.item} required /></label>
				<label class="hse-field"><span class="req">Quantity</span><input id="pur-qty" type="number" min="1" step="1" inputmode="numeric" bind:value={purchase.quantity} required /></label>
				<label class="hse-field"><span class="req">Unit Price (RM)</span><input type="number" min="0" step="0.01" inputmode="decimal" bind:value={purchase.unitPrice} required /></label>
				<div class="hse-field"><span>Total Amount (RM)</span><div class="readonly">{money(lineTotal)}</div></div>
				<label class="hse-field"><span>Delivery Charge (RM) — Optional</span><input type="number" min="0" step="0.01" inputmode="decimal" bind:value={purchase.deliveryCharge} /></label>
				<label class="hse-field"><span class="req">Supplier Name</span><input bind:value={purchase.supplier} required /></label>
			</div></section>
			<section class="hse-panel"><h4>Payment & Delivery</h4><div class="panel hse-fields">
				<label class="hse-field"><span class="req">Payment Status</span><select bind:value={purchase.paymentStatus} required>{#each PAYMENT as o (o)}<option>{o}</option>{/each}</select></label>
				<label class="hse-field"><span>Payment Date</span><DateInput bind:value={purchase.paymentDate} /></label>
				<label class="hse-field"><span class="req">Delivery Status</span><select bind:value={purchase.deliveryStatus} required>{#each DELIVERY as o (o)}<option>{o}</option>{/each}</select></label>
				<label class="hse-field"><span>Receive Date</span><DateInput bind:value={purchase.receiveDate} /></label>
			</div></section>
			<section class="hse-panel"><h4>Project Assignment</h4><div class="panel hse-fields">
				<label class="hse-field"><span class="req">Project Name</span><input bind:value={purchase.project} list="pur-projects" required /></label>
				<label class="hse-field"><span class="req">3S Name</span><input bind:value={purchase.sss} list="pur-sss" required /></label>
			</div></section>
			<datalist id="pur-projects">{#each projectNames as n (n)}<option value={n}></option>{/each}</datalist>
			<datalist id="pur-sss">{#each sssFor(purchase.project) as n (n)}<option value={n}></option>{/each}</datalist>
			<RemarksField bind:value={purchase.formRemarks} id="pur-remarks" draft={editPurchase ? null : purchaseDraft} />
			<div class="actions">
				{#if editPurchase}<button type="button" class="hse-btn ghost" onclick={() => { editPurchase = null; purchase = blankPurchase(); }}>Cancel Edit</button>{/if}
				<button class="hse-btn navy" disabled={savingP}><Send size={16} /> {savingP ? 'Saving…' : editPurchase ? 'Save Changes' : 'Submit Purchase'}</button>
			</div>
		</form>

		<section class="hse-card">
			<h3 class="hse-card-title">Purchase Summary</h3>
			<div class="graphs">
				<div>
					<h4>Payment Breakdown</h4>
					{@render meter('Paid', paid, totalSpend, money(paid))}
					{@render meter('Unpaid', unpaid, totalSpend, money(unpaid))}
				</div>
				<div>
					<h4>Delivery Breakdown</h4>
					{@render meter('Received', received, Math.max(1, $purchases.length), `${received} records`)}
					{@render meter('Pending', pendingDelivery, Math.max(1, $purchases.length), `${pendingDelivery} records`)}
				</div>
			</div>
		</section>

		<section class="hse-card">
			<div class="hse-table-head">
				<h3 class="hse-card-title">Purchase Register</h3>
				<TableFilter bind:query={search} bind:from={pFrom} bind:to={pTo} placeholder="Search purchases" dateLabel="Payment Date" onchange={() => (pPage = 1)}>
					<select class="hse-input" bind:value={payFilter} onchange={() => (pPage = 1)} aria-label="Payment Status">{#each ['All', ...PAYMENT] as o (o)}<option>{o}</option>{/each}</select>
				</TableFilter>
			</div>
			<div class="reg-row">
				<p class="hse-hint">{pVisible.length} matching records · dates filter by payment date, or by receive date when unpaid</p>
				<button type="button" class="hse-btn green" onclick={() => exportPurchasing('purchase', pVisible)} disabled={!pVisible.length}><Download size={16} /> Excel</button>
			</div>
			<div class="rows">
				{#each pageSlice(pVisible, pPage, 15) as r (r.id)}
					<article class="rec">
						<div class="rec-head">
							<div><strong data-no-translate>{r.item}</strong><small data-no-translate>{r.supplier}</small></div>
							<b class="amt">{money(amount(r))}</b>
						</div>
						<div class="rec-grid">
							<span><small>Qty</small>{r.quantity}</span>
							<span><small>Unit Price</small>{r.unitPrice === '' || r.unitPrice == null ? '—' : money(r.unitPrice)}</span>
							<span><small>Delivery Charge</small>{r.deliveryCharge === '' || r.deliveryCharge == null ? '—' : money(r.deliveryCharge)}</span>
							<span><small>Payment</small><em class="hse-tag {r.paymentStatus === 'Paid' ? 'ok' : 'warn'}">{r.paymentStatus}</em> {formatDMY(r.paymentDate)}</span>
							<span><small>Delivery</small><em class="hse-tag {r.deliveryStatus === 'Received' ? 'ok' : 'warn'}">{r.deliveryStatus}</em> {formatDMY(r.receiveDate)}</span>
							<span><small>Project / 3S</small><span data-no-translate>{r.project || '—'} · {r.sss || '—'}</span></span>
							{#if r.formRemarks}<span><small>Remarks</small><span data-no-translate>{r.formRemarks}</span></span>{/if}
						</div>
						<div class="rec-actions">
							<button type="button" class="hse-btn ghost sm" onclick={() => edit('purchase', r)}><Pencil size={14} /> Edit</button>
							<button type="button" class="hse-btn red sm" onclick={() => remove('purchase', r)}><Trash2 size={14} /> Delete</button>
						</div>
					</article>
				{:else}
					<p class="hse-empty">{$purchasingState === 'loading' ? 'Loading…' : 'No purchases found.'}</p>
				{/each}
			</div>
			<Pagination bind:page={pPage} totalItems={pVisible.length} pageSize={15} />
		</section>
	{:else}
		<div class="hse-kpis kpis">
			<div class="hse-kpi left"><span>Active Accommodation</span><b>{open.length}</b></div>
			<div class="hse-kpi left"><span>Monthly Rental Commitment</span><b>{money(rent)}</b></div>
			<div class="hse-kpi left"><span>Total Deposits</span><b>{money(deposits)}</b></div>
			<div class="hse-kpi left"><span>Closed Tenancies</span><b>{$tenancies.length - open.length}</b></div>
		</div>

		{#if !editTenancy}<DraftNote draft={tenancyDraft} />{/if}
		<form class="hse-card accent hse-form" onsubmit={submitTenancy} use:validation use:trackTenancy bind:this={formEl}>
			<h3 class="hse-card-title">{editTenancy ? 'Edit Tenancy' : 'New Tenancy'}</h3>
			<section class="hse-panel"><h4>Project & Accommodation Details</h4><div class="panel hse-fields">
				<label class="hse-field"><span class="req">Project Name</span><input bind:value={tenancy.project} list="ten-projects" required /></label>
				<label class="hse-field"><span class="req">3S Name</span><input bind:value={tenancy.sss} list="ten-sss" required /></label>
				<label class="hse-field"><span class="req">Type of Accommodation</span><select bind:value={tenancy.type} required><option value="">Select type of accommodation</option>{#each ACCOMMODATION as o (o)}<option>{o}</option>{/each}</select></label>
			</div></section>
			<datalist id="ten-projects">{#each projectNames as n (n)}<option value={n}></option>{/each}</datalist>
			<datalist id="ten-sss">{#each sssFor(tenancy.project) as n (n)}<option value={n}></option>{/each}</datalist>
			<section class="hse-panel"><h4>Tenancy Agreement</h4><div class="panel">
				<label class="hse-btn ghost sm upload"><Paperclip size={14} /> Upload Agreement (PDF / Image)<input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" onchange={pickAgreement} /></label>
				{#if agreementFile}<small class="hse-hint">Attached: <span data-no-translate>{agreementFile.name}</span></small>
				{:else if tenancy.agreement}<small class="hse-hint">Current: <span data-no-translate>{tenancy.agreement.name}</span></small>{/if}
			</div></section>
			<section class="hse-panel"><h4>Rental & Tenancy Period</h4><div class="panel hse-fields">
				<label class="hse-field"><span class="req">Monthly Rental (RM)</span><input type="number" min="0" step="0.01" inputmode="decimal" bind:value={tenancy.monthlyRental} required /></label>
				<label class="hse-field"><span class="req">Deposit (RM)</span><input type="number" min="0" step="0.01" inputmode="decimal" bind:value={tenancy.deposit} required /></label>
				<label class="hse-field"><span class="req">Tenancy Start Date / Check-In</span><DateInput bind:value={tenancy.startDate} required /></label>
				<label class="hse-field"><span class="req">Tenancy End Date / Check-Out</span><DateInput id="ten-end" bind:value={tenancy.endDate} required min={tenancy.startDate || undefined} /></label>
				<label class="hse-field"><span class="req">Tenancy Status</span><select bind:value={tenancy.status} required>{#each TENANCY as o (o)}<option>{o}</option>{/each}</select></label>
			</div></section>
			<RemarksField bind:value={tenancy.formRemarks} id="ten-remarks" draft={editTenancy ? null : tenancyDraft} />
			<div class="actions">
				{#if editTenancy}<button type="button" class="hse-btn ghost" onclick={() => { editTenancy = null; tenancy = blankTenancy(); agreementFile = null; }}>Cancel Edit</button>{/if}
				<button class="hse-btn navy" disabled={savingT}><Send size={16} /> {savingT ? 'Saving…' : editTenancy ? 'Save Changes' : 'Submit Tenancy'}</button>
			</div>
		</form>

		<section class="hse-card">
			<h3 class="hse-card-title">Tenancy Summary</h3>
			<div class="graphs">
				<div>
					<h4>Tenancy Status</h4>
					{@render meter('Open', open.length, Math.max(1, $tenancies.length), `${open.length} records`)}
					{@render meter('Closed', $tenancies.length - open.length, Math.max(1, $tenancies.length), `${$tenancies.length - open.length} records`)}
				</div>
				<div>
					<h4>Monthly Rental by Accommodation</h4>
					{#each ACCOMMODATION as k (k)}
						{@const v = open.filter((r) => r.type === k).reduce((a, r) => a + (Number(r.monthlyRental) || 0), 0)}
						{@render meter(k, v, Math.max(1, rent), money(v))}
					{/each}
				</div>
			</div>
		</section>

		<section class="hse-card">
			<div class="hse-table-head">
				<h3 class="hse-card-title">Tenancy & Accommodation Register</h3>
				<TableFilter bind:query={taSearch} bind:from={tFrom} bind:to={tTo} placeholder="Search tenancies" dateLabel="Tenancy Start Date" onchange={() => (tPage = 1)} />
			</div>
			<div class="reg-row">
				<p class="hse-hint">{tVisible.length} matching records · dates filter by tenancy start date</p>
				<button type="button" class="hse-btn green" onclick={() => exportPurchasing('tenancy', tVisible)} disabled={!tVisible.length}><Download size={16} /> Excel</button>
			</div>
			<div class="rows">
				{#each pageSlice(tVisible, tPage, 15) as r (r.id)}
					<article class="rec">
						<div class="rec-head">
							<div><strong data-no-translate>{r.project}</strong><small data-no-translate>{r.sss} · {r.type}</small></div>
							<em class="hse-tag {r.status === 'Open' ? 'ok' : ''}">{r.status}</em>
						</div>
						<div class="rec-grid">
							<span><small>Monthly Rental</small>{money(r.monthlyRental)}</span>
							<span><small>Deposit</small>{money(r.deposit)}</span>
							<span><small>Check-In</small>{formatDMY(r.startDate) || '—'}</span>
							<span><small>Check-Out</small>{formatDMY(r.endDate) || '—'}</span>
							{#if r.formRemarks}<span><small>Remarks</small><span data-no-translate>{r.formRemarks}</span></span>{/if}
							<span>
								<small>Agreement</small>
								{#if r.agreement?.path}<button type="button" class="hse-link-btn" onclick={() => openAgreement(r.agreement)}><Paperclip size={13} /> View File</button>{:else}—{/if}
							</span>
						</div>
						<div class="rec-actions">
							<button type="button" class="hse-btn ghost sm" onclick={() => edit('tenancy', r)}><Pencil size={14} /> Edit</button>
							<button type="button" class="hse-btn red sm" onclick={() => remove('tenancy', r)}><Trash2 size={14} /> Delete</button>
						</div>
					</article>
				{:else}
					<p class="hse-empty">{$purchasingState === 'loading' ? 'Loading…' : 'No tenancies found.'}</p>
				{/each}
			</div>
			<Pagination bind:page={tPage} totalItems={tVisible.length} pageSize={15} />
		</section>
	{/if}
</div>

<style>
	.pur {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}

	.tabs {
		display: flex;
		flex-wrap: wrap;
	}

	.tabs button {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}

	.kpis {
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}

	.kpis b {
		font-size: 20px;
	}

	.kpis small {
		color: var(--muted);
		font-size: 12px;
	}

	.panel {
		padding: 12px;
	}

	.readonly {
		padding: 10px 12px;
		border: 1px solid var(--line-soft);
		border-radius: 10px;
		background: var(--surface-alt);
		color: var(--heading);
		font-weight: 700;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 8px;
		margin-top: 12px;
	}

	.graphs {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 20px;
	}

	.graphs h4 {
		margin: 0 0 10px;
		color: var(--heading);
	}

	.meter {
		margin-bottom: 10px;
	}

	.meter-head {
		display: flex;
		justify-content: space-between;
		gap: 8px;
		margin-bottom: 4px;
		font-size: 13px;
	}

	.meter-head b {
		color: var(--muted);
		font-weight: 600;
	}

	.meter-track {
		height: 10px;
		overflow: hidden;
		border-radius: 8px;
		background: var(--line-soft);
	}

	.meter-track span {
		display: block;
		height: 100%;
		border-radius: 8px;
		background: #087b83;
	}

	.reg-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		margin-bottom: 8px;
	}

	.reg-row p {
		margin: 0;
	}

	.rows {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.rec {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 12px 14px;
		border: 1px solid var(--line-soft);
		border-radius: 12px;
		background: var(--surface);
	}

	.rec-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 10px;
	}

	.rec-head > div {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.rec-head strong {
		color: var(--heading);
	}

	.rec-head small {
		color: var(--muted);
	}

	.amt {
		color: var(--heading);
		white-space: nowrap;
	}

	.rec-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		gap: 8px 14px;
		font-size: 13px;
	}

	.rec-grid > span {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.rec-grid small {
		color: var(--muted);
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.03em;
		text-transform: uppercase;
	}

	.rec-grid em {
		align-self: flex-start;
		font-style: normal;
	}

	.rec-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.upload {
		position: relative;
		align-self: flex-start;
		overflow: hidden;
		cursor: pointer;
	}

	.upload input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}

	@media (max-width: 900px) {
		.kpis {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

	@media (max-width: 640px) {
		.graphs,
		.tabs button {
			flex: 1;
			justify-content: center;
		}

		.actions .hse-btn {
			flex: 1;
			justify-content: center;
		}

		.rec-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.rec-actions .hse-btn {
			flex: 1;
			justify-content: center;
		}
	}

	@media (max-width: 640px) {
		.reg-row .hse-btn {
			width: 100%;
		}
	}
</style>