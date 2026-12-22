// The body kit is cut to the body it goes on (render/kitfit.js): on every
// car that takes one, at the level the player drives (the full model) and
// at the traffic level, every part of every kit touches the body, stays
// inside the car's outline and clear of the road. Owner 2026-12-22: "when
// you add bumpers and fins ... they do not connect to the car properly".
import test from 'node:test';
import assert from 'node:assert/strict';
import { VEHICLE_SPECS, createVehicle } from '../src/entities/vehicle.js';
import { tunable, kitOf, SPOILERS, BUMPERS } from '../src/core/tuning.js';
import { loadAuthored } from '../src/render/authored.js';
import { createVehicleMesh, heroEntry } from '../src/render/vehiclemesh.js';
import { CLS } from '../src/render/vehiclemats.js';
import { bodyMaps, kitShapes, KIT_MIN_Y } from '../src/render/kitfit.js';
import { applyKit, keepKit, keepKits } from '../src/render/tunekit.js';

const flat = (g) => ({ pos: g.attributes.position.array, idx: g.index ? g.index.array : null, cls: g.attributes.aCls ? g.attributes.aCls.array : null, skip: CLS.SHADOW });
const ids = Object.keys(VEHICLE_SPECS).filter((id) => tunable(VEHICLE_SPECS[id]) && kitOf(VEHICLE_SPECS[id]).length);
const fin = Number.isFinite;

function checkKit(label, m, spec) {
  const info = { ax: spec.wheelBase / 2, wr: spec.wheelRadius || 0.33, paint: CLS.PAINT, trim: CLS.TRIM };
  for (let sp = 0; sp < SPOILERS.length; sp++) {
    for (let bu = 0; bu < BUMPERS.length; bu++) {
      const o = kitShapes(m, info, sp, bu), at = `${label} spoiler ${sp} bumper ${bu}`;
      const names = o.parts.map((p) => p.name);
      if (!sp && !bu) { assert.equal(o.pos.length, 0, at); continue; }
      // A part paid for is a part drawn.
      if (sp === 1) assert.ok(names.includes('lip'), `${at}: a lip`);
      if (sp >= 2) assert.ok(names.includes('wing') && names.includes('struts'), `${at}: a wing on struts`);
      // (A tractor's bare frame has no rear bumper to carry a diffuser.)
      if (bu >= 1) assert.ok(names.includes('splitter') && (names.includes('diffuser') || spec.body === 'truck'), `${at}: a splitter and a diffuser (${names})`);
      assert.ok(o.idx.length / 3 <= 700, `${at}: ${o.idx.length / 3} triangles`);
      assert.equal(o.pos.length, o.nor.length);
      assert.equal(o.pos.length / 3, o.cls.length);
      for (let i = 0; i < o.pos.length; i += 3) {
        const x = o.pos[i], y = o.pos[i + 1], z = o.pos[i + 2];
        assert.ok(fin(x) && fin(y) && fin(z), `${at}: a number`);
        assert.ok(y >= KIT_MIN_Y - 1e-6, `${at}: ${y.toFixed(3)} m off the road`);
        assert.ok(x >= m.x0 - 0.1 && x <= m.x1 + 0.1, `${at}: x ${x.toFixed(2)} in ${m.x0.toFixed(2)} to ${m.x1.toFixed(2)}`);
        assert.ok(Math.abs(z) <= m.hw + 0.05, `${at}: z ${z.toFixed(2)} inside ${m.hw.toFixed(2)}`);
      }
      for (const p of o.parts) {
        if (p.seat === 'none') continue;
        // Seated: some of the part is at or inside the body's surface there.
        let seated = false;
        for (let i = p.start; i < p.start + p.count && !seated; i++) {
          const x = o.pos[i * 3], y = o.pos[i * 3 + 1], z = o.pos[i * 3 + 2];
          if (p.seat === 'top') { const s = m.top(x, z); seated = fin(s) && y <= s + 0.01; }
          else if (p.seat === 'nose') { const s = m.nose(y, z); seated = fin(s) && x <= s + 0.01; }
          else if (p.seat === 'tail') { const s = m.tail(y, z); seated = fin(s) && x >= s - 0.01; }
          else { const s = m.side(x, y); seated = fin(s) && Math.abs(z) <= s + 0.01; }
        }
        assert.ok(seated, `${at}: the ${p.name} touches the body`);
      }
      // The wing stands on its struts: their tops reach its underside.
      if (sp >= 2) {
        const part = (n) => o.parts.find((q) => q.name === n);
        const top = (q) => { let v = -Infinity; for (let i = q.start; i < q.start + q.count; i++) v = Math.max(v, o.pos[i * 3 + 1]); return v; };
        const low = (q) => { let v = Infinity; for (let i = q.start; i < q.start + q.count; i++) v = Math.min(v, o.pos[i * 3 + 1]); return v; };
        assert.ok(top(part('struts')) >= low(part('wing')) + 0.04, `${at}: the struts reach the wing`);
      }
    }
  }
}

test('kitfit: the car is measured without the shadow drawn under it', async () => {
  await loadAuthored();
  for (const id of ids) {
    const spec = VEHICLE_SPECS[id];
    createVehicleMesh(spec, spec.colors[0]);
    const h = heroEntry(spec);
    const m = bodyMaps([flat(h.body), flat(h.glass)]);
    assert.ok(m.x1 - m.x0 <= spec.length + 0.35, `${id}: ${(m.x1 - m.x0).toFixed(2)} m long, the spec ${spec.length}`);
    assert.ok(m.hw * 2 <= spec.width + 0.45, `${id}: ${(m.hw * 2).toFixed(2)} m wide, the spec ${spec.width}`);
  }
});

test('kitfit: every kit touches every body, driven and in traffic', async () => {
  await loadAuthored();
  for (const id of ids) {
    const spec = VEHICLE_SPECS[id];
    const mesh = createVehicleMesh(spec, spec.colors[0]);
    const h = heroEntry(spec);
    checkKit(id + ' (driven)', bodyMaps([flat(h.body), flat(h.glass)]), spec);
    const ud = mesh.userData;
    checkKit(id + ' (traffic)', bodyMaps([flat(ud.body.geometry), flat(ud.glassLevels[0].geometry)]), spec);
  }
});

test('tunekit: the kit is cut again when the body under it changes, on every car that wears one', async () => {
  await loadAuthored();
  const v = createVehicle('sports', 0, 0, 0);
  const mesh = createVehicleMesh(v.spec, v.color), ud = mesh.userData;
  assert.ok(applyKit(mesh, 3, 2, 0));
  const first = ud.kitMesh.geometry;
  assert.ok(first.index.count > 0);
  // The same body: nothing is made again.
  keepKit(mesh);
  assert.equal(ud.kitMesh.geometry, first);
  // The full model comes in under the chase camera.
  ud.body.geometry = heroEntry(v.spec).body;
  keepKit(mesh);
  assert.notEqual(ud.kitMesh.geometry, first);
  const second = ud.kitMesh.geometry;
  // A car left parked (not the player's) is kept as well, while it is in a scene.
  const parent = { isObject3D: true };
  mesh.parent = parent;
  ud.lodFar = true;
  keepKits();
  assert.equal(ud.kitMesh.visible, false);
  ud.lodFar = false;
  keepKits();
  assert.equal(ud.kitMesh.visible, true);
  assert.equal(ud.kitMesh.geometry, second);
  mesh.parent = null;
  // Back to stock: the kit goes.
  applyKit(mesh, 0, 0, 0);
  assert.equal(ud.kitMesh, null);
});
