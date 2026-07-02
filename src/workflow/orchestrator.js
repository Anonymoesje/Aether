import { scaleEstimate, sumEstimates } from '../carbon/estimate.js';

/**
 * Runs a Workflow against an EstimationContext + telemetry provider, emitting
 * lifecycle hooks for the UI. Telemetry is cached per (step, telemetryKey)
 * so an N× operation only issues one upstream call. If a provider returns
 * `meta.resolvedInstanceId`, that instance is used for the run instead of
 * the operation's static default.
 */
export class Orchestrator {
    constructor({ workflow, context, telemetry, runCountOverrides = {}, hooks = {} }) {
        this.workflow          = workflow;
        this.context           = context;
        this.telemetry         = telemetry;
        this.runCountOverrides = runCountOverrides;
        this.hooks             = hooks;
    }

    setRunCountOverrides(overrides) { this.runCountOverrides = overrides ?? {}; }

    async run() {
        await this.hooks.onStart?.({ workflow: this.workflow });

        const stepResults = [];
        const runTotals = {
            energyKwh: 0, co2Kg: 0, operationalCo2Grams: 0, embodiedCo2Grams: 0,
        };

        for (let i = 0; i < this.workflow.steps.length; i++) {
            const step = this.workflow.steps[i];
            await this.hooks.onStepStart?.({ step, index: i });

            const result = await this.runStep(step, i);
            stepResults.push(result);

            runTotals.energyKwh           += result.totals.energyKwh;
            runTotals.co2Kg               += result.totals.co2Kg;
            runTotals.operationalCo2Grams += result.totals.operationalCo2Grams ?? 0;
            runTotals.embodiedCo2Grams    += result.totals.embodiedCo2Grams    ?? 0;

            await this.hooks.onStepComplete?.({ step, index: i, result, runTotals });
        }

        const report = {
            workflow: this.workflow,
            steps:    stepResults,
            totals: {
                ...runTotals,
                co2Grams:        runTotals.co2Kg * 1000,
                avgCo2KgPerStep: runTotals.co2Kg / this.workflow.steps.length,
            },
        };
        await this.hooks.onComplete?.(report);
        return report;
    }

    async runStep(step, index) {
        const telemetryCache = new Map();
        const opResults = [];

        for (let j = 0; j < step.operations.length; j++) {
            const op = step.operations[j];
            await this.hooks.onOperationStart?.({ step, op, stepIndex: index, opIndex: j });

            const telemetry = telemetryCache.has(op.telemetryKey)
                ? telemetryCache.get(op.telemetryKey)
                : await this._fetchTelemetry(step, op, index, telemetryCache);

            const mergedTelemetry = { ...op.telemetryOverrides, ...telemetry };
            const multiplier      = op.getMultiplier(this.runCountOverrides);
            const effectiveOp     = resolveInstance(op, telemetry);

            const single   = await effectiveOp.getInstance().estimate(mergedTelemetry, this.context);
            const estimate = scaleEstimate(single, multiplier);

            const opResult = { op, multiplier, telemetry: mergedTelemetry, singleEstimate: single, estimate };
            opResults.push(opResult);

            await this.hooks.onOperationComplete?.({
                step, op, stepIndex: index, opIndex: j, result: opResult,
            });
        }

        return { step, index, operations: opResults, totals: sumEstimates(opResults.map(r => r.estimate)) };
    }

    async _fetchTelemetry(step, op, stepIndex, cache) {
        let telemetry;
        try {
            telemetry = await this.telemetry.fetch({ operation: op, step, stepIndex });
        } catch (err) {
            console.error(`[orchestrator] telemetry.fetch failed for ${step.id}/${op.id}:`, err);
            await this.hooks.onTelemetryError?.({ step, op, error: err });
            telemetry = { durationMs: 0, meta: { error: err.message } };
        }
        cache.set(op.telemetryKey, telemetry);
        return telemetry;
    }
}

function resolveInstance(op, telemetry) {
    const id = telemetry?.meta?.resolvedInstanceId;
    if (!id || id === op.instanceId) return op;
    return Object.assign(Object.create(Object.getPrototypeOf(op)), op, { instanceId: id });
}
