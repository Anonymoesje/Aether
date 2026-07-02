import { ComponentRegistry, COMPONENT_TYPES } from '../components/registry.js';

// Coefficients tab: edit every model.constants[key] directly. Models re-read
// their constants on each estimate, so changes apply to the next run.
// Published defaults are snapshotted for the Reset button.

const COMPONENT_LABELS = {
    [COMPONENT_TYPES.CPU]:      'CPU',
    [COMPONENT_TYPES.MEMORY]:   'Memory',
    [COMPONENT_TYPES.NETWORK]:  'Network',
    [COMPONENT_TYPES.STORAGE]:  'Storage',
    [COMPONENT_TYPES.GPU]:      'GPU',
    [COMPONENT_TYPES.EMBODIED]: 'Embodied',
};

const COMPONENT_NOTES = {
    [COMPONENT_TYPES.EMBODIED]:
        'Embodied carbon is the CO₂e from manufacturing the server hardware. It is counted once and '
      + 'spread across everything the server does over its working life, set here to four years '
      + '(35040 hours). Each run is charged its share with M = TE × (TR / EL) × RS. TE is the total '
      + 'embodied carbon of a server (serverEmbodiedKgCo2e), EL is the server lifetime '
      + '(serverLifetimeHours), TR is how long the operation reserves the hardware, and RS is the '
      + 'fraction of the server it uses, derived from serverVCpus and serverMemoryGB. A longer '
      + 'lifetime or a smaller share lowers the embodied carbon attributed to each run.',
};

export class CoefficientsView {
    constructor({ settings, onChange } = {}) {
        this.root     = document.getElementById('coefficientsRoot');
        this.settings = settings;
        this.onChange = onChange ?? (() => {});
        this.originals = new Map();   // modelId → { ...constants }
        this._snapshotOriginals();
        this.render();
    }

    _snapshotOriginals() {
        for (const type of ComponentRegistry.componentTypes()) {
            for (const model of ComponentRegistry.list(type)) {
                if (!this.originals.has(model.id)) {
                    this.originals.set(model.id, { ...model.constants });
                }
            }
        }
    }

    render() {
        if (!this.root) return;

        const groups = ComponentRegistry.componentTypes().map(type => {
            const models = ComponentRegistry.list(type);
            const items  = models.map(m => this._renderModel(m)).join('');
            const note   = COMPONENT_NOTES[type]
                ? `<p class="coef-note">${COMPONENT_NOTES[type]}</p>` : '';
            return `
                <details class="coef-group" open>
                    <summary>
                        <span class="coef-group-label">${COMPONENT_LABELS[type] ?? type}</span>
                        <span class="coef-group-count">${models.length} model${models.length !== 1 ? 's' : ''}</span>
                    </summary>
                    ${note}
                    <div class="coef-models">${items}</div>
                </details>
            `;
        }).join('');

        this.root.innerHTML = `
            <div class="coef-toolbar">
                <button id="coefReset" class="btn-ghost">Reset all to published defaults</button>
            </div>
            ${groups}
        `;

        this._bind();
    }

    _renderModel(model) {
        const rows = Object.entries(model.constants).map(([key, value]) => {
            if (typeof value !== 'number') return '';
            return `
                <div class="coef-row">
                    <label title="${model.description ?? ''}">${key}</label>
                    <input type="number" step="any"
                           data-model="${model.id}" data-component="${model.componentType}" data-key="${key}"
                           value="${value}" class="coef-input">
                    <span class="coef-original">default ${this._formatNumber(this.originals.get(model.id)?.[key])}</span>
                </div>
            `;
        }).join('');

        return `
            <div class="coef-model">
                <div class="coef-model-head">
                    <span class="coef-model-name">${model.name}</span>
                    <span class="coef-model-id"><code>${model.id}</code></span>
                </div>
                ${rows || '<p class="coef-empty">No tunable constants.</p>'}
            </div>
        `;
    }

    _formatNumber(v) {
        if (v == null) return '—';
        if (Math.abs(v) < 0.001 || Math.abs(v) >= 1000) return v.toExponential(3);
        return String(v);
    }

    _bind() {
        this.root.querySelectorAll('input.coef-input').forEach(inp => {
            inp.addEventListener('input', () => {
                const { component, model: modelId, key } = inp.dataset;
                const model = ComponentRegistry.get(component, modelId);
                if (!model) return;
                const n = parseFloat(inp.value);
                if (!Number.isFinite(n)) return;
                model.constants[key] = n;
                this.onChange({ modelId, key, value: n });
            });
        });

        this.root.querySelector('#coefReset')?.addEventListener('click', () => {
            for (const [modelId, originals] of this.originals.entries()) {
                for (const type of ComponentRegistry.componentTypes()) {
                    const model = ComponentRegistry.get(type, modelId);
                    if (!model) continue;
                    for (const [k, v] of Object.entries(originals)) {
                        if (typeof v === 'number') model.constants[k] = v;
                    }
                }
            }
            this.render();
            this.onChange({ reset: true });
        });
    }
}
