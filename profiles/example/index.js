export { BRANDING }                       from './branding.js';
export { WORKFLOWS, DEFAULT_WORKFLOW_ID } from './workflows.js';
export { EXPERIMENTS }                    from './experiments.js';

// Defaults for the settings panel. Replace with the values of your own
// deployment region and data center.
export const SETTINGS_OVERRIDES = Object.freeze({
    carbonIntensityGramsPerKwh: 350,
    pue:                        1.2,
});

// Overview tab content for this deployment. The scope card lists what the
// study measures, the results card carries its headline numbers. Both are
// optional. Remove them and the Overview simply hides those cards.
export const OVERVIEW_SCOPE = [
    { status: 'ok',      text: 'ECS tasks on EC2, including the always-on cluster' },
    { status: 'ok',      text: 'AWS Lambda, per invocation' },
    { status: 'partial', text: 'Managed database, estimated' },
    { status: 'out',     text: 'Storage (S3), network egress, monitoring overhead' },
];

export const OVERVIEW_RESULTS = {
    title: 'Availability dominates the footprint, not computation',
    intro: 'Illustrative example: one completed order is approximately <strong>0.7 g CO₂e</strong>. Active computation is a small fraction, whereas reserved capacity for 24/7 availability and server manufacturing account for the majority. The composition is as follows:',
    mix: [
        { kind: 'embodied', label: 'Hardware embodied',   pct: '48 %', note: 'server manufacture, amortized over lifetime' },
        { kind: 'idle',     label: 'Operational · idle',   pct: '46 %', note: 'reserved capacity for 24/7 availability' },
        { kind: 'active',   label: 'Operational · active', pct: '6 %',  note: 'computation performed per order' },
    ],
    foot: 'These numbers are placeholders from the example profile. Replace them with the results of your own study.',
};

// Cluster-amortized carbon, CCF workload-window method. One small
// always-on cluster as an example. Disable via the settings panel for
// serverless-only workflows.
export const AMORTIZED = Object.freeze({
    enabled: true,
    label:   'Example production baseline',
    annualThroughput:           100000,
    pue:                        1.2,
    carbonIntensityGramsPerKwh: 350,
    clusters: [
        {
            id:                       'example-prod-cluster',
            label:                    'production ECS cluster · 8 vCPU',
            totalVCpu:                8,
            reservedVCpu:             8,
            avgCpuUtilizationPercent: 10,
        },
    ],
});
