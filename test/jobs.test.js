// D5 South Beach jobs (docs/DESIGN_SB.md "D5"): the six jobs' places on the
// real map, each job's stages and fail paths, the pay table, best times,
// the photo rule, and the system run with a fake game (no scene, no DOM).
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { regionFor } from '../src/world/regions.js';
import { planFronts } from '../src/world/sbfronts.js';
import { buildJobs, jobLandmarks, junction, drivePath } from '../src/world/sbjobs.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress, sanitizeProgress } from '../src/core/save.js';
import { JOB_PAY } from '../src/core/wallet.js';
import {
  JOB_IDS, MAX_JOB_TIME, COUNTDOWN, OUT_OF_CAR_TIME, PHOTO_DIST, bestKey, jobPay, jobMedal, startBlock, checkJob,
  TRAVEL_LIMIT, createJobRun, stepJobRun, addShot, objectiveText, recordJob, aligned, photoMiss, landmarkInView,
} from '../src/core/jobs.js';
import { createJobs } from '../src/systems/jobs.js';
import { jobList, jobTypeWord } from '../src/core/phone.js';

const DT = 1 / 60;
const city = regionCity('south-beach');
if (!city.fronts) city.fronts = planFronts(city);
const jobs = buildJobs(city);
const byId = Object.fromEntries(jobs.map((j) => [j.id, j]));
const crop = regionFor('south-beach').crop;

test('six jobs on the South Beach map, well formed, each inside 3 minutes and inside the crop', () => {
  assert.deepEqual(jobs.map((j) => j.id), JOB_IDS);
  for (const j of jobs) {
    assert.equal(checkJob(j), '', j.id);
    assert.ok(j.limit <= MAX_JOB_TIME && j.par < j.limit, j.id);
    const pts = [j.start, ...j.stages.filter((s) => s.x !== undefined)];
    for (const p of pts) assert.ok(p.x > crop.x0 + 20 && p.x < crop.x1 - 20 && p.z > crop.z0 + 20 && p.z < crop.z1 - 20, `${j.id} ${p.x},${p.z}`);
    assert.ok(!city.inBuilding(j.start.x, j.start.z), j.id + ' start in a building');
  }
  assert.deepEqual(buildJobs(regionCity('miami-downtown')), [], 'no jobs on another map');
});

test('all six jobs build from a city without planned fronts (scripts, node models), at the same places', () => {
  const bare = { ...city, fronts: undefined };
  const again = buildJobs(bare);
  assert.deepEqual(again.map((j) => j.id), JOB_IDS);
  for (const j of again) assert.deepEqual(j, byId[j.id], j.id + ' is the same job the game builds');
  assert.equal(bare.fronts, undefined, 'the city is not changed');
  // Each front job stands at the front it names, not at a stand-in.
  const marks = Object.fromEntries(jobLandmarks(city).map((m) => [m.id, m]));
  const near = (p, id, r) => assert.ok(marks[id] && Math.hypot(p.x - marks[id].x, p.z - marks[id].z) < r, `${id} within ${r} m`);
  near(byId.valet.car, 'coral-crown-hotel', 25);
  near(byId.delivery.start, 'sunrise-cafe', 12);
  near(byId.delivery.stages[0], 'hotel-seabreak', 12);
  assert.deepEqual(byId.photo.stages[0].targets, ['parkside-hotel', 'seashell-hotel', 'coral-crown-hotel']);
});

test('places: car jobs start and end on the roadway, door jobs off it, starts apart', () => {
  for (const id of ['taxi', 'race', 'getaway']) {
    const j = byId[id];
    assert.ok(city.onRoad(j.start.x, j.start.z), id + ' start on the road');
    for (const s of j.stages) assert.ok(city.onRoad(s.x, s.z), id + ' stage on the road');
  }
  assert.equal(city.streetAt(byId.taxi.start.x, byId.taxi.start.z).name, 'Collins Avenue');
  assert.equal(city.streetAt(byId.race.start.x, byId.race.start.z).name, 'Ocean Drive');
  assert.equal(city.streetAt(byId.valet.car.x, byId.valet.car.z).name, 'Ocean Drive');
  for (const b of byId.valet.bays) assert.ok(!city.inBuilding(b.x, b.z));
  assert.ok(byId.valet.bays.length >= 3, 'spare bays');
  for (const id of ['delivery', 'photo']) assert.ok(!city.onRoad(byId[id].start.x, byId[id].start.z), id + ' start on the sidewalk');
  const d = byId.delivery.stages[0];
  assert.ok(!city.inBuilding(d.x, d.z));
  // Every start 25 m or more from the others and from the two activity starts.
  const starts = jobs.map((j) => j.start).concat(city.courses.map((c) => c.start));
  for (let i = 0; i < starts.length; i++) for (let k = i + 1; k < starts.length; k++) assert.ok(Math.hypot(starts[i].x - starts[k].x, starts[i].z - starts[k].z) > 25, i + ' ' + k);
});

