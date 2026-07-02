/**
 * Static carbon intensity fallback — annual country averages.
 *
 * Used by the Carbon Map view as a seed so the world is coloured the
 * instant the page loads, without depending on the Electricity Maps API
 * being reachable. When the proxy or the direct API returns live values,
 * those overwrite this baseline.
 *
 * Sources: Ember 2023 yearly electricity carbon intensity per country
 * (gCO₂eq/kWh, lifecycle including upstream emissions). Where Ember
 * lacks coverage, IEA / Climate Watch 2022 country averages are used.
 *
 * Keys are Electricity Maps zone codes. Most are ISO-3166 alpha-2.
 * Sub-national zones inherit their parent country's value unless the
 * national split is large enough to warrant a separate entry (e.g.
 * Canadian provinces, US ISOs).
 */
export const STATIC_INTENSITY_FALLBACK = Object.freeze({
    // ── Europe ────────────────────────────────────────────────
    AL:  24, AT: 158, BA: 706, BE: 165, BG: 372, BY: 437, CH:  41,
    CY: 549, CZ: 405, DE: 350, DK: 173, EE: 466, ES: 158, FI:  79,
    FR:  56, GB: 207, GR: 354, HR: 173, HU: 226, IE: 296, IS:  28,
    'IT-NO': 232, 'IT-SO': 357, 'IT-CS': 273, 'IT-CN': 247,
    'IT-SAR': 432, 'IT-SIC': 511,
    IT: 257, LT:  80, LU: 119, LV: 117, MD: 597, ME: 410, MK: 612,
    MT: 451, NL: 268, NO:  28, PL: 622, PT: 158, RO: 245, RS: 590,
    SE:  41, SI: 230, SK: 145, UA: 280, XK: 940, TR: 442,

    // ── North America ─────────────────────────────────────────
    'US-CAL-CISO':     230,
    'US-MIDA-PJM':     384,
    'US-MIDW-MISO':    495,
    'US-NW-PACW':      244,
    'US-NE-ISNE':      221,
    'US-NY-NYIS':      207,
    'US-TEX-ERCO':     402,
    'US-FLA-FPL':      395,
    'US-CENT-SWPP':    415,
    US: 369,
    'CA-ON':  37, 'CA-QC':  29, 'CA-BC':  39, 'CA-AB': 545,
    'CA-SK': 562, 'CA-MB':  18, 'CA-NB': 312, 'CA-NS': 459,
    'CA-NL':  31, 'CA-PE': 248, 'CA-YT':  88, 'CA-NT': 178, 'CA-NU': 779,
    CA: 117,
    'MX-CE': 467, 'MX-NE': 535, 'MX-NW': 412, 'MX-OC': 388, 'MX-PN': 510,
    MX: 432,
    GT: 252, HN: 425, SV: 224, NI: 350, CR:  39, PA: 250, BZ: 357,
    CU: 690, DO: 545, JM: 555, HT: 537, TT: 624, PR: 658,

    // ── South America ─────────────────────────────────────────
    'BR-CS':  82, 'BR-N':  72, 'BR-NE': 137, 'BR-S': 122,
    BR: 109, AR: 348, CL: 322, CO: 174, PE: 248, VE: 200,
    UY:  78, PY:  31, BO: 480, EC: 297, GY: 588, SR: 470,

    // ── Asia / APAC ───────────────────────────────────────────
    'JP-TK': 463, 'JP-KN': 469, 'JP-CB': 504, 'JP-HKD': 530,
    'JP-OK': 686, 'JP-CG': 469, 'JP-SK': 458, 'JP-TH': 533, 'JP-KY': 461,
    JP: 484,
    KR: 437,
    'CN-SCH': 530, 'CN-NW': 615, 'CN-NE': 700, 'CN-CSG': 480, 'CN-SC': 565,
    CN: 565,
    'IN-NO': 632, 'IN-WE': 720, 'IN-SO': 678, 'IN-EA': 791, 'IN-NE': 460,
    IN: 713,
    'AU-NSW': 723, 'AU-VIC': 765, 'AU-QLD': 712, 'AU-WA': 595,
    'AU-SA': 282, 'AU-TAS':  91, 'AU-NT': 595,
    AU: 545,
    'NZ-NZN': 121, 'NZ-NZS':  90,
    NZ: 102,
    SG: 488, HK: 600, MO: 600, TW: 642, MN: 720,
    TH: 423, VN: 425, PH: 591, KH: 354, LA: 287, MM: 308,
    'ID-JW': 770, 'ID-SM': 670, 'ID-KA': 850,
    ID: 760,
    'MY-WM': 588, 'MY-EM': 605,
    MY: 593,
    BD: 643, PK: 360, LK: 615, NP:  24, BT:  28, AF: 174,

    // ── Middle East ───────────────────────────────────────────
    AE: 410, BH: 715, SA: 720, QA: 487, OM: 524, KW: 624, YE: 569,
    IL: 415, JO: 543, LB: 619, SY: 705, IQ: 700, IR: 580,

    // ── Africa ────────────────────────────────────────────────
    ZA: 875, MA: 568, EG: 489, NG: 396, KE: 122, ET:  26, GH: 414,
    TN: 504, DZ: 588, LY: 658, SN: 558, CI: 359, CM: 263, TZ: 359,
    UG: 198, RW: 234, SD: 374, AO: 244, ZM:  98, ZW: 481, MZ: 154,
    BW: 970, NA: 235, MU: 779, MG: 472, LR: 590, SL: 600, ML: 504,
    NE: 644, BF: 487, BJ: 645, TG: 487, GA: 410, CG: 504, CD: 23,
    TD: 628, SS: 610, SO: 510, ER: 590, DJ: 450, CF: 190, GQ: 490,
    GW: 625, GN: 210, GM: 660, MR: 525, MW: 135, LS:  20, SZ: 190,
    BI: 250, KM: 640, CV: 480, ST: 600, SC: 615,

    // ── Eurasia / Russia ──────────────────────────────────────
    'RU-1': 343, 'RU-2': 401, 'RU-AS': 540, 'RU-EU': 380,
    RU: 327, GE: 152, AM: 226, AZ: 480, KZ: 870, UZ: 530, KG: 158,
    TJ:  78, TM: 1306, // gas-only grid
    KP: 389, PG: 527, TL: 480, BN: 681, FJ: 289,

    // ── Other / islands ───────────────────────────────────────
    GL: 215, FO: 252, GI: 350, AD:  56, MC:  56, SM: 257, LI:  41, VA: 257,
});

