// The drawn shop rooms (render/interiormesh.js): every room is furnished
// from real parts within its triangle budget, in two draws whose material
// settings are those of programs the street already has (no new shader
// program), the showroom car sits centered on its plinth and turns, and the
// clean shop HUD hides the street controls (ui/shop.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ROOMS, PROP_KINDS, roomLayout, WALL_T } from '../src/world/interiors.js';
import { buildRoomGeometry, createInteriorMesh, ROOM_TRIANGLES_MAX } from '../src/render/interiormesh.js';
import { SHOP_IDS, SHOPS, CAR_IDS, CAR_PAINTS } from '../src/core/shopstock.js';
import { SHOP_HUD_HIDES, counterTag, createShopHud } from '../src/ui/shop.js';

const FRAME = { ox: 50, oz: 20, tx: 1, tz: 0, nx: 0, nz: 1 };

test('rooms: every shop is furnished with real props, all of a known kind, inside its walls', () => {
  assert.deepEqual(Object.keys(ROOMS), SHOP_IDS);
  for (const id of SHOP_IDS) {
    const L = roomLayout(id);
    const kinds = L.props.map((p) => p.kind);
    for (const k of kinds) assert.ok(PROP_KINDS.includes(k), id + ': unknown prop ' + k);
    for (const k of ['counter', 'ceiling', 'glassfront', 'sign', 'palm']) assert.ok(kinds.includes(k), id + ' has no ' + k);
    for (const p of L.props) {
      for (const [key, val] of Object.entries(p)) if (typeof val === 'number') assert.ok(Number.isFinite(val), id + ' ' + p.kind + '.' + key);
      if (p.u !== undefined) assert.ok(Math.abs(p.u) < L.w / 2 && p.v > WALL_T && p.v < L.d, id + ' ' + p.kind + ' stands outside the room');
      if (p.kind === 'sign') assert.match(p.text, /^[A-Z ]+$/);
    }
    // a palm or a plant, a light color and a counter sign for every room
    assert.ok(L.neon && L.accent);
    assert.equal(L.props.find((p) => p.kind === 'sign').text, SHOPS[id].title);
  }
  const S = roomLayout('showroom');
  for (const k of ['plinth', 'spot', 'chips', 'windows', 'sofa', 'table', 'chair', 'sunburst']) assert.ok(S.props.some((p) => p.kind === k), 'showroom has no ' + k);
  const chips = S.props.find((p) => p.kind === 'chips');
  assert.equal(chips.cols * chips.rows, CAR_PAINTS.length, 'a chip for every paint the panel sells');
  // the hero car is centered on the plinth and turns
  const pl = S.props.find((p) => p.kind === 'plinth');
  assert.deepEqual([S.display.u, S.display.v, S.display.y], [pl.u, pl.v, pl.h]);
  assert.ok(S.display.spin > 0);
  const G = roomLayout('gear').props.map((p) => p.kind), C = roomLayout('clothing').props.map((p) => p.kind);
  for (const k of ['weaponwall', 'shelf', 'lockers', 'crates']) assert.ok(G.includes(k), 'gear has no ' + k);
  for (const k of ['rail', 'rack', 'mirror', 'form', 'arches', 'stage']) assert.ok(C.includes(k), 'clothing has no ' + k);
});

test('room mesh: under the triangle budget, finite, inside the room, alphas in range', () => {
  for (const id of SHOP_IDS) {
    const L = roomLayout(id);
    for (const night of [0, 1]) {
      const g = buildRoomGeometry(L, night);
      const tris = g.litTriangles + g.glowTriangles;
      assert.ok(tris > 3000, id + ': only ' + tris + ' triangles, a bare box');
      assert.ok(tris <= ROOM_TRIANGLES_MAX, id + ': ' + tris + ' triangles');
      assert.ok(ROOM_TRIANGLES_MAX <= 15000);
      // the showroom's stage leaves a dark well under its glass (its mirrored car stands in it)
      const floorY = L.well ? -L.well.depth - 1e-6 : -0.11;
      if (L.well) assert.ok(L.well.u0 > -L.w / 2 && L.well.u1 < L.w / 2 && L.well.v0 > WALL_T && L.well.v1 < L.d, id + ': the well is inside the room');
      for (const geo of [g.lit, g.glow]) {
        const p = geo.attributes.position.array;
        for (let i = 0; i < p.length; i += 3) {
          assert.ok(Number.isFinite(p[i]) && Number.isFinite(p[i + 1]) && Number.isFinite(p[i + 2]));
          assert.ok(Math.abs(p[i]) <= L.w / 2 + 0.25 && p[i + 1] >= floorY && p[i + 1] <= L.h + 0.11 && -p[i + 2] >= -0.25 && -p[i + 2] <= L.d + 0.25, id + ': a corner outside the room at ' + [p[i], p[i + 1], p[i + 2]].map((x) => x.toFixed(2)));
        }
        const n = geo.attributes.normal.array;
        for (let i = 0; i < n.length; i += 3) assert.ok(Math.abs(Math.hypot(n[i], n[i + 1], n[i + 2]) - 1) < 1e-3);
      }
      assert.equal(g.lit.attributes.color.itemSize, 3);
      assert.equal(g.glow.attributes.color.itemSize, 4);
      const a = g.glow.attributes.color.array;
      for (let i = 3; i < a.length; i += 4) assert.ok(a[i] >= 0 && a[i] <= 1);
      const c = g.lit.attributes.color.array;
      for (let i = 0; i < c.length; i++) assert.ok(c[i] >= 0 && c[i] < 1.6);
    }
  }
});