test('race: checkpoints run down Ocean Drive and back up Collins, medal times in order', () => {
  const r = byId.race;
  assert.ok(r.stages.length >= 8 && r.meters > 900 && r.meters < 1600, r.meters + ' m');
  const names = r.stages.map((s) => city.edgesNear(s.x, s.z, 20, []).map((e) => city.edges[e].name));
  assert.ok(names.slice(0, 4).every((n) => n.includes('Ocean Drive')));
  assert.ok(names.slice(-4).every((n) => n.includes('Collins Avenue')));
  for (let i = 1; i < r.stages.length; i++) assert.ok(Math.hypot(r.stages[i].x - r.stages[i - 1].x, r.stages[i].z - r.stages[i - 1].z) > 40);
  assert.ok(r.medalTimes.gold < r.medalTimes.silver && r.medalTimes.silver < r.medalTimes.bronze && r.medalTimes.bronze < r.limit);
  assert.equal(jobMedal(r, r.medalTimes.gold), 'gold');
  assert.equal(jobMedal(r, r.medalTimes.bronze + 1), null);
  // The legal drive exists (Ocean Drive is one way south).
  const a = junction(city, 'Ocean Drive', '14th Street'), b = junction(city, 'Ocean Drive', '10th Street');
  assert.ok(drivePath(city, a, b).length > 2);
  assert.ok(drivePath(city, b, a).length !== drivePath(city, a, b).length || drivePath(city, b, a).length === 0, 'not straight back up the one way');
});

test('photo hunt: three named fronts from the landmark list, each seen from its ring and not from behind', () => {
  const p = byId.photo;
  const marks = jobLandmarks(city);
  assert.ok(marks.length > 20);
  assert.deepEqual(p.marks.map((m) => m.name), ['Parkside Hotel', 'Seashell Hotel', 'Coral Crown Hotel']);
  const blocked = (x, z) => city.inBuilding(x, z);
  for (const m of p.marks) {
    assert.ok(marks.some((k) => k.id === m.id));
    assert.ok(!city.onRoad(m.view.x, m.view.z) && !city.inBuilding(m.view.x, m.view.z), m.name + ': the ring is off the roadway');
    // Standing in the ring and facing the front: in the photo.
    const cam = { x: m.view.x, z: m.view.z, fx: -m.nx, fz: -m.nz, half: 0.6 };
    assert.equal(photoMiss(cam, m, blocked), '', m.name);
    assert.equal(landmarkInView(cam, p.marks, blocked).id, m.id);
    // Facing away, too far, from behind the face, and with a wall in the way.
    assert.equal(photoMiss({ ...cam, fx: m.nx, fz: m.nz }, m, blocked), 'side');
    assert.equal(photoMiss({ ...cam, x: m.x + m.nx * (PHOTO_DIST + 5), z: m.z + m.nz * (PHOTO_DIST + 5) }, m, null), 'far');
    assert.equal(photoMiss({ ...cam, x: m.x - m.nx * 6, z: m.z - m.nz * 6, fx: m.nx, fz: m.nz }, m, null), 'behind');
    assert.equal(photoMiss(cam, m, () => true), 'hidden');
  }
  // A narrow view (zoom) must point closer to the middle.
  const m = p.marks[0];
  const off = { x: m.view.x, z: m.view.z, fx: -m.nx * Math.cos(0.4) - m.nz * Math.sin(0.4), fz: -m.nz * Math.cos(0.4) + m.nx * Math.sin(0.4), half: 0.6 };
  assert.equal(photoMiss(off, m, null), '');
  assert.equal(photoMiss({ ...off, half: 0.25 }, m, null), 'side');
});

