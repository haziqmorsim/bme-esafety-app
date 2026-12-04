<script>
	import PhotoCapture from '$lib/components/hse/PhotoCapture.svelte';

	/**
	 * @type {{ value: any[], title?: string, required?: boolean, max?: number, existingCount?: number, requiredMessage?: string }}
	 */
	let { value = $bindable([]), title = 'Attachment(s)', required = false, max = 12, existingCount = 0, requiredMessage = undefined } = $props();
</script>

<PhotoCapture multiple bind:value {title} {required} {max} {existingCount} {requiredMessage} />