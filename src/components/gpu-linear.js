import { ComponentModel, ComponentRegistry, COMPONENT_TYPES } from './registry.js';
import { GPU_COEFFICIENTS } from '../config/constants.js';

// Linear GPU: power = TDP * (idle + (1-idle) * util) per card.
// TDP comes from the usage record so the same model fits T4 / A10G / A100.
export class LinearGPUModel extends ComponentModel {
    constructor(overrides = {}) {
        super({
            id: 'gpu-linear',
            name: 'Linear GPU (TDP × utilization)',
            componentType: COMPONENT_TYPES.GPU,
            description: 'Power = TDP × utilization per GPU. Supply TDP via the compute instance.',
            constants: { ...GPU_COEFFICIENTS, ...overrides },
        });
    }

    estimateEnergyKwh(usage) {
        const { idleFraction } = this.constants;
        const count       = usage.gpuCount ?? 1;
        const tdp         = usage.tdpWatts ?? 0;
        const utilization = Math.max(0, Math.min(1, (usage.utilizationPercent ?? 50) / 100));
        const durationH   = (usage.durationMs ?? 0) / 3_600_000;
        const watts       = tdp * (idleFraction + (1 - idleFraction) * utilization);
        return (watts * count * durationH) / 1000;
    }
}

ComponentRegistry.register(new LinearGPUModel(), { makeDefault: true });
