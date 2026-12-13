// The sea wall and rail view (render/props.js createEdgeLineView): what it
// draws is what the traced lines say (edgeLinePieces, the old per-piece
// placement), and a cell's pieces are placed once: moving away and back
// reads the ground under no piece again (0.32.4: re-reading it on every
// refill was the "combatfx draw" frames of a phone report).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { createEdgeLayer, WALL_H } from '../src/world/edgelines.js';
import { attachGround } from '../src/world/ground.js';
import { createMiamiCity } from '../src/world/miami.js';
import { createEdgeLineView, edgeLinePieces, EDGE_INST_PER_FRAME, EDGE_VIEW_R, EDGE_COLORS, LEDGE_IN, LEDGE_TOP } from '../src/render/props.js';

const c = createMiamiCity(JSON.parse(fs.readFileSync(new URL('../src/world/data/miami-beach.json', import.meta.url), 'utf8')), { region: 'miami-beach' });
attachGround(c);

// The old placement: every piece of the view square, one after another.
function expected(L, cx, cz, ground) {
  const pieces = [], sides = [];
  edgeLinePieces(L, cx - EDGE_VIEW_R, cz - EDGE_VIEW_R, cx + EDGE_VIEW_R, cz + EDGE_VIEW_R, pieces, Infinity, sides, c);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const out = [];
  const put = (x0, z0, x1, z1, y0, h, w, hex) => {
    const dx = x1 - x0, dz = z1 - z0, Lg = Math.hypot(dx, dz);
    p.set((x0 + x1) / 2, y0, (z0 + z1) / 2);
    q.setFromAxisAngle(up, -Math.atan2(dz, dx));
    sc.set(Lg + 0.06, h, w);
    m.compose(p, q, sc);
    out.push({ m: m.toArray(), hex });
  };
  for (let k = 0, j = 0; k < pieces.length; k += 5, j += 3) {
    const x0 = pieces[k], z0 = pieces[k + 1], x1 = pieces[k + 2], z1 = pieces[k + 3];
    if (pieces[k + 4] === 1) {
      const y = Math.min(ground(x0, z0), ground(x1, z1)) - 0.05;
      put(x0, z0, x1, z1, y, 0.82, 0.5, EDGE_COLORS.rail);
      put(x0, z0, x1, z1, y + 0.82, 0.08, 0.12, EDGE_COLORS.steel);
      const ix = sides[j], iz = sides[j + 1], reach = sides[j + 2];
      if (ix || iz) {
        const o = (LEDGE_IN + reach) / 2;
        put(x0 + ix * o, z0 + iz * o, x1 + ix * o, z1 + iz * o, y, LEDGE_TOP + 0.05, reach - LEDGE_IN, EDGE_COLORS.rail);
      }
    } else put(x0, z0, x1, z1, -0.95, 0.95 + WALL_H, 0.5, EDGE_COLORS.seawall);
  }
  return out;
}

test('the edge view draws the traced lines, and places each cell once', () => {
  const L = createEdgeLayer(c);
  let reads = 0;
  // Rails stand on the ground without the narrow-gap net (0.54.3).
  const groundAt = c.baseGroundAt;
  const game = { scene: { add() {}, remove() {} }, city: Object.assign(Object.create(c), { edgeLines: L, baseGroundAt: (x, z) => { reads++; return groundAt(x, z); } }) };
  globalThis.document = {};
  let view;
  try {
    view = createEdgeLineView(game);
  } finally {
    delete globalThis.document;
  }
  // A bridge with rails (the view's square is centered on a 64 m cell).
  const e = c.edges.find((x) => x.bridge && !x.ped && x.length > 60);
  const a = c.nodes[e.a], mx = a.x + e.ux * e.length / 2, mz = a.z + e.uz * e.length / 2;
  const cx = (Math.floor(mx / 64) + 0.5) * 64, cz = (Math.floor(mz / 64) + 0.5) * 64;
  for (let i = 0; i < 400; i++) view.update(mx, mz); // until every cell is traced
  const want = expected(L, cx, cz, groundAt);
  assert.ok(want.length > 50, `pieces in view: ${want.length}`);
  assert.equal(view.count, want.length);
  const M = view.mesh.instanceMatrix.array, C = view.mesh.instanceColor.array;
  const col = new THREE.Color();
  for (let i = 0; i < want.length; i++) {
    for (let k = 0; k < 16; k++) assert.ok(M[i * 16 + k] === Math.fround(want[i].m[k]), `instance ${i} ${k} ${M[i * 16 + k]} ${want[i].m[k]}`);
    col.setHex(want[i].hex);
    assert.ok(C[i * 3] === Math.fround(col.r) && C[i * 3 + 1] === Math.fround(col.g) && C[i * 3 + 2] === Math.fround(col.b));
  }
  // Away by one view cell and back: no ground read for cells already placed.
  view.update(mx + 64, mz);
  const before = reads;
  for (let i = 0; i < 400; i++) view.update(mx + 64, mz);
  view.update(mx, mz);
  const moved = reads - before;
  view.update(mx + 64, mz);
  view.update(mx, mz);
  assert.equal(reads - before, moved, 'moving back and forth over placed cells reads no ground');
  assert.equal(view.count, want.length);
});

// 0.54.3: D's 0.54.2 report, "combatfx draw" 42 to 100 ms at 130 mph over
// the Venetian Causeway. A call builds at most EDGE_INST_PER_FRAME new
// cells, nearest the view's middle first, so a fresh view starts with the
// pieces round the car and grows outward a ring a call.
test('0.54.3: a fresh edge view builds the cells nearest the car first, a few a call', () => {
  const L = createEdgeLayer(c);
  const game = { scene: { add() {}, remove() {} }, city: Object.assign(Object.create(c), { edgeLines: L }) };
  globalThis.document = {};
  let view;
  try {
    view = createEdgeLineView(game);
  } finally {
    delete globalThis.document;
  }
  assert.ok(EDGE_INST_PER_FRAME >= 1 && EDGE_INST_PER_FRAME <= 4);
  const e = c.edges.find((x) => x.bridge && !x.ped && x.length > 60);
  const a = c.nodes[e.a], mx = a.x + e.ux * e.length / 2, mz = a.z + e.uz * e.length / 2;
  const cx = (Math.floor(mx / 64) + 0.5) * 64, cz = (Math.floor(mz / 64) + 0.5) * 64;
  // Trace every cell first (tracing has its own budget), then watch builds.
  for (let i = 0; i < 400; i++) L.rawCell(Math.floor(cx / 32) - 9 + (i % 19), Math.floor(cz / 32) - 9 + Math.floor(i / 19) % 19);
  view.update(mx, mz);
  const M = view.mesh.instanceMatrix.array;
  let far = 0;
  for (let i = 0; i < view.count; i++) far = Math.max(far, Math.abs(M[i * 16 + 12] - cx), Math.abs(M[i * 16 + 14] - cz));
  assert.ok(view.count > 0, 'the cells round the car are drawn at once');
  assert.ok(far < 100, `first call stays near the car: ${far.toFixed(0)} m of ${EDGE_VIEW_R}`);
  let last = view.count, grew = 0;
  for (let i = 0; i < 600; i++) {
    view.update(mx, mz);
    if (view.count > last) grew++;
    last = view.count;
  }
  assert.ok(grew >= 3, `the view filled over several calls (${grew})`);
});
