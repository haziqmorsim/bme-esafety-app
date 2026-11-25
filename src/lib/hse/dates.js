const MYT_OFFSET_MS = 8 * 60 * 60 * 1000;
const pad = (n) => String(n).padStart(2, '0');

export function isIsoDate(value) {
    return /^\d{4}-\d{2}-\d{2}(?:$|[T ])/.test(String(value ?? ''));
}

export function toIsoDate(value) {
    const text = String(value ?? '').trim();
    if (!text) return '';
    let y;
    let m;
    let d;
    let hit = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(text);
    if (hit) [, d, m, y] = hit;
    else if ((hit = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/.exec(text))) [, y, m, d] = hit;
    else return '';
    const date = new Date(Date.UTC(+y, +m - 1, +d));
    if (date.getUTCFullYear() !== +y || date.getUTCMonth() !== +m - 1 || date.getUTCDate() !== +d) return '';
    return `${y}-${pad(+m)}-${pad(+d)}`;
}

export function formatDMY(value) {
    if (value === null || value === '') return '';
    const text = String(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return `${text.slice(8, 10)}-${text.slice(5, 7)}-${text.slice(0, 4)}`;
    if (isIsoDate(text)) {
        const time = new Date(text).getTime();
        if (Number.isNaN(time)) return text;
        const d = new Date(time + MYT_OFFSET_MS);
        return `${pad(d.getUTCDate())}-${pad(d.getUTCMonth() + 1)}-${d.getUTCFullYear()}`;
    }
    return text;
}

export function formatDMYTime(value, seconds = false) {
    if (value === null || value === '') return '';
    const time = new Date(value).getTime();
    if (Number.isNaN(time)) return String(value);
    const d = new Date(time + MYT_OFFSET_MS);
    const hm = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}${seconds ? ':' + pad(d.getUTCSeconds()) : ''}`;
    return `${pad(d.getUTCDate())}-${pad(d.getUTCMonth() + 1)}-${d.getUTCFullYear()} ${hm}`;
}

export function formatLocalDMY(date = new Date()) {
    return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()}`;
}

export function shortDM(iso) {
    const t = String(iso ?? '');
    return t.length >= 10 ? `${t.slice(8, 10)}-${t.slice(5, 7)}` : t;
}

export function monthMY(ym) {
    const t = String(ym ?? '');
    return /^\d{4}-\d{2}$/.test(t) ? `${t.slice(5, 7)}-${t.slice(0, 4)}` : t;
}

export function formatDMYLocal(value) {
    const t = String(value ?? '');
    const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/.exec(t);
    return m ? `${formatDMY(m[1])} ${m[2]}:${m[3]}` : '';
}

export function toIsoLocal(text) {
    const m = /^(\d{2}-\d{2}-\d{4}) (\d{2}):(\d{2})$/.exec(String(text ?? '').trim());
    if (!m) return '';
    const iso = toIsoDate(m[1]);
    if (!iso || +m[2] > 23 || +m[3] > 59) return '';
    return `${iso}T${m[2]}:${m[3]}`;
}