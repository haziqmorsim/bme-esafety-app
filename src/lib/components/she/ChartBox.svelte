<script>
    import { onDestroy, onMount, untrack } from "svelte";
    import { theme } from "$lib/stores/theme";
    import { language, tr } from "$lib/i18n";
    import { sheProfile } from "$lib/she/context";
    import { canSee } from "$lib/she/access";

    /**
     * @type {{ build: (P: any) => any, height?: number, label?: string, adminOnly?: boolean }}
     */
    let { build, height = 260, label = 'Chart', adminOnly = true } = $props();

    const CHARTS = ['form-charts', 'dashboard-trends', 'she-audit-dashboard', 'monthly-report-charts'];
    const allowed = $derived(!adminOnly || CHARTS.some((key) => canSee(key, $sheProfile)));

    function translateConfig(config, lang) {
        if (lang !== 'ms' || !config) return config;
        const t = (v) => (typeof v === 'string' ? tr(v, lang) : Array.isArray(v) ? v.map((x) => t(x)) : v);
        const options = { ...(config.options ?? {}) };
        if (options.plugins?.title?.text) {
            options.plugins = { ...options.plugins, title: { ...options.plugins.title, text: t(options.plugins.title.text) } };
        }
        if (options.scales) {
            options.scales = Object.fromEntries(
                Object.entries(options.scales).map(([k, sc]) => [
                    k,
                    sc?.title?.text ? { ...sc, title: { ...sc.title, text: t(sc.title.text) } } : sc
                ])
            );
        }
        const data = config.data
            ? {
                  ...config.data,
                  labels: (config.data.labels ?? []).map((l) => t(l)),
                  datasets: (config.data.datasets ?? []).map((d) => ({ ...d, label: t(d.label) }))
              }
            : config.data;
        return { ...config, options, data };
    }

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

    const shorten = (text, max) => (text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text);

    function fitSmallScreen(options, type) {
        options.plugins = { ...(options.plugins ?? {}) };
        const legend = options.plugins.legend ?? {};
        options.plugins.legend = {
            ...legend,
            labels: { boxWidth: 12, boxHeight: 10, padding: 10, font: { size: 11 }, ...(legend.labels ?? {}) }
        };
        if (options.plugins.title) {
            options.plugins.title = {
                ...options.plugins.title,
                font: { ...(options.plugins.title.font ?? {}), size: 13 }
            };
        }
        const horizontal = options.indexAxis === 'y';
        if (type === 'bar' || type === 'line') {
            const axis = horizontal ? 'y' : 'x';
            options.scales = { ...(options.scales ?? {}) };
            if (!Object.keys(options.scales).some((k) => k.startsWith(axis))) options.scales[axis] = {};
        }
        if (!options.scales) return;
        for (const [key, scale] of Object.entries(options.scales)) {
            if (!scale || scale.display === false) continue;
            const isCategory = horizontal ? key.startsWith('y') : key.startsWith('x');
            const ticks = { ...(scale.ticks ?? {}) };
            ticks.font = { size: 10, ...(ticks.font ?? {}) };
            if (isCategory && !ticks.callback) {
                ticks.autoSkip = true;
                ticks.maxRotation = horizontal ? 0 : 50;
                ticks.callback = function (value) {
                    const label = this.getLabelForValue(value);
                    const text = Array.isArray(label) ? label.join(' ') : String(label ?? '');
                    return shorten(text, horizontal ? 14 : 16);
                };
            }
            options.scales[key] = { ...scale, ticks };
        }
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
			const options = {
				responsive: true,
				maintainAspectRatio: false,
				animation: reduced ? false : { duration: 700, easing: 'easeOutQuart' },
				...config.options
			};
			if ((canvas.parentElement?.clientWidth ?? 999) < 520) fitSmallScreen(options, config.type);
			chart = new ChartJs(canvas, { ...config, options });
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
        const lang = $language;
        if (!ready || !canvas) return;
        let config;
        let P;
        try {
            P = palette();
            config = translateConfig(build(P), lang);
        } catch (e) {
            error = String(e?.message ?? e);
            return;
        }
        untrack(() => draw(config, P));
    });
</script>

{#if allowed}
<div class="chart" style="--h:{height}px">
    {#if error}
        <p class="err">Chart error: {error}</p>
    {/if}
    {#if !ready}
        <div class="hse-skeleton ph"></div>
    {/if}
    <canvas bind:this={canvas} aria-label={label}></canvas>
</div>
{/if}

<style>
	.chart {
		position: relative;
		height: var(--h);
		min-width: 0;
	}

	@media (max-width: 640px) {
		.chart {
			height: min(var(--h), 280px);
		}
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