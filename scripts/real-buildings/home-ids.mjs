// The footprint ids of the map's houses (docs/REAL_BUILDINGS.md "The laser
// scan"): on Miami Beach by world/homes.js isHome, on the mainland (no county
// record is joined there) a small low building that is no warehouse or
// landmark. Prints a JSON list; lidar_homes.py reads it.
// usage: node scripts/real-buildings/home-ids.mjs > build/real-buildings/home-ids.json
import { readFileSync } from 'node:fs';
import { isHome, HOME_WEST } from '../../src/world/homes.js';
import { OUTSIDE_RECORDS } from '../../src/world/mbrecords.gen.js';
import { createMiamiCity } from '../../src/world/miami.js';

const M = JSON.parse(readFileSync(new URL('../../src/world/data/miami.json', import.meta.url), 'utf8'));
const other = new Set(), drawn = new Set();
for (const b of createMiamiCity(M).buildings) { drawn.add(b.fp); if (b.kind === 'warehouse' || b.landmark) other.add(b.fp); }
const out = [];
M.buildings.forEach((b, i) => {
  const r = (b.t && b.t.r) || OUTSIDE_RECORDS.get(i);
  let x = 0, z = 0, a = 0, px = 0, pz = 0;
  for (let k = 0; k < b.p.length; k += 2) { x += b.p[k]; z += b.p[k + 1]; if (k) a += px * z - x * pz; px = x; pz = z; }
  a += px * b.p[1] - b.p[0] * pz;
  const west = b.p[0] / 10 < HOME_WEST - 60;
  if (west && (other.has(i) || !drawn.has(i) || Math.abs(a) / 200 < 35)) return;
  // (The boxes of an outline cover a little more or less than it: a margin.)
  if (isHome(r ? { r } : null, b.h, Math.abs(a) / 200 / 1.2)) out.push(i);
});
console.log(JSON.stringify(out));
