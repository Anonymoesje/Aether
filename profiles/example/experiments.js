// Experiment preset shipped with the example profile. It appears in the
// Experiment tab preset dropdown next to any user-saved matrices.

const REGIONS = [
    { regionId: 'eu-north-1',   label: 'Stockholm' },
    { regionId: 'eu-west-3',    label: 'Paris' },
    { regionId: 'eu-west-1',    label: 'Dublin' },
    { regionId: 'eu-central-1', label: 'Frankfurt' },
    { regionId: 'us-east-1',    label: 'N. Virginia' },
    { regionId: 'ap-south-1',   label: 'Mumbai' },
];

const TIMES = ['02:00', '08:00', '14:00', '20:00'];

export const EXPERIMENTS = [
    {
        id:              'example-regions-times',
        name:            '6 regions and 4 times of day',
        description:     'Runs the active workflow once and recomputes each cell from that region and time grid intensity. Reference date defaults to today.',
        // Empty string means the UI substitutes the current date at run-time.
        referenceDate:   '',
        regions:         REGIONS,
        times:           TIMES,
        intensitySource: 'electricity-maps',
    },
];
