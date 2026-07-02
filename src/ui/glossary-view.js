/** Searchable glossary of terminology used across the workbench. */

const ENTRIES = [
    { term: 'CO₂e', group: 'Emissions',
      defn: 'Carbon dioxide equivalent. The 100-year global-warming impact of a greenhouse gas expressed as an equivalent mass of CO₂.' },

    { term: 'kWh', group: 'Emissions',
      defn: 'Kilowatt-hour. Energy consumed by a 1000 W load running for one hour. Multiplied by grid intensity to obtain CO₂e.' },

    { term: 'Grid carbon intensity', group: 'Emissions',
      defn: 'Grams of CO₂e per kWh delivered by the local grid. Reference values: Sweden ≈ 15, Netherlands ≈ 350, Poland ≈ 650.' },

    { term: 'PUE (Power Usage Effectiveness)', group: 'Emissions',
      defn: 'Ratio of total data-center energy to IT equipment energy. Hyperscale facilities operate around 1.1–1.2. Applied as a multiplier on operational energy.' },

    { term: 'Operational carbon', group: 'Emissions',
      defn: 'CO₂e from the electricity consumed while a workload runs. Function of energy use, PUE and grid intensity.' },

    { term: 'Embodied carbon', group: 'Emissions',
      defn: 'CO₂e from hardware manufacturing and infrastructure, separate from active electricity use. The formula for calculating embodied carbon is M = TE × (TR/EL) × RS, where TE is the total embodied carbon of a reference server in kgCO₂e, TR is the duration the resource was used in hours, EL is the expected lifetime of the server in hours, and RS is the share of the server consumed in vCPU and memory.' },

    { term: 'SCI (Software Carbon Intensity)', group: 'Models',
      defn: 'Green Software Foundation specification. SCI = ((E × I) + M) / R, where E is energy, I is grid intensity, M is embodied carbon and R is the functional unit.' },

    { term: 'CCF (Cloud Carbon Footprint)', group: 'Models',
      defn: 'Open-source tool by ThoughtWorks that defines a linear SPECpower CPU model, a 50% utilization fallback and AWS / Azure / GCP coefficient tables.' },

    { term: 'Teads / Boavizta curve', group: 'Models',
      defn: 'A four-point power curve. At 0, 10, 50 and 100 percent utilization it returns 0, 0.38, 0.65 and 1.0 of the gap between idle power and full power. The curve is non-linear, which matches how real servers behave under increasing load.' },

    { term: 'SWD 2023 (Sustainable Web Design)', group: 'Models',
      defn: 'A network energy figure of 0.81 kWh per gigabyte that covers the whole path between server and user, including the share of the network hardware itself.' },

    { term: 'Nedevschi (negligible network)', group: 'Models',
      defn: 'A 2008 study finding that the extra energy needed to move one more byte inside a data center is so small it can be ignored. Most network power stays the same regardless of traffic, so the workbench treats data-center transfer as roughly free.' },

    { term: 'vCPU (virtual CPU)', group: 'Compute',
      defn: 'Virtual core unit. AWS Lambda allocates one vCPU per 1769 MB of memory. EC2 vCPU counts come from the instance catalogue.' },

    { term: 'TDP (Thermal Design Power)', group: 'Compute',
      defn: 'Maximum steady-state power dissipation a chip is designed for, in watts. Proxy for peak CPU or GPU draw.' },

    { term: 'SPECpower_ssj2008', group: 'Compute',
      defn: 'Public benchmark of server power at various utilization levels. Source of the 0.74 W idle and 3.5 W max per-vCPU coefficients used on AWS.' },

    { term: 'Static telemetry', group: 'Telemetry',
      defn: 'Telemetry provider that reads per-operation values entered in the Workflow Editor. Used for what-if analysis and reproducible comparisons.' },

    { term: 'AWS Direct telemetry', group: 'Telemetry',
      defn: 'Telemetry provider that calls CloudWatch and Lambda APIs through the local proxy. Lambda bindings pull AWS/Lambda Duration. EC2 bindings pull AWS/EC2 CPUUtilization, plus CWAgent memory when available. Implements the CCF workload-window methodology.' },

    { term: 'Workload-window (CCF EC2)', group: 'Telemetry',
      defn: 'CCF attribution method for EC2. The window over which the workload runs is the operation\'s effective duration. Mean CPUUtilization gives the active-CPU contribution.' },

    { term: 'AWS CCFT (Customer Carbon Footprint Tool)', group: 'External',
      defn: 'AWS monthly carbon report. CSV or Parquet export via Billing → Data Exports → Carbon Emissions. Updated once a month and runs about three months behind.' },

    { term: 'Electricity Maps', group: 'External',
      defn: 'Third-party API for real-time grid carbon intensity per zone. Replaces the static gCO₂/kWh default when configured.' },

    { term: 'Multiplier (run-count)', group: 'Workflow',
      defn: 'Number of times an operation repeats per workflow run.' },

    { term: 'Scenario', group: 'Workflow',
      defn: 'A named bundle of component-model selections. Selected on the Compare tab to evaluate multiple methodologies against identical telemetry.' },

    // ── How the footprint is counted ──────────────────────────────
    { term: 'Active compute view', group: 'How it is counted',
      defn: 'What the Live Run shows. It adds up only the energy and hardware share of the operations that actually ran during one workflow, for the time they ran. It answers "what did this single run cost". Embodied hardware is usually a small slice here.' },

    { term: 'Workload-window view', group: 'How it is counted',
      defn: 'A second way to count the footprint. It takes the whole cluster that runs all day, including the time it sits idle, plus all the hardware it reserves, and spreads that over a year of transactions. It answers "what share of keeping the platform running belongs to one transaction". For an always-on platform this number is much larger than the active view, and the hardware (embodied) share becomes the biggest part.' },

    { term: 'Always-on (provisioned) compute', group: 'How it is counted',
      defn: 'Servers that run all the time whether or not your request is using them, such as ECS tasks or EC2 instances. Their energy is spent even while idle.' },

    { term: 'Serverless (volatile) compute', group: 'How it is counted',
      defn: 'Compute that only exists while a request runs, such as AWS Lambda. There is no idle cost because nothing runs between requests.' },

    // ── Cloud building blocks ─────────────────────────────────────
    { term: 'EC2', group: 'Compute',
      defn: 'Amazon\'s virtual server service. An instance is provisioned at a configured size and runs continuously until stopped.' },

    { term: 'ECS', group: 'Compute',
      defn: 'Amazon\'s container service. Application containers run on a cluster of servers. In this study the cluster is always on.' },

    { term: 'AWS Lambda', group: 'Compute',
      defn: 'Amazon\'s serverless functions. A function starts on demand, runs for the duration of the request, then stops. Billing is per millisecond of run time.' },

    { term: 'Fargate', group: 'Compute',
      defn: 'Container runtime managed by AWS. Capacity is configured in vCPU and memory, and the underlying servers are provided by AWS.' },

    { term: 'ARM / Graviton', group: 'Compute',
      defn: 'Amazon\'s own processor family. It uses roughly half the power per core of a comparable x86 chip at equivalent workload.' },

    // ── Dashboard features ────────────────────────────────────────
    { term: 'Power mix', group: 'Dashboard',
      defn: 'The split of how a region\'s electricity was made at a moment in time: solar, wind, hydro, nuclear, fossil fuels and other. Shown as a small coloured bar when you click a country on the Carbon Map. Cleaner mixes mean lower carbon per kWh.' },

    { term: 'Carbon Map', group: 'Dashboard',
      defn: 'A world map coloured by how clean each region\'s electricity is right now. Greener is cleaner. Click a country for its exact value and power mix. Use the time slider to look back over the last day.' },

    { term: 'Experiment (region and time)', group: 'Dashboard',
      defn: 'Runs the workflow once, then recomputes its footprint for every region and time of day you choose, using live grid data. Lets you see where and when the same work would have produced the least carbon.' },

    { term: 'Emissions breakdown', group: 'Dashboard',
      defn: 'The bar shown after a run that splits the total into hardware (embodied) and the electricity used while servers sit idle, while they actively run the work, and by serverless functions. It shows what kind of compute drove the footprint.' },

    { term: 'Functional unit', group: 'Emissions',
      defn: 'The single thing a footprint is measured per, such as one completed transaction or request. Every number in the workbench is expressed per functional unit.' },

    { term: 'Reference server', group: 'Compute',
      defn: 'A typical data-center server used as a stand-in for the real hardware, with an assumed total manufacturing carbon, lifetime and core count. Each operation is charged the slice of that server it uses for as long as it runs.' },
];

