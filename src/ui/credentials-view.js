import { RuntimeConfig, OVERRIDABLE_PATHS } from '../config/runtime-config.js';
import { AWS_REGIONS, DEFAULT_REGION, findRegionById } from '../data/regions.js';
import { listProfileIds, DEFAULT_PROFILE_ID } from '../../profiles/registry.js';

/**
 * Credentials tab: edits AWS settings, branding, demo backend creds, region
 * and grid-intensity source through RuntimeConfig, persists to localStorage,
 * re-publishes the merged result on `globalThis.config`. Each row shows
 * placeholder=default, value=override, ↺=clear.
 */

const SECTIONS = [
    {
        title: 'Profile',
        hint:  'Selects which profile supplies the branding and workflow presets. A page reload is required for the change to fully take effect.',
        fields: [
            { path: 'profile', label: 'Profile', type: 'profile-select' },
        ],
    },
    {
        title: 'Branding overrides',
        hint:  'Applied on top of the active profile\'s branding.',
        fields: [
            { path: 'branding.appName',  label: 'App name',     type: 'text', placeholder: 'Aether Workbench' },
            { path: 'branding.subtitle', label: 'Subtitle',     type: 'text', placeholder: 'MULTI-MODEL CARBON ATTRIBUTION FOR CLOUD-HOSTED WORKFLOWS' },
            { path: 'branding.runButton', label: 'Run button',  type: 'text', placeholder: 'RUN WORKFLOW' },
            { path: 'branding.docTitle', label: 'Tab title',    type: 'text', placeholder: 'Aether Workbench' },
        ],
    },
    {
        title: 'AWS Direct',
        hint:  'Used by the AWS-Direct telemetry provider. Leave credentials blank to use the server-side default credential chain.',
        fields: [
            { path: 'aws.defaultRegion',   label: 'Default region',    type: 'text',     placeholder: 'eu-west-1' },
            { path: 'aws.windowSeconds',   label: 'Window (seconds)',  type: 'text',     placeholder: '3600' },
            { path: 'aws.accessKeyId',     label: 'Access key id',     type: 'password', placeholder: 'optional override' },
            { path: 'aws.secretAccessKey', label: 'Secret access key', type: 'password', placeholder: 'optional override' },
            { path: 'aws.sessionToken',    label: 'Session token',     type: 'password', placeholder: 'optional, for temporary creds' },
        ],
    },
    {
        title: 'PoC Lambda (demo backend)',
        hint:  'Only needed when the PoC-Lambda telemetry provider is selected. Values here override the active profile default for this browser.',
        fields: [
            { path: 'apiGatewayUrl',         label: 'API Gateway URL', type: 'text',     placeholder: 'https://<id>.execute-api.<region>.amazonaws.com' },
            { path: 'apiKey',                label: 'API Key',         type: 'password', placeholder: 'x-api-key header value' },
            { path: 'pocLambda.stage',       label: 'Stage path',      type: 'text',     placeholder: '/dev' },
            { path: 'pocLambda.action',      label: 'Request action',  type: 'text',     placeholder: 'co2_calculation' },
        ],
    },
    {
        title: 'Backend Proxy',
        hint:  'Required for the AWS-Direct provider.',
        fields: [
            { path: 'serverUrl', label: 'Server URL', type: 'text', placeholder: 'http://localhost:3001' },
        ],
    },
    {
        title: 'Region',
        hint:  'Reference region for the header label and report metadata. Independent of the AWS Direct telemetry region, which is set per step in the workflow editor.',
        fields: [
            { path: 'region', label: 'Region', type: 'region-select' },
        ],
    },
    {
        title: 'Electricity Maps (optional)',
        hint:  'API key from app.electricitymaps.com. Powers the live map colours and the 24h timeline.',
        fields: [
            { path: 'electricityMaps.apiKey', label: 'API Key',         type: 'password', placeholder: 'em_xxx' },
            { path: 'electricityMaps.zone',   label: 'Reference zone',  type: 'text',     placeholder: 'NL' },
        ],
    },
];

export class CredentialsView {
    constructor({ onChange } = {}) {
        this.root     = document.getElementById('credentialsRoot');
        this.onChange = onChange ?? (() => {});
        this._revealed = new Set();  // paths with "show" toggled
        this.render();
    }

