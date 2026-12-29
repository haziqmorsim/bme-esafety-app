import { writable } from 'svelte/store';
import { getSupabase } from '$lib/supabase';

export const PHOTO_CHECK_MODULES = ['tbm', 'ppe', 'hk'];

export const VERDICT_LABELS = {
	duplicate: 'Same photo uploaded again',
	reused: 'Same background and clothing',
	similar_background: 'Similar background',
	similar_clothing: 'Similar clothing'
};

export const QUALITY_LABELS = {
	blurry: 'Blurry Photo',
	dark: 'Too Dark',
	bright: 'Too Bright',
	small: 'Low Resolution'
};

export const QUALITY_HINTS = {
	blurry: 'This photo looks blurry. Hold the phone still and take it again.',
	dark: 'This photo is too dark. Turn on the flash or move to a brighter spot.',
	bright: 'This photo is too bright. Take it with the light behind you.',
	small: 'This photo is too small to show details. Upload the original photo.',
	no_people: 'No people were found in this photo. Make sure the team is in the picture.'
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

	const query = () => supabase.from('hse_photo_checks').select('*').eq('module', module);
	const latest = (q) => q.order('checked_at', { ascending: false }).limit(2000);
	let { data, error } = await latest(query().or('flagged.eq.true,quality_flagged.eq.true'));
	if (error && /quality_flagged/.test(error.message ?? '')) {
		({ data, error } = await latest(query().eq('flagged', true)));
	}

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
			const res = await fetch('/api/she/photo-check', {
				method: 'POST',
				keepalive: true,
				headers: { 'content-type': 'application/json', ...(await authHeader()) },
				body: JSON.stringify({ module, id: recordId })
			});
			if (!res.ok) console.warn('[photo-check] could not start the check:', res.status);
		} catch (error) {
			console.warn('[photo-check] could not start the check:', error?.message ?? error);
		}
	})();
}

/**
 * @param {string} module
 * @param {Blob} blob
 * @returns {Promise<string[]>}
 */
export async function checkPhotoQuality(module, blob) {
	if (!PHOTO_CHECK_MODULES.includes(module) || !blob) return [];
	try {
		const res = await fetch(`/api/she/photo-quality?module=${module}`, {
			method: 'POST',
			headers: { 'content-type': 'image/jpeg', ...(await authHeader()) },
			body: blob,
			signal: AbortSignal.timeout(15_000)
		});
		if (!res.ok) return [];
		const { issues } = await res.json();
		return (issues ?? []).filter((issue) => QUALITY_HINTS[issue]);
	} catch {
		return [];
	}
}

export async function reviewPhotoCheck(check, status, note = '') {
	const res = await fetch('/api/she/photo-check', {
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