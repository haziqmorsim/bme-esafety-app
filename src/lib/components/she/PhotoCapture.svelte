<script>
	import { onDestroy } from 'svelte';
	import Camera from '@lucide/svelte/icons/camera';
	import Aperture from '@lucide/svelte/icons/aperture';
	import FileUp from '@lucide/svelte/icons/file-up';
	import FileText from '@lucide/svelte/icons/file-text';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import X from '@lucide/svelte/icons/x';
	import { processFile, renderPhoto } from '$lib/she/photo';
	import { checkPhotoQuality, QUALITY_HINTS } from '$lib/she/photo-check';
	import Need from '$lib/components/she/Need.svelte';
	import { selectedSite } from '$lib/she/context';
	import { toast } from '$lib/stores/toast';

	/**
	 * @type {{
	 *   value: any, required?: boolean, title?: string, multiple?: boolean, max?: number,
	 *   existingCount?: number, watermarkUploads?: boolean, requiredMessage?: string, quality?: string
	 * }}
	 */
	let {
		value = $bindable(null),
		required = false,
		title = 'Attachment(s)',
		multiple = false,
		max = 12,
		existingCount = 0,
		watermarkUploads = undefined,
		requiredMessage = 'Add at least one attachment (photo or PDF).',
		quality = ''
	} = $props();

	const id = `pc-${Math.random().toString(36).slice(2, 8)}`;
	const stampUploads = $derived(watermarkUploads ?? !multiple);

	let stream = $state(null);
	let video = $state();
	let busy = $state(false);
	let error = $state('');

	const list = $derived(multiple ? (Array.isArray(value) ? value : []) : value?.url ? [value] : []);
	const full = $derived(multiple && list.length >= max);

	$effect(() => {
		if (stream && video) video.srcObject = stream;
	});

	function stop() {
		stream?.getTracks().forEach((t) => t.stop());
		stream = null;
	}

	async function openCamera() {
		error = '';
		if (!navigator.mediaDevices?.getUserMedia) {
			error = 'The camera is not available here. Use "Upload a File" instead.';
			return;
		}
		try {
			stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
		} catch {
			error = 'Camera access was blocked or is unavailable. Allow camera access, or use "Upload a File" instead.';
		}
	}

	async function snap() {
		if (!video) return;
		busy = true;
		try {
			add([await renderPhoto(video, video.videoWidth, video.videoHeight, { watermark: true, site: $selectedSite })]);
			stop();
		} catch (e) {
			error = e?.message ?? 'Could not take the photo.';
		} finally {
			busy = false;
		}
	}

	async function pick(event) {
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		if (!files.length) return;
		busy = true;
		error = '';
		const room = multiple ? Math.max(0, max - list.length) : 1;
		if (files.length > room) toast.info(`At most ${max} files.`);
		const done = [];
		for (const file of files.slice(0, room)) {
			try {
				done.push(await processFile(file, { watermark: stampUploads, site: $selectedSite }));
			} catch (e) {
				if (multiple) toast.error(e?.message ?? `Could not use ${file.name}.`);
				else error = e?.message ?? 'Could not use this file.';
			}
		}
		add(done);
		busy = false;
	}

	let issues = $state({});
	let checking = $state(0);
	const hints = $derived([...new Set(list.flatMap((photo) => issues[photo.url] ?? []))]);

	async function inspect(items) {
		if (!quality) return;
		const photos = items.filter((item) => item.kind !== 'pdf' && item.blob);
		checking += photos.length;
		await Promise.all(
			photos.map(async (item) => {
				const found = await checkPhotoQuality(quality, item.blob);
				checking -= 1;
				if (found.length) issues = { ...issues, [item.url]: found };
			})
		);
	}

	function add(items) {
		if (!items.length) return;
		inspect(items);
		if (multiple) {
			value = [...list, ...items].slice(0, max);
		} else {
			if (value?.url) URL.revokeObjectURL(value.url);
			value = items[0];
		}
	}

	function remove(index) {
		const item = list[index];
		if (item?.url) URL.revokeObjectURL(item.url);
		value = multiple ? list.filter((_, i) => i !== index) : null;
	}

	onDestroy(stop);
</script>

