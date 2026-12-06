// C1 pedestrians with sense: curb wait, gap acceptance, flee direction, never a
// target on a lane (src/core/pedsense.js and the stepPed states of peds.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/core/rng.js';
import { createVehicle } from '../src/entities/vehicle.js';
import { signalState } from '../src/world/citygen.js';
import { createPed, placePed, stepPed, createVehicleSnap, snapVehicles, scarePed } from '../src/systems/peds.js';
import { inRoadway, crossingAhead, gapClear, mayCross, leaveRoad, safeFleeDir, speederNear, carClosing, CROSS_SPEED, curbHold, curbHoldTry, safeFleeDirJob, safeFleeDirTry, fleeOffRoadJob, fleeOffRoadTry } from '../src/core/pedsense.js';

const DT = 1 / 60;
// A flat test city: one street along x, roadway |z| < 5, solid ground, no walls.
const street = { onRoad: (x, z) => Math.abs(z) < 5, inBuilding: () => false, isGround: () => true, nodes: [{ signal: false }] };
// A signal node of the default cycle.
const lit = { id: 3, signal: true };

function carAt(x, z, vx, vz) {
  const v = createVehicle('sedan', x, z, Math.atan2(vz, vx));
  v.vx = vx; v.vz = vz; v.speed = Math.hypot(vx, vz);
  return v;
}
function snap(list) {
  const vs = createVehicleSnap();
  snapVehicles(list, vs);
  return vs;
}
const C = { sx: 0, sz: 0, ex: 0, ez: 0, len: 0 };

test('the crossing ahead of a curb spans the roadway and lands on the far side', () => {
  assert.ok(crossingAhead(street, 10, -8, 0, 1, C));
  assert.ok(Math.abs(C.sz + 5) < 0.6 && Math.abs(C.len - 11.2) < 1.2, `entry ${C.sz} len ${C.len}`);
  assert.ok(!inRoadway(street, C.ex, C.ez));
  // No road within 8 m: nothing to cross. A road wider than the probe: not crossed.
  assert.ok(!crossingAhead(street, 10, -30, 0, 1, C));
  const wide = { ...street, onRoad: (x, z) => Math.abs(z) < 40 };
  assert.ok(!crossingAhead(wide, 10, -45, 0, 1, C));
  // A wall on the far side: no crossing.
  const walled = { ...street, inBuilding: (x, z) => z > 5 };
  assert.ok(!crossingAhead(walled, 10, -8, 0, 1, C));
});

test('gap acceptance: a car that arrives within the gap plus the walk blocks, a far or leaving one does not', () => {
  const dur = 11.2 / CROSS_SPEED;
  const x0 = 0, z0 = -5, x1 = 0, z1 = 6.2;
  // 40 m along the street at 10 m/s: 4 s away, inside 4 + 6.2 s.
  assert.equal(gapClear(snap([carAt(-40, 0, 10, 0)]).a, 1, x0, z0, x1, z1, dur, 4), false);
  // 150 m away: 15 s, clear.
  assert.equal(gapClear(snap([carAt(-150, 0, 10, 0)]).a, 1, x0, z0, x1, z1, dur, 4), true);
  // Past the crossing and driving away: clear.
  assert.equal(gapClear(snap([carAt(20, 0, 10, 0)]).a, 1, x0, z0, x1, z1, dur, 4), true);
  // A car standing on the crossing line blocks.
  assert.equal(gapClear(snap([carAt(0, 1, 0, 0)]).a, 1, x0, z0, x1, z1, dur, 4), false);
  // A car standing well short of it (a queue at the light) does not.
  assert.equal(gapClear(snap([carAt(-12, 0, 0, 0)]).a, 1, x0, z0, x1, z1, dur, 4), true);
});

