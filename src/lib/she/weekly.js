export const WEEKLY_PPE_START = '2026-11-30';

export function weekStart(day) {
	const d = new Date(`${String(day).slice(0, 10)}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
	return d.toISOString().slice(0, 10);
}

export function shiftDay(day, n) {
	const d = new Date(`${String(day).slice(0, 10)}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + n);
	return d.toISOString().slice(0, 10);
}