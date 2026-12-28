// Dev-time helper of ground.py (docs/REAL_BUILDINGS.md "The ground"): every
// street edge of the South Beach build with its curbs, as JSON.
// usage: node scripts/real-buildings/street-edges.mjs [--guessed] [out.json]
// --guessed: as the lane counts alone would make it (what ground.py measures from).
import fs from 'node:fs';
import path from 'node:path';
import { createMiamiCity } from '../../src/world/miami.js';
import { curbsAt } from '../../src/world/junctions.js';

const args = process.argv.slice(2), guessed = args.includes('--guessed');
const out = args.find((a) => !a.startsWith('--')) || 'build/real-buildings/ground/edges.json';
const data = JSON.parse(fs.readFileSync(new URL('../../src/world/data/south-beach.json', import.meta.url), 'utf8'));
const c = createMiamiCity(data, { region: 'south-beach', guessedStreets: guessed });
const r2 = (v) => Math.round(v * 100) / 100;
const edges = c.edges.map((e) => {
  const a = c.nodes[e.a], at = [];
  for (let k = 1; k <= 7; k++) { const d = (e.length * k) / 8, q = curbsAt(c.roadGeo, e, d); at.push([r2(d), r2(q.l), r2(q.r)]); }
  return { id: e.id, a: e.a, b: e.b, x: a.x, z: a.z, ux: e.ux, uz: e.uz, len: e.length, w: e.width, off: e.off || 0, cls: e.cls, name: e.name || '', lf: e.lanesF, lb: e.lanesB, ctr: e.center || 0,
    pl: e.parkL, pr: e.parkR, one: !!e.oneway, pair: e.pair, br: !!e.causeway, deck: !!e.bridge, inner: !!c.roadGeo.inner[e.id], ped: !!e.ped, at };
});
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(edges));
console.log(edges.length, 'edges');
