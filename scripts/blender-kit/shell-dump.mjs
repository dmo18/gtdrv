// Curved-shell rebuild, step 1: build a V6 design's smooth body (the surface
// engine of the approved Baywood Grand) with the kit family's overrides, and
// dump its parts plus the design numbers the kit pass needs to place details.
//   node scripts/blender-kit/shell-dump.mjs <design> <out.json> ['{"lampBar":true}']
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [id, outFile, over = '{}'] = process.argv.slice(2);
const { makeCar, design } = await import(pathToFileURL(resolve('scripts/vehicle-lab-v6/car.mjs')).href);
const base = await import(pathToFileURL(resolve('scripts/vehicle-lab-v6/designs', id + '.mjs')).href);
const P = design(JSON.parse(over), base.P);
const parts = makeCar(P).parts;
const out = { meta: { id, axle: P.axle, wr: P.wr, ws: P.ws, bl: P.bl, roofTop: P.roof.top, cowl: P.belt.cowl, hw: P.hw } };
for (const [k, p] of Object.entries(parts)) out[k] = { position: Array.from(p.position), normal: Array.from(p.normal), color: Array.from(p.color), cls: Array.from(p.cls) };
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, JSON.stringify(out));
console.log(outFile, Object.fromEntries(Object.entries(out).filter(([k]) => k !== 'meta').map(([k, v]) => [k, v.cls.length / 3])));
