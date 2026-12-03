<script>
	import { onMount } from 'svelte';
	import { requireUser } from '$lib/auth-guard';
	import TravelList from '$lib/components/hse/TravelList.svelte';

	onMount(() => {
		requireUser();
	});
</script>

<div class="hse-page">
	<h2 class="hse-title">Travel & Claims Register</h2>
	<TravelList mode="register" />
</div>