<script>
	import { page } from '$app/stores';
	import { slide } from 'svelte/transition';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import { navFor, isActive } from '$lib/hse/nav';
	import { hseProfile } from '$lib/hse/context';
	import { appSettings } from '$lib/settings';
	import { clock, deadlineStatus } from '$lib/hse/deadlines';

	/** @type {{ open?: boolean, onclose?: () => void }} */
	let { open = false, onclose } = $props();

	const items = $derived(
		navFor(Boolean($hseProfile?.isAdmin), Boolean($hseProfile?.isAdminDept), Boolean($hseProfile?.isPortal))
	);
	const path = $derived($page.url.pathname);

	let expanded = $state({});

	function groupActive(item) {
		return isActive(item.href, path) || (item.children ?? []).some((c) => groupActive(c));
	}

	function isOpen(item) {
		return expanded[item.href] ?? groupActive(item);
	}

	function toggle(item) {
		expanded = { ...expanded, [item.href]: !isOpen(item) };
	}

	function countdown(key) {
		if (!key) return null;
		return deadlineStatus($appSettings.hse_deadlines?.[key], $clock);
	}

	function exact(href) {
		return href === '/' ? path === '/' : path === href;
	}
</script>

{#if open}
	<button type="button" class="scrim" aria-label="Close menu" onclick={() => onclose?.()}></button>
{/if}

{#snippet entry(item, depth)}
	{@const Icon = item.icon}
	{@const cd = countdown(item.deadline)}
	{@const hasChildren = (item.children ?? []).length > 0}
	<div class="row">
		<a
			href={item.href}
			class="link"
			class:child={depth > 0}
			class:grandchild={depth > 1}
			class:active={exact(item.href)}
			class:within={!exact(item.href) && groupActive(item)}
			aria-current={exact(item.href) ? 'page' : undefined}
			onclick={() => {
				if (hasChildren && !isOpen(item)) toggle(item);
				onclose?.();
			}}
		>
			<Icon size={depth ? 16 : 18} />
			<span class="label">
				<span>{item.label}</span>
				{#if cd}
					<span class="countdown" class:over={cd.over} class:soon={cd.soon} title="{cd.label} · deadline {cd.deadline}">
						<span class="dot"></span>{cd.text}
					</span>
				{/if}
			</span>
		</a>
		{#if hasChildren}
			<button
				type="button"
				class="caret"
				class:small={depth > 0}
				aria-label="{isOpen(item) ? 'Collapse' : 'Expand'} {item.label}"
				aria-expanded={isOpen(item)}
				onclick={() => toggle(item)}
			>
				{#if isOpen(item)}
					<ChevronDown size={16} />
				{:else}
					<ChevronLeft size={16} />
				{/if}
			</button>
		{/if}
	</div>

	{#if hasChildren && isOpen(item)}
		<div class="children" class:deep={depth > 0} transition:slide={{ duration: 220 }}>
			{#each item.children as child (child.href)}
				{@render entry(child, depth + 1)}
			{/each}
		</div>
	{/if}
{/snippet}

<aside id="hse-sidebar" class="sidebar" class:open aria-label="HSE modules">
	<nav>
		{#each items as item, i (item.href)}
			{#if item.group}
				<div class="nav-group" style="--i:{i}">{item.group}</div>
			{/if}
			<div class="group" style="--i:{i}">
				{@render entry(item, 0)}
			</div>
		{/each}
	</nav>
</aside>

<style>
	.sidebar {
		position: fixed;
		top: calc(var(--header-h) + 3px + env(safe-area-inset-top, 0px));
		bottom: 0;
		left: 0;
		z-index: 50;
		display: flex;
		flex-direction: column;
		width: var(--sidebar-w);
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 10px 0 14px;
		background: linear-gradient(135deg, #0b2039 50%, #124c5d);
		box-shadow: 4px 0 20px rgba(5, 46, 86, 0.1);
		scrollbar-width: thin;
		scrollbar-color: rgba(255, 255, 255, 0.2) transparent;
	}

	nav {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.group {
		animation: side-in 0.35s var(--ease) both;
		animation-delay: calc(var(--i) * 25ms);
	}

	.row {
		position: relative;
		display: flex;
		align-items: stretch;
	}

	.link {
		position: relative;
		display: flex;
		align-items: center;
		gap: 11px;
		flex: 1;
		min-width: 0;
		margin: 1px 9px 1px 0;
		padding: 10px 14px 10px 16px;
		border-left: 3px solid transparent;
		border-radius: 0 10px 10px 0;
		color: rgba(255, 255, 255, 0.86);
		font-size: 14px;
		font-weight: 600;
		line-height: 1.3;
		text-decoration: none;
		transition:
			background-color 0.2s var(--ease),
			transform 0.2s var(--ease),
			color 0.2s ease,
			border-color 0.2s ease;
	}

	.link:hover {
		background: rgba(32, 184, 213, 0.18);
		color: #ffffff;
		text-decoration: none;
		transform: translateX(3px);
	}

	.link.active {
		border-left-color: var(--bm-cyan);
		background: linear-gradient(90deg, rgba(32, 184, 213, 0.32), rgba(32, 184, 213, 0.12));
		color: #ffffff;
		font-weight: 800;
	}

	.link.within {
		color: #ffffff;
	}

	.link :global(svg) {
		flex-shrink: 0;
		opacity: 0.9;
	}

	.link.active :global(svg) {
		color: #8fe6f5;
		opacity: 1;
	}

	.label {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 5px;
		min-width: 0;
	}

	.caret {
		display: grid;
		place-items: center;
		position: absolute;
		top: 6px;
		right: 14px;
		width: 30px;
		height: 30px;
		padding: 0;
		border: 0;
		border-radius: 8px;
		background: transparent;
		color: rgba(255, 255, 255, 0.75);
		transition: background-color 0.2s ease;
	}

	.caret:hover:not(:disabled) {
		background: rgba(255, 255, 255, 0.12);
		color: #ffffff;
	}

	.row:has(.caret) .link {
		padding-right: 46px;
	}

	.children {
		position: relative;
		margin-left: 26px;
		padding-left: 4px;
		border-left: 1px dashed rgba(255, 255, 255, 0.18);
	}

	.link.child {
		padding: 8px 12px 8px 12px;
		font-size: 13px;
		font-weight: 500;
		color: rgba(255, 255, 255, 0.78);
	}

	.link.child.active {
		font-weight: 800;
		color: #ffffff;
	}

	.link.grandchild {
		padding-top: 7px;
		padding-bottom: 7px;
		font-size: 12.5px;
	}

	.children.deep {
		margin-left: 20px;
	}

	.caret.small {
		top: 4px;
		width: 26px;
		height: 26px;
	}

	.nav-group {
		margin: 14px 0 4px;
		padding: 0 18px;
		color: rgba(255, 255, 255, 0.62);
		font-size: 10.5px;
		font-weight: 800;
		letter-spacing: 0.18em;
		text-transform: uppercase;
		animation: side-in 0.35s var(--ease) both;
		animation-delay: calc(var(--i) * 25ms);
	}

	.nav-group:first-child {
		margin-top: 6px;
	}

	.countdown {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 2px 8px;
		border: 1px solid rgba(255, 255, 255, 0.22);
		border-radius: 999px;
		background: rgba(255, 255, 255, 0.12);
		color: #ffffff;
		font-size: 10px;
		font-weight: 800;
		letter-spacing: 0.02em;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.dot {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: #60e7c5;
		animation: blink 1.6s ease-in-out infinite;
	}

	.countdown.soon .dot {
		background: #ffd166;
	}

	.countdown.over {
		border-color: rgba(255, 145, 145, 0.4);
		background: rgba(253, 96, 96, 0.16);
		color: #ffd0d0;
	}

	.countdown.over .dot {
		background: #ff8c8c;
	}

	.scrim {
		display: none;
	}

	@keyframes side-in {
		from {
			opacity: 0;
			transform: translateX(-8px);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}

	@keyframes blink {
		50% {
			opacity: 0.35;
		}
	}

	@media (max-width: 1023px) {
		.sidebar {
			width: min(86vw, 320px);
			padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px));
			transform: translateX(-104%);
			transition: transform 0.32s var(--ease);
			box-shadow: 8px 0 28px rgba(0, 0, 0, 0.25);
		}

		.sidebar.open {
			transform: translateX(0);
		}

		.link {
			min-height: 48px;
			font-size: 15px;
			border-bottom: 1px solid rgba(255, 255, 255, 0.06);
		}

		.link.child {
			min-height: 44px;
			font-size: 14px;
		}

		.caret {
			top: 9px;
		}

		.scrim {
			position: fixed;
			inset: 0;
			z-index: 45;
			display: block;
			width: 100%;
			min-height: 0;
			padding: 0;
			border: 0;
			border-radius: 0;
			background: var(--overlay);
			animation: fade 0.25s ease both;
			-webkit-backdrop-filter: blur(2px);
			backdrop-filter: blur(2px);
		}

		.scrim:hover:not(:disabled) {
			background: var(--overlay);
		}
	}

	@keyframes fade {
		from {
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.group,
		.dot {
			animation: none;
		}
	}
</style>