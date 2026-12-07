// Work package 8 of docs/DESIGN_PLAY.md: Chain B, Pink Slips (B1 Shakedown
// Lap, B2 Hot Wire, B3 Midnight Mile, B4 Title Fight) from
// src/world/sbpinks.js and src/systems/storypinks.js, on the real South
// Beach map with a fake game: no document, no scene.
import test from 'node:test';
import assert from 'node:assert/strict';
import v8 from 'node:v8';
import vm from 'node:vm';
import { regionCity } from './regionfixture.js';
import { planFronts } from '../src/world/sbfronts.js';
import { groundOf } from '../src/world/ground.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { createRng } from '../src/core/rng.js';
import { createHeat } from '../src/core/heat.js';
import { MAX_TEXT, RETRY_TIME } from '../src/core/mission.js';
import { createVehicle } from '../src/entities/vehicle.js';
import {
  PIP, pinksLines, rivalPace, PACE_FLOOR, PACE_STEP, b1Course, b3Course, b4Course, b2Places,
  B2_CLOCK, RIVALS,
} from '../src/world/sbpinks.js';
import { MISSION_BY_ID } from '../src/world/sbstory.js';
import { createStorySystem } from '../src/systems/story.js';
import { createStoryPinks } from '../src/systems/storypinks.js';
import { regionFor } from '../src/world/regions.js';

const DT = 1 / 60;
const city = regionCity('south-beach');
if (!city.fronts) city.fronts = planFronts(city);
const crop = regionFor('south-beach').crop;
const DASH = /[\u2013\u2014]/;
const inCrop = (p) => p.x > crop.x0 && p.x < crop.x1 && p.z > crop.z0 && p.z < crop.z1;
const sf = groundOf(city).surfaceAt;

// A muscle car's footprint (0.3 m in) at (x, z) facing h: '' on the roadway, else what it is on.
function offRoad(x, z, h) {
  const ch = Math.cos(h), sh = Math.sin(h), hl = 2.4 - 0.3, hw = 0.96 - 0.3;
  if (sf(x, z) !== 1) return 'middle';
  for (let k = 0; k < 4; k++) {
    const al = k & 1 ? hl : -hl, la = k & 2 ? hw : -hw;
    if (sf(x + ch * al - sh * la, z + sh * al + ch * la) !== 1) return 'corner';
  }
  return '';
}

