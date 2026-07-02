import { formatCO2, formatEnergy, getEmissionsBreakdown } from '../carbon/estimate.js';
import { formatGrams, formatPercent }                    from '../carbon/format.js';

/**
 * HUDManager owns the DOM for the node track, substep panel, live metrics and
 * the completion report. It exposes callbacks the Orchestrator can drive.
 */
export class HUDManager {
    constructor(workflow) {
        this.workflow = workflow;
        this.trackEl         = document.getElementById('nodeTrack');
        this.idleState       = document.getElementById('idleState');
        this.activeState     = document.getElementById('activeState');
        this.completedState  = document.getElementById('completedState');
        this.currentStepLabel = document.getElementById('currentStepLabel');
        this.currentAction    = document.getElementById('currentAction');
        this.currentNodeCo2   = document.getElementById('currentNodeCo2');
        this.runningTotalCo2  = document.getElementById('runningTotalCo2');
        this.finalTotalCo2        = document.getElementById('finalTotalCo2');
        this.finalOperationalCo2  = document.getElementById('finalOperationalCo2');
        this.finalEmbodiedCo2     = document.getElementById('finalEmbodiedCo2');
        this.finalTotalEnergy     = document.getElementById('finalTotalEnergy');
        this.subStepPanel = document.getElementById('subStepPanel');
        this.subStepTitle = document.getElementById('subStepTitle');
        this.subStepStage = document.getElementById('subStepStage');
        this.subStepList  = document.getElementById('subStepList');
        this.popover      = document.getElementById('nodePopover');
        this.stepResults  = [];
        this.renderTrack();
    }

    setWorkflow(workflow) {
        this.workflow = workflow;
        this.stepResults = [];
        this.renderTrack();
    }

    renderTrack() {
        // Sequential numbering skips unnumbered and custom-badged steps so
        // the 1..N pipeline reading stays intact. A custom badge (max two
        // characters, for example BO) renders instead of a number, and
        // unnumbered steps get an infinity glyph.
        let displayIdx = 0;
        this.trackEl.innerHTML = this.workflow.steps.map((s, i) => {
            const special = !!s.badge || !!s.hideNumber;
            const badge = s.badge ? s.badge : (s.hideNumber ? '∞' : (++displayIdx));
            return `
                <div class="node ${special ? 'node-unnumbered' : ''}" id="node_${i}" data-step-index="${i}">
                    <div class="node-label-top">${s.short}</div>
                    <div class="node-circle">${badge}</div>
                    <div class="node-value" id="node_val_${i}">&mdash;</div>
                </div>
            `;
        }).join('');
        this._bindHover();
    }

    _bindHover() {
        this.workflow.steps.forEach((_, i) => {
            const el = document.getElementById(`node_${i}`);
            el.addEventListener('mouseenter', (e) => this._showPopover(i, e));
            el.addEventListener('mouseleave', () => this._hidePopover());
        });
    }

    _showPopover(index, event) {
        const result = this.stepResults[index];
        if (!result) return;
        const step = this.workflow.steps[index];
        let html = `<div class="popover-title">${step.label} · Operations</div>`;
        for (const op of result.operations) {
            const mult = op.multiplier > 1 ? `<span class="pop-mult"> ×${op.multiplier}</span>` : '';
            html += `<div class="popover-row">
                <span class="pop-label">${op.op.label}${mult}</span>
                <span class="pop-value">${formatCO2(op.estimate.co2Kg, true)}</span>
            </div>`;
        }
        html += `<div class="popover-total">
            <span class="pop-label">Step Total</span>
            <span class="pop-value">${formatCO2(result.totals.co2Kg, true)}</span>
        </div>`;
        this.popover.innerHTML = html;
        this.popover.classList.remove('hidden');
        // Position uses viewport coordinates because the popover is
        // position: fixed. First place at 0,0 so the browser computes
        // the popover natural width and height. Then clamp inside the
        // viewport so it never extends past the right edge or the
        // bottom. Flip above the node if there is no room below.
        const node = event.target.closest('.node');
        const rect = node.getBoundingClientRect();
        const margin = 8;
        this.popover.style.left = `0px`;
        this.popover.style.top  = `0px`;
        const pw = this.popover.offsetWidth;
        const ph = this.popover.offsetHeight;
        const vw = document.documentElement.clientWidth;
        const vh = document.documentElement.clientHeight;
        let left = rect.left + rect.width / 2 - pw / 2;
        let top  = rect.bottom + 12;
        left = Math.max(margin, Math.min(left, vw - pw - margin));
        if (top + ph + margin > vh) {
            top = Math.max(margin, rect.top - ph - 12);
        }
        this.popover.style.left = `${left}px`;
        this.popover.style.top  = `${top}px`;
    }

    _hidePopover() {
        this.popover.classList.add('hidden');
    }

    reset() {
        this.stepResults = [];
        this.idleState.classList.add('hidden');
        this.completedState.classList.add('hidden');
        this.activeState.classList.remove('hidden');
        this.subStepPanel.classList.add('hidden');
        document.querySelectorAll('.node').forEach(el => {
            el.classList.remove('active', 'completed');
            const v = el.querySelector('.node-value');
            if (v) v.textContent = '\u2014';
        });
        this.runningTotalCo2.textContent = formatCO2(0);
    }

    onStepStart(index, step, runCountOverrides = {}) {
        if (index > 0) {
            const prev = document.getElementById(`node_${index - 1}`);
            if (prev) { prev.classList.remove('active'); prev.classList.add('completed'); }
        }
        const node = document.getElementById(`node_${index}`);
        if (node) node.classList.add('active');
        this.currentStepLabel.textContent = step.label;
        this.currentAction.textContent = '> Resolving telemetry...';
        this.currentNodeCo2.textContent = 'Calculating...';
        this._renderSubSteps(index, step, runCountOverrides);
    }

