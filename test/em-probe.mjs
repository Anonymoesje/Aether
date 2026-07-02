/**
 * Electricity Maps token + endpoint probe.
 *
 * Purpose: definitively answer "why does the experiment show the same
 * intensity for every time of day". Runs the real Electricity Maps API
 * against your token for a set of zones and timestamps and prints exactly
 * what comes back, so you can see whether the token returns distinct
 * per-hour values or rejects multi-zone / historical access.
 *
 * Usage (PowerShell):
 *   $env:ELECTRICITY_MAPS_TOKEN = "your-token"
 *   node test/em-probe.mjs
 *
 * Usage (bash):
 *   ELECTRICITY_MAPS_TOKEN=your-token node test/em-probe.mjs
 *
 * Optional args:
 *   node test/em-probe.mjs SE,IE,FR        # zones to probe
 *   node test/em-probe.mjs SE 2026-06-01   # zone + reference date
 *
 * What it checks, per zone:
 *   1. /carbon-intensity/latest          (does the token see this zone at all)
 *   2. /carbon-intensity/history         (last 24h hourly series)
 *   3. /carbon-intensity/past?datetime=  (specific historical hour)
 * and reports the value at 02:00 / 08:00 / 14:00 / 20:00 so you can see
 * whether they actually differ.
 */

const HOSTS = [
    'https://api.electricitymaps.com/v3',
    'https://api.electricitymap.org/v3',
];
const TOKEN = process.env.ELECTRICITY_MAPS_TOKEN || '';
const TIMES = ['02:00', '08:00', '14:00', '20:00'];

const argZones = (process.argv[2] || 'SE,IE,FR,DE').split(',').map(s => s.trim()).filter(Boolean);
const argDate  = process.argv[3] || todayMinusDays(1); // yesterday by default (fully settled data)

function todayMinusDays(n) {
    const d = new Date(Date.now() - n * 86400_000);
    return d.toISOString().slice(0, 10);
}

async function emFetch(path) {
    let lastErr;
    for (const host of HOSTS) {
        try {
            const res = await fetch(`${host}${path}`, { headers: { 'auth-token': TOKEN } });
            let body = {};
            try { body = await res.json(); } catch { /* non-json */ }
            if (res.ok) return { ok: true, body, host };
            const msg = body.message || body.error || `HTTP ${res.status}`;
            if (res.status === 401 || res.status === 403) {
                return { ok: false, status: res.status, msg, host };
            }
            lastErr = { ok: false, status: res.status, msg, host };
        } catch (err) {
            lastErr = { ok: false, status: 0, msg: err.message, host };
        }
    }
    return lastErr ?? { ok: false, status: 0, msg: 'unreachable' };
}

function historyPoints(body) {
    if (!body) return [];
    if (Array.isArray(body.history)) return body.history;
    if (Array.isArray(body.data))    return body.data;
    if (Array.isArray(body))         return body;
    return [];
}

function nearest(points, targetTs) {
    let best = null, bestDelta = Infinity;
    for (const p of points) {
        const t = Date.parse(p.datetime);
        if (!Number.isFinite(t)) continue;
        const d = Math.abs(t - targetTs);
        if (d < bestDelta) { bestDelta = d; best = p; }
    }
    return best;
}

async function probeZone(zone) {
    console.log(`\n=== ${zone} ===`);

    // 1. latest
    const latest = await emFetch(`/carbon-intensity/latest?zone=${encodeURIComponent(zone)}`);
    if (!latest.ok) {
        console.log(`  latest:  FAIL  status=${latest.status}  ${latest.msg}`);
        if (latest.status === 401 || latest.status === 403) {
            console.log('  -> token cannot access this zone (free tier is limited to your home zone).');
            return;
        }
    } else {
        const ci = latest.body.carbonIntensity ?? latest.body.data?.carbonIntensity;
        console.log(`  latest:  OK    ${ci} gCO2/kWh   @ ${latest.body.datetime ?? '?'}   host=${latest.host}`);
    }

    // 2. history (last 24h)
    const hist = await emFetch(`/carbon-intensity/history?zone=${encodeURIComponent(zone)}`);
    if (!hist.ok) {
        console.log(`  history: FAIL  status=${hist.status}  ${hist.msg}`);
    } else {
        const pts = historyPoints(hist.body);
        console.log(`  history: OK    ${pts.length} points`);
        if (pts.length) {
            const first = pts[0], last = pts[pts.length - 1];
            console.log(`           span ${first.datetime} .. ${last.datetime}`);
            // Show the nearest point to each requested wall-clock time today.
            const distinct = new Set();
            for (const t of TIMES) {
                const target = Date.parse(`${todayMinusDays(0)}T${t}:00`);
                const np = nearest(pts, target);
                const v = np ? Math.round(np.carbonIntensity) : null;
                distinct.add(v);
                console.log(`           ${t} -> ${v} gCO2/kWh  (nearest ${np?.datetime ?? '-'})`);
            }
            console.log(`           distinct values across the 4 times: ${distinct.size}`
                + (distinct.size === 1 ? '  <-- all identical, history may have collapsed to one point' : ''));
        }
    }

    // 3. past at a specific datetime
    const iso = `${argDate}T14:00:00Z`;
    const past = await emFetch(`/carbon-intensity/past?zone=${encodeURIComponent(zone)}&datetime=${encodeURIComponent(iso)}`);
    if (!past.ok) {
        console.log(`  past:    FAIL  status=${past.status}  ${past.msg}  (datetime ${iso})`);
        console.log('           note: arbitrary historical datetimes usually require a commercial plan.');
    } else {
        const ci = past.body.carbonIntensity ?? past.body.data?.carbonIntensity;
        console.log(`  past:    OK    ${ci} gCO2/kWh   @ ${past.body.datetime ?? iso}`);
    }
}

async function main() {
    console.log('Electricity Maps probe');
    console.log('======================');
    if (!TOKEN) {
        console.log('No ELECTRICITY_MAPS_TOKEN set. This probe needs your token.');
        console.log('PowerShell:  $env:ELECTRICITY_MAPS_TOKEN = "..."; node test/em-probe.mjs');
        console.log('bash:        ELECTRICITY_MAPS_TOKEN=... node test/em-probe.mjs');
        process.exit(1);
    }
    console.log(`token: ****${TOKEN.slice(-4)}   zones: ${argZones.join(', ')}   ref date for /past: ${argDate}`);
    for (const z of argZones) {
        // eslint-disable-next-line no-await-in-loop
        await probeZone(z);
    }
    console.log('\nInterpretation:');
    console.log('  - If only ONE zone returns latest=OK and the rest are 401/403, your token is');
    console.log('    free tier (single home zone). The 8-region experiment needs a commercial token.');
    console.log('  - If history=OK with >1 distinct values, live per-hour data works and the');
    console.log('    experiment will vary by time of day once the token reaches those zones.');
    console.log('  - If past=FAIL but history=OK, arbitrary-day selection is unavailable on your');
    console.log('    plan; use a reference date within the last 24h (today / yesterday).');
}

main().catch(e => { console.error(e); process.exit(1); });
