<script>
	import { fromStored } from '$lib/she/stored-values';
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
	import { MODULES, MODULE_KEYS, logAudit, friendlyError, clearRecords } from '$lib/she/data';
	import { sheProfile } from '$lib/she/context';
	import { aiStatus, checkAiStatus } from '$lib/she/assistant';
	import { toast } from '$lib/stores/toast';
	import { formatDMYTime } from '$lib/she/dates';
	import TableFilter from '$lib/components/she/TableFilter.svelte';
	import { matchesSearch, inDateRange } from '$lib/she/table-filter';
	import Pagination, { pageSlice } from '$lib/components/Pagination.svelte';

	const PAGE = 1000;
	const isAdmin = $derived(Boolean($sheProfile?.isAdmin));

	let storageOk = $state(null);
	let trail = $state([]);
	let trailError = $state('');
	let trailLoading = $state(true);
	let trailPage = $state(1);
	let query = $state('');
	let from = $state('');
	let to = $state('');
	const trailList = $derived(
		trail.filter((a) => inDateRange(a.at, from, to) && matchesSearch([a.user_name, fromStored(a.action), a.target, fromStored(a.detail)], query))
	);
	const trailRows = $derived(pageSlice(trailList, trailPage, 20));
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
			.neq('action', 'Acknowledged SSS rules & requirements')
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
				app: 'Boilermech SHE',
				version: 1,
				at: new Date().toISOString(),
				by: $sheProfile?.name ?? '',
				note: 'Photos are not included (they stay in Supabase Storage).',
				tables
			};
			const blob = new Blob([JSON.stringify(file, null, 1)], { type: 'application/json' });
			const url = URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url;
			a.download = `boilermech-she-backup-${new Date().toISOString().slice(0, 10)}.json`;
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

	let restoreFile = $state(null);
	let restoring = $state(false);
	const GENERATED = new Set(['total_manhours']);

	async function pickRestore(event) {
		const file = event.currentTarget.files?.[0];
		event.currentTarget.value = '';
		if (!file) return;
		try {
			const json = JSON.parse(await file.text());
			if (fromStored(json?.app) !== 'Boilermech SHE' || typeof json.tables !== 'object') throw new Error('This is not a Boilermech SHE backup file.');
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
						row.created_by = $sheProfile.id;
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
		!$sheProfile
			? ''
			: $sheProfile.isAdmin
				? 'SHE Admin (can approve/reject hazards, delete records, restore backups)'
				: $sheProfile.isSiteAdmin
					? 'Site Admin (can change and delete records of your sites)'
					: $sheProfile.canSubmit
						? 'Submitter (can submit records)'
						: 'Viewer (read-only)'
	);
</script>

<div class="hse-page">
	<div class="hse-head">
		<div>
			<p class="hse-sub">System status, backups and the record of every change.</p>
		</div>
	</div>

	<section class="hse-card accent">
		<h2 class="hse-card-title"><Activity size={18} /> Status</h2>
		<ul class="status">
			<li>Signed in as <b>{$sheProfile?.name ?? '…'}</b> – {roleText}</li>
			<li>
				Storage:
				{#if storageOk === null}<span class="hse-tag">checking…</span>
				{:else if storageOk}<span class="hse-tag ok">connected</span> shared Supabase database; every record, hazard review and audit entry is saved automatically.
				{:else}<span class="hse-tag bad">not set up</span> run <code>she_migration.sql</code> in the Supabase SQL Editor.{/if}
			</li>
			<li>
				AI:
				{#if $aiStatus.configured}<span class="hse-tag ok">connected</span> Claude via the server route (the API key never reaches the browser).
				{:else}<span class="hse-tag warn">not configured</span> the SHE Assistant uses rule-based answers. Add <code>ANTHROPIC_API_KEY</code> to the server environment to connect it.{/if}
			</li>
		</ul>
	</section>

	<section class="hse-card">
		<h2 class="hse-card-title"><DatabaseBackup size={18} /> Backup &amp; Restore</h2>
		<div class="row">
			<button type="button" class="hse-btn" onclick={backup} disabled={backingUp}><Download size={16} /> {backingUp ? 'Preparing…' : 'Download Full Backup (JSON)'}</button>
			{#if isAdmin}
				<label class="hse-btn ghost file"><Upload size={16} /> Restore from Backup<input type="file" accept=".json,application/json" onchange={pickRestore} hidden /></label>
			{/if}
		</div>
		<p class="hse-hint">
			The backup includes every SHE module record you can read (photos excluded). Restore adds missing records only and never deletes.
		</p>
	</section>

	<section class="hse-card">
		<div class="hse-table-head">
			<h2 class="hse-card-title"><History size={18} /> Audit Trail (Latest 100)</h2>
			{#if isAdmin && !trailError}
				<TableFilter bind:query bind:from bind:to placeholder="Search audit trail" onchange={() => (trailPage = 1)} />
			{/if}
		</div>
		{#if !isAdmin}
			<p class="hse-notice">Only SHE Admins can read the audit trail.</p>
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
									<td>{fromStored(a.action)}</td>
									<td class="muted">{a.target ?? ''}</td>
									<td>{fromStored(a.detail) ?? ''}</td>
								</tr>
							{:else}
								<tr><td colspan="5" class="hse-empty">{trail.length ? 'No records match the search or dates.' : 'No audit entries yet.'}</td></tr>
							{/each}
						{/if}
					</tbody>
				</table>
			</div>
			{#if !trailLoading}
				<Pagination bind:page={trailPage} totalItems={trailList.length} pageSize={20} itemLabel="entries" />
			{/if}
		{/if}
	</section>

	<section class="hse-card">
		<h4><b>Database &amp; Files</b></h4>
		<ol>
			<li>Supabase. SHE tables are created by <code>she_migration.sql</code>.</li>
			<li>Photos go to the private <code>hse_uploads</code> bucket (Toolbox, PPE and Housekeeping photos stay in their existing buckets).</li>
			<li>Row-level security enforces roles on every write: Viewer = read-only, Submitter = add own records, Site Admin = manage records of assigned sites, SHE Admin = everything incl. hazard approvals and restores.</li>
		</ol>
		<h4><b>Sign-In</b></h4>
		<ol>
			<li>Supabase Auth (the existing sign in / sign up pages). SHE roles and site access are set in System Tools &gt; Admin — Access Control.</li>
		</ol>
		<h4><b>AI</b></h4>
		<ol>
			<li>The <code>/api/she/assistant</code> server route holds the Anthropic API key in <code>ANTHROPIC_API_KEY</code> (optional <code>SHE_ASSISTANT_MODEL</code>), checks the user's session and limits requests per user.</li>
		</ol>
		<h4><b>Backups</b></h4>
		<ol>
			<li>Download a JSON backup here regularly, and keep Supabase's scheduled database backups switched on.</li>
		</ol>
	</section>
</div>

<Modal open={Boolean(restoreFile)} title="Restore from Backup" size="sm" busy={restoring} onclose={() => (restoreFile = null)}>
	{#if restoreFile}
		<p>
			<b>{restoreFile.name}</b> – made {formatDMYTime(restoreFile.json.at, true)} by {restoreFile.json.by || 'unknown'}.
		</p>
		<p class="hse-hint">Records that already exist are skipped. Restored records are added under your name.</p>
	{/if}
	{#snippet footer()}
		<button type="button" class="hse-btn ghost" onclick={() => (restoreFile = null)} disabled={restoring}>Cancel</button>
		<button type="button" class="hse-btn" onclick={restore} disabled={restoring}>{restoring ? 'Restoring…' : 'Restore Missing Records'}</button>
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

	ol {
		list-style: decimal;
		margin: 0 0 10px 20px;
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