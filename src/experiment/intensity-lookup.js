// Per-cell grid intensity for the experiment runner. Static mode returns
// the region annual average. Live mode requires real data and throws on
// failure so the runner shows an error rather than inventing a number.
import { findRegionById } from '../data/regions.js';

export function createIntensityLookup({ emApi, mode = 'electricity-maps' } = {}) {
    return async function lookup({ regionId, datetime }) {
        const region = findRegionById(regionId);
        if (!region) throw new Error(`unknown region "${regionId}"`);

        if (mode === 'static' || !emApi) {
            return {
                gramsPerKwh: region.gridGCo2PerKwh,
                source:      'static-aws-regions',
                datetime:    datetime.toISOString(),
            };
        }

        const pt = await emApi.fetchHistoryPoint(region.emZone ?? regionId, datetime);
        if (Number.isFinite(pt?.gramsPerKwh)) return pt;
        throw new Error(`no live intensity for ${region.emZone ?? regionId} at this time`);
    };
}
