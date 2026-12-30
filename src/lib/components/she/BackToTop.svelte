<script>
    import ArrowUp from '@lucide/svelte/icons/arrow-up';

    let show = $state(false);

    function onScroll() {
        show = window.scrollY > 350;
    }
</script>

<svelte:window onscroll={onScroll} />

<button 
    type="button" 
    class="to-top noprint" 
    class:show onclick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
    aria-label="Back to top"
    title="Back to top"
    tabindex={show ? 0 : -1}    
>
    <ArrowUp size={19} />
</button>

<style>
	.to-top {
		position: fixed;
		right: 26px;
		bottom: calc(92px + var(--savebar-h, 0px));
		z-index: 70;
		width: 42px;
		height: 42px;
		padding: 0;
		border: 1px solid var(--line);
		border-radius: 50%;
		background: var(--surface);
		color: var(--heading);
		box-shadow: 0 5px 20px rgba(5, 46, 86, 0.16);
		opacity: 0;
		pointer-events: none;
		transform: translateY(12px) scale(0.9);
		transition:
			opacity 0.25s ease,
			transform 0.25s var(--ease),
			background-color 0.2s ease;
	}

	.to-top.show {
		opacity: 1;
		pointer-events: auto;
		transform: none;
	}

	.to-top:hover:not(:disabled) {
		background: var(--bm-pale);
	}

	@media (max-width: 767px) {
		.to-top {
			right: 76px;
			bottom: calc(var(--mnav-h, 0px) + var(--savebar-h, 0px) + 19px + env(safe-area-inset-bottom, 0px));
			width: 40px;
			height: 40px;
		}
	}
</style>