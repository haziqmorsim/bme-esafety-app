import { formatDMY, isIsoDate, toIsoDate } from '$lib/she/dates';

const toDay = (value) => (isIsoDate(value) ? toIsoDate(formatDMY(value)) : '');

export function matchesSearch(values, query) {
	const wanted = String(query ?? '').trim().toLowerCase();
	if (!wanted) return true;
	return values
		.map((v) => (typeof v === 'string' && isIsoDate(v) ? formatDMY(v) : (v ?? '')))
		.join(' ')
		.toLowerCase()
		.includes(wanted);
}

export function inDateRange(value, from, to) {
	if (!from && !to) return true;
	const day = toDay(value);
	return Boolean(day) && (!from || day >= from) && (!to || day <= to);
}