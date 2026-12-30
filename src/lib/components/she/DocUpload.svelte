<script>
	import Paperclip from '@lucide/svelte/icons/paperclip';
	import X from '@lucide/svelte/icons/x';
	import Need from '$lib/components/she/Need.svelte';

	/**
	 * @type {{ value: any, label: string, accept?: string, required?: boolean, maxMb?: number, hint?: string, check?: (f: File) => string }}
	 */
	let {
		value = $bindable(null),
		label,
		accept = '.pdf,.doc,.docx,.jpg,.jpeg,.png',
		required = true,
		maxMb = 8,
		hint = '',
		check = undefined
	} = $props();

	const id = `doc-${Math.random().toString(36).slice(2, 8)}`;
	let error = $state('');

	function pick(event) {
		const file = event.currentTarget.files?.[0];
		event.currentTarget.value = '';
		error = '';
		if (!file) return;
		if (file.size > maxMb * 1024 * 1024) {
			error = `Maximum file size is ${maxMb} MB.`;
			return;
		}
		const problem = check?.(file);
		if (problem) {
			error = problem;
			return;
		}
		value = { file, name: file.name };
	}
</script>

<div class="doc" class:done={value}>
	{#if required}<Need ok={Boolean(value)} {label} message="Upload {label}." />{/if}
	<span class="doc-label">{label}{#if required}<em> — Mandatory</em>{/if}</span>
	{#if hint}<small class="hse-hint">{hint}</small>{/if}
	<div class="doc-row">
		<label class="hse-btn ghost sm" for={id}><Paperclip size={15} /> {value ? 'Replace File' : 'Choose File'}</label>
		<input {id} type="file" {accept} onchange={pick} hidden />
		{#if value}
			<span class="name" data-no-translate>Attached: {value.name}</span>
			<button type="button" class="x" aria-label="Remove {label}" onclick={() => (value = null)}><X size={14} /></button>
		{:else}
			<span class="none">No file chosen</span>
		{/if}
	</div>
	{#if error}<p class="hse-field-error">{error}</p>{/if}
</div>

<style>
	.doc {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
		padding: 12px;
		border: 1px solid var(--line-soft);
		border-radius: 10px;
		background: var(--brand-tint, #f1f8fc);
	}

	.doc.done {
		border-color: rgba(22, 134, 91, 0.35);
	}

	.doc-label {
		color: var(--heading);
		font-size: 13px;
		font-weight: 700;
	}

	.doc-label em {
		color: var(--danger);
		font-style: normal;
		font-weight: 600;
	}

	.doc-row {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px;
		min-width: 0;
	}

	.hse-btn {
		cursor: pointer;
	}

	.name {
		min-width: 0;
		overflow: hidden;
		color: #16865b;
		font-size: 12.5px;
		font-weight: 700;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.none {
		color: var(--muted);
		font-size: 12.5px;
	}

	.x {
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		padding: 0;
		border: 1px solid var(--line);
		border-radius: 50%;
		background: var(--surface);
		color: var(--muted);
	}
</style>