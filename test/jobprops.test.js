// What a South Beach job shows besides its rings (systems/jobs.js): the
// delivery's package, the taxi fare at the curb and the race rival's car.
// The state runs here with a fake game (no scene: nothing is drawn).
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { planFronts } from '../src/world/sbfronts.js';
import { buildJobs, FARE_SIDE, RIVAL_LEAD } from '../src/world/sbjobs.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { COUNTDOWN, RIVAL_LAUNCH, rivalLine, rivalDist, rivalAt } from '../src/core/jobs.js';
import { createJobs, FARE_WAIT, PROPS_TIME } from '../src/systems/jobs.js';

const DT = 1 / 60;
const city = regionCity('south-beach');
if (!city.fronts) city.fronts = planFronts(city);
const jobs = buildJobs(city);
const byId = Object.fromEntries(jobs.map((j) => [j.id, j]));

function fakeGame(mode = 'car') {
  const events = createEvents();
  const car = { kind: 'car', x: 0, z: 0, y: 0, heading: 0, speed: 0, vx: 0, vz: 0 };
  const game = {
    city, events, progress: defaultProgress(), time: 0, toasts: [], vehicles: [car],
    player: { x: 0, z: 0, heading: 0, mode, vehicle: mode === 'car' ? car : null },
    hud: { toast: (t) => game.toasts.push(t) },
    police: { heat: { level: 0, points: 0, ceiling: 4 } },
    addVehicle: (v) => { game.vehicles.push(v); return v; },
    removeVehicle: (v) => { v.removed = true; },
  };
  return game;
}
const put = (game, x, z, speed = 0) => { const v = game.player.vehicle; if (v) { v.x = x; v.z = z; v.speed = speed; } game.player.x = x; game.player.z = z; };
const tick = (sys, n = 1) => { for (let i = 0; i < n; i++) sys.fixedUpdate(DT); };

test('rival line: lengths add up, the pace reaches the end on its time, never past it', () => {
  const line = rivalLine([{ x: 0, z: 0 }, { x: 100, z: 0 }, { x: 100, z: 50 }]);
  assert.equal(line.total, 150);
  assert.equal(rivalDist(line, 0, 30), 0);
  assert.equal(rivalDist(line, -1, 30), 0);
  assert.ok(Math.abs(rivalDist(line, 30, 30) - 150) < 1e-9);
  assert.equal(rivalDist(line, 99, 30), 150);
  // A standing start: slower in the first seconds than later, and never backward.
  let last = 0;
  for (let t = 0; t <= 30; t += 0.25) { const d = rivalDist(line, t, 30); assert.ok(d >= last); last = d; }
  assert.ok(rivalDist(line, RIVAL_LAUNCH / 2, 30) < rivalDist(line, RIVAL_LAUNCH, 30) / 2 + 1e-9);
  const o = { x: 0, z: 0, heading: 0 };
  rivalAt(line, 50, o);
  assert.deepEqual([o.x, o.z, o.heading], [50, 0, 0]);
  rivalAt(line, 125, o);
  assert.deepEqual([o.x, o.z], [100, 25]);
  assert.ok(Math.abs(o.heading - Math.PI / 2) < 1e-9, 'heading increases turning toward +z');
  rivalAt(line, 999, o);
  assert.deepEqual([o.x, o.z], [100, 50]);
  assert.ok(Math.abs(o.heading - Math.PI / 2) < 1e-9, 'keeps its heading at the end');
});

test('race: the rival line stays on the roadway from the grid to the finish and takes the silver time', () => {
  const r = byId.race;
  assert.ok(r.rival.length >= 8);
  assert.equal(r.rivalTime, r.medalTimes.silver);
  assert.ok(Math.abs(Math.hypot(r.rival[0].x - r.start.x, r.rival[0].z - r.start.z) - RIVAL_LEAD) < 0.2, 'the line begins behind the start (the grid place is beside the player)');
  const line = rivalLine(r.rival), o = { x: 0, z: 0, heading: 0 };
  assert.ok(Math.abs(line.total - RIVAL_LEAD - r.meters) < 80, line.total + ' m against ' + r.meters);
  let off = 0, n = 0;
  for (let d = 0; d <= line.total; d += 5) { rivalAt(line, d, o); n++; if (!city.onRoad(o.x, o.z)) off++; }
  assert.equal(off, 0, off + ' of ' + n + ' points off the road');
  const end = r.stages[r.stages.length - 1];
  rivalAt(line, line.total, o);
  assert.ok(Math.hypot(o.x - end.x, o.z - end.z) < end.r, 'ends in the finish ring');
});

