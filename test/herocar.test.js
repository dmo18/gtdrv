// The hero level: the player's own car on Normal and High swaps in a finer
// near body and wheels (vehiclemesh.js setHeroDetail / heroEntry), and
// gives them back when the player leaves it or the tier drops to Low.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { VEHICLE_SPECS, createVehicle } from '../src/entities/vehicle.js';
import { buildCar } from '../src/render/carbody.js';
import { createVehicleMesh, updateVehicleMesh, setHeroDetail, heroEntry } from '../src/render/vehiclemesh.js';

const tris = (g) => g.index.count / 3;
const box = (g) => new THREE.Box3().setFromBufferAttribute(g.attributes.position);

test('hero body: finer than the traffic body, same size, every car body builds, under 11k triangles', () => {
  for (const spec of Object.values(VEHICLE_SPECS)) {
    if (spec.body === 'bike') continue;
    const n = buildCar(spec, true), h = buildCar(spec, true, false, 0, true);
    assert.ok(tris(h.body) > tris(n.body) * 1.2, `${spec.id} ${tris(n.body)} -> ${tris(h.body)}`);
    assert.ok(tris(h.body) < 11000, `${spec.id} hero ${tris(h.body)}`);
    const a = box(n.body), b = box(h.body);
    for (const k of ['x', 'y', 'z']) {
      assert.ok(Math.abs(a.min[k] - b.min[k]) < 0.03 && Math.abs(a.max[k] - b.max[k]) < 0.03, `${spec.id} ${k} bounds`);
    }
    // The hero build leaves the next traffic build as it was.
    assert.equal(tris(buildCar(spec, true).body), tris(n.body));
  }
});

test('hero swap: only the player-driven car, only while hero detail is on', () => {
  const spec = VEHICLE_SPECS.sedan;
  const mesh = createVehicleMesh(spec, spec.colors[0]);
  const ud = mesh.userData;
  const base = ud.body.geometry, wheel = ud.wheelLevels[0].geometry;
  const v = createVehicle('sedan', 0, 0, 0);
  setHeroDetail(true);
  updateVehicleMesh(mesh, v, 1, 0);
  assert.equal(ud.body.geometry, base, 'traffic car keeps the traffic body');
  v.driver = 'player';
  updateVehicleMesh(mesh, v, 1, 0);
  assert.equal(ud.body.geometry, heroEntry(spec).body);
  assert.equal(ud.wheelLevels[0].geometry, heroEntry(spec).wheel);
  assert.ok(tris(ud.wheelLevels[0].geometry) > tris(wheel));
  setHeroDetail(false); // Low
  updateVehicleMesh(mesh, v, 1, 0);
  assert.equal(ud.body.geometry, base);
  setHeroDetail(true);
  updateVehicleMesh(mesh, v, 1, 0);
  v.driver = null;
  updateVehicleMesh(mesh, v, 1, 0);
  assert.equal(ud.body.geometry, base);
  assert.equal(ud.wheelLevels[0].geometry, wheel);
  setHeroDetail(false);
});
