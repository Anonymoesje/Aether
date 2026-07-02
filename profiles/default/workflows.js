export const WORKFLOWS = [
    {
        id:      'generic-three-step',
        name:    'Generic Three-Step Workflow',
        version: 1,
        steps: [
            {
                id: 'step_intake', label: 'Intake', short: 'Intake', stage: 'Stage A',
                operations: [
                    {
                        id:         'intake_validate',
                        label:      'Validate request',
                        component:  'API service',
                        instanceId: 'lambda-1024',
                        staticTelemetry: { durationMs: 250, cpuPercent: 80, memoryPercent: 35 },
                    },
                ],
            },
            {
                id: 'step_process', label: 'Process', short: 'Process', stage: 'Stage B',
                operations: [
                    {
                        id:         'process_compute',
                        label:      'Compute step',
                        component:  'Compute service',
                        instanceId: 'lambda-1769',
                        staticTelemetry: { durationMs: 600, cpuPercent: 90, memoryPercent: 50 },
                    },
                    {
                        id:         'process_persist',
                        label:      'Persist results',
                        component:  'Storage service',
                        instanceId: 'lambda-512',
                        staticTelemetry: { durationMs: 180, cpuPercent: 60, memoryPercent: 25 },
                    },
                ],
            },
            {
                id: 'step_notify', label: 'Notify', short: 'Notify', stage: 'Stage C',
                operations: [
                    {
                        id:         'notify_send',
                        label:      'Send notification',
                        component:  'Notification service',
                        instanceId: 'lambda-512',
                        staticTelemetry: { durationMs: 120, cpuPercent: 50, memoryPercent: 20 },
                    },
                ],
            },
        ],
    },
];

export const DEFAULT_WORKFLOW_ID = 'generic-three-step';
