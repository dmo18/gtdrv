// A made tire on every wheel (render/tirefit.js): in the same radius and
// width as the one it replaces, never in more triangles, and nothing but
// the tire is taken away. Owner 2026-12-22: "Tires are horrible".
import test from 'node:test';
import assert from 'node:assert/strict';
import { VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { loadAuthored, authoredParts } from '../src/render/authored.js';
import { createVehicleMesh, heroEntry, modelKey } from '../src/render/vehiclemesh.js';
import { CLS } from '../src/render/vehiclemats.js';
import { findTire, retire, tireCut, tireSection, TIRE_MIN_TRIS } from '../src/render/tirefit.js';

const flat = (g) => ({ pos: g.attributes.position.array, nor: g.attributes.normal.array, col: g.attributes.color.array, cls: g.attributes.aCls.array, idx: g.index.array, uv: g.attributes.uv ? g.attributes.uv.array : null });
const cars = Object.keys(VEHICLE_SPECS).filter((id) => VEHICLE_SPECS[id].body !== 'bike');

test('tirefit: a cut never costs more than its budget, and has the rows it says', () => {
  for (let b = TIRE_MIN_TRIS; b <= 1800; b += 4) {
    const c = tireCut(b);
    assert.ok(c && 2 * c.seg * c.rows <= b, `budget ${b}`);
    assert.equal(tireSection(c.rows).length - 1, c.rows, `rows ${c.rows}`);
  }
  assert.equal(tireCut(40), null);
  // Rounder when there is room for it.
  assert.ok(tireCut(576).seg >= 28 && tireCut(160).seg >= 20 && tireCut(96).seg >= 16);
});

test('tirefit: every wheel model gets a tire the size of its own, in no more triangles', async () => {
  await loadAuthored();
  let made = 0;
  for (const id of cars) {
    const spec = VEHICLE_SPECS[id];
    createVehicleMesh(spec, spec.colors[0]);
    const model = authoredParts(modelKey(spec));
    if (!model) continue;
    const w = flat(model.wheel), t = findTire(w, CLS.RUBBER), o = retire(w, CLS.RUBBER);
    assert.ok(t && o, `${id}: a tire found`);
    made++;
    assert.ok(o.tris <= o.was, `${id}: ${o.tris} triangles, ${o.was} before`);
    assert.equal(t.keep.length / 3 + t.tris, o.was, `${id}: only the tire is taken away`);
    const wr = spec.wheelRadius || 0.33;
    assert.ok(Math.abs(t.ro - wr) < 0.02, `${id}: radius ${t.ro.toFixed(3)}, the spec ${wr}`);
    assert.ok(t.ri > wr * 0.45 && t.ro - t.ri >= 0.02, `${id}: the rim at ${t.ri.toFixed(3)} of ${wr}`);
    // The new ring: inside the old one's radius and width, pointing out of the tire.
    let far = 0;
    for (let i = w.pos.length / 3; i < o.pos.length / 3; i++) {
      const x = o.pos[i * 3], y = o.pos[i * 3 + 1], z = o.pos[i * 3 + 2], r = Math.hypot(x, y);
      assert.ok(r <= t.ro + 1e-6 && r >= t.ri - 1e-6 && z >= t.z0 - 1e-6 && z <= t.z1 + 1e-6, `${id}: a tire vertex inside the old tire`);
      assert.equal(o.cls[i], CLS.RUBBER);
      if (r > t.ro - 1e-6) far += (o.nor[i * 3] * x + o.nor[i * 3 + 1] * y) / r;
    }
    assert.ok(far > 0, `${id}: the tread faces out`);
    assert.equal(o.uv.length / 2, o.pos.length / 3);
  }
  assert.ok(made >= 20, `${made} models`);
});

test('tirefit: the wheels a car is drawn with wear it, and the light mid distance wheel is left alone', async () => {
  await loadAuthored();
  for (const id of ['sedan', 'sports', 'pickup', 'truck', 'compact']) {
    const spec = VEHICLE_SPECS[id];
    const ud = createVehicleMesh(spec, spec.colors[0]).userData;
    for (const [name, g] of [['driven', heroEntry(spec).wheel], ['traffic', ud.wheelLevels[0].geometry]]) {
      // Made here: its strips are flat colored quads, four vertices each, so a second pass finds the same tire.
      const o = retire(flat(g), CLS.RUBBER);
      assert.ok(o && o.tris === o.was, `${id} ${name}: already the made tire (${o && o.tris} of ${o && o.was})`);
    }
  }
  assert.equal(retire({ pos: [0.3, 0, 0, 0, 0.3, 0, -0.3, 0, 0], nor: [0, 0, 1, 0, 0, 1, 0, 0, 1], col: [0, 0, 0, 0, 0, 0, 0, 0, 0], cls: [5, 5, 5], idx: [0, 1, 2] }, 5), null);
});
