import { json } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { getRequestUser } from '$lib/server/supabase-admin';

const API_URL = 'https://api.anthropic.com/v1/messages';
const DEFAULT_MODEL = 'claude-sonnet-5-5';
const LIMIT_PER_MINUTE = 20;
const MAX_TEXT = 4000;

const CATEGORIES = [
	'Machinery / Tools',
	'Hot Work',
	'Working at Height',
	'Confined Space',
	'Lifting Operations',
	'Electrical',
	'Chemical / Hazardous Substance',
	'Housekeeping / Slip-Trip-Fall',
	'Fire / Explosion',
	'PPE Non-compliance',
	'Environmental',
	'Manual Handling / Ergonomic',
	'Other'
];

/** @type {Map<string, number[]>} */
const calls = new Map();

function limited(userId) {
	const now = Date.now();
	const recent = (calls.get(userId) ?? []).filter((t) => now - t < 60_000);
	recent.push(now);
	calls.set(userId, recent);
	return recent.length > LIMIT_PER_MINUTE;
}

function configured() {
	return Boolean(env.ANTHROPIC_API_KEY);
}

async function claude(system, messages, maxTokens = 900) {
	const res = await fetch(API_URL, {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			'x-api-key': env.ANTHROPIC_API_KEY,
			'anthropic-version': '2023-06-01'
		},
		body: JSON.stringify({
			model: env.SHE_ASSISTANT_MODEL || env.HSE_ASSISTANT_MODEL || DEFAULT_MODEL,
			max_tokens: maxTokens,
			system,
			messages
		})
	});
	if (!res.ok) {
		const detail = await res.text().catch(() => '');
		throw new Error(`Anthropic API ${res.status}: ${detail.slice(0, 200)}`);
	}
	const body = await res.json();
	return (body.content ?? [])
		.filter((c) => c.type === 'text')
		.map((c) => c.text)
		.join('')
		.trim();
}

function parseJson(text) {
	const start = text.indexOf('{');
	const end = text.lastIndexOf('}');
	if (start < 0 || end <= start) return null;
	try {
		return JSON.parse(text.slice(start, end + 1));
	} catch {
		return null;
	}
}

const clip = (s, n = MAX_TEXT) => String(s ?? '').slice(0, n);

export async function GET({ request }) {
	const user = configured() ? await getRequestUser(request).catch(() => null) : null;
	return json({ configured: configured() && Boolean(user) });
}

export async function POST({ request }) {
	if (!configured()) return json({ error: 'not_configured' }, { status: 503 });

	const user = await getRequestUser(request).catch(() => null);
	if (!user) return json({ error: 'unauthorized' }, { status: 401 });
	if (limited(user.id)) return json({ error: 'rate_limited' }, { status: 429 });

	let body;
	try {
		body = await request.json();
	} catch {
		return json({ error: 'invalid' }, { status: 400 });
	}

	try {
		if (body.mode === 'extract') {
			const similar = Array.isArray(body.similar) ? body.similar.slice(0, 4) : [];
			const context = similar.length
				? similar.map((s) => `- ${clip(s.title, 200)} [${clip(s.category, 60)}] controls: ${(s.controls ?? []).map((c) => clip(c, 200)).join('; ')}`).join('\n')
				: '(none)';
			const system =
				'You are a SHE specialist at Boilermech Sdn Bhd (boiler and heavy fabrication, Malaysia; OSHA 1994 / DOSH context). ' +
				'Analyse the report and return ONLY JSON: {"title":string,"category":one of ' +
				CATEGORIES.join('|') +
				',"activity":string,"consequence":string,"controls":[3-6 practical control measures following the hierarchy of controls]}. ' +
				'Write in the same language as the report (English or Bahasa Malaysia). Reuse relevant controls from similar records and add extra ones.';
			const text = await claude(system, [
				{ role: 'user', content: `Report type: ${clip(body.kind, 20)}\nSimilar records:\n${context}\nReport: ${clip(body.text)}` }
			]);
			const out = parseJson(text);
			if (!out?.title) return json({ error: 'bad_output' }, { status: 502 });
			if (!CATEGORIES.includes(out.category)) out.category = 'Other';
			return json(out);
		}

		if (body.mode === 'chat') {
			const ctx = body.context ?? {};
			const pages = (ctx.pages ?? []).map((p) => `${clip(p.label, 80)} (${clip(p.href, 60)})`).join(', ');
			const system =
				'You are the SHE Assistant of the Boilermech Integrated SHE Management System (boiler and heavy fabrication, Malaysia; OSHA 1994 / DOSH context). ' +
				'Help users navigate the app and with SHE tasks: toolbox meetings, permits to work, PPE checklists, housekeeping inspections, incidents, stop work orders, UAUC, inspections, training and SHE audits. ' +
				'Reply in the same language as the user (English or Bahasa Malaysia). Be concise and practical. Plain text only, no markdown. ' +
				'Never invent records, names, numbers or IDs; you cannot see the database. ' +
				'Return ONLY JSON: {"reply":string,"href":string or null} where href is one page path from the list when the user should open it.\n' +
				`Today: ${clip(ctx.today, 20)}. User: ${clip(ctx.user?.name, 80)} (${clip(ctx.user?.role, 30)}). Selected site: ${clip(ctx.site, 80)}, area: ${clip(ctx.area, 80)}.\n` +
				`Pages: ${pages}\nSubmission deadlines: ${(ctx.deadlines ?? []).map((d) => clip(d, 120)).join('; ')}`;
			const history = (Array.isArray(body.history) ? body.history : [])
				.filter((m) => m && (m.role === 'user' || m.role === 'assistant') && m.text)
				.slice(-8)
				.map((m) => ({ role: m.role, content: clip(m.text, 1500) }));
			while (history.length && history[0].role !== 'user') history.shift();
			if (!history.length || history[history.length - 1].role !== 'user') {
				history.push({ role: 'user', content: clip(body.text) });
			}
			const text = await claude(system, history);
			const out = parseJson(text) ?? { reply: text, href: null };
			return json({ reply: clip(out.reply, 3000), href: typeof out.href === 'string' ? out.href : null });
		}

		return json({ error: 'invalid_mode' }, { status: 400 });
	} catch (error) {
		console.error('[she assistant]', error);
		return json({ error: 'ai_failed' }, { status: 502 });
	}
}