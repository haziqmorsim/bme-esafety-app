<script>
	import ImageIcon from '@lucide/svelte/icons/image';
	import FileText from '@lucide/svelte/icons/file-text';
	import { photoUrl, isPdfPath } from '$lib/hse/data';

	/** @type {{ item: { bucket: string, path: string }, size?: number }} */
	let { item, size = 38 } = $props();

	let url = $state('');
	const pdf = $derived(isPdfPath(item?.path));
	let failed = $state(false);

	$effect(() => {
		const current = item;
		url = '';
		failed = false;
		photoUrl(current)
			.then((u) => {
				if (current === item) {
					url = u;
					failed = !u;
				}
			})
			.catch(() => (failed = true));
	});
</script>

{#if url && pdf}
	<a href={url} target="_blank" rel="noopener noreferrer" class="thumb pdf" style="--s:{size}px" title="Open PDF">
		<FileText size={18} /><small>PDF</small>
	</a>
{:else if url}
	<a href={url} target="_blank" rel="noopener noreferrer" class="thumb" style="--s:{size}px" title="Open photo">
		<img src={url} alt="Record" loading="lazy" onerror={() => (failed = true)} />
	</a>
{:else if failed}
	<span class="thumb missing" style="--s:{size}px" title="Photo not available"><ImageIcon size={16} /></span>
{:else}
	<span class="thumb hse-skeleton" style="--s:{size}px"></span>
{/if}

<style>
	.thumb.pdf {
		gap: 0;
		background: #fdecec;
		color: #b42318;
		font-weight: 800;
		text-decoration: none;
	}

	.thumb.pdf small {
		font-size: 9px;
		line-height: 1;
	}

	.thumb {
		display: inline-grid;
		place-items: center;
		width: calc(var(--s) * 1.3);
		height: var(--s);
		overflow: hidden;
		border: 1px solid var(--line);
		border-radius: 7px;
		background: var(--mist-2);
		color: var(--muted);
		vertical-align: middle;
		transition: transform 0.2s var(--ease);
	}

	a.thumb:hover {
		transform: scale(1.08);
	}

	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
</style>