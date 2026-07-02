/**
 * Telemetry providers return a normalised record
 * { durationMs, cpuPercent?, memoryPercent?, networkBytes?, gpuPercent?, meta? }
 * consumed by ComputeInstance.estimate().
 */

export class TelemetryProvider {
    constructor({ id, name, description = '', capabilities = {} }) {
        if (!id || !name) throw new Error('TelemetryProvider requires id and name');
        this.id = id;
        this.name = name;
        this.description = description;
        this.capabilities = capabilities;
    }

    async fetch(_ctx) {
        throw new Error(`${this.constructor.name} must implement fetch()`);
    }

    /**
     * Pre-flight validation against a workflow.
     * Returns issues of shape { severity: 'error' | 'warning', stepId, opId, message }.
     */
    validate(_workflow) { return []; }
}

const _providers = new Map();
const _enabled   = new Set();

export const TelemetryRegistry = {
    register(provider, { enabled = true } = {}) {
        if (!(provider instanceof TelemetryProvider)) {
            throw new Error('TelemetryRegistry.register() expects a TelemetryProvider');
        }
        _providers.set(provider.id, provider);
        if (enabled) _enabled.add(provider.id);
        return provider;
    },

    setEnabled(id, enabled) {
        if (enabled) _enabled.add(id); else _enabled.delete(id);
    },

    get(id)          { return _providers.get(id) || null; },
    isEnabled(id)    { return _enabled.has(id); },
    list()           { return [..._providers.values()]; },
    listEnabled()    { return this.list().filter(p => _enabled.has(p.id)); },
};
