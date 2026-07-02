// Proxy to Electricity Maps v3. API key from ELECTRICITY_MAPS_TOKEN or
// x-em-token header.

const express = require('express');

const EM_HOSTS = [
    'https://api.electricitymaps.com/v3',
    'https://api.electricitymap.org/v3',
];

const TTL = { zones: 24 * 3600 * 1000, latest: 5 * 60 * 1000, history: 15 * 60 * 1000 };
const cache = new Map();

/** Map bundled zone keys to Electricity Maps API zone ids. */
const EM_ZONE_ALIASES = {
    AD: 'ES', CL: 'CL-SEN', 'CN-SCH': 'CN', CN: 'CN', 'ID-JW': 'SG', ID: 'SG',
    LI: 'CH', MC: 'FR', 'MX-CE': 'MX', MX: 'MX', 'NZ-NZN': 'NZ', NZ: 'NZ',
    'RU-EU': 'RU-AS', RU: 'RU-AS', SM: 'IT-NO', UA: 'PL', VA: 'IT-NO',
};

function resolveEmZone(zone) {
    return EM_ZONE_ALIASES[zone] || zone;
}

function getCache(key, ttl) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.t < ttl) return hit.v;
    return null;
}
function setCache(key, value) { cache.set(key, { v: value, t: Date.now() }); }

function parseIntensityPoint(data) {
    if (!data || typeof data !== 'object') return null;
    const src = Number.isFinite(data.carbonIntensity) ? data : data.data;
    if (!src || !Number.isFinite(src.carbonIntensity)) return null;
    return {
        zone:               src.zone ?? data.zone,
        carbonIntensity:    src.carbonIntensity,
        datetime:           src.datetime ?? null,
        isEstimated:        src.isEstimated,
        estimationMethod:   src.estimationMethod,
        emissionFactorType: src.emissionFactorType,
        updatedAt:          src.updatedAt,
        createdAt:          src.createdAt,
    };
}

function historyPoints(data) {
    if (!data) return [];
    if (Array.isArray(data.history)) return data.history;
    if (Array.isArray(data.data)) return data.data;
    if (Array.isArray(data)) return data;
    return [];
}

async function callEmPath(path, token) {
    if (!token) throw Object.assign(new Error('no electricity maps token'), { status: 401 });
    let lastErr;
    for (const host of EM_HOSTS) {
        try {
            const res = await fetch(`${host}${path}`, { headers: { 'auth-token': token } });
            let body = {};
            try { body = await res.json(); } catch { /* non-json */ }
            if (res.ok) return body;
            const msg = body.message || body.error || `HTTP ${res.status}`;
            if (res.status === 401 || res.status === 403) {
                throw Object.assign(new Error(`electricity maps auth failed: ${msg}`), { status: res.status });
            }
            lastErr = Object.assign(new Error(`${msg} (${host})`), { status: res.status });
        } catch (err) {
            lastErr = err;
            if (err.status === 401 || err.status === 403) throw err;
        }
    }
    throw lastErr ?? new Error('electricity maps unreachable');
}

function tokenFrom(req) {
    return req.header('x-em-token') || process.env.ELECTRICITY_MAPS_TOKEN || '';
}

function zonesFromReq(req) {
    const fromBody = req.body?.zones;
    if (Array.isArray(fromBody) && fromBody.length) {
        return fromBody.map((z) => String(z).trim()).filter(Boolean);
    }
    return String(req.query.zones || '').split(',').map((s) => s.trim()).filter(Boolean);
}

/** Cap parallel Electricity Maps calls so bulk endpoints stay reliable. */
async function mapConcurrent(items, limit, fn) {
    const results = new Array(items.length);
    let next = 0;
    async function worker() {
        while (next < items.length) {
            const i = next++;
            results[i] = await fn(items[i], i);
        }
    }
    const workers = Math.min(limit, items.length);
    await Promise.all(Array.from({ length: workers }, worker));
    return results;
}

