/**
 * Profile registry. Each profile exports BRANDING, WORKFLOWS and
 * DEFAULT_WORKFLOW_ID. To add one, drop a folder under profiles/ and
 * register it here. See profiles/README.md for details.
 */

import * as defaultProfile from './default/index.js';
import * as exampleProfile from './example/index.js';

export const DEFAULT_PROFILE_ID = 'default';

export const PROFILES = Object.freeze({
    default: defaultProfile,
    example: exampleProfile,
});

export function getProfile(id) {
    return PROFILES[id] ?? PROFILES[DEFAULT_PROFILE_ID];
}

export function listProfileIds() {
    return Object.keys(PROFILES);
}