test('courses: the three race courses and Hot Wire\'s places come from the map; every lane line keeps a car on the roadway', () => {
  const c1 = b1Course(city), c3 = b3Course(city), c4 = b4Course(city), p2 = b2Places(city);
  for (const [id, c] of [['B1', c1], ['B3', c3], ['B4', c4]]) {
    assert.ok(c, id);
    assert.ok(inCrop(c.grid) && city.onRoad(c.grid.x, c.grid.z), id + ' grid on the road');
    assert.ok(c.gates.length >= 5, id + ' gates');
    for (let i = 1; i < c.gates.length; i++) assert.ok(c.gates[i].s > c.gates[i - 1].s, id + ' gates in order');
    for (const line of [c.player, ...c.lines]) {
      let bad = 0, where = '';
      const P = line.pts;
      for (let i = 1; i < P.length; i++) {
        const a = P[i - 1], b = P[i], L = Math.hypot(b.x - a.x, b.z - a.z), h = Math.atan2(b.z - a.z, b.x - a.x);
        for (let t = 0; t < L; t += 1.5) {
          const r = offRoad(a.x + Math.cos(h) * t, a.z + Math.sin(h) * t, h);
          if (r) { bad++; where = where || r + ' at ' + Math.round(a.x) + ',' + Math.round(a.z); }
        }
      }
      assert.equal(bad, 0, id + ' line off the roadway: ' + where);
    }
  }
  assert.equal(c1.lines.length, 3, 'B1: three rivals');
  assert.equal(c3.lines.length, 3, 'B3: three rivals');
  assert.equal(c4.lines.length, 1, 'B4: the champion');
  // B1: two laps (the lap line comes back to Washington at 16th), the last 300 m or so down Lincoln Road.
  assert.ok(c1.lapS > 900 && c1.lapS < c1.endS - 700, 'B1 lap ' + c1.lapS);
  assert.ok(c1.endS - c1.mallS > 150, 'B1 finishes down the walking street');
  const fin = c1.gates[c1.gates.length - 1];
  const mall = city.edges.filter((e) => e.ped && e.name === 'Lincoln Road').some((e) => {
    const a = city.nodes[e.a], b = city.nodes[e.b], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const t = Math.max(0, Math.min(1, ((fin.x - a.x) * (b.x - a.x) + (fin.z - a.z) * (b.z - a.z)) / (l * l)));
    return Math.hypot(a.x + (b.x - a.x) * t - fin.x, a.z + (b.z - a.z) * t - fin.z) < 4;
  });
  assert.ok(mall, 'B1 finish line on Lincoln Road');
  // B3: down Ocean Drive, BOOST at the cross streets.
  assert.ok(c3.meters > 900 && c3.crosses.length >= 5, 'B3 ' + c3.meters + ' m, ' + c3.crosses.length + ' cross streets');
  // B4: three checkpoints in order, the roadblock leaves the curb lane open.
  assert.equal(c4.checks.length, 3);
  assert.ok(c4.checks[0] < c4.checks[1] && c4.checks[1] < c4.checks[2] && c4.checks[2] < c4.endS);
  assert.ok(c4.at[0] < c4.at[1] && c4.at[1] < c4.gates.length - 1);
  assert.ok(c4.meters > 4000, 'B4 is the longest run: ' + c4.meters + ' m');
  assert.ok(c4.block.length >= 1);
  for (const b of c4.block) {
    assert.ok(city.onRoad(b.x, b.z), 'roadblock car on the road');
    const champ = c4.lines[0];
    let near = Infinity;
    for (const p of champ.pts) near = Math.min(near, Math.hypot(p.x - b.x, p.z - b.z));
    assert.ok(near > 2.9, 'the curb lane is open past the roadblock (' + near.toFixed(1) + ' m)');
  }
  // B2: the lift and three cars in the district.
  assert.ok(p2 && p2.cars.length === 3);
  for (const c of p2.cars) assert.ok(inCrop(c) && Math.hypot(c.x - p2.lift.x, c.z - p2.lift.z) > 40 && Math.hypot(c.x - p2.lift.x, c.z - p2.lift.z) < 900, c.key);
  assert.ok(p2.cars[2].moving && p2.cars[2].edge >= 0, 'the valet drives the third');
  for (const id of ['B1', 'B2', 'B3', 'B4']) assert.equal(MISSION_BY_ID[id].stub, undefined, id);
});

test('lines: Pip\'s and every stage line are at most 30 characters with no dash', () => {
  for (const l of pinksLines()) {
    assert.ok(typeof l === 'string' && l.length > 0 && l.length <= MAX_TEXT, l + ' (' + l.length + ')');
    assert.ok(!DASH.test(l), l);
  }
  assert.ok(Object.keys(PIP).length >= 15);
});

test('rival pace: 3 percent slower per rematch, never under the floor of 85 percent', () => {
  assert.equal(rivalPace(0), 1);
  assert.ok(Math.abs(rivalPace(1) - (1 - PACE_STEP)) < 1e-12);
  assert.ok(Math.abs(rivalPace(3) - 0.91) < 1e-12);
  let last = 2;
  for (let m = 0; m <= 60; m++) {
    for (const ease of [1, 0.9, 0.8, 0.5, 0, -1, NaN]) {
      const p = rivalPace(m, ease);
      assert.ok(p >= PACE_FLOOR && p <= 1, m + ' ' + ease + ' ' + p);
    }
    const p = rivalPace(m);
    assert.ok(p <= last);
    last = p;
  }
  assert.equal(rivalPace(5), PACE_FLOOR, 'the floor from the fifth rematch');
  assert.equal(rivalPace(1e9, 0.8), PACE_FLOOR);
});

