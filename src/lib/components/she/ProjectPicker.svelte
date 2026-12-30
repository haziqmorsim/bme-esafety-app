<script>
	import Search from '@lucide/svelte/icons/search';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import { ALL_SITES, selectedSite, projectOptions } from '$lib/she/context';
	import { projectLabel } from '$lib/she/projects';
	import { tr, language } from '$lib/i18n';

	let { allowAll = true } = $props();

	const id = `pp-${Math.random().toString(36).slice(2, 8)}`;
	let query = $state('');
	let opened = $state(false);
	let active = $state(0);
	let input = $state();

	const allLabel = $derived(tr('All Projects', $language));
	const options = $derived([
		...(allowAll ? [{ key: '__all__', value: ALL_SITES, label: allLabel }] : []),
		...$projectOptions.map((p, i) => ({ key: `${p.id ?? p.name}-${i}`, value: p.name, label: projectLabel(p) }))
	]);
	const current = $derived(options.find((o) => o.value === $selectedSite)?.label ?? $selectedSite);
	const matches = $derived(
		options.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 60)
	);

	function openList() {
		if (options.length <= 1) return;
		opened = true;
		query = '';
		active = 0;
	}

	function choose(option) {
		selectedSite.set(option.value);
		opened = false;
		query = '';
		input?.blur();
	}

	function onKey(event) {
		if (!opened && (event.key === 'ArrowDown' || event.key === 'Enter')) {
			openList();
			event.preventDefault();
			return;
		}
		if (!opened) return;
		if (event.key === 'ArrowDown') {
			active = Math.min(matches.length - 1, active + 1);
			event.preventDefault();
		} else if (event.key === 'ArrowUp') {
			active = Math.max(0, active - 1);
			event.preventDefault();
		} else if (event.key === 'Enter') {
			if (matches[active]) choose(matches[active]);
			event.preventDefault();
		} else if (event.key === 'Escape') {
			opened = false;
			query = '';
		}
	}

	function onFocusOut(event) {
		if (!event.currentTarget.contains(event.relatedTarget)) {
			opened = false;
			query = '';
		}
	}
</script>

<div class="picker" onfocusout={onFocusOut}>
	<label for={id}>Project</label>
	<div class="wrap">
		<Search size={16} class="icon" />
		<input
			bind:this={input}
			{id}
			type="text"
			role="combobox"
			aria-expanded={opened}
			aria-controls="{id}-list"
			aria-autocomplete="list"
			autocomplete="off"
			placeholder="Search project name or ID"
			value={opened ? query : current}
			readonly={options.length <= 1}
			oninput={(e) => {
				query = e.currentTarget.value;
				active = 0;
			}}
			onfocus={openList}
			onclick={() => !opened && openList()}
			onkeydown={onKey}
			data-no-translate
		/>
		<ChevronDown size={16} class="chev" />
		{#if opened}
			<ul id="{id}-list" class="list" role="listbox">
				{#each matches as option, i (option.key)}
					<li role="option" aria-selected={option.value === $selectedSite}>
						<button
							type="button"
							class:active={i === active}
							class:current={option.value === $selectedSite}
							onmousedown={(e) => e.preventDefault()}
							onclick={() => choose(option)}
							data-no-translate={option.value !== ALL_SITES ? true : undefined}
						>
							{option.label}
						</button>
					</li>
				{:else}
					<li class="none">No matching project</li>
				{/each}
			</ul>
		{/if}
	</div>
</div>

<style>
	.picker {
		display: flex;
		flex-direction: column;
		gap: 6px;
		width: min(100%, 340px);
	}

	label {
		color: #ffffff;
		font-size: 12px;
		font-weight: 700;
	}

	.wrap {
		position: relative;
	}

	.wrap :global(.icon) {
		position: absolute;
		top: 50%;
		left: 11px;
		color: #258f82;
		transform: translateY(-50%);
		pointer-events: none;
	}

	.wrap :global(.chev) {
		position: absolute;
		top: 50%;
		right: 11px;
		color: #5d7186;
		transform: translateY(-50%);
		pointer-events: none;
	}

	input {
		width: 100%;
		min-height: 40px;
		padding: 8px 34px 8px 34px;
		border: 1px solid #cbdbe5;
		border-radius: 9px;
		background: #ffffff;
		color: #143b5a;
		font-size: 14px;
		font-weight: 600;
		text-overflow: ellipsis;
		box-sizing: border-box;
	}

	input:focus {
		outline: 2px solid var(--bm-cyan);
		outline-offset: 1px;
	}

	.list {
		position: absolute;
		top: calc(100% + 6px);
		right: 0;
		left: 0;
		z-index: 40;
		max-height: 320px;
		margin: 0;
		padding: 6px;
		overflow-y: auto;
		list-style: none;
		border: 1px solid #cbdbe5;
		border-radius: 10px;
		background: #ffffff;
		box-shadow: 0 16px 36px rgba(5, 32, 58, 0.24);
	}

	.list button {
		display: block;
		width: 100%;
		min-height: 36px;
		padding: 8px 10px;
		border: 0;
		border-radius: 7px;
		background: transparent;
		color: #143b5a;
		font-size: 13px;
		font-weight: 600;
		text-align: left;
	}

	.list button.active,
	.list button:hover:not(:disabled) {
		background: #e7f2f9;
	}

	.list button.current {
		color: #0876bd;
		font-weight: 800;
	}

	.none {
		padding: 10px;
		color: #5d7186;
		font-size: 13px;
	}

	@media (max-width: 767px) {
		.picker {
			width: 100%;
		}

		input {
			min-height: 44px;
			font-size: 16px;
		}
	}
</style>