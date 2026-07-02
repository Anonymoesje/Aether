import { ComputeInstance } from './compute-instance.js';
import { COMPONENT_TYPES } from '../components/registry.js';
import { getEc2Spec } from './instance-db.js';
import { EC2_DEFAULTS, EMBODIED_COEFFICIENTS } from '../config/constants.js';

/**
 * EC2 compute instance. Specs come from instance-db.js. Utilization falls
 * back to EC2_DEFAULTS when telemetry omits it.
 */
export class EC2Instance extends ComputeInstance {
    constructor({
        id,
        instanceType,
        defaultCpuUtilization = EC2_DEFAULTS.defaultCpuUtilization,
        defaultGpuUtilization = EC2_DEFAULTS.defaultGpuUtilization,
        includeStorage = true,
        storageOverrideGB,
        label,
    }) {
        const spec = getEc2Spec(instanceType);
        super({
            id: id ?? `ec2-${instanceType}`,
            kind: 'ec2',
            label: label ?? `EC2 ${instanceType}`,
            params: {
                instanceType, spec,
                defaultCpuUtilization, defaultGpuUtilization,
                includeStorage, storageOverrideGB,
            },
        });
    }

    usage(telemetry = {}) {
        const { spec, defaultCpuUtilization, defaultGpuUtilization,
                includeStorage, storageOverrideGB } = this.params;
        const durationMs  = telemetry.durationMs ?? 0;
        const cpuUtil     = telemetry.cpuPercent ?? defaultCpuUtilization;

        const records = [
            {
                componentType: COMPONENT_TYPES.CPU,
                usage: { durationMs, vCPUs: spec.vCPUs, utilizationPercent: cpuUtil },
            },
            {
                componentType: COMPONENT_TYPES.MEMORY,
                usage: { durationMs, memoryGB: spec.memoryGB },
            },
            {
                componentType: COMPONENT_TYPES.NETWORK,
                usage: { bytes: telemetry.networkBytes ?? 0 },
            },
        ];

        const storageGB = storageOverrideGB ?? spec.storageGB ?? 0;
        if (includeStorage && storageGB > 0) {
            records.push({
                componentType: COMPONENT_TYPES.STORAGE,
                usage: { durationMs, sizeGB: storageGB, type: spec.storageType ?? 'ssd' },
            });
        }

        if (spec.gpu) {
            const gpuUtil = telemetry.gpuPercent ?? defaultGpuUtilization;
            records.push({
                componentType: COMPONENT_TYPES.GPU,
                usage: {
                    durationMs,
                    gpuCount: spec.gpu.count,
                    tdpWatts: spec.gpu.tdpWatts,
                    utilizationPercent: gpuUtil,
                },
            });
        }

        // Embodied share: average of vCPU and memory fractions, capped at 1.
        const vcpuShare   = spec.vCPUs / EMBODIED_COEFFICIENTS.serverVCpus;
        const memoryShare = spec.memoryGB / EMBODIED_COEFFICIENTS.serverMemoryGB;
        const shareOfServer = Math.min(1, (vcpuShare + memoryShare) / 2);
        records.push({
            componentType: COMPONENT_TYPES.EMBODIED,
            usage: { durationMs, shareOfServer },
        });

        return records;
    }
}
