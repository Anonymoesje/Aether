/**
 * Carbon map tab — live Electricity Maps data over country polygons.
 */

import { RunHistory } from '../../data/run-history.js';
import { ISO_A3_TO_A2, dataZoneForIso, primaryIsoForDataZone, zoneDisplayName } from '../../data/carbon-intensity-fallback.js';

import { AWS_REGIONS, BASE_MAPS, COUNTRIES_GEOJSON } from './constants.js';
import { createEmApi } from './em-api.js';
import { escapeHtml, shortenName } from './format.js';
import { IntensityStore } from './intensity-store.js';
import { intensityColour } from './ramp.js';
import { MapTimeline } from './timeline.js';
import { carbonMapTemplate } from './template.js';
import { renderZoneDetail } from './zone-detail.js';
import { Diagnostics } from '../diagnostics.js';

export class CarbonMapView {
    constructor({ getHomeZone, getHomeIntensity, getServerUrl, getEmApiKey, getPue } = {}) {
        this.root = document.getElementById('carbonMapRoot');
        this.getHomeZone = getHomeZone ?? (() => null);
        this.getHomeIntensity = getHomeIntensity ?? (() => 350);
        this.getServerUrl = getServerUrl ?? (() => 'http://localhost:3001');
        this.getEmApiKey = getEmApiKey ?? (() => '');
        this.getPue = getPue ?? (() => 1);
        // Relocation model for the comparison panel: whole infrastructure
        // moves the always-on cluster too, workload moves just one run.
        this._relocationMode = 'whole';

        this.store = new IntensityStore();
        this.em = createEmApi(() => this.getServerUrl(), () => this.getEmApiKey());
        this.timeline = new MapTimeline({
            onApply: (value, id) => this._applyTimeline(value, id),
        });

        this._mounted = false;
        this._map = null;
        this._geoLayer = null;
        this._baseTile = null;
        this._underlayTile = null;
        this._labelLayer = null;
        this._awsLayer = null;
        this._tooltip = null;

        this._selectedRunId = null;
        this._highlightIso = null;
        this._selectedDataZone = null;
        this._lastClickedName = null;
        this._activeMode = null;
        this._baseMap = 'dark';
        this._showLabels = false;
        this._showNumbers = false;
        this._showAwsMarkers = true;
        this._showHeatmap = true;
        this._rankByRenewable = false;   // greenest ranking metric toggle
        this._numberLayer = null;
        this._zoneLevels = new Map();
        this._powerMix   = new Map();
        // True while a flyTo/flyToBounds animation is running. The map pane
        // shifts under a stationary cursor during the animation, which fires
        // mouseover/mouseout on polygons the user never moved onto. Without
        // this guard the polygon that ends up under the cursor gains the
        // white hover outline that is visually identical to the selection
        // outline, so the OLD selection appears to persist.
        this._panning = false;
        this._hoveredLayer = null;
        this._historyAbort = null;
    }

    _selectZone(dataZone, countryName, { iso } = {}) {
        const resolvedIso = iso ?? primaryIsoForDataZone(dataZone) ?? (dataZone?.length === 2 ? dataZone : null);
        this._highlightIso = resolvedIso;
        this._selectedDataZone = dataZone ?? dataZoneForIso(resolvedIso);
        this._lastClickedName = countryName
            ?? (resolvedIso ? zoneDisplayName(resolvedIso) : zoneDisplayName(this._selectedDataZone));
        this._activeMode = null;
        this._renderDetail();
        this._refreshQuickPick();   // reflect the selection in the Jump-to dropdown
        if (this._selectedDataZone) {
            this._fetchZoneLevel(this._selectedDataZone);
            this._fetchPowerMix(this._selectedDataZone);
        }
    }

    // Cache key for the power-mix store. Electricity Maps publishes power
    // breakdown hourly, so we key by zone and hour.
    _powerMixKey(dataZone, historyTs) {
        if (!historyTs) return `${dataZone}@latest`;
        const ts = historyTs instanceof Date ? historyTs.getTime() : Number(historyTs);
        const hour = Math.floor(ts / 3600_000) * 3600_000;
        return `${dataZone}@${hour}`;
    }

    async _fetchPowerMix(dataZone) {
        // Power breakdown matches the active timeline timestamp so the
        // renewable share reflects the same hour as the carbon intensity.
        if (!this.em.hasKey()) return;
        const historyTs = this.timeline?.historyTs ?? null;
        const key = this._powerMixKey(dataZone, historyTs);
        if (this._powerMix.has(key)) return;
        this._powerMix.set(key, null);
        try {
            const mix = historyTs
                ? await this.em.fetchPowerBreakdownAt(dataZone, historyTs.getTime?.() ?? historyTs)
                : await this.em.fetchPowerBreakdown(dataZone);
            if (mix) {
                this._powerMix.set(key, mix);
                if (this._selectedDataZone === dataZone) this._renderDetail();
            }
        } catch { /* optional enrichment */ }
    }

