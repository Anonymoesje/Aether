/**
 * Experiment tab. Two experiments selected by a sub-tab:
 *   geographic     — region × time-of-day matrix runner with a heat-map,
 *                    presets, and JSON/CSV import/export.
 *   architectural  — provisioned vs serverless attribution for one run.
 *
 * Profile-agnostic: each profile supplies its own matrix as a preset.
 */

import { ExperimentStore } from '../experiment/store.js';
import { runExperiment }   from '../experiment/runner.js';
import { createIntensityLookup }    from '../experiment/intensity-lookup.js';
import { createAggregateBaselines } from '../experiment/aggregate-baselines.js';
import { AWS_REGIONS, findRegionById } from '../data/regions.js';
import { computeArchitecturalComparison } from '../experiment/architectural.js';
import { getProfile } from '../../profiles/registry.js';

const PUE_DEFAULT = 1.2;

export class ExperimentView {
    constructor({ getWorkflow, runWorkflowOnce, getEmApi, getPue, getCarbonIntensity, getInfrastructure } = {}) {
        this.root = document.getElementById('experimentRoot');
        this.getWorkflow         = getWorkflow         ?? (() => null);
        this.runWorkflowOnce     = runWorkflowOnce     ?? (async () => null);
        this.getEmApi            = getEmApi            ?? (() => null);
        this.getPue              = getPue              ?? (() => PUE_DEFAULT);
        this.getCarbonIntensity  = getCarbonIntensity  ?? (() => null);
        this.getInfrastructure   = getInfrastructure   ?? (() => null);
        this.draft   = ExperimentStore.getDraft();
        this.history = ExperimentStore.listHistory();
        // Selected entry — first one is "the latest run", as requested. Falls
        // through to null when the history is empty so the panel shows the
        // "No result yet" placeholder.
        this.selectedId = this.history[0]?.id ?? null;
        this.result     = this.history[0]?.result ?? ExperimentStore.getLastResult();
        this.busy   = false;
        this.progress = null;
        this.abortController = null;
        // Sort state for the result matrix. `key` is null (definition
        // order), 'avg' (row average), or a time string like '08:00'.
        // `dir` is 'asc' | 'desc'.
        this.sort = { key: null, dir: 'asc' };
        // Active experiment kind. 'geographic' = regions × times matrix
        // (default); 'architectural' = the serverless what-if. Persisted
        // so a reload keeps the selected view.
        try { this.kind = localStorage.getItem('POC_CO2_EXPERIMENT_KIND') || 'geographic'; }
        catch { this.kind = 'geographic'; }
        // Latest architectural comparison, kept in instance state. Not
        // persisted across reloads — runs are quick to redo.
        this.archResult  = null;
        this.archRunning = false;
        // No onChange subscription. The view owns its draft, calls
        // render() only on structural changes (add region, add time,
        // load preset). Text inputs persist quietly so focus is not lost
        // between keystrokes.
        this.render();
    }

    render() {
        if (!this.root) return;
        const presets = ExperimentStore.listPresets();

        // Render the stored result in its own panel. Guarded so a stale
        // shape from an older version cannot blank the tab.
        let resultSection = '';
        if (this.result) {
            try {
                const cells = this.result.cells ?? [];
                const totals = cells.map(c => c.totalCo2Grams).filter(Number.isFinite);
                const min = totals.length ? Math.min(...totals) : 0;
                const max = totals.length ? Math.max(...totals) : 0;
                const when = this.result.ranAt
                    ? new Date(this.result.ranAt).toLocaleString(undefined, { hour12: false })
                    : '';
                const isLatest = this.history[0]?.id === this.selectedId;
                const label    = isLatest ? 'Latest run' : 'Previous run';
                resultSection = `
                    <div class="exp-result-panel">
                        <div class="exp-result-head">
                            <span class="exp-result-title">${this._esc(label)}</span>
                            <span class="exp-result-when">${this._esc(when)}</span>
                            <button type="button" class="exp-result-clear" id="expClearResult" title="Wipe every saved run (this and all earlier ones)">✕ Clear history</button>
                        </div>
                        ${this._renderMatrix(cells, min, max)}
                        ${this._renderMeta()}
                    </div>`;
            } catch (err) {
                resultSection = `
                    <div class="exp-result-panel">
                        <div class="exp-result-head">
                            <span class="exp-result-title">Last run</span>
                            <button type="button" class="exp-result-clear" id="expClearResult">✕ Clear history</button>
                        </div>
                        <div class="exp-no-result">Could not display the stored result (${this._esc(err.message)}). Clear it and run again.</div>
                    </div>`;
            }
        } else {
            resultSection = `<div class="exp-no-result">No result yet. Run the matrix to populate the cells.</div>`;
        }

        const historySection = this._renderHistory();

        const kindTabs = this._renderKindTabs();
        const body = this.kind === 'architectural'
            ? this._renderArchitecturalBody()
            : `
                <div class="help-banner">
                    Experiment with relocating workflows to other regions and times, with live grid intensity.
                </div>
                ${this._renderToolbar(presets)}
                ${this._renderEditor()}
                ${this._renderRunControls()}
                ${resultSection}
                ${historySection}
            `;

        this.root.innerHTML = `${kindTabs}${body}`;
        this._bind();
    }

    _renderKindTabs() {
        const item = (kind, label, hint) => `
            <button type="button" class="exp-kind-tab ${this.kind === kind ? 'is-active' : ''}"
                    data-kind="${kind}" title="${this._esc(hint)}">
                ${this._esc(label)}
            </button>
        `;
        return `
            <div class="exp-kind-tabs" role="tablist" aria-label="Experiment kind">
                ${item('geographic',
                    'Geographical optimization',
                    'Run the workflow across regions and times of day to see how grid intensity changes the per-run footprint.')}
                ${item('architectural',
                    'Architectural serverless implications',
                    'Hold the workload constant and replace the always-on cluster with on-demand serverless capacity.')}
            </div>
        `;
    }

