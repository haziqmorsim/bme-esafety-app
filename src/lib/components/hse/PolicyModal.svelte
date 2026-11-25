<script>
	import { onMount, tick } from 'svelte';
	import { fade, scale } from 'svelte/transition';
	import ClipboardList from '@lucide/svelte/icons/clipboard-list';
	import { logAudit } from '$lib/hse/data';

	const KEY = 'boilermech-sss-policy-ack-v1';

	let open = $state(false);
	let agreeButton = $state();

	onMount(async () => {
		try {
			if (sessionStorage.getItem(KEY) === 'agreed') return;
		} catch {
			// storage blocked: show it every time
		}
		open = true;
		document.body.style.overflow = 'hidden';
		await tick();
		agreeButton?.focus();
		return () => {
			document.body.style.overflow = '';
		};
	});

	function agree() {
		try {
			sessionStorage.setItem(KEY, 'agreed');
		} catch {
			// ignore
		}
		open = false;
		document.body.style.overflow = '';
		logAudit('Acknowledged SSS rules & requirements', '-', '');
	}

	function keep(event) {
		if (event.key === 'Escape') event.preventDefault();
		if (event.key === 'Tab') {
			event.preventDefault();
			agreeButton?.focus();
		}
	}
</script>

{#if open}
	<div class="overlay" role="presentation" transition:fade={{ duration: 200 }} onkeydown={keep}>
		<div
			class="dialog"
			role="dialog"
			aria-modal="true"
			aria-labelledby="policy-title"
			transition:scale={{ duration: 260, start: 0.96 }}
		>
			<header class="head">
				<div>
					<strong id="policy-title">HSE Site Safety Supervisor — Rules &amp; Requirements</strong>
					<small>Mandatory reporting and submission requirements · Please read before proceeding</small>
				</div>
				<ClipboardList size={26} />
			</header>
			<div class="scroll">
				<img
					src="/images/sss-rules-poster.png"
					alt="Boilermech SSS rules and requirements poster with submission deadlines, reporting compliance and enforcement policies"
				/>
			</div>
			<footer class="foot">
				<p>
					By proceeding, I acknowledge that I have read and understood the HSE reporting requirements and agree to comply with the stated submission deadlines and procedures.
				</p>
				<button type="button" class="agree" bind:this={agreeButton} onclick={agree}>I Understand &amp; Agree</button>
			</footer>
		</div>
	</div>
{/if}

<style>
	.overlay {
		position: fixed;
		inset: 0;
		z-index: 9000;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 20px;
		background: rgba(3, 21, 40, 0.84);
		-webkit-backdrop-filter: blur(7px);
		backdrop-filter: blur(7px);
	}

	.dialog {
		display: flex;
		flex-direction: column;
		width: min(1100px, 100%);
		max-height: min(94dvh, 980px);
		overflow: hidden;
		border: 1px solid var(--line);
		border-radius: 17px;
		background: var(--surface);
		box-shadow: 0 24px 85px rgba(0, 0, 0, 0.44);
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 17px 22px;
		border-bottom: 4px solid var(--bm-cyan);
		background: linear-gradient(110deg, #052e56, #0876bd);
		color: #ffffff;
	}

	.head strong {
		font-size: clamp(16px, 2vw, 23px);
		letter-spacing: 0.01em;
	}

	.head small {
		display: block;
		margin-top: 4px;
		color: #bdeaf5;
		font-size: 12px;
	}

	.scroll {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 12px;
		background: var(--mist);
	}

	.scroll img {
		display: block;
		width: 100%;
		height: auto;
		border-radius: 7px;
		box-shadow: 0 2px 12px rgba(5, 46, 86, 0.15);
	}

	.foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		padding: 16px 22px;
		border-top: 1px solid var(--line-soft);
		background: var(--surface);
	}

	.foot p {
		margin: 0;
		color: var(--muted);
		font-size: 13px;
		line-height: 1.5;
	}

	.agree {
		min-height: 48px;
		padding: 13px 22px;
		border: 0;
		border-radius: 9px;
		background: linear-gradient(115deg, #0876bd, #055286);
		color: #ffffff;
		font-size: 15px;
		font-weight: 800;
		white-space: nowrap;
		animation: hse-pulse 2s 1s 2;
	}

	.agree:hover:not(:disabled) {
		background: linear-gradient(115deg, #0876bd, #055286);
		filter: brightness(1.1);
	}

	@media (max-width: 640px) {
		.overlay {
			padding: 8px;
		}

		.dialog {
			max-height: 97dvh;
		}

		.head {
			padding: 13px;
		}

		.scroll {
			padding: 7px;
		}

		.foot {
			flex-direction: column;
			align-items: stretch;
			padding: 12px;
		}

		.agree {
			width: 100%;
		}
	}
</style>