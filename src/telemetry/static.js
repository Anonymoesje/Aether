import { TelemetryProvider, TelemetryRegistry } from './registry.js';

// Static provider. Returns each operation's `staticTelemetry` block verbatim.
// This is the implementation the workbench is validated against.
const STEP_DELAY_MS = 90;

const NUMERIC_FIELDS = ['cpuPercent', 'memoryPercent', 'networkBytes', 'gpuPercent'];

export class StaticTelemetryProvider extends TelemetryProvider {
    constructor() {
        super({
            id: 'static',
            name: 'Static (User-Supplied)',
            description: 'Reads per-operation values from the Workflow Editor. '
                       + 'Useful for what-if analysis and reproducible comparisons.',
            capabilities: { showAggregationPeriod: false },
        });
    }

    validate(workflow) {
        const issues = [];
        for (const step of workflow.steps) {
            for (const op of step.operations) {
                const where = `${step.short || step.label} / ${op.label}`;
                const t = op.staticTelemetry;
                const fallback = op.telemetryOverrides?.baselineDurationMs;
                const hasDuration = Number.isFinite(t?.durationMs) && t.durationMs > 0;
                const hasFallback = Number.isFinite(fallback) && fallback > 0;
                if (!hasDuration && !hasFallback) {
                    issues.push({
                        severity: 'warning', stepId: step.id, opId: op.id,
                        message: `${where}: static durationMs is missing or zero`,
                    });
                }
                if (Number.isFinite(t?.cpuPercent)    && (t.cpuPercent < 0    || t.cpuPercent > 100)) {
                    issues.push({ severity: 'warning', stepId: step.id, opId: op.id,
                        message: `${where}: cpuPercent out of range (0-100)` });
                }
                if (Number.isFinite(t?.memoryPercent) && (t.memoryPercent < 0 || t.memoryPercent > 100)) {
                    issues.push({ severity: 'warning', stepId: step.id, opId: op.id,
                        message: `${where}: memoryPercent out of range (0-100)` });
                }
            }
        }
        return issues;
    }

    async fetch({ step, operation }) {
        await new Promise(r => setTimeout(r, STEP_DELAY_MS));

        const s = operation.staticTelemetry ?? {};
        const out = {
            durationMs: Number.isFinite(s.durationMs)
                ? s.durationMs
                : (operation.telemetryOverrides?.baselineDurationMs ?? 0),
            meta: { source: 'static', stepId: step.id, opId: operation.id },
        };
        for (const field of NUMERIC_FIELDS) {
            if (Number.isFinite(s[field])) out[field] = s[field];
        }
        return out;
    }
}

TelemetryRegistry.register(new StaticTelemetryProvider());
