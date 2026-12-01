// The one-time move of a Beach save to South Beach (core/save.js
// migrateSouthBeach): cars left outside the slice stay in the Beach, the
// move is tried again if the save cannot be written, and it runs once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateSouthBeach, saveProgress, loadProgress, SB_FLAG, SB_REGION, SB_FROM } from '../src/core/save.js';
import { regionFor } from '../src/world/regions.js';

function store(failOn = null) {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { if (failOn && failOn(k)) throw new Error('full'); m.set(k, String(v)); },
    removeItem: (k) => m.delete(k),
    m,
  };
}
const KEY = 'test.map';
const sb = regionFor(SB_REGION);
const C = sb.crop || sb;
const cx = (C.x0 + C.x1) / 2, cz = (C.z0 + C.z1) / 2;
const spec = 'muscle';
const car = (x, z) => ({ spec, color: 1, health: 1, x, z, heading: 0 });

function beachSave(s) {
  const p = loadProgress(s);
  p.session = { map: SB_FROM, mode: 'foot', x: cx, z: cz, heading: 0, craft: null, garage: [car(cx + 20, cz), car(C.x0 - 900, cz)] };
  assert.ok(saveProgress(s, p));
}

test('a Beach save inside the slice moves; a car parked outside the slice stays in the Beach', () => {
  const s = store();
  beachSave(s);
  assert.equal(migrateSouthBeach(s, SB_FROM, KEY), SB_REGION);
  const p = loadProgress(s);
  assert.equal(p.session.map, SB_REGION);
  assert.equal(p.session.mode, 'foot');
  assert.equal(p.session.garage.length, 1);
  assert.ok(Math.abs(p.session.garage[0].x - (cx + 20)) < 0.01);
  assert.equal(p.mapSessions[SB_FROM].garage.length, 1);
  assert.ok(p.mapSessions[SB_FROM].garage[0].x < C.x0);
  assert.equal(s.getItem(SB_FLAG), '1');
  // Once: a later Beach choice is left alone.
  assert.equal(migrateSouthBeach(s, SB_FROM, KEY), SB_FROM);
});

test('a save that cannot be written leaves the move for the next start', () => {
  let full = false;
  const s = store((k) => full && k !== SB_FLAG);
  beachSave(s);
  full = true;
  assert.equal(migrateSouthBeach(s, SB_FROM, KEY), SB_FROM);
  assert.equal(s.getItem(SB_FLAG), null);
  full = false;
  assert.equal(migrateSouthBeach(s, SB_FROM, KEY), SB_REGION);
  assert.equal(loadProgress(s).session.map, SB_REGION);
});

test('a new player gets South Beach with nothing moved', () => {
  const s = store();
  assert.equal(migrateSouthBeach(s, null, KEY), null);
  assert.equal(s.getItem(SB_FLAG), '1');
});
