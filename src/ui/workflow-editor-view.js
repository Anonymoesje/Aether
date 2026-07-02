/**
 * Editor for the active workflow definition. Edits accumulate in a draft
 * copy and only persist via Save. Discard reverts to the last saved state.
 * Run-count overrides stay in memory between runs.
 */

import { WorkflowStore } from '../workflow/workflow-store.js';
import { ComputeRegistry } from '../compute/registry.js';
import { AWS_REGIONS, DEFAULT_REGION } from '../data/regions.js';
import { attachCombobox } from './searchable-select.js';

const AWS_TYPES = ['lambda', 'ec2', 'ecs'];

/** Placeholder + tooltip per AWS binding type, used in the editor UI. */
const AWS_BINDING_HINT = {
    lambda: { placeholder: 'my-function-name',          title: 'Lambda function name' },
    ec2:    { placeholder: 'i-0123456789abcdef0',       title: 'EC2 instance ID' },
    ecs:    { placeholder: 'my-cluster/my-service',     title: 'ECS "clusterName/serviceName" pair (Fargate or EC2 launch type)' },
};
const DRAG_MIME = 'application/x-aether-op';

/**
 * Bucket a registered compute instance into a dropdown group label.
 *   - Lambda tiers              → "Lambda"
 *   - EC2 named instance types  → "EC2"
 *   - Container with id `fargate-…`           → "Fargate (standard sizes)"
 *   - Container with id `container-inline-…`  → "Custom inline (auto)"
 *   - Container with any other id (named by a profile) → "Profile-defined"
 */
function instanceGroup(inst) {
    if (inst.kind === 'lambda') return 'Lambda';
    if (inst.kind === 'ec2')    return 'EC2';
    if (inst.kind === 'container') {
        if (inst.id.startsWith('fargate-'))         return 'Fargate (standard sizes)';
        if (inst.id.startsWith('container-inline-')) return 'Custom inline (auto)';
        return 'Profile-defined';
    }
    return 'Other';
}

/** Stable display order for groups in the dropdown. */
const GROUP_ORDER = [
    'Profile-defined',           // most relevant for a deployment workflow
    'Lambda',
    'Fargate (standard sizes)',
    'EC2',
    'Custom inline (auto)',
    'Other',
];

function buildComboboxItems() {
    const items = ComputeRegistry.list().map(inst => ({
        value: inst.id,
        label: inst.label || inst.id,
        group: instanceGroup(inst),
    }));
    items.sort((a, b) => {
        const ga = GROUP_ORDER.indexOf(a.group);
        const gb = GROUP_ORDER.indexOf(b.group);
        if (ga !== gb) return ga - gb;
        return a.label.localeCompare(b.label);
    });
    return items;
}

const clone = (o) => JSON.parse(JSON.stringify(o));

export class WorkflowEditorView {
    constructor({ onWorkflowChange, getProviderId, getServerUrl } = {}) {
        this.root             = document.getElementById('workflowConfigRoot');
        this.onWorkflowChange = onWorkflowChange ?? (() => {});
        this.getProviderId    = getProviderId    ?? (() => 'static');
        this.getServerUrl     = getServerUrl     ?? (() => globalThis.config?.serverUrl ?? 'http://localhost:3001');

        this.savedDef = WorkflowStore.get();
        this.draftDef = clone(this.savedDef);
        this.overrides = {};
        this.expanded  = new Set(this.draftDef.steps.slice(0, 3).map(s => s.id));
        this.filter    = '';

        WorkflowStore.onChange(d => {
            this.savedDef = d;
            this.draftDef = clone(d);
            this.render();
            this.onWorkflowChange();
        });

        window.addEventListener('beforeunload', (e) => {
            if (this._isDirty()) { e.preventDefault(); e.returnValue = ''; }
        });

        this.render();
    }

    getOverrides() { return { ...this.overrides }; }

    setOverride(opId, value) {
        if (value == null || Number.isNaN(value)) delete this.overrides[opId];
        else this.overrides[opId] = value;
    }

    hasUnsavedChanges() { return this._isDirty(); }

    _isDirty() {
        return JSON.stringify(this.savedDef) !== JSON.stringify(this.draftDef);
    }

    // Mutate the draft. Save is explicit.
    _edit(mutator) {
        const next = clone(this.draftDef);
        try { mutator(next); } catch (e) { this._toast(e.message, 'error'); return; }
        this.draftDef = next;
        this.render();
    }

    _save() {
        try {
            WorkflowStore.set(this.draftDef);
            this.savedDef = clone(this.draftDef);
            this._toast('Workflow saved.');
            this.render();
        } catch (e) {
            this._toast(`Save failed: ${e.message}`, 'error');
        }
    }

    _discard() {
        if (!this._isDirty()) return;
        if (!confirm('Discard unsaved changes?')) return;
        this.draftDef = clone(this.savedDef);
        this.render();
    }

