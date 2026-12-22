import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withTire } from '../src/render/carentry.js';
import { VEHICLE_SPECS, createVehicle } from '../src/entities/vehicle.js';
import { createVehicleMesh, updateVehicleMesh, setHeroDetail, labEntry, modelKey } from '../src/render/vehiclemesh.js';
import { loadAuthored, authoredParts } from '../src/render/authored.js';
import { wheelLayout } from '../src/render/carbody.js';
import { collapseLod, lodTris } from '../src/render/lablod.js';
import { compareLevels, mergeParts, rasterView, LEVEL_LIMITS as LIMIT } from '../src/render/levelcheck.js';

// Owner reports (0.58): skins peel, see-through bodies, inner frames and
// seats showing, transparent roofs, floating headlights and a car that
// changes as it comes closer. Each distance level of a car is checked
// against its full model from 13 views (levelcheck.js). Before edge
// collapse the medium level left up to 6 % of the pixels as holes, the Low
// medium level 12 % and the distant one 20 %; the whole fleet is in
// scripts/lod-audit/audit.mjs (the CI audit).
const SAMPLE = ['sedan', 'police', 'convertible', 'semi'];

const part = (g, extra) => ({ position: g.attributes.position.array, cls: g.attributes.aCls.array, index: g.index.array, ...extra });
const panes = (p) => {
  const keep = [];
  for (let t = 0; t < p.index.length; t += 3) if (p.cls[p.index[t]] < 8.5) keep.push(p.index[t], p.index[t + 1], p.index[t + 2]);
  return { ...p, index: Uint32Array.from(keep) };
};
async function levelsOf(id) {
  const spec = VEHICLE_SPECS[id], key = modelKey(spec);
  await loadAuthored(key);
  const full = authoredParts(key), L = labEntry(spec);
  const { ax, az, wr } = wheelLayout(spec);
  const at = [{ x: ax, y: wr, z: az }, { x: -ax, y: wr, z: az }, { x: ax, y: wr, z: -az, flip: true }, { x: -ax, y: wr, z: -az, flip: true }];
  const lamps = part(full.lamps, { lamps: true });
  return {
    spec, size: spec.length / 2 + 0.6, L,
    ref: mergeParts([part(full.body), part(full.glass), lamps, part(withTire(full.wheel), { at })]),
    // The near level's glass is its own see-through mesh (0.58.51), with the
    // contact shadow (class 9) on the ground beside it: the panes only.
    near: mergeParts([part(L.near), panes(part(L.glass)), lamps, part(L.wheel, { at })]),
    mid: part(L.mid), low: part(L.low), far: part(L.far),
  };
}

for (const id of SAMPLE) {
  test(id + ': every distance level keeps a closed skin over the same shape', async () => {
    const c = await levelsOf(id);
    for (const n of ['near', 'mid', 'low', 'far']) {
      const r = compareLevels(c.ref, c[n], c.size);
      assert.ok(r.holes <= LIMIT[n][0], `${id} ${n}: holes ${(r.holes * 100).toFixed(1)}% (worst view ${r.worst.view})`);
      assert.ok(r.deep <= LIMIT[n][1], `${id} ${n}: inside showing ${(r.deep * 100).toFixed(1)}% (worst view ${r.worst.view})`);
      assert.ok(r.glass <= 0.02, `${id} ${n}: paint turned to window ${(r.glass * 100).toFixed(1)}%`);
    }
  });
}

test('the roof stays painted at every level (no transparent roof from above)', async () => {
  for (const id of ['sedan', 'police']) {
    const c = await levelsOf(id);
    for (const n of ['near', 'mid', 'low', 'far']) {
      const r = compareLevels(c.ref, c[n], c.size, [[0, 85]]);
      // Before edge collapse: 26 to 41 % at the Low and distant levels.
      assert.ok(r.holes + r.deep <= (n === 'far' ? 0.08 : 0.04), `${id} ${n} from above: ${((r.holes + r.deep) * 100).toFixed(1)}%`);
      assert.ok(r.glass <= 0.02, `${id} ${n} from above: roof turned to window`);
    }
  }
});

