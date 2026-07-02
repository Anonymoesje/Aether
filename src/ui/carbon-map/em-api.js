// Electricity Maps API adapter. Uses the Node proxy when reachable,
// otherwise calls the API directly from the browser. Both paths return
// the same shape. Mode is picked on the first status() call.
import { BULK_CHUNK_SIZE, MAP_COVERAGE_ZONES } from './constants.js';
import { Diagnostics } from '../diagnostics.js';

const EM_HOSTS = [
    'https://api.electricitymaps.com/v3',
    'https://api.electricitymap.org/v3',
];

// Map our zone keys to the closest zone the API actually serves. Mirror of
// the same table in server/routes/electricity-maps.js.
const EM_ZONE_ALIASES = {
    AD: 'ES', CL: 'CL-SEN', 'CN-SCH': 'CN', CN: 'CN', 'ID-JW': 'SG', ID: 'SG',
    LI: 'CH', MC: 'FR', 'MX-CE': 'MX', MX: 'MX', 'NZ-NZN': 'NZ', NZ: 'NZ',
    'RU-EU': 'RU-AS', RU: 'RU-AS', SM: 'IT-NO', UA: 'PL', VA: 'IT-NO',
};

const PROXY_PROBE_TIMEOUT_MS = 2_500;
const DIRECT_CONCURRENCY = 6;
const DIRECT_RATE_LIMIT_MS = 50;

function resolveEmZone(zone) { return EM_ZONE_ALIASES[zone] ?? zone; }

function parseIntensityPoint(data, fallbackZone) {
    if (!data || typeof data !== 'object') return null;
    const src = Number.isFinite(data.carbonIntensity) ? data : data.data;
    if (!src || !Number.isFinite(src.carbonIntensity)) return null;
    return {
        zone:               src.zone ?? data.zone ?? fallbackZone,
        carbonIntensity:    src.carbonIntensity,
        datetime:           src.datetime ?? null,
        isEstimated:        src.isEstimated,
        estimationMethod:   src.estimationMethod,
        emissionFactorType: src.emissionFactorType,
        updatedAt:          src.updatedAt,
    };
}

function historyPoints(data) {
    if (!data) return [];
    if (Array.isArray(data.history)) return data.history;
    if (Array.isArray(data.data))    return data.data;
    if (Array.isArray(data))         return data;
    return [];
}

/** Bounded-parallelism map. Avoids opening hundreds of sockets at once. */
async function mapConcurrent(items, limit, fn) {
    const out = new Array(items.length);
    let next = 0;
    async function worker() {
        while (next < items.length) {
            const i = next++;
            out[i] = await fn(items[i], i);
            // Small jitter between requests keeps us below EM's per-key
            // rate ceiling without serialising the whole fan-out.
            if (DIRECT_RATE_LIMIT_MS > 0) await sleep(DIRECT_RATE_LIMIT_MS);
        }
    }
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
    return out;
}
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

/** Fetch one EM v3 endpoint, trying both hosts, retrying transient errors. */
async function emFetch(path, apiKey, { signal } = {}) {
    let lastErr;
    for (const host of EM_HOSTS) {
        for (let attempt = 0; attempt < 3; attempt++) {
            try {
                const res = await fetch(`${host}${path}`, {
                    headers: { 'auth-token': apiKey },
                    signal,
                });
                let body = {};
                try { body = await res.json(); } catch { /* non-JSON */ }
                if (res.ok) return body;
                const msg = body.message || body.error || `HTTP ${res.status}`;
                if (res.status === 401 || res.status === 403) {
                    const err = new Error(`electricity maps auth failed: ${msg}`);
                    err.status = res.status;
                    throw err;
                }
                lastErr = Object.assign(new Error(`${msg} (${host})`), { status: res.status });
                // Retry rate-limit and server errors with a short backoff.
                if (res.status === 429 || res.status >= 500) {
                    await sleep(200 * (attempt + 1));
                    continue;
                }
                break;   // other 4xx (e.g. unknown zone) will not improve on retry
            } catch (err) {
                if (err.status === 401 || err.status === 403) throw err;
                if (err.name === 'AbortError') throw err;
                lastErr = err;
                await sleep(150 * (attempt + 1));
            }
        }
    }
    throw lastErr ?? new Error('electricity maps unreachable');
}

