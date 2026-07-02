import { applyProviderConfig, applyProfile } from './bootstrap.js';
import { RuntimeConfig }       from './config/runtime-config.js';
import { getBrand }            from './ui/branding.js';
import { DEFAULT_REGION }      from './data/regions.js';

import { StaticCarbonIntensity, ElectricityMapsCarbonIntensity } from './carbon/carbon-intensity.js';
import { StaticPUE }            from './carbon/pue.js';
import { EstimationContext }    from './carbon/estimation-context.js';
import { Orchestrator }         from './workflow/orchestrator.js';
import { ComparisonRunner }     from './workflow/comparison.js';
import { WorkflowStore, STORAGE_KEYS as WORKFLOW_STORAGE_KEYS } from './workflow/workflow-store.js';
import { formatCO2 }            from './carbon/estimate.js';
import { loadCcft }             from './data/aws-sustainability.js';
import { RunHistory }           from './data/run-history.js';
import { computeAmortized, applyAmortizedToReport } from './carbon/amortized.js';
import { EMBODIED_COEFFICIENTS } from './config/constants.js';
import { getProfile }           from '../profiles/registry.js';

import { HUDManager }           from './ui/hud.js';
import { SettingsManager }      from './ui/settings.js';
import { ComparisonView }       from './ui/comparison-view.js';
import { WorkflowEditorView }   from './ui/workflow-editor-view.js';
import { CoefficientsView }     from './ui/coefficients-view.js';
import { LiveCalcView }         from './ui/live-calc-view.js';
import { GlossaryView }         from './ui/glossary-view.js';
import { OverviewView }         from './ui/overview-view.js';
import { CredentialsView }      from './ui/credentials-view.js';
import { CarbonMapView }        from './ui/carbon-map-view.js';
import { ExperimentView }       from './ui/experiment-view.js';
import { mountDiagnosticsButton } from './ui/diagnostics.js';
import { ExperimentStore }      from './experiment/store.js';
import { createEmApi }          from './ui/carbon-map/em-api.js';
import { EmStatusIndicator }    from './ui/em-status.js';
import { Tabs }                 from './ui/tabs.js';

class SystemController {
    constructor() {
        try {
            this._init();
        } catch (err) {
            console.error('[boot] SystemController failed to initialise:', err);
            renderRecoveryBanner(err);
        }
    }

    _init() {
        RuntimeConfig.apply();
        applyProfile(globalThis.config?.profile, globalThis.config?.branding ?? {});
        applyProviderConfig(globalThis.config ?? {});

        this.workflow = WorkflowStore.toLiveWorkflow();

        this.hud          = new HUDManager(this.workflow);
        this.settings     = new SettingsManager();
        this.comparison   = new ComparisonView();
        this.workflowEditor = new WorkflowEditorView({
            getProviderId: () => this.settings.getProviderId(),
            getServerUrl:  () => globalThis.config?.serverUrl ?? 'http://localhost:3001',
            onWorkflowChange: () => this._onWorkflowChange(),
        });
        this.coefficients = new CoefficientsView({ settings: this.settings });
        this.liveCalc     = new LiveCalcView();
        this.glossary     = new GlossaryView();
        this.overview     = new OverviewView();
        this.credentials  = new CredentialsView({
            onChange: () => this._onCredentialsChanged(),
        });
        this.carbonMap    = new CarbonMapView({
            getHomeZone:      () => this._getHomeZone(),
            getHomeIntensity: () => this.settings.getCarbonIntensity(),
            getServerUrl:     () => globalThis.config?.serverUrl ?? 'http://localhost:3001',
            getEmApiKey:      () => globalThis.config?.electricityMaps?.apiKey ?? '',
            getPue:           () => this.settings.getPUE(),
        });

        // Shared EM API instance for the experiment tab. The carbon-map view
        // owns its own copy with the same configuration -- using a separate
        // instance here keeps the mode-decision cache scoped to the tab.
        this._experimentEm = createEmApi(
            () => globalThis.config?.serverUrl ?? 'http://localhost:3001',
            () => globalThis.config?.electricityMaps?.apiKey ?? '',
        );

        this.experiment = new ExperimentView({
            getWorkflow:        () => this.workflow,
            runWorkflowOnce:    () => this._runWorkflowSilent(),
            getEmApi:           () => this._experimentEm,
            getPue:             () => this.settings.getPUE(),
            getCarbonIntensity: () => this.settings.getCarbonIntensity(),
            getInfrastructure:  () => this._infrastructureModel(),
        });

        this.emStatus = new EmStatusIndicator({
            el:          'emStatus',
            getEmApi:    () => this._experimentEm,
            getHomeZone: () => this._getHomeZone(),
        });

        this.tabs = new Tabs({
            onChange: (id) => {
                if (id === 'workflow')   this.workflowEditor.render();
                if (id === 'map')        this.carbonMap.render();
                if (id === 'experiment') this.experiment.render();
            },
        });

        this.ccft = null;

        mountDiagnosticsButton();

        this.btn         = document.getElementById('triggerBtn');
        this.btnText     = document.getElementById('btnText');
        this.compareBtn  = document.getElementById('compareBtn');
        this.btn.addEventListener('click', () => this.run());
        this.compareBtn?.addEventListener('click', () => this.runComparison());

        const awsInput = document.getElementById('awsCcftInput');
        awsInput?.addEventListener('change', (e) => this._handleCcftFile(e.target.files?.[0]));

        this._refreshRegionLabel();

        document.getElementById('providerSelect')
            ?.addEventListener('change', () => this.workflowEditor.render());

        this.emStatus.refresh();
    }

