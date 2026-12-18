// The reworked pause hub's grouping (src/core/menuhub.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { hubColumns, HUB_COLUMNS, HUB_IDS, HUB_TOP } from '../src/core/menuhub.js';

const ALL = ['jobs', 'daily', 'adventures', 'records', 'stores', 'shop', 'customize', 'garages', 'fuel', 'ammo', 'stats', 'respawn', 'feedback'];
// Four rows a column fit a 412 px high phone without scrolling (Galaxy S24 Ultra landscape).

test('a normal South Beach pause: three columns of at most five rows', () => {
  const cols = hubColumns(ALL);
  assert.deepEqual(cols.map((c) => c.label), ['Play', 'Shop', 'You']);
  for (const c of cols) assert.ok(c.ids.length <= 4, `${c.label} has ${c.ids.length} rows`);
  assert.deepEqual(cols[0].ids, ['jobs', 'daily', 'adventures', 'records']);
  assert.deepEqual(cols[1].ids, ['stores', 'shop', 'customize', 'garages']);
});

test('every entry lands in exactly one place, none in the top row too', () => {
  const seen = new Set();
  for (const id of HUB_IDS) {
    assert.ok(!seen.has(id), `${id} twice`);
    seen.add(id);
    assert.ok(!HUB_TOP.includes(id), `${id} also in the top row`);
  }
  const cols = hubColumns(HUB_IDS);
  assert.equal(cols.reduce((n, c) => n + c.ids.length, 0), HUB_IDS.length);
});

test('rare entries are gone from the hub and unknown ids are dropped', () => {
  assert.ok(!HUB_IDS.includes('intro'), 'Skip intro lives in Settings > Game');
  assert.ok(!HUB_IDS.includes('settings') && !HUB_IDS.includes('help') && !HUB_IDS.includes('feedback'), 'Settings, Help and Report are head buttons');
  const cols = hubColumns(['jobs', 'nonsense']);
  assert.deepEqual(cols, [{ id: 'play', label: 'Play', ids: ['jobs'] }]);
});

test('a running mission puts Quit mission first in Play', () => {
  const cols = hubColumns(['jobs', 'quitmission', 'records']);
  assert.equal(cols[0].ids[0], 'quitmission');
});

test('the output array is reused', () => {
  const out = [];
  const a = hubColumns(ALL, out);
  const b = hubColumns(['fuel'], out);
  assert.equal(a, b);
  assert.equal(b.length, 1);
  assert.equal(HUB_COLUMNS.length, 3);
});