/** Single point at `targetTs` — past endpoint first, then history scan. */
async function fetchIntensityAt(zone, targetTs, token) {
    const emZone = resolveEmZone(zone);
    if (Number.isFinite(targetTs)) {
        const iso = new Date(targetTs).toISOString();
        const hourKey = iso.slice(0, 13);
        const pastPaths = [
            `/carbon-intensity/past?zone=${encodeURIComponent(emZone)}&datetime=${encodeURIComponent(iso)}`,
            `/v4/carbon-intensity/past?zone=${encodeURIComponent(emZone)}&datetime=${encodeURIComponent(iso)}`,
        ];
        for (const path of pastPaths) {
            try {
                const key = `past:${token.slice(0, 6)}:${zone}:${hourKey}`;
                let data = getCache(key, TTL.history);
                if (!data) {
                    data = await callEmPath(path, token);
                    setCache(key, data);
                }
                const pt = parseIntensityPoint(data);
                if (pt) return { zone, ...pt };
            } catch (err) {
                if (err.status === 401 || err.status === 403) throw err;
            }
        }
    }

    const key = `history:${token.slice(0, 6)}:${zone}`;
    let data = getCache(key, TTL.history);
    if (!data) {
        const historyPaths = [
            `/carbon-intensity/history?zone=${encodeURIComponent(emZone)}`,
            `/v4/carbon-intensity/history?zone=${encodeURIComponent(emZone)}`,
        ];
        let loaded = false;
        for (const path of historyPaths) {
            try {
                data = await callEmPath(path, token);
                setCache(key, data);
                loaded = true;
                break;
            } catch (err) {
                if (err.status === 401 || err.status === 403) throw err;
            }
        }
        if (!loaded) throw new Error('no history data');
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
            if (delta < bestDelta) {
                bestDelta = delta;
                best = pt;
            }
        }
    }
    const g = Number(best.carbonIntensity);
    if (!Number.isFinite(g)) throw new Error('no intensity in history');
    return { zone, carbonIntensity: g, datetime: best.datetime ?? null };
}

async function bulkLatest(zones, token) {
    return mapConcurrent(zones, 12, async (zone) => {
        try {
            const emZone = resolveEmZone(zone);
            const key = `latest:${token.slice(0, 6)}:${zone}`;
            let data = getCache(key, TTL.latest);
            if (!data) {
                data = await callEmPath(`/carbon-intensity/latest?zone=${encodeURIComponent(emZone)}`, token);
                setCache(key, data);
            }
            const pt = parseIntensityPoint(data);
            if (!pt) return { zone, ok: false, error: 'missing carbonIntensity' };
            return { zone, ok: true, data: pt };
        } catch (err) {
            return { zone, ok: false, error: err.message, status: err.status };
        }
    });
}

async function bulkHistory(zones, targetTs, token) {
    return mapConcurrent(zones, 12, async (zone) => {
        try {
            const pt = await fetchIntensityAt(zone, targetTs, token);
            return { zone, ok: true, data: pt };
        } catch (err) {
            return { zone, ok: false, error: err.message, status: err.status };
        }
    });
}

