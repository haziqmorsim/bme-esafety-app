<script>
	import { onDestroy } from 'svelte';
	import Camera from '@lucide/svelte/icons/camera';
	import Aperture from '@lucide/svelte/icons/aperture';
	import ImageUp from '@lucide/svelte/icons/image-up';
	import X from '@lucide/svelte/icons/x';
	import { processFile, renderPhoto } from '$lib/hse/photo';
	import { selectedSite } from '$lib/hse/context';
	import { toast } from '$lib/stores/toast';

	/**
	 * @type {{
	 *   value: any, required?: boolean, title?: string, multiple?: boolean, max?: number,
	 *   existingCount?: number, watermarkUploads?: boolean
	 * }}
	 */
	let {
		value = $bindable(null),
		required = false,
		title = 'Field Photo',
		multiple = false,
		max = 12,
		existingCount = 0,
		watermarkUploads = undefined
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
			error = 'The camera is not available here. Use "Upload a Photo" instead.';
			return;
		}
		try {
			stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
		} catch {
			error = 'Camera access was blocked or is unavailable. Allow camera access, or use "Upload a Photo" instead.';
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
		if (files.length > room) toast.info(`At most ${max} photos.`);
		const done = [];
		for (const file of files.slice(0, room)) {
			try {
				done.push(await processFile(file, { watermark: stampUploads, site: $selectedSite }));
			} catch (e) {
				if (multiple) toast.error(e?.message ?? `Could not use ${file.name}.`);
				else error = e?.message ?? 'Could not use this photo.';
			}
		}
		add(done);
		busy = false;
	}

	function add(items) {
		if (!items.length) return;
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
	<div class="cap-title">
		<Camera size={16} />
		<span class="cap-text">
			{title}
			<small>{multiple ? `${list.length + existingCount} attached${max ? ` · up to ${max}` : ''}` : 'camera photo gets an auto date/time/GPS watermark'}</small>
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
				<ImageUp size={16} /> Upload a Photo
			</label>
			<input {id} type="file" accept="image/*" multiple={multiple} onchange={pick} hidden disabled={busy} />
		</div>
	{:else}
		<p class="hse-hint">Photo limit reached. Remove a photo to add another.</p>
	{/if}

	{#if busy}<p class="hse-hint">Preparing photo…</p>{/if}
	{#if error}<p class="hse-field-error">{error}</p>{/if}

	{#if list.length}
		<div class="previews" class:single={!multiple}>
			{#each list as photo, i (photo.url)}
				<div class="preview">
					<img src={photo.url} alt="{title} {i + 1}" />
					<button type="button" onclick={() => remove(i)} aria-label="Remove photo {i + 1}"><X size={14} /></button>
				</div>
			{/each}
		</div>
	{/if}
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