test('race in the system: the rival waits through the countdown, runs, and the result says who was first', () => {
  const game = fakeGame();
  const sys = createJobs(game);
  const r = byId.race;
  put(game, r.start.x, r.start.z);
  assert.equal(sys.start('race').ok, true);
  assert.equal(sys.rival.state, 'grid');
  const x0 = sys.rival.car.x, z0 = sys.rival.car.z;
  tick(sys, Math.ceil(COUNTDOWN / DT) - 5);
  assert.deepEqual([sys.rival.car.x, sys.rival.car.z], [x0, z0], 'stands during the countdown');
  tick(sys, 10);
  assert.equal(sys.rival.state, 'run');
  tick(sys, 300);
  assert.ok(sys.rival.d > 20 && sys.rival.car.speed > 5, 'under way: ' + sys.rival.d);
  // The player takes every checkpoint at once: first home.
  for (const s of r.stages) { put(game, s.x, s.z, 15); tick(sys, 2); }
  assert.equal(sys.active, null);
  assert.equal(sys.lastResult.rival, 'won');
  assert.equal(sys.rival.state, 'run', 'the rival drives on after the finish');
  tick(sys, Math.ceil(PROPS_TIME / DT) + 2);
  assert.equal(sys.rival.state, '', 'and is gone with the result');

  // Second run: the player waits, the rival gets home first and the game says so.
  put(game, r.start.x, r.start.z, 0);
  assert.equal(sys.start('race').ok, true);
  assert.equal(sys.rival.d, 0);
  tick(sys, Math.ceil((COUNTDOWN + r.rivalTime) / DT) + 5);
  assert.equal(sys.rival.state, 'done');
  assert.ok(game.toasts.includes('The rival finished first'));
  for (const s of r.stages) { put(game, s.x, s.z, 15); tick(sys, 2); }
  assert.equal(sys.lastResult.ok, true);
  assert.equal(sys.lastResult.rival, 'lost');
});

test('taxi: the fare waits at the curb beside the pickup, walks to the stopped car, rides, and gets out at the drop', () => {
  const t = byId.taxi, pick = t.stages[0];
  assert.ok(Math.abs(Math.hypot(t.fare.x - pick.x, t.fare.z - pick.z) - FARE_SIDE) < 0.2);
  assert.ok(!city.inBuilding(t.fare.x, t.fare.z));
  const game = fakeGame();
  const sys = createJobs(game);
  assert.equal(sys.fare.state, '');
  put(game, t.start.x, t.start.z);
  sys.start('taxi');
  assert.equal(sys.fare.state, 'wait');
  const w = sys.fare.walker;
  assert.deepEqual([w.x, w.z], [t.fare.x, t.fare.z]);
  // Faces the lane.
  assert.ok(Math.cos(w.heading) * (pick.x - w.x) + Math.sin(w.heading) * (pick.z - w.z) > FARE_SIDE - 0.3);
  tick(sys, 30);
  assert.equal(sys.fare.state, 'wait');
  put(game, pick.x, pick.z);
  tick(sys, 2);
  assert.equal(sys.fare.state, 'walk');
  let n = 0;
  while (sys.fare.state === 'walk' && n < FARE_WAIT / DT + 5) { tick(sys); n++; }
  assert.equal(sys.fare.state, 'in');
  assert.ok(n * DT < 2 && Math.hypot(w.x - pick.x, w.z - pick.z) < 2, 'walked to the car in ' + (n * DT).toFixed(2) + ' s');
  const drop = t.stages[1];
  put(game, drop.x, drop.z);
  tick(sys, 2);
  assert.equal(sys.active, null);
  assert.equal(sys.fare.state, 'out');
  const d = Math.hypot(w.x - drop.x, w.z - drop.z);
  assert.ok(d > 1.5 && d < 2.5, 'beside the car: ' + d);
  tick(sys, Math.ceil(PROPS_TIME / DT) + 2);
  assert.equal(sys.fare.state, '');
});

test('taxi: a car that drives off leaves the fare behind without a hang; a quit clears everything', () => {
  const game = fakeGame();
  const sys = createJobs(game);
  const t = byId.taxi;
  put(game, t.start.x, t.start.z);
  sys.start('taxi');
  put(game, t.stages[0].x, t.stages[0].z);
  tick(sys, 2);
  put(game, t.stages[0].x + 200, t.stages[0].z);
  tick(sys, Math.ceil(FARE_WAIT / DT) + 2);
  assert.equal(sys.fare.state, 'in');
  sys.abort();
  assert.equal(sys.fare.state, '');
});

test('delivery: the package is carried from the start and set down at the door, on foot and by car', () => {
  const d = byId.delivery, goal = d.stages[0];
  for (const mode of ['foot', 'car']) {
    const game = fakeGame(mode);
    const sys = createJobs(game);
    assert.equal(sys.parcel.state, '');
    put(game, d.start.x, d.start.z);
    sys.start('delivery');
    assert.equal(sys.parcel.state, 'carried', mode);
    tick(sys, 30);
    put(game, goal.x, goal.z);
    tick(sys, 2);
    assert.equal(sys.active, null);
    assert.equal(sys.parcel.state, 'dropped', mode);
    const far = Math.hypot(sys.parcel.x - goal.x, sys.parcel.z - goal.z);
    assert.ok(far > 0.5 && far < 2, mode + ': set down ' + far + ' m from the player');
    tick(sys, Math.ceil(PROPS_TIME / DT) + 2);
    assert.equal(sys.parcel.state, '');
    // A job that fails leaves no package behind.
    put(game, d.start.x, d.start.z);
    sys.start('delivery');
    sys.abort();
    assert.equal(sys.parcel.state, '');
  }
  // No other job carries one.
  const game = fakeGame();
  const sys = createJobs(game);
  put(game, byId.taxi.start.x, byId.taxi.start.z);
  sys.start('taxi');
  assert.equal(sys.parcel.state, '');
  assert.equal(sys.rival.state, '');
});