test('pay: inside JOB_PAY, top at par, least at the limit, hits cost, never under the least', () => {
  for (const j of jobs) {
    assert.equal(jobPay(j, j.par, 0), JOB_PAY.max, j.id);
    assert.equal(jobPay(j, j.par - 10, 0), JOB_PAY.max);
    assert.equal(jobPay(j, j.limit, 0), JOB_PAY.min);
    const mid = jobPay(j, (j.par + j.limit) / 2, 0);
    assert.ok(mid > JOB_PAY.min && mid < JOB_PAY.max && mid % 10 === 0);
    assert.ok(jobPay(j, j.par, 1) < JOB_PAY.max);
    assert.equal(jobPay(j, j.limit, 9), JOB_PAY.min);
  }
});

test('start rules: a car job says so on foot, one job at a time, getaway needs the police', () => {
  assert.equal(startBlock(byId.valet, { mode: 'foot' }), '');
  assert.match(startBlock(byId.taxi, { mode: 'foot' }), /needs a car/);
  assert.match(startBlock(byId.race, { mode: 'boat' }), /needs a car/);
  assert.equal(startBlock(byId.race, { mode: 'car' }), '');
  assert.match(startBlock(byId.race, { mode: 'car', busy: 'Deco Loop' }), /Finish or quit Deco Loop/);
  assert.match(startBlock(byId.getaway, { mode: 'car', policeOff: true }), /needs the police/);
  assert.match(startBlock(undefined, { mode: 'car' }), /No such job/);
});

const facts = (o) => ({ x: 0, z: 0, speed: 0, heading: 0, mode: 'car', inJobCar: false, carGone: false, heat: 0, busted: false, ...o });
const stepN = (run, def, f, n) => { let last = null; for (let i = 0; i < n; i++) { const w = stepJobRun(run, def, DT, f); if (w) last = w; if (w === 'done' || w === 'fail') break; } return last; };

test('valet run: board, park straight and stopped, three hits fail, leaving the car fails', () => {
  const v = byId.valet, park = v.stages[1];
  let run = createJobRun(v);
  assert.equal(run.phase, 'run');
  assert.equal(objectiveText(v, run), 'Get in the guest\'s convertible');
  assert.equal(stepN(run, v, facts({ mode: 'foot', x: v.start.x, z: v.start.z }), 60), null);
  assert.equal(stepJobRun(run, v, DT, facts({ inJobCar: true })), 'stage');
  // In the bay but rolling, then across the bay: not parked.
  assert.equal(stepN(run, v, facts({ inJobCar: true, x: park.x, z: park.z, heading: park.heading, speed: 3 }), 30), null);
  assert.equal(stepN(run, v, facts({ inJobCar: true, x: park.x, z: park.z, heading: park.heading + Math.PI / 2 }), 30), null);
  assert.equal(stepN(run, v, facts({ inJobCar: true, x: park.x + 1, z: park.z, heading: park.heading + Math.PI }), 5), 'done');
  assert.ok(run.time > 1 && run.pay === JOB_PAY.max);
  assert.ok(aligned(0.1, Math.PI) && !aligned(1.2, 0));
  // Hits.
  run = createJobRun(v);
  stepJobRun(run, v, DT, facts({ inJobCar: true }));
  run.hits = 2;
  assert.equal(stepJobRun(run, v, DT, facts({ inJobCar: true })), null);
  run.hits = 3;
  assert.equal(stepJobRun(run, v, DT, facts({ inJobCar: true })), 'fail');
  assert.match(run.msg, /too damaged/);
  // Out of the guest's car too long.
  run = createJobRun(v);
  stepJobRun(run, v, DT, facts({ inJobCar: true }));
  assert.equal(stepN(run, v, facts({ mode: 'foot' }), Math.ceil(OUT_OF_CAR_TIME / DT) + 2), 'fail');
  assert.match(run.msg, /left the guest/);
  // The car wrecked or taken away.
  run = createJobRun(v);
  assert.equal(stepJobRun(run, v, DT, facts({ carGone: true })), 'fail');
});

