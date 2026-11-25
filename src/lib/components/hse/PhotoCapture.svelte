<script>
	import { onDestroy } from 'svelte';
	import Camera from '@lucide/svelte/icons/camera';
	import Aperture from '@lucide/svelte/icons/aperture';
	import X from '@lucide/svelte/icons/x';
	import { processFile, renderPhoto } from '$lib/hse/photo';
	import { selectedSite } from '$lib/hse/context';

	/**
	 * @type {{ value: any, required?: boolean, title?: string }}
	 */
	let { value = $bindable(null), required = false, title = 'Field Photo' } = $props();

	let stream = $state(null);
	let video = $state();
	let busy = $state(false);
	let error = $state('');

	$effect(() => {
		if (stream && video) video.srcObject = stream;
	});

	function stop() {
		stream?.getTracks().forEach((t) => t.stop());
		stream = null;
	}

	async function openCamera() {
		error = '';
		try {
			stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
		} catch {
			error = 'Live camera unavailable here. Use the Take Photo button instead.';
		}
	}

	async function snap() {
		if (!video) return;
		busy = true;
		try {
			set(await renderPhoto(video, video.videoWidth, video.videoHeight, { watermark: true, site: $selectedSite }));
			stop();
		} catch (e) {
			error = e?.message ?? 'Could not take the photo.';
		} finally {
			busy = false;
		}
	}

	async function pick(event) {
		const file = event.currentTarget.files?.[0];
		event.currentTarget.value = '';
		if (!file) return;
		busy = true;
		error = '';
		try {
			set(await processFile(file, { watermark: true, site: $selectedSite }));
		} catch (e) {
			error = e?.message ?? 'Could not use this photo.';
		} finally {
			busy = false;
		}
	}

	function set(next) {
		if (value?.url) URL.revokeObjectURL(value.url);
		value = next;
	}

	function clear() {
		set(null);
	}

	onDestroy(stop);
</script>

<div class="capture">
	<div class="cap-title">
		<Camera size={16} />
		<span>{title} <small>(camera capture · auto date/time/GPS watermark)</small></span>
		{#if required}<span class="req">Required</span>{/if}
	</div>

	{#if stream}
		<!-- svelte-ignore a11y_media_has_caption -->
		<video bind:this={video} autoplay playsinline muted></video>
		<div class="row">
			<button type="button" class="hse-btn red" onclick={snap} disabled={busy}><Aperture size={16} /> Capture</button>
			<button type="button" class="hse-btn ghost" onclick={stop}>Cancel</button>
		</div>
	{:else}
		<div class="row">
			<button type="button" class="hse-btn navy" onclick={openCamera} disabled={busy}>Open Live Camera</button>
			<label class="hse-btn ghost take">
				Take Photo
				<input type="file" accept="image/*" capture="environment" onchange={pick} hidden />
			</label>
		</div>
	{/if}

	{#if busy}<p class="hse-hint">Preparing photo…</p>{/if}
	{#if error}<p class="hse-field-error">{error}</p>{/if}

	{#if value?.url}
		<div class="preview">
			<img src={value.url} alt="Captured" />
			<button type="button" onclick={clear} aria-label="Remove photo"><X size={14} /></button>
		</div>
	{/if}
</div>

<style>
	.capture {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 12px;
		border: 1px dashed var(--line-strong);
		border-radius: 12px;
		background: var(--surface);
	}

	.cap-title {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 7px;
		color: var(--heading);
		font-size: 13px;
		font-weight: 700;
	}

	.cap-title small {
		color: var(--muted);
		font-weight: 500;
	}

	.req {
		margin-left: auto;
		padding: 1px 8px;
		border-radius: 999px;
		background: var(--danger-bg);
		color: var(--danger);
		font-size: 11px;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.take {
		cursor: pointer;
	}

	video {
		width: 100%;
		max-height: 360px;
		border-radius: 10px;
		background: #000;
	}

	.preview {
		position: relative;
		align-self: flex-start;
		animation: hse-pop 0.3s var(--ease);
	}

	.preview img {
		display: block;
		max-width: 100%;
		max-height: 220px;
		border-radius: 10px;
		box-shadow: var(--shadow-md);
	}

	.preview button {
		position: absolute;
		top: 6px;
		right: 6px;
		width: 26px;
		height: 26px;
		padding: 0;
		border-radius: 50%;
		background: rgba(3, 21, 40, 0.72);
	}

	.preview button:hover:not(:disabled) {
		background: var(--bm-red);
	}
</style>