import { STATIC_INTENSITY_MEDIAN } from '../../data/carbon-intensity-fallback.js';
import { LEGEND_STOPS } from './constants.js';
import { LEGEND_GRADIENT } from './ramp.js';

export function carbonMapTemplate() {
    const medianPct = (STATIC_INTENSITY_MEDIAN / 1500) * 100;
    return `
        <div class="cm-shell">
            <div class="cm-floating cm-top-left">
                <div class="cm-top-left-stack">
                    <div class="cm-card cm-quickpick">
                        <label>Jump to</label>
                        <select id="cmQuickPick" aria-label="Quick jump to zone"></select>
                    </div>
                    <div class="cm-card cm-time-badge" id="cmTimeBadge" aria-live="polite">
                        <span class="cm-time-badge-label">Map time</span>
                        <strong id="cmTimeBadgeValue">—</strong>
                    </div>
                </div>
            </div>
            <div class="cm-floating cm-top-center">
                <div class="cm-card cm-runs">
                    <label>Workflow result</label>
                    <select id="cmRunSelect"></select>
                    <button id="cmRunClear" class="cm-icon-btn" title="Forget selected run" aria-label="Forget run">×</button>
                </div>
            </div>
            <div class="cm-floating cm-top-right">
                <button class="cm-icon-btn" id="cmLayers" title="Layers" aria-label="Layers">☰</button>
                <button class="cm-icon-btn" id="cmFullscreen" title="Fullscreen" aria-label="Fullscreen">⛶</button>
                <button class="cm-icon-btn" id="cmZoomIn" title="Zoom in">+</button>
                <button class="cm-icon-btn" id="cmZoomOut" title="Zoom out">−</button>
                <div class="cm-layers-panel hidden" id="cmLayersPanel">
                    <div class="cm-layers-group">
                        <div class="cm-layers-head">Base map</div>
                        <label><input type="radio" name="cmBase" value="dark" checked/> Dark</label>
                        <label><input type="radio" name="cmBase" value="satellite"/> Satellite</label>
                    </div>
                    <div class="cm-layers-group">
                        <div class="cm-layers-head">Overlays</div>
                        <label><input type="checkbox" id="cmTogHeatmap" checked/> Country carbon coloring</label>
                        <label><input type="checkbox" id="cmTogLabels"/> Country names</label>
                        <label><input type="checkbox" id="cmTogNumbers"/> Intensity numbers</label>
                        <label><input type="checkbox" id="cmTogAws" checked/> AWS regions</label>
                    </div>
                    <div class="cm-layers-group">
                        <div class="cm-layers-head" title="Whole infrastructure moves the always-on cluster too, so the full operational carbon scales with the region. This workload only moves a single run and leaves the cluster where it is.">Relocation savings</div>
                        <label><input type="radio" name="cmReloc" value="whole" checked/> Whole infrastructure</label>
                        <label><input type="radio" name="cmReloc" value="workload"/> This workload only</label>
                    </div>
                </div>
            </div>
            <div class="cm-map" id="cmMap"></div>
            <div class="cm-floating cm-bottom-left">
                <div class="cm-card cm-bottom-stack">
                    <div class="cm-pills-row">
                        <div class="cm-pill-wrap">
                            <button class="cm-pill" id="cmGreenestWorld">⏷ Greenest worldwide</button>
                            <div class="cm-pill-pop" id="cmGreenestWorldPop"></div>
                        </div>
                        <div class="cm-pill-wrap">
                            <button class="cm-pill" id="cmGreenestEU">⏷ Greenest in Europe</button>
                            <div class="cm-pill-pop" id="cmGreenestEUPop"></div>
                        </div>
                        <button class="cm-pill cm-pill-toggle" id="cmRenewableToggle"
                            aria-pressed="false"
                            title="Off: greenest means lowest carbon intensity, which counts both renewables and nuclear. On: greenest means the highest share of renewable generation, which excludes nuclear. Switching loads the power mix for every zone.">
                            Rank: lowest carbon
                        </button>
                        <button class="cm-pill cm-pill-ghost cm-pill-home" id="cmHomeZone">
                            <span id="cmHomeZoneLabel">Home</span>
                        </button>
                        <button class="cm-pill cm-pill-clear hidden" id="cmClearSel">Clear</button>
                    </div>
                    <div class="cm-timeline" id="cmTimeline">
                        <div class="cm-tl-head">
                            <span id="cmTimeLabel" class="cm-tl-time">—</span>
                            <div class="cm-tl-actions">
                                <button type="button" id="cmTimeNow" class="cm-tl-now" disabled
                                    title="Reset to live data now">Now</button>
                                <span class="cm-tl-meta" id="cmDataSource">—</span>
                            </div>
                        </div>
                        <input type="range" id="cmTimeSlider" min="0" max="24" step="1" value="24"
                            aria-label="Shift map time within the last 24 hours"/>
                        <div class="cm-tl-ticks"><span>−24h</span><span>−12h</span><span>now</span></div>
                        <div class="cm-avg-chips" id="cmAvgChips" aria-live="polite"
                            title="Mean and median grid carbon intensity across all tracked zones at the displayed time"></div>
                    </div>
                </div>
            </div>
            <div class="cm-floating cm-bottom-right">
                <div class="cm-legend">
                    <div class="cm-legend-head">
                        <span>Carbon intensity</span>
                        <span class="cm-legend-unit">gCO₂eq/kWh</span>
                        <button class="cm-legend-info" type="button" id="cmLegendInfo"
                            aria-label="Carbon intensity reference"
                            title="Carbon intensity reference">i</button>
                    </div>
                    <div class="cm-legend-bands">
                        <span style="flex:1">very low</span>
                        <span style="flex:2">low</span>
                        <span style="flex:2">moderate</span>
                        <span style="flex:3">high</span>
                        <span style="flex:7">very high</span>
                    </div>
                    <div class="cm-legend-bar" style="background:linear-gradient(to right, ${LEGEND_GRADIENT})">
                        <div class="cm-legend-median" style="left:${medianPct}%"
                            title="Global median across tracked zones"></div>
                    </div>
                    <div class="cm-legend-ticks">${LEGEND_STOPS.map((s) => `<span>${s}</span>`).join('')}</div>
                    <div class="cm-legend-foot">
                        <span>Vertical indicator marks the global median</span>
                    </div>
                    <div class="cm-legend-popup hidden" id="cmLegendPopup">
                        <div class="cm-legend-popup-head">Carbon intensity reference</div>
                        <ul>
                            <li><span class="cm-band-swatch" style="background:rgb(67,162,90)"></span>Very low, below 100</li>
                            <li><span class="cm-band-swatch" style="background:rgb(180,200,65)"></span>Low, 100 to 300</li>
                            <li><span class="cm-band-swatch" style="background:rgb(225,180,65)"></span>Moderate, 300 to 500</li>
                            <li><span class="cm-band-swatch" style="background:rgb(210,100,62)"></span>High, 500 to 800</li>
                            <li><span class="cm-band-swatch" style="background:rgb(120,43,56)"></span>Very high, above 800</li>
                        </ul>
                    </div>
                </div>
            </div>
            <div class="cm-floating cm-right">
                <div class="cm-card cm-detail hidden" id="cmDetail"></div>
            </div>
        </div>`;
}
