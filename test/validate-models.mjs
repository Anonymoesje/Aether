/**
 * Validation harness — compares our model outputs against published reference
 * values from Climatiq, CCF methodology Appendix I, and SCI worked examples.
 *
 * Run: node test/validate-models.mjs
 *
 * Each check asserts that our output sits within ±5 % of the published value.
 * Discrepancies are printed with a diff so coefficient drift is obvious.
 */
import '../src/bootstrap.js';

import { EstimationContext }     from '../src/carbon/estimation-context.js';
import { StaticCarbonIntensity } from '../src/carbon/carbon-intensity.js';
import { StaticPUE }             from '../src/carbon/pue.js';
import { ComponentRegistry, COMPONENT_TYPES } from '../src/components/registry.js';
import { LambdaInstance }        from '../src/compute/lambda.js';
import { EC2Instance }           from '../src/compute/ec2.js';

const TOLERANCE = 0.05; // 5 %

let pass = 0, fail = 0;
function check(label, actual, expected, unit = '') {
    const delta = Math.abs(actual - expected);
    const rel   = expected === 0 ? delta : delta / Math.abs(expected);
    const ok    = rel <= TOLERANCE;
    const mark  = ok ? '✓' : '✗';
    const diff  = `actual=${actual.toExponential(4)}${unit}  expected=${expected.toExponential(4)}${unit}  Δ=${(rel*100).toFixed(2)}%`;
    console.log(`  ${mark} ${label}\n      ${diff}`);
    if (ok) pass++; else fail++;
}

// ─── 1. CCF Linear CPU vs Climatiq Lambda example ────────────────────
//
// Climatiq reference (Lambda 1 vCPU, 200 ms, us-west-2, 50 % util):
//   energy  = 1.33678e-7 kWh (includes PUE 1.135)
//   CO2e    = 3.6737e-8 kg   (at 274.8 gCO2/kWh US-NWPP)
//
// Our linear CPU-only energy (no PUE) = 1.178e-7 kWh.
// With PUE 1.135 → 1.337e-7 kWh.   With grid 274.8 → 3.674e-8 kg.
console.log('\n=== 1. Linear CPU model vs Climatiq Lambda example ===');
{
    const model  = ComponentRegistry.get(COMPONENT_TYPES.CPU, 'cpu-linear');
    const kwh    = model.estimateEnergyKwh({ durationMs: 200, vCPUs: 1, utilizationPercent: 50 });
    const pueKwh = kwh * 1.135;
    const co2Kg  = pueKwh * 0.2748;
    check('CPU raw kWh',                 kwh,    1.1778e-7, ' kWh');
    check('CPU kWh × PUE(1.135)',        pueKwh, 1.3368e-7, ' kWh');
    check('CO2e @ 274.8 gCO2/kWh',       co2Kg,  3.6737e-8, ' kg');
}

// ─── 2. CCF coefficient crosscheck ───────────────────────────────────
console.log('\n=== 2. CCF Appendix I coefficients ===');
{
    const cpu = ComponentRegistry.get(COMPONENT_TYPES.CPU, 'cpu-linear').constants;
    check('AWS min watts per vCPU',  cpu.idleWattsPerVCpu, 0.74);
    check('AWS max watts per vCPU',  cpu.maxWattsPerVCpu,  3.50);

    const mem = ComponentRegistry.get(COMPONENT_TYPES.MEMORY, 'memory-linear').constants;
    // CCF: 0.000392 kWh/GB/h → 0.392 W/GB
    check('Memory W/GB (CCF)',       mem.wattsPerGB,       0.392);

    const net = ComponentRegistry.get(COMPONENT_TYPES.NETWORK, 'network-ccf').constants;
    check('Network kWh/GB (CCF)',    net.kwhPerGB,         0.001);

    const stg = ComponentRegistry.get(COMPONENT_TYPES.STORAGE, 'storage-linear').constants;
    check('Storage Wh/TB-h (HDD)',   stg.whPerTbHourHDD,   0.65);
    check('Storage Wh/TB-h (SSD)',   stg.whPerTbHourSSD,   1.20);
}

// ─── 3. Teads / Boavizta curve anchors ───────────────────────────────
//
// Teads' published curve anchors (fraction of (Pmax-Pmin) added to Pmin):
//   0% util   → 0.0   (idle)
//   10% util  → 0.38
//   50% util  → 0.65
//   100% util → 1.00
console.log('\n=== 3. Teads curve anchor points ===');
{
    const model = ComponentRegistry.get(COMPONENT_TYPES.CPU, 'cpu-teads-curve');
    const pMin = 0.74, pMax = 3.50;

    function expectedWatts(util) {
        const fraction = util === 0 ? 0 : util === 10 ? 0.38 : util === 50 ? 0.65 : 1;
        return pMin + (pMax - pMin) * fraction;
    }
    for (const util of [0, 10, 50, 100]) {
        const kwh = model.estimateEnergyKwh({ durationMs: 3_600_000, vCPUs: 1, utilizationPercent: util });
        const watts = kwh * 1000; // for 1 vCPU over 1 hour, kWh=W/1000
        check(`Teads watts at ${util}% util`, watts, expectedWatts(util), ' W');
    }
}

