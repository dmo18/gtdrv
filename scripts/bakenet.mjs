// Works out the narrow-gap street net of the launch map ahead of time:
// src/world/net/<map id>.js, the answers world/ground.js reads in place of
// working each one out while the game runs (usePack there says why). The
// file is checked in; `--check` works it out again and fails when the file
// is not what the code and the map data give (GitHub runs it whenever
// either changes: .github/workflows/net-pack.yml). About 2 minutes on 4
// cores for South Beach.
// usage: node scripts/bakenet.mjs [--check] [--map <id>]
import { readFile, writeFile } from 'node:fs/promises';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createMiamiCity } from '../src/world/miami.js';
import { attachExplore } from '../src/world/adventures.js';
import { groundOf } from '../src/world/ground.js';
import { LAUNCH_MAPS } from '../src/world/regions.js';

const STEP = 0.25; // m, world/ground.js NET_STEP

async function cityOf(id) {
  const city = createMiamiCity(JSON.parse(await readFile(new URL(`../src/world/data/${id}.json`, import.meta.url), 'utf8')), { region: id });
  attachExplore(city);
  return city;
}
/** The boxes over a city's bounds: first lattice point, columns, rows. */
export function packGrid(city, box) {
  const b = city.bounds, qx0 = Math.floor(b.x0 / STEP), qz0 = Math.floor(b.z0 / STEP);
  return { qx0, qz0, nx: Math.ceil((Math.ceil(b.x1 / STEP) - qx0 + 1) / box), nz: Math.ceil((Math.ceil(b.z1 / STEP) - qz0 + 1) / box) };
}
/** The pack's bytes from each box's own (world/ground.js usePack has the layout). */
export function packBytes(grid, box, boxes) {
  const out = [];
  const varint = (v) => { while (v > 127) { out.push((v % 128) | 128); v = Math.floor(v / 128); } out.push(v); };
  const signed = (v) => varint(v < 0 ? -2 * v - 1 : 2 * v);
  varint(1); varint(box); signed(grid.qx0); signed(grid.qz0); varint(grid.nx); varint(grid.nz);
  for (const b of boxes) varint(b.length);
  let n = out.length;
  for (const b of boxes) n += b.length;
  const u = new Uint8Array(n);
  u.set(out);
  n = out.length;
  for (const b of boxes) { u.set(b, n); n += b.length; }
  return u;
}

if (!isMainThread) {
  const { id, of, part } = workerData;
  const G = groundOf(await cityOf(id)), grid = packGrid({ bounds: workerData.bounds }, G.PACK_BOX);
  for (let b = part; b < grid.nx * grid.nz; b += of) {
    parentPort.postMessage({ b, bytes: Uint8Array.from(G.netScan(grid.qx0 + (b % grid.nx) * G.PACK_BOX, grid.qz0 + Math.floor(b / grid.nx) * G.PACK_BOX)) });
  }
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check'), only = process.argv.includes('--map') ? process.argv[process.argv.indexOf('--map') + 1] : null;
  let stale = 0;
  for (const id of LAUNCH_MAPS) {
    if (only && id !== only) continue;
    const t0 = performance.now();
    const city = await cityOf(id), box = groundOf(city).PACK_BOX, grid = packGrid(city, box);
    const boxes = new Array(grid.nx * grid.nz), of = Math.max(1, Math.min(8, availableParallelism()));
    await Promise.all(Array.from({ length: of }, (_, part) => new Promise((done, fail) => {
      const w = new Worker(new URL(import.meta.url), { workerData: { id, of, part, bounds: city.bounds } });
      w.on('message', (m) => { boxes[m.b] = m.bytes; });
      w.on('error', fail);
      w.on('exit', (code) => (code ? fail(new Error('bakenet: worker exit ' + code)) : done()));
    })));
    const text = `export default ${JSON.stringify(Buffer.from(packBytes(grid, box, boxes)).toString('base64'))};\n`;
    const file = new URL(`../src/world/net/${id}.js`, import.meta.url);
    const had = await readFile(file, 'utf8').catch(() => '');
    const secs = ((performance.now() - t0) / 1000).toFixed(0);
    if (check) {
      if (had !== text) { stale++; console.error(`bakenet: ${id}: src/world/net/${id}.js is not what the code and the data give. Run: node scripts/bakenet.mjs`); }
      else console.log(`bakenet: ${id} is up to date (${secs} s)`);
    } else {
      await writeFile(file, text);
      console.log(`bakenet: ${id}, ${(text.length / 1024).toFixed(1)} KB${had === text ? ' (unchanged)' : ''} in ${secs} s on ${of} threads`);
    }
  }
  process.exit(stale ? 1 : 0);
}
