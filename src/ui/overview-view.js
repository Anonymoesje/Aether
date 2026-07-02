// Overview tab. Static onboarding content explaining what the workbench
// is for, why per-transaction carbon visibility matters, and what each
// tab provides. The scope and results cards come from the active profile
// so each organization can show its own study without touching this file.
import { getProfile } from '../../profiles/registry.js';

const MIX_SWATCHES = { embodied: 'ov-mix-embodied', idle: 'ov-mix-idle', active: 'ov-mix-active', external: 'ov-mix-front' };

export class OverviewView {
    constructor() {
        this.root = document.getElementById('overviewRoot');
        this.profile = getProfile(globalThis.config?.profile);
        this.render();
    }

    _scopeCard() {
        const items = this.profile?.OVERVIEW_SCOPE;
        if (!items?.length) return '';
        const rows = items.map(i => `<li class="${i.status}">${i.text}</li>`).join('');
        return `
            <section class="ov-card">
                <div class="ov-card-tag">Scope</div>
                <h3>What is measured</h3>
                <ul class="ov-scope">${rows}</ul>
            </section>
        `;
    }

    _resultsCard() {
        const r = this.profile?.OVERVIEW_RESULTS;
        if (!r) return '';
        const mix = (r.mix ?? []).map(m => `
            <div class="ov-mix-row">
                <span class="ov-mix-swatch ${MIX_SWATCHES[m.kind] ?? 'ov-mix-active'}"></span>
                <span class="ov-mix-label">${m.label}</span>
                <span class="ov-mix-pct">${m.pct}</span>
                <span class="ov-mix-note">${m.note ?? ''}</span>
            </div>
        `).join('');
        return `
            <section class="ov-card ov-card-wide">
                <div class="ov-card-tag">Research results</div>
                <h3>${r.title}</h3>
                <p class="ov-headline-sub">${r.intro}</p>
                <div class="ov-mix">${mix}</div>
                ${r.foot ? `<p class="ov-headline-foot">${r.foot}</p>` : ''}
                ${r.external ? `<p class="ov-headline-external"><strong>External dependencies.</strong> ${r.external}</p>` : ''}
            </section>
        `;
    }