    _onWorkflowChange() {
        this.workflow = WorkflowStore.toLiveWorkflow();
        this.hud.setWorkflow(this.workflow);
    }

    _onCredentialsChanged() {
        applyProfile(globalThis.config?.profile, globalThis.config?.branding ?? {});
        applyProviderConfig(globalThis.config ?? {});
        this.settings?.render?.();
        this.workflowEditor?.render?.();
        this._refreshRegionLabel();
        this.carbonMap?.reloadData?.();
        this.emStatus?.refresh();
    }

    _refreshRegionLabel() {
        const regionEl = document.getElementById('regionLabel');
        if (!regionEl) return;

        const r = globalThis.config?.region ?? {};
        const id       = r.id       || DEFAULT_REGION.id;
        const location = r.location || DEFAULT_REGION.location;
        const intensity = globalThis.config?.carbonIntensityGramsPerKwh ?? 350;

        regionEl.textContent = `${id} · ${location}`;
        regionEl.title = `Reference region ${id} (${location}). Grid intensity: ${intensity} gCO₂/kWh.`;
    }

    _buildContext() {
        return new EstimationContext({
            region:            globalThis.config?.region?.id ?? 'unknown',
            carbonIntensity:   this._buildCarbonIntensityProvider(),
            pue:               new StaticPUE({ value: this.settings.getPUE() }),
            enabledComponents: this.settings.getEnabledComponents(),
            selectedModels:    this.settings.getSelectedModels(),
        });
    }

    /**
     * Run the active workflow without driving the HUD. Used by the
     * Experiment tab which only needs the report's energy and embodied
     * totals -- everything else (per-step CO₂, grid intensity, etc.) is
     * recomputed per matrix cell. Returns the orchestrator report.
     */
    async _runWorkflowSilent() {
        const provider = this.settings.getProvider();
        if (!provider) throw new Error('No telemetry provider selected.');
        const orch = new Orchestrator({
            workflow:          this.workflow,
            context:           this._buildContext(),
            telemetry:         provider,
            runCountOverrides: this.workflowEditor.getOverrides?.() ?? {},
        });
        return orch.run();
    }

    _buildCarbonIntensityProvider() {
        const em = globalThis.config?.electricityMaps;
        if (em?.apiKey && em?.zone) {
            return new ElectricityMapsCarbonIntensity({
                apiKey:              em.apiKey,
                zone:                em.zone,
                baseUrl:             em.baseUrl,                 // optional, default if unset
                fallbackGramsPerKwh: this.settings.getCarbonIntensity(),
            });
        }
        return new StaticCarbonIntensity({ gramsPerKwh: this.settings.getCarbonIntensity() });
    }

