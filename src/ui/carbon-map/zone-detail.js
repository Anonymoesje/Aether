import { zoneDisplayName } from '../../data/carbon-intensity-fallback.js';
import { escapeHtml, formatGperKwh, formatGrams, formatKwh, formatTime } from './format.js';
import { carbonLevel, intensityColour } from './ramp.js';

function fmtLevel(level) {
    if (!level) return null;
    // Just the level word. The "vs 10-day" context lives on the row label.
    return level.charAt(0).toUpperCase() + level.slice(1);
}

/** Right-hand panel: zone facts from API + optional workflow comparison. */
export function renderZoneDetail({
    mapIso,
    zone,
    countryName,
    entry,
    level,
    mapTimeLabel,
    homeZone,
    homeEntry,
    run,
    getHomeIntensity,
    powerBreakdown,
    pue = 1,
    relocationMode = 'whole',
}) {
    if (!zone) return '';

    const iso = mapIso || zone;
    const name = countryName || zoneDisplayName(iso);
    const g = entry?.g;
    const hasG = Number.isFinite(g);
    const color = intensityColour(g);
    const levelLabel = carbonLevel(g);
    const isHome = iso === homeZone || zone === homeZone;
    const homeG = homeEntry?.g ?? getHomeIntensity?.() ?? null;
    const dataViaProxy = zone !== iso;

    const rows = [];
    if (hasG) {
        rows.push(
            `<div class="cm-row cm-row-highlight">
                <span>Carbon intensity</span>
                <strong><span class="cm-swatch" style="background:${color}"></span>${Math.round(g)} gCO₂eq/kWh</strong>
            </div>`,
            `<div class="cm-row"><span>Carbon level</span><strong>${escapeHtml(levelLabel)}</strong></div>`,
        );
    } else {
        rows.push('<div class="cm-detail-empty">No live intensity for this zone.</div>');
    }
    if (entry?.datetime) {
        const dt = new Date(entry.datetime);
        rows.push(`<div class="cm-row"><span>Data time</span><strong title="When this reading was published, shown in your local timezone.">${escapeHtml(formatTime(dt, { withZone: true }))}</strong></div>`);
    }
    if (dataViaProxy) {
        rows.push(
            `<div class="cm-row"><span>Grid data</span><strong>via ${escapeHtml(zoneDisplayName(zone))} (${escapeHtml(zone)})</strong></div>`,
        );
    }
    if (entry?.isEstimated != null) {
        rows.push(`<div class="cm-row"><span>Estimated</span><strong>${entry.isEstimated ? 'yes' : 'measured'}</strong></div>`);
    }
    const lvl = fmtLevel(level);
    if (lvl) {
        rows.push(`<div class="cm-row"><span>Recent trend <span class="cm-row-note">vs 10-day</span></span><strong>${escapeHtml(lvl)}</strong></div>`);
    }

    let compareHtml = '';
    if (run && homeZone && !isHome && hasG) {
        const kwh      = run.totals?.energyKwh ?? 0;
        const embodied = run.totals?.embodiedCo2Grams ?? 0;
        // Operational at home includes the always-on cluster when amortized
        // carbon was on, otherwise just the per-run active compute.
        const opHome   = run.totals?.operationalCo2Grams ?? (kwh * homeG);
        // Split operational into the grid-sensitive active part and the
        // always-on cluster part. Only the active part moves when a
        // single workload is relocated. The whole operational moves
        // when the cluster moves too.
        const runHomeG = run.region?.gramsPerKwh ?? homeG;
        const activeOpHome  = (runHomeG > 0) ? kwh * pue * runHomeG : 0;
        const clusterOpHome = Math.max(0, opHome - activeOpHome);
        const gRatio = runHomeG > 0 ? g / runHomeG : 1;

        const whole = relocationMode !== 'workload';
        const opThere = whole
            ? opHome * gRatio
            : activeOpHome * gRatio + clusterOpHome;
        const homeTot  = opHome + embodied;
        const thereTot = opThere + embodied;
        const delta    = thereTot - homeTot;
        const deltaPct = homeTot ? Math.abs((delta / homeTot) * 100).toFixed(1) : null;
        const modeLabel = whole ? 'whole infrastructure' : 'this workload only';

        compareHtml = `
            <div class="cm-section">Relocation · ${escapeHtml(modeLabel)}</div>
            <div class="cm-row"><span>Run</span><strong>${escapeHtml(run.workflow?.name ?? '—')}</strong></div>
            <div class="cm-row"><span>Total at ${escapeHtml(zoneDisplayName(homeZone))}</span><strong>${formatGrams(homeTot)}</strong></div>
            <div class="cm-row"><span>Total at ${escapeHtml(name)}</span><strong>${formatGrams(thereTot)}</strong></div>
            ${delta != null ? `<div class="cm-delta ${delta < 0 ? 'good' : 'bad'}">
                <span>${delta < 0 ? 'would save' : 'would add'}</span>
                <strong>${delta < 0 ? '−' : '+'}${formatGrams(Math.abs(delta))}${deltaPct != null ? ` (${deltaPct}%)` : ''}</strong></div>` : ''}
            <div class="cm-row cm-row-note-line">Embodied ${formatGrams(embodied)} stays fixed. It does not move with the region.</div>
        `;
    } else if (run && isHome) {
        compareHtml = '<div class="cm-detail-empty">This is your deployment region.</div>';
    } else if (!run) {
        compareHtml = '<div class="cm-detail-empty">Select a workflow run to compare relocation emissions.</div>';
    }

    const breakdownHtml = renderPowerBreakdown(powerBreakdown);

    // Carbon-free (renewables + nuclear) and renewable (excludes nuclear)
    // shares, shown small in the top-right of the panel. Only when the
    // power mix has loaded for this zone.
    const cf = powerBreakdown?.carbonFreePercentage;
    const re = powerBreakdown?.renewablePercentage;
    const shareHtml = Number.isFinite(cf) ? `
        <div class="cm-share" title="Carbon-free counts renewables plus nuclear. Renewable excludes nuclear.">
            <div class="cm-share-item"><span class="cm-share-val">${Math.round(cf)}%</span><span class="cm-share-lbl">carbon-free</span></div>
            <div class="cm-share-item"><span class="cm-share-val">${Math.round(re)}%</span><span class="cm-share-lbl">renewable</span></div>
        </div>` : '';

    return `
        <button type="button" class="cm-detail-close" id="cmDetailClose" title="Close" aria-label="Close">✕</button>
        <header class="cm-detail-header">
            <div>
                <div class="cm-detail-title">${escapeHtml(name)}</div>
                <div class="cm-detail-zone">${escapeHtml(iso)}${isHome ? ' · home zone' : ''}</div>
            </div>
            ${shareHtml}
        </header>
        <div class="cm-section">Grid · ${escapeHtml(mapTimeLabel ?? '—')}</div>
        ${rows.join('')}
        ${breakdownHtml}
        ${compareHtml}
    `;
}