    async _fetchZoneLevel(dataZone) {
        if (!this.em.hasKey() || this._zoneLevels.has(dataZone)) return;
        try {
            const json = await this.em.fetchLevel(dataZone);
            if (json?.level) {
                this._zoneLevels.set(dataZone, json.level);
                if (this._selectedDataZone === dataZone) this._renderDetail();
            }
        } catch { /* optional enrichment */ }
    }

    onNewRun() {
        if (this._mounted) this._refreshRunSelect();
    }

    reloadData() {
        // A new API key may have been entered, so re-probe the connection
        // mode instead of reusing the cached one.
        this.em.resetMode();
        if (this._mounted) this._loadData();
    }

    render() {
        if (!this.root) return;
        if (!this._mounted) this._mount();
        this._refreshRunSelect();
        this._refreshHomeChip();
        this._refreshQuickPick();
        // Resize and re-apply colours on show. The panel is hidden until
        // selected, so the first paint can land before the map has a size.
        requestAnimationFrame(() => {
            this._map?.invalidateSize();
            this._restyleAll();
        });
    }

    _mount() {
        this.root.innerHTML = carbonMapTemplate();
        this._mounted = true;
        this._bindHandlers();
        this._initMap();
        this._loadGeometry();
        this._loadData();
        this._refreshPillTooltips();
        this._syncTimeLabel();
    }

    _bindHandlers() {
        const $ = (id) => document.getElementById(id);
        $('cmRunSelect')?.addEventListener('change', (e) => {
            this._selectedRunId = e.target.value || null;
            this._renderDetail();
        });
        $('cmRunClear')?.addEventListener('click', () => {
            this._selectedRunId = null;
            $('cmRunSelect').value = '';
            this._renderDetail();
        });
        $('cmLayers')?.addEventListener('click', () => $('cmLayersPanel')?.classList.toggle('hidden'));
        $('cmTogLabels')?.addEventListener('change', (e) => {
            this._showLabels = e.target.checked;
            // Redraw both so the number layer keeps the right stacked
            // offset when names are toggled on.
            this._redrawLabels();
            this._redrawNumbers();
        });
        $('cmTogNumbers')?.addEventListener('change', (e) => {
            this._showNumbers = e.target.checked;
            this._redrawNumbers();
            this._redrawLabels();
        });
        $('cmTogAws')?.addEventListener('change', (e) => {
            this._showAwsMarkers = e.target.checked;
            this._redrawAwsLayer();
        });
        $('cmTogHeatmap')?.addEventListener('change', (e) => {
            this._showHeatmap = e.target.checked;
            this._restyleAll();
            this._redrawAwsLayer();
            this.root.querySelector('.cm-legend')?.classList.toggle('hidden', !this._showHeatmap);
        });
        document.querySelectorAll('input[name="cmBase"]').forEach((r) => {
            r.addEventListener('change', (e) => {
                this._baseMap = e.target.value;
                this._redrawBaseMap();
            });
        });
        document.querySelectorAll('input[name="cmReloc"]').forEach((r) => {
            r.addEventListener('change', (e) => {
                this._relocationMode = e.target.value;
                this._renderDetail();
            });
        });
        $('cmZoomIn')?.addEventListener('click', () => this._map?.zoomIn());
        $('cmZoomOut')?.addEventListener('click', () => this._map?.zoomOut());
        $('cmFullscreen')?.addEventListener('click', () => this._toggleFullscreen());
        document.addEventListener('fullscreenchange', () => setTimeout(() => this._map?.invalidateSize(), 100));
        $('cmGreenestWorld')?.addEventListener('click', () => this._setMode('world'));
        $('cmGreenestEU')?.addEventListener('click', () => this._setMode('eu'));
        $('cmHomeZone')?.addEventListener('click', () => this._setMode('home'));
        $('cmRenewableToggle')?.addEventListener('click', () => this._toggleRenewableRanking());
        $('cmClearSel')?.addEventListener('click', () => this._clearSelection());
        $('cmQuickPick')?.addEventListener('change', (e) => this._onQuickPick(e.target.value));
        $('cmTimeSlider')?.addEventListener('input', (e) => this._onTimeSlide(Number(e.target.value)));
        $('cmTimeNow')?.addEventListener('click', () => this._resetTimeToNow());
        $('cmLegendInfo')?.addEventListener('click', (e) => {
            e.stopPropagation();
            $('cmLegendPopup')?.classList.toggle('hidden');
        });
        document.addEventListener('click', (e) => {
            const popup = $('cmLegendPopup');
            const btn = $('cmLegendInfo');
            if (!popup || popup.classList.contains('hidden')) return;
            if (popup.contains(e.target) || btn?.contains(e.target)) return;
            popup.classList.add('hidden');
        });
    }

    _refDate() {
        return this.store.maxTs ?? new Date();
    }

    _syncTimeLabel() {
        const text = this.timeline.label(this.store.maxTs);
        const src = this.store.dataSource;
        const atNow = !this.timeline.historyTs;
        const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
        set('cmTimeLabel', text);
        set('cmDataSource', src);
        set('cmTimeBadgeValue', text);
        const nowBtn = document.getElementById('cmTimeNow');
        if (nowBtn) nowBtn.disabled = atNow;
        this._syncAvgChips();
    }

