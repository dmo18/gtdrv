// Outside QA 0.48.6 (Medium): a car turned across the gap between a
// building and a hedge, the gap shorter than the car, sat at 0 to 1 mph
// with the gas, the reverse and the wheel all tried. Now the player's car
// is lifted to the nearest clear pose after WEDGE_T s (entities/vehicle.js
// unwedge), and game.js sets it down on a road past STUCK_ROAD_T s.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCollisionWorld } from '../src/world/collision.js';
import { staticTouch } from '../src/core/contact.js';
import { createVehicle, stepVehicle, poseClear, freePose, WEDGE_T, STUCK_ROAD_T } from '../src/entities/vehicle.js';

const DT = 1 / 60;
const flatCity = { nodes: [], edges: [], shoreDist: () => 500 };

function wedged(gapExtra, head) {
  const col = createCollisionWorld();
  const v = createVehicle('compact', 0, 0, head);
  const gap = v.spec.length + gapExtra;
  col.addBox(-20, -10, 20, -gap / 2, 12, 'building');
  col.addBox(-20, gap / 2, 20, gap / 2 + 0.8, 1.2, 'hedge');
  return { v, world: { collision: col, city: flatCity, time: 0 }, col };
}

test('a car across a gap shorter than itself is freed within WEDGE_T + 1 s of gas, reverse and wheel', () => {
  for (const gapExtra of [0, -0.2, -0.4]) {
    for (const head of [Math.PI / 2, Math.PI / 2 + 0.3]) {
      const { v, world, col } = wedged(gapExtra, head);
      const h0 = v.heading;
      let freed = -1;
      for (let i = 0; i < 600 && freed < 0; i++) {
        const ph = Math.floor(i / 60) % 4;
        stepVehicle(v, { steer: ph < 2 ? 1 : -1, throttle: ph % 2 ? 0 : 1, brake: ph % 2 ? 1 : 0, handbrake: false, steerShape: true }, DT, world);
        if (Math.abs(v.heading - h0) > 0.6 || Math.hypot(v.x, v.z) > 3) freed = i * DT;
      }
      assert.ok(freed >= 0 && freed <= WEDGE_T + 1, `gap ${gapExtra} head ${head.toFixed(2)}: freed at ${freed}`);
      assert.ok(poseClear(v, col, v.x, v.z, v.heading) || v.unwedges === 0, 'set down clear');
    }
  }
});

test('freePose never goes through a wall, and an open car is not moved', () => {
  const col = createCollisionWorld();
  const v = createVehicle('compact', 0, 0, 0);
  const out = { x: 0, z: 0, h: 0 };
  assert.equal(freePose(v, col, 6, out), true);
  assert.equal(out.x, 0);
  assert.equal(out.z, 0);
  // Boxed in on three sides by tall walls, open to the west: out that way.
  col.addBox(2, -3, 3, 3, 10);
  col.addBox(-4, -1.7, 3, -0.85, 10);
  col.addBox(-4, 0.85, 3, 1.7, 10);
  assert.equal(poseClear(v, col, 0, 0, 0), false);
  assert.equal(freePose(v, col, 6, out), true);
  assert.ok(out.x < 0, 'west, the open side: ' + out.x);
});

test('a car held still against a wall with no pedal is left alone; stuck time runs only while pressing', () => {
  const { v, world } = wedged(-0.2, Math.PI / 2);
  for (let i = 0; i < 600; i++) stepVehicle(v, { steer: 0, throttle: 0, brake: 0, handbrake: false, steerShape: true }, DT, world);
  assert.equal(v.unwedges || 0, 0);
  assert.ok((v.stuckT || 0) < STUCK_ROAD_T);
});

// Owner playtest 0.58 (P0 "fire and sparks"): a fresh game's starter car drew a
// stream of orange scrape sparks from its middle for the first 9 s of driving.
// unwedge kept a seconds-since-touch counter in v.touchT, the field that holds
// the game time of the last static touch (core/contact.js) and that the
// scrape sparks read (render/effects.js: now - v.touchT < 0.1). At speed it
// wrote 9 there, so a game under 9.1 s old looked like a car grinding a wall.
test('driving in the open never reads as a touch: v.touchT is only ever a touch time', () => {
  for (const spec of ['convertible', 'sedan', 'suv', 'pickup', 'compact', 'muscle', 'sports', 'van']) {
    const col = createCollisionWorld();
    const v = createVehicle(spec, 0, 0, 0);
    const world = { collision: col, city: flatCity, time: 0 };
    for (let i = 0; i < 60 * 15; i++) {
      world.time = i * DT;
      stepVehicle(v, { steer: i % 240 < 120 ? 0.3 : -0.3, throttle: 1, brake: 0, handbrake: false, steerShape: true }, DT, world);
      const now = world.time;
      assert.ok(!(now - v.touchT < 0.1) && !(now - v.rubT < 0.1), `${spec} at ${now.toFixed(2)} s: no touch, touchT ${v.touchT}`);
    }
    assert.ok(Math.hypot(v.x, v.z) > 50, spec + ' drove');
  }
});

test('a real wall touch still stamps the touch time the sparks read', () => {
  const col = createCollisionWorld();
  col.addBox(8, -10, 12, 10, 6, 'building');
  const v = createVehicle('sedan', 0, 0, 0);
  const world = { collision: col, city: flatCity, time: 0 };
  let touched = false;
  for (let i = 0; i < 240 && !touched; i++) {
    world.time = 20 + i * DT;
    stepVehicle(v, { steer: 0, throttle: 1, brake: 0, handbrake: false, steerShape: true }, DT, world);
    if (v.impact > 0) staticTouch(v, world.time, v.impact); // as game.js does after each step
    if (world.time - v.touchT < 0.1) touched = true;
  }
  assert.ok(touched, 'the wall touch is seen');
});