// ---- the system with a fake game ----

function fakeGame(open = ['A1', 'A2', 'A3', 'B1', 'B2', 'B3']) {
  const events = createEvents();
  const sp = city.spawn;
  const toasts = [];
  const game = {
    city, events, time: 0, rng: createRng(5), progress: defaultProgress(),
    vehicles: [],
    hud: { toast: (t) => toasts.push(t), setEvent() {} },
    traffic: { clearNear() {} },
    map: { markers: [], addLayer: () => ({ remove() {} }) },
    police: { heat: createHeat(), cars: [], get stars() { return game.police.heat.level; } },
    flow: { passes: 0 },
    addVehicle(v) { game.vehicles.push(v); return v; },
    removeVehicle(v) { v.removed = true; const i = game.vehicles.indexOf(v); if (i >= 0) game.vehicles.splice(i, 1); },
    enterVehicle(v) { v.driver = 'player'; game.player.vehicle = v; game.player.mode = v.kind; return true; },
    setPlayerMode(m) { game.player.mode = m; },
  };
  const car = createVehicle('sedan', sp.x, sp.z, sp.heading, null);
  car.driver = 'player';
  game.vehicles.push(car);
  game.player = { mode: 'car', vehicle: car, walker: { x: sp.x, z: sp.z, heading: 0, speed: 0, life: 'ok', arms: { weapon: 'wrench' } }, x: sp.x, z: sp.z, heading: sp.heading, wanted: 0 };
  // Chain B is open (A1 and A2 done; by default B1 to B3 too, so B2 to B4 open).
  for (const id of open) game.progress.story.done[id] = 'bronze';
  const story = createStorySystem(game, null);
  const pinks = createStoryPinks(game);
  const got = {};
  for (const n of ['storyMiss', 'storyRetry', 'storyDone', 'storyStage']) events.on(n, (e) => { (got[n] || (got[n] = [])).push(e); });
  return { game, story, pinks, toasts, got };
}
function step(f, n = 1) {
  for (let i = 0; i < n; i++) {
    f.game.time += DT;
    f.story.fixedUpdate(DT);
    f.pinks.fixedUpdate(DT);
  }
}
function into(g, v) {
  const p = g.player;
  if (p.vehicle) p.vehicle.driver = null;
  g.enterVehicle(v);
  p.x = v.x; p.z = v.z;
}
function place(g, x, z, speed = 0) {
  const p = g.player, v = p.vehicle;
  if (v) { v.x = x; v.z = z; v.speed = speed; }
  p.x = x; p.z = z;
}

test('register: B1 to B4 are playable content; B1 starts just behind its grid and B2 at Pip\'s lift', () => {
  const f = fakeGame();
  assert.deepEqual(f.pinks.why, { B1: '', B2: '', B3: '', B4: '' });
  for (const id of ['B1', 'B2', 'B3', 'B4']) assert.ok(f.story.ready(id), id);
  const g = f.pinks.courses.B1.grid, p = f.story.placeOf('B1');
  const back = (g.x - p.x) * Math.cos(g.heading) + (g.z - p.z) * Math.sin(g.heading);
  assert.ok(back > 15 && back < 30 && Math.hypot(p.x - g.x, p.z - g.z) < 30, 'the ring behind the grid: ' + back.toFixed(1));
  assert.ok(city.onRoad(p.x, p.z));
  const lift = f.story.placeOf('B2');
  assert.ok(Math.hypot(lift.x - f.pinks.places.lift.x, lift.z - f.pinks.places.lift.z) < 1);
});

// Starts B1 and gets into the muscle car on the grid: the race stage, rivals on the grid.
function startB1(f) {
  assert.ok(f.story.start('B1'));
  const m = f.pinks.muscle;
  assert.ok(m && m.spec.id === 'muscle', 'Pip\'s muscle car');
  into(f.game, m);
  step(f, 2);
  assert.equal(f.story.run.stage, 1, 'boarded: the race');
  return m;
}

