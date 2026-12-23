<script>
	const year = new Date().getFullYear();
</script>

<footer class="footer noprint">
	<p>© {year} Boilermech Sdn Bhd. All rights reserved.</p>
</footer>

<style>
	.footer {
		padding: 16px 22px calc(16px + env(safe-area-inset-bottom, 0px));
		border-top: 1px solid var(--line-soft);
		background: var(--surface);
	}

	p {
		margin: 0;
		color: var(--muted);
		font-size: 12px;
		text-align: center;
	}
</style>