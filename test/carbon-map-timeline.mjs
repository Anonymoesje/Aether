/**
 * Timeline + intensity store behaviour (no DOM).
 * Run: node test/carbon-map-timeline.mjs
 */

import assert from 'node:assert/strict';
import { IntensityStore } from '../src/ui/carbon-map/intensity-store.js';
import { MapTimeline } from '../src/ui/carbon-map/timeline.js';

function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
}

async function testStaleHistoryIgnored() {
    const store = new IntensityStore();
    store.emStatus = 'ok';
    store.latest.set('DE', { g: 164, datetime: new Date().toISOString(), source: 'live' });
    store.byZone.set('DE', store.latest.get('DE'));

    let calls = 0;
    const em = {
        fetchAll: async () => {
            calls++;
            await sleep(30);
            return [{ zone: 'DE', ok: true, data: { carbonIntensity: 99, datetime: new Date().toISOString() } }];
        },
    };

    const timeline = new MapTimeline({
        onApply: async (value, id) => {
            if (value >= 24) {
                timeline.historyTs = null;
                store.restoreLatest();
            } else {
                timeline.historyTs = new Date();
                await store.loadHistory(em, new Date(), () => timeline.isStale(id));
            }
        },
    });

    timeline.scheduleApply(10);
    await sleep(50);
    timeline.scheduleApply(11);
    await sleep(500);
    assert.equal(calls, 1, 'stale first fetch should be superseded');
    assert.equal(store.byZone.get('DE').g, 99);
}

async function testRestoreLatestNoFullReset() {
    const store = new IntensityStore();
    store.emStatus = 'ok';
    const live = { g: 200, datetime: new Date().toISOString(), source: 'live' };
    store.latest.set('DE', live);
    store.byZone.set('DE', live);
    const before = store.byZone.get('FR')?.g;
    store.restoreLatest();
    assert.equal(store.byZone.get('DE').g, 200);
    assert.equal(store.byZone.get('FR')?.g, before, 'restoreLatest should not wipe unrelated zones');
}

async function testTimelineGenerationClearsUpdating() {
    let updating = false;
    const timeline = new MapTimeline({
        onApply: async () => {
            await sleep(200);
        },
    });
    const origBegin = timeline._beginFetch.bind(timeline);
    timeline._beginFetch = () => { updating = true; origBegin(); };
    const origEnd = timeline._endFetch.bind(timeline);
    timeline._endFetch = () => { origEnd(); updating = timeline.inFlight > 0; };

    timeline.scheduleApply(5);
    await sleep(50);
    timeline.cancelPending();
    timeline.bumpGeneration();
    timeline.scheduleApply(6);
    await sleep(900);
    assert.equal(timeline.inFlight, 0, 'inFlight should return to 0');
    assert.equal(updating, false);
}

async function testLoadHistoryKeepsDisplayUntilResults() {
    const store = new IntensityStore();
    store.emStatus = 'ok';
    store.byZone.set('DE', { g: 164, datetime: null, source: 'live' });
    const em = {
        fetchAll: async () => {
            assert.equal(store.byZone.get('DE').g, 164, 'should not reset before fetch returns');
            await sleep(5);
            return [{ zone: 'DE', ok: true, data: { carbonIntensity: 50, datetime: new Date().toISOString() } }];
        },
    };
    await store.loadHistory(em, new Date(), () => false);
    assert.equal(store.byZone.get('DE').g, 50);
}

await testStaleHistoryIgnored();
await testRestoreLatestNoFullReset();
await testTimelineGenerationClearsUpdating();
await testLoadHistoryKeepsDisplayUntilResults();
console.log('carbon-map-timeline: ok');
