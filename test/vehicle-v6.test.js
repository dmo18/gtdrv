// Vehicle Lab V6 body engine: the reference candidate builds cleanly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from '../scripts/vehicle-lab-v6/designs/baywood-grand.mjs';
import { checks } from '../scripts/vehicle-lab-v6/build.mjs';

const parts = build();
const bounds = (p) => {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.position.length; i++) { const a = i % 3; mn[a] = Math.min(mn[a], p.position[i]); mx[a] = Math.max(mx[a], p.position[i]); }
  return { mn, mx };
};

import { readdirSync } from 'node:fs';
const designs = readdirSync(new URL('../scripts/vehicle-lab-v6/designs/', import.meta.url)).filter((f) => f.endsWith('.mjs'));
test('V6 designs: every car builds clean (winding, NaN, budget, no glass in the roof band)', async () => {
  for (const f of designs) {
    const p = (await import('../scripts/vehicle-lab-v6/designs/' + f)).build();
    const c = checks(p);
    for (const [name, r] of Object.entries(c)) assert.equal(r.flipped + r.nan, 0, f + ' ' + name);
    assert.ok(Object.values(c).reduce((a, r) => a + r.tris, 0) < 20000, f + ' budget');
    const top = bounds(p.body).mx[1], P = p.glass.position;
    for (let t = 0; t < P.length; t += 9) {
      const low = Math.min(P[t + 1], P[t + 4], P[t + 7]), mz = (P[t + 2] + P[t + 5] + P[t + 8]) / 3;
      assert.ok(!(low > top - 0.15 && Math.abs(mz) < 0.25), f + ' glass in the roof band');
    }
  }
});

test('V6 Baywood Grand: normals follow the winding, nothing NaN, within budget', () => {
  const c = checks(parts);
  for (const [name, r] of Object.entries(c)) {
    assert.equal(r.nan, 0, name + ' NaN');
    assert.equal(r.flipped, 0, name + ' flipped normals');
  }
  const tris = Object.values(c).reduce((a, r) => a + r.tris, 0);
  assert.ok(tris < 20000, 'triangles ' + tris);
  for (const p of Object.values(parts)) assert.equal(p.cls.length * 3, p.position.length);
});

test('V6 Baywood Grand: fits the game spec (5.1 x 1.85, height under 1.47)', () => {
  const { mn, mx } = bounds(parts.body);
  assert.ok(Math.abs(mx[0] - mn[0] - 5.1) < 0.1, 'length ' + (mx[0] - mn[0]));
  assert.ok(mx[2] - mn[2] < 2.07 && mx[2] - mn[2] > 1.8, 'width with mirrors ' + (mx[2] - mn[2]));
  assert.ok(mx[1] <= 1.47 && mn[1] > 0.15, 'height ' + mn[1] + '..' + mx[1]);
  assert.ok(Math.abs(mx[2] + mn[2]) < 1e-6, 'symmetric');
});

test('V6 Baywood Grand: no glass triangle lies wholly in the roof band (authored.js opaqueRoof)', () => {
  const top = bounds(parts.body).mx[1];
  const P = parts.glass.position;
  for (let t = 0; t < P.length; t += 9) {
    const low = Math.min(P[t + 1], P[t + 4], P[t + 7]);
    const mz = (P[t + 2] + P[t + 5] + P[t + 8]) / 3;
    assert.ok(!(low > top - 0.15 && Math.abs(mz) < 0.25), 'glass triangle in the roof band at ' + low);
  }
});

test('V6 Baywood Grand: lamps sit on the body ends (head at the front, tail at the back)', () => {
  const P = parts.lamps.position;
  let head = 0, tail = 0;
  for (let i = 0; i < P.length; i += 3) { if (P[i] > 1.8) head++; else if (P[i] < -1.8) tail++; else assert.fail('lamp vertex at x ' + P[i]); }
  assert.ok(head > 0 && tail > 0);
});

test('V6 gates: the approved Baywood Grand passes, borrowed construction is rejected', async () => {
  const { gateDesign } = await import('../scripts/vehicle-lab-v6/gates.mjs');
  const ok = await gateDesign('baywood-grand');
  assert.deepEqual(ok.fails, []);
  const box = await gateDesign('homestead'); // a minivan still on the SUV base (stockman now has its own truck builder)
  assert.ok(box.fails.some((f) => f.startsWith('construction:')), box.fails.join('; '));
});

