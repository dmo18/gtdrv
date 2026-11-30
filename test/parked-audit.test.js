// R6 collision and parked cars (scripts/parked-audit.mjs, reduced): parked
// car footprints clear of buildings, props, each other and off-surface
// spots; walkers, peds and driven cars kept out of buildings; walkers and
// peds kept out of parked and moving cars (and the static lot cars); the
// curb cars' collision layer complete near the player at speed. The whole
// audit (five regions and the island) is `node scripts/parked-audit.mjs`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { auditWorld, parkedCars, auditParked, auditWalls, auditCarBodies, auditStaticCars, auditCurbLayer } from '../scripts/parked-audit.mjs';
import { bayPose, LOT_MIX_IDX, BAY_SIDE, lotCarHalf } from '../src/world/baycars.js';
import { pushOutOfRect, rectBoxDepth, rectRectDepth } from '../src/world/footprint.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { createCurbCarLayer } from '../src/systems/parked.js';

const POSE = { x: 0, z: 0, yaw: 0, spec: 0, color: 0, hl: 0, hw: 0 };

test('bay pose: a car keeps to its room, shifts at most 25 cm, else a shorter model, else none', () => {
  const mix = LOT_MIX_IDX.midtown;
  let shorter = 0, none = 0, shifted = 0;
  for (let i = 0; i < 400; i++) {
    const bx = 100 + i * 2.5, bz = 40;
    for (const [fwd, back] of [[3.6, 3.6], [3.6, 2.5], [2.5, 2.5], [2.6, 2.3], [2.2, 2.2]]) {
      if (!bayPose(bx, bz, 0, fwd, back, mix, POSE)) { none++; continue; }
      // Heading 0: the car's axis is +z, the row along x.
      const c = Math.cos(POSE.yaw), s = Math.sin(POSE.yaw);
      const along = POSE.hl * Math.abs(s) + POSE.hw * Math.abs(c), side = POSE.hl * Math.abs(c) + POSE.hw * Math.abs(s);
      assert.ok(POSE.z - bz + along <= fwd + 1e-6 && bz - POSE.z + along <= back + 1e-6, `room ${fwd} ${back}: car spans ${(POSE.z - bz - along).toFixed(2)} to ${(POSE.z - bz + along).toFixed(2)}`);
      assert.ok(Math.abs(POSE.x - bx) + side <= BAY_SIDE + 1e-6, 'within its bay sideways');
      assert.ok(Math.abs(POSE.z - bz) <= 0.25 + 1e-9);
      if (Math.abs(POSE.z - bz) > 1e-6) shifted++;
      if (fwd + back < 5.2) shorter += lotCarHalf(POSE.spec) <= 2.5 ? 1 : 0;
    }
  }
  assert.ok(shifted > 0 && shorter > 0 && none > 0, `${shifted} shifted, ${shorter} short, ${none} empty`);
});

test('footprint helpers: overlap depths and the way out of a car', () => {
  assert.ok(rectBoxDepth(0, 0, 0, 2.4, 0.9, 2.3, -1, 4, 1) > 0, 'a nose into a wall');
  assert.ok(rectBoxDepth(0, 0, 0, 2.4, 0.9, 2.5, -1, 4, 1) < 0);
  assert.ok(rectRectDepth(0, 0, 0, 2.4, 0.9, 4.7, 0, 0, 2.4, 0.9) > 0 && rectRectDepth(0, 0, 0, 2.4, 0.9, 4.9, 0, 0, 2.4, 0.9) < 0);
  const o = { x: 0, z: 0, nx: 0, nz: 0, depth: 0 };
  // A walker at the nose corner leaves by the nearest side, not through.
  pushOutOfRect(2.3, 0.5, 0.35, 0, 0, 0, 2.4, 0.9, o);
  assert.ok(o.depth > 0 && Math.abs(o.x - 2.75) < 1e-9 && o.z === 0.5, `out at ${o.x}, ${o.z}`);
  pushOutOfRect(0.2, 0.8, 0.35, 0, 0, 0, 2.4, 0.9, o);
  assert.ok(Math.abs(o.z - 1.25) < 1e-9, 'out by the side');
  pushOutOfRect(5, 5, 0.35, 0, 0, 0, 2.4, 0.9, o);
  assert.equal(o.depth, 0);
});

test('curb car layer: the two circles reach both ends of a long car', () => {
  const col = createCollisionWorld();
  const layer = createCurbCarLayer();
  col.addLayer(layer);
  layer.set(new Float32Array([100, 200, 0]), 1, new Float32Array([2.975]));
  assert.ok(col.resolveCircle(102.8, 200, 0.1, 0).hit, 'the nose of a 5.95 m van is solid');
  assert.ok(!col.resolveCircle(103.2, 200, 0.1, 0).hit);
});

// The audit's world: Miami South (the smallest region) and the island.
const south = auditWorld('miami-south');
const southCars = parkedCars(south);

test('parked cars (South, island): no footprint in a building, a prop, another car or off its surface', () => {
  for (const [id, W, cars] of [['miami-south', south, southCars], ['island', auditWorld('island'), null]]) {
    const P = auditParked(W, cars ? { cars } : {});
    assert.ok(P.total.cars > 900, `${id}: ${P.total.cars} cars`);
    for (const k of ['building', 'prop', 'car', 'surface']) assert.equal(P.total[k], 0, `${id}: ${P.total[k]} cars overlap (${k}): ${JSON.stringify(P.bad.slice(0, 3))}`);
  }
});

test('the static lot cars stop a walker at their drawn body (South)', () => {
  const S = auditStaticCars(south, southCars, { n: 60 });
  assert.ok(S.runs > 100, `${S.runs} runs`);
  assert.equal(S.walker, 0, `worst ${S.walkerWorst} m into a lot car`);
});

test('walls (South): walkers, peds and driven cars never get into a building', () => {
  const R = auditWalls(south, { n: 50 });
  assert.ok(R.samples >= 40, `${R.samples} wall samples`);
  assert.equal(R.walker, 0, `walker ${R.walkerWorst} m in`);
  assert.equal(R.ped, 0, `ped ${R.pedWorst} m in`);
  assert.equal(R.car, 0, `car ${R.carWorst} m in`);
});

test('walkers and peds slide off parked and moving cars, never into them', () => {
  const B = auditCarBodies(null, { specs: ['compact', 'crewcab', 'truck'] });
  assert.equal(B.walker, 0, `walker ${B.walkerWorst} m in`);
  assert.equal(B.ped, 0, `ped ${B.pedWorst} m in`);
  assert.equal(B.moving, 0, `moving car ${B.movingWorst} m into a walker`);
});

test('curb car layer: every drawn curb car near the player is solid, driving at 90 m/s (South)', () => {
  const C = auditCurbLayer(south, { runs: 3, speed: 90 });
  assert.ok(C.runs === 3 && C.near > 50, JSON.stringify(C));
  assert.equal(C.misses, 0);
});
