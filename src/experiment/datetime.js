// Build the datetime for an experiment cell. A future time falls back to
// the previous day at the same hour, since future grid data does not exist.
export function resolveCellDatetime(referenceDate, time, now = new Date()) {
    const [yyyy, mm, dd] = String(referenceDate).split('-').map(Number);
    const [hh, min]      = String(time).split(':').map(Number);
    let dt = new Date(yyyy, (mm ?? 1) - 1, dd ?? 1, hh ?? 0, min ?? 0, 0, 0);
    if (dt.getTime() > now.getTime() + 60_000) {
        dt = new Date(dt.getTime() - 86_400_000);
    }
    return dt;
}

/** True when (referenceDate, time) was rolled back to the previous day. */
export function wasRolledBack(referenceDate, time, now = new Date()) {
    const [yyyy, mm, dd] = String(referenceDate).split('-').map(Number);
    const [hh, min]      = String(time).split(':').map(Number);
    const raw = new Date(yyyy, (mm ?? 1) - 1, dd ?? 1, hh ?? 0, min ?? 0, 0, 0);
    return raw.getTime() > now.getTime() + 60_000;
}
