// Example order fulfillment workflow for a fictional web shop. It shows
// the features a real profile would use: inline container specs, Lambda
// presets, run-count multipliers, a custom step badge, and an unnumbered
// cross-cutting step. All telemetry values are illustrative.

const REGION = 'eu-west-1';

// Inline ECS task specs. Inline specs keep the workflow file
// self-contained so it can be imported anywhere.
const ORDER_SERVICE = {
    id: 'example-order-service', kind: 'container',
    vCPUs: 0.5, memoryGB: 1, architecture: 'arm', defaultCpuUtilization: 10,
    label: 'order-service · 0.5 vCPU · 1 GiB · ARM',
};
const INVENTORY_SERVICE = {
    id: 'example-inventory-service', kind: 'container',
    vCPUs: 0.25, memoryGB: 0.5, architecture: 'arm', defaultCpuUtilization: 10,
    label: 'inventory-service · 0.25 vCPU · 0.5 GiB · ARM',
};
const DOCGEN_SERVICE = {
    id: 'example-docgen-service', kind: 'container',
    vCPUs: 0.5, memoryGB: 2, architecture: 'arm', defaultCpuUtilization: 10,
    label: 'document-generator · 0.5 vCPU · 2 GiB · ARM',
};

const itemMultiplier = { key: 'itemCount', default: 3, min: 1, max: 50, label: 'items' };

export const WORKFLOWS = [
    {
        id:      'example-order-fulfillment',
        name:    'Example Order Fulfillment',
        version: 1,
        steps: [
            {
                id: 'step_intake', short: 'Intake', label: 'Order Intake and Validation', stage: 'Order',
                operations: [
                    {
                        id: 'validate_order', label: 'Validate order request',
                        component: 'order API', instanceId: 'lambda-512',
                        staticTelemetry: { durationMs: 180, cpuPercent: 80, memoryPercent: 35 },
                    },
                    {
                        id: 'persist_order', label: 'Persist order',
                        component: 'order-service', instance: ORDER_SERVICE,
                        staticTelemetry: { durationMs: 250, cpuPercent: 60, memoryPercent: 45 },
                    },
                ],
            },
            {
                id: 'step_payment', short: 'Payment', label: 'Payment Processing', stage: 'Order',
                operations: [
                    {
                        id: 'authorize_payment', label: 'Authorize payment',
                        component: 'payment gateway adapter', instanceId: 'lambda-1024',
                        staticTelemetry: { durationMs: 450, cpuPercent: 85, memoryPercent: 40 },
                    },
                    {
                        id: 'fraud_screening', label: 'Fraud screening',
                        component: 'risk engine', instanceId: 'lambda-1536',
                        staticTelemetry: { durationMs: 600, cpuPercent: 90, memoryPercent: 55 },
                    },
                ],
            },
            {
                id: 'step_inventory', short: 'Inventory', label: 'Stock Reservation', stage: 'Fulfillment',
                operations: [
                    {
                        id: 'reserve_stock', label: 'Reserve stock per item',
                        component: 'inventory-service', instance: INVENTORY_SERVICE,
                        multiplier: itemMultiplier,
                        staticTelemetry: { durationMs: 300, cpuPercent: 70, memoryPercent: 30 },
                    },
                ],
            },
            {
                id: 'step_documents', short: 'Documents', label: 'Invoice and Document Generation', stage: 'Fulfillment',
                operations: [
                    {
                        id: 'generate_invoice', label: 'Generate invoice PDF',
                        component: 'document-generator', instance: DOCGEN_SERVICE,
                        staticTelemetry: { durationMs: 800, cpuPercent: 85, memoryPercent: 60 },
                    },
                    {
                        id: 'store_document', label: 'Store document',
                        component: 'document store', instanceId: 'lambda-512',
                        staticTelemetry: { durationMs: 150, cpuPercent: 55, memoryPercent: 25 },
                    },
                ],
            },
            {
                id: 'step_shipping', short: 'Shipping', label: 'Carrier Booking and Confirmation', stage: 'Fulfillment',
                operations: [
                    {
                        id: 'book_carrier', label: 'Book carrier pickup',
                        component: 'carrier adapter', instanceId: 'lambda-1024',
                        staticTelemetry: { durationMs: 700, cpuPercent: 75, memoryPercent: 35 },
                    },
                    {
                        id: 'send_confirmation', label: 'Send confirmation email',
                        component: 'notification service', instanceId: 'lambda-256',
                        staticTelemetry: { durationMs: 120, cpuPercent: 50, memoryPercent: 20 },
                    },
                ],
            },
            {
                // Custom two-character badge instead of a sequence number,
                // the same way a BackOffice handoff step is marked.
                id: 'step_handoff', short: 'Back Office', label: 'Back-Office Handoff', stage: 'Settlement', badge: 'BO',
                operations: [
                    {
                        id: 'handoff_backoffice', label: 'Hand order over to back office',
                        component: 'order-service', instance: ORDER_SERVICE,
                        staticTelemetry: { durationMs: 400, cpuPercent: 65, memoryPercent: 40 },
                    },
                ],
            },
            {
                // Unnumbered cross-cutting step. Runs alongside the whole
                // flow rather than at one position in it.
                id: 'step_crosscutting', short: 'Cross-Cutting', label: 'Cross-Cutting Operations', stage: 'All Phases', hideNumber: true,
                operations: [
                    {
                        id: 'update_status', label: 'Update order status',
                        component: 'order-service', instance: ORDER_SERVICE,
                        multiplier: { key: 'statusUpdates', default: 8, min: 1, max: 40, label: 'updates' },
                        staticTelemetry: { durationMs: 150, cpuPercent: 55, memoryPercent: 35 },
                    },
                    {
                        id: 'emit_audit_events', label: 'Emit audit events',
                        component: 'audit trail', instanceId: 'lambda-256',
                        multiplier: { key: 'auditEvents', default: 12, min: 1, max: 60, label: 'events' },
                        staticTelemetry: { durationMs: 60, cpuPercent: 45, memoryPercent: 15 },
                    },
                ],
            },
        ],
    },
];

export const DEFAULT_WORKFLOW_ID = 'example-order-fulfillment';