    /* ───────────────────────── toolbar ───────────────────────── */
    _renderToolbar(presets) {
        const options = [
            '<option value="">Load preset...</option>',
            ...presets.map(p => `<option value="${this._esc(p.id)}">${this._esc(p.name)} ${p.kind === 'user' ? '(saved)' : ''}</option>`),
        ].join('');
        return `
            <div class="exp-toolbar">
                <select id="expPresetSelect" class="we-input">${options}</select>
                <button class="btn-ghost" id="expSavePreset">Save as preset…</button>
                <button class="btn-ghost" id="expExportJson">Export JSON</button>
                <button class="btn-ghost" id="expExportCsv" ${cellCount(this.result) ? '' : 'disabled'}>Export CSV</button>
                <label class="btn-ghost exp-import-label">
                    Import JSON
                    <input type="file" id="expImportFile" accept="application/json" hidden>
                </label>
            </div>
        `;
    }

    /* ───────────────────────── editor ───────────────────────── */
    _renderEditor() {
        const d = this.draft;
        const today = new Date().toISOString().slice(0, 10);
        const refDate = d.referenceDate || today;
        const regionRows = d.regions.length === 0
            ? `<div class="exp-empty-row">No regions in matrix. Add one below.</div>`
            : d.regions.map((r, i) => this._renderRegionRow(r, i)).join('');
        const timeChips = d.times.map((t, i) => `
            <span class="exp-chip">
                <span>${this._esc(t)}</span>
                <button class="exp-chip-remove" data-action="remove-time" data-index="${i}" title="Remove">×</button>
            </span>`).join('');

        const selectedIds = new Set(d.regions.map(r => r.regionId));
        const regionOptions = AWS_REGIONS.map(r => `
            <label class="exp-pick-item">
                <input type="checkbox" data-region="${this._esc(r.id)}" ${selectedIds.has(r.id) ? 'checked' : ''}>
                <span class="exp-pick-id">${this._esc(r.id)}</span>
                <span class="exp-pick-loc">${this._esc(r.location)}</span>
            </label>`).join('');

        return `
            <div class="exp-editor">
                <div class="exp-edit-row">
                    <label>Name</label>
                    <input id="expName" class="we-input" value="${this._esc(d.name ?? '')}" placeholder="my matrix">
                </div>
                <div class="exp-edit-row">
                    <label>Reference date</label>
                    <input id="expRefDate" type="date" class="we-input" value="${this._esc(refDate)}" max="${this._esc(today)}">
                    <button type="button" class="info-icon" title="Each time is sampled on this date. A time still in the future is taken from the previous day at the same hour because future grid data does not exist yet. Dates older than 24 hours need a commercial Electricity Maps plan.">?</button>
                </div>
                <div class="exp-edit-row">
                    <label>Relocate</label>
                    <select id="expInfraMode" class="we-input">
                        <option value="whole" ${(d.infrastructureMode ?? 'whole') === 'whole' ? 'selected' : ''}>Whole infrastructure</option>
                        <option value="workload" ${d.infrastructureMode === 'workload' ? 'selected' : ''}>This workload only</option>
                    </select>
                    <button type="button" class="info-icon" title="Whole infrastructure moves the always-on cluster too, so its 24/7 operational carbon scales with each region. This workload only moves a single run and leaves the cluster where it is. Embodied carbon never moves.">?</button>
                </div>

                <div class="exp-section-title">Regions (${d.regions.length})</div>
                <div class="exp-pick">
                    <button type="button" class="we-input exp-pick-trigger" id="expRegionTrigger">
                        ${d.regions.length ? `${d.regions.length} region${d.regions.length === 1 ? '' : 's'} selected` : 'Select regions'}
                        <span class="exp-pick-caret">▾</span>
                    </button>
                    <div class="exp-pick-panel hidden" id="expRegionPanel">${regionOptions}</div>
                </div>
                <div class="exp-region-list">${regionRows}</div>

                <div class="exp-section-title">Times (${d.times.length})</div>
                <div class="exp-chips">${timeChips}</div>
                <div class="exp-add-row">
                    <input id="expAddTime" type="time" class="we-input">
                    <button class="btn-ghost" id="expAddTimeBtn">Add time</button>
                </div>
            </div>
        `;
    }

    _renderRegionRow(region, index) {
        const meta = findRegionById(region.regionId);
        const sub = meta ? `${meta.location} · ${meta.emZone}` : 'unknown region';
        return `
            <div class="exp-region-row" data-index="${index}">
                <span class="exp-region-id">${this._esc(region.regionId)}</span>
                <span class="exp-region-sub">${this._esc(sub)}</span>
                <button class="we-icon-btn we-danger" data-action="remove-region" data-index="${index}" title="Remove">✕</button>
            </div>
        `;
    }

    /* ─────────────────────── run controls ─────────────────────── */
    /* ─── architectural what-if ──────────────────────────────── */

    _activeArchConfig() {
        // Read amortization config from the active profile. Profiles
        // that don't declare AMORTIZED (FaaS-only, generic default, …)
        // make the experiment uninteresting — the body still renders
        // but explains why the comparison would be a no-op.
        const profileId = globalThis.config?.profile;
        const profile   = profileId ? getProfile(profileId) : null;
        return profile?.AMORTIZED ?? null;
    }

    _renderArchitecturalBody() {
        const cfg = this._activeArchConfig();
        const description = `
            <div class="exp-arch-intro">
                <p>
                    Compares the per-transaction footprint under two attribution models.
                    The workload runs once. Under the provisioned model, every transaction is allocated a share of the always-on cluster (operational and embodied) plus its active execution.
                    Under the serverless model, the cluster cost disappears and only the active execution remains.
                </p>
                ${cfg ? `
                    <div class="exp-arch-cfg">
                        <span><strong>Always-on clusters in scope:</strong> ${cfg.clusters?.length ?? 0}</span>
                        <span><strong>Annual throughput:</strong> ${(cfg.annualThroughput ?? 0).toLocaleString()}</span>
                        <span><strong>PUE:</strong> ${this.getPue?.()?.toFixed(2) ?? '—'}</span>
                        <span><strong>Grid intensity:</strong> ${Math.round(this.getCarbonIntensity?.() ?? cfg.carbonIntensityGramsPerKwh ?? 0)} gCO₂/kWh</span>
                    </div>
                ` : `
                    <div class="exp-arch-cfg exp-arch-warn">
                        The active profile declares no always-on clusters, so provisioned and serverless report identical totals.
                    </div>
                `}
            </div>
        `;
        const canRun = !!this.getWorkflow() && !this.archRunning;
        const button = `
            <div class="exp-arch-run">
                <button class="btn-primary" id="expArchRun" ${canRun ? '' : 'disabled'}>
                    ${this.archRunning ? 'Running…' : 'Run comparison'}
                </button>
                ${this.archResult ? '<button class="btn-ghost" id="expArchClear">Clear</button>' : ''}
            </div>
        `;
        const result = this.archResult ? this._renderArchResult(this.archResult) : '';
        return `${description}${button}${result}`;
    }

