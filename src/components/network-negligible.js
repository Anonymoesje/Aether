import { ComponentModel, ComponentRegistry, COMPONENT_TYPES } from './registry.js';

/**
 * Per-byte intra-DC network energy treated as zero (Nedevschi et al., NSDI 2008).
 * Used as a contrast point against SWD 2023 and CCF.
 */
export class NegligibleNetworkModel extends ComponentModel {
    constructor() {
        super({
            id: 'network-negligible',
            name: 'Nedevschi (negligible)',
            componentType: COMPONENT_TYPES.NETWORK,
            description:
                'Treats intra-datacenter network energy as negligible (Nedevschi et al. NSDI 2008). '
              + 'Returns 0 kWh regardless of bytes transferred.',
            constants: { kwhPerGB: 0 },
        });
    }

    estimateEnergyKwh() { return 0; }
}

ComponentRegistry.register(new NegligibleNetworkModel());
