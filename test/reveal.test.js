// The staged first draw of a street tile (render/realcity.js REVEAL). The
// owner's 0.20.0 flight report: tier High, 74 mph up Collins Avenue, one
// 250 ms frame at map 4815, -1241 a second after a tile was built. A tile
// shown for the first time sent all its meshes to the GPU in one frame
// (55 to 65 buffers, 1.3 to 1.5 MB); now a few a frame.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { buildRealCity, REVEAL } from '../src/render/realcity.js';

const region = 'south-beach';
const city = createMiamiCity(JSON.parse(fs.readFileSync(new URL(`../src/world/data/${region}.json`, import.meta.url), 'utf8')), { region });
const rect = { u0: 0, u1: 1, v0: 0, v1: 1, w: 64, h: 64 };
const rects = new Proxy({}, { get: (o, k) => (typeof k === 'string' ? rect : undefined) });
const tex = new Proxy({}, { get: (o, k) => (k === 'decals' || k === 'details' ? { rects } : {}) });

// What a renderer would send for this frame: the vertex and index data of
// every drawn mesh not sent yet (or changed since), as three.js does it.
function makeGpu(group) {
  const sent = new WeakMap();
  const out = { bytes: 0, bufs: 0, far: 0, big: 0, other: 0 };
  function walk(o) {
    if (!o.visible) return;
    const g = o.layers.mask === 0 ? null : o.geometry;
    if (g && o.isMesh) {
      let own = 0;
      for (const k of [...Object.keys(g.attributes), 'index']) {
        const a = k === 'index' ? g.index : g.attributes[k];
        if (!a || sent.get(a) === a.version) continue;
        sent.set(a, a.version);
        const n = a.array ? a.array.byteLength : 0;
        if (o.name === 'far') out.far += n; else if (o.parent && o.parent.name === 'tile') own += n; else out.other += n; // other: the tree batch and the lamp bulbs, one buffer each
        out.bufs++;
        if (a.onUploadCallback) a.onUploadCallback();
      }
      out.bytes += own;
      if (own > out.big) out.big = own;
    }
    for (const c of o.children) walk(c);
  }
  return () => { out.bytes = out.bufs = out.far = out.big = out.other = 0; walk(group); return out; };
}

