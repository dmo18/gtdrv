// B3 Ocean Drive street fronts (docs/DESIGN_SB.md B3): the pure plan and
// the geometry budget of world/sbfronts.js on the South Beach slice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { BRAND_RENAMES } from '../src/world/brandnames.js';
import { planFronts, emitFront, countSink, signText, usableName, glyph, STREET, TABLE_CURB_MIN, TRI_NEAR, TRI_FAR, STYLES } from '../src/world/sbfronts.js';

const city = regionCity('south-beach');
const fronts = planFronts(city);
const street = city.edges.filter((e) => e.name === STREET);
// Distance from a point to the nearest stretch of the street, and that stretch.
function toStreet(x, z) {
  let bd = Infinity, be = null;
  for (const e of street) {
    const a = city.nodes[e.a];
    const s = Math.max(0, Math.min(e.length, (x - a.x) * e.ux + (z - a.z) * e.uz));
    const d = Math.hypot(x - a.x - e.ux * s, z - a.z - e.uz * s);
    if (d < bd) { bd = d; be = e; }
  }
  return { d: bd, e: be };
}

test('at least 40 fronts on Ocean Drive, names unique, map names used', () => {
  assert.ok(fronts.length >= 40, `fronts ${fronts.length}`);
  const names = fronts.map((f) => f.name);
  assert.equal(new Set(names).size, names.length);
  for (const want of ['CORAL CROWN HOTEL', 'THE LARKSPUR', 'PARKSIDE HOTEL', 'THE CORDELIA', 'HOTEL SEABREAK', 'SUNRISE CAFE', 'FLAMINGO CLUB']) {
    const f = fronts.find((q) => q.name === want);
    assert.ok(f && f.real, want);
  }
  // A real business name from the map never reaches a sign.
  assert.ok(!names.includes('LESLIE HOTEL'));
  // A named front shows the map's name only when it is one of the game's
  // invented names; a real business name is swapped for an invented one.
  const invented = new Set(BRAND_RENAMES.map((r) => r[1]));
  for (const f of fronts) {
    if (!f.real) continue;
    const src = city.fpNames.get(f.fp).name;
    if (invented.has(src)) assert.equal(signText(src), f.name);
    else assert.notEqual(signText(src), f.name, src);
  }
});

test('every front lies in front of its footprint and faces the street', () => {
  for (const f of fronts) {
    assert.ok(Math.abs(Math.hypot(f.nx, f.nz) - 1) < 1e-9);
    const plane = f.ox * f.nx + f.oz * f.nz;
    for (const b of f.boxes) {
      for (const [x, z] of [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1]]) assert.ok(x * f.nx + z * f.nz <= plane + 1e-6, f.name);
      assert.ok(city.frontBoxes.has(b));
    }
    // Stepping out along n comes nearer the street.
    const mx = f.ox + f.tx * f.w / 2, mz = f.oz + f.tz * f.w / 2;
    assert.ok(toStreet(mx + f.nx * 2, mz + f.nz * 2).d < toStreet(mx, mz).d, f.name);
    assert.ok(STYLES.includes(f.recipe.style));
    assert.ok(f.w >= 6 && f.gap > 0);
    assert.ok(Number.isFinite(f.door.x) && Number.isFinite(f.door.z));
  }
});

test('cafe tables stand clear of the curb, the roadway and the buildings', () => {
  let n = 0;
  for (const f of fronts) {
    for (const t of f.tables) {
      n++;
      const s = toStreet(t.x, t.z);
      // 1.25 m: the umbrella's half width.
      assert.ok(s.d - s.e.width / 2 - 1.25 >= TABLE_CURB_MIN, `${f.name} table ${(s.d - s.e.width / 2).toFixed(2)} m from the curb`);
      assert.ok(!city.inBuilding(t.x, t.z), f.name);
    }
  }
  assert.ok(n >= 30, `tables ${n}`);
});

test('triangle budget per front: 900 near, 250 far, all numbers finite', () => {
  for (const detail of [0, 1, 2]) {
    for (const f of fronts) {
      const s = countSink();
      emitFront(f, s, detail);
      assert.ok(s.tris() <= TRI_NEAR, `${f.name} near ${s.tris()}`);
      assert.equal(s.bad(), 0, f.name);
      const far = countSink();
      emitFront(f, far, detail, { far: true, neon: false });
      assert.ok(far.tris() <= TRI_FAR, `${f.name} far ${far.tris()}`);
      assert.equal(far.neon.q + far.neon.t, 0);
    }
  }
  // Low is cheaper than Normal over the whole street.
  const total = (d) => fronts.reduce((a, f) => { const s = countSink(); emitFront(f, s, d); return a + s.tris(); }, 0);
  assert.ok(total(0) < total(1) * 0.85, `${total(0)} against ${total(1)}`);
});

test('the plan is the same every time (seeded)', () => {
  const pick = (list) => JSON.stringify(list.map((f) => [f.name, f.fp, f.ox, f.oz, f.w, f.recipe, f.tables]));
  assert.equal(pick(planFronts(regionCity('south-beach'))), pick(fronts));
});

test('sign text and names', () => {
  assert.equal(signText('The Gabriel Miami South Beach, Curio Collection by Hilton'), 'THE GABRIEL');
  assert.equal(signText('Esmé Miami Beach'), 'ESME');
  assert.equal(signText('Flamingo Club'), 'FLAMINGO CLUB');
  assert.ok(!usableName('Walgreens') && !usableName('Burger King') && !usableName('14th Street') && !usableName(''));
  assert.ok(usableName('Sunrise Cafe'));
  for (const f of fronts) {
    assert.ok(f.name.length >= 3 && f.name.length <= 22, f.name);
    for (const ch of f.name) assert.ok(ch === ' ' || glyph(ch).length > 0, `no glyph for "${ch}" in ${f.name}`);
  }
});

test('a city without the street has no fronts', () => {
  const c = { nodes: [], edges: [], buildings: [] };
  assert.deepEqual(planFronts(c), []);
  assert.deepEqual(planFronts(null), []);
});