// ─── 4. SCI embodied formula worked example ─────────────────────────
//
// SCI: M = TE × (TR / EL) × RS
//   TE = 1,000,000 g  (1000 kg server — CCF / framework default)
//   EL = 35,040 h     (4 years)
//   For m5.large (2 vCPU, 8 GB) on a 64 vCPU / 384 GB reference server:
//     vcpuShare   = 2/64   = 0.03125
//     memoryShare = 8/384  ≈ 0.02083
//     RS          = avg     = 0.02604
//   For TR = 1 hour:
//     M = 1_000_000 × (1/35040) × 0.02604 = 0.7432 g
console.log('\n=== 4. SCI embodied — m5.large for 1 hour ===');
{
    const ctx = new EstimationContext({
        region: 'eu-central-1',
        carbonIntensity: new StaticCarbonIntensity({ gramsPerKwh: 0 }),
        pue: new StaticPUE({ value: 1 }),
        enabledComponents: ['embodied'],
    });
    const ec2 = new EC2Instance({ id: 'ec2-m5-large-validate', instanceType: 'm5.large' });
    const est = await ec2.estimate({ durationMs: 3_600_000, cpuPercent: 0 }, ctx);
    check('m5.large embodied for 1 h', est.embodiedCo2Grams, 0.7432, ' g');
}

// ─── 4b. Static embodied constant ───────────────────────────────────
// User supplies 2 g per invocation + 0.5 g per hour runtime.
// At 200 ms duration: 2 + 0.5 × (200/3_600_000) = 2.0000278 g.
console.log('\n=== 4b. Static embodied — user-supplied constant ===');
{
    const model = ComponentRegistry.get(COMPONENT_TYPES.EMBODIED, 'embodied-static');
    model.constants.gCo2ePerInvocation = 2;
    model.constants.gCo2ePerHour       = 0.5;
    const g1 = model.estimateDirectCo2Grams({ durationMs: 200 });
    check('flat 2 g + 0.5 g/h at 200 ms', g1, 2 + 0.5 * (200 / 3_600_000), ' g');
    const g2 = model.estimateDirectCo2Grams({ durationMs: 3_600_000 });
    check('flat 2 g + 0.5 g/h at 1 h',    g2, 2.5, ' g');
    // Reset so downstream tests are not polluted.
    model.constants.gCo2ePerInvocation = 0;
    model.constants.gCo2ePerHour       = 0;
}

// ─── 5. Linear memory model — 1 GB for 1 hour ───────────────────────
// CCF: 1 GB × 0.000392 kWh/GB/h = 3.92e-4 kWh
console.log('\n=== 5. Linear memory — 1 GB for 1 hour ===');
{
    const model = ComponentRegistry.get(COMPONENT_TYPES.MEMORY, 'memory-linear');
    const kwh = model.estimateEnergyKwh({ durationMs: 3_600_000, memoryGB: 1 });
    check('memory kWh', kwh, 3.92e-4, ' kWh');
}

// ─── 6. Network SWD 2023 vs CCF ─────────────────────────────────────
// SWD 2023 operational ≈ 0.81 kWh/GB;  CCF intra-DC ≈ 0.001 kWh/GB.
console.log('\n=== 6. Network models — 1 GB transfer ===');
{
    const swd = ComponentRegistry.get(COMPONENT_TYPES.NETWORK, 'network-swd');
    const ccf = ComponentRegistry.get(COMPONENT_TYPES.NETWORK, 'network-ccf');
    const neg = ComponentRegistry.get(COMPONENT_TYPES.NETWORK, 'network-negligible');
    check('SWD 2023 kWh for 1 GB',    swd.estimateEnergyKwh({ bytes: 1e9 }), 0.81,  ' kWh');
    check('CCF kWh for 1 GB',         ccf.estimateEnergyKwh({ bytes: 1e9 }), 0.001, ' kWh');
    check('Negligible kWh for 1 GB',  neg.estimateEnergyKwh({ bytes: 1e9 }), 0,     ' kWh');
}

// ─── 7. Storage coefficients — 1 TB for 1 hour ──────────────────────
console.log('\n=== 7. Storage model — 1 TB for 1 hour ===');
{
    const model = ComponentRegistry.get(COMPONENT_TYPES.STORAGE, 'storage-linear');
    const hdd = model.estimateEnergyKwh({ durationMs: 3_600_000, sizeGB: 1024, type: 'hdd' });
    const ssd = model.estimateEnergyKwh({ durationMs: 3_600_000, sizeGB: 1024, type: 'ssd' });
    check('HDD kWh for 1 TB×h', hdd, 0.65e-3, ' kWh');
    check('SSD kWh for 1 TB×h', ssd, 1.20e-3, ' kWh');
}

// ─── Summary ─────────────────────────────────────────────────────────
console.log(`\n=== Summary: ${pass} passed, ${fail} failed ===`);
process.exit(fail === 0 ? 0 : 1);
