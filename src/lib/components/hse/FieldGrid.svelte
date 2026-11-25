<script>
	import Field from '$lib/components/hse/Field.svelte';

	/**
	 * @type {{ fields: any[], values: any, filled?: Set<string> | string[], errors?: any, columns?: 1 | 2 | 3, idPrefix?: string, isRequired?: (f: any) => boolean | undefined }}
	 */
	let { fields, values = $bindable(), filled = [], errors = {}, columns = 2, idPrefix = 'fld', isRequired = () => undefined } = $props();

	const filledSet = $derived(new Set(filled));
</script>

<div class="hse-fields" class:one={columns === 1} class:three={columns === 3}>
	{#each fields as f (f.k)}
		<Field
			{f}
			bind:value={values[f.k]}
			aiFilled={filledSet.has(f.k)}
			error={errors?.[f.k] ?? ''}
			required={isRequired(f)}
			{idPrefix}
		/>
	{/each}
</div>