/**
 * Eager registration of every built-in component model, telemetry provider
 * and compute instance. Imported once from app.js.
 */

import './components/cpu-linear.js';
import './components/cpu-sci-average.js';
import './components/cpu-ccf-constant.js';
import './components/cpu-teads-curve.js';
import './components/memory-linear.js';
import './components/network.js';
import './components/network-negligible.js';
import './components/storage-linear.js';
import './components/gpu-linear.js';
import './components/embodied-sci.js';

import './telemetry/index.js';

import { ComputeRegistry }            from './compute/registry.js';
import { LambdaInstance }             from './compute/lambda.js';
import { EC2Instance }                from './compute/ec2.js';
import { ContainerInstance }          from './compute/container.js';
import { EC2_INSTANCE_TYPES,
         FARGATE_TASK_SIZES,
         fargateInstanceId }          from './compute/instance-db.js';
import { TelemetryRegistry }          from './telemetry/registry.js';
import { WorkflowStore }              from './workflow/workflow-store.js';
import { ExperimentStore }            from './experiment/store.js';
import { applyBranding }              from './ui/branding.js';
import { getProfile }                 from '../profiles/registry.js';

const LAMBDA_MEMORY_PRESETS = [128, 256, 512, 1024, 1536, 1769, 2048, 3008, 4096, 8192, 10240];

/**
 * Register the framework's generic compute primitives: Lambda memory tiers,
 * EC2 instance types, and Fargate task-size catalogue. No deployment-specific
 * compositions live here -- those are registered by the active profile via
 * `registerComputeInstances` in profiles/<name>/index.js.
 */
export function registerDefaultComputeInstances() {
    for (const memoryMB of LAMBDA_MEMORY_PRESETS) {
        ComputeRegistry.register(new LambdaInstance({ id: `lambda-${memoryMB}`, memoryMB }));
    }
    for (const instanceType of Object.keys(EC2_INSTANCE_TYPES)) {
        const id = `ec2-${instanceType.replace(/\./g, '-')}`;
        if (ComputeRegistry.has(id)) continue;
        ComputeRegistry.register(new EC2Instance({
            id,
            instanceType,
            defaultCpuUtilization: 35,
            defaultGpuUtilization: 60,
        }));
    }
    for (const size of FARGATE_TASK_SIZES) {
        const id = fargateInstanceId(size.vCPUs, size.memoryGB);
        if (ComputeRegistry.has(id)) continue;
        ComputeRegistry.register(new ContainerInstance({
            id,
            vCPUs: size.vCPUs,
            memoryGB: size.memoryGB,
            architecture: 'x86',
            label: `Fargate ${size.vCPUs} vCPU, ${size.memoryGB} GiB`,
            defaultCpuUtilization: 20,
        }));
    }
}

/** Return the id of a Lambda instance with the given memory, registering one if needed. */
export function resolveLambdaInstance(memoryMB) {
    const id = `lambda-${memoryMB}`;
    if (!ComputeRegistry.has(id)) {
        ComputeRegistry.register(new LambdaInstance({ id, memoryMB }));
    }
    return id;
}

export function applyProviderConfig(config = {}) {
    for (const [id, entry] of Object.entries(config.providers ?? {})) {
        if (TelemetryRegistry.get(id)) {
            TelemetryRegistry.setEnabled(id, entry.enabled !== false);
        }
    }

    const isPlaceholder = (s) => !s || typeof s !== 'string' || s.startsWith('YOUR_');
    if (isPlaceholder(config.apiKey) || !config.apiGatewayUrl || config.apiGatewayUrl.includes('YOUR_')) {
        TelemetryRegistry.setEnabled('poc-lambda', false);
    }
}

/**
 * Activate a deployment profile: merge its branding on top of the defaults,
 * register its custom compute compositions (e.g. ECS task definitions
 * specific to this deployment) and register its workflows as built-in
 * presets. The compute hook is optional -- profiles that only use the
 * framework's standard Lambda / EC2 / Fargate primitives can omit it.
 */
export function applyProfile(profileId, configBranding = {}) {
    const profile = getProfile(profileId);
    applyBranding(profile.BRANDING ?? {}, configBranding);

    // Case-study overrides: profile-supplied PUE / grid intensity etc. get
    // merged into globalThis.config BEFORE SettingsManager reads its
    // input defaults, so the cog inputs render the profile values. The
    // user's own config.js still wins (object spread later overrides).
    if (profile.SETTINGS_OVERRIDES && typeof globalThis !== 'undefined') {
        globalThis.config = {
            ...profile.SETTINGS_OVERRIDES,
            ...(globalThis.config ?? {}),
        };
    }

    if (typeof profile.registerComputeInstances === 'function') {
        profile.registerComputeInstances({ ComputeRegistry, ContainerInstance });
    }

    if (profile.WORKFLOWS?.length) {
        WorkflowStore.registerPresets(profile.WORKFLOWS);
        WorkflowStore.seedFromProfile(profileId, profile.DEFAULT_WORKFLOW_ID);
    }

    // Optional profile-supplied experiment presets, surfaced in the
    // Experiment tab's preset dropdown alongside any user-saved ones.
    if (profile.EXPERIMENTS?.length) {
        ExperimentStore.registerPresets(profile.EXPERIMENTS);
    }
    return profile;
}

registerDefaultComputeInstances();
