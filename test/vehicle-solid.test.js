// Owner playtest 0.58 (vehicle rendering): see-through roofs and lamps
// left floating ahead of a dented nose (render/authored.js opaqueRoof,
// crumpleLamps; render/vehiclemesh.js applyDamage).
import test from 'node:test';
import assert from 'node:assert/strict';
import { VEHICLE_SPECS, createVehicle } from '../src/entities/vehicle.js';
import { loadAuthored, authoredParts, hasAuthored, ROOF_SNAP_M } from '../src/render/authored.js';
import { createVehicleMesh, updateVehicleMesh, setHeroDetail } from '../src/render/vehiclemesh.js';
import { STARTER_SPEC } from '../src/core/wallet.js';

const CARS = Object.keys(VEHICLE_SPECS).filter((id) => hasAuthored(id) && VEHICLE_SPECS[id].kind !== 'boat' && VEHICLE_SPECS[id].kind !== 'heli' && VEHICLE_SPECS[id].kind !== 'plane');

// Area (m2) of glass facing up (normal y over 0.85) within 0.15 m of the
// body's top: the Play Lab vehicle probe's measure (qa-driver vehicleAudit).
const ROOF_NY = 0.85, ROOF_BAND_M = 0.15;
function roofGlass(model) {
  const bp = model.body.attributes.position, gp = model.glass.attributes.position, I = model.glass.index.array;
  let top = -Infinity, area = 0;
  for (let i = 0; i < bp.count; i++) top = Math.max(top, bp.getY(i));
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const ux = gp.getX(b) - gp.getX(a), uy = gp.getY(b) - gp.getY(a), uz = gp.getZ(b) - gp.getZ(a);
    const vx = gp.getX(c) - gp.getX(a), vy = gp.getY(c) - gp.getY(a), vz = gp.getZ(c) - gp.getZ(a);
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
    if (l > 0 && ny / l > ROOF_NY && Math.min(gp.getY(a), gp.getY(b), gp.getY(c)) > top - ROOF_BAND_M) area += l / 2;
  }
  return area;
}

test('every packed car has a solid roof: no up-facing glass at roof height', async () => {
  await loadAuthored();
  assert.ok(CARS.includes(STARTER_SPEC), 'the starter car is a packed model');
  for (const id of CARS) {
    const m = authoredParts(id);
    if (!m) continue;
    assert.ok(roofGlass(m) < 0.05, `${id}: ${roofGlass(m).toFixed(2)} m2 of roof glass`);
    // The panel became painted roof in the body, the windshield stayed glass.
    assert.ok(m.glass.index.count > 0, `${id} keeps its windows`);
    const k = m.body.attributes.aCls;
    for (let i = 0; i < k.count; i++) assert.ok(Number.isFinite(k.getX(i)));
  }
});

// Owner screenshot 0.58.61: the yellow sports car's paint roof ended in a
// row of teeth over its dark back glass (the cut went by whole triangles).
// A step of up to ROOF_SNAP_M (3 cm) at the cut is allowed.
test('the solid roof ends in straight lines: no up-facing glass crosses the cut', async () => {
  await loadAuthored();
  const UP = 0.5, EPS = ROOF_SNAP_M + 1e-4;
  for (const id of CARS) {
    const m = authoredParts(id);
    if (!m || !m.roofCut) continue;
    const [x0, x1] = m.roofCut;
    const gp = m.glass.attributes.position, I = m.glass.index.array;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2];
      const ux = gp.getX(b) - gp.getX(a), uy = gp.getY(b) - gp.getY(a), uz = gp.getZ(b) - gp.getZ(a);
      const vx = gp.getX(c) - gp.getX(a), vy = gp.getY(c) - gp.getY(a), vz = gp.getZ(c) - gp.getZ(a);
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
      if (!(l > 1e-9 && ny / l > UP)) continue;
      const lo = Math.min(gp.getX(a), gp.getX(b), gp.getX(c)), hi = Math.max(gp.getX(a), gp.getX(b), gp.getX(c));
      assert.ok(hi <= x0 + EPS || lo >= x1 - EPS, `${id}: up-facing glass from x ${lo.toFixed(3)} to ${hi.toFixed(3)} reaches into the roof cut ${x0.toFixed(3)} to ${x1.toFixed(3)}`);
    }
  }
});

