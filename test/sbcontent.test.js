// South Beach launch content (world/sbcontent.js, v0.58): the garages,
// adventures, routes, secrets and hidden spots of the only launch map, the
// reward-car paths and their reachability from the start: every land point
// is on the road network the spawn is on (or a short walk off it), every
// boat point in water joined to a boat berth, the roof pad under the
// helicopter's reach.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { regionFor, inRegion, REGIONS } from '../src/world/regions.js';
import { SB_GARAGE_IDS, SB_ADVENTURE_IDS, SB_ROUTE_IDS, SB_ONLY, SB_SECRET_NOTES } from '../src/world/sbcontent.js';
import { REWARD_CARS, KIND_SCORE, stepPlaceOk } from '../src/world/adventures.js';
import { SECRET_IDS, ALLEY_PROPS, alleyPropBox } from '../src/world/secrets.js';
import { spotsIn } from '../src/world/hiddenspots.js';
import { dressLot, clearWalkways } from '../src/world/lots.js';
import { createCollisionWorld, fillCollision, attachLotCollision } from '../src/world/collision.js';
import { defaultExplore, deriveExplore, sanitizeExplore, counts, markGarageSeen } from '../src/core/explore.js';

const ID = 'south-beach';
const c = regionCity(ID);
const region = regionFor(ID);

// ---- reachability helpers ---------------------------------------------------
// The road component of the spawn (both ways: a walker or a wrong-way driver
// gets there too).
function roadComponent() {
  const seen = new Uint8Array(c.nodes.length);
  const near = c.edgesNear(c.spawn.x, c.spawn.z, 30, []);
  assert.ok(near.length, 'the spawn is on a road');
  const q = [c.edges[near[0]].a];
  seen[q[0]] = 1;
  while (q.length) {
    const n = c.nodes[q.pop()];
    for (const k of n.edges) {
      const e = c.edges[k];
      for (const m of [e.a, e.b]) if (!seen[m]) { seen[m] = 1; q.push(m); }
    }
  }
  return seen;
}
const ROAD = roadComponent();
// On land within `walk` m of a road the spawn's network reaches.
function byRoad(x, z, walk = 120) {
  const list = c.edgesNear(x, z, walk, []);
  return list.some((k) => ROAD[c.edges[k].a] && ROAD[c.edges[k].b]);
}
// Water joined to a boat berth: a flood fill on a 10 m grid over the crop.
const G = 10, cr = region.crop, NX = Math.ceil((cr.x1 - cr.x0) / G) + 1, NZ = Math.ceil((cr.z1 - cr.z0) / G) + 1;
const wetAt = (x, z) => c.shoreDist(x, z) < -2;
const SEA = (() => {
  const s = new Uint8Array(NX * NZ);
  const q = [];
  for (const b of c.boatSpots) {
    if (!inRegion(region, b.x, b.z, 0)) continue;
    const i = Math.round((b.x - cr.x0) / G), j = Math.round((b.z - cr.z0) / G);
    for (let di = -3; di <= 3; di++) {
      for (let dj = -3; dj <= 3; dj++) {
        const k = (j + dj) * NX + (i + di);
        if (i + di >= 0 && i + di < NX && j + dj >= 0 && j + dj < NZ && !s[k] && wetAt(cr.x0 + (i + di) * G, cr.z0 + (j + dj) * G)) { s[k] = 1; q.push(k); }
      }
    }
  }
  while (q.length) {
    const k = q.pop(), i = k % NX, j = (k - i) / NX;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ii = i + a, jj = j + b, kk = jj * NX + ii;
      if (ii < 0 || jj < 0 || ii >= NX || jj >= NZ || s[kk]) continue;
      if (wetAt(cr.x0 + ii * G, cr.z0 + jj * G)) { s[kk] = 1; q.push(kk); }
    }
  }
  return s;
})();
function bySea(x, z) {
  const i0 = Math.round((x - cr.x0) / G), j0 = Math.round((z - cr.z0) / G);
  for (let di = -2; di <= 2; di++) for (let dj = -2; dj <= 2; dj++) if (SEA[(j0 + dj) * NX + (i0 + di)]) return true;
  return false;
}

