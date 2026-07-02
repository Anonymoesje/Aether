// Provisioned vs serverless attribution for the same workload.
// Provisioned: active per-operation plus the always-on cluster
// amortization. Serverless: active per-operation only, no idle share.
// Lower-bound figure, cold starts and orchestration excluded.

import { computeAmortized } from '../carbon/amortized.js';
import { EMBODIED_COEFFICIENTS } from '../config/constants.js';

const HOURS_PER_YEAR = 8760;

/**
 * @param {object} runTotals       totals from a freshly-run workflow
 *                                  (orchestrator's report.totals, before
 *                                  app.js applies its own amortization pass)
 * @param {object} [amortizedCfg]  profile.AMORTIZED (or null for FaaS-only
 *                                  profiles where there's no provisioned
 *                                  cluster to amortize)
 * @param {object} [overrides]     { pue, carbonIntensityGramsPerKwh } —
 *                                  the user's current settings cog values
 */
export function computeArchitecturalComparison(runTotals, amortizedCfg, overrides = {}) {
    if (!runTotals) return null;

    const activeOpG = Number(runTotals.operationalCo2Grams) || 0;
    const activeEmG = Number(runTotals.embodiedCo2Grams)    || 0;
    const activeG   = activeOpG + activeEmG;

    const amortized = amortizedCfg
        ? computeAmortized(amortizedCfg, EMBODIED_COEFFICIENTS, overrides)
        : null;

    const amortOpG = amortized?.perUnit?.operationalGrams ?? 0;
    const amortEmG = amortized?.perUnit?.embodiedGrams    ?? 0;
    const amortG   = amortOpG + amortEmG;

    const provisioned = {
        operationalGrams: activeOpG + amortOpG,
        embodiedGrams:    activeEmG + amortEmG,
        totalGrams:       activeG   + amortG,
        amortizedGrams:   amortG,
    };
    const serverless = {
        operationalGrams: activeOpG,
        embodiedGrams:    activeEmG,
        totalGrams:       activeG,
        amortizedGrams:   0,
    };

    const deltaAbs = serverless.totalGrams - provisioned.totalGrams;
    const deltaPct = provisioned.totalGrams
        ? (deltaAbs / provisioned.totalGrams) * 100
        : 0;

    return {
        ranAt: new Date().toISOString(),
        active: {
            operationalGrams: activeOpG,
            embodiedGrams:    activeEmG,
            totalGrams:       activeG,
            energyKwh:        Number(runTotals.energyKwh) || 0,
        },
        provisioned,
        serverless,
        delta: { absoluteGrams: deltaAbs, percent: deltaPct },
        amortized,        // full breakdown per cluster, for the UI
        inputs: {
            pue:                        Number(overrides.pue ?? amortizedCfg?.pue ?? 1),
            carbonIntensityGramsPerKwh: Number(
                overrides.carbonIntensityGramsPerKwh ?? amortizedCfg?.carbonIntensityGramsPerKwh ?? 0,
            ),
            annualThroughput: amortizedCfg?.annualThroughput ?? null,
            assumes: 'Cold starts and orchestration overhead not modelled (lower bound)',
        },
    };
}

/** Constant — exposed for tests so the bound matches what the UI shows. */
export const ARCHITECTURAL_HOURS_PER_YEAR = HOURS_PER_YEAR;
