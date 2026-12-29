<script>
    import { untrack } from "svelte";
    import CircleCheck from '@lucide/svelte/icons/circle-check';
	import CircleX from '@lucide/svelte/icons/circle-x';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import FileSearch from '@lucide/svelte/icons/file-search';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
    import { loadPtwCheck, startPtwCheck, waitForPtwCheck, isRunning, isStale } from "$lib/she/ptw-check";
    import { formatDMYTime } from "$lib/she/dates";

    /**
	 * @type {{ permit: any, check?: any, onopen?: (doc: { path: string, name: string }) => void }}
	 */
    let { permit, check = $bindable(null), unopen = undefined } = $props();

    let loading = $state(true);
    let busy = $state(false);
    let error = $state('');
    let run = 0;

    const ICONS = { ok: CircleCheck, check: TriangleAlert, problem: CircleX };
    const RANK = { problem: 0, check: 1, ok: 2 };
    const sorted = (list) => [...(list ?? [])].sort((a, b) => RANK[a.level] - RANK[b.level]);

    const done = $derived(check?.status === 'done');
    const stale = $derived(isStale(check, permit));
    const id = $derived(permit?.id);

    $effect(() => {
        const current = id;
        if (!current) return;
        untrack(() => open(current));
        return () => {
            run += 1;
        };
    });

    async function open(current) {
        const mine = ++run;
        check = null;
        error = '';
        busy = false;
        loading = true;
        try {
            const found = await loadPtwCheck(current);
            if (mine !== run) return;
            check = found;
            loading = false;
            if (isRunning(found)) await wait(current, mine, null);
        } catch (e) {
            if (mine === run) error = e?.message ?? String(e);
        } finally {
            if (mine === run) loading = false;
        }
    }

    async function wait(current, mine, since) {
        busy = true;
        try {
            const result = await waitForPtwCheck(current, { since, cancelled: () => mine !== run });
            if (mine === run && result) check = result;
        } finally {
            if (mine === run) busy = false;
        }
    }

    async function start() {
        if (busy) return;
        const mine = ++run;
        const current = id;
        error = '';
        busy = true;
        try {
            await startPtwCheck(current, { force: true });
            if (mine === run) await wait(current, mine, check?.checked_at ?? null);
        } catch (e) {
            if (mine === run) error = e?.message ?? String(e);
        } finally {
            if (mine === run) busy = false;
        }
    }
</script>

{#snippet findings(list)}
    <ul>
        {#each sorted(list) as f, i (i)}
            {@const Icon = ICONS[f.level]}
            <li class={f.level}><Icon size={15} /> <span data-no-translate>{f.text}</span></li>
        {/each}
    </ul>
{/snippet}

<section class="hse-panel">
    <h4>Document Check</h4>
    <div class="body">
        {#if laoding}
            <p class="hse-hint">Loading…</p>
        {:else if busy}
            <p class="hse-notice" role="status"><FileSearch size={16} /> <span>Reading the documents. This can take a minute or two.</span></p>
        {:else if done}
            <div class="summary {check.level}" role="status">
                {#if check.level === 'problem'}
                    <CircleX size={18} /> <b>Problem Found</b> <span class="n" data-no-translate>{check.problems}</span>
                {:else if check.level === 'check'}
                    <TriangleAlert size={18} /> <b>Need Your Check</b> <span class="n" data-no-translate>{check.checks}</span>
                {:else}
                    <CircleCheck size={18} /> <b>No Problems Found.</b>
                {/if}
            </div>
            {#if stale}
                <p class="hse-notice warn">The document or the load were changed after this check. Check them again.</p>
            {/if}

            {#if check.general?.length}
                <div class="doc">
                    <b>Compared With Each Other</b>
                    {@render findings(check.general)}
                </div>
            {/if}
            {#each sorted(check.documents) as d (d.key)}
                <div class="doc">
                    <div class="doc-head">
                        <b>{d.label}</b>
                        <button type="button" class="hse-link-btn" onclick={() => onopen?.({ path: d.path, name: d.name })}>Open Document</button>
                    </div>
                    {@render findings(d.findings)}
                    {#if d.note}<p class="hse-hint" data-no-translate>{d.note}</p>{/if}
                    {#if d.values?.length}
                        <details>
                            <summary>Values Read from the Document</summary>
                            <dl>
                                {#each d.values as v, i (i)}
                                    <div><dt>{v.label}</dt><dd data-no-translate>{v.value}</dd></div>
                                {/each}
                            </dl>
                        </details>
                    {/if}
                </div>
            {/each}
        {:else if check?.status === 'error'}
            <p class="hse-notice warn">The documents could not be checked. Try again later.</p>
        {:else if !error}
            <p class="hse-hint">These documents have not been checked yet.</p>
        {/if}

        {#if error}<p class="hse-notice warn">{error}</p>{/if}

        {#if !loading && !busy}
            <button type="button" class="hse-btn ghost start" onclick={start}>
                {#if done}<RotateCcw size={14} /> Check Again{:else}<FileSearch size={14} /> Check Documents{/if}
            </button>
        {/if}
        <p class="hse-hint">
            <span>AI reads the document and can misread them. Open the documents before you decide.</span>
            {#if done}<span data-no-translate>{formatDMYTime(check.checked_at)}</span>{/if}
        </p>
    </div>
</section>

<style>
	.body {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 12px;
	}

	.body p {
		margin: 0;
	}

	.summary {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 10px 12px;
		border-radius: 10px;
		font-size: 14px;
	}

	.summary.problem {
		background: var(--danger-bg);
		color: var(--danger);
	}

	.summary.check {
		background: var(--warn-bg);
		color: var(--warn);
	}

	.summary.ok {
		background: var(--success-bg);
		color: var(--success);
	}

	.n {
		min-width: 24px;
		margin-left: auto;
		padding: 1px 8px;
		border: 1px solid currentColor;
		border-radius: 999px;
		font-size: 12.5px;
		font-weight: 800;
		text-align: center;
	}

	.doc {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 10px 12px;
		border: 1px solid var(--line-soft);
		border-radius: 10px;
		background: var(--surface-alt);
		font-size: 13px;
	}

	.doc b {
		color: var(--heading);
	}

	.doc-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 4px 10px;
	}

	ul {
		display: flex;
		flex-direction: column;
		gap: 5px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		display: flex;
		gap: 7px;
		color: var(--ink);
		line-height: 1.4;
	}

	li span {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	li :global(svg) {
		flex-shrink: 0;
		margin-top: 1px;
	}

	li.problem {
		font-weight: 700;
	}

	li.problem :global(svg) {
		color: var(--danger);
	}

	li.check :global(svg) {
		color: var(--warn);
	}

	li.ok :global(svg) {
		color: var(--success);
	}

	summary {
		color: var(--link);
		font-weight: 700;
		cursor: pointer;
	}

	dl {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 6px 12px;
		margin: 8px 0 0;
	}

	dt {
		color: var(--muted);
		font-size: 11.5px;
	}

	dd {
		margin: 0;
		color: var(--ink);
		overflow-wrap: anywhere;
	}

	.start {
		align-self: flex-start;
	}

	@media (max-width: 640px) {
		.start {
			align-self: stretch;
			justify-content: center;
		}
	}
</style>