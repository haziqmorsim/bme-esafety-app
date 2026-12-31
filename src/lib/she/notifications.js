import { derived, get, writable } from 'svelte/store';
import { getSupabase } from '$lib/supabase';

const TABLE = 'app_notifications';
const COLUMNS = 'id, created_at, kind, title, body, link, site, record_table, record_id, read_at';
const LIMIT = 50;
const POLL_MS = 60_000;

export const notifications = writable([]);
export const notificationState = writable('idle');
export const unreadCount = derived(notifications, (list) => list.filter((n) => !n.read_at).length);

let userId = null;
let timer = null;
let channel = null;
let inflight = null;

function missingSetup(error) {
	return error?.code === '42P01' || error?.code === 'PGRST205' || /schema cache|does not exist/i.test(error?.message ?? '');
}

export function refreshNotifications() {
	const supabase = getSupabase();
	const id = userId;
	if (!supabase || !id) return Promise.resolve();
	if (inflight) return inflight;

	const job = (async () => {
		try {
			const { data, error } = await supabase
				.from(TABLE)
				.select(COLUMNS)
				.eq('user_id', id)
				.order('created_at', { ascending: false })
				.limit(LIMIT);
			if (id !== userId) return;
			if (error) throw error;
			notifications.set(data ?? []);
			notificationState.set('ready');
			listen(supabase, id);
		} catch (error) {
			if (id !== userId) return;
			if (missingSetup(error)) notificationState.set('unavailable');
			else if (get(notificationState) !== 'ready') notificationState.set('error');
		} finally {
			if (inflight === job) inflight = null;
		}
	})();
	inflight = job;
	return job;
}

function listen(supabase, id) {
	if (channel) return;
	channel = supabase
		.channel(`app-notifications-${id}-${Date.now()}`)
		.on('postgres_changes', { event: '*', schema: 'public', table: TABLE, filter: `user_id=eq.${id}` }, () => refreshNotifications())
		.subscribe();
}

function onVisible() {
	if (document.visibilityState === 'visible' && get(notificationState) !== 'unavailable') refreshNotifications();
}

export function startNotifications(id) {
	if (id === userId) return;
	stopNotifications();
	if (!id) return;
	userId = id;
	notificationState.set('loading');
	refreshNotifications();
	timer = setInterval(onVisible, POLL_MS);
	document.addEventListener('visibilitychange', onVisible);
}

export function stopNotifications() {
	if (timer) clearInterval(timer);
	timer = null;
	if (userId) document.removeEventListener('visibilitychange', onVisible);
	if (channel) getSupabase()?.removeChannel(channel);
	channel = null;
	inflight = null;
	userId = null;
	notifications.set([]);
	notificationState.set('idle');
}

async function markWhere(filter, matches) {
	const supabase = getSupabase();
	if (!supabase || !userId) return;
	const readAt = new Date().toISOString();
	const before = get(notifications);
	notifications.update((list) => list.map((n) => (!n.read_at && matches(n) ? { ...n, read_at: readAt } : n)));
	const { error } = await filter(supabase.from(TABLE).update({ read_at: readAt }).eq('user_id', userId).is('read_at', null));
	if (error) {
		notifications.set(before);
		throw new Error('Could not update the notification. Please try again.');
	}
}

export function markRead(id) {
	return markWhere(
		(query) => query.eq('id', id),
		(n) => n.id === id
	);
}

export function markAllRead() {
	return markWhere(
		(query) => query,
		() => true
	);
}