    /** Refresh the world / Europe mean+median chips under the slider. */
    _syncAvgChips() {
        const el = document.getElementById('cmAvgChips');
        if (!el) return;
        const a = this.store.avgByRegion();
        const fmt = (v) => Number.isFinite(v) ? `${Math.round(v)} g` : '—';
        const chip = (label, summary) => `
            <span class="cm-avg-chip" title="${label} average and median grid intensity in gCO₂/kWh across ${summary.count} zones">
                <span class="cm-avg-chip-label">${label}</span>
                <span class="cm-avg-chip-val">avg ${fmt(summary.mean)}</span>
                <span class="cm-avg-chip-sub">med ${fmt(summary.median)}</span>
            </span>`;
        el.innerHTML = chip('World', a.world) + chip('EU', a.europe);
    }

    _resetTimeToNow() {
        this._historyAbort?.abort();
        this.timeline.cancelPending();
        this.timeline.bumpGeneration();
        const gen = this.timeline.reqId;
        this.timeline.historyTs = null;
        const slider = document.getElementById('cmTimeSlider');
        if (slider) slider.value = '24';
        this.store.restoreLatest();
        if (this.timeline.reqId !== gen) return;
        this._syncUi();
        // Refetch the latest power mix for the selection so the panel
        // re-aligns with "now" if the user had scrubbed into the past.
        if (this._selectedDataZone) this._fetchPowerMix(this._selectedDataZone);
    }

    _syncUi() {
        this._syncTimeLabel();
        this._restyleAll();
        this._redrawNumbers();
        this._refreshQuickPick();
        this._refreshPillTooltips();
        this._refreshModeButtons();
        this._renderDetail();
    }

    _onTimeSlide(value) {
        this.timeline.setFromSlider(value, this._refDate());
        this._syncTimeLabel();
        this.timeline.scheduleApply(value);
    }

    async _applyTimeline(value, reqId) {
        this._historyAbort?.abort();
        const ac = new AbortController();
        this._historyAbort = ac;
        if (value >= 24) {
            this.timeline.historyTs = null;
            this.store.restoreLatest();
        } else {
            const ts = new Date(this._refDate().getTime() - (24 - value) * 3600_000);
            this.timeline.historyTs = ts;
            await this.store.loadHistory(
                this.em,
                ts,
                () => this.timeline.isStale(reqId) || ac.signal.aborted,
                { signal: ac.signal, timeoutMs: MapTimeline.fetchTimeoutMs() },
            );
        }
        if (this.timeline.isStale(reqId) || ac.signal.aborted) return;
        this._syncUi();
        // After the carbon-intensity layer settles on the new timestamp,
        // refetch the power mix for the selected zone at that same hour so
        // the renewable share in the detail panel matches.
        if (this._selectedDataZone) this._fetchPowerMix(this._selectedDataZone);
    }

    async _loadData() {
        this._historyAbort?.abort();
        this.timeline.cancelPending();
        this.timeline.bumpGeneration();
        const loadGen = this.timeline.reqId;
        const slider = document.getElementById('cmTimeSlider');
        const slideVal = slider ? Number(slider.value) : 24;
        await this.store.loadLive(this.em, this.getHomeZone());
        if (this.timeline.reqId !== loadGen) return;
        if (slideVal < 24) {
            this.timeline.setFromSlider(slideVal, this._refDate());
            await this._applyTimeline(slideVal, loadGen);
            return;
        }
        this.timeline.historyTs = null;
        this.store.restoreLatest();
        this._syncUi();
    }

    _timeLabel() {
        return this.timeline.label(this.store.maxTs);
    }

