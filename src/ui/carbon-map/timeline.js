import { formatTime, formatAge } from './format.js';

const FETCH_TIMEOUT_MS = 120_000;

/** Slider + debounced history fetch. Time label always shows the selected instant. */
export class MapTimeline {
    constructor({ onApply }) {
        this.historyTs = null;
        this.reqId = 0;
        this.inFlight = 0;
        this.timer = null;
        this.onApply = onApply;
    }

    cancelPending() {
        clearTimeout(this.timer);
        this.timer = null;
    }

    /** Invalidate in-flight history applies (e.g. fresh live reload). */
    bumpGeneration() {
        this.reqId++;
        this._clearUpdating();
    }

    setFromSlider(value, refDate) {
        if (value >= 24) this.historyTs = null;
        else this.historyTs = new Date(refDate.getTime() - (24 - value) * 3600_000);
    }

    scheduleApply(value) {
        this.cancelPending();
        this.timer = setTimeout(() => this._run(value), 400);
    }

    async _run(value) {
        const id = ++this.reqId;
        const needsFetch = value < 24;
        if (needsFetch) this._beginFetch();
        try {
            await this.onApply(value, id);
        } finally {
            if (needsFetch) this._endFetch();
        }
    }

    _beginFetch() {
        this.inFlight++;
        if (typeof document === 'undefined') return;
        document.getElementById('cmTimeline')?.classList.add('is-updating');
        const meta = document.getElementById('cmDataSource');
        if (meta && !meta.dataset.busy) {
            meta.dataset.busy = meta.textContent;
            meta.textContent = 'updating…';
        }
    }

    _endFetch() {
        this.inFlight = Math.max(0, this.inFlight - 1);
        if (this.inFlight === 0) this._clearUpdating();
    }

    _clearUpdating() {
        this.inFlight = 0;
        if (typeof document === 'undefined') return;
        document.getElementById('cmTimeline')?.classList.remove('is-updating');
        const meta = document.getElementById('cmDataSource');
        if (meta?.dataset.busy) {
            meta.textContent = meta.dataset.busy;
            delete meta.dataset.busy;
        }
    }

    label(maxTs) {
        // `maxTs` is the timestamp on the most recent data point Electricity
        // Maps could supply, NOT the current clock time. EM's free tier
        // aggregates hourly and lags several hours for many zones, so the
        // label always shows the data's age relative to "now" to avoid
        // claiming live data when it isn't.
        if (!this.historyTs) {
            if (!maxTs) return 'Annual average';
            const age = formatAge(maxTs);
            // Just the timestamp, with the age only when the data is not
            // current. No "Latest data" / "Live" prefix.
            return age
                ? `${formatTime(maxTs, { withZone: true })} · ${age}`
                : formatTime(maxTs, { withZone: true });
        }
        const ref = maxTs ?? new Date();
        const h = Math.round((ref.getTime() - this.historyTs.getTime()) / 3600_000);
        return `${formatTime(this.historyTs, { withZone: true })} · ${h}h ago`;
    }

    isStale(id) {
        return id !== this.reqId;
    }

    static fetchTimeoutMs() {
        return FETCH_TIMEOUT_MS;
    }
}
