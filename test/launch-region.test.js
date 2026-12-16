// The South Beach launch lock (docs/SOUTH_BEACH_LAUNCH.md 1): South Beach is
// the only player-facing map; the other maps keep their data for
// development checks (?map=) and their saved sessions stay parked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LAUNCH_MAPS, isLaunchMap, REGIONS, DEFAULT_REGION } from '../src/world/regions.js';
import { lockTravel, mapFromSearch, MAP_IDS } from '../src/world/maps.js';
import { pickerFor, canChooseMap, travelAllowed, PICKER } from '../src/core/travel.js';
import { counts, defaultExplore } from '../src/core/explore.js';
import { selectMapSession } from '../src/core/garage.js';

test('South Beach is the only launch map and the default', () => {
  assert.deepEqual([...LAUNCH_MAPS], ['south-beach']);
  assert.equal(DEFAULT_REGION, 'south-beach');
  for (const id of MAP_IDS) assert.equal(isLaunchMap(id), id === 'south-beach', id);
  // Source data is kept: every region still builds by URL.
  assert.equal(REGIONS.length, 6);
  for (const r of REGIONS) assert.equal(mapFromSearch('?map=' + r.id, null), r.id);
});

test('menus and travel offer nothing beyond South Beach on a launch map', () => {
  assert.deepEqual(pickerFor('south-beach').map((p) => p.id), ['south-beach']);
  assert.equal(canChooseMap('south-beach'), false);
  assert.equal(canChooseMap('south-beach', true), false);
  for (const id of MAP_IDS) if (id !== 'south-beach') assert.equal(travelAllowed('south-beach', id), false, id);
  // Development maps keep the full picker and travel.
  assert.equal(pickerFor('miami-downtown'), PICKER);
  assert.equal(canChooseMap('miami-downtown', true), true);
  assert.equal(travelAllowed('miami-downtown', 'miami-beach'), true);
});

test('lockTravel keeps pads to launch maps only and remembers the closed ones', () => {
  const pads = [{ id: 'a', to: 'miami-downtown' }, { id: 'b', to: 'miami-beach' }, { id: 'c', to: 'south-beach' }];
  const sb = lockTravel('south-beach', { travelPads: pads.slice() });
  assert.deepEqual(sb.travelPads.map((p) => p.id), ['c']);
  assert.deepEqual(sb.lockedPads.map((p) => p.id), ['a', 'b']);
  const dev = lockTravel('miami-downtown', { travelPads: pads.slice() });
  assert.equal(dev.travelPads.length, 3);
  assert.equal(dev.lockedPads, undefined);
});

test('a save left on another map plays South Beach and keeps the other session parked', () => {
  const downtown = { map: 'miami-downtown', mode: 'car', x: -1000, z: 300, heading: 0, garage: [] };
  const progress = { session: downtown, mapSessions: {} };
  const id = mapFromSearch('', 'miami-downtown');
  assert.equal(id, 'south-beach');
  const ses = selectMapSession(progress, id);
  assert.equal(ses, null, 'South Beach starts at its start place');
  assert.equal(progress.mapSessions['miami-downtown'], downtown, 'the Downtown session is kept');
});

test('explore counts on a launch map cover only what the map holds', () => {
  const ex = defaultExplore();
  ex.garages.found.push('g-downtown');
  ex.adventures.done.push('a-sandbar');
  const c = counts(ex, 40, { garages: [], adventures: [] });
  assert.equal(c.garagesTotal, 0);
  assert.equal(c.garagesFound, 0);
  assert.equal(c.adventuresTotal, 0);
  assert.ok(Number.isNaN(c.percent), 'no exploration on the map: the menu shows Areas seen');
  assert.deepEqual(ex.garages.found, ['g-downtown'], 'progress elsewhere is kept');
  const all = counts(ex, 40);
  assert.equal(all.garagesFound, 1);
});
