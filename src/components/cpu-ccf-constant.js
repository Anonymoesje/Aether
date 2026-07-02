import { ComponentModel, ComponentRegistry, COMPONENT_TYPES } from './registry.js';
import { CPU_COEFFICIENTS } from '../config/constants.js';

/**
 * CCF fallback: 50% fixed server utilization when measurements are missing.
 * Useful for quantifying how much that assumption skews the estimate.
 */
export class CcfConstantUtilCPUModel extends ComponentModel {
    constructor({ assumedUtilizationPercent = 50, ...overrides } = {}) {
        super({
            id: 'cpu-ccf-constant',
            name: `CCF fallback (${assumedUtilizationPercent}% static util)`,
            componentType: COMPONENT_TYPES.CPU,
            description:
                'Cloud Carbon Footprint fallback: assumes a fixed CPU utilization when real '
              + 'utilization is unknown. Ignores telemetry.cpuPercent.',
            constants: { ...CPU_COEFFICIENTS, assumedUtilizationPercent, ...overrides },
        });
    }

    estimateEnergyKwh(usage) {
        const { idleWattsPerVCpu, maxWattsPerVCpu, assumedUtilizationPercent } = this.constants;
        const vCPUs     = usage.vCPUs ?? 1;
        const durationH = (usage.durationMs ?? 0) / 3_600_000;
        const util      = Math.max(0, Math.min(1, assumedUtilizationPercent / 100));
        const watts     = idleWattsPerVCpu + (maxWattsPerVCpu - idleWattsPerVCpu) * util;
        return (watts * vCPUs * durationH) / 1000;
    }
}

ComponentRegistry.register(new CcfConstantUtilCPUModel());
