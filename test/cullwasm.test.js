// The cell visibility test in WebAssembly (src/render/cullwasm.js,
// scripts/wasm/cull.c) must give the JavaScript's answer to the bit: the
// same runs seen, the same index range drawn. And the game must run the
// same where WebAssembly is not to be had.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CellMesh } from '../src/render/boxcull.js';
import { cullWasm, setCullWasm } from '../src/render/cullwasm.js';
import { createRng } from '../src/core/rng.js';

function meshOf(rng, n, typed) {
  const runs = [];
  let at = 0;
  for (let i = 0; i < n; i++) {
    const c = 3 * (1 + Math.floor(rng() * 40));
    const x = (rng() - 0.5) * 900, y = rng() * 20, z = (rng() - 0.5) * 900;
    runs.push(at, c, x, y, z, x + rng() * 60, y + rng() * 40, z + rng() * 60);
    at += c;
  }
  const g = new THREE.BufferGeometry();
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(Math.max(at, 3)), 1));
  return new CellMesh(g, new THREE.MeshBasicMaterial(), typed ? Float64Array.from(runs) : runs);
}
function frustumOf(rng) {
  const cam = new THREE.PerspectiveCamera(30 + rng() * 60, 2.2, 0.5, 200 + rng() * 2000);
  cam.position.set((rng() - 0.5) * 800, 1 + rng() * 60, (rng() - 0.5) * 800);
  cam.lookAt((rng() - 0.5) * 800, rng() * 20, (rng() - 0.5) * 800);
  cam.updateMatrixWorld(true);
  const m = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  return { cam, f: new THREE.Frustum().setFromProjectionMatrix(m, cam.coordinateSystem, cam.reversedDepth) };
}
/** Both answers for one mesh and view: [seen, a, b] in JavaScript and in WebAssembly. */
function both(m, f) {
  setCullWasm(false);
  const js = [m.seen(f), m.a, m.b];
  setCullWasm(true);
  const wa = [m.seen(f), m.a, m.b];
  return { js, wa };
}

test('cull wasm: there in node, and the same answers as the JavaScript, to the bit', () => {
  setCullWasm(true);
  assert.ok(cullWasm(), 'WebAssembly test built');
  const rng = createRng(20261230).next;
  let seen = 0, unseen = 0, part = 0;
  for (let k = 0; k < 60; k++) {
    const m = meshOf(rng, 1 + Math.floor(rng() * 40), k % 2 === 0);
    if (k % 5 === 0) { m.moves = true; m.position.set((rng() - 0.5) * 300, 0, (rng() - 0.5) * 300); m.updateMatrixWorld(true); }
    // A quality share: only part of the index counts.
    if (k % 3 === 0) { const c = m.geometry.index.count; m.share(0, 3 * Math.floor(c / 6)); }
    for (let v = 0; v < 25; v++) {
      const { js, wa } = both(m, frustumOf(rng).f);
      assert.deepEqual(wa, js);
      if (js[0]) { seen++; if (js[1] > m.from || js[2] < m.to) part++; } else unseen++;
    }
  }
  // (The test means something only if all three outcomes happened often.)
  assert.ok(seen > 100 && unseen > 50 && part > 50, `seen ${seen}, unseen ${unseen}, partly ${part}`);
});

test('cull wasm: follows runs that grow, change in place or are swapped, and geometry given back', () => {
  const rng = createRng(7).next;
  const m = meshOf(rng, 12, false);
  const views = Array.from({ length: 30 }, () => frustumOf(rng).f);
  const same = () => { for (const f of views) { const { js, wa } = both(m, f); assert.deepEqual(wa, js); } };
  same();
  m.grow(25, 10); // (water.js, the street's cast meshes)
  same();
  // realcity.js compactFar: the runs emptied and filled again in place, then share.
  const other = meshOf(rng, 5, false);
  m.runs.length = 0;
  m.runs.push(...other.runs);
  m.share(0, other.geometry.index.count);
  same();
  // water.js: another runs array altogether, without a word.
  m.runs = meshOf(rng, 20, true).runs;
  same();
  // Given back with its geometry, and usable again after.
  m.geometry.dispose();
  assert.equal(m.wAt, -1);
  same();
  // An empty mesh is seen by neither.
  m.runs = [];
  const { js, wa } = both(m, views[0]);
  assert.deepEqual(wa, js);
  assert.equal(js[0], false);
});

test('cull wasm: range draws the same part either way, the view kept for a picture', () => {
  const rng = createRng(99).next;
  const meshes = Array.from({ length: 12 }, () => meshOf(rng, 16, true));
  for (let frame = 1; frame <= 20; frame++) {
    const { cam } = frustumOf(rng);
    const got = [];
    for (const on of [false, true]) {
      setCullWasm(on);
      const r = [];
      // (As three.js calls it: one picture number for every mesh of a picture; the shadow pass keeps nothing.)
      for (const m of meshes) { m.onBeforeRender({ info: { render: { frame: frame * 2 + (on ? 1 : 0) } } }, null, cam); r.push(m.geometry.drawRange.start, m.geometry.drawRange.count); }
      for (const m of meshes) { m.onBeforeShadow(null, null, null, cam); r.push(m.geometry.drawRange.start, m.geometry.drawRange.count); }
      got.push(r);
    }
    assert.deepEqual(got[1], got[0]);
  }
  setCullWasm(true);
});

test('cull wasm: without WebAssembly the JavaScript answers, as before', () => {
  setCullWasm(false);
  assert.equal(cullWasm(), null);
  const rng = createRng(3).next;
  const m = meshOf(rng, 8, false);
  m.seen(frustumOf(rng).f);
  assert.equal(m.wAt, -1); // nothing asked of WebAssembly
  setCullWasm(true);
});