    _refreshQuickPick() {
        const sel = document.getElementById('cmQuickPick');
        if (!sel) return;
        const home = this.getHomeZone();
        const greenest = this._greenest({ limit: 5 });
        const dirtiest = this.store.ranked({ limit: 5, dirtiest: true });
        const when = this._timeLabel();
        const opts = ['<option value="">— pick a zone —</option>'];
        // Reflect the currently-selected zone so the dropdown shows what
        // you last clicked instead of resetting to "pick a zone". If that
        // zone is not already one of the listed options, add it here.
        const selZone = this._selectedDataZone;
        const listed = new Set([home, ...AWS_REGIONS.map(r => r.zone),
            ...greenest.map(([z]) => z), ...dirtiest.map(([z]) => z)].filter(Boolean));
        if (selZone && !listed.has(selZone)) {
            opts.push(`<optgroup label="Selected"><option value="zone:${selZone}">${escapeHtml(zoneDisplayName(selZone))}</option></optgroup>`);
        }
        if (home) {
            opts.push(`<optgroup label="Home"><option value="zone:${home}">⌂ ${escapeHtml(zoneDisplayName(home))}</option></optgroup>`);
        }
        opts.push('<optgroup label="AWS regions">');
        for (const r of AWS_REGIONS) {
            const g = this.store.byZone.get(r.zone)?.g;
            const gtxt = Number.isFinite(g) ? `${Math.round(g)} g` : '—';
            opts.push(`<option value="zone:${r.zone}">${r.id} · ${r.city} (${gtxt})</option>`);
        }
        const greenLabel = this._rankByRenewable && this.store.hasRenewableData() ? 'most renewable' : when;
        opts.push(`</optgroup><optgroup label="Greenest · ${escapeHtml(greenLabel)}">`);
        for (const [z, v] of greenest) {
            const tag = this._rankByRenewable && Number.isFinite(v.renewablePct)
                ? `${Math.round(v.renewablePct)}% ren`
                : (Number.isFinite(v.g) ? `${Math.round(v.g)} g` : '—');
            opts.push(`<option value="zone:${z}">${escapeHtml(zoneDisplayName(z))} · ${tag}</option>`);
        }
        opts.push(`</optgroup><optgroup label="Dirtiest · ${escapeHtml(when)}">`);
        for (const [z, v] of dirtiest) {
            opts.push(`<option value="zone:${z}">${escapeHtml(zoneDisplayName(z))} · ${Math.round(v.g)} g</option>`);
        }
        opts.push('</optgroup>');
        sel.innerHTML = opts.join('');
        // Show the active zone as the selected option.
        sel.value = selZone ? `zone:${selZone}` : '';
    }

    _onQuickPick(value) {
        if (!value) return;
        const i = value.indexOf(':');
        if (i < 0) return;
        const zone = value.slice(i + 1);
        this._selectZone(zone, zoneDisplayName(zone));
        requestAnimationFrame(() => this._panToZone(zone));
        this._restyleAll();
        this._refreshModeButtons();
        // Keep the dropdown showing the chosen zone (do not reset to the
        // placeholder), so it reflects the current selection.
        this._refreshQuickPick();
    }

    _setMode(mode) {
        this._activeMode = mode;
        // Defer the pan so _restyleAll commits the new selection styles
        // before the flyTo animation starts GPU-compositing the SVG.
        let panTarget = null;
        if (mode === 'world' || mode === 'eu') {
            const pick = this._greenest({ euOnly: mode === 'eu', limit: 1 })[0];
            if (pick) {
                this._selectZone(pick[0], zoneDisplayName(pick[0]));
                panTarget = pick[0];
            }
        } else if (mode === 'home') {
            const home = this.getHomeZone();
            if (home) {
                this._selectZone(home, zoneDisplayName(home));
                panTarget = home;
            }
        }
        this._restyleAll();
        if (panTarget) this._panToZone(panTarget);
        this._refreshModeButtons();
    }

    /** Greenest ranking, by lowest carbon (default) or highest renewable. */
    _greenest(opts = {}) {
        if (this._rankByRenewable && this.store.hasRenewableData()) {
            return this.store.rankedByRenewable(opts);
        }
        return this.store.ranked(opts);
    }

    // Switch the greenest ranking between lowest carbon and most renewable.
    // The renewable view needs the power mix, fetched once on first enable.
    async _toggleRenewableRanking() {
        const btn = document.getElementById('cmRenewableToggle');
        const next = !this._rankByRenewable;
        if (next && !this.store.hasRenewableData()) {
            if (!this.em.hasKey()) {
                Diagnostics.warn('carbon-map', 'Renewable ranking needs an Electricity Maps key.');
                return;
            }
            if (btn) { btn.disabled = true; btn.textContent = 'Loading power mix…'; }
            try {
                const results = await this.em.fetchAllPowerBreakdown();
                this.store.applyPowerMix(results);
            } catch (err) { Diagnostics.warn('carbon-map', 'Power mix fetch failed', err.message); }
            if (btn) btn.disabled = false;
            if (!this.store.hasRenewableData()) {
                if (btn) btn.textContent = 'Rank: lowest carbon';
                Diagnostics.warn('carbon-map', 'Could not load the power mix for ranking.');
                return;
            }
        }
        this._rankByRenewable = next;
        if (btn) {
            btn.textContent = next ? 'Rank: most renewable' : 'Rank: lowest carbon';
            btn.setAttribute('aria-pressed', next ? 'true' : 'false');
            btn.classList.toggle('is-active', next);
        }
        this._refreshQuickPick();
        this._refreshPillTooltips();
    }

    _clearSelection() {
        this._highlightIso = null;
        this._selectedDataZone = null;
        this._activeMode = null;
        this._syncUi();
    }

    _refreshModeButtons() {
        const active = { world: 'cmGreenestWorld', eu: 'cmGreenestEU', home: 'cmHomeZone' };
        for (const [mode, id] of Object.entries(active)) {
            document.getElementById(id)?.classList.toggle('is-active', this._activeMode === mode);
        }
        document.getElementById('cmClearSel')?.classList.toggle('hidden', !this._highlightIso);
        this._refreshPillTooltips();
    }

