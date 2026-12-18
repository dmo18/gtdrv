// Makes the traffic cars' distance levels at build time: dist/lod/<key>.js
// (render/lodpack.js, as a module of one base64 string: the page's CSP has
// connect-src 'none', so no fetch; a module loads under script-src 'self'),
// one per fleet model, so the phone loads them instead
// of running the edge collapse in a worker while the player drives.
// The levels are what the game's own request makes (requestVehicleModel with
// the reduction run here in place of the worker), one model at a time.
// usage: node scripts/bakelods.mjs <out dir>
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SWAT_SPEC } from '../src/systems/police.js';
import { VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { startFleetStreaming, requestVehicleModel, modelKey } from '../src/render/vehiclemesh.js';
import { reduceFleet } from '../src/render/lablod.js';
import { encodeLevels } from '../src/render/lodpack.js';

const out = join(process.argv[2] || 'dist', 'lod');
await mkdir(out, { recursive: true });
let made = null;
globalThis.Worker = class {
  postMessage(input) {
    made = reduceFleet(input);
    setTimeout(() => this.onmessage({ data: made }), 0);
  }
  terminate() {}
};
const t0 = performance.now();
let files = 0, bytes = 0;
// The police SWAT unit's armored truck (systems/police.js) is not in the
// specs table but streams its own levels like traffic: without its file the
// game asked for lod/swat.js (a 404) and reduced it on the phone in a chase.
const specs = [...Object.values(VEHICLE_SPECS), SWAT_SPEC];
startFleetStreaming(null);
for (const spec of specs) {
  const key = modelKey(spec);
  made = null;
  const p = requestVehicleModel(spec);
  if (!p) continue;
  await p;
  if (!made) continue; // not a fleet model, or already made under this key
  const buf = encodeLevels(made);
  const js = `export default ${JSON.stringify(Buffer.from(buf).toString('base64'))};\n`;
  await writeFile(join(out, `${key}.js`), js);
  files++;
  bytes += js.length;
}
delete globalThis.Worker;
console.log(`bakelods: ${files} models, ${(bytes / 1048576).toFixed(2)} MB in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