test('a tile shown for the first time in play is sent to the GPU a few meshes a frame, and stays on the far level until the last one is in', () => {
  const warn = console.warn;
  console.warn = () => {};
  let group;
  try { group = buildRealCity(city, createCollisionWorld(), { textures: tex, startNear: -1 }); } finally { console.warn = warn; }
  const ud = group.userData, st = ud.stream;
  ud.tier = 2; // High, as in the report
  const cam = { position: { x: 4815, y: 3, z: -300 } };
  st.flush(cam);
  for (const t of st.tiles) if (t.group && t.shown) for (const m of t.meshes) assert.ok(!(m.visible && m.layers.mask === 0), 'the start (flush) holds nothing back that is drawn');
  const gpu = makeGpu(group);
  const start = gpu();
  assert.ok(start.bytes > 5e6, `the start sends the first view at once (${(start.bytes / 1e6).toFixed(1)} MB)`);
  const V = 33, DT = 1 / 60;
  let worst = 0, worstBufs = 0, worstAll = 0, total = 0, frames = 0, sentFrames = 0, shownHeld = 0;
  while (cam.position.z > -1350) {
    cam.position.z -= V * DT;
    st.stats.speed = V;
    st.update(cam, 3);
    const f = gpu();
    frames++;
    if (f.bytes > 0) sentFrames++;
    total += f.bytes;
    // One frame's allowance; a single mesh over it goes alone.
    assert.ok(f.bytes <= REVEAL.bytes || f.bytes === f.big, `frame ${frames} at z ${cam.position.z.toFixed(0)}: ${(f.bytes / 1024).toFixed(0)} KB in one frame`);
    if (f.bytes > worst) worst = f.bytes;
    if (f.bytes + f.far + f.other > worstAll) worstAll = f.bytes + f.far + f.other;
    if (f.bufs > worstBufs) worstBufs = f.bufs;
    // No gap: a shown tile with a mesh still held is still on the far level.
    for (const t of st.tiles) {
      if (!t.group || !t.shown) continue;
      // (The small parts, props quarters and tree detail come in later, when the camera is near them.)
      let heldHere = 0;
      for (const m of t.meshes) if (m.visible && m.layers.mask === 0 && !t.small.includes(m) && !t.props.includes(m) && !t.trees.includes(m)) heldHere++;
      if (heldHere) { shownHeld++; assert.equal(st.nearMask[t.k], 0, `tile ${t.k} has ${heldHere} meshes to come and is off the far level`); }
    }
  }
  // Standing still, everything arrives and the far level lets go.
  for (let i = 0; i < 120; i++) { st.stats.speed = 0; st.update(cam, 3); total += gpu().bytes; }
  for (const t of st.tiles) {
    if (!t.group || !t.shown) continue;
    for (const m of t.meshes) assert.ok(!(m.visible && m.layers.mask === 0), `tile ${t.k}: a shown mesh is still held`);
    assert.equal(st.nearMask[t.k], 1, `tile ${t.k} is shown and left the far level`);
  }
  console.log(`# 74 mph up Collins, High: ${(total / 1e6).toFixed(1)} MB sent in ${sentFrames} of ${frames} frames, most tile data in one frame ${(worst / 1024).toFixed(0)} KB, with the far level's index and the tree batch ${(worstAll / 1024).toFixed(0)} KB, ${worstBufs} buffers (before: 1520 KB and 65 buffers); ${shownHeld} tile frames on both levels`);
  assert.ok(total > 3e6, 'the drive did show new tiles');
  assert.ok(shownHeld > 10, 'tiles were staged');
  assert.ok(worst <= 700 * 1024, `most in one frame ${(worst / 1024).toFixed(0)} KB`);
  assert.ok(worstAll <= 1000 * 1024, `most in one frame with the far level and the trees ${(worstAll / 1024).toFixed(0)} KB`);
  assert.ok(worstBufs <= REVEAL.meshes * 5 + 4, `most buffers in one frame ${worstBufs}`);
  assert.ok(st.stats.revealMaxMeshes <= REVEAL.meshes);
  // A prop breaks beside the player: the tile is built again, and its new
  // meshes come in staged too, with the old ones drawn until then
  // (in the browser they were 2.3 to 3.6 MB in 80 to 120 buffers in one frame).
  const k0 = st.tileOf(cam.position.x, cam.position.z), t0 = st.tiles[k0];
  const oldMeshes = t0.meshes, oldGroup = t0.group;
  let gone = 0;
  for (const m of oldMeshes) m.geometry.addEventListener('dispose', () => gone++);
  st.propBreak(cam.position.x, cam.position.z);
  let swapWorst = 0, swapBufs = 0, swapTotal = 0, overlap = 0, swapped = false;
  for (let i = 0; i < 900 && !(swapped && !t0.oldGroup && st.stats.revealBytes === 0 && i > 60); i++) {
    st.update(cam, 3);
    const f = gpu();
    assert.ok(f.bytes <= REVEAL.bytes || f.bytes === f.big, `rebuild frame ${i}: ${(f.bytes / 1024).toFixed(0)} KB in one frame`);
    if (f.bytes > swapWorst) swapWorst = f.bytes;
    if (f.bufs > swapBufs) swapBufs = f.bufs;
    swapTotal += f.bytes;
    if (t0.meshes !== oldMeshes) swapped = true;
    if (t0.oldGroup) {
      overlap++;
      assert.equal(t0.oldGroup, oldGroup);
      assert.ok(oldGroup.parent === group && oldGroup.visible && gone === 0, 'the old meshes are drawn until the new ones are in');
    } else if (swapped) {
      for (const m of t0.meshes) assert.ok(!(m.visible && m.layers.mask === 0), 'the old meshes went before a new one was in');
    }
  }
  assert.ok(swapped, 'the tile was built again');
  assert.equal(t0.oldGroup, null);
  assert.equal(gone, oldMeshes.length, 'the old meshes are disposed');
  assert.ok(oldGroup.parent === null);
  assert.ok(overlap >= 2 && overlap < 60, `old and new together for ${overlap} frames`);
  assert.ok(swapTotal > 1e6, `the rebuilt tile was sent (${(swapTotal / 1e6).toFixed(1)} MB)`);
  assert.ok(swapBufs <= REVEAL.meshes * 5 + 4, `most buffers in one frame ${swapBufs}`);
  console.log(`# a tile built again under the player: ${(swapTotal / 1e6).toFixed(1)} MB over ${overlap} frames, most in one frame ${(swapWorst / 1024).toFixed(0)} KB and ${swapBufs} buffers`);
  // A flush (a teleport, a screenshot) shows what is near at once.
  cam.position.z = -2300;
  st.flush(cam);
  for (const t of st.tiles) {
    if (!t.group || !t.shown) continue;
    for (const m of t.meshes) assert.ok(!(m.visible && m.layers.mask === 0), `after a flush tile ${t.k} holds a mesh`);
    assert.equal(st.nearMask[t.k], 1);
  }
});