    _renderArchResult(r) {
        const delta     = r.delta.absoluteGrams;
        const pct       = r.delta.percent;
        const cleaner   = delta < 0;
        const deltaText = `${cleaner ? '−' : '+'}${formatGrams(Math.abs(delta))} (${pct.toFixed(1)} %)`;
        const clusters  = (r.amortized?.breakdown ?? []).map((c) => `
            <tr>
                <td>${this._esc(c.label ?? c.id)}</td>
                <td class="num">${formatGrams(c.perUnit.operationalGrams)}</td>
                <td class="num">${formatGrams(c.perUnit.embodiedGrams)}</td>
                <td class="num strong">${formatGrams(c.perUnit.totalGrams)}</td>
            </tr>
        `).join('');
        return `
            <div class="exp-arch-result">
                <div class="exp-arch-headline ${cleaner ? 'is-good' : 'is-bad'}">
                    <span class="exp-arch-headline-label">${cleaner ? 'Saving per run' : 'Increase per run'}</span>
                    <span class="exp-arch-headline-value">${deltaText}</span>
                </div>
                <div class="exp-arch-grid">
                    <div class="exp-arch-col">
                        <div class="exp-arch-col-head">Provisioned (always-on)</div>
                        <div class="exp-arch-col-total">${formatGrams(r.provisioned.totalGrams)}</div>
                        <div class="exp-arch-col-sub">
                            <span>Active workflow ${formatGrams(r.active.totalGrams)}</span>
                            <span>Always-on cluster ${formatGrams(r.provisioned.amortizedGrams)}</span>
                        </div>
                    </div>
                    <div class="exp-arch-col">
                        <div class="exp-arch-col-head">Serverless (on-demand)</div>
                        <div class="exp-arch-col-total">${formatGrams(r.serverless.totalGrams)}</div>
                        <div class="exp-arch-col-sub">
                            <span>Active workflow ${formatGrams(r.serverless.totalGrams)}</span>
                            <span>Always-on cluster 0</span>
                        </div>
                    </div>
                </div>
                ${clusters ? `
                    <table class="exp-arch-clusters">
                        <thead><tr><th>Cluster (provisioned only)</th><th>Operational</th><th>Embodied</th><th>Total</th></tr></thead>
                        <tbody>${clusters}</tbody>
                    </table>
                ` : ''}
                <div class="exp-arch-foot">
                    Ran at ${new Date(r.ranAt).toLocaleString(undefined, { hour12: false })}.
                    Cold starts and orchestration overhead are not modelled. The serverless figure is therefore a lower bound.
                </div>
            </div>
        `;
    }

    async _runArchitectural() {
        if (this.archRunning) return;
        const wf = this.getWorkflow();
        if (!wf) { this._toast('Save a workflow first.'); return; }
        this.archRunning = true;
        this.render();
        try {
            const report = await this.runWorkflowOnce();
            if (!report?.totals) throw new Error('workflow run did not return totals');
            const result = computeArchitecturalComparison(
                report.totals,
                this._activeArchConfig(),
                {
                    pue:                        this.getPue?.(),
                    carbonIntensityGramsPerKwh: this.getCarbonIntensity?.(),
                },
            );
            this.archResult = result;
            this._toast('Architectural comparison done.', 'ok');
        } catch (err) {
            this._toast(`Run failed: ${err.message}`);
        } finally {
            this.archRunning = false;
            this.render();
        }
    }

    /* ───────────────────── geographic run controls ─────────── */

    _renderRunControls() {
        const total = (this.draft.regions?.length ?? 0) * (this.draft.times?.length ?? 0);
        const canRun = total > 0 && !!this.getWorkflow() && !this.busy;
        const progressText = this.progress
            ? (this.progress.total
                ? `${this.progress.done}/${this.progress.total} · ${this.progress.label ?? ''}`
                : (this.progress.label ?? ''))
            : `${total} cell${total === 1 ? '' : 's'} ready`;
        return `
            <div class="exp-run-bar">
                <button class="btn-primary" id="expRun" ${canRun ? '' : 'disabled'}>${this.busy ? 'Running…' : 'Run experiment'}</button>
                ${this.busy ? `<button class="btn-ghost" id="expAbort">Cancel</button>` : ''}
                <span class="exp-status">${this._esc(progressText)}</span>
            </div>
        `;
    }

