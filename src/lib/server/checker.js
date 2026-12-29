import { env } from '$env/dynamic/private';

export function checkerConfigured() {
	return Boolean(env.PHOTO_CHECKER_URL && env.PHOTO_CHECKER_SECRET);
}

/**
 * @param {string} path
 * @param {{ body: BodyInit, json?: boolean, timeout?: number }} options
 */
export function callChecker(path, { body, json = false, timeout = 15_000 }) {
	const base = String(env.PHOTO_CHECKER_URL ?? '').replace(/\/+$/, '');
	return fetch(`${base}${path}`, {
		method: 'POST',
		headers: { 'x-checker-secret': env.PHOTO_CHECKER_SECRET ?? '', ...(json ? { 'content-type': 'application/json' } : {}) },
		body,
		signal: AbortSignal.timeout(timeout)
	});
}

export async function checkerHealth(timeout = 8_000) {
	const base = String(env.PHOTO_CHECKER_URL ?? '').replace(/\/+$/, '');
	const res = await fetch(`${base}/health`, { signal: AbortSignal.timeout(timeout) });
	if (!res.ok) throw new Error(`Checker returned ${res.status}.`);
	return res.json();
}

/** @param {number} perMinute */
export function rateLimiter(perMinute) {
	/** @type {Map<string, number[]>} */
	const calls = new Map();
	return (userId) => {
		const now = Date.now();
		const recent = (calls.get(userId) ?? []).filter((t) => now - t < 60_000);
		recent.push(now);
		calls.set(userId, recent);
		return recent.length > perMinute;
	};
}