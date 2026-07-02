/**
 * Compare-tab verification.
 *
 * 1. Coverage — every model id referenced by a comparison scenario resolves
 *    in the registry, and every registered model is reachable from at least
 *    one scenario (so "all methods can be performed here").
 * 2. Known example — one EC2 operation with fixed telemetry, run through the
 *    real ComparisonRunner. Totals are checked against values computed by
 *    hand from first principles (E × PUE × I + M).
 * 3. Invariants — component gating, embodied gating, and the delta arithmetic
 *    in buildComparisonReport.
 *
 * Run: node test/compare-scenarios.mjs
 */
import '../src/bootstrap.js';

import { EstimationContext }     from '../src/carbon/estimation-context.js';
import { StaticCarbonIntensity } from '../src/carbon/carbon-intensity.js';
import { StaticPUE }             from '../src/carbon/pue.js';
import { ComponentRegistry }     from '../src/components/registry.js';
import { EC2Instance }           from '../src/compute/ec2.js';
import { StaticTelemetryProvider } from '../src/telemetry/static.js';
import { ComparisonRunner }      from '../src/workflow/comparison.js';
import { COMPARISON_SCENARIOS }  from '../src/scenarios/scenarios.js';

const TOL = 1e-9;
let pass = 0, fail = 0;

function ok(label, cond, detail = '') {
    console.log(`  ${cond ? '✓' : '✗'} ${label}${detail ? `\n      ${detail}` : ''}`);
    cond ? pass++ : fail++;
}
function near(label, actual, expected) {
    const rel = expected === 0 ? Math.abs(actual) : Math.abs(actual - expected) / Math.abs(expected);
    ok(label, rel <= 1e-6, `actual=${actual.toExponential(6)}  expected=${expected.toExponential(6)}  Δ=${(rel * 100).toFixed(4)}%`);
}

/* ─── 1. Coverage ───────────────────────────────────────────────────── */
console.log('\n=== 1. Scenario model coverage ===');
{
    let allResolve = true;
    for (const sc of COMPARISON_SCENARIOS) {
        for (const [type, id] of Object.entries(sc.models)) {
            if (!ComponentRegistry.get(type, id)) {
                allResolve = false;
                console.log(`      MISSING ${sc.id}: ${type} → ${id}`);
            }
        }
    }
    ok(`all ${COMPARISON_SCENARIOS.length} scenarios reference resolvable models`, allResolve);

    // Passthrough models that read user-entered coefficients rather than a
    // fixed method. They are selected interactively, not via preset scenarios.
    const INTERACTIVE_ONLY = new Set(['embodied:embodied-static']);

    const used = new Set();
    for (const sc of COMPARISON_SCENARIOS) {
        for (const [type, id] of Object.entries(sc.models)) used.add(`${type}:${id}`);
    }
    const unreached = [];
    for (const type of ComponentRegistry.componentTypes()) {
        for (const model of ComponentRegistry.list(type)) {
            const key = `${type}:${model.id}`;
            if (!used.has(key) && !INTERACTIVE_ONLY.has(key)) unreached.push(key);
        }
    }
    ok('every fixed-method model is selected by at least one scenario',
        unreached.length === 0,
        unreached.length ? `unreached: ${unreached.join(', ')}` : 'full coverage');
}

/* ─── shared fixture: one m5.large op, 1 h, 50% CPU, 0.1 GB network ──── */
const PUE = 1.2, GRID = 400;            // gCO2/kWh
const instance = new EC2Instance({ instanceType: 'm5.large' });   // 2 vCPU, 8 GB, no instance storage
const op = {
    id: 'op1', label: 'Op', component: 'compute',
    telemetryKey: 'k1', instanceId: instance.id, telemetryOverrides: {},
    staticTelemetry: { durationMs: 3_600_000, cpuPercent: 50, networkBytes: 1e8 },
    getInstance: () => instance,
    getMultiplier: () => 1,
};
const workflow = { id: 'wf', name: 'WF', steps: [{ id: 's1', label: 'Step', short: 'S', stage: '', operations: [op] }] };

