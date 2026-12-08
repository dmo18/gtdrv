// Owner feedback 2026-12-08: "when in a store, it's hard to navigate around".
// Walking with the stick in each room (src/world/interiors.js layouts, the
// walker of entities/onfoot.js, the room rules of systems/interiors.js):
// the counter, the car on show and the door are a short straight walk from
// where the player comes in; walking at the front wall beside the door is
// steered into the opening and leaves; the counter has a ring on the floor.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { planFronts } from '../src/world/sbfronts.js';
import { ROOMS, roomLayout, fillPocket, toWorld, toLocal, ARRIVE_V, headingIn } from '../src/world/interiors.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { createWalker, stepWalker } from '../src/entities/onfoot.js';
import { createInteriors, SHOP_HINT } from '../src/systems/interiors.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { buildRoomGeometry } from '../src/render/interiormesh.js';

const FRAME = { ox: 100, oz: -40, tx: 0.19, tz: -0.98, nx: 0, nz: 0 };
{
  const l = Math.hypot(FRAME.tx, FRAME.tz);
  FRAME.tx /= l; FRAME.tz /= l; FRAME.nx = -FRAME.tz; FRAME.nz = FRAME.tx;
}
const DT = 1 / 60;

// Walk straight at a point (the stick held toward it); seconds taken, or -1.
function walk(world, w, to, r = 0.5, maxS = 10) {
  const input = { moveX: 0, moveY: 1, sprint: false };
  for (let k = 0; k < maxS * 60; k++) {
    const h = Math.atan2(to.z - w.z, to.x - w.x);
    stepWalker(w, input, DT, world, h);
    if (Math.hypot(to.x - w.x, to.z - w.z) < r) return (k + 1) / 60;
  }
  return -1;
}

test('shop rooms: counter, car on show and the door a short straight walk from the way in', () => {
  for (const id of Object.keys(ROOMS)) {
    const L = roomLayout(id);
    const world = { collision: fillPocket(createCollisionWorld(), L, FRAME), city: null, crafts: [] };
    const s = toWorld(FRAME, 0, ARRIVE_V);
    const w = createWalker(s.x, s.z, headingIn(FRAME));
    const tC = walk(world, w, toWorld(FRAME, L.customer.u, L.customer.v));
    assert.ok(tC > 0 && tC <= 4, id + ': to the counter in ' + tC + ' s');
    if (L.display) {
      const tS = walk(world, w, toWorld(FRAME, L.display.u + 3.4, L.display.v - 1.2));
      assert.ok(tS > 0 && tS <= 4, id + ': to the car on show in ' + tS + ' s');
    }
    const tD = walk(world, w, toWorld(FRAME, 0, 0.8));
    assert.ok(tD > 0 && tD <= 5, id + ': back to the door in ' + tD + ' s');
  }
  // The two small rooms grew (8 by 7.5 m before).
  assert.ok(ROOMS.gear.d >= 9 && ROOMS.clothing.w >= 10 && ROOMS.clothing.d >= 9);
});

function inRoom(id) {
  const city = regionCity('south-beach');
  city.fronts = planFronts(city);
  const input = { moveX: 0, moveY: 0 };
  const shown = [];
  const game = {
    city, events: createEvents(), progress: defaultProgress(), clock: 12, input, camHeading: 0,
    hud: { toast() {} },
    player: { x: 0, z: 0, y: 0, heading: 0, vehicle: null, mode: 'foot', wanted: 0, walker: createWalker(0, 0, 0) },
    vehicles: [], garage: [],
  };
  const it = createInteriors(game, null, { createHud: () => ({ show(s) { shown.push(s); }, hide() {}, place() {} }) });
  assert.ok(it.enter(id));
  return { game, it, input, shown };
}

test('shop rooms: pushing at the front wall beside the door slides into the opening and out', () => {
  for (const id of Object.keys(ROOMS)) {
    for (const side of [-1, 1]) {
      const { game, it, input, shown } = inRoom(id);
      assert.equal(shown[0].hint, SHOP_HINT);
      const pl = it.places.find((p) => p.id === id), f = pl.frame, w = game.player.walker;
      // Stand 1.9 m beside the door, close to the front wall, and hold the stick straight at the wall.
      const p0 = toWorld(f, side * 1.9, 0.9);
      w.x = w.px = p0.x; w.z = w.pz = p0.z;
      game.camHeading = Math.atan2(f.nz, f.nx); // the camera looks out of the door: forward is out
      input.moveY = 1;
      let t = 0;
      while (it.inside && t < 6 * 60) {
        stepWalker(w, input, DT, it.world, game.camHeading);
        it.fixedUpdate(DT);
        t++;
      }
      assert.equal(it.inside, '', id + ' side ' + side + ': still inside after 6 s at the wall');
      assert.ok(t / 60 <= 3, id + ' side ' + side + ': out in ' + (t / 60).toFixed(2) + ' s');
      assert.ok(it.doorPulls > 0);
    }
  }
  // Standing still at the wall, or walking along it, pulls nothing.
  const { game, it, input } = inRoom('gear');
  const f = it.places.find((p) => p.id === 'gear').frame, w = game.player.walker;
  const p0 = toWorld(f, 1.9, 0.9);
  w.x = w.px = p0.x; w.z = w.pz = p0.z;
  for (let k = 0; k < 120; k++) { stepWalker(w, input, DT, it.world, 0); it.fixedUpdate(DT); }
  assert.equal(it.doorPulls, 0);
  assert.ok(Math.abs(toLocal(f, w.x, w.z).u - 1.9) < 0.05);
});

test('shop rooms: the yellow ring on the floor at the counter and arrows to the door, in the glow mesh', () => {
  for (const id of Object.keys(ROOMS)) {
    const L = roomLayout(id);
    const g = buildRoomGeometry(L, 0);
    const pos = g.glow.getAttribute('position').array, col = g.glow.getAttribute('color').array;
    let ring = 0, arrows = 0;
    for (let i = 0; i < pos.length / 3; i++) {
      const u = pos[i * 3], y = pos[i * 3 + 1], v = -pos[i * 3 + 2];
      if (y < 0.02 && Math.abs(Math.hypot(u - L.customer.u, v - L.customer.v) - 0.58) < 0.1 && col[i * 4] > 0.9 && col[i * 4 + 1] > 0.7) ring++;
      if (Math.abs(y - 0.032) < 0.002 && v < 2.3 && Math.abs(u) < 0.5) arrows++;
    }
    assert.ok(ring >= 100, id + ': ring vertices ' + ring);
    assert.ok(arrows >= 30, id + ': arrow vertices ' + arrows);
  }
});
