import test from 'node:test';
import assert from 'node:assert/strict';
import { mapFromSearch, DEFAULT_MAP, MAP_IDS } from '../src/world/maps.js';
import { REGION_IDS, isLaunchMap } from '../src/world/regions.js';

test('the URL parameter wins over the stored choice', () => {
  assert.equal(mapFromSearch('?map=island', 'miami'), 'island');
  assert.equal(mapFromSearch('?map=miami', 'island'), 'miami');
});

test('without a parameter the stored choice is used when it is a launch map, else the default', () => {
  // Launch re-pin (deliberate, docs/SOUTH_BEACH_LAUNCH.md 1): only South
  // Beach is player-facing; an older stored choice plays South Beach.
  assert.equal(mapFromSearch('', 'south-beach'), 'south-beach');
  assert.equal(mapFromSearch('', 'island'), DEFAULT_MAP);
  assert.equal(mapFromSearch('', 'miami'), DEFAULT_MAP);
  assert.equal(mapFromSearch('', 'miami-downtown'), DEFAULT_MAP);
  assert.equal(mapFromSearch('', null), DEFAULT_MAP);
  // 0.9.0 re-pin (deliberate): a new game starts in the Beach (DEFAULT_REGION);
  // Downtown stays CORE_REGION, the designed first view.
  // A1 re-pin (deliberate, docs/DESIGN_SB.md 2.4): South Beach is the default.
  assert.equal(DEFAULT_MAP, 'south-beach');
});

test('junk values are ignored (allow-list only)', () => {
  assert.equal(mapFromSearch('?map=__proto__', 'constructor'), DEFAULT_MAP);
  assert.equal(mapFromSearch('?map=<script>', '<b>'), DEFAULT_MAP);
  assert.equal(mapFromSearch('?map=', 'south-beach'), 'south-beach');
  assert.equal(mapFromSearch('?map=', 'island'), DEFAULT_MAP);
});

test('every map id is reachable by the URL (development checks); only launch maps by the stored choice; region ids are maps', () => {
  for (const id of MAP_IDS) {
    assert.equal(mapFromSearch('?map=' + id, null), id);
    assert.equal(mapFromSearch('?autostart&map=' + id, 'island'), id);
    assert.equal(mapFromSearch('', id), isLaunchMap(id) ? id : DEFAULT_MAP);
  }
  for (const id of REGION_IDS) assert.ok(MAP_IDS.includes(id), id);
  assert.ok(MAP_IDS.includes('island') && MAP_IDS.includes('miami'));
  assert.equal(new Set(MAP_IDS).size, MAP_IDS.length);
  assert.equal(mapFromSearch('?map=miami-elsewhere', 'miami-nowhere'), DEFAULT_MAP);
});