test('delivery run: on foot or by car, in time or out of time', () => {
  const d = byId.delivery, drop = d.stages[0];
  let run = createJobRun(d);
  assert.equal(stepN(run, d, facts({ mode: 'foot', x: d.start.x, z: d.start.z }), 600), null);
  assert.equal(stepJobRun(run, d, DT, facts({ mode: 'foot', x: drop.x, z: drop.z })), 'done');
  assert.ok(run.pay >= JOB_PAY.min && run.pay <= JOB_PAY.max);
  run = createJobRun(d);
  assert.equal(stepJobRun(run, d, DT, facts({ mode: 'car', x: drop.x + 2, z: drop.z, speed: 9 })), 'done');
  run = createJobRun(d);
  assert.equal(stepN(run, d, facts({ mode: 'foot', x: d.start.x, z: d.start.z }), Math.ceil(d.limit / DT) + 2), 'fail');
  assert.equal(run.msg, 'Out of time');
  assert.equal(run.phase, 'failed');
  assert.equal(stepJobRun(run, d, DT, facts({ x: drop.x, z: drop.z })), null, 'a failed run stays failed');
});

test('taxi run: started away leads to the start first, stops must be stops, leaving the car fails', () => {
  const t = byId.taxi, [pick, drop] = t.stages;
  const run = createJobRun(t, true);
  assert.equal(run.phase, 'travel');
  assert.match(objectiveText(t, run), /Go to the start in a car/);
  assert.equal(stepN(run, t, facts({ x: t.start.x + 200, z: t.start.z }), 600), null);
  assert.equal(run.elapsed, 0, 'no clock on the way to the start');
  assert.equal(stepJobRun(run, t, DT, facts({ mode: 'foot', x: t.start.x, z: t.start.z })), null, 'on foot at the start: not yet');
  assert.equal(stepJobRun(run, t, DT, facts({ x: t.start.x, z: t.start.z })), 'arrived');
  assert.equal(stepN(run, t, facts({ x: pick.x, z: pick.z, speed: 8 }), 20), null, 'driving through is not a pickup');
  assert.equal(stepJobRun(run, t, DT, facts({ x: pick.x, z: pick.z, speed: 0.4 })), 'stage');
  assert.match(objectiveText(t, run), /16th Street/);
  assert.equal(stepJobRun(run, t, DT, facts({ x: drop.x, z: drop.z, speed: 0.2 })), 'done');
  const r2 = createJobRun(t);
  assert.equal(stepN(r2, t, facts({ mode: 'foot' }), Math.ceil(OUT_OF_CAR_TIME / DT) + 2), 'fail');
  assert.equal(r2.msg, 'You left the car');
});

test('race run: countdown, every checkpoint in order, gold at par, busted fails', () => {
  const r = byId.race;
  const run = createJobRun(r);
  assert.equal(run.phase, 'countdown');
  assert.equal(stepN(run, r, facts({ x: r.stages[0].x, z: r.stages[0].z }), Math.ceil(COUNTDOWN / DT) + 1), 'go');
  assert.equal(run.stage, 0, 'nothing passes during the countdown');
  // The last checkpoint first does nothing.
  const end = r.stages[r.stages.length - 1];
  assert.equal(stepN(run, r, facts({ x: end.x, z: end.z, speed: 15 }), 10), null);
  let what = null;
  for (const s of r.stages) what = stepN(run, r, facts({ x: s.x, z: s.z, speed: 15 }), 60);
  assert.equal(what, 'done');
  assert.equal(run.medal, 'gold');
  const r2 = createJobRun(r);
  stepN(r2, r, facts({}), Math.ceil(COUNTDOWN / DT) + 1);
  assert.equal(stepJobRun(r2, r, DT, facts({ busted: true })), 'fail');
  assert.equal(r2.msg, 'Busted');
});

test('photo run: only wanted fronts count, each once, done at three', () => {
  const p = byId.photo;
  const run = createJobRun(p);
  const f = facts({ mode: 'foot' });
  assert.equal(addShot(run, p, 'news-cafe'), false);
  assert.equal(addShot(run, p, p.marks[0].id), true);
  assert.equal(addShot(run, p, p.marks[0].id), false);
  assert.match(objectiveText(p, run), /1\/3$/);
  assert.equal(stepJobRun(run, p, DT, f), null);
  addShot(run, p, p.marks[1].id);
  addShot(run, p, p.marks[2].id);
  assert.equal(stepJobRun(run, p, DT, f), 'done');
  assert.equal(addShot(run, p, p.marks[0].id), false, 'no shots after the end');
});