// The Baywood Grand (the starter when its glass roof was reported). The Keyrunner's roof is a dark
// body panel, checked with every car by the roof cut test above.
test('the Baywood Grand: its roof is paint, the windshield and side glass are not', async () => {
  await loadAuthored('baywood-grand');
  const m = authoredParts('baywood-grand');
  const bp = m.body.attributes.position, k = m.body.attributes.aCls;
  let top = -Infinity, topPaint = 0, topAll = 0;
  for (let i = 0; i < bp.count; i++) top = Math.max(top, bp.getY(i));
  for (let i = 0; i < bp.count; i++) if (bp.getY(i) > top - 0.02) { topAll++; if (k.getX(i) < 0.5) topPaint++; }
  assert.ok(topPaint / topAll > 0.9, `roof skin painted (${topPaint}/${topAll})`);
  const gp = m.glass.attributes.position;
  let gTop = -Infinity;
  for (let i = 0; i < gp.count; i++) gTop = Math.max(gTop, gp.getY(i));
  assert.ok(gTop > top - 0.2, 'the glass still reaches up to the roof line');
});

test('a dented nose takes its lamps with it (packed models, hero and traffic level)', async () => {
  await loadAuthored(STARTER_SPEC);
  setHeroDetail(true);
  const spec = VEHICLE_SPECS[STARTER_SPEC];
  const v = createVehicle(STARTER_SPEC, 0, 0, 0);
  v.driver = 'player';
  const mesh = createVehicleMesh(spec);
  updateVehicleMesh(mesh, v);
  const ud = mesh.userData;
  assert.ok(ud.heroOn, 'the player car draws the packed model');
  const lamps = ud.lampLevels[0].geometry;
  assert.equal(lamps, authoredParts(STARTER_SPEC).lamps);
  const [f, r] = lamps.morphAttributes.position;
  const p = lamps.attributes.position, h = spec.length / 2;
  let front = 0, rear = 0;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    // Exactly the body's crumple at that x (vehiclemats.js VERT_BODY), so lamps that wrap round the corners stay on the skin.
    const ss = (e0, e1, t) => { const u = Math.min(1, Math.max(0, (t - e0) / (e1 - e0))); return u * u * (3 - 2 * u); };
    if (x > h - 0.3) { front++; assert.ok(f.getX(i) < -0.8 && Math.abs(f.getX(i) + ss(h - 1.2, h, x)) < 1e-5, `head lamp vertex at ${x.toFixed(2)} moves back with the nose`); }
    if (x < -h + 0.3) { rear++; assert.ok(r.getX(i) > 0.8 && Math.abs(r.getX(i) - ss(-h + 1.2, -h, x)) < 1e-5, 'tail lamp vertex moves forward with the tail'); }
    if (Math.abs(x) < h - 1.2) assert.equal(f.getX(i) + r.getX(i), 0, 'the middle does not move');
  }
  assert.ok(front > 0 && rear > 0);
  // applyDamage drives them with the body's crush weights.
  ud.crushF = 0.3; ud.crushR = 0.2; ud.hitDirty = true;
  v.health = spec.health * 0.5;
  updateVehicleMesh(mesh, v);
  assert.deepEqual(Array.from(ud.lampLevels[0].morphTargetInfluences), [0.3, 0.2]);
  setHeroDetail(false);
});

// Tinted glass over a closed shell (authored.js tintGlassOverShell; Glitch Lab 2026-12-27: the
// Keyrunner's back window showed the sunlit paint under it as a flat pale panel).
test('glass over a closed painted shell is opaque, whole panes only; open cabins keep see-through glass', async () => {
  const { UNDER_GLASS_ALPHA } = await import('../src/render/authored.js');
  const share = async (id) => {
    await loadAuthored(id);
    const m = authoredParts(id), uv = m.glass.attributes.uv, k = m.glass.attributes.aCls;
    let all = 0, opaque = 0, other = 0;
    for (let i = 0; i < uv.count; i++) {
      if (k.getX(i) > 8.5) continue;
      all++;
      if (uv.getX(i) === -UNDER_GLASS_ALPHA) opaque++;
      else if (uv.getX(i) < -0.95) other++;
    }
    assert.equal(other, 0, id + ': no pane between see-through and opaque');
    assert.equal(m.underGlass, opaque, id);
    return opaque / all;
  };
  // The Asset Lab shells: most of the glass lies over paint.
  for (const id of ['keyrunner', 'ember-428', 'voltline-gt']) assert.ok(await share(id) > 0.6, id);
  // Open cabins: nothing changes.
  for (const id of ['baywood-grand', 'sedan', 'sports', 'suv', 'pickup']) assert.equal(await share(id), 0, id);
});
