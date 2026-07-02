import { ComputeRegistry } from '../compute/registry.js';
import { ContainerInstance } from '../compute/container.js';
import { LambdaInstance } from '../compute/lambda.js';
import { EC2Instance } from '../compute/ec2.js';

/**
 * Workflow > Step > Operation. Each Operation describes its compute target
 * either by reference (`instanceId` pointing at a registered framework
 * primitive) or inline (`instance` object describing a custom container,
 * Lambda or EC2 instance). Inline specs let a workflow be fully
 * self-contained without depending on profile-side registration.
 */

/** Build a runtime ComputeInstance from an inline `instance` spec. */
function buildInlineInstance(spec, opId) {
    if (!spec || typeof spec !== 'object') {
        throw new Error(`Operation "${opId}": inline instance spec must be an object`);
    }
    const kind = spec.kind ?? spec.type;
    if (!kind) throw new Error(`Operation "${opId}": inline instance spec needs "kind" (container | lambda | ec2)`);
    switch (kind) {
        case 'container':
            return new ContainerInstance({
                id:    spec.id ?? `op-${opId}-container`,
                label: spec.label,
                vCPUs: spec.vCPUs,
                memoryGB: spec.memoryGB,
                architecture: spec.architecture ?? 'x86',
                runtime: spec.runtime,
                defaultCpuUtilization: spec.defaultCpuUtilization,
            });
        case 'lambda':
            return new LambdaInstance({
                id:    spec.id ?? `op-${opId}-lambda`,
                label: spec.label,
                memoryMB: spec.memoryMB,
                architecture: spec.architecture ?? 'x86',
                runtime: spec.runtime,
                defaultCpuUtilization: spec.defaultCpuUtilization,
            });
        case 'ec2':
            return new EC2Instance({
                id:    spec.id ?? `op-${opId}-ec2`,
                label: spec.label,
                instanceType: spec.instanceType,
                defaultCpuUtilization: spec.defaultCpuUtilization,
                defaultGpuUtilization: spec.defaultGpuUtilization,
            });
        default:
            throw new Error(`Operation "${opId}": unknown inline instance kind "${kind}"`);
    }
}

/**
 * Resolve an inline `instance` spec into a registered ComputeInstance and
 * return its id. The spec's `id` field, if present, becomes the instance id
 * so identical specs shared across operations register exactly once. Specs
 * without an `id` get a deterministic hash-based id so they also dedupe.
 */
export function ensureInlineInstanceRegistered(spec, opId) {
    const id = spec.id ?? defaultInlineId(spec, opId);
    if (ComputeRegistry.has(id)) return id;
    const instance = buildInlineInstance({ ...spec, id }, opId);
    ComputeRegistry.register(instance);
    return id;
}

/**
 * Walk a workflow definition (plain object, not a Workflow instance) and
 * pre-register every inline `instance` spec so the editor's dropdown and
 * any other consumer of ComputeRegistry can find them immediately, before
 * a live Workflow is constructed.
 */
export function registerInlineInstancesFromDef(def) {
    if (!def?.steps) return;
    for (const step of def.steps) {
        if (!Array.isArray(step.operations)) continue;
        for (const op of step.operations) {
            if (op.instance && !op.instanceId) {
                op.instanceId = ensureInlineInstanceRegistered(op.instance, op.id);
            }
        }
    }
}

function defaultInlineId(spec, opId) {
    const kind = spec.kind ?? spec.type ?? 'compute';
    if (kind === 'lambda') {
        return `lambda-inline-${spec.memoryMB ?? 0}mb-${spec.architecture ?? 'x86'}`;
    }
    if (kind === 'ec2') {
        return `ec2-inline-${spec.instanceType ?? 'unknown'}`;
    }
    // container: dedupe by vCPU + memory + arch
    const v = String(spec.vCPUs ?? 0).replace('.', '_');
    const m = String(spec.memoryGB ?? 0).replace('.', '_');
    const arch = spec.architecture ?? 'x86';
    return `container-inline-${v}vcpu-${m}gb-${arch}`;
}

export class Operation {
    constructor(def) {
        Object.assign(this, {
            multiplier:         null,
            telemetryOverrides: {},
            description:        '',
            component:          '',
            staticTelemetry:    null,
            awsBinding:         null,
            instance:           null,
            ...def,
        });
        if (!this.id) throw new Error('Operation requires id');
        if (!this.instanceId && !this.instance) {
            throw new Error(`Operation "${this.id}" requires either instanceId or instance (inline spec)`);
        }
        // If the operation supplied an inline spec, register it (idempotent)
        // and point instanceId at the registered entry so the editor's
        // dropdown can render it like any other registered instance.
        if (this.instance && !this.instanceId) {
            this.instanceId = ensureInlineInstanceRegistered(this.instance, this.id);
        }
        this.telemetryKey = this.telemetryKey ?? this.id;
    }

    getInstance() {
        return ComputeRegistry.get(this.instanceId);
    }

    getMultiplier(overrides = {}) {
        const min = this.multiplier?.min ?? 1;
        const max = this.multiplier?.max ?? Infinity;
        const clamp = (v) => Math.max(min, Math.min(max, v));

        if (overrides[this.id] != null)  return clamp(overrides[this.id]);
        if (!this.multiplier)            return 1;
        return clamp(this.multiplier.default ?? 1);
    }
}

export class Step {
    constructor({ id, label, short, stage, hideNumber, badge, operations }) {
        if (!id || !label)       throw new Error('Step requires id and label');
        if (!operations?.length) throw new Error(`Step "${id}" requires at least one operation`);
        this.id = id;
        this.label = label;
        this.short = short ?? label;
        this.stage = stage ?? '';
        // `hideNumber` opts a step out of sequential numbering. Used for
        // always-on and cross-cutting steps that do not belong to the
        // linear pipeline order.
        this.hideNumber = Boolean(hideNumber);
        // `badge` is an optional custom label shown in the step circle
        // instead of a number, for example BO for a BackOffice step.
        // Two characters at most so it fits the circle. A badged step is
        // excluded from sequential numbering like hideNumber.
        this.badge = typeof badge === 'string' ? badge.trim().slice(0, 2) : '';
        this.operations = operations.map(op => op instanceof Operation ? op : new Operation(op));
    }
}

export class Workflow {
    constructor({ id, name, steps }) {
        if (!steps?.length) throw new Error('Workflow requires at least one step');
        this.id = id;
        this.name = name;
        this.steps = steps.map(s => s instanceof Step ? s : new Step(s));
    }
}