// ---- tests -------------------------------------------------------------------

test('South Beach: the launch inventory (3 garages and Ghostwake, 6 adventures, 6 secrets, 3 hidden spots, 2 record routes)', () => {
  assert.deepEqual(c.garages.map((g) => g.id), SB_GARAGE_IDS);
  assert.deepEqual(c.adventures.map((a) => a.id), SB_ADVENTURE_IDS);
  assert.deepEqual(c.routes.map((r) => r.id).sort(), SB_ROUTE_IDS.slice().sort());
  assert.deepEqual(c.secretSpots.map((s) => s.id), SECRET_IDS);
  assert.ok(c.secretGarage, 'the Ghostwake garage for all six');
  assert.deepEqual(spotsIn(c).map((s) => s.def.id), ['shaare-ezra', 'vault-stacks', 'crescent-cellar']);
  // Varied: every kind, every step mode the game has.
  assert.deepEqual([...new Set(c.adventures.map((a) => a.kind))].sort(), ['clue', 'hidden', 'lookout', 'tour']);
  const modes = new Set(c.adventures.flatMap((a) => a.steps.map((s) => s.mode)));
  for (const m of ['any', 'boat', 'air']) assert.ok(modes.has(m), m);
  for (const a of c.adventures) assert.equal(a.reward.score, KIND_SCORE[a.kind], a.id);
  // One garage is on the map from the start; one is found by driving; one opens by adventure.
  assert.deepEqual(c.garages.map((g) => [g.known, !!g.locked]), [[true, false], [false, false], [false, true]]);
});

test('South Beach: the three reward cars each have a reachable path here', () => {
  const cars = {};
  for (const a of c.adventures) if (a.reward.car) cars[a.reward.car] = a.id;
  assert.deepEqual(Object.keys(cars).sort(), ['nightheron', 'sunchaser', 'tidewinder']);
  for (const [car, id] of Object.entries(cars)) assert.equal(REWARD_CARS[id], car, id);
  // Night Heron needs a helicopter: one waits in South Beach.
  assert.ok(c.aircraftSpots.some((s) => s.spec === 'heli' || /heli/.test(s.spec)), 'a helicopter in the slice');
  const nh = c.adventures.find((a) => a.reward.car === 'nightheron').steps[0];
  assert.ok(nh.minY > 20 && nh.minY < 150, 'a roof pad a helicopter reaches: ' + nh.minY);
});

test('South Beach: every giver, land step, garage door and secret is reachable from the start', () => {
  for (const a of c.adventures) {
    if (a.giver.type !== 'garage') assert.ok(byRoad(a.giver.x, a.giver.z), a.id + ' giver');
    assert.ok(inRegion(region, a.giver.x, a.giver.z, 40), a.id + ' giver 40 m inside');
    for (const [k, s] of a.steps.entries()) {
      assert.ok(inRegion(region, s.x, s.z, 40), `${a.id} step ${k} 40 m inside`);
      assert.ok(stepPlaceOk(c, s.x, s.z, s.mode), `${a.id} step ${k} place`);
      if (s.mode === 'boat') assert.ok(bySea(s.x, s.z), `${a.id} step ${k}: water joined to a boat berth`);
      else if (s.mode !== 'air') assert.ok(byRoad(s.x, s.z), `${a.id} step ${k}: by road from the start`);
      assert.ok(Math.hypot(s.x - a.giver.x, s.z - a.giver.z) >= 150, `${a.id} step ${k} 150 m from the giver`);
    }
  }
  for (const g of c.garages) assert.ok(byRoad(g.door.x, g.door.z, 30), g.id + ' door on the network');
  assert.ok(byRoad(c.secretGarage.x, c.secretGarage.z, 60), 'Ghostwake by road');
  for (const s of c.secretSpots) {
    assert.ok(inRegion(region, s.x, s.z, 40), s.id + ' inside');
    if (s.kind !== 'rooftop') assert.ok(byRoad(s.x, s.z, 160), s.id + ' by road (or a short walk on the shore)');
    else assert.ok(s.minY > 3 && s.minY < 150, s.id + ' a roof a helicopter reaches');
    assert.equal(s.note, SB_SECRET_NOTES[s.id], s.id + ' note');
  }
  for (const h of spotsIn(c)) assert.ok(byRoad(h.x, h.z, 80), h.def.id + ' door by road');
});

