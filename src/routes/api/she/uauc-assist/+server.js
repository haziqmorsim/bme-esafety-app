import { json } from '@sveltejs/kit';
import { getRequestUser } from '$lib/server/supabase-admin';
import { callChecker, checkerConfigured, checkerHealth, rateLimiter } from '$lib/server/checker';
import { UAUC_CATEGORIES, UAUC_CLASSIFICATIONS, UAUC_OTHER, UAUC_SHE } from '$lib/she/constants';

export const config = { maxDuration: 60 };

const MAX_PHOTOS = 3;
const MAX_TOTAL_BYTES = 4 * 1024 * 1024;
const MAX_NOTES = 1500;
const limited = rateLimiter(10);

const OPTIONS = JSON.stringify(
	UAUC_CLASSIFICATIONS.flatMap((classification) =>
		UAUC_SHE[classification].flatMap((category) =>
			[...(UAUC_CATEGORIES[category] ?? []), UAUC_OTHER].map((description) => [classification, category, description])
		)
	)
);

export async function GET({ request }) {
	const user = await getRequestUser(request);
	if (!user) return json({ error: 'Not signed in.' }, { status: 401 });
	if (!checkerConfigured()) return json({ available: false });
	try {
		const health = await checkerHealth();
		return json({ available: health.ai_ready === true });
	} catch {
		return json({ available: true });
	}
}

export async function POST({ request }) {
	const user = await getRequestUser(request);
	if (!user) return json({ error: 'Not signed in.' }, { status: 401 });
	if (limited(user.id)) return json({ error: 'Too many requests. Try again in a minute.' }, { status: 429 });
	if (!checkerConfigured()) return json({ error: 'The report assistant is not set up yet.' }, { status: 503 });

	const input = await request.formData().catch(() => null);
	if (!input) return json({ error: 'The request is not valid.' }, { status: 400 });
	const notes = String(input.get('notes') ?? '').trim().slice(0, MAX_NOTES);
	const photos = input.getAll('photos').filter((p) => typeof p !== 'string' && p.size > 0).slice(0, MAX_PHOTOS);
	if (!notes && !photos.length) return json({ error: 'Add a photo or a few words first.' }, { status: 400 });
	if (photos.reduce((sum, p) => sum + p.size, 0) > MAX_TOTAL_BYTES) return json({ error: 'The photos are too large.' }, { status: 413 });

	const form = new FormData();
	form.set('options', OPTIONS);
	form.set('notes', notes);
	form.set('language', input.get('language') === 'ms' ? 'ms' : 'en');
	photos.forEach((photo, i) => form.append('photos', photo, `photo-${i + 1}.jpg`));

	try {
		const res = await callChecker('/uauc/suggest', { body: form, timeout: 55_000 });
		if (res.ok) return json(await res.json());
		console.error('[uauc-assist] checker error', res.status, (await res.text().catch(() => '')).slice(0, 200));
		if (res.status === 503) return json({ error: 'The report assistant is not set up yet.' }, { status: 503 });
		if (res.status === 400) return json({ error: 'One of the photos could not be read. Remove it and try again.' }, { status: 400 });
		return json({ error: 'The report assistant could not answer. Fill in the form yourself, or try again.' }, { status: 502 });
	} catch (error) {
		console.error('[uauc-assist] could not reach the checker:', error?.message ?? error);
		return json({ error: 'The report assistant is not reachable right now. Fill in the form yourself, or try again in a minute.' }, { status: 502 });
	}
}