/** Median of all known values — used as a "median line" on the legend. */
export const STATIC_INTENSITY_MEDIAN = (() => {
    const xs = Object.values(STATIC_INTENSITY_FALLBACK).filter(Number.isFinite).slice().sort((a, b) => a - b);
    return xs.length ? xs[Math.floor(xs.length / 2)] : 350;
})();

/**
 * ISO-A3 (3-letter) → ISO-A2 (2-letter). The GeoJSON we render only carries
 * ISO_A3, but every Electricity Maps zone code and every entry in this
 * file is keyed by ISO-A2 — without this lookup nothing colours in.
 */
export const ISO_A3_TO_A2 = Object.freeze({
    ABW:'AW', AFG:'AF', AGO:'AO', AIA:'AI', ALA:'AX', ALB:'AL', AND:'AD', ARE:'AE',
    ARG:'AR', ARM:'AM', ASM:'AS', ATA:'AQ', ATF:'TF', ATG:'AG', AUS:'AU', AUT:'AT',
    AZE:'AZ', BDI:'BI', BEL:'BE', BEN:'BJ', BES:'BQ', BFA:'BF', BGD:'BD', BGR:'BG',
    BHR:'BH', BHS:'BS', BIH:'BA', BLM:'BL', BLR:'BY', BLZ:'BZ', BMU:'BM', BOL:'BO',
    BRA:'BR', BRB:'BB', BRN:'BN', BTN:'BT', BVT:'BV', BWA:'BW', CAF:'CF', CAN:'CA',
    CCK:'CC', CHE:'CH', CHL:'CL', CHN:'CN', CIV:'CI', CMR:'CM', COD:'CD', COG:'CG',
    COK:'CK', COL:'CO', COM:'KM', CPV:'CV', CRI:'CR', CUB:'CU', CUW:'CW', CXR:'CX',
    CYM:'KY', CYP:'CY', CZE:'CZ', DEU:'DE', DJI:'DJ', DMA:'DM', DNK:'DK', DOM:'DO',
    DZA:'DZ', ECU:'EC', EGY:'EG', ERI:'ER', ESH:'EH', ESP:'ES', EST:'EE', ETH:'ET',
    FIN:'FI', FJI:'FJ', FLK:'FK', FRA:'FR', FRO:'FO', FSM:'FM', GAB:'GA', GBR:'GB',
    GEO:'GE', GGY:'GG', GHA:'GH', GIB:'GI', GIN:'GN', GLP:'GP', GMB:'GM', GNB:'GW',
    GNQ:'GQ', GRC:'GR', GRD:'GD', GRL:'GL', GTM:'GT', GUF:'GF', GUM:'GU', GUY:'GY',
    HKG:'HK', HMD:'HM', HND:'HN', HRV:'HR', HTI:'HT', HUN:'HU', IDN:'ID', IMN:'IM',
    IND:'IN', IOT:'IO', IRL:'IE', IRN:'IR', IRQ:'IQ', ISL:'IS', ISR:'IL', ITA:'IT',
    JAM:'JM', JEY:'JE', JOR:'JO', JPN:'JP', KAZ:'KZ', KEN:'KE', KGZ:'KG', KHM:'KH',
    KIR:'KI', KNA:'KN', KOR:'KR', KWT:'KW', LAO:'LA', LBN:'LB', LBR:'LR', LBY:'LY',
    LCA:'LC', LIE:'LI', LKA:'LK', LSO:'LS', LTU:'LT', LUX:'LU', LVA:'LV', MAC:'MO',
    MAF:'MF', MAR:'MA', MCO:'MC', MDA:'MD', MDG:'MG', MDV:'MV', MEX:'MX', MHL:'MH',
    MKD:'MK', MLI:'ML', MLT:'MT', MMR:'MM', MNE:'ME', MNG:'MN', MNP:'MP', MOZ:'MZ',
    MRT:'MR', MSR:'MS', MTQ:'MQ', MUS:'MU', MWI:'MW', MYS:'MY', MYT:'YT', NAM:'NA',
    NCL:'NC', NER:'NE', NFK:'NF', NGA:'NG', NIC:'NI', NIU:'NU', NLD:'NL', NOR:'NO',
    NPL:'NP', NRU:'NR', NZL:'NZ', OMN:'OM', PAK:'PK', PAN:'PA', PCN:'PN', PER:'PE',
    PHL:'PH', PLW:'PW', PNG:'PG', POL:'PL', PRI:'PR', PRK:'KP', PRT:'PT', PRY:'PY',
    PSE:'PS', PYF:'PF', QAT:'QA', REU:'RE', ROU:'RO', RUS:'RU', RWA:'RW', SAU:'SA',
    SDN:'SD', SEN:'SN', SGP:'SG', SGS:'GS', SHN:'SH', SJM:'SJ', SLB:'SB', SLE:'SL',
    SLV:'SV', SMR:'SM', SOM:'SO', SPM:'PM', SRB:'RS', SSD:'SS', STP:'ST', SUR:'SR',
    SVK:'SK', SVN:'SI', SWE:'SE', SWZ:'SZ', SXM:'SX', SYC:'SC', SYR:'SY', TCA:'TC',
    TCD:'TD', TGO:'TG', THA:'TH', TJK:'TJ', TKL:'TK', TKM:'TM', TLS:'TL', TON:'TO',
    TTO:'TT', TUN:'TN', TUR:'TR', TUV:'TV', TWN:'TW', TZA:'TZ', UGA:'UG', UKR:'UA',
    URY:'UY', USA:'US', UZB:'UZ', VAT:'VA', VCT:'VC', VEN:'VE', VGB:'VG', VIR:'VI',
    VNM:'VN', VUT:'VU', WLF:'WF', WSM:'WS', YEM:'YE', ZAF:'ZA', ZMB:'ZM', ZWE:'ZW',
    XKX:'XK', // Kosovo (non-standard but commonly seen)
});

