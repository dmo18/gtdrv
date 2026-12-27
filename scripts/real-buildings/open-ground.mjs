// Dev-time helper of cover.py (docs/REAL_BUILDINGS.md "The ground"): where the
// ground of the South Beach build shows, a byte per 2 m cell: 1 for land with
// no road or building on it, 2 where that is a parking lot.
// usage: node scripts/real-buildings/open-ground.mjs [out.bin]
import fs from 'node:fs';
import path from 'node:path';
import { groundOf } from '../../src/world/ground.js';
import { createMiamiCity } from '../../src/world/miami.js';

const out = process.argv[2] || 'build/real-buildings/ground/open.bin';
const data = JSON.parse(fs.readFileSync(new URL('../../src/world/data/south-beach.json', import.meta.url), 'utf8'));
const c = createMiamiCity(data, { region: 'south-beach' });
const ground = groundOf(c); // (with the junctions and the paved gaps between two halves of a street)
const { x0, z0, x1, z1 } = c.region.crop, CELL = 2, w = (x1 - x0) / CELL | 0, h = (z1 - z0) / CELL | 0;
const G = c.landGrid, bytes = new Uint8Array(w * h);
let n = 0;
for (let j = 0; j < h; j++) {
  for (let i = 0; i < w; i++) {
    const x = x0 + (i + 0.5) * CELL, z = z0 + (j + 0.5) * CELL;
    const a = Math.floor((x - G.x0) / G.cell), b = Math.floor((z - G.z0) / G.cell);
    if (a < 0 || b < 0 || a >= G.w || b >= G.h || !G.data[b * G.w + a] || c.onRoad(x, z) || ground.baseAt(x, z) === 1 || c.inBuilding(x, z)) continue;
    bytes[j * w + i] = 1;
    n++;
  }
}
for (const l of c.lots) {
  if (l.type !== 'carpark') continue;
  for (let j = Math.ceil((l.z0 - z0) / CELL - 0.5); j < (l.z1 - z0) / CELL - 0.5; j++) {
    for (let i = Math.ceil((l.x0 - x0) / CELL - 0.5); i < (l.x1 - x0) / CELL - 0.5; i++) if (bytes[j * w + i]) bytes[j * w + i] = 2;
  }
}
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, bytes);
console.log(`open ground: ${(n * CELL * CELL / 1e6).toFixed(2)} km2`);
