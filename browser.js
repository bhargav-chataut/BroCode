function secret() {
    return Array.from(crypto.getRandomValues(new Uint8Array(18)), n => n.toString(16).padStart(2, '0')).join('');
}
function readDevice(key) {
    try {
        return localStorage.getItem('brocode.' + key) || '';
    }
    catch {
        return '';
    }
}
function remember(key, value) {
    try {
        localStorage.setItem('brocode.' + key, value);
        return true;
    }
    catch {
        return false;
    }
}
async function sunsets(today) {
    const cache = readDevice('sunsets');
    if (cache)
        try {
            const { date, values } = JSON.parse(cache);
            if (date === today && typeof values?.[today] === 'number')
                return values;
        }
        catch { }
    // Only public city coordinates are needed. Do not send names, room IDs or device locations.
    const q = new URLSearchParams({ latitude: '31.3271', longitude: '-89.2903', daily: 'sunset', timezone: ZONE, timeformat: 'unixtime', forecast_days: '16' });
    const res = await fetch('https://api.open-meteo.com/v1/forecast?' + q, { referrerPolicy: 'no-referrer', credentials: 'omit', signal: AbortSignal.timeout(6000) });
    if (!res.ok)
        throw new Error();
    const daily = (await res.json()).daily;
    const values = {};
    for (const v of daily.sunset) {
        if (!Number.isFinite(v))
            continue;
        const { key, minute } = clock(new Date(v * 1000));
        if (Math.abs(minute - estimatedSunset(key)) <= 12)
            values[key] = minute;
    }
    if (!values[today])
        throw new Error();
    remember('sunsets', JSON.stringify({ date: today, values }));
    return values;
}
