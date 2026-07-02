/**
 * Persistent store for experiment definitions + last-result.
 *
 * Three categories of data:
 *   - Runtime presets : registered programmatically by profiles (read-only).
 *   - User presets    : created via the UI's "Save preset" button, lives in
 *                       localStorage. Survives reloads.
 *   - Active draft    : the matrix the user is editing in the UI. Saved
 *                       under one key so a refresh doesn't lose it.
 *   - Last result     : the most recent run's output, saved separately so
 *                       the user can re-open the dashboard and still see
 *                       the matrix they last produced.
 */

const ACTIVE_KEY  = 'POC_CO2_EXPERIMENT_DRAFT_V1';
const PRESETS_KEY = 'POC_CO2_EXPERIMENT_PRESETS_V1';
const RESULT_KEY  = 'POC_CO2_EXPERIMENT_RESULT_V1';        // legacy single-slot
const HISTORY_KEY = 'POC_CO2_EXPERIMENT_HISTORY_V1';      // [{ id, savedAt, result }, ...]

const HISTORY_MAX = 25;

export const EXPERIMENT_STORAGE_KEYS = Object.freeze([ACTIVE_KEY, PRESETS_KEY, RESULT_KEY, HISTORY_KEY]);

const FALLBACK_DRAFT = Object.freeze({
    id:            'starter-matrix',
    name:          'Starter matrix',
    description:   '',
    referenceDate: '',                              // empty → "today" at run-time
    regions:       [],
    times:         ['08:00', '14:00', '20:00', '02:00'],
    intensitySource: 'electricity-maps',
});

const runtimePresets = new Map();
let activeDraft = null;
const listeners = new Set();

const clone = (o) => JSON.parse(JSON.stringify(o));

function readStorage(key) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
    } catch { return null; }
}
function writeStorage(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch (e) { console.warn('[experiment-store] write failed:', e); }
}

function validateDef(def) {
    if (!def || typeof def !== 'object')              throw new Error('experiment def must be an object');
    if (typeof def.id   !== 'string' || !def.id)      throw new Error('experiment.id required');
    if (typeof def.name !== 'string')                 throw new Error('experiment.name must be a string');
    // Empty name is allowed in the draft (the user may be mid-edit). The
    // UI shows a placeholder. Saved presets always supply a name.
    if (!Array.isArray(def.regions)) throw new Error('experiment.regions must be an array');
    if (!Array.isArray(def.times))   throw new Error('experiment.times must be an array');
    for (const r of def.regions) {
        if (!r || typeof r.regionId !== 'string') throw new Error('experiment.regions[].regionId required');
    }
    for (const t of def.times) {
        if (typeof t !== 'string' || !/^\d{2}:\d{2}$/.test(t)) {
            throw new Error(`experiment.times entry "${t}" not in HH:MM format`);
        }
    }
}

function ensureLoaded() {
    if (activeDraft) return activeDraft;
    const stored = readStorage(ACTIVE_KEY);
    if (stored) {
        try { validateDef(stored); activeDraft = stored; return activeDraft; }
        catch (e) { console.warn('[experiment-store] stored draft invalid, falling back:', e.message); }
    }
    activeDraft = clone(FALLBACK_DRAFT);
    return activeDraft;
}

function emit() {
    for (const fn of listeners) {
        try { fn(clone(activeDraft)); } catch (e) { console.error(e); }
    }
}

export const ExperimentStore = {
    getDraft() { ensureLoaded(); return clone(activeDraft); },

    setDraft(def) {
        validateDef(def);
        activeDraft = clone(def);
        writeStorage(ACTIVE_KEY, activeDraft);
        emit();
        return clone(activeDraft);
    },

    registerPreset(def) {
        validateDef(def);
        runtimePresets.set(def.id, clone(def));
    },
    registerPresets(defs) {
        for (const def of defs ?? []) this.registerPreset(def);
    },

    listPresets() {
        const builtins = [...runtimePresets.entries()].map(([id, def]) => ({
            id, name: def.name ?? id, kind: 'builtin',
        }));
        const user = Object.entries(readStorage(PRESETS_KEY) ?? {}).map(([id, def]) => ({
            id, name: def.name ?? id, kind: 'user',
        }));
        return [...builtins, ...user];
    },

    getPreset(id) {
        if (runtimePresets.has(id)) return clone(runtimePresets.get(id));
        const user = readStorage(PRESETS_KEY) ?? {};
        return user[id] ? clone(user[id]) : null;
    },

    loadPreset(id) {
        const preset = this.getPreset(id);
        if (!preset) throw new Error(`unknown experiment preset "${id}"`);
        return this.setDraft(preset);
    },

    saveAsPreset(id, name) {
        ensureLoaded();
        validateDef(activeDraft);
        const presets = readStorage(PRESETS_KEY) ?? {};
        presets[id] = { ...clone(activeDraft), id, name: name ?? id };
        writeStorage(PRESETS_KEY, presets);
    },

    deletePreset(id) {
        const presets = readStorage(PRESETS_KEY) ?? {};
        delete presets[id];
        writeStorage(PRESETS_KEY, presets);
    },

    /* ─── history ────────────────────────────────────────────────
       Capped list of past run results, newest first. Each entry has a
       stable id so the UI can render a "× forget" button per row. The
       legacy RESULT_KEY slot is still populated for back-compat with
       code that just wants "the latest result" (it mirrors entries[0]).
    */

    listHistory() {
        const list = readStorage(HISTORY_KEY);
        return Array.isArray(list) ? list : [];
    },

    getLastResult() {
        const list = this.listHistory();
        if (list[0]?.result) return list[0].result;
        // Back-compat: older builds wrote to RESULT_KEY only.
        return readStorage(RESULT_KEY);
    },

    /** Append a fresh result to history (newest first). Returns the entry. */
    setLastResult(result) {
        const id      = `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const savedAt = new Date().toISOString();
        // Accepts both the flat shape from the runner and the legacy
        // nested shape from older imports.
        const label   = result?.experimentName
                     ?? result?.experimentId
                     ?? result?.experiment?.name
                     ?? result?.experiment?.id
                     ?? 'Untitled run';
        const entry   = { id, savedAt, label, result };
        const list    = [entry, ...this.listHistory()].slice(0, HISTORY_MAX);
        writeStorage(HISTORY_KEY, list);
        writeStorage(RESULT_KEY, result);   // legacy mirror
        return entry;
    },

    /** Rename a stored run. Returns the updated entry or null if missing. */
    renameHistory(id, nextLabel) {
        const trimmed = String(nextLabel ?? '').trim();
        if (!trimmed) return null;
        const list = this.listHistory();
        const idx  = list.findIndex(e => e.id === id);
        if (idx < 0) return null;
        list[idx] = { ...list[idx], label: trimmed };
        writeStorage(HISTORY_KEY, list);
        return list[idx];
    },

    /** Drop one historical run by id. Returns the new list length. */
    forgetHistory(id) {
        const list = this.listHistory().filter((e) => e.id !== id);
        writeStorage(HISTORY_KEY, list);
        if (list.length) writeStorage(RESULT_KEY, list[0].result);
        else try { localStorage.removeItem(RESULT_KEY); } catch {}
        return list.length;
    },

    /** Drop every historical run. */
    clearHistory() {
        try { localStorage.removeItem(HISTORY_KEY); } catch {}
        try { localStorage.removeItem(RESULT_KEY); } catch {}
    },

    clearStorage() {
        for (const k of EXPERIMENT_STORAGE_KEYS) {
            try { localStorage.removeItem(k); } catch {}
        }
        activeDraft = null;
    },

    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};
