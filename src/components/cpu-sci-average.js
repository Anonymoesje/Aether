import { ComponentModel, ComponentRegistry, COMPONENT_TYPES } from './registry.js';
import { CPU_COEFFICIENTS } from '../config/constants.js';

/**
 * SCI "average power" CPU model (Green Software Foundation). Instead of scaling
 * with utilization it takes the midpoint between idle and max TDP per vCPU as a
 * conservative, utilization-agnostic estimate.
 */
export class SciAveragePowerCPUModel extends ComponentModel {
    constructor(overrides = {}) {
        super({
            id: 'cpu-sci-average',
            name: 'SCI Average Power',
            componentType: COMPONENT_TYPES.CPU,
            description: 'Midpoint between idle and max TDP per vCPU; no utilization input needed.',
            constants: { ...CPU_COEFFICIENTS, ...overrides },
        });
    }

    estimateEnergyKwh(usage) {
        const { idleWattsPerVCpu, maxWattsPerVCpu } = this.constants;
        const vCPUs     = usage.vCPUs ?? 1;
        const durationH = (usage.durationMs ?? 0) / 3_600_000;
        const watts     = idleWattsPerVCpu + 0.5 * (maxWattsPerVCpu - idleWattsPerVCpu);
        return (watts * vCPUs * durationH) / 1000;
    }
}

ComponentRegistry.register(new SciAveragePowerCPUModel());
