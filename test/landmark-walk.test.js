// Walkable landmark surfaces (docs/STATUS.md B1 stair fix): a real walker
// climbs the Tidewater Arena plaza stair from the Biscayne Boulevard side to
// the lobby terrace and comes back down; a car cannot drive onto it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { createCollisionWorld, fillCollision, attachLotCollision } from '../src/world/collision.js';
import { dressLot, clearWalkways } from '../src/world/lots.js';
import { groundFn } from '../src/world/ground.js';
import { walkSurface, landmarkShapesOf, inside } from '../src/world/landmarkshapes.js';
import { createWalker, stepWalker } from '../src/entities/onfoot.js';
import { createVehicle, stepVehicle } from '../src/entities/vehicle.js';

const data = JSON.parse(fs.readFileSync(new URL('../src/world/data/miami-downtown.json', import.meta.url), 'utf8'));
const city = createMiamiCity(data);
const collision = createCollisionWorld();
fillCollision(city, collision);
attachLotCollision(city, collision, dressLot);
const world = { city, collision, crafts: [] };
const ground = groundFn(city);
const DT = 1 / 60, TERRACE = 5.1;
const stair = landmarkShapesOf(city).walks[0];

// Steps the walker with one constant stick; checks every step.
function walk(w, cam, my, seconds, done) {
  for (let i = 0; i < seconds * 60; i++) {
    const y0 = w.y;
    stepWalker(w, { moveX: 0, moveY: my }, DT, world, cam);
    assert.ok(Number.isFinite(w.x + w.y + w.z), 'finite');
    // Never inside a solid: nothing taller than a step above the feet holds the
    // body (on the ground: the first step's box edge, 0.5 m, may be underfoot).
    assert.ok(!collision.resolveCircle(w.x, w.z, 0.2, w.up ? w.y + 1.6 : 0.6).hit, `inside a solid at ${w.x.toFixed(1)}, ${w.z.toFixed(1)}, y ${w.y.toFixed(2)}`);
    // On the stair the feet follow its surface, a small step at a time.
    if (w.up) {
      assert.ok(Math.abs(w.y - walkSurface(city, w.x, w.z)) < 1e-9, 'feet on the surface');
      assert.ok(Math.abs(w.y - y0) <= 0.2, `a jump of ${(w.y - y0).toFixed(2)} m`);
    } else assert.ok(Math.abs(w.y - ground(w.x, w.z)) < 1e-9, 'feet on the ground');
    if (done(w)) return (i + 1) / 60;
  }
  return -1;
}

test('the stair is a walkable surface off the roads and the listed parking spots', () => {
  assert.ok(stair, 'the Tidewater recipe has a walkable part');
  for (let i = 0; i < stair.p.length; i += 2) assert.ok(!city.onRoad(stair.p[i], stair.p[i + 1]), 'off the road');
  for (const q of city.parkingSpots) assert.ok(walkSurface(city, q.x, q.z) < 0, `spot ${q.x}, ${q.z} under the stair`);
  // Low steps: the drawn stair has 20 risers of about a quarter of a meter.
  const L = landmarkShapesOf(city).list.find((l) => l.shape.id === 'kaseya-center');
  const tops = [...new Set(L.parts.filter((p) => p.t === 'prism' && p.near && !p.far && p.y1 <= TERRACE && p.y0 === 0 && !p.solid).map((p) => +p.y1.toFixed(3)))].sort((a, b) => a - b);
  assert.ok(tops.length >= 20 && tops[tops.length - 1] === TERRACE, `${tops.length} steps`);
  for (let k = 1; k < tops.length; k++) assert.ok(tops[k] - tops[k - 1] >= 0.17 - 1e-9 && tops[k] - tops[k - 1] <= 0.34 + 1e-9, 'riser');
  // No lot feature (tree, parked car, bench) is left standing in it.
  const out = [];
  for (const lot of city.lots) {
    if (!lot || lot.x1 < stair.cx0 || lot.x0 > stair.cx1 || lot.z1 < stair.cz0 || lot.z0 > stair.cz1) continue;
    clearWalkways(city, lot, dressLot(city, lot, out));
    for (const f of out) assert.ok(!inside(stair.clear, f.x, f.z), `${f.kind} in the stair or the way to it at ${f.x}, ${f.z}`);
  }
});

