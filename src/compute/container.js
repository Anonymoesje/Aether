import { ComputeInstance } from './compute-instance.js';
import { COMPONENT_TYPES } from '../components/registry.js';
import { EC2_DEFAULTS, EMBODIED_COEFFICIENTS } from '../config/constants.js';

// ECS task with explicit vCPU and memory reservations. Per-call CPU and
// memory energy plus a fractional share of an SCI reference server for
// embodied carbon. ARM is recorded but not yet split in the coefficient
// lookup, so ARM tasks are slightly overestimated.
export class ContainerInstance extends ComputeInstance {
    constructor({
        id,
        vCPUs,
        memoryGB,
        architecture          = 'x86',
        runtime               = 'java',
        defaultCpuUtilization = EC2_DEFAULTS.defaultCpuUtilization,
        label,
    } = {}) {
        if (typeof vCPUs !== 'number' || vCPUs <= 0) {
            throw new Error('ContainerInstance requires positive vCPUs');
        }
        if (typeof memoryGB !== 'number' || memoryGB <= 0) {
            throw new Error('ContainerInstance requires positive memoryGB');
        }
        super({
            id:    id ?? `container-${vCPUs}vcpu-${memoryGB}gb`,
            kind:  'container',
            label: label ?? `Container ${vCPUs} vCPU, ${memoryGB.toFixed(2)} GiB (${architecture})`,
            params: { vCPUs, memoryGB, architecture, runtime, defaultCpuUtilization },
        });
    }

    get vCPUs() { return this.params.vCPUs; }

    usage(telemetry = {}) {
        const durationMs   = telemetry.durationMs ?? 0;
        const cpuUtil      = telemetry.cpuPercent ?? this.params.defaultCpuUtilization;
        const networkBytes = telemetry.networkBytes ?? 0;
        const { vCPUs, memoryGB } = this.params;

        const vcpuShare   = vCPUs    / EMBODIED_COEFFICIENTS.serverVCpus;
        const memoryShare = memoryGB / EMBODIED_COEFFICIENTS.serverMemoryGB;
        const shareOfServer = Math.min(1, (vcpuShare + memoryShare) / 2);

        return [
            { componentType: COMPONENT_TYPES.CPU,      usage: { durationMs, vCPUs, utilizationPercent: cpuUtil } },
            { componentType: COMPONENT_TYPES.MEMORY,   usage: { durationMs, memoryGB } },
            { componentType: COMPONENT_TYPES.NETWORK,  usage: { bytes: networkBytes } },
            { componentType: COMPONENT_TYPES.EMBODIED, usage: { durationMs, shareOfServer } },
        ];
    }
}
