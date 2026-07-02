import { ComponentModel, ComponentRegistry, COMPONENT_TYPES } from './registry.js';
import { MEMORY_COEFFICIENTS } from '../config/constants.js';

// DRAM: flat watts-per-GB for as long as memory is provisioned (CCF/Azure).
export class LinearMemoryModel extends ComponentModel {
    constructor(overrides = {}) {
        super({
            id: 'memory-linear',
            name: 'Linear DRAM (CCF)',
            componentType: COMPONENT_TYPES.MEMORY,
            description: 'Constant watts-per-GB draw for the duration memory is allocated.',
            constants: { ...MEMORY_COEFFICIENTS, ...overrides },
        });
    }

    estimateEnergyKwh(usage) {
        const { wattsPerGB } = this.constants;
        const durationH = (usage.durationMs ?? 0) / 3_600_000;
        const memoryGB  = usage.memoryGB ?? 0;
        return (wattsPerGB * memoryGB * durationH) / 1000;
    }
}

ComponentRegistry.register(new LinearMemoryModel(), { makeDefault: true });
