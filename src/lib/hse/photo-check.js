import { writable } from 'svelte/store';
import { getSupabase } from '$lib/supabase';

export const PHOTO_CHECK_MODULES = ['tbm', 'ppe', 'hk'];

export const VERDICT_LABELS = {
	duplicate: 'Same photo uploaded again',
	reused: 'Same background and clothing',
	similar_background: 'Similar background',
	similar_clothing: 'Similar clothing'
};

export const photoChecks = writable({});

const loadedAt = new Map();
const CACHE_MS = 60_000;

async function authHeader() {
	const supabase = getSupabase();
	const { data } = (await supabase?.auth.getSession()) ?? {};
	const token = data?.session?.access_token;
	return token ? { Authorization: `Bearer ${token}` } : {};
}

export function canReviewPhotos(profile) {
	return Boolean(profile && (profile.isAdmin || profile.isSiteAdmin));
}

export async function loadPhotoChecks(module, { force = false } = {}) {
	if (!PHOTO_CHECK_MODULES.includes(module)) return;
	if (!force && Date.now() - (loadedAt.get(module) ?? 0) < CACHE_MS) return;
	const supabase = getSupabase();
	if (!supabase) return;
	loadedAt.set(module, Date.now());

	const { data, error } = await supabase
		.from('hse_photo_checks')
		.select('*')
		.eq('module', module)
		.eq('flagged', true)
		.order('checked_at', { ascending: false })
		.limit(2000);

	if (error) {
		console.warn('[photo-check] could not load results:', error.message);
		loadedAt.delete(module);
		return;
	}

	const map = {};
	for (const row of data ?? []) map[String(row.record_id)] = row;
	photoChecks.update((s) => ({ ...s, [module]: map }));
}

export function requestPhotoCheck(module, recordId) {
	if (!PHOTO_CHECK_MODULES.includes(module) || recordId == null || recordId === '') return;
	(async () => {
		try {
			await fetch('/api/hse/photo-check', {
				method: 'POST',
				keepalive: true,
				headers: { 'content-type': 'application/json', ...(await authHeader()) },
				body: JSON.stringify({ module, id: recordId })
			});
		} catch (error) {
			console.warn('[photo-check] could not start the check:', error?.message ?? error);
		}
	})();
}

export async function reviewPhotoCheck(check, status, note = '') {
	const res = await fetch('/api/hse/photo-check', {
		method: 'PATCH',
		headers: { 'content-type': 'application/json', ...(await authHeader()) },
		body: JSON.stringify({ id: check.id, status, note })
	});
	const body = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(body.error || `Could not save the review (${res.status}).`);

	const saved = body.check;
	photoChecks.update((s) => ({
		...s,
		[saved.module]: { ...(s[saved.module] ?? {}), [String(saved.record_id)]: saved }
	}));
	return saved;
}