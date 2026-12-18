// Dump a V6 design's parts (triangle arrays in the game frame) to JSON for the
// hybrid finishing pass (scripts/blender-kit/hybrid.py): V6 keeps the surface,
// Blender adds baked occlusion and kit components.
//   node scripts/blender-kit/v6-dump.mjs baywood-grand build/blender-kit/baywood-grand.v6.json
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { decodePart } from '../vehicle-lab-v6/build.mjs';

const id = process.argv[2] || 'baywood-grand';
const outFile = process.argv[3] || `build/blender-kit/${id}.v6.json`;
const design = await import(pathToFileURL(resolve('scripts/vehicle-lab-v6/designs', id + '.mjs')).href);
const parts = design.build();
const prod = await import(pathToFileURL(resolve('src/render/models', id + '.gen.js')).href);
parts.wheel = decodePart(prod.HEAD, prod.DATA, 'wheel');
const out = {};
for (const [k, p] of Object.entries(parts)) out[k] = { position: Array.from(p.position), normal: Array.from(p.normal), color: Array.from(p.color), cls: Array.from(p.cls) };
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, JSON.stringify(out));
console.log(outFile, Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.cls.length / 3])));
