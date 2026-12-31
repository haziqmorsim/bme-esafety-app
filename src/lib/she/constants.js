export const COMPANY = 'Boilermech Sdn Bhd';

export const DEPTS = ['Fabrication', 'Boiler Assembly', 'Maintenance', 'Subcontractor A', 'Subcontractor B'];

export const MH_ROLES = [
	'Project Manager',
	'Project Engineer',
	'Site Safety Supervisor',
	'Site Supervisor',
	'Lifting Supervisor',
	'Contractor Supervisor',
	'Rigger',
	'Signalman',
	'Crane Operator',
	'Electrician',
	'Skilled Worker',
	'General Worker'
];

export const CLS = ['Near Miss', 'First Aid', 'Medical Treatment', 'LTI'];

export const INCIDENT_TYPES = [
	'Near Miss',
	'Injury / Accident',
	'Occupational Illness',
	'Property Damage',
	'Environmental Incident'
];
export const INJURY_SEVERITIES = ['None', 'First Aid', 'Medical Treatment', 'Restricted Work', 'LTI', 'Fatal'];
export const ACTION_STATUSES = ['Open', 'In Progress', 'Closed'];

export function classifyIncident(type, severity) {
	const t = String(type ?? '');
	const s = String(severity ?? '');
	if (t === 'Injury / Accident') {
		if (/LTI|Fatal|PTD/.test(s)) return 'LTI';
		if (/Medical|Restricted/.test(s)) return 'Medical Treatment';
		return 'First Aid';
	}
	if (t === 'Occupational Illness') return 'Medical Treatment';
	return 'Near Miss';
}

export const PTW_WORKFLOWS = ['General', 'High Risk', 'Client'];
export const PTW_CATEGORIES = ['-', 'Hot Work', 'Confined Space', 'Working at Height', 'Lifting'];
export const TBM_TOPICS = [
	'Basic First Aid',
	'Chemical Handling',
	'Company Policy & Rules',
	'Confined Space',
	'Electrical Safety',
	'Emergency Response Plan',
	'Equipment Inspection',
	'Evacuation Point',
	'Heavy Lifting',
	'HIRARC',
	'Hot Work Procedure',
	'Housekeeping',
	'JMS / JSA / JHA / SWP / SOP',
	'Material Handling / Storage',
	'Permit To Work',
	'Personal Protective Equipment',
	'Personal Safety Awareness',
	'Scaffolding',
	'Warning / Barricade / Signboard',
	'Working At Height'
];

export const PTW_CONTROL_MEASURES = ['General Work', 'Hot Work', 'Working at Height', 'Confined Space', 'Lifting Work', 'Excavation'];

export const PTW_HIGH_RISK = ['Hot Work', 'Confined Space', 'Working at Height', 'Lifting'];
export const PTW_STATUSES = ['Pending', 'Active', 'Closed'];

export const SWO_STATUSES = ['Open', 'Lifted'];
export const SWO_OFFENCES = [
	'Not Complying To safety rules / Tidak Mematuhi Peraturan Keselamatan',
	'Work Area Not Safe/ Kawasan Kerja Tidak Selamat',
	'Un-Safe Act By Workers / Pekerja Melakukan Tindakan Tidak Selamat',
	'Site Management Not Complying To Safety Rules / Pengurusan Tapak Tidak Mengikut Peraturan Keselamatan'
];

export const HK_CONDITIONS = ['Satisfactory', 'Needs Improvement', 'Unsatisfactory'];

export const TRAINING_TOPICS = [
	'Safety Induction',
	'Working at Height',
	'Confined Space',
	'Electrical'
];

export const CL = {
	Workplace: ['Walkways clear', 'Lighting adequate', 'Signage displayed', 'First aid kit available', 'Emergency exits unobstructed'],
	'Machinery/Boilers': ['Pressure gauge calibrated', 'Safety valve tested', 'Guards in place', 'Lockout/tagout applied', 'Water level indicator OK'],
	'Fire Fighting Equipment': ['Extinguisher pressure OK', 'Inspection tag current', 'Hydrant accessible', 'Alarm tested', 'Hose reel condition'],
	'Scaffolding/Lifting Gear': ['Scaffold tag green', 'Base plates secured', 'Sling/shackle certified', 'Crane SWL marked', 'Guardrails/toe boards fitted']
};

