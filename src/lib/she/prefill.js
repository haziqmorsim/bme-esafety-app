import { get, writable } from 'svelte/store';

export const prefill = writable(null);

export function setPrefill(target, fields) {
	prefill.set({ target, fields: { ...fields }, at: Date.now() });
}

export function takePrefill(target) {
	const value = get(prefill);
	if (!value || value.target !== target) return null;
	prefill.set(null);
	return value.fields;
}