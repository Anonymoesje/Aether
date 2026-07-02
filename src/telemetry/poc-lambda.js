import { TelemetryProvider, TelemetryRegistry } from './registry.js';

// Experimental. PoC Lambda provider: POSTs to an API-Gateway-backed demo
// Lambda and reads execution telemetry back from the response.
const DEFAULT_STAGE  = '/dev';
const DEFAULT_ACTION = 'co2_calculation';

export class PocLambdaTelemetryProvider extends TelemetryProvider {
    constructor() {
        super({
            id: 'poc-lambda',
            name: 'PoC Lambda (Direct)',
            description: 'Invokes a deployed demo Lambda via API Gateway and reads back execution telemetry.',
            capabilities: { showAggregationPeriod: false },
        });
    }

    async fetch({ step }) {
        const cfg = globalThis.config ?? {};
        if (!cfg.apiGatewayUrl) throw new Error('apiGatewayUrl not configured');

        const base   = cfg.apiGatewayUrl.replace(/\/$/, '');
        const stage  = (cfg.pocLambda?.stage  ?? DEFAULT_STAGE).replace(/^([^/])/, '/$1');
        const action = cfg.pocLambda?.action ?? DEFAULT_ACTION;
        const url    = `${base}${stage}`;

        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-api-key': cfg.apiKey ?? '' },
            body: JSON.stringify({ action, step_id: step.id }),
        });
        if (!res.ok) throw new Error(`PoC Lambda HTTP ${res.status} at ${url}`);
        const data = await res.json();
        const payload = typeof data.body === 'string' ? JSON.parse(data.body) : (data.body ?? data);
        const t = payload.telemetry ?? {};

        return {
            durationMs:    t.execution_time_ms ?? t.execution_ms ?? 0,
            cpuPercent:    t.cpu_percent ?? undefined,
            memoryPercent: t.memory_percent ?? undefined,
            networkBytes:  t.network_bytes_out ?? undefined,
            meta: { source: 'poc-lambda', endpoint: url, action, ...t },
        };
    }
}

TelemetryRegistry.register(new PocLambdaTelemetryProvider());
