<script>
	import { goto } from '$app/navigation';
	import Menu from '@lucide/svelte/icons/menu';
	import X from '@lucide/svelte/icons/x';
	import LogOut from '@lucide/svelte/icons/log-out';
	import ThemeToggle from '$lib/components/ThemeToggle.svelte';
	import NotificationBell from '$lib/components/NotificationBell.svelte';
	import { getSupabase } from '$lib/supabase';
	import { sheProfile, clearSheProfile, setViewAs, VIEW_AS_ROLES } from '$lib/she/context';
	import { clearRecords } from '$lib/she/data';
	import { toast } from '$lib/stores/toast';
	import { language } from '$lib/i18n';

	/** @type {{ menuOpen?: boolean, onmenu?: () => void }} */
	let { menuOpen = false, onmenu } = $props();

	let signingOut = $state(false);
	let menuShown = $state(false);
	let bellShown = $state(false);
	/** @type {HTMLElement | undefined} */
	let userBox = $state();

	function onDocClick(event) {
		if (menuShown && userBox && !userBox.contains(event.target)) menuShown = false;
	}

	function onDocKey(event) {
		if (event.key === 'Escape') menuShown = false;
	}

	const initials = $derived.by(() => {
		const p = $sheProfile;
		if (!p) return '';
		const words = (p.fullName || '').trim().split(/\s+/).filter(Boolean);
		if (words.length > 1) return (words[0][0] + words[words.length - 1][0]).toUpperCase();
		return (p.name || 'U').trim()[0]?.toUpperCase() ?? 'U';
	});

	async function signOut() {
		if (signingOut) return;
		signingOut = true;
		try {
			const supabase = getSupabase();
			if (supabase) await supabase.auth.signOut();
			clearSheProfile();
			clearRecords();
			toast.success('You have signed out.');
			await goto('/signin');
		} catch (error) {
			toast.error(error?.message ?? 'Could not sign out. Please try again.');
		} finally {
			signingOut = false;
		}
	}
</script>

<svelte:document onclick={onDocClick} onkeydown={onDocKey} />

