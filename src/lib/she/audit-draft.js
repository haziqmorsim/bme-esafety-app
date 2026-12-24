const DB_NAME = 'bme-she-drafts';
const STORE = 'audits';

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

export async function saveAuditDraft(key, { photos, ...fields }) {
	const savedAt = new Date().toISOString();
	const files = Object.fromEntries(
		Object.entries(photos)
			.filter(([, list]) => list?.length)
			.map(([i, list]) => [i, list.map(({ blob, kind, name }) => ({ blob, kind, name }))])
	);
	await run('readwrite', (store) => store.put({ ...fields, photos: files, savedAt }, key));
	return savedAt;
}

export async function loadAuditDraft(key) {
	const draft = await run('readonly', (store) => store.get(key));
	if (!draft) return null;
	const photos = Object.fromEntries(
		Object.entries(draft.photos ?? {}).map(([i, list]) => [i, list.map((p) => ({ ...p, url: URL.createObjectURL(p.blob) }))])
	);
	return { ...draft, photos };
}

export function deleteAuditDraft(key) {
	return run('readwrite', (store) => store.delete(key));
}