    async run() {
        const provider = this.settings.getProvider();
        if (!provider) { this._toast('Select a telemetry provider.', 'error'); return; }

        if (this.workflowEditor.hasUnsavedChanges?.()) {
            this._toast('Save the workflow before running. The Save button is in the editor toolbar.', 'warning');
            return;
        }

        this._onWorkflowChange();

        const issues = provider.validate?.(this.workflow) ?? [];
        const errors   = issues.filter(i => i.severity === 'error');
        const warnings = issues.filter(i => i.severity === 'warning');

        if (errors.length) {
            this._showIssues(errors,   'error',   `Cannot run with provider "${provider.name}".`);
            return;
        }
        if (warnings.length) {
            this._showIssues(warnings, 'warning', 'Workflow has warnings:');
        }

        this._lock(true);
        this.hud.reset();
        this.liveCalc.reset();
        this.tabs.select('run');

        const runtimeWarnings = [];
        const runtimeErrors   = [];
        const runCountOverrides = this.workflowEditor.getOverrides();

        // Adaptive animation pacing: keep total step-through time bounded
        // (~1.2 s of op delay + ~0.6 s of step delay) regardless of how many
        // operations the workflow has, so a 90-operation workflow does not
        // feel laggy while a small one still animates visibly.
        const totalOps = this.workflow.steps.reduce((n, s) => n + s.operations.length, 0) || 1;
        const opDelay   = Math.max(4, Math.min(40, Math.round(1200 / totalOps)));
        const stepDelay = Math.max(15, Math.min(60, Math.round(600 / this.workflow.steps.length)));

        const orchestrator = new Orchestrator({
            workflow:  this.workflow,
            context:   this._buildContext(),
            telemetry: provider,
            runCountOverrides,
            hooks: {
                onStepStart: ({ step, index }) => {
                    this.hud.onStepStart(index, step, runCountOverrides);
                    this.liveCalc.setActive(step);
                },
                onOperationStart: ({ op, stepIndex, opIndex }) =>
                    this.hud.onOperationStart(stepIndex, opIndex, op),
                onOperationComplete: async ({ step, op, stepIndex, opIndex, result }) => {
                    this.hud.onOperationComplete(stepIndex, opIndex, result);
                    this.liveCalc.showOperation({
                        step, op, result,
                        context: {
                            pue:             result.singleEstimate.pue,
                            carbonIntensity: result.singleEstimate.carbonIntensity,
                        },
                    });
                    if (result.telemetry?.meta?.warning) {
                        runtimeWarnings.push(result.telemetry.meta.warning);
                    }
                    await this._sleep(opDelay);
                },
                onStepComplete: async ({ index, result, runTotals }) => {
                    this.hud.onStepComplete(index, result, runTotals);
                    await this._sleep(stepDelay);
                },
                onComplete: (report) => {
                    // CCF workload-window: profile-declared always-on
                    // clusters contribute amortized operational + embodied
                    // to the per-transaction total. Mutates report.totals in
                    // place so the HUD and RunHistory see the same number.
                    this._applyAmortizedTo(report);
                    this.hud.onComplete(report);
                    this.liveCalc.done();
                    this._recordRun(report);
                },
                onTelemetryError: ({ step, op, error }) => {
                    runtimeErrors.push(`${step.short || step.label} / ${op.label}: ${error.message}`);
                },
            },
        });

        try {
            const report = await orchestrator.run();
            if (runtimeErrors.length) {
                this._showIssues(runtimeErrors.map(m => ({ message: m })), 'error',
                    `${runtimeErrors.length} telemetry error${runtimeErrors.length === 1 ? '' : 's'} during run:`);
            } else if (runtimeWarnings.length) {
                this._showIssues(runtimeWarnings.map(m => ({ message: m })), 'warning',
                    `Completed with ${runtimeWarnings.length} warning${runtimeWarnings.length === 1 ? '' : 's'}:`);
            } else {
                this._toast(`Workflow completed. Total: ${formatCO2(report.totals.co2Kg)}`, 'success');
            }
        } catch (err) {
            console.error('Workflow error:', err);
            this._toast(`Error: ${err.message}`, 'error');
        } finally {
            this._lock(false);
        }
    }

    _showIssues(issues, severity, head) {
        const max  = 4;
        const list = issues.slice(0, max).map(i => `• ${i.message}`);
        if (issues.length > max) list.push(`…and ${issues.length - max} more`);
        const body = (head ? head + '\n' : '') + list.join('\n');
        this._toast(body, severity, { duration: severity === 'error' ? 10000 : 7000 });
    }

