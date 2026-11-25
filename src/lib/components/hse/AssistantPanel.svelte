<script>
	import { tick } from 'svelte';
	import { fly, scale } from 'svelte/transition';
	import { goto } from '$app/navigation';
	import Bot from '@lucide/svelte/icons/bot';
	import X from '@lucide/svelte/icons/x';
	import SendHorizontal from '@lucide/svelte/icons/send-horizontal';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import FileSpreadsheet from '@lucide/svelte/icons/file-spreadsheet';
	import FileText from '@lucide/svelte/icons/file-text';
	import Download from '@lucide/svelte/icons/download';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import { respond, words, checkAiStatus, aiStatus, QUICK_PROMPTS } from '$lib/hse/assistant';
	import { createRecord, MODULES } from '$lib/hse/data';
	import { selectedSite, selectedArea } from '$lib/hse/context';
	import { setPrefill } from '$lib/hse/prefill';
	import { exportCsv, exportExcel, exportPdf, flatten, exportRows } from '$lib/hse/export';
	import { toast } from '$lib/stores/toast';

	let open = $state(false);
	let lang = $state('auto');
	let input = $state('');
	let busy = $state(false);
	/** @type {any[]} */
	let messages = $state([]);
	let list = $state();
	let field = $state();

	const w = $derived(words(lang === 'ms' ? 'ms' : 'en'));

	async function toggle() {
		open = !open;
		if (open) {
			checkAiStatus();
			await tick();
			field?.focus();
			scrollDown();
		}
	}

	async function scrollDown() {
		await tick();
		list?.scrollTo({ top: list.scrollHeight, behavior: 'smooth' });
	}

	async function ask(text = input) {
		const q = String(text ?? '').trim();
		if (!q || busy) return;
		input = '';
		messages = [...messages, { role: 'user', text: q }];
		busy = true;
		scrollDown();
		try {
			const history = messages.map((m) => ({ role: m.role, text: m.text }));
			const reply = await respond(q, history, lang);
			messages = [...messages, reply];
			if (reply.navigate) {
				await goto(reply.navigate);
				if (window.innerWidth < 768) open = false;
			}
		} catch (error) {
			messages = [...messages, { role: 'assistant', text: `Sorry, something went wrong: ${error?.message ?? error}` }];
		} finally {
			busy = false;
			scrollDown();
		}
	}

	function done(index) {
		messages = messages.map((m, i) => (i === index ? { ...m, done: true } : m));
	}

	async function act(index, action) {
		const message = messages[index];
		if (action.kind === 'nav') {
			await goto(action.href);
			if (window.innerWidth < 768) open = false;
			return;
		}
		if (action.kind === 'dismiss') {
			done(index);
			return;
		}
		if (action.kind === 'prefill') {
			done(index);
			setPrefill(action.target, action.fields);
			await goto(action.href);
			if (window.innerWidth < 768) open = false;
			return;
		}
		if (action.kind === 'save-hazard' || action.kind === 'save-suggestion') {
			done(index);
			busy = true;
			try {
				const h = action.hazard;
				await createRecord('haz', {
					kind: action.kind === 'save-suggestion' ? 'suggestion' : 'hazard',
					title: h.title,
					category: h.category,
					activity: h.activity,
					consequence: h.consequence,
					controls: h.controls,
					text: action.text,
					source: 'assistant',
					site: $selectedSite,
					area: $selectedArea
				});
				messages = [...messages, { role: 'assistant', text: w.saved, actions: [{ kind: 'nav', href: '/tools/hazards', label: 'Open Hazard Database' }] }];
				toast.success('Saved for HSE review.');
			} catch (error) {
				messages = [...messages, { role: 'assistant', text: error?.message ?? String(error) }];
				toast.error(error?.message ?? 'Could not save.');
			} finally {
				busy = false;
				scrollDown();
			}
			return;
		}
		if (message?.table && action.kind === 'export') exportTable(message.table, action.format);
	}

	function exportTable(table, format) {
		const data = exportRows({ [table.module]: table.rows }, [table.module]);
		const name = `Boilermech-${table.label.replace(/\W+/g, '-')}-${new Date().toISOString().slice(0, 10)}`;
		if (format === 'xlsx') exportExcel(data, name).catch(() => toast.error('Excel export failed. Try CSV.'));
		else if (format === 'pdf') {
			if (!exportPdf(data, name)) toast.info('Allow pop-ups to open the PDF report.');
		} else exportCsv(data, name);
	}

	function preview(table) {
		return exportRows({ [table.module]: table.rows.slice(0, 8) }, [table.module]).map(flatten);
	}

	function reset() {
		messages = [];
	}

	function onKey(event) {
		if (event.key === 'Escape' && open) open = false;
	}
