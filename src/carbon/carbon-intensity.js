import { ELECTRICITY_MAPS } from '../config/constants.js';

/**
 * Returns the grid carbon intensity in gCO2e/kWh for a region and timestamp.
 * Implementations may be static or fetched from a live provider.
 */
export class CarbonIntensityProvider {
    /** @param {string} region @param {Date} [timestamp] @returns {Promise<number>} gCO2/kWh */
    async getIntensity(_region, _timestamp = new Date()) {
        throw new Error('CarbonIntensityProvider.getIntensity() must be implemented');
    }
}

/** Fixed grid intensity. */
export class StaticCarbonIntensity extends CarbonIntensityProvider {
    constructor({ gramsPerKwh, label = 'Static' }) {
        super();
        this.gramsPerKwh = gramsPerKwh;
        this.label = label;
        this.id = 'static';
    }
    async getIntensity() { return this.gramsPerKwh; }
}

/**
 * Live grid intensity via the Electricity Maps API.
 *
 *   GET <baseUrl>/carbon-intensity/latest?zone=<zone>
 *   header: auth-token: <apiKey>
 *   response: { zone, carbonIntensity, datetime, ... }
 *
 * `baseUrl` defaults to the canonical paid host (api.electricitymaps.com).
 * Old keys issued against api.electricitymap.org keep working because both
 * hosts still resolve; override via config if needed.
 *
 * The provider degrades gracefully: on auth, network, parse or HTTP error
 * it returns the static fallback so a workflow run never aborts on a third-
 * party outage. `lastError` exposes the most recent failure for diagnostics.
 */
export class ElectricityMapsCarbonIntensity extends CarbonIntensityProvider {
    constructor({
        apiKey,
        zone,
        baseUrl              = ELECTRICITY_MAPS.baseUrl,
        fallbackGramsPerKwh  = ELECTRICITY_MAPS.fallbackGramsPerKwh,
    }) {
        super();
        this.apiKey  = apiKey;
        this.zone    = zone;
        this.baseUrl = baseUrl.replace(/\/$/, '');
        this.fallbackGramsPerKwh = fallbackGramsPerKwh;
        this.id    = 'electricity-maps';
        this.label = `Electricity Maps (${zone})`;
        this.lastError = null;
        this.lastResponse = null;
    }

    async getIntensity() {
        if (!this.apiKey) {
            this.lastError = 'no api key';
            return this.fallbackGramsPerKwh;
        }
        const url = `${this.baseUrl}${ELECTRICITY_MAPS.intensityPath}?zone=${encodeURIComponent(this.zone)}`;
        try {
            const res = await fetch(url, { headers: { 'auth-token': this.apiKey } });
            if (!res.ok) {
                this.lastError = `HTTP ${res.status}`;
                return this.fallbackGramsPerKwh;
            }
            const data = await res.json();
            this.lastResponse = data;
            const value = Number(data?.carbonIntensity);
            if (Number.isFinite(value)) {
                this.lastError = null;
                return value;
            }
            this.lastError = 'response missing carbonIntensity';
            return this.fallbackGramsPerKwh;
        } catch (err) {
            this.lastError = err.message || String(err);
            return this.fallbackGramsPerKwh;
        }
    }
}