    _refreshPillTooltips() {
        const when = this._timeLabel();
        const renew = this._rankByRenewable && this.store.hasRenewableData();
        const metricLabel = renew ? 'most renewable' : `lowest carbon · ${when}`;
        const worldList = this._greenest({ limit: 3 });
        const euList    = this._greenest({ euOnly: true, limit: 3 });

        // Each row shows both views: a carbon ranking also surfaces the
        // renewable share, and a renewable ranking also surfaces the
        // carbon-free share. The secondary figure needs the power mix, so
        // fetch it lazily for just these few zones when missing.
        this._ensureRenewableFor([...worldList, ...euList].map(([z]) => z));

        const row = (popId, title, list) => {
            const el = document.getElementById(popId);
            if (!el) return;
            if (!list.length) { el.innerHTML = '<div class="cm-pop-empty">No data for this time</div>'; return; }
            const rows = list.map(([z, v]) => {
                const mix     = this.store.renewableByZone.get(z);
                const carbon  = Number.isFinite(v.g) ? `${Math.round(v.g)} g` : '—';
                const ren     = mix && Number.isFinite(mix.renewablePct)  ? `${Math.round(mix.renewablePct)}% ren` : '';
                const cf      = mix && Number.isFinite(mix.carbonFreePct) ? `${Math.round(mix.carbonFreePct)}% CF` : '';
                const primary   = renew ? (ren || carbon) : carbon;
                const secondary = renew ? cf : ren;
                return `
                <div class="cm-pop-row">
                    <span class="cm-pop-dot" style="background:${intensityColour(v.g)}"></span>
                    <span class="cm-pop-name">${escapeHtml(zoneDisplayName(z))}</span>
                    <strong class="cm-pop-g">${primary}</strong>
                    ${secondary ? `<span class="cm-pop-sub">${secondary}</span>` : ''}
                </div>`;
            }).join('');
            el.innerHTML = `<div class="cm-pop-head">${escapeHtml(title)}</div>${rows}`;
        };
        row('cmGreenestWorldPop', `Greenest worldwide · ${metricLabel}`, worldList);
        row('cmGreenestEUPop', `Greenest in Europe · ${metricLabel}`, euList);
    }

    // Fetch the power mix for the few zones shown in the greenest lists so
    // each row can show both the carbon and the renewable figure.
    async _ensureRenewableFor(zones) {
        if (!this.em.hasKey()) return;
        const missing = [...new Set(zones)].filter(z => z && !this.store.renewableByZone.has(z));
        if (!missing.length || this._mixFetchInFlight) return;
        this._mixFetchInFlight = true;
        try {
            const results = await this.em.fetchAllPowerBreakdown(missing);
            this.store.applyPowerMix(results);
        } catch { /* leave annotations blank */ }
        finally { this._mixFetchInFlight = false; }
        // Re-render with the new figures. Everything requested is now
        // cached, so this second pass will not trigger another fetch.
        this._refreshPillTooltips();
        this._refreshQuickPick();
    }

    _refreshHomeChip() {
        const btn = document.getElementById('cmHomeZone');
        const label = document.getElementById('cmHomeZoneLabel');
        if (!btn || !label) return;
        const zone = this.getHomeZone();
        if (!zone) { label.textContent = 'Home not set'; btn.disabled = true; return; }
        const name = zoneDisplayName(zone);
        label.textContent = `Home — ${name.length > 22 ? name.replace(/\(.*?\)/, '').trim() : name}`;
        btn.disabled = false;
    }

    _refreshRunSelect() {
        const sel = document.getElementById('cmRunSelect');
        if (!sel) return;
        const runs = RunHistory.list();
        sel.innerHTML = ['<option value="">— select a previous run —</option>']
            .concat(runs.map((r) => `<option value="${r.id}">${escapeHtml(r.label)}</option>`))
            .join('');
        if (this._selectedRunId) sel.value = this._selectedRunId;
        this._renderDetail();
    }

    /* ─── Leaflet ─────────────────────────────────────────────── */

    async _initMap() {
        await this._ensureLeaflet();
        const L = globalThis.L;
        this._map = L.map(document.getElementById('cmMap'), {
            zoomControl: false, attributionControl: false,
            minZoom: 2, maxZoom: 7, worldCopyJump: true,
        }).setView([30, 10], 2);
        this._addBaseTile();
        this._tooltip = L.tooltip({ direction: 'auto', sticky: true, opacity: 0.95, className: 'cm-tip' });
        this._redrawAwsLayer();
    }

    async _ensureLeaflet() {
        if (globalThis.L) return;
        await new Promise((resolve, reject) => {
            const css = document.createElement('link');
            css.rel = 'stylesheet';
            css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
            document.head.appendChild(css);
            const s = document.createElement('script');
            s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
            s.onload = resolve;
            s.onerror = () => reject(new Error('Leaflet failed to load'));
            document.head.appendChild(s);
        });
    }

