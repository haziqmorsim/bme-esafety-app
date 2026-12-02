<script>
	import { untrack } from 'svelte';
	import Modal from '$lib/components/Modal.svelte';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import CircleX from '@lucide/svelte/icons/circle-x';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import ImageIcon from '@lucide/svelte/icons/image';
	import { photoUrl } from '$lib/hse/data';
	import { reviewPhotoCheck, VERDICT_LABELS } from '$lib/hse/photo-check';
	import { formatDMY, formatDMYTime } from '$lib/hse/dates';
	import { toast } from '$lib/stores/toast';

	/** @type {{ open?: boolean, check?: any, canReview?: boolean, onclose?: () => void }} */
	let { open = false, check = null, canReview = false, onclose = undefined } = $props();

	let urlA = $state('');
	let urlB = $state('');
	let failedA = $state(false);
	let failedB = $state(false);
	let view = $state('side');
	let mix = $state(50);
	let showPeople = $state(true);
	let note = $state('');
	let busy = $state(false);
	let shownId = '';

	const details = $derived(check?.details ?? {});
	const limits = $derived(details.thresholds ?? { duplicate: 0.85, background: 0.72, clothing: 0.78 });
	const photoKey = $derived(open && check ? [check.photo_bucket, check.photo_path, check.compared_photo_path].join('|') : '');

	$effect(() => {
		const key = photoKey;
		if (!key) return;
		const c = untrack(() => check);
		let cancelled = false;
		urlA = '';
		urlB = '';
		failedA = false;
		failedB = false;
		Promise.all([
			photoUrl({ bucket: c.photo_bucket, path: c.photo_path }),
			photoUrl({ bucket: c.photo_bucket, path: c.compared_photo_path })
		])
			.then(([a, b]) => {
				if (cancelled) return;
				urlA = a;
				urlB = b;
				failedA = !a;
				failedB = !b;
			})
			.catch(() => {
				if (!cancelled) failedA = failedB = true;
			});
		return () => (cancelled = true);
	});

	$effect(() => {
		const id = open ? check?.id : null;
		untrack(() => {
			if (id && id !== shownId) {
				shownId = id;
				note = check.review_note ?? '';
				view = 'side';
				mix = 50;
			}
			if (!id) shownId = '';
		});
	});

	function boxes(side) {
		const list = (side === 'a' ? details.people_a : details.people_b) ?? [];
		const matches = details.clothing_matches ?? [];
		return list.map((box, i) => {
			const k = matches.findIndex((m) => m[side] === i);
			const sim = k >= 0 ? matches[k].similarity : null;
			return { box, label: k >= 0 ? k + 1 : null, sim, hit: sim != null && sim >= limits.clothing };
		});
	}

	const scores = $derived(
		check
			? [
					{ label: 'Overall similarity', value: check.score, limit: 70 },
					{ label: 'Same photo (re-upload)', value: check.duplicate_score, limit: limits.duplicate * 100 },
					{ label: 'Background', value: check.background_score, limit: limits.background * 100, none: 'Not enough background visible' },
					{ label: 'Clothing', value: check.clothing_score, limit: limits.clothing * 100, none: 'No people detected in one photo' }
				]
			: []
	);

	function level(value, limit) {
		if (value == null) return 'none';
		if (value >= limit) return 'high';
		return value >= limit * 0.7 ? 'mid' : 'low';
	}

	const place = (site, area) => [site, area].filter(Boolean).join(' · ') || '-';

	async function review(status) {
		if (busy || !check) return;
		busy = true;
		try {
			await reviewPhotoCheck(check, status, note);
			toast.success(
				status === 'confirmed'
					? 'Marked as a re-used photo.'
					: status === 'dismissed'
						? 'Alert cleared.'
						: 'Alert set back to pending.'
			);
			if (status !== 'pending') onclose?.();
		} catch (error) {
			toast.error(error?.message ?? String(error));
		} finally {
			busy = false;
		}
	}
</script>