    render() {
        if (!this.root) return;

        const sections = SECTIONS.map(s => this._renderSection(s)).join('');
        const overrideCount = Object.keys(RuntimeConfig.getOverrides())
            .filter(p => OVERRIDABLE_PATHS.includes(p)).length;

        this.root.innerHTML = `
            <div class="creds-toolbar">
                <div class="creds-summary">
                    ${overrideCount === 0
                        ? 'Values are inherited from the active profile. Set a field to override it.'
                        : `<strong>${overrideCount}</strong> override${overrideCount > 1 ? 's' : ''} active. Blank fields are inherited from the active profile.`}
                </div>
                <button id="credsResetAll" class="btn-ghost" ${overrideCount === 0 ? 'disabled' : ''}>Reset all overrides</button>
            </div>
            <div class="creds-warning">
                Values entered here are stored in <code>localStorage</code> on this device. Take care on shared machines.
            </div>
            ${sections}
        `;

        this._bind();
    }

    _renderSection(section) {
        const rows = section.fields.map(f => this._renderRow(f)).join('');
        return `
            <div class="creds-section">
                <div class="creds-section-head">
                    <h4 class="creds-section-title">${section.title}</h4>
                    <div class="creds-section-hint">${section.hint}</div>
                </div>
                <div class="creds-rows">${rows}</div>
            </div>
        `;
    }

    _renderRow(field) {
        if (field.type === 'region-select')  return this._renderRegionRow(field);
        if (field.type === 'profile-select') return this._renderProfileRow(field);

        const effective = RuntimeConfig.getEffective(field.path);
        const defaultV  = RuntimeConfig.getDefault(field.path);
        const isOver    = RuntimeConfig.isOverridden(field.path);
        const overrideV = isOver ? effective : '';

        const isSecret  = field.type === 'password';
        const revealed  = this._revealed.has(field.path);
        const inputType = isSecret && !revealed ? 'password' : 'text';

        const defaultHint = this._formatDefault(defaultV, isSecret);

        return `
            <div class="creds-row ${isOver ? 'is-override' : ''}" data-path="${field.path}">
                <label class="creds-label" for="creds__${this._slug(field.path)}">
                    ${field.label}
                    ${isOver ? '<span class="creds-badge">override</span>' : ''}
                </label>
                <div class="creds-controls">
                    <input
                        id="creds__${this._slug(field.path)}"
                        class="creds-input"
                        type="${inputType}"
                        data-path="${field.path}"
                        data-secret="${isSecret ? '1' : '0'}"
                        value="${this._escapeAttr(overrideV ?? '')}"
                        placeholder="${this._escapeAttr(field.placeholder ?? '')}"
                        autocomplete="off"
                        spellcheck="false">
                    ${isSecret ? `<button type="button" class="creds-reveal" data-path="${field.path}" title="${revealed ? 'Hide' : 'Show'}">${revealed ? '🙈' : '👁'}</button>` : ''}
                    <button type="button" class="creds-reset" data-path="${field.path}" ${isOver ? '' : 'disabled'} title="Reset to default">↺</button>
                </div>
                <div class="creds-default">default: ${defaultHint}</div>
            </div>
        `;
    }

    _renderProfileRow(_field) {
        const effective = RuntimeConfig.getEffective('profile') ?? DEFAULT_PROFILE_ID;
        const isOver    = RuntimeConfig.isOverridden('profile');
        const ids       = listProfileIds();

        const options = ids.map(id =>
            `<option value="${this._escapeAttr(id)}" ${id === effective ? 'selected' : ''}>${this._escapeHtml(id)}</option>`
        ).join('');

        return `
            <div class="creds-row ${isOver ? 'is-override' : ''}" data-path="profile">
                <label class="creds-label" for="creds__profile">
                    Profile
                    ${isOver ? '<span class="creds-badge">override</span>' : ''}
                </label>
                <div class="creds-controls">
                    <select id="creds__profile" class="creds-input creds-profile-select" data-path="profile">
                        ${options}
                    </select>
                    <button type="button" class="creds-reset" data-path="profile" ${isOver ? '' : 'disabled'} title="Reset to default">↺</button>
                </div>
                <div class="creds-default">default: <code>${this._escapeHtml(DEFAULT_PROFILE_ID)}</code></div>
            </div>
        `;
    }

