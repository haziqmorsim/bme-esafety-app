import { get, writable } from "svelte/store";
import { getSupabase } from "$lib/supabase";
import { sheProfile } from "./context";
import { friendlyError, logAudit, remarksPatch } from "./data";

export const NOISE_QUESTIONS = [
    'Is a raised voice needed to communicate with someone about one meter away?',
	'Do your employees notice a reduction in hearing over the course of the day?',
	'Are your employees using noisy powered tools or machinery?',
	'Are there noises due to impacts or explosive sources?',
	'Are personal hearing protectors (PHP) used for some work?',
	'Do your workers complain that there is too much noise or that they cannot clearly hear instructions or warning signals?',
	'Do your workers experience ringing in the ears or sound heard differently in each ear?',
	'Has any employee started experiencing difficulties in hearing after working here?',
	'Does any equipment have manufacturer’s information (including labels) indicating noise levels greater than peak sound pressure level of 140 dB(C) or sound pressure level of 82 dB(A)?',
	'Does the latest noise risk assessment indicate exposure to Noise Exposure Limit?'
];

export const ANSWERS = ['Yes', 'No', 'N/A'];
export const COVERAGE_STATES = ['Verified', 'Pending Verification', 'Not Conducted'];
export const REQUIREMENTS = ['Required (Additional)', 'No Action Required', 'Further Review Required', 'Not Determined'];

export function screeningResult(a) {
    if (a.includes('Yes')) return 'Possible excessive noise — refer for further assessment.';
    if (a.includes('N/A')) return 'No Yes recorded; N/A items require review.';
    return 'No positive screening answers recorded; not proof of safe exposure.';
}

export function requirement(a) {
    if (!Array.isArray(a)) return 'Not Determined';
    if (a.includes('Yes')) return 'Required (Additional)';
    if (a.length !== NOISE_QUESTIONS.length || !a.every((x) => ANSWERS.includes(x))) return 'Not Determined';
    if (a.every((x) => x === 'No')) return 'No Action Required';
    return 'Further Review Required';
}

export function fromNoiseRow(r) {
    return {
        id: r.id,
		createdAt: r.created_at,
		createdBy: r.created_by,
		code: r.project_code ?? '',
		site: r.site ?? '',
		company: r.company ?? '',
		dosh: r.dosh_no ?? '',
		activity: r.activity ?? '',
		location: r.location ?? '',
		date: r.assessment_date ?? '',
		answers: r.answers ?? [],
		supervisor: r.supervisor_name ?? '',
		signature: r.signature ?? '',
		signerRole: r.signer_role ?? 'SSS',
		status: r.status ?? 'Verified',
		verifier: r.verifier_name ?? '',
		verifySignature: r.verify_signature ?? '',
		verifiedAt: r.verified_at,
		submittedAt: r.submitted_at ?? r.created_at,
		formRemarks: r.form_remarks ?? ''
    };
}

export const noiseRows = writable([]);
export const noiseState = writable('idle');
export const noiseError = writable('');

export async function loadNoise() {
    const supabase = getSupabase();
    if (!supabase) return [];
    noiseState.set('loading');
    try {
        const { data, error } = await supabase
            .from('hse_noise_assessments')
            .select('*')
            .order('assessment_date', { ascending: false });
        if (error) throw error;
        const list = (data ?? []).map(fromNoiseRow);
        noiseRows.set(list);
        noiseState.set('ready');
        noiseError.set('');
        return list;
    } catch (error) {
        noiseState.set('error');
        noiseError.set(
            /hse_noise|schema cache|does not exist/i.test(error?.message ?? '')
				? 'Noise Risk Assessment is not set up yet. Run hse_v3_migration.sql in the Supabase SQL Editor.'
				: friendlyError(error)
        );
        return [];
    }
}

export async function submitNoise(v) {
    const supabase = getSupabase();
    const profile = get(sheProfile);
    if (!supabase || !profile) throw new Error('You are not signed in.');
    const now = new Date().toISOString();
    const row = {
        created_by: profile.id,
		created_by_name: profile.name,
		project_code: v.code,
		site: v.site,
		company: v.company.trim(),
		dosh_no: v.dosh.trim() || null,
		activity: v.activity.trim(),
		location: v.location.trim(),
		assessment_date: v.date,
		answers: v.answers,
		supervisor_name: profile.name,
		signature: v.signature,
		signer_role: 'SSS',
		status: 'Verified',
		verifier_name: profile.name,
		verify_signature: v.signature,
		verified_at: now,
		submitted_at: now,
		...remarksPatch(v.formRemarks)
    };
    const { data, error } = await supabase
        .from('hse_noise_assessments')
        .insert(row)
        .select('*')
        .single();
    if (error) throw new Error(friendlyError(error));
    const record = fromNoiseRow(data);
    noiseRows.update((list) => [record, ...list]);
    logAudit('Submitted noise risk assessment', `nra:${record.id}`, `${record.code} ${record.site}`);
    return record;
}

export async function verifyNoise(r, signature) {
    const supabase = getSupabase();
    const profile = get(sheProfile);
    if (!supabase || !profile) throw new Error('You are not signed in.');
    const { data, error } = await supabase
        .from('hse_noise_assessments')
        .update({ status: 'Verified', verifier_name: profile.name, verify_signature: signature, verified_at: new Date().toISOString() })
        .eq('id', r.id)
        .select('*');
    if (error) throw new Error(friendlyError(error));
    if (!data?.length) throw new Error('The questionnaire was not verified.');
    const record = fromNoiseRow(data[0]);
    noiseRows.update((list) => list.map((x) => (x.id === r.id ? record : x)));
    return record;
}

export function coverage(projects, rows) {
    return [...new Map(projects.map((p) => [p.code, p])).values()].map((p) => {
        const mine = rows.filter((r) => r.code === p.code);
        const verified = mine.filter((r) => r.status === 'Verified');
        const pending = mine.filter((r) => r.status === 'Pending SSS Verification');
        const latest = [...mine].sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
        return {
            code: p.code,
			site: p.name,
			state: verified.length ? 'Verified' : pending.length ? 'Pending Verification' : 'Not Conducted',
			latest: latest?.date || '',
			pending: pending.length,
			requirement: mine.some((r) => requirement(r.answers) === 'Required (Additional)')
				? 'Required (Additional)'
				: latest
					? requirement(latest.answers)
					: 'Not Determined'
        };
    });
}