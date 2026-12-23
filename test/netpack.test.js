// The street net worked out ahead (scripts/bakenet.mjs, src/world/net/,
// world/ground.js usePack): the same ground as working it out, known at
// once. Boxes of the map are checked here; `bakenet --check` (GitHub, when
// the ground code or the map data change) checks every box.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { attachExplore } from '../src/world/adventures.js';
import { groundOf } from '../src/world/ground.js';
import { packGrid, packBytes } from '../scripts/bakenet.mjs';
import net from '../src/world/net/south-beach.js';

const region = 'south-beach', STEP = 0.25;
const make = () => {
  const c = createMiamiCity(JSON.parse(fs.readFileSync(new URL(`../src/world/data/${region}.json`, import.meta.url), 'utf8')), { region });
  attachExplore(c);
  return c;
};
const bytes = Uint8Array.from(Buffer.from(net, 'base64'));
const plainCity = make(), packCity = make();
const P = groundOf(plainCity), K = groundOf(packCity);
assert.ok(K.usePack(bytes));
const BOX = K.PACK_BOX, grid = packGrid(packCity, BOX);
// Boxes spread over the map (every 211th), and the nine round the start.
const sx = Math.floor((Math.round(packCity.spawn.x / STEP) - grid.qx0) / BOX), sz = Math.floor((Math.round(packCity.spawn.z / STEP) - grid.qz0) / BOX);
const boxes = [];
for (let b = 0; b < grid.nx * grid.nz; b += 211) boxes.push(b);
for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) boxes.push((sz + j) * grid.nx + sx + i);

test('with the pack every point of a box has the ground it has without', () => {
  let n = 0, s = 12345;
  const rnd = () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 2 ** 32;
  for (const b of boxes) {
    const qx0 = grid.qx0 + (b % grid.nx) * BOX, qz0 = grid.qz0 + Math.floor(b / grid.nx) * BOX;
    for (let r = 0; r < BOX; r++) {
      for (let c = 0; c < BOX; c++) {
        const x = (qx0 + c) * STEP, z = (qz0 + r) * STEP, want = P.surfaceAt(x, z);
        if (K.surfaceAt(x, z) !== want) assert.fail(`at ${x}, ${z}: ${K.surfaceAt(x, z)}, not ${want}`);
        if (K.surfaceTry(x, z) !== want) assert.fail(`not known at once at ${x}, ${z}: ${K.surfaceTry(x, z)}`);
        n++;
      }
    }
    // (Any point of a cell, not only its lattice point; and the height.)
    for (let k = 0; k < 400; k++) {
      const x = (qx0 + rnd() * BOX) * STEP, z = (qz0 + rnd() * BOX) * STEP;
      assert.equal(K.surfaceAt(x, z), P.surfaceAt(x, z), `at ${x}, ${z}`);
      assert.equal(K.groundAt(x, z), P.groundAt(x, z), `height at ${x}, ${z}`);
    }
  }
  assert.ok(n > 2e6, `${n} points`);
});

test('the file is what the code gives, box for box', () => {
  // (The file's own boxes, read as ground.js usePack reads them.)
  let p = 0;
  const varint = () => { let v = 0, m = 1, b; do { b = bytes[p++]; v += (b & 127) * m; m *= 128; } while (b > 127); return v; };
  for (let k = 0; k < 6; k++) varint();
  const len = [];
  for (let b = 0; b < grid.nx * grid.nz; b++) len.push(varint());
  const at = [p];
  for (const l of len) at.push(at[at.length - 1] + l);
  assert.equal(at[at.length - 1], bytes.length);
  let filled = 0;
  for (const b of boxes) {
    const made = P.netScan(grid.qx0 + (b % grid.nx) * BOX, grid.qz0 + Math.floor(b / grid.nx) * BOX);
    assert.deepEqual(made, [...bytes.subarray(at[b], at[b + 1])], `box ${b}: run node scripts/bakenet.mjs`);
    if (made.length) filled++;
  }
  assert.ok(filled > 8, `${filled} boxes with a net`);
  // And the whole file from its boxes is the file.
  assert.deepEqual(packBytes(grid, BOX, len.map((l, b) => bytes.subarray(at[b], at[b + 1]))), bytes);
});

test('the flood draws the same net from the pack, and nothing waits', () => {
  const x0 = (grid.qx0 + sx * BOX) * STEP, z0 = (grid.qz0 + sz * BOX) * STEP;
  let quads = 0;
  for (let kind = 1; kind <= 2; kind++) {
    for (let j = -2; j <= 2; j++) {
      for (let i = -2; i <= 2; i++) {
        const a = x0 + i * 60 + 7.3, c = z0 + j * 60 - 3.1; // (boxes of the stream's own size, not the pack's)
        const want = P.netQuads(a, c, a + 60, c + 60, [], kind), got = K.netQuads(a, c, a + 60, c + 60, [], kind);
        assert.deepEqual(got, want);
        const sliced = [];
        let stops = 0;
        for (const _ of K.netQuadsJob(a, c, a + 60, c + 60, sliced, kind, () => false)) stops++;
        assert.deepEqual(sliced, want);
        assert.equal(stops, 0);
        quads += want.length / 4;
      }
    }
  }
  assert.ok(quads > 50, `${quads} quads`);
  // A person's ask of ground nobody stood on: answered without a stop.
  const cold = groundOf(make());
  cold.usePack(bytes);
  let asked = 0;
  for (let k = 0; k < 2000; k++) {
    const x = x0 + (k % 50) * 3.37, z = z0 + Math.floor(k / 50) * 2.91, it = cold.surfaceAtJob(x, z, () => true), r = it.next();
    assert.ok(r.done, `a stop at ${x}, ${z}`);
    assert.equal(r.value, P.surfaceAt(x, z));
    asked++;
  }
  assert.equal(asked, 2000);
});

test('a cut or foreign file is refused', () => {
  const G = groundOf(make());
  assert.throws(() => G.usePack(bytes.subarray(0, bytes.length - 3)));
  assert.throws(() => G.usePack(Uint8Array.from([2, ...bytes.subarray(1)])));
  assert.equal(G.usePack(null), false);
});