test('V6 parts: primitives and wheels wind outward', async () => {
  const { newPart, bevelBox, tube, disc, makeWheel } = await import('../scripts/vehicle-lab-v6/parts.mjs');
  const p = newPart();
  bevelBox(p, [0, 0.5, 0], [0.4, 0.3, 0.5], 0.04, 2);
  tube(p, [0, 0, 0], [1, 0, 0], 0.05, 8, 3, undefined, false, true);
  disc(p, [0, 1, 0], [0, 1, 0], 0.2, 12, 5);
  const parts = { body: p };
  for (const kind of ['alloy', 'steel', 'commercial']) parts[kind] = makeWheel({ r: 0.4, width: 0.25, kind });
  for (const [name, r] of Object.entries(checks(parts))) {
    assert.equal(r.flipped, 0, name);
    assert.equal(r.nan, 0, name);
  }
});

test('V6 car options: hood bulge, rear, side vent and skirt build clean and raise the hood', async () => {
  const { makeCar, design, BAYWOOD } = await import('../scripts/vehicle-lab-v6/car.mjs');
  const P = design({ hoodBulge: { h: 0.04, w: 0.3, len: 1.1 }, rear_: { lampH: 0.11, wrap: 0.18, trunkLine: true, bumper: true, diffuser: true }, sideVent: {}, skirt: true });
  const r = makeCar(P).parts;
  for (const [name, c] of Object.entries(checks(r))) { assert.equal(c.flipped, 0, name); assert.equal(c.nan, 0, name); }
  const top = (pos) => { let m = -Infinity; for (let i = 0; i < pos.length; i += 3) if (pos[i] > 1.2 && pos[i] < 1.8 && Math.abs(pos[i + 2]) < 0.05) m = Math.max(m, pos[i + 1]); return m; };
  assert.ok(top(r.body.position) - top(makeCar(BAYWOOD).parts.body.position) > 0.03);
});

test('V6 gates: floating parts are found by distance to triangles, not vertices', async () => {
  const { makeCar, BAYWOOD } = await import('../scripts/vehicle-lab-v6/car.mjs');
  const { floating } = await import('../scripts/vehicle-lab-v6/gates.mjs');
  const { bevelBox } = await import('../scripts/vehicle-lab-v6/parts.mjs');
  const p = makeCar(BAYWOOD).parts;
  assert.equal(floating(p.body, p.lamps).length, 0);
  // A badge lying on one big sparse quad is attached; a box above it is not.
  const panel = { position: [-1, 0, -1, -1, 0, 1, 1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0, -1], normal: [], color: [], cls: [0, 0, 0, 0, 0, 0] };
  bevelBox(panel, [0.1, 0.012, 0.2], [0.05, 0.01, 0.05], 0.004, 3);
  assert.equal(floating(panel, { position: [], cls: [] }).length, 0);
  bevelBox(panel, [0, 0.3, 0], [0.05, 0.05, 0.05], 0.01, 0);
  assert.equal(floating(panel, { position: [], cls: [] }).length, 1);
});

test('V6 car side sculpting: tuck, bulge, undercut and character line build clean and shape the door', async () => {
  const { makeCar, design, BAYWOOD } = await import('../scripts/vehicle-lab-v6/car.mjs');
  const side = { tuck: 0.04, bulge: 0.012, under: { h: 0.05, depth: 0.01 }, line: { y: 0.52, depth: 0.006, rise: 0.08 } };
  const r = makeCar(design({ side })).parts;
  for (const [name, c] of Object.entries(checks(r))) { assert.equal(c.flipped, 0, name); assert.equal(c.nan, 0, name); }
  const zAt = (pos, y0, y1) => { let m = 0; for (let i = 0; i < pos.length; i += 3) if (Math.abs(pos[i]) < 0.05 && pos[i + 1] > y0 && pos[i + 1] < y1) m = Math.max(m, pos[i + 2]); return m; };
  const base = makeCar(BAYWOOD).parts.body.position;
  assert.ok(zAt(base, 0.3, 0.4) - zAt(r.body.position, 0.3, 0.4) > 0.015, 'rocker tucked in');
});