    _renderRegionRow(_field) {
        const effectiveId    = RuntimeConfig.getEffective('region.id');
        const effectiveLabel = RuntimeConfig.getEffective('region.location');
        const rawDefaultId    = RuntimeConfig.getDefault('region.id');
        const rawDefaultLabel = RuntimeConfig.getDefault('region.location');
        const defaultId       = rawDefaultId    ?? DEFAULT_REGION.id;
        const defaultLabel    = rawDefaultLabel ?? DEFAULT_REGION.location;
        const isOver          = RuntimeConfig.isOverridden('region.id')
                             || RuntimeConfig.isOverridden('region.location');

        const currentRegion = findRegionById(effectiveId);
        const defaultText   = `<code>${this._escapeHtml(defaultId)}</code> · ${this._escapeHtml(defaultLabel)}`;

        const options = AWS_REGIONS.map(r => {
            const selected = r.id === effectiveId ? 'selected' : '';
            const suffix   = r.note ? ` — ${r.note}` : '';
            return `<option value="${r.id}" ${selected}>${r.id} · ${this._escapeHtml(r.location)}${this._escapeHtml(suffix)}</option>`;
        }).join('');

        const orphanOption = (effectiveId && !currentRegion)
            ? `<option value="${this._escapeAttr(effectiveId)}" selected>${this._escapeHtml(effectiveId)} · ${this._escapeHtml(effectiveLabel ?? 'unknown')} (custom)</option>`
            : '';

        return `
            <div class="creds-row ${isOver ? 'is-override' : ''}" data-path="region">
                <label class="creds-label" for="creds__region">
                    Region
                    ${isOver ? '<span class="creds-badge">override</span>' : ''}
                </label>
                <div class="creds-controls">
                    <select id="creds__region" class="creds-input creds-region-select" data-path="region">
                        ${orphanOption}
                        ${options}
                    </select>
                    <button type="button" class="creds-reset" data-path="region" ${isOver ? '' : 'disabled'} title="Reset to default">↺</button>
                </div>
                <div class="creds-default">default: ${defaultText}</div>
            </div>
        `;
    }

    _formatDefault(value, isSecret) {
        if (value == null || value === '') return '<em class="muted">not set</em>';
        if (isSecret) {
            const s = String(value);
            if (s.startsWith('YOUR_')) return `<em class="muted">${this._escapeHtml(s)}</em>`;
            const tail = s.length > 6 ? s.slice(-4) : '';
            return `<code>••••${tail ? '…' + this._escapeHtml(tail) : ''}</code>`;
        }
        return `<code>${this._escapeHtml(String(value))}</code>`;
    }

    _bind() {
        this.root.querySelectorAll('input.creds-input').forEach(input => {
            input.addEventListener('change', (e) => {
                const path = e.target.dataset.path;
                const raw  = e.target.value.trim();
                RuntimeConfig.setOverride(path, raw === '' ? null : raw);
                this._emit();
                this.render();
            });
        });

        this.root.querySelectorAll('select.creds-region-select').forEach(sel => {
            sel.addEventListener('change', (e) => {
                const id = e.target.value;
                const region = findRegionById(id);
                if (!region) return;
                RuntimeConfig.setOverride('region.id', id);
                RuntimeConfig.setOverride('region.location', region.location);
                this._emit();
                this.render();
            });
        });

        this.root.querySelectorAll('select.creds-profile-select').forEach(sel => {
            sel.addEventListener('change', (e) => {
                RuntimeConfig.setOverride('profile', e.target.value);
                this._emit();
                this.render();
            });
        });

        this.root.querySelectorAll('.creds-reset').forEach(btn => {
            btn.addEventListener('click', () => {
                const path = btn.dataset.path;
                if (path === 'region') {
                    RuntimeConfig.clearOverride('region.id');
                    RuntimeConfig.clearOverride('region.location');
                } else {
                    RuntimeConfig.clearOverride(path);
                }
                this._emit();
                this.render();
            });
        });

        this.root.querySelectorAll('.creds-reveal').forEach(btn => {
            btn.addEventListener('click', () => {
                const p = btn.dataset.path;
                if (this._revealed.has(p)) this._revealed.delete(p);
                else this._revealed.add(p);
                this.render();
            });
        });

        const resetAll = this.root.querySelector('#credsResetAll');
        resetAll?.addEventListener('click', () => {
            if (!confirm('Clear every override and revert to the profile defaults?')) return;
            RuntimeConfig.clearAll();
            this._revealed.clear();
            this._emit();
            this.render();
        });
    }

    _emit() { this.onChange(RuntimeConfig.getOverrides()); }

    _slug(path) { return path.replace(/[^a-z0-9]+/gi, '_'); }

    _escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
        })[c]);
    }
    _escapeAttr(s) { return this._escapeHtml(s); }
}
