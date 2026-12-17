// Decode packed models (production, V6, kit) to triangle JSON for the studio
// renders (scripts/blender-kit/studio.py).
//   node scripts/blender-kit/studio-dump.mjs <model> <column>=<gen.js path> ...
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { decodePart } from '../vehicle-lab-v6/build.mjs';

const [model, ...cols] = process.argv.slice(2);
mkdirSync('build/kit-trial/studio', { recursive: true });
for (const c of cols) {
  const [name, file] = c.split('=');
  const m = await import(pathToFileURL(resolve(file)).href + '?' + name);
  const out = {};
  for (const k of Object.keys(m.HEAD.parts)) out[k] = decodePart(m.HEAD, m.DATA, k);
  writeFileSync(`build/kit-trial/studio/${model}-${name}.json`, JSON.stringify(out));
}
console.log('studio json for', model, cols.map((c) => c.split('=')[0]).join(', '));
