import { EstimationContext } from '../carbon/estimation-context.js';
import { Orchestrator }      from './orchestrator.js';
import { getScenario }       from '../scenarios/scenarios.js';

/**
 * Runs the same workflow + telemetry against multiple model scenarios.
 * Telemetry is fetched once per (step, telemetryKey) and reused, so the
 * only thing that varies between scenarios is the model choice.
 */
export class ComparisonRunner {
    constructor({ workflow, baseContext, telemetry, runCountOverrides = {}, scenarioIds, hooks = {} }) {
        this.workflow    = workflow;
        this.baseContext = baseContext;
        this.telemetry   = telemetry;
        this.runCountOverrides = runCountOverrides;
        this.scenarios   = scenarioIds.map(id => {
            const s = getScenario(id);
            if (!s) throw new Error(`Unknown comparison scenario: "${id}"`);
            return s;
        });
        this.hooks = hooks;
    }

    async run() {
        await this.hooks.onStart?.({ scenarios: this.scenarios });

        const cachingTelemetry = wrapWithCache(this.telemetry);
        const scenarioReports = [];

        for (let i = 0; i < this.scenarios.length; i++) {
            const scenario = this.scenarios[i];
            await this.hooks.onScenarioStart?.({ scenario, index: i });

            const context = new EstimationContext({
                region:            this.baseContext.region,
                carbonIntensity:   this.baseContext.carbonIntensityProvider,
                pue:               this.baseContext.pueProvider,
                componentRegistry: this.baseContext.componentRegistry,
                enabledComponents: scenario.enabledComponents,
                selectedModels:    scenario.models,
            });

            const orchestrator = new Orchestrator({
                workflow:          this.workflow,
                context,
                telemetry:         cachingTelemetry,
                runCountOverrides: this.runCountOverrides,
            });
            const report = await orchestrator.run();
            scenarioReports.push({ scenario, report });

            await this.hooks.onScenarioComplete?.({ scenario, index: i, report });
        }

        const comparison = buildComparisonReport(scenarioReports);
        await this.hooks.onComplete?.(comparison);
        return comparison;
    }
}

/**
 * Wrap a TelemetryProvider so its `fetch` results are cached for the lifetime
 * of the comparison. Key = `${provider.id}::${step.id}::${op.telemetryKey}`.
 */
function wrapWithCache(provider) {
    const cache = new Map();
    return {
        id:           provider.id,
        name:         provider.name,
        description:  provider.description,
        capabilities: provider.capabilities,

        async fetch(ctx) {
            const key = `${provider.id}::${ctx.step.id}::${ctx.operation.telemetryKey}`;
            if (!cache.has(key)) cache.set(key, provider.fetch(ctx));
            return cache.get(key);
        },
    };
}

/**
 * Combine per-scenario reports into a comparison-ready structure. Also
 * computes deltas relative to the first scenario (the "baseline").
 */
function buildComparisonReport(scenarioReports) {
    if (!scenarioReports.length) {
        return { scenarios: [], baselineId: null, stepRows: [] };
    }

    const baseline = scenarioReports[0];
    const stepCount = baseline.report.steps.length;

    const scenarios = scenarioReports.map(({ scenario, report }) => ({
        id:          scenario.id,
        name:        scenario.name,
        summary:     scenario.summary,
        models:      scenario.models,
        enabled:     scenario.enabledComponents,
        totalKg:     report.totals.co2Kg,
        energyKwh:   report.totals.energyKwh,
        embodiedKg:  (report.totals.embodiedCo2Grams ?? 0) / 1000,
        operationalKg: (report.totals.operationalCo2Grams ?? 0) / 1000,
        deltaVsBaselineKg:  report.totals.co2Kg - baseline.report.totals.co2Kg,
        deltaVsBaselinePct: baseline.report.totals.co2Kg === 0
            ? 0
            : ((report.totals.co2Kg - baseline.report.totals.co2Kg) / baseline.report.totals.co2Kg) * 100,
    }));

    const stepRows = [];
    for (let i = 0; i < stepCount; i++) {
        const step = baseline.report.steps[i].step;
        const perScenario = scenarioReports.map(({ scenario, report }) => ({
            scenarioId: scenario.id,
            co2Kg:      report.steps[i].totals.co2Kg,
        }));
        stepRows.push({
            stepId:    step.id,
            stepLabel: step.label,
            perScenario,
        });
    }

    return { scenarios, baselineId: baseline.scenario.id, stepRows };
}