    _addBaseTile() {
        const L = globalThis.L;
        if (this._underlayTile) { this._map.removeLayer(this._underlayTile); this._underlayTile = null; }
        if (this._baseTile) { this._map.removeLayer(this._baseTile); this._baseTile = null; }
        if (this._baseMap === 'satellite') {
            this._underlayTile = L.tileLayer(BASE_MAPS.dark.url, { ...BASE_MAPS.dark.opts, opacity: 0.4 }).addTo(this._map);
        }
        const cfg = BASE_MAPS[this._baseMap] || BASE_MAPS.dark;
        this._baseTile = L.tileLayer(cfg.url, cfg.opts).addTo(this._map);
    }

    _redrawBaseMap() {
        document.getElementById('cmMap')?.classList.add('cm-map-switching');
        this._addBaseTile();
        this._restyleAll();
        setTimeout(() => document.getElementById('cmMap')?.classList.remove('cm-map-switching'), 600);
    }

    async _loadGeometry() {
        await this._ensureLeaflet();
        const L = globalThis.L;
        if (!this._countriesGeoJson) {
            this._countriesGeoJson = await (await fetch(COUNTRIES_GEOJSON)).json();
        }
        this._geoLayer = L.geoJSON(this._countriesGeoJson, {
            style: (f) => this._featureStyle(f),
            onEachFeature: (f, layer) => this._wireFeature(f, layer),
        }).addTo(this._map);
        this._refreshQuickPick();
    }

    _isoOf(feature) {
        const p = feature?.properties ?? {};
        const valid = (v) => typeof v === 'string' && v.length === 2 && v !== '-9';
        if (valid(p.ISO_A2)) return p.ISO_A2;
        if (valid(p.ISO_A2_EH)) return p.ISO_A2_EH;
        const a3 = ISO_A3_TO_A2[p.ISO_A3] ?? ISO_A3_TO_A2[p.ISO_A3_EH ?? p.ADM0_A3];
        return valid(a3) ? a3 : null;
    }

    _zoneOf(feature) {
        return this._isoOf(feature);
    }

    _featureStyle(feature) {
        const iso = this._isoOf(feature);
        const dataZone = iso ? dataZoneForIso(iso) : null;
        const g = dataZone ? this.store.byZone.get(dataZone)?.g : null;
        const hasData = Number.isFinite(g);
        // No-data countries get a visible neutral grey so they read as
        // unknown rather than as a black hole in the map.
        const fill = hasData ? intensityColour(g) : '#4a545c';
        const homeZone = this.getHomeZone();
        const isHome = iso && (iso === homeZone || dataZone === homeZone);
        const selected = iso && iso === this._highlightIso;
        const baseFill = this._baseMap === 'satellite' ? 0.72 : 1;
        // dashArray is always set explicitly. Leaflet's setStyle() does a
        // property-wise merge, not a replace -- without an explicit null
        // here, a polygon that was once home/selected (with dashArray
        // '6,4' or '8,4') kept its dashed outline forever in Safari,
        // showing as a phantom selection.
        const style = {
            color: 'rgba(0,0,0,0.55)', weight: 0.6, opacity: 1,
            fillColor: this._showHeatmap ? fill : 'transparent',
            fillOpacity: this._showHeatmap ? (hasData ? baseFill : 0.45) : 0,
            dashArray: null,
        };
        if (isHome) { style.color = '#1ed29a'; style.weight = 4; style.dashArray = '6,4'; }
        if (selected && !isHome) { style.color = '#fff'; style.weight = 4; style.dashArray = null; }
        if (selected && isHome) { style.color = '#1ed29a'; style.weight = 5; style.dashArray = '8,4'; }
        return style;
    }

    _restyleAll() {
        if (!this._geoLayer) return;
        this._geoLayer.eachLayer((l) => l.setStyle(this._featureStyle(l.feature)));
        this._geoLayer.eachLayer((l) => {
            const iso = this._isoOf(l.feature);
            const dataZone = iso ? dataZoneForIso(iso) : null;
            const homeZone = this.getHomeZone();
            if (iso && (iso === this._highlightIso || iso === homeZone || dataZone === homeZone)) {
                l.bringToFront?.();
            }
        });
    }

