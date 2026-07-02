import { ComponentModel, ComponentRegistry, COMPONENT_TYPES } from './registry.js';
import { CPU_COEFFICIENTS } from '../config/constants.js';

/**
 * Teads / Boavizta concave CPU power curve, reused by CCF and Scaphandre.
 * Four anchor points { util → fraction of (max-idle) }, linearly interpolated.
 */
const TEADS_CURVE = Object.freeze([
    [0.00, 0.00],
    [0.10, 0.38],
    [0.50, 0.65],
    [1.00, 1.00],
]);

function teadsInterpolate(util) {
    for (let i = 1; i < TEADS_CURVE.length; i++) {
        const [x1, y1] = TEADS_CURVE[i - 1];
        const [x2, y2] = TEADS_CURVE[i];
        if (util <= x2) {
            const span = x2 - x1;
            const t = span === 0 ? 0 : (util - x1) / span;
            return y1 + (y2 - y1) * t;
        }
    }
    return 1;
}

export class TeadsCurveCPUModel extends ComponentModel {
    constructor(overrides = {}) {
        super({
            id: 'cpu-teads-curve',
            name: 'Teads / Boavizta curve',
            componentType: COMPONENT_TYPES.CPU,
            description:
                'Four-point piecewise-linear power-vs-utilization curve (Teads, '
              + 'reused by CCF/Boavizta). Non-linear alternative to the pure linear model.',
            constants: { ...CPU_COEFFICIENTS, ...overrides },
        });
    }

    estimateEnergyKwh(usage) {
        const { idleWattsPerVCpu, maxWattsPerVCpu } = this.constants;
        const vCPUs     = usage.vCPUs ?? 1;
        const util      = Math.max(0, Math.min(1, (usage.utilizationPercent ?? 50) / 100));
        const durationH = (usage.durationMs ?? 0) / 3_600_000;
        const fraction  = teadsInterpolate(util);
        const watts     = idleWattsPerVCpu + (maxWattsPerVCpu - idleWattsPerVCpu) * fraction;
        return (watts * vCPUs * durationH) / 1000;
    }
}

ComponentRegistry.register(new TeadsCurveCPUModel());