export const PDF_CHECKLISTS = {
	"Fire Extinguisher Tag (1)": ["Inspection date recorded", "Inspection month recorded"],
	"FMHS-101 Forklift Inspection Checklist": ["Hydraulic hoses condition", "Hydraulic oil level", "Hydraulic system", "Brake condition / handbrake", "Battery power indicator", "Front tyre / rim / bolts", "Rear tyre / rim / bolts", "Fork and lock pin condition", "Abnormal noise / smell", "Engine oil level", "Diesel oil level", "Radiator water level", "Brake oil level", "Battery water level", "Lift chain tension", "Safety belt", "Driver seat", "Beacon light", "Reverse buzzer", "Signal light (if any)", "Side mirrors", "Brake light", "Head light", "Horn"],
	"FMHS-102 Mobile Crane Checklist (Daily)": ["Physical condition of body", "Tyres, bolts, cracks, cuts and pressure", "Outrigger and spreader mats", "Load Moment Indicator (LMI)", "Front, reverse and swing horn", "Lights", "Side mirrors", "Limit switch and anti-two block", "Wire rope", "Wind screen", "Engine, hydraulic, diesel and coolant levels", "Fire extinguisher in cabin", "Hook safety latch", "Hook and sheave rotation", "Hydraulic motor, cylinder, pipes and leaks", "Bolts and pins", "Boom condition", "Hydraulic oil leakage"],
	"FMHS-102 Mobile Crane Checklist (Monthly)": ["Physical condition of body", "Tyres, bolts, cracks, cuts and pressure", "Outrigger and spreader mats", "Load Moment Indicator (LMI)", "Front, reverse and swing horn", "Lights", "Side mirrors", "Limit switch and anti-two block", "Wire rope", "Wind screen", "Engine, hydraulic, diesel and coolant levels", "Fire extinguisher in cabin", "Hook safety latch", "Hook and sheave rotation", "Hydraulic motor, cylinder, pipes and leaks", "Bolts and pins", "Boom condition", "Hydraulic oil leakage", "Safe Working Load (SWL) marked"],
	"FMHS-103 MTC Breaker Inspection Checklist": ["Breaker in good working condition", "Double insulation or grounding", "Trained and experienced operator", "Power cable and industrial plug", "Flexible cord protection", "Handle for control", "Bit free from defects"],
	"FMHS-104 MTC Grinder Inspection Checklist (Multiple Grinder)": ["Grinder in good working condition", "Power cable and industrial plug", "Flexible cord protection", "Motor RPM marking", "Dead man switch", "Handle", "Wheel guard", "Grinding/cutting disc condition and RPM", "Double insulation or grounding", "Designated wheel-change key", "Trained and competent operator", "Disc RPM greater than motor RPM"],
	"FMHS-104 MTC Grinder Inspection Checklist": ["Grinder in good working condition", "Power cable and industrial plug", "Flexible cord protection", "Motor RPM marking", "Dead man switch", "Handle", "Wheel guard", "Grinding/cutting disc condition and RPM", "Double insulation or grounding", "Designated wheel-change key", "Trained and competent operator", "Disc RPM greater than motor RPM"],
	"FMHS-105 MTC Welding Inspection Checklist": ["Welding machine in good working condition", "Power cable and industrial plug", "Switches free of defects", "Welding leads free of damage", "Welding holder condition", "Earthing holder condition", "Lead connections secure", "Thermal insulation and power indicator lights", "Grounding", "Fire extinguisher and fire blankets", "Competent operator"],
	"FMHS-106 MTC Gas Cutting Set Checklist": ["Cylinder in trolley", "Cylinder upright", "Cylinder secured", "Valve protection cap", "Regulator condition", "Pressure gauge condition", "Flashback arrestors", "Industrial hose clips", "Colour-coded hoses", "Joints free of leaks or defects", "Soap water for leakage test", "Torch condition", "Proper PPE", "Fire extinguisher and fire blanket", "Trained operator", "Oxygen and acetylene segregated by 3 metres"],
	"FMHS-107 MTC Generator Set": ["Physical condition", "Genset door condition", "Display panel", "Diesel tank leakage", "Genset on aggregate/gravel", "Fire extinguisher", "Drip tray and spill kit", "Red mushroom emergency stop", "Competent operator/supervisor", "Grounding", "ELCB/RCCB/MCB panel", "Spark arrestor where required", "Suruhanjaya Tenaga installation certificate where applicable", "Relay calibration certificate where applicable", "DOE notification where applicable"],
	"FMHS-108 MTC Chain Pully Block": ["Chain block condition", "Chain free from defects", "Hook condition", "Upper and lower safety latches", "SWL visible", "Rotating parts covered", "Manufacturer test certificate"],
	"FMHS-109 MTC Cutting Machine": ["Physical condition", "Double insulation or grounding", "Positioning screw", "Switches and insulation", "Fixed guard", "Adjustable guard", "Cutting wheel condition and RPM", "Designated wheel-change key", "Power cable and industrial plug", "Competent/trained operator", "Proper PPE"],
	"FMHS-110 MTC Skylift": ["Headlights and signals", "Horn", "Reverse alarm", "Tyres", "Brakes and lights", "Engine oil", "Battery water", "Diesel tank", "Radiator", "Transmission", "Propeller shaft", "PTO", "Hydraulic hose and pump", "Hydraulic tank", "Hydraulic oil level", "Slewing table", "Slewing gear and bearing", "Boom cylinder", "Boom condition", "Boom sections", "Basket condition", "Ladder", "Function controls", "Safety barrier", "Work surface", "Outrigger beam", "Outrigger jack and plate", "Outrigger hose", "Outriggers fully extended", "Brake system", "Fire extinguisher", "Housekeeping", "Other possible hazards"],
	"FMHS-PPE_101 Full Body Harness (1)": ["Webbing", "Shoulder straps", "Chest and back straps", "Waist straps (if applicable)", "Leg and sit straps", "Stitching", "D-rings", "No cuts", "No burns", "No holes", "No deterioration", "No paint damage", "Buckles", "Back D-ring", "Waist D-ring (if applicable)", "Sternum D-ring (if applicable)", "Shoulder adjustment", "Chest/back buckle hardware", "Leg buckles", "Chest carabiner (if applicable)", "Labels and markings", "Date of manufacture", "Inspection tagging"]
};

