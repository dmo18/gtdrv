// Dump the procedural near body of a spec (the stand-in drawn until its
// packed model loads) from a tree, for the studio renders.
//   node scripts/blender-kit/proc-dump.mjs <tree root> <spec> <out.json>
import { writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [root, id, out] = process.argv.slice(2);
const cb = await import(pathToFileURL(join(resolve(root), 'src/render/carbody.js')).href);
const { VEHICLE_SPECS } = await import(pathToFileURL(join(resolve(root), 'src/entities/vehicle.js')).href);
const spec = VEHICLE_SPECS[id];
const car = cb.buildCar(spec, true, false, 0, true);
const { wr, tw } = cb.wheelLayout(spec);
const ws = cb.wheelStyle(spec);
const parts = { ...car, wheel: cb.buildWheel(wr, tw, ws.spokes, ws.rim, ws.kind, false, 20, 0, 32) };
const soup = (g) => {
  const P = g.attributes.position.array, N = g.attributes.normal.array, C = g.attributes.color ? g.attributes.color.array : null, K = g.attributes.aCls ? g.attributes.aCls.array : null;
  const idx = g.index ? g.index.array : [...Array(P.length / 3).keys()];
  const o = { position: [], normal: [], color: [], cls: [] };
  for (const v of idx) {
    for (let j = 0; j < 3; j++) { o.position.push(P[v * 3 + j]); o.normal.push(N[v * 3 + j]); o.color.push(C ? C[v * 3 + j] : 0.8); }
    o.cls.push(K ? K[v] : 0);
  }
  return o;
};
const res = {};
for (const [k, g] of Object.entries(parts)) if (g && g.attributes) res[k] = soup(g);
writeFileSync(out, JSON.stringify(res));
console.log(out, Object.fromEntries(Object.entries(res).map(([k, v]) => [k, v.cls.length / 3])));
