import { formatCO2, formatEnergy } from '../carbon/estimate.js';

/**
 * Renders the per-operation formula breakdown, one card per enabled
 * component, with real numbers substituted. Driven by orchestrator
 * lifecycle hooks (onOperationStart / onOperationComplete).
 */
export class LiveCalcView {
    constructor() {
        this.root  = document.getElementById('liveCalcPanel');
        this.step  = document.getElementById('liveCalcStep');
        this.body  = document.getElementById('liveCalcBody');
    }

    reset() {
        this.root?.classList.add('hidden');
        if (this.body) this.body.innerHTML = '';
        if (this.step) this.step.textContent = '';
    }

    /**
     * Hide the panel when the run finishes. The per operation breakdown
     * is only useful as a live preview during execution. After the run
     * the totals card plus the emissions breakdown panel below it carry
     * the full summary so this transient detail is intentionally
     * dismissed to avoid the user mistaking the last operation for the
     * total of all operations.
     */
    done() {
        this.root?.classList.add('hidden');
    }

    setActive(step) {
        if (!this.root) return;
        this.root.classList.remove('hidden');
        this.step.textContent = `${step.label}`;
    }

    showOperation({ step, op, result, context }) {
        if (!this.root || !result) return;
        this.root.classList.remove('hidden');
        this.step.textContent = `${step.label} → ${op.label}`;

        const mul = result.multiplier;
        const single = result.singleEstimate;
        const est    = result.estimate;
        const pue    = single.pue ?? context.pue ?? 1;
        const gci    = single.carbonIntensity ?? context.carbonIntensity ?? 0;

        const breakdown = single.breakdown.map(b => this._renderComponent(b, pue, gci)).join('');

        const header = `
            <div class="lc-head">
                <span class="lc-pill">${op.component ?? 'operation'}</span>
                <span class="lc-instance">${op.getInstance?.()?.label ?? op.instanceId}</span>
                <span class="lc-mul">×${mul}</span>
            </div>
            <div class="lc-totals">
                <div class="lc-hero"><span>single</span><strong>${formatCO2(single.co2Kg, true)}</strong></div>
                <div class="lc-hero"><span>×${mul} total</span><strong>${formatCO2(est.co2Kg, true)}</strong></div>
                <div><span>energy</span><strong>${formatEnergy(est.energyKwh, true)}</strong></div>
                <div><span>PUE</span><strong>${pue.toFixed(3)}</strong></div>
                <div><span>grid</span><strong>${gci.toFixed(1)} gCO₂/kWh</strong></div>
            </div>
        `;

        this.body.innerHTML = header + `<div class="lc-breakdown">${breakdown}</div>`;
    }

    _renderComponent(b, pue, gci) {
        const formula   = this._formulaFor(b, pue, gci);
        const hasCo2    = b.co2Grams > 0;
        const hasEnergy = b.energyKwh > 0;
        // Embodied carbon has no runtime energy term so the Energy row is
        // omitted entirely instead of showing an empty placeholder. This
        // matches the model formula M = TE × (TR/EL) × RS which produces
        // grams directly without going through energy.
        const isEmbodied = b.componentType === 'embodied';

        const energyPart = isEmbodied ? '' : `
            <div class="lc-metric">
                <span class="lc-metric-label">Energy</span>
                <span class="lc-energy${hasEnergy ? '' : ' muted'}">${hasEnergy ? formatEnergy(b.energyKwh, true) : '—'}</span>
            </div>`;
        const co2Part = `
            <div class="lc-metric">
                <span class="lc-metric-label">CO₂</span>
                <span class="lc-co2${hasCo2 ? '' : ' muted'}">${hasCo2 ? formatCO2(b.co2Grams / 1000, true) : '—'}</span>
            </div>`;

        return `
            <div class="lc-row" data-type="${b.componentType}">
                <div class="lc-row-content">
                    <div class="lc-row-head">
                        <span class="lc-type">${b.componentType}</span>
                        <span class="lc-model"><code>${b.modelId}</code></span>
                        <div class="lc-metrics">${energyPart}${co2Part}</div>
                    </div>
                    <div class="lc-formula">${formula}</div>
                    <div class="lc-inputs">${this._inputsOf(b.usage)}</div>
                </div>
            </div>
        `;
    }

    _formulaFor(b, pue, gci) {
        switch (b.componentType) {
            case 'cpu':     return `(idle + util × (max − idle)) × vCPUs × duration<sub>h</sub> / 1000`;
            case 'memory':  return `W/GB × GB × duration<sub>h</sub> / 1000`;
            case 'network': return `kWh/GB × bytes / 10⁹`;
            case 'storage': return `Wh/TB·h × sizeTB × duration<sub>h</sub> / 1000`;
            case 'gpu':     return `TDP × (idle + util × (1 − idle)) × count × duration<sub>h</sub> / 1000`;
            case 'embodied':return `<strong>M</strong> = TE × (TR / EL) × RS &nbsp; <em>(direct gCO₂, bypasses PUE)</em>`;
            default:        return `model-defined`;
        }
    }

    _inputsOf(usage) {
        if (!usage) return '';
        return Object.entries(usage)
            .map(([k, v]) => `<span class="lc-chip"><em>${k}</em><b>${this._fmt(v)}</b></span>`)
            .join('');
    }

    _fmt(v) {
        if (typeof v !== 'number') return String(v);
        if (v === 0) return '0';
        if (Math.abs(v) < 0.001 || Math.abs(v) >= 1e6) return v.toExponential(3);
        return v % 1 === 0 ? v.toFixed(0) : v.toFixed(3);
    }
}
