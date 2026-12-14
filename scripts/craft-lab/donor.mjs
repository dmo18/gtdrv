// Target box of the craft a design replaces: the static part (rig code 0) of
// the game's own mesh, so the generated body keeps the craft's size, collision
// and camera. node scripts/craft-lab/donor.mjs <specId> -> {"box":[min xyz, max xyz]}
import { BOAT_SPECS } from '../../src/entities/boat.js';
import { AIRCRAFT_SPECS } from '../../src/entities/aircraft.js';
import { VEHICLE_SPECS } from '../../src/entities/vehicle.js';

export async function donorBox(id) {
  let g;
  if (BOAT_SPECS[id]) g = (await import('../../src/render/boatmesh.js')).createBoatMesh(BOAT_SPECS[id]).userData.body.geometry;
  else if (AIRCRAFT_SPECS[id]) g = (await import('../../src/render/aircraftmesh.js')).createAircraftMesh(AIRCRAFT_SPECS[id]).userData.body.geometry;
  else g = (await import('../../src/render/vehiclemesh.js')).createVehicleMesh(VEHICLE_SPECS[id]).userData.body.geometry;
  const p = g.attributes.position.array, h = g.attributes.aHng;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length / 3; i++) {
    if (h && Math.round(h.array[i * 4]) !== 0) continue;
    for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[i * 3 + k]); hi[k] = Math.max(hi[k], p[i * 3 + k]); }
  }
  return { box: [lo, hi] };
}
if (import.meta.url === 'file://' + process.argv[1]) console.log(JSON.stringify(await donorBox(process.argv[2])));
