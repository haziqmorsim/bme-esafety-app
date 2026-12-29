<script>
    import { tick } from "svelte";
    import CalendarDays from "@lucide/svelte/icons/calendar-days";
    import ChevronLeft from "@lucide/svelte/icons/chevron-left";
    import ChevronRight from "@lucide/svelte/icons/chevron-right";

    let { value, marked = [], min = '2017-01', max = '2099-12', disabled = false, onchange } = $props();

    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const key = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
    const current = key(new Date().getFullYear(), new Date().getMonth() + 1);

    let open = $state(false);
    let year = $state(0);
    let root = $state();
    let trigger = $state();
    let panel = $state();

    const label = $derived(
        new Date(`${value}-01T00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    );
    const inRange = (k) => k >= min && k <= max;

    function shift(step) {
        const [y, m] = value.split('-').map(Number);
        const d = new Date(Date.UTC(y, m - 1 + step, 1));
        return key(d.getUTCFullYear(), d.getUTCMonth() + 1);
    }

    async function toggle() {
        year = Number(value.slice(0, 4));
        open = !open;
        if (!open) return;
        await tick();
        panel?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }

    function pick(k) {
        open = false;
        trigger?.focus();
        if (k !== value && inRange(k)) onchange?.(k);
    }

    function outside(event) {
        if (open && !root?.contains(event.target)) open = false;
    }

    function escape(event) {
        if (open && event.key === 'Escape') {
            open = false;
            trigger?.focus();
        }
    }
</script>

<svelte:window onpointerdown={outside} onkeydown={escape} />

<div class="month-picker" bind:this={root}>
    <button type="button" class="step" aria-label="Previous month" disabled={disabled || !inRange(shift(-1))} onclick={() => pick(shift(-1))}>
        <ChevronLeft size={18} />
    </button>
    <button type="button" class="trigger" bind:this={trigger} aria-expanded={open} aria-haspopup="dialog" {disabled} onclick={toggle}>
        <CalendarDays size={16} />
        <span>{label}</span>
    </button>
    <button type="button" class="step" aria-label="Next month" disabled={disabled || !inRange(shift(1))} onclick={() => pick(shift(1))}>
        <ChevronRight size={18} />
    </button>

    {#if open && !disabled}
        <div class="panel" role="dialog" aria-label="Choose month" bind:this={panel}>
            <div class="years">
                <button type="button" class="step" aria-label="Previous year" disabled={year <= Number(min.slice(0, 4))} onclick={() => (year -= 1)}>
                    <ChevronLeft size={16} />
                </button>
                <b>{year}</b>
                <button type="button" class="step" aria-label="Next year" disabled={year >= Number(max.slice(0, 4))} onclick={() => (year += 1)}>
                    <ChevronRight size={16} />
                </button>
            </div>
            <div class="months">
                {#each MONTHS as name, i (name)}
                    {@const k = key(year, i + 1)}
                    <button type="button" class="month" class:selected={k === value} class:today={k === current} disabled={!inRange(k)} aria-pressed={k === value} onclick={() => pick(k)}>
                        <span>{name}</span>
                        <i class:on={marked.includes(k)}></i>
                    </button>
                {/each}
            </div>
            <div class="panel-foot">
                <span class="legend"><i class="on"></i> Has records</span>
                <button type="button" class="hse-btn ghost" disabled={!inRange(current)} onclick={() => pick(current)}>
                    This Month
                </button>
            </div>
        </div>
    {/if}
</div>

<style>
	.month-picker {
		position: relative;
		display: flex;
		align-items: stretch;
		gap: 6px;
		width: 100%;
		max-width: 320px;
	}

	.step,
	.trigger,
	.month {
		border: 1px solid var(--line);
		border-radius: var(--r-md);
		background: var(--surface);
		color: var(--ink);
		cursor: pointer;
	}

	.step {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		min-width: 40px;
		min-height: 40px;
	}

	.trigger {
		display: flex;
		flex: 1;
		align-items: center;
		justify-content: center;
		gap: 8px;
		min-width: 0;
		padding: 0 12px;
		font-size: 14px;
		font-weight: 700;
	}

	.step:hover:not(:disabled),
	.trigger:hover:not(:disabled),
	.month:hover:not(:disabled):not(.selected) {
		background: var(--mist);
		border-color: var(--line-strong);
	}

	button:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.panel {
		position: absolute;
		top: calc(100% + 6px);
		left: 0;
		z-index: 30;
		width: 100%;
		min-width: 260px;
		scroll-margin-bottom: 96px;
		padding: 10px;
		border: 1px solid var(--line);
		border-radius: 12px;
		background: var(--surface);
		box-shadow: 0 16px 36px rgba(11, 31, 58, 0.22);
	}

	.years {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 8px;
		color: var(--heading);
	}

	.months {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 6px;
	}

	.month {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 3px;
		padding: 8px 0 5px;
		font-size: 13px;
	}

	.month.today {
		border-color: var(--ink);
		font-weight: 700;
	}

	.month.selected {
		background: var(--fill);
		border-color: var(--fill);
		color: #ffffff;
		font-weight: 700;
	}

	i {
		display: inline-block;
		width: 6px;
		height: 6px;
		border-radius: 50%;
	}

	i.on {
		background: #34836d;
	}

	.month.selected i.on {
		background: #ffffff;
	}

	.panel-foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		margin-top: 10px;
		color: var(--muted);
		font-size: 12px;
	}

	.legend {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
</style>