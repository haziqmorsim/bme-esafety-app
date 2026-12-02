<script>
	import PhotoCapture from '$lib/components/hse/PhotoCapture.svelte';

	/**
	 * @type {{ value: any[], title?: string, required?: boolean, max?: number, existingCount?: number }}
	 */
	let { value = $bindable([]), title = 'Photo evidence', required = false, max = 12, existingCount = 0 } = $props();
</script>

<PhotoCapture multiple bind:value {title} {required} {max} {existingCount} />