import { CLS, PTW_HIGH_RISK, HK_CONDITIONS, similarity, tokens } from '$lib/she/constants';
import { shortDM, monthMY } from '$lib/she/dates';

export const sum = (list, f) => (list ?? []).reduce((s, r) => s + (Number(f(r)) || 0), 0);

export function groupBy(list, f) {
	return (list ?? []).reduce((m, r) => {
		const k = f(r);
		(m[k] = m[k] || []).push(r);
		return m;
	}, {});
}

export function top(values, n = 5) {
	const m = {};
	for (const v of values) if (v) m[v] = (m[v] || 0) + 1;
	return Object.entries(m)
		.sort((a, b) => b[1] - a[1])
		.slice(0, n);
}

export const byDateAsc = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

export function inMonth(list, month) {
	return (list ?? []).filter((r) => String(r.date ?? '').startsWith(month));
}

export function formatNumber(n, digits = 0) {
	return Number(n || 0).toLocaleString('en-MY', { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

export function lastLtiDate(incidents) {
	return (incidents ?? [])
		.filter((r) => r.cls === 'LTI')
		.map((r) => r.date)
		.sort()
		.pop() ?? '';
}

export function manhourStats(mh, incidents, month, baseline) {
	const lti = lastLtiDate(incidents);
	const sorted = (mh ?? []).slice().sort(byDateAsc);
	return {
		daily: sorted.length ? sorted[sorted.length - 1].total : 0,
		month: sum(inMonth(mh, month), (r) => r.total),
		safe: (lti ? 0 : baseline) + sum((mh ?? []).filter((r) => !lti || r.date > lti), (r) => r.total)
	};
}

export function ltifr(incidents, mh, multiplier = 1000000) {
	const hours = sum(mh, (r) => r.total);
	const lti = (incidents ?? []).filter((r) => r.cls === 'LTI').length;
	return { lti, hours, rate: hours ? (lti * multiplier) / hours : 0 };
}

export function openActions({ uauc = [], inc = [], swo = [] }) {
	const list = [];
	for (const r of uauc) {
		if (r.status === 'Open') {
			list.push({ source: `UAUC – ${r.site}${r.area ? ' / ' + r.area : ''}`, text: r.description + (r.details ? ` (${r.details})` : ''), due: '', href: '/she/uauc', date: r.date });
		}
	}
	for (const r of inc) {
		if (r.corrective && r.actionStatus !== 'Closed') {
			list.push({ source: `Incident – ${r.itype}`, text: r.corrective, due: r.due || '', href: '/she/incident', date: r.date });
		}
	}
	for (const r of swo) {
		if (r.status === 'Open') {
			list.push({ source: `Stop Work Order – ${r.area || r.site}`, text: r.action || r.hazard || '-', due: '', href: '/she/swo', date: r.date });
		}
	}
	return list.sort((a, b) => (a.due || '9999') < (b.due || '9999') ? -1 : 1);
}

export function hazardInsights(hazards, uauc, incidents) {
	const live = (hazards ?? []).filter((h) => h.status !== 'Rejected');
	const seen = new Set();
	const repeated = [];
	live.forEach((h, i) => {
		if (seen.has(h.id)) return;
		const group = live.filter((x, j) => j >= i && !seen.has(x.id) && similarity(h.title, x.title) >= 0.4);
		if (group.length > 1) {
			group.forEach((x) => seen.add(x.id));
			repeated.push([h.title, group.length]);
		}
	});
	return {
		repeated,
		unsafe: top((uauc ?? []).map((u) => `${u.category}: ${u.description}`), 4),
		causes: top((incidents ?? []).flatMap((r) => tokens(r.rootcause)), 5),
		controls: top(live.flatMap((h) => (h.controls ?? []).map((c) => c.toLowerCase())), 5),
		categories: top(live.map((h) => h.category), 6)
	};
}

const ds = (label, data, color, extra = {}) => ({ label, data, backgroundColor: color, borderColor: color, ...extra });

export function cfg(type, labels, datasets, title, options = {}) {
	return {
		type,
		data: { labels, datasets },
		options: {
			...options,
			plugins: {
				title: { display: Boolean(title), text: title, font: { size: 13, weight: '700' } },
				legend: { position: 'bottom' },
				...(options.plugins ?? {})
			}
		}
	};
}

const recent = (sortedKeys, n = 14) => sortedKeys.slice(-n);

export const CHARTS = {
	tbm: (D, P) => {
		const g = groupBy(D.tbm, (r) => r.date);
		const k = recent(Object.keys(g).sort());
		return [
			cfg(
				'bar',
				k.map(shortDM),
				[
					ds('Attendance', k.map((x) => sum(g[x], (r) => r.attendees)), P.navy, { borderRadius: 6 }),
					ds('Sessions', k.map((x) => g[x].length), P.red, { type: 'line', yAxisID: 'y1', tension: 0.3 })
				],
				'Daily TBM Attendance & Session Frequency',
				{ scales: { y: { beginAtZero: true }, y1: { position: 'right', beginAtZero: true, ticks: { precision: 0 }, grid: { drawOnChartArea: false } } } }
			)
		];
	},

	mh: (D, P, baseline = 0) => {
		const lti = lastLtiDate(D.inc);
		const rows = (D.mh ?? []).slice().sort(byDateAsc).slice(-14);
		let c = lti ? 0 : baseline;
		const cum = rows.map((r) => {
			if (lti && r.date <= lti) return null;
			c += r.total;
			return c;
		});
		return [
			cfg(
				'bar',
				rows.map((r) => shortDM(r.date)),
				[
					ds('Daily Manpower', rows.map((r) => r.staff + r.direct + r.sub), P.navy, { borderRadius: 6 }),
					ds('Cumulative Safe Manhours', cum, P.red, { type: 'line', yAxisID: 'y1', tension: 0.3 })
				],
				'Daily Manpower & Cumulative Safe Manhours',
				{
					scales: {
						y: { beginAtZero: true, title: { display: true, text: 'Headcount' } },
						y1: { position: 'right', title: { display: true, text: 'Manhours' }, grid: { drawOnChartArea: false } }
					}
				}
			)
		];
	},

	ptw: (D, P) => {
		const S = ['Active', 'Pending', 'Declined', 'Closed'];
		const PENDING = ['Pending Project Engineer', 'Pending SSS Verification'];
		const ptw = (D.ptw ?? []).map((r) => ({
			...r,
			status: PENDING.includes(r.status) ? 'Pending' : r.status === 'Rejected by SSS' ? 'Declined' : r.status
		}));
		return [
			cfg(
				'bar',
				S,
				[
					ds('General', S.map((s) => ptw.filter((r) => r.type === 'General' && r.status === s).length), P.navy, { borderRadius: 6 }),
					ds('High-Risk', S.map((s) => ptw.filter((r) => r.type === 'High Risk' && r.status === s).length), P.red, { borderRadius: 6 })
				],
				'PTW Issued by Status: General vs High-Risk',
				{ scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } } } }
			),
			cfg(
				'doughnut',
				PTW_HIGH_RISK,
				[{ data: PTW_HIGH_RISK.map((s) => ptw.filter((r) => r.sub === s).length), backgroundColor: [P.red, P.navy, P.amber, P.blue], borderColor: P.surface, borderWidth: 2 }],
				'High-Risk PTW by Type',
				{ cutout: '58%' }
			)
		];
	},

	ppe: (D, P) => {
		const rows = (D.ppe ?? []).filter((r) => (r.good ?? 0) + (r.bad ?? 0) > 0);
		const g = groupBy(rows, (r) => r.dept);
		const k = Object.keys(g).sort();
		return [
			cfg(
				'radar',
				k,
				[
					ds(
						'Compliance %',
						k.map((x) => {
							const good = sum(g[x], (r) => r.good);
							const bad = sum(g[x], (r) => r.bad);
							return Math.round((good / Math.max(1, good + bad)) * 100);
						}),
						P.red,
						{ backgroundColor: P.redFill, pointBackgroundColor: P.red }
					)
				],
				'PPE Compliance by Company (Good vs Damaged checks)',
				{ scales: { r: { min: 0, max: 100, ticks: { backdropColor: 'transparent' } } } }
			)
		];
	},

	hk: (D, P) => {
		const daily = (D.hk ?? []).filter((r) => r.uaucCount || r.gpCount).slice().sort(byDateAsc).slice(-8);
		const rated = (D.hk ?? []).filter((r) => HK_CONDITIONS.includes(r.status));
		const charts = [
			cfg(
				'doughnut',
				HK_CONDITIONS,
				[{ data: HK_CONDITIONS.map((c) => rated.filter((r) => r.status === c).length), backgroundColor: [P.green, P.amber, P.red], borderColor: P.surface, borderWidth: 2 }],
				'Housekeeping Condition',
				{ cutout: '58%' }
			)
		];
		return charts;
	},

	inc: (D, P) => {
		const inc = D.inc ?? [];
		const g = groupBy(inc, (r) => String(r.date).slice(0, 7));
		const k = Object.keys(g).sort();
		return [
			cfg(
				'bar',
				CLS,
				[ds('Incidents', CLS.map((c) => inc.filter((r) => r.cls === c).length), [P.amber, P.blue, P.navy, P.red], { borderRadius: 6 })],
				'Severity Breakdown',
				{ plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
			),
			cfg(
				'line',
				k.map(monthMY),
				[ds('Incidents', k.map((x) => g[x].length), P.red, { tension: 0.3, fill: true, backgroundColor: P.redFill })],
				'Monthly Incident Trend',
				{ scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
			)
		];
	},

	swo: (D, P) => {
		const g = groupBy(D.swo ?? [], (r) => String(r.date).slice(0, 7));
		const k = Object.keys(g).sort();
		const avg = (x) => {
			const l = g[x].filter((r) => r.days != null);
			return l.length ? +(sum(l, (r) => r.days) / l.length).toFixed(1) : 0;
		};
		return [
			cfg(
				'bar',
				k.map(monthMY),
				[
					ds('Issued', k.map((x) => g[x].length), P.red, { borderRadius: 6 }),
					ds('Resolved', k.map((x) => g[x].filter((r) => r.status === 'Lifted').length), P.navy, { borderRadius: 6 }),
					ds('Avg resolution (days)', k.map(avg), P.amber, { type: 'line', yAxisID: 'y1', tension: 0.3 })
				],
				'SWO Issued vs Resolved & Avg Resolution Time',
				{ scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, y1: { position: 'right', beginAtZero: true, grid: { drawOnChartArea: false } } } }
			)
		];
	},

	insp: (D, P) => {
		const insp = D.insp ?? [];
		const k = [...new Set(insp.map((r) => r.cat))];
		return [
			cfg(
				'bar',
				k.map((x) => (x.length > 28 ? x.slice(0, 26) + '…' : x)),
				[ds('Inspections', k.map((c) => insp.filter((r) => r.cat === c).length), P.blue, { borderRadius: 6 })],
				'Inspections by Checklist',
				{ plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
			)
		];
	},

	trn: (D, P) => {
		const g = groupBy(D.trn ?? [], (r) => r.topic);
		const k = Object.keys(g).sort();
		return [
			cfg(
				'bar',
				k,
				[
					ds('Attended', k.map((x) => sum(g[x], (r) => r.attendees)), P.navy, { borderRadius: 6 }),
					ds('Sessions', k.map((x) => g[x].length), P.cyan, { borderRadius: 6 })
				],
				'Training Attendance & Sessions per Topic',
				{ scales: { y: { beginAtZero: true } } }
			),
			cfg(
				'bar',
				k,
				[ds('Hours logged', k.map((x) => sum(g[x], (r) => r.hours * r.attendees)), P.red, { borderRadius: 6 })],
				'Training Hours Logged per Topic (attendee-hours)',
				{ scales: { y: { beginAtZero: true } } }
			)
		];
	}
};

export const INTERVALS = [
	{ key: 'year', label: 'Past year' },
	{ key: '6m', label: 'Past 6 months' },
	{ key: '3m', label: 'Past 3 months' },
	{ key: 'month', label: 'Past month' },
	{ key: 'week', label: 'Past week' }
];
export const DEFAULT_INTERVAL = 'week';

const MONTHS_BACK = { month: 1, '3m': 3, '6m': 6, year: 12 };
const DAY_MS = 86400000;
const utc = (iso) => {
	const t = String(iso).slice(0, 10);
	return Date.UTC(Number(t.slice(0, 4)), Number(t.slice(5, 7)) - 1, Number(t.slice(8, 10)));
};
const isoOf = (ms) => new Date(ms).toISOString().slice(0, 10);
const addDays = (iso, n) => isoOf(utc(iso) + n * DAY_MS);
const daysBetween = (from, to) => Math.round((utc(to) - utc(from)) / DAY_MS);

function addMonths(iso, n) {
	const t = String(iso).slice(0, 10);
	const y = Number(t.slice(0, 4));
	const m = Number(t.slice(5, 7)) - 1 + n;
	const d = Number(t.slice(8, 10));
	const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
	return isoOf(Date.UTC(y, m, Math.min(d, last)));
}

export function intervalStart(key, today) {
	return key === 'week' ? addDays(today, -7) : addMonths(today, -(MONTHS_BACK[key] ?? 1));
}

export function intervalRange(key, today) {
	return { from: addDays(intervalStart(key, today), 1), to: today };
}

export function inInterval(list, key, today, dateOf = (r) => r.date) {
	const start = intervalStart(key, today);
	return (list ?? []).filter((r) => {
		const d = String(dateOf(r) ?? '').slice(0, 10);
		return d && d > start;
	});
}

export function incidentTrend(incidents, P, { interval, today } = {}) {
	const lineOptions = { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } };
	if (interval && today) {
		const { from, to } = intervalRange(interval, today);
		const mode = interval === 'week' ? 'day' : interval === 'month' || interval === '3m' ? 'week' : 'month';
		const keys = [];
		const labels = [];
		let keyOf;
		if (mode === 'day') {
			for (let d = from; d <= to; d = addDays(d, 1)) {
				keys.push(d);
				labels.push(shortDM(d));
			}
			keyOf = (d) => d;
		} else if (mode === 'week') {
			const blocks = Math.ceil((daysBetween(from, to) + 1) / 7);
			for (let i = blocks - 1; i >= 0; i--) {
				const start = addDays(to, -7 * i - 6);
				keys.push(String(i));
				labels.push(shortDM(start < from ? from : start));
			}
			keyOf = (d) => String(Math.floor(daysBetween(d, to) / 7));
		} else {
			for (let ym = from.slice(0, 7); ym <= to.slice(0, 7); ym = addMonths(ym + '-01', 1).slice(0, 7)) {
				keys.push(ym);
				labels.push(monthMY(ym));
			}
			keyOf = (d) => d.slice(0, 7);
		}
		const counts = Object.fromEntries(keys.map((k) => [k, 0]));
		for (const r of inInterval(incidents, interval, today)) {
			const d = String(r.date).slice(0, 10);
			if (d > to) continue;
			const k = keyOf(d);
			if (k in counts) counts[k] += 1;
		}
		const axis = { day: 'Day (DD-MM)', week: 'Week starting (DD-MM)', month: 'Month (MM-YYYY)' }[mode];
		return cfg(
			'line',
			labels,
			[ds('Incidents', keys.map((k) => counts[k]), P.red, { cubicInterpolationMode: 'monotone', fill: true, backgroundColor: P.redFill, pointRadius: 4 })],
			'',
			{ ...lineOptions, scales: { ...lineOptions.scales, x: { title: { display: true, text: axis, font: { size: 11 } } } } }
		);
	}
	const g = groupBy(incidents ?? [], (r) => String(r.date).slice(0, 7));
	const k = Object.keys(g).sort().slice(-12);
	return cfg(
		'line',
		k.map(monthMY),
		[ds('Incidents', k.map((x) => g[x].length), P.red, { tension: 0.35, fill: true, backgroundColor: P.redFill, pointRadius: 4 })],
		'',
		{ plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
	);
}

export function hazardCategoryChart(categories, P) {
	return cfg(
		'bar',
		categories.map((c) => c[0]),
		[ds('Records', categories.map((c) => c[1]), P.navy, { borderRadius: 6 })],
		'',
		{ indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { precision: 0 } } } }
	);
}