<header class="topbar">
	<button
		type="button"
		class="menu-btn"
		onclick={() => onmenu?.()}
		aria-label={menuOpen ? 'Close menu' : 'Open menu'}
		aria-expanded={menuOpen}
		aria-controls="hse-sidebar"
	>
		{#if menuOpen}<X size={22} />{:else}<Menu size={22} />{/if}
	</button>

	<a href="/" class="brand" aria-label="Boilermech SHE dashboard">
		<span class="logo-tile"><img src="/images/bme-logo.png" alt="Boilermech" /></span>
		<span class="brand-text">
			<span class="brand-name">BME e-Safety App</span>
			<span class="brand-sub">Integrated SHE Management System</span>
		</span>
	</a>

	<div class="right">
		{#if $sheProfile?.canViewAs}
			<label class="view-as" class:active={$sheProfile.viewAs}>
				<span>View As</span>
				<select value={$sheProfile.viewAs} onchange={(e) => setViewAs(e.currentTarget.value)} aria-label="View As">
					<option value="">{$sheProfile.ownRole}</option>
					{#each VIEW_AS_ROLES.filter((r) => r !== $sheProfile.ownRole) as role (role)}<option value={role}>{role}</option>{/each}
				</select>
			</label>
		{/if}

		<div class="lang" role="group" aria-label="Language / Bahasa" data-no-translate>
			<button type="button" class:on={$language === 'en'} aria-pressed={$language === 'en'} onclick={() => language.set('en')}>EN</button>
			<button type="button" class:on={$language === 'ms'} aria-pressed={$language === 'ms'} onclick={() => language.set('ms')}>MY</button>
		</div>

		<span class="theme-slot"><ThemeToggle /></span>

		{#if $sheProfile}
			<NotificationBell bind:open={bellShown} />

			<div class="user" bind:this={userBox}>
				<button
					type="button"
					class="avatar"
					onclick={() => (menuShown = !menuShown)}
					aria-label="Account"
					aria-haspopup="true"
					aria-expanded={menuShown}
					aria-controls="user-pop"
					data-no-translate
				>
					{initials}
				</button>
				{#if menuShown}
					<div id="user-pop" class="user-pop" role="dialog" aria-label="Account">
						<span class="user-name" data-no-translate>{$sheProfile.name}</span>
						<span class="user-emp"><span>Employee No.</span><span data-no-translate>: {$sheProfile.employeeNo || '-'}</span></span>
						<span class="user-role">{$sheProfile.userType || $sheProfile.role}</span>
						<div class="pop-actions">
							<div class="pop-lang">
								<div class="lang" role="group" aria-label="Language / Bahasa" data-no-translate>
									<button type="button" class:on={$language === 'en'} aria-pressed={$language === 'en'} onclick={() => language.set('en')}>EN</button>
									<button type="button" class:on={$language === 'ms'} aria-pressed={$language === 'ms'} onclick={() => language.set('ms')}>MY</button>
								</div>
								<small>Language</small>
							</div>
							<span class="pop-theme"><ThemeToggle /> <small>Theme</small></span>
							<button type="button" class="pop-signout" onclick={signOut} disabled={signingOut}>
								<LogOut size={16} /> {signingOut ? 'Signing Out…' : 'Sign Out'}
							</button>
						</div>
					</div>
				{/if}
			</div>
		{/if}

		<button type="button" class="signout" onclick={signOut} disabled={signingOut} aria-label="Sign out">
			<LogOut size={18} />
			<span>{signingOut ? 'Signing Out…' : 'Sign Out'}</span>
		</button>
	</div>
</header>

<style>
	.topbar {
		position: fixed;
		inset: 0 0 auto 0;
		z-index: 60;
		display: flex;
		align-items: center;
		gap: 12px;
		height: var(--header-h);
		padding: 0 18px;
		padding-top: env(safe-area-inset-top, 0px);
		box-sizing: content-box;
		--hd-ink: #073b70;
		--hd-sub: #5d7186;
		--hd-line: rgba(7, 59, 112, 0.16);
		--hd-chip: #f2f7fb;
		--hd-chip-hover: #e3eef7;
		--hd-role: #0876bd;
		background: #ffffff;
		border-bottom: 3px solid var(--bm-cyan);
		box-shadow: 0 7px 24px rgba(3, 37, 70, 0.08);
		color: var(--hd-ink);
	}

	:global(:root[data-theme='dark']) .topbar {
		--hd-ink: #ffffff;
		--hd-sub: rgba(255, 255, 255, 0.78);
		--hd-line: rgba(255, 255, 255, 0.22);
		--hd-chip: rgba(255, 255, 255, 0.08);
		--hd-chip-hover: rgba(255, 255, 255, 0.16);
		--hd-role: #9fe3f1;
		background: linear-gradient(105deg, var(--chrome-from) 0%, var(--chrome-mid) 56%, var(--chrome-to) 100%);
		box-shadow: 0 7px 24px rgba(3, 37, 70, 0.17);
	}

	.lang {
		display: inline-flex;
		padding: 3px;
		border: 1px solid var(--hd-line);
		border-radius: 10px;
		background: var(--hd-chip);
	}

	.lang button {
		min-width: 38px;
		min-height: 30px;
		padding: 0 8px;
		border: 0;
		border-radius: 7px;
		background: transparent;
		color: var(--hd-ink);
		font-size: 12px;
		font-weight: 800;
		letter-spacing: 0.04em;
	}

	.lang button:hover:not(:disabled) {
		background: var(--hd-chip-hover);
	}

	.lang button.on,
	.lang button.on:hover:not(:disabled) {
		background: var(--bm-navy, #073b70);
		color: #ffffff;
	}

	:global(:root[data-theme='dark']) .lang button.on,
	:global(:root[data-theme='dark']) .lang button.on:hover:not(:disabled) {
		background: var(--bm-cyan);
		color: #052e56;
	}

	.view-as {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		color: var(--hd-sub);
		font-size: 12px;
		font-weight: 700;
		white-space: nowrap;
	}

	.view-as select {
		min-width: 0;
		min-height: 38px;
		padding: 0 28px 0 10px;
		border: 1px solid var(--hd-line);
		border-radius: 10px;
		background-color: var(--hd-chip);
		color: var(--hd-ink);
		font-size: 13px;
		font-weight: 700;
		text-overflow: ellipsis;
	}

	.view-as option {
		background: #ffffff;
		color: #073b70;
	}

	.view-as.active select {
		border-color: var(--bm-amber, #d58a19);
		box-shadow: 0 0 0 2px rgba(213, 138, 25, 0.3);
	}

	.menu-btn {
		display: none;
		width: 44px;
		height: 44px;
		padding: 0;
		border: 1px solid var(--hd-line);
		border-radius: 12px;
		background: var(--hd-chip);
		color: var(--hd-ink);
	}

	.menu-btn:hover:not(:disabled) {
		background: var(--hd-chip-hover);
	}

	.brand {
		display: flex;
		align-items: center;
		gap: 12px;
		min-width: 0;
		color: var(--hd-ink);
		text-decoration: none;
	}

	.brand:hover {
		color: var(--hd-ink);
		text-decoration: none;
	}

	.logo-tile {
		display: grid;
		place-items: center;
		flex-shrink: 0;
		width: 94px;
		height: 94px;
		overflow: hidden;
		border-radius: 12px;
		background: #ffffff;
		box-shadow:
			0 4px 14px rgba(0, 0, 0, 0.22),
			inset 0 0 0 1px rgba(7, 59, 112, 0.08);
		transition: transform 0.25s var(--ease);
	}

	.brand:hover .logo-tile {
		transform: rotate(-4deg) scale(1.04);
	}

	.logo-tile img {
		width: 80px;
		max-width: none;
	}

	.brand-text {
		display: flex;
		flex-direction: column;
		min-width: 0;
		line-height: 1.1;
	}

	.brand-name {
		overflow: hidden;
		font-size: 16px;
		font-weight: 800;
		letter-spacing: 0.04em;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.brand-sub {
		overflow: hidden;
		margin-top: 3px;
		color: var(--hd-sub);
		font-size: 11.5px;
		font-weight: 500;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.right {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-left: auto;
	}

	.user {
		position: relative;
	}

	.avatar {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: linear-gradient(135deg, var(--bm-cyan), #0876bd);
		color: #ffffff;
		font-size: 14px;
		font-weight: 800;
		box-shadow: 0 0 0 2px var(--hd-line);
		cursor: pointer;
	}

	.avatar:hover:not(:disabled),
	.avatar[aria-expanded='true'] {
		box-shadow: 0 0 0 3px var(--bm-cyan);
	}

	.user-pop {
		position: absolute;
		top: calc(100% + 12px);
		right: 0;
		z-index: 70;
		display: flex;
		flex-direction: column;
		gap: 3px;
		min-width: 190px;
		max-width: min(280px, calc(100vw - 24px));
		padding: 12px 16px;
		border: 1px solid var(--hd-line);
		border-radius: 12px;
		background: #ffffff;
		color: var(--hd-ink);
		box-shadow: 0 16px 36px rgba(5, 32, 58, 0.24);
		animation: user-pop-in 0.14s var(--ease) both;
	}

	:global(:root[data-theme='dark']) .user-pop {
		background: #14283d;
		border-color: rgba(255, 255, 255, 0.18);
	}

	@keyframes user-pop-in {
		from {
			opacity: 0;
			transform: translateY(-4px);
		}
	}

	.user-name {
		overflow: hidden;
		font-size: 14px;
		font-weight: 800;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.user-emp {
		color: var(--hd-sub);
		font-size: 12px;
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.user-role {
		color: var(--hd-role);
		font-size: 12px;
		font-weight: 600;
	}

	.signout {
		min-height: 38px;
		padding: 0 14px;
		border: 1px solid var(--hd-line);
		border-radius: 10px;
		background: var(--hd-chip);
		color: var(--hd-ink);
		font-weight: 700;
		white-space: nowrap;
	}

	.signout:hover:not(:disabled) {
		border-color: #ffb3b3;
		background: var(--bm-red);
		color: #ffffff;
	}

	.pop-actions {
		display: none;
	}

	@media (max-width: 1023px) {
		.view-as span,
		.signout span {
			display: none;
		}

		.signout {
			padding: 0 11px;
		}

		.menu-btn {
			display: grid;
			place-items: center;
		}
	}

	@media (max-width: 767px) {
		:global(:root:has(.mobile-nav)) .menu-btn {
			display: none;
		}
	}

	@media (max-width: 640px) {
		.topbar {
			gap: 8px;
			padding-left: max(10px, env(safe-area-inset-left));
			padding-right: max(10px, env(safe-area-inset-right));
		}

		.brand {
			flex: 1 1 auto;
			gap: 8px;
			margin-right: 4px;
		}

		.logo-tile {
			width: 58px;
			height: 58px;
			border-radius: 10px;
		}

		.logo-tile img {
			width: 54px;
		}

		.brand-text {
			display: none;
		}

		.right {
			min-width: 0;
		}

		.view-as {
			flex: 0 1 auto;
		}

		.view-as select {
			width: 100%;
			max-width: 118px;
			padding: 0 20px 0 8px;
			font-size: 12px;
		}

		.signout,
		.theme-slot,
		.right > .lang {
			display: none;
		}

		.pop-actions {
			display: flex;
			flex-direction: column;
			gap: 8px;
			margin-top: 10px;
			padding-top: 10px;
			border-top: 1px solid var(--hd-line);
		}

		.pop-lang,
		.pop-theme {
			display: flex;
			align-items: center;
			gap: 8px;
			color: var(--hd-sub);
			font-size: 13px;
		}

		.pop-signout {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			gap: 8px;
			min-height: 44px;
			border: 1px solid var(--hd-line);
			border-radius: 10px;
			background: var(--hd-chip);
			color: var(--bm-red);
			font-weight: 800;
		}

		.user-pop {
			min-width: 230px;
		}

		.lang button {
			min-width: 44px;
			min-height: 38px;
		}
	}

	@media (max-width: 380px) {
		.logo-tile {
			width: 50px;
			height: 50px;
		}

		.logo-tile img {
			width: 46px;
		}
	}

	@media (max-width: 340px) {
		.logo-tile {
			width: 44px;
			height: 44px;
		}

		.logo-tile img {
			width: 40px;
		}
	}

</style>