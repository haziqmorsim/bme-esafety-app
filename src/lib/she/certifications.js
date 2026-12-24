import { writable, get } from "svelte/store";
import { getSupabase } from "$lib/supabase";
import { friendlyError, logAudit } from "./data";
import { mytToday } from "./deadlines";

export const certifications = writable([]);
export const certState = writable('idle');
export const certError = writable('');

export const CERT_TYPES = ['SSS', 'SHO'];

export function fromCertRow(r) {
    return {
        id: r.id,
        profileId: r.profile_id ?? '',
        name: r.employee_name ?? '',
        employee: r.employee_id ?? '',
        type: r.cert_type === 'SHO' ? 'SHO' : 'SSS',
        registration: r.registration_no ?? '',
        certExpiry: r.cert_expiry ?? '',
        cidbExpiry: r.cidb_expiry ?? '',
        contractStart: r.contract_start ?? '',
        contractEnd: r.contract_end ?? '',
        hasContract: 'contract_start' in r,
        updatedAt: r.updated_at ?? r.created_at
    };
}

export function toCertRow(c) {
    const row = {
        profile_id: c.profileId || null,
        employee_name: c.name.trim(),
        employee_id: c.employee.trim(),
        cert_type: c.type === 'SHO' ? 'SHO' : 'SSS',
        registration_no: c.registration?.trim() || null,
        cert_expiry: c.certExpiry || null,
        cidb_expiry: c.cidbExpiry || null,
        updated_at: new Date().toISOString()
    };
    if (c.hasContract || c.contractStart || c.contractEnd) {
        row.contract_start = c.contractStart || null;
        row.contract_end = c.contractEnd || null;
    }
    return row;
}

export async function loadCertifications({ force = false } = {}) {
    if (!force && get(certState) === 'ready') return get(certifications);
    const supabase = getSupabase();
    if (!supabase) return [];
    certState.set('loading');
    const { data, error } = await supabase
        .from('hse_certifications')
        .select('*')
        .order('employee_name');
    if (error) {
        certState.set('error');
        certError.set(friendlyError(error));
        return [];
    }
    const list = (data ?? []).map(fromCertRow);
    certifications.set(list);
    certState.set('ready');
    certError.set('');
    return list;
}

export async function saveCertification(cert) {
    const supabase = getSupabase();
    if (!supabase) throw new Error('You are not signed in.');
    const row = toCertRow(cert);
    const query = cert.id
        ? supabase.from('hse_certifications').update(row).eq('id', cert.id).select('*')
        : supabase.from('hse_certifications').insert(row).select('*');
    const { data, error } = await query;
    if (error) {
        if (/contract_(start|end)/.test(error.message ?? '')) {
            throw new Error('The Employment Contract Date fields are not set up yet. Run she_v4_migration.sql in the Supabase SQL Editor.');
        }
        if (/duplicate|unique/i.test(error.message)) throw new Error('Employee ID already exists.');
        throw new Error(friendlyError(error));
    }
    if (!data?.length) throw new Error('The record was not saved. Only admins can change the register.');
    const saved = fromCertRow(data[0]);
    certifications.update((list) => cert.id
        ? list.map((c) => (c.id === saved.id ? saved : c))
        : [...list, saved].sort((a, b) => a.name.localeCompare(b.name))
    );
    logAudit(cert.id ? 'Updated certification' : 'Added certification', `cert:${saved.id}`, `${saved.name} ${saved.type}`);
    return saved;
}

export async function deleteCertification(cert) {
    const supabase = getSupabase();
    if (!supabase) throw new Error('You are not signed in');
    const { data, error } = await supabase
        .from('hse_certifications')
        .delete()
        .eq('id', cert.id)
        .select('id');
    if (error) throw new Error(friendlyError(error));
    if (!data?.length) throw new Error('The record was not deleted. Only admins can change the register.');
    certifications.update((list) => list.filter((c) => c.id !== cert.id));
    logAudit('Deleted certification', `cert:${cert.id}`, cert.name);
}

export function validity(expiry, now = new Date()) {
    if (!expiry || !Number.isFinite(Date.parse(expiry))) return {
        label: 'Not recorded',
        tone: 'muted',
        days: null
    };
    const today = Date.parse(mytToday(now));
    const days = Math.round((Date.parse(String(expiry).slice(0, 10)) - today) / 86400000);
    if (days < 0) return {
        label: 'Overdue',
        tone: 'bad',
        days
    };
    if (days === 0) return {
        label: 'Expires today',
        tone: 'warn',
        days
    };
    if (days <= 30) return {
        label: 'Due soon',
        tone: 'warn',
        days
    };
    return {
        label: 'Valid',
        tone: 'ok',
        days
    };
}

export function findSssCertification(list, name, profile) {
    const wanted = String(name ?? '').trim().toLowerCase();
    if (!wanted) return null;
    const sss = list.filter((c) => c.type === 'SSS');
    return (
        sss.find((c) => c.name.trim().toLowerCase() === wanted) ??
        (String(profile?.name ?? '').trim().toLowerCase() === wanted ? sss.find((c) => c.profileId === profile.id) : null) ??
        null
    );
}

export function findOwnCertification(list, profile, type) {
    if (!profile) return null;
    const name = String(profile.name ?? '').trim().toLowerCase();
    const mine = list.filter((c) => (c.profileId && c.profileId === profile.id) || (name && c.name.trim().toLowerCase() === name));
    return mine.find((c) => c.type === type) ?? null;
}