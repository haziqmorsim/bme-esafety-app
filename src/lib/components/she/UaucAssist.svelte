<script>
	import { onMount } from 'svelte';
	import { get } from 'svelte/store';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import OctagonAlert from '@lucide/svelte/icons/octagon-alert';
	import PhotoPicker from '$lib/components/she/PhotoPicker.svelte';
	import { assistAvailable, assistPhotos, suggestUauc, MAX_ASSIST_PHOTOS } from '$lib/she/uauc-assist';
	import { language } from '$lib/i18n';

	/**
	 * @type {{ photos: any[], onsuggest: (values: any) => boolean }}
	 */
	let { photos = $bindable([]), onsuggest } = $props();

	let available = $state(false);
	let notes = $state('');
	let lang = $state(get(language));
	let busy = $state(false);
	let error = $state('');
	/** '' | 'filled' | 'none' */
	let outcome = $state('');
	let kept = $state(false);
	let danger = $state(false);
	let controller = null;

	const images = $derived(assistPhotos(photos));
	const photoCount = $derived((photos ?? []).filter((p) => p?.kind !== 'pdf').length);
	const ready = $derived(images.length > 0 || notes.trim().length > 0);

	onMount(() => {
		let mounted = true;
		assistAvailable().then((ok) => {
			if (mounted) available = ok;
		});
		return () => {
			mounted = false;
			controller?.abort();
		};
	});

	async function run() {
		if (busy || !ready) return;
		busy = true;
		error = '';
		outcome = '';
		danger = false;
		controller = new AbortController();
		const { signal } = controller;
		try {
			const result = await suggestUauc({ photos, notes: notes.trim(), language: lang, signal });
			if (signal.aborted) return;
			if (result.hazard_found) {
				kept = onsuggest(result);
				danger = result.immediate_danger === true;
				outcome = 'filled';
			} else {
				outcome = 'none';
			}
		} catch (e) {
			if (!signal.aborted) error = e?.message ?? String(e);
		} finally {
			if (!signal.aborted) busy = false;
		}
	}
</script>

<section class="assist hse-form-section">
	{#if available}
		<p class="hse-form-label ai-label"><Sparkles size={14} /> Report Assistant</p>
		<p class="hse-hint lead">Add a photo, a few words, or both. The assistant fills in the form for you to check.</p>
	{/if}

	<PhotoPicker bind:value={photos} title="Observation Attachment(s) (Optional)" />

	{#if available}
		<label class="hse-field"><span>What Did You See? (Optional)</span>
			<textarea rows="2" bind:value={notes} maxlength="1500" placeholder="e.g. No guardrail at level 2 platform"></textarea>
		</label>

		<div class="bar">
			<div class="langs" role="group" aria-label="Report Language" data-no-translate>
				{#each [['en', 'English'], ['ms', 'Bahasa Melayu']] as [code, label] (code)}
					<button type="button" class:on={lang === code} aria-pressed={lang === code} onclick={() => (lang = code)} disabled={busy}>{label}</button>
				{/each}
			</div>
			<button type="button" class="hse-btn navy go" onclick={run} disabled={busy || !ready}>
				<Sparkles size={16} />
				{#if busy}Reading Your Report…{:else if outcome === 'filled'}Suggest Again{:else}Suggest Details{/if}
			</button>
		</div>

		{#if photoCount > MAX_ASSIST_PHOTOS}
			<p class="hse-hint lead">The assistant looks at the first 3 photos. All photos are still submitted.</p>
		{/if}

		<div class="result" aria-live="polite">
			{#if danger}
				<p class="hse-notice danger">
					<OctagonAlert size={18} />
					<span><b>This may be an immediate danger.</b> <span>Stop the work, keep people away and tell your supervisor now.</span></span>
				</p>
			{/if}
			{#if outcome === 'filled'}
				<p class="hse-notice">
					<Sparkles size={16} />
					<span>
						<span>The form is filled in. AI can be wrong, so check every field marked "Suggested" before you submit.</span>
						{#if kept}<span>Fields that you filled in yourself were not changed.</span>{/if}
					</span>
				</p>
			{:else if outcome === 'none'}
				<p class="hse-notice warn">No clear hazard was found. Add a closer photo or describe what you saw, or fill in the form yourself.</p>
			{/if}
			{#if error}<p class="hse-notice warn">{error}</p>{/if}
		</div>
	{/if}
</section>

<style>
	.assist {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.assist .hse-form-label,
	.lead,
	.result p {
		margin: 0;
	}

	.ai-label {
		display: flex;
		gap: 10px;
		align-items: center;
	}

	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
	}

	.langs {
		display: inline-flex;
		padding: 3px;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--surface);
	}

	.langs button {
		min-height: 36px;
		padding: 0 14px;
		border: 0;
		border-radius: 7px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 13px;
		font-weight: 700;
		cursor: pointer;
	}

	.langs button.on {
		background: var(--brand-tint);
		color: var(--link);
	}

	.result {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.result:not(:has(p)) {
		display: none;
	}

	@media (max-width: 640px) {
		.langs {
			display: flex;
			width: 100%;
		}

		.langs button {
			flex: 1;
			min-height: 40px;
		}

		.go {
			width: 100%;
			justify-content: center;
		}
	}
</style>