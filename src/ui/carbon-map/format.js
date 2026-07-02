// Re-export from the shared formatting module so existing imports keep
// working. Sub-gram precision (mg / μg) lives in src/carbon/format.js.
export { formatGrams, formatKwh, formatGperKwh } from '../../carbon/format.js';

/**
 * Render a Date in the user's local timezone. `withZone` appends the short
 * timezone abbreviation (e.g. "CEST", "EDT") so it is unambiguous that the
 * value is local, not UTC. Electricity Maps returns UTC ISO strings, so
 * `new Date(iso)` parses to absolute time and `toLocaleString` handles the
 * local conversion -- no manual offset math needed.
 */
export function formatTime(d, { withZone = false } = {}) {
    // Force 24-hour clock everywhere (matches the matrix headers like
    // "14:30" and avoids locale-driven "2:30 PM" drift on en-US clients).
    const base = d.toLocaleString(undefined, {
        dateStyle: 'short',
        timeStyle: 'short',
        hour12: false,
    });
    if (!withZone) return base;
    try {
        const tz = new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' })
            .formatToParts(d).find(p => p.type === 'timeZoneName')?.value;
        return tz ? `${base} ${tz}` : base;
    } catch {
        return base;
    }
}

/** "5m ago", "2h ago", "Y'day". Returns "" for ages < 1 min so the caller
 *  can render "just now" or hide the chip. */
export function formatAge(d, now = new Date()) {
    const ms = now.getTime() - d.getTime();
    if (!Number.isFinite(ms) || ms < 60_000) return '';
    const m = Math.round(ms / 60_000);
    if (m < 60) return `${m}m ago`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h}h ago`;
    const days = Math.round(h / 24);
    return `${days}d ago`;
}

export function clampPct(p) {
    return Math.max(0, Math.min(100, Number.isFinite(p) ? p : 0));
}

export function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
}

const SHORT_NAMES = {
    'United States of America': 'USA',
    'Russian Federation': 'Russia',
    'Democratic Republic of the Congo': 'DR Congo',
    'Republic of the Congo': 'Rep. Congo',
    'United Kingdom': 'UK',
    'United Arab Emirates': 'UAE',
};

export function shortenName(name) {
    return SHORT_NAMES[name] ?? name;
}
