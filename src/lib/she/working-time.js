const pad = (n) => String(n).padStart(2, '0');

export const TIME_OPTIONS = Array.from({ length: 48 }, (_, i) => {
    const hour = Math.floor(i / 2);
    const minute = i % 2 ? '30' : '00';
    return { value: `${pad(hour)}:${minute}`, label: `${hour % 12 || 12}:${minute} ${hour < 12 ? 'AM' : 'PM'}` };
});

export const BREAK_OPTIONS = [0, 0.5, 1, 1.5, 2, 2.5, 3];

export const shortTime = (t) => String(t ?? '').slice(0, 5);

const minutes = (t) => {
    const [h, m] = shortTime(t).split(':').map(Number);
    return h * 60 + m;
};

export function workedHours(timeIn, timeOut, breakHours = 0) {
    if (!timeIn || !timeOut) return null;
    const span = (minutes(timeOut) - minutes(timeIn) + 1440) % 1440;
    return span / 60 - (Number(breakHours) || 0);
}

export const hoursText = (hours) => `${hours} ${hours === 1 ? 'Hour' : 'Hours'}`;

export function formatWorkingTime(timeIn, timeOut, breakHours = 0) {
    const hours = workedHours(timeIn, timeOut, breakHours);
    return hours === null ? '' : `${shortTime(timeIn)} - ${shortTime(timeOut)} (${hoursText(hours)})`;
}