// Blender Lab, step 1: the exact input the game's level reduction gets for
// each fleet model (vehiclemesh.js reductionInput: body, glass, lamps, wheel
// and the four wheel placements), as JSON for Blender, plus the production
// levels' triangle counts (reduceFleet, what bakelods.mjs ships today).
// usage: node scripts/blender-lab/dump.mjs <out dir> [key,key,...|all]
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { SWAT_SPEC } from '../../src/systems/police.js';
import { VEHICLE_SPECS } from '../../src/entities/vehicle.js';
import { startFleetStreaming, requestVehicleModel, modelKey } from '../../src/render/vehiclemesh.js';
import { reduceFleet } from '../../src/render/lablod.js';
import { encodeLevels } from '../../src/render/lodpack.js';

const out = process.argv[2] || 'build/blender-lab/in';
const want = (process.argv[3] || 'all').split(',').filter(Boolean);
await mkdir(out, { recursive: true });
let input, made;
globalThis.Worker = class {
  postMessage(i) {
    input = i;
    made = reduceFleet(i);
    setTimeout(() => this.onmessage({ data: made }), 0);
  }
  terminate() {}
};
const plain = (p) => p && Object.fromEntries(Object.entries(p).map(([k, v]) => [k, ArrayBuffer.isView(v) ? Array.from(v, (x) => Math.round(x * 1e5) / 1e5) : v]));
const tris = (L) => L.index.length / 3;
const manifest = {};
startFleetStreaming(null);
for (const spec of [...Object.values(VEHICLE_SPECS), SWAT_SPEC]) {
  const key = modelKey(spec);
  if (!want.includes('all') && !want.includes(key)) continue;
  input = made = null;
  const p = requestVehicleModel(spec);
  if (!p) continue;
  await p;
  if (!input) continue;
  const json = JSON.stringify({ key, body: plain(input.body), glass: plain(input.glass), lamps: plain(input.lamps), wheel: plain(input.wheel), at: input.at });
  await writeFile(join(out, `${key}.json`), json);
  // Production's levels as the build ships them (the fallback for a level Blender cannot fit).
  await writeFile(join(out, `${key}.prod.bin`), Buffer.from(encodeLevels(made)));
  manifest[key] = {
    hash: createHash('sha256').update(json).digest('hex').slice(0, 16),
    production: Object.fromEntries(Object.entries(made).map(([n, L]) => [n, tris(L)])),
  };
}
delete globalThis.Worker;
await writeFile(join(out, 'manifest.json'), JSON.stringify(manifest, null, 1));
console.log(`blender-lab dump: ${Object.keys(manifest).length} models -> ${out}`);
