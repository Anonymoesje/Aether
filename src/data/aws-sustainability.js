/**
 * Parses an AWS CCFT export (CSV or JSON) into a normalised
 * { periods, totals } shape for the Compare tab overlay.
 * Missing columns default to 0. Unknown columns are preserved on each row.
 *
 * Expected CSV schema (AWS 2025): aws_account_id, bill_period_start,
 * bill_period_end, region, service, mtco2e_scope1, mtco2e_scope2_market,
 * mtco2e_scope2_location, mtco2e_scope3, mtco2e_total.
 */

const NUMERIC_COLUMNS = [
    'mtco2e_scope1',
    'mtco2e_scope2',
    'mtco2e_scope2_market',
    'mtco2e_scope2_location',
    'mtco2e_scope3',
    'mtco2e_total',
];

// Parse CSV (with quoted fields + embedded commas) into row objects. Header row required.
export function parseCsv(csvText) {
    const rows = [];
    const lines = csvText.replace(/\r\n?/g, '\n').split('\n').filter(l => l.length);
    if (!lines.length) return rows;

    const headers = splitCsvLine(lines[0]).map(h => h.trim());
    for (let i = 1; i < lines.length; i++) {
        const values = splitCsvLine(lines[i]);
        if (values.length === 1 && values[0] === '') continue;
        const row = {};
        headers.forEach((h, idx) => { row[h] = values[idx] ?? ''; });
        rows.push(row);
    }
    return rows;
}

function splitCsvLine(line) {
    const out = [];
    let buf = '';
    let inQuote = false;
    for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (inQuote) {
            if (c === '"' && line[i + 1] === '"') { buf += '"'; i++; }
            else if (c === '"') { inQuote = false; }
            else { buf += c; }
        } else {
            if (c === ',')      { out.push(buf); buf = ''; }
            else if (c === '"') { inQuote = true; }
            else                { buf += c; }
        }
    }
    out.push(buf);
    return out;
}

// Accepts either parseCsv rows or pre-parsed JSON objects.
export function normaliseCcftRows(rows) {
    const normalised = rows.map(row => {
        const r = { raw: row };
        for (const [k, v] of Object.entries(row)) {
            if (NUMERIC_COLUMNS.includes(k)) {
                const n = parseFloat(v);
                r[k] = Number.isFinite(n) ? n : 0;
            } else {
                r[k] = v;
            }
        }
        r.scope2Mtco2e = r.mtco2e_scope2_market ?? r.mtco2e_scope2_location ?? r.mtco2e_scope2 ?? 0;
        r.totalMtco2e = r.mtco2e_total ?? ((r.mtco2e_scope1 ?? 0) + r.scope2Mtco2e + (r.mtco2e_scope3 ?? 0));
        r.totalKgCo2e = r.totalMtco2e * 1000;   // Convert metric tons to kg
        return r;
    });

    const totals = {
        rowCount:      normalised.length,
        scope1Kg:      normalised.reduce((s, r) => s + (r.mtco2e_scope1 ?? 0), 0) * 1000,
        scope2Kg:      normalised.reduce((s, r) => s + r.scope2Mtco2e, 0) * 1000,
        scope3Kg:      normalised.reduce((s, r) => s + (r.mtco2e_scope3 ?? 0), 0) * 1000,
        totalKg:       normalised.reduce((s, r) => s + r.totalKgCo2e, 0),
    };

    const byService = groupSum(normalised, r => r.service || r.product_code || 'unknown');
    const byRegion  = groupSum(normalised, r => r.region  || r.aws_region   || 'unknown');
    const byAccount = groupSum(normalised, r => r.aws_account_id || 'unknown');

    return { rows: normalised, totals, byService, byRegion, byAccount };
}

function groupSum(rows, keyFn) {
    const map = new Map();
    for (const r of rows) {
        const key = keyFn(r);
        const prev = map.get(key) ?? { key, totalKg: 0, count: 0 };
        prev.totalKg += r.totalKgCo2e;
        prev.count   += 1;
        map.set(key, prev);
    }
    return [...map.values()].sort((a, b) => b.totalKg - a.totalKg);
}

export function detectFormat(text) {
    const head = text.trimStart().slice(0, 20);
    if (head.startsWith('{') || head.startsWith('[')) return 'json';
    if (head.includes(',')) return 'csv';
    return 'unknown';
}

// Raw text to normalised CCFT summary.
export function loadCcft(text) {
    const format = detectFormat(text);
    let rows;
    if (format === 'json') {
        const parsed = JSON.parse(text);
        rows = Array.isArray(parsed) ? parsed : (parsed.rows ?? parsed.data ?? []);
    } else if (format === 'csv') {
        rows = parseCsv(text);
    } else {
        throw new Error('Unsupported format. Expected CSV or JSON.');
    }
    return normaliseCcftRows(rows);
}
