<script>
	import ProjectPicker from '$lib/components/hse/ProjectPicker.svelte';

	/**
	 * @type {{ title: string, hero?: boolean, caption?: string, subtitle?: string, picker?: boolean }}
	 */
	let { title, hero = false, caption = 'INTEGRATED HSE MANAGEMENT', subtitle = '', picker = false } = $props();
</script>

<section class="banner noprint" class:hero>
	<div class="text">
		{#if hero}<small>{caption}</small>{/if}
		<h1>{title}</h1>
		{#if hero && subtitle}<p>{subtitle}</p>{/if}
		{#if hero && picker}<div class="pick-hero"><ProjectPicker /></div>{/if}
	</div>
	{#if hero}
		<span class="logo" aria-hidden="true"><img src="/images/bme-logo.png" alt="" /></span>
	{:else if picker}
		<ProjectPicker />
	{/if}
</section>

<style>
	.banner {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px 24px;
		min-height: 112px;
		padding: 22px 32px;
		border-radius: 18px;
		background: linear-gradient(115deg, #0b2039, #124c5d);
		box-shadow: 0 8px 24px rgba(8, 43, 80, 0.12);
		color: #ffffff;
		isolation: isolate;
		z-index: 20;
		animation: hse-rise 0.4s var(--ease) both;
	}

	.banner.hero {
		min-height: 240px;
		padding: 35px 32px;
	}

	.text {
		display: flex;
		flex-direction: column;
		justify-content: center;
		min-width: 0;
	}

	small {
		color: #ffffff;
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.2em;
	}

	h1 {
		margin: 0;
		color: #ffffff;
		font-size: clamp(24px, 3vw, 38px);
		font-weight: 600;
		letter-spacing: -0.02em;
		line-height: 1.15;
	}

	.hero h1 {
		max-width: 68%;
		margin: 10px 0 12px;
		font-size: clamp(26px, 3.4vw, 44px);
	}

	p {
		max-width: 68%;
		margin: 0;
		color: #ffffff;
		font-size: 14px;
	}

	.pick-hero {
		margin-top: 16px;
	}

	.logo {
		display: grid;
		place-items: center;
		flex-shrink: 0;
		width: 154px;
		height: 132px;
		border-radius: 16px;
		background: #ffffff;
		box-shadow: 0 6px 18px rgba(0, 0, 0, 0.18);
	}

	.logo img {
		width: 118px;
		max-width: none;
	}

	@media (max-width: 767px) {
		.banner {
			flex-direction: column;
			align-items: stretch;
			min-height: 0;
			padding: 20px 18px;
		}

		.banner.hero {
			min-height: 200px;
			padding: 22px 18px;
		}

		.hero h1,
		.hero p,
		.hero small {
			max-width: calc(100% - 82px);
		}

		.logo {
			position: absolute;
			top: 12px;
			right: 12px;
			width: 76px;
			height: 66px;
			border-radius: 12px;
		}

		.logo img {
			width: 60px;
		}
	}
</style>