import { STATIC_INTENSITY_FALLBACK } from '../../data/carbon-intensity-fallback.js';
import { EU_ZONES, MAP_COVERAGE_SET, MAP_COVERAGE_ZONES } from './constants.js';

export class IntensityStore {
    constructor() {
        this.byZone = new Map();
        this.latest = new Map();
        // zone -> { renewablePct, carbonFreePct }. Populated lazily only
        // when the renewable ranking toggle is enabled.
        this.renewableByZone = new Map();
        this.emStatus = 'unknown';
        this.maxTs = null;
        this.dataSource = 'static';
        this.baseDataSource = 'static';
        this._seedStatic();
    }

    /** Store bulk power-mix results for the renewable ranking. */
    applyPowerMix(results) {
        for (const r of results ?? []) {
            if (r?.ok && Number.isFinite(r.renewablePercentage)) {
                this.renewableByZone.set(r.zone, {
                    renewablePct:  r.renewablePercentage,
                    carbonFreePct: r.carbonFreePercentage,
                });
            }
        }
    }

    hasRenewableData() { return this.renewableByZone.size > 0; }

    // Top zones by renewable share, shaped like ranked() so the UI reuses
    // the same rendering.
    rankedByRenewable({ euOnly = false, limit = 5 } = {}) {
        return [...this.renewableByZone.entries()]
            .filter(([z]) => MAP_COVERAGE_SET.has(z))
            .filter(([z]) => !euOnly || EU_ZONES.has(z))
            .filter(([, v]) => Number.isFinite(v.renewablePct))
            .sort((a, b) => b[1].renewablePct - a[1].renewablePct)
            .slice(0, limit)
            .map(([z, v]) => [z, { g: this.byZone.get(z)?.g, renewablePct: v.renewablePct }]);
    }

    _seedStatic() {
        for (const [zone, g] of Object.entries(STATIC_INTENSITY_FALLBACK)) {
            this.byZone.set(zone, { g, datetime: null, source: 'static' });
        }
    }

    resetStatic() {
        this._seedStatic();
    }

    usesApi() {
        return this.emStatus === 'ok'
            && [...this.byZone.values()].some((v) => v.source === 'live' || v.source === 'historical');
    }

    ranked({ euOnly = false, limit = 5, dirtiest = false } = {}) {
        let rows = [...this.byZone.entries()]
            .filter(([z, v]) => MAP_COVERAGE_SET.has(z) && Number.isFinite(v.g))
            .filter(([z]) => !euOnly || EU_ZONES.has(z));
        if (this.usesApi()) {
            rows = rows.filter(([, v]) => v.source === 'live' || v.source === 'historical');
        }
        rows.sort((a, b) => (dirtiest ? b[1].g - a[1].g : a[1].g - b[1].g));
        return rows.slice(0, limit);
    }

    // World and Europe mean and median at the displayed time. Skips the
    // Italy parent zone when its sub-zones are present to avoid double count.
    avgByRegion() {
        const apiMode = this.usesApi();
        const entries = [...this.byZone.entries()]
            .filter(([z, v]) => MAP_COVERAGE_SET.has(z) && Number.isFinite(v.g))
            .filter(([, v]) => !apiMode || v.source === 'live' || v.source === 'historical');

        const hasItalianSub = entries.some(([z]) => z.startsWith('IT-'));
        const dedup = entries.filter(([z]) => !(z === 'IT' && hasItalianSub));

        const world  = dedup.map(([, v]) => v.g);
        const europe = dedup.filter(([z]) => EU_ZONES.has(z)).map(([, v]) => v.g);

        return {
            world:  summarise(world),
            europe: summarise(europe),
        };
    }

