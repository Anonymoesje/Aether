import { formatCO2, formatEnergy } from '../carbon/estimate.js';
import { COMPARISON_SCENARIOS } from '../scenarios/scenarios.js';

/**
 * Renders the scenario comparison table, per-step breakdown and AWS CCFT
 * overlay. Owns the scenario checkboxes and CCFT file picker.
 */
export class ComparisonView {
    constructor() {
        this.root           = document.getElementById('comparisonPanel');
        this.scenariosRoot  = document.getElementById('cmpScenarios');
        this.resultsRoot    = document.getElementById('cmpResults');
        this.awsDrop        = document.getElementById('awsCcftInput');
        this.awsStatus      = document.getElementById('awsCcftStatus');
        this.awsSummary     = document.getElementById('awsCcftSummary');
        this.renderScenarioChecklist();
    }

    renderScenarioChecklist() {
        if (!this.scenariosRoot) return;
        this.scenariosRoot.innerHTML = COMPARISON_SCENARIOS.map((s, i) => `
            <label class="cmp-scenario">
                <input type="checkbox" value="${s.id}" ${i < 4 ? 'checked' : ''}>
                <span class="cmp-scenario-name">${s.name}</span>
                <span class="cmp-scenario-summary">${s.summary}</span>
            </label>
        `).join('');
    }

    getSelectedScenarioIds() {
        if (!this.scenariosRoot) return [];
        return [...this.scenariosRoot.querySelectorAll('input[type=checkbox]:checked')].map(i => i.value);
    }

    show()  { this.root?.classList.remove('hidden'); }
    hide()  { this.root?.classList.add('hidden'); }

    renderComparison(comparison, { awsTotalKg } = {}) {
        if (!this.resultsRoot || !comparison) return;
        this.show();

        const sorted = [...comparison.scenarios].sort((a, b) => a.totalKg - b.totalKg);
        const maxTotal = Math.max(...comparison.scenarios.map(s => s.totalKg), 0.00001);

        const scenarioRows = sorted.map(s => {
            const isBaseline = s.id === comparison.baselineId;
            const widthPct   = (s.totalKg / maxTotal) * 100;
            const deltaLabel = isBaseline
                ? '<span class="cmp-delta baseline">baseline</span>'
                : `<span class="cmp-delta ${s.deltaVsBaselineKg >= 0 ? 'pos' : 'neg'}">
                     ${s.deltaVsBaselineKg >= 0 ? '+' : ''}${formatCO2(s.deltaVsBaselineKg, true)}
                     (${s.deltaVsBaselinePct.toFixed(1)}%)
                   </span>`;
            return `
                <tr>
                    <td class="cmp-name">${s.name}</td>
                    <td class="cmp-bar-cell">
                        <div class="cmp-bar" style="width: ${widthPct}%"></div>
                    </td>
                    <td class="cmp-total">${formatCO2(s.totalKg, true)}</td>
                    <td class="cmp-op">${formatCO2(s.operationalKg, true)}</td>
                    <td class="cmp-emb">${formatCO2(s.embodiedKg, true)}</td>
                    <td class="cmp-energy">${formatEnergy(s.energyKwh, true)}</td>
                    <td>${deltaLabel}</td>
                </tr>
            `;
        }).join('');

        const awsRow = (awsTotalKg != null) ? `
            <tr class="cmp-aws-row">
                <td class="cmp-name">AWS Sustainability Console</td>
                <td class="cmp-bar-cell">
                    <div class="cmp-bar cmp-bar-aws" style="width: ${Math.min(100, (awsTotalKg / maxTotal) * 100)}%"></div>
                </td>
                <td class="cmp-total">${formatCO2(awsTotalKg, true)}</td>
                <td colspan="4">reported total from loaded CCFT export</td>
            </tr>
        ` : '';

        this.resultsRoot.innerHTML = `
            <h3 class="cmp-heading">Scenario totals</h3>
            <table class="cmp-table">
                <thead>
                    <tr>
                        <th>Scenario</th>
                        <th class="cmp-bar-header">Total CO₂e</th>
                        <th>Total</th>
                        <th>Operational</th>
                        <th>Embodied</th>
                        <th>Energy</th>
                        <th>Δ vs baseline</th>
                    </tr>
                </thead>
                <tbody>${scenarioRows}${awsRow}</tbody>
            </table>

            <h3 class="cmp-heading">Per-step breakdown (kg CO₂e)</h3>
            ${this._renderStepMatrix(comparison)}

            <div class="cmp-actions">
                <button id="cmpExportJson" class="btn-ghost">Export JSON</button>
                <button id="cmpExportCsv"  class="btn-ghost">Export CSV</button>
            </div>
        `;

        this._wireExport(comparison, awsTotalKg);
    }

