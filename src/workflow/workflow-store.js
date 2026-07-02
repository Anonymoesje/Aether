/**
 * Persistent store for the active workflow definition. The Workflow Editor
 * reads and writes a plain-object representation. The orchestrator hydrates
 * it into Workflow / Step / Operation instances via toLiveWorkflow().
 *
 * Schema:
 *   { id, name, version?, steps: [
 *       { id, label, short?, stage?, operations: [
 *           { id, label, component?, instanceId, multiplier?,
 *             telemetryOverrides?, staticTelemetry?, awsBinding? } ] } ] }
 */

import { Workflow, registerInlineInstancesFromDef } from './workflow.js';
import { ComputeRegistry } from '../compute/registry.js';

const STORAGE_KEY      = 'POC_CO2_WORKFLOW_DEF_V2';
const PRESETS_KEY      = 'POC_CO2_WORKFLOW_PRESETS_V2';
const SEEDED_FROM_KEY  = 'POC_CO2_WORKFLOW_SEEDED_FROM';

export const STORAGE_KEYS = Object.freeze([STORAGE_KEY, PRESETS_KEY, SEEDED_FROM_KEY]);

const FALLBACK_WORKFLOW = Object.freeze({
    id:   'empty-workflow',
    name: 'Empty Workflow',
    steps: [
        {
            id: 'step_one', label: 'Step 1', short: 'Step 1', stage: '',
            operations: [
                {
                    id: 'op_one', label: 'Operation 1',
                    instanceId: 'lambda-512',
                    staticTelemetry: { durationMs: 100, cpuPercent: 50, memoryPercent: 20 },
                },
            ],
        },
    ],
});

let activeDef = null;
const runtimePresets = new Map();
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
    catch (e) { console.warn('[workflow-store] write failed:', e); }
}

function validateDef(def) {
    if (!def || typeof def !== 'object')             throw new Error('Workflow definition must be an object');
    if (typeof def.id   !== 'string' || !def.id)     throw new Error('Workflow needs id (string)');
    if (typeof def.name !== 'string' || !def.name)   throw new Error('Workflow needs name (string)');
    if (!Array.isArray(def.steps))                   throw new Error('Workflow.steps must be an array');

    const stepIds = new Set();
    def.steps.forEach((s, i) => {
        if (!s.id)    throw new Error(`Step ${i} missing id`);
        if (!s.label) throw new Error(`Step ${i} missing label`);
        if (stepIds.has(s.id)) throw new Error(`Duplicate step id "${s.id}"`);
        stepIds.add(s.id);
        if (!Array.isArray(s.operations) || s.operations.length === 0) {
            throw new Error(`Step "${s.id}" needs at least one operation`);
        }
        const opIds = new Set();
        s.operations.forEach((op, j) => {
            if (!op.id)         throw new Error(`Step "${s.id}" operation ${j} missing id`);
            if (!op.instanceId && !op.instance) {
                throw new Error(`Step "${s.id}" operation "${op.id}" missing instanceId or instance`);
            }
            if (op.instance && typeof op.instance !== 'object') {
                throw new Error(`Step "${s.id}" operation "${op.id}" has invalid inline instance spec`);
            }
            if (opIds.has(op.id)) throw new Error(`Duplicate operation id "${op.id}" in step "${s.id}"`);
            opIds.add(op.id);
        });
    });
}

/**
 * Throws if any operation references an instanceId not in the active
 * ComputeRegistry. Operations with an inline `instance` spec are skipped
 * (they bring their own compute target).
 */
function validateInstanceRefs(def) {
    for (const step of def.steps) {
        for (const op of step.operations) {
            if (op.instance) continue;          // inline spec, self-contained
            if (!ComputeRegistry.has(op.instanceId)) {
                throw new Error(`Step "${step.id}" operation "${op.id}" references unknown compute instance "${op.instanceId}"`);
            }
        }
    }
}

function ensureLoaded() {
    if (activeDef) return activeDef;
    const stored = readStorage(STORAGE_KEY);
    if (stored) {
        try {
            validateDef(stored);
            // Pre-register inline specs before checking instance refs so that
            // an inline-spec'd op resolves like a registered one.
            registerInlineInstancesFromDef(stored);
            validateInstanceRefs(stored);
            activeDef = stored;
            return activeDef;
        } catch (e) {
            console.warn('[workflow-store] stored definition invalid, falling back:', e.message);
        }
    }
    activeDef = clone(FALLBACK_WORKFLOW);
    return activeDef;
}