test('a signal gives the walk phase only on the street green, never on red', () => {
  const c = { sx: 0, sz: -5, ex: 0, ez: 6.2, len: 11.2 };
  const empty = snap([]);
  let greens = 0, reds = 0;
  for (let t = 0; t < 200; t += 0.5) {
    const go = mayCross(lit, true, t, empty.a, 0, c);
    const s = signalState(lit, true, t);
    if (go) { greens++; assert.equal(s, 'green', `walk at t=${t} but ${s}`); } else if (s === 'red') reds++;
  }
  assert.ok(greens > 10 && reds > 10, `green ${greens} red ${reds}`);
  // No signal: the gap rule alone.
  assert.equal(mayCross(null, true, 0, empty.a, 0, c), true);
  assert.equal(mayCross(null, true, 0, snap([carAt(-30, 0, 10, 0)]).a, 1, c), false);
});

function waiter(rng) {
  const ped = createPed(rng);
  const block = { id: 0, seg: true, onStreet: false, ax: 0, az: -8, ux: 1, uz: 0, len: 20, na: 0, nb: 0, horiz: true, x0: 0, z0: -8, x1: 20, z1: -8, district: 'beach' };
  placePed(ped, block, rng, 'loop');
  ped.x = ped.px = 10; ped.z = ped.pz = -8;
  ped.state = 'waiting';
  ped.cs = { sx: 10, sz: -5, ex: 10, ez: 6.2, len: 11.2 };
  ped.cdx = 0; ped.cdz = 1; ped.crossNode = 0; ped.crossHoriz = true;
  ped.nextBlock = { id: 1, seg: true, ax: 0, az: 8, ux: 1, uz: 0, len: 20, na: 0, nb: 0, onStreet: false };
  return ped;
}

test('a person waits at the curb while a car comes, then crosses and lands on the far line', () => {
  const rng = createRng(5);
  const ped = waiter(rng);
  const moved = [];
  const ctx = { city: street, vehicles: [], player: { x: 1e5, z: 1e5, y: 0, vehicle: null }, sirens: [], time: 0, vs: createVehicleSnap(), findLine: () => null, moveBlock: (p, nb) => { moved.push(nb.id); p.block = nb; } };
  const car = carAt(-60, 0, 10, 0);
  ctx.vehicles = [car];
  // The car is 7 s from the crossing: the person holds still on the curb for 3 s.
  for (let i = 0; i < 180; i++) {
    car.x += car.vx * DT;
    snapVehicles(ctx.vehicles, ctx.vs);
    stepPed(ped, DT, ctx);
    assert.ok(ped.state === 'waiting' || car.x > -10, `left the curb (${ped.state}) with the car at ${car.x.toFixed(0)}`);
    assert.ok(!inRoadway(street, ped.x, ped.z) || car.x > 5, 'stood in the roadway');
    assert.equal(ped.act, ped.state === 'waiting' ? 'wait' : ped.act);
  }
  // The car has passed; clear road: the person crosses within a few seconds and lands.
  ctx.vehicles = [];
  let t = 0;
  while (t < 20 * 60 && !moved.length) {
    snapVehicles(ctx.vehicles, ctx.vs);
    stepPed(ped, DT, ctx);
    t++;
  }
  assert.deepEqual(moved, [1], 'landed on the far line');
  assert.ok(ped.z > 5, `far side z ${ped.z.toFixed(1)}`);
  assert.equal(ped.state, 'walking');
});

test('a person in the road when a car comes hurries across; a crossing never stops mid-road', () => {
  const rng = createRng(6);
  const ped = waiter(rng);
  ped.state = 'crossing';
  const ctx = { city: street, vehicles: [], player: { x: 1e5, z: 1e5, y: 0, vehicle: null }, sirens: [], time: 0, vs: createVehicleSnap(), findLine: () => null, moveBlock: (p, nb) => { p.block = nb; } };
  ctx.vehicles = [carAt(-30, 0, 12, 0)];
  let hurried = false, stopped = 0;
  for (let i = 0; i < 400 && ped.state === 'crossing'; i++) {
    ctx.vehicles[0].x += 12 * DT;
    snapVehicles(ctx.vehicles, ctx.vs);
    stepPed(ped, DT, ctx);
    if (ped.hurry) hurried = true;
    if (i > 30 && ped.speed < 0.2) stopped++;
  }
  assert.ok(hurried, 'ran from the car');
  assert.equal(stopped, 0);
});

