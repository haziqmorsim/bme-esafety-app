<script>
	import { onMount } from 'svelte';
	import Activity from '@lucide/svelte/icons/activity';
	import DatabaseBackup from '@lucide/svelte/icons/database-backup';
	import History from '@lucide/svelte/icons/history';
	import Server from '@lucide/svelte/icons/server';
	import Upload from '@lucide/svelte/icons/upload';
	import Download from '@lucide/svelte/icons/download';
	import { requireUser } from '$lib/auth-guard';
	import Modal from '$lib/components/Modal.svelte';
	import { getSupabase } from '$lib/supabase';
	import { MODULES, MODULE_KEYS, logAudit, friendlyError, clearRecords } from '$lib/hse/data';
	import { hseProfile } from '$lib/hse/context';
	import { aiStatus, checkAiStatus } from '$lib/hse/assistant';
	import { toast } from '$lib/stores/toast';
	import { formatDMYTime } from '$lib/hse/dates';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';

	const PAGE = 1000;
	const isAdmin = $derived(Boolean($hseProfile?.isAdmin));

	let storageOk = $state(null);
	let trail = $state([]);
	let trailError = $state('');
	let trailLoading = $state(true);
	let trailPage = $state(1);
	const trailRows = $derived(pageSlice(trail, trailPage, 20));
	let backingUp = $state(false);

	onMount(async () => {
		const auth = await requireUser();
		if (!auth) return;
		checkAiStatus();
		const { error } = await auth.supabase.from('hse_permits').select('id', { head: true, count: 'exact' });
		storageOk = !error;
		loadTrail();
	});

	async function loadTrail() {
		trailLoading = true;
		const { data, error } = await getSupabase()
			.from('hse_audit_log')
			.select('id, at, user_name, action, target, detail')
			.order('at', { ascending: false })
			.limit(100);
		trailError = error ? friendlyError(error) : '';
		trail = data ?? [];
		trailLoading = false;
	}

	async function allRows(table) {
		const supabase = getSupabase();
		const rows = [];
		for (let from = 0; ; from += PAGE) {
			const { data, error } = await supabase.from(table).select('*').order('id').range(from, from + PAGE - 1);
			if (error) throw error;
			rows.push(...(data ?? []));
			if (!data || data.length < PAGE) break;
		}
		return rows;
	}

	async function backup() {
		backingUp = true;
		try {
			const tables = {};
			for (const key of MODULE_KEYS) tables[MODULES[key].table] = await allRows(MODULES[key].table);
			const file = {
				app: 'Boilermech HSE',
				version: 1,
				at: new Date().toISOString(),
				by: $hseProfile?.name ?? '',
				note: 'Photos are not included (they stay in Supabase Storage).',
				tables
			};
			const blob = new Blob([JSON.stringify(file, null, 1)], { type: 'application/json' });
			const url = URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url;
			a.download = `boilermech-hse-backup-${new Date().toISOString().slice(0, 10)}.json`;
			a.click();
			setTimeout(() => URL.revokeObjectURL(url), 3000);
			const total = Object.values(tables).reduce((n, r) => n + r.length, 0);
			logAudit('Backup downloaded', '-', `${total} rows`);
			toast.success(`Backup downloaded (${total.toLocaleString('en-MY')} records).`);
		} catch (error) {
			toast.error(friendlyError(error));
		} finally {
			backingUp = false;
		}
	}

	// ---- Restore (adds missing records only, never deletes) ----
	let restoreFile = $state(null);
	let restoring = $state(false);
	const GENERATED = new Set(['total_manhours']);

	async function pickRestore(event) {
		const file = event.currentTarget.files?.[0];
		event.currentTarget.value = '';
		if (!file) return;
		try {
			const json = JSON.parse(await file.text());
			if (json?.app !== 'Boilermech HSE' || typeof json.tables !== 'object') throw new Error('This is not a Boilermech HSE backup file.');
			restoreFile = { name: file.name, json };
		} catch (error) {
			toast.error(error?.message ?? 'Invalid backup file.');
		}
	}

	async function restore() {
		restoring = true;
		const supabase = getSupabase();
		let added = 0;
		let failed = 0;
		try {
			const known = new Set(MODULE_KEYS.map((k) => MODULES[k].table));
			for (const [table, rows] of Object.entries(restoreFile.json.tables)) {
				if (!known.has(table) || !Array.isArray(rows) || !rows.length) continue;
				const existing = new Set((await allRows(table)).map((r) => r.id));
				const missing = rows.filter((r) => r?.id && !existing.has(r.id));
				for (let i = 0; i < missing.length; i += 200) {
					const chunk = missing.slice(i, i + 200).map((r) => {
						const row = Object.fromEntries(Object.entries(r).filter(([k]) => !GENERATED.has(k)));
						// Rows are re-added under the admin who restores them (row-level security).
						row.created_by = $hseProfile.id;
						return row;
					});
					const { error } = await supabase.from(table).insert(chunk);
					if (error) failed += chunk.length;
					else added += chunk.length;
				}
			}
			logAudit('Restore from backup', restoreFile.name, `${added} added, ${failed} failed`);
			clearRecords();
			if (failed) toast.error(`Restored ${added} record(s); ${failed} could not be added.`);
			else toast.success(`Restored ${added} missing record(s).`);
			restoreFile = null;
			loadTrail();
		} catch (error) {
			toast.error(friendlyError(error));
		} finally {
			restoring = false;
		}
	}

	const roleText = $derived(
		!$hseProfile
			? ''
			: $hseProfile.isAdmin
				? 'HSE Admin (can approve/reject hazards, delete records, restore backups)'
				: $hseProfile.isSiteAdmin
					? 'Site Admin (can change and delete records of your sites)'
					: $hseProfile.canSubmit
						? 'Submitter (can submit records)'
						: 'Viewer (read-only)'
	);
