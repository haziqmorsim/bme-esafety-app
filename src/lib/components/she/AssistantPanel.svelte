<script>
	import { tick } from 'svelte';
	import { fly, scale } from 'svelte/transition';
	import { goto } from '$app/navigation';
	import X from '@lucide/svelte/icons/x';
	import Maximize2 from '@lucide/svelte/icons/maximize-2';
	import Minimize2 from '@lucide/svelte/icons/minimize-2';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import TableIcon from '@lucide/svelte/icons/table';
	import FileBadge from '@lucide/svelte/icons/file-badge';
	import ClipboardCheck from '@lucide/svelte/icons/clipboard-check';
	import GraduationCap from '@lucide/svelte/icons/graduation-cap';
	import Siren from '@lucide/svelte/icons/siren';
	import Search from '@lucide/svelte/icons/search';
	import FileSpreadsheet from '@lucide/svelte/icons/file-spreadsheet';
	import FileText from '@lucide/svelte/icons/file-text';
	import Download from '@lucide/svelte/icons/download';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import { respond, words, checkAiStatus, aiStatus, QUICK_TILES } from '$lib/she/assistant';
	import { sheProfile } from '$lib/she/context';
	import { canOpen } from '$lib/she/nav';
	import { createRecord, MODULES } from '$lib/she/data';
	import { selectedSite, selectedArea } from '$lib/she/context';
	import { setPrefill } from '$lib/she/prefill';
	import { exportCsv, exportExcel, exportPdf, flatten, exportRows } from '$lib/she/export';
	import { toast } from '$lib/stores/toast';

	let open = $state(false);
	let expanded = $state(false);
	let lang = $state('auto');
	let input = $state('');
	let busy = $state(false);
	/** @type {any[]} */
	let messages = $state([]);
	let list = $state();
	let field = $state();

	const w = $derived(words(lang === 'ms' ? 'ms' : 'en'));
	const bm = $derived(lang === 'ms');
	const greeting = $derived.by(() => {
		const hour = new Date().getHours();
		if (bm) return hour < 12 ? 'Selamat pagi' : hour < 19 ? 'Selamat petang' : 'Selamat malam';
		return hour < 12 ? 'Good morning' : hour < 19 ? 'Good afternoon' : 'Good evening';
	});
	const TIPS = {
		en: ['Report unsafe conditions to your supervisor.', 'Keep emergency access routes clear.', 'Review safety requirements before starting work.'],
		ms: ['Laporkan keadaan tidak selamat kepada penyelia.', 'Pastikan laluan kecemasan tidak terhalang.', 'Semak keperluan keselamatan sebelum memulakan kerja.']
	};
	const tip = $derived(TIPS[bm ? 'ms' : 'en'][Math.floor(Date.now() / 86400000) % 3]);
	const TILE_ICONS = { uauc: TableIcon, ptw: FileBadge, insp: ClipboardCheck, trn: GraduationCap, inc: Siren, all: Search };
	const PREVIEW_COLS = ['Module', 'ID', 'Date', 'Site', 'Area', 'Status', 'Classification'];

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
				toast.success('Saved for SHE review.');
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

	function tableData(table) {
		if (table.byModule) return exportRows(table.byModule, Object.keys(table.byModule));
		return exportRows({ [table.module]: table.rows }, [table.module]);
	}

	function exportTable(table, format) {
		const data = tableData(table);
		const name = `Boilermech-${table.label.replace(/\W+/g, '-')}-${new Date().toISOString().slice(0, 10)}`;
		if (format === 'xlsx') exportExcel(data, name).catch(() => toast.error('Excel export failed. Try CSV.'));
		else if (format === 'pdf') {
			if (!exportPdf(data, name)) toast.info('Allow pop-ups to open the PDF report.');
		} else exportCsv(data, name);
	}

	function preview(table) {
		return tableData(table).slice(0, 8).map(flatten);
	}

	function tableCount(table) {
		return table.byModule ? Object.values(table.byModule).reduce((n, l) => n + l.length, 0) : table.rows.length;
	}

	function reset() {
		if (busy) return;
		if (messages.length && !confirm(bm ? 'Kosongkan perbualan ini?' : 'Clear this conversation?')) return;
		messages = [];
	}

	function onKey(event) {
		if (event.key === 'Escape' && open) open = false;
	}
</script>

<svelte:window onkeydown={onKey} />