test('no target on a lane: leaving the road ends off the roadway, a flee heading never points into it', () => {
  const o = { x: 0, z: 0 };
  assert.ok(leaveRoad(street, 3, 1, o));
  assert.ok(!inRoadway(street, o.x, o.z));
  const d = { dx: 0, dz: 0 };
  // At the curb, danger on the sidewalk side: away would be into the road.
  assert.ok(safeFleeDir(street, 4, -6, 0, 1, d));
  assert.ok(!inRoadway(street, 4 + d.dx * 3, -6 + d.dz * 3));
  assert.ok(!inRoadway(street, 4 + d.dx * 1.5, -6 + d.dz * 1.5));
  // Heading already fine: unchanged.
  assert.ok(safeFleeDir(street, 4, -8, 1, 0, d));
  assert.ok(d.dx === 1 && d.dz === 0);
});

test('a person put in the roadway walks off it within 5 s and is not left standing', () => {
  const rng = createRng(7);
  const ped = createPed(rng);
  const block = { id: 0, seg: true, onStreet: false, ax: 0, az: -8, ux: 1, uz: 0, len: 40, x0: 0, z0: -8, x1: 40, z1: -8, district: 'beach' };
  placePed(ped, block, rng, 'chat');
  ped.x = ped.px = 20; ped.z = ped.pz = 0;
  const ctx = { city: street, vehicles: [], player: { x: 1e5, z: 1e5, y: 0, vehicle: null }, sirens: [], time: 0, vs: createVehicleSnap() };
  let t = 0;
  while (t < 300 && inRoadway(street, ped.x, ped.z)) { stepPed(ped, DT, ctx); t++; }
  assert.ok(!inRoadway(street, ped.x, ped.z), 'still in the road after 5 s');
});

test('a person on a bench stays seated; a shot makes them run and frees the seat', () => {
  const rng = createRng(8);
  const ped = createPed(rng);
  const block = { id: 0, seg: true, onStreet: false, ax: 0, az: -8, ux: 1, uz: 0, len: 40, x0: 0, z0: -8, x1: 40, z1: -8, district: 'beach' };
  placePed(ped, block, rng, 'loop');
  const seat = { x: 20, z: -8, h: 0, taken: true };
  ped.x = ped.px = 20; ped.z = ped.pz = -8;
  ped.state = 'sitting'; ped.timer = 100; ped.seat = seat;
  const ctx = { city: street, vehicles: [], player: { x: 1e5, z: 1e5, y: 0, vehicle: null }, sirens: [], time: 0, vs: createVehicleSnap() };
  for (let i = 0; i < 300; i++) stepPed(ped, DT, ctx);
  assert.equal(ped.act, 'sit');
  assert.ok(Math.hypot(ped.x - 20, ped.z + 8) < 0.1);
  // Gunfire 20 m away: the reaction is in the same step.
  scarePed(ped, 0, -8);
  stepPed(ped, DT, ctx);
  assert.ok(ped.act === 'run' || ped.act === 'flee');
  for (let i = 0; i < 120; i++) stepPed(ped, DT, ctx);
  assert.ok(Math.hypot(ped.x - 20, ped.z + 8) > 3, 'ran off');
  assert.ok(!inRoadway(street, ped.x, ped.z), 'did not run into the road');
});

test('a fast car close by is a speeder, a slow or distant one is not; closing speed is read', () => {
  const o = { x: 0, z: 0 };
  assert.ok(speederNear(snap([carAt(-6, 0, 15, 0)]).a, 1, 0, -1, o));
  assert.ok(!speederNear(snap([carAt(-6, 0, 6, 0)]).a, 1, 0, -1, o));
  assert.ok(!speederNear(snap([carAt(-40, 0, 15, 0)]).a, 1, 0, -1, o));
  assert.ok(carClosing(snap([carAt(-20, 0, 10, 0)]).a, 1, 0, 0, 25) > 9);
  assert.equal(carClosing(snap([carAt(20, 0, 10, 0)]).a, 1, 0, 0, 25), 0);
});

