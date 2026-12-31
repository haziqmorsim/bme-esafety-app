<script>
	import { onMount } from 'svelte';
	import { slide } from 'svelte/transition';
	import { goto } from '$app/navigation';
	import Building2 from '@lucide/svelte/icons/building-2';
	import MapPin from '@lucide/svelte/icons/map-pin';
	import Users from '@lucide/svelte/icons/users';
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import Search from '@lucide/svelte/icons/search';
	import Save from '@lucide/svelte/icons/save';
	import { requireUser } from '$lib/auth-guard';
	import RoleAccess from '$lib/components/she/RoleAccess.svelte';
	import { appSettings, saveSettings, validateLocations, LOCATION_NAME_MAX } from '$lib/settings';
	import { sheProfile, SHE_ROLES, DEVELOPER, roleOf, loadSheProfile, displayName } from '$lib/she/context';
	import { toStored } from '$lib/she/stored-values';
	import { hasAdminDepartment } from '$lib/admin';
	import { logAudit, friendlyError } from '$lib/she/data';
	import { toast } from '$lib/stores/toast';
	import { flagInvalid } from '$lib/validation';

	let access = $state('checking');
	let supabase = null;

	onMount(async () => {
		const auth = await requireUser();
		if (!auth) return;
		supabase = auth.supabase;
		const profile = $sheProfile ?? (await loadSheProfile(auth.user));
		if (!profile?.isHod) {
			access = 'denied';
			toast.error('Only SHE Admins and Developers can open Access Control.');
			goto('/', { replaceState: true });
			return;
		}
		access = 'granted';
		sites = [...$appSettings.hse_sites];
		areas = [...$appSettings.hse_areas];
		loadUsers();
	});

	let sites = $state([]);
	let areas = $state([]);
	let newSite = $state('');
	let newArea = $state('');
	let savingLocations = $state(false);
	const locationsDirty = $derived(
		JSON.stringify(sites) !== JSON.stringify($appSettings.hse_sites) || JSON.stringify(areas) !== JSON.stringify($appSettings.hse_areas)
	);

	function add(list, value, field) {
		const name = value.trim();
		if (!name) return null;
		if (list.some((x) => x.toLowerCase() === name.toLowerCase())) {
			flagInvalid(field, `"${name}" is already in the list.`);
			return null;
		}
		return [...list, name];
	}

	async function saveLocations() {
		const problem = validateLocations(sites, 'site') || validateLocations(areas, 'area');
		if (problem) return flagInvalid(validateLocations(sites, 'site') ? '#new-site' : '#new-area', problem);
		savingLocations = true;
		try {
			await saveSettings({ ...$appSettings, hse_sites: sites, hse_areas: areas }, ['hse_sites', 'hse_areas']);
			logAudit('Updated sites and areas', 'settings', `${sites.length} sites, ${areas.length} areas`);
			toast.success('Sites and areas saved.');
		} catch (error) {
			toast.error(friendlyError(error));
		} finally {
			savingLocations = false;
		}
	}

	let users = $state([]);
	let usersError = $state('');
	let loadingUsers = $state(true);
	let query = $state('');
	let open = $state(null);
	let saving = $state(null);

	const USER_COLUMNS = 'id, email, full_name, nickname, department, position, hse_role, hse_sites, hse_areas';
	let developerReady = true;

	async function loadUsers() {
		loadingUsers = true;
		const fetchUsers = (columns) => supabase.from('profiles').select(columns).order('full_name', { ascending: true });
		let { data, error } = await fetchUsers(`${USER_COLUMNS}, is_developer`);
		if (error && /is_developer/.test(error.message ?? '')) {
			developerReady = false;
			({ data, error } = await fetchUsers(USER_COLUMNS));
		}
		usersError = error ? friendlyError(error) : '';
		users = (data ?? []).map((u) => ({
			...u,
			name: displayName(u, u.email ?? 'User'),
			adminDept: hasAdminDepartment(u.department),
			draft: { role: roleOf(u), sites: [...(u.hse_sites ?? [])], areas: [...(u.hse_areas ?? [])] }
		}));
		loadingUsers = false;
	}

	const shown = $derived(
		users.filter((u) => !query || `${u.name} ${u.email} ${(u.department ?? []).join(' ')} ${u.draft.role}`.toLowerCase().includes(query.toLowerCase()))
	);

	const dirty = (u) =>
		u.draft.role !== roleOf(u) ||
		JSON.stringify(u.draft.sites) !== JSON.stringify(u.hse_sites ?? []) ||
		JSON.stringify(u.draft.areas) !== JSON.stringify(u.hse_areas ?? []);

	function toggle(list, value) {
		return list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
	}

	async function saveUser(u) {
		saving = u.id;
		try {
			const developer = u.draft.role === DEVELOPER;
			if (developer && !developerReady) {
				throw new Error('The Developer role is not set up yet. Run she_v4_migration.sql in the Supabase SQL Editor.');
			}
			const patch = { hse_role: toStored(developer ? 'SHE Admin' : u.draft.role), hse_sites: u.draft.sites, hse_areas: u.draft.areas };
			if (developerReady) patch.is_developer = developer;
			const { data, error } = await supabase.from('profiles').update(patch).eq('id', u.id).select('id');
			if (error) throw error;
			if (!data?.length) throw new Error('The user was not updated. You may not have permission.');
			Object.assign(u, { hse_role: patch.hse_role, is_developer: developer, hse_sites: [...patch.hse_sites], hse_areas: [...patch.hse_areas] });
			users = [...users];
			logAudit('Changed SHE access', u.email ?? u.id, `${u.draft.role}; sites: ${patch.hse_sites.join(', ') || 'all'}`);
			toast.success(`Access saved for ${u.name}.`);
			if (u.id === $sheProfile?.id) loadSheProfile({ id: u.id, email: u.email });
		} catch (error) {
			toast.error(friendlyError(error));
		} finally {
			saving = null;
		}
	}
