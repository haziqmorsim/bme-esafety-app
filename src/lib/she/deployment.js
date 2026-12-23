import { get, writable } from "svelte/store";
import { getSupabase } from "$lib/supabase";
import { sheProfile } from "./context";
import { friendlyError, logAudit } from "./data";

export const DEP_TASKS = [
    {"id": "p9", "phase": "pre", "group": "Competency Check", "name": "SSS Competency Certificate", "provider": "SSS", "timeline": "Before deployment", "days": -1},
	{"id": "p11", "phase": "pre", "group": "Competency Check", "name": "SSS CIDB Green card", "description": "Ensure valid (not expired)", "provider": "SSS", "timeline": "Before deployment", "days": -1},
	{"id": "p12", "phase": "pre", "group": "Competency Check", "name": "Additional Certificates (e.g., First Aider, Scaffolder, etc.) (if any)", "description": "Optional", "provider": "SSS", "timeline": "Before deployment", "days": -1},
	{"id": "p15", "phase": "pre", "group": "Essential PPE", "name": "a) Safety helmet", "provider": "SHE - Group", "timeline": "Before deployment", "days": -1},
	{"id": "p16", "phase": "pre", "group": "Essential PPE", "name": "b) Safety boots", "provider": "SHE - Group", "timeline": "Before deployment", "days": -1},
	{"id": "p17", "phase": "pre", "group": "Essential PPE", "name": "c) Ear Plugs and Ear Muff", "provider": "SHE - Group", "timeline": "Before deployment", "days": -1},
	{"id": "p18", "phase": "pre", "group": "Essential PPE", "name": "d) Safety glasses", "provider": "SHE - Site", "timeline": "Before deployment", "days": -1},
	{"id": "p19", "phase": "pre", "group": "Essential PPE", "name": "e) Gloves", "provider": "SHE - Site", "timeline": "Before deployment", "days": -1},
	{"id": "p20", "phase": "pre", "group": "Essential PPE", "name": "f) Mask KN95", "provider": "SHE - Site", "timeline": "Before deployment", "days": -1},
	{"id": "p21", "phase": "pre", "group": "Essential PPE", "name": "g) Safety Harness", "provider": "SHE - Site", "timeline": "Before deployment", "days": -1},
	{"id": "p22", "phase": "pre", "group": "Essential PPE", "name": "h) Safety Jacket", "provider": "HR Admin", "timeline": "Before deployment", "days": -1},
	{"id": "p24", "phase": "pre", "group": "Stand-by PPE for Visitors", "name": "a) Safety Vest", "description": "2 set", "provider": "SHE - Site", "timeline": "Before deployment", "days": -1},
	{"id": "p25", "phase": "pre", "group": "Stand-by PPE for Visitors", "name": "b) Safety Helmet", "description": "2 set", "provider": "SHE - Site", "timeline": "Before deployment", "days": -1},
	{"id": "p27", "phase": "pre", "group": "Workstation Setup (Optional)", "name": "a) Foldable chair", "description": "Purchase and claim reimbursement (max budget (RM100 for both items)", "provider": "SSS", "timeline": "Before deployment", "days": -1},
	{"id": "p28", "phase": "pre", "group": "Workstation Setup (Optional)", "name": "b) Foldable table", "description": "Purchase and claim reimbursement (max budget (RM100 for both items)", "provider": "SSS", "timeline": "Before deployment", "days": -1},
	{"id": "p29", "phase": "pre", "group": "Workstation Setup (Optional)", "name": "d) Stationeries (4 Clipboards and pocket file)", "description": "Purchase and claim reimbursement (max budget (RM100 for both items)", "provider": "SHE - Site", "timeline": "Before deployment", "days": -1},
	{"id": "p31", "phase": "pre", "group": "Bulletin Board Setup", "name": "a) Bulletin board", "provider": "PROJECT", "timeline": "Before deployment", "days": -1},
	{"id": "p32", "phase": "pre", "group": "Bulletin Board Setup", "name": "b) Bulletin board materials", "provider": "SHE - Site", "timeline": "Before deployment", "days": -1},
	{"id": "p33", "phase": "pre", "group": "Bulletin Board Setup", "name": "- JKKP 12 Registration Sijil Pemberitahuan kerja  pembinaan", "provider": "SHE - Site", "timeline": "Before deployment", "days": -1},
	{"id": "p34", "phase": "pre", "group": "Bulletin Board Setup", "name": "- QSHE Policy", "provider": "SHE - Site", "timeline": "Before deployment", "days": -1},
	{"id": "p35", "phase": "pre", "group": "Bulletin Board Setup", "name": "- Form CIDB L1", "provider": "SHE - Site", "timeline": "Before deployment", "days": -1},
	{"id": "p36", "phase": "pre", "group": "Bulletin Board Setup", "name": "- Emergency Contact Template", "provider": "SHE - Site", "timeline": "Before deployment", "days": -1},
	{"id": "p37", "phase": "pre", "group": "Bulletin Board Setup", "name": "- HIRARC", "provider": "SHE - Site", "timeline": "Before deployment", "days": -1},
	{"id": "p39", "phase": "pre", "group": "Safety Resources", "name": "a) First-Aid Box (Box B) (DOSH 2nd Edition)", "description": "Project - 1 unit first aid box (verify with Site Supervisor) | After sales & Special project - 1 unit of first aid box will be delivered to site by the Project Team", "provider": "PROJECT", "timeline": "Before deployment", "days": -1},
	{"id": "p40", "phase": "pre", "group": "Safety Resources", "name": "b) Fire Extinguisher (ABC Powder 9Kg )", "description": "2 units of fire extinguishers will be delivered to site by the Project Team", "provider": "PROJECT", "timeline": "Before deployment", "days": -1},
	{"id": "p41", "phase": "pre", "group": "Safety Resources", "name": "c) Fire Blanket Roll (Fiberglass)", "description": "Fire blanket is required only when standard hot work controls are not sufficient to control fire hazards. If all preventive measures are in place, alternative controls may be applied based on site conditions. Notify SHE team if fire blanket is needed", "provider": "PROJECT", "timeline": "Before deployment", "days": -1},
	{"id": "p42", "phase": "pre", "group": "Safety Resources", "name": "g) Delineator String or Hazard Tape", "description": "Purchase and claim reimbursement", "provider": "SSS", "timeline": "Before deployment", "days": -1},
	{"id": "p44", "phase": "pre", "group": "Safety Signages", "name": "a) PPE", "provider": "SHE", "soft": "1", "hard": "1pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p45", "phase": "pre", "group": "Safety Signages", "name": "b) First Aid box", "provider": "SHE", "soft": "1", "hard": "1pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p46", "phase": "pre", "group": "Safety Signages", "name": "c) Fire extinguisher (PASS)", "provider": "SHE", "soft": "1", "hard": "2Pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p47", "phase": "pre", "group": "Safety Signages", "name": "d) Assembly point", "provider": "SHE", "soft": "1", "hard": "1pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p48", "phase": "pre", "group": "Safety Signages", "name": "e) Hearing protection", "provider": "SHE", "soft": "1", "hard": "2pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p49", "phase": "pre", "group": "Safety Signages", "name": "f) WAH", "provider": "SHE", "soft": "1", "hard": "3pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p50", "phase": "pre", "group": "Safety Signages", "name": "g) No entry", "provider": "SHE", "soft": "1", "hard": "2pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p51", "phase": "pre", "group": "Safety Signages", "name": "h) Caution Work in progress", "provider": "SHE", "soft": "1", "hard": "2pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p52", "phase": "pre", "group": "Safety Signages", "name": "i) Lifting", "provider": "SHE", "soft": "1", "hard": "3pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p53", "phase": "pre", "group": "Safety Signages", "name": "j) Confined space work in progress", "provider": "SHE", "soft": "1", "hard": "2pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p54", "phase": "pre", "group": "Safety Signages", "name": "k) Temporary storage", "provider": "SHE", "soft": "1", "hard": "3pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p55", "phase": "pre", "group": "Safety Signages", "name": "l) Compressed gas cylinder", "provider": "SHE", "soft": "1", "hard": "1pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p56", "phase": "pre", "group": "Safety Signages", "name": "m) PTW station", "provider": "SHE", "soft": "1", "hard": "1pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p57", "phase": "pre", "group": "Safety Signages", "name": "n) Caution hot works in progress", "provider": "SHE", "soft": "1", "hard": "2pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p58", "phase": "pre", "group": "Safety Signages", "name": "o) Danger ( Falling objects from height )", "provider": "SHE", "soft": "1", "hard": "2pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p59", "phase": "pre", "group": "Safety Signages", "name": "p) Beware of lay object", "provider": "SHE", "soft": "1", "hard": "1pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p61", "phase": "pre", "group": "Project Safety Documents", "name": "a) Toolbox", "provider": "SHE", "soft": "1", "hard": "60pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p62", "phase": "pre", "group": "Project Safety Documents", "name": "b) Attendance Sheet", "provider": "SHE", "soft": "1", "hard": "30pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p63", "phase": "pre", "group": "Project Safety Documents", "name": "c) Induction form (New Contractor)", "provider": "SHE", "soft": "1", "hard": "10pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p64", "phase": "pre", "group": "Project Safety Documents", "name": "d) Induction form (Visitor)", "provider": "SHE", "soft": "1", "hard": "5pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p65", "phase": "pre", "group": "Project Safety Documents", "name": "f) General Permit To Work", "provider": "SHE", "soft": "1", "hard": "30pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p66", "phase": "pre", "group": "Project Safety Documents", "name": "g) Hot Work Permit", "provider": "SHE", "soft": "1", "hard": "30pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p67", "phase": "pre", "group": "Project Safety Documents", "name": "h) WAH Permit", "provider": "SHE", "soft": "1", "hard": "30pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p68", "phase": "pre", "group": "Project Safety Documents", "name": "i) Electrical Isolation Permit", "provider": "SHE", "soft": "1", "hard": "1pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p69", "phase": "pre", "group": "Project Safety Documents", "name": "j) Excavation Permit", "provider": "SHE", "soft": "1", "hard": "1pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p70", "phase": "pre", "group": "Project Safety Documents", "name": "k) Confined Space Entry Permit", "provider": "SHE", "soft": "1", "hard": "30pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p71", "phase": "pre", "group": "Project Safety Documents", "name": "l) Critical Lifting Operations Permit", "provider": "SHE", "soft": "1", "hard": "10pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p72", "phase": "pre", "group": "Project Safety Documents", "name": "n) First Aid Inspection Checklist", "provider": "SHE", "soft": "1", "hard": "3pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p73", "phase": "pre", "group": "Project Safety Documents", "name": "o) Fire Extinguisher Inspection Checklist", "provider": "SHE", "soft": "1", "hard": "3pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p74", "phase": "pre", "group": "Project Safety Documents", "name": "p) Daily PPE Checklist", "provider": "SHE", "soft": "1", "hard": "10pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p75", "phase": "pre", "group": "Project Safety Documents", "name": "q) Power/Sub distribution panel Inspection Checklist", "provider": "SHE", "soft": "1", "hard": "3pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p76", "phase": "pre", "group": "Project Safety Documents", "name": "r) Portable Grinder Inspection Checklist", "provider": "SHE", "soft": "1", "hard": "3pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p77", "phase": "pre", "group": "Project Safety Documents", "name": "s) Gas cutting set Inspection Checklist", "provider": "SHE", "soft": "1", "hard": "3pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p78", "phase": "pre", "group": "Project Safety Documents", "name": "t) Chain pulley block Inspection Checklist", "provider": "SHE", "soft": "1", "hard": "3pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p79", "phase": "pre", "group": "Project Safety Documents", "name": "u) Generator set Inspection Checklist", "provider": "SHE", "soft": "1", "hard": "3pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p80", "phase": "pre", "group": "Project Safety Documents", "name": "v) Forklift Inspection Checklist", "provider": "SHE", "soft": "1", "hard": "3pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p81", "phase": "pre", "group": "Project Safety Documents", "name": "w) Mobile Crane", "provider": "SHE", "soft": "1", "hard": "3pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p82", "phase": "pre", "group": "Project Safety Documents", "name": "x) Welding Inspection Checklist", "provider": "SHE", "soft": "1", "hard": "3pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p83", "phase": "pre", "group": "Project Safety Documents", "name": "y) Cutting Machine", "provider": "SHE", "soft": "1", "hard": "3pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p84", "phase": "pre", "group": "Monthly SHE Audit Checklist", "name": "Monthly SHE Audit Checklist", "provider": "SHE", "soft": "1", "hard": "1pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p85", "phase": "pre", "group": "Noise Risk Assessment", "name": "Noise Risk Assessment", "provider": "SHE", "soft": "1", "hard": "1pcs", "timeline": "Before deployment", "days": -1},
	{"id": "p86", "phase": "pre", "group": "Induction Sticker", "name": "Induction Sticker", "provider": "SHE", "hard": "20pcs", "timeline": "Before deployment", "days": -1},
	{"id": "d10", "phase": "dep", "group": "Administrative", "name": "Site Reconnaissance (3 days before site starts)", "description": "a) Explore the site location, access roads. \nb) Arrange nearby accommodation.\nc) Coordinate travel arrangements", "timeline": "3 days before the site starts", "days": -3},
	{"id": "d13", "phase": "dep", "group": "Administrative", "name": "Contact SHO to confirm arrival", "timeline": "Upon entering the site", "days": 0},
	{"id": "d14", "phase": "dep", "group": "Administrative", "name": "Report to Site Manager / Project Representative", "timeline": "Next day after entering the site", "days": 1},
	{"id": "d16", "phase": "dep", "group": "Document Verification and Worker Induction", "name": "Document Verification", "description": "a) Foreign worker - valid Passport & Permit\nb) Local - IC\nc) Valid CIDB Green Card\nd) Certificate & competency (e.g AESP, Crane, Forklift, Scaffolder, OSH-C)\ne) OSH‑C assigned to project (Subcon & BME)", "timeline": "Next day after entering the site", "days": 1},
	{"id": "d21", "phase": "dep", "group": "Document Verification and Worker Induction", "name": "Conduct safety induction for workers with attendance record attachment", "description": "All workers must complete safety induction before work commencement", "timeline": "Within 14 days of entering the site", "days": 14},
	{"id": "d23", "phase": "dep", "group": "Site Setup", "name": "Set up Bulletin Board", "description": "a) Display all SHE-issued materials.\nb) Prepare Emergency contact list\nc) Identify Assembly point & Evacuation routes", "timeline": "Within 30 days of entering the site", "days": 30},
	{"id": "d26", "phase": "dep", "group": "Site Setup", "name": "Set Up Mandatory Safety Signages", "description": "Place the required safety signage at designated locations", "timeline": "Within 30 days of entering the site", "days": 30},
	{"id": "d27", "phase": "dep", "group": "Site Setup", "name": "Ensure First Aid box", "description": "a) Available\nb) Signage available and visible\nc) First aid box fully stocked\nd) No expired items", "timeline": "Within 30 days of entering the site", "days": 30},
	{"id": "d31", "phase": "dep", "group": "Site Setup", "name": "Ensure Fire Extinguisher", "description": "a) Available\nb) Signage available and visible\nc) In good condition\nd) Check validity date", "timeline": "Within 30 days / Hot work activity", "days": 30},
	{"id": "d35", "phase": "dep", "group": "Site Setup", "name": "Ensure Fire Blanket", "description": "Fire blanket required only when standard hot work controls are insufficient. Notify the SHE team for further coordination", "timeline": "Within 30 days / Hot work activity", "days": 30},
	{"id": "d36", "phase": "dep", "group": "Site Setup", "name": "Temporary Storage Areas", "description": "Verify designated storage areas for equipment, tools, materials, and safety documents.", "timeline": "Within 60 days of entering the site", "days": 60},
	{"id": "d37", "phase": "dep", "group": "Site Setup", "name": "Temporary Disposal Area", "description": "Verify temporary waste disposal area is properly designated and segregated.", "timeline": "Within 60 days of entering the site", "days": 60},
	{"id": "d38", "phase": "dep", "group": "Site Setup", "name": "Gas Cylinder Storage Area", "description": "Verify gas cylinders are stored with 3 m separation between oxygen and acetylene, and secured upright", "timeline": "Within 30 days of entering the site", "days": 30},
	{"id": "d39", "phase": "dep", "group": "Site Setup", "name": "Verify Emergency eye wash station", "description": "a) Signage available and visible\n- The mill HAS a fixed Emergency Eye Wash Station — b) Easily accessible\n- The mill DOES NOT HAVE a fixed Emergency Eye Wash Station — c) Notify the SHE team for further coordination", "timeline": "Within 7 days of entering the site", "days": 7},
	{"id": "d42", "phase": "dep", "group": "Site Setup", "name": "Verify spill kit availability on site", "description": "Applicable only if chemical is available on site. Notify the SHE team for further coordination", "timeline": "Within 7 days / Immediate upon chemical entry", "days": 7},
	{"id": "d44", "phase": "dep", "group": "Site Familiarization", "name": "Conduct site walk and submit evidence in Bubble", "timeline": "Within the 7 days of entering the site", "days": 7},
	{"id": "d45", "phase": "dep", "group": "Site Familiarization", "name": "Identify high-risk areas", "timeline": "Within the 7 days of entering the site", "days": 7},
	{"id": "d46", "phase": "dep", "group": "Site Familiarization", "name": "Topic to be cover during Induction (refer to induction form)", "description": "a) Workplace Hazard\nb) SOP\nc) PPE\nd) Emergency procedure\ne) Housekeeping\nf) Safety signage", "timeline": "Within the 7 days of entering the site", "days": 7},
	{"id": "d53", "phase": "dep", "group": "Emergency Procedure", "name": "Obtain Mill ERP and prepare evacuation plan for boiler area", "timeline": "Within 30 days of entering the site", "days": 30},
	{"id": "d54", "phase": "dep", "group": "Emergency Procedure", "name": "Conduct ERP briefing to workers", "timeline": "Within 30 days of entering the site", "days": 30},
	{"id": "d55", "phase": "dep", "group": "Emergency Procedure", "name": "Conduct evacuation drill for workers with attendance record attachment", "timeline": "Within 30 days of entering the site", "days": 30},
	{"id": "d57", "phase": "dep", "group": "Chemical Safety & Site Assessment", "name": "SDS Verification", "description": "Notify the SHE team of chemicals on site and verify SDS availability.", "timeline": "Within 7 days / Immediate upon chemical entry", "days": 7},
	{"id": "d59", "phase": "dep", "group": "Noise Risk Assessment", "name": "Noise Evaluations", "description": "Conduct a Excessive Noise Identification Questionnaire for all new projects\nCoordinate with the project team to obtain the site NRA report\nIf the site NRA is not available, notify the SHO to arrange and conduct the assessment — Within 30 days of entering the site", "timeline": "Within 30 days / Environment changes", "days": 30}
];

