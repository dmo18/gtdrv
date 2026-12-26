// The buildings of Miami Beach as upright prisms (outline, height in meters),
// with the laser scan's heights and steps: what street.py lines a street
// photo up with. usage: node scripts/real-buildings/street-solids.mjs <out>
import { readFileSync, writeFileSync } from 'node:fs';
import { LIDAR_SHAPES, LIDAR_GONE } from '../../src/world/lidarshapes.gen.js';
import { HOME_WEST } from '../../src/world/homes.js';
import { OUTSIDE_RECORDS } from '../../src/world/mbrecords.gen.js';

const M = JSON.parse(readFileSync(new URL('../../src/world/data/miami.json', import.meta.url), 'utf8'));
const out = [];
M.buildings.forEach((b, fp) => {
  const p = [];
  let x = 0, z = 0;
  for (let k = 0; k < b.p.length; k += 2) { x += b.p[k]; z += b.p[k + 1]; p.push(x / 10, z / 10); }
  if (p[0] < HOME_WEST - 60 || LIDAR_GONE.has(fp)) return;
  const s = LIDAR_SHAPES.get(fp), r = (b.t && b.t.r) || OUTSIDE_RECORDS.get(fp) || 0;
  out.push({ fp, r, h: s ? s[0] / 10 : b.h, p });
  if (s) for (let i = 1; i < s.length; i += 5) {
    const [h, x0, z0, x1, z1] = s.slice(i, i + 5).map((v) => v / 10);
    out.push({ fp, r, h, p: [x0, z0, x1, z0, x1, z1, x0, z1] });
  }
});
writeFileSync(process.argv[2], JSON.stringify(out));
console.log(`${out.length} prisms`);
