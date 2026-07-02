const { performance } = require('perf_hooks');

// Local demo backend for the SAM Local telemetry provider. Runs with `sam local start-api`.

const STEP_PROFILES = {
    step_1:  { parseOps: 800,    calcDepth: 3,  arraySize: 1200,  label: 'Order Intake' },
    step_2:  { parseOps: 1200,   calcDepth: 4,  arraySize: 2000,  label: 'Payment Processing' },
    step_3:  { parseOps: 2000,   calcDepth: 5,  arraySize: 3500,  label: 'Fraud Screening' },
    step_4:  { parseOps: 1500,   calcDepth: 6,  arraySize: 2800,  label: 'Stock Reservation' },
    step_5:  { parseOps: 5000,   calcDepth: 8,  arraySize: 6000,  label: 'Document Generation' },
    step_6:  { parseOps: 3500,   calcDepth: 6,  arraySize: 4500,  label: 'Carrier Booking' },
    step_7:  { parseOps: 2800,   calcDepth: 7,  arraySize: 3800,  label: 'Order Review' },
    step_8:  { parseOps: 1800,   calcDepth: 5,  arraySize: 2500,  label: 'Confirmation' },
    step_9:  { parseOps: 900,    calcDepth: 3,  arraySize: 1500,  label: 'Settlement' },
    step_10: { parseOps: 700,    calcDepth: 2,  arraySize: 1000,  label: 'Back-Office Handoff' },
};

function generatePayload(size) {
    const arr = new Array(size);
    for (let i = 0; i < size; i++) {
        arr[i] = {
            id: `APP-${100000 + i}`,
            amount: 150000 + (i * 137) % 350000,
            termMonths: 120 + (i * 7) % 420,
            rate: 1.5 + ((i * 13) % 450) / 100,
            status: ['pending', 'review', 'approved', 'rejected'][(i * 3) % 4],
            documents: Array.from({ length: (i % 5) + 1 }, (_, d) => ({
                type: ['payslip', 'id', 'valuation', 'tax', 'contract'][d],
                verified: d % 2 === 0,
            })),
        };
    }
    return arr;
}

function processPayload(payload, iterations) {
    let total = 0;
    for (let r = 0; r < iterations; r++) {
        const mapped = payload.map(p => ({
            ...p,
            riskScore: Math.sqrt(p.amount) * p.rate / p.termMonths,
            monthlyPayment: (p.amount * (p.rate / 100 / 12)) / (1 - Math.pow(1 + p.rate / 100 / 12, -p.termMonths)),
        }));
        const filtered = mapped.filter(m => m.riskScore > 0.05 && m.monthlyPayment < 5000);
        const sorted = filtered.sort((a, b) => b.riskScore - a.riskScore);
        total += sorted.length;
    }
    return total;
}

function computeOrderMetrics(processedCount, depth) {
    let acc = 0;
    const principal = 250000;
    const rate = 0.035;
    const months = 360;
    const monthlyRate = rate / 12;
    const payment = (principal * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -months));

    for (let d = 0; d < depth; d++) {
        let balance = principal;
        for (let m = 0; m < months && balance > 0; m++) {
            const interest = balance * monthlyRate;
            balance -= (payment - interest);
            acc += interest;
        }
    }
    return { processedCount, interestTotal: acc, checksum: acc % 100000 };
}

exports.handler = async (event) => {
    const startTime = performance.now();

    const stepId = event.step_id || 'step_1';
    const profile = STEP_PROFILES[stepId] || STEP_PROFILES.step_1;

    const payload = generatePayload(profile.arraySize);
    const processed = processPayload(payload, profile.parseOps);
    const metrics = computeOrderMetrics(processed, profile.calcDepth);

    const endTime = performance.now();
    const executionMs = endTime - startTime;

    return {
        statusCode: 200,
        body: {
            message: `${profile.label} completed`,
            step_id: stepId,
            result: metrics,
            telemetry: {
                execution_time_ms: parseFloat(executionMs.toFixed(4)),
                timestamp: new Date().toISOString(),
                step_label: profile.label,
            },
        },
    };
};
