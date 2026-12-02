<script>
	import { goto } from '$app/navigation';
	import Menu from '@lucide/svelte/icons/menu';
	import X from '@lucide/svelte/icons/x';
	import LogOut from '@lucide/svelte/icons/log-out';
	import ThemeToggle from '$lib/components/ThemeToggle.svelte';
	import { getSupabase } from '$lib/supabase';
	import { hseProfile, clearHseProfile } from '$lib/hse/context';
	import { clearRecords } from '$lib/hse/data';
	import { toast } from '$lib/stores/toast';

	/** @type {{ menuOpen?: boolean, onmenu?: () => void }} */
	let { menuOpen = false, onmenu } = $props();

	let signingOut = $state(false);

	const initials = $derived.by(() => {
		const p = $hseProfile;
		if (!p) return '';
		const a = (p.firstName || '').trim();
		const b = (p.lastName || '').trim();
		if (a && b) return (a[0] + b[0]).toUpperCase();
		return (p.name || 'U').trim()[0]?.toUpperCase() ?? 'U';
	});

	async function signOut() {
		if (signingOut) return;
		signingOut = true;
		try {
			const supabase = getSupabase();
			if (supabase) await supabase.auth.signOut();
			clearHseProfile();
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

	<a href="/" class="brand" aria-label="Boilermech HSE dashboard">
		<span class="logo-tile"><img src="/images/bme-logo.png" alt="Boilermech" /></span>
		<span class="brand-text">
			<span class="brand-name">BME e-Safety App</span>
			<span class="brand-sub">Integrated HSE Management System</span>
		</span>
	</a>

	<div class="right">
		{#if $hseProfile}
			<div class="user" title="{$hseProfile.name} · {$hseProfile.role}">
				<span class="avatar" aria-hidden="true">{initials}</span>
				<span class="user-text">
					<span class="user-name">{$hseProfile.name}</span>
					<span class="user-role">{$hseProfile.role}</span>
				</span>
			</div>
		{/if}

		<ThemeToggle />

		<button type="button" class="signout" onclick={signOut} disabled={signingOut} aria-label="Sign out">
			<LogOut size={18} />
			<span>{signingOut ? 'Signing out…' : 'Sign out'}</span>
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
		background: linear-gradient(105deg, var(--chrome-from) 0%, var(--chrome-mid) 56%, var(--chrome-to) 100%);
		border-bottom: 3px solid var(--bm-cyan);
		box-shadow: 0 7px 24px rgba(3, 37, 70, 0.17);
		color: #ffffff;
	}

	.menu-btn {
		display: none;
		width: 44px;
		height: 44px;
		padding: 0;
		border: 1px solid rgba(255, 255, 255, 0.22);
		border-radius: 12px;
		background: rgba(255, 255, 255, 0.08);
		color: #ffffff;
	}

	.menu-btn:hover:not(:disabled) {
		background: rgba(255, 255, 255, 0.16);
	}

	.brand {
		display: flex;
		align-items: center;
		gap: 12px;
		min-width: 0;
		color: #ffffff;
		text-decoration: none;
	}

	.brand:hover {
		color: #ffffff;
		text-decoration: none;
	}

	.logo-tile {
		display: grid;
		place-items: center;
		flex-shrink: 0;
		width: 52px;
		height: 46px;
		overflow: hidden;
		border-radius: 11px;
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
		width: 50px;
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
		color: rgba(255, 255, 255, 0.78);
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
		display: flex;
		align-items: center;
		gap: 9px;
		padding: 4px 12px 4px 4px;
		border: 1px solid rgba(255, 255, 255, 0.16);
		border-radius: 999px;
		background: rgba(255, 255, 255, 0.07);
	}

	.avatar {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		border-radius: 50%;
		background: linear-gradient(135deg, var(--bm-cyan), #0876bd);
		color: #ffffff;
		font-size: 13px;
		font-weight: 800;
		box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.25);
	}

	.user-text {
		display: flex;
		flex-direction: column;
		line-height: 1.15;
	}

	.user-name {
		max-width: 170px;
		overflow: hidden;
		font-size: 13px;
		font-weight: 700;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.user-role {
		color: #9fe3f1;
		font-size: 11px;
		font-weight: 600;
	}

	.signout {
		min-height: 38px;
		padding: 0 14px;
		border: 1px solid rgba(255, 255, 255, 0.28);
		border-radius: 10px;
		background: rgba(255, 255, 255, 0.08);
		color: #ffffff;
		font-weight: 700;
	}

	.signout:hover:not(:disabled) {
		border-color: #ffb3b3;
		background: var(--bm-red);
	}

	@media (max-width: 1023px) {
		.menu-btn {
			display: grid;
			place-items: center;
		}
	}

	@media (max-width: 860px) {
		.user-text {
			display: none;
		}

		.user {
			padding: 2px;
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
			width: 42px;
			height: 38px;
			border-radius: 9px;
		}

		.logo-tile img {
			width: 41px;
		}

		.brand-name {
			font-size: 13px;
			letter-spacing: 0.02em;
		}

		.brand-sub {
			font-size: 10px;
		}

		.user {
			display: none;
		}

		.signout {
			width: 42px;
			min-height: 42px;
			padding: 0;
		}

		.signout span {
			display: none;
		}
	}

	@media (max-width: 400px) {
		.brand-sub {
			display: none;
		}

		.brand-name {
			font-size: 14px;
		}
	}
</style>