    render() {
        if (!this.root) return;
        this.root.innerHTML = `
            <div class="ov-hero">
                <div class="ov-eyebrow">Aether Workbench</div>
                <h2 class="ov-title">Per-transaction carbon attribution for cloud workflows.</h2>
                <p class="ov-subtitle">
                    Cloud abstracts the underlying hardware, which makes
                    per-transaction emissions difficult to measure directly.
                    The workbench attributes a carbon footprint to every
                    workflow operation and aggregates the result into one
                    figure per business transaction.
                </p>
            </div>

            <div class="ov-grid">
                <section class="ov-card">
                    <div class="ov-card-tag">Context</div>
                    <h3>Why per-transaction visibility</h3>
                    <ul>
                        <li>Compute is shifting from on-premise to cloud. Utilization improves, but the hardware is abstracted, which gives less transparency over the resources actually being used.</li>
                        <li>The AWS Sustainability Console reports monthly aggregates per account. It does not report per request, per workflow, or per business transaction.</li>
                        <li>Due to upcoming laws such as the Corporate Sustainability Reporting Directive (CSRD) and increased attention in RFPs, there is a need for per-transaction carbon figures.</li>
                    </ul>
                </section>

                <section class="ov-card">
                    <div class="ov-card-tag">Approach</div>
                    <h3>Attribute, then allocate</h3>
                    <ul>
                        <li>By decomposing the business flow on the functional and technical level, the workflows were grouped into operations and paired to their computation resources.</li>
                        <li>These resources were bound to the actual AWS specifications: vCPU, memory, architecture and region.</li>
                        <li>The carbon attribution framework was applied to these resources per operation.</li>
                        <li>The cluster cost can be estimated using the Cloud Carbon Footprint formula and validated using telemetry data.</li>
                    </ul>
                </section>

                <section class="ov-card ov-card-formula">
                    <div class="ov-card-tag">Method</div>
                    <h3>Carbon Attribution Framework</h3>
                    <p class="ov-formula-intro">
                        The framework composes per-component proxy models, each selected from the literature for its applicability under public-cloud abstraction, into a single carbon score expressed through the Software Carbon Intensity specification. The framework groups the components of a cloud application into four types, each with its own operational and embodied model.
                    </p>
                    <div class="ov-formula">
                        SCI<sub>total</sub> = (1 / <span class="ov-f-r">R</span>) · Σ (<span class="ov-f-e">O<sub>c</sub></span> + <span class="ov-f-m">M<sub>c</sub></span>)
                    </div>
                    <dl class="ov-formula-key">
                        <div><dt class="ov-f-e">O<sub>c</sub></dt><dd>operational carbon of component c, energy times grid intensity times PUE</dd></div>
                        <div><dt class="ov-f-m">M<sub>c</sub></dt><dd>embodied carbon of component c, manufacturing share over its in-use period</dd></div>
                        <div><dt class="ov-f-r">R</dt><dd>functional unit, one completed transaction</dd></div>
                    </dl>
                    <ul class="ov-component-types">
                        <li><strong>C1</strong> Always-on provisioned compute</li>
                        <li><strong>C2</strong> Serverless functions</li>
                        <li><strong>C3</strong> Shared multi-tenant infrastructure</li>
                        <li><strong>C4</strong> External upstream services</li>
                    </ul>
                </section>

                ${this._scopeCard()}

                <section class="ov-card ov-card-wide">
                    <div class="ov-card-tag">Navigation</div>
                    <h3>What each tab provides</h3>
                    <div class="ov-tabs-grid">
                        <div class="ov-tab-card" data-go="run">
                            <div class="ov-tab-name">LIVE RUN</div>
                            <p>Execute the active workflow against telemetry. Returns per-step carbon, per-step energy and the four-category emissions breakdown.</p>
                        </div>
                        <div class="ov-tab-card" data-go="workflow">
                            <div class="ov-tab-name">WORKFLOW EDITOR</div>
                            <p>Add, remove or rebind operations. Each step is tied to an AWS instance and a telemetry source.</p>
                        </div>
                        <div class="ov-tab-card" data-go="constants">
                            <div class="ov-tab-name">COEFFICIENTS</div>
                            <p>The underlying coefficients used by the framework: PUE, grid intensity, power per vCPU and embodied carbon per server.</p>
                        </div>
                        <div class="ov-tab-card" data-go="compare">
                            <div class="ov-tab-name">COMPARE</div>
                            <p>Compare the implications of changing the underlying carbon attribution formulas.</p>
                        </div>
                        <div class="ov-tab-card" data-go="map">
                            <div class="ov-tab-name">CARBON MAP</div>
                            <p>Live grid intensity details per zone and AWS region. The timeline can be navigated through the past 24 hours.</p>
                        </div>
                        <div class="ov-tab-card" data-go="experiment">
                            <div class="ov-tab-name">EXPERIMENT</div>
                            <p>Experiment runner on the architectural and geographical level. Compares regions and computation resources for the same workflow.</p>
                        </div>
                        <div class="ov-tab-card" data-go="glossary">
                            <div class="ov-tab-name">GLOSSARY</div>
                            <p>Plain-language definitions for the terms used in the workbench.</p>
                        </div>
                    </div>
                </section>

                ${this._resultsCard()}
            </div>
        `;

        // Tab cards are clickable shortcuts to the matching tab.
        this.root.querySelectorAll('.ov-tab-card[data-go]').forEach((el) => {
            el.addEventListener('click', () => {
                const target = el.dataset.go;
                const btn = document.querySelector(`.tab[data-tab="${target}"]`);
                btn?.click();
            });
        });
    }
}