test('getaway run: the safe house counts only with the police lost; out of time fails', () => {
  const g = byId.getaway, safe = g.stages[0];
  const run = createJobRun(g);
  assert.equal(stepN(run, g, facts({ x: safe.x, z: safe.z, heat: 2 }), 120), null);
  assert.match(objectiveText(g, run, { heat: 2 }), /Lose the police/);
  assert.match(objectiveText(g, run, { heat: 0 }), /^Reach the safe house/);
  assert.equal(stepN(run, g, facts({ x: safe.x + 100, z: safe.z, heat: 0 }), 60), null);
  assert.equal(stepJobRun(run, g, DT, facts({ x: safe.x, z: safe.z, heat: 0 })), 'done');
  const r2 = createJobRun(g);
  assert.equal(stepN(r2, g, facts({ heat: 2 }), Math.ceil(g.limit / DT) + 2), 'fail');
});

test('best time: saved per job, only a faster run replaces it, survives the save sanitizer', () => {
  const p = defaultProgress();
  assert.deepEqual(recordJob(p, 'valet', 62.5), { newBest: true, best: 62.5 });
  assert.deepEqual(recordJob(p, 'valet', 70), { newBest: false, best: 62.5 });
  assert.deepEqual(recordJob(p, 'valet', 55.25), { newBest: true, best: 55.25 });
  const back = sanitizeProgress(JSON.parse(JSON.stringify(p)));
  assert.equal(back.bestTimes[bestKey('valet')], 55.25);
});

// ---- the system with a fake game ----
function fakeGame() {
  const events = createEvents();
  const progress = defaultProgress();
  const car = { kind: 'car', x: 0, z: 0, heading: 0, speed: 0, vx: 0, vz: 0 };
  const game = {
    city, events, progress, time: 0, toasts: [], vehicles: [car], mapMarkers: [], waypoint: null,
    player: { x: 0, z: 0, mode: 'car', vehicle: car },
    hud: { toast: (t) => game.toasts.push(t) },
    map: {
      addMarker: (m) => game.mapMarkers.push(m), removeMarker: (m) => { const i = game.mapMarkers.indexOf(m); if (i >= 0) game.mapMarkers.splice(i, 1); },
      setWaypoint: (p) => { game.waypoint = p; }, clearWaypoint: () => { game.waypoint = null; },
    },
    police: { heat: { level: 0, points: 0, ceiling: 4 } },
    rng: { next: () => 0.5, range: (a, b) => (a + b) / 2, pick: (a) => a[0], int: (a) => a },
    addVehicle: (v) => { game.vehicles.push(v); return v; },
    removeVehicle: (v) => { v.removed = true; game.vehicles.splice(game.vehicles.indexOf(v), 1); },
    balance: 0,
  };
  game.wallet = { get balance() { return game.balance; }, pay: (n) => { game.balance += n; return n; } };
  return { game, car };
}
const put = (game, x, z, speed = 0) => { const v = game.player.vehicle; if (v) { v.x = x; v.z = z; v.speed = speed; } game.player.x = x; game.player.z = z; };
const tick = (sys, n = 1) => { for (let i = 0; i < n; i++) sys.fixedUpdate(DT); };

test('system: six start markers, the offer in a start zone, taxi from start to pay and a saved best', () => {
  const { game } = fakeGame();
  const sys = createJobs(game);
  assert.equal(sys.list.length, 6);
  assert.equal(game.mapMarkers.length, 6);
  const t = byId.taxi;
  put(game, t.start.x, t.start.z);
  tick(sys, 2);
  assert.equal(sys.offer, 'taxi');
  assert.equal(sys.acceptOffer(), true);
  assert.equal(game.mapMarkers.length, 0, 'start markers hidden during a run');
  assert.equal(sys.active.phase, 'run');
  assert.deepEqual([game.waypoint.x, game.waypoint.z], [t.stages[0].x, t.stages[0].z]);
  assert.equal(sys.start('race').ok, false, 'one at a time');
  tick(sys, 120);
  put(game, t.stages[0].x, t.stages[0].z);
  tick(sys, 2);
  assert.equal(sys.active.stage, 1);
  assert.ok(game.toasts.includes('Fare aboard'));
  events_hit(game, 9);
  put(game, t.stages[1].x, t.stages[1].z);
  tick(sys, 2);
  assert.equal(sys.active, null);
  const r = sys.lastResult;
  assert.ok(r.ok && r.hits === 1 && r.pay < JOB_PAY.max && r.pay >= JOB_PAY.min && r.newBest, JSON.stringify(r));
  assert.equal(game.balance, r.pay, 'paid through the wallet');
  assert.equal(sys.best('taxi'), r.time);
  assert.equal(game.waypoint, null);
  assert.equal(game.mapMarkers.length, 6, 'start markers back');
  // Still in nobody's start zone: no offer; back at the start after leaving: offered again.
  assert.equal(sys.offer, null);
});
function events_hit(game, impact) { game.events.emit('vehicleImpact', game.player.vehicle, impact); }

