import { ComputeInstance } from './compute-instance.js';

const _instances = new Map();

/**
 * Registry for ComputeInstance definitions. Instances are identified by their
 * `id`, so the workflow can reference them by name.
 */
export const ComputeRegistry = {
    register(instance) {
        if (!(instance instanceof ComputeInstance)) {
            throw new Error('ComputeRegistry.register() expects a ComputeInstance');
        }
        _instances.set(instance.id, instance);
        return instance;
    },

    get(id) {
        const inst = _instances.get(id);
        if (!inst) throw new Error(`Unknown compute instance: "${id}"`);
        return inst;
    },

    has(id)  { return _instances.has(id); },
    list()   { return [..._instances.values()]; },
};