    /* ───────────────────────── matrix ───────────────────────── */
    _renderMatrix(cells, min, max) {
        if (!cells.length) {
            return `<div class="exp-no-result">No result yet. Run the matrix to populate the cells.</div>`;
        }
        const regions = uniquePreserveOrder(cells.map(c => c.regionId));
        const times   = uniquePreserveOrder(cells.map(c => c.time));
        const byKey   = new Map(cells.map(c => [`${c.regionId}|${c.time}`, c]));

        // Build a "time → iso datetime" map from the cells so we can look
        // up the right baseline entry per column even when reference dates
        // / timezones shift between runs.
        const isoByTime = new Map();
        for (const c of cells) if (!isoByTime.has(c.time)) isoByTime.set(c.time, c.datetime);
        const baselines = this.result?.baselines ?? {};
        const baselineSource = Object.values(baselines)[0]?.source ?? null;
        const staticBaseline = baselineSource === 'static';

        // Renewable share per region (regionId -> renewablePct). Populated
        // best-effort by _runExperiment via the Electricity Maps power-mix
        // endpoint. Missing here means the active profile / API key has
        // no power-mix data, so the column shows a dash.
        const renewableByRegion = this.result?.renewableByRegion ?? {};
        const hasRenewable = Object.values(renewableByRegion).some((v) => Number.isFinite(v?.renewablePct));

        // Precompute per-row [rowCells, average, renewable, carbon-free]
        // so we can sort + render off the same shape without re-walking
        // byKey twice.
        const rowData = regions.map((r) => {
            const meta     = findRegionById(r);
            const rowCells = times.map((t) => byKey.get(`${r}|${t}`));
            const valid    = rowCells.filter((c) => c && Number.isFinite(c.totalCo2Grams));
            const avg      = valid.length ? valid.reduce((s, c) => s + c.totalCo2Grams, 0) / valid.length : null;
            const renewablePct  = renewableByRegion[r]?.renewablePct;
            const carbonFreePct = renewableByRegion[r]?.carbonFreePct;
            return { r, meta, rowCells, avg, renewablePct, carbonFreePct };
        });

        // Apply the active sort. NaN / missing values sink to the bottom
        // regardless of direction so the user always sees real data first.
        const sorted = this._applySort(rowData, times);

        const arrow = (key) => {
            if (this.sort.key !== key) return '';
            return this.sort.dir === 'asc' ? ' ▲' : ' ▼';
        };
        const sortClass = (key) => `exp-sortable${this.sort.key === key ? ' is-sorted' : ''}`;
        const renewCell = (pct) => (Number.isFinite(pct) ? `${Math.round(pct)}%` : '—');

        const head = `
            <thead><tr>
                <th class="exp-corner">
                    Region · Time
                </th>
                ${hasRenewable ? `
                    <th class="exp-renewable-col ${sortClass('renewable')}" data-sort-key="renewable"
                        title="Mean renewable share across the experiment's times for this region. Per-cell values appear inside each cell. Nuclear is carbon-free but not renewable.">
                        renewable (avg)${arrow('renewable')}
                    </th>
                    <th class="exp-renewable-col ${sortClass('carbonFree')}" data-sort-key="carbonFree"
                        title="Mean carbon-free share across the experiment's times. Carbon-free counts renewables plus nuclear. Per-cell values appear inside each cell.">
                        carbon-free (avg)${arrow('carbonFree')}
                    </th>
                ` : ''}
                ${times.map((t) => `
                    <th class="${sortClass(t)}" data-sort-key="${this._esc(t)}" title="Sort regions by ${this._esc(t)}">
                        ${this._esc(t)}${arrow(t)}
                    </th>
                `).join('')}
                <th class="exp-avg-col ${sortClass('avg')}" data-sort-key="avg" title="Sort regions by row average">
                    avg${arrow('avg')}
                </th>
            </tr></thead>
        `;
        const rows = sorted.map(({ r, meta, rowCells, avg, renewablePct, carbonFreePct }) => `
            <tr>
                <th class="exp-row-head">
                    <div class="exp-row-region">${this._esc(r)}</div>
                    <div class="exp-row-sub">${this._esc(meta?.location ?? '')}</div>
                </th>
                ${hasRenewable ? `
                    <td class="exp-cell exp-renewable-cell">${renewCell(renewablePct)}</td>
                    <td class="exp-cell exp-renewable-cell">${renewCell(carbonFreePct)}</td>
                ` : ''}
                ${rowCells.map((c) => this._renderCell(c, min, max)).join('')}
                <td class="exp-cell exp-avg-cell">${avg != null ? formatGrams(avg) : '—'}</td>
            </tr>
        `).join('');

        // Footer rows: world / EU mean grid intensity at each column's
        // timestamp. Deliberately styled in neutral color so readers don't
        // compare them to the heat-mapped cells above.
        const baselineRow = (label, pick) => `
            <tr class="exp-footer-row">
                <th class="exp-baseline-label" title="${this._esc(`${label} grid intensity${staticBaseline ? ' (static averages, time-invariant)' : ''}`)}">
                    ${this._esc(label)}${staticBaseline ? ' (static)' : ''}
                </th>
                ${hasRenewable ? `<td class="exp-baseline-cell"></td><td class="exp-baseline-cell"></td>` : ''}
                ${times.map(t => {
                    const iso = isoByTime.get(t);
                    const b = iso ? baselines[iso] : null;
                    const v = b ? pick(b) : null;
                    return `<td class="exp-baseline-cell">${
                        Number.isFinite(v?.mean)
                            ? `${Math.round(v.mean)} g/kWh`
                            : '—'
                    }</td>`;
                }).join('')}
                <td class="exp-baseline-cell"></td>
            </tr>`;
        const footer = Object.keys(baselines).length ? `
            ${baselineRow('World grid avg', b => b.world)}
            ${baselineRow('EU grid avg',    b => b.europe)}
        ` : '';

        return `
            <div class="exp-matrix-wrap">
                <table class="exp-matrix">${head}<tbody>${rows}${footer}</tbody></table>
                <div class="exp-legend">
                    <span>${formatGrams(min)}</span>
                    <span class="exp-legend-bar"></span>
                    <span>${formatGrams(max)}</span>
                    <span class="exp-legend-label">CO₂e per workflow run</span>
                </div>
            </div>
        `;
    }

    /**
     * Apply the active sort to a row array. `key === null` returns the
     * input as-is (definition order). 'avg' sorts by row.avg; any other
     * key is treated as a time-string and sorts by that column's
     * totalCo2Grams. Rows with no value for the selected column sink to
     * the bottom regardless of direction.
     */
    _applySort(rows, times) {
        const { key, dir } = this.sort;
        if (!key) return rows;
        const sign = dir === 'desc' ? -1 : 1;
        const valueFor = (row) => {
            if (key === 'avg')       return row.avg;
            // Renewable column sorts descending by default — most people
            // want to see the greenest grids at the top when they pick it.
            // The user can still flip it via a second click.
            if (key === 'renewable')  return Number.isFinite(row.renewablePct)  ? -row.renewablePct  : null;
            if (key === 'carbonFree') return Number.isFinite(row.carbonFreePct) ? -row.carbonFreePct : null;
            const idx = times.indexOf(key);
            if (idx < 0) return null;
            const cell = row.rowCells[idx];
            return cell && Number.isFinite(cell.totalCo2Grams) ? cell.totalCo2Grams : null;
        };
        return rows.slice().sort((a, b) => {
            const va = valueFor(a);
            const vb = valueFor(b);
            const aHas = Number.isFinite(va);
            const bHas = Number.isFinite(vb);
            if (!aHas && !bHas) return 0;
            if (!aHas) return 1;
            if (!bHas) return -1;
            return (va - vb) * sign;
        });
    }

    _onSortClick(rawKey) {
        // Empty key === Region · Time corner → reset to definition order.
        const key = rawKey || null;
        if (this.sort.key === key && key !== null) {
            // Same column clicked again → toggle direction.
            this.sort = { key, dir: this.sort.dir === 'asc' ? 'desc' : 'asc' };
        } else {
            this.sort = { key, dir: 'asc' };
        }
        this.render();
    }

