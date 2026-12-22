// Apply spec-patches.json to a game tree (a lab candidate tree, or the
// promotion commit): appends Object.assign lines to src/entities/vehicle.js,
// so the patched specs are what every system reads at import.
//   node scripts/blender-kit/spec-patches.mjs <tree> [spec,spec]
import { readFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PATCHES = JSON.parse(readFileSync(fileURLToPath(new URL('./spec-patches.json', import.meta.url)), 'utf8'));

export function applySpecPatches(tree, specs = Object.keys(PATCHES)) {
  const done = [];
  for (const id of specs) {
    if (id.startsWith('_') || !PATCHES[id]) continue;
    appendFileSync(join(tree, 'src/entities/vehicle.js'), `\n// lab candidate spec (scripts/blender-kit/spec-patches.json)\nObject.assign(VEHICLE_SPECS[${JSON.stringify(id)}], ${JSON.stringify(PATCHES[id])});\n`);
    done.push(id);
  }
  return done;
}

if (process.argv[1] && process.argv[1].endsWith('spec-patches.mjs')) {
  const [tree, specs] = process.argv.slice(2);
  console.log('patched', applySpecPatches(tree, specs ? specs.split(',') : undefined).join(', ') || 'nothing');
}
