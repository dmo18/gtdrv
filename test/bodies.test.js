import { LAB_FLEET } from '../src/entities/labfleet.js';
// The remodeled fleet bodies (owner report: "the cars look bad"): rounded
// fenders over the wheels, crowned hoods, a near loft with more sections,
// and a one-draw level that shades smooth, with round arches on the sill and
// spoked wheels. The proof in the running game is `npm run seen -- bodies`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { FLEET_MODELS, buildCar, buildCarL1, loftRings, styleFor, wheelLayout } from '../src/render/carbody.js';
import { vehicleStats } from '../src/render/vehiclemesh.js';
import { CLS } from '../src/render/vehiclemats.js';
import { CLASSES } from '../scripts/seen/bodies.mjs';

const heavy = (id) => !!styleFor(VEHICLE_SPECS[id]).heavy;
const CARS = FLEET_MODELS.filter((id) => !heavy(id));

test('bodies: each fender stands out of the body over its wheel (a blister, not a wider car)', () => {
  for (const id of CARS) {
    const { sh, lower, half } = loftRings(VEHICLE_SPECS[id], 0);
    assert.ok(sh.wheels.length === 2, id + ' wheels in the body');
    for (const wx of sh.wheels) {
      const flare = sh.flareAt(wx);
      assert.ok(flare > 0.035, `${id} fender swell ${flare.toFixed(3)} m`);
      // The deck (hood, shoulder) keeps most of the plain width there.
      const deck = sh.deckW(wx), side = sh.planW(wx);
      assert.ok(side - deck >= 0.05 * side + 0.6 * flare - 1e-9, `${id} deck ${deck.toFixed(3)} against side ${side.toFixed(3)}`);
      // In the lofted ring at the wheel: the widest point of the side is
      // well outside the shoulder point above it.
      let gi = 0;
      for (let i = 0; i < lower.length; i++) if (Math.abs(lower[i][0][0] - wx) < Math.abs(lower[gi][0][0] - wx)) gi = i;
      const ring = lower[gi].slice(0, half);
      const widest = Math.max(...ring.map((p) => p[2]));
      let sp = ring[0];
      for (const p of ring) if (Math.abs(p[1] - sh.yc(wx)) < Math.abs(sp[1] - sh.yc(wx))) sp = p;
      assert.ok(widest - sp[2] > 0.07, `${id} blister ${(widest - sp[2]).toFixed(3)} m at ${wx.toFixed(2)}`);
    }
    // Between the wheels the side is plain: no swell at the car's middle.
    assert.ok(sh.flareAt((sh.wheels[0] + sh.wheels[1]) / 2) === 0, id + ' no swell between the wheels');
  }
});

test('bodies: the hood crowns: its center stands well over the fender tops, and the fenders never peak sharply', () => {
  for (const id of CARS) {
    const S = styleFor(VEHICLE_SPECS[id]);
    const { sh, gs } = loftRings(VEHICLE_SPECS[id], 0);
    const hx = (gs.xA + sh.x1) / 2;
    // The low mid-engine nose and the open car keep their flat decks.
    if (!S.open && id !== 'sports') assert.ok(sh.top(hx) - sh.yc(hx) > 0.06, `${id} hood crown ${(sh.top(hx) - sh.yc(hx)).toFixed(3)} m`);
    // The shoulder line has no step: under 12 cm of rise or fall in any 10 cm.
    for (let x = sh.x0 + 0.5; x < sh.x1 - 0.5; x += 0.02) {
      const d = Math.abs(sh.yc(x + 0.1) - sh.yc(x));
      assert.ok(d < 0.12, `${id} shoulder steps ${d.toFixed(3)} m at ${x.toFixed(2)}`);
    }
  }
});

