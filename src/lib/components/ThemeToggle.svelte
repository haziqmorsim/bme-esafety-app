<script>
	import { onMount } from 'svelte';
	import Sun from '@lucide/svelte/icons/sun';
	import Moon from '@lucide/svelte/icons/moon';
	import { theme, toggleTheme, initTheme, syncThemeAcrossTabs } from '$lib/stores/theme';

	onMount(() => {
		initTheme();
		return syncThemeAcrossTabs();
	});

	const isDark = $derived($theme === 'dark');
	const label = $derived(isDark ? 'Switch to light mode' : 'Switch to dark mode');
</script>

<button type="button" class="theme-toggle" class:dark={isDark} onclick={toggleTheme} aria-label={label} title={label}>
	<span class="icon sun"><Sun size={18} /></span>
	<span class="icon moon"><Moon size={18} /></span>
</button>

<style>
	.theme-toggle {
		position: relative;
		display: grid;
		place-items: center;
		flex-shrink: 0;
		width: 40px;
		height: 40px;
		padding: 0;
		overflow: hidden;
		border: 1px solid var(--hd-line, rgba(255, 255, 255, 0.28));
		border-radius: 50%;
		background: var(--hd-chip, rgba(255, 255, 255, 0.08));
		color: var(--hd-ink, #ffffff);
	}

	.theme-toggle:hover:not(:disabled) {
		background: var(--hd-chip-hover, rgba(255, 255, 255, 0.18));
	}

	.icon {
		position: absolute;
		display: grid;
		place-items: center;
		transition:
			transform 0.45s var(--ease),
			opacity 0.3s ease;
	}

	.sun {
		transform: translateY(26px) rotate(-90deg);
		opacity: 0;
	}

	.moon {
		transform: translateY(0) rotate(0);
		opacity: 1;
	}

	.dark .sun {
		transform: translateY(0) rotate(0);
		opacity: 1;
		color: var(--hd-sun, #ffd166);
	}

	.dark .moon {
		transform: translateY(-26px) rotate(90deg);
		opacity: 0;
	}

	@media (max-width: 640px) {
		.theme-toggle {
			width: 42px;
			height: 42px;
		}
	}
</style>