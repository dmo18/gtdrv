// Owner report 2026-12-10: "As you're driving down the street, you see cars
// appear and disappear, just glitching in and out of frame. When the game
// first starts, you're stuck in traffic with cars directly to your left and
// right actually stuck onto you. This shouldn't happen anywhere in the game."
// Headless proofs: traffic and parked cars are only made or taken away out
// of the player's view (core/viewcheck.js), no car is put down on another
// (core/spawnclear.js), and every start (Play, Continue, New game) clears
// the cars round the player's car.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { inView, seenClear, VIEW_FAR_M, VIEW_NEAR_M } from '../src/core/viewcheck.js';
import { boxesOverlap, carOnSpot, clearAroundCar, START_SAFE_M } from '../src/core/spawnclear.js';
import { createRng } from '../src/core/rng.js';
import { createVehicle } from '../src/entities/vehicle.js';
import { createTraffic } from '../src/systems/traffic.js';
import { createParkedCars } from '../src/systems/parked.js';
import { createSession } from '../src/systems/session.js';
import { createMiamiCity } from '../src/world/miami.js';
import { createCollisionWorld, fillCollision, attachLotCollision } from '../src/world/collision.js';
import { loadProgress, saveProgress } from '../src/core/save.js';
import { buildSession } from '../src/core/garage.js';

const DT = 1 / 60;
const deg = (d) => (d * Math.PI) / 180;

test('viewcheck: the player\'s cone without a camera, the camera\'s picture with one', () => {
  const g = { player: { x: 0, z: 0, heading: 0 } };
  assert.equal(inView(g, 100, 0), true, 'straight ahead');
  assert.equal(inView(g, -100, 0), false, 'behind');
  assert.equal(inView(g, 100 * Math.cos(deg(60)), 100 * Math.sin(deg(60))), true, '60 deg off');
  assert.equal(inView(g, 100 * Math.cos(deg(100)), 100 * Math.sin(deg(100))), false, '100 deg off');
  assert.equal(inView(g, VIEW_FAR_M + 5, 0), false, 'past the drawn distance');
  assert.equal(inView(g, -(VIEW_NEAR_M - 2), 0), true, 'right behind counts as seen (the camera turns fast)');
  // a camera looking down +z (three.js: forward is minus the matrix's third column)
  const cam = { position: { x: 0, y: 2, z: 0 }, fov: 50, aspect: 2.2, matrixWorld: { elements: new Array(16).fill(0) } };
  cam.matrixWorld.elements[8] = 0; cam.matrixWorld.elements[10] = -1;
  const gc = { player: { x: 0, z: 0, heading: 0 }, camera: cam };
  assert.equal(inView(gc, 0, 120), true, 'in the camera picture');
  assert.equal(inView(gc, 120, 0), false, 'the player\'s heading no longer decides');
  // a line blocked by a building: not seen
  assert.equal(seenClear(gc, 0, 120, () => false), false);
  assert.equal(seenClear(gc, 0, 120, () => true), true);
});