export class GlossaryView {
    constructor() {
        this.root = document.getElementById('glossaryRoot');
        this.filter = '';
        this.render();
    }

    render() {
        if (!this.root) return;

        const groups = {};
        for (const e of ENTRIES) (groups[e.group] ??= []).push(e);

        const filter = norm(this.filter);
        const sections = Object.entries(groups).map(([group, list]) => {
            const groupHit = filter && norm(group).includes(filter);
            const visible = list.filter(e =>
                !filter
                || groupHit
                || norm(e.term).includes(filter)
                || norm(e.defn).includes(filter)
            );
            if (!visible.length) return '';
            return `
                <section class="glossary-section">
                    <h4>${group}</h4>
                    <dl>${visible.map(e => `
                        <div class="glossary-entry">
                            <dt>${e.term}</dt>
                            <dd>${e.defn}</dd>
                        </div>
                    `).join('')}</dl>
                </section>
            `;
        }).join('');

        this.root.innerHTML = `
            <div class="glossary-search">
                <input type="search" id="glossaryFilter" value="${this.filter}"
                       placeholder="Filter glossary…" class="settings-input">
            </div>
            ${sections || '<p class="glossary-empty">No matches.</p>'}
        `;

        this.root.querySelector('#glossaryFilter')?.addEventListener('input', (e) => {
            this.filter = e.target.value;
            this.render();
            const inp = this.root.querySelector('#glossaryFilter');
            if (inp) { inp.focus(); inp.setSelectionRange(this.filter.length, this.filter.length); }
        });
    }
}

/** Normalises a string for diacritic-insensitive, case-insensitive substring matching. */
function norm(s) {
    return (s ?? '')
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}
