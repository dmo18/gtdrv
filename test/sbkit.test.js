// South Beach street kit (docs/DESIGN_SB.md section 8, world/sbkit.js):
// street lights, street name signs, sidewalk furniture, palms and neon by
// district, held to the kit table on the South Beach slice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { SB_DISTRICTS, SB_DISTRICT_IDS } from '../src/world/sbstyle.js';
import { SB_KIT, SB_KIT_IDS, LAMP_STYLES, SIGN_STYLES, KIT_FURNITURE, PALM_SLOT, PALM_LAMP_STEP, DOOR_CLEAR, sbKits, palmBoulevard, shopNeon, emitShopNeon } from '../src/world/sbkit.js';
import { planFronts, emitFront, countSink, Z_SOUTH, Z_NORTH } from '../src/world/sbfronts.js';
import { groundOf } from '../src/world/ground.js';
import { PROP_SOLIDS, propShapes, miamiPalmSpots } from '../src/world/propsolid.js';
import { footClear } from '../src/world/streetscape.js';

const city = regionCity('south-beach');
const kitAt = sbKits(city);
const lamps = city.props.filter((p) => p.type === 'lamp');
const kitFurn = city.furniture.filter((f) => f.kit && f.type !== 'streetsign');
const DASH = new RegExp('[' + String.fromCharCode(0x2013, 0x2014) + ']');
// Along and across edge e of a point (across > 0: right of a -> b).
const rel = (e, x, z) => {
  const a = city.nodes[e.a];
  return [(x - a.x) * e.ux + (z - a.z) * e.uz, -(x - a.x) * e.uz + (z - a.z) * e.ux - (e.off || 0)];
};
const kitOfEdgeIn = (c, at, e) => {
  const a = c.nodes[e.a], b = c.nodes[e.b];
  return at((a.x + b.x) / 2, (a.z + b.z) / 2);
};
const kitOfEdge = (e) => kitOfEdgeIn(city, kitAt, e);

test('the kit table: a row for every district, three families, known lamp, sign and furniture kinds', () => {
  for (const id of SB_DISTRICT_IDS) assert.ok(SB_KIT[id], `${id} has a kit`);
  const fam = new Set();
  for (const id of SB_KIT_IDS) {
    const K = SB_KIT[id];
    fam.add(K.family);
    assert.ok(LAMP_STYLES[K.lamp], `${id} lamp ${K.lamp}`);
    assert.ok(SIGN_STYLES[K.sign], `${id} sign ${K.sign}`);
    assert.ok(K.step >= 18 && K.step <= 40, `${id} step ${K.step}`);
    for (const f of K.furniture) assert.ok(KIT_FURNITURE[f] > 0 && PROP_SOLIDS[f], `${id} furniture ${f}`);
    assert.ok(K.tree === '' || K.tree === 'palmtree' || K.tree === 'streettree', id);
    // The kit's own trees are the district table's tree kind.
    const D = SB_DISTRICTS[id.replace(/North$/, '')];
    if (K.tree) assert.equal(K.tree, D.tree === 'palm' ? 'palmtree' : 'streettree', `${id} tree kind`);
    if (K.furniture.length || K.tree) assert.ok(K.main.length, `${id}: furniture needs main streets`);
    assert.ok(!DASH.test(JSON.stringify(K)), id);
  }
  assert.ok(!DASH.test(JSON.stringify(LAMP_STYLES) + JSON.stringify(SIGN_STYLES)));
  assert.deepEqual([...fam].sort(), ['commercial', 'deco', 'midbeach']);
  // The owner's three families: Art Deco Ocean Drive and Collins south of
  // 15th, the Lincoln Road and Washington Avenue shops, Mid-Beach north.
  for (const id of ['oceandrive', 'collins', 'lummus']) assert.equal(SB_KIT[id].family, 'deco', id);
  for (const id of ['lincoln', 'washington']) assert.equal(SB_KIT[id].family, 'commercial', id);
  for (const id of ['collinsNorth', 'oceanfrontNorth', 'arthurgodfrey', 'midbeachhomes']) assert.equal(SB_KIT[id].family, 'midbeach', id);
  assert.equal(SB_KIT.oceandrive.lamp, 'deco');
  assert.equal(SB_KIT.lincoln.lamp, 'mall');
  // A family shares its sign style.
  for (const id of SB_KIT_IDS) assert.equal(SB_KIT[id].sign, { deco: 'deco', commercial: 'commercial', midbeach: 'standard' }[SB_KIT[id].family], id);
  // Light props a car knocks over keep giving way (break speed 0); lamps
  // keep theirs; palms, planters and bollards stay solid.
  for (const t of ['bench', 'bin', 'bikes', 'streetsign']) assert.equal(PROP_SOLIDS[t].breakSpeed, 0, t);
  assert.equal(PROP_SOLIDS.lamp.breakSpeed, 8);
  for (const t of ['palm', 'palmtree', 'streettree', 'planter', 'bollard']) assert.equal(PROP_SOLIDS[t].mode, 'solid', t);
});

