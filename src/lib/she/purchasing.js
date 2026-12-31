import { get, writable } from 'svelte/store';
import { getSupabase } from '$lib/supabase';
import { sheProfile } from '$lib/she/context';
import { friendlyError, logAudit, remarksPatch, uploadFiles } from '$lib/she/data';
import { mytToday } from '$lib/she/deadlines';

export const PAYMENT = ['Paid', 'Unpaid'];
export const DELIVERY = ['Received', 'Pending'];
export const ACCOMMODATION = ['Hotel', 'Homestay', 'House', 'Single room'];
export const TENANCY = ['Open', 'Closed'];

const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const day = (v) => (v ? String(v).slice(0, 10) : '');

export function money(n) {
	return `RM ${(Number(n) || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function fromPurchaseRow(r) {
	return {
		id: r.id,
		item: r.item ?? '',
		quantity: r.quantity ?? '',
		unitPrice: r.unit_price ?? '',
		totalAmount: r.total_amount ?? '',
		deliveryCharge: r.delivery_charge ?? '',
		supplier: r.supplier ?? '',
		paymentStatus: r.payment_status ?? 'Unpaid',
		paymentDate: day(r.payment_date),
		deliveryStatus: r.delivery_status ?? 'Pending',
		receiveDate: day(r.receive_date),
		project: r.project ?? '',
		sss: r.sss_name ?? '',
		formRemarks: r.form_remarks ?? '',
		createdAt: r.created_at,
		updatedAt: r.updated_at
	};
}

function toPurchaseRow(v) {
	const quantity = num(v.quantity) ?? 0;
	const unit = num(v.unitPrice);
	return {
		item: v.item.trim(),
		quantity,
		unit_price: unit,
		total_amount: unit == null ? num(v.totalAmount) : quantity * unit,
		delivery_charge: num(v.deliveryCharge),
		supplier: v.supplier.trim(),
		payment_status: v.paymentStatus,
		payment_date: v.paymentDate || null,
		delivery_status: v.deliveryStatus,
		receive_date: v.receiveDate || null,
		project: v.project.trim() || null,
		sss_name: v.sss.trim() || null,
		...remarksPatch(v.formRemarks, v.oldRemarks),
		updated_at: new Date().toISOString()
	};
}

export function fromTenancyRow(r) {
	return {
		id: r.id,
		project: r.project ?? '',
		sss: r.sss_name ?? '',
		type: r.accommodation_type ?? '',
		monthlyRental: r.monthly_rental ?? '',
		deposit: r.deposit ?? '',
		startDate: day(r.start_date),
		endDate: day(r.end_date),
		status: r.status ?? 'Open',
		agreement: r.agreement ?? null,
		formRemarks: r.form_remarks ?? '',
		createdAt: r.created_at,
		updatedAt: r.updated_at
	};
}

function toTenancyRow(v) {
	return {
		project: v.project.trim(),
		sss_name: v.sss.trim(),
		accommodation_type: v.type,
		monthly_rental: num(v.monthlyRental) ?? 0,
		deposit: num(v.deposit) ?? 0,
		start_date: v.startDate || null,
		end_date: v.endDate || null,
		status: v.status,
		agreement: v.agreement ?? null,
		...remarksPatch(v.formRemarks, v.oldRemarks),
		updated_at: new Date().toISOString()
	};
}

export const purchases = writable([]);
export const tenancies = writable([]);
export const purchasingState = writable('idle');
export const purchasingError = writable('');

export async function loadPurchasing() {
	const supabase = getSupabase();
	if (!supabase) return;
	purchasingState.set('loading');
	try {
		const [a, b] = await Promise.all([
			supabase.from('hse_purchases').select('*').order('created_at', { ascending: false }),
			supabase.from('hse_tenancies').select('*').order('created_at', { ascending: false })
		]);
		if (a.error) throw a.error;
		if (b.error) throw b.error;
		purchases.set((a.data ?? []).map(fromPurchaseRow));
		tenancies.set((b.data ?? []).map(fromTenancyRow));
		purchasingState.set('ready');
		purchasingError.set('');
	} catch (error) {
		purchasingState.set('error');
		purchasingError.set(
			/hse_purchases|hse_tenancies|schema cache|does not exist/i.test(error?.message ?? '')
				? 'Purchasing is not set up yet. Run hse_v3_migration.sql in the Supabase SQL Editor.'
				: friendlyError(error)
		);
	}
}

async function save(table, id, row, store, from, label) {
	const supabase = getSupabase();
	const profile = get(sheProfile);
	if (!supabase || !profile) throw new Error('You are not signed in.');
	const query = id
		? supabase.from(table).update(row).eq('id', id).select('*')
		: supabase.from(table).insert({ ...row, created_by: profile.id, created_by_name: profile.name }).select('*');
	const { data, error } = await query;
	if (error) throw new Error(friendlyError(error));
	if (!data?.length) throw new Error('The record was not saved. Only SHE managers can change purchasing records.');
	const record = from(data[0]);
	store.update((list) => (id ? list.map((x) => (x.id === id ? record : x)) : [record, ...list]));
	logAudit(id ? `Updated ${label}` : `Created ${label}`, `${table}:${record.id}`, label);
	return record;
}

export const savePurchase = (v, id = null) => save('hse_purchases', id, toPurchaseRow(v), purchases, fromPurchaseRow, 'purchase');

export async function saveTenancy(v, id = null, file = null) {
	let agreement = v.agreement ?? null;
	if (file) {
		const [path] = await uploadFiles('purchasing', [file]);
		agreement = { name: file.name, path, type: file.type };
	}
	return save('hse_tenancies', id, toTenancyRow({ ...v, agreement }), tenancies, fromTenancyRow, 'tenancy');
}

export async function removeRecord(kind, id) {
	const supabase = getSupabase();
	if (!supabase) throw new Error('You are not signed in.');
	const table = kind === 'purchase' ? 'hse_purchases' : 'hse_tenancies';
	const { data, error } = await supabase.from(table).delete().eq('id', id).select('id');
	if (error) throw new Error(friendlyError(error));
	if (!data?.length) throw new Error('The record was not deleted.');
	(kind === 'purchase' ? purchases : tenancies).update((list) => list.filter((x) => x.id !== id));
	logAudit(`Deleted ${kind}`, `${table}:${id}`, kind);
}

export async function exportPurchasing(kind, list) {
	const mod = await import('exceljs/dist/exceljs.min.js');
	const ExcelJS = mod.default ?? mod;
	const wb = new ExcelJS.Workbook();
	const purchase = kind === 'purchase';
	const sheet = wb.addWorksheet(purchase ? 'Purchase Management' : 'Tenancy & Accommodation', { views: [{ state: 'frozen', ySplit: 1 }] });
	const head = purchase
		? ['Items', 'Quantity', 'Unit Price (RM)', 'Total Amount (RM)', 'Delivery Charge (RM)', 'Supplier Name', 'Payment Status', 'Payment Date', 'Delivery Status', 'Receive Date', 'Project Name', '3S Name', 'Remarks']
		: ['Project Name', '3S Name', 'Type of Accommodation', 'Tenancy Agreement', 'Monthly Rental (RM)', 'Deposit (RM)', 'Tenancy Start / Check-In', 'Tenancy End / Check-Out', 'Tenancy Status', 'Remarks'];
	sheet.columns = head.map((h) => ({ header: h, key: h, width: Math.max(14, h.length + 2) }));
	for (const r of list) {
		sheet.addRow(
			purchase
				? [r.item, num(r.quantity), num(r.unitPrice), num(r.totalAmount), num(r.deliveryCharge), r.supplier, r.paymentStatus, r.paymentDate, r.deliveryStatus, r.receiveDate, r.project, r.sss, r.formRemarks]
				: [r.project, r.sss, r.type, r.agreement?.name ?? '', num(r.monthlyRental), num(r.deposit), r.startDate, r.endDate, r.status, r.formRemarks]
		);
	}
	const row = sheet.getRow(1);
	row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
	row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF073B70' } };
	const buffer = await wb.xlsx.writeBuffer();
	const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
	const a = Object.assign(document.createElement('a'), {
		href: url,
		download: `Boilermech_${purchase ? 'Purchasing' : 'Tenancy_Register'}_${mytToday()}.xlsx`
	});
	document.body.appendChild(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 3000);
}