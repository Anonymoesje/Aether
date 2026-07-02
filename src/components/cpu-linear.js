import { ComponentModel, ComponentRegistry, COMPONENT_TYPES } from './registry.js';
import { CPU_COEFFICIENTS } from '../config/constants.js';

// Linear CPU: power = P_idle + (P_max - P_idle) * util, per SPECpower / CCF.
export class LinearCPUModel extends ComponentModel {
    constructor(overrides = {}) {
        super({
            id: 'cpu-linear',
            name: 'Linear CPU (SPECpower)',
            componentType: COMPONENT_TYPES.CPU,
            description: 'Power scales linearly between idle and max TDP per vCPU based on utilization.',
            constants: { ...CPU_COEFFICIENTS, ...overrides },
        });
    }

    estimateEnergyKwh(usage) {
        const { idleWattsPerVCpu, maxWattsPerVCpu } = this.constants;
        const vCPUs       = usage.vCPUs ?? 1;
        const utilization = Math.max(0, Math.min(1, (usage.utilizationPercent ?? 50) / 100));
        const durationH   = (usage.durationMs ?? 0) / 3_600_000;
        const wattsPerVCpu = idleWattsPerVCpu + (maxWattsPerVCpu - idleWattsPerVCpu) * utilization;
        return (wattsPerVCpu * vCPUs * durationH) / 1000;
    }
}

ComponentRegistry.register(new LinearCPUModel(), { makeDefault: true });
