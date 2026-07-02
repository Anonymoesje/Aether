import { ComponentModel, ComponentRegistry, COMPONENT_TYPES } from './registry.js';
import { NETWORK_COEFFICIENTS } from '../config/constants.js';

// Decimal GB (10^9). Both SWD 2023 and CCF publish their coefficients per
// decimal GB of data transferred (matching network/bandwidth conventions),
// NOT per GiB, so we must not divide by 2^30.
const BYTES_PER_GB = 1_000_000_000;

/**
 * Sustainable Web Design 2023 network energy coefficient:
 * end-to-end (operational + network infra) per transferred GB.
 *
 * Usage record:
 *   { bytes }
 */
export class SwdNetworkModel extends ComponentModel {
    constructor(overrides = {}) {
        super({
            id: 'network-swd',
            name: `SWD 2023 (${NETWORK_COEFFICIENTS.swd2023KwhPerGB} kWh/GB)`,
            componentType: COMPONENT_TYPES.NETWORK,
            description: 'Sustainable Web Design 2023 end-to-end network intensity per transferred GB.',
            constants: { kwhPerGB: NETWORK_COEFFICIENTS.swd2023KwhPerGB, ...overrides },
        });
    }

    estimateEnergyKwh(usage) {
        const gb = (usage.bytes ?? 0) / BYTES_PER_GB;
        return gb * this.constants.kwhPerGB;
    }
}

/**
 * Cloud Carbon Footprint / Teads network coefficient: much lower (data-center-
 * to-edge only). Useful for comparisons.
 */
export class CcfNetworkModel extends ComponentModel {
    constructor(overrides = {}) {
        super({
            id: 'network-ccf',
            name: `CCF / Teads (${NETWORK_COEFFICIENTS.ccfKwhPerGB} kWh/GB)`,
            componentType: COMPONENT_TYPES.NETWORK,
            description: 'Data-center egress only. Useful when edge/client transport is excluded.',
            constants: { kwhPerGB: NETWORK_COEFFICIENTS.ccfKwhPerGB, ...overrides },
        });
    }

    estimateEnergyKwh(usage) {
        const gb = (usage.bytes ?? 0) / BYTES_PER_GB;
        return gb * this.constants.kwhPerGB;
    }
}

ComponentRegistry.register(new SwdNetworkModel(), { makeDefault: true });
ComponentRegistry.register(new CcfNetworkModel());