// A sliced ground: the roadway |z| < 5 is known only to the drawn ground, and
// a spot is answered cheaply (surfaceTry) only once a job has asked it.
function slicedStreet() {
  const known = new Set();
  const key = (x, z) => Math.round(x * 100) + ',' + Math.round(z * 100);
  const at = (x, z) => (Math.abs(z) < 5 ? 1 : 0);
  return {
    onRoad: () => false, inBuilding: () => false, isGround: () => true, nodes: [],
    surfaceAt: at,
    surfaceTry: (x, z) => (known.has(key(x, z)) ? at(x, z) : -1),
    *surfaceAtJob(x, z) { yield 0; known.add(key(x, z)); return at(x, z); },
  };
}
const runJob = (g) => { for (;;) { const r = g.next(); if (r.done) return r.value; } };

test('fleeing in slices: the flee heading and the curb hold match the direct asks', () => {
  const c = slicedStreet();
  const a = { dx: 0, dz: 0 }, b = { x: 0, z: 0, dx: 0, dz: 0 };
  for (const [x, z, dx, dz] of [[4, -6, 0, 1], [4, -8, 1, 0], [0, -5.5, 0.6, 0.8], [2, 8, 0, -1]]) {
    const want = safeFleeDir(c, x, z, dx, dz, a);
    assert.equal(runJob(safeFleeDirJob(c, x, z, dx, dz, b)), want);
    if (want) assert.ok(a.dx === b.dx && a.dz === b.dz);
  }
  // On the roadway, danger pushing along it: the way off is the nearest curb.
  assert.ok(runJob(fleeOffRoadJob(c, 0, 3, 1, 0, b)));
  assert.ok(b.dz > 0.5, 'off toward the near curb');
  assert.ok(!runJob(fleeOffRoadJob(c, 0, 3, 0, 1, b)), 'a heading that leaves the road within 12 m stays');
  // The cheap tries: -1 on a fresh ground, the job's answer once it has run.
  const c2 = slicedStreet(), t = { x: 0, z: 0, dx: 0, dz: 0 };
  assert.equal(safeFleeDirTry(c2, 4, -6, 0, 1, t), -1);
  assert.equal(fleeOffRoadTry(c2, 0, 3, 1, 0, t), -1);
  runJob(safeFleeDirJob(c2, 4, -6, 0, 1, b));
  assert.equal(safeFleeDirTry(c2, 4, -6, 0, 1, t), 1);
  assert.ok(t.dx === b.dx && t.dz === b.dz);
  runJob(fleeOffRoadJob(c2, 0, 3, 1, 0, b));
  assert.equal(fleeOffRoadTry(c2, 0, 3, 1, 0, t), 1);
  assert.ok(t.dx === b.dx && t.dz === b.dz);
  runJob(fleeOffRoadJob(c2, 0, 3, 0, 1, b));
  assert.equal(fleeOffRoadTry(c2, 0, 3, 0, 1, t), 0);
  // The curb hold: unknown until asked, then exactly curbHold.
  assert.equal(curbHoldTry(c, 0, -5.6, 0, 3), -1);
  for (const [x, z] of [[0, -5.6], [0, -4.2], [0, -4.9]]) runJob(c.surfaceAtJob(x, z));
  assert.equal(curbHoldTry(c, 0, -5.6, 0, 3), 1);
  assert.equal(curbHold(c, 0, -5.6, 0, 3), true);
  for (const [x, z] of [[0, -7], [0, -8.4], [0, -7.7]]) runJob(c.surfaceAtJob(x, z));
  assert.equal(curbHoldTry(c, 0, -7, 0, -3), 0);
  assert.equal(curbHoldTry(c, 0, -7, 0, 0), 0, 'standing: no hold');
});