    async runComparison() {
        const scenarioIds = this.comparison.getSelectedScenarioIds();
        if (scenarioIds.length < 2) {
            this.tabs.select('compare');
            this._toast('Pick at least 2 scenarios to compare.', 'error');
            return;
        }

        this._lock(true, 'comparing');
        this.tabs.select('compare');
        try {
            const baseContext = this._buildContext();
            const provider    = this.settings.getProvider();
            if (!provider) { this._toast('Select a telemetry provider', 'error'); return; }

            const runner = new ComparisonRunner({
                workflow:          this.workflow,
                baseContext,
                telemetry:         provider,
                runCountOverrides: this.workflowEditor.getOverrides(),
                scenarioIds,
                hooks: {
                    onScenarioStart: ({ scenario, index }) => {
                        this.btnText.textContent = `COMPARING ${index + 1}/${scenarioIds.length}: ${scenario.name}`;
                    },
                },
            });

            const comparison = await runner.run();
            this.comparison.renderComparison(comparison, {
                awsTotalKg: this.ccft ? this.ccft.totals.totalKg / 1000 : undefined,
            });
            this._toast(`Compared ${comparison.scenarios.length} scenarios.`, 'success');
        } catch (err) {
            console.error('Comparison error:', err);
            this._toast(`Comparison failed: ${err.message}`, 'error');
        } finally {
            this._lock(false);
        }
    }

    async _handleCcftFile(file) {
        if (!file) return;
        this.comparison.setAwsStatus(`Loading ${file.name}…`);
        try {
            const text = await file.text();
            this.ccft = loadCcft(text);
            this.comparison.renderAwsSummary(this.ccft);
            this.comparison.setAwsStatus(
                `Loaded ${this.ccft.totals.rowCount} rows. Total: ${(this.ccft.totals.totalKg / 1000).toFixed(3)} kg CO₂e.`,
                'ok',
            );
            this._toast('AWS CCFT export loaded.', 'success');
        } catch (err) {
            console.error('CCFT load error:', err);
            this.ccft = null;
            this.comparison.setAwsStatus(`Failed to load: ${err.message}`, 'error');
            this.comparison.renderAwsSummary(null);
        }
    }

    _lock(on, mode = 'running') {
        this.btn.disabled = on;
        if (this.compareBtn) this.compareBtn.disabled = on;
        this.btn.classList.toggle('loading', on && mode === 'running');
        const idleLabel = getBrand('runButton');
        if (mode === 'running') {
            this.btnText.textContent = on ? getBrand('runButtonBusy') : idleLabel;
        } else if (!on) {
            this.btnText.textContent = idleLabel;
        }
    }

    _sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

    // Always-on cluster model for whole-infrastructure relocation in the
    // experiment. Returns the per-transaction cluster operational at a given
    // grid intensity and the fixed cluster embodied, or null when there is
    // no profile cluster or amortized carbon is off.
    _infrastructureModel() {
        if (!this.settings.getAmortizedEnabled()) return null;
        const cfg = getProfile(globalThis.config?.profile)?.AMORTIZED;
        if (!cfg) return null;
        const pue = this.settings.getPUE();
        const embodiedGrams = computeAmortized(cfg, EMBODIED_COEFFICIENTS,
            { pue, carbonIntensityGramsPerKwh: 0 }).perUnit.embodiedGrams;
        return {
            label: cfg.label,
            clusterEmbodiedGrams: embodiedGrams,
            clusterOpAt: (g) => computeAmortized(cfg, EMBODIED_COEFFICIENTS,
                { pue, carbonIntensityGramsPerKwh: g }).perUnit.operationalGrams,
        };
    }

    _applyAmortizedTo(report) {
        if (!this.settings.getAmortizedEnabled()) return;
        const profile = getProfile(globalThis.config?.profile);
        const cfg = profile?.AMORTIZED;
        if (!cfg) return;
        // The cog inputs may have been edited by the user — respect them
        // so the amortization reflects whatever PUE / intensity the run
        // actually used.
        const overrides = {
            pue:                        this.settings.getPUE(),
            carbonIntensityGramsPerKwh: this.settings.getCarbonIntensity(),
        };
        const amortized = computeAmortized(cfg, EMBODIED_COEFFICIENTS, overrides);
        applyAmortizedToReport(report, amortized);
    }

