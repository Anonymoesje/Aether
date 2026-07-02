import { TelemetryProvider, TelemetryRegistry } from './registry.js';
import { resolveLambdaInstance }                from '../bootstrap.js';
import { DEFAULT_REGION }                       from '../data/regions.js';

// Experimental. AWS-Direct provider: pulls live CloudWatch telemetry through
// the local proxy. Only the static implementation of the workbench is
// thoroughly tested.

const DEFAULT_WINDOW_SECONDS = 3600;
const VALID_TYPES = new Set(['lambda', 'ec2', 'ecs']);

/** Infer the AWS-Direct binding type from the operation's compute instance. */
export function inferBindingType(operation) {
    const inst = operation?.getInstance?.();
    if (!inst) return 'lambda';
    if (inst.kind === 'container') return 'ecs';
    if (inst.kind === 'ec2')       return 'ec2';
    return 'lambda';
}

export class AwsDirectTelemetryProvider extends TelemetryProvider {
    constructor() {
        super({
            id: 'aws-direct',
            name: 'AWS Direct (CloudWatch)',
            description: 'Pulls Lambda Duration / EC2 CPUUtilization from CloudWatch through the local proxy.',
            capabilities: { showAggregationPeriod: true },
        });
    }

    validate(workflow) {
        const issues = [];
        for (const step of workflow.steps) {
            for (const op of step.operations) {
                const where = `${step.short || step.label} / ${op.label}`;
                const b = op.awsBinding;
                if (!b) {
                    issues.push({
                        severity: 'error', stepId: step.id, opId: op.id,
                        message: `${where}: no AWS binding`,
                    });
                    continue;
                }
                // Resolve effective type: explicit > inferred from compute kind.
                const effectiveType = b.type || inferBindingType(op);
                if (!VALID_TYPES.has(effectiveType)) {
                    issues.push({
                        severity: 'error', stepId: step.id, opId: op.id,
                        message: `${where}: invalid binding type "${effectiveType}" (expected lambda, ec2 or ecs)`,
                    });
                    continue;
                }
                if (typeof b.identifier !== 'string' || !b.identifier.trim()) {
                    issues.push({
                        severity: 'error', stepId: step.id, opId: op.id,
                        message: `${where}: ${effectiveType} identifier is empty`,
                    });
                } else if (effectiveType === 'ecs' && !b.identifier.includes('/')) {
                    issues.push({
                        severity: 'error', stepId: step.id, opId: op.id,
                        message: `${where}: ECS identifier must be "clusterName/serviceName" (got "${b.identifier}")`,
                    });
                }
            }
        }
        return issues;
    }

    async fetch({ step, operation }) {
        const binding = operation.awsBinding;
        if (!binding?.identifier) {
            return missingBindingTelemetry(step, operation);
        }

        const cfg       = globalThis.config ?? {};
        const serverUrl = (cfg.serverUrl ?? 'http://localhost:3001').replace(/\/$/, '');
        const url       = `${serverUrl}/api/aws/telemetry`;
        // Type fall-back chain: explicit binding.type > inferred from compute
        // instance kind > 'lambda'. Inference lets a profile bind container
        // services with the placeholder `lambda()` helper and still hit the
        // correct CloudWatch namespace at runtime.
        const type = binding.type || inferBindingType(operation);
        const body = JSON.stringify({
            type,
            identifier:    binding.identifier.trim(),
            region:        binding.region        ?? cfg.aws?.defaultRegion ?? cfg.region?.id ?? DEFAULT_REGION.id,
            windowSeconds: binding.windowSeconds ?? cfg.aws?.windowSeconds ?? DEFAULT_WINDOW_SECONDS,
        });

        let res;
        try {
            res = await fetch(url, {
                method:  'POST',
                headers: { 'Content-Type': 'application/json' },
                body,
            });
        } catch {
            throw new Error(`Cannot reach AWS proxy at ${serverUrl}. Start the backend with "node server/index.js".`);
        }

        if (!res.ok) {
            const text = await res.text().catch(() => `HTTP ${res.status}`);
            throw new Error(`AWS proxy returned ${res.status}: ${text.slice(0, 200)}`);
        }

        const data = await res.json();

        const resolvedInstanceId = data.type === 'lambda' && Number.isFinite(data.memorySizeMB)
            ? resolveLambdaInstance(data.memorySizeMB)
            : null;

        return {
            durationMs:    data.durationMs    ?? 0,
            cpuPercent:    data.cpuPercent    ?? undefined,
            memoryPercent: data.memoryPercent ?? undefined,
            networkBytes:  data.networkBytes  ?? undefined,
            meta: { source: 'aws-direct', resolvedInstanceId, ...data.meta },
        };
    }
}

function missingBindingTelemetry(step, operation) {
    return {
        durationMs: 0,
        meta: {
            source:  'aws-direct',
            warning: `${step.short || step.label} / ${operation.label}: no AWS binding`,
            stepId:  step.id,
            opId:    operation.id,
        },
    };
}

TelemetryRegistry.register(new AwsDirectTelemetryProvider());
