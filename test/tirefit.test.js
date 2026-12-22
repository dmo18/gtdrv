// A made tire on every wheel (render/tirefit.js): in the same radius and
// width as the one it replaces, never in more triangles, and nothing but
// the tire is taken away. Owner 2026-12-22: "Tires are horrible".
import test from 'node:test';
import assert from 'node:assert/strict';
import { VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { loadAuthored, authoredParts } from '../src/render/authored.js';
import { createVehicleMesh, heroEntry, modelKey } from '../src/render/vehiclemesh.js';
import { CLS } from '../src/render/vehiclemats.js';
import { withTire } from '../src/render/carentry.js';
import { findTire, retire, tireCut, tireSection, TIRE_MIN_TRIS, TIRE_MIN_SIDES } from '../src/render/tirefit.js';

const flat = (g) => ({ pos: g.attributes.position.array, nor: g.attributes.normal.array, col: g.attributes.color.array, cls: g.attributes.aCls.array, idx: g.index.array, uv: g.attributes.uv ? g.attributes.uv.array : null });
const cars = Object.keys(VEHICLE_SPECS).filter((id) => VEHICLE_SPECS[id].body !== 'bike');

test('tirefit: a cut is round first, costs no more than its budget (or the lightest round tire), and has the rows it says', () => {
  const least = 2 * TIRE_MIN_SIDES * 2;
  for (let b = TIRE_MIN_TRIS; b <= 1800; b += 4) {
    const c = tireCut(b);
    assert.ok(c && 2 * c.seg * c.rows <= Math.max(b, least), `budget ${b}`);
    // The owner, 0.58.72: "still hexagons, not circles". Never a polygon the eye can count.
    assert.ok(c.seg >= TIRE_MIN_SIDES && c.seg % 2 === 0, `budget ${b}: ${c.seg} sides`);
    if (b >= 160) assert.ok(c.seg >= 36, `budget ${b}: ${c.seg} sides`);
    assert.equal(tireSection(c.rows).length - 1, c.rows, `rows ${c.rows}`);
  }
  assert.equal(tireCut(40), null);
  assert.ok(TIRE_MIN_SIDES >= 32);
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
      if (o.cls[i] !== CLS.RUBBER) {
        // The rim's round lip: over the rim's own edge, facing out.
        assert.ok(t.lip && o.cls[i] === t.lip.cls && r >= t.lip.r * 0.9 && r <= t.ri + 1e-6 && z <= t.z1 + 1e-6 && o.nor[i * 3 + 2] === 1, `${id}: the rim's lip on the rim`);
        continue;
      }
      assert.ok(r <= t.ro + 1e-6 && r >= t.ri - 1e-6 && z >= t.z0 - 1e-6 && z <= t.z1 + 1e-6, `${id}: a tire vertex inside the old tire`);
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
      // Made once: the same wheel comes back when asked again, and its tire is round.
      assert.equal(withTire(g), g, `${id} ${name}: already the made tire`);
      const o = retire(flat(g), CLS.RUBBER);
      assert.ok(o && o.seg >= TIRE_MIN_SIDES, `${id} ${name}: ${o && o.seg} sides`);
    }
  }
  assert.equal(retire({ pos: [0.3, 0, 0, 0, 0.3, 0, -0.3, 0, 0], nor: [0, 0, 1, 0, 0, 1, 0, 0, 1], col: [0, 0, 0, 0, 0, 0, 0, 0, 0], cls: [5, 5, 5], idx: [0, 1, 2] }, 5), null);
});
