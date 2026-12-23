<script>
	import AlarmClock from '@lucide/svelte/icons/alarm-clock';
	import { appSettings } from '$lib/settings';
	import { clock, deadlineStatus } from '$lib/she/deadlines';
	import { overdueForms } from '$lib/she/overdue';

	/** @type {{ deadlineKey: string, label: string }} */
	let { deadlineKey, label } = $props();

	const status = $derived(deadlineStatus($appSettings.hse_deadlines?.[deadlineKey], $clock));
	const late = $derived(Boolean($overdueForms[deadlineKey]));
</script>

{#if status}
	<div class="banner noprint" class:over={late}>
		<span class="icon"><AlarmClock size={22} /></span>
		<div class="text">
			<strong>{status.label} · {label}</strong>
			<small>Deadline: {status.deadline} · Malaysia time (MYT) · resets each {status.kind === 'monthly' ? 'month' : status.kind === 'weekly' ? 'week' : 'day'}</small>
		</div>
		{#if late}
			<span class="overdue" role="status">
				<span class="dot"></span>Overdue
			</span>
		{/if}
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

	.overdue {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		padding: 8px 14px;
		border: 1px solid #f1baba;
		border-radius: 999px;
		background: #fff0f0;
		color: #a32828;
		font-size: 15px;
		font-weight: 800;
		white-space: nowrap;
	}

	:global(:root[data-theme='dark']) .overdue {
		border-color: rgba(255, 148, 148, 0.45);
		background: var(--danger-bg);
		color: #ffc7c7;
	}

	.dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: #c64d4d;
		animation: hse-pulse 1.8s infinite;
	}

	@media (max-width: 640px) {
		.banner {
			padding: 11px;
		}

		.overdue {
			width: 100%;
			justify-content: center;
			font-size: 14px;
		}
	}
</style>