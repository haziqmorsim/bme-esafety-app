<script>
	import SignaturePad from '$lib/components/she/SignaturePad.svelte';
	import DateInput from '$lib/components/she/DateInput.svelte';

	/**
	 * @type {{ roles: [string, string][], value: Record<number, any>, date: string }}
	 */
	let { roles, value = $bindable({}), date } = $props();

	function set(i, key, v) {
		value = { ...value, [i]: { ...value[i], [key]: v } };
	}
</script>

<div class="boxes">
	{#each roles as [title, role], i (title + role)}
		<div class="box">
			<div class="box-title">{title} <small>({role})</small></div>
			<div class="row">
				<label class="hse-field">
					<span class="req">Name</span>
					<input value={value[i]?.name ?? ''} oninput={(e) => set(i, 'name', e.currentTarget.value)} required data-label="{title} name" />
				</label>
				<label class="hse-field">
					<span class="req">Date</span>
					<DateInput bind:value={() => value[i]?.date || date, (v) => set(i, 'date', v)} required message="{title} date is required." />
				</label>
			</div>
			<SignaturePad bind:value={() => value[i]?.sig ?? '', (v) => set(i, 'sig', v)} label="Signature" required requiredMessage="{title} signature is required. Sign inside the box." />
		</div>
	{/each}
</div>

<style>
	.boxes {
		display: grid;
		gap: 10px;
	}

	.box {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 12px;
		border: 1px solid var(--line-soft);
		border-radius: 12px;
		background: var(--surface-alt);
	}

	.box-title {
		color: var(--heading);
		font-weight: 800;
	}

	.box-title small {
		color: var(--muted);
		font-weight: 600;
	}

	.row {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 10px;
	}

	@media (max-width: 640px) {
		.row {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>