test('spawnclear: heading boxes, the spot check and the start clear', () => {
  assert.equal(boxesOverlap(0, 0, 0, 2.3, 0.95, 4, 0, 0, 2.3, 0.95), true, 'nose to tail inside 4.6 m');
  assert.equal(boxesOverlap(0, 0, 0, 2.3, 0.95, 5, 0, 0, 2.3, 0.95), false);
  assert.equal(boxesOverlap(0, 0, 0, 2.3, 0.95, 0, 1.8, 0, 2.3, 0.95), true, 'side by side 1.8 m apart');
  assert.equal(boxesOverlap(0, 0, 0, 2.3, 0.95, 0, 2.2, 0, 2.3, 0.95), false);
  assert.equal(boxesOverlap(0, 0, 0, 2.3, 0.95, 0, 2.6, Math.PI / 2, 2.3, 0.95), true, 'a car across the other one');
  const pv = createVehicle('sedan', 0, 0, 0, createRng(1));
  const beside = createVehicle('suv', 0, 2.4, 0, createRng(2));
  const across = createVehicle('compact', 3, -1, 1, createRng(3));
  const mine = createVehicle('muscle', 0, -2.4, 0, createRng(4));
  mine.garageEntry = {};
  const far = createVehicle('van', 0, 9, 0, createRng(5));
  const g = { vehicles: [pv, beside, across, mine, far] };
  assert.ok(carOnSpot(g, 0, 2.4, 0, 2.3, 0.95, 0.6, beside) === pv, 'the spot beside the player is taken');
  assert.ok(carOnSpot(g, 0, 20, 0, 2.3, 0.95) === null);
  const gone = [];
  const n = clearAroundCar(g, pv, (v) => { gone.push(v); g.vehicles.splice(g.vehicles.indexOf(v), 1); }, START_SAFE_M);
  assert.equal(n, 2);
  assert.deepEqual(gone.map((v) => v.spec.id).sort(), ['compact', 'suv']);
  assert.ok(g.vehicles.includes(mine), 'the player\'s own saved car stays');
  assert.ok(g.vehicles.includes(far), 'a car 9 m off stays');
});

// The beach region with its full collision, a game wired like the real one.
const beachData = JSON.parse(fs.readFileSync(new URL('../src/world/data/miami-beach.json', import.meta.url), 'utf8'));
const beach = createMiamiCity(beachData, { region: 'miami-beach' });
const beachCol = createCollisionWorld();
fillCollision(beach, beachCol);
const lotLayer = attachLotCollision(beach, beachCol);
for (const l of beach.lots) lotLayer.prepare(l.x0, l.z0, l.x1, l.z1);

function world() {
  const sp = beach.startView ? beach.startView.spawn : beach.spawn;
  const log = [];
  const game = {
    city: beach, collision: beachCol, rng: createRng(11), vehicles: [], actors: [], time: 0, clock: 13, quality: 1,
    scene: { add() {} }, events: { emit() {}, on() {} },
    player: { x: sp.x, z: sp.z, y: 0, heading: sp.heading || 0, vehicle: null },
    addVehicle(v) { this.vehicles.push(v); log.push({ add: true, v }); },
    removeVehicle(v) { log.push({ add: false, v }); v.removed = true; const i = this.vehicles.indexOf(v); if (i >= 0) this.vehicles.splice(i, 1); },
  };
  return { game, log };
}

// Drives the player along the city's streets (straight on, turning at the
// ends) at `speed` m/s for `s` seconds, calling `step` each fixed step.
function drive(game, s, speed, step) {
  const c = game.city, N = c.nodes;
  let e = c.edges.find((q) => !q.ped && q.length > 150), from = e.a, t = 0;
  for (let i = 0; i < s * 60; i++) {
    t += speed * DT;
    if (t > e.length) {
      const to = e.a === from ? e.b : e.a;
      const next = c.edges.filter((q) => q !== e && !q.ped && (q.a === to || q.b === to) && q.length > 20);
      if (next.length) { e = next[(i >> 4) % next.length]; from = to; } else from = to;
      t = 0;
    }
    const a = N[from], b = N[e.a === from ? e.b : e.a];
    const ux = (b.x - a.x) / e.length, uz = (b.z - a.z) / e.length;
    game.player.x = a.x + ux * t;
    game.player.z = a.z + uz * t;
    game.player.heading = Math.atan2(uz, ux);
    game.time += DT;
    step(i);
  }
}

const seenBy = (game, v) => seenClear(game, v.x, v.z, (x0, z0, x1, z1) => beachCol.lineClear(x0, z0, x1, z1), 3);

