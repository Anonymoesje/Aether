const STATES = {
    checking: { cls: 'is-checking', text: 'checking' },
    ok:       { cls: 'is-ok',       text: 'connected' },
    off:      { cls: 'is-off',      text: 'not connected' },
};

const FAIL_REASONS = {
    no_api_key:      'no API key. Add one in the Credentials tab.',
    invalid_api_key: 'API key rejected. Check it in the Credentials tab.',
    bad_response:    'reachable but returned no data.',
};

// Small red/green dot in the header showing whether Electricity Maps is
// reachable with the current key. Re-checked whenever credentials change.
export class EmStatusIndicator {
    constructor({ el, getEmApi, getHomeZone }) {
        this.el = typeof el === 'string' ? document.getElementById(el) : el;
        this.dot = this.el?.querySelector('.em-status-dot');
        this.getEmApi = getEmApi;
        this.getHomeZone = getHomeZone;
        this._token = 0;
        this._set('checking');
    }

    async refresh() {
        if (!this.el) return;
        const api = this.getEmApi?.();
        if (!api) { this._set('off'); return; }

        const token = ++this._token;
        this._set('checking');
        api.resetMode?.();

        let res;
        try {
            res = await api.status(this.getHomeZone?.() || undefined);
        } catch (err) {
            res = { ok: false, message: err?.message };
        }
        if (token !== this._token) return;

        if (res?.ok) this._set('ok', this._okDetail(res, api));
        else         this._set('off', FAIL_REASONS[res?.reason] || res?.message);
    }

    _okDetail(res, api) {
        const via = api.getMode?.() === 'proxy' ? 'via proxy' : 'direct';
        const zone = res.zone ? ` · ${res.zone}` : '';
        const gi = Number.isFinite(res.carbonIntensity) ? ` · ${Math.round(res.carbonIntensity)} gCO₂/kWh` : '';
        return `connected (${via})${zone}${gi}`;
    }

    _set(state, detail) {
        const s = STATES[state] || STATES.off;
        if (this.dot) this.dot.className = `em-status-dot ${s.cls}`;
        const label = `Electricity Maps status: ${detail || s.text}`;
        this.el?.setAttribute('title', label);
        this.el?.setAttribute('aria-label', label);
    }
}