export const INSPECTION_CHECKLISTS = [...Object.keys(CL), ...Object.keys(PDF_CHECKLISTS)];

export function checklistItems(name) {
	return PDF_CHECKLISTS[name] ?? CL[name] ?? [];
}

export const UAUC_CATEGORIES = {
	Housekeeping: ['Material not kept in proper and safe location', 'Work Area Cleanliness', 'Waste Management (General / Construction Waste)'],
	'Working at Height': ['Unsafe Working Platform / WAH Equipment', 'Absence / Poor Maintenance of Fall Protection Equipment', 'Open Floor / Edge', 'Falling Object'],
	'PPE Incompliance': ['Basic PPE', 'Hotwork', 'Working at Height', 'Electrical', 'Lifting', 'Civil Work', 'Chemical Handling', 'Confined Space'],
	Electrical: ['Poor Cable Management', 'Poor Electrical Tools & Equipment'],
	'Site Control': ['Wrong site zoning, lack of barricade & signage', 'Sharp / Protruding Object', 'Inadequate First Aid', 'Inadequate Fire Fighting Equipment', 'Personal Behaviour'],
	Hotwork: ['Poor Control of Fuel & Source of Heat', 'Inadequate Fire Fighting / Fire Protection Equipment', 'Poor Hose Management'],
	'Unsafe Tools & Equipment': ['Poor Manual Handling Equipment', 'Unsafe Gas Cylinder & Components', 'Missing Safety Features (guardrails, handles, etc.)'],
	'Chemical Management': ['Poor Chemical Storage', 'Poor Spill Management', 'SW Management', 'Poor Chemical Handling'],
	Lifting: ['Unsafe Lifting Method', 'Poor Lifting Machinery / Lifting Gear', 'Unsafe Ground'],
	'Excavation / Civil Work': ['Unprotected Pit / Trench Edge', 'Access & Ingress'],
	'Confined Space': ['No Competent Person (AESP, AGTES)'],
	'Unsafe Work Environment': ['Exposed to Dust / Fibres', 'Heat Stress', 'Noise', 'Manual Handling']
};
export const UAUC_OTHER = 'Other (specify in details)';
export const UAUC_SHE = {
	Safety: ['Housekeeping', 'Working at Height', 'PPE Incompliance', 'Electrical', 'Site Control', 'Hotwork', 'Unsafe Tools & Equipment', 'Lifting', 'Excavation / Civil Work', 'Confined Space'],
	Health: ['PPE Incompliance', 'Chemical Management', 'Unsafe Work Environment'],
	Environment: ['Housekeeping', 'Chemical Management', 'Unsafe Work Environment', 'Site Control']
};
export const UAUC_CLASSIFICATIONS = Object.keys(UAUC_SHE);
export const UAUC_SEVERITIES = ['Low', 'Medium', 'High'];
export const UAUC_SEVERITY_HINTS = {
	Low: 'Could cause a first aid injury.',
	Medium: 'Could cause an injury that needs medical treatment or days off work.',
	High: 'Could cause death or permanent disability.'
};

