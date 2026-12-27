// The buildings of Miami Beach as upright prisms (outline, height in meters),
// with the laser scan's heights and steps: what walls.py lines the
// tilted photos up with (b: 1 when the game draws this footprint). usage: node scripts/real-buildings/street-solids.mjs [out]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMiamiCity } from '../../src/world/miami.js';
import { LIDAR_SHAPES, LIDAR_GONE } from '../../src/world/lidarshapes.gen.js';
import { HOME_WEST } from '../../src/world/homes.js';
import { OUTSIDE_RECORDS } from '../../src/world/mbrecords.gen.js';

const M = JSON.parse(readFileSync(new URL('../../src/world/data/miami.json', import.meta.url), 'utf8'));
const OUT = process.argv[2] || fileURLToPath(new URL('../../build/real-buildings/street/solids.json', import.meta.url));
const built = new Set(createMiamiCity(structuredClone(M)).buildings.map((b) => b.fp));
const out = [];
M.buildings.forEach((b, fp) => {
  const p = [];
  let x = 0, z = 0;
  for (let k = 0; k < b.p.length; k += 2) { x += b.p[k]; z += b.p[k + 1]; p.push(x / 10, z / 10); }
  if (p[0] < HOME_WEST - 60 || LIDAR_GONE.has(fp)) return;
  const s = LIDAR_SHAPES.get(fp), r = (b.t && b.t.r) || OUTSIDE_RECORDS.get(fp) || 0;
  out.push({ fp, r, h: s ? s[0] / 10 : b.h, b: built.has(fp) ? 1 : 0, p });
  if (s) for (let i = 1; i < s.length; i += 5) {
    const [h, x0, z0, x1, z1] = s.slice(i, i + 5).map((v) => v / 10);
    out.push({ fp, r, h, p: [x0, z0, x1, z0, x1, z1, x0, z1] });
  }
});
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(out));
console.log(`${out.length} prisms`);