<div class="assistant noprint" data-no-translate>
	{#if open}
		<div
			id="hse-assistant"
			class="panel"
			class:expanded
			role="dialog"
			aria-label="SIAGA"
			transition:scale={{ duration: 220, start: 0.9, opacity: 0 }}
		>
			<header class="head">
				<img class="mascot" src="/images/siaga.png" alt="" />
				<b class="title">SIAGA</b>
				<div class="lang" role="group" aria-label="Language">
					{#each [['auto', 'Auto'], ['en', 'EN'], ['ms', 'BM']] as [key, label] (key)}
						<button type="button" class:on={lang === key} onclick={() => (lang = key)}>{label}</button>
					{/each}
				</div>
				<button type="button" class="icon" onclick={() => (expanded = !expanded)} aria-label="Expand or restore" title="Expand or restore">
					{#if expanded}<Minimize2 size={15} />{:else}<Maximize2 size={15} />{/if}
				</button>
				<button type="button" class="icon" onclick={reset} aria-label="Clear conversation" title="Clear conversation"><RotateCcw size={15} /></button>
				<button type="button" class="icon" onclick={() => (open = false)} aria-label="Close assistant"><X size={17} /></button>
			</header>

			<div class="msgs" bind:this={list} aria-live="polite">
				<div class="welcome" in:fly={{ y: 8, duration: 200 }}>
					<strong>{greeting}! 👋</strong>
					<p>{bm ? 'Saya SIAGA, pembantu SHE anda.' : 'I’m SIAGA, your SHE assistant.'}</p>
					<p class="meaning" data-no-translate>
						{bm ? 'SIAGA bermaksud Sistem Informasi, Analisis & Garis Panduan Automatik' : 'SIAGA stands for Safety Intelligence & Awareness Guidance Assistant'}
					</p>
					<small>
						{#if $aiStatus.configured}
							{bm ? 'Pembantu rekod SHE dengan AI' : 'SHE record assistant with AI'}
						{:else}
							{bm ? 'Pembantu berasaskan rekod SHE' : 'SHE record-based assistant'}
						{/if}
						{#if $sheProfile} · {$sheProfile.name}{/if}
					</small>
				</div>
				<div class="tip">💡 {tip}</div>
				<div class="tiles">
					{#each QUICK_TILES as [key, prompt, en, ms] (key)}
						{@const Icon = TILE_ICONS[key]}
						<button type="button" onclick={() => ask(prompt)} disabled={busy}><Icon size={20} /><span>{bm ? ms : en}</span></button>
					{/each}
				</div>

				{#each messages as m, i (i)}
					<div class="m {m.role === 'user' ? 'u' : 'a'}" in:fly={{ y: 8, duration: 220 }}>
						<p>{m.text}</p>

						{#if m.table}
							{@const rows = preview(m.table)}
							<div class="tbl">
								<table>
									<thead><tr>{#each PREVIEW_COLS as h (h)}<th>{h}</th>{/each}</tr></thead>
									<tbody>
										{#each rows as r, j (j)}
											<tr>{#each PREVIEW_COLS as h (h)}<td>{String(r[h] ?? '-').slice(0, 40) || '-'}</td>{/each}</tr>
										{/each}
									</tbody>
								</table>
							</div>
							{#if tableCount(m.table) > 8}<small class="note">{bm ? `Memaparkan 8 daripada ${tableCount(m.table)}. Muat turun untuk senarai penuh.` : `Showing 8 of ${tableCount(m.table)}. Download for the full list.`}</small>{/if}
							<div class="acts">
								<button type="button" onclick={() => exportTable(m.table, 'xlsx')}><FileSpreadsheet size={14} /> Download Excel</button>
								<button type="button" onclick={() => exportTable(m.table, 'pdf')}><FileText size={14} /> PDF + Graph</button>
								<button type="button" onclick={() => exportTable(m.table, 'csv')}><Download size={14} /> CSV</button>
							</div>
						{/if}

						{#if m.actions?.length && !m.done}
							<div class="acts">
								{#each m.actions.filter((x) => x.kind !== 'nav' || canOpen(x.href.split('?')[0], $sheProfile)) as action, k (k)}
									<button type="button" class:ghost={action.kind === 'dismiss'} onclick={() => act(i, action)}>{action.label}</button>
								{/each}
							</div>
						{/if}

						{#if m.chips?.length}
							<div class="chips">
								{#each m.chips as chip (chip)}
									<button type="button" title={chip} onclick={() => ask(chip)}><Sparkles size={13} aria-hidden="true" /> <span>{chip}</span></button>
								{/each}
							</div>
						{/if}
					</div>
				{/each}

				{#if busy}
					<div class="m a typing" aria-label={w.thinking}><i></i><i></i><i></i></div>
				{/if}
			</div>

			<form class="ask" onsubmit={(e) => { e.preventDefault(); ask(); }}>
				<input
					bind:this={field}
					bind:value={input}
					placeholder={bm ? 'Terangkan bahaya, insiden atau tanya soalan…' : 'Describe a hazard, incident or ask a question…'}
					autocomplete="off"
					aria-label="Message"
				/>
				<button type="submit" disabled={busy || !input.trim()}>{bm ? 'Hantar' : 'Send'}</button>
			</form>
		</div>
	{/if}

	<button type="button" class="fab" class:open onclick={toggle} aria-expanded={open} aria-controls="hse-assistant" aria-label="SHE Assistant SIAGA">
		<img class="mascot" src="/images/siaga.png" alt="" />
		<span>SIAGA</span>
	</button>
</div>

<style>
	.fab {
		position: fixed;
		right: 18px;
		bottom: calc(18px + var(--savebar-h, 0px) + env(safe-area-inset-bottom, 0px));
		z-index: 80;
		display: inline-flex;
		align-items: center;
		gap: 10px;
		min-height: 58px;
		padding: 6px 22px 6px 8px;
		border: 2px solid rgba(255, 255, 255, 0.35);
		border-radius: 999px;
		background: linear-gradient(120deg, #0f4c5c, #0b2039);
		color: #ffffff;
		font-size: 17px;
		font-weight: 800;
		letter-spacing: 0.02em;
		box-shadow: 0 10px 26px rgba(5, 32, 58, 0.35);
		transition:
			transform 0.2s var(--ease),
			box-shadow 0.2s var(--ease);
	}

	.fab:hover:not(:disabled) {
		transform: translateY(-2px);
		background: linear-gradient(120deg, #136077, #0b2039);
		box-shadow: 0 14px 30px rgba(5, 32, 58, 0.42);
	}

	.fab.open {
		opacity: 0.9;
	}

	.mascot {
		width: 42px;
		height: 42px;
		border-radius: 50%;
		object-fit: cover;
		background: #ffffff;
	}

	.panel {
		position: fixed;
		right: 18px;
		bottom: calc(88px + env(safe-area-inset-bottom, 0px));
		z-index: 85;
		display: flex;
		flex-direction: column;
		width: min(470px, calc(100vw - 24px));
		height: min(680px, calc(100dvh - 120px));
		overflow: hidden;
		border: 1px solid var(--line-soft);
		border-radius: 18px;
		background: var(--surface);
		box-shadow: 0 24px 60px rgba(5, 32, 58, 0.32);
	}

	.panel.expanded {
		top: calc(var(--header-h) + 16px);
		left: max(16px, calc(var(--sidebar-w, 0px) + 16px));
		width: auto;
		height: auto;
	}

	.head {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 12px 14px;
		border-bottom: 3px solid #18b39b;
		background: linear-gradient(120deg, #0b2039, #124c5d);
		color: #ffffff;
	}

	.head .mascot {
		width: 36px;
		height: 36px;
	}

	.title {
		flex: 1;
		font-size: 18px;
		letter-spacing: 0.02em;
	}

	.lang {
		display: flex;
		gap: 3px;
	}

	.lang button {
		min-height: 26px;
		padding: 0 7px;
		border: 1px solid rgba(255, 255, 255, 0.45);
		border-radius: 5px;
		background: transparent;
		color: #ffffff;
		font-size: 11px;
		font-weight: 700;
	}

	.lang button.on {
		border-color: #c64d4d;
		background: #c64d4d;
	}

	.icon {
		display: grid;
		place-items: center;
		width: 30px;
		height: 30px;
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
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 10px;
		padding: 14px;
		overflow-y: auto;
		background: var(--page-bg, #f4f7fb);
	}

	.welcome {
		padding: 14px 16px;
		border: 1px solid var(--line-soft);
		border-radius: 14px;
		background: var(--surface);
	}

	.welcome strong {
		color: var(--heading);
		font-size: 16px;
	}

	.welcome p {
		margin: 6px 0;
		color: var(--ink);
		font-size: 15px;
	}

	.welcome .meaning {
		color: var(--muted);
		font-size: 13px;
	}

	.welcome small {
		color: var(--muted);
		font-size: 12.5px;
	}

	.tip {
		padding: 10px 12px;
		border-radius: 10px;
		background: rgba(24, 179, 155, 0.12);
		color: var(--ink);
		font-size: 13px;
	}

	.tiles {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 8px;
	}

	.tiles button {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 6px;
		min-height: 70px;
		padding: 10px 6px;
		border: 1px solid var(--line-soft);
		border-radius: 12px;
		background: var(--surface);
		color: var(--ink);
		font-size: 12.5px;
		font-weight: 600;
	}

	.tiles button :global(svg) {
		color: #18a08b;
	}

	.tiles button:hover:not(:disabled) {
		border-color: #18b39b;
		background: rgba(24, 179, 155, 0.07);
	}

	.m {
		max-width: 92%;
		padding: 10px 12px;
		border-radius: 12px;
		font-size: 13.5px;
		line-height: 1.45;
	}

	.m p {
		margin: 0;
		white-space: pre-wrap;
	}

	.m.a {
		align-self: flex-start;
		border: 1px solid var(--line-soft);
		background: var(--surface);
		color: var(--ink);
	}

	.m.u {
		align-self: flex-end;
		background: #0b2039;
		color: #ffffff;
	}

	.acts,
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 8px;
	}

	.acts button,
	.chips button {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		min-height: 30px;
		padding: 0 10px;
		border: 0;
		border-radius: 7px;
		background: #0b2039;
		color: #ffffff;
		font-size: 12px;
		font-weight: 700;
	}

	.acts button.ghost {
		border: 1px solid var(--line);
		background: transparent;
		color: var(--ink);
	}

	.chips button {
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--ink);
		font-weight: 600;
	}

	.tbl {
		max-width: 100%;
		margin-top: 8px;
		overflow-x: auto;
	}

	.tbl table {
		min-width: 420px;
		border-collapse: collapse;
		font-size: 11.5px;
	}

	.tbl th {
		padding: 5px 7px;
		background: #0b2039;
		color: #ffffff;
		text-align: left;
		white-space: nowrap;
	}

	.tbl td {
		padding: 5px 7px;
		border-bottom: 1px solid var(--line-soft);
		white-space: nowrap;
	}

	.note {
		display: block;
		margin-top: 6px;
		color: var(--muted);
		font-size: 11.5px;
	}

	.typing {
		display: flex;
		gap: 4px;
	}

	.typing i {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--muted);
		animation: dot 1s infinite ease-in-out;
	}

	.typing i:nth-child(2) {
		animation-delay: 0.15s;
	}

	.typing i:nth-child(3) {
		animation-delay: 0.3s;
	}

	@keyframes dot {
		50% {
			opacity: 0.3;
			transform: translateY(-3px);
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
		min-height: 42px;
		padding: 0 12px;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--surface);
		color: var(--ink);
		font-size: 14px;
	}

	.ask input:focus {
		outline: 2px solid #18b39b;
		outline-offset: 0;
	}

	.ask button {
		min-width: 70px;
		border: 0;
		border-radius: 10px;
		background: #11806f;
		color: #ffffff;
		font-weight: 800;
	}

	.ask button:disabled {
		opacity: 0.55;
	}

	@media (max-width: 1023px) {
		.panel.expanded {
			left: 12px;
		}
	}

	@media (max-width: 1023px) {
		:global(:root:has(.shell.menu-open)) .fab {
			display: none;
		}
	}

	@media (max-width: 767px) {
		.fab {
			bottom: calc(var(--mnav-h, 0px) + var(--savebar-h, 0px) + 12px + env(safe-area-inset-bottom, 0px));
		}

		.panel {
			bottom: calc(var(--mnav-h, 0px) + 74px + env(safe-area-inset-bottom, 0px));
		}
	}

	@media (max-width: 640px) {
		.fab {
			right: 12px;
			width: 54px;
			height: 54px;
			min-height: 0;
			padding: 4px;
			justify-content: center;
			font-size: 15px;
		}

		.fab span {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip: rect(0 0 0 0);
		}

		.mascot {
			width: 38px;
			height: 38px;
		}

		.panel {
			right: 8px;
			left: 8px;
			bottom: calc(var(--mnav-h, 0px) + 74px + env(safe-area-inset-bottom, 0px));
			width: auto;
			height: calc(100dvh - var(--header-h) - var(--mnav-h, 0px) - 100px);
		}

		.panel.expanded {
			top: calc(var(--header-h) + 8px);
			left: 8px;
			right: 8px;
			bottom: calc(var(--mnav-h, 0px) + 74px + env(safe-area-inset-bottom, 0px));
		}
	}
</style>