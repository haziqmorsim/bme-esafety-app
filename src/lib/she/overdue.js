import { derived, readable, writable } from "svelte/store";
import { page } from "$app/stores";
import { getSupabase } from "$lib/supabase";
import { appSettings } from "$lib/settings";
import { sheProfile } from "./context";
import { clock, deadlineStatus, mytToday } from "./deadlines";
import { weekStart, shiftDay } from "./weekly";

const SOURCES = {
    tbm: { table: 'tbm_submissions', date: 'meeting_date' },
	ppe: { table: 'ppe_submissions', date: 'week_start', match: { is_weekly: true } },
	hkp: { table: 'hkp_submissions', date: 'activity_date' },
	inspection: { table: 'hse_inspections', date: 'inspection_date' },
	'she-audit': { table: 'hse_she_audits', date: 'audit_date' },
	training: { table: 'hse_trainings', date: 'training_date' }
};

export function periodOf(kind, today) {
    if (kind === 'weekly') {
        const start = weekStart(today);
        return { start, end: shiftDay(start, 7) };
    }
    if (kind === 'monthly') {
        const [year, month] = today.split('-').map(Number);
        return { start: `${today.slice(0, 7)}-01`, end: new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10) };
    }
    return { start: today, end: shiftDay(today, 1) };
}

const revision = writable(0);

export function recheckSubmissions() {
    revision.update((n) => n + 1);
}

async function hasSubmitted({ key, userId, start, end }) {
    const supabase = getSupabase();
    if (!supabase) return null;
    const source = SOURCES[key];
    try {
        let query = supabase.from(source.table).select('id').eq('created_by', userId).gte(source.date, start).lt(source.date, end);
        for (const [column, value] of Object.entries(source.match ?? {})) query = query.eq(column, value);
        const { data, error } = await query.limit(1);
        return error ? null : data.length > 0;
    } catch {
        return null;
    }
}

export const overdueForms = readable({}, (set) => {
    if (typeof window === 'undefined') return () => {};

    const submitted = new Map();
    let due = [];
    let checkedFor = '';
    let published = '';
    let run = 0;

    function publish() {
        const late = due.filter((d) => submitted.get(d.id) === false);
        const signature = late.map((d) => `${d.id}|${d.status.deadline}`).join();
        if (signature === published) return;
        published = signature;
        set(Object.fromEntries(late.map((d) => [d.key, d.status])));
    }

    async function  check() {
        const mine = ++run;
        const results = await Promise.all(due.map(async (d) => [d.id, await hasSubmitted(d)]));
        if (mine !== run) return;
        for (const [id, result] of results) if (result !== null) submitted.set(id, result);
        publish();
    }

    const stop = derived([clock, appSettings, sheProfile, page, revision], (values) => values).subscribe(
        ([now, settings, profile, current, version]) => {
            due = [];
            if (profile?.id && profile.canSubmit && !profile.isPortal) {
                const today = mytToday(now);
                for (const key of Object.keys(SOURCES)) {
                    const status = deadlineStatus(settings.hse_deadlines?.[key], now);
                    if (!status?.over) continue;
                    const { start, end } = periodOf(status.kind, today);
                    due.push({ key, status, userId: profile.id, start, end, id: `${profile.id}|${key}|${start}` });
                }
            }

            const wanted = `${version}|${current.url.pathname}|${due.map((d) => d.id).join()}`;
            if (wanted !== checkedFor) {
                checkedFor = wanted;
                check();
            }
            publish();
        }
    );

    const onReturn = () => {
        if (document.visibilityState === 'visible') recheckSubmissions();
    };
    document.addEventListener('visibilitychange', onReturn);

    return () => {
        stop();
        document.removeEventListener('visibilitychange', onReturn);
    };
});