/** Race a promise against an abort timeout — used to give up quickly
 *  if the local proxy isn't running so we can switch to direct mode. */
function withTimeout(promise, ms) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), ms);
    return Promise.race([
        promise(ac.signal),
        new Promise((_, reject) => ac.signal.addEventListener('abort',
            () => reject(new Error('proxy probe timeout')), { once: true })),
    ]).finally(() => clearTimeout(timer));
}

export function createEmApi(getServerUrl, getEmApiKey) {
    /** 'unknown' | 'proxy' | 'direct' | 'unavailable' */
    let mode = 'unknown';
    /** Diagnostic visible to callers / tests. */
    let modeReason = 'not probed';

    const apiKey = () => getEmApiKey() || '';
    const hasKey = () => Boolean(apiKey());

    // Zones the API reports as non-existent. Recorded on first failure and
    // skipped afterwards so bulk fetches do not keep retrying them.
    const _deadZones = new Set();
    const isDeadZoneError = (msg) => typeof msg === 'string' && /does not exist/i.test(msg);

    // Cache of past lookups by zone and hour, so re-visiting a timeline
    // position is instant and one slide does not refetch the same hour.
    const _pastCache = new Map();
    const pastKey = (zone, ts) => `${zone}|${new Date(ts).toISOString().slice(0, 13)}`;

    // Probe the Node proxy once. If it answers like our proxy, use it,
    // otherwise call the API directly from the browser when a key is set.
    async function pickMode(zone = 'IE') {
        if (mode !== 'unknown') return mode;

        const url = `${getServerUrl()}/api/electricity-maps/status?zone=${encodeURIComponent(zone)}`;
        try {
            const res = await withTimeout((signal) => fetch(url, {
                headers: hasKey() ? { 'x-em-token': apiKey() } : {},
                signal,
            }), PROXY_PROBE_TIMEOUT_MS);

            // The hosted S3 origin returns 404 for /api paths, so only a
            // real 200 from the proxy counts as proxy mode.
            if (!res.ok) throw new Error(`proxy probe got HTTP ${res.status}`);

            const body = await res.json().catch(() => null);
            if (!body || typeof body !== 'object' || (!('ok' in body) && !('reason' in body))) {
                throw new Error('proxy probe got non-proxy response shape');
            }

            mode = 'proxy';
            modeReason = body.ok ? 'proxy ok' : `proxy reachable but EM said: ${body.reason ?? 'unknown'}`;
            return mode;
        } catch (err) {
            // No real proxy on the server. Fall back to direct calls IF
            // we have an API key (config.js or Credentials tab override).
            if (hasKey()) {
                mode = 'direct';
                modeReason = `no proxy (${err.message}) — direct browser → Electricity Maps`;
                return mode;
            }
            mode = 'unavailable';
            modeReason = `no proxy (${err.message}) and no API key in config`;
            return mode;
        }
    }

    function resetMode() { mode = 'unknown'; modeReason = 'not probed'; }
    function getMode()   { return mode; }
    function getModeReason() { return modeReason; }

    /* ─── proxy-mode implementations ─────────────────────────── */

    async function proxyStatus(zone) {
        const res = await fetch(
            `${getServerUrl()}/api/electricity-maps/status?zone=${encodeURIComponent(zone)}`,
            { headers: hasKey() ? { 'x-em-token': apiKey() } : {} },
        );
        return res.json();
    }
    async function proxyBulk(endpoint, zones, datetime, signal) {
        const res = await fetch(`${getServerUrl()}/api/electricity-maps/${endpoint}`, {
            method:  'POST',
            headers: { 'Content-Type': 'application/json', ...(hasKey() ? { 'x-em-token': apiKey() } : {}) },
            body:    JSON.stringify({
                zones,
                datetime: datetime instanceof Date ? datetime.toISOString() : datetime,
            }),
            signal,
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
        if (json.meta?.authFail) throw new Error('invalid electricity maps api key');
        return json.results ?? [];
    }
    async function proxyLevel(zone) {
        const res = await fetch(
            `${getServerUrl()}/api/electricity-maps/level?zone=${encodeURIComponent(zone)}`,
            { headers: hasKey() ? { 'x-em-token': apiKey() } : {} },
        );
        if (!res.ok) return null;
        return res.json();
    }

    /* ─── direct-mode implementations ────────────────────────── */

    async function directStatus(zone) {
        if (!hasKey()) {
            return { ok: false, reason: 'no_api_key', message: 'Add an Electricity Maps API key in Credentials.' };
        }
        try {
            const data = await emFetch(`/carbon-intensity/latest?zone=${encodeURIComponent(resolveEmZone(zone))}`, apiKey());
            const pt = parseIntensityPoint(data, zone);
            if (!pt) return { ok: false, reason: 'bad_response', message: 'API responded but carbonIntensity was missing.' };
            return { ok: true, zone, carbonIntensity: pt.carbonIntensity, datetime: pt.datetime };
        } catch (err) {
            return {
                ok:      false,
                reason:  err.status === 401 || err.status === 403 ? 'invalid_api_key' : 'error',
                status:  err.status || 500,
                message: err.message,
            };
        }
    }

    async function directBulkLatest(zones, signal) {
        const live = zones.filter((z) => !_deadZones.has(z));
        return mapConcurrent(live, DIRECT_CONCURRENCY, async (zone) => {
            try {
                if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
                const data = await emFetch(
                    `/carbon-intensity/latest?zone=${encodeURIComponent(resolveEmZone(zone))}`,
                    apiKey(),
                    { signal },
                );
                const pt = parseIntensityPoint(data, zone);
                if (!pt) return { zone, ok: false, error: 'missing carbonIntensity' };
                return { zone, ok: true, data: { ...pt, zone } };
            } catch (err) {
                if (isDeadZoneError(err.message)) _deadZones.add(zone);
                return { zone, ok: false, error: err.message, status: err.status };
            }
        });
    }

    // Cache of the 24h series per zone, for the history fallback below.
    const _historyCache = new Map();

    // Intensity for one zone at a past time. Tries the exact-hour "past"
    // endpoint first, then falls back to the nearest point in the 24h series.
    async function directHistoryPoint(zone, targetTs, signal) {
        const emZone = resolveEmZone(zone);

        if (Number.isFinite(targetTs)) {
            const ck = pastKey(emZone, targetTs);
            if (_pastCache.has(ck)) {
                const g = _pastCache.get(ck);
                return { zone, carbonIntensity: g.carbonIntensity, datetime: g.datetime };
            }
            const iso = new Date(targetTs).toISOString();
            try {
                const data = await emFetch(
                    `/carbon-intensity/past?zone=${encodeURIComponent(emZone)}&datetime=${encodeURIComponent(iso)}`,
                    apiKey(), { signal },
                );
                const pt = parseIntensityPoint(data, zone);
                if (pt && Number.isFinite(pt.carbonIntensity)) {
                    const out = { carbonIntensity: pt.carbonIntensity, datetime: pt.datetime ?? iso };
                    _pastCache.set(ck, out);
                    return { zone, ...out };
                }
            } catch (err) {
                // Auth failure means the token cannot reach this zone at
                // all -- propagate so the caller records the real reason
                // instead of silently dropping to a stale 24h point.
                if (err.status === 401 || err.status === 403) throw err;
                if (isDeadZoneError(err.message)) { _deadZones.add(zone); throw err; }
            }
        }

        let data = _historyCache.get(emZone);
        if (!data) {
            data = await emFetch(`/carbon-intensity/history?zone=${encodeURIComponent(emZone)}`, apiKey(), { signal });
            _historyCache.set(emZone, data);
        }
        const hist = historyPoints(data);
        if (!hist.length) throw new Error('no history data');
        let best = hist[hist.length - 1];
        if (Number.isFinite(targetTs)) {
            let bestDelta = Infinity;
            for (const pt of hist) {
                const t = Date.parse(pt.datetime);
                if (!Number.isFinite(t)) continue;
                const delta = Math.abs(t - targetTs);
                if (delta < bestDelta) { bestDelta = delta; best = pt; }
            }
        }
        const g = Number(best.carbonIntensity);
        if (!Number.isFinite(g)) throw new Error('no intensity in history');
        return { zone, carbonIntensity: g, datetime: best.datetime ?? null };
    }

    async function directBulkHistory(zones, datetime, signal) {
        const ts = datetime instanceof Date ? datetime.getTime()
                 : (typeof datetime === 'string' ? Date.parse(datetime) : NaN);
        const live = zones.filter((z) => !_deadZones.has(z));
        return mapConcurrent(live, DIRECT_CONCURRENCY, async (zone) => {
            try {
                if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
                const pt = await directHistoryPoint(zone, ts, signal);
                return { zone, ok: true, data: pt };
            } catch (err) {
                if (isDeadZoneError(err.message)) _deadZones.add(zone);
                return { zone, ok: false, error: err.message, status: err.status };
            }
        });
    }

    async function directLevel(zone) {
        try {
            const data = await emFetch(`/carbon-intensity-level/latest?zone=${encodeURIComponent(resolveEmZone(zone))}`, apiKey());
            const row = Array.isArray(data?.data) ? data.data[0] : data;
            return { zone, level: row?.level ?? null, datetime: row?.datetime ?? null };
        } catch {
            return null;
        }
    }

    /* ─── unified public surface ─────────────────────────────── */

    async function status(zone) {
        const m = await pickMode(zone || 'IE');
        if (m === 'proxy')  return proxyStatus(zone);
        if (m === 'direct') return directStatus(zone);
        return { ok: false, reason: 'no_api_key', message: 'No Electricity Maps proxy and no browser API key.' };
    }

    async function fetchAll(endpoint, datetime = null, { signal: outerSignal, timeoutMs } = {}) {
        await pickMode();
        const timeout = timeoutMs ?? 120_000;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeout);
        const onAbort = () => controller.abort();
        if (outerSignal) {
            if (outerSignal.aborted) controller.abort();
            else outerSignal.addEventListener('abort', onAbort, { once: true });
        }

        try {
            const out = [];
            for (let i = 0; i < MAP_COVERAGE_ZONES.length; i += BULK_CHUNK_SIZE) {
                if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
                const zones = MAP_COVERAGE_ZONES.slice(i, i + BULK_CHUNK_SIZE);

                if (mode === 'proxy') {
                    out.push(...await proxyBulk(endpoint, zones, datetime, controller.signal));
                } else if (mode === 'direct') {
                    const part = endpoint === 'bulk-history'
                        ? await directBulkHistory(zones, datetime, controller.signal)
                        : await directBulkLatest(zones, controller.signal);
                    out.push(...part);
                } else {
                    // No proxy, no key — leave the static fallback in
                    // place. The store will report 'no_key' status.
                    Diagnostics.warn('electricity-maps', 'No proxy and no API key; map shows static fallback only.', modeReason);
                    return [];
                }
            }
            // Summarise retrieval so any gaps are visible in the debug log.
            const ok   = out.filter(r => r.ok).length;
            const fail = out.length - ok;
            if (fail > 0) {
                const sample = out.filter(r => !r.ok).slice(0, 5)
                    .map(r => `${r.zone}:${r.error ?? r.status ?? '?'}`).join(', ');
                Diagnostics.warn('electricity-maps',
                    `${endpoint}: ${ok}/${out.length} zones OK, ${fail} failed (${mode} mode).`,
                    `e.g. ${sample}`);
            } else {
                Diagnostics.info('electricity-maps', `${endpoint}: all ${ok} zones OK (${mode} mode).`);
            }
            return out;
        } finally {
            clearTimeout(timer);
            if (outerSignal) outerSignal.removeEventListener('abort', onAbort);
        }
    }

    async function fetchLevel(zone) {
        const m = await pickMode(zone);
        if (m === 'proxy')  return proxyLevel(zone);
        if (m === 'direct') return directLevel(zone);
        return null;
    }

    /**
     * Single-zone intensity nearest to `datetime`. Used by the experiment
     * runner where the matrix is `(region, time)` pairs -- one lookup per
     * cell, not a bulk fetchAll. Returns the same shape regardless of mode.
     *   { gramsPerKwh, datetime, source }
     * `source` is 'electricity-maps-history' on success and 'static-fallback'
     * if the caller wants to handle a thrown error themselves (we just throw).
     */
    async function fetchHistoryPoint(zone, datetime) {
        const m = await pickMode(zone);
        const ts = datetime instanceof Date ? datetime.getTime()
                 : (typeof datetime === 'string' ? Date.parse(datetime) : NaN);
        if (!Number.isFinite(ts)) throw new Error('datetime is not parseable');

        if (m === 'proxy') {
            // Reuse the bulk endpoint with a single zone -- the proxy already
            // optimises this path and we keep one code path on the server.
            const out = await proxyBulk('bulk-history', [zone], new Date(ts));
            const row = out?.[0];
            if (!row?.ok) throw new Error(row?.error || 'proxy history failed');
            return {
                gramsPerKwh: Number(row.data.carbonIntensity),
                datetime:    row.data.datetime ?? new Date(ts).toISOString(),
                source:      'electricity-maps-history',
            };
        }
        if (m === 'direct') {
            const pt = await directHistoryPoint(zone, ts);
            return {
                gramsPerKwh: pt.carbonIntensity,
                datetime:    pt.datetime ?? new Date(ts).toISOString(),
                source:      'electricity-maps-history',
            };
        }
        throw new Error(`electricity maps unavailable (${modeReason})`);
    }

    // Power generation mix for one zone. Returns null when unavailable.
    async function fetchPowerBreakdown(zone) {
        const m = await pickMode(zone);
        if (m !== 'direct' && m !== 'proxy') return null;
        const emZone = resolveEmZone(zone);
        try {
            const data = await emFetch(
                `/power-breakdown/latest?zone=${encodeURIComponent(emZone)}`,
                apiKey(),
            );
            return parsePowerBreakdown(data);
        } catch {
            return null;
        }
    }

    // Per-zone cache of the /power-breakdown/history payload. A scrub of
    // the timeline only fetches the 24h series once per zone and reads
    // hourly points out of it. The structure mirrors _historyCache for
    // carbon intensity.
    const _powerBreakdownHistoryCache = new Map();

    // Power breakdown at or near the target timestamp. Tries /past first
    // for the exact hour, then /history (last 24h, cached per zone) for
    // the nearest hourly point. Returns the same shape as
    // fetchPowerBreakdown or null.
    async function fetchPowerBreakdownAt(zone, targetTs) {
        if (!Number.isFinite(targetTs)) return fetchPowerBreakdown(zone);
        const m = await pickMode(zone);
        if (m !== 'direct' && m !== 'proxy') return null;
        const emZone = resolveEmZone(zone);

        try {
            const iso = new Date(targetTs).toISOString();
            try {
                const data = await emFetch(
                    `/power-breakdown/past?zone=${encodeURIComponent(emZone)}&datetime=${encodeURIComponent(iso)}`,
                    apiKey(),
                );
                const pt = parsePowerBreakdown(data);
                if (pt) return pt;
            } catch (err) {
                if (err.status === 401 || err.status === 403) {
                    // free tier may reject /past, use /history instead
                } else if (err.status && err.status !== 404) {
                    throw err;
                }
            }

            let data = _powerBreakdownHistoryCache.get(emZone);
            if (!data) {
                data = await emFetch(
                    `/power-breakdown/history?zone=${encodeURIComponent(emZone)}`,
                    apiKey(),
                );
                _powerBreakdownHistoryCache.set(emZone, data);
            }
            const hist = historyPoints(data);
            if (!hist.length) return null;
            let best = hist[hist.length - 1];
            let bestDelta = Infinity;
            for (const pt of hist) {
                const t = Date.parse(pt.datetime);
                if (!Number.isFinite(t)) continue;
                const delta = Math.abs(t - targetTs);
                if (delta < bestDelta) { bestDelta = delta; best = pt; }
            }
            return parsePowerBreakdown(best);
        } catch {
            return null;
        }
    }

    /**
     * Bulk power mix for ranking the greenest zones by renewable share.
     * One call per zone (Electricity Maps has no bulk power endpoint), run
     * with the same concurrency cap as the other bulk fetches. Returns
     * [{ zone, ok, renewablePercentage, carbonFreePercentage }]. Heavy, so
     * the caller fetches it lazily (only when the renewable toggle is on)
     * and caches the result for the session.
     */
    async function fetchAllPowerBreakdown(zones, { signal } = {}) {
        await pickMode();
        const list = Array.isArray(zones) && zones.length ? zones : MAP_COVERAGE_ZONES;
        const out = await mapConcurrent(list, DIRECT_CONCURRENCY, async (zone) => {
            try {
                if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
                const data = await emFetch(
                    `/power-breakdown/latest?zone=${encodeURIComponent(resolveEmZone(zone))}`,
                    apiKey(), { signal },
                );
                const pt = parsePowerBreakdown(data);
                if (!pt) return { zone, ok: false };
                return {
                    zone, ok: true,
                    renewablePercentage:  pt.renewablePercentage,
                    carbonFreePercentage: pt.carbonFreePercentage,
                };
            } catch (err) {
                return { zone, ok: false, error: err.message, status: err.status };
            }
        });
        const ok = out.filter(r => r.ok).length;
        Diagnostics.info('electricity-maps', `power mix: ${ok}/${out.length} zones OK`);
        return out;
    }

    return {
        status,
        fetchAll,
        fetchLevel,
        fetchHistoryPoint,
        fetchPowerBreakdown,
        fetchPowerBreakdownAt,
        fetchAllPowerBreakdown,
        hasKey,
        getMode,
        getModeReason,
        resetMode,
    };
}

// Roll the API fuel-type breakdown into six display groups. Returns null
// if it cannot be parsed. Negative values are clamped to zero.
function parsePowerBreakdown(data) {
    const src = data?.powerConsumptionBreakdown
              ?? data?.powerProductionBreakdown
              ?? null;
    if (!src || typeof src !== 'object') return null;
    const clamp = (v) => Math.max(0, Number(v) || 0);
    const byType = {
        solar:    clamp(src.solar),
        wind:     clamp(src.wind),
        hydro:    clamp(src.hydro) + clamp(src['hydro discharge']),
        nuclear:  clamp(src.nuclear),
        fossil:   clamp(src.coal) + clamp(src.gas) + clamp(src.oil),
        other:    clamp(src.biomass) + clamp(src.geothermal) + clamp(src.unknown)
                + clamp(src['battery discharge']),
    };
    const total = Object.values(byType).reduce((s, v) => s + v, 0);
    if (total <= 0) return null;
    const groups = Object.fromEntries(
        Object.entries(byType).map(([k, v]) => [k, (v / total) * 100]),
    );
    // Carbon-free counts renewables plus nuclear. Renewable excludes it.
    // The API fields are used when present, otherwise derived.
    const renewablePercentage = Number.isFinite(data?.renewablePercentage)
        ? data.renewablePercentage
        : groups.solar + groups.wind + groups.hydro + groups.other;
    const carbonFreePercentage = Number.isFinite(data?.fossilFreePercentage)
        ? data.fossilFreePercentage
        : renewablePercentage + groups.nuclear;
    return {
        groups,
        total,
        datetime: data?.datetime ?? null,
        renewablePercentage,
        carbonFreePercentage,
    };
}
