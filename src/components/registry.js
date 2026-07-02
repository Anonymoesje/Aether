// ComponentModel maps usage to kWh for a single component. PUE and grid
// intensity are applied later by EstimationContext.

export const COMPONENT_TYPES = Object.freeze({
    CPU:      'cpu',
    MEMORY:   'memory',
    NETWORK:  'network',
    STORAGE:  'storage',
    GPU:      'gpu',
    EMBODIED: 'embodied',
});

export class ComponentModel {
    constructor({ id, name, componentType, description = '', constants = {} }) {
        if (!id || !name || !componentType) {
            throw new Error('ComponentModel requires id, name and componentType');
        }
        this.id = id;
        this.name = name;
        this.componentType = componentType;
        this.description = description;
        this.constants = constants;
    }

    estimateEnergyKwh(_usage, _context) { return 0; }

    // Returns gCO2e directly, skipping PUE and grid intensity. Used by
    // embodied models. Return null to use estimateEnergyKwh instead.
    estimateDirectCo2Grams(_usage, _context) { return null; }
}

const _models   = new Map();   // componentType -> Map<id, model>
const _defaults = new Map();

export const ComponentRegistry = {
    register(model, { makeDefault = false } = {}) {
        if (!(model instanceof ComponentModel)) {
            throw new Error('ComponentRegistry.register() expects a ComponentModel');
        }
        let group = _models.get(model.componentType);
        if (!group) {
            group = new Map();
            _models.set(model.componentType, group);
        }
        group.set(model.id, model);
        if (makeDefault || !_defaults.has(model.componentType)) {
            _defaults.set(model.componentType, model.id);
        }
    },

    get(componentType, id) {
        return _models.get(componentType)?.get(id) || null;
    },

    getDefault(componentType) {
        const id = _defaults.get(componentType);
        return id ? this.get(componentType, id) : null;
    },

    setDefault(componentType, id) {
        if (!this.get(componentType, id)) {
            throw new Error(`Unknown model "${id}" for component "${componentType}"`);
        }
        _defaults.set(componentType, id);
    },

    list(componentType) {
        const group = _models.get(componentType);
        return group ? [...group.values()] : [];
    },

    componentTypes() {
        return [..._models.keys()];
    },
};