test('South Beach: the record routes run on the network and in joined water', () => {
  for (const r of c.routes) {
    assert.ok(r.checkpoints.length >= 3 && r.medalTimes.gold > 0, r.id);
    for (const cp of r.checkpoints) {
      if (r.type === 'boat') assert.ok(bySea(cp.x, cp.z), `${r.id} gate in joined water`);
      else assert.ok(c.onRoad(cp.x, cp.z) && byRoad(cp.x, cp.z, 20), `${r.id} checkpoint on the network`);
    }
    if (r.type === 'boat') assert.ok(bySea(r.start.x, r.start.z), r.id + ' start');
    else assert.ok(byRoad(r.start.x, r.start.z, 20), r.id + ' start');
  }
});

test('South Beach: content is apart from itself and from the rest', () => {
  const pts = [
    ...c.garages.map((g) => ['garage ' + g.id, g.x, g.z, 30]),
    ...c.secretSpots.map((s) => ['secret ' + s.id, s.x, s.z, 30]),
    ...spotsIn(c).map((h) => ['spot ' + h.def.id, h.x, h.z, 30]),
  ];
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const [a, ax, az, r] = pts[i], [b, bx, bz] = pts[j];
      assert.ok(Math.hypot(ax - bx, az - bz) >= r, `${a} / ${b}`);
    }
  }
  // Text: original names, no dashes, short lines.
  const text = [...c.garages.map((g) => g.name), ...c.adventures.flatMap((a) => [a.name, a.giver.line, ...a.steps.map((s) => s.clue)]), ...c.routes.flatMap((r) => [r.name, r.blurb])];
  for (const t of text) assert.ok(!/[–—]/.test(t) && t.length < 160, t);
});

test('South Beach ids belong to the slice only; the Beach preview leaves them', () => {
  const beach = REGIONS.find((r) => r.id === 'miami-beach');
  for (const id of SB_ONLY) assert.ok(beach.leaves.includes(id), id);
  const bc = regionCity('miami-beach');
  for (const id of SB_ONLY) {
    assert.ok(!bc.garages.some((g) => g.id === id) && !bc.adventures.some((a) => a.id === id) && !bc.routes.some((r) => r.id === id), id);
  }
});

test('saves: a reward car from either adventure is one copy; old saves keep theirs; counts cover South Beach only', () => {
  // A v0.57 save that finished the Wynwood Sunchaser keeps the car, and the
  // South Beach path adds no second copy.
  const ex = sanitizeExplore({ version: 1, adventures: { seen: ['a-sunchaser', 'a-sb-sunchaser'], done: ['a-sunchaser'] } });
  assert.deepEqual(ex.garages.cars.filter((q) => q.reward).map((q) => q.spec), ['sunchaser']);
  ex.adventures.done.push('a-sb-sunchaser');
  deriveExplore(ex);
  assert.deepEqual(ex.garages.cars.filter((q) => q.reward).map((q) => q.spec), ['sunchaser']);
  // The South Beach path alone gives it.
  const fresh = defaultExplore();
  fresh.adventures.seen.push('a-sb-tidewinder', 'a-sb-nightheron');
  fresh.adventures.done.push('a-sb-tidewinder', 'a-sb-nightheron');
  deriveExplore(fresh);
  assert.deepEqual(fresh.garages.cars.filter((q) => q.reward).map((q) => q.spec).sort(), ['nightheron', 'tidewinder']);
  // Storage that claims a South Beach car without its adventure gets none.
  const fake = sanitizeExplore({ version: 1, garages: { cars: [{ spec: 'nightheron', color: 0, health: 1 }] } });
  assert.deepEqual(fake.garages.cars, []);
  // The Creekside Boathouse stays shut until its adventure.
  assert.equal(markGarageSeen(defaultExplore(), 'g-sb-creek'), false);
  // Counts scoped to the slice: old progress elsewhere does not count here.
  const old = sanitizeExplore({ version: 1, adventures: { seen: ['a-first-light', 'a-sb-pointe'], done: ['a-first-light', 'a-sb-pointe'] }, garages: { seen: ['g-downtown', 'g-sb-deco'], found: ['g-downtown', 'g-sb-deco'] } });
  const n = counts(old, 10, { garages: c.garages.map((g) => g.id), adventures: c.adventures.map((a) => a.id) });
  assert.deepEqual([n.garagesFound, n.garagesTotal, n.adventuresDone, n.adventuresTotal], [1, 3, 1, 6]);
});

