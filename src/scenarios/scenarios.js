/** Comparison scenarios. Each bundles a per-component model choice and an enabled-components set. */

export const COMPARISON_SCENARIOS = [
    {
        id: 'baseline-ccf',
        name: 'CCF baseline (linear CPU, operational only)',
        summary: 'Cloud Carbon Footprint default. Linear CPU, DRAM and SWD network. No embodied carbon.',
        models: {
            cpu:      'cpu-linear',
            memory:   'memory-linear',
            network:  'network-swd',
            storage:  'storage-linear',
            gpu:      'gpu-linear',
            embodied: 'embodied-none',
        },
        enabledComponents: ['cpu', 'memory', 'network'],
    },
    {
        id: 'ccf-fallback-50',
        name: 'CCF fallback (50% static util)',
        summary: 'Identical to the CCF baseline but ignores telemetry.cpuPercent. Demonstrates the 50% static fallback.',
        models: {
            cpu:      'cpu-ccf-constant',
            memory:   'memory-linear',
            network:  'network-swd',
            storage:  'storage-linear',
            gpu:      'gpu-linear',
            embodied: 'embodied-none',
        },
        enabledComponents: ['cpu', 'memory', 'network'],
    },
    {
        id: 'sci-average',
        name: 'SCI Average Power',
        summary: 'Green Software Foundation midpoint CPU, operational-only.',
        models: {
            cpu:      'cpu-sci-average',
            memory:   'memory-linear',
            network:  'network-swd',
            storage:  'storage-linear',
            gpu:      'gpu-linear',
            embodied: 'embodied-none',
        },
        enabledComponents: ['cpu', 'memory', 'network'],
    },
    {
        id: 'teads-curve',
        name: 'Teads / Boavizta curve',
        summary: 'Non-linear CPU curve. Shows how linear assumptions misestimate at partial load.',
        models: {
            cpu:      'cpu-teads-curve',
            memory:   'memory-linear',
            network:  'network-swd',
            storage:  'storage-linear',
            gpu:      'gpu-linear',
            embodied: 'embodied-none',
        },
        enabledComponents: ['cpu', 'memory', 'network'],
    },
    {
        id: 'awwad-full',
        name: 'Awwad full (CPU + memory + network + storage + embodied)',
        summary: 'Implements C_op = (E_mem + E_cpu + E_net + E_storage) × PUE × I_grid plus SCI embodied.',
        models: {
            cpu:      'cpu-linear',
            memory:   'memory-linear',
            network:  'network-swd',
            storage:  'storage-linear',
            gpu:      'gpu-linear',
            embodied: 'embodied-sci',
        },
        enabledComponents: ['cpu', 'memory', 'network', 'storage', 'embodied'],
    },
    {
        id: 'sci-complete',
        name: 'SCI complete (O + M per R)',
        summary: 'SCI Average power operational + SCI amortized embodied per invocation.',
        models: {
            cpu:      'cpu-sci-average',
            memory:   'memory-linear',
            network:  'network-swd',
            storage:  'storage-linear',
            gpu:      'gpu-linear',
            embodied: 'embodied-sci',
        },
        enabledComponents: ['cpu', 'memory', 'network', 'storage', 'embodied', 'gpu'],
    },
    {
        id: 'network-negligible',
        name: 'Nedevschi (network negligible)',
        summary: 'As Awwad full, with network energy set to zero per Nedevschi et al. NSDI 2008.',
        models: {
            cpu:      'cpu-linear',
            memory:   'memory-linear',
            network:  'network-negligible',
            storage:  'storage-linear',
            gpu:      'gpu-linear',
            embodied: 'embodied-sci',
        },
        enabledComponents: ['cpu', 'memory', 'network', 'storage', 'embodied'],
    },
    {
        id: 'ccf-network',
        name: 'CCF networking coefficient',
        summary: 'As Awwad full, but networking uses the low CCF coefficient (0.001 kWh/GB) in place of SWD. Shows how much the network coefficient choice moves the total.',
        models: {
            cpu:      'cpu-linear',
            memory:   'memory-linear',
            network:  'network-ccf',
            storage:  'storage-linear',
            gpu:      'gpu-linear',
            embodied: 'embodied-sci',
        },
        enabledComponents: ['cpu', 'memory', 'network', 'storage', 'embodied'],
    },
    {
        id: 'cpu-only',
        name: 'CPU-only (minimal proxy)',
        summary: 'Ignores everything except CPU. Shows the lower bound of the estimate.',
        models: {
            cpu:      'cpu-linear',
            memory:   'memory-linear',
            network:  'network-swd',
            storage:  'storage-linear',
            gpu:      'gpu-linear',
            embodied: 'embodied-none',
        },
        enabledComponents: ['cpu'],
    },
];

export function getScenario(id) {
    return COMPARISON_SCENARIOS.find(s => s.id === id) || null;
}
