// Planter boxes are solid (D 2026-12-31, on the card "which soft street
// things should stop a car and a person": "Planters and yard walls solid";
// hedges stay soft, light fences still break). A bed of shrubs on paving
// stands in a 45 cm concrete curb (world/lots.js, drawn by render/lotmesh.js):
// a car stood inside that box. A bed on a lawn has no curb and stays soft, as
// the rule of 2026-12-04 says of plants.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCollisionWorld, addLotSolids } from '../src/world/collision.js';
import { propShapes, PROP_SOLIDS, curbSolid } from '../src/world/propsolid.js';
import { createVehicle, stepVehicle } from '../src/entities/vehicle.js';
import { createWalker, stepWalker } from '../src/entities/onfoot.js';
import { regionCity } from './regionfixture.js';
import { dressLot } from '../src/world/lots.js';
import { groundOf } from '../src/world/ground.js';

const DT = 1 / 60;
const bed = (h) => ({ kind: 'bed', x: 0, z: 0, heading: 0, l: 8, w: 1.4, h, solid: true });
function drive(feat, speedKind = 'sedan') {
  const col = createCollisionWorld();
  addLotSolids(col, [feat], 1);
  const v = createVehicle(speedKind, 0, -14, Math.PI / 2);
  for (let t = 0; t < 300; t++) stepVehicle(v, { throttle: 1, brake: 0, steer: 0 }, DT, { collision: col, city: null, time: 0 });
  return v;
}

test('a car is stopped by a planter box and drives through a lawn bed', () => {
  const a = drive(bed(0.45));
  assert.ok(a.z + a.spec.length / 2 < -0.7 + 0.35, `the nose is at z ${(a.z + a.spec.length / 2).toFixed(2)} (the box's face is at -0.7)`);
  const b = drive(bed(0));
  assert.ok(b.z > 5, `through the lawn bed (z ${b.z.toFixed(1)})`);
});

test('a person is stopped by a planter box and walks through a lawn bed', () => {
  for (const [h, stops] of [[0.45, true], [0, false]]) {
    const col = createCollisionWorld();
    addLotSolids(col, [bed(h)], 1);
    const w = createWalker(0, -4, Math.PI / 2);
    for (let t = 0; t < 240; t++) stepWalker(w, { moveX: 0, moveY: 1 }, DT, { collision: col, city: null }, Math.PI / 2);
    const moved = Math.hypot(w.x, w.z + 4);
    assert.ok(moved > 1, `the walker walked (${moved.toFixed(1)} m)`);
    const inBox = Math.abs(w.x) < 4 && Math.abs(w.z) < 0.7;
    if (stops) assert.ok(!inBox && w.z < -0.7 + 0.05, `outside the box (z ${w.z.toFixed(2)})`);
    else assert.ok(w.z > 0.7, `through the bed (z ${w.z.toFixed(2)})`);
  }
});

test('the shape is the box with its shrubs, in both shape makers; hedges, shrubs and soft fences are as they were', () => {
  assert.equal(curbSolid(PROP_SOLIDS.bed, bed(0.45)), 0.9);
  assert.equal(curbSolid(PROP_SOLIDS.bed, bed(0)), 0);
  assert.equal(curbSolid(PROP_SOLIDS.hedge, { h: 1.6 }), 0);
  const list = [];
  assert.equal(propShapes('bed', 0, 0, 0, 0, list, bed(0.45)), 1);
  // As tall as the box with its shrubs: a clear-spot check 0.5 m up must see it (scripts/building-sweep.mjs).
  assert.equal(list[0].h, 0.9);
  const col = createCollisionWorld();
  addLotSolids(col, [bed(0.45)], 1);
  assert.ok(col.resolveCircle(0, 0, 1, 0.5).hit, 'seen 0.5 m up');
  assert.equal(propShapes('bed', 0, 0, 0, 0, [], bed(0)), 0);
  for (const k of ['hedge', 'shrub', 'bed']) assert.equal(PROP_SOLIDS[k].mode, 'soft');
  assert.equal(PROP_SOLIDS.fence.mode, 'break');
});

test('South Beach has planter boxes, and none stands on a road', () => {
  const city = regionCity('south-beach');
  const G = groundOf(city);
  let boxes = 0, onRoad = 0;
  const feats = [];
  for (const lot of city.lots) {
    if (!lot || lot.type === 'verge' || lot.type === 'airfield') continue;
    feats.length = 0;
    dressLot(city, lot, feats);
    for (const f of feats) {
      if (f.kind !== 'bed' || !(f.h > 0.05)) continue;
      boxes++;
      const c = Math.cos(f.heading || 0), s = Math.sin(f.heading || 0);
      for (const t of [-1, 0, 1]) if (G.surfaceAt(f.x + c * t * f.l / 2, f.z + s * t * f.l / 2) === 1) { onRoad++; break; }
    }
  }
  assert.ok(boxes > 20, `${boxes} planter boxes`);
  assert.equal(onRoad, 0, 'planter boxes with an end on the asphalt');
});
