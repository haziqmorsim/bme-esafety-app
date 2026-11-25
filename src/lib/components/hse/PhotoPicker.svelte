<script>
	import ImagePlus from '@lucide/svelte/icons/image-plus';
	import X from '@lucide/svelte/icons/x';
	import { processFile } from '$lib/hse/photo';
	import { toast } from '$lib/stores/toast';

	/**
	 * @type {{ value: any[], title?: string, required?: boolean, max?: number, existingCount?: number }}
	 */
	let { value = $bindable([]), title = 'Photo evidence', required = false, max = 12, existingCount = 0 } = $props();

	let busy = $state(false);
	const id = `pp-${Math.random().toString(36).slice(2, 8)}`;

	async function pick(event) {
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		if (!files.length) return;
		busy = true;
		const next = [...value];
		for (const file of files) {
			if (next.length >= max) {
				toast.info(`At most ${max} photos.`);
				break;
			}
			try {
				next.push(await processFile(file));
			} catch (e) {
				toast.error(e?.message ?? `Could not use ${file.name}.`);
			}
		}
		value = next;
		busy = false;
	}

	function remove(index) {
		const item = value[index];
		if (item?.url) URL.revokeObjectURL(item.url);
		value = value.filter((_, i) => i !== index);
	}
</script>

<div class="picker">
	<div class="top">
		<span class="label">{title}{#if required}<span class="star"> *</span>{/if}</span>
		<label class="hse-btn ghost sm add" for={id}>
			<ImagePlus size={15} /> Add photos
		</label>
		<input {id} type="file" accept="image/*" multiple onchange={pick} hidden disabled={busy} />
		<span class="hse-hint">{busy ? 'Preparing photos…' : `${value.length + existingCount} attached`}</span>
	</div>
	{#if value.length}
		<div class="hse-thumbs">
			{#each value as photo, i (photo.url)}
				<div class="hse-thumb">
					<img src={photo.url} alt="Evidence {i + 1}" />
					<button type="button" onclick={() => remove(i)} aria-label="Remove photo {i + 1}"><X size={13} /></button>
				</div>
			{/each}
		</div>
	{/if}
</div>

<style>
	.picker {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.top {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 10px;
	}

	.label {
		color: var(--muted);
		font-size: 12px;
		font-weight: 700;
	}

	.star {
		color: var(--bm-red);
	}

	.add {
		cursor: pointer;
	}
</style>