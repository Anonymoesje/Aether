/**
 * Smoke-test Electricity Maps proxy bulk endpoints.
 * Run: node test/carbon-map-api.mjs
 * Requires server on config.serverUrl (default localhost:3001).
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAP_COVERAGE_ZONES } from '../src/ui/carbon-map/constants.js';

const configText = readFileSync(new URL('../src/config/config.js', import.meta.url), 'utf8');
const keyMatch = configText.match(/electricityMaps:\s*\{[^}]*apiKey:\s*["']([^"']+)["']/s);
const token = keyMatch?.[1] ?? process.env.ELECTRICITY_MAPS_TOKEN ?? '';
const base = 'http://localhost:3001';

if (!token) {
    console.error('carbon-map-api: no API key in config');
    process.exit(1);
}

const headers = { 'Content-Type': 'application/json', 'x-em-token': token };

async function postBulk(endpoint, zones, datetime = null) {
    const t0 = Date.now();
    const res = await fetch(`${base}/api/electricity-maps/${endpoint}`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ zones, datetime }),
    });
    const json = await res.json().catch(() => ({}));
    const ms = Date.now() - t0;
    if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
    const ok = (json.results ?? []).filter((r) => r?.ok).length;
    return { ok, total: zones.length, ms };
}

const sample = MAP_COVERAGE_ZONES.slice(0, 40);
const statusRes = await fetch(`${base}/api/electricity-maps/status?zone=IE`, { headers: { 'x-em-token': token } });
const status = await statusRes.json();
assert.equal(status.ok, true, `status failed: ${JSON.stringify(status)}`);

const live = await postBulk('bulk', sample);
console.log(`bulk live: ${live.ok}/${live.total} in ${live.ms}ms`);
assert.ok(live.ok >= sample.length * 0.8, 'bulk live success rate too low');

const ts = new Date(Date.now() - 6 * 3600_000).toISOString();
const hist = await postBulk('bulk-history', sample, ts);
console.log(`bulk-history: ${hist.ok}/${hist.total} in ${hist.ms}ms`);
assert.ok(hist.ok >= sample.length * 0.5, 'bulk-history success rate too low');

console.log('carbon-map-api: ok');
