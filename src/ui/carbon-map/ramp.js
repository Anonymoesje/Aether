// Color scale aligned with Electricity Maps: green below ~100 g, then
// yellow, orange, sienna, dark maroon. The top end stays a visible dark
// red-brown instead of pure black, so very dirty grids (oil shale, coal)
// remain distinguishable from the dark base map and from no-data areas.
const EM_RAMP = [
    [0,    [42, 163, 100]],   // #2AA364
    [100,  [42, 163, 100]],
    [150,  [245, 235, 77]],   // #F5EB4D
    [400,  [232, 139, 41]],
    [800,  [158, 66, 41]],    // #9E4229
    [1500, [96, 34, 22]],     // #602216
];

const rgb = ([r, g, b]) => `rgb(${r},${g},${b})`;

export function intensityColour(g) {
    if (!Number.isFinite(g)) return '#3a4a45';
    if (g <= EM_RAMP[0][0]) return rgb(EM_RAMP[0][1]);
    if (g >= EM_RAMP[EM_RAMP.length - 1][0]) return rgb(EM_RAMP[EM_RAMP.length - 1][1]);
    for (let i = 1; i < EM_RAMP.length; i++) {
        const [g1, c1] = EM_RAMP[i - 1];
        const [g2, c2] = EM_RAMP[i];
        if (g <= g2) {
            const t = (g - g1) / (g2 - g1);
            return rgb([
                Math.round(c1[0] + (c2[0] - c1[0]) * t),
                Math.round(c1[1] + (c2[1] - c1[1]) * t),
                Math.round(c1[2] + (c2[2] - c1[2]) * t),
            ]);
        }
    }
    return rgb(EM_RAMP[EM_RAMP.length - 1][1]);
}

/** Carbon intensity category (matches Electricity Maps map perception). */
export function carbonLevel(g) {
    if (!Number.isFinite(g)) return 'Unknown';
    if (g < 100) return 'Low';
    if (g < 300) return 'Moderate';
    if (g < 600) return 'Elevated';
    if (g < 900) return 'High';
    return 'Very high';
}

/** @deprecated use carbonLevel */
export const intensityBand = carbonLevel;

export const LEGEND_GRADIENT = (() => {
    const stops = [];
    for (let g = 0; g <= 1500; g += 30) {
        stops.push(`${intensityColour(g)} ${(g / 1500) * 100}%`);
    }
    return stops.join(', ');
})();
