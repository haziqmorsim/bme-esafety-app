import { getSupabase } from '$lib/supabase';

const POLL_MS = 4000;
const MAX_WAIT_MS = 4 * 60_000;
const STUCK_MS = 10 * 60_000;

export function checkedFiles(permit) {
	const files = {};
	for (const [key, doc] of Object.entries(permit?.documents ?? {})) if (doc?.path) files[key] = doc.path;
	const seen = new Set(Object.values(files));
	for (const w of permit?.aespWorkers ?? []) {
		const path = w?.certificate?.path;
		if (!path || seen.has(path)) continue;
		seen.add(path);
		files[`aesp:${w.id}`] = path;
	}
	return files;
}

export const hasDocuments = (permit) => Object.keys(checkedFiles(permit)).length > 0;

export function isStale(check, permit) {
	if (check?.status !== 'done') return false;
	const now = checkedFiles(permit);
	const then = check.sources?.documents ?? {};
	const keys = new Set([...Object.keys(now), ...Object.keys(then)]);
	const load = (v) => (v == null || v === '' ? null : Number(v));
	return [...keys].some((k) => now[k] !== then[k]) || load(check.sources?.lifting_tonnes) !== load(permit?.liftingTonnes);
}

export const isRunning = (check) => check?.status === 'running' && Date.now() - Date.parse(check.started_at) < STUCK_MS;

export async function loadPtwCheck(id) {
	const supabase = getSupabase();
	if (!supabase) return null;
	const { data, error } = await supabase.from('hse_ptw_doc_checks').select('*').eq('permit_id', String(id)).maybeSingle();
	if (error) {
		if (/does not exist|schema cache|Could not find the table/i.test(error.message ?? '')) {
			throw new Error('The document checker is not set up yet. Run she_ai_checks.sql in the Supabase SQL Editor.');
		}
		throw new Error('Could not load the document check.');
	}
	return data;
}

export async function startPtwCheck(id, { force = false } = {}) {
	const { data } = (await getSupabase()?.auth.getSession()) ?? {};
	const token = data?.session?.access_token;
	const res = await fetch('/api/she/ptw-check', {
		method: 'POST',
		keepalive: true,
		headers: { 'content-type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
		body: JSON.stringify({ id, force })
	});
	const body = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(body.error || `Could not start the document check (${res.status}).`);
}

export function requestPtwCheck(id) {
	startPtwCheck(id).catch((error) => console.warn('[ptw-check]', error?.message ?? error));
}

/**
 * @param {string} id
 * @param {{ since?: string | null, cancelled?: () => boolean }} [options]
 */
export async function waitForPtwCheck(id, { since = null, cancelled = () => false } = {}) {
	const end = Date.now() + MAX_WAIT_MS;
	while (Date.now() < end) {
		await new Promise((resolve) => setTimeout(resolve, POLL_MS));
		if (cancelled()) return null;
		const check = await loadPtwCheck(id).catch(() => null);
		if (cancelled()) return null;
		if (check && check.status !== 'running' && check.checked_at !== since) return check;
	}
	throw new Error('The check is taking longer than usual. Open this permit again in a few minutes.');
}