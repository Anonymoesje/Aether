// Shared helpers for Estimate objects built by ComputeInstance.estimate().

export function scaleEstimate(estimate, factor) {
    if (!estimate || factor === 1) return estimate;
    return {
        ...estimate,
        energyKwh:           estimate.energyKwh * factor,
        co2Grams:            estimate.co2Grams * factor,
        co2Kg:               estimate.co2Kg * factor,
        operationalCo2Grams: (estimate.operationalCo2Grams ?? 0) * factor,
        embodiedCo2Grams:    (estimate.embodiedCo2Grams ?? 0) * factor,
        breakdown: estimate.breakdown.map(b => ({
            ...b,
            energyKwh: b.energyKwh * factor,
            co2Grams:  (b.co2Grams ?? 0) * factor,
        })),
    };
}

// PUE and carbonIntensity are taken from the first estimate in the list.
export function sumEstimates(estimates) {
    if (!estimates.length) {
        return {
            energyKwh: 0, co2Grams: 0, co2Kg: 0,
            operationalCo2Grams: 0, embodiedCo2Grams: 0,
            pue: 1, carbonIntensity: 0, breakdown: [],
        };
    }
    const first = estimates[0];
    const totals = { energyKwh: 0, co2Grams: 0, co2Kg: 0, operationalCo2Grams: 0, embodiedCo2Grams: 0 };
    const byComponent = new Map();
    for (const e of estimates) {
        totals.energyKwh           += e.energyKwh;
        totals.co2Grams            += e.co2Grams;
        totals.co2Kg               += e.co2Kg;
        totals.operationalCo2Grams += (e.operationalCo2Grams ?? 0);
        totals.embodiedCo2Grams    += (e.embodiedCo2Grams ?? 0);
        for (const b of e.breakdown) {
            const prev = byComponent.get(b.componentType);
            if (prev) {
                prev.energyKwh += b.energyKwh;
                prev.co2Grams  += (b.co2Grams ?? 0);
            } else {
                byComponent.set(b.componentType, { ...b });
            }
        }
    }
    return {
        ...totals,
        pue: first.pue,
        carbonIntensity: first.carbonIntensity,
        breakdown: [...byComponent.values()],
    };
}

export function formatCO2(kg, compact = false) {
    const abs = Math.abs(kg);
    const d = compact ? 2 : 4;
    if (abs >= 1)        return `${kg.toFixed(d)} kg`;
    if (abs >= 0.001)    return `${(kg * 1e3).toFixed(d)} g`;
    if (abs >= 0.000001) return `${(kg * 1e6).toFixed(d)} mg`;
    return `${(kg * 1e9).toFixed(d)} μg`;
}

export function formatEnergy(kwh, compact = false) {
    const abs = Math.abs(kwh);
    const d = compact ? 2 : 4;
    if (abs >= 1)        return `${kwh.toFixed(d)} kWh`;
    if (abs >= 0.001)    return `${(kwh * 1e3).toFixed(d)} Wh`;
    if (abs >= 0.000001) return `${(kwh * 1e6).toFixed(d)} mWh`;
    return `${(kwh * 1e9).toFixed(d)} μWh`;
}

// Splits the run total into four categories for the breakdown card.
// embodied is the hardware share including amortized cluster.
// operationalIdle is the always-on cluster operational.
// operationalAlwaysOn is per-call execution on container or ec2.
// volatileCompute is per-call execution on lambda.
const ALWAYS_ON_KINDS = new Set(['container', 'ec2']);
const VOLATILE_KINDS  = new Set(['lambda']);
const _unknownKindsWarned = new Set();

export function getEmissionsBreakdown(report) {
    const grams = {
        embodied:            0,
        operationalIdle:     0,
        operationalAlwaysOn: 0,
        volatileCompute:     0,
    };
    for (const step of report?.steps ?? []) {
        for (const opResult of step.operations ?? []) {
            // Resolve instance lazily so dynamically resolved Lambda sizes
            // from telemetry.meta.resolvedInstanceId are used.
            const inst = opResult.op?.getInstance?.();
            const kind = inst?.kind;
            const op   = Number(opResult.estimate?.operationalCo2Grams) || 0;
            const em   = Number(opResult.estimate?.embodiedCo2Grams)    || 0;
            grams.embodied += em;
            if (VOLATILE_KINDS.has(kind)) {
                grams.volatileCompute += op;
            } else if (ALWAYS_ON_KINDS.has(kind)) {
                grams.operationalAlwaysOn += op;
            } else {
                if (kind && !_unknownKindsWarned.has(kind)) {
                    console.warn(`[emissions-breakdown] unknown instance kind "${kind}", counting as always-on`);
                    _unknownKindsWarned.add(kind);
                }
                grams.operationalAlwaysOn += op;
            }
        }
    }
    // Add the always-on cluster amortization when the orchestrator
    // attached it to the report.
    const amort = report?.totals?.amortized?.perUnit;
    if (amort) {
        grams.embodied        += Number(amort.embodiedGrams)    || 0;
        grams.operationalIdle += Number(amort.operationalGrams) || 0;
    }
    const total = grams.embodied + grams.operationalIdle
                + grams.operationalAlwaysOn + grams.volatileCompute;
    grams.total = total;
    const pct = (v) => total > 0 ? (v / total) * 100 : 0;
    return {
        grams,
        percent: {
            embodied:            pct(grams.embodied),
            operationalIdle:     pct(grams.operationalIdle),
            operationalAlwaysOn: pct(grams.operationalAlwaysOn),
            volatileCompute:     pct(grams.volatileCompute),
        },
    };
}