/**
 * Compact stacked bar showing the live power generation mix as published
 * by Electricity Maps. Six categories chosen for readability and so the
 * fossil group reads as a single block at a glance. Hidden segments
 * (zero percent) are omitted from the bar but kept in the legend so the
 * reader can confirm the source list.
 *
 * The bar fits in the right side panel with no extra interaction. A pure
 * CSS solution keeps the bundle small and matches the rest of the panel
 * styling.
 */
function renderPowerBreakdown(breakdown) {
    if (!breakdown?.groups) return '';
    const order = [
        { key: 'solar',   label: 'Solar' },
        { key: 'wind',    label: 'Wind' },
        { key: 'hydro',   label: 'Hydro' },
        { key: 'nuclear', label: 'Nuclear' },
        { key: 'fossil',  label: 'Fossil fuels' },
        { key: 'other',   label: 'Other' },
    ];
    const segs = order
        .map(o => ({ ...o, pct: Number(breakdown.groups[o.key]) || 0 }))
        .filter(o => o.pct > 0);
    if (!segs.length) return '';
    const segHtml = segs.map(s => `
        <span class="cm-mix-seg cm-mix-${s.key}" style="flex:${s.pct.toFixed(2)}"
              title="${escapeHtml(`${s.label} ${s.pct.toFixed(1)} percent`)}"></span>
    `).join('');
    const legendHtml = segs.map(s => `
        <span class="cm-mix-chip">
            <span class="cm-mix-dot cm-mix-${s.key}"></span>
            <span class="cm-mix-chip-label">${escapeHtml(s.label)}</span>
            <span class="cm-mix-chip-pct">${s.pct.toFixed(0)}%</span>
        </span>
    `).join('');
    return `
        <div class="cm-section">Power mix <span class="cm-section-sub">at the selected hour</span></div>
        <div class="cm-mix-bar" role="img" aria-label="Power generation mix at the selected hour">${segHtml}</div>
        <div class="cm-mix-legend">${legendHtml}</div>
    `;
}
