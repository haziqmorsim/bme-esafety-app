<script>
    import CalendarDays from "@lucide/svelte/icons/calendar-days";
    import { formatDMY, formatDMYLocal, toIsoDate, toIsoLocal } from "$lib/hse/dates";

    /**
	 * @type {{ value?: string, id?: string, required?: boolean, disabled?: boolean, time?: boolean, min?: string, max?: string, placeholder?: string, message?: string, class?: string, oninput?: (e: Event) => void, onchange?: (e: Event) => void }}
	 */

    let {
        value = $bindable('')       ,
        id = undefined,
        required = false,
        disabled = false,
        time = false,
        min = undefined,
        max = undefined,
        placeholder = undefined,
        message = undefined,
        class: className = '',
        oninput = undefined,
        onchange = undefined
    } = $props();

    const show = (iso) => (time ? formatDMYLocal(iso) : formatDMY(iso));
    const parse = (t) => (time ? toIsoLocal(t) : toIsoDate(t));
    const hint = $derived(placeholder ?? (time ? 'DD-MM-YYYY HH:mm' : 'DD-MM-YYYY'));

    let text = $state(show(value));
    let picker = $state();
    let field = $state();

    $effect(() => {
        const iso = value ?? '';
        if (iso !== parse(text)) text = show(iso);
    });

    function validity(iso) {
        if (!text.trim()) return required ? `Enter a date as ${hint}.` : '';
        if (!iso) return `Enter a valid date as ${hint}.`;
        if (min && iso < min) return `The date cannot be before ${formatDMY(min)}.`;
        if (max && iso > max) return `The date cannot be after ${formatDMY(max)}.`;
        return '';
    }

    $effect(() => {
        field?.setCustomValidity(validity(parse(text)));
    });

    function onType(event) {
        const d = event.currentTarget.value.replace(/\D/g, '').slice(0, time ? 12 : 8);
        let out = d.slice(0, 2);
        if (d.length > 2) out += '-' + d.slice(2, 4);
        if (d.length > 4) out += '-' + d.slice(4, 8);
        if (d.length > 8) out += ' ' + d.slice(8, 10);
        if (d.length > 10) out += ':' + d.slice(10, 12);
        text = out;
        event.currentTarget.value = text;
        value = parse(text);
        oninput?.(event);
    }

    function onBlur() {
        const iso = parse(text);
        if (iso) text = show(iso);
    }

    function fromPicker(event) {
        const iso = event.currentTarget.value;
        value = iso;
        text = show(iso);
        onchange?.(event);
    }

    function openPicker() {
        if (disabled || !picker) return;
        try {
            picker.showPicker?.();
        } catch {
            picker.focus();
        }
    }
</script>

<span class="dinput {className}" data-field>
    <input 
        bind:this={field}
        {id}
        type="text"
        inputmode="numeric"
        autocomplete="off"
        maxlength={time ? 16 : 10}
        placeholder={hint}
        {required}
        data-message={message}
        {disabled}
        value={text}
        oninput={onType}
        onblur={onBlur}
        onchange={onchange}
        aria-label={id ? undefined : hint}
    />
    <button type="button" class="cal" {disabled} onclick={openPicker} aria-label="Open calendar" tabindex="-1">
        <CalendarDays size={16} />
    </button>
    <input 
        bind:this={picker}
        class="native"
        data-no-validate
        type={time ? 'datetime-local' : 'date'}
        tabindex="-1"
        aria-hidden="true"
        value={value ?? ''}
        {min}
        {max}
        {disabled}
        onchange={fromPicker}
    />
</span>

<style>
	.dinput {
		position: relative;
		display: block;
		width: 100%;
	}

	.dinput > input:not(.native) {
		width: 100%;
		padding-right: 38px;
	}

	.cal {
		position: absolute;
		top: 50%;
		right: 6px;
		display: grid;
		width: 28px;
		height: 28px;
		place-items: center;
		transform: translateY(-50%);
		border: 0;
		border-radius: 8px;
		background: transparent;
		color: var(--muted, #6b7f95);
		cursor: pointer;
	}

	.cal:hover:not(:disabled) {
		background: var(--mist-2, rgba(0, 0, 0, 0.06));
		color: var(--bm-blue, #0e6fb7);
	}

	.dinput > input.native {
		position: absolute;
		right: 6px;
		bottom: 0;
		width: 1px;
		height: 1px;
		padding: 0;
		border: 0;
		opacity: 0;
		pointer-events: none;
	}
</style>