// The lazy lot layer lets go of far lots on a long drive (world/collision.js
// LOT_KEEP_SHAPES): the shapes it keeps stay bounded however far the drive
// goes, a lot made again answers every query as before, and a lot with a
// broken prop is kept until the prop stands again.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { createCollisionWorld, fillCollision, attachLotCollision, LOT_KEEP_SHAPES, LOT_KEEP_R } from '../src/world/collision.js';

const data = JSON.parse(fs.readFileSync(new URL('../src/world/data/miami-downtown.json', import.meta.url), 'utf8'));
const city = createMiamiCity(data, { region: 'miami-downtown' });
const lotsOk = city.lots.filter((l) => l && l.type !== 'verge' && l.type !== 'airfield');
const ans = (r) => `${r.hit ? 1 : 0} ${r.x.toFixed(6)} ${r.z.toFixed(6)} ${r.depth.toFixed(6)} ${r.brk ? 1 : 0}`;
// Probe points on the lots (inside the box corners, where fences and walls stand).
function probes(lot) {
  const out = [];
  for (const fx of [0.02, 0.5, 0.98]) for (const fz of [0.02, 0.5, 0.98]) out.push([lot.x0 + (lot.x1 - lot.x0) * fx, lot.z0 + (lot.z1 - lot.z0) * fz]);
  return out;
}

test('lot layer: a tour of the map keeps the made shapes bounded, answers unchanged', () => {
  const col = createCollisionWorld();
  fillCollision(city, col);
  const layer = attachLotCollision(city, col, undefined, { keepShapes: LOT_KEEP_SHAPES });
  // Every lot in order of x (a sweep west to east, then back): far more shapes than the limit.
  const order = lotsOk.slice().sort((a, b) => a.x0 + a.x1 - b.x0 - b.x1);
  const first = new Map();
  let peak = 0;
  for (const lot of order) {
    const a = [];
    for (const [x, z] of probes(lot)) a.push(ans(col.resolveCircle(x, z, 0.6)));
    first.set(lot, a.join('|'));
    if (layer.stats.kept > peak) peak = layer.stats.kept;
  }
  assert.ok(layer.stats.shapes > 2 * LOT_KEEP_SHAPES, `${layer.stats.shapes} shapes made`);
  assert.ok(layer.stats.dropped > 0, 'far lots let go');
  assert.ok(peak <= LOT_KEEP_SHAPES * 1.5, `peak ${peak} shapes kept`);
  // Back the other way: every lot made again where needed, the same answers.
  let made0 = layer.stats.shapes;
  for (let i = order.length - 1; i >= 0; i--) {
    const lot = order[i];
    const a = [];
    for (const [x, z] of probes(lot)) a.push(ans(col.resolveCircle(x, z, 0.6)));
    assert.equal(a.join('|'), first.get(lot), `lot ${lot.id}`);
  }
  assert.ok(layer.stats.shapes > made0, 'lots were made again');
});

test('lot layer: a lot with a broken prop is kept while it is down', () => {
  const col = createCollisionWorld();
  fillCollision(city, col);
  const layer = attachLotCollision(city, col, undefined, { keepShapes: LOT_KEEP_SHAPES });
  // A breakable lot prop.
  let lot = null, shape = null;
  for (const l of lotsOk) {
    const s = layer.shapesOf(l.id).find((x) => x.brk);
    if (s) { lot = l; shape = s; break; }
  }
  assert.ok(shape, 'a breakable lot prop');
  assert.ok(col.breakShape(shape), 'broken');
  // Drive far away and make many lots.
  const far = lotsOk.filter((l) => Math.hypot((l.x0 + l.x1) / 2 - lot.x0, (l.z0 + l.z1) / 2 - lot.z0) > LOT_KEEP_R * 2);
  for (const l of far) layer.shapesOf(l.id);
  assert.ok(layer.stats.dropped > 0, 'far lots let go');
  assert.equal(layer.shapesOf(lot.id).includes(shape), true, 'the broken prop is the same shape');
  assert.equal(shape.off, true);
});

test('lot layer: tools and tests keep every lot by default', () => {
  const col = createCollisionWorld();
  fillCollision(city, col);
  const layer = attachLotCollision(city, col);
  for (const l of lotsOk) layer.shapesOf(l.id);
  assert.equal(layer.stats.dropped, 0);
  assert.equal(layer.stats.kept, layer.stats.shapes);
});

test('Low graphics lot limits: smaller dressing cache and shape limit, the same answers (0.58 heap)', async () => {
  const { TIERS } = await import('../src/core/tiers.js');
  const { lotDressCache, DRESS_CACHE_MAX } = await import('../src/world/lots.js');
  const low = TIERS.Low;
  assert.ok(low.lotDress < DRESS_CACHE_MAX && low.lotShapes < LOT_KEEP_SHAPES, 'Low keeps less');
  assert.equal(TIERS.Normal.lotDress, DRESS_CACHE_MAX, 'Normal keeps the layer default (LOT_KEEP_SHAPES)');
  assert.equal(TIERS.Normal.lotShapes, LOT_KEEP_SHAPES, 'Normal keeps the layer default (LOT_KEEP_SHAPES)');
  // A reference layer with the default limits, and one switched to Low halfway.
  const ref = createCollisionWorld();
  fillCollision(city, ref);
  attachLotCollision(city, ref, undefined, { keepShapes: LOT_KEEP_SHAPES });
  const order = lotsOk.slice().sort((a, b) => a.x0 + a.x1 - b.x0 - b.x1);
  const want = order.map((lot) => probes(lot).map(([x, z]) => ans(ref.resolveCircle(x, z, 0.6))).join('|'));
  const col = createCollisionWorld();
  fillCollision(city, col);
  const layer = attachLotCollision(city, col, undefined, { keepShapes: LOT_KEEP_SHAPES });
  const cache = lotDressCache(city);
  let peak = 0;
  for (let i = 0; i < order.length; i++) {
    if (i === order.length >> 1) {
      cache.setMax(low.lotDress);
      layer.setKeep(low.lotShapes);
      assert.ok(cache.size() <= low.lotDress, 'cache trimmed at once');
      peak = 0;
    }
    const got = probes(order[i]).map(([x, z]) => ans(col.resolveCircle(x, z, 0.6))).join('|');
    assert.equal(got, want[i], `lot ${order[i].id}`);
    if (i > (order.length >> 1) + 50) peak = Math.max(peak, layer.stats.kept);
  }
  assert.ok(cache.size() <= low.lotDress, `${cache.size()} dressed lots kept`);
  assert.ok(cache.stats.evicted > 0, 'oldest dressed lots let go');
  assert.ok(peak <= low.lotShapes * 1.5, `peak ${peak} shapes kept on Low`);
  cache.setMax(0);
  assert.equal(cache.max(), DRESS_CACHE_MAX, 'back to the default');
});
