<script>
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import ClipboardCheck from '@lucide/svelte/icons/clipboard-check';
	import Bot from '@lucide/svelte/icons/bot';
	import ThemeToggle from '$lib/components/ThemeToggle.svelte';

	const year = new Date().getFullYear();

	/** @type {{ children: any, wide?: boolean }} */
	const { children, wide = false } = $props();

	const FEATURES = [
		{ icon: ClipboardCheck, text: 'Toolbox meetings, PPE checklists, housekeeping inspections and permits in one place' },
		{ icon: ShieldCheck, text: 'Incidents, stop work orders, UAUC and SHE audits with live deadlines' },
		{ icon: Bot, text: 'SHE Assistant to find records and draft hazard controls' }
	];
</script>

<div class="auth">
	<aside class="panel">
		<div class="panel-inner">
			<span class="logo-tile">
				<img src="/images/bme-logo.png" alt="Boilermech logo" />
			</span>
			<div class="panel-copy">
				<p class="eyebrow">BME e-Safety App</p>
				<h2>Integrated SHE Management System</h2>
				<p>Safety, health and environment reporting for every Boilermech site.</p>
			</div>
			<ul class="features">
				{#each FEATURES as f, i (f.text)}
					{@const Icon = f.icon}
					<li style="--i:{i}"><span><Icon size={18} /></span>{f.text}</li>
				{/each}
			</ul>
		</div>
		<p class="panel-foot">© {year} Boilermech Sdn Bhd</p>
	</aside>

	<div class="form-side">
		<div class="theme"><ThemeToggle /></div>
		<div class="card" class:wide>
			{@render children()}
		</div>
	</div>
</div>

<style>
	.auth {
		display: grid;
		grid-template-columns: minmax(320px, 5fr) 7fr;
		min-height: 100vh;
		min-height: 100dvh;
		background-color: var(--mist);
	}

	.panel {
		position: relative;
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		padding: 48px 44px 28px;
		overflow: hidden;
		background:
			repeating-linear-gradient(115deg, rgba(255, 255, 255, 0.05) 0 16px, transparent 16px 46px),
			radial-gradient(circle at 85% 10%, rgba(32, 184, 213, 0.35), transparent 45%),
			linear-gradient(160deg, var(--panel-from) 0%, #073b70 55%, var(--panel-to) 135%);
		border-right: 4px solid var(--bm-cyan);
		color: #ffffff;
	}

	.panel::after {
		content: '';
		position: absolute;
		right: -90px;
		bottom: -90px;
		width: 340px;
		height: 340px;
		border-radius: 50%;
		background: repeating-linear-gradient(
			115deg,
			rgba(255, 255, 255, 0.14) 0 6px,
			transparent 6px 16px
		);
		-webkit-mask-image: radial-gradient(circle, #000 55%, transparent 72%);
		mask-image: radial-gradient(circle, #000 55%, transparent 72%);
		pointer-events: none;
		animation: spin 60s linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	.panel-inner {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		gap: 36px;
		max-width: 400px;
	}

	.logo-tile {
		display: grid;
		place-items: center;
		width: 112px;
		height: 96px;
		overflow: hidden;
		border-radius: var(--r-xl);
		background: #ffffff;
		box-shadow:
			0 10px 30px rgba(0, 0, 0, 0.3),
			0 0 0 4px rgba(255, 255, 255, 0.12);
		animation: rise 0.6s var(--ease) both;
	}

	.eyebrow {
		margin: 0 0 8px !important;
		color: #9fe3f1 !important;
		font-size: 13px !important;
		font-weight: 700;
		letter-spacing: 0.12em;
		text-transform: uppercase;
	}

	.features {
		display: flex;
		flex-direction: column;
		gap: 12px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.features li {
		display: flex;
		align-items: center;
		gap: 12px;
		color: rgba(255, 255, 255, 0.88);
		font-size: 14px;
		line-height: 1.4;
		animation: rise 0.5s var(--ease) both;
		animation-delay: calc(200ms + var(--i) * 90ms);
	}

	.features li span {
		display: grid;
		place-items: center;
		flex-shrink: 0;
		width: 34px;
		height: 34px;
		border-radius: 10px;
		background: rgba(255, 255, 255, 0.12);
		color: #8fe6f5;
	}

	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(12px);
		}
	}

	.theme {
		position: absolute;
		top: 18px;
		right: 18px;
	}

	.theme :global(.theme-toggle) {
		border-color: var(--line);
		background: var(--surface);
		color: var(--heading);
	}

	.logo-tile img {
		width: 104px;
		max-width: none;
	}

	.panel-copy h2 {
		margin: 0 0 12px;
		color: #ffffff;
		font-size: 34px;
		font-weight: 700;
		line-height: 1.1;
		letter-spacing: -0.025em;
	}

	.panel-copy p {
		margin: 0;
		max-width: 32ch;
		color: rgba(255, 255, 255, 0.82);
		font-size: 16px;
		line-height: 1.55;
	}

	.panel-foot {
		position: relative;
		z-index: 1;
		margin: 0;
		color: rgba(255, 255, 255, 0.6);
		font-size: 12px;
	}

	.form-side {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 40px 24px;
		background: var(--page-bg);
	}

	.card {
		width: 100%;
		max-width: 440px;
		padding: 36px;
		border: 1px solid var(--line-soft);
		border-top: 4px solid var(--bm-navy);
		border-radius: var(--r-xl);
		background: var(--surface);
		box-shadow: var(--card-shadow-hover);
		animation: rise 0.5s var(--ease) both;
	}

	.card.wide {
		max-width: 520px;
	}

	.card :global(.auth-title) {
		margin: 0 0 6px;
		font-size: 26px;
		font-weight: 700;
		line-height: 1.2;
		letter-spacing: -0.02em;
	}

	.card :global(.auth-sub) {
		margin: 0 0 24px;
		color: var(--muted);
		font-size: 14px;
		line-height: 1.5;
	}

	.card :global(label) {
		font-weight: 600;
	}

	.card :global(p:has(> label)) {
		margin: 16px 0 6px;
	}

	.card :global(.auth-field) {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin-bottom: 16px;
	}

	.card :global(.input-box),
	.card :global(.auth-field input) {
		width: 100%;
		height: 44px;
	}

	.card :global(.password-wrapper) {
		position: relative;
	}

	.card :global(.password-wrapper .input-box) {
		padding-right: 48px;
	}

	.card :global(.toggle-password) {
		position: absolute;
		top: 50%;
		right: 6px;
		width: 34px;
		height: 34px;
		padding: 0;
		transform: translateY(-50%);
		background: transparent;
		color: var(--muted);
	}

	.card :global(.toggle-password:hover) {
		background: var(--mist);
		color: var(--ink);
	}

	.card :global(.toggle-password svg) {
		width: 20px;
		height: 20px;
	}

	.card :global(.button-primary) {
		width: 100%;
		height: 46px;
		margin: 20px 0 0;
		font-size: 15px;
	}

	.card :global(.forgotpw) {
		margin: 8px 0 0;
		text-align: right;
		font-size: 13px;
	}

	.card :global(.forgotpw a),
	.card :global(.back a),
	.card :global(.have-account a) {
		font-weight: 600;
	}

	.card :global(.have-account),
	.card :global(.back) {
		margin: 22px 0 0;
		color: var(--muted);
		font-size: 14px;
		text-align: center;
	}

	.card :global(.error),
	.card :global(.input-error) {
		margin: 12px 0 0;
		padding: 10px 12px;
		border-left: 3px solid var(--danger);
		border-radius: var(--r-sm);
		background: var(--danger-bg);
		color: var(--danger);
		font-size: 13px;
		font-weight: 500;
	}

	.card :global(.input-mismatch) {
		border-color: var(--danger);
	}

	.card :global(.match-ok) {
		margin: 8px 0 0;
		color: var(--success);
		font-size: 13px;
		font-weight: 500;
	}

	.card :global(.password-rules) {
		margin: 10px 0 0;
		padding: 12px 14px;
		border-radius: var(--r-md);
		background: var(--mist);
		list-style: none;
		font-size: 13px;
	}

	.card :global(.password-rules li) {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 4px 0;
		color: var(--muted);
	}

	.card :global(.password-rules li::before) {
		content: '○';
		font-weight: 700;
	}

	.card :global(.password-rules li.valid) {
		color: var(--success);
	}

	.card :global(.password-rules li.valid::before) {
		content: '✔';
		color: var(--success);
	}

	@media (max-width: 860px) {
		.auth {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: auto 1fr;
		}

		.panel {
			padding: 20px 20px 22px;
		}

		.panel::after,
		.panel-foot,
		.features {
			display: none;
		}

		.panel {
			border-right: 0;
			border-bottom: 4px solid var(--bm-cyan);
		}

		.eyebrow {
			display: none;
		}

		.theme {
			top: 12px;
			right: 12px;
		}

		.panel-inner {
			flex-direction: row;
			align-items: center;
			gap: 16px;
			max-width: none;
		}

		.logo-tile {
			width: 68px;
			height: 58px;
			border-radius: var(--r-lg);
		}

		.logo-tile img {
			width: 62px;
		}

		.panel-copy h2 {
			margin: 0;
			font-size: 20px;
		}

		.panel-copy p {
			display: none;
		}

		.form-side {
			align-items: flex-start;
			padding: 64px 16px 40px;
		}

		.card,
		.card.wide {
			max-width: 520px;
			padding: 26px 22px;
		}
	}
</style>