test('lamps stay on the nose and tail at every level (no floating headlights)', async () => {
  // Before: the medium, Low and distant levels showed no lamp at all.
  for (const id of ['sedan', 'police']) {
  const c = await levelsOf(id);
  const glow = (m, az) => {
    const R = rasterView(m, az, 8, c.size);
    let n = 0, x = 0, y = 0, d = 0;
    for (let k = 0; k < R.cls.length; k++) if (R.cls[k] === 8) { n++; x += k % R.w; y += Math.floor(k / R.w); d += R.depth[k]; }
    return { n, x: (x / n) * 0.02, y: (y / n) * 0.02, d: d / n };
  };
  for (const az of [0, 180]) {
    const a = glow(c.ref, az);
    for (const n of ['near', 'mid', 'low', 'far']) {
      const b = glow(c[n], az);
      assert.ok(b.n > a.n * 0.6, `${id} ${n} ${az}: lamps drawn (${b.n} of ${a.n} px)`);
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.15 && Math.abs(a.d - b.d) < 0.1, `${id} ${n} ${az}: lamps where the full model has them`);
    }
  }
  }
});

test('the lighter levels never cost more triangles than their targets', async () => {
  const c = await levelsOf('sedan');
  assert.ok(c.mid.index.length / 3 <= 2600);
  assert.ok(c.low.index.length / 3 <= 1000);
  assert.ok(c.far.index.length / 3 <= 500);
});

// A closed shape stays closed and no face turns over (a flipped face is
// culled in the game: a hole, the inside showing through).
test('edge collapse keeps a closed shape closed and its faces outward', () => {
  const nx = 48, ny = 24, pos = [], idx = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i < nx; i++) {
    const t = (j / ny) * Math.PI, p = (i / nx) * Math.PI * 2;
    pos.push(2 * Math.sin(t) * Math.cos(p), 0.8 * Math.cos(t), 0.9 * Math.sin(t) * Math.sin(p));
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * nx + i, b = j * nx + (i + 1) % nx, c = a + nx, d = b + nx;
    idx.push(a, b, c, b, d, c);
  }
  const n = pos.length / 3;
  const src = { position: Float32Array.from(pos), normal: Float32Array.from(pos), color: new Float32Array(n * 3).fill(1), cls: new Float32Array(n), index: Uint32Array.from(idx) };
  const a = collapseLod([src], 300), b = collapseLod([src], 300);
  assert.ok(lodTris(a) <= 300 && lodTris(a) > 200);
  assert.deepEqual(Array.from(a.index), Array.from(b.index), 'deterministic');
  // Every vertex of the result faces outward: its normal points away from the center.
  let inward = 0;
  for (let i = 0; i < a.position.length; i += 3) if (a.position[i] * a.normal[i] + a.position[i + 1] * a.normal[i + 1] + a.position[i + 2] * a.normal[i + 2] < 0) inward++;
  assert.equal(inward, 0);
  // Closed: every edge (welded by position) is shared by exactly two faces.
  const key = (i) => [0, 1, 2].map((j) => Math.round(a.position[i * 3 + j] * 1e4)).join();
  const edges = new Map();
  for (let t = 0; t < a.index.length; t += 3) for (let j = 0; j < 3; j++) {
    const p = key(a.index[t + j]), q = key(a.index[t + (j + 1) % 3]), e = p < q ? p + '|' + q : q + '|' + p;
    edges.set(e, (edges.get(e) || 0) + 1);
  }
  for (const [e, n] of edges) assert.equal(n, 2, 'open or folded edge ' + e);
});

test('the full model drawn the same way shows no holes against itself (the check is fair)', async () => {
  const c = await levelsOf('sedan');
  const r = compareLevels(c.ref, c.ref, c.size);
  assert.equal(r.holes + r.deep + r.glass + r.extra, 0);
  // The car the game builds draws the same levels (no other geometry).
  setHeroDetail(false);
  const v = createVehicle('sedan', 0, 0, 0), m = createVehicleMesh(v.spec, v.color);
  updateVehicleMesh(m, v, 1, 0);
  assert.ok(m.userData.far.geometry === c.L.far && m.userData.body.geometry === c.L.near);
});
