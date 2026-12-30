<script>
    import { page } from "$app/stores";
    import LayoutDashboard from "@lucide/svelte/icons/layout-dashboard";
    import Toolbox from '@lucide/svelte/icons/toolbox';
	import HardHat from '@lucide/svelte/icons/hard-hat';
    import BrushCleaning from '@lucide/svelte/icons/brush-cleaning';
	import FileBadge from '@lucide/svelte/icons/file-badge';
	import Database from '@lucide/svelte/icons/database';
	import FolderKanban from '@lucide/svelte/icons/folder-kanban';
	import Rocket from '@lucide/svelte/icons/rocket';
	import Menu from '@lucide/svelte/icons/menu';
	import X from '@lucide/svelte/icons/x';
	import { sheProfile } from '$lib/she/context';
	import { canOpen } from '$lib/she/nav';

    let { onmenu, menuOpen = false } = $props();

    const SITE = [
		{ href: '/', label: 'Home', icon: LayoutDashboard },
		{ href: '/she/tbm', label: 'Toolbox', icon: Toolbox },
		{ href: '/she/ppe', label: 'PPE', icon: HardHat },
		{ href: '/she/hkp', label: 'Housekeeping', icon: BrushCleaning }
	];
	const MANAGER = [
		{ href: '/', label: 'Home', icon: LayoutDashboard },
		{ href: '/projects', label: 'Projects', icon: FolderKanban },
		{ href: '/she/deployment', label: 'Deployment', icon: Rocket },
		{ href: '/she/records', label: 'Records', icon: Database }
	];

	const profile = $derived($sheProfile);
	const items = $derived((profile?.isManager ? MANAGER : SITE).filter((i) => canOpen(i.href, profile)));
	const path = $derived($page.url.pathname);
	const active = (href) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`));
</script>

{#if profile && !profile.isPortal}
	<nav class="mobile-nav" aria-label="Quick navigation">
		{#each items as item (item.href)}
			{@const Icon = item.icon}
			<a href={item.href} class:on={active(item.href)} aria-current={active(item.href) ? 'page' : undefined}>
				<Icon size={21} />
				<span>{item.label}</span>
			</a>
		{/each}
		<button type="button" class:on={menuOpen} onclick={() => onmenu?.()} aria-expanded={menuOpen} aria-controls="hse-sidebar">
			{#if menuOpen}<X size={21} />{:else}<Menu size={21} />{/if}
			<span>{menuOpen ? 'Close' : 'Menu'}</span>
		</button>
	</nav>
{/if}

<style>
	.mobile-nav {
		display: none;
	}

	@media (max-width: 767px) {
		.mobile-nav {
			position: fixed;
			inset: auto 0 0 0;
			z-index: 75;
			display: grid;
			grid-auto-columns: minmax(0, 1fr);
			grid-auto-flow: column;
			height: var(--mnav-h, 64px);
			padding-bottom: env(safe-area-inset-bottom, 0px);
			box-sizing: content-box;
			border-top: 1px solid var(--line-soft);
			background: var(--surface);
			box-shadow: 0 -6px 20px rgba(5, 32, 58, 0.1);
		}

		a,
		button {
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			gap: 3px;
			min-width: 0;
			padding: 6px 2px;
			border: 0;
			border-radius: 0;
			background: transparent;
			color: var(--muted);
			font-size: 11px;
			font-weight: 700;
			text-decoration: none;
			-webkit-tap-highlight-color: transparent;
		}

		span {
			max-width: 100%;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		a.on,
		button.on {
			color: var(--bm-navy, #073b70);
		}

		a.on::before {
			content: '';
			position: absolute;
			top: 0;
			width: 32px;
			height: 3px;
			border-radius: 0 0 3px 3px;
			background: var(--bm-cyan);
		}

		a {
			position: relative;
		}

		:global(:root[data-theme='dark']) a.on,
		:global(:root[data-theme='dark']) button.on {
			color: var(--bm-cyan);
		}
	}

	@media print {
		.mobile-nav {
			display: none !important;
		}
	}
</style>