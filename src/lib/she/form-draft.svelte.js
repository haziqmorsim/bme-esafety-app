import { onDestroy, tick, untrack } from "svelte";
import { fromStore } from "svelte/store";
import { sheProfile } from "./context";

const DB_NAME = 'bme-form-drafts';
const STORE = 'drafts';
const DELAY = 800;
const MAX_AGE = 30 * 24 * 60 * 60 * 1000;

function openDb() {
    return new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') return reject(new Error('This browser cannot save drafts.'));
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

async function run(mode, action) {
    const db = await openDb();
    try {
        return await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE, mode);
            const request = action(tx.objectStore(STORE));
            tx.oncomplete = () => resolve(request.result);
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error);
        });
    } finally {
        db.close();
    }
}

let queue = Promise.resolve();
function enqueue(job) {
    const result = queue.then(job);
    queue = result.catch(() => {});
    return result;
}

const isFile = (value) => typeof Blob !== 'undefined' && value instanceof Blob;

function pack(value) {
    if (value === null || typeof value !== 'object' || isFile(value)) return value;
    if (Array.isArray(value)) return value.map(pack);
    const out = {};
    for (const [key, item] of Object.entries(value)) {
        if (item === undefined || typeof item === 'function' || (key === 'url' && isFile(value.blob))) continue;
        out[key] = pack(item);
    }
    return out;
}

function unpack(value) {
    if (value === null || typeof value !== 'object' || isFile(value)) return value;
    if (Array.isArray(value)) return value.map(unpack);
    const out = Object.fromEntries(Object.entries(value).map(([key, item]) => [key, unpack(item)]));
    if (isFile(value.blob)) out.url = URL.createObjectURL(value.blob);
    return out;
}

function digest(value) {
    return JSON.stringify(value, (_, item) => (isFile(item) ? `file:${item.name ?? ''}:${item.size}:${item.type}` : item));
}

export function createDraft(name, { read, restore, reset, enabled = () => true }) {
    const profile = fromStore(sheProfile);
    const wanted = $derived(profile.current?.id && profile.current.canSubmit !== false && enabled() ? `${profile.current.id}|${name}` : '');

    let savedAt = $state('');
    let restored = $state(false);
    let failed = $state(false);
    let loaded = $state(false);

    let key = '';
    let touched = false;
    let baseline = '';
    let stored = '';
    let latest = null;
    let timer = null;
    let version = 0;
    let settle = () => {};
    const ready = new Promise((resolve) => (settle = resolve));

    function cancel() {
        clearTimeout(timer);
        timer = null;
    }

    function save() {
        cancel();
        if (!key || !latest) return;
        const target = key;
        const current = version;
        const { value, mark } = latest;
        const time = new Date().toISOString();
        stored = mark;
        enqueue(() => run('readwrite', (store) => store.put({ value, savedAt: time }, target))).then(
            () => {
                if (current !== version) return;
                savedAt = time;
                failed = false;
            },
            () => {
                if (current !== version) return;
                stored = '';
                failed = true;
            }
        );
    }

    function flush() {
        if (timer) save();
    }

    function forget() {
        cancel();
        version += 1;
        touched = false;
        stored = '';
        latest = null;
        savedAt = '';
        restored = false;
        failed = false;
    }

    function remove(target) {
        return enqueue(() => run('readwrite', (store) => store.delete(target))).catch(() => {});
    }

    async function open(next) {
        flush();
        forget();
        key = next;
        loaded = false;
        if (!next) return;
        const current = version;
        const entry = await enqueue(() => run('readonly', (store) => store.get(next))).catch(() => null);
        if (current !== version || key !== next) return;
        baseline = digest(pack(read()));
        if (entry && Date.now() - Date.parse(entry.savedAt) > MAX_AGE) remove(next);
        else if (entry) {
            stored = digest(entry.value);
            restore(unpack(entry.value));
            savedAt = entry.savedAt;
            restored = true;
            touched = true;
        }
        loaded = true;
        settle();
    }

    function changed(value, mark) {
        if (!touched) {
            baseline = mark;
            return;
        }
        if (mark === stored) return cancel();
        if (mark === baseline) {
            const had = stored;
            cancel();
            stored = '';
            latest = null;
            if (had || savedAt) {
                version += 1;
                savedAt = '';
                restored = false;
                remove(key);
            }
            return;
        }
        latest = { value, mark };
        cancel();
        timer = setTimeout(save, DELAY);
    }

    $effect(() => {
        if (!loaded) return;
        const value = pack(read());
        const mark = digest(value);
        untrack(() => changed(value, mark));
    });

    $effect(() => {
        const onHide = () => document.visibilityState === 'hidden' && flush();
        document.addEventListener('visibilitychange', onHide);
        window.addEventListener('pagehide', flush);
        return () => {
            document.removeEventListener('visibilitychange', onHide);
            window.removeEventListener('pagehide', flush);
        };
    });

    onDestroy(flush);

    function clear() {
        const target = key;
        forget();
        return target ? remove(target) : Promise.resolve();
    }

    return {
        ready,
        get savedAt() {
            return savedAt;
        },
        get restored() {
            return restored;
        },
        get failed() {
            return failed;
        },
        touch() {
            touched = true;
        },
        track(node) {
            const mark = () => (touched = true);
            const events = ['input', 'change', 'click'];
            events.forEach((type) => node.addEventListener(type, mark, true));
            return {
                destroy() {
                    events.forEach((type) => node.removeEventListener(type, mark, true));
                }
            };
        },
        clear,
        async discard() {
            if (!confirm('Discard this draft? Everything entered in this form is removed.')) return;
            reset();
            await tick();
            await clear();
        }
    };
}