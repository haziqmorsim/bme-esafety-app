import { writable, get } from 'svelte/store';
import { browser } from '$app/environment';
import DICT from '$lib/i18n-dict';

const KEY = 'bme-ui-language';

function initial() {
	if (!browser) return 'en';
	try {
		const v = localStorage.getItem(KEY);
		return v === 'ms' ? 'ms' : 'en';
	} catch {
		return 'en';
	}
}

export const language = writable(initial());

if (browser) {
	language.subscribe((v) => {
		try {
			localStorage.setItem(KEY, v);
		} catch {
			// storage blocked
		}
		document.documentElement.lang = v === 'ms' ? 'ms' : 'en';
	});
}

const LOOKUP = new Map(Object.entries(DICT).map(([k, v]) => [k.toLowerCase(), v]));

export function tr(text, lang = get(language)) {
	if (lang !== 'ms' || typeof text !== 'string' || !text.trim()) return text;
	const m = text.match(/^(\s*)(.*?)(\s*(?:[▾▸▼►*:]\s*)*)$/s);
	if (!m) return text;
	const core = m[2];
	let v = LOOKUP.get(core.toLowerCase());
	if (!v) {
		const n = core.match(/^(\d+(?:\.\d+)+\s+)(.*)$/);
		if (n && LOOKUP.has(n[2].toLowerCase())) v = n[1] + LOOKUP.get(n[2].toLowerCase());
	}
	if (!v) {
		const q = core.match(/^(.*?)\s*[—–]\s*(Mandatory|Optional)$/i);
		if (q && LOOKUP.has(q[1].toLowerCase())) v = `${LOOKUP.get(q[1].toLowerCase())} — ${LOOKUP.get(q[2].toLowerCase()) ?? q[2]}`;
	}
	return v ? m[1] + v + m[3] : text;
}

export function t(en, ms) {
	return get(language) === 'ms' ? ms : en;
}

const ATTRS = ['placeholder', 'title', 'aria-label'];
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE', 'NOSCRIPT']);

const textState = new WeakMap();
const attrState = new WeakMap();

function skipped(el) {
	for (let e = el; e && e !== document.body; e = e.parentElement) {
		if (SKIP_TAGS.has(e.tagName) || e.isContentEditable || e.hasAttribute?.('data-no-translate')) return true;
	}
	return false;
}

function applyText(node, lang) {
	const st = textState.get(node);
	const current = node.data;
	const source = st && current === st.shown ? st.source : current;
	const shown = lang === 'ms' ? tr(source, 'ms') : source;
	if (shown !== current) node.data = shown;
	if (shown !== source || st) textState.set(node, { source, shown });
}

function applyAttrs(el, lang) {
	let st = attrState.get(el);
	for (const name of ATTRS) {
		if (!el.hasAttribute(name)) continue;
		const current = el.getAttribute(name);
		const prev = st?.[name];
		const source = prev && current === prev.shown ? prev.source : current;
		const shown = lang === 'ms' ? tr(source, 'ms') : source;
		if (shown !== current) el.setAttribute(name, shown);
		if (shown !== source || prev) {
			st = st ?? {};
			st[name] = { source, shown };
		}
	}
	if (st) attrState.set(el, st);
}

function walk(root, lang) {
	if (!root) return;
	if (root.nodeType === Node.TEXT_NODE) {
		if (root.parentElement && !skipped(root.parentElement) && root.data.trim()) applyText(root, lang);
		return;
	}
	if (root.nodeType !== Node.ELEMENT_NODE || skipped(root)) return;
	applyAttrs(root, lang);
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
		acceptNode(n) {
			if (n.nodeType === Node.ELEMENT_NODE) {
				if (SKIP_TAGS.has(n.tagName) || n.isContentEditable || n.hasAttribute('data-no-translate')) {
					return NodeFilter.FILTER_REJECT;
				}
				return NodeFilter.FILTER_ACCEPT;
			}
			return n.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
		}
	});
	for (let n = walker.nextNode(); n; n = walker.nextNode()) {
		if (n.nodeType === Node.TEXT_NODE) applyText(n, lang);
		else applyAttrs(n, lang);
	}
}

export function startDomTranslation() {
	if (!browser) return () => {};
	let lang = get(language);
	let busy = false;
	const observer = new MutationObserver((list) => {
		if (busy) return;
		busy = true;
		try {
			for (const m of list) {
				if (m.type === 'characterData') {
					const node = m.target;
					if (node.parentElement && !skipped(node.parentElement)) applyText(node, lang);
				} else if (m.type === 'attributes') {
					if (!skipped(m.target)) applyAttrs(m.target, lang);
				} else {
					m.addedNodes.forEach((n) => walk(n, lang));
				}
			}
		} finally {
			observer.takeRecords();
			busy = false;
		}
	});
	const start = () =>
		observer.observe(document.body, {
			subtree: true,
			childList: true,
			characterData: true,
			attributes: true,
			attributeFilter: ATTRS
		});
	const unsub = language.subscribe((v) => {
		lang = v;
		observer.disconnect();
		walk(document.body, lang);
		start();
	});
	return () => {
		unsub();
		observer.disconnect();
	};
}