test('B1: three rivals on the grid, none in front of the player in its lane; the countdown holds them; a rival first is a rematch on the grid in under 2 s, each slower', () => {
  const f = fakeGame();
  startB1(f);
  const c = f.pinks.courses.B1, g = c.grid, p = f.game.player;
  assert.ok(Math.hypot(p.vehicle.x - g.x, p.vehicle.z - g.z) < 0.1, 'the player on the grid');
  const on = f.pinks.rivals.filter((r) => r.on);
  assert.equal(on.length, RIVALS);
  const fx = Math.cos(g.heading), fz = Math.sin(g.heading);
  for (const r of on) {
    const dx = r.car.x - g.x, dz = r.car.z - g.z;
    const along = dx * fx + dz * fz, lat = -dx * fz + dz * fx;
    assert.ok(along < 1 || Math.abs(lat) > 2.5, 'beside or behind: ' + along.toFixed(1) + ' ' + lat.toFixed(1));
    for (const o of on) if (o !== r) assert.ok(Math.hypot(o.car.x - r.car.x, o.car.z - r.car.z) > 3, 'two rivals in one place');
    assert.ok(city.onRoad(r.car.x, r.car.z), 'rival on the road');
  }
  const d0 = on.map((r) => r.sim.d);
  step(f, 60 * 2);
  assert.deepEqual(on.map((r) => r.sim.d), d0, 'nobody moves during the countdown');
  step(f, 60 * 3);
  assert.ok(on.every((r, i) => r.sim.d > d0[i]), 'the rivals go after it');
  const t0 = on.map((r) => r.time);
  // A forced loss: the leading rival over the line.
  let misses = 0;
  for (let round = 0; round < 8; round++) {
    if (round > 0) step(f, 60 * 3 + 2); // the countdown of the rematch
    const lead = f.pinks.rivals[0];
    lead.sim.d = lead.line.total;
    step(f, 1);
    step(f, 1);
    assert.equal(f.story.run.phase, 'retry', 'round ' + round);
    misses++;
    assert.equal((f.got.storyMiss || []).length, misses);
    step(f, Math.ceil(RETRY_TIME * 60) + 1);
    assert.equal(f.story.run.phase, 'run');
    const rt = f.got.storyRetry[f.got.storyRetry.length - 1];
    assert.ok(rt.seconds < 2, 'rematch in ' + rt.seconds + ' s');
    assert.ok(Math.hypot(p.vehicle.x - g.x, p.vehicle.z - g.z) < 0.5, 'back on the grid');
    assert.equal(p.vehicle.spec.id, 'muscle', 'in the muscle car');
    assert.equal(f.story.run.stage, 1);
    const pace = rivalPace(misses, f.story.run.ease);
    assert.ok(Math.abs(f.pinks.pace - pace) < 1e-12);
    assert.ok(pace >= PACE_FLOOR);
    for (let k = 0; k < RIVALS; k++) {
      const r = f.pinks.rivals[k];
      assert.ok(r.on && !r.done && r.sim.t === 0, 'rival ' + k + ' back on the grid');
      assert.ok(r.time >= t0[k] - 1e-6, 'never faster than the first race');
      assert.ok(r.time <= t0[k] / PACE_FLOOR + 1e-6, 'the floor: ' + (t0[k] / r.time).toFixed(3));
    }
  }
  assert.equal(f.pinks.pace, PACE_FLOOR, 'after eight rematches the rivals are at the floor');
});

test('B1: the player through every gate first wins; Pip\'s muscle car is handed over', () => {
  const f = fakeGame(['A1', 'A2']);
  startB1(f);
  const c = f.pinks.courses.B1;
  step(f, 60 * 3 + 2);
  for (let i = 0; i < c.gates.length; i++) {
    const gt = c.gates[i];
    place(f.game, gt.x, gt.z, 15);
    step(f, 1);
  }
  step(f, 2);
  const done = f.got.storyDone || [];
  assert.equal(done.length, 1);
  assert.equal(done[0].id, 'B1');
  assert.ok(f.story.medal('B1'));
  assert.ok(f.pinks.rivals.every((r) => !r.on), 'the rivals leave with the race');
  assert.ok(f.game.progress.story.granted.includes('car-varga'));
});

