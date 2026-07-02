/**
 * Merges localStorage overrides over the static config and republishes the
 * result on globalThis.config. Only paths in OVERRIDABLE_PATHS are writable.
 */

const STORAGE_KEY = 'POC_CO2_CONFIG_OVERRIDES_V2';

export const OVERRIDABLE_PATHS = Object.freeze([
    'profile',

    'branding.appName',
    'branding.appNameShort',
    'branding.subtitle',
    'branding.runButton',
    'branding.docTitle',

    'apiGatewayUrl',
    'apiKey',
    'serverUrl',

    'aws.defaultRegion',
    'aws.windowSeconds',
    'aws.accessKeyId',
    'aws.secretAccessKey',
    'aws.sessionToken',

    'region.id',
    'region.location',

    'electricityMaps.apiKey',
    'electricityMaps.zone',
    'electricityMaps.baseUrl',

    // PoC-Lambda demo backend: profile-overridable so a deployment can pin
    // its own stage path and request shape without rewriting the provider.
    'pocLambda.stage',
    'pocLambda.action',
]);

let defaults = null;
let overrides = {};
const listeners = new Set();

const clone = (o) => JSON.parse(JSON.stringify(o ?? {}));

function getPath(obj, path) {
    return path.split('.').reduce((acc, seg) => (acc == null ? undefined : acc[seg]), obj);
}

function setPath(obj, path, value) {
    const segs = path.split('.');
    const last = segs.pop();
    let cur = obj;
    for (const s of segs) {
        if (cur[s] == null || typeof cur[s] !== 'object') cur[s] = {};
        cur = cur[s];
    }
    cur[last] = value;
}

function loadFromStorage() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch { return {}; }
}

function saveToStorage() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides)); }
    catch (e) { console.warn('[runtime-config] write failed:', e); }
}

function rebuild() {
    const effective = clone(defaults);
    for (const path of OVERRIDABLE_PATHS) {
        if (Object.prototype.hasOwnProperty.call(overrides, path)) {
            setPath(effective, path, overrides[path]);
        }
    }
    globalThis.config = effective;
    listeners.forEach(fn => { try { fn(effective); } catch (e) { console.error(e); } });
}

export const RuntimeConfig = {
    apply() {
        if (defaults == null) defaults = Object.freeze(clone(globalThis.config ?? {}));
        overrides = loadFromStorage();
        rebuild();
    },

    getDefault(path)   { return getPath(defaults, path); },
    getEffective(path) { return getPath(globalThis.config, path); },
    isOverridden(path) { return Object.prototype.hasOwnProperty.call(overrides, path); },

    setOverride(path, value) {
        if (!OVERRIDABLE_PATHS.includes(path)) {
            console.warn(`[runtime-config] path "${path}" is not overridable`);
            return;
        }
        if (value == null || value === '') delete overrides[path];
        else overrides[path] = value;
        saveToStorage();
        rebuild();
    },

    clearOverride(path) { this.setOverride(path, null); },

    clearAll() {
        overrides = {};
        saveToStorage();
        rebuild();
    },

    getOverrides() { return { ...overrides }; },
    onChange(fn)   { listeners.add(fn); return () => listeners.delete(fn); },
};
