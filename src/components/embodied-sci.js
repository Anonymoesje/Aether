import { ComponentModel, ComponentRegistry, COMPONENT_TYPES } from './registry.js';
import { EMBODIED_COEFFICIENTS } from '../config/constants.js';

/**
 * Green Software Foundation SCI:  M = TE × (TR / EL) × RS.
 * ComputeInstances supply durationMs + shareOfServer so the model stays
 * agnostic of Lambda-vs-EC2 specifics.
 */
export class SciEmbodiedModel extends ComponentModel {
    constructor(overrides = {}) {
        super({
            id: 'embodied-sci',
            name: 'SCI embodied (amortized)',
            componentType: COMPONENT_TYPES.EMBODIED,
            description:
                'Green Software Foundation SCI formula M = TE × (TR/EL) × RS. '
              + 'Amortizes manufacturing emissions over hardware lifetime.',
            constants: { ...EMBODIED_COEFFICIENTS, ...overrides },
        });
    }

    estimateDirectCo2Grams(usage) {
        const { serverEmbodiedKgCo2e, serverLifetimeHours } = this.constants;
        const durationH     = (usage.durationMs ?? 0) / 3_600_000;
        const shareOfServer = Math.max(0, Math.min(1, usage.shareOfServer ?? 0));
        const totalEmbodiedG = serverEmbodiedKgCo2e * 1000;        // kg → g
        return totalEmbodiedG * (durationH / serverLifetimeHours) * shareOfServer;
    }
}

/** Operational-only baseline. Matches the CCF default. */
export class IgnoreEmbodiedModel extends ComponentModel {
    constructor() {
        super({
            id: 'embodied-none',
            name: 'Excluded (operational only)',
            componentType: COMPONENT_TYPES.EMBODIED,
            description: 'Returns zero embodied CO2e. Matches CCF\'s operational-only output.',
        });
    }

    estimateDirectCo2Grams() { return 0; }
}

/**
 * User-supplied flat embodied figure, per invocation and/or per runtime hour.
 * Picks a published gCO2e number straight from a vendor disclosure or
 * procurement CSV without going through SCI amortization.
 */
export class StaticEmbodiedModel extends ComponentModel {
    constructor(overrides = {}) {
        super({
            id: 'embodied-static',
            name: 'Static constant (user-supplied)',
            componentType: COMPONENT_TYPES.EMBODIED,
            description:
                'Flat gCO2e per invocation and/or per runtime hour. '
              + 'Set both constants to 0 to disable embodied without switching models.',
            constants: {
                gCo2ePerInvocation: 0,
                gCo2ePerHour:       0,
                ...overrides,
            },
        });
    }

    estimateDirectCo2Grams(usage) {
        const { gCo2ePerInvocation, gCo2ePerHour } = this.constants;
        const durationH = (usage?.durationMs ?? 0) / 3_600_000;
        return (gCo2ePerInvocation || 0) + (gCo2ePerHour || 0) * durationH;
    }
}

ComponentRegistry.register(new SciEmbodiedModel(), { makeDefault: true });
ComponentRegistry.register(new IgnoreEmbodiedModel());
ComponentRegistry.register(new StaticEmbodiedModel());