async function compare(ids) {
    const baseContext = new EstimationContext({
        region: 'test',
        carbonIntensity: new StaticCarbonIntensity({ gramsPerKwh: GRID }),
        pue: new StaticPUE({ value: PUE }),
    });
    const runner = new ComparisonRunner({
        workflow, baseContext,
        telemetry: new StaticTelemetryProvider(),
        scenarioIds: ids,
    });
    const report = await runner.run();
    return { report, by: Object.fromEntries(report.scenarios.map(s => [s.id, s])) };
}

/* hand-computed component energies (kWh), verified against the models */
const E_CPU = 0.00424, E_MEM = 0.003136, E_NET = 0.081;

/* ─── 2. Known example ──────────────────────────────────────────────── */
console.log('\n=== 2. Known example (m5.large, 1 h, 50% CPU) ===');
{
    const { by } = await compare(['cpu-only', 'baseline-ccf', 'awwad-full', 'network-negligible']);

    // cpu-only: CPU energy only, no embodied
    near('cpu-only total kg', by['cpu-only'].totalKg, E_CPU * PUE * GRID / 1000);
    near('cpu-only energy kWh', by['cpu-only'].energyKwh, E_CPU * PUE);
    ok('cpu-only embodied is zero', by['cpu-only'].embodiedKg === 0);

    // baseline-ccf: CPU + memory + network, no embodied
    const baseRaw = E_CPU + E_MEM + E_NET;
    near('baseline-ccf total kg', by['baseline-ccf'].totalKg, baseRaw * PUE * GRID / 1000);
    ok('baseline-ccf embodied is zero', by['baseline-ccf'].embodiedKg === 0);

    // awwad-full: same operational (m5.large has no instance storage) + SCI embodied
    near('awwad-full operational == baseline operational',
        by['awwad-full'].operationalKg, by['baseline-ccf'].operationalKg);
    // embodied: 1000 kg ×1000 × (1h / 35040h) × shareOfServer, share = ((2/64)+(8/384))/2
    const share = ((2 / 64) + (8 / 384)) / 2;
    near('awwad-full embodied kg', by['awwad-full'].embodiedKg,
        (1000 * 1000 * (1 / 35040) * share) / 1000);

    // network-negligible: network zeroed, embodied present
    near('network-negligible operational kg',
        by['network-negligible'].operationalKg, (E_CPU + E_MEM) * PUE * GRID / 1000);
    ok('network-negligible operational < awwad-full operational',
        by['network-negligible'].operationalKg < by['awwad-full'].operationalKg);

    // component-gating ordering
    ok('cpu-only total < baseline-ccf total',
        by['cpu-only'].totalKg < by['baseline-ccf'].totalKg);
}

/* ─── 3. Report arithmetic ──────────────────────────────────────────── */
console.log('\n=== 3. buildComparisonReport arithmetic ===');
{
    const { report, by } = await compare(['baseline-ccf', 'cpu-only', 'sci-complete']);
    const baseKg = by['baseline-ccf'].totalKg;
    ok('baseline is scenario[0]', report.baselineId === 'baseline-ccf');

    for (const s of report.scenarios) {
        near(`delta kg vs baseline (${s.id})`, s.deltaVsBaselineKg, s.totalKg - baseKg);
        const expectPct = baseKg === 0 ? 0 : ((s.totalKg - baseKg) / baseKg) * 100;
        near(`delta pct vs baseline (${s.id})`, s.deltaVsBaselinePct, expectPct);
        near(`operational + embodied == total (${s.id})`,
            s.operationalKg + s.embodiedKg, s.totalKg);
    }

    // stepRows sum to the per-scenario totals (single-step workflow here)
    for (const s of report.scenarios) {
        const stepSum = report.stepRows.reduce((acc, row) => {
            const cell = row.perScenario.find(p => p.scenarioId === s.id);
            return acc + (cell?.co2Kg ?? 0);
        }, 0);
        near(`step rows sum to total (${s.id})`, stepSum, s.totalKg);
    }
}

console.log(`\n=== Summary: ${pass} passed, ${fail} failed ===`);
process.exit(fail ? 1 : 0);
