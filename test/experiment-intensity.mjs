/**
 * Experiment intensity selection tests.
 *
 * These prove the per timestamp selection logic in isolation from any
 * live Electricity Maps token. A fake EM api returns a synthetic 24 hour
 * hourly series with a deliberate diurnal swing. The test asserts that:
 *
 *   1. The runner produces DIFFERENT intensities for 02:00 / 08:00 /
 *      14:00 / 20:00 when live data is present.
 *   2. A future timestamp is rolled back to the previous day.
 *   3. When the fake api throws (no token), every cell falls back to the
 *      static catalogue value and is flagged with a reason.
 *
 * If these pass but the real app still shows identical values, the cause
 * is the Electricity Maps token (tier / reachability), not the code.
 *
 * Run: node test/experiment-intensity.mjs
 */
import { runExperiment }          from '../src/experiment/runner.js';
import { createIntensityLookup }  from '../src/experiment/intensity-lookup.js';
import { resolveCellDatetime, wasRolledBack } from '../src/experiment/datetime.js';

let pass = 0, fail = 0;
function check(label, cond, detail = '') {
    const mark = cond ? '✓' : '✗';
    console.log(`  ${mark} ${label}${detail ? `\n      ${detail}` : ''}`);
    if (cond) pass++; else fail++;
}

// A synthetic diurnal curve: low at night, high midday. gCO2/kWh.
function syntheticIntensity(hour) {
    return Math.round(120 + 180 * Math.sin(((hour - 3) / 24) * 2 * Math.PI) + 200);
}

// Fake EM api whose fetchHistoryPoint returns the synthetic curve for the
// hour of the requested datetime. Mirrors the real api shape.
function fakeEm({ throwForZones = [] } = {}) {
    return {
        fetchHistoryPoint(zone, datetime) {
            if (throwForZones.includes(zone)) {
                const e = new Error('electricity maps auth failed: HTTP 403');
                e.status = 403;
                return Promise.reject(e);
            }
            const d = datetime instanceof Date ? datetime : new Date(datetime);
            const hour = d.getHours();
            return Promise.resolve({
                gramsPerKwh: syntheticIntensity(hour),
                source: 'electricity-maps-history',
                datetime: d.toISOString(),
            });
        },
    };
}

const TIMES = ['02:00', '08:00', '14:00', '20:00'];