module.exports = function electricityMapsRouter() {
    const router = express.Router();

    router.get('/status', async (req, res) => {
        const token = tokenFrom(req);
        const zone = String(req.query.zone || 'IE').trim();
        if (!token) {
            return res.json({ ok: false, reason: 'no_api_key', message: 'Add an Electricity Maps API key in Credentials.' });
        }
        try {
            const data = await callEmPath(`/carbon-intensity/latest?zone=${encodeURIComponent(zone)}`, token);
            const pt = parseIntensityPoint(data);
            if (!pt) {
                return res.json({ ok: false, reason: 'bad_response', message: 'API responded but carbonIntensity was missing.' });
            }
            res.json({
                ok: true,
                zone,
                carbonIntensity: pt.carbonIntensity,
                datetime: pt.datetime,
            });
        } catch (err) {
            res.json({
                ok: false,
                reason: err.status === 401 || err.status === 403 ? 'invalid_api_key' : 'error',
                status: err.status || 500,
                message: err.message,
            });
        }
    });

    router.get('/zones', async (req, res) => {
        try {
            const token = tokenFrom(req);
            const key = `zones:${token.slice(0, 6)}`;
            let data = getCache(key, TTL.zones);
            if (!data) {
                data = await callEmPath('/zones', token);
                setCache(key, data);
            }
            res.json(data);
        } catch (err) {
            res.status(err.status || 500).json({ error: err.message });
        }
    });

    router.get('/latest', async (req, res) => {
        try {
            const zone = String(req.query.zone || '').trim();
            if (!zone) return res.status(400).json({ error: 'zone is required' });
            const token = tokenFrom(req);
            const key = `latest:${token.slice(0, 6)}:${zone}`;
            let data = getCache(key, TTL.latest);
            if (!data) {
                data = await callEmPath(`/carbon-intensity/latest?zone=${encodeURIComponent(zone)}`, token);
                setCache(key, data);
            }
            res.json(data);
        } catch (err) {
            res.status(err.status || 500).json({ error: err.message, zone: req.query.zone });
        }
    });

    router.get('/level', async (req, res) => {
        try {
            const zone = resolveEmZone(String(req.query.zone || '').trim());
            if (!zone) return res.status(400).json({ error: 'zone is required' });
            const token = tokenFrom(req);
            const key = `level:${token.slice(0, 6)}:${zone}`;
            let data = getCache(key, TTL.latest);
            if (!data) {
                data = await callEmPath(`/carbon-intensity-level/latest?zone=${encodeURIComponent(zone)}`, token);
                setCache(key, data);
            }
            const row = Array.isArray(data?.data) ? data.data[0] : data;
            res.json({
                zone,
                level: row?.level ?? null,
                datetime: row?.datetime ?? null,
            });
        } catch (err) {
            res.status(err.status || 500).json({ error: err.message, zone: req.query.zone });
        }
    });

    router.get('/history', async (req, res) => {
        try {
            const zone = String(req.query.zone || '').trim();
            if (!zone) return res.status(400).json({ error: 'zone is required' });
            const token = tokenFrom(req);
            const key = `history:${token.slice(0, 6)}:${zone}`;
            let data = getCache(key, TTL.history);
            if (!data) {
                data = await callEmPath(`/carbon-intensity/history?zone=${encodeURIComponent(zone)}`, token);
                setCache(key, data);
            }
            res.json(data);
        } catch (err) {
            res.status(err.status || 500).json({ error: err.message, zone: req.query.zone });
        }
    });

    const handleBulk = async (req, res, mode) => {
        try {
            const zones = zonesFromReq(req);
            if (!zones.length) return res.status(400).json({ error: 'zones is required' });
            const token = tokenFrom(req);
            if (!token) return res.status(401).json({ error: 'no electricity maps token' });

            const targetTs = req.body?.datetime || req.query.datetime
                ? Date.parse(req.body?.datetime || req.query.datetime)
                : NaN;

            const results = mode === 'history'
                ? await bulkHistory(zones, targetTs, token)
                : await bulkLatest(zones, token);

            const okCount = results.filter((r) => r.ok).length;
            const authFail = results.some((r) => r.status === 401 || r.status === 403);
            res.json({
                results,
                meta: { okCount, total: zones.length, authFail },
            });
        } catch (err) {
            res.status(err.status || 500).json({ error: err.message });
        }
    };

    router.get('/bulk', (req, res) => handleBulk(req, res, 'latest'));
    router.post('/bulk', (req, res) => handleBulk(req, res, 'latest'));
    router.get('/bulk-history', (req, res) => handleBulk(req, res, 'history'));
    router.post('/bulk-history', (req, res) => handleBulk(req, res, 'history'));

    return router;
};