    _recordRun(report) {
        if (!report?.totals) return;
        const region = {
            id:          globalThis.config?.region?.id ?? DEFAULT_REGION.id,
            location:    globalThis.config?.region?.location ?? DEFAULT_REGION.location,
            zone:        this._getHomeZone(),
            gramsPerKwh: this.settings.getCarbonIntensity(),
        };
        const entry = RunHistory.record({
            workflow: { id: this.workflow.id, name: this.workflow.name },
            totals:   report.totals,
            region,
        });
        if (entry) this.carbonMap?.onNewRun(entry);
    }

    _getHomeZone() {
        // Priority:
        //   1. explicit electricityMaps.zone in config.js
        //   2. branding.homeZone from the active profile / user override
        //   3. AWS region id mapped to an EM zone (best-effort)
        const cfgZone = globalThis.config?.electricityMaps?.zone;
        if (cfgZone) return cfgZone;
        const brandZone = getBrand('homeZone');
        if (brandZone) return brandZone;
        return regionIdToZone(globalThis.config?.region?.id ?? DEFAULT_REGION.id);
    }

    _toast(msg, type = 'success', { duration = 4000 } = {}) {
        const container = document.getElementById('toastContainer');
        const el = document.createElement('div');
        el.className = `toast ${type}`;
        el.style.whiteSpace = 'pre-line';
        el.textContent = msg;
        if (type === 'error')   el.style.borderColor = '#ef4444';
        if (type === 'warning') el.style.borderColor = '#f59e0b';
        container.appendChild(el);
        setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, duration);
    }
}

/**
 * Best-effort mapping from AWS region id to Electricity Maps zone code.
 * Only common AWS regions; profiles can override via config.electricityMaps.zone.
 */
const AWS_REGION_TO_EM_ZONE = Object.freeze({
    'eu-west-1':    'IE',
    'eu-west-2':    'GB',
    'eu-west-3':    'FR',
    'eu-central-1': 'DE',
    'eu-south-1':   'IT-NO',
    'eu-north-1':   'SE',
    'us-east-1':    'US-MIDA-PJM',
    'us-east-2':    'US-MIDW-MISO',
    'us-west-1':    'US-CAL-CISO',
    'us-west-2':    'US-NW-PACW',
    'ap-southeast-1': 'SG',
    'ap-southeast-2': 'AU-NSW',
    'ap-northeast-1': 'JP-TK',
});
function regionIdToZone(regionId) { return AWS_REGION_TO_EM_ZONE[regionId] ?? null; }

/**
 * Recovery UI shown when the controller fails to boot. Inline-styled so it
 * renders even without the stylesheet.
 */
function renderRecoveryBanner(err) {
    if (typeof document === 'undefined') return;

    const banner = document.createElement('div');
    banner.setAttribute('role', 'alert');
    banner.style.cssText = [
        'position:fixed', 'top:0', 'left:0', 'right:0', 'z-index:99999',
        'padding:18px 24px', 'background:#7a1f1f', 'color:#fff',
        'font-family:system-ui,-apple-system,sans-serif', 'font-size:14px',
        'box-shadow:0 4px 16px rgba(0,0,0,0.35)', 'text-align:center',
    ].join(';');
    banner.innerHTML = `
        <div style="font-weight:600;font-size:15px;margin-bottom:6px">The workbench failed to start.</div>
        <div style="opacity:.9;margin-bottom:12px">${escapeHtml(err?.message ?? String(err))}</div>
        <button id="bootResetBtn" style="padding:8px 18px;cursor:pointer;background:#fff;color:#7a1f1f;border:none;border-radius:4px;font-weight:600">
            Reset workspace and reload
        </button>
        <div style="opacity:.7;font-size:12px;margin-top:10px">This clears the stored workflow and any local overrides, then reloads the page.</div>
    `;
    document.body.prepend(banner);

    banner.querySelector('#bootResetBtn').addEventListener('click', () => {
        for (const key of WORKFLOW_STORAGE_KEYS) {
            try { localStorage.removeItem(key); } catch {}
        }
        for (const key of Object.keys(localStorage)) {
            if (key.startsWith('POC_CO2_')) {
                try { localStorage.removeItem(key); } catch {}
            }
        }
        location.reload();
    });
}

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[c]);
}

document.addEventListener('DOMContentLoaded', () => new SystemController());