test('B2: a clock out keeps the cars delivered; a wrecked car is back where it stood; one star per theft, held at two', () => {
  const f = fakeGame();
  const g = f.game;
  assert.ok(f.story.start('B2'));
  const P = f.pinks.places;
  const m0 = f.pinks.marked.slice();
  assert.ok(m0.every((v) => v && !v.removed), 'three marked cars');
  assert.equal(f.pinks.clock, B2_CLOCK);
  // Steal the first, bring it to the lift.
  into(g, m0[0]);
  step(f, 2);
  assert.equal(f.story.run.stage, 1);
  step(f, 30);
  assert.equal(g.police.heat.ceiling, 2);
  place(g, P.lift.x, P.lift.z, 0);
  step(f, 2);
  assert.equal(f.story.run.stage, 2, 'delivered');
  assert.equal(f.pinks.delivered, 1);
  const left = f.pinks.clock;
  assert.ok(left < B2_CLOCK && left > B2_CLOCK - 5, 'one clock for the whole job: ' + left);
  // The clock runs out before the second car.
  step(f, Math.ceil(left * 60) + 2);
  const miss = f.got.storyMiss[f.got.storyMiss.length - 1];
  assert.equal(miss.reason, 'Out of time');
  step(f, 61);
  assert.equal(f.story.run.phase, 'run');
  assert.equal(f.story.run.stage, 2, 'back at the second car, not the first');
  assert.equal(f.pinks.delivered, 1, 'the delivered car is kept');
  assert.ok(Math.abs(f.pinks.clock - B2_CLOCK) < 0.1, 'a fresh clock');
  assert.equal(f.pinks.marked[0], m0[0], 'the first car was not put back');
  assert.ok(Math.hypot(m0[0].x - P.lift.x, m0[0].z - P.lift.z) < 1, 'it stays at the lift');
  // Steal the second (a star more: two), wreck it: back where it stood.
  const c2 = f.pinks.marked[1];
  into(g, c2);
  step(f, 2);
  assert.equal(f.story.run.stage, 3);
  c2.wrecked = true;
  step(f, 2);
  assert.equal(f.got.storyMiss[f.got.storyMiss.length - 1].reason, 'Car wrecked. It is back');
  step(f, 61);
  const back = f.pinks.marked[1];
  assert.ok(back && back !== c2 && !back.wrecked, 'a new car');
  assert.ok(Math.hypot(back.x - P.cars[1].x, back.z - P.cars[1].z) < 0.5, 'where it stood');
  assert.equal(f.story.run.stage, 2);
  assert.equal(f.pinks.delivered, 1);
  // The rest: two more thefts, held at two stars.
  for (let i = 1; i < 3; i++) {
    into(g, f.pinks.marked[i]);
    step(f, 2);
    assert.ok(g.police.heat.ceiling <= 2);
    place(g, P.lift.x, P.lift.z, 0);
    step(f, 2);
  }
  const done = f.got.storyDone || [];
  assert.equal(done.length, 1);
  assert.equal(done[0].id, 'B2');
  assert.equal(g.police.heat.level, 0, 'Pip\'s lift hides the last car');
});