test('room mesh: two draws with the crowd and street sign material settings, the car centered and turning', () => {
  for (const id of SHOP_IDS) {
    const scene = new THREE.Scene();
    const L = roomLayout(id);
    const m = createInteriorMesh(scene, L, FRAME, 0, 5);
    const lit = m.group.children.find((o) => o.name === 'room-lit'), glow = m.group.children.find((o) => o.name === 'room-glow');
    assert.equal(m.group.children.length, 2);
    // lit: as render/crowd.js (an InstancedMesh, instance colors, a lit material with vertex colors, nothing else)
    assert.ok(lit.isInstancedMesh && lit.count === 1 && lit.instanceColor);
    assert.equal(lit.material.type, 'MeshLambertMaterial');
    assert.ok(lit.material.vertexColors && !lit.material.map && !lit.material.transparent && lit.material.side === THREE.FrontSide);
    // glow: as render/shopsigns.js
    assert.equal(glow.material.type, 'MeshBasicMaterial');
    assert.ok(glow.material.vertexColors && glow.material.transparent && !glow.material.depthWrite && glow.material.side === THREE.DoubleSide && glow.material.fog);
    assert.equal(m.stats.draws, 2 + 1 + L.figures.length);
    assert.ok(m.stats.triangles <= ROOM_TRIANGLES_MAX);
    assert.ok(lit.layers.isEnabled(5) && glow.layers.isEnabled(5));
    assert.ok(Number.isFinite(m.counterPoint.x) && m.counterPoint.y > 1);
    if (id === 'showroom') {
      assert.equal(m.setCar(CAR_IDS[CAR_IDS.length - 1], CAR_PAINTS[0][1]), true);
      const box = new THREE.Box3(), c = new THREE.Vector3();
      const mid = (() => { const p = { x: FRAME.ox + L.display.u, z: FRAME.oz - L.display.v }; return p; })();
      const h0 = m.carHeading;
      for (let k = 0; k < 4; k++) {
        m.carMesh.updateMatrixWorld(true);
        box.setFromObject(m.carMesh).getCenter(c);
        assert.ok(Math.hypot(c.x - mid.x, c.z - mid.z) < 0.08, 'the car is off its plinth by ' + Math.hypot(c.x - mid.x, c.z - mid.z).toFixed(2) + ' m');
        for (let s = 0; s < 120; s++) m.update(1 / 60);
      }
      assert.ok(Math.abs(m.carHeading - h0 - 4 * 2 * L.display.spin) < 1e-6, 'it turns at its spin rate');
      m.update(0);
      assert.ok(Math.abs(m.carHeading - h0 - 8 * L.display.spin) < 1e-6, 'no turn without time');
    }
    // Leaving the shop gives back each figure's bone texture (the renderer makes one a
    // skeleton; the burn-in soaks counted one more live texture per figure per visit).
    const bones = [];
    scene.traverse((o) => { if (o.userData.person) bones.push(o.userData.person.skin.skeleton); });
    assert.ok(bones.length > 0, id + ': the room has people');
    let freed = 0;
    for (const sk of bones) sk.boneTexture = { dispose() { freed++; } };
    m.dispose();
    assert.equal(freed, bones.length, id + ': a figure kept its bone texture');
    assert.equal(scene.children.length, 0, id + ': something stayed in the scene');
  }
});

test('shop HUD: hides the street controls and says what the counter does', () => {
  for (const sel of ['.rw-fire', '.rw-lock', '.rw-a-swap', '.rw-a-run', '.rw-tl', '.rw-mark', '.rw-more', '.rw-snapcam', '.rw-objcell', '.rw-nav']) assert.ok(SHOP_HUD_HIDES.includes(sel), sel);
  for (const keep of ['.rw-enter', '.rw-score', '.rw-money', '.rw-pause', '.rw-prompt', '.rw-stick', '.rw-stickzone']) assert.ok(!SHOP_HUD_HIDES.includes(keep), keep + ' must stay');
  for (const id of SHOP_IDS) {
    const t = counterTag(SHOPS[id].counter);
    assert.equal(t.near, SHOPS[id].counter);
    assert.match(t.near, /^Tap ENTER: /);
    assert.match(t.away, /^Counter: /);
    assert.ok(t.away.length <= 34);
    assert.doesNotMatch(t.near + t.away, /[–—]/);
  }
  assert.equal(createShopHud(null), null); // no DOM: no HUD, the rules still run
});