/**
 * Human-readable name per Electricity Maps zone. Used by the home pill,
 * the quick-jump dropdown labels and the comparison panel header. Falls
 * back to the zone code itself for anything not listed.
 */
export const ZONE_NAMES = Object.freeze({
    AT: 'Austria', BE: 'Belgium', BG: 'Bulgaria', CH: 'Switzerland', CY: 'Cyprus',
    CZ: 'Czechia', DE: 'Germany', DK: 'Denmark', EE: 'Estonia', ES: 'Spain',
    FI: 'Finland', FR: 'France', GB: 'United Kingdom', GR: 'Greece', HR: 'Croatia',
    HU: 'Hungary', IE: 'Ireland', IS: 'Iceland', IT: 'Italy', LT: 'Lithuania',
    LU: 'Luxembourg', LV: 'Latvia', MT: 'Malta', NL: 'Netherlands', NO: 'Norway',
    PL: 'Poland', PT: 'Portugal', RO: 'Romania', SE: 'Sweden', SI: 'Slovenia',
    SK: 'Slovakia', RS: 'Serbia', UA: 'Ukraine', TR: 'Türkiye', AL: 'Albania',
    'IT-NO': 'Italy (North)', 'IT-SO': 'Italy (South)', 'IT-CS': 'Italy (Central-South)',
    'IT-CN': 'Italy (Central-North)', 'IT-SAR': 'Italy (Sardinia)', 'IT-SIC': 'Italy (Sicily)',
    US: 'United States',
    'US-CAL-CISO': 'California (CAISO)', 'US-MIDA-PJM': 'Mid-Atlantic (PJM)',
    'US-MIDW-MISO': 'Midwest (MISO)',   'US-NW-PACW':  'Pacific NW (PACW)',
    'US-NE-ISNE':   'New England (ISNE)','US-NY-NYIS': 'New York (NYISO)',
    'US-TEX-ERCO':  'Texas (ERCOT)',    'US-FLA-FPL': 'Florida (FPL)',
    'US-CENT-SWPP': 'Central US (SPP)',
    CA: 'Canada', 'CA-ON': 'Ontario', 'CA-QC': 'Quebec', 'CA-BC': 'British Columbia',
    'CA-AB': 'Alberta', 'CA-MB': 'Manitoba', 'CA-SK': 'Saskatchewan', 'CA-NB': 'New Brunswick',
    'CA-NS': 'Nova Scotia', 'CA-NL': 'Newfoundland', 'CA-PE': 'Prince Edward Island',
    'CA-YT': 'Yukon', 'CA-NT': 'Northwest Territories', 'CA-NU': 'Nunavut',
    BR: 'Brazil', 'BR-CS': 'Brazil (Central-South)', 'BR-N': 'Brazil (North)',
    'BR-NE': 'Brazil (Northeast)', 'BR-S': 'Brazil (South)',
    MX: 'Mexico', AR: 'Argentina', CL: 'Chile', 'CL-SEN': 'Chile (SEN grid)', CO: 'Colombia', PE: 'Peru',
    JP: 'Japan', 'JP-TK': 'Japan (Tokyo)', 'JP-KN': 'Japan (Kansai)',
    KR: 'South Korea', CN: 'China', 'CN-SCH': 'China (Sichuan)',
    IN: 'India', 'IN-NO': 'India (North)', 'IN-WE': 'India (West)',
    'IN-SO': 'India (South)', 'IN-EA': 'India (East)',
    AU: 'Australia', 'AU-NSW': 'NSW', 'AU-VIC': 'Victoria', 'AU-QLD': 'Queensland',
    NZ: 'New Zealand', 'NZ-NZN': 'NZ (North Island)', 'NZ-NZS': 'NZ (South Island)',
    SG: 'Singapore', HK: 'Hong Kong', TW: 'Taiwan', TH: 'Thailand', VN: 'Vietnam',
    PH: 'Philippines', ID: 'Indonesia', MY: 'Malaysia', 'MY-WM': 'Malaysia (Peninsula)',
    'MY-EM': 'Malaysia (East)',
    AE: 'United Arab Emirates', SA: 'Saudi Arabia', IL: 'Israel', EG: 'Egypt',
    ZA: 'South Africa', MA: 'Morocco', NG: 'Nigeria', KE: 'Kenya', ET: 'Ethiopia',
    RU: 'Russia', 'RU-AS': 'Russia (East)', 'RU-EU': 'Russia (West)', NP: 'Nepal', PK: 'Pakistan', BD: 'Bangladesh',
});