export const HAZARD_CATEGORIES = [
	'Machinery / Tools',
	'Hot Work',
	'Working at Height',
	'Confined Space',
	'Lifting Operations',
	'Electrical',
	'Chemical / Hazardous Substance',
	'Housekeeping / Slip-Trip-Fall',
	'Fire / Explosion',
	'PPE Non-compliance',
	'Environmental',
	'Manual Handling / Ergonomic',
	'Other'
];
export const HAZARD_STATUSES = ['Pending SHE Review', 'Approved', 'Rejected'];

export const HAZARD_KB = [
	{ k: /grind|gerinda/i, c: 'Machinery / Tools', a: 'Grinding', h: ['Flying particles and sparks', 'Serpihan dan percikan api'], q: ['Eye and face injury', 'Kecederaan mata dan muka'], s: [['Wear face shield and safety goggles', 'Pakai pelindung muka dan goggle keselamatan'], ['Use appropriate PPE (gloves, ear protection)', 'Guna PPE sesuai (sarung tangan, pelindung telinga)'], ['Inspect grinder, disc and guard before use', 'Periksa gerinda, cakera dan pengadang sebelum guna'], ['Follow safe operating procedure', 'Ikut prosedur operasi selamat']] },
	{ k: /weld|hot work|cutting|kimpal|kerja panas/i, c: 'Hot Work', a: 'Welding / cutting', h: ['Fire, sparks and fumes', 'Kebakaran, percikan api dan wasap'], q: ['Burns, fire, respiratory harm', 'Melecur, kebakaran, masalah pernafasan'], s: [['Issue hot work permit and assign fire watch', 'Keluarkan permit kerja panas dan lantik pemerhati api'], ['Keep fire extinguisher at the work area', 'Sediakan alat pemadam api di kawasan kerja'], ['Remove flammable materials within 10 m', 'Alihkan bahan mudah terbakar dalam 10 m'], ['Ensure ventilation and welding PPE', 'Pastikan pengudaraan dan PPE kimpalan']] },
	{ k: /height|scaffold|harness|ladder|tinggi|perancah|tangga/i, c: 'Working at Height', a: 'Work at height', h: ['Fall from height', 'Jatuh dari tempat tinggi'], q: ['Serious injury or fatality', 'Kecederaan serius atau maut'], s: [['Wear full body harness anchored to a secure point', 'Pakai harness badan penuh pada titik sauh selamat'], ['Inspect scaffold and tag before use', 'Periksa perancah dan tag sebelum guna'], ['Install guardrails and toe boards', 'Pasang pagar pengadang dan papan kaki'], ['Issue working-at-height permit', 'Keluarkan permit kerja di tempat tinggi']] },
	{ k: /confined|tank|vessel|boiler drum|ruang terkurung|tangki/i, c: 'Confined Space', a: 'Confined space entry', h: ['Oxygen deficiency and toxic gas', 'Kekurangan oksigen dan gas toksik'], q: ['Asphyxiation, poisoning', 'Lemas, keracunan'], s: [['Issue confined space permit and test atmosphere', 'Keluarkan permit ruang terkurung dan uji atmosfera'], ['Assign standby attendant and rescue plan', 'Lantik pemerhati dan rancangan menyelamat'], ['Provide forced ventilation', 'Sediakan pengudaraan paksa'], ['Isolate energy sources (LOTO)', 'Asingkan sumber tenaga (LOTO)']] },
	{ k: /lift|crane|sling|hoist|angkat|kren/i, c: 'Lifting Operations', a: 'Lifting operation', h: ['Dropped or swinging load', 'Beban jatuh atau berayun'], q: ['Crushing injury, equipment damage', 'Kecederaan hempap, kerosakan peralatan'], s: [['Use certified slings, shackles and valid PMA', 'Guna sling, shackle bersijil dan PMA sah'], ['Appoint competent rigger and signalman', 'Lantik rigger dan penunjuk isyarat kompeten'], ['Barricade lifting zone, no one under load', 'Sekat zon angkat, tiada orang di bawah beban'], ['Prepare lifting plan', 'Sediakan pelan pengangkatan']] },
	{ k: /electric|cable|wire|socket|shock|elektrik|kabel|wayar/i, c: 'Electrical', a: 'Electrical work', h: ['Electric shock', 'Kejutan elektrik'], q: ['Electrocution, burns, fire', 'Kejutan elektrik, melecur, kebakaran'], s: [['Repair or replace damaged cables immediately', 'Baiki atau tukar kabel rosak segera'], ['Use RCD and lockout/tagout', 'Guna RCD dan kunci/tag (LOTO)'], ['Only competent electrician to work', 'Hanya juruelektrik kompeten bekerja'], ['Keep cables off wet ground', 'Jauhkan kabel dari lantai basah']] },
	{ k: /slip|trip|housekeep|oil|spill|wet floor|licin|tersandung|tumpah/i, c: 'Housekeeping / Slip-Trip-Fall', a: 'General work area', h: ['Slip, trip and fall', 'Tergelincir, tersandung dan jatuh'], q: ['Sprain, fracture, head injury', 'Terseliuh, patah, kecederaan kepala'], s: [['Clean spills immediately and place signage', 'Bersihkan tumpahan segera dan letak papan tanda'], ['Keep walkways clear of materials', 'Pastikan laluan bebas daripada bahan'], ['Apply 5S housekeeping routine', 'Amalkan rutin 5S'], ['Provide adequate lighting', 'Sediakan pencahayaan mencukupi']] }
];

