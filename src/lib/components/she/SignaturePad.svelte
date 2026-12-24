<script>
	import Eraser from '@lucide/svelte/icons/eraser';
	import Need from '$lib/components/she/Need.svelte';

	let { value = $bindable(''), label = 'Signature', required = false, requiredMessage = '' } = $props();

	let canvas = $state();
	let drawing = false;
	let dirty = false;

	function point(e) {
		const b = canvas.getBoundingClientRect();
		return [((e.clientX - b.left) * canvas.width) / b.width, ((e.clientY - b.top) * canvas.height) / b.height];
	}

	function down(e) {
		drawing = true;
		canvas.setPointerCapture?.(e.pointerId);
		const g = canvas.getContext('2d');
		const [x, y] = point(e);
		g.beginPath();
		g.moveTo(x, y);
		g.lineWidth = 2.2;
		g.lineCap = 'round';
		g.lineJoin = 'round';
		g.strokeStyle = '#083b66';
		e.preventDefault();
	}

	function move(e) {
		if (!drawing) return;
		const g = canvas.getContext('2d');
		const [x, y] = point(e);
		g.lineTo(x, y);
		g.stroke();
		dirty = true;
	}

	function up() {
		if (!drawing) return;
		drawing = false;
		if (dirty) value = canvas.toDataURL('image/png');
	}

	function clear() {
		canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
		dirty = false;
		value = '';
	}

	$effect(() => {
		if (!value && canvas && dirty) {
			canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
			dirty = false;
		}
	});
</script>

<div class="sig">
	{#if required}<Need ok={Boolean(value)} {label} message={requiredMessage || `${label} is required. Sign inside the box.`} />{/if}
	<span class="sig-label">{label}{#if required}&nbsp;<em> *</em>{/if}</span>
	<canvas
		bind:this={canvas}
		width="600"
		height="150"
		aria-label={label}
		onpointerdown={down}
		onpointermove={move}
		onpointerup={up}
		onpointercancel={up}
		onpointerleave={up}
	></canvas>
	<div class="sig-foot">
		<span class="hse-hint">{value ? 'Signed' : 'Sign inside the box with your finger, pen or mouse.'}</span>
		<button type="button" class="hse-btn ghost sm" onclick={clear}><Eraser size={15} /> Clear signature</button>
	</div>
</div>

<style>
	.sig {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
	}

	.sig-label {
		color: var(--heading);
		font-size: 13px;
		font-weight: 700;
	}

	.sig-label em {
		color: var(--danger);
		font-style: normal;
	}

	canvas {
		display: block;
		width: 100%;
		max-width: 600px;
		height: 150px;
		border: 1px dashed var(--line-strong);
		border-radius: 10px;
		background: #ffffff;
		touch-action: none;
		cursor: crosshair;
	}

	.sig-foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 8px;
		max-width: 600px;
	}
</style>