<script>
	import './layout.css';
	import './hse.css';
	import { page, navigating } from '$app/stores';
	import Header from '$lib/components/Header.svelte';
	import Footer from '$lib/components/Footer.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import Toast from '$lib/components/Toast.svelte';
	import Sidebar from '$lib/components/hse/Sidebar.svelte';
	import PageBanner from '$lib/components/hse/PageBanner.svelte';
	import CertValidityCard from '$lib/components/hse/CertValidityCard.svelte';
	import DeadlineBanner from '$lib/components/hse/DeadlineBanner.svelte';
	import PolicyModal from '$lib/components/hse/PolicyModal.svelte';
	import BackToTop from '$lib/components/hse/BackToTop.svelte';
	import AssistantPanel from '$lib/components/hse/AssistantPanel.svelte';
	import { spinner } from '$lib/stores/spinner.js';
	import { toast } from '$lib/stores/toast';
	import { onMount, onDestroy } from 'svelte';
	import { get } from 'svelte/store';
	import { initAuthStore, destroyAuthStore, authUser } from '$lib/auth-store';
	import { checkSession } from '$lib/auth-guard';
	import { getSupabase } from '$lib/supabase';
	import { afterNavigate, goto, onNavigate } from '$app/navigation';
	import { appSettings, loadSettings, settingsLoaded } from '$lib/settings';
	import { loadHseProfile, clearHseProfile, hseProfile, reconcileSelection } from '$lib/hse/context';
	import { clearRecords } from '$lib/hse/data';
	import { findNav, canOpen } from '$lib/hse/nav';
	import { loadProjects } from '$lib/hse/projects';
	import { startDomTranslation } from '$lib/i18n';
	import Info from '@lucide/svelte/icons/info';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import X from '@lucide/svelte/icons/x';

	/** @type {{ children: any }} */
	const { children } = $props();

	const SETTINGS_REFRESH_MS = 5 * 60 * 1000;
	const INACTIVITY_CHECK_MS = 60 * 1000;
	const NAVIGATION_SESSION_CHECK_MS = 8000;
	const FORCED_RELOAD_KEY = 'bme:forced-reload-at';

	/** @type {null | (() => void)} */
	let navUnsub = null;
	/** @type {ReturnType<typeof setInterval> | null} */
	let inactivityInterval = null;
	let lastActivity = Date.now();
	let lastSettingsLoad = 0;
	let signingOut = false;
	let menuOpen = $state(false);
	let loadingBar = $state(false);
	/** @type {ReturnType<typeof setTimeout> | null} */
	let barTimer = null;

	const inactivityMinutes = $derived($appSettings.session_timeout_minutes);
	const inactivityMs = $derived(inactivityMinutes * 60 * 1000);

	const announcement = $derived($appSettings.announcement);
	let dismissedAnnouncement = $state('');
	const announcementKey = $derived(`${announcement.level}|${announcement.message.trim()}`);

	const AUTH_PATHS = [
		'/signin',
		'/signup',
		'/auth/forgotpw',
		'/auth/forgotpw/confirm',
		'/auth/resetpw',
		'/auth/changepw',
		'/confirmation'
	];
	const CHANGE_PW_PATH = '/auth/changepw';

	const path = $derived($page.url.pathname);
	const isAuthPage = $derived(AUTH_PATHS.includes(path));
	const mustChangePassword = $derived(Boolean($authUser?.app_metadata?.must_change_password));
	const signedIn = $derived(Boolean($authUser) && !isAuthPage);

	const nav = $derived(findNav(path));

	let pageEl = $state();
	afterNavigate(({ from, to }) => {
		if (!pageEl || !from || from.url.pathname === to?.url.pathname) return;
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		pageEl.animate(
			[
				{ opacity: 0, transform: 'translateY(10px)' },
				{ opacity: 1, transform: 'none' }
			],
			{ duration: 380, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' }
		);
	});
	const APP_TITLE = 'Integrated HSE Management System';
	const pageName = $derived.by(() => {
		if (path === '/') return 'Dashboard';
		if (nav?.label) return nav.label;
		const supplied = $page.data.title;
		return typeof supplied === 'string' && supplied.trim() ? supplied.split(' | ')[0].trim() : null;
	});
	const pageTitle = $derived(pageName ? `${pageName} | ${APP_TITLE}` : null);

	// Navy page banner (prototype): hero on the Dashboard and Project Management, plain elsewhere.
	const LEGACY = ['/osh', '/project/', '/admin/project-information', '/admin/user-access', '/admin/departments'];
	const showBanner = $derived(Boolean(nav) && !LEGACY.some((p) => path.startsWith(p)));
	const banner = $derived.by(() => {
		if (path === '/') {
			return {
				hero: true,
				title: 'Engineering safety. Empowering sustainability.',
				subtitle: 'Connecting our people, projects and performance in one integrated workspace.',
				picker: false
			};
		}
		if (path === '/projects') {
			return {
				hero: true,
				title: 'Project Command Centre',
				subtitle: 'Connecting our people, projects and performance in one integrated workspace.',
				picker: false
			};
		}
		const picker =
			path.startsWith('/hse/') ||
			(path.startsWith('/travel/') && path !== '/travel/history') ||
			path === '/tools/hazards' ||
			path === '/tools/export' ||
			path === '/submission-history';
		return { hero: false, title: nav?.label ?? '', subtitle: '', picker };
	});
	const showCert = $derived(path === '/' || path === '/hse/tbm');
	const deadlineKey = $derived(nav?.deadline ?? null);

	const showAnnouncement = $derived(
		signedIn &&
			announcement.enabled &&
			announcement.message.trim() !== '' &&
			dismissedAnnouncement !== announcementKey
	);

	function refreshSettings() {
		lastSettingsLoad = Date.now();
		loadSettings().then(() => reconcileSelection());
	}

	$effect(() => {
		if ($authUser && !isAuthPage && !mustChangePassword) refreshSettings();
	});

	let profileFor = null;
	$effect(() => {
		const user = $authUser;
		if (!user) {
			if (profileFor) {
				clearHseProfile();
				clearRecords();
			}
			profileFor = null;
			return;
		}
		if (profileFor === user.id) return;
		profileFor = user.id;
		loadHseProfile(user).then(() => loadProjects({ force: true }));
	});

	$effect(() => {
		const profile = $hseProfile;
		if (!profile || isAuthPage || mustChangePassword) return;
		if (!canOpen(path, profile)) goto(profile.isPortal ? '/hse/ptw' : '/', { replaceState: true });
	});

	$effect(() => {
		if (mustChangePassword && path !== CHANGE_PW_PATH) {
			goto(CHANGE_PW_PATH, { replaceState: true });
		}
	});

	$effect(() => {
		path;
		menuOpen = false;
	});

	function recentlyForcedReload() {
		try {
			const at = Number(sessionStorage.getItem(FORCED_RELOAD_KEY) || 0);
			return Date.now() - at < 30_000;
		} catch {
			return false;
		}
	}

	onNavigate(async (navigation) => {
		const target = navigation.to?.url;
		if (!target || navigation.willUnload || target.origin !== location.origin) return;
		if (AUTH_PATHS.includes(target.pathname) || !get(authUser)) return;

		const { ok } = await checkSession(NAVIGATION_SESSION_CHECK_MS);
		if (ok || recentlyForcedReload()) return;

		try {
			sessionStorage.setItem(FORCED_RELOAD_KEY, String(Date.now()));
		} catch {
			// ignore
		}
		location.href = target.href;
		await new Promise(() => {});
	});

	async function handleSessionTimeout() {
		const onChangePw = path === CHANGE_PW_PATH;
		if ((isAuthPage && !onChangePw) || signingOut || !get(authUser)) return;
		signingOut = true;

		try {
			const supabase = getSupabase();
			if (supabase) {
				await Promise.race([
					supabase.auth.signOut(),
					new Promise((resolve) => setTimeout(resolve, 5000))
				]);
			}
		} catch {
			// Sign-out failures still end with the sign-in page.
		} finally {
			signingOut = false;
		}

		toast.info(`You were signed out after ${inactivityMinutes} minutes of inactivity.`);
		await goto('/signin');
	}

	function markActivity() {
		lastActivity = Date.now();
	}

	function checkInactivity() {
		if (Date.now() - lastActivity >= inactivityMs) {
			handleSessionTimeout();
		}
	}

	function onVisibilityChange() {
		if (document.visibilityState !== 'visible') return;
		checkInactivity();
		if (get(authUser) && Date.now() - lastSettingsLoad > SETTINGS_REFRESH_MS) refreshSettings();
	}

	function onKey(event) {
		if (event.key === 'Escape' && menuOpen) menuOpen = false;
	}

	const ACTIVITY_EVENTS = ['mousedown', 'mousemove', 'keydown', 'scroll', 'touchstart', 'click'];

	onMount(() => {
		initAuthStore();
		const stopTranslation = startDomTranslation();

		navUnsub = navigating.subscribe((nav) => {
			if (barTimer) clearTimeout(barTimer);
			if (nav) barTimer = setTimeout(() => (loadingBar = true), 120);
			else loadingBar = false;
		});

		for (const name of ACTIVITY_EVENTS) {
			window.addEventListener(name, markActivity, { capture: true, passive: true });
		}
		document.addEventListener('visibilitychange', onVisibilityChange);

		markActivity();
		inactivityInterval = setInterval(checkInactivity, INACTIVITY_CHECK_MS);

		return () => {
			for (const name of ACTIVITY_EVENTS) {
				window.removeEventListener(name, markActivity, { capture: true });
			}
			document.removeEventListener('visibilitychange', onVisibilityChange);
			stopTranslation();
		};
	});

	onDestroy(() => {
		if (navUnsub) navUnsub();
		if (barTimer) clearTimeout(barTimer);
		if (inactivityInterval) clearInterval(inactivityInterval);
		destroyAuthStore();
	});
</script>

<svelte:head>
	{#if pageTitle}<title>{pageTitle}</title>{/if}
	<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
</svelte:head>

<svelte:window onkeydown={onKey} />

<Spinner active={$spinner} />

{#if loadingBar}
	<div class="load-bar" aria-hidden="true"></div>
{/if}

{#if isAuthPage}
	<main class="auth-main">
		{@render children()}
	</main>
{:else}
	<div class="shell" class:menu-open={menuOpen}>
		<Header {menuOpen} onmenu={() => (menuOpen = !menuOpen)} />
		{#if signedIn}
			<Sidebar open={menuOpen} onclose={() => (menuOpen = false)} />
		{/if}

		<div class="content" class:no-sidebar={!signedIn}>
			{#if showAnnouncement}
				<div
					class="announcement"
					class:warning={announcement.level === 'warning'}
					role={announcement.level === 'warning' ? 'alert' : 'status'}
				>
					{#if announcement.level === 'warning'}
						<TriangleAlert size={18} />
					{:else}
						<Info size={18} />
					{/if}
					<p>{announcement.message.trim()}</p>
					<button
						type="button"
						class="announcement-close"
						aria-label="Dismiss announcement"
						onclick={() => (dismissedAnnouncement = announcementKey)}
					>
						<X size={16} />
					</button>
				</div>
			{/if}

			<main class="app-main">
				{#if signedIn && showBanner}
					<PageBanner {...banner} />
				{/if}
				{#if signedIn && showCert && $hseProfile && !$hseProfile.isPortal}
					<CertValidityCard />
				{/if}
				{#if signedIn && deadlineKey && !$hseProfile?.isPortal}
					<DeadlineBanner {deadlineKey} label={nav.label} />
				{/if}
				<div class="page-enter" bind:this={pageEl}>
					{@render children()}
				</div>
			</main>

			<Footer />
		</div>
	</div>

	{#if signedIn && $hseProfile}
		{#if $settingsLoaded && $appSettings.policy_acknowledgement.enabled}
			<PolicyModal />
		{/if}
		{#if $appSettings.hse_assistant.enabled}
			<AssistantPanel />
		{/if}
		<BackToTop />
	{/if}
{/if}

<Toast />

<style>
	.load-bar {
		position: fixed;
		top: 0;
		left: 0;
		z-index: 9500;
		height: 3px;
		width: 100%;
		background: linear-gradient(90deg, var(--bm-cyan), #ffffff, var(--bm-cyan));
		background-size: 200% 100%;
		animation: bar 1s linear infinite;
		box-shadow: 0 0 10px rgba(32, 184, 213, 0.7);
	}

	@keyframes bar {
		from {
			background-position: 200% 0;
		}
		to {
			background-position: 0 0;
		}
	}

	.auth-main {
		min-height: 100vh;
		min-height: 100dvh;
	}

	.shell {
		min-height: 100vh;
		min-height: 100dvh;
	}

	.content {
		display: flex;
		flex-direction: column;
		min-height: 100vh;
		min-height: 100dvh;
		margin-left: var(--sidebar-w);
		padding-top: calc(var(--header-h) + 3px + env(safe-area-inset-top, 0px));
		box-sizing: border-box;
		min-width: 0;
	}

	.content.no-sidebar {
		margin-left: 0;
	}

	.announcement {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		margin: 16px 22px 0;
		padding: 11px 14px;
		border: 1px solid var(--bm-blue);
		border-radius: 12px;
		background: var(--brand-tint);
		color: var(--ink);
		font-size: 14px;
		animation: hse-rise 0.35s var(--ease) both;
	}

	.announcement.warning {
		border-color: var(--bm-amber);
		background: var(--warn-bg);
	}

	.announcement :global(svg) {
		flex-shrink: 0;
		margin-top: 2px;
	}

	.announcement p {
		flex: 1;
		min-width: 0;
		margin: 0;
		line-height: 1.45;
		overflow-wrap: anywhere;
		white-space: pre-line;
	}

	.announcement-close {
		flex-shrink: 0;
		padding: 4px;
		border-color: transparent;
		background-color: transparent;
		color: var(--ink);
	}

	.announcement-close:hover:not(:disabled) {
		background-color: var(--hover-tint);
	}

	.app-main {
		display: flex;
		flex-direction: column;
		gap: 16px;
		flex: 1;
		width: 100%;
		max-width: 1400px;
		min-width: 0;
		padding: 22px 22px 32px;
		box-sizing: border-box;
	}

	.page-enter {
		min-width: 0;
		animation: page-in 0.38s var(--ease) backwards;
	}

	@keyframes page-in {
		from {
			opacity: 0;
			transform: translateY(10px);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}

	@media (max-width: 1023px) {
		.content {
			margin-left: 0;
		}
	}

	@media (max-width: 767px) {
		.app-main {
			gap: 12px;
			padding: 14px 12px 96px;
		}

		.announcement {
			margin: 12px 12px 0;
		}
	}

	@media print {
		.content {
			margin: 0;
			padding: 0;
		}

		.app-main {
			padding: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.page-enter,
		.load-bar {
			animation: none;
		}
	}
</style>