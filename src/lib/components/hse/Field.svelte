<script>
	import DateInput from '$lib/components/hse/DateInput.svelte';
	/**
	 * @type {{ f: any, value: any, required?: boolean, aiFilled?: boolean, error?: string, disabled?: boolean, idPrefix?: string }}
	 */
	let { f, value = $bindable(), required = undefined, aiFilled = false, error = '', disabled = false, idPrefix = 'fld' } = $props();

	const id = $derived(`${idPrefix}-${f.k}`);
	const isRequired = $derived(required ?? !f.opt);
	const type = $derived(f.t ?? 'text');
</script>

<label class="hse-field" class:wide={f.wide || type === 'textarea'} class:invalid={Boolean(error)} for={id}>
	<span class:req={isRequired}>{f.l}</span>
	{#if type === 'select'}
		<select {id} bind:value required={isRequired}
			data-message={f.message} {disabled} class:ai-filled={aiFilled}>
			{#if f.placeholder !== false && f.blank}
				<option value="">-- Select --</option>
			{/if}
			{#each f.o as option (option)}
				<option value={option}>{option}</option>
			{/each}
		</select>
	{:else if type === 'textarea'}
		<textarea
			{id}
			rows={f.rows ?? 3}
			bind:value
			required={isRequired}
			data-message={f.message}
			{disabled}
			placeholder={f.placeholder ?? ''}
			class:ai-filled={aiFilled}
		></textarea>
	{:else if type === 'number'}
		<input
			{id}
			type="number"
			bind:value
			min={f.min ?? 0}
			max={f.max}
			step={f.step ?? 'any'}
			inputmode="decimal"
			required={isRequired}
			data-message={f.message}
			{disabled}
			placeholder={f.placeholder ?? ''}
			class:ai-filled={aiFilled}
		/>
	{:else if type === 'date' || type === 'datetime-local'}
		<DateInput {id} bind:value time={type === 'datetime-local'} required={isRequired} message={f.message} {disabled} class={aiFilled ? 'ai-filled' : ''} />
	{:else}
		<input
			{id}
			{type}
			bind:value
			required={isRequired}
			data-message={f.message}
			{disabled}
			placeholder={f.placeholder ?? ''}
			class:ai-filled={aiFilled}
		/>
	{/if}
	{#if error}
		<span class="hse-field-error">{error}</span>
	{:else if f.hint}
		<span class="hse-hint">{f.hint}</span>
	{/if}
</label>