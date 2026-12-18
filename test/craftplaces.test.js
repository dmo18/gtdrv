// The South Beach map (the default) has boats, a seaplane, a helicopter and
// a tank in reach, each with a map icon, and every floating craft can be
// boarded from its deck (D 2026-12-10: "I don't see any helicopter
// anywhere. I don't see planes anywhere. I don't see tanks anywhere.").
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { attachExplore } from '../src/world/adventures.js';
import { createAircraft, stepAircraft } from '../src/entities/aircraft.js';
import { createBoat, stepBoat } from '../src/entities/boat.js';
import { findEnterable, createWalker, exitPosition } from '../src/entities/onfoot.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { craftHint } from '../src/systems/mapui.js';

const data = JSON.parse(fs.readFileSync(new URL('../src/world/data/south-beach.json', import.meta.url), 'utf8'));
const C = createMiamiCity(data, { region: 'south-beach' });
attachExplore(C);
const sp = C.spawn;
const near = (list, pred, r) => list.filter(pred).filter((s) => Math.hypot(s.x - sp.x, s.z - sp.z) < r);

test('South Beach: boats, a seaplane and a helicopter within 500 m of the start', () => {
  assert.ok(near(C.boatSpots, () => true, 500).length >= 2, 'boats near the start');
  assert.equal(near(C.aircraftSpots, (a) => a.spec === 'seaplane', 500).length, 1, 'a seaplane near the start');
  assert.equal(near(C.aircraftSpots, (a) => a.spec === 'heli' && !a.roof, 500).length, 1, 'a helicopter near the start');
});

test('South Beach: a creek dock with jet skis and a film-set tank, each with its icon', () => {
  const dock = C.piers.find((p) => p.label === 'Indian Creek Dock');
  assert.ok(dock, 'Indian Creek Dock');
  const skis = C.boatSpots.filter((b) => b.spec === 'jetski' && Math.hypot(b.x - (dock.x0 + dock.x1) / 2, b.z - (dock.z0 + dock.z1) / 2) < 30);
  assert.ok(skis.length >= 2, 'jet skis at the dock');
  for (const b of skis) assert.ok(C.shoreDist(b.x, b.z) < -4, `jet ski afloat at ${b.x}, ${b.z}`);
  assert.equal(C.tankSpots.filter((t) => t.place === 'backlot').length, 1, 'a backlot tank');
  const types = new Set(C.pois.map((p) => p.type));
  for (const t of ['marina', 'seaplane', 'helipad', 'backlot']) assert.ok(types.has(t), `map icon ${t}`);
  assert.equal(C.pois.filter((p) => p.type === 'marina').length, 5, 'Lummus Landing, Sunset Harbor, Pointe Marina, Indian Creek, the Seagrape Airstrip dock');
  for (const p of C.pois) assert.ok(!/[–—]/.test(p.label || ''), 'no long dashes in labels');
});

test('each seaplane is boarded from its deck, gets off onto the deck and takes off from open water', () => {
  const seas = C.aircraftSpots.filter((a) => a.spec === 'seaplane');
  assert.equal(seas.length, 3, 'Lummus Landing, Sunset Harbor and the Seagrape Airstrip dock');
  for (const s of seas) {
    // The pier it is moored by.
    const pier = C.piers.find((p) => Math.hypot(Math.max(p.x0, Math.min(p.x1, s.x)) - s.x, Math.max(p.z0, Math.min(p.z1, s.z)) - s.z) < 9);
    assert.ok(pier, `a pier by the seaplane at ${s.x}, ${s.z}`);
    const a = createAircraft('seaplane', s.x, s.z, s.heading);
    const world = { collision: createCollisionWorld(), city: C };
    stepAircraft(a, null, 1 / 60, world);
    assert.equal(a.onWater, true);
    // Standing on the deck nearest the plane.
    const w = createWalker(Math.max(pier.x0 + 1, Math.min(pier.x1 - 1, a.x)), Math.max(pier.z0 + 1, Math.min(pier.z1 - 1, a.z)));
    assert.equal(findEnterable(w, [a], 3.2), a, `in reach from ${pier.label}`);
    assert.ok(exitPosition(a, world).ok, 'steps out onto the deck');
    a.driver = 'player';
    let lift = null;
    for (let i = 0; i < 60 * 40 && lift === null; i++) {
      stepAircraft(a, { steer: 0, pitch: 0.3, throttle: 1, brake: 0 }, 1 / 60, world);
      if (!a.onGround && a.y > 2) lift = Math.hypot(a.x - s.x, a.z - s.z);
    }
    assert.ok(lift !== null && lift < 600, `${pier.label}: lifted off after ${lift} m`);
    assert.ok(!a.wrecked);
  }
});

test('Sunset Harbor Marina on the real bay shore, with open bay to cruise', () => {
  const p = C.piers.find((q) => q.label === 'Sunset Harbor Marina');
  assert.ok(p);
  // The bay west of it: water 500 m out and 1.5 km north and south.
  for (const [dx, dz] of [[-500, 0], [-300, -1500], [-300, 1500]]) assert.ok(C.shoreDist(p.x0 + dx, (p.z0 + p.z1) / 2 + dz) < -20, `bay at ${dx}, ${dz}`);
  assert.ok(C.boatSpots.filter((b) => Math.hypot(b.x - (p.x0 + p.x1) / 2, b.z - p.z0) < 50).length >= 4);
});

test('a boat at the creek dock drives off up the creek', () => {
  const s = C.boatSpots.find((b) => b.spec === 'speedboat' && b.z < -3000);
  assert.ok(s);
  const b = createBoat(s.spec, s.x, s.z, s.heading);
  b.driver = 'player';
  const w = { city: C, time: 0 };
  for (let i = 0; i < 60 * 8; i++) {
    w.time = i / 60;
    stepBoat(b, { steer: 0, throttle: 1, brake: 0, handbrake: false, pitch: 0 }, 1 / 60, w);
  }
  assert.ok(Math.hypot(b.x - s.x, b.z - s.z) > 80, `drove ${Math.hypot(b.x - s.x, b.z - s.z)} m`);
  assert.ok(C.shoreDist(b.x, b.z) < 0, 'still afloat');
  assert.ok(!b.wrecked);
});

test('the first-time craft line names the nearest place, its distance and way', () => {
  const t = craftHint(C, sp.x, sp.z);
  assert.match(t, /^A helicopter at Lummus Park Helipad, \d+ ft east\./);
  assert.ok(!/[–—]/.test(t));
  assert.equal(craftHint({ pois: [] }, 0, 0), '');
});
