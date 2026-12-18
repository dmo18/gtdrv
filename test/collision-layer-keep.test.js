// The lazy street prop and sea wall layers let go of far shapes past a
// limit (propsolid.js PROP_KEEP_SHAPES, edgelines.js EDGE_KEEP_SHAPES): the
// shapes they hold stay bounded over a long drive, and every cell answers
// exactly what a layer that keeps everything answers, a prop knocked down
// far away stays down, and no prop is ever made twice at once.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { createPropLayer, PROP_KEEP_SHAPES } from '../src/world/propsolid.js';
import { createEdgeLayer, EDGE_KEEP_SHAPES } from '../src/world/edgelines.js';

const region = 'south-beach';
const city = createMiamiCity(JSON.parse(fs.readFileSync(new URL(`../src/world/data/${region}.json`, import.meta.url), 'utf8')), { region });
const CELL = 32;
// A drive over the whole region, row by row (cells 3 by 3 round each point).
function* drive() {
  let flip = false;
  for (let z = -4600; z <= 1500; z += 160) {
    flip = !flip;
    for (let k = 0; k <= 20; k++) {
      const x = flip ? 3100 + k * 140 : 5900 - k * 140;
      const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) yield [cx + di, cz + dj];
    }
  }
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// (A smaller limit and window than the game's as well, so the drive lets go
// many times; what one window holds can exceed a small limit.)
const kept = (L) => L.stats.kept;
for (const [name, make, limit, keepCells] of [
  ['props', createPropLayer, PROP_KEEP_SHAPES, 0],
  ['props', createPropLayer, 1500, 8],
  ['edges', createEdgeLayer, EDGE_KEEP_SHAPES, 0],
  ['edges', createEdgeLayer, 1500, 8],
]) {
  test(`${name} layer, limit ${limit}: bounded over a long drive, same answers as keeping all`, () => {
    const all = make(city), lim = make(city, { keepShapes: limit, keepCells });
    let peak = 0, n = 0, bad = 0;
    for (const [cx, cz] of drive()) {
      const a = all.cell(cx, cz), b = lim.cell(cx, cz);
      if (!same(a, b)) bad++;
      n += b.length;
      peak = Math.max(peak, kept(lim));
    }
    assert.equal(bad, 0, 'every cell answers as the keep-all layer does');
    assert.ok(n > 1000, `${n} shapes met on the drive`);
    if (kept(all) > 2 * limit) {
      assert.ok(lim.stats.dropped > 0, 'far shapes were let go');
      assert.ok(peak <= limit * 1.5, `peak ${peak} shapes held (limit ${limit})`);
    }
  });
}

test('props layer: a prop knocked down stays down while far, and one object per prop', () => {
  const L = createPropLayer(city, { keepShapes: 1500, keepCells: 8 });
  let downed = null;
  for (const [cx, cz] of drive()) {
    const list = L.cell(cx, cz);
    if (!downed) {
      const s = list.find((t) => t.brk);
      if (s) { downed = s; s.off = true; }
    }
    // Within one cell's list, never two objects for one shape.
    const seen = new Set();
    for (const s of list) {
      const k = JSON.stringify(s);
      assert.ok(!seen.has(k), 'a shape listed twice');
      seen.add(k);
    }
  }
  assert.ok(downed, 'found a breakable prop');
  assert.ok(L.stats.dropped > 0);
  const cx = Math.floor((downed.kind === 1 ? downed.x : (downed.x0 + downed.x1) / 2) / CELL);
  const cz = Math.floor((downed.kind === 1 ? downed.z : (downed.z0 + downed.z1) / 2) / CELL);
  assert.ok(L.cell(cx, cz).includes(downed), 'the knocked down shape is the one listed again');
});
