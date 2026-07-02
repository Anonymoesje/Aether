// Region by time-of-day experiment runner. Workflow energy and embodied
// carbon do not depend on grid intensity, so the workflow runs once and
// each cell just multiplies energy by its looked-up intensity and PUE.
// Generic: takes runWorkflow() and intensityLookup() callbacks.
import { resolveCellDatetime } from './datetime.js';

export async function runExperiment({
    runWorkflow,
    intensityLookup,
    experiment,
    onProgress,
    signal,
    baselinesPromise = null,   // optional: pre-launched aggregate baselines
    extraPerCell = null,       // optional (intensity) => { operationalGrams, embodiedGrams }
}) {
    if (!experiment?.regions?.length) throw new Error('experiment.regions is empty');
    if (!experiment?.times?.length)   throw new Error('experiment.times is empty');
    if (!experiment?.referenceDate)   throw new Error('experiment.referenceDate is required');

    // 1) Single workflow run to capture intensity-independent terms.
    onProgress?.({ done: 0, total: 0, label: 'Running workflow…' });
    const base = await runWorkflow();
    const energyKwh        = Number(base.energyKwh) || 0;
    const embodiedCo2Grams = Number(base.embodiedCo2Grams) || 0;
    const pue              = Number(base.pue) || 1;

    // 2) Per-cell intensity lookup + arithmetic.
    const total = experiment.regions.length * experiment.times.length;
    const cells = [];
    let done = 0;

    for (const region of experiment.regions) {
        for (const time of experiment.times) {
            if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
            const datetime = resolveCellDatetime(experiment.referenceDate, time);
            onProgress?.({
                done, total,
                label: `${region.regionId} @ ${time} (${done + 1}/${total})`,
            });

            let lookup;
            try {
                lookup = await intensityLookup({ regionId: region.regionId, datetime });
            } catch (err) {
                cells.push({
                    regionId:    region.regionId,
                    regionLabel: region.label ?? region.regionId,
                    time,
                    datetime:    datetime.toISOString(),
                    error:       err.message,
                });
                done++;
                continue;
            }

            const intensity = Number(lookup?.gramsPerKwh);
            if (!Number.isFinite(intensity)) {
                cells.push({
                    regionId:    region.regionId,
                    regionLabel: region.label ?? region.regionId,
                    time,
                    datetime:    datetime.toISOString(),
                    error:       'intensity lookup returned non-numeric value',
                });
                done++;
                continue;
            }

            // Whole-infrastructure mode adds the always-on cluster carbon
            // for this region: operational scales with the grid, embodied is
            // fixed. Workload-only mode passes no extra.
            const extra = extraPerCell ? extraPerCell(intensity) : null;
            const operationalCo2Grams = energyKwh * pue * intensity + (extra?.operationalGrams ?? 0);
            const cellEmbodied        = embodiedCo2Grams + (extra?.embodiedGrams ?? 0);
            const totalCo2Grams       = operationalCo2Grams + cellEmbodied;
            cells.push({
                regionId:    region.regionId,
                regionLabel: region.label ?? region.regionId,
                time,
                datetime:    (lookup.datetime ?? datetime.toISOString()),
                intensityGramsPerKwh: intensity,
                intensitySource:      lookup.source ?? 'unknown',
                fallbackReason:       lookup.fallbackReason,
                operationalCo2Grams,
                embodiedCo2Grams:     cellEmbodied,
                totalCo2Grams,
                energyKwh,
            });
            done++;
        }
    }

    // Baselines are best effort, so a failure here does not fail the run.
    let baselines = null;
    if (baselinesPromise) {
        try { baselines = await baselinesPromise; }
        catch { /* leave baselines null */ }
    }

    onProgress?.({ done, total, label: 'Done' });
    return {
        experimentId:   experiment.id,
        experimentName: experiment.name,
        ranAt:          new Date().toISOString(),
        referenceDate:  experiment.referenceDate,
        pue,
        energyKwh,
        embodiedCo2Grams,
        cells,
        baselines,
    };
}
