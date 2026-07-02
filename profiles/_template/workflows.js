export const WORKFLOWS = [
    {
        id:      'example-workflow',
        name:    'Example Workflow',
        version: 1,
        steps: [
            {
                id: 'step_one', label: 'First step', short: 'First', stage: '',
                operations: [
                    {
                        id:         'op_validate',
                        label:      'Validate input',
                        component:  'API service',
                        instanceId: 'lambda-512',
                        staticTelemetry: { durationMs: 200, cpuPercent: 70, memoryPercent: 30 },
                    },
                ],
            },
        ],
    },
];

export const DEFAULT_WORKFLOW_ID = 'example-workflow';
