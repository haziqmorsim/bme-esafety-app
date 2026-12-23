<script>
	import { onMount } from 'svelte';
	import { requireUser } from '$lib/auth-guard';
	import TravelForm from '$lib/components/she/TravelForm.svelte';

	onMount(() => {
		requireUser();
	});
</script>

<div class="hse-page">
	<TravelForm kind="claim" />
</div>