const MALAY_WORDS =
	/\b(saya|dan|tidak|pekerja|kerja|bahaya|yang|dengan|tanpa|ada|telah|lihat|jumpa|gerinda|kemalangan|cedera|mesin|boleh|tolong|bila|apa|mana|berapa|buka)\b/i;

export function detectLanguage(text) {
	return MALAY_WORDS.test(String(text ?? '')) ? 'ms' : 'en';
}

export function ruleBasedHazard(text, lang = detectLanguage(text)) {
	const l = lang === 'ms' ? 1 : 0;
	const rule = HAZARD_KB.find((r) => r.k.test(String(text ?? '')));
	if (!rule) {
		return {
			title: String(text ?? '').trim().slice(0, 70),
			category: 'Other',
			activity: 'To be confirmed',
			consequence: l ? 'Perlu dinilai oleh pegawai SHE' : 'To be assessed by SHE officer',
			controls: [l ? 'Pegawai SHE menilai dan mengesyorkan kawalan' : 'SHE officer to assess and recommend controls']
		};
	}
	return {
		title: rule.h[l],
		category: rule.c,
		activity: rule.a,
		consequence: rule.q[l],
		controls: rule.s.map((pair) => pair[l])
	};
}

const STOP_WORDS = new Set(
	'the and for with without not from that this was are has have yang dan di ke dengan tidak pada itu ini sedang telah'.split(' ')
);

export function tokens(text) {
	return String(text ?? '')
		.toLowerCase()
		.replace(/[^a-z0-9 ]/g, ' ')
		.split(/\s+/)
		.filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

export function similarity(a, b) {
	const A = tokens(a);
	const B = tokens(b);
	if (!A.length || !B.length) return 0;
	const shared = A.filter((w) => B.includes(w)).length;
	return shared / (A.length + B.length - shared);
}