<Modal open={open && Boolean(check)} size="xl" {busy} {onclose} ariaLabel="Similar photo check">
	{#snippet header()}
		<h2 class="m-title"><TriangleAlert size={20} /> Similar photo detected</h2>
		{#if check}
			<p class="m-sub">
				{VERDICT_LABELS[check.verdict] ?? check.verdict} · {check.score ?? '-'}% similar · checked {formatDMYTime(check.checked_at)}
			</p>
		{/if}
	{/snippet}

	{#if check}
		<div class="toolbar">
			<div class="hse-tabs" role="tablist">
				<button type="button" role="tab" aria-selected={view === 'side'} class:on={view === 'side'} onclick={() => (view = 'side')}>Side by side</button>
				<button type="button" role="tab" aria-selected={view === 'overlay'} class:on={view === 'overlay'} onclick={() => (view = 'overlay')}>Overlay</button>
			</div>
			{#if view === 'side'}
				<label class="toggle"><input type="checkbox" bind:checked={showPeople} /> Show detected people</label>
			{:else}
				<label class="toggle slider">
					<span>New</span>
					<input type="range" min="0" max="100" bind:value={mix} aria-label="Blend between the two photos" />
					<span>Earlier</span>
				</label>
			{/if}
		</div>

		{#if view === 'side'}
			<div class="pair">
				{#each [{ side: 'a', title: 'New submission', url: urlA, failed: failedA, date: check.record_date, by: check.created_by_name, where: place(check.site, check.area) }, { side: 'b', title: 'Earlier submission', url: urlB, failed: failedB, date: check.compared_date, by: check.compared_by_name, where: place(details.compared_site, details.compared_area) }] as p (p.side)}
					<figure class="shot">
						<figcaption>
							<b>{p.title}</b>
							<span>{formatDMY(p.date) || '-'} · {p.by || 'Unknown'}</span>
							<span class="where">{p.where}</span>
						</figcaption>
						<div class="frame">
							{#if p.url}
								<div class="stage">
									<img src={p.url} alt="{p.title} photo" onerror={() => (p.side === 'a' ? (failedA = true) : (failedB = true))} />
									{#if showPeople}
										{#each boxes(p.side) as b, i (i)}
											<span
												class="box"
												class:hit={b.hit}
												class:unmatched={b.label == null}
												style="left:{b.box[0] * 100}%;top:{b.box[1] * 100}%;width:{b.box[2] * 100}%;height:{b.box[3] * 100}%"
												title={b.sim != null ? `Clothing match ${Math.round(b.sim * 100)}%` : 'No match'}
											>
												{#if b.label}<i>{b.label}</i>{/if}
											</span>
										{/each}
									{/if}
								</div>
							{:else if p.failed}
								<div class="missing"><ImageIcon size={28} /> Photo not available</div>
							{:else}
								<div class="missing hse-skeleton"></div>
							{/if}
						</div>
						{#if p.url}
							<a class="open" href={p.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={13} /> Open full size</a>
						{/if}
					</figure>
				{/each}
			</div>
		{:else}
			<div class="overlay">
				{#if urlA && urlB}
					<img src={urlA} alt="New submission" />
					<img src={urlB} alt="Earlier submission" class="top" style="opacity:{mix / 100}" />
				{:else}
					<div class="missing hse-skeleton"></div>
				{/if}
			</div>
			<p class="hint">Drag the slider. If the people do not move at all, it is the same photo.</p>
		{/if}

		<div class="scores">
			{#each scores as s (s.label)}
				{@const lv = level(s.value, s.limit)}
				<div class="score">
					<div class="score-head">
						<span>{s.label}</span>
						<b class={lv}>{s.value == null ? 'n/a' : `${Math.round(s.value)}%`}</b>
					</div>
					<div class="bar"><span class={lv} style="width:{s.value ?? 0}%"></span></div>
					{#if s.value == null && s.none}<small>{s.none}</small>{/if}
				</div>
			{/each}
		</div>

		{#if check.reasons?.length}
			<ul class="reasons">
				{#each check.reasons as reason, i (i)}
					<li>{reason}</li>
				{/each}
			</ul>
		{/if}

		{#if check.status !== 'pending'}
			<p class="hse-notice {check.status === 'confirmed' ? 'danger' : ''} status">
				{#if check.status === 'confirmed'}<CircleX size={16} /> Confirmed as a re-used photo{:else}<CircleCheck size={16} /> Cleared (not a re-used photo){/if}
				by {check.reviewed_by_name || 'an admin'} on {formatDMYTime(check.reviewed_at)}{check.review_note ? ` - "${check.review_note}"` : ''}
			</p>
		{/if}

		{#if canReview}
			<label class="note">
				<span>Review note (optional)</span>
				<textarea rows="2" maxlength="500" bind:value={note} placeholder="e.g. Same group photo as yesterday; asked the supervisor to resubmit."></textarea>
			</label>
		{/if}
		<p class="hint">The checker can be wrong (for example, when everyone wears the same company vest). Look at both photos before you decide.</p>
	{/if}

	{#snippet footer()}
		{#if check && canReview && check.status !== 'pending'}
			<button type="button" class="hse-btn ghost sm" onclick={() => review('pending')} disabled={busy}><RotateCcw size={14} /> Undo review</button>
		{/if}
		<span class="spacer"></span>
		<button type="button" class="hse-btn ghost" onclick={() => onclose?.()} disabled={busy}>Close</button>
		{#if check && canReview}
			{#if check.status !== 'dismissed'}
				<button type="button" class="hse-btn ghost" onclick={() => review('dismissed')} disabled={busy}><CircleCheck size={16} /> Not a re-used photo</button>
			{/if}
			{#if check.status !== 'confirmed'}
				<button type="button" class="hse-btn red" onclick={() => review('confirmed')} disabled={busy}><CircleX size={16} /> {busy ? 'Saving…' : 'Confirm re-used photo'}</button>
			{/if}
		{/if}
	{/snippet}
</Modal>

<style>
	.m-title {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0;
		font-size: 18px;
		font-weight: 700;
		color: var(--danger);
	}

	.m-sub {
		margin: 4px 0 0;
		color: var(--muted);
		font-size: 13.5px;
	}

	.toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		margin-bottom: 12px;
	}

	.toggle {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 13px;
		color: var(--muted);
	}

	.slider input {
		width: 180px;
	}

	.pair {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 14px;
	}

	.shot {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin: 0;
		min-width: 0;
	}

	figcaption {
		display: flex;
		flex-direction: column;
		font-size: 13px;
		color: var(--muted);
	}

	figcaption b {
		color: var(--ink);
		font-size: 14px;
	}

	.where {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.frame {
		display: grid;
		place-items: center;
		min-height: 220px;
		border: 1px solid var(--line);
		border-radius: var(--r-md);
		background: var(--mist-2);
		overflow: hidden;
	}

	.stage {
		position: relative;
		width: 100%;
		line-height: 0;
	}

	.stage img {
		display: block;
		width: 100%;
		height: auto;
		max-height: 60vh;
		object-fit: contain;
	}

	.box {
		position: absolute;
		border: 2px solid #3b82f6;
		border-radius: 4px;
		box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.35);
		pointer-events: auto;
	}

	.box.hit {
		border-color: #ef4444;
	}

	.box.unmatched {
		border-style: dashed;
		border-color: rgba(255, 255, 255, 0.75);
	}

	.box i {
		position: absolute;
		top: -2px;
		left: -2px;
		padding: 2px 6px;
		border-radius: 4px 0 4px 0;
		background: inherit;
		background-color: #3b82f6;
		color: #fff;
		font-size: 11px;
		font-style: normal;
		font-weight: 800;
		line-height: 1.3;
	}

	.box.hit i {
		background-color: #ef4444;
	}

	.missing {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		width: 100%;
		min-height: 220px;
		justify-content: center;
		color: var(--muted);
		font-size: 13px;
	}

	.open {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font-size: 12.5px;
		color: var(--link);
	}

	.overlay {
		position: relative;
		display: grid;
		border: 1px solid var(--line);
		border-radius: var(--r-md);
		background: var(--mist-2);
		overflow: hidden;
	}

	.overlay img {
		grid-area: 1 / 1;
		width: 100%;
		max-height: 62vh;
		object-fit: contain;
	}

	.hint {
		margin: 8px 0 0;
		color: var(--muted);
		font-size: 12.5px;
	}

	.scores {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 12px;
		margin-top: 16px;
	}

	.score-head {
		display: flex;
		justify-content: space-between;
		gap: 6px;
		font-size: 12.5px;
		color: var(--muted);
	}

	.score-head b {
		font-size: 14px;
	}

	.score small {
		display: block;
		margin-top: 3px;
		color: var(--muted);
		font-size: 11.5px;
	}

	.bar {
		height: 7px;
		margin-top: 5px;
		border-radius: 999px;
		background: var(--mist);
		overflow: hidden;
	}

	.bar span {
		display: block;
		height: 100%;
		border-radius: inherit;
		transition: width 0.4s var(--ease);
	}

	b.high {
		color: var(--danger);
	}

	b.mid {
		color: var(--warn);
	}

	b.low {
		color: var(--success);
	}

	b.none {
		color: var(--muted);
	}

	.bar .high {
		background: var(--danger-solid);
	}

	.bar .mid {
		background: var(--bm-amber);
	}

	.bar .low {
		background: var(--bm-green);
	}

	.reasons {
		margin: 14px 0 0;
		padding-left: 18px;
		font-size: 13.5px;
		list-style: disc;
	}

	.reasons li + li {
		margin-top: 3px;
	}

	.status {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: 14px;
	}

	.note {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin-top: 14px;
		font-size: 13px;
		color: var(--muted);
	}

	.note textarea {
		width: 100%;
		resize: vertical;
	}

	.spacer {
		flex: 1;
	}

	@media (max-width: 720px) {
		.pair {
			grid-template-columns: 1fr;
		}

		.scores {
			grid-template-columns: 1fr 1fr;
		}
	}
</style>