import { ComputeInstance } from './compute-instance.js';
import { COMPONENT_TYPES } from '../components/registry.js';
import { LAMBDA_DEFAULTS, EMBODIED_COEFFICIENTS } from '../config/constants.js';

/**
 * AWS Lambda compute instance. vCPU count scales with memoryMB (1 full vCPU
 * at 1769 MB). Does not consume storage or GPU.
 */
export class LambdaInstance extends ComputeInstance {
    constructor({
        id,
        memoryMB       = LAMBDA_DEFAULTS.memoryMB,
        architecture   = LAMBDA_DEFAULTS.architecture,
        runtime        = LAMBDA_DEFAULTS.runtime,
        defaultCpuUtilization = LAMBDA_DEFAULTS.defaultCpuUtilization,
        label,
    } = {}) {
        super({
            id: id ?? `lambda-${memoryMB}mb`,
            kind: 'lambda',
            label: label ?? `Lambda ${memoryMB}MB (${architecture})`,
            params: { memoryMB, architecture, runtime, defaultCpuUtilization },
        });
    }

    get vCPUs() {
        return this.params.memoryMB * LAMBDA_DEFAULTS.vCpuPerMB;
    }

    usage(telemetry = {}) {
        const durationMs   = telemetry.durationMs ?? 0;
        const memoryGB     = this.params.memoryMB / 1024;
        const cpuUtil      = telemetry.cpuPercent ?? this.params.defaultCpuUtilization;
        const networkBytes = telemetry.networkBytes ?? 0;

        // Lambda runs on a shared host. We conservatively average the vCPU
        // share (memoryMB/1769 of one vCPU vs. serverVCpus) and the memory
        // share (memoryGB / serverMemoryGB) to attribute embodied carbon.
        const vcpuShare   = this.vCPUs / EMBODIED_COEFFICIENTS.serverVCpus;
        const memoryShare = memoryGB / EMBODIED_COEFFICIENTS.serverMemoryGB;
        const shareOfServer = (vcpuShare + memoryShare) / 2;

        return [
            { componentType: COMPONENT_TYPES.CPU,      usage: { durationMs, vCPUs: this.vCPUs, utilizationPercent: cpuUtil } },
            { componentType: COMPONENT_TYPES.MEMORY,   usage: { durationMs, memoryGB } },
            { componentType: COMPONENT_TYPES.NETWORK,  usage: { bytes: networkBytes } },
            { componentType: COMPONENT_TYPES.EMBODIED, usage: { durationMs, shareOfServer } },
        ];
    }
}
