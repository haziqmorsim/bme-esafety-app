import { formatLocalDMY } from '$lib/hse/dates';

const MAX_SIDE = 1600;
const QUALITY = 0.78;
export const MAX_PHOTO_MB = 12;

function loadImage(src) {
	return new Promise((resolve, reject) => {
		const img = new Image();
		img.onload = () => resolve(img);
		img.onerror = () => reject(new Error('This file is not an image that can be opened.'));
		img.src = src;
	});
}

function canvasToBlob(canvas) {
	return new Promise((resolve, reject) => {
		canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not process the photo.'))), 'image/jpeg', QUALITY);
	});
}

function getPosition() {
	return new Promise((resolve) => {
		if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve(null);
		navigator.geolocation.getCurrentPosition(
			(p) => resolve(p.coords),
			() => resolve(null),
			{ timeout: 4000, maximumAge: 60000 }
		);
	});
}

function drawWatermark(ctx, w, h, lines) {
	const fs = Math.max(14, Math.round(w / 38));
	const band = fs * 3.9;
	ctx.fillStyle = 'rgba(5, 46, 86, 0.75)';
	ctx.fillRect(0, h - band, w, band);
	ctx.fillStyle = '#ffffff';
	ctx.font = `bold ${fs}px sans-serif`;
	lines.forEach((text, i) => ctx.fillText(text, 12, h - band + fs * 1.25 + i * fs * 1.2));
}

export async function renderPhoto(source, width, height, { watermark = false, site = '' } = {}) {
	const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
	const w = Math.max(1, Math.round(width * scale));
	const h = Math.max(1, Math.round(height * scale));
	const canvas = document.createElement('canvas');
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext('2d');
	ctx.drawImage(source, 0, 0, w, h);

	if (watermark) {
		const now = new Date();
		const coords = await getPosition();
		const gps = coords
			? `GPS ${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`
			: `GPS unavailable${site ? ' | Site: ' + site : ''}`;
		drawWatermark(ctx, w, h, [
			`${formatLocalDMY(now)}  ${now.toLocaleTimeString('en-MY')}`,
			gps,
			'Boilermech Sdn Bhd'
		]);
	}

	const blob = await canvasToBlob(canvas);
	return { blob, url: URL.createObjectURL(blob) };
}

export function isPdfFile(file) {
	return file?.type === 'application/pdf' || /\.pdf$/i.test(String(file?.name ?? ''));
}

export async function processFile(file, options = {}) {
	if (file && file.size > MAX_PHOTO_MB * 1024 * 1024) throw new Error(`${file.name} is larger than ${MAX_PHOTO_MB} MB.`);
	if (isPdfFile(file)) {
		const blob = file.type === 'application/pdf' ? file : new Blob([file], { type: 'application/pdf' });
		return { blob, url: URL.createObjectURL(blob), kind: 'pdf', name: file.name };
	}
	if (!file?.type?.startsWith('image/')) throw new Error(`${file?.name ?? 'File'} is not a photo or PDF.`);
	const src = URL.createObjectURL(file);
	try {
		const img = await loadImage(src);
		return await renderPhoto(img, img.naturalWidth || img.width, img.naturalHeight || img.height, options);
	} finally {
		URL.revokeObjectURL(src);
	}
}