test('traffic: no car is made or taken away where the player sees it (90 s drive at 15 m/s)', () => {
  const { game, log } = world();
  const traffic = createTraffic(game, { max: 14 });
  let made = 0, gone = 0;
  const bad = [];
  drive(game, 90, 15, () => {
    const from = log.length;
    traffic.fixedUpdate(DT);
    for (let k = from; k < log.length; k++) {
      const { add, v } = log[k];
      if (!v.traffic && add) continue;
      if (add) made++; else gone++;
      if (seenBy(game, v)) bad.push((add ? 'made ' : 'taken ') + v.spec.id + ' ' + Math.hypot(v.x - game.player.x, v.z - game.player.z).toFixed(0) + ' m');
    }
    log.length = 0;
  });
  assert.ok(made >= 14, 'traffic keeps coming (' + made + ' made)');
  assert.ok(gone >= 3, 'and going (' + gone + ' taken away)');
  assert.deepEqual(bad, [], 'every one out of sight');
});

test('traffic: a new car never stands on another vehicle', () => {
  const { game, log } = world();
  const traffic = createTraffic(game, { max: 14 });
  const bad = [];
  drive(game, 60, 12, () => {
    const from = log.length;
    traffic.fixedUpdate(DT);
    for (let k = from; k < log.length; k++) {
      const { add, v } = log[k];
      if (!add) continue;
      const o = carOnSpot(game, v.x, v.z, v.heading, v.spec.length / 2, v.spec.width / 2, 0.3, v);
      if (o) bad.push(v.spec.id + ' on ' + o.spec.id);
    }
    log.length = 0;
  });
  assert.deepEqual(bad, []);
});

test('parked cars: after the start fill none is made or taken away in sight, and none on a vehicle', () => {
  const { game, log } = world();
  // The player's car stands in the start street; a moving car beside it.
  const sp = game.player;
  const pv = createVehicle('sedan', sp.x, sp.z, sp.heading, createRng(3));
  pv.driver = 'player';
  game.vehicles.push(pv);
  game.player.vehicle = pv;
  const parked = createParkedCars(game);
  let made = 0;
  const overlap = [];
  const bad = [];
  drive(game, 80, 14, (i) => {
    pv.x = game.player.x; pv.z = game.player.z; pv.heading = game.player.heading;
    const from = log.length;
    parked.fixedUpdate(DT);
    for (let k = from; k < log.length; k++) {
      const { add, v } = log[k];
      if (add) {
        const o = carOnSpot(game, v.x, v.z, v.heading, v.spec.length / 2, v.spec.width / 2, 0, v);
        if (o) overlap.push(v.spec.id + ' on ' + o.spec.id);
      }
      if (i < 120) continue; // the start fill, before play shows anything
      if (add) made++;
      if (seenBy(game, v)) bad.push((add ? 'made ' : 'taken ') + v.spec.id + ' ' + Math.hypot(v.x - game.player.x, v.z - game.player.z).toFixed(0) + ' m');
    }
    log.length = 0;
  });
  assert.ok(made >= 10, 'parked cars keep filling the curbs out of sight (' + made + ')');
  assert.deepEqual(bad, [], 'every one out of sight');
  assert.deepEqual(overlap, [], 'never on another vehicle');
});

// --- Starts ---------------------------------------------------------------
const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};
function startGame(store) {
  const g = {
    city: { map: 'miami', nodes: [], edges: [], spawn: { x: 0, z: 0, heading: 0 }, cut: { x0: -5000, z0: -5000, x1: 5000, z1: 5000 }, isGround: () => true, isLand: () => true },
    collision: { resolveCircle: () => ({ hit: false }) },
    progress: loadProgress(store), vehicles: [], rng: createRng(7), time: 0,
    events: { on() {}, emit() {} },
    player: { mode: 'car', x: 0, z: 0, heading: 0, vehicle: null, walker: { x: 0, z: 0 } },
    setPlayerMode(m) { this.player.mode = m; },
    findRescueSpot(x, z, out) { out.x = x; out.z = z; return out; },
    addVehicle(v) { this.vehicles.push(v); },
    removeVehicle(v) { v.removed = true; this.vehicles = this.vehicles.filter((o) => o !== v); },
    enterVehicle(v) { v.driver = 'player'; this.player.vehicle = v; this.player.mode = v.kind; },
  };
  return g;
}

