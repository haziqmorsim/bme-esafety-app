<script>
	import { onMount } from 'svelte';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import Save from '@lucide/svelte/icons/save';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import { getSupabase } from '$lib/supabase';
	import { NAV } from '$lib/she/nav';
	import { ACCESS_ROLES, CONTENTS, can, isLocked } from '$lib/she/access';
	import { roleProfile, loadRoleAccess, loadSheProfile, sheProfile } from '$lib/she/context';
	import { logAudit, friendlyError } from '$lib/she/data';
	import { toast } from '$lib/stores/toast';

	const defaults = Object.fromEntries(ACCESS_ROLES.map((r) => [r.key, roleProfile(r.key)]));

	function pageRows(items, depth = 0, parents = []) {
		return items
			.filter((item) => !item.hidden)
			.flatMap((item) => [
				{ key: item.href, label: item.label, need: item.need, depth, parents },
				...pageRows(item.children ?? [], depth + 1, [...parents, item.href])
			]);
	}

	const groups = [];
	for (const item of NAV) {
		if (item.group) groups.push({ label: item.group, rows: [] });
		groups.at(-1).rows.push(...pageRows([item]));
	}
	groups.push({ label: 'PAGE CONTENTS', rows: CONTENTS.map((x) => ({ ...x, depth: 0, parents: [] })) });
	const rows = groups.flatMap((g) => g.rows);
	const byKey = new Map(rows.map((r) => [r.key, r]));

	let saved = $state.raw({});
	let draft = $state({});
	let loading = $state(true);
	let problem = $state('');
	let saving = $state(false);
	let shownRole = $state('Submitter');

	const clone = (value) => JSON.parse(JSON.stringify(value));
	const fromDefault = (row, role) => can(defaults[role], row.need);
	const value = (row, role) => (isLocked(row.key, role) ? fromDefault(row, role) : (draft[role]?.[row.key] ?? fromDefault(row, role)));
	const blocked = (row, role) => row.parents.some((key) => !value(byKey.get(key), role));
	const changed = $derived(ACCESS_ROLES.filter((r) => rows.some((row) => (draft[r.key]?.[row.key] ?? null) !== (saved[r.key]?.[row.key] ?? null))));
	const customised = $derived(rows.some((row) => ACCESS_ROLES.some((r) => draft[r.key]?.[row.key] !== undefined)));

	onMount(async () => {
		try {
			saved = await loadRoleAccess();
			draft = clone(saved);
		} catch {
			problem = 'Page access is not set up yet. Run monthly_report_migration.sql in the Supabase SQL Editor.';
		}
		loading = false;
	});

	function set(row, role, on) {
		const pages = { ...(draft[role] ?? {}) };
		if (on === fromDefault(row, role)) delete pages[row.key];
		else pages[row.key] = on;
		draft = { ...draft, [role]: pages };
	}

	async function save() {
		saving = true;
		try {
			const list = changed.map((r) => ({ role: r.key, pages: clone(draft[r.key] ?? {}), updated_at: new Date().toISOString() }));
			const { error } = await getSupabase().from('hse_role_access').upsert(list, { onConflict: 'role' });
			if (error) throw error;
			saved = clone(draft);
			logAudit('Changed page access', 'access', list.map((r) => r.role).join(', '));
			toast.success('Page access saved.');
			if ($sheProfile) loadSheProfile({ id: $sheProfile.id, email: $sheProfile.email });
		} catch (error) {
			toast.error(friendlyError(error));
		} finally {
			saving = false;
		}
	}
</script>

<section class="hse-card">
	<h2 class="hse-card-title"><ShieldCheck size={18} /> Page Access by Role</h2>
	<p class="hse-hint">
		Tick the pages and contents each role can open. Changes apply the next time a user loads the app. Subcontractors and Project Engineers only use the PTW Portal.
	</p>
	{#if problem}<p class="hse-notice warn">{problem}</p>{/if}

	<label class="pick-role">
		<span>Role</span>
		<select class="hse-input" bind:value={shownRole}>
			{#each ACCESS_ROLES as r (r.key)}<option value={r.key}>{r.label}</option>{/each}
		</select>
	</label>

	{#if loading}
		<span class="hse-skeleton" style="display:block;height:220px"></span>
	{:else}
		<div class="matrix">
			<table>
				<thead>
					<tr>
						<th scope="col">Page / Content</th>
						{#each ACCESS_ROLES as r (r.key)}<th scope="col" class="role" class:on={shownRole === r.key}>{r.label}</th>{/each}
					</tr>
				</thead>
				<tbody>
					{#each groups as g (g.label)}
						<tr class="group"><th colspan={ACCESS_ROLES.length + 1}>{g.label}</th></tr>
						{#each g.rows as row (row.key)}
							<tr>
								<th scope="row" style="padding-left:{12 + row.depth * 18}px">{row.label}</th>
								{#each ACCESS_ROLES as r (r.key)}
									<td class="role" class:on={shownRole === r.key} class:edited={draft[r.key]?.[row.key] !== undefined}>
										<input
											type="checkbox"
											aria-label="{row.label} — {r.label}"
											checked={value(row, r.key) && !blocked(row, r.key)}
											disabled={Boolean(problem) || isLocked(row.key, r.key) || blocked(row, r.key)}
											onchange={(e) => set(row, r.key, e.currentTarget.checked)}
										/>
									</td>
								{/each}
							</tr>
						{/each}
					{/each}
				</tbody>
			</table>
		</div>
		<div class="save-row">
			<span class="hse-hint">Highlighted boxes differ from the default. Database rules still decide which records each role can read or change.</span>
			<div class="btns">
				<button type="button" class="hse-btn ghost" onclick={() => (draft = {})} disabled={!customised || saving}><RotateCcw size={15} /> Reset to Default</button>
				<button type="button" class="hse-btn navy" onclick={save} disabled={!changed.length || saving}><Save size={15} /> {saving ? 'Saving…' : 'Save Page Access'}</button>
			</div>
		</div>
	{/if}
</section>

<style>
	.matrix {
		max-height: 560px;
		margin-top: 12px;
		overflow: auto;
		border: 1px solid var(--line);
		border-radius: 11px;
	}

	table {
		width: 100%;
		border-collapse: separate;
		border-spacing: 0;
		font-size: 14px;
	}

	th,
	td {
		padding: 9px 12px;
		border-bottom: 1px solid var(--line-soft);
		color: var(--ink);
		text-align: left;
	}

	thead th {
		position: sticky;
		top: 0;
		z-index: 1;
		background: #073b70;
		color: #ffffff;
		font-size: 13px;
	}

	tbody th {
		font-weight: 600;
	}

	.role {
		width: 108px;
		text-align: center;
	}

	.group th {
		background: var(--surface-alt);
		color: var(--heading);
		font-size: 12px;
		font-weight: 800;
		letter-spacing: 0.04em;
	}

	.edited {
		background: rgba(245, 158, 11, 0.16);
	}

	input[type='checkbox'] {
		width: 18px;
		height: 18px;
		cursor: pointer;
	}

	input[type='checkbox']:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.pick-role {
		display: none;
	}

	.save-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 10px;
		margin-top: 14px;
	}

	.btns {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	@media (max-width: 860px) {
		.pick-role {
			display: flex;
			flex-direction: column;
			gap: 4px;
			margin-top: 12px;
			color: var(--heading);
			font-size: 13px;
			font-weight: 700;
		}

		.role:not(.on) {
			display: none;
		}
	}
</style>