test('system: started from the phone far away it leads to the start; on foot a car job says why', () => {
  const { game } = fakeGame();
  const sys = createJobs(game);
  game.player.mode = 'foot';
  game.player.vehicle = null;
  const no = sys.start('race');
  assert.equal(no.ok, false);
  assert.match(no.msg, /needs a car/);
  assert.equal(sys.active, null);
  // Delivery works on foot, from anywhere.
  const d = byId.delivery;
  put(game, d.start.x + 300, d.start.z);
  assert.equal(sys.start('delivery').ok, true);
  assert.equal(sys.active.phase, 'travel');
  assert.deepEqual([game.waypoint.x, game.waypoint.z], [d.start.x, d.start.z]);
  tick(sys, 600);
  assert.equal(sys.active.elapsed, 0);
  put(game, d.start.x, d.start.z);
  tick(sys, 1);
  assert.equal(sys.active.phase, 'run');
  // Out of time: failed, nothing paid, RETRY starts it again.
  tick(sys, Math.ceil(d.limit / DT) + 2);
  assert.equal(sys.active, null);
  assert.equal(sys.lastResult.ok, false);
  assert.equal(sys.lastResult.msg, 'Out of time');
  assert.equal(game.balance, 0);
  assert.equal(game.waypoint, null);
  assert.equal(game.mapMarkers.length, 6);
  assert.equal(sys.retry(), true);
  assert.equal(sys.active.id, 'delivery');
  assert.equal(sys.abort(), true);
  assert.equal(sys.lastResult.msg, 'Job abandoned');
});

test('system: valet spawns the guest car and takes it away after a fail; getaway raises the heat', () => {
  const { game, car } = fakeGame();
  const sys = createJobs(game);
  const v = byId.valet;
  put(game, v.start.x, v.start.z);
  assert.equal(sys.start('valet').ok, true);
  const guest = sys.car;
  assert.ok(guest && game.vehicles.includes(guest) && guest.spec.id === 'convertible');
  assert.ok(Math.hypot(guest.x - v.car.x, guest.z - v.car.z) < 0.1);
  sys.abort();
  assert.ok(guest.removed && !game.vehicles.includes(guest));
  // Again, parked this time: the car stays.
  tick(sys, 2);
  sys.start('valet');
  const g2 = sys.car;
  game.player.vehicle = g2;
  tick(sys, 2);
  assert.equal(sys.active.stage, 1);
  const bay = v.stages[1];
  g2.x = bay.x; g2.z = bay.z; g2.heading = bay.heading; g2.speed = 0; g2.vx = g2.vz = 0;
  game.player.x = bay.x; game.player.z = bay.z;
  tick(sys, 2);
  assert.ok(sys.lastResult.ok, JSON.stringify(sys.lastResult));
  assert.ok(game.vehicles.includes(g2));
  // Getaway.
  game.player.vehicle = car;
  const g = byId.getaway;
  put(game, g.start.x, g.start.z);
  assert.equal(sys.start('getaway').ok, true);
  assert.deepEqual([game.police.heat.level, game.police.heat.points], [1, 1], 'one step below with a full point pending');
  assert.equal(sys.heatCeiling, 2, 'the stars stay at two while the getaway runs');
  game.police.heat.level = 2;
  put(game, g.stages[0].x, g.stages[0].z);
  tick(sys, 30);
  assert.equal(sys.active.id, 'getaway', 'not done with the police on');
  game.events.emit('busted');
  tick(sys, 1);
  assert.equal(sys.lastResult.msg, 'Busted');
  assert.equal(sys.heatCeiling, 0);
  game.progress.settings.police = false;
  assert.match(sys.start('getaway').msg, /needs the police/);
});

