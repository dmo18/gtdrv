// Works out the narrow-gap street net of the launch map at build time:
// dist/net/<map id>.js (world/netpack.js), so the phone reads it instead of
// flooding it while the player drives. Always made from the tree being
// built, so it cannot be older than the street code.
// usage: node scripts/bakenet.mjs <out dir>
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createMiamiCity } from '../src/world/miami.js';
import { attachExplore } from '../src/world/adventures.js';
import { groundOf } from '../src/world/ground.js';
import { LAUNCH_MAPS } from '../src/world/regions.js';
import { encodeNet, netGrid } from '../src/world/netpack.js';
import { betweenMedians } from '../src/render/citymesh.js';
import { NET_BOX, TILE } from '../src/render/realcity.js';

const out = join(process.argv[2] || 'dist', 'net');
await mkdir(out, { recursive: true });
for (const id of LAUNCH_MAPS) {
  const t0 = performance.now();
  const city = createMiamiCity(JSON.parse(await readFile(new URL(`../src/world/data/${id}.json`, import.meta.url), 'utf8')), { region: id });
  attachExplore(city);
  const G = groundOf(city);
  const u = encodeNet(netGrid(city.bounds, TILE, NET_BOX), (x0, z0, x1, z1, kind) => G.netQuads(x0, z0, x1, z1, [], kind), (xa, za, xb, zb) => betweenMedians(G, xa, za, xb, zb));
  await writeFile(join(out, `${id}.js`), `export default ${JSON.stringify(Buffer.from(u).toString('base64'))};\n`);
  console.log(`bakenet: ${id}, ${(u.length / 1024).toFixed(1)} KB in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}