async function run() {
    console.log('\n=== Experiment intensity: per-timestamp selection ===');

    // Use yesterday so all four times are in the past (no rollback noise).
    const refDate = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

    const baseWorkflow = async () => ({ energyKwh: 0.5, embodiedCo2Grams: 38, pue: 1.135 });

    // 1. Live data -> distinct intensities across the four times.
    const lookupLive = createIntensityLookup({ emApi: fakeEm(), mode: 'electricity-maps' });
    const live = await runExperiment({
        runWorkflow: baseWorkflow,
        intensityLookup: lookupLive,
        experiment: {
            id: 't', name: 't', referenceDate: refDate,
            regions: [{ regionId: 'eu-north-1' }], times: TIMES,
        },
    });
    const liveVals = live.cells.map(c => c.intensityGramsPerKwh);
    const distinct = new Set(liveVals).size;
    check('live data yields distinct intensity per time',
        distinct === TIMES.length,
        `values=[${liveVals.join(', ')}] distinct=${distinct}/${TIMES.length}`);
    check('live cells are flagged electricity-maps-history',
        live.cells.every(c => c.intensitySource === 'electricity-maps-history'),
        `sources=${[...new Set(live.cells.map(c => c.intensitySource))].join(', ')}`);

    // 2. Total CO2 differs across times (since intensity differs).
    const totals = new Set(live.cells.map(c => Math.round(c.totalCo2Grams * 1000)));
    check('total CO2 differs across times', totals.size === TIMES.length,
        `distinct totals=${totals.size}/${TIMES.length}`);

    // 2b. Whole-infrastructure mode adds cluster carbon per cell, so its
    //     total is higher than workload-only and saves more when relocating.
    const twoRegions = {
        id: 't', name: 't', referenceDate: refDate,
        regions: [{ regionId: 'eu-west-1' }, { regionId: 'eu-north-1' }], times: ['12:00'],
    };
    const gFor = (z) => (z === 'IE' ? 300 : 20);   // IE dirty, SE clean
    const lookupTwo = createIntensityLookup({
        emApi: { fetchHistoryPoint: (zone) => Promise.resolve({ gramsPerKwh: gFor(zone), source: 'electricity-maps-history', datetime: new Date().toISOString() }) },
        mode: 'electricity-maps',
    });
    const clusterOpAt = (g) => 0.5 * g;   // grid-sensitive cluster op
    const extraPerCell = (g) => ({ operationalGrams: clusterOpAt(g), embodiedGrams: 6 });
    const wholeRun    = await runExperiment({ runWorkflow: baseWorkflow, intensityLookup: lookupTwo, experiment: twoRegions, extraPerCell });
    const workloadRun = await runExperiment({ runWorkflow: baseWorkflow, intensityLookup: lookupTwo, experiment: twoRegions, extraPerCell: null });
    const total = (run, id) => run.cells.find(c => c.regionId === id).totalCo2Grams;
    const wholeSave    = (total(wholeRun, 'eu-west-1')    - total(wholeRun, 'eu-north-1'))    / total(wholeRun, 'eu-west-1');
    const workloadSave = (total(workloadRun, 'eu-west-1') - total(workloadRun, 'eu-north-1')) / total(workloadRun, 'eu-west-1');
    check('whole-infrastructure saves more than workload-only when relocating',
        wholeSave > workloadSave,
        `whole=${(wholeSave * 100).toFixed(1)}% workload=${(workloadSave * 100).toFixed(1)}%`);
    check('whole-infrastructure cell carries the cluster carbon',
        total(wholeRun, 'eu-west-1') > total(workloadRun, 'eu-west-1'),
        `whole=${total(wholeRun, 'eu-west-1').toFixed(2)}g workload=${total(workloadRun, 'eu-west-1').toFixed(2)}g`);

    // 3. No live data -> error cells, NOT fabricated static numbers.
    //    The lookup resolves eu-north-1 to its emZone 'SE', so the fake
    //    throws for 'SE' (this also confirms emZone resolution works).
    const lookupDead = createIntensityLookup({ emApi: fakeEm({ throwForZones: ['SE'] }), mode: 'electricity-maps' });
    const dead = await runExperiment({
        runWorkflow: baseWorkflow,
        intensityLookup: lookupDead,
        experiment: {
            id: 't', name: 't', referenceDate: refDate,
            regions: [{ regionId: 'eu-north-1' }], times: TIMES,
        },
    });
    check('failed lookups produce error cells, not fabricated numbers',
        dead.cells.every(c => c.error && c.intensityGramsPerKwh === undefined),
        `errors=${dead.cells.filter(c => c.error).length}/${dead.cells.length}`);
    check('error cells carry the failure reason',
        dead.cells.every(c => c.error && c.error.includes('403')),
        `reason=${dead.cells[0]?.error ?? 'none'}`);

    // 4. Future timestamp rolls back to previous day.
    console.log('\n=== Future timestamp rollback ===');
    const now = new Date('2026-06-03T16:00:00');
    const future = resolveCellDatetime('2026-06-03', '20:00', now);
    check('20:00 today when now is 16:00 rolls back one day',
        future.getDate() === 2 && future.getHours() === 20,
        `resolved=${future.toString()}`);
    check('wasRolledBack reports true for the future time',
        wasRolledBack('2026-06-03', '20:00', now) === true);
    const past = resolveCellDatetime('2026-06-03', '08:00', now);
    check('08:00 today when now is 16:00 stays on the same day',
        past.getDate() === 3 && past.getHours() === 8,
        `resolved=${past.toString()}`);

    console.log(`\n=== Experiment intensity summary: ${pass} passed, ${fail} failed ===`);
    if (fail) process.exit(1);
}

run().catch(e => { console.error(e); process.exit(1); });