    _renderSubSteps(index, step, runCountOverrides) {
        // Match the visual track's numbering: skip unnumbered and badged
        // steps when computing the human-facing step number.
        let dispIdx = 0;
        for (let k = 0; k <= index; k++) {
            const s = this.workflow.steps[k];
            if (!s.hideNumber && !s.badge) dispIdx++;
        }
        const stepLabel = (step.hideNumber || step.badge)
            ? step.label
            : `Step ${dispIdx}: ${step.label}`;
        this.subStepTitle.textContent = stepLabel;
        this.subStepStage.textContent = step.stage || '';
        this.subStepList.innerHTML = step.operations.map((op, j) => {
            const mult = op.getMultiplier(runCountOverrides);
            const multLabel = mult > 1 ? `<span class="substep-multiplier">×${mult}</span>` : '';
            const inst = op.getInstance();
            return `<div class="substep-row" id="ss_${index}_${j}">
                <div class="substep-icon"></div>
                <div class="substep-name">${op.label}${multLabel}</div>
                <div class="substep-component">${op.component}</div>
                <div class="substep-power">${inst.label}</div>
                <div class="substep-co2" id="ss_co2_${index}_${j}">&mdash;</div>
            </div>`;
        }).join('');
        this.subStepPanel.classList.remove('hidden');
    }

    onOperationStart(index, j, op) {
        const row = document.getElementById(`ss_${index}_${j}`);
        if (row) row.classList.add('active');
        this.currentAction.textContent = `> ${op.label} [${op.component}]`;
    }

    onOperationComplete(index, j, result) {
        const row = document.getElementById(`ss_${index}_${j}`);
        if (row) { row.classList.remove('active'); row.classList.add('done'); }
        const co2El = document.getElementById(`ss_co2_${index}_${j}`);
        if (co2El) co2El.textContent = formatCO2(result.estimate.co2Kg, true);
    }

    onStepComplete(index, result, runTotals) {
        this.stepResults[index] = result;
        this.currentNodeCo2.textContent  = formatCO2(result.totals.co2Kg);
        this.runningTotalCo2.textContent = formatCO2(runTotals.co2Kg);
        const val = document.getElementById(`node_val_${index}`);
        if (val) val.textContent = formatCO2(result.totals.co2Kg, true);
        this.subStepPanel.classList.add('hidden');
    }

    onComplete(report) {
        const last = document.getElementById(`node_${this.workflow.steps.length - 1}`);
        if (last) { last.classList.remove('active'); last.classList.add('completed'); }
        this.activeState.classList.add('hidden');
        this.subStepPanel.classList.add('hidden');
        this.completedState.classList.remove('hidden');

        const operationalKg = (report.totals.operationalCo2Grams ?? 0) / 1000;
        const embodiedKg    = (report.totals.embodiedCo2Grams ?? 0) / 1000;

        this.finalTotalCo2.textContent        = formatCO2(report.totals.co2Kg);
        if (this.finalOperationalCo2) this.finalOperationalCo2.textContent = formatCO2(operationalKg);
        if (this.finalEmbodiedCo2)    this.finalEmbodiedCo2.textContent    = formatCO2(embodiedKg);
        this.finalTotalEnergy.textContent     = formatEnergy(report.totals.energyKwh);

        this._renderEmissionsBreakdown(getEmissionsBreakdown(report));
    }

    // Stacked bar showing how the total splits across hardware and the
    // three kinds of electricity use.
    _renderEmissionsBreakdown(breakdown) {
        const root = document.getElementById('emissionsBreakdown');
        if (!root) return;
        const { grams, percent } = breakdown;
        if (!Number.isFinite(grams.total) || grams.total <= 0) {
            root.classList.add('hidden');
            return;
        }
        const row = (cls, label, pct, g, tip) => `
            <div class="eb-row" title="${escapeAttr(tip)}">
                <span class="eb-swatch ${cls}"></span>
                <span class="eb-row-label">${label}</span>
                <span class="eb-row-pct">${formatPercent(pct)}</span>
                <span class="eb-row-grams">${formatGrams(g)}</span>
            </div>`;
        root.innerHTML = `
            <div class="eb-title">Emissions breakdown</div>
            <div class="eb-bar" role="img" aria-label="Emissions breakdown stacked bar">
                <span class="eb-seg eb-seg-embodied"  style="flex:${percent.embodied}"></span>
                <span class="eb-seg eb-seg-idle"      style="flex:${percent.operationalIdle}"></span>
                <span class="eb-seg eb-seg-alwayson"  style="flex:${percent.operationalAlwaysOn}"></span>
                <span class="eb-seg eb-seg-volatile"  style="flex:${percent.volatileCompute}"></span>
            </div>
            <div class="eb-legend">
                ${row('eb-seg-embodied', 'Hardware embodied',        percent.embodied,            grams.embodied,
                      'Emissions from making the hardware. Does not change with how much it runs.')}
                ${row('eb-seg-idle',     'Operational · idle',       percent.operationalIdle,     grams.operationalIdle,
                      'Electricity to keep always-on servers running even when no work happens.')}
                ${row('eb-seg-alwayson', 'Operational · active',     percent.operationalAlwaysOn, grams.operationalAlwaysOn,
                      'Electricity used by provisioned servers while the workflow runs.')}
                ${row('eb-seg-volatile', 'Operational · serverless', percent.volatileCompute,     grams.volatileCompute,
                      'Electricity used by serverless functions only while they run.')}
            </div>`;
        root.classList.remove('hidden');
    }
}

function escapeAttr(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[c]);
}