test('the phone list holds the activities and the six jobs with their type words', () => {
  const { game } = fakeGame();
  const sys = createJobs(game);
  const list = jobList(city.courses.concat(sys.list), city.spawn.x, city.spawn.z);
  assert.equal(list.length, city.courses.length + 6);
  assert.equal(list.filter((j) => j.job).length, 6);
  for (const j of list.filter((x) => x.job)) assert.notEqual(jobTypeWord(j.type), 'Activity');
  for (let i = 1; i < list.length; i++) assert.ok(list[i].meters >= list[i - 1].meters);
});

// ---- review of 0.16.0, finding 3: runs that never ended ----
test('travel: a job taken far from its start fails after TRAVEL_LIMIT of game time; going down ends any phase', () => {
  const t = byId.taxi;
  const far = { x: t.start.x + 500, z: t.start.z, speed: 0, heading: 0, mode: 'car' };
  const run = createJobRun(t, true);
  const steps = Math.ceil(TRAVEL_LIMIT / DT);
  for (let i = 0; i < steps - 2; i++) assert.equal(stepJobRun(run, t, DT, far), null);
  assert.equal(run.phase, 'travel');
  let what = null;
  for (let i = 0; i < 4 && !what; i++) what = stepJobRun(run, t, DT, far);
  assert.equal(what, 'fail');
  assert.match(run.msg, /start/);
  // Arriving in time still starts it, and the trip clock does not count against the job.
  const run2 = createJobRun(t, true);
  for (let i = 0; i < 600; i++) stepJobRun(run2, t, DT, far);
  assert.equal(stepJobRun(run2, t, DT, { ...far, x: t.start.x }), 'arrived');
  assert.equal(run2.elapsed, 0);
  // Down: travel, and a running job.
  const run3 = createJobRun(t, true);
  assert.equal(stepJobRun(run3, t, DT, { ...far, down: true }), 'fail');
  assert.equal(run3.msg, 'Knocked out');
  const run4 = createJobRun(t, false);
  assert.equal(stepJobRun(run4, t, DT, { ...far, x: t.start.x, down: true }), 'fail');
});

test('system: a forgotten phone job, a fall and a progress reset all end the run and bring the start markers back', () => {
  const { game } = fakeGame();
  const sys = createJobs(game);
  const t = byId.taxi;
  put(game, t.start.x + 400, t.start.z + 400);
  assert.equal(sys.start('taxi').ok, true);
  assert.equal(sys.active.phase, 'travel');
  tick(sys, Math.ceil(TRAVEL_LIMIT / DT) + 2);
  assert.equal(sys.active, null);
  assert.equal(sys.lastResult.ok, false, 'the RETRY card');
  assert.equal(game.mapMarkers.length, 6);
  // Going down.
  assert.equal(sys.start('taxi').ok, true);
  game.events.emit('playerDown');
  tick(sys, 1);
  assert.equal(sys.active, null);
  assert.equal(sys.lastResult.msg, 'Knocked out');
  // A fall with no job running is not kept for the next one.
  game.events.emit('playerDown');
  assert.equal(sys.start('taxi').ok, true);
  tick(sys, 3);
  assert.ok(sys.active);
  // Progress reset: over at once, no card.
  game.events.emit('progressReset');
  assert.equal(sys.active, null);
  assert.equal(sys.lastResult, null);
  assert.equal(game.mapMarkers.length, 6);
  assert.equal(game.waypoint, null);
});

test('system: a quit or failed getaway gives back the wanted level it found', () => {
  const g = byId.getaway;
  for (const before of [0, 1, 3]) {
    const { game } = fakeGame();
    const sys = createJobs(game);
    game.police.heat.level = before;
    put(game, g.start.x, g.start.z);
    assert.equal(sys.start('getaway').ok, true);
    tick(sys, 2);
    game.police.heat.level = 2; // the police system has raised the pending star
    assert.equal(sys.abort(), true);
    assert.equal(game.police.heat.level, Math.min(before, 2), 'found at ' + before);
    assert.equal(game.police.heat.ceiling, 4);
  }
  // Busted in the job: the police cleared the stars, nothing is put back.
  const { game } = fakeGame();
  const sys = createJobs(game);
  game.police.heat.level = 1;
  put(game, g.start.x, g.start.z);
  sys.start('getaway');
  tick(sys, 2);
  game.police.heat.level = 0;
  game.events.emit('busted');
  tick(sys, 1);
  assert.equal(sys.active, null);
  assert.equal(game.police.heat.level, 0);
});