    _renderCell(c, min, max) {
        if (!c) return `<td class="exp-cell exp-cell-missing">—</td>`;
        if (c.error) {
            return `<td class="exp-cell exp-cell-error" title="${this._esc(`${c.regionId} at ${c.time}: ${c.error}`)}">no data</td>`;
        }
        const t = max > min ? (c.totalCo2Grams - min) / (max - min) : 0.5;
        const bg = heatColor(t);
        const hasRen = Number.isFinite(c.renewablePct);
        const hasCf  = Number.isFinite(c.carbonFreePct);
        const tipParts = [
            `${c.regionId} at ${c.time}`,
            `Total ${formatGrams(c.totalCo2Grams)}`,
            `Intensity ${Math.round(c.intensityGramsPerKwh)} gCO₂ per kWh`,
        ];
        if (hasRen) tipParts.push(`Renewable ${Math.round(c.renewablePct)} percent at this hour`);
        if (hasCf)  tipParts.push(`Carbon-free ${Math.round(c.carbonFreePct)} percent at this hour`);
        const tip = tipParts.join('\n');
        // Renewable + carbon-free rendered as a small dedicated line under
        // the intensity so the user can read per-hour share at a glance,
        // not only via tooltip. Falls back gracefully if EM has no mix
        // for this zone.
        const mixLine = (hasRen || hasCf) ? `
            <div class="exp-cell-mix">
                ${hasRen ? `<span class="exp-cell-mix-ren">${Math.round(c.renewablePct)}% ren</span>` : ''}
                ${hasCf  ? `<span class="exp-cell-mix-cf">${Math.round(c.carbonFreePct)}% CF</span>`  : ''}
            </div>` : '';
        return `
            <td class="exp-cell" style="background:${bg};" title="${this._esc(tip)}">
                <div class="exp-cell-total">${formatGrams(c.totalCo2Grams)}</div>
                <div class="exp-cell-sub">${Math.round(c.intensityGramsPerKwh)} g/kWh</div>
                ${mixLine}
            </td>
        `;
    }

    /**
     * History panel — list of stored runs, newest first. Clicking a row
     * loads that run into the result panel above; the × button on the
     * row forgets just that run. The first row is the latest run; if
     * it is the one currently selected the row is marked "shown".
     */
    _renderHistory() {
        if (!this.history?.length) return '';
        const rows = this.history.map((entry, i) => {
            const cells   = entry.result?.cells ?? [];
            const totals  = cells.map((c) => c.totalCo2Grams).filter(Number.isFinite);
            const minG    = totals.length ? Math.min(...totals) : null;
            const maxG    = totals.length ? Math.max(...totals) : null;
            const when    = entry.savedAt
                ? new Date(entry.savedAt).toLocaleString(undefined, { hour12: false })
                : '';
            // Honour both result shapes (flat experimentName from the runner,
            // nested result.experiment.name from older imports) so a run
            // that was saved before the store fix still shows its real
            // label after a reload.
            const label   = entry.label
                         || entry.result?.experimentName
                         || entry.result?.experimentId
                         || entry.result?.experiment?.name
                         || entry.result?.experiment?.id
                         || 'Untitled run';
            const range   = (minG != null && maxG != null)
                ? `${formatGrams(minG)} – ${formatGrams(maxG)}`
                : '—';
            const ncells  = cells.length;
            const isHead  = i === 0;
            const isSel   = entry.id === this.selectedId;
            const klass   = `exp-hist-row${isSel ? ' is-selected' : ''}${isHead ? ' is-latest' : ''}`;
            return `
                <div class="${klass}" data-id="${this._esc(entry.id)}" role="button" tabindex="0">
                    <span class="exp-hist-marker" aria-hidden="true"></span>
                    <span class="exp-hist-label">${this._esc(label)}</span>
                    ${isHead ? `<span class="exp-hist-badge">latest</span>` : ''}
                    <span class="exp-hist-range">${range}</span>
                    <span class="exp-hist-cells">${ncells} cell${ncells === 1 ? '' : 's'}</span>
                    <span class="exp-hist-when">${this._esc(when)}</span>
                    <button type="button" class="exp-hist-rename" data-id="${this._esc(entry.id)}" title="Rename this run">✎</button>
                    <button type="button" class="exp-hist-forget" data-id="${this._esc(entry.id)}" title="Forget this run">×</button>
                </div>
            `;
        }).join('');
        return `
            <div class="exp-history-panel">
                <div class="exp-history-head">
                    <span class="exp-history-title">History</span>
                    <span class="exp-history-meta">${this.history.length} run${this.history.length === 1 ? '' : 's'} stored locally. Click one to view it above.</span>
                </div>
                <div class="exp-history-list">${rows}</div>
            </div>
        `;
    }

    _renderMeta() {
        if (!this.result) return '';
        const cells   = this.result.cells ?? [];
        const errors  = cells.filter(c => c.error).length;
        const firstErr = cells.find(c => c.error)?.error ?? '';
        const warning = errors > 0 ? `
            <div class="exp-warning">
                <strong>${errors} of ${cells.length} cells had no live data.</strong>
                Set or check the Electricity Maps key in Credentials.
                ${firstErr ? `<div class="exp-warning-reason"><code>${this._esc(firstErr)}</code></div>` : ''}
            </div>` : '';
        return `
            ${warning}
            <div class="exp-meta">
                <span>energy ${formatKwh(this.result.energyKwh)}</span>
                <span class="exp-meta-sep"></span>
                <span>embodied ${formatGrams(this.result.embodiedCo2Grams)}</span>
                <span class="exp-meta-sep"></span>
                <span>PUE ${this.result.pue?.toFixed(2) ?? '—'}</span>
            </div>
        `;
    }

