/**
 * AWS compute primitives.
 *
 *   - EC2_INSTANCE_TYPES   : physical specs of named EC2 instance types
 *   - FARGATE_TASK_SIZES   : the standard AWS Fargate task-size catalogue
 *                            (vCPU + memory combinations Fargate offers)
 *
 * Model coefficients (power, embodied) live in config/constants.js.
 *
 * Per-deployment custom compositions (e.g. a specific ECS task definition
 * for a service) are registered by the active profile, not here. See
 * profiles/README.md for the `registerComputeInstances` hook.
 */

export const EC2_INSTANCE_TYPES = Object.freeze({
    't3.micro':   { vCPUs: 2,  memoryGB: 1,   storageGB: 0,   storageType: 'ssd' },
    't3.medium':  { vCPUs: 2,  memoryGB: 4,   storageGB: 0,   storageType: 'ssd' },
    /* AWS Graviton2 ARM. The `architecture: 'arm'` flag is read by the CPU
       model so Graviton coefficients (~half the energy per vCPU vs x86)
       are applied. Common for ECS-on-EC2 clusters running ARM-built images. */
    't4g.medium': { vCPUs: 2,  memoryGB: 4,   storageGB: 0,   storageType: 'ssd', architecture: 'arm' },
    't4g.large':  { vCPUs: 2,  memoryGB: 8,   storageGB: 0,   storageType: 'ssd', architecture: 'arm' },
    't4g.xlarge': { vCPUs: 4,  memoryGB: 16,  storageGB: 0,   storageType: 'ssd', architecture: 'arm' },
    'm5.large':   { vCPUs: 2,  memoryGB: 8,   storageGB: 0,   storageType: 'ssd' },
    'm5.xlarge':  { vCPUs: 4,  memoryGB: 16,  storageGB: 0,   storageType: 'ssd' },
    'm5.2xlarge': { vCPUs: 8,  memoryGB: 32,  storageGB: 0,   storageType: 'ssd' },
    'c5.large':   { vCPUs: 2,  memoryGB: 4,   storageGB: 0,   storageType: 'ssd' },
    'c5.xlarge':  { vCPUs: 4,  memoryGB: 8,   storageGB: 0,   storageType: 'ssd' },
    'r5.large':   { vCPUs: 2,  memoryGB: 16,  storageGB: 0,   storageType: 'ssd' },
    'g4dn.xlarge':{ vCPUs: 4,  memoryGB: 16,  storageGB: 125, storageType: 'ssd',
                    gpu: { count: 1, model: 'T4',    tdpWatts: 70  } },
    'g5.xlarge':  { vCPUs: 4,  memoryGB: 16,  storageGB: 250, storageType: 'ssd',
                    gpu: { count: 1, model: 'A10G',  tdpWatts: 150 } },
    'p4d.24xlarge': { vCPUs: 96, memoryGB: 1152, storageGB: 8000, storageType: 'ssd',
                    gpu: { count: 8, model: 'A100',  tdpWatts: 400 } },
});

export function getEc2Spec(instanceType) {
    const spec = EC2_INSTANCE_TYPES[instanceType];
    if (!spec) throw new Error(`Unknown EC2 instance type: "${instanceType}"`);
    return spec;
}

/**
 * AWS Fargate standard task-size catalogue.
 *
 * Each entry is one valid Fargate task size, listed in the AWS documentation
 * (see https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-cpu-memory.html).
 * Anyone running on Fargate selects from these combinations. Tasks running
 * on ECS-on-EC2 may use arbitrary CPU/memory shares; those are registered
 * by the active deployment profile via ContainerInstance directly.
 */
export const FARGATE_TASK_SIZES = Object.freeze([
    // 0.25 vCPU
    { vCPUs: 0.25, memoryGB: 0.5 },
    { vCPUs: 0.25, memoryGB: 1 },
    { vCPUs: 0.25, memoryGB: 2 },
    // 0.5 vCPU
    { vCPUs: 0.5,  memoryGB: 1 },
    { vCPUs: 0.5,  memoryGB: 2 },
    { vCPUs: 0.5,  memoryGB: 3 },
    { vCPUs: 0.5,  memoryGB: 4 },
    // 1 vCPU (2-8 GB in 1 GB steps)
    { vCPUs: 1,    memoryGB: 2 },
    { vCPUs: 1,    memoryGB: 3 },
    { vCPUs: 1,    memoryGB: 4 },
    { vCPUs: 1,    memoryGB: 5 },
    { vCPUs: 1,    memoryGB: 6 },
    { vCPUs: 1,    memoryGB: 7 },
    { vCPUs: 1,    memoryGB: 8 },
    // 2 vCPU (4-16 GB in 1 GB steps -- common ones)
    { vCPUs: 2,    memoryGB: 4 },
    { vCPUs: 2,    memoryGB: 6 },
    { vCPUs: 2,    memoryGB: 8 },
    { vCPUs: 2,    memoryGB: 12 },
    { vCPUs: 2,    memoryGB: 16 },
    // 4 vCPU (8-30 GB)
    { vCPUs: 4,    memoryGB: 8 },
    { vCPUs: 4,    memoryGB: 12 },
    { vCPUs: 4,    memoryGB: 16 },
    { vCPUs: 4,    memoryGB: 24 },
    { vCPUs: 4,    memoryGB: 30 },
    // 8 vCPU (16-60 GB)
    { vCPUs: 8,    memoryGB: 16 },
    { vCPUs: 8,    memoryGB: 32 },
    { vCPUs: 8,    memoryGB: 60 },
    // 16 vCPU (32-120 GB)
    { vCPUs: 16,   memoryGB: 32 },
    { vCPUs: 16,   memoryGB: 64 },
    { vCPUs: 16,   memoryGB: 120 },
]);

/** Deterministic id for a Fargate task instance. */
export function fargateInstanceId(vCPUs, memoryGB) {
    const v = vCPUs < 1 ? vCPUs.toString().replace('0.', '0_') : String(vCPUs);
    const m = Number.isInteger(memoryGB) ? `${memoryGB}gb` : `${memoryGB.toString().replace('.', '_')}gb`;
    return `fargate-${v}vcpu-${m}`;
}