export function zoneDisplayName(zone) {
    if (!zone) return '—';
    if (ZONE_NAMES[zone]) return ZONE_NAMES[zone];
    const parts = zone.split('-');
    if (parts.length >= 2) {
        const country = ZONE_NAMES[parts[0]] ?? parts[0];
        const region = parts.slice(1).join(' · ');
        return `${region} (${country})`;
    }
    return zone;
}

/** ISO-A2 → zone resolver, with the same hand-mapped multi-zone choices the
 *  Carbon Map view uses. Kept in sync with ISO_TO_ZONE there. */
export const ISO_TO_ZONE_FALLBACK = (() => {
    const m = {};
    for (const z of Object.keys(STATIC_INTENSITY_FALLBACK)) {
        if (z.length === 2) m[z] = z;
    }
    m.US = 'US-MIDA-PJM';
    m.CA = 'CA-ON';
    m.BR = 'BR-CS';
    m.MX = 'MX';
    m.JP = 'JP-TK';
    m.AU = 'AU-NSW';
    m.NZ = 'NZ';
    m.IN = 'IN-NO';
    m.CN = 'CN';
    m.ID = 'SG';       // no Indonesia zone on EM — regional proxy
    m.IT = 'IT-NO';
    m.MY = 'MY-WM';
    m.RU = 'RU-AS';
    m.CL = 'CL-SEN';
    m.UA = 'PL';       // Ukraine grid unavailable, nearest neighbour proxy
    m.AD = 'ES';
    m.LI = 'CH';
    m.MC = 'FR';
    m.SM = 'IT-NO';
    m.VA = 'IT-NO';
    m.EH = 'MA';       // Western Sahara, connected to the Moroccan grid
    return m;
})();