    _renderStepMatrix(comparison) {
        const headers = ['Step', ...comparison.scenarios.map(s => s.name)];
        const body = comparison.stepRows.map(row => {
            const cells = row.perScenario.map(ps => {
                const kg = ps.co2Kg;
                return `<td class="cmp-step-cell">${formatCO2(kg, true)}</td>`;
            }).join('');
            return `<tr><td class="cmp-step-name">${row.stepLabel}</td>${cells}</tr>`;
        }).join('');
        return `
            <table class="cmp-table cmp-step-matrix">
                <thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead>
                <tbody>${body}</tbody>
            </table>
        `;
    }

    _wireExport(comparison, awsTotalKg) {
        const jsonBtn = document.getElementById('cmpExportJson');
        const csvBtn  = document.getElementById('cmpExportCsv');
        if (jsonBtn) jsonBtn.addEventListener('click', () =>
            downloadBlob(JSON.stringify({ awsTotalKg, ...comparison }, null, 2), 'co2-comparison.json', 'application/json')
        );
        if (csvBtn)  csvBtn.addEventListener('click', () =>
            downloadBlob(toCsv(comparison, awsTotalKg), 'co2-comparison.csv', 'text/csv')
        );
    }

    /** Render AWS CCFT overlay info (counts, totals, breakdowns). */
    renderAwsSummary(ccft) {
        if (!this.awsSummary) return;
        if (!ccft) { this.awsSummary.innerHTML = ''; return; }

        const top = (arr) => arr.slice(0, 5)
            .map(r => `<li><span>${r.key}</span><span>${formatCO2(r.totalKg / 1000, true)}</span></li>`)
            .join('');

        this.awsSummary.innerHTML = `
            <div class="aws-total">
                <span class="aws-label">AWS-reported total</span>
                <span class="aws-value">${formatCO2(ccft.totals.totalKg / 1000, true)}</span>
                <span class="aws-meta">${ccft.totals.rowCount} rows</span>
            </div>
            <div class="aws-scopes">
                <div><span>Scope 1</span><span>${formatCO2(ccft.totals.scope1Kg / 1000, true)}</span></div>
                <div><span>Scope 2</span><span>${formatCO2(ccft.totals.scope2Kg / 1000, true)}</span></div>
                <div><span>Scope 3</span><span>${formatCO2(ccft.totals.scope3Kg / 1000, true)}</span></div>
            </div>
            <div class="aws-breakdowns">
                <div><h5>Top services</h5><ul>${top(ccft.byService)}</ul></div>
                <div><h5>Top regions</h5><ul>${top(ccft.byRegion)}</ul></div>
            </div>
        `;
    }

    setAwsStatus(msg, kind = 'info') {
        if (!this.awsStatus) return;
        this.awsStatus.textContent = msg ?? '';
        this.awsStatus.dataset.kind = kind;
    }
}

function downloadBlob(content, filename, type) {
    const blob = new Blob([content], { type });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function toCsv(comparison, awsTotalKg) {
    const header = ['scenario_id', 'scenario_name', 'total_kg', 'operational_kg', 'embodied_kg', 'energy_kwh', 'delta_kg_vs_baseline', 'delta_pct_vs_baseline'];
    const rows = comparison.scenarios.map(s => [
        s.id, s.name, s.totalKg.toFixed(8), s.operationalKg.toFixed(8),
        s.embodiedKg.toFixed(8), s.energyKwh.toFixed(8),
        s.deltaVsBaselineKg.toFixed(8), s.deltaVsBaselinePct.toFixed(3),
    ]);
    if (awsTotalKg != null) rows.push(['aws-ccft', 'AWS Sustainability Console', awsTotalKg.toFixed(8), '', '', '', '', '']);
    return [header.join(','), ...rows.map(r => r.map(csvEscape).join(','))].join('\n');
}

function csvEscape(v) {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
