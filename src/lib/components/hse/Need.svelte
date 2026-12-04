<script>
    import { clearFieldError } from "$lib/validation";

    let { ok, label, message = '' } = $props();

    let el = $state();

    $effect(() => {
        if (ok && el) clearFieldError(el);
    });
</script>

<input
    bind:this={el}
    class="need"
    data-guard
    data-label={label}
    data-message={message || undefined}
    required
    readonly
    tabindex="-1"
    autocomplete="off"
    aria-label={label}
    value={ok ? 'ok' : ''}
/>

<style>
	.need {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: 0;
		padding: 0;
		border: 0;
		opacity: 0;
		pointer-events: none;
	}
</style>