    applyResults(results, source) {
        let newest = 0;
        let count = 0;
        for (const r of results ?? []) {
            if (!r?.ok || !r.data) continue;
            const g = Number(r.data.carbonIntensity);
            if (!Number.isFinite(g)) continue;
            const entry = {
                g,
                datetime: r.data.datetime,
                source,
                isEstimated: r.data.isEstimated,
                estimationMethod: r.data.estimationMethod,
                emissionFactorType: r.data.emissionFactorType,
                updatedAt: r.data.updatedAt,
            };
            this.byZone.set(r.zone, entry);
            if (source === 'live') this.latest.set(r.zone, entry);
            count++;
            const t = Date.parse(r.data.datetime || '');
            if (Number.isFinite(t) && t > newest) newest = t;
        }
        // Only live data advances maxTs, the slider "now" anchor. A
        // historical load must not drag it backward.
        if (newest > 0 && source === 'live') this.maxTs = new Date(newest);
        return count;
    }

    restoreLatest() {
        if (this.latest.size === 0) {
            this.dataSource = this.baseDataSource;
            return;
        }
        for (const [zone, entry] of this.latest) this.byZone.set(zone, entry);
        this.dataSource = this.baseDataSource;
    }

    statusLabel() {
        if (this.emStatus === 'no_key')      return 'static · add API key in Credentials';
        if (this.emStatus === 'invalid_key') return 'invalid API key · check Credentials';
        if (this.emStatus === 'offline')     return 'static · Electricity Maps unreachable';
        if (this.emStatus === 'error')       return 'electricity maps error';
        return 'static · Ember 2023';
    }

    async checkConnection(em, homeZone) {
        // We may have a proxy-side token even when the browser has none
        // (e.g. hosted with Lambda proxy). Don't short-circuit on hasKey().
        try {
            const json = await em.status(homeZone || 'IE');
            if (json.ok) {
                this.emStatus = 'ok';
                if (json.datetime) {
                    const t = Date.parse(json.datetime);
                    if (Number.isFinite(t)) this.maxTs = new Date(t);
                }
            } else if (json.reason === 'invalid_api_key') {
                this.emStatus = 'invalid_key';
            } else if (json.reason === 'no_api_key') {
                this.emStatus = 'no_key';
            } else {
                this.emStatus = 'error';
            }
        } catch {
            this.emStatus = 'offline';
        }
    }

    async loadLive(em, homeZone) {
        await this.checkConnection(em, homeZone);
        if (this.emStatus !== 'ok') {
            this.baseDataSource = this.statusLabel();
            this.dataSource = this.baseDataSource;
            return;
        }
        try {
            const results = await em.fetchAll('bulk');
            const n = this.applyResults(results, 'live');
            const via = em.getMode?.() === 'direct' ? ' · direct' : '';
            this.baseDataSource = n > 0
                ? `live · ${n}/${MAP_COVERAGE_ZONES.length} zones${via}`
                : 'live API ok · no zone data';
        } catch (err) {
            this.baseDataSource = err.message?.includes('invalid')
                ? 'invalid API key · check Credentials'
                : 'static · ember 2023';
        }
        this.dataSource = this.baseDataSource;
    }

    async loadHistory(em, ts, isStale, opts = {}) {
        if (this.emStatus !== 'ok') {
            this.dataSource = this.statusLabel();
            return false;
        }
        try {
            const results = await em.fetchAll('bulk-history', ts, opts);
            if (isStale()) return false;
            const n = this.applyResults(results, 'historical');
            const updated = new Set(
                (results ?? []).filter((r) => r?.ok && r.data).map((r) => r.zone),
            );
            for (const zone of MAP_COVERAGE_ZONES) {
                if (updated.has(zone)) continue;
                const g = STATIC_INTENSITY_FALLBACK[zone];
                if (Number.isFinite(g)) {
                    this.byZone.set(zone, { g, datetime: null, source: 'static' });
                }
            }
            const via = em.getMode?.() === 'direct' ? ' · direct' : '';
            this.dataSource = n > 0
                ? `historical · ${n}/${MAP_COVERAGE_ZONES.length} zones${via}`
                : 'no historical data for this time';
            return n > 0;
        } catch (err) {
            if (isStale()) return false;
            this.dataSource = err.message?.includes('invalid')
                ? 'invalid API key · check Credentials'
                : err.name === 'AbortError'
                    ? 'history fetch timed out'
                    : 'history fetch failed';
            return false;
        }
    }
}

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
