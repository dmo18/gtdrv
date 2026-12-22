// The streets' narrow-gap net made at build time (world/netpack.js,
// scripts/bakenet.mjs): exactly what the ground's flood gives, drawn the same.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { attachExplore } from '../src/world/adventures.js';
import { groundOf } from '../src/world/ground.js';
import { encodeNet, decodeNet, netGrid, loadNetPack } from '../src/world/netpack.js';
import { ChunkedBuilder } from '../src/render/meshbuilder.js';
import { netRoads, netRoadsJob, betweenMedians } from '../src/render/citymesh.js';
import { NET_BOX, TILE } from '../src/render/realcity.js';

const region = 'south-beach';
const city = createMiamiCity(JSON.parse(fs.readFileSync(new URL(`../src/world/data/${region}.json`, import.meta.url), 'utf8')), { region });
attachExplore(city);
const G = groundOf(city);
const full = netGrid(city.bounds, TILE, NET_BOX);
// Two patches of the map's own boxes: round the start, and a divided road
// up north whose medians make lawn of the raised net.
const patch = (ci, cj, n) => ({ x0: full.x0 + ci * NET_BOX, z0: full.z0 + cj * NET_BOX, box: NET_BOX, nx: n, nz: n });
const encode = (grid) => encodeNet(grid, (x0, z0, x1, z1, kind) => G.netQuads(x0, z0, x1, z1, [], kind), (xa, za, xb, zb) => betweenMedians(G, xa, za, xb, zb));
const start = patch(Math.floor((city.spawn.x - full.x0) / NET_BOX) - 5, Math.floor((city.spawn.z - full.z0) / NET_BOX) - 5, 10);
const KEYS = ['asphalt', 'sidewalk', 'grass'];
const builders = () => Object.fromEntries(KEYS.map((k) => [k, new ChunkedBuilder(1e7, 1, true, 4)]));
const dump = (B) => KEYS.flatMap((k) => [...B[k].map.values()].flatMap((mb) => [k, mb.count, ...mb.pos.subarray(0, mb.count * 3), ...mb.col.subarray(0, mb.count * 3), ...mb.idx]));

test('the packed net gives the flood\'s own quads, in order, and the same meshes', () => {
  let quads = 0, lawns = 0;
  const A = builders(), B = builders(), C = builders();
  for (const grid of [start, patch(44, 18, 5)]) {
    const pack = decodeNet(encode(grid), grid);
    for (let b = 0; b < grid.nx * grid.nz; b++) {
      const x0 = grid.x0 + (b % grid.nx) * NET_BOX, z0 = grid.z0 + Math.floor(b / grid.nx) * NET_BOX, x1 = x0 + NET_BOX, z1 = z0 + NET_BOX;
      for (let kind = 1; kind <= 2; kind++) {
        const got = pack.ask(x0, z0, x1, z1, kind);
        assert.deepEqual([...got.quads], G.netQuads(x0, z0, x1, z1, [], kind));
        quads += got.quads.length / 4;
        if (got.lawn) lawns += got.lawn.reduce((s, v) => s + v, 0);
      }
      city.netPack = null;
      netRoads(city, A, x0, z0, x1, z1);
      city.netPack = pack;
      netRoads(city, B, x0, z0, x1, z1);
      for (const _ of netRoadsJob(city, C, x0, z0, x1, z1, 3, new Map(), () => true)) { /* a stop at every chance */ }
    }
  }
  city.netPack = null;
  assert.ok(quads > 50 && lawns > 0, `${quads} quads, ${lawns} lawn`);
  assert.deepEqual(dump(B), dump(A));
  assert.deepEqual(dump(C), dump(A));
});

test('a box that is not the pack\'s own is left to the flood; a cut file is refused', async () => {
  const grid = start, bytes = encode(grid), pack = decodeNet(bytes, grid);
  assert.equal(pack.ask(grid.x0 + 5, grid.z0, grid.x0 + 65, grid.z0 + 60, 1), null);
  assert.equal(pack.ask(grid.x0, grid.z0, grid.x0 + 30, grid.z0 + 60, 1), null);
  assert.equal(pack.ask(grid.x0 - 60, grid.z0, grid.x0, grid.z0 + 60, 1), null);
  assert.throws(() => decodeNet(bytes.subarray(0, bytes.length - 3), grid));
  assert.equal(await loadNetPack(region), null, 'no file in node');
});
