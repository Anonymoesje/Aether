/**
 * Sub-gram-aware formatting helpers. Lives under src/carbon/ because it
 * is consumed both by data-layer code (RunHistory dropdown labels) and by
 * UI code (carbon-map zone detail, experiment matrix, emissions
 * breakdown). The legacy import path src/ui/carbon-map/format.js still
 * works; it re-exports from here.
 */

export function formatGrams(g) {
    if (g == null || !Number.isFinite(g)) return '—';
    if (Math.abs(g) >= 1000) return `${(g / 1000).toLocaleString(undefined, { maximumFractionDigits: 2 })} kg`;
    if (Math.abs(g) >= 1)    return `${g.toLocaleString(undefined, { maximumFractionDigits: 1 })} g`;
    if (Math.abs(g) >= 1e-3) return `${(g * 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} mg`;
    if (Math.abs(g) >= 1e-6) return `${(g * 1e6).toLocaleString(undefined, { maximumFractionDigits: 1 })} μg`;
    return '0 g';
}

export function formatKwh(kwh) {
    if (kwh == null || !Number.isFinite(kwh)) return '—';
    if (kwh >= 1)    return `${kwh.toLocaleString(undefined, { maximumFractionDigits: 3 })} kWh`;
    if (kwh >= 1e-3) return `${(kwh * 1000).toLocaleString(undefined, { maximumFractionDigits: 2 })} Wh`;
    return `${(kwh * 1e6).toLocaleString(undefined, { maximumFractionDigits: 1 })} mWh`;
}

export function formatGperKwh(g) {
    if (g == null || !Number.isFinite(g)) return '—';
    return `${Math.round(g)} gCO₂/kWh`;
}

export function formatPercent(p) {
    if (p == null || !Number.isFinite(p)) return '—';
    if (Math.abs(p) >= 10) return `${p.toFixed(0)}%`;
    if (Math.abs(p) >= 1)  return `${p.toFixed(1)}%`;
    return `${p.toFixed(2)}%`;
}