test('bodies: the near level has the sections for its curves and stays in budget', () => {
  for (const id of FLEET_MODELS) {
    const spec = VEHICLE_SPECS[id];
    const { sh, lower } = loftRings(spec, 0);
    assert.ok(lower.length >= (heavy(id) ? 34 : 50), `${id} near sections ${lower.length}`);
    // Each arch: six segments or more between its feet.
    for (const wx of sh.wheels) {
      const n = lower.filter((r) => Math.abs(r[0][0] - wx) < sh.R - 0.01).length;
      assert.ok(n >= 5, `${id} arch sections ${n}`);
    }
    const s = vehicleStats(spec);
    if (!heavy(id)) assert.ok(s.near <= 6600, `${id} L0 ${s.near}`);
  }
});

// Share of paint vertices that meet at one point with normals more than
// about 25 degrees apart (a hard fold in the shading).
function hardShare(g) {
  const P = g.attributes.position, N = g.attributes.normal, K = g.attributes.aCls;
  const at = new Map();
  let pairs = 0, hard = 0;
  for (let i = 0; i < P.count; i++) {
    if (K.getX(i) !== CLS.PAINT) continue;
    const key = Math.round(P.getX(i) * 2000) + ':' + Math.round(P.getY(i) * 2000) + ':' + Math.round(P.getZ(i) * 2000);
    const o = at.get(key);
    if (!o) { at.set(key, [i]); continue; }
    for (const j of o) {
      pairs++;
      if (N.getX(i) * N.getX(j) + N.getY(i) * N.getY(j) + N.getZ(i) * N.getZ(j) < 0.9) hard++;
    }
    o.push(i);
  }
  return pairs ? hard / pairs : 0;
}

// Triangles of the cars' one-draw level in 0.17.0, before the remodel.
const L1_BEFORE = {
  // Specialty models inherit the corresponding chassis budget.
  vesper: 1304, outlaw: 1336, solstice: 1364,
  compact: 1300, midsize: 1344, sedan: 1288, police: 1300, taxi: 1372, crossover: 1340, suv: 1320, crewcab: 1324, muscle: 1336,
  sports: 1304, convertible: 1364, minivan: 1300, van: 1352, pickup: 1336,
};

test('bodies: the one-draw level shades smooth (few hard folds in the paint) and is no heavier than before', () => {
  for (const id of FLEET_MODELS) {
    const spec = VEHICLE_SPECS[id];
    const g = buildCarL1(spec);
    const share = hardShare(g);
    assert.ok(share < 0.1, `${id} L1 hard folds ${(share * 100).toFixed(1)} percent`);
    // Low draws this level for every car but the player's: it must not grow
    // past what it was before the remodel (0.17.0). Trucks and buses keep
    // the fleet test's own budget (the school bus is 16 triangles heavier).
    if (!heavy(id)) assert.ok(g.index.count / 3 <= L1_BEFORE[LAB_FLEET[id]?.base || id], `${id} L1 ${g.index.count / 3} (was ${L1_BEFORE[id]})`);
  }
});

test('bodies: the one-draw level has round arches standing on the sill, panels not twisted beside them', () => {
  for (const id of FLEET_MODELS) {
    const spec = VEHICLE_SPECS[id];
    const { sh, lower, half } = loftRings(spec, 1);
    for (const wx of sh.wheels) {
      const st = lower.filter((r) => Math.abs(r[0][0] - wx) < sh.R + 0.01);
      assert.ok(st.length >= 7, `${id} arch sections ${st.length}`);
      // Feet: the first and last of them stand on the sill.
      for (const ring of [st[0], st[st.length - 1]]) {
        const x = ring[0][0];
        assert.ok(Math.abs(Math.abs(x - wx) - sh.R) < 0.01, `${id} foot at ${x.toFixed(3)}`);
      }
      // Over the arch: the points above it keep their height from the foot
      // section to the top of the arch (within 5 cm; they were spread
      // between the arch and the shoulder).
      let top = st[0];
      for (const r of st) if (Math.abs(r[0][0] - wx) < Math.abs(top[0][0] - wx)) top = r;
      const xt = top[0][0], foot = st[0];
      for (let r = 0; r < half; r++) {
        if (top[r][1] <= sh.bottom(xt) + 1e-6) continue;
        assert.ok(Math.abs(top[r][1] - foot[r][1]) < 0.05 + Math.abs(sh.yc(xt) - sh.yc(foot[0][0])), `${id} ring point ${r} moves ${(top[r][1] - foot[r][1]).toFixed(3)} m`);
      }
      // The arch is open: nothing of the ring under its edge at the top.
      for (let r = 0; r < half; r++) assert.ok(top[r][1] >= sh.wr + sh.R - 0.02, `${id} ring point ${r} inside the arch`);
    }
  }
});