    _toast(msg, type = 'success') {
        const c = document.getElementById('toastContainer');
        if (!c) { console.log(`[${type}] ${msg}`); return; }
        const el = document.createElement('div');
        el.className = `toast ${type}`;
        el.textContent = msg;
        if (type === 'error')   el.style.borderColor = '#ef4444';
        if (type === 'warning') el.style.borderColor = '#f59e0b';
        c.appendChild(el);
        setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, 4000);
    }

    // Render
    render() {
        if (!this.root) return;
        const provider = this.getProviderId();
        const isAws    = provider === 'aws-direct';
        const isStatic = provider === 'static';

        const presets = WorkflowStore.listPresets();
        const dirty = this._isDirty();

        // Display index skips unnumbered and custom-badged steps so the
        // numbered sequence reads 1..N regardless of how many special
        // steps are in between.
        let displayIdx = 0;
        const stepBlocks = this.draftDef.steps
            .map((s, i) => {
                const dispIndex = (s.hideNumber || s.badge) ? null : (displayIdx++, displayIdx);
                return this._renderStep(s, i, { isAws, isStatic, dispIndex });
            })
            .join('');

        this.root.innerHTML = `
            <div class="we-toolbar">
                <div class="we-identity">
                    <input id="weWorkflowName" class="we-name-input"
                           value="${this._esc(this.draftDef.name)}"
                           placeholder="Workflow name"
                           title="Human-readable workflow name.">
                    <input id="weWorkflowId" class="we-id-input"
                           value="${this._esc(this.draftDef.id)}"
                           placeholder="workflow-id"
                           title="Unique identifier (kebab-case, no spaces).">
                </div>

                <div class="we-save-group ${dirty ? 'is-dirty' : ''}">
                    <span class="we-dirty-state" title="${dirty ? 'You have unsaved changes.' : 'All changes saved.'}">
                        ${dirty ? '● Unsaved' : 'Saved'}
                    </span>
                    <button id="weSave"    class="btn-primary we-btn-sm"  ${dirty ? '' : 'disabled'}>Save</button>
                    <button id="weDiscard" class="btn-ghost we-btn-sm"    ${dirty ? '' : 'disabled'}>Discard</button>
                </div>

                <div class="we-actions">
                    <select id="wePresetSelect" class="we-input we-preset-select" title="Load a built-in or saved preset.">
                        <option value="">Load preset…</option>
                        ${presets.map(p => `<option value="${this._esc(p.id)}">${this._esc(p.name)} (${p.kind})</option>`).join('')}
                    </select>
                    <button id="weImport" class="btn-ghost we-btn-sm">Import</button>
                    <button id="weExport" class="btn-ghost we-btn-sm">Export</button>
                    <input id="weImportFile" type="file" accept="application/json,.json" style="display:none">
                </div>
            </div>
            <div class="we-info">
                Active telemetry source: <strong>${this._esc(provider)}</strong>.
                ${isStatic ? 'Static values are editable. Save to apply them to the next run.' : ''}
                ${isAws    ? 'AWS bindings are editable. Use <em>Retrieve AWS averages</em> to fetch current CloudWatch metrics.' : ''}
                ${!isStatic && !isAws ? 'Switch the telemetry source in settings to edit static values or AWS bindings.' : ''}
            </div>
            <details class="we-embodied-callout">
                <summary>About embodied carbon</summary>
                <div class="we-embodied-body">
                    <p>Embodied carbon covers the hardware manufacturing footprint. It is allocated to an operation in proportion to the resources it uses and how long it uses them.</p>
                    <p>The formula for calculating embodied carbon is <code>M = TE × (TR / EL) × RS</code>, where TE is the reference server embodied CO₂e, TR is the call duration, EL is the hardware lifetime, and RS is the share of the server used by the call.</p>
                    <p>Embodied is part of the operation total. The Live Run tab also reports it as a separate figure in the totals card.</p>
                </div>
            </details>
            <div class="we-filter-bar">
                <input id="weFilter" class="we-input we-filter-input" type="search"
                       value="${this._esc(this.filter)}"
                       placeholder="Filter operations">
                <button id="weExpandAll"   class="btn-ghost we-btn-sm">Expand all</button>
                <button id="weCollapseAll" class="btn-ghost we-btn-sm">Collapse all</button>
            </div>
            ${stepBlocks || '<div class="we-empty">No steps yet.</div>'}
            <button id="weAddStep" class="we-add-step-tile" type="button">+ Add step</button>
        `;

        this._bind();
    }

    _renderStep(step, index, ctx) {
        // Apply the workflow-level filter: drop ops whose label/id/component
        // /instance label don't match. If any op matches, force the step open
        // so the user sees the hits. If none match, hide the whole step.
        const filtered = this._filteredOps(step);
        if (filtered.length === 0 && this.filter) return '';
        const isOpen = this.expanded.has(step.id) || this.filter !== '';
        const ops = filtered.map(op => this._renderOp(op, step, ctx)).join('');
        const opsLabel = filtered.length === step.operations.length
            ? `${step.operations.length} op${step.operations.length === 1 ? '' : 's'}`
            : `${filtered.length} of ${step.operations.length} op${step.operations.length === 1 ? '' : 's'}`;
        const badgeClasses = ['we-step-badge'];
        if (step.hideNumber || step.badge) badgeClasses.push('we-step-badge-unnumbered');
        // Custom badge text wins, unnumbered steps show an infinity glyph,
        // numbered ones show their display index.
        const badgeText = step.badge
            ? this._esc(step.badge)
            : (step.hideNumber ? '∞' : (ctx.dispIndex ?? (index + 1)));
        const badgeTitle = step.badge
            ? `Custom badge "${this._esc(step.badge)}". Click to change or clear it.`
            : (step.hideNumber
                ? 'Always-on step (excluded from sequential numbering). Click to set a custom badge.'
                : `Step ${badgeText}. Click to set a custom badge (max 2 characters).`);
        return `
            <details class="we-step${(step.hideNumber || step.badge) ? ' we-step-unnumbered' : ''}" data-step-id="${this._esc(step.id)}" ${isOpen ? 'open' : ''}>
                <summary class="we-step-summary">
                    <span class="${badgeClasses.join(' ')} we-step-badge-editable" data-action="step-badge"
                          data-step-id="${this._esc(step.id)}" title="${badgeTitle}">${badgeText}</span>
                    <span class="we-step-titles">
                        <input class="we-input we-step-label" data-field="label"
                               data-step-id="${this._esc(step.id)}" value="${this._esc(step.label)}"
                               placeholder="e.g. Reception & Validation"
                               title="Visible step name."
                               aria-label="Step label">
                        <input class="we-input we-step-stage" data-field="stage"
                               data-step-id="${this._esc(step.id)}" value="${this._esc(step.stage ?? '')}"
                               placeholder="e.g. Proposal"
                               title="Optional stage grouping for visual coding."
                               aria-label="Step stage">
                    </span>
                    <span class="we-step-count">${opsLabel}</span>
                    <span class="we-step-actions">
                        <button class="we-icon-btn ${step.hideNumber ? 'we-icon-btn-active' : ''}"
                                data-action="step-toggle-number"
                                data-step-id="${this._esc(step.id)}"
                                title="${step.hideNumber ? 'Currently unnumbered. Click to give this step a sequential number.' : 'Hide step number (use for always-on / cross-cutting steps).'}">
                            ${step.hideNumber ? '#' : '∞'}
                        </button>
                        <button class="we-icon-btn" data-action="step-up"     data-step-id="${this._esc(step.id)}" title="Move step up">▲</button>
                        <button class="we-icon-btn" data-action="step-down"   data-step-id="${this._esc(step.id)}" title="Move step down">▼</button>
                        <button class="we-icon-btn we-danger" data-action="step-delete" data-step-id="${this._esc(step.id)}" title="Delete step">✕</button>
                    </span>
                </summary>

                ${ctx.isAws ? `
                    <div class="we-step-aws-actions">
                        <button class="btn-ghost" data-action="step-fetch-aws" data-step-id="${this._esc(step.id)}">
                            Retrieve AWS averages for this step
                        </button>
                        <span class="we-aws-status" id="we_aws_status_${this._esc(step.id)}"></span>
                    </div>
                ` : ''}

                <div class="we-op-table" data-step-id="${this._esc(step.id)}">
                    <div class="we-op-row we-op-row-head">
                        <span></span>
                        <span>Operation</span>
                        <span>Component</span>
                        <span>Compute instance</span>
                        ${ctx.isStatic ? '<span>Static values</span>' : ''}
                        ${ctx.isAws    ? '<span>AWS binding</span>'   : ''}
                        <span>Run count</span>
                        <span></span>
                    </div>
                    ${ops}
                    <div class="we-add-op">
                        <button class="btn-ghost" data-action="add-op" data-step-id="${this._esc(step.id)}">+ Add operation</button>
                    </div>
                </div>
            </details>
        `;
    }

    _filteredOps(step) {
        const q = this.filter.trim().toLowerCase();
        if (!q) return step.operations;
        return step.operations.filter(op => {
            const inst = ComputeRegistry.get(op.instanceId);
            const fields = [
                op.label, op.id, op.component, op.instanceId,
                inst?.label,
            ];
            return fields.some(f => f && String(f).toLowerCase().includes(q));
        });
    }

    _renderOp(op, step, ctx) {
        const selectedInst   = ComputeRegistry.get(op.instanceId);
        const selectedLabel  = selectedInst?.label ?? op.instanceId ?? '— select —';

        const m  = op.multiplier;
        const overrideCount = this.overrides[op.id] ?? '';
        const min = m?.min ?? 1;
        const max = m?.max ?? 200;
        const defaultMul = m?.default ?? 1;

        const stat = op.staticTelemetry ?? {};
        const aws  = op.awsBinding ?? {};

        // Effective AWS-binding type: explicit > inferred from compute kind.
        // A blank `aws.type` is no longer an error -- AWS-Direct now infers
        // the right CloudWatch namespace from the compute instance.
        const inferred      = selectedInst?.kind === 'container' ? 'ecs'
                            : selectedInst?.kind === 'ec2'       ? 'ec2'
                            : 'lambda';
        const effectiveType = aws.type || inferred;
        const idMissing     = ctx.isAws && !aws.identifier?.trim();
        const idMalformed   = ctx.isAws && effectiveType === 'ecs'
                                        && aws.identifier?.trim()
                                        && !aws.identifier.includes('/');
        const incompleteAws = idMissing || idMalformed;
        const rowClasses = ['we-op-row'];
        if (incompleteAws) rowClasses.push('we-op-incomplete');
        const rowTitle = incompleteAws
            ? (idMalformed
                ? ` title="ECS identifier should be clusterName/serviceName"`
                : ' title="AWS binding identifier is empty"')
            : '';

        const staticCell = ctx.isStatic ? `
            <span class="we-static-cell">
                <label><span>ms</span><input class="we-input we-static-input" type="number" step="1" min="0"
                       data-field="staticTelemetry.durationMs" data-step-id="${this._esc(step.id)}" data-op-id="${this._esc(op.id)}"
                       value="${stat.durationMs ?? ''}" placeholder="0"
                       title="Wall-clock duration in milliseconds."></label>
                <label><span>cpu%</span><input class="we-input we-static-input" type="number" step="1" min="0" max="100"
                       data-field="staticTelemetry.cpuPercent" data-step-id="${this._esc(step.id)}" data-op-id="${this._esc(op.id)}"
                       value="${stat.cpuPercent ?? ''}" placeholder="auto"
                       title="Average CPU utilization (0-100). Leave blank to use the instance default."></label>
                <label><span>mem%</span><input class="we-input we-static-input" type="number" step="1" min="0" max="100"
                       data-field="staticTelemetry.memoryPercent" data-step-id="${this._esc(step.id)}" data-op-id="${this._esc(op.id)}"
                       value="${stat.memoryPercent ?? ''}" placeholder="auto"
                       title="Average memory utilization (0-100). Leave blank to use the instance default."></label>
                <label><span>net B</span><input class="we-input we-static-input" type="number" step="1" min="0"
                       data-field="staticTelemetry.networkBytes" data-step-id="${this._esc(step.id)}" data-op-id="${this._esc(op.id)}"
                       value="${stat.networkBytes ?? ''}" placeholder="0"
                       title="Bytes transferred during the operation."></label>
            </span>
        ` : '';

        const awsCell = ctx.isAws ? `
            <span class="we-aws-cell">
                <select class="we-input we-aws-type" data-field="awsBinding.type"
                        data-step-id="${this._esc(step.id)}" data-op-id="${this._esc(op.id)}"
                        title="AWS resource type for CloudWatch telemetry. Leave on 'auto (${inferred})' to follow the compute instance.">
                    <option value="" ${!aws.type ? 'selected' : ''}>auto (${inferred})</option>
                    ${AWS_TYPES.map(t => `<option value="${t}" ${aws.type === t ? 'selected' : ''}>${t}</option>`).join('')}
                </select>
                <input class="we-input we-aws-id" type="text"
                       placeholder="${AWS_BINDING_HINT[effectiveType]?.placeholder ?? AWS_BINDING_HINT.lambda.placeholder}"
                       title="${AWS_BINDING_HINT[effectiveType]?.title       ?? AWS_BINDING_HINT.lambda.title}"
                       data-field="awsBinding.identifier"
                       data-step-id="${this._esc(step.id)}" data-op-id="${this._esc(op.id)}"
                       value="${this._esc(aws.identifier ?? '')}">
                <select class="we-input we-aws-region" data-field="awsBinding.region"
                        data-step-id="${this._esc(step.id)}" data-op-id="${this._esc(op.id)}"
                        title="AWS region of the resource.">
                    ${AWS_REGIONS.map(r => `<option value="${r.id}" ${aws.region === r.id ? 'selected' : ''}>${r.id}</option>`).join('')}
                </select>
            </span>
        ` : '';

        return `
            <div class="${rowClasses.join(' ')}" data-op-id="${this._esc(op.id)}" data-step-id="${this._esc(step.id)}" draggable="true"${rowTitle}>
                <span class="we-drag-handle" title="Drag to reorder">⋮⋮</span>
                <span class="we-op-label-cell">
                    <input class="we-input we-op-label" data-field="label"
                           data-step-id="${this._esc(step.id)}" data-op-id="${this._esc(op.id)}"
                           value="${this._esc(op.label)}"
                           placeholder="e.g. Validate input"
                           title="${op.description ? this._esc(op.description) : 'Visible operation name.'}"
                           aria-label="Operation label">
                    <input class="we-input we-op-id" data-field="id"
                           data-step-id="${this._esc(step.id)}" data-op-id="${this._esc(op.id)}"
                           value="${this._esc(op.id)}"
                           placeholder="e.g. validate_input"
                           title="Unique machine-readable id (snake_case, no spaces)."
                           aria-label="Operation id">
                </span>
                <input class="we-input we-op-component" data-field="component"
                       data-step-id="${this._esc(step.id)}" data-op-id="${this._esc(op.id)}"
                       value="${this._esc(op.component ?? '')}"
                       placeholder="e.g. payment-service"
                       title="Service or microservice that runs this operation."
                       aria-label="Component">
                <button type="button" class="we-combobox we-op-instance" data-field="instanceId"
                        data-step-id="${this._esc(step.id)}" data-op-id="${this._esc(op.id)}"
                        data-value="${this._esc(op.instanceId ?? '')}"
                        title="Click to search and pick the compute instance this operation runs on.">
                    <span class="we-combobox-label">${this._esc(selectedLabel)}</span>
                    <span class="we-combobox-caret" aria-hidden="true">▾</span>
                </button>
                ${staticCell}
                ${awsCell}
                <span class="we-op-runcount">
                    <span class="we-op-default" title="Default multiplier from the workflow definition.">×${defaultMul}</span>
                    <input type="number" class="we-input we-op-input"
                           data-step-id="${this._esc(step.id)}" data-op-id="${this._esc(op.id)}"
                           value="${overrideCount}" placeholder="auto"
                           min="${min}" max="${max}" step="1"
                           title="Override the run count for this operation (in-memory, per session)."
                           aria-label="Override run count">
                </span>
                <span class="we-op-actions">
                    <button class="we-icon-btn" data-action="op-up"    data-step-id="${this._esc(step.id)}" data-op-id="${this._esc(op.id)}" title="Move up">▲</button>
                    <button class="we-icon-btn" data-action="op-down"  data-step-id="${this._esc(step.id)}" data-op-id="${this._esc(op.id)}" title="Move down">▼</button>
                    <button class="we-icon-btn we-danger" data-action="op-delete" data-step-id="${this._esc(step.id)}" data-op-id="${this._esc(op.id)}" title="Delete operation">✕</button>
                </span>
            </div>
        `;
    }

    // Events
    _bind() {
        this.root.querySelector('#weAddStep') ?.addEventListener('click', () => this._onAddStep());
        this.root.querySelector('#weSave')    ?.addEventListener('click', () => this._save());
        this.root.querySelector('#weDiscard') ?.addEventListener('click', () => this._discard());

        this.root.querySelectorAll('details.we-step').forEach(el => {
            el.addEventListener('toggle', () => {
                const id = el.dataset.stepId;
                if (el.open) this.expanded.add(id);
                else         this.expanded.delete(id);
            });
        });

        this.root.querySelectorAll('.we-step-label, .we-step-stage').forEach(input => {
            input.addEventListener('change', () => this._onStepFieldChange(input));
        });

        this.root.querySelectorAll('input[data-field], select[data-field]').forEach(input => {
            const f = input.dataset.field;
            if (f?.startsWith('staticTelemetry.') || f?.startsWith('awsBinding.')) {
                input.addEventListener('change', () => this._onOpNestedFieldChange(input));
            } else if (input.classList.contains('we-step-label') || input.classList.contains('we-step-stage')) {
                // wired above
            } else if (input.dataset.opId) {
                input.addEventListener('change', () => this._onOpFieldChange(input));
            }
        });

        this.root.querySelectorAll('input.we-op-input').forEach(input => {
            input.addEventListener('input', () => {
                const opId = input.dataset.opId;
                const raw  = input.value.trim();
                if (raw === '') { this.setOverride(opId, null); return; }
                const n = parseInt(raw, 10);
                if (Number.isFinite(n)) this.setOverride(opId, n);
            });
        });

        this.root.querySelector('#weWorkflowName')?.addEventListener('change', e => {
            this._edit(d => { d.name = e.target.value.trim() || d.name; });
        });
        this.root.querySelector('#weWorkflowId')?.addEventListener('change', e => {
            const v = e.target.value.trim();
            if (v) this._edit(d => { d.id = v; });
        });

        this.root.querySelector('#wePresetSelect')?.addEventListener('change', e => {
            const id = e.target.value;
            if (!id) return;
            const preset = WorkflowStore.getPreset(id);
            if (!preset) return;
            const dirtyWarning = this._isDirty() ? '\n\nUnsaved changes will be lost.' : '';
            if (!confirm(`Replace the active workflow with preset "${preset.name}"?${dirtyWarning}`)) {
                e.target.value = '';
                return;
            }
            WorkflowStore.set(preset);
            this._toast(`Loaded preset "${preset.name}".`);
        });

        this.root.querySelector('#weExport')?.addEventListener('click', () => this._exportJson());
        const fileInput = this.root.querySelector('#weImportFile');
        this.root.querySelector('#weImport')?.addEventListener('click', () => fileInput?.click());
        fileInput?.addEventListener('change', e => this._importJson(e.target.files?.[0]));

        this.root.querySelectorAll('button[data-action]').forEach(btn => {
            btn.addEventListener('click', e => {
                e.preventDefault();
                this._dispatchAction(btn);
            });
        });

        // Badge spans live inside the <summary>, so stop the click from
        // also toggling the step open or closed.
        this.root.querySelectorAll('.we-step-badge-editable').forEach(el => {
            el.addEventListener('click', e => {
                e.preventDefault();
                e.stopPropagation();
                this._dispatchAction(el);
            });
        });

        this._bindComboboxes();
        this._bindFilterBar();
        this._bindDragAndDrop();
    }

    _bindFilterBar() {
        const filterEl = this.root.querySelector('#weFilter');
        if (filterEl) {
            // Debounce so we don't re-render on every keystroke.
            let timer = null;
            filterEl.addEventListener('input', () => {
                clearTimeout(timer);
                timer = setTimeout(() => {
                    this.filter = filterEl.value;
                    const pos = filterEl.selectionStart;
                    this.render();
                    // Restore focus + caret after re-render.
                    const next = this.root.querySelector('#weFilter');
                    if (next) { next.focus(); next.setSelectionRange(pos, pos); }
                }, 120);
            });
        }
        this.root.querySelector('#weExpandAll')?.addEventListener('click', () => {
            this.expanded = new Set(this.draftDef.steps.map(s => s.id));
            this.render();
        });
        this.root.querySelector('#weCollapseAll')?.addEventListener('click', () => {
            this.expanded = new Set();
            this.render();
        });
    }

    _bindComboboxes() {
        const items = buildComboboxItems();
        this.root.querySelectorAll('button.we-combobox.we-op-instance').forEach(btn => {
            attachCombobox(btn, {
                items,
                getValue: () => btn.dataset.value || '',
                onSelect: (value) => {
                    btn.dataset.value = value;
                    // Re-use the existing per-field edit pipeline so dirty
                    // tracking and persistence work the same as for inputs.
                    this._onOpFieldChange({
                        dataset: { field: 'instanceId', stepId: btn.dataset.stepId, opId: btn.dataset.opId },
                        value,
                    });
                },
            });
        });
    }

    _bindDragAndDrop() {
        let dragging = null;

        this.root.querySelectorAll('.we-op-row[draggable="true"]').forEach(row => {
            row.addEventListener('dragstart', (e) => {
                dragging = { stepId: row.dataset.stepId, opId: row.dataset.opId };
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData(DRAG_MIME, JSON.stringify(dragging));
                row.classList.add('we-dragging');
            });

            row.addEventListener('dragend', () => {
                row.classList.remove('we-dragging');
                this.root.querySelectorAll('.we-drop-before, .we-drop-after, .we-drop-table').forEach(el => {
                    el.classList.remove('we-drop-before', 'we-drop-after', 'we-drop-table');
                });
                dragging = null;
            });

            row.addEventListener('dragover', (e) => {
                if (!dragging) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                const rect = row.getBoundingClientRect();
                const before = (e.clientY - rect.top) < rect.height / 2;
                row.classList.toggle('we-drop-before', before);
                row.classList.toggle('we-drop-after',  !before);
            });

            row.addEventListener('dragleave', () => {
                row.classList.remove('we-drop-before', 'we-drop-after');
            });

            row.addEventListener('drop', (e) => {
                if (!dragging) return;
                e.preventDefault();
                e.stopPropagation();
                const rect = row.getBoundingClientRect();
                const before = (e.clientY - rect.top) < rect.height / 2;
                this._moveOpTo(dragging, row.dataset.stepId, row.dataset.opId, before ? 'before' : 'after');
            });
        });

        this.root.querySelectorAll('.we-op-table').forEach(table => {
            table.addEventListener('dragover', (e) => {
                if (!dragging) return;
                if (e.target.closest('.we-op-row[draggable="true"]')) return;
                e.preventDefault();
                table.classList.add('we-drop-table');
            });
            table.addEventListener('dragleave', (e) => {
                if (e.target === table) table.classList.remove('we-drop-table');
            });
            table.addEventListener('drop', (e) => {
                if (!dragging) return;
                if (e.target.closest('.we-op-row[draggable="true"]')) return;
                e.preventDefault();
                table.classList.remove('we-drop-table');
                this._moveOpTo(dragging, table.dataset.stepId, null, 'append');
            });
        });
    }

    _moveOpTo(src, targetStepId, targetOpId, position) {
        if (src.stepId === targetStepId && src.opId === targetOpId) return;
        this._edit(d => {
            const srcStep = d.steps.find(s => s.id === src.stepId);
            const tgtStep = d.steps.find(s => s.id === targetStepId);
            if (!srcStep || !tgtStep) return;

            const srcIndex = srcStep.operations.findIndex(o => o.id === src.opId);
            if (srcIndex < 0) return;
            const [op] = srcStep.operations.splice(srcIndex, 1);

            if (tgtStep.operations.some(o => o.id === op.id)) {
                this._toast(`Operation "${op.id}" already exists in step "${tgtStep.id}".`, 'error');
                srcStep.operations.splice(srcIndex, 0, op);
                return;
            }

            if (position === 'append' || !targetOpId) {
                tgtStep.operations.push(op);
            } else {
                const tgtIndex = tgtStep.operations.findIndex(o => o.id === targetOpId);
                const insertAt = position === 'before' ? tgtIndex : tgtIndex + 1;
                tgtStep.operations.splice(insertAt < 0 ? tgtStep.operations.length : insertAt, 0, op);
            }

            if (srcStep.operations.length === 0 && srcStep.id !== tgtStep.id) {
                d.steps = d.steps.filter(s => s.id !== srcStep.id || s.operations.length > 0);
            }
        });
    }

    _dispatchAction(btn) {
        const action = btn.dataset.action;
        const stepId = btn.dataset.stepId;
        const opId   = btn.dataset.opId;

        switch (action) {
            case 'step-up':           return this._moveStep(stepId, -1);
            case 'step-down':         return this._moveStep(stepId, +1);
            case 'step-delete':       return this._deleteStep(stepId);
            case 'step-toggle-number':return this._toggleStepNumber(stepId);
            case 'step-badge':        return this._editStepBadge(stepId);
            case 'op-up':             return this._moveOp(stepId, opId, -1);
            case 'op-down':           return this._moveOp(stepId, opId, +1);
            case 'op-delete':         return this._deleteOp(stepId, opId);
            case 'add-op':            return this._addOp(stepId);
            case 'step-fetch-aws':    return this._fetchAwsForStep(stepId);
        }
    }

    _toggleStepNumber(stepId) {
        this._edit(d => {
            const step = d.steps.find(s => s.id === stepId);
            if (step) step.hideNumber = !step.hideNumber;
        });
    }

    _editStepBadge(stepId) {
        const step = this.draftDef.steps.find(s => s.id === stepId);
        if (!step) return;
        const next = prompt('Custom badge text (max 2 characters). Leave empty for automatic numbering.', step.badge ?? '');
        if (next == null) return;
        this._edit(d => {
            const s = d.steps.find(x => x.id === stepId);
            if (s) s.badge = next.trim().slice(0, 2);
        });
    }

    _onStepFieldChange(input) {
        const stepId = input.dataset.stepId;
        const field  = input.dataset.field;
        const value  = input.value.trim();
        this._edit(d => {
            const step = d.steps.find(s => s.id === stepId);
            if (step) step[field] = value;
        });
    }

    _onOpFieldChange(input) {
        const stepId = input.dataset.stepId;
        const opId   = input.dataset.opId;
        const field  = input.dataset.field;
        const value  = input.value;
        this._edit(d => {
            const step = d.steps.find(s => s.id === stepId);
            const op   = step?.operations.find(o => o.id === opId);
            if (!op) return;
            if (field === 'id') {
                const newId = value.trim();
                if (!newId || newId === op.id) return;
                if (step.operations.some(o => o !== op && o.id === newId)) {
                    this._toast(`Duplicate operation id "${newId}" in step "${stepId}".`, 'error');
                    return;
                }
                op.id = newId;
            } else {
                op[field] = value;
            }
        });
    }

    _onOpNestedFieldChange(input) {
        const stepId = input.dataset.stepId;
        const opId   = input.dataset.opId;
        const [parent, child] = input.dataset.field.split('.');
        const raw    = input.value.trim();
        const isNum  = input.type === 'number';

        let value;
        if (raw === '') {
            value = undefined;
        } else if (isNum) {
            const min = Number(input.min);
            const max = Number(input.max);
            const num = Number(raw);
            if (!Number.isFinite(num)) return;
            value = num;
            if (Number.isFinite(min)) value = Math.max(min, value);
            if (Number.isFinite(max)) value = Math.min(max, value);
            if (value !== num) input.value = String(value);
        } else {
            value = raw;
        }

        this._edit(d => {
            const step = d.steps.find(s => s.id === stepId);
            const op   = step?.operations.find(o => o.id === opId);
            if (!op) return;
            if (!op[parent]) op[parent] = {};
            if (value === undefined) {
                delete op[parent][child];
                if (Object.keys(op[parent]).length === 0) op[parent] = null;
            } else {
                op[parent][child] = value;
            }
        });
    }

    _moveStep(stepId, dir) {
        this._edit(d => {
            const i = d.steps.findIndex(s => s.id === stepId);
            const j = i + dir;
            if (i < 0 || j < 0 || j >= d.steps.length) return;
            [d.steps[i], d.steps[j]] = [d.steps[j], d.steps[i]];
        });
    }

    _deleteStep(stepId) {
        if (this.draftDef.steps.length <= 1) {
            this._toast('At least one step is required.', 'error');
            return;
        }
        if (!confirm(`Delete step "${stepId}" and all its operations?\n\nUse Discard to undo before saving.`)) return;
        this._edit(d => { d.steps = d.steps.filter(s => s.id !== stepId); });
    }

    _onAddStep() {
        const id = this._uniqueId('step', this.draftDef.steps.map(s => s.id));
        this._edit(d => {
            d.steps.push({
                id, label: 'New step', short: 'New step', stage: '',
                operations: [{
                    id: this._uniqueId('op', []),
                    label: 'New operation',
                    component: '',
                    instanceId: ComputeRegistry.list()[0]?.id ?? 'lambda-512',
                    staticTelemetry: { durationMs: 200, cpuPercent: 70, memoryPercent: 30 },
                }],
            });
        });
        this.expanded.add(id);
    }

    _addOp(stepId) {
        this._edit(d => {
            const step = d.steps.find(s => s.id === stepId);
            if (!step) return;
            const id = this._uniqueId('op', step.operations.map(o => o.id));
            step.operations.push({
                id, label: 'New operation',
                component: '',
                instanceId: ComputeRegistry.list()[0]?.id ?? 'lambda-512',
                staticTelemetry: { durationMs: 200, cpuPercent: 70, memoryPercent: 30 },
            });
        });
    }

    _moveOp(stepId, opId, dir) {
        this._edit(d => {
            const step = d.steps.find(s => s.id === stepId);
            if (!step) return;
            const i = step.operations.findIndex(o => o.id === opId);
            const j = i + dir;
            if (i < 0 || j < 0 || j >= step.operations.length) return;
            [step.operations[i], step.operations[j]] = [step.operations[j], step.operations[i]];
        });
    }

    _deleteOp(stepId, opId) {
        const step = this.draftDef.steps.find(s => s.id === stepId);
        if (step?.operations.length <= 1) {
            this._toast('A step must have at least one operation.', 'error');
            return;
        }
        if (!confirm(`Delete operation "${opId}"?\n\nUse Discard to undo before saving.`)) return;
        this._edit(d => {
            const step = d.steps.find(s => s.id === stepId);
            if (step) step.operations = step.operations.filter(o => o.id !== opId);
        });
    }

    _uniqueId(prefix, existing) {
        const base = `${prefix}_${Date.now().toString(36)}`;
        if (!existing.includes(base)) return base;
        let i = 1;
        while (existing.includes(`${base}_${i}`)) i++;
        return `${base}_${i}`;
    }

    // AWS on-demand fetch (uses the saved binding state to avoid surprises)
    async _fetchAwsForStep(stepId) {
        const step = this.savedDef.steps.find(s => s.id === stepId);
        if (!step) return;
        if (this._isDirty()) {
            this._toast('Save the workflow first to fetch from the latest bindings.', 'warning');
            return;
        }
        const status = this.root.querySelector(`#we_aws_status_${stepId}`);
        if (status) status.textContent = 'Fetching CloudWatch averages…';

        const serverUrl = this.getServerUrl().replace(/\/$/, '');
        const cfg = globalThis.config ?? {};
        const defaultRegion = cfg.aws?.defaultRegion ?? cfg.region?.id ?? DEFAULT_REGION.id;
        const windowSeconds = cfg.aws?.windowSeconds ?? 3600;

        const results = [];
        for (const op of step.operations) {
            const b = op.awsBinding;
            if (!b?.type || !b?.identifier) {
                results.push({ op: op.id, ok: false, reason: 'no binding' });
                continue;
            }
            try {
                const res = await fetch(`${serverUrl}/api/aws/telemetry`, {
                    method:  'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        type:          b.type,
                        identifier:    b.identifier,
                        region:        b.region ?? defaultRegion,
                        windowSeconds: b.windowSeconds ?? windowSeconds,
                    }),
                });
                if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
                const data = await res.json();
                results.push({ op: op.id, ok: true, data });
            } catch (e) {
                results.push({ op: op.id, ok: false, reason: e.message });
            }
        }

        if (status) {
            const ok = results.filter(r => r.ok).length;
            const fail = results.length - ok;
            status.innerHTML = `<strong>${ok}</strong> / ${results.length} bindings resolved`
                + (fail ? `, ${fail} failed.` : '.')
                + ` <span class="we-aws-detail-toggle" data-step="${stepId}">show ↓</span>`;
            const detail = document.createElement('div');
            detail.className = 'we-aws-detail hidden';
            detail.innerHTML = results.map(r => {
                if (!r.ok) return `<div class="we-aws-row we-aws-row-bad"><span>${this._esc(r.op)}</span><span>${this._esc(r.reason)}</span></div>`;
                const d = r.data;
                const inv = d.meta?.invocations != null ? ` · invocations=${d.meta.invocations}` : '';
                return `<div class="we-aws-row"><span>${this._esc(r.op)}</span>
                    <span>type=${d.type} · duration=${d.durationMs}ms`
                    + (d.cpuPercent    != null ? ` · cpu=${d.cpuPercent.toFixed?.(1) ?? d.cpuPercent}%` : '')
                    + (d.memoryPercent != null ? ` · mem=${d.memoryPercent.toFixed?.(1) ?? d.memoryPercent}%` : '')
                    + (d.memorySizeMB  != null ? ` · cfgMem=${d.memorySizeMB}MB`   : '')
                    + inv
                    + `</span></div>`;
            }).join('');
            status.parentElement.appendChild(detail);
            status.querySelector('.we-aws-detail-toggle')?.addEventListener('click', () => {
                detail.classList.toggle('hidden');
            });
        }
    }

    // JSON import / export
    _exportJson() {
        const blob = new Blob([JSON.stringify(this.savedDef, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${this.savedDef.id || 'workflow'}.json`;
        document.body.appendChild(a);
        a.click();
        URL.revokeObjectURL(a.href);
        a.remove();
    }

    async _importJson(file) {
        if (!file) return;
        if (this._isDirty() && !confirm('Importing replaces the workflow. Unsaved changes will be lost. Continue?')) return;
        try {
            const text = await file.text();
            const def  = JSON.parse(text);
            WorkflowStore.set(def);
            this._toast(`Imported workflow "${def.name ?? def.id}".`);
        } catch (e) {
            this._toast(`Import failed: ${e.message}`, 'error');
        }
    }

    _esc(s) {
        return String(s ?? '').replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
        })[c]);
    }
}
