import { json } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { getRequestUser, getSupabaseAdmin } from '$lib/server/supabase-admin';
import { hasAdminDepartment } from '$lib/admin';
import { fromStored } from '$lib/she/stored-values';

const MODULES = new Set(['tbm', 'ppe', 'hk']);
const STATUSES = new Set(['pending', 'confirmed', 'dismissed']);
const LIMIT_PER_MINUTE = 30;
const TIMEOUT_MS = 15_000;

/** @type {Map<string, number[]>} */
const calls = new Map();

function limited(userId) {
	const now = Date.now();
	const recent = (calls.get(userId) ?? []).filter((t) => now - t < 60_000);
	recent.push(now);
	calls.set(userId, recent);
	return recent.length > LIMIT_PER_MINUTE;
}

function checkerUrl(path) {
	const base = String(env.PHOTO_CHECKER_URL ?? '').replace(/\/+$/, '');
	return base ? `${base}${path}` : '';
}

function displayName(p, fallback) {
	const full = [p?.first_name, p?.last_name].filter(Boolean).join(' ').trim();
	return full || p?.nickname || p?.email || fallback;
}

export async function GET({ request }) {
	const user = await getRequestUser(request);
	if (!user) return json({ error: 'Not signed in.' }, { status: 401 });
	return json({ configured: Boolean(env.PHOTO_CHECKER_URL && env.PHOTO_CHECKER_SECRET) });
}

export async function POST({ request }) {
	const user = await getRequestUser(request);
	if (!user) return json({ error: 'Not signed in.' }, { status: 401 });
	if (limited(user.id)) return json({ error: 'Too many requests. Try again in a minute.' }, { status: 429 });

	const body = await request.json().catch(() => ({}));
	const module = String(body.module ?? '');
	const id = body.id == null ? '' : String(body.id);
	if (!MODULES.has(module) || !id) return json({ error: 'module and id are required.' }, { status: 400 });

	const url = checkerUrl('/check');
	if (!url || !env.PHOTO_CHECKER_SECRET) return json({ queued: false, configured: false });

	try {
		const res = await fetch(url, {
			method: 'POST',
			headers: { 'content-type': 'application/json', 'x-checker-secret': env.PHOTO_CHECKER_SECRET },
			body: JSON.stringify({ module, record_id: id }),
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
		if (!res.ok) {
			const detail = await res.text().catch(() => '');
			console.error('[photo-check] checker error', res.status, detail.slice(0, 200));
			return json({ queued: false, error: `Photo checker returned ${res.status}.` }, { status: 502 });
		}
		return json({ queued: true });
	} catch (error) {
		console.error('[photo-check] could not reach the checker:', error?.message ?? error);
		return json({ queued: false, error: 'Photo checker is not reachable right now.' }, { status: 502 });
	}
}

export async function PATCH({ request }) {
	const user = await getRequestUser(request);
	if (!user) return json({ error: 'Not signed in.' }, { status: 401 });

	const body = await request.json().catch(() => ({}));
	const id = String(body.id ?? '');
	const status = String(body.status ?? '');
	const note = String(body.note ?? '').trim().slice(0, 500);
	if (!id || !STATUSES.has(status)) return json({ error: 'id and a valid status are required.' }, { status: 400 });

	const admin = getSupabaseAdmin();
	const [{ data: profile }, { data: check, error: checkError }] = await Promise.all([
		admin
			.from('profiles')
			.select('first_name, last_name, nickname, email, department, hse_role, hse_sites')
			.eq('id', user.id)
			.maybeSingle(),
		admin.from('hse_photo_checks').select('id, site').eq('id', id).maybeSingle()
	]);
	if (checkError) return json({ error: checkError.message }, { status: 500 });
	if (!check) return json({ error: 'This photo check no longer exists.' }, { status: 404 });

	const role = fromStored(profile?.hse_role ?? 'Submitter');
	const sites = Array.isArray(profile?.hse_sites) ? profile.hse_sites : [];
	const allowed =
		hasAdminDepartment(profile?.department) ||
		role === 'SHE Admin' ||
		(role === 'Site Admin' && (!sites.length || sites.includes(check.site)));
	if (!allowed) return json({ error: 'Only SHE or site admins can review photo alerts.' }, { status: 403 });

	const reviewed = status !== 'pending';
	const { data: saved, error } = await admin
		.from('hse_photo_checks')
		.update({
			status,
			review_note: reviewed ? note || null : null,
			reviewed_by: reviewed ? user.id : null,
			reviewed_by_name: reviewed ? displayName(profile, user.email ?? 'Admin') : null,
			reviewed_at: reviewed ? new Date().toISOString() : null
		})
		.eq('id', id)
		.select('*')
		.single();
	if (error) return json({ error: error.message }, { status: 500 });

	try {
		await admin.from('hse_audit_log').insert({
			user_id: user.id,
			user_name: displayName(profile, user.email ?? ''),
			action: `Photo alert ${status}`,
			target: `${saved.module}:${saved.record_id}`,
			detail: note.slice(0, 500)
		});
	} catch {
		// the audit trail is best-effort
	}

	return json({ check: saved });
}