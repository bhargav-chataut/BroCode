export const SUN = 1440;
export const MIN_TIME = 30;
export const ZONE = 'America/Chicago';
const central = new Intl.DateTimeFormat('en-US', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export function clock(when) {
    const parts = Object.fromEntries(central.formatToParts(when).map(({ type, value }) => [type, value]));
    return { key: [parts.year, parts.month, parts.day].join('-'), minute: 60 * Number(parts.hour) + Number(parts.minute) };
}
export function time(value, ampm = true) {
    if (value === SUN)
        return 'Sunset';
    return (Math.floor(value / 60) % 12 || 12) + ':' + String(value % 60).padStart(2, '0') + (ampm ? (value < 720 ? ' AM' : ' PM') : '');
}
// NOAA approximation for Hattiesburg, MS. Used immediately, including offline.
export function estimatedSunset(key) {
    const d = new Date(key + 'T12:00:00Z');
    const year = d.getUTCFullYear();
    const y0 = Date.UTC(year, 0, 1);
    const yLen = (Date.UTC(year + 1, 0, 1) - y0) / 86400000;
    const g = 2 * Math.PI * ((d.getTime() - y0) / 86400000) / yLen;
    const cos = Math.cos, sin = Math.sin, rad = Math.PI / 180;
    const decl = 0.006918 - 0.399912 * cos(g) + 0.070257 * sin(g) - 0.006758 * cos(2 * g) + 0.000907 * sin(2 * g) - 0.002697 * cos(3 * g) + 0.00148 * sin(3 * g);
    const eq = 229.18 * (0.000075 + 0.001868 * cos(g) - 0.032077 * sin(g) - 0.014615 * cos(2 * g) - 0.040849 * sin(2 * g));
    const lat = 31.3271 * rad;
    const angle = Math.acos((cos(90.833 * rad) - sin(lat) * sin(decl)) / (cos(lat) * cos(decl))) / rad;
    const utc = 720 + 4 * (89.2903 + angle) - eq;
    return clock(new Date(Date.parse(key + 'T00:00:00Z') + Math.round(utc) * 60000)).minute;
}
export function weekStart(now) {
    const { key, minute } = clock(now);
    const d = new Date(key + 'T12:00:00Z');
    const day = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - day + (day === 6 && minute > estimatedSunset(key) - 35 ? 7 : 0));
    return d.toISOString().slice(0, 10);
}
export function offset(key, n) {
    return new Date(Date.parse(key + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
}
export function buildDays(now, sunsets = {}, week = weekStart(now)) {
    const current = clock(now);
    const days = [];
    for (let i = 0; i < 7; i++) {
        const key = offset(week, i);
        const date = new Date(key + 'T12:00:00Z');
        const set = sunsets[key] || estimatedSunset(key);
        const earliest = key < current.key ? 1440 : key === current.key ? Math.max(720, Math.ceil((current.minute + 1) / 15) * 15) : 720;
        days.push({ key, index: date.getUTCDay(), weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][date.getUTCDay()], date: String(date.getUTCDate()), month: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][date.getUTCMonth()], set, earliest });
    }
    return days;
}
export function usual(set) {
    return [Math.max(900, Math.floor((set - 165) / 30) * 30), SUN];
}
export function span(range, day) {
    return [Math.max(day.earliest, range[0]), Math.min(day.set - 5, range[1])];
}
export const QUORUM = 12;
export const BACKUP = 8;
export const CARS = 2;
export function tier(m) {
    if (m.drivers.length < CARS)
        return 0;
    if (m.names.length >= QUORUM)
        return 2;
    return m.names.length >= BACKUP ? 1 : 0;
}
export function compare(a, b) {
    const level = tier(b) - tier(a);
    if (level)
        return level;
    // At the target, favor three cars. Extra vehicles beyond three do not
    // outweigh a bigger group or a longer window.
    const cars = Math.min(3, b.drivers.length) - Math.min(3, a.drivers.length);
    const players = b.names.length - a.names.length;
    return (tier(a) === 2 ? cars || players : players || cars) ||
        (b.to - b.from) - (a.to - a.from) || a.day.key.localeCompare(b.day.key) || a.from - b.from;
}
export const GOAL = 2;
export const openDay = (day) => day.earliest + MIN_TIME <= day.set - 5;
// Look for each day's best group with at least 30 shared minutes.
// A maximal interval starts at one of the players' arrival times.
export function bestMatches(days, people) {
    const matches = [];
    for (const day of days) {
        const windows = people.flatMap(p => {
            const range = p.schedule.days[day.key];
            if (!range)
                return [];
            const [start, end] = span(range, day);
            return end - start >= MIN_TIME ? [{ start, end, name: p.name, driver: !!p.schedule.cars?.includes(day.key) }] : [];
        });
        let best;
        for (const from of new Set(windows.map(w => w.start))) {
            const group = windows.filter(w => w.start <= from && w.end >= from + MIN_TIME);
            const to = Math.min(...group.map(w => w.end));
            const candidate = { day, from, to, names: group.map(w => w.name), drivers: group.filter(w => w.driver).map(w => w.name) };
            if (!best || compare(candidate, best) < 0)
                best = candidate;
        }
        if (best)
            matches.push(best);
    }
    return matches.sort(compare);
}

// Once confirmed, kickoff stays fixed even when availability changes.
export function attendance(slot, players) {
    const {date, from, to} = slot;
    const inTime = players.filter(p => {
        const hours = p.schedule.days[date];
        return hours && hours[0] <= from && hours[1] >= to;
    });
    return {
        names: inTime.map(p => p.name),
        drivers: inTime.filter(p => p.schedule.cars.includes(date)).map(p => p.name)
    };
}
