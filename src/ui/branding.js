/**
 * UI labels resolved from layered overrides:
 * BRAND_DEFAULTS, active profile, globalThis.config.branding, localStorage.
 * applyBranding(...layers) merges in order and updates every [data-brand] node.
 * The appName slot wraps its accent word in a <span> for highlight styling.
 */

export const BRAND_DEFAULTS = Object.freeze({
    appName:       'Aether Workbench',
    appNameShort:  'Aether Workbench',
    subtitle:      'MULTI-MODEL CARBON ATTRIBUTION FOR CLOUD-HOSTED WORKFLOWS',
    runButton:     'RUN WORKFLOW',
    runButtonBusy: 'PROCESSING…',
    flowName:      'Workflow',
    docTitle:      'Aether Workbench',
});

const STYLED_KEYS = new Set(['appName']);

let resolved = { ...BRAND_DEFAULTS };

export function applyBranding(...layers) {
    resolved = layers.reduce((acc, layer) => ({ ...acc, ...stripEmpty(layer) }), { ...BRAND_DEFAULTS });

    if (typeof document === 'undefined') return resolved;

    document.title = resolved.docTitle;
    // Optional profile theme: CSS custom properties layered over the
    // defaults in tokens.css, so an organization can restyle the app
    // from its profile without touching the stylesheets.
    for (const [prop, value] of Object.entries(resolved.theme ?? {})) {
        document.documentElement.style.setProperty(prop, value);
    }
    document.querySelectorAll('[data-brand]').forEach(el => {
        const key = el.dataset.brand;
        if (!(key in resolved)) return;
        if (STYLED_KEYS.has(key)) {
            el.innerHTML = renderTitle(resolved[key]);
        } else {
            el.textContent = resolved[key];
        }
    });
    return resolved;
}

export function getBranding() { return { ...resolved }; }
export function getBrand(key) { return resolved[key] ?? BRAND_DEFAULTS[key]; }

/** Wraps the title's accent word in a <span> for primary-color highlight. */
export function renderTitle(title) {
    const words = String(title).trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return '';
    if (words.length === 1) return escapeHtml(words[0]);

    const accentIndex = words.length === 2
        ? 1
        : Math.floor((words.length - 1) / 2);

    return words
        .map((word, i) => i === accentIndex
            ? `<span>${escapeHtml(word)}</span>`
            : escapeHtml(word))
        .join(' ');
}

function stripEmpty(obj) {
    return Object.fromEntries(
        Object.entries(obj ?? {}).filter(([k, v]) =>
            (typeof v === 'string' && v.trim())
            || (k === 'theme' && v && typeof v === 'object')),
    );
}

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[c]);
}
