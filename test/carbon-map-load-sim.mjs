/**
 * Simulates client bulk + bulk-history load (same chunking as em-api.js).
 * Run: node test/carbon-map-load-sim.mjs
 */

import { readFileSync } from 'node:fs';
import { MAP_COVERAGE_ZONES } from '../src/ui/carbon-map/constants.js';

const BULK_CHUNK_SIZE = 40;
const configText = readFileSync(new URL('../src/config/config.js', import.meta.url), 'utf8');
const token = configText.match(/electricityMaps:\s*\{[^}]*apiKey:\s*["']([^"']+)["']/s)?.[1] ?? '';
const base = 'http://localhost:3001';
const headers = { 'Content-Type': 'application/json', 'x-em-token': token };

async function fetchAll(endpoint, datetime = null) {
    const t0 = Date.now();
    let ok = 0;
    for (let i = 0; i < MAP_COVERAGE_ZONES.length; i += BULK_CHUNK_SIZE) {
        const zones = MAP_COVERAGE_ZONES.slice(i, i + BULK_CHUNK_SIZE);
        const res = await fetch(`${base}/api/electricity-maps/${endpoint}`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
                zones,
                datetime: datetime instanceof Date ? datetime.toISOString() : datetime,
            }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
        ok += (json.results ?? []).filter((r) => r?.ok).length;
    }
    return { ok, total: MAP_COVERAGE_ZONES.length, ms: Date.now() - t0 };
}

const status = await fetch(`${base}/api/electricity-maps/status?zone=IE`, { headers: { 'x-em-token': token } }).then((r) => r.json());
if (!status.ok) {
    console.error('status:', status);
    process.exit(1);
}

const live = await fetchAll('bulk');
console.log(`live ${live.ok}/${live.total} in ${(live.ms / 1000).toFixed(1)}s`);

const ts = new Date(Date.now() - 6 * 3600_000);
const hist = await fetchAll('bulk-history', ts);
console.log(`history ${hist.ok}/${hist.total} in ${(hist.ms / 1000).toFixed(1)}s`);

if (hist.ms > 120_000) {
    console.error('FAIL: history exceeded client timeout');
    process.exit(1);
}
console.log('carbon-map-load-sim: ok');
