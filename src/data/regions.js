/**
 * AWS region catalogue.
 *   gridGCo2PerKwh  Ember and IEA country annual average gCO2eq per kWh.
 *                   Used as a static fallback when live grid data is not
 *                   available. The Carbon Map tab shows the live mix
 *                   per zone on click which is the accurate source for
 *                   generation breakdown.
 *   emZone          Electricity Maps zone code used for live and
 *                   historical intensity lookups. May be coarser than
 *                   the AWS region (for example all US East shares one
 *                   PJM zone).
 */
// Comprehensive AWS commercial region catalogue. emZone is the Electricity
// Maps zone used for live and historical intensity. gridGCo2PerKwh is an
// annual average kept only as a reference label, not used for the
// experiment which requires live data.
export const AWS_REGIONS = Object.freeze([
    { id: 'eu-north-1',     location: 'Stockholm, Sweden',       gridGCo2PerKwh:  41, emZone: 'SE',          note: 'low carbon grid' },
    { id: 'eu-west-1',      location: 'Dublin, Ireland',         gridGCo2PerKwh: 296, emZone: 'IE' },
    { id: 'eu-west-2',      location: 'London, United Kingdom',  gridGCo2PerKwh: 212, emZone: 'GB' },
    { id: 'eu-west-3',      location: 'Paris, France',           gridGCo2PerKwh:  53, emZone: 'FR' },
    { id: 'eu-central-1',   location: 'Frankfurt, Germany',      gridGCo2PerKwh: 381, emZone: 'DE' },
    { id: 'eu-central-2',   location: 'Zurich, Switzerland',     gridGCo2PerKwh:  45, emZone: 'CH' },
    { id: 'eu-south-1',     location: 'Milan, Italy',            gridGCo2PerKwh: 331, emZone: 'IT-NO' },
    { id: 'eu-south-2',     location: 'Aragon, Spain',           gridGCo2PerKwh: 171, emZone: 'ES' },
    { id: 'us-east-1',      location: 'N. Virginia, USA',        gridGCo2PerKwh: 369, emZone: 'US-MIDA-PJM' },
    { id: 'us-east-2',      location: 'Ohio, USA',               gridGCo2PerKwh: 429, emZone: 'US-MIDW-MISO' },
    { id: 'us-west-1',      location: 'N. California, USA',      gridGCo2PerKwh: 211, emZone: 'US-CAL-CISO' },
    { id: 'us-west-2',      location: 'Oregon, USA',             gridGCo2PerKwh: 152, emZone: 'US-NW-PACW' },
    { id: 'ca-central-1',   location: 'Montreal, Canada',        gridGCo2PerKwh:  29, emZone: 'CA-QC' },
    { id: 'sa-east-1',      location: 'Sao Paulo, Brazil',       gridGCo2PerKwh:  90, emZone: 'BR-CS' },
    { id: 'ap-northeast-1', location: 'Tokyo, Japan',            gridGCo2PerKwh: 489, emZone: 'JP-TK' },
    { id: 'ap-northeast-2', location: 'Seoul, South Korea',      gridGCo2PerKwh: 415, emZone: 'KR' },
    { id: 'ap-southeast-1', location: 'Singapore',               gridGCo2PerKwh: 408, emZone: 'SG' },
    { id: 'ap-southeast-2', location: 'Sydney, Australia',       gridGCo2PerKwh: 540, emZone: 'AU-NSW' },
    { id: 'ap-south-1',     location: 'Mumbai, India',           gridGCo2PerKwh: 708, emZone: 'IN-WE' },
    { id: 'af-south-1',     location: 'Cape Town, South Africa', gridGCo2PerKwh: 707, emZone: 'ZA' },
]);

export const DEFAULT_REGION = AWS_REGIONS.find(r => r.id === 'eu-west-1') ?? AWS_REGIONS[0];

export function findRegionById(id) {
    return AWS_REGIONS.find(r => r.id === id);
}
