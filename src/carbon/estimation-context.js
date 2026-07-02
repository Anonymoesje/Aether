import { ComponentRegistry, COMPONENT_TYPES } from '../components/registry.js';

/**
 * Bundle of everything ComputeInstance.estimate() needs: carbon-intensity
 * and PUE providers, enabled components, chosen model per component type.
 */
export class EstimationContext {
    constructor({
        region,
        carbonIntensity,
        pue,
        componentRegistry = ComponentRegistry,
        enabledComponents,
        selectedModels = {},
    }) {
        this.region = region;
        this.carbonIntensityProvider = carbonIntensity;
        this.pueProvider = pue;
        this.componentRegistry = componentRegistry;
        this.enabledComponents = new Set(
            enabledComponents ?? Object.values(COMPONENT_TYPES),
        );
        this.selectedModels = selectedModels;
    }

    isEnabled(componentType) {
        return this.enabledComponents.has(componentType);
    }

    modelFor(componentType) {
        const id = this.selectedModels[componentType];
        const model = id
            ? this.componentRegistry.get(componentType, id)
            : this.componentRegistry.getDefault(componentType);
        if (!model) {
            throw new Error(`No model available for component "${componentType}"`);
        }
        return model;
    }

    async getCarbonIntensity() {
        return this.carbonIntensityProvider.getIntensity(this.region);
    }

    async getPUE() {
        return this.pueProvider.getPUE(this.region);
    }
}