// ---- review of 0.16.0, finding 5: the guest car is not put on top of another ----
test('system: the valet guest car moves along when its spot is taken, and the job says so when nothing is free', () => {
  const { game } = fakeGame();
  const sys = createJobs(game);
  const v = byId.valet;
  put(game, v.start.x, v.start.z);
  const blocker = { kind: 'car', x: v.car.x + 1, z: v.car.z, heading: 0, speed: 0 };
  game.vehicles.push(blocker);
  assert.equal(sys.start('valet').ok, true);
  const guest = sys.car;
  for (const o of game.vehicles) if (o !== guest) assert.ok(Math.hypot(o.x - guest.x, o.z - guest.z) >= 4.5, 'clear of the others');
  assert.ok(Math.hypot(guest.x - v.car.x, guest.z - v.car.z) <= 12.01);
  sys.abort();
  tick(sys, 2);
  // Every place along the line taken: no car is made, the job ends with the reason.
  const hx = Math.cos(v.car.heading), hz = Math.sin(v.car.heading);
  for (const off of [-12, -6, 6, 12]) game.vehicles.push({ kind: 'car', x: v.car.x + hx * off, z: v.car.z + hz * off, heading: 0, speed: 0 });
  const n = game.vehicles.length;
  const r = sys.start('valet');
  assert.equal(r.ok, false);
  assert.match(r.msg, /No room outside/);
  assert.equal(game.vehicles.length, n);
  assert.equal(sys.active, null);
  assert.equal(sys.car, null);
});

test('double it: the result card offers one video for the job just paid, once, with the game held still', async () => {
  const { createWallet } = await import('../src/systems/wallet.js');
  const { trackBonus } = await import('../src/ui/offers.js');
  const { createFakeAds, AD_REWARDED, AD_CANCELED, AD_OFF } = await import('../src/core/rewarded.js');
  const run = async (script) => {
    const { game } = fakeGame();
    game.progress.wallet.grant = 0;
    game.score = { add: (n) => { game.progress.score.total += n; return n; } };
    game.wallet = createWallet(game, null);
    game.ads = createFakeAds(script);
    game.adDay = () => 20261230;
    trackBonus(game);
    const sys = createJobs(game);
    const t = byId.taxi;
    put(game, t.start.x, t.start.z);
    tick(sys, 2);
    sys.acceptOffer();
    tick(sys, 120);
    put(game, t.stages[0].x, t.stages[0].z);
    tick(sys, 2);
    put(game, t.stages[1].x, t.stages[1].z);
    tick(sys, 2);
    return { game, sys, pay: sys.lastResult.pay };
  };
  const a = await run([AD_REWARDED]);
  assert.equal(a.game.wallet.balance, a.pay);
  assert.equal(a.sys.doubleOffer(), a.pay, 'offered on the card');
  let pausedDuring = null;
  const show = a.game.ads.show;
  a.game.ads.show = (p) => { pausedDuring = a.game.paused; return show(p); };
  assert.equal(await a.sys.doubleIt(), AD_REWARDED);
  assert.equal(pausedDuring, true, 'nothing moves under a video');
  assert.equal(!!a.game.paused, false, 'and play goes on after it');
  assert.equal(a.game.wallet.balance, a.pay * 2, 'the same again, spendable');
  assert.equal(a.game.progress.score.total, a.pay, 'the lifetime score is what play earned');
  assert.equal(a.sys.doubleOffer(), 0, 'once per job');
  assert.equal(await a.sys.doubleIt(), AD_OFF);
  assert.equal(a.game.wallet.balance, a.pay * 2);
  // Closed early: nothing given, and it can be tried again.
  const b = await run([AD_CANCELED, AD_REWARDED]);
  assert.equal(await b.sys.doubleIt(), AD_CANCELED);
  assert.equal(b.game.wallet.balance, b.pay);
  assert.equal(b.sys.doubleOffer(), b.pay);
  // Wanted, the testing profile or no provider: no offer.
  const c = await run([AD_REWARDED]);
  c.game.player.wanted = 2;
  assert.equal(c.sys.doubleOffer(), 0);
  c.game.player.wanted = 0;
  c.game.testMode = true;
  assert.equal(c.sys.doubleOffer(), 0);
  c.game.testMode = false;
  c.game.ads = null;
  assert.equal(c.sys.doubleOffer(), 0);
});