    /* ───────────────────────── events ───────────────────────── */
    _bind() {
        // Kind tabs: switch between "Regions × Times" and the
        // architectural what-if. Selection persisted so a reload keeps
        // the user on the same view.
        this.root.querySelectorAll('.exp-kind-tab').forEach((btn) => {
            btn.addEventListener('click', () => {
                const next = btn.dataset.kind;
                if (next === this.kind) return;
                this.kind = next;
                try { localStorage.setItem('POC_CO2_EXPERIMENT_KIND', next); } catch {}
                this.render();
            });
        });
        if (this.kind === 'architectural') {
            this._on('#expArchRun',   'click', () => this._runArchitectural());
            this._on('#expArchClear', 'click', () => { this.archResult = null; this.render(); });
            // Nothing else to bind on the architectural body.
            return;
        }

        // Text inputs persist quietly so the input keeps focus while the
        // user types. They never trigger a re-render. Structural edits
        // below (add / remove region or time, load preset, etc.) call
        // render() explicitly because the DOM shape changes.
        this._on('#expName',     'input',  e => this._persist({ name: e.target.value }));
        this._on('#expRefDate',  'change', e => this._persist({ referenceDate: e.target.value }));
        this._on('#expInfraMode', 'change', e => this._persist({ infrastructureMode: e.target.value }));

        // Region multi-select. The panel stays open so several regions can
        // be ticked in one go and closes on the trigger or outside click.
        const trigger = this.root.querySelector('#expRegionTrigger');
        const panel   = this.root.querySelector('#expRegionPanel');
        trigger?.addEventListener('click', (e) => {
            e.stopPropagation();
            panel?.classList.toggle('hidden');
        });
        panel?.addEventListener('click', e => e.stopPropagation());
        panel?.querySelectorAll('input[type="checkbox"]').forEach(cb => {
            cb.addEventListener('change', () => {
                const id = cb.dataset.region;
                let regions = this.draft.regions.slice();
                if (cb.checked && !regions.some(r => r.regionId === id)) {
                    const meta = findRegionById(id);
                    regions.push({ regionId: id, label: meta?.location ?? id });
                } else if (!cb.checked) {
                    regions = regions.filter(r => r.regionId !== id);
                }
                this._persist({ regions });
                this._syncRegionsInPlace();
            });
        });
        // Region remove (from the list rows).
        this.root.querySelectorAll('[data-action="remove-region"]').forEach(btn => {
            btn.addEventListener('click', () => {
                const i = Number(btn.dataset.index);
                this._persist({ regions: this.draft.regions.filter((_, k) => k !== i) });
                this.render();
            });
        });
        if (!this._outsideCloser) {
            this._outsideCloser = () => this.root.querySelector('#expRegionPanel')?.classList.add('hidden');
            document.addEventListener('click', this._outsideCloser);
        }

        // Time add.
        this._on('#expAddTimeBtn', 'click', () => {
            const v = this.root.querySelector('#expAddTime')?.value;
            if (!v || !/^\d{2}:\d{2}$/.test(v)) return;
            if (this.draft.times.includes(v)) return;
            const times = [...this.draft.times, v].sort();
            this._persist({ times });
            this.render();
        });
        // Time remove.
        this.root.querySelectorAll('[data-action="remove-time"]').forEach(btn => {
            btn.addEventListener('click', () => {
                const i = Number(btn.dataset.index);
                this._persist({ times: this.draft.times.filter((_, k) => k !== i) });
                this.render();
            });
        });

        // Toolbar.
        this._on('#expPresetSelect', 'change', e => {
            if (!e.target.value) return;
            try {
                this.draft = ExperimentStore.loadPreset(e.target.value);
                this.render();
            }
            catch (err) { this._toast(`Cannot load: ${err.message}`); }
        });
        this._on('#expSavePreset', 'click', () => {
            const id = prompt('Preset id:', this.draft.id);
            if (!id) return;
            const name = prompt('Preset name:', this.draft.name) || id;
            try { ExperimentStore.saveAsPreset(id, name); this.render(); }
            catch (err) { this._toast(`Cannot save: ${err.message}`); }
        });
        this._on('#expExportJson', 'click', () => this._exportJson());
        this._on('#expExportCsv',  'click', () => this._exportCsv());
        this._on('#expImportFile', 'change', e => this._importJson(e.target.files?.[0]));
        this._on('#expClearResult', 'click', () => {
            if (this.history.length > 1 && !confirm(
                `Clear all ${this.history.length} stored runs? This cannot be undone.`
            )) return;
            ExperimentStore.clearHistory();
            this.history    = [];
            this.selectedId = null;
            this.result     = null;
            this.render();
        });

        // Sortable matrix headers. Click a time column to sort by that
        // column, click again to flip direction. The "avg" header sorts
        // by row average.
        this.root.querySelectorAll('.exp-matrix th[data-sort-key]').forEach((th) => {
            th.addEventListener('click', () => this._onSortClick(th.dataset.sortKey));
        });

        // History row actions. Click anywhere on the row to load that
        // run, including the title. × forgets the run, ✎ renames it.
        this.root.querySelectorAll('.exp-hist-row').forEach((row) => {
            row.addEventListener('click', (e) => {
                if (e.target.closest('.exp-hist-forget')) return;
                if (e.target.closest('.exp-hist-rename')) return;
                this._selectHistory(row.dataset.id);
            });
            row.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    this._selectHistory(row.dataset.id);
                }
            });
        });
        this.root.querySelectorAll('.exp-hist-forget').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this._forgetHistory(btn.dataset.id);
            });
        });
        this.root.querySelectorAll('.exp-hist-rename').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = btn.dataset.id;
                const entry = this.history.find(h => h.id === id);
                const next = prompt('Rename run:', entry?.label ?? '');
                if (next == null) return;
                const updated = ExperimentStore.renameHistory(id, next);
                if (!updated) return;
                this.history = ExperimentStore.listHistory();
                this.render();
            });
        });

        // Run / abort.
        this._bindRunControls();
    }

    _selectHistory(id) {
        const entry = this.history.find((e) => e.id === id);
        if (!entry) return;
        this.selectedId = entry.id;
        this.result     = entry.result;
        this.render();
    }

    _forgetHistory(id) {
        ExperimentStore.forgetHistory(id);
        this.history = ExperimentStore.listHistory();
        // If we just forgot the visible run, fall back to the new head
        // (which is now "the latest"); otherwise keep the current view.
        if (id === this.selectedId) {
            this.selectedId = this.history[0]?.id ?? null;
            this.result     = this.history[0]?.result ?? null;
        }
        this.render();
    }

    _on(sel, evt, fn) { this.root.querySelector(sel)?.addEventListener(evt, fn); }

    /**
     * Persist a partial patch to the draft and the store. Does NOT call
     * render() so text inputs do not lose focus between keystrokes. The
     * caller is responsible for invoking render() when DOM structure
     * changes (a row added, a chip removed, a preset loaded, etc.).
     */
    _persist(patch) {
        const next = { ...this.draft, ...patch };
        this.draft = next;
        try { ExperimentStore.setDraft(next); }
        catch (err) { this._toast(err.message); }
    }

    /**
     * Update the region list, count labels and run bar without a full
     * re-render, so the multi-select panel stays open while ticking
     * boxes. Re-wires the per-row remove buttons it creates.
     */
    _syncRegionsInPlace() {
        const d = this.draft;
        const listEl = this.root.querySelector('.exp-region-list');
        if (listEl) {
            listEl.innerHTML = d.regions.length === 0
                ? `<div class="exp-empty-row">No regions selected.</div>`
                : d.regions.map((r, i) => this._renderRegionRow(r, i)).join('');
            listEl.querySelectorAll('[data-action="remove-region"]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const i = Number(btn.dataset.index);
                    const id = this.draft.regions[i]?.regionId;
                    this._persist({ regions: this.draft.regions.filter((_, k) => k !== i) });
                    const cb = this.root.querySelector(`#expRegionPanel input[data-region="${id}"]`);
                    if (cb) cb.checked = false;
                    this._syncRegionsInPlace();
                });
            });
        }
        const trigger = this.root.querySelector('#expRegionTrigger');
        if (trigger) trigger.firstChild && (trigger.childNodes[0].nodeValue =
            d.regions.length ? `${d.regions.length} region${d.regions.length === 1 ? '' : 's'} selected ` : 'Select regions ');
        this.root.querySelectorAll('.exp-section-title')[0] &&
            (this.root.querySelectorAll('.exp-section-title')[0].textContent = `Regions (${d.regions.length})`);
        const bar = this.root.querySelector('.exp-run-bar');
        if (bar) { bar.outerHTML = this._renderRunControls(); this._bindRunControls(); }
    }

    _bindRunControls() {
        this._on('#expRun',   'click', () => this.run());
        this._on('#expAbort', 'click', () => this.abortController?.abort());
    }

    /* ───────────────────────── run ───────────────────────── */
    async run() {
        if (this.busy) return;
        const workflow = this.getWorkflow();
        if (!workflow) { this._toast('No active workflow.'); return; }
        if (!this.draft.regions.length) { this._toast('Add at least one region.'); return; }
        if (!this.draft.times.length)   { this._toast('Add at least one time-of-day.'); return; }

        const refDate = this.draft.referenceDate || new Date().toISOString().slice(0, 10);
        const experiment = { ...this.draft, referenceDate: refDate };

        const emApi = this.getEmApi();
        if (!emApi?.hasKey?.()) {
            this._toast('Set an Electricity Maps API key in the Credentials tab to run an experiment.');
            return;
        }
        const intensityLookup = createIntensityLookup({ emApi, mode: 'electricity-maps' });

        // Whole-infrastructure mode adds the always-on cluster carbon per
        // region. Workload-only leaves it out (just the active run moves).
        const whole = (this.draft.infrastructureMode ?? 'whole') === 'whole';
        const infra = this.getInfrastructure?.();
        const extraPerCell = (whole && infra)
            ? (g) => ({ operationalGrams: infra.clusterOpAt(g), embodiedGrams: infra.clusterEmbodiedGrams })
            : null;

        this.busy = true;
        this.progress = { done: 0, total: 0, label: 'Starting…' };
        this.abortController = new AbortController();

        // Parallel: launch the world/EU baseline aggregate fetches alongside
        // the workflow + per-cell lookups. Also kick off the per-region
        // power-mix fetch so we can attach the renewable share to every
        // row once the matrix is built (Electricity Maps only exposes a
        // /latest power breakdown on the free tier, so it is one value
        // per region rather than per cell).
        const baselinesPromise = createAggregateBaselines({
            emApi,
            times:         experiment.times,
            referenceDate: experiment.referenceDate,
            signal:        this.abortController.signal,
        });
        // Pre-warm the /power-breakdown/history cache for every unique zone
        // in the experiment. After this, fetchPowerBreakdownAt(zone, ts) is
        // a cheap in-memory nearest-hour lookup so attaching renewable
        // share to N×M cells costs N HTTP fetches, not N×M.
        const renewablePrefetchPromise = (async () => {
            if (!emApi?.fetchPowerBreakdownAt) return;
            const zones = [...new Set(experiment.regions
                .map(r => findRegionById(r.regionId)?.emZone)
                .filter(Boolean))];
            if (!zones.length) return;
            // Fire one prefetch per zone in parallel to warm the em-api
            // history cache. Failures are ignored so the experiment can
            // still complete with partial renewable data.
            await Promise.allSettled(zones.map(z =>
                emApi.fetchPowerBreakdownAt(z, Date.now()).catch(() => null),
            ));
        })();
        this.render();

        try {
            const result = await runExperiment({
                runWorkflow:     async () => {
                    const r = await this.runWorkflowOnce();
                    if (!r) throw new Error('workflow run failed');
                    return {
                        energyKwh:        r.totals.energyKwh,
                        embodiedCo2Grams: r.totals.embodiedCo2Grams ?? 0,
                        pue:              this.getPue(),
                    };
                },
                intensityLookup,
                experiment,
                signal: this.abortController.signal,
                onProgress: (p) => { this.progress = p; this._refreshRunBar(); },
                baselinesPromise,
                extraPerCell,
            });
            // Attach renewable share per cell. Best-effort: a failure
            // here doesn't fail the run, the missing cells just lose
            // the renewable badge in the tooltip and the row's
            // renewable column shows '—'.
            //
            // Electricity Maps publishes the power mix hourly, so a cell
            // at 14:00 on the reference date can have a different
            // renewable share than the same region at 02:00. The 24h
            // history endpoint we prefetched above covers every cell
            // because experiment.referenceDate is the prior day.
            try {
                await renewablePrefetchPromise;
                const cellMixes = await Promise.all(result.cells.map(async (c) => {
                    if (c.error) return null;
                    const emZone = findRegionById(c.regionId)?.emZone;
                    if (!emZone) return null;
                    const ts = Date.parse(c.datetime);
                    if (!Number.isFinite(ts)) return null;
                    try {
                        return await emApi.fetchPowerBreakdownAt(emZone, ts);
                    } catch { return null; }
                }));
                for (let i = 0; i < result.cells.length; i++) {
                    const mix = cellMixes[i];
                    if (!mix) continue;
                    result.cells[i].renewablePct  = mix.renewablePercentage;
                    result.cells[i].carbonFreePct = mix.carbonFreePercentage;
                    result.cells[i].powerMix      = mix.groups;
                }
                // Aggregate per region (mean across cells with mix data)
                // so the row-level "renewable" column has a single value
                // representing the experiment window, not a single hour.
                result.renewableByRegion = {};
                const sumByRegion = new Map();
                for (const c of result.cells) {
                    if (!Number.isFinite(c.renewablePct)) continue;
                    const acc = sumByRegion.get(c.regionId) ?? { ren: 0, cf: 0, n: 0 };
                    acc.ren += c.renewablePct;
                    acc.cf  += Number.isFinite(c.carbonFreePct) ? c.carbonFreePct : 0;
                    acc.n   += 1;
                    sumByRegion.set(c.regionId, acc);
                }
                for (const [regionId, acc] of sumByRegion) {
                    result.renewableByRegion[regionId] = {
                        renewablePct:  acc.ren / acc.n,
                        carbonFreePct: acc.cf  / acc.n,
                    };
                }
            } catch { /* leave renewable data missing */ }
            this.result = result;
            // Save to history and select it so the panel above shows
            // the fresh run.
            const entry = ExperimentStore.setLastResult(result);
            this.history    = ExperimentStore.listHistory();
            this.selectedId = entry?.id ?? this.history[0]?.id ?? null;
            this._toast(`Done. ${result.cells.length} cells computed.`, 'ok');
        } catch (err) {
            if (err.name !== 'AbortError') this._toast(`Run failed: ${err.message}`);
        } finally {
            this.busy = false;
            this.progress = null;
            this.abortController = null;
            this.render();
        }
    }

    _refreshRunBar() {
        // Inline-update the status line during a long run so we don't
        // re-render the whole matrix on every cell.
        const bar = this.root.querySelector('.exp-run-bar');
        if (!bar) return;
        bar.outerHTML = this._renderRunControls();
        this.root.querySelector('#expAbort')?.addEventListener('click', () => this.abortController?.abort());
    }

    /* ───────────────────── import / export ───────────────────── */
    _exportJson() {
        const payload = {
            schema: 'scaw-experiment-v1',
            exportedAt: new Date().toISOString(),
            definition: this.draft,
            result:     this.result ?? null,
        };
        downloadBlob(`${this.draft.id || 'experiment'}.json`,
                     JSON.stringify(payload, null, 2),
                     'application/json');
    }

    _exportCsv() {
        if (!this.result?.cells?.length) return;
        const rows = [
            ['regionId', 'regionLabel', 'time', 'datetime',
             'intensityGramsPerKwh', 'intensitySource',
             'energyKwh', 'pue',
             'operationalCo2Grams', 'embodiedCo2Grams', 'totalCo2Grams', 'error']
        ];
        for (const c of this.result.cells) {
            rows.push([
                c.regionId, c.regionLabel, c.time, c.datetime,
                c.intensityGramsPerKwh ?? '', c.intensitySource ?? '',
                c.energyKwh ?? this.result.energyKwh,
                this.result.pue,
                c.operationalCo2Grams ?? '', c.embodiedCo2Grams ?? '',
                c.totalCo2Grams ?? '', c.error ?? '',
            ]);
        }
        const csv = rows.map(r => r.map(csvCell).join(',')).join('\n');
        downloadBlob(`${this.draft.id || 'experiment'}.csv`, csv, 'text/csv');
    }

    async _importJson(file) {
        if (!file) return;
        try {
            const text = await file.text();
            const obj  = JSON.parse(text);
            if (!obj.definition) throw new Error('payload missing .definition');
            ExperimentStore.setDraft(obj.definition);
            if (obj.result) {
                const entry = ExperimentStore.setLastResult(obj.result);
                this.result     = obj.result;
                this.history    = ExperimentStore.listHistory();
                this.selectedId = entry?.id ?? this.history[0]?.id ?? null;
            }
            // Importing a JSON without a result leaves the existing
            // history alone — there is no reason to wipe what the user
            // already has. The draft replaces, the history accumulates.
            this.draft = ExperimentStore.getDraft();
            this.render();
            this._toast('Imported.', 'ok');
        } catch (err) {
            this._toast(`Import failed: ${err.message}`);
        }
    }

    /* ───────────────────────── utils ───────────────────────── */
    _esc(s) {
        return String(s ?? '').replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
        })[c]);
    }
    _toast(msg, kind = 'error') {
        const c = document.getElementById('toastContainer');
        if (!c) { console[kind === 'ok' ? 'log' : 'warn']('[exp]', msg); return; }
        const el = document.createElement('div');
        el.className = `toast toast-${kind === 'ok' ? 'success' : 'error'}`;
        el.textContent = msg;
        c.appendChild(el);
        setTimeout(() => el.remove(), 4500);
    }
}

