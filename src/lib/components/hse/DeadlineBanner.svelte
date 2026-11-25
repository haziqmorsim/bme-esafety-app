<script>
	import AlarmClock from '@lucide/svelte/icons/alarm-clock';
	import { appSettings } from '$lib/settings';
	import { clock, deadlineStatus } from '$lib/hse/deadlines';

	/** @type {{ deadlineKey: string, label: string }} */
	let { deadlineKey, label } = $props();

	const status = $derived(deadlineStatus($appSettings.hse_deadlines?.[deadlineKey], $clock));
</script>

{#if status}
	<div class="banner noprint" class:over={status.over}>
		<span class="icon"><AlarmClock size={22} /></span>
		<div class="text">
			<strong>{status.label} · {label}</strong>
			<small>Deadline: {status.deadline} · Malaysia time (MYT) · resets each {status.kind === 'monthly' ? 'month' : 'day'}</small>
		</div>
		<span class="countdown" class:over={status.over} class:soon={status.soon} role="timer" aria-label="{status.label} {status.text}">
			<span class="dot"></span>{status.text}
		</span>
	</div>
{/if}

<style>
	.banner {
		display: flex;
		align-items: center;
		gap: 12px;
		flex-wrap: wrap;
		padding: 13px 16px;
		border: 1px solid var(--line);
		border-radius: 12px;
		background: linear-gradient(110deg, var(--surface-tint), var(--bm-pale));
		box-shadow: var(--card-shadow);
		animation: hse-rise 0.4s var(--ease) both;
	}

	.icon {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border-radius: 12px;
		background: var(--surface);
		color: var(--bm-blue);
		box-shadow: var(--shadow-sm);
	}

	.banner.over .icon {
		color: var(--bm-red);
	}

	.text {
		flex: 1;
		min-width: 200px;
	}

	strong {
		display: block;
		color: var(--heading);
		font-size: 13px;
	}

	small {
		display: block;
		margin-top: 3px;
		color: var(--muted);
		font-size: 12px;
	}

	.countdown {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		padding: 8px 14px;
		border: 1px solid #b3e5d6;
		border-radius: 999px;
		background: #e0f4ef;
		color: #073b70;
		font-size: 15px;
		font-weight: 800;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.countdown.soon {
		border-color: #f3d39b;
		background: #fff4de;
		color: #8a5a0a;
	}

	.countdown.over {
		border-color: #f1baba;
		background: #fff0f0;
		color: #a32828;
	}

	:global(:root[data-theme='dark']) .countdown {
		border-color: rgba(95, 211, 160, 0.4);
		background: var(--success-bg);
		color: #c9f5e3;
	}

	:global(:root[data-theme='dark']) .countdown.soon {
		border-color: rgba(242, 179, 90, 0.45);
		background: var(--warn-bg);
		color: #ffd9a0;
	}

	:global(:root[data-theme='dark']) .countdown.over {
		border-color: rgba(255, 148, 148, 0.45);
		background: var(--danger-bg);
		color: #ffc7c7;
	}

	.dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: #16865b;
		animation: hse-pulse 1.8s infinite;
	}

	.countdown.soon .dot {
		background: #d58a19;
	}

	.countdown.over .dot {
		background: #c64d4d;
	}

	@media (max-width: 640px) {
		.banner {
			padding: 11px;
		}

		.countdown {
			width: 100%;
			justify-content: center;
			font-size: 14px;
		}
	}
</style>