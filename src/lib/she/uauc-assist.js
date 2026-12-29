import { getSupabase } from '$lib/supabase';

export const MAX_ASSIST_PHOTOS = 3;
const MAX_SIDE = 1400;
const URL_PATH = '/api/she/uauc-assist';

async function authHeader() {
	const { data } = (await getSupabase()?.auth.getSession()) ?? {};
	const token = data?.session?.access_token;
	return token ? { Authorization: `Bearer ${token}` } : {};
}

export const assistPhotos = (items) => (items ?? []).filter((item) => item?.blob && item.kind !== 'pdf').slice(0, MAX_ASSIST_PHOTOS);

export async function assistAvailable() {
	try {
		const res = await fetch(URL_PATH, { headers: await authHeader() });
		return res.ok && (await res.json()).available === true;
	} catch {
		return false;
	}
}

async function shrink(blob) {
	try {
		const image = await createImageBitmap(blob);
		const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
		const canvas = document.createElement('canvas');
		canvas.width = Math.max(1, Math.round(image.width * scale));
		canvas.height = Math.max(1, Math.round(image.height * scale));
		canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
		image.close?.();
		return (await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8))) ?? blob;
	} catch {
		return blob;
	}
}

/**
 * @param {{ photos: any[], notes: string, language: string, signal?: AbortSignal }} input
 */
export async function suggestUauc({ photos, notes, language, signal }) {
	const form = new FormData();
	form.set('notes', notes);
	form.set('language', language);
	for (const item of assistPhotos(photos)) form.append('photos', await shrink(item.blob), 'photo.jpg');

	let res;
	try {
		res = await fetch(URL_PATH, { method: 'POST', headers: await authHeader(), body: form, signal });
	} catch (error) {
		if (error?.name === 'AbortError') throw error;
		throw new Error('Could not reach the server. Check your connection and try again.');
	}
	const body = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(body.error || 'The report assistant could not answer. Fill in the form yourself, or try again.');
	return body;
}