<div class="capture" class:has-photo={list.length}>
	{#if required}<Need ok={list.length + existingCount > 0} label={title} message={requiredMessage} />{/if}
	<div class="cap-title">
		<Camera size={16} />
		<span class="cap-text">
			{title}
			<small>Photos or PDF{multiple ? ` · ${list.length + existingCount} attached${max ? ` · up to ${max}` : ''}` : ''}</small>
		</span>
		{#if required}<span class="req">Required</span>{/if}
	</div>

	{#if stream}
		<!-- svelte-ignore a11y_media_has_caption -->
		<video bind:this={video} autoplay playsinline muted></video>
		<div class="row">
			<button type="button" class="hse-btn red" onclick={snap} disabled={busy}><Aperture size={16} /> Capture</button>
			<button type="button" class="hse-btn ghost" onclick={stop} disabled={busy}>Cancel</button>
		</div>
	{:else if !full}
		<div class="row">
			<button type="button" class="hse-btn navy" onclick={openCamera} disabled={busy}>
				<Camera size={16} /> Take a Photo
			</button>
			<label class="hse-btn ghost upload" class:disabled={busy} for={id}>
				<FileUp size={16} /> Upload a File
			</label>
			<input {id} type="file" accept="image/*,application/pdf,.pdf" multiple={multiple} onchange={pick} hidden disabled={busy} />
		</div>
	{:else}
		<p class="hse-hint">Attachment limit reached. Remove a file to add another.</p>
	{/if}

	{#if busy}<p class="hse-hint">Preparing file…</p>{/if}
	{#if error}<p class="hse-field-error">{error}</p>{/if}

	{#if list.length}
		<div class="previews" class:single={!multiple}>
			{#each list as photo, i (photo.url)}
				<div class="preview" class:pdf={photo.kind === 'pdf'} class:poor={issues[photo.url]}>
					{#if photo.kind === 'pdf'}
						<a href={photo.url} target="_blank" rel="noopener noreferrer" class="pdf-tile" title={photo.name}>
							<FileText size={26} />
							<span data-no-translate>{photo.name ?? 'PDF'}</span>
						</a>
					{:else}
						<img src={photo.url} alt="{title} {i + 1}" />
						{#if issues[photo.url]}<span class="poor-mark"><TriangleAlert size={13} /></span>{/if}
					{/if}
					<button type="button" onclick={() => remove(i)} aria-label="Remove file {i + 1}"><X size={14} /></button>
				</div>
			{/each}
		</div>
	{/if}

	<div class="hints" aria-live="polite">
		{#if checking && list.length}
			<p class="hse-hint">Checking photo quality…</p>
		{/if}
		{#each hints as issue (issue)}
			<p class="hse-notice warn"><TriangleAlert size={15} /> <span>{QUALITY_HINTS[issue]}</span></p>
		{/each}
		{#if hints.length}
			<p class="hse-hint">You can still submit if a better photo is not possible.</p>
		{/if}
	</div>
</div>

<style>
	.capture {
		display: flex;
		flex-direction: column;
		gap: 10px;
		min-width: 0;
		padding: 12px;
		border: 1px dashed var(--line-strong);
		border-radius: 12px;
		background: var(--surface);
	}

	.cap-title {
		display: flex;
		align-items: flex-start;
		gap: 7px;
		color: var(--heading);
		font-size: 13px;
		font-weight: 700;
	}

	.cap-title :global(svg) {
		flex-shrink: 0;
		margin-top: 1px;
		color: var(--bm-blue);
	}

	.cap-text {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}

	.cap-text small {
		color: var(--muted);
		font-size: 11.5px;
		font-weight: 500;
	}

	.req {
		flex-shrink: 0;
		margin-left: auto;
		padding: 1px 8px;
		border-radius: 999px;
		background: var(--danger-bg);
		color: var(--danger);
		font-size: 11px;
	}

	.row {
		display: grid;
		grid-template-columns: repeat(2, max-content);
		gap: 8px;
	}

	.upload {
		cursor: pointer;
	}

	.upload.disabled {
		opacity: 0.6;
		pointer-events: none;
	}

	video {
		width: 100%;
		max-height: 360px;
		border-radius: 10px;
		background: #000;
	}

	.pdf-tile {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 4px;
		width: 100%;
		height: 100%;
		padding: 6px;
		background: #fdecec;
		color: #b42318;
		font-size: 10.5px;
		font-weight: 700;
		text-align: center;
		text-decoration: none;
		word-break: break-all;
		box-sizing: border-box;
	}

	.pdf-tile span {
		display: -webkit-box;
		overflow: hidden;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
	}

	.previews {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.preview {
		position: relative;
		width: 96px;
		height: 86px;
		overflow: hidden;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--mist-2);
		animation: hse-pop 0.3s var(--ease);
	}

	.preview.poor {
		border: 2px solid var(--warn);
	}

	.poor-mark {
		position: absolute;
		bottom: 4px;
		left: 4px;
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		border-radius: 50%;
		background: var(--warn-bg);
		color: var(--warn);
	}

	.hints {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.hints:empty,
	.hints:not(:has(p)) {
		display: none;
	}

	.hints p {
		margin: 0;
	}

	.preview img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	.single .preview {
		width: auto;
		height: auto;
		max-width: 100%;
		border: 0;
		box-shadow: var(--shadow-md);
	}

	.single .preview img {
		width: auto;
		max-width: 100%;
		max-height: 220px;
		object-fit: contain;
	}

	.preview button {
		position: absolute;
		top: 4px;
		right: 4px;
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		min-height: 0;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: rgba(3, 21, 40, 0.72);
		color: #ffffff;
	}

	.preview button:hover:not(:disabled) {
		background: var(--bm-red);
	}

	@media (max-width: 767px) {
		.row {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.row :global(.hse-btn) {
			padding: 0 10px;
			font-size: 13.5px;
		}

		.preview {
			width: calc((100% - 16px) / 3);
			height: auto;
			aspect-ratio: 1;
		}

		.single .preview {
			width: auto;
			aspect-ratio: auto;
		}
	}
</style>