test('B4: the champion first is a restart at the last checkpoint passed, level with him, with two stars', () => {
  const f = fakeGame();
  const g = f.game;
  assert.ok(f.story.start('B4'));
  step(f, 2);
  assert.equal(f.story.run.stage, 1, 'already in a car');
  assert.ok(f.pinks.block.length >= 1, 'the roadblock stands');
  const c = f.pinks.courses.B4;
  step(f, 60 * 3 + 2);
  // Through the gates to past 30th Street.
  for (let i = 0; i <= c.at[1] + 1; i++) { place(g, c.gates[i].x, c.gates[i].z, 20); step(f, 1); }
  assert.equal(f.story.run.stage, 3, 'past 30th Street');
  assert.equal(g.police.heat.ceiling, 2, 'two stars since 17th');
  const champ = f.pinks.rivals[0];
  champ.sim.d = champ.line.total;
  step(f, 2);
  assert.equal(f.got.storyMiss[f.got.storyMiss.length - 1].reason, 'The champion won');
  step(f, 61);
  assert.equal(f.story.run.stage, 3, 'restart at 30th Street');
  const cp = c.gates[c.at[1]], p = g.player;
  assert.ok(Math.hypot(p.vehicle.x - cp.x, p.vehicle.z - cp.z) < 0.5, 'the player at the checkpoint');
  const fx = Math.cos(p.vehicle.heading), fz = Math.sin(p.vehicle.heading);
  const along = (champ.car.x - p.vehicle.x) * fx + (champ.car.z - p.vehicle.z) * fz;
  assert.ok(Math.abs(along) < 8, 'level with him: ' + along.toFixed(1) + ' m');
  assert.ok(champ.on && !champ.done);
  assert.equal(g.police.heat.ceiling, 2);
  for (let i = c.at[1] + 1; i < c.gates.length; i++) { place(g, c.gates[i].x, c.gates[i].z, 20); step(f, 1); }
  step(f, 2);
  assert.equal((f.got.storyDone || []).length, 1);
  assert.equal(f.pinks.block.length, 0, 'the roadblock goes with the race');
});

test('B3: the grid on Ocean Drive, rivals in single file behind, BOOST full at a cross street', () => {
  const f = fakeGame();
  const g = f.game;
  assert.ok(f.story.start('B3'));
  step(f, 2);
  const c = f.pinks.courses.B3, v = g.player.vehicle;
  assert.ok(Math.hypot(v.x - c.grid.x, v.z - c.grid.z) < 0.1);
  const fx = Math.cos(c.grid.heading), fz = Math.sin(c.grid.heading);
  for (const r of f.pinks.rivals) assert.ok((r.car.x - c.grid.x) * fx + (r.car.z - c.grid.z) * fz < -4, 'behind the player');
  step(f, 60 * 3 + 2);
  v.boostMeter = 0; v.boostLock = true;
  let n = 0;
  while (v.boostMeter < 1 && n < c.gates.length) { place(g, c.gates[n].x, c.gates[n].z, 20); step(f, 1); n++; }
  assert.equal(v.boostMeter, 1, 'refilled at a cross street');
  assert.equal(v.boostLock, false);
});

// A full collection between the counts (the flag set here, as the test runner gives none).
v8.setFlagsFromString('--expose-gc');
const gc = vm.runInNewContext('gc');

test('races step without keeping anything (rivals among traffic, 60,000 steps): no object made per step is held', () => {
  const f = fakeGame();
  startB1(f);
  const g = f.game, c = f.pinks.courses.B1, R = f.pinks.rivals;
  // Some traffic near the grid.
  for (let i = 0; i < 12; i++) {
    const q = c.lines[1].pts[10 + i * 6];
    g.vehicles.push(createVehicle('sedan', q.x, q.z, 0, null));
  }
  // The rivals are kept off the line (no rematch), so every step is a racing step.
  const hold = () => { for (let k = 0; k < RIVALS; k++) if (R[k].sim.d > R[k].line.total - 100) R[k].sim.d = 60; };
  for (let i = 0; i < 6000; i++) { hold(); f.story.fixedUpdate(DT); f.pinks.fixedUpdate(DT); }
  const cars0 = R.map((r) => r.car);
  gc();
  const before = process.memoryUsage().heapUsed;
  for (let i = 0; i < 60000; i++) { hold(); f.story.fixedUpdate(DT); f.pinks.fixedUpdate(DT); }
  gc();
  const grew = process.memoryUsage().heapUsed - before;
  assert.equal(f.story.run.phase, 'run');
  assert.ok(R.every((r, k) => r.on && r.sim.d > 60 && r.car === cars0[k]), 'the same rivals raced all along');
  assert.ok(grew < 2e5, 'heap grew ' + grew);
});