test('street lights: every lamp in the districts is its kit\'s, one style along a block, on the block\'s own side', () => {
  const byEdge = new Map();
  let n = 0;
  for (const p of lamps) {
    const id = kitAt(p.x, p.z);
    if (!id) continue;
    n++;
    assert.ok(p.style && p.kit, `a lamp without a kit at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
    const e = city.edges[p.e];
    assert.equal(p.kit, kitOfEdge(e), 'the kit of its block');
    assert.equal(p.style, SB_KIT[p.kit].lamp, `${p.kit} lamp`);
    assert.equal(p.h, LAMP_STYLES[p.style].h);
    assert.equal(p.arm, LAMP_STYLES[p.style].arm);
    const s = byEdge.get(p.e);
    if (s) assert.equal(p.style, s, `edge ${p.e}: one style`);
    else byEdge.set(p.e, p.style);
    const [d, o] = rel(e, p.x, p.z);
    assert.ok(d > -1 && d < e.length + 1 && Math.abs(o) < e.width / 2 + 12, `lamp beside its edge ${p.e}`);
  }
  assert.ok(n > 1500, `${n} lamps`);
  const by = {};
  for (const p of lamps) if (p.kit) by[p.style] = (by[p.style] || 0) + 1;
  console.log('# kit lamps by style: ' + JSON.stringify(by));
  for (const st of Object.keys(LAMP_STYLES)) assert.ok(by[st] >= 40, `${st}: ${by[st] || 0}`);
});

test('Ocean Drive (5th to 15th Street): every block side lit at a regular spacing, the lamps on palm places', () => {
  let sides = 0;
  const gaps = [];
  for (const e of city.edges) {
    if (e.name !== 'Ocean Drive') continue;
    const a = city.nodes[e.a], b = city.nodes[e.b];
    if (Math.min(a.z, b.z) < Z_NORTH || Math.max(a.z, b.z) > Z_SOUTH || e.length < 60) continue;
    assert.ok(palmBoulevard(city, e), 'Ocean Drive is a palm boulevard');
    for (const side of [-1, 1]) {
      const ds = lamps.filter((p) => p.e === e.id && Math.sign(rel(e, p.x, p.z)[1]) === side).map((p) => rel(e, p.x, p.z)[0]).sort((p, q) => p - q);
      sides++;
      // Usable length between the palm places at the ends: lamps every
      // second place, so at least (places - 1) / 2 of them.
      const places = Math.floor((e.length - (a.hx || 0) - (b.hx || 0) - 16) / PALM_SLOT) + 1;
      assert.ok(ds.length >= Math.floor((places - 1) / 2), `edge ${e.id} side ${side}: ${ds.length} lamps for ${places} palm places`);
      for (let i = 1; i < ds.length; i++) {
        const g = ds[i] - ds[i - 1];
        gaps.push(g);
        assert.ok(g >= PALM_LAMP_STEP - 8 && g <= PALM_LAMP_STEP + 8, `edge ${e.id} side ${side}: lamps ${g.toFixed(1)} m apart`);
      }
      // No end of the block left dark for more than one and a half spacings.
      if (ds.length) assert.ok(ds[0] < PALM_LAMP_STEP * 1.5 + (a.hx || 0) && e.length - ds[ds.length - 1] < PALM_LAMP_STEP * 1.5 + (b.hx || 0), `edge ${e.id} side ${side}: ends`);
    }
  }
  assert.ok(sides >= 12, `${sides} block sides`);
  gaps.sort((p, q) => p - q);
  console.log(`# Ocean Drive lamp spacing: ${gaps.length} gaps, ${gaps[0].toFixed(1)} to ${gaps[gaps.length - 1].toFixed(1)} m, median ${gaps[gaps.length >> 1].toFixed(1)}`);
});

test('palms: on a palm boulevard palm and lamp alternate, a palm never beside a lamp; kit trees a half spacing from the lamps', () => {
  const palms = miamiPalmSpots(city);
  const near = (x, z, r) => {
    for (const p of lamps) if (Math.abs(p.x - x) < r && Math.abs(p.z - z) < r && Math.hypot(p.x - x, p.z - z) < r) return true;
    return false;
  };
  // The boulevard palms (not the seawall ones): beside a palm boulevard's curb.
  const blvd = city.edges.filter((e) => kitOfEdge(e) && palmBoulevard(city, e));
  const onBoulevard = (x, z) => blvd.some((e) => {
    const [d, o] = rel(e, x, z);
    return d >= 0 && d <= e.length && Math.abs(o) < e.width / 2 + 4;
  });
  let onBlvd = 0;
  for (let i = 0; i < palms.length; i += 3) {
    const x = palms[i], z = palms[i + 1];
    // (The seawall row, within 15 m of the water, is a palm rule of its own.)
    if (!kitAt(x, z) || !onBoulevard(x, z) || city.mainShore(x, z) < 15) continue;
    assert.ok(!near(x, z, 4), `palm at ${x.toFixed(1)}, ${z.toFixed(1)} beside a lamp`);
    onBlvd++;
  }
  assert.ok(onBlvd > 400, `${onBlvd} boulevard palms`);
  // Ocean Drive side by side: palm, lamp, palm, lamp about 13 m apart.
  let checked = 0;
  for (const e of city.edges) {
    if (e.name !== 'Ocean Drive' || e.length < 100) continue;
    const a = city.nodes[e.a];
    if (a.z < Z_NORTH || a.z > Z_SOUTH) continue;
    for (const side of [-1, 1]) {
      const row = [];
      for (let i = 0; i < palms.length; i += 3) {
        const [d, o] = rel(e, palms[i], palms[i + 1]);
        if (d >= 0 && d <= e.length && Math.sign(o) === side && Math.abs(o) < e.width / 2 + 4) row.push([d, 'P']);
      }
      for (const p of lamps) if (p.e === e.id && Math.sign(rel(e, p.x, p.z)[1]) === side) row.push([rel(e, p.x, p.z)[0], 'L']);
      row.sort((p, q) => p[0] - q[0]);
      for (let i = 1; i < row.length; i++) {
        const g = row[i][0] - row[i - 1][0];
        // (A door's path or a crossing may take a palm place: a gap of two places.)
        assert.ok(g >= PALM_SLOT - 6 && g <= 2 * PALM_SLOT + 6, `edge ${e.id} side ${side}: ${row[i - 1][1]} to ${row[i][1]} ${g.toFixed(1)} m`);
        if (row[i][1] === 'L') assert.notEqual(row[i - 1][1], 'L', `edge ${e.id} side ${side}: two lamps with no palm between`);
        checked++;
      }
    }
  }
  assert.ok(checked > 40, `${checked} gaps checked`);
  // Kit trees: of the kit's tree kind, half way between two lamp places.
  let trees = 0;
  for (const f of kitFurn) {
    if (f.type !== 'palmtree' && f.type !== 'streettree') continue;
    trees++;
    assert.equal(f.type, SB_KIT[f.kit].tree, `${f.kit} tree`);
    // Between two lamps of its own block side (4 m clear of each, after
    // the settle's slides), and no lamp of any street within 2 m.
    const e = city.edges[f.e], [d, o] = rel(e, f.x, f.z);
    for (const p of lamps) {
      if (p.e !== f.e) continue;
      const [dl, ol] = rel(e, p.x, p.z);
      if (Math.sign(ol) === Math.sign(o)) assert.ok(Math.abs(dl - d) >= 4, `${f.kit} tree ${Math.abs(dl - d).toFixed(1)} m from its lamp at ${f.x.toFixed(1)}, ${f.z.toFixed(1)}`);
    }
    assert.ok(!near(f.x, f.z, 2), `${f.kit} tree at ${f.x.toFixed(1)}, ${f.z.toFixed(1)} on a lamp`);
  }
  assert.ok(trees > 200, `${trees} kit trees`);
});

test('sidewalk furniture: its district\'s kinds, main streets only, never on the road, in a building or on a door\'s path', () => {
  const G = groundOf(city);
  const by = {};
  const shapes = [];
  for (const f of kitFurn) {
    const K = SB_KIT[f.kit], e = city.edges[f.e];
    assert.ok(K.main.includes(e.name), `${f.type} on ${e.name} (${f.kit})`);
    if (f.type !== K.tree) assert.ok(K.furniture.includes(f.type) || (K.extra || []).includes(f.type), `${f.kit}: ${f.type}`);
    by[f.kit + ' ' + f.type] = (by[f.kit + ' ' + f.type] || 0) + 1;
    // Clear of the drivable surface (the settle's own test) and of the
    // ground under any shape of the prop.
    assert.ok(footClear(city, G, f.x, f.z, f.type === 'planter' ? 0.6 : 0.3), `${f.type} at ${f.x.toFixed(1)}, ${f.z.toFixed(1)} off the road`);
    shapes.length = 0;
    propShapes(f.type, f.x, f.z, f.rot || 0, 0, shapes);
    for (const s of shapes) {
      const pts = s.kind === 1 ? [[s.x, s.z]] : [[s.x0, s.z0], [s.x1, s.z0], [s.x0, s.z1], [s.x1, s.z1]];
      for (const [x, z] of pts) assert.notEqual(G.baseAt(x, z), 1, `${f.type} at ${f.x.toFixed(1)}, ${f.z.toFixed(1)}: its shape on the road`);
    }
  }
  console.log('# kit furniture: ' + JSON.stringify(by));
  for (const id of SB_KIT_IDS) {
    if (!SB_KIT[id].furniture.length || id === 'lummus') continue;
    const n = SB_KIT[id].furniture.reduce((s, t) => s + (by[id + ' ' + t] || 0), 0);
    assert.ok(n >= 3, `${id}: ${n} pieces of furniture`);
  }
  // Ocean Drive's benches and bins; Lincoln Road's planters and benches.
  assert.ok(by['oceandrive bench'] >= 20 && by['oceandrive bin'] >= 20, 'Ocean Drive');
  assert.ok(by['lincoln planter'] >= 20 && by['lincoln bench'] >= 15, 'Lincoln Road');
});

test('doorways: no lamp, tree or furniture in the path from a door to the curb, none on a cafe table', () => {
  const fronts = planFronts(city);
  const shops = city.shopNeon;
  assert.ok(fronts.length >= 40 && shops.length >= 20, `${fronts.length} fronts, ${shops.length} shop fronts`);
  const doors = [...fronts.map((f) => [f.door, f.nx, f.nz, f.gap + 2]), ...shops.map((f) => [f.door, f.nx, f.nz, f.gap + 1])];
  const items = [...lamps.filter((p) => p.kit), ...kitFurn];
  let bad = 0;
  const radius = (t) => (t === 'planter' ? 0.65 : t === 'bench' ? 0.85 : t === 'bikes' ? 1.3 : 0.3);
  for (const it of items) {
    for (const [door, nx, nz, reach] of doors) {
      const rx = it.x - door.x, rz = it.z - door.z;
      const o = rx * nx + rz * nz, a = -rx * nz + rz * nx;
      if (o < -1 || o > reach) continue;
      if (Math.abs(a) < DOOR_CLEAR + radius(it.type)) { bad++; console.log(`# ${it.type} ${a.toFixed(2)} m from a door's path at ${it.x.toFixed(1)}, ${it.z.toFixed(1)}`); }
    }
    for (const f of fronts) for (const t of f.tables) assert.ok(Math.hypot(t.x - it.x, t.z - it.z) > 1.3, `${it.type} on a cafe table`);
  }
  assert.equal(bad, 0);
});

test('street name signs: the sign style of the kit where they stand', () => {
  const by = {};
  let n = 0;
  for (const f of city.furniture) {
    if (f.type !== 'streetsign') continue;
    const id = kitAt(f.x, f.z);
    if (!id) continue;
    n++;
    // (The settle may move a sign up to 2 m: the kit is that of its place in the build.)
    assert.ok(f.style === SB_KIT[f.kit].sign && SIGN_STYLES[f.style], `sign at ${f.x.toFixed(1)}, ${f.z.toFixed(1)}`);
    if (f.kit !== id) assert.equal(SB_KIT[f.kit].family, SB_KIT[id].family, 'moved within its family');
    by[f.style] = (by[f.style] || 0) + 1;
  }
  console.log('# street name signs by style: ' + JSON.stringify(by));
  assert.ok(n > 200 && by.deco >= 40 && by.commercial >= 20 && by.standard >= 100, JSON.stringify(by));
});

test('neon at night: every Ocean Drive hotel front and every Lincoln Road shop front carries tubes in its district\'s colors', () => {
  const fronts = planFronts(city);
  let hotels = 0;
  for (const f of fronts) {
    if (f.kind !== 'hotel') continue;
    hotels++;
    const s = countSink();
    emitFront(f, s, 1, { neon: true });
    assert.ok(s.neon.q >= 4, `${f.name}: ${s.neon.q} neon quads`);
    assert.ok(SB_DISTRICTS.oceandrive.neon.includes(f.recipe.neon), f.name);
  }
  assert.ok(hotels >= 20, `${hotels} hotel fronts`);
  const shops = shopNeon(city);
  assert.deepEqual(shops.map((f) => f.fp), city.shopNeon.map((f) => f.fp), 'the build and the rule agree');
  assert.ok(shops.length >= 20, `${shops.length} Lincoln Road shop fronts`);
  for (const f of shops) {
    const fp = city.buildings.filter((b) => b.fp === f.fp);
    assert.ok(fp.length && fp.every((b) => b.sb === 'lincoln'), 'a Lincoln Road building');
    assert.ok(SB_DISTRICTS.lincoln.neon.includes(f.neon) && SB_DISTRICTS.lincoln.neon.includes(f.neon2));
    let q = 0, badQ = 0;
    emitShopNeon(f, (...v) => { q++; if (!v.every(Number.isFinite)) badQ++; });
    assert.ok(q >= 5 && q <= 9 && badQ === 0, `${q} quads`);
    assert.ok(f.gap <= 30 && f.w >= 4, 'faces the mall');
  }
});

test('the same rules in the Beach region: the kit is a rule of the place', () => {
  const mb = regionCity('miami-beach');
  const kb = sbKits(mb);
  let n = 0, plain = 0;
  for (const p of mb.props) {
    if (p.type !== 'lamp' || !kb(p.x, p.z)) continue;
    // (A block whose middle lies past the styled box keeps the old lamps.)
    if (!p.kit) { plain++; continue; }
    n++;
    assert.equal(p.style, SB_KIT[p.kit].lamp);
    assert.equal(p.kit, kitOfEdgeIn(mb, kb, mb.edges[p.e]));
  }
  assert.ok(n > 500 && plain < n * 0.03, `${n} kit lamps in the Beach region, ${plain} others`);
  assert.ok(!regionCity('miami-downtown').props.some((p) => p.kit), 'no kit downtown');
});
