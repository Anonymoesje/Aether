import { ISO_TO_ZONE_FALLBACK, STATIC_INTENSITY_FALLBACK } from '../../data/carbon-intensity-fallback.js';

export const BASE_MAPS = {
    dark: {
        url:  'https://cartodb-basemaps-{s}.global.ssl.fastly.net/dark_nolabels/{z}/{x}/{y}{r}.png',
        opts: { subdomains: 'abcd', detectRetina: true, opacity: 1.0, maxZoom: 19, className: 'cm-tile-dark' },
    },
    satellite: {
        url:  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        opts: { detectRetina: true, opacity: 0.85, maxZoom: 19 },
    },
};

export const COUNTRIES_GEOJSON =
    'https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@master/geojson/ne_110m_admin_0_countries.geojson';

export const AWS_REGIONS = [
    { id: 'eu-west-1',      city: 'Dublin',      country: 'Ireland',   lat: 53.35, lng:  -6.26, zone: 'IE' },
    { id: 'eu-west-2',      city: 'London',      country: 'UK',        lat: 51.51, lng:  -0.13, zone: 'GB' },
    { id: 'eu-west-3',      city: 'Paris',       country: 'France',    lat: 48.86, lng:   2.35, zone: 'FR' },
    { id: 'eu-north-1',     city: 'Stockholm',   country: 'Sweden',    lat: 59.33, lng:  18.07, zone: 'SE' },
    { id: 'eu-central-1',   city: 'Frankfurt',   country: 'Germany',   lat: 50.11, lng:   8.68, zone: 'DE' },
    { id: 'eu-south-1',     city: 'Milan',       country: 'Italy',     lat: 45.46, lng:   9.19, zone: 'IT-NO' },
    { id: 'us-east-1',      city: 'N. Virginia', country: 'USA',       lat: 38.91, lng: -77.04, zone: 'US-MIDA-PJM' },
    { id: 'us-east-2',      city: 'Ohio',        country: 'USA',       lat: 40.42, lng: -82.91, zone: 'US-MIDW-MISO' },
    { id: 'us-west-1',      city: 'N. California', country: 'USA',     lat: 37.77, lng: -122.42, zone: 'US-CAL-CISO' },
    { id: 'us-west-2',      city: 'Oregon',      country: 'USA',       lat: 45.52, lng: -122.68, zone: 'US-NW-PACW' },
    { id: 'ca-central-1',   city: 'Montreal',    country: 'Canada',    lat: 45.50, lng: -73.57, zone: 'CA-QC' },
    { id: 'sa-east-1',      city: 'São Paulo',   country: 'Brazil',    lat:-23.55, lng: -46.63, zone: 'BR-CS' },
    { id: 'ap-northeast-1', city: 'Tokyo',       country: 'Japan',     lat: 35.68, lng: 139.65, zone: 'JP-TK' },
    { id: 'ap-northeast-2', city: 'Seoul',       country: 'Korea',     lat: 37.57, lng: 126.98, zone: 'KR' },
    { id: 'ap-southeast-1', city: 'Singapore', country: 'Singapore', lat:  1.35, lng: 103.82, zone: 'SG' },
    { id: 'ap-southeast-2', city: 'Sydney',      country: 'Australia', lat:-33.87, lng: 151.21, zone: 'AU-NSW' },
    { id: 'ap-south-1',     city: 'Mumbai',      country: 'India',     lat: 19.08, lng:  72.88, zone: 'IN-WE' },
];

export const EU_ZONES = new Set([
    'AT','BE','BG','HR','CY','CZ','DK','EE','FI','FR','DE','GR','HU','IE',
    'IT-NO','IT-SO','IT-CS','IT-CN','IT-SAR','IT-SIC','LV','LT','LU','MT',
    'NL','PL','PT','RO','SK','SI','ES','SE',
]);

// Every zone we have any data for gets a live fetch, so a country with a
// known grid (most of Africa, all US/CA/AU sub-zones) is coloured rather
// than left dark. Union of: all static-fallback zones, the ISO->zone
// values, and the AWS region zones.
export const MAP_COVERAGE_ZONES = [...new Set([
    ...Object.keys(STATIC_INTENSITY_FALLBACK),
    ...Object.values(ISO_TO_ZONE_FALLBACK),
    ...AWS_REGIONS.map((r) => r.zone),
])].sort();

export const MAP_COVERAGE_SET = new Set(MAP_COVERAGE_ZONES);
export const BULK_CHUNK_SIZE = 40;
/** Tick marks on the map legend (same as electricitymaps.com). */
export const LEGEND_STOPS = [0, 300, 600, 900, 1200, 1500];
