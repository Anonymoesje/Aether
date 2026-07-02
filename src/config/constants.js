/**
 * Coefficients and runtime defaults.
 * Sources: SPECpower_ssj2008 (CPU), CCF / Boavizta (memory, storage, embodied),
 * Sustainable Web Design 2023 (network).
 */

/**
 * Electricity Maps live grid intensity. Default base URL points at the
 * paid / commercial API host. The legacy `api.electricitymap.org` (no s)
 * still resolves for older keys, so it is listed as a fallback. The base
 * URL can be overridden via globalThis.config.electricityMaps.baseUrl.
 *
 *   GET <baseUrl>/carbon-intensity/latest?zone=<zone>
 *   header: auth-token: <apiKey>
 *   response: { zone, carbonIntensity, datetime, ... }
 *
 * Docs: https://portal.electricitymaps.com/docs/api
 */
export const ELECTRICITY_MAPS = Object.freeze({
    baseUrl:           'https://api.electricitymaps.com/v3',
    legacyBaseUrl:     'https://api.electricitymap.org/v3',
    intensityPath:     '/carbon-intensity/latest',
    fallbackGramsPerKwh: 350,
});

/**
 * Framework defaults — values stated in the framework chapter and sourced
 * from the literature. Profile-specific case-study values (e.g. AWS
 * eu-west-1 PUE, regional grid intensity) are not set here; profiles
 * may export a SETTINGS_OVERRIDES object that applyProfile merges into
 * globalThis.config so SettingsManager picks them up at boot.
 *
 *   carbonIntensityGramsPerKwh: 350 — typical worldwide grid mix
 *   pue                       : 1.58 — Green Software Foundation / CCF
 *   enabledComponents         : network and storage are implemented but
 *                                disabled by default (negligible for the
 *                                transactional workflows the framework
 *                                targets; toggle on for cross-checks).
 */
export const SETTINGS_DEFAULTS = Object.freeze({
    carbonIntensityGramsPerKwh: 350,
    pue:                        1.58,
    enabledComponents:          ['cpu', 'memory', 'embodied'],
    aggregationPeriod:          '3600',
});

export const CPU_COEFFICIENTS = Object.freeze({
    idleWattsPerVCpu: 0.74,
    maxWattsPerVCpu:  3.50,
});

export const MEMORY_COEFFICIENTS = Object.freeze({
    wattsPerGB: 0.392,
});

export const NETWORK_COEFFICIENTS = Object.freeze({
    swd2023KwhPerGB: 0.81,
    ccfKwhPerGB:     0.001,
});

export const STORAGE_COEFFICIENTS = Object.freeze({
    whPerTbHourHDD: 0.65,
    whPerTbHourSSD: 1.20,
});

export const GPU_COEFFICIENTS = Object.freeze({
    idleFraction: 0.15,
});

/**
 * Embodied carbon, amortized per invocation by resource share and duration.
 * `serverEmbodiedKgCo2e` is the framework default cited in the framework
 * chapter (CCF industry average across recent Dell/HP/Lenovo hardware
 * lifecycle assessments). `serverLifetimeHours` is 4 years (35040 h).
 */
export const EMBODIED_COEFFICIENTS = Object.freeze({
    serverEmbodiedKgCo2e: 1000,
    serverLifetimeHours:  35040,
    serverMemoryGB:       384,
    serverVCpus:          64,
});

export const LAMBDA_DEFAULTS = Object.freeze({
    memoryMB:              512,
    architecture:          'x86_64',
    runtime:               'nodejs20.x',
    vCpuPerMB:             1 / 1769,
    /** CCF reference-impl value for synchronous burst execution. */
    defaultCpuUtilization: 90,
});

export const EC2_DEFAULTS = Object.freeze({
    defaultCpuUtilization: 40,
    defaultGpuUtilization: 50,
});

export const SERVER_BACKEND = Object.freeze({
    awsTelemetryPath: '/api/aws/telemetry',
    awsPingPath:      '/api/aws/ping',
    defaultServerUrl: 'http://localhost:3001',
});
