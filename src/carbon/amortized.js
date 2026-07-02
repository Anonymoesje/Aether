// Cluster-amortized carbon, CCF workload-window method.
//
//   operational per transaction  =  P_cluster * 8760 h * PUE * I / R
//   embodied   per transaction  =  TE * (8760 h / EL) * (R_R / R_T) / R
//
// Profiles declare the clusters and their parameters.

const HOURS_PER_YEAR = 8760;

export function computeAmortized(config, embodiedCoeffs, overrides = {}) {
    const empty = {
        enabled: false,
        perUnit: { operationalGrams: 0, embodiedGrams: 0, totalGrams: 0 },
        annual:     { operationalGrams: 0, embodiedGrams: 0, totalGrams: 0, energyKwh: 0 },
        breakdown:  [],
    };
    if (!config || config.enabled === false) return empty;
    if (!Array.isArray(config.clusters) || !config.clusters.length) return empty;
    const throughput = Number(config.annualThroughput);
    if (!Number.isFinite(throughput) || throughput <= 0) return empty;

    const pue = Number(overrides.pue ?? config.pue ?? 1);
    const intensity = Number(
        overrides.carbonIntensityGramsPerKwh
        ?? config.carbonIntensityGramsPerKwh
        ?? 0,
    );

    const { serverEmbodiedKgCo2e, serverLifetimeHours, serverVCpus } = embodiedCoeffs;

    let totalOpG = 0;
    let totalEmG = 0;
    let totalKwh = 0;
    const breakdown = [];

    for (const c of config.clusters) {
        const totalVCpu    = Number(c.totalVCpu) || 0;
        const reservedVCpu = Number(c.reservedVCpu) || 0;
        const util         = (Number(c.avgCpuUtilizationPercent) || 0) / 100;
        const pMin         = Number(c.powerWPerVCpuMin ?? 0.74);
        const pMax         = Number(c.powerWPerVCpuMax ?? 3.50);

        const powerW    = (pMin + util * (pMax - pMin)) * totalVCpu;
        const annualKwh = (powerW / 1000) * HOURS_PER_YEAR;
        const opG       = annualKwh * pue * intensity;

        const annualEmKg = serverEmbodiedKgCo2e
            * (HOURS_PER_YEAR / serverLifetimeHours)
            * (reservedVCpu / serverVCpus);
        const emG = annualEmKg * 1000;

        totalOpG += opG;
        totalEmG += emG;
        totalKwh += annualKwh;
        breakdown.push({
            id:    c.id,
            label: c.label,
            annual: {
                energyKwh:         annualKwh,
                operationalGrams:  opG,
                embodiedGrams:     emG,
            },
            perUnit: {
                operationalGrams:  opG / throughput,
                embodiedGrams:     emG / throughput,
                totalGrams:        (opG + emG) / throughput,
            },
        });
    }

    const perUnitOp = totalOpG / throughput;
    const perUnitEm = totalEmG / throughput;
    return {
        enabled: true,
        label:   config.label,
        annual: {
            operationalGrams: totalOpG,
            embodiedGrams:    totalEmG,
            totalGrams:       totalOpG + totalEmG,
            energyKwh:        totalKwh,
        },
        perUnit: {
            operationalGrams: perUnitOp,
            embodiedGrams:    perUnitEm,
            totalGrams:       perUnitOp + perUnitEm,
        },
        breakdown,
        inputs: {
            annualThroughput:           throughput,
            pue,
            carbonIntensityGramsPerKwh: intensity,
        },
    };
}

// Merges the amortized carbon into the workflow report totals. Used by app.js
// so the HUD, run history and Carbon Map share the same result.
export function applyAmortizedToReport(report, amortized) {
    if (!amortized?.enabled || amortized.perUnit.totalGrams <= 0) return report;
    const t = report.totals;
    const addOp = amortized.perUnit.operationalGrams;
    const addEm = amortized.perUnit.embodiedGrams;
    t.operationalCo2Grams = (t.operationalCo2Grams ?? 0) + addOp;
    t.embodiedCo2Grams    = (t.embodiedCo2Grams    ?? 0) + addEm;
    t.co2Grams            = (t.co2Grams            ?? 0) + addOp + addEm;
    t.co2Kg               = (t.co2Kg               ?? 0) + (addOp + addEm) / 1000;
    t.amortized           = amortized;
    return report;
}
