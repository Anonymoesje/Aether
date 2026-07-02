/**
 * Lightweight in-memory diagnostics log.
 *
 * Modules (Electricity Maps client, experiment runner, telemetry) push
 * short structured entries here. A compact debug button surfaces them so
 * data-retrieval failures are visible to a curious user without cluttering
 * the normal UI. Capped ring buffer so it never grows unbounded.
 */

const MAX = 200;
const entries = [];
const listeners = new Set();

function emit() {
    for (const fn of listeners) { try { fn(entries); } catch { /* ignore */ } }
}

export const Diagnostics = {
    /** level: 'info' | 'warn' | 'error' */
    log(level, source, message, detail) {
        entries.push({
            t: new Date().toISOString(),
            level, source,
            message: String(message ?? ''),
            detail: detail != null ? String(detail) : '',
        });
        if (entries.length > MAX) entries.splice(0, entries.length - MAX);
        emit();
    },
    info(source, message, detail)  { this.log('info', source, message, detail); },
    warn(source, message, detail)  { this.log('warn', source, message, detail); },
    error(source, message, detail) { this.log('error', source, message, detail); },

    list()  { return entries.slice(); },
    clear() { entries.length = 0; emit(); },
    counts() {
        return entries.reduce((a, e) => { a[e.level] = (a[e.level] ?? 0) + 1; return a; }, {});
    },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};

// Floating debug button and panel. Hidden by default. Enable with ?debug=1
// in the URL or localStorage.setItem('aether.debugMode', 'true').
function debugModeEnabled() {
    try {
        if (new URLSearchParams(globalThis.location?.search ?? '').get('debug') === '1') return true;
        return localStorage.getItem('aether.debugMode') === 'true';
    } catch { return false; }
}

export function mountDiagnosticsButton() {
    if (typeof document === 'undefined') return;
    if (!debugModeEnabled()) return;
    if (document.getElementById('diagBtn')) return;

    const btn = document.createElement('button');
    btn.id = 'diagBtn';
    btn.className = 'diag-btn';
    btn.type = 'button';
    btn.title = 'Diagnostics log (data retrieval, API errors)';
    btn.innerHTML = `<span class="diag-btn-icon">🐞</span><span class="diag-badge" id="diagBadge"></span>`;

    const panel = document.createElement('div');
    panel.id = 'diagPanel';
    panel.className = 'diag-panel hidden';
    panel.innerHTML = `
        <div class="diag-head">
            <span>Diagnostics</span>
            <span class="diag-head-actions">
                <button type="button" class="diag-clear" id="diagClear">Clear</button>
                <button type="button" class="diag-close" id="diagClose">✕</button>
            </span>
        </div>
        <div class="diag-list" id="diagList"></div>`;

    document.body.appendChild(btn);
    document.body.appendChild(panel);

    const list  = panel.querySelector('#diagList');
    const badge = btn.querySelector('#diagBadge');

    const render = () => {
        const all = Diagnostics.list();
        const counts = Diagnostics.counts();
        const bad = (counts.warn ?? 0) + (counts.error ?? 0);
        badge.textContent = bad > 0 ? String(bad) : '';
        badge.classList.toggle('hidden', bad === 0);
        if (panel.classList.contains('hidden')) return;
        if (!all.length) { list.innerHTML = '<div class="diag-empty">No diagnostics yet.</div>'; return; }
        list.innerHTML = all.slice().reverse().map(e => `
            <div class="diag-row diag-${e.level}">
                <span class="diag-time">${escapeHtml(e.t.slice(11, 19))}</span>
                <span class="diag-source">${escapeHtml(e.source)}</span>
                <span class="diag-msg">${escapeHtml(e.message)}${e.detail ? ` <span class="diag-detail">${escapeHtml(e.detail)}</span>` : ''}</span>
            </div>`).join('');
    };

    btn.addEventListener('click', () => {
        panel.classList.toggle('hidden');
        render();
    });
    panel.querySelector('#diagClose').addEventListener('click', () => panel.classList.add('hidden'));
    panel.querySelector('#diagClear').addEventListener('click', () => Diagnostics.clear());
    Diagnostics.onChange(render);
    render();
}

function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[c]);
}
