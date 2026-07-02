import { ComponentRegistry, COMPONENT_TYPES } from '../components/registry.js';
import { TelemetryRegistry } from '../telemetry/registry.js';
import { SETTINGS_DEFAULTS } from '../config/constants.js';

const COMPONENT_LABELS = {
    [COMPONENT_TYPES.CPU]:      'CPU',
    [COMPONENT_TYPES.MEMORY]:   'Memory',
    [COMPONENT_TYPES.NETWORK]:  'Network',
    [COMPONENT_TYPES.STORAGE]:  'Storage',
    [COMPONENT_TYPES.GPU]:      'GPU',
    [COMPONENT_TYPES.EMBODIED]: 'Embodied',
};

const DEFAULT_ENABLED = SETTINGS_DEFAULTS.enabledComponents;

/**
 * Settings cog: telemetry provider, gCO2/kWh + PUE, enabled components and
 * model picks per component, CloudWatch window. Per-operation values live in
 * the Workflow Editor instead.
 */
export class SettingsManager {
    constructor() {
        this.panel          = document.getElementById('settingsPanel');
        this.btn            = document.getElementById('settingsBtn');
        this.providerSelect = document.getElementById('providerSelect');
        this.providerDesc   = document.getElementById('providerDesc');
        this.componentsRoot = document.getElementById('cfgComponents');

        this.btn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.panel.classList.toggle('hidden');
        });
        document.addEventListener('click', (e) => {
            if (!this.panel.contains(e.target) && !this.btn.contains(e.target)) {
                this.panel.classList.add('hidden');
            }
        });

        this._applyInputDefaults();
        this._populateProviders();
        this._populateComponents();

        this.providerSelect.addEventListener('change', () => {
            this._updateProviderDesc();
            this._updateVisibility();
        });

        document.getElementById('cfgAggPeriod')
            ?.addEventListener('change', () => this._propagateWindow());
        this._propagateWindow();
        this._updateVisibility();
    }

    /** Mirror the cog's CloudWatch window into globalThis.config so the AWS-Direct provider sees it without a reload. */
    _propagateWindow() {
        const value = parseInt(this.getAggregationPeriod(), 10);
        if (!Number.isFinite(value)) return;
        globalThis.config = globalThis.config ?? {};
        globalThis.config.aws = globalThis.config.aws ?? {};
        globalThis.config.aws.windowSeconds = value;
    }

    _applyInputDefaults() {
        // Layered: framework defaults ← profile overrides ← user config.js.
        // applyProfile() already merged profile.SETTINGS_OVERRIDES into
        // globalThis.config before this runs, so a single lookup covers
        // both. Falls back to the framework defaults when neither set.
        const cfg = globalThis.config ?? {};
        const set = (id, value) => {
            const el = document.getElementById(id);
            if (el) el.value = value;
        };
        set('cfgCarbonIntensity',
            cfg.carbonIntensityGramsPerKwh ?? SETTINGS_DEFAULTS.carbonIntensityGramsPerKwh);
        set('cfgPUE',
            cfg.pue ?? SETTINGS_DEFAULTS.pue);
        set('cfgAggPeriod',
            cfg.aggregationPeriod ?? SETTINGS_DEFAULTS.aggregationPeriod);
    }

    _populateProviders() {
        const providers = TelemetryRegistry.list();
        this.providerSelect.innerHTML = providers.map(p => {
            const enabled = TelemetryRegistry.isEnabled(p.id);
            const attrs   = enabled ? '' : 'disabled style="color:#666"';
            const suffix  = enabled ? '' : ' (disabled)';
            return `<option value="${p.id}" ${attrs}>${p.name}${suffix}</option>`;
        }).join('');

        const first = providers.find(p => TelemetryRegistry.isEnabled(p.id));
        if (first) this.providerSelect.value = first.id;
        this._updateProviderDesc();
    }

    _updateProviderDesc() {
        this.providerDesc.textContent = this.getProvider()?.description ?? '';
    }

    _updateVisibility() {
        const showAgg = this.getProvider()?.capabilities?.showAggregationPeriod !== false;

        const aggRow = document.getElementById('cfgAggPeriod')?.closest('.settings-row');
        if (aggRow) aggRow.style.display = showAgg ? '' : 'none';

        document.querySelectorAll('.settings-panel h3.settings-section').forEach(h3 => {
            if (h3.textContent.trim() === 'AGGREGATION') h3.style.display = showAgg ? '' : 'none';
        });
    }

    _populateComponents() {
        if (!this.componentsRoot) return;
        this.componentsRoot.innerHTML = ComponentRegistry.componentTypes().map(type => {
            const models  = ComponentRegistry.list(type);
            const dflt    = ComponentRegistry.getDefault(type);
            const checked = DEFAULT_ENABLED.includes(type) ? 'checked' : '';
            const options = models.map(m =>
                `<option value="${m.id}" ${m.id === dflt?.id ? 'selected' : ''}>${m.name}</option>`
            ).join('');
            return `
                <div class="settings-row component-row">
                    <label class="component-toggle">
                        <input type="checkbox" data-component="${type}" ${checked}>
                        <span>${COMPONENT_LABELS[type] ?? type}</span>
                    </label>
                    <select class="settings-input component-model" data-component="${type}">${options}</select>
                </div>
            `;
        }).join('');
    }

    getProvider()   { return TelemetryRegistry.get(this.providerSelect.value); }
    getProviderId() { return this.providerSelect.value; }

    getCarbonIntensity() {
        return parseFloat(document.getElementById('cfgCarbonIntensity').value)
            || SETTINGS_DEFAULTS.carbonIntensityGramsPerKwh;
    }

    getPUE() {
        return parseFloat(document.getElementById('cfgPUE').value) || SETTINGS_DEFAULTS.pue;
    }

    getAggregationPeriod() {
        return document.getElementById('cfgAggPeriod')?.value || SETTINGS_DEFAULTS.aggregationPeriod;
    }

    // Whether cluster-amortized carbon is added to each run's totals.
    // Default on. Turn off for serverless-only workflows with no
    // always-on cluster.
    getAmortizedEnabled() {
        const el = document.getElementById('cfgAmortized');
        return el ? el.checked : true;
    }

    getEnabledComponents() {
        if (!this.componentsRoot) return DEFAULT_ENABLED;
        return [...this.componentsRoot.querySelectorAll('input[type=checkbox]')]
            .filter(cb => cb.checked)
            .map(cb => cb.dataset.component);
    }

    getSelectedModels() {
        if (!this.componentsRoot) return {};
        return Object.fromEntries(
            [...this.componentsRoot.querySelectorAll('select.component-model')]
                .map(sel => [sel.dataset.component, sel.value]),
        );
    }
}