function classPts(g, cls) {
  const P = g.attributes.position, K = g.attributes.aCls, C = g.attributes.color, out = [];
  for (let i = 0; i < P.count; i++) if (K.getX(i) === cls) out.push([P.getX(i), P.getY(i), P.getZ(i), C.getX(i) + C.getY(i) + C.getZ(i)]);
  return out;
}

test('bodies: one-draw wheels read as wheels: spokes over dark gaps, a tread on the road', () => {
  for (const id of FLEET_MODELS) {
    const spec = VEHICLE_SPECS[id];
    const { wr, ax, az } = wheelLayout(spec);
    const g = buildCarL1(spec);
    const alloy = classPts(g, CLS.ALLOY), rub = classPts(g, CLS.RUBBER);
    for (const [wx, wz] of [[ax, az], [ax, -az], [-ax, az], [-ax, -az]]) {
      const rim = alloy.filter((p) => Math.hypot(p[0] - wx, p[1] - wr) < wr * 0.75 && Math.sign(p[2]) === Math.sign(wz) && Math.abs(p[2] - wz) < 0.3);
      assert.ok(rim.length >= 30, `${id} rim at ${wx}, ${wz}`);
      const lum = rim.map((p) => p[3]);
      const hi = Math.max(...lum), lo = Math.min(...lum);
      assert.ok(hi > lo * 2.5, `${id} spokes ${hi.toFixed(3)} over gaps ${lo.toFixed(3)}`);
      assert.ok(rub.some((p) => Math.abs(p[0] - wx) < wr * 0.3 && p[1] < 0.03 && Math.sign(p[2]) === Math.sign(wz)), `${id} tread on the road at ${wx}, ${wz}`);
    }
  }
});

test('bodies: pickups and the box truck carry a bright bumper bar at both levels', () => {
  for (const id of ['crewcab', 'pickup', 'truck']) {
    const spec = VEHICLE_SPECS[id];
    const { sh } = loftRings(spec, 0);
    for (const g of [buildCar(spec, true).body, buildCarL1(spec)]) {
      const chrome = classPts(g, CLS.CHROME);
      const low = (p, x) => p[1] < sh.bottom(x) + 0.32 * (sh.yc(x) - sh.bottom(x)) + 0.02;
      assert.ok(chrome.filter((p) => p[0] > sh.x1 - 0.35 && low(p, sh.x1 - 0.1)).length >= 8, id + ' front bumper bar');
      if (id !== 'truck') assert.ok(chrome.filter((p) => p[0] < sh.x0 + 0.35 && low(p, sh.x0 + 0.1)).length >= 8, id + ' rear bumper bar');
    }
  }
});

test('bodies: the gallery script covers the eight classes and the police, taxi and service variants', () => {
  for (const id of ['midsize', 'sports', 'muscle', 'sedan', 'suv', 'crewcab', 'van', 'truck', 'police', 'taxi']) assert.ok(CLASSES.includes(id), id);
  assert.ok(CLASSES.some((id) => VEHICLE_SPECS[id] && VEHICLE_SPECS[id].service), 'a service vehicle');
  for (const id of CLASSES) assert.ok(VEHICLE_SPECS[id], id + ' is a spec');
});
