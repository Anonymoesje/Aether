import { scaleEstimate } from '../carbon/estimate.js';

/**
 * One unit of compute (a Lambda config, an EC2 instance type, …). Subclasses
 * implement `usage(telemetry)` to map telemetry to per-component usage records.
 */
export class ComputeInstance {
    constructor({ id, kind, label, params = {} }) {
        if (!id || !kind) throw new Error('ComputeInstance requires id and kind');
        this.id = id;
        this.kind = kind;
        this.label = label ?? id;
        this.params = params;
    }

    usage(_telemetry) {
        throw new Error(`${this.constructor.name} must implement usage()`);
    }

    // Operational components return kWh and get PUE + intensity applied.
    // Direct-carbon components (embodied) return gCO2e and bypass both.
    async estimate(telemetry, context) {
        const breakdown = [];
        let operationalKwhRaw = 0;
        let embodiedCo2Grams  = 0;

        for (const { componentType, usage } of this.usage(telemetry)) {
            if (!context.isEnabled(componentType)) continue;
            const model = context.modelFor(componentType);

            const directCo2 = model.estimateDirectCo2Grams(usage, context);
            if (directCo2 != null && Number.isFinite(directCo2) && directCo2 >= 0) {
                breakdown.push({
                    componentType,
                    modelId: model.id,
                    energyKwh: 0,
                    co2Grams: directCo2,
                    usage,
                });
                embodiedCo2Grams += directCo2;
                continue;
            }

            const kwh = model.estimateEnergyKwh(usage, context);
            if (!Number.isFinite(kwh) || kwh < 0) continue;
            breakdown.push({ componentType, modelId: model.id, energyKwh: kwh, co2Grams: 0, usage });
            operationalKwhRaw += kwh;
        }

        const pue              = await context.getPUE();
        const carbonIntensity  = await context.getCarbonIntensity();
        const operationalKwh   = operationalKwhRaw * pue;
        const operationalCo2G  = operationalKwh * carbonIntensity;
        const totalCo2Grams    = operationalCo2G + embodiedCo2Grams;

        // Fill in operational co2 on breakdown rows so downstream reports
        // can attribute carbon per component without rerunning the math.
        for (const row of breakdown) {
            if (row.energyKwh > 0) {
                row.co2Grams = row.energyKwh * pue * carbonIntensity;
            }
        }

        return {
            energyKwh:       operationalKwh,
            operationalCo2Grams: operationalCo2G,
            embodiedCo2Grams,
            co2Grams:        totalCo2Grams,
            co2Kg:           totalCo2Grams / 1000,
            pue,
            carbonIntensity,
            breakdown,
        };
    }

    async estimateMany(telemetry, context, count) {
        const single = await this.estimate(telemetry, context);
        return scaleEstimate(single, count);
    }
}
