import { TelemetryProvider, TelemetryRegistry } from './registry.js';

// Experimental. SAM Local provider: calls the local SAM API on 127.0.0.1:3000.
export class SamLocalTelemetryProvider extends TelemetryProvider {
    constructor() {
        super({
            id: 'sam-local',
            name: 'SAM Local (Docker)',
            description: 'Calls a local SAM API on 127.0.0.1:3000. Requires Docker + `sam local start-api`.',
            capabilities: { showAggregationPeriod: false },
        });
    }

    async fetch({ step }) {
        const res = await fetch('http://127.0.0.1:3000/dev', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'co2_calculation', step_id: step.id }),
        });
        if (!res.ok) throw new Error(`SAM Local HTTP ${res.status}`);
        const data = await res.json();
        // The agent may return the payload directly or wrapped in a Lambda
        // proxy envelope with a JSON string body.
        const payload = typeof data.body === 'string' ? JSON.parse(data.body) : (data.body ?? data);
        const t = payload.telemetry ?? {};
        return {
            durationMs: t.execution_time_ms ?? t.execution_ms ?? 0,
            meta: { source: 'sam-local', ...t },
        };
    }
}

TelemetryRegistry.register(new SamLocalTelemetryProvider());