</script>

<div class="hse-page">
	<div class="hse-head">
		<div>
			<h1>Audit Trail, Backup &amp; Setup</h1>
			<p class="hse-sub">System status, backups and the record of every change.</p>
		</div>
	</div>

	<section class="hse-card accent">
		<h2 class="hse-card-title"><Activity size={18} /> Status</h2>
		<ul class="status">
			<li>Signed in as <b>{$hseProfile?.name ?? '…'}</b> – {roleText}</li>
			<li>
				Storage:
				{#if storageOk === null}<span class="hse-tag">checking…</span>
				{:else if storageOk}<span class="hse-tag ok">connected</span> shared Supabase database; every record, hazard review and audit entry is saved automatically.
				{:else}<span class="hse-tag bad">not set up</span> run <code>hse_migration.sql</code> in the Supabase SQL Editor.{/if}
			</li>
			<li>
				AI:
				{#if $aiStatus.configured}<span class="hse-tag ok">connected</span> Claude via the server route (the API key never reaches the browser).
				{:else}<span class="hse-tag warn">not configured</span> the HSE Assistant uses rule-based answers. Add <code>ANTHROPIC_API_KEY</code> to the server environment to connect it.{/if}
			</li>
		</ul>
	</section>

	<section class="hse-card">
		<h2 class="hse-card-title"><DatabaseBackup size={18} /> Backup &amp; Restore</h2>
		<div class="row">
			<button type="button" class="hse-btn" onclick={backup} disabled={backingUp}><Download size={16} /> {backingUp ? 'Preparing…' : 'Download full backup (JSON)'}</button>
			{#if isAdmin}
				<label class="hse-btn ghost file"><Upload size={16} /> Restore from backup<input type="file" accept=".json,application/json" onchange={pickRestore} hidden /></label>
			{/if}
		</div>
		<p class="hse-hint">
			The backup includes every HSE module record you can read (photos excluded). Restore adds missing records only and never deletes.
		</p>
	</section>

	<section class="hse-card">
		<h2 class="hse-card-title"><History size={18} /> Audit Trail (latest 100)</h2>
		{#if !isAdmin}
			<p class="hse-notice">Only HSE Admins can read the audit trail.</p>
		{:else if trailError}
			<p class="hse-notice danger">{trailError}</p>
		{:else}
			<div class="hse-table-wrap trail">
				<table class="hse-table">
					<thead><tr><th>Time</th><th>User</th><th>Action</th><th>Target</th><th>Detail</th></tr></thead>
					<tbody>
						{#if trailLoading}
							<tr><td colspan="5"><span class="hse-skeleton" style="display:block;height:16px"></span></td></tr>
						{:else}
							{#each trailRows as a (a.id)}
								<tr>
									<td class="nowrap">{formatDMYTime(a.at, true)}</td>
									<td>{a.user_name ?? '-'}</td>
									<td>{a.action}</td>
									<td class="muted">{a.target ?? ''}</td>
									<td>{a.detail ?? ''}</td>
								</tr>
							{:else}
								<tr><td colspan="5" class="hse-empty">No audit entries yet.</td></tr>
							{/each}
						{/if}
					</tbody>
				</table>
			</div>
			{#if !trailLoading}
				<Pagination bind:page={trailPage} totalItems={trail.length} pageSize={20} itemLabel="entries" />
			{/if}
		{/if}
	</section>

	<section class="hse-card">
		<h2 class="hse-card-title"><Server size={18} /> Deployment: what runs where</h2>
		<p><b>Database &amp; files:</b> Supabase. HSE tables are created by <code>hse_migration.sql</code>; photos go to the private <code>hse_uploads</code> bucket (Toolbox, PPE and Housekeeping photos stay in their existing buckets). Row-level security enforces roles on every write: Viewer = read-only, Submitter = add own records, Site Admin = manage records of assigned sites, HSE Admin = everything incl. hazard approvals and restores.</p>
		<p><b>Sign-in:</b> Supabase Auth (the existing sign in / sign up pages). HSE roles and site access are set in Additional Tools &gt; Admin — Access Control.</p>
		<p><b>AI:</b> the <code>/api/hse/assistant</code> server route holds the Anthropic API key in <code>ANTHROPIC_API_KEY</code> (optional <code>HSE_ASSISTANT_MODEL</code>), checks the user's session and limits requests per user.</p>
		<p><b>Backups:</b> download a JSON backup here regularly, and keep Supabase's scheduled database backups switched on.</p>
	</section>
</div>

<Modal open={Boolean(restoreFile)} title="Restore from backup" size="sm" busy={restoring} onclose={() => (restoreFile = null)}>
	{#if restoreFile}
		<p>
			<b>{restoreFile.name}</b> – made {formatDMYTime(restoreFile.json.at, true)} by {restoreFile.json.by || 'unknown'}.
		</p>
		<p class="hse-hint">Records that already exist are skipped. Restored records are added under your name.</p>
	{/if}
	{#snippet footer()}
		<button type="button" class="hse-btn ghost" onclick={() => (restoreFile = null)} disabled={restoring}>Cancel</button>
		<button type="button" class="hse-btn" onclick={restore} disabled={restoring}>{restoring ? 'Restoring…' : 'Restore missing records'}</button>
	{/snippet}
</Modal>

<style>
	.status {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: 14px;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-bottom: 10px;
	}

	.file {
		cursor: pointer;
	}

	.trail td:nth-child(5) {
		min-width: 220px;
	}

	.nowrap {
		white-space: nowrap;
	}

	p {
		font-size: 14px;
		line-height: 1.6;
	}

	code {
		padding: 1px 6px;
		border-radius: 5px;
		background: var(--mist-2);
		font-size: 12.5px;
	}
</style>