// World integrity audit 2026-12-22: Tag Alley is the gap between two
// buildings, which is also a yard's edge, so the yard's 2 m boundary wall
// ran the length of the alley down its middle and a tree stood in its mouth.
test('South Beach: Tag Alley is open from end to end (no lot wall, tree or bay in the gap)', () => {
  const city = c;
  const s = city.secretSpots.find((q) => q.id === 'tag-alley');
  assert.ok(s && s.gap >= 3 && s.len >= 14, 'the alley is placed');
  const ch = Math.cos(s.heading), sn = Math.sin(s.heading);
  const lots = new Set();
  for (let t = -s.len / 2; t <= s.len / 2; t += 2) { const l = city.lotAt(s.x + ch * t, s.z + sn * t); if (l) lots.add(l); }
  assert.ok(lots.size > 0, 'the alley lies on lot ground');
  let before = 0, after = 0;
  const inGap = (q) => {
    const hl = (q.l || 0) / 2, r = Math.max(q.r || 0, (q.w || 0) / 2), n = Math.max(1, Math.ceil(hl));
    for (let j = -n; j <= n; j++) {
      const x = q.x + Math.cos(q.heading || 0) * ((hl * j) / n) - s.x, z = q.z + Math.sin(q.heading || 0) * ((hl * j) / n) - s.z;
      if (Math.abs(x * ch + z * sn) < s.len / 2 + r && Math.abs(z * ch - x * sn) < s.gap / 2 + r - 0.3) return true;
    }
    return false;
  };
  const standing = (q) => q.kind !== 'drive' && q.kind !== 'path';
  for (const lot of lots) {
    const raw = dressLot(city, lot, []);
    before += raw.filter((q) => standing(q) && inGap(q)).length;
    after += clearWalkways(city, lot, raw).filter((q) => standing(q) && inGap(q)).length;
  }
  assert.ok(before > 0, 'the lot dressing alone puts something in the gap (else this test checks nothing)');
  assert.equal(after, 0, 'nothing stands in the alley');
  // The dumpster and the crate stack by the tag wall are solid where they are drawn;
  // a car drives the rest of the gap end to end and from 7 m outside each mouth.
  const collision = createCollisionWorld();
  fillCollision(city, collision);
  attachLotCollision(city, collision, dressLot);
  let reach = 0;
  for (const p of ALLEY_PROPS) {
    const b = alleyPropBox(s.tag, p);
    assert.ok(collision.resolveCircle((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, 0.2, 0.3).hit, 'a drawn alley prop is solid');
    assert.ok(collision.heightAt((b[0] + b[2]) / 2, (b[1] + b[3]) / 2) >= p.h - 0.01);
    reach = Math.max(reach, p.a1);
  }
  const lane = reach + (s.gap - reach) / 2, half = (s.gap - reach) / 2;
  assert.ok(half >= 1.25, `the free lane is ${(2 * half).toFixed(1)} m wide: a car fits`);
  const lx = s.tag.x + s.tag.nx * lane, lz = s.tag.z + s.tag.nz * lane;
  for (let t = -s.len / 2 - 7; t <= s.len / 2 + 7; t += 0.5) {
    // (Past a mouth only the lot's own ground is judged: the sidewalk keeps its street furniture.)
    if (Math.abs(t) > s.len / 2 && !city.lotAt(lx + ch * t, lz + sn * t)) continue;
    assert.equal(collision.resolveCircle(lx + ch * t, lz + sn * t, 1.2, 0.3).hit, false, `clear at ${t.toFixed(1)} m along the alley`);
  }
});