</script>

<svelte:window onkeydown={onKey} />

<div class="assistant noprint">
	{#if open}
		<div
			id="hse-assistant"
			class="panel"
			role="dialog"
			aria-label={w.title}
			transition:scale={{ duration: 220, start: 0.9, opacity: 0 }}
		>
			<header class="head">
				<span class="bot"><Bot size={20} /></span>
				<div class="title">
					<b>{w.title}</b>
					<small>{$aiStatus.configured ? 'AI connected' : 'Rule-based mode'}</small>
				</div>
				<div class="lang" role="group" aria-label="Language">
					{#each [['auto', 'Auto'], ['en', 'EN'], ['ms', 'BM']] as [key, label] (key)}
						<button type="button" class:on={lang === key} onclick={() => (lang = key)}>{label}</button>
					{/each}
				</div>
				<button type="button" class="icon" onclick={reset} aria-label="Clear conversation" title="Clear conversation"><RotateCcw size={16} /></button>
				<button type="button" class="icon" onclick={() => (open = false)} aria-label="Close assistant"><X size={18} /></button>
			</header>

			<div class="msgs" bind:this={list} aria-live="polite">
				<div class="m a" in:fly={{ y: 8, duration: 200 }}>
					{w.hello}
					<div class="chips">
						{#each QUICK_PROMPTS as chip (chip)}
							<button type="button" title={chip} onclick={() => ask(chip)}>
									<Sparkles size={14} aria-hidden="true" />
									<span class="chip-text">{chip}</span>
								</button>
						{/each}
					</div>
				</div>

				{#each messages as m, i (i)}
					<div class="m {m.role === 'user' ? 'u' : 'a'}" in:fly={{ y: 8, duration: 220 }}>
						<p>{m.text}</p>

						{#if m.table}
							{@const rows = preview(m.table)}
							<div class="tbl">
								<table>
									<thead><tr>{#each ['Date', 'Site', 'Status', 'Category', 'Description'] as h (h)}<th>{h}</th>{/each}</tr></thead>
									<tbody>
										{#each rows as r, j (j)}
											<tr><td>{r.Date}</td><td>{r.Site}</td><td>{r.Status || '-'}</td><td>{r.Category || '-'}</td><td>{String(r.Description).slice(0, 60)}</td></tr>
										{/each}
									</tbody>
								</table>
							</div>
							{#if m.table.rows.length > 8}<small class="note">Showing 8 of {m.table.rows.length}. Download for the full list.</small>{/if}
							<div class="acts">
								<button type="button" onclick={() => exportTable(m.table, 'xlsx')}><FileSpreadsheet size={14} /> Excel</button>
								<button type="button" onclick={() => exportTable(m.table, 'pdf')}><FileText size={14} /> PDF + Graph</button>
								<button type="button" onclick={() => exportTable(m.table, 'csv')}><Download size={14} /> CSV</button>
							</div>
						{/if}

						{#if m.actions?.length && !m.done}
							<div class="acts">
								{#each m.actions as action, k (k)}
									<button type="button" class:ghost={action.kind === 'dismiss'} onclick={() => act(i, action)}>{action.label}</button>
								{/each}
							</div>
						{/if}

						{#if m.chips?.length}
							<div class="chips">
								{#each m.chips as chip (chip)}
									<button type="button" title={chip} onclick={() => ask(chip)}>
									<Sparkles size={14} aria-hidden="true" />
									<span class="chip-text">{chip}</span>
								</button>
								{/each}
							</div>
						{/if}
					</div>
				{/each}

				{#if busy}
					<div class="m a typing" aria-label={w.thinking}><span></span><span></span><span></span></div>
				{/if}
			</div>

			<form class="ask" onsubmit={(e) => { e.preventDefault(); ask(); }}>
				<input bind:this={field} bind:value={input} placeholder={w.placeholder} autocomplete="off" aria-label="Message" />
				<button type="submit" disabled={busy || !input.trim()} aria-label={w.send}><SendHorizontal size={18} /></button>
			</form>
		</div>
	{/if}

	<button type="button" class="fab" class:open onclick={toggle} aria-expanded={open} aria-controls="hse-assistant" aria-label="HSE Assistant">
		{#if open}<X size={22} />{:else}<Bot size={22} /><span>HSE AI</span>{/if}
	</button>
</div>

<style>
	.fab {
		position: fixed;
		right: 18px;
		bottom: calc(18px + env(safe-area-inset-bottom, 0px));
		z-index: 80;
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: 54px;
		padding: 0 20px;
		border: 2px solid rgba(255, 255, 255, 0.35);
		border-radius: 999px;
		background: linear-gradient(120deg, var(--bm-blue), var(--bm-navy));
		color: #ffffff;
		font-size: 15px;
		font-weight: 800;
		box-shadow: 0 10px 26px rgba(5, 46, 86, 0.32);
		animation:
			fab-in 0.5s var(--ease) both,
			hse-pulse 2.2s 1s 2;
		transition:
			transform 0.2s var(--ease),
			box-shadow 0.2s ease;
	}

	.fab:hover:not(:disabled) {
		background: linear-gradient(120deg, var(--bm-blue), var(--bm-navy));
		transform: translateY(-3px);
		box-shadow: 0 14px 32px rgba(5, 46, 86, 0.38);
	}

	.fab.open {
		width: 54px;
		padding: 0;
	}

	@keyframes fab-in {
		from {
			opacity: 0;
			transform: translateY(20px) scale(0.8);
		}
	}

	.panel {
		position: fixed;
		right: 18px;
		bottom: calc(84px + env(safe-area-inset-bottom, 0px));
		z-index: 80;
		display: flex;
		flex-direction: column;
		width: min(420px, calc(100vw - 24px));
		height: min(600px, calc(100dvh - 170px));
		overflow: hidden;
		border: 1px solid var(--line);
		border-radius: 18px;
		background: var(--surface);
		box-shadow: 0 22px 65px rgba(3, 37, 70, 0.3);
		transform-origin: bottom right;
	}

	.head {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 10px 10px 10px 12px;
		border-bottom: 3px solid var(--bm-cyan);
		background: linear-gradient(105deg, var(--chrome-from), var(--chrome-mid));
		color: #ffffff;
	}

	.bot {
		display: grid;
		place-items: center;
		width: 36px;
		height: 36px;
		border-radius: 12px;
		background: rgba(255, 255, 255, 0.14);
	}

	.title {
		display: flex;
		flex-direction: column;
		flex: 1;
		margin: 4px 0;
		min-width: 0;
		line-height: 1.15;
	}

	.title b {
		font-size: 18px;
	}

	.title small {
		color: #9fe3f1;
		font-size: 12px;
		font-weight: normal;
	}

	.lang {
		display: inline-flex;
		gap: 2px;
		padding: 2px;
		border: 1px solid rgba(255, 255, 255, 0.3);
		border-radius: 8px;
	}

	.lang button {
		min-height: 24px;
		padding: 0 6px;
		border: 0;
		border-radius: 6px;
		background: transparent;
		color: #ffffff;
		font-size: 11px;
	}

	.lang button.on {
		background: var(--bm-cyan);
		color: #052e56;
	}

	.icon {
		width: 32px;
		height: 32px;
		padding: 0;
		border: 0;
		border-radius: 8px;
		background: transparent;
		color: #ffffff;
	}

	.icon:hover:not(:disabled),
	.lang button:hover:not(:disabled):not(.on) {
		background: rgba(255, 255, 255, 0.14);
	}

	.msgs {
		flex: 1;
		overflow-y: auto;
		padding: 12px;
		background: var(--mist);
		overscroll-behavior: contain;
	}

	.m {
		max-width: 92%;
		margin: 0 0 10px;
		padding: 9px 12px;
		border-radius: 14px;
		font-size: 13px;
		line-height: 1.45;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.m p {
		margin: 0;
	}

	.m.a {
		border: 1px solid var(--line-soft);
		border-top-left-radius: 4px;
		background: var(--surface);
		color: var(--ink);
	}

	.m.u {
		margin-left: auto;
		border-top-right-radius: 4px;
		background: var(--fill);
		color: #ffffff;
	}

	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 8px;
		white-space: normal;
	}

	.chips {
		display: flex;
		flex-direction: column;
		align-items: stretch;
		gap: 6px;
		margin-top: 10px;
		white-space: normal;
	}

	.acts button {
		min-height: 30px;
		padding: 0 10px;
		border: 1px solid var(--fill);
		border-radius: 8px;
		background: var(--fill);
		color: #ffffff;
		font-size: 12px;
	}

	.acts button.ghost {
		background: var(--surface);
		color: var(--heading);
		border-color: var(--line);
	}

	.chips button {
		display: flex;
		align-items: center;
		justify-content: flex-start;
		gap: 9px;
		width: 100%;
		min-height: 36px;
		padding: 7px 12px;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--surface-tint);
		color: var(--link);
		font-size: 13px;
		font-weight: 600;
		line-height: 1.3;
		text-align: left;
		transition:
			border-color 0.15s var(--ease),
			background 0.15s var(--ease),
			transform 0.15s var(--ease);
	}

	.chips button :global(svg) {
		flex: none;
		color: var(--bm-cyan);
	}

	.chip-text {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.chips button:hover:not(:disabled),
	.chips button:focus-visible {
		border-color: var(--bm-blue);
		background: var(--brand-tint);
		transform: translateX(2px);
	}

	.tbl {
		max-height: 220px;
		margin-top: 8px;
		overflow: auto;
		border-radius: 8px;
		white-space: normal;
	}

	.tbl table {
		min-width: 460px;
		border-collapse: collapse;
		font-size: 11px;
	}

	.tbl th {
		position: sticky;
		top: 0;
		padding: 5px 6px;
		background: var(--table-head);
		color: #ffffff;
		text-align: left;
	}

	.tbl td {
		padding: 5px 6px;
		border-bottom: 1px solid var(--line-soft);
	}

	.note {
		display: block;
		margin-top: 4px;
		color: var(--muted);
	}

	.typing {
		display: inline-flex;
		gap: 4px;
	}

	.typing span {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--bm-blue);
		animation: dots 1.1s infinite ease-in-out;
	}

	.typing span:nth-child(2) {
		animation-delay: 0.15s;
	}

	.typing span:nth-child(3) {
		animation-delay: 0.3s;
	}

	@keyframes dots {
		0%,
		80%,
		100% {
			transform: translateY(0);
			opacity: 0.45;
		}
		40% {
			transform: translateY(-5px);
			opacity: 1;
		}
	}

	.ask {
		display: flex;
		gap: 8px;
		padding: 10px;
		border-top: 1px solid var(--line-soft);
		background: var(--surface);
	}

	.ask input {
		flex: 1;
		min-width: 0;
		min-height: 42px;
		padding: 0 12px;
		border: 1px solid var(--line);
		border-radius: 12px;
		background: var(--surface);
		color: var(--ink);
		font-size: 14px;
	}

	.ask input:focus {
		border-color: var(--bm-blue);
		box-shadow: var(--ring);
		outline: none;
	}

	.ask button {
		width: 44px;
		min-height: 42px;
		padding: 0;
		border-radius: 12px;
		background: var(--bm-blue);
	}

	@media (max-width: 767px) {
		.fab {
			right: 14px;
			bottom: calc(14px + env(safe-area-inset-bottom, 0px));
			width: 56px;
			height: 56px;
			min-height: 56px;
			padding: 0;
			justify-content: center;
		}

		.fab span {
			display: none;
		}

		.panel {
			right: 8px;
			left: 8px;
			bottom: calc(80px + env(safe-area-inset-bottom, 0px));
			width: auto;
			height: min(72dvh, 620px);
		}

		.ask input {
			font-size: 16px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.fab,
		.typing span {
			animation: none;
		}
	}
</style>