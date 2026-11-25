<script>
    import { onDestroy, onMount, untrack } from "svelte";
    import { theme } from "$lib/stores/theme";

    /** @type {{ build: (P: any) => any, height?: number, label?: string }} */
    let { build, height = 260, label = 'Chart' } = $props();

    let canvas = $state();
    let chart = null;
    let ChartJs = null;
    let error = $state('');
    let ready = $state(false);

    function palette() {
        const css = getComputedStyle(document.documentElement);
        const v = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
        const red = v('--chart-red', '#c64d4d');
		return {
			navy: v('--chart-navy', '#073b70'),
			red,
			blue: v('--chart-blue', '#0876bd'),
			cyan: v('--chart-cyan', '#20b8d5'),
			amber: v('--chart-amber', '#d58a19'),
			green: v('--chart-green', '#16865b'),
			redFill: red.startsWith('#') ? red + '33' : 'rgba(198,77,77,.2)',
			surface: v('--surface', '#ffffff'),
			text: v('--chart-text', '#4f667c'),
			grid: v('--chart-grid', 'rgba(23,50,77,.08)')
        };
    }

    function draw(config, P) {
		if (!ChartJs || !canvas) return;
		try {
			ChartJs.defaults.color = P.text;
			ChartJs.defaults.borderColor = P.grid;
			ChartJs.defaults.font.family = getComputedStyle(document.body).fontFamily;
			ChartJs.defaults.datasets.bar.maxBarThickness = 38;
			const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
			if (chart) chart.destroy();
			chart = new ChartJs(canvas, {
				...config,
				options: {
					responsive: true,
					maintainAspectRatio: false,
					animation: reduced ? false : { duration: 700, easing: 'easeOutQuart' },
					...config.options
				}
			});
			error = '';
		} catch (e) {
			error = String(e?.message ?? e);
		}
	}

    onMount(async () => {
        const mod = await import('chart.js/auto');
        ChartJs = mod.default;
        ready = true;
    });

    $effect(() => {
        $theme;
        if (!ready || !canvas) return;
        let config;
        let P;
        try {
            P = palette();
            config = build(P);
        } catch (e) {
            error = String(e?.message ?? e);
            return;
        }
        untrack(() => draw(config, P));
    });
</script>

<div class="chart" style="height:{height}px">
    {#if error}
        <p class="err">Chart error: {error}</p>
    {/if}
    {#if !ready}
        <div class="hse-skeleton ph"></div>
    {/if}
    <canvas bind:this={canvas} aria-label={label}></canvas>
</div>

<style>
	.chart {
		position: relative;
		min-width: 0;
	}

	canvas {
		display: block;
		width: 100% !important;
		max-width: 100%;
	}

	.ph {
		position: absolute;
		inset: 0;
		border-radius: 10px;
	}

	.err {
		margin: 0;
		color: var(--danger);
		font-size: 12px;
	}
</style>