test('Continue in a car: the cars stuck on either side of it are cleared and the quiet start runs', () => {
  const store = memory();
  const p = loadProgress(store);
  const saved = createVehicle('sedan', 1200, -300, 0, createRng(2));
  p.session = buildSession({ mode: 'car' }, saved, [], 'miami');
  saveProgress(store, p);
  const g = startGame(store);
  // Traffic and parked cars round the saved spot, right against it.
  const left = createVehicle('suv', 1200, -302.1, 0, createRng(3));
  left.traffic = true;
  const right = createVehicle('compact', 1201, -298, 0, createRng(4));
  right.parked = true;
  const ahead = createVehicle('taxi', 1240, -300, 0, createRng(5));
  ahead.traffic = true;
  g.vehicles.push(left, right, ahead);
  const s = createSession(g, store);
  assert.equal(s.continueSaved(), true);
  const pv = g.player.vehicle;
  assert.ok(pv && Math.abs(pv.x - 1200) < 1, 'back in the saved car');
  for (const o of g.vehicles) {
    if (o === pv) continue;
    assert.equal(boxesOverlap(pv.x, pv.z, pv.heading, pv.spec.length / 2 + START_SAFE_M, pv.spec.width / 2 + START_SAFE_M, o.x, o.z, o.heading, o.spec.length / 2, o.spec.width / 2), false, o.spec.id + ' still against the player');
  }
  assert.ok(left.removed && right.removed, 'the cars on both sides are gone');
  assert.ok(ahead.removed, 'a car 40 m ahead in the player\'s lane is gone (owner 2026-12-10: the street ahead is open)');
  assert.ok(g.quietUntil > g.time, 'the quiet start runs on Continue');
});

test('New game from the menu: the start spot is cleared too', () => {
  const store = memory();
  const g = startGame(store);
  const stuck = createVehicle('van', 1, 2.2, 0, createRng(6));
  stuck.traffic = true;
  g.vehicles.push(stuck);
  const s = createSession(g, store);
  s.newGame();
  assert.ok(stuck.removed, 'the van on the start spot is gone');
  assert.ok(g.quietUntil > g.time);
});

test('traffic keepOff: no car is made in a kept-off place, and one that drives in is taken away out of sight only', () => {
  const { game, log } = world();
  const traffic = createTraffic(game, { max: 14 });
  // Kept off: every other 150 m band of the map (a mission's own streets, systems/storyslice.js).
  const off = (x, z) => (Math.floor(z / 150) & 1) === 0;
  traffic.keepOff(off);
  let made = 0, inside = 0;
  const bad = [];
  drive(game, 90, 15, () => {
    const from = log.length;
    traffic.fixedUpdate(DT);
    for (let k = from; k < log.length; k++) {
      const { add, v } = log[k];
      if (!v.traffic && add) continue;
      if (add) { made++; if (off(v.x, v.z)) bad.push('made inside'); } else if (seenBy(game, v)) bad.push('taken in sight');
    }
    log.length = 0;
    for (const v of traffic.cars) if (!v.removed && off(v.x, v.z) && !seenBy(game, v)) inside++;
  });
  assert.ok(made >= 8, 'traffic still comes elsewhere (' + made + ' made)');
  assert.deepEqual(bad, []);
  // A car that has just driven in is gone within the sweep's quarter second: never more than a few car-steps in all.
  assert.ok(inside <= made * 20, 'unseen cars do not stay inside (' + inside + ' car-steps)');
  traffic.keepOff(null);
  drive(game, 5, 15, () => traffic.fixedUpdate(DT));
});
