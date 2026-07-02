import { formatGrams } from '../carbon/format.js';

/**
 * Persisted store of completed workflow runs. The Carbon Map view reads
 * this list to populate its "previous results" dropdown — each entry
 * carries enough information to recompute emissions at a different grid
 * intensity without re-running the workflow.
 *
 *   { id, savedAt, label, workflow: { id, name },
 *     totals: { energyKwh, co2Kg, operationalCo2Grams, embodiedCo2Grams },
 *     region: { id, gramsPerKwh } }
 *
 * Stored in localStorage, capped at MAX_ENTRIES (newest first).
 */

const STORAGE_KEY = 'scaw.runHistory.v1';
const MAX_ENTRIES = 25;

function read() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function write(entries) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_ENTRIES)));
    } catch {
        /* quota / disabled — silent, the dashboard still works without persistence */
    }
}

function newId() {
    return `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export const RunHistory = {
    list() {
        return read();
    },

    get(id) {
        return read().find(r => r.id === id) ?? null;
    },

    record({ workflow, totals, region }) {
        if (!workflow || !totals) return null;
        const entry = {
            id:      newId(),
            savedAt: new Date().toISOString(),
            label:   defaultLabel(workflow.name, totals),
            workflow: { id: workflow.id, name: workflow.name },
            totals: {
                energyKwh:           Number(totals.energyKwh)           || 0,
                co2Kg:               Number(totals.co2Kg)               || 0,
                operationalCo2Grams: Number(totals.operationalCo2Grams) || 0,
                embodiedCo2Grams:    Number(totals.embodiedCo2Grams)    || 0,
            },
            region: region ?? null,
        };
        const next = [entry, ...read().filter(r => r.id !== entry.id)];
        write(next);
        return entry;
    },

    rename(id, label) {
        const entries = read();
        const i = entries.findIndex(r => r.id === id);
        if (i < 0) return;
        entries[i] = { ...entries[i], label };
        write(entries);
    },

    remove(id) {
        write(read().filter(r => r.id !== id));
    },

    clear() {
        write([]);
    },
};

function defaultLabel(name, totals) {
    // formatGrams keeps sub-gram precision (mg / μg). Math.round(...×1000)
    // collapsed any sub-milligram total to 0 g, which made e.g. a fast
    // Lambda-only workflow read "0 g · 14:30" in the dropdown.
    const formatted = formatGrams((Number(totals.co2Kg) || 0) * 1000);
    const time = new Date().toLocaleString(undefined, {
        dateStyle: 'short',
        timeStyle: 'short',
        hour12: false,
    });
    return `${name || 'Workflow'} · ${formatted} · ${time}`;
}
