import { ComponentModel, ComponentRegistry, COMPONENT_TYPES } from './registry.js';
import { STORAGE_COEFFICIENTS } from '../config/constants.js';

/**
 * Linear storage power model: energy per TB-hour provisioned, separate
 * coefficients for HDD and SSD (Cloud Carbon Footprint).
 *
 * Usage record: { durationMs, sizeGB, type?: 'hdd' | 'ssd' }
 */
export class LinearStorageModel extends ComponentModel {
    constructor(overrides = {}) {
        super({
            id: 'storage-linear',
            name: 'Linear Storage (CCF)',
            componentType: COMPONENT_TYPES.STORAGE,
            description: 'Energy scales linearly with GB-hours provisioned; separate HDD / SSD coefficients.',
            constants: { ...STORAGE_COEFFICIENTS, ...overrides },
        });
    }

    estimateEnergyKwh(usage) {
        const { whPerTbHourHDD, whPerTbHourSSD } = this.constants;
        const durationH = (usage.durationMs ?? 0) / 3_600_000;
        const sizeTB    = (usage.sizeGB ?? 0) / 1024;
        const wh        = (usage.type === 'hdd' ? whPerTbHourHDD : whPerTbHourSSD);
        return (wh * sizeTB * durationH) / 1000;
    }
}

ComponentRegistry.register(new LinearStorageModel(), { makeDefault: true });
