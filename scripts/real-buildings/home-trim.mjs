// Dev-time tool (docs/REAL_BUILDINGS.md "The laser scan"): the game's roads
// are a little wider than the real ones here and there. Pulls the sides of
// the fitted houses (build/real-buildings/homes.json) back until they are
// clear of the curb by as much as every other building (1.8 m, WALK_CLEAR
// of world/miami.js) and of the roadside parking spots. A wing with
// nothing left goes; a house a road runs through keeps its boxes. Run
// after lidar_homes.py --ids, before lidar_homes.py writes the game's copy.
//
//     node scripts/real-buildings/home-trim.mjs
import fs from 'node:fs';
import { createMiamiCity } from '../../src/world/miami.js';
import { REGION_IDS } from '../../src/world/regions.js';

const at = (f) => new URL('../../' + f, import.meta.url);
const read = (f) => JSON.parse(fs.readFileSync(at(f), 'utf8'));
const FILE = 'build/real-buildings/homes.json';
const res = read(FILE);
const cities = [createMiamiCity(read('src/world/data/miami.json'))];
for (const id of REGION_IDS) cities.push(createMiamiCity(read(`src/world/data/${id}.json`), { region: id }));
const spots = new Map(), CELL = 64, cell = (x, z) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);
for (const c of cities) for (const s of c.parkingSpots) { const k = cell(s.x, s.z); if (!spots.has(k)) spots.set(k, []); spots.get(k).push(s); }

const CURB = 1.5; // onRoad reaches 0.3 m past the curb itself
const SPOT = 1.7; // a parked car's spot stays clear by its radius (1.2) and a little
let pulled = 0, gone = 0, boxed = 0;
for (const r of Object.values(res)) {
  if (!r.parts) continue;
  const ca = Math.cos(r.a), sa = Math.sin(r.a);
  const near = [];
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) near.push(...(spots.get(cell(r.x + i * CELL, r.z + j * CELL)) || []));
  const mine = near.map((s) => [(s.x - r.x) * ca + (s.z - r.z) * sa, -(s.x - r.x) * sa + (s.z - r.z) * ca]);
  const road = (u, v) => cities.some((c) => c.onRoad(r.x + u * ca - v * sa, r.z + u * sa + v * ca));
  // Side k (0 u0, 1 v0, 2 u1, 3 v1) of a wing meets a road or a spot.
  const meets = (w, k) => {
    const alongV = k === 0 || k === 2, out = k < 2 ? -CURB : CURB, a = alongV ? w[1] : w[0], b = alongV ? w[3] : w[2], n = Math.max(1, Math.ceil((b - a) / 1.5));
    for (let i = 0; i <= n; i++) { const t = a + ((b - a) * i) / n; if (alongV ? road(w[k] + out, t) : road(t, w[k] + out)) return true; }
    return mine.some(([u, v]) => u > w[0] - SPOT && u < w[2] + SPOT && v > w[1] - SPOT && v < w[3] + SPOT
      && k === [u - w[0], v - w[1], w[2] - u, w[3] - v].reduce((m, d, i, l) => (d < l[m] ? i : m), 0));
  };
  let hit = false;
  const keep = r.parts.filter((w) => {
    for (let go = true; go;) {
      go = false;
      for (let k = 0; k < 4; k++) if (meets(w, k)) { w[k] += k < 2 ? 0.5 : -0.5; hit = go = true; if (w[2] - w[0] < 2.5 || w[3] - w[1] < 2.5) return false; }
    }
    return true;
  });
  if (hit) pulled++;
  gone += r.parts.length - keep.length;
  if (keep.length) r.parts = keep; else { delete r.parts; boxed++; }
}
fs.writeFileSync(at(FILE), JSON.stringify(res));
console.log(`${pulled} houses pulled back from a road or a parking spot, ${gone} wings gone, ${boxed} houses back to their boxes`);