function emit() {
    listeners.forEach(fn => { try { fn(clone(activeDef)); } catch (e) { console.error(e); } });
}

export const WorkflowStore = {
    get() { ensureLoaded(); return clone(activeDef); },

    set(def) {
        validateDef(def);
        activeDef = clone(def);
        registerInlineInstancesFromDef(activeDef);
        writeStorage(STORAGE_KEY, activeDef);
        emit();
        return clone(activeDef);
    },

    registerPreset(def) {
        validateDef(def);
        const c = clone(def);
        registerInlineInstancesFromDef(c);
        runtimePresets.set(def.id, c);
    },

    registerPresets(defs) {
        for (const def of defs ?? []) this.registerPreset(def);
    },

    /**
     * Seed the active workflow from the given profile's default preset.
     * Replaces the stored workflow when the active profile changes or when
     * the stored copy is no longer valid against the current code (e.g. it
     * references a compute instance that no longer exists). Otherwise keeps
     * the stored copy so user edits survive across reloads.
     */
    seedFromProfile(profileId, defaultWorkflowId) {
        const stored      = readStorage(STORAGE_KEY);
        const seededFrom  = localStorage.getItem(SEEDED_FROM_KEY);
        const sameProfile = profileId && seededFrom === profileId;

        // Look up the canonical preset so we can compare its version against
        // the stored copy. When a profile bumps `version`, every browser that
        // has an older cached workflow re-seeds on next load -- otherwise
        // stale localStorage masks profile updates.
        const presetSeed = runtimePresets.get(defaultWorkflowId)
                        ?? runtimePresets.values().next().value
                        ?? FALLBACK_WORKFLOW;

        if (stored && sameProfile) {
            try {
                validateDef(stored);
                validateInstanceRefs(stored);
                // Re-seed when the preset has been bumped past the stored
                // version. When either side has no version, keep the
                // stored copy so manual user edits survive.
                const storedV = Number(stored.version);
                const presetV = Number(presetSeed.version);
                if (Number.isFinite(storedV) && Number.isFinite(presetV)
                    && stored.id === presetSeed.id
                    && presetV > storedV) {
                    console.info(`[workflow-store] reseeding "${stored.id}" v${storedV} -> v${presetV}`);
                } else {
                    return;
                }
            } catch (e) {
                console.warn('[workflow-store] stored workflow invalid, reseeding:', e.message);
            }
        }

        activeDef = clone(presetSeed);
        registerInlineInstancesFromDef(activeDef);
        writeStorage(STORAGE_KEY, activeDef);
        if (profileId) localStorage.setItem(SEEDED_FROM_KEY, profileId);
        emit();
    },

    /** Wipe the persisted workflow keys. Used by the boot recovery banner. */
    clearStorage() {
        for (const key of STORAGE_KEYS) {
            try { localStorage.removeItem(key); } catch {}
        }
        activeDef = null;
    },

    resetToPreset(presetId) {
        const preset = this.getPreset(presetId);
        if (!preset) throw new Error(`Unknown preset "${presetId}"`);
        return this.set(preset);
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

    saveAsPreset(id, name) {
        ensureLoaded();
        const presets = readStorage(PRESETS_KEY) ?? {};
        presets[id] = { ...clone(activeDef), id, name: name ?? id };
        writeStorage(PRESETS_KEY, presets);
    },

    deletePreset(id) {
        const presets = readStorage(PRESETS_KEY) ?? {};
        delete presets[id];
        writeStorage(PRESETS_KEY, presets);
    },

    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },

    toLiveWorkflow() {
        const def = this.get();
        return new Workflow({
            id:    def.id,
            name:  def.name,
            steps: def.steps.map(s => ({
                id:         s.id,
                label:      s.label,
                short:      s.short ?? s.label,
                stage:      s.stage ?? '',
                hideNumber: Boolean(s.hideNumber),
                badge:      s.badge ?? '',
                operations: s.operations.map(op => ({
                    id:                 op.id,
                    label:              op.label ?? op.id,
                    description:        op.description ?? '',
                    component:          op.component ?? '',
                    instanceId:         op.instanceId,
                    instance:           op.instance ?? null,
                    multiplier:         op.multiplier ?? null,
                    telemetryOverrides: op.telemetryOverrides ?? {},
                    staticTelemetry:    op.staticTelemetry ?? null,
                    awsBinding:         op.awsBinding ?? null,
                })),
            })),
        });
    },
};
