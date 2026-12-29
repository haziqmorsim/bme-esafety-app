import { json } from '@sveltejs/kit';
import { getRequestUser } from '$lib/server/supabase-admin';
import { callChecker, checkerConfigured, rateLimiter } from '$lib/server/checker';

const MODULES = new Set(['tbm', 'ppe', 'hk']);
const MAX_BYTES = 4 * 1024 * 1024;
const limited = rateLimiter(60);

export async function POST({ request, url }) {
	const user = await getRequestUser(request);
	if (!user) return json({ error: 'Not signed in.' }, { status: 401 });
	if (limited(user.id)) return json({ error: 'Too many requests. Try again in a minute.' }, { status: 429 });

	const module = url.searchParams.get('module') ?? '';
	if (!MODULES.has(module)) return json({ error: 'Unknown module.' }, { status: 400 });
	if (!checkerConfigured()) return json({ configured: false, issues: [] });

	const photo = await request.arrayBuffer();
	if (!photo.byteLength) return json({ error: 'No photo received.' }, { status: 400 });
	if (photo.byteLength > MAX_BYTES) return json({ error: 'The photo is too large.' }, { status: 413 });

	const form = new FormData();
	form.set('module', module);
	form.set('photo', new Blob([photo], { type: 'image/jpeg' }), 'photo.jpg');
	try {
		const res = await callChecker('/quality', { body: form, timeout: 12_000 });
		if (!res.ok) return json({ error: `Photo checker returned ${res.status}.` }, { status: 502 });
		const result = await res.json();
		return json({ configured: true, issues: Array.isArray(result.issues) ? result.issues : [] });
	} catch (error) {
		console.error('[photo-quality] could not reach the checker:', error?.message ?? error);
		return json({ error: 'Photo checker is not reachable right now.' }, { status: 502 });
	}
}