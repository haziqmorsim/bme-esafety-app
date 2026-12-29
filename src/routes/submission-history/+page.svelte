<script>
	import { onMount } from 'svelte';
	import { slide } from 'svelte/transition';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import History from '@lucide/svelte/icons/history';
	import Mail from '@lucide/svelte/icons/mail';
	import ImageIcon from '@lucide/svelte/icons/image';
	import MapPin from '@lucide/svelte/icons/map-pin';
	import { requireUser } from '$lib/auth-guard';
	import { getSupabase } from '$lib/supabase';
	import Modal from '$lib/components/Modal.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { validation } from '$lib/validation';
	import { toast } from '$lib/stores/toast';
	import DateInput from '$lib/components/she/DateInput.svelte';
	import { formatDMY, formatDMYTime } from '$lib/she/dates';
	import { sendToMake } from '$lib/make';
	import { MODULES, photoUrl, friendlyError } from '$lib/she/data';

	let rows = $state({});
	let sectionErrors = $state({});
	let errorMsg = $state('');
	let loading = $state(true);
	let fromDate = $state('');
	let toDate = $state('');
	let open = $state({});
	let allowedRoutes = $state(null);

	function toggle(key) {
		open = { ...open, [key]: !open[key] };
	}

	// Dates are shown as DD-MM-YYYY (timestamps also get the Malaysia-time HH:mm).
	function formatDateTime(iso) {
		return formatDMYTime(iso);
	}

	function formatDate(value) {
		return formatDMY(value);
	}

	function withinRange(iso) {
		const d = new Date(iso);
		const fromOk = !fromDate || d >= new Date(fromDate + 'T00:00:00');
		const toOk = !toDate || d <= new Date(toDate + 'T23:59:59.999');
		return fromOk && toOk;
	}

	const isEmpty = (v) => v === null || v === undefined || v === '' || v === '-';
	const show = (v) => (isEmpty(v) ? '-' : v);

	const INDUCTION_TYPE = { visitor: 'Visitor', conductor: 'Contractor', contractor: 'Contractor' };
	const TRAVEL_MODE = { Road: 'Road', 'Company-Vehicle': 'Company Vehicle', Air: 'Air' };
	const CLAIM_TYPE = { Overtime: 'Overtime', 'Duty-Allowance': 'Duty Allowance' };

	const amount = (v) => {
		const n = parseFloat(v);
		return Number.isFinite(n) ? n : 0;
	};
	const claimTotal = (r) =>
		[r.site_allowance, r.accommodation, r.toll_fare, r.claim_mileage, r.fuel_cost, r.site_purchase, r.claim_other]
			.map(amount)
			.reduce((a, b) => a + b, 0)
			.toFixed(2);

	const submitted = (r) => formatDateTime(r.createdAt ?? r.created_at);
	const list = (items, label, bucket) =>
		(items ?? []).map((p, i, all) => ({
			label: all.length > 1 ? `${label} ${i + 1}` : label,
			bucket: p.bucket ?? bucket,
			path: p.path ?? p
		}));
	const fileList = (bucket, defs) => (r) =>
		defs.map(([label, column]) => ({ label, bucket, path: r[column] }));
	const projectFields = [
		['Project Name', (r) => r.project_name],
		['Submission Date', (r) => formatDateTime(r.created_at)]
	];

	const SHE_SECTIONS = [
		{
			key: 'TBM',
			group: 'daily',
			title: 'Toolbox Meeting',
			module: 'tbm',
			extra: 'project_no, tbm_form_path, ptw_form_path, other_doc_path, submit_location',
			location: true,
			emailType: 'TBM',
			cardTitle: (r) => r.raw.project_no || r.site,
			fields: [
				['Site / Project', (r) => r.site],
				['Area', (r) => r.area, true],
				['Meeting Date', (r) => formatDate(r.date)],
				['Meeting Time', (r) => r.time, true],
				['Topic', (r) => r.topic, true],
				['Conducted By', (r) => r.supervisor, true],
				['Attendees', (r) => r.attendees, true],
				['Submission Date', submitted]
			],
			photos: (r) => [
				{ label: 'Photo of Filled TBM Form', bucket: 'tbm_uploads', path: r.raw.tbm_form_path },
				{ label: 'Photo(s) of TBM in Session', bucket: 'tbm_uploads', path: r.raw.tbm_photo_path },
				{ label: 'Photo of Filled PTW Form', bucket: 'tbm_uploads', path: r.raw.ptw_form_path },
				{ label: 'Another Document', bucket: 'tbm_uploads', path: r.raw.other_doc_path }
			]
		},
		{
			key: 'MH',
			group: 'daily',
			title: 'Manhours & Manpower',
			module: 'mh',
			cardTitle: (r) => formatDate(r.date),
			fields: [
				['Site', (r) => r.site],
				['Area', (r) => r.area, true],
				['Staff', (r) => `${r.staff} × ${r.staffH} h`],
				['Direct Workers', (r) => `${r.direct} × ${r.directH} h`],
				['Subcontractors', (r) => `${r.sub} × ${r.subH} h`],
				['Total Manhours', (r) => r.total],
				['Submission Date', submitted]
			]
		},
		{
			key: 'PTW',
			group: 'daily',
			title: 'Permit To Work',
			module: 'ptw',
			cardTitle: (r) => r.no,
			fields: [
				['Site', (r) => r.site],
				['Area', (r) => r.area, true],
				['Workflow', (r) => r.type],
				['Category', (r) => r.sub, true],
				['Issue Date', (r) => formatDate(r.date)],
				['Status', (r) => r.status],
				['Valid From', (r) => formatDateTime(r.vfrom), true],
				['Valid Until', (r) => formatDateTime(r.vto), true],
				['Scope of Work', (r) => r.scope, true],
				['Submission Date', submitted]
			],
			photos: (r) => list(r.photos, 'Permit Photo')
		},
		{
			key: 'PPE',
			group: 'daily',
			title: 'Weekly PPE Checklist',
			module: 'ppe',
			extra: 'project_no, submit_location',
			location: true,
			emailType: 'PPE',
			cardTitle: (r) => r.raw.project_no || r.worker,
			fields: [
				['Site / Project', (r) => r.site],
				['Area', (r) => r.area, true],
				['Activity Date', (r) => formatDate(r.date)],
				['Worker', (r) => (r.legacy ? '' : r.worker), true],
				['Department', (r) => (r.legacy ? '' : r.dept), true],
				['Inspector', (r) => r.inspector, true],
				['Helmet / Boots', (r) => (r.helmet || r.boots ? `${show(r.helmet)} / ${show(r.boots)}` : ''), true],
				['Harness / Eye & Ear', (r) => (r.harness || r.eyeear ? `${show(r.harness)} / ${show(r.eyeear)}` : ''), true],
				['Good / Damaged', (r) => (r.good == null && r.bad == null ? '' : `${r.good ?? 0} / ${r.bad ?? 0}`), true],
				['Submission Date', submitted]
			],
			photos: (r) => [{ label: 'Photos of Wearing PPE on Site', bucket: 'ppe_uploads', path: r.raw.ppe_photo_path }]
		},
		{
			key: 'HKP',
			group: 'daily',
			title: 'Housekeeping Inspection',
			module: 'hk',
			extra: 'project_no, submit_location',
			location: true,
			emailType: 'HKP',
			cardTitle: (r) => r.raw.project_no || r.site,
			fields: [
				['Site / Project', (r) => r.site],
				['Area', (r) => r.area, true],
				['Activity Date', (r) => formatDate(r.date)],
				['Working Time', (r) => r.workingTime, true],
				['Inspector', (r) => r.inspector, true],
				['Condition', (r) => (r.legacy ? '' : r.status), true],
				['Remarks', (r) => r.remarks, true],
				['Submission Date', submitted]
			],
			photos: (r) => list(r.photos, 'Photo of Housekeeping')
		},
		{
			key: 'INC',
			group: 'reports',
			title: 'Incident / Accident Investigation Report',
			module: 'inc',
			cardTitle: (r) => r.itype,
			fields: [
				['Classification', (r) => r.cls],
				['Date & Time', (r) => [formatDate(r.date), r.time].filter(Boolean).join(' ')],
				['Site', (r) => r.site],
				['Area', (r) => r.area, true],
				['Victim', (r) => r.vname, true],
				['Injury Severity', (r) => r.injsev, true],
				['Description', (r) => r.desc, true],
				['Corrective Action', (r) => r.corrective, true],
				['Action Status', (r) => r.actionStatus],
				['Target Completion', (r) => formatDate(r.due), true],
				['Submission Date', submitted]
			],
			photos: (r) => list(r.photos, 'Incident Photo')
		},
		{
			key: 'SWO',
			group: 'reports',
			title: 'Stop Work Order',
			module: 'swo',
			cardTitle: (r) => formatDate(r.date),
			fields: [
				['Status', (r) => r.status],
				['Site', (r) => r.site],
				['Area', (r) => r.area, true],
				['Issuing Officer', (r) => r.by, true],
				['Hazard Details', (r) => r.hazard, true],
				['Offence', (r) => r.offence, true],
				['Corrective Action', (r) => r.action, true],
				['Lifted On', (r) => formatDate(r.lifted), true],
				['Verified By', (r) => r.verifier, true],
				['Days to Lift', (r) => r.days, true],
				['Submission Date', submitted]
			],
			photos: (r) => list(r.photos, 'SWO Photo')
		},
		{
			key: 'UAUC',
			group: 'reports',
			title: 'UAUC Observation Report',
			module: 'uauc',
			cardTitle: (r) => r.no,
			fields: [
				['Status', (r) => r.status],
				['Observation Date', (r) => formatDate(r.date)],
				['Site', (r) => r.site],
				['Area', (r) => r.area, true],
				['Classification', (r) => r.classification],
				['Category', (r) => r.category],
				['Description', (r) => r.description, true],
				['Severity', (r) => r.severity],
				['Observation Details', (r) => r.details, true],
				['Recommended Corrective Action', (r) => r.recommendedAction, true],
				['Rectification', (r) => r.rectification, true],
				['Closed On', (r) => formatDateTime(r.closedAt), true],
				['Submission Date', submitted]
			],
			photos: (r) => [
				...list(r.observationPhotos, 'Observation Photo'),
				...list(r.rectificationPhotos, 'Rectification Photo')
			]
		},
		{
			key: 'INSP',
			group: 'reports',
			title: 'SHE Inspection',
			module: 'insp',
			cardTitle: (r) => r.cat,
			fields: [
				['Inspection Date', (r) => formatDate(r.date)],
				['Site', (r) => r.site],
				['Area', (r) => r.area, true],
				['Model / Area / Type', (r) => r.unit, true],
				['Equipment', (r) => r.equipment, true],
				['Inspector', (r) => r.inspector, true],
				['Reviewer', (r) => r.reviewer, true],
				['Result', (r) => `${r.yes} Yes · ${r.no} No · ${r.na} N/A`],
				['Score', (r) => (r.score == null ? '' : `${r.score}%`), true],
				['Submission Date', submitted]
			],
			photos: (r) => list(r.photos, 'Inspection Photo')
		},
		{
			key: 'TRN',
			group: 'reports',
			title: 'SHE Training',
			module: 'trn',
			cardTitle: (r) => r.topic,
			fields: [
				['Training Date', (r) => formatDate(r.date)],
				['Site', (r) => r.site],
				['Area', (r) => r.area, true],
				['Provider', (r) => r.type, true],
				['Trainer', (r) => r.trainer, true],
				['Attended / Enrolled', (r) => `${r.attendees} / ${r.enrolled}`],
				['Hours', (r) => r.hours, true],
				['Certificate Expiry', (r) => formatDate(r.expiry), true],
				['Submission Date', submitted]
			]
		},
		{
			key: 'SHE',
			group: 'reports',
			title: 'SHE Audit',
			module: 'sheaudit',
			cardTitle: (r) => r.project,
			fields: [
				['Audit Date', (r) => formatDate(r.date)],
				['Site', (r) => r.site],
				['Auditor', (r) => r.auditor],
				['Business Unit', (r) => r.business, true],
				['Items Audited', (r) => (r.items?.length ? r.items.length : '')],
				[
					'Compliance',
					(r) =>
						Object.entries(r.summary ?? {})
							.map(([k, v]) => `${k}: ${v}`)
							.join(' · '),
					true
				],
				['Submission Date', submitted]
			]
		},
		{
			key: 'HAZ',
			group: 'reports',
			title: 'Hazard & Suggestion Submissions',
			module: 'haz',
			cardTitle: (r) => r.title,
			fields: [
				['Type', (r) => (r.kind === 'suggestion' ? 'SHE suggestion' : 'Hazard')],
				['Category', (r) => r.category],
				['Status', (r) => r.status],
				['Site', (r) => r.site, true],
				['Reviewed By', (r) => r.reviewedBy, true],
				['Review Note', (r) => r.note, true],
				['Submission Date', submitted]
			]
		}
	];

	const LEGACY_SECTIONS = [
		{
			key: 'CTR',
			title: 'Competency Register (e-CTR)',
			table: 'ctr_submissions',
			columns: 'id, created_at, created_by_name, project_no, project_name, kickoff_date, staff_name, supervisor_name, contractor_name, contractor_company',
			cardTitle: (r) => r.project_no,
			fields: [
				...projectFields,
				['Kick-off Date', (r) => formatDate(r.kickoff_date)],
				['Staff Name', (r) => r.staff_name],
				['Supervisor Name', (r) => r.supervisor_name],
				['Contractor Name', (r) => r.contractor_name],
				['Contractor Company', (r) => r.contractor_company]
			]
		},
		{
			key: 'CAR',
			title: 'Corrective Action Report (e-CAR)',
			table: 'car_submissions',
			columns: 'id, created_at, created_by_name, project_no, project_name, date, form_no, assigned_to',
			cardTitle: (r) => r.project_no,
			fields: [
				...projectFields,
				['Date', (r) => formatDate(r.date)],
				['Form No.', (r) => r.form_no],
				['Assigned To', (r) => r.assigned_to]
			]
		},
		{
			key: 'HWA',
			title: 'Hot Work Activities Permit (e-HWA)',
			table: 'hwa_submissions',
			columns: 'id, created_at, created_by_name, permit_date, location_allowed, contractor_name, company_name, coordinator_name, officer_name',
			cardTitle: (r) => r.company_name || r.contractor_name,
			fields: [
				['Submission Date', (r) => formatDateTime(r.created_at)],
				['Permit Date', (r) => formatDate(r.permit_date)],
				['Location Allowed', (r) => r.location_allowed],
				['Contractor Name', (r) => r.contractor_name],
				['Coordinator Name', (r) => r.coordinator_name],
				['Officer Name', (r) => r.officer_name]
			]
		},
		{
			key: 'IDF',
			title: 'Induction Form (e-IDF)',
			table: 'idf_submissions',
			columns: 'id, created_at, created_by_name, project_no, project_name, activity_date, contractors, induction_type, idf_form_path, idf_activity_path',
			cardTitle: (r) => r.project_no,
			fields: [
				...projectFields,
				['Activity Date', (r) => formatDate(r.activity_date)],
				['Induction Type', (r) => INDUCTION_TYPE[r.induction_type] ?? r.induction_type],
				['No. of Contractors', (r) => r.contractors]
			],
			photos: fileList('idf_uploads', [
				['Induction Form Image', 'idf_form_path'],
				['Activity Image', 'idf_activity_path']
			])
		},
		{
			key: 'ORA',
			title: 'Overtime Requisition and Approval Form (e-ORA)',
			table: 'ora_submissions',
			columns: 'id, created_at, created_by_name, employee_name, employee_no, department, claim_type, overtime_date, overtime_hours',
			cardTitle: (r) => r.employee_name,
			fields: [
				['Submission Date', (r) => formatDateTime(r.created_at)],
				['Employee No.', (r) => r.employee_no],
				['Department', (r) => r.department],
				['Claim Type', (r) => CLAIM_TYPE[r.claim_type] ?? r.claim_type],
				['Overtime Date', (r) => formatDate(r.overtime_date)],
				['Overtime Hours', (r) => r.overtime_hours]
			]
		},
		{
			key: 'SAC',
			title: 'Safety Audit Checklist (e-SAC)',
			table: 'sac_submissions',
			columns: 'id, created_at, created_by_name, project_no, project_name, activity_date, sac_image_path',
			cardTitle: (r) => r.project_no,
			fields: [...projectFields, ['Activity Date', (r) => formatDate(r.activity_date)]],
			photos: fileList('sac_uploads', [['Safety Audit Document or Image', 'sac_image_path']])
		},
		{
			key: 'IPR',
			title: 'Safety Inspection Record (e-IPR)',
			table: 'ipr_submissions',
			columns: 'id, created_at, created_by_name, project_no, project_name, activity_date, ipr_checklist_path, ipr_activity_path',
			cardTitle: (r) => r.project_no,
			fields: [...projectFields, ['Activity Date', (r) => formatDate(r.activity_date)]],
			photos: fileList('ipr_uploads', [
				['Checklist Image', 'ipr_checklist_path'],
				['Activity Image', 'ipr_activity_path']
			])
		},
		{
			key: 'SOA',
			title: 'Safety Officer Audit (e-SOA)',
			table: 'soa_submissions',
			columns: 'id, created_at, created_by_name, project_no, project_name, date, weather',
			cardTitle: (r) => r.project_no,
			fields: [
				...projectFields,
				['Audit Date', (r) => formatDate(r.date)],
				['Weather', (r) => r.weather]
			]
		},
		{
			key: 'TNR',
			title: 'Safety Training Record (e-TNR)',
			table: 'tnr_submissions',
			columns: 'id, created_at, created_by_name, project_no, project_name, activity_date, topic, tnr_attendance_path, tnr_activity_path',
			cardTitle: (r) => r.project_no,
			fields: [
				...projectFields,
				['Activity Date', (r) => formatDate(r.activity_date)],
				['Topic', (r) => r.topic]
			],
			photos: fileList('tnr_uploads', [
				['Attendance List Image', 'tnr_attendance_path'],
				['Activity Image', 'tnr_activity_path']
			])
		},
		{
			key: 'SCF',
			title: 'Staff Claim Form (e-SCF)',
			table: 'scf_submissions',
			columns: '*',
			cardTitle: (r) => r.project_no,
			fields: [
				['Submission Date', (r) => formatDateTime(r.created_at)],
				['Claim Date', (r) => formatDate(r.claim_date)],
				['Description', (r) => r.description],
				['Total Claim', (r) => `RM ${claimTotal(r)}`]
			],
			photos: fileList('scf_uploads', [['Attachment', 'maps_screenshot_path']])
		},
		{
			key: 'TRF',
			title: 'Travel Requisition Form (e-TRF)',
			table: 'trf_submissions',
			columns: 'id, created_at, created_by_name, traveller_name, project_no, mode_of_travel, travel_origin, travel_destination, travel_date_time',
			cardTitle: (r) => r.traveller_name,
			fields: [
				['Submission Date', (r) => formatDateTime(r.created_at)],
				['Project No.', (r) => r.project_no],
				['Mode of Travel', (r) => TRAVEL_MODE[r.mode_of_travel] ?? r.mode_of_travel],
				['Origin', (r) => r.travel_origin],
				['Destination', (r) => r.travel_destination],
				['Travel Date & Time', (r) => formatDateTime(r.travel_date_time)]
			]
		},
		{
			key: 'ZCA',
			title: 'Zero Compromise Audit (e-ZCA)',
			table: 'zca_submissions',
			columns: 'id, created_at, created_by_name, project_no, project_name, audit_date, overall_total, overall_max, overall_percent',
			cardTitle: (r) => r.project_no,
			fields: [
				...projectFields,
				['Audit Date', (r) => formatDate(r.audit_date)],
				[
					'Overall Score',
					(r) =>
						r.overall_percent === null || r.overall_percent === undefined
							? ''
							: `${r.overall_total ?? 0}/${r.overall_max ?? 0} (${r.overall_percent}%)`
				]
			]
		}
	]
		.map((s) => ({ ...s, group: 'legacy', location: true, legacy: true }))
		.sort((a, b) => a.title.localeCompare(b.title));

	const SECTIONS = [...SHE_SECTIONS, ...LEGACY_SECTIONS];

	const GROUPS = [
		{ key: 'daily', label: 'Daily Submissions' },
		{ key: 'reports', label: 'Reports & Monitoring' }
		// { key: 'legacy', label: 'Legacy e-Forms' }
	];

	const sectionRoute = (s) => `/osh/e-${s.key.toLowerCase()}`;
	const sectionAllowed = (s) => !s.legacy || Boolean(allowedRoutes?.has(sectionRoute(s)));

	const visibleGroups = $derived(
		GROUPS.map((g) => ({
			...g,
			sections: SECTIONS.filter((s) => s.group === g.key && sectionAllowed(s))
		})).filter((g) => g.sections.length > 0)
	);

	const filtered = $derived(
		Object.fromEntries(
			Object.entries(rows).map(([key, items]) => [
				key,
				fromDate || toDate ? items.filter((x) => withinRange(x.createdAt ?? x.created_at)) : items
			])
		)
	);
	const total = $derived(Object.values(filtered).reduce((n, items) => n + items.length, 0));

	const mapsUrl = (v) => {
		const m = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(String(v ?? ''));
		return m ? `https://www.google.com/maps?q=${m[1]},${m[2]}` : '';
	};

	const photosOf = (s, r) => (s.photos ? s.photos(r) : []).filter((p) => p.path);

	const PAGE = 1000;

	function columnsOf(s) {
		if (s.module) return s.extra ? `${MODULES[s.module].select}, ${s.extra}` : MODULES[s.module].select;
		if (s.columns === '*') return '*';
		return s.location ? `${s.columns}, submit_location` : s.columns;
	}

	async function fetchMine(supabase, s, userId) {
		const table = s.module ? MODULES[s.module].table : s.table;
		const out = [];
		for (let from = 0; ; from += PAGE) {
			const { data, error } = await supabase
				.from(table)
				.select(columnsOf(s))
				.eq('created_by', userId)
				.order('created_at', { ascending: false })
				.order('id', { ascending: true })
				.range(from, from + PAGE - 1);
			if (error) throw error;
			out.push(...(data ?? []));
			if (!data || data.length < PAGE) break;
		}
		return s.module ? out.map((raw) => ({ ...MODULES[s.module].fromRow(raw), raw })) : out;
	}

	async function loadHistory() {
		loading = true;
		errorMsg = '';

		try {
			const auth = await requireUser();
			const supabase = getSupabase();
			if (!auth || !supabase) return;

			const userId = auth.user?.id;
			if (!userId) throw new Error('Not signed in.');

			const { data: profile } = await supabase
				.from('profiles')
				.select('menu_access')
				.eq('id', userId)
				.maybeSingle();
			allowedRoutes = new Set(profile?.menu_access ?? []);

			const wanted = SECTIONS.filter(sectionAllowed);
			const results = await Promise.all(
				wanted.map(async (s) => {
					try {
						return { key: s.key, data: await fetchMine(supabase, s, userId) };
					} catch (e) {
						return { key: s.key, data: [], error: friendlyError(e) };
					}
				})
			);

			const nextRows = {};
			const nextErrors = {};
			for (const r of results) {
				nextRows[r.key] = r.data;
				if (r.error) nextErrors[r.key] = r.error;
			}
			rows = nextRows;
			sectionErrors = nextErrors;
		} catch (e) {
			errorMsg = friendlyError(e);
		} finally {
			loading = false;
		}
	}

	async function openPhoto(p) {
		if (!p?.path) return;
		if (/^https?:\/\//i.test(p.path)) {
			window.open(p.path, '_blank', 'noopener');
			return;
		}

		const tab = window.open('', '_blank');
		try {
			const url = await photoUrl({ bucket: p.bucket, path: p.path });
			if (tab && url) tab.location.href = url;
			else {
				tab?.close();
				toast.error('Could not open the file.');
			}
		} catch (e) {
			tab?.close();
			toast.error(e?.message ?? 'Could not open the file.');
		}
	}

	let emailTarget = $state(null);
	let emailAddress = $state('');
	let emailSending = $state(false);

	async function openEmail(type, r) {
		emailTarget = { type, id: r.id, project_no: r.raw?.project_no || r.site };
		if (!emailAddress) {
			const auth = await requireUser();
			emailAddress = auth?.user?.email ?? '';
		}
	}

	function closeEmail() {
		if (emailSending) return;
		emailTarget = null;
	}

	async function sendEmailCopy(e) {
		e.preventDefault();
		if (!emailTarget || emailSending) return;

		emailSending = true;
		const res = await sendToMake(emailTarget.type.toLowerCase(), emailTarget.id, {
			send: 'to',
			emailTo: emailAddress.trim()
		});
		emailSending = false;

		if (res.ok) {
			toast.success(`The e-${emailTarget.type} PDF will be e-mailed to ${emailAddress.trim()} shortly.`);
			emailTarget = null;
		} else {
			toast.error(res.error);
		}
	}

	const allOpen = $derived(
		visibleGroups.length > 0 && visibleGroups.every((g) => g.sections.every((s) => open[s.key]))
	);

	function toggleAll() {
		const next = {};
		if (!allOpen) for (const g of visibleGroups) for (const s of g.sections) next[s.key] = true;
		open = next;
	}

	onMount(loadHistory);