export const PHASES = [
    ['pre', 'Pre-Deployment'],
    ['dep', 'Deployment']
];

export function sectionsOf(phase) {
    return [...new Set(DEP_TASKS.filter((t) => t.phase === phase).map((t) => t.group))];
}

const day = (v) => (v ? String(v).slice(0, 10) : '');

export function fromDeploymentRow(r) {
    return {
        id: r.id,
        project: r.project_code ?? '',
        site: r.site ?? '',
        person: r.person_id ?? '',
        owner: r.owner_name ?? '',
        start: day(r.start_date),
        end: day(r.end_date),
        items: r.items ?? {},
        history: r.history ?? [],
        archived: Boolean(r.archived),
        updatedAt: r.updated_at
    };
}

export const val = (r, t) => r?.items?.[t.id] ?? {};

export function due(r, t, today) {
    if (t.days == null || !r?.start) return '';
    const d = new Date(`${r.start}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + t.days);
    return d.toISOString().slice(0, 10);
}

export function stats(r, phase, today) {
    const list = DEP_TASKS.filter((t) => (!phase || t.phase === phase) && val(r, t).status !== 'N/A');
    const n = list.length;
    const c = list.filter((t) => val(r, t).status === 'Completed').length;
    const v = list.filter((t) => val(r, t).status === 'Completed' && val(r, t).verified).length;
    return {
        n,
        c,
        v,
        p: n ? Math.floor((c / n) * 100) : null,
        h: n ? Math.floor((v / n) * 100) : null,
        late: list.filter((t) => val(r, t).status !== 'Completed' && due(r, t, today) && due(r, t, today) < today).length
    };
}

export function overallStatus(r, today) {
    const x = stats(r, null, today);
    if (x.p === 100 && x.h === 100) return 'Completed';
    if (x.p === 100) return 'Pending HQ verification';
    if (x.late) return 'Overdue';
    if (x.c) return 'In Progress';
    return 'Not Started';
}

export const deployments = writable([]);
export const deploymentState = writable('idle');
export const deploymentError = writable('');

function missingSetup(error) {
    return /hse_deployment|schema cache|does not exist/i.test(error?.message ?? '');
}

export async function loadDeployments({ sync = true } = {}) {
    const supabase = getSupabase();
    if (!supabase) return [];
    deploymentState.set('loading');
    try {
        if (sync) {
            const { error } = await supabase.rpc('hse_deployment_sync');
            if (error && !missingSetup(error)) console.warn('Deployment sync failed', error);
            if (error && missingSetup(error)) throw error;
        }
        const { data, error } = await supabase
            .from('hse_deployments')
            .select('*')
            .eq('archived', false)
            .order('site', { ascending: true });
        if (error) throw error;
        const list = (data ?? []).map(fromDeploymentRow);
        deployments.set(list);
        deploymentState.set('ready');
        deploymentError.set('');
        return list;
    } catch (error) {
        deploymentState.set('error');
        deploymentError.set(missingSetup(error) ? 'SSS Deployment is not set up yet. Run she_migration.sql in the Supabase SQL Editor.' : friendlyError(error));
        return [];
    }
}

function replace(record) {
    deployments.update((list) => list.map((x) => (x.id === record.id ? record : x)));
}

export async function setItem(id, taskId, patch) {
    const supabase = getSupabase();
    if (!supabase) throw new Error('You are not signed in.');
    const { data, error } = await supabase.rpc('hse_deployment_item', { p_id: id, p_task: taskId, p_patch: patch });
    if (error) throw new Error(friendlyError(error));
    const row = Array.isArray(data) ? data[0] : data;
    if (!row?.id) throw new Error('The checklist was not changed.');
    const record = fromDeploymentRow(row);
    replace(record);
    return record;
}

export async function resetChecklist(r) {
    const supabase = getSupabase();
    const profile = get(sheProfile);
    if (!supabase || !profile) throw new Error('You are not signed in.');
    const at = new Date().toISOString();
    const { data, error } = await supabase
        .from('hse_deployments')
        .update({ items: {}, history: [...r.history, { by: profile.name, at, change: 'Checklist reset' }], updated_at: at, updated_by: profile.id })
        .eq('id', r.id)
        .select('*');
    if (error) throw new Error(friendlyError(error));
    if (!data?.length) throw new Error('Only SHE managers can reset a checklist.');
    const record = fromDeploymentRow(data[0]);
    replace(record);
    logAudit('Reset deployment checklist', `deployment:${r.id}`, `${r.project} ${r.site}`);
    return record;
}

export async function exportDeployments(list, nameOf, today) {
    const mod = await import('exceljs/dist/exceljs.min.js');
    const ExcelJS = mod.default ?? mod;
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet('Deployment', { views: [{ state: 'frozen', ySplit: 1 }] });
    const head = ['Project', 'Site', 'SSS', 'Deployment date', 'Phase', 'Section', 'Item', 'Timeline', 'Due', 'Status', 'Completion', 'Verified', 'Remarks'];
    sheet.columns = head.map((h, i) => ({ header: h, key: h, width: [12, 28, 28, 14, 14, 30, 50, 22, 12, 14, 12, 10, 40][i] }));
    for (const r of list) {
        for (const t of DEP_TASKS) {
            const x = val(r, t);
            sheet.addRow([
                r.project,
				r.site,
				nameOf(r),
				r.start,
				t.phase === 'pre' ? 'Pre-Deployment' : 'Deployment',
				t.group,
				t.name,
				t.timeline ?? '',
				due(r, t, today),
				x.status || 'Pending',
				x.completed || '',
				x.verified ? 'Yes' : 'No',
				x.remarks || ''
            ]);
        }
    }
    const row = sheet.getRow(1);
    row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
	row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF073B70' } };
    const buffer = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `SSS Deployment Register ${today}.xlsx` });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3600);
}