test('a walker climbs from the Biscayne Boulevard sidewalk to the terrace and walks back down, with a constant stick', () => {
  for (const z of [-170, -176, -182]) {
    // The sidewalk of the boulevard, west of the plaza.
    let sx = -905;
    while (sx > -935 && !(ground(sx, z) > 0.1 && !city.onRoad(sx, z))) sx -= 0.5;
    assert.ok(sx > -935, `a sidewalk at z ${z}`);
    const w = createWalker(sx, z, 0);
    const up = walk(w, 0, 1, 60, (q) => q.up && q.y > TERRACE - 0.01 && q.x > -872);
    assert.ok(up > 0, `z ${z}: reached x ${w.x.toFixed(1)}, y ${w.y.toFixed(2)}`);
    assert.ok(Math.abs(w.y - TERRACE) <= 0.3 && w.up === 1, `on the terrace at ${w.y}`);
    assert.ok(up < 40, `the climb took ${up.toFixed(1)} s`);
    const down = walk(w, 0, -1, 60, (q) => !q.up && q.x < -897);
    assert.ok(down > 0, `z ${z}: back down, reached x ${w.x.toFixed(1)}, y ${w.y.toFixed(2)}`);
    assert.ok(w.y < 0.3 && w.up === 0, 'on the ground again');
  }
});

test('walking off a side edge of the stair steps down to the ground; from the ground its side is a wall', () => {
  const w = createWalker(-896, -176, 0);
  assert.ok(walk(w, 0, 1, 30, (q) => q.up && q.y > 2.5 && q.y < 3.2) > 0, 'part way up');
  // South along the steps to the stair's cut end (the car park side).
  const y = w.y;
  const off = walk(w, Math.PI / 2, 1, 30, (q) => !q.up);
  assert.ok(off > 0 && w.y < 0.3 && w.z > -164.5, `stepped down at ${w.x.toFixed(1)}, ${w.z.toFixed(1)}`);
  assert.ok(y > 2.5, 'from part way up');
  walk(w, Math.PI / 2, 1, 0.5, () => false);
  // Back toward the stair from the ground beside it: no way up its side.
  walk(w, -Math.PI / 2, 1, 4, () => false);
  assert.ok(!w.up && w.y < 0.3 && w.z > -165, `kept on the ground by the side wall: ${w.x.toFixed(1)}, ${w.z.toFixed(1)}, y ${w.y.toFixed(2)}`);
});

test('a car driven at the stair from three angles neither enters it nor gets stuck', () => {
  for (const [x, z, hd] of [[-905, -176, 0], [-900, -196, 0.5], [-903, -168, -0.25]]) {
    const v = createVehicle('sedan', x, z, hd);
    for (let i = 0; i < 6 * 60; i++) {
      stepVehicle(v, { throttle: 1 }, DT, world);
      assert.ok(Number.isFinite(v.x + v.z + v.heading), 'finite');
      // Its middle never gets onto the stair above the first step.
      assert.ok(walkSurface(city, v.x, v.z) < 0.6, `car on the stair at ${v.x.toFixed(1)}, ${v.z.toFixed(1)}`);
    }
    const bx = v.x, bz = v.z;
    for (let i = 0; i < 5 * 60; i++) stepVehicle(v, { throttle: 0, brake: 1 }, DT, world);
    assert.ok(Math.hypot(v.x - bx, v.z - bz) > 3, `backs away (${Math.hypot(v.x - bx, v.z - bz).toFixed(1)} m) from ${bx.toFixed(1)}, ${bz.toFixed(1)}`);
  }
});

test('every walkable part of every recipe is reachable on foot from its low edge to its top', () => {
  const walks = landmarkShapesOf(city).walks;
  assert.ok(walks.length >= 1);
  for (const part of walks) {
    // Its lowest and highest points on a 1 m grid.
    let lo = null, hi = null;
    for (let x = part.x0; x <= part.x1; x += 1) {
      for (let z = part.z0; z <= part.z1; z += 1) {
        const s = walkSurface(city, x, z);
        if (s < 0) continue;
        if (!lo || s < lo.s) lo = { x, z, s };
        if (!hi || s > hi.s) hi = { x, z, s };
      }
    }
    assert.ok(lo && hi && lo.s <= 0.6 && hi.s > lo.s + 1, `a low edge at ${lo && lo.s} and a top at ${hi && hi.s}`);
    const w = createWalker(lo.x, lo.z, 0);
    let t = -1;
    for (let i = 0; i < 90 * 60 && t < 0; i++) {
      stepWalker(w, { moveX: 0, moveY: 1 }, DT, world, Math.atan2(hi.z - w.z, hi.x - w.x));
      assert.ok(Number.isFinite(w.x + w.y + w.z));
      if (w.up && w.y >= hi.s - 0.3) t = i / 60;
    }
    assert.ok(t > 0, `reached y ${w.y.toFixed(2)} of ${hi.s.toFixed(2)} at ${w.x.toFixed(1)}, ${w.z.toFixed(1)}`);
  }
});