</script>

{#if access === 'granted'}
	<div class="hse-page">
		<div class="hse-head">
			<div>
				<p class="hse-sub">Sites, areas and each user's SHE role. Roles are enforced by the database on every change.</p>
			</div>
		</div>

		<section class="hse-card accent">
			<h2 class="hse-card-title"><Building2 size={18} /> Sites and Areas</h2>
			<div class="hse-grid-2">
				<div>
					<p class="label"><Building2 size={15} /> Sites ({sites.length})</p>
					<div class="chips">
						{#each sites as s (s)}
							<span class="chip">{s}<button type="button" aria-label="Remove {s}" onclick={() => (sites = sites.filter((x) => x !== s))}><X size={13} /></button></span>
						{/each}
					</div>
					<form class="add" onsubmit={(e) => { e.preventDefault(); const next = add(sites, newSite, '#new-site'); if (next) { sites = next; newSite = ''; } }}>
						<input id="new-site" class="hse-input" placeholder="New site name" maxlength={LOCATION_NAME_MAX} bind:value={newSite} />
						<button class="hse-btn ghost" disabled={!newSite.trim()}><Plus size={15} /> Add Site</button>
					</form>
				</div>
				<div>
					<p class="label"><MapPin size={15} /> Areas ({areas.length})</p>
					<div class="chips">
						{#each areas as a (a)}
							<span class="chip">{a}<button type="button" aria-label="Remove {a}" onclick={() => (areas = areas.filter((x) => x !== a))}><X size={13} /></button></span>
						{/each}
					</div>
					<form class="add" onsubmit={(e) => { e.preventDefault(); const next = add(areas, newArea, '#new-area'); if (next) { areas = next; newArea = ''; } }}>
						<input id="new-area" class="hse-input" placeholder="New area name" maxlength={LOCATION_NAME_MAX} bind:value={newArea} />
						<button class="hse-btn ghost" disabled={!newArea.trim()}><Plus size={15} /> Add Area</button>
					</form>
				</div>
			</div>
			<div class="save-row">
				<span class="hse-hint">Removing a site or area does not change existing records; they keep their site name.</span>
				<button type="button" class="hse-btn" onclick={saveLocations} disabled={!locationsDirty || savingLocations}><Save size={15} /> {savingLocations ? 'Saving…' : 'Save Sites & Areas'}</button>
			</div>
		</section>

		<RoleAccess />

		<section class="hse-card">
			<div class="users-head">
				<h2 class="hse-card-title"><Users size={18} /> User Access Assignments</h2>
				<label class="search"><Search size={16} /><input class="hse-input" placeholder="Search users" bind:value={query} /></label>
			</div>
			<p class="hse-hint roles">
				<b>Viewer</b> read-only · <b>Submitter</b> submits records · <b>Site Admin</b> changes and deletes records of their sites ·
				<b>SHE Admin</b> everything, plus View As to see the app as another role · <b>Developer</b> same access as SHE Admin. Users in the Admin department are always SHE Admins. No sites selected = all sites.
			</p>
			{#if usersError}<p class="hse-notice danger">{usersError}</p>{/if}

			<div class="users">
				{#if loadingUsers}
					{#each [0, 1, 2] as i (i)}<span class="hse-skeleton" style="display:block;height:56px"></span>{/each}
				{:else}
					{#each shown as u (u.id)}
						<article class="user" class:changed={dirty(u)}>
							<div class="who">
								<b>{u.name}</b>
								<small>{u.email ?? ''}</small>
								<small>{u.position ? `${u.position}` : ''}</small>
							</div>
							<label class="role">
								<span>SHE Role</span>
								<select class="hse-input" bind:value={u.draft.role}>
									{#each SHE_ROLES as r (r)}<option value={r}>{r}</option>{/each}
								</select>
							</label>
							<div class="scope">
								<span class="hse-tag info">{u.draft.sites.length ? u.draft.sites.join(', ') : 'All sites'}</span>
								<span class="hse-tag">{u.draft.areas.length ? u.draft.areas.join(', ') : 'All areas'}</span>
							</div>
							<div class="btns">
								<button type="button" class="hse-btn ghost sm" onclick={() => (open = open === u.id ? null : u.id)}>{open === u.id ? 'Done' : 'Sites & Areas'}</button>
								<button type="button" class="hse-btn sm" onclick={() => saveUser(u)} disabled={!dirty(u) || saving === u.id}>{saving === u.id ? 'Saving…' : 'Save'}</button>
							</div>
							{#if open === u.id}
								<div class="pick" transition:slide={{ duration: 220 }}>
									<fieldset>
										<legend>Allowed Sites</legend>
										{#each $appSettings.hse_sites as s (s)}
											<label><input type="checkbox" checked={u.draft.sites.includes(s)} onchange={() => (u.draft.sites = toggle(u.draft.sites, s))} /> {s}</label>
										{/each}
									</fieldset>
									<fieldset>
										<legend>Allowed Areas</legend>
										{#each $appSettings.hse_areas as a (a)}
											<label><input type="checkbox" checked={u.draft.areas.includes(a)} onchange={() => (u.draft.areas = toggle(u.draft.areas, a))} /> {a}</label>
										{/each}
									</fieldset>
								</div>
							{/if}
						</article>
					{:else}
						<p class="hse-empty">No users found.</p>
					{/each}
				{/if}
			</div>
		</section>
	</div>
{:else if access === 'checking'}
	<p class="hse-hint">Checking access…</p>
{/if}

<style>
	.label {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 0 0 8px;
		color: var(--heading);
		font-size: 13px;
		font-weight: 800;
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		min-height: 34px;
	}

	.chip {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 4px 4px 4px 11px;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: var(--surface-tint);
		font-size: 13px;
		font-weight: 600;
		animation: hse-pop 0.25s var(--ease);
	}

	.chip button {
		width: 22px;
		height: 22px;
		padding: 0;
		border-radius: 50%;
		background: transparent;
		color: var(--muted);
	}

	.chip button:hover:not(:disabled) {
		background: var(--bm-red);
		color: #ffffff;
	}

	.add {
		display: flex;
		gap: 8px;
		margin-top: 10px;
	}

	.add input {
		flex: 1;
	}

	.save-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 10px;
		margin-top: 16px;
		padding-top: 14px;
		border-top: 1px solid var(--line-soft);
	}

	.users-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 10px;
	}

	.users-head h2 {
		margin: 0;
	}

	.search {
		position: relative;
		display: flex;
		align-items: center;
	}

	.search :global(svg) {
		position: absolute;
		left: 10px;
		color: var(--muted);
	}

	.search input {
		width: 240px;
		padding-left: 32px;
	}

	.roles {
		margin: 10px 0 14px;
	}

	.users {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.user {
		display: grid;
		grid-template-columns: minmax(0, 2fr) minmax(150px, 1fr) minmax(0, 2fr) auto;
		align-items: center;
		gap: 10px 14px;
		padding: 12px 14px;
		border: 1px solid var(--line-soft);
		border-left: 3px solid transparent;
		border-radius: 11px;
		background: var(--surface-alt);
		transition: border-color 0.2s ease;
	}

	.user.changed {
		border-left-color: var(--bm-amber);
	}

	.who {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.who b {
		color: var(--heading);
	}

	.who small {
		overflow: hidden;
		color: var(--muted);
		font-size: 12px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.role {
		display: flex;
		flex-direction: column;
		gap: 3px;
		color: var(--muted);
		font-size: 12px;
		font-weight: 700;
	}

	.scope {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		min-width: 0;
	}

	.scope .hse-tag {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.btns {
		display: flex;
		gap: 6px;
	}

	.pick {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 12px;
	}

	fieldset {
		margin: 0;
		padding: 10px 12px;
		border: 1px solid var(--line);
		border-radius: 10px;
	}

	legend {
		padding: 0 4px;
		color: var(--heading);
		font-size: 12px;
		font-weight: 800;
	}

	fieldset label {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 4px 0;
		font-size: 14px;
	}

	@media (max-width: 900px) {
		.user {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		}

		.pick {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	@media (max-width: 640px) {
		.user {
			grid-template-columns: minmax(0, 1fr);
		}

		.search,
		.search input {
			width: 100%;
		}
	}
</style>