/** Electricity Maps zone used for intensity data (may differ from country ISO). */
export function dataZoneForIso(iso) {
    if (!iso) return null;
    return ISO_TO_ZONE_FALLBACK[iso] || iso;
}

/** Country ISO to highlight on the map when an EM zone is chosen (Jump to, etc.). */
export function primaryIsoForDataZone(dataZone) {
    if (!dataZone) return null;
    if (dataZone.length === 2) {
        const mapped = ISO_TO_ZONE_FALLBACK[dataZone];
        if (!mapped || mapped === dataZone) return dataZone;
    }
    const matches = Object.entries(ISO_TO_ZONE_FALLBACK)
        .filter(([, z]) => z === dataZone)
        .map(([iso]) => iso);
    if (matches.includes(dataZone)) return dataZone;
    // A sub-zone like US-MIDW-MISO, CA-QC or IN-WE has a 2-letter country
    // prefix. Always resolve to that country so its polygon highlights and
    // the detail panel opens. Without this, sub-zones not present as an
    // ISO_TO_ZONE value returned null and their AWS markers looked dead.
    const prefix = dataZone.split('-')[0];
    if (prefix.length === 2) return prefix;
    if (matches.length) return matches[0];
    return dataZone.length === 2 ? dataZone : null;
}

/** EM API zone id when a map zone key differs (sub-zones, proxies). */
export const EM_ZONE_ALIASES = Object.freeze({
    'MX-CE':  'MX',
    'CN-SCH': 'CN',
    'NZ-NZN': 'NZ',
    'RU-EU':  'RU-AS',
    'ID-JW':  'SG',
});
