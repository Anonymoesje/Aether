/** Returns the Power Usage Effectiveness multiplier for a region. */
export class PUEProvider {
    /** @param {string} region @returns {Promise<number>} */
    async getPUE(_region) {
        throw new Error('PUEProvider.getPUE() must be implemented');
    }
}

/** Single fixed PUE value (default 1.2). */
export class StaticPUE extends PUEProvider {
    constructor({ value, label = 'Static' }) {
        super();
        this.value = value;
        this.label = label;
        this.id = 'static';
    }
    async getPUE() { return this.value; }
}

/** Per-region PUE lookup table. Unknown regions fall back to `default`. */
export class RegionalPUE extends PUEProvider {
    constructor({ table, default: fallback = 1.2, label = 'Regional' }) {
        super();
        this.table = table;
        this.fallback = fallback;
        this.label = label;
        this.id = 'regional';
    }
    async getPUE(region) { return this.table[region] ?? this.fallback; }
}