    _wireFeature(feature, layer) {
        const name = feature?.properties?.NAME ?? feature?.properties?.ADMIN ?? 'Unknown';
        const iso = this._isoOf(feature);
        const dataZone = iso ? dataZoneForIso(iso) : null;
        layer.on('mouseover', (e) => {
            // Ignore pan-induced mouseover. The map pane shifts under a
            // stationary cursor during a flyTo animation, which would
            // otherwise paint a spurious white outline on whichever polygon
            // ends up under the cursor and read as a phantom selection.
            if (this._panning) return;
            this._hoveredLayer = layer;
            const base = this._featureStyle(feature);
            // Hover uses a cool accent rather than pure white so it cannot
            // be confused with the selected style (which is pure #fff).
            layer.setStyle({ ...base, color: '#7fdfff', weight: Math.max(base.weight, 1.8) });
            const g = dataZone ? this.store.byZone.get(dataZone)?.g : null;
            const tip = Number.isFinite(g) ? `${Math.round(g)} gCO₂/kWh` : 'no data';
            this._tooltip.setLatLng(e.latlng).setContent(
                `<div class="cm-tip-name">${escapeHtml(name)}</div><div class="cm-tip-int">${tip}</div>`,
            ).addTo(this._map);
        });
        layer.on('mousemove', (e) => {
            if (this._panning) return;
            this._tooltip.setLatLng(e.latlng);
        });
        layer.on('mouseout', () => {
            if (this._hoveredLayer === layer) this._hoveredLayer = null;
            layer.setStyle(this._featureStyle(feature));
            this._map.closeTooltip(this._tooltip);
        });
        layer.on('click', () => {
            if (!iso) return;
            const dataZone = dataZoneForIso(iso);
            this._selectZone(dataZone, name, { iso });
            // Restyle BEFORE the pan. The browser GPU-composites the SVG
            // layer during a flyTo animation, so attribute changes made
            // AFTER the pan starts only show up when the animation ends
            // and the layer re-rasterises. Committing the styles first
            // means the previous selection's white outline disappears
            // immediately rather than ~0.5 seconds later.
            this._restyleAll();
            this._panToZone(dataZone);
            this._refreshModeButtons();
        });
    }

    _mapFocusPadding() {
        const L = globalThis.L;
        const detail = document.getElementById('cmDetail');
        const rightPad = detail && !detail.classList.contains('hidden') ? 360 : 56;
        return {
            paddingTopLeft: L.point(72, 72),
            paddingBottomRight: L.point(rightPad, 72),
        };
    }

    _flyToFocus(lat, lng, maxZoom = 5) {
        const L = globalThis.L;
        if (!this._map) return;
        const ll = L.latLng(lat, lng);
        this._beginPan();
        this._map.flyToBounds(ll.toBounds(140000), {
            ...this._mapFocusPadding(),
            maxZoom,
            duration: 0.5,
        });
    }

    _flyToBounds(bounds, maxZoom = 5) {
        if (!this._map) return;
        this._beginPan();
        this._map.flyToBounds(bounds, {
            ...this._mapFocusPadding(),
            maxZoom,
            duration: 0.5,
        });
    }

    /**
     * Bracket a flyTo animation with a panning flag, then snap every
     * polygon back to its canonical style on moveend. This neutralises any
     * mouseout that fired mid-animation while still suppressing the
     * spurious white-hover that would otherwise appear under the cursor.
     */
    _beginPan() {
        if (!this._map) return;
        this._panning = true;
        this._map.closeTooltip?.(this._tooltip);
        this._map.once('moveend', () => {
            this._panning = false;
            // If something was marked hovered before the pan started, clear
            // it. The cursor has almost certainly moved off it by the time
            // the animation ends.
            this._hoveredLayer = null;
            this._restyleAll();
        });
    }

    _panToZone(dataZone) {
        if (!this._map || !dataZone) return;
        const aws = AWS_REGIONS.find((r) => r.zone === dataZone);
        if (aws) {
            this._flyToFocus(aws.lat, aws.lng, 5);
            return;
        }
        const iso = primaryIsoForDataZone(dataZone) ?? (dataZone.length === 2 ? dataZone : null);
        if (!iso || !this._geoLayer) return;
        let target = null;
        this._geoLayer.eachLayer((l) => {
            if (this._isoOf(l.feature) === iso) target = l;
        });
        if (target) this._flyToBounds(target.getBounds(), iso === dataZone ? 5 : 4);
    }

    _redrawLabels() {
        const L = globalThis.L;
        if (this._labelLayer) { this._labelLayer.remove(); this._labelLayer = null; }
        if (!this._showLabels || !this._geoLayer) return;
        this._labelLayer = L.layerGroup();
        this._geoLayer.eachLayer((layer) => {
            const p = layer.feature?.properties ?? {};
            const raw = p.NAME ?? p.ADMIN;
            if (!raw) return;
            const center = Number.isFinite(p.LABEL_X)
                ? L.latLng(p.LABEL_Y, p.LABEL_X)
                : layer.getBounds().getCenter();
            const cls = 'cm-country-label' + (this._showNumbers ? ' cm-stacked' : '');
            L.marker(center, {
                interactive: false,
                icon: L.divIcon({ className: cls, html: `<span>${escapeHtml(shortenName(raw))}</span>`, iconSize: [1, 1], iconAnchor: [0, 0] }),
            }).addTo(this._labelLayer);
        });
        this._labelLayer.addTo(this._map);
    }

