// World and Europe grid-intensity averages per experiment time, shown as
// footer rows. Falls back to static region averages when EM is unavailable.
import { EU_ZONES, MAP_COVERAGE_ZONES } from '../ui/carbon-map/constants.js';
import { AWS_REGIONS }                  from '../data/regions.js';
import { resolveCellDatetime }          from './datetime.js';

const EU_SET     = EU_ZONES;
const WORLD_LIST = MAP_COVERAGE_ZONES;

function summarise(values) {
    if (!values.length) return { mean: null, median: null, count: 0 };
    const sum = values.reduce((s, v) => s + v, 0);
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2
        ? sorted[mid]
        : (sorted[mid - 1] + sorted[mid]) / 2;
    return { mean: sum / values.length, median, count: values.length };
}

function staticFallback() {
    // Region annual averages, used when EM is unreachable. Flat across time.
    const world = AWS_REGIONS.map(r => r.gridGCo2PerKwh).filter(Number.isFinite);
    const euRegions = AWS_REGIONS.filter(r =>
        r.emZone && EU_SET.has(r.emZone));
    const europe = euRegions.map(r => r.gridGCo2PerKwh).filter(Number.isFinite);
    return {
        world:  summarise(world),
        europe: summarise(europe),
        source: 'static',
    };
}

// Returns a map keyed by ISO datetime to { world, europe, source }.
export async function createAggregateBaselines({ emApi, times, referenceDate, signal }) {
    const out = {};
    if (!emApi || !Array.isArray(times) || !times.length) return out;

    for (const time of times) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        const dt = resolveCellDatetime(referenceDate, time);
        const iso = dt.toISOString();

        let agg = staticFallback();
        try {
            const rows = await emApi.fetchAll('bulk-history', dt, { signal, timeoutMs: 60_000 });
            const valid = (rows ?? [])
                .filter(r => r?.ok && Number.isFinite(Number(r.data?.carbonIntensity)))
                .map(r => ({ zone: r.zone, g: Number(r.data.carbonIntensity) }));
            if (valid.length) {
                const hasItalianSub = valid.some(v => v.zone.startsWith('IT-'));
                const dedup = valid.filter(v => !(v.zone === 'IT' && hasItalianSub));
                agg = {
                    world:  summarise(dedup.map(v => v.g)),
                    europe: summarise(dedup.filter(v => EU_SET.has(v.zone)).map(v => v.g)),
                    source: 'electricity-maps-history',
                };
            }
        } catch { /* use static averages */ }
        out[iso] = agg;
    }
    return out;
}
