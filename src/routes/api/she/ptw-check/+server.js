import { json } from '@sveltejs/kit';
import { createClient } from '@supabase/supabase-js';
import { env } from '$env/dynamic/private';
import { getRequestUser } from '$lib/server/supabase-admin';
import { callChecker, checkerConfigured, rateLimiter } from '$lib/server/checker';

const limited = rateLimiter(10);

async function canReadPermit(request, id) {
	const client = createClient(env.SUPABASE_URL ?? '', env.SUPABASE_ANON_KEY ?? '', {
		auth: { persistSession: false, autoRefreshToken: false },
		global: { headers: { Authorization: request.headers.get('authorization') ?? '' } }
	});
	const { data, error } = await client.from('hse_permits').select('id').eq('id', id).maybeSingle();
	return !error && Boolean(data);
}

export async function POST({ request }) {
	const user = await getRequestUser(request);
	if (!user) return json({ error: 'Not signed in.' }, { status: 401 });
	if (limited(user.id)) return json({ error: 'Too many requests. Try again in a minute.' }, { status: 429 });

	const body = await request.json().catch(() => ({}));
	const id = body.id == null ? '' : String(body.id);
	if (!id) return json({ error: 'id is required.' }, { status: 400 });
	if (!checkerConfigured()) {
		return json({ error: 'The document checker is not set up yet. Set PHOTO_CHECKER_URL and PHOTO_CHECKER_SECRET.' }, { status: 503 });
	}
	if (!(await canReadPermit(request, id))) return json({ error: 'This permit was not found.' }, { status: 404 });

	try {
		const res = await callChecker('/ptw/check', {
			json: true,
			body: JSON.stringify({ permit_id: id, force: body.force === true })
		});
		if (res.status === 503) return json({ error: 'The document checker has no AI key yet. Set ANTHROPIC_API_KEY on the checker service.' }, { status: 503 });
		if (!res.ok) {
			const detail = await res.text().catch(() => '');
			console.error('[ptw-check] checker error', res.status, detail.slice(0, 200));
			return json({ error: `Document checker returned ${res.status}.` }, { status: 502 });
		}
		return json({ queued: true });
	} catch (error) {
		console.error('[ptw-check] could not reach the checker:', error?.message ?? error);
		return json({ error: 'The document checker is not reachable right now. Try again in a minute.' }, { status: 502 });
	}
}