    /**
     * Numerical intensity overlay — small "296 g" pills rendered at each
     * country's LABEL_X/Y. Toggled independently of country names so the
     * user can show numbers without names (the standard Electricity Maps
     * look at certain zoom levels).
     */
    _redrawNumbers() {
        const L = globalThis.L;
        // Belt-and-braces teardown: clear every child marker individually,
        // then remove the group itself. Some Leaflet builds in some browsers
        // don't recurse on layerGroup.remove() and orphaned divIcons
        // remained visible. This works regardless.
        if (this._numberLayer) {
            this._numberLayer.eachLayer?.((m) => this._map?.removeLayer(m));
            this._numberLayer.clearLayers?.();
            this._numberLayer.remove();
            this._numberLayer = null;
        }
        if (!this._showNumbers || !this._geoLayer) return;
        this._numberLayer = L.layerGroup();
        this._geoLayer.eachLayer((layer) => {
            const p = layer.feature?.properties ?? {};
            const iso = this._isoOf(layer.feature);
            if (!iso) return;
            const dataZone = dataZoneForIso(iso);
            const g = dataZone ? this.store.byZone.get(dataZone)?.g : null;
            if (!Number.isFinite(g)) return;
            const center = Number.isFinite(p.LABEL_X)
                ? L.latLng(p.LABEL_Y, p.LABEL_X)
                : layer.getBounds().getCenter();
            const cls = 'cm-country-number' + (this._showLabels ? ' cm-stacked' : '');
            L.marker(center, {
                interactive: false,
                icon: L.divIcon({
                    className: cls,
                    html: `<span>${Math.round(g)}</span>`,
                    iconSize: [1, 1], iconAnchor: [0, 0],
                }),
            }).addTo(this._numberLayer);
        });
        this._numberLayer.addTo(this._map);
    }

    _redrawAwsLayer() {
        const L = globalThis.L;
        if (this._awsLayer) { this._awsLayer.remove(); this._awsLayer = null; }
        if (!this._showAwsMarkers || !this._map) return;
        this._awsLayer = L.layerGroup();
        for (const r of AWS_REGIONS) {
            const g = this.store.byZone.get(r.zone)?.g;
            const intensityTxt = Number.isFinite(g) ? `${Math.round(g)} gCO₂eq/kWh` : 'no data';
            // Embed the region id into the divIcon HTML. Safari's WebKit
            // can dedup or reuse divIcons whose HTML is identical across
            // markers (only background color differing was not enough
            // to disambiguate), which caused the wrong tooltip to bind
            // to a neighbour's dot. The data-aws attribute makes every
            // dot unique on the DOM level.
            const marker = L.marker([r.lat, r.lng], {
                icon: L.divIcon({
                    className: `cm-aws-pin cm-aws-pin-${r.id}`,
                    html: `<div class="cm-aws-dot" data-aws="${r.id}" style="background:${intensityColour(g)}"></div>`,
                    iconSize: [14, 14], iconAnchor: [7, 7],
                }),
                title: `${r.id} · ${r.city}, ${r.country}`,
                // Lower riseOffset so the dot reliably rises above the
                // polygon's mouseover stroke on hover.
                riseOnHover: true,
                riseOffset: 250,
            });
            marker.bindTooltip(
                `<div class="cm-tip-name">${escapeHtml(r.id)}</div>
                 <div class="cm-tip-sub">${escapeHtml(r.city)}, ${escapeHtml(r.country)}</div>
                 <div class="cm-tip-int">${intensityTxt}</div>`,
                { direction: 'top', offset: [0, -8], className: 'cm-tip', sticky: false },
            );
            marker.on('click', (e) => {
                L.DomEvent.stopPropagation(e);
                this._selectZone(r.zone, `${r.id} (${r.city})`);
                // Restyle BEFORE the pan -- see comment in the polygon
                // click handler above.
                this._restyleAll();
                this._panToZone(r.zone);
                this._refreshModeButtons();
            });
            marker.addTo(this._awsLayer);
        }
        this._awsLayer.addTo(this._map);
    }

    _renderDetail() {
        const panel = document.getElementById('cmDetail');
        if (!panel) return;
        if (!this._highlightIso || !this._selectedDataZone) { panel.classList.add('hidden'); return; }
        panel.classList.remove('hidden');

        const run = this._selectedRunId ? RunHistory.get(this._selectedRunId) : null;
        const home = this.getHomeZone();
        panel.innerHTML = renderZoneDetail({
            mapIso: this._highlightIso,
            zone: this._selectedDataZone,
            countryName: this._lastClickedName,
            entry: this.store.byZone.get(this._selectedDataZone),
            level: this._zoneLevels.get(this._selectedDataZone),
            mapTimeLabel: this._timeLabel(),
            homeZone: home,
            homeEntry: home ? this.store.byZone.get(home) : null,
            run,
            getHomeIntensity: () => this.getHomeIntensity(),
            powerBreakdown: this._powerMix.get(this._powerMixKey(this._selectedDataZone, this.timeline?.historyTs ?? null)) ?? null,
            pue: this.getPue(),
            relocationMode: this._relocationMode,
        });
        panel.querySelector('#cmDetailClose')?.addEventListener('click', () => this._clearSelection());
    }

    _toggleFullscreen() {
        const el = this.root.querySelector('.cm-shell');
        if (!el) return;
        if (document.fullscreenElement) document.exitFullscreen?.();
        else el.requestFullscreen?.();
    }
}
