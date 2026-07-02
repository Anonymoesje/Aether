import { TelemetryProvider, TelemetryRegistry } from './registry.js';

// Experimental. Mock provider: synthesises ±12% jittered telemetry, no network.
export class MockTelemetryProvider extends TelemetryProvider {
    constructor() {
        super({
            id: 'mock',
            name: 'Mock (Offline)',
            description: 'Simulates realistic per-operation durations with ±12% jitter. No network calls.',
            capabilities: { showAggregationPeriod: false },
        });
    }

    async fetch({ step, operation }) {
        const base = operation.telemetryOverrides?.baselineDurationMs
                  ?? operation.staticTelemetry?.durationMs
                  ?? 350;

        await new Promise(r => setTimeout(r, Math.min(base * 0.1, 90)));

        const inst     = operation.instanceId || 'lambda-512';
        const isLambda = inst.startsWith('lambda');
        const isGPU    = inst.includes('g4dn');
        const jitter   = base * (0.88 + Math.random() * 0.24);

        return {
            durationMs:    Math.round(jitter),
            cpuPercent:    isGPU ? 75 + Math.random() * 20 : isLambda ? 85 + Math.random() * 14 : 35 + Math.random() * 30,
            memoryPercent: isGPU ? 55 + Math.random() * 25 : isLambda ? 30 + Math.random() * 40 : 40 + Math.random() * 40,
            meta: { source: 'mock', stepId: step.id, opId: operation.id, instanceType: inst },
        };
    }
}

TelemetryRegistry.register(new MockTelemetryProvider());
