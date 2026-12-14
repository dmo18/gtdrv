import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAB_CRAFT } from '../src/render/labcraft.js';
import { loadCrafts } from '../src/render/craftmodels.js';
import { BOAT_SPECS } from '../src/entities/boat.js';
import { AIRCRAFT_SPECS } from '../src/entities/aircraft.js';
import { VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { createBoatMesh } from '../src/render/boatmesh.js';
import { createAircraftMesh } from '../src/render/aircraftmesh.js';
import { createVehicleMesh } from '../src/render/vehiclemesh.js';

const list = Object.values(LAB_CRAFT);
// Moving (rigged) triangles of a hullkit geometry.
function moving(g) {
  const h = g.attributes.aHng, idx = g.index.array;
  if (!h) return 0;
  let n = 0;
  for (let t = 0; t < idx.length; t += 3) if ([0, 1, 2].some((k) => Math.round(h.array[idx[t + k] * 4]))) n++;
  return n;
}

// Generated crafts replace the static body at near and far levels and keep
// every rigged part (rotors, propellers, surfaces, gear) of the game's mesh.
test('promoted generated crafts draw their own shell and keep the moving parts', { skip: list.length === 0 && 'no promoted crafts' }, async () => {
  const before = new Map();
  for (const c of list) {
    if (BOAT_SPECS[c.spec]) before.set(c.spec, moving(createBoatMesh(BOAT_SPECS[c.spec]).userData.body.geometry));
    if (AIRCRAFT_SPECS[c.spec]) before.set(c.spec, moving(createAircraftMesh(AIRCRAFT_SPECS[c.spec]).userData.body.geometry));
  }
  await loadCrafts();
  for (const c of list) {
    const m = BOAT_SPECS[c.spec] ? createBoatMesh(BOAT_SPECS[c.spec]) : AIRCRAFT_SPECS[c.spec] ? createAircraftMesh(AIRCRAFT_SPECS[c.spec]) : createVehicleMesh(VEHICLE_SPECS[c.spec]);
    const ud = m.userData;
    assert.ok(ud.body.geometry.userData.generated, c.spec + ': generated near body');
    if (ud.lod && ud.lod.levels) assert.ok(ud.lod.levels.at(-1).object.geometry.userData.generated, c.spec + ': generated far level');
    else assert.ok(ud.far.geometry.userData.generated && ud.bodyMid.geometry.userData.generated, c.spec + ': generated mid and far');
    if (before.has(c.spec)) assert.equal(moving(ud.body.geometry), before.get(c.spec), c.spec + ': rigged parts kept');
    for (const v of ud.body.geometry.attributes.position.array) assert.ok(Number.isFinite(v));
  }
});
