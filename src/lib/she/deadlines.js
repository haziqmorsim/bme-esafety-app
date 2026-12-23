import { readable } from 'svelte/store';

const MYT_OFFSET_MS = 8 * 60 * 60 * 1000;

export const clock = readable(new Date(), (set) => {
	if (typeof window === 'undefined') return () => {};
	const id = setInterval(() => set(new Date()), 1000);
	return () => clearInterval(id);
});

export function mytParts(date = new Date()) {
	const d = new Date(date.getTime() + MYT_OFFSET_MS);
	return {
		year: d.getUTCFullYear(),
		month: d.getUTCMonth() + 1,
		day: d.getUTCDate(),
		hour: d.getUTCHours(),
		minute: d.getUTCMinutes()
	};
}

export function mytToday(date = new Date()) {
	const p = mytParts(date);
	return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export function mytTime(date = new Date()) {
	const p = mytParts(date);
	return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function twoDigits(n) {
	return String(n).padStart(2, '0');
}

export function deadlineStatus(rule, now = new Date()) {
	if (!rule) return null;
	const [hh, mm] = String(rule.time ?? '23:59').split(':').map(Number);
	const p = mytParts(now);
	let day = rule.kind === 'monthly' ? Number(rule.day) || 1 : p.day;
	if (rule.kind === 'weekly') {
		const dow = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
		day = p.day + (6 - dow + (dow === 0 ? -7 : 0));
	}
	const target = Date.UTC(p.year, p.month - 1, day, hh - 8, mm);
	const ms = target - now.getTime();
	const over = ms < 0;
	const abs = Math.abs(ms);
	const days = Math.floor(abs / 86400000);
	const hours = Math.floor((abs % 86400000) / 3600000);
	const mins = Math.floor((abs % 3600000) / 60000);
	const secs = Math.floor((abs % 60000) / 1000);
	const timer = (days ? `${days}d ` : '') + `${twoDigits(hours)}:${twoDigits(mins)}:${twoDigits(secs)}`;
	const time = `${twoDigits(hh)}:${twoDigits(mm)}`;
	const deadline =
		rule.kind === 'monthly'
			? `${day} ${MONTHS[p.month - 1]} · ${time} MYT`
			: rule.kind === 'weekly'
				? `Saturday · ${time} MYT (Friday and Saturday only)`
				: `${time} MYT`;
	const label =
		rule.kind === 'monthly' ? 'Monthly submission' : rule.kind === 'weekly' ? 'Weekly submission' : 'Daily submission';
	return {
		text: over ? `Overdue ${timer}` : timer,
		over,
		ms,
		deadline,
		label,
		kind: rule.kind,
		soon: !over && ms < 60 * 60 * 1000
	};
}

export function describeDeadline(rule) {
	if (!rule) return '';
	if (rule.kind === 'monthly') {
		const d = Number(rule.day);
		const suffix = d % 10 === 1 && d !== 11 ? 'st' : d % 10 === 2 && d !== 12 ? 'nd' : d % 10 === 3 && d !== 13 ? 'rd' : 'th';
		return `before the ${d}${suffix} of every month (${rule.time} MYT)`;
	}
	if (rule.kind === 'weekly') return `weekly on Friday or Saturday, before Saturday ${rule.time} MYT`;
	return `daily before ${rule.time} MYT`;
}