</script>

<div class="hse-page">
	<div class="hse-head">
		<div>
			<h1>Submission History</h1>
			<p class="hse-sub">Everything you have submitted, grouped by form. Open a form to see its records.</p>
		</div>
		<div class="hse-head-actions">
			<button type="button" class="hse-btn ghost sm" onclick={toggleAll} disabled={loading || !visibleGroups.length}>
				{allOpen ? 'Collapse all' : 'Expand all'}
			</button>
		</div>
	</div>

	<section class="hse-card filter-card" aria-label="Filter by submission date">
		<div class="hse-field">
			<label for="sh-from">From Date</label>
			<DateInput id="sh-from" bind:value={fromDate} />
		</div>
		<div class="hse-field">
			<label for="sh-to">To Date</label>
			<DateInput id="sh-to" bind:value={toDate} />
		</div>
		{#if fromDate || toDate}
			<button
				type="button"
				class="hse-btn ghost sm"
				onclick={() => {
					fromDate = '';
					toDate = '';
				}}>Clear dates</button
			>
		{/if}
		<p class="total" aria-live="polite">
			<History size={15} />
			{#if loading}Loading…{:else}<b>{total}</b> submission{total === 1 ? '' : 's'}{fromDate || toDate ? ' in range' : ''}{/if}
		</p>
	</section>

	{#if errorMsg}
		<p class="hse-notice warn">{errorMsg}</p>
	{/if}

	{#if loading}
		<div class="loading"><Spinner inline size={140} label="Loading submissions" /></div>
	{:else if !errorMsg && visibleGroups.length === 0}
		<p class="hse-empty">No submission forms are available to you yet.</p>
	{/if}

	{#if !loading}
		{#each visibleGroups as group (group.key)}
			<section class="group">
				<h2 class="group-title">{group.label}</h2>
				<div class="acc-list">
					{#each group.sections as s (s.key)}
						{@const items = filtered[s.key] ?? []}
						<div class="acc-section">
							<button
								type="button"
								class="acc-header"
								class:is-open={open[s.key]}
								aria-expanded={Boolean(open[s.key])}
								aria-controls="acc-{s.key}"
								onclick={() => toggle(s.key)}
							>
								<span class="acc-title">{s.title}</span>
								<span class="acc-count" class:zero={items.length === 0}>{items.length}</span>
								<span class="acc-icon" aria-hidden="true">
									{#if open[s.key]}<ChevronDown size={18} />{:else}<ChevronLeft size={18} />{/if}
								</span>
							</button>

							{#if open[s.key]}
								<div class="acc-body" id="acc-{s.key}" transition:slide={{ duration: 220 }}>
									{#if sectionErrors[s.key]}
										<p class="hse-notice warn">Could not load {s.title}: {sectionErrors[s.key]}</p>
									{:else if items.length === 0}
										<p class="hse-empty none">No submissions</p>
									{:else}
										<div class="card-grid">
											{#each items as r (r.id)}
												{@const files = photosOf(s, r)}
												<article class="history-card">
													<h3 class="card-title">{show(s.cardTitle(r))}</h3>
													{#each s.fields as [label, get, optional] (label)}
														{@const value = get(r)}
														{#if !(optional && isEmpty(value))}
															<p><b>{label}:</b> {show(value)}</p>
														{/if}
													{/each}

													{#if s.location}
														{@const loc = r.raw?.submit_location ?? r.submit_location}
														{#if !isEmpty(loc)}
															<p class="location-line">
																<b>Submit Location:</b>
																{#if mapsUrl(loc)}
																	<a href={mapsUrl(loc)} target="_blank" rel="noopener" class="photo-link"
																		><MapPin size={13} /> {loc}</a
																	>
																{:else}
																	{loc}
																{/if}
															</p>
														{/if}
													{/if}

													{#if s.photos}
														<div class="photo-row">
															{#each files as p, i (i)}
																<button type="button" class="photo-link" onclick={() => openPhoto(p)}>
																	<ImageIcon size={13} /> {p.label}
																</button>
															{:else}
																<p><b>Photos:</b> -</p>
															{/each}
														</div>
													{/if}

													{#if s.emailType && r.legacy}
														<button type="button" class="hse-btn ghost sm email" onclick={() => openEmail(s.emailType, r)}>
															<Mail size={14} /> E-mail PDF
														</button>
													{/if}
												</article>
											{/each}
										</div>
									{/if}
								</div>
							{/if}
						</div>
					{/each}
				</div>
			</section>
		{/each}
	{/if}
</div>

<Modal
	open={!!emailTarget}
	title="E-mail PDF Report"
	subtitle={emailTarget ? `e-${emailTarget.type} · ${emailTarget.project_no ?? ''}` : ''}
	busy={emailSending}
	onclose={closeEmail}
>
	<form id="email-copy-form" class="email-form" use:validation onsubmit={sendEmailCopy}>
		<label for="email-copy-to">Send the PDF to</label>
		<input id="email-copy-to" type="email" bind:value={emailAddress} required />
	</form>
	{#snippet footer()}
		<button type="button" class="button-secondary" onclick={closeEmail} disabled={emailSending}>Cancel</button>
		<button type="submit" form="email-copy-form" class="button-primary" disabled={emailSending}>
			{emailSending ? 'Sending...' : 'Send'}
		</button>
	{/snippet}
</Modal>

<style>
	.filter-card {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 12px 16px;
	}

	.filter-card .hse-field {
		min-width: 170px;
	}

	.total {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		margin: 0 0 8px auto;
		color: var(--muted);
		font-size: 13px;
	}

	.total b {
		color: var(--heading);
		font-size: 15px;
	}

	.loading {
		display: grid;
		place-items: center;
		padding: 12px 0;
	}

	.group-title {
		margin: 6px 0 10px;
		padding-left: 10px;
		border-left: 3px solid var(--bm-cyan);
		color: var(--heading);
		font-size: 15px;
		font-weight: 800;
		line-height: 1.2;
	}

	.acc-list {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.acc-header {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		padding: 13px 16px;
		border: 1px solid var(--line-soft);
		border-radius: 13px;
		background: var(--surface);
		box-shadow: var(--card-shadow);
		color: var(--heading);
		font-size: 14px;
		font-weight: 700;
		text-align: left;
		cursor: pointer;
		transition:
			border-color 0.2s var(--ease),
			background-color 0.2s var(--ease),
			transform 0.2s var(--ease);
	}

	.acc-header:hover:not(:disabled) {
		border-color: var(--bm-blue);
		background: var(--brand-tint);
	}

	.acc-header.is-open {
		border-color: var(--bm-blue);
	}

	.acc-title {
		flex: 1;
		min-width: 0;
	}

	.acc-count {
		min-width: 28px;
		padding: 2px 9px;
		border-radius: 999px;
		background: var(--brand-tint);
		color: var(--link);
		font-size: 12px;
		font-weight: 800;
		text-align: center;
	}

	.acc-count.zero {
		background: var(--mist-2);
		color: var(--muted);
	}

	.acc-icon {
		display: grid;
		place-items: center;
		color: var(--muted);
	}

	.acc-body {
		padding: 12px 0 6px;
	}

	.none {
		padding: 10px 12px 14px;
		font-size: 13px;
	}

	.card-grid {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 14px;
	}

	.history-card {
		min-width: 0;
		padding: 16px;
		border: 1px solid var(--line-soft);
		border-radius: 14px;
		background: var(--surface);
		box-shadow: var(--card-shadow);
		animation: hse-rise 0.35s var(--ease) both;
		transition:
			transform 0.2s var(--ease),
			box-shadow 0.2s var(--ease);
	}

	.history-card:hover {
		transform: translateY(-2px);
		box-shadow: var(--card-shadow-hover);
	}

	.history-card p {
		margin: 4px 0;
		color: var(--ink);
		font-size: 13px;
		line-height: 1.45;
		overflow-wrap: anywhere;
	}

	.history-card p b {
		color: var(--heading);
	}

	.card-title {
		margin: 0 0 8px;
		color: var(--heading);
		font-size: 16px;
		font-weight: 800;
		overflow-wrap: anywhere;
	}

	.photo-row {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 12px;
		margin-top: 8px;
	}

	.photo-link {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 0;
		border: 0;
		background: none;
		color: var(--link);
		font: inherit;
		font-size: 13px;
		font-weight: 700;
		text-align: left;
		text-decoration: underline;
		text-underline-offset: 3px;
		cursor: pointer;
	}

	.email {
		margin-top: 12px;
	}

	.email-form {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.email-form input {
		width: 100%;
	}

	@media (max-width: 1100px) {
		.card-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

	@media (max-width: 640px) {
		.filter-card .hse-field {
			flex: 1 1 140px;
			min-width: 0;
		}

		.total {
			width: 100%;
			margin: 0;
		}

		.card-grid {
			grid-template-columns: minmax(0, 1fr);
			gap: 10px;
		}

		.acc-header {
			padding: 11px 12px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.history-card {
			animation: none;
		}
	}
</style>