/* ───────────────────────── helpers ───────────────────────── */
function uniquePreserveOrder(arr) {
    const seen = new Set(); const out = [];
    for (const v of arr) if (!seen.has(v)) { seen.add(v); out.push(v); }
    return out;
}
function cellCount(result) { return result?.cells?.length ?? 0; }

function formatGrams(g) {
    if (!Number.isFinite(g)) return '—';
    if (Math.abs(g) >= 1000) return `${(g / 1000).toFixed(2)} kg`;
    if (Math.abs(g) >= 1)    return `${g.toFixed(2)} g`;
    return `${(g * 1000).toFixed(2)} mg`;
}
function formatKwh(k) {
    if (!Number.isFinite(k)) return '—';
    if (k >= 1) return `${k.toFixed(3)} kWh`;
    if (k >= 1e-3) return `${(k * 1000).toFixed(2)} Wh`;
    return `${(k * 1e6).toFixed(2)} mWh`;
}
function heatColor(t) {
    // t in [0,1]. 0 = green (low CO2), 1 = red (high CO2). Single-hop hue
    // rotation through yellow keeps the gradient readable on dark surfaces.
    const clamped = Math.max(0, Math.min(1, t));
    const hue = (1 - clamped) * 130;  // 130 (green) → 0 (red)
    return `hsl(${hue.toFixed(0)} 65% 35% / 0.85)`;
}
function csvCell(v) {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function downloadBlob(name, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
}
