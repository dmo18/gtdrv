// The race rival among other cars, the fare's door and seat, the package
// on the roof, merged shop pins, one name per shop front, and the bounds
// of big tile meshes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { planFronts, emitFront, countSink } from '../src/world/sbfronts.js';
import { planPlaces, markShopFronts } from '../src/world/sbplaces.js';
import { buildJobs } from '../src/world/sbjobs.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import {
  COUNTDOWN, rivalLine, rivalDist, createRival, resetRival, rivalStep, rivalPose, rivalOverlaps,
  RIVAL_GRID_SIDE, RIVAL_GRID_AHEAD, RIVAL_SIDE_MAX, RIVAL_BODY,
} from '../src/core/jobs.js';
import { createJobs, FARE_DOOR, FARE_OUT, FARE_AWAY, PROPS_TIME } from '../src/systems/jobs.js';
import { createPinMerge, mergePins, nearestPin } from '../src/core/pinmerge.js';
import { createJobProps, RACK } from '../src/render/jobprops.js';
import { boundsOf, BOUND_PIECE } from '../src/render/realcity.js';

const DT = 1 / 60;
const city = regionCity('south-beach');
if (!city.fronts) city.fronts = planFronts(city);
const jobs = buildJobs(city);
const byId = Object.fromEntries(jobs.map((j) => [j.id, j]));
const straight = rivalLine([{ x: 0, z: 0 }, { x: 600, z: 0 }]);
const car = (x, z, speed = 0, heading = 0) => ({ kind: 'car', x, z, y: 0, heading, speed });
// Runs the rival for `seconds`; each step calls each(st, i). Returns the state.
function drive(cars, player, seconds, each = null, st = resetRival(createRival()), time = 40, free = null) {
  for (let i = 0; i < seconds / DT; i++) {
    rivalStep(st, straight, time, DT, cars, null, player, free);
    if (each) each(st, i);
  }
  return st;
}

test('rival: alone on its line it keeps its plan to the meter and ends on its time', () => {
  const st = resetRival(createRival());
  for (let i = 1; i <= 40 / DT + 2; i++) {
    rivalStep(st, straight, 40, DT, [], null, null, null);
    if (i % 60 === 0) assert.ok(Math.abs(st.d - rivalDist(straight, st.t, 40)) < 1e-9);
    assert.equal(st.side, 0);
  }
  assert.equal(st.d, straight.total);
  assert.equal(st.held, 0);
});

test('rival: a parked car in its lane is passed on a free side without touching it, then it comes back', () => {
  const parked = car(120, 0);
  let least = Infinity, most = 0;
  const st = drive([parked], null, 20, (s) => {
    assert.ok(!rivalOverlaps(straight, s, parked), 'inside the parked car at ' + s.d.toFixed(1));
    if (Math.abs(s.d - 120) < 2) least = Math.min(least, Math.abs(s.side));
    most = Math.max(most, Math.abs(s.side));
  });
  assert.ok(st.d > 200, 'got by: ' + st.d);
  assert.ok(least > RIVAL_BODY.wid, 'beside it by ' + least);
  assert.ok(most <= RIVAL_SIDE_MAX + 1e-9);
  assert.equal(st.side, 0, 'back on its line');
  assert.ok(st.passes >= 1);
});

test('rival: a wall on one side sends it round the other; with no way round it waits behind', () => {
  const parked = car(120, 0);
  // Only the right of the line may be driven on.
  const right = drive([parked], null, 20, null, resetRival(createRival()), 40, (x, z) => z > -1);
  assert.ok(right.d > 200);
  let side = 0;
  drive([parked], null, 12, (s) => { if (Math.abs(s.d - 120) < 1) side = s.side; }, resetRival(createRival()), 40, (x, z) => z > -1);
  assert.ok(side > RIVAL_BODY.wid, 'passed on the right: ' + side);
  // No room on either side: it stops short and does not go through.
  const stuck = drive([parked], null, 20, (s) => assert.ok(!rivalOverlaps(straight, s, parked)), resetRival(createRival()), 40, () => false);
  assert.ok(stuck.d < 120 - RIVAL_BODY.len + 0.5 && stuck.d > 105, 'waits behind: ' + stuck.d);
  assert.ok(stuck.speed === 0 && stuck.held > 5);
  // Two parked cars side by side with a third lane taken too: still no overlap.
  const row = [car(120, 0), car(120, -2.6), car(120, 2.6)];
  const held = drive(row, null, 15, (s) => { for (const c of row) assert.ok(!rivalOverlaps(straight, s, c)); });
  assert.ok(held.d < 120);
});

test('rival: a car driving ahead is followed at its speed, not driven through; a free road later lets it catch up', () => {
  const slow = car(60, 0, 8);
  const st = drive([slow], null, 15, (s) => {
    slow.x += slow.speed * DT;
    assert.ok(!rivalOverlaps(straight, s, slow));
  });
  assert.ok(st.d < slow.x - RIVAL_BODY.len && st.d > slow.x - 25, 'behind it: ' + st.d + ' against ' + slow.x);
  assert.ok(Math.abs(st.speed - 8) < 1.5, 'at its speed: ' + st.speed);
  const lag = rivalDist(straight, st.t, 40) - st.d;
  assert.ok(lag > 20);
  slow.x = 5000;
  drive([slow], null, 8, null, st);
  assert.ok(rivalDist(straight, st.t, 40) - st.d < lag - 15, 'catching up');
});

test('rival: it never overlaps the player car, wherever the player drives', () => {
  // The player stands in its lane, cuts across in front, brakes in front, rams from behind and squeezes from the side.
  const scripts = [
    (p) => { p.x = 80; p.z = 0; p.speed = 0; },
    (p, t) => { p.x = 30 + 14 * t; p.z = -6 + Math.min(6, t * 1.5); p.speed = 14; },
    (p, t) => { p.x = 40 + (t < 4 ? 16 * t : 64 + 2 * (t - 4)); p.z = 0; p.speed = t < 4 ? 16 : 2; },
    (p, t) => { p.x = -20 + 22 * t; p.z = 0.4; p.speed = 22; },
    (p, t, s) => { p.x = s.d + 0.5; p.z = s.side + Math.max(0.3, 4 - t * 0.8); p.speed = s.speed; },
    (p, t, s) => { p.x = s.d - 1; p.z = s.side - Math.max(0.2, 5 - t); p.speed = s.speed; },
  ];
  scripts.forEach((move, n) => {
    const p = car(0, -3.2);
    const st = resetRival(createRival());
    for (let i = 0; i < 12 / DT; i++) {
      move(p, i * DT, st);
      rivalStep(st, straight, 40, DT, [p], null, p, null);
      assert.ok(!rivalOverlaps(straight, st, p), 'script ' + n + ' at ' + (i * DT).toFixed(2) + ' s');
      assert.ok(st.d >= 0 && st.d <= straight.total);
    }
  });
  // A standing player in its lane is passed like a parked car.
  const p = car(80, 0);
  const st = drive([p], p, 12);
  assert.ok(st.d > 110, 'round the player: ' + st.d);
});

function fakeGame(mode = 'car') {
  const events = createEvents();
  const mine = { kind: 'car', x: 0, z: 0, y: 0, px: 0, pz: 0, heading: 0, speed: 0, vx: 0, vz: 0 };
  const game = {
    city, events, progress: defaultProgress(), time: 0, toasts: [], vehicles: [mine],
    player: { x: 0, z: 0, heading: 0, mode, vehicle: mode === 'car' ? mine : null },
    hud: { toast: (t) => game.toasts.push(t) },
    police: { heat: { level: 0, points: 0, ceiling: 4 } },
    addVehicle: (v) => { game.vehicles.push(v); return v; },
    removeVehicle: (v) => { v.removed = true; },
  };
  return game;
}
const put = (game, x, z, heading = 0) => { const v = game.player.vehicle; if (v) { v.x = v.px = x; v.z = v.pz = z; v.heading = heading; v.speed = 0; } game.player.x = x; game.player.z = z; };
const tick = (sys, n = 1) => { for (let i = 0; i < n; i++) sys.fixedUpdate(DT); };
// Along and to the right of the player's car, in meters.
const rel = (v, x, z) => ({ along: (x - v.x) * Math.cos(v.heading) + (z - v.z) * Math.sin(v.heading), right: -(x - v.x) * Math.sin(v.heading) + (z - v.z) * Math.cos(v.heading) });

test('race grid: the rival stands beside the player car, not in front of it in its lane', () => {
  const r = byId.race;
  const game = fakeGame();
  const sys = createJobs(game);
  put(game, r.start.x, r.start.z, r.start.heading);
  assert.equal(sys.start('race').ok, true);
  assert.equal(sys.rival.grid, 'beside');
  const at = rel(game.player.vehicle, sys.rival.car.x, sys.rival.car.z);
  assert.ok(Math.abs(at.along) < 1, 'level with the player: ' + at.along);
  assert.ok(Math.abs(Math.abs(at.right) - RIVAL_GRID_SIDE) < 0.3, 'a lane beside: ' + at.right);
  assert.ok(city.onRoad(sys.rival.car.x, sys.rival.car.z), 'on the roadway');
  assert.ok(Math.abs(Math.cos(sys.rival.car.heading - r.start.heading) - 1) < 0.01, 'faces down the street');
  // Through the countdown and the first seconds it never touches the standing player.
  for (let i = 0; i < (COUNTDOWN + 6) / DT; i++) {
    tick(sys);
    const a = rel(game.player.vehicle, sys.rival.car.x, sys.rival.car.z);
    assert.ok(Math.abs(a.along) > 4.5 || Math.abs(a.right) > 1.9, 'clear of the player at step ' + i);
  }
  assert.ok(sys.rival.d > 20);
  sys.abort();

  // A car parked on each side of the player: the next free place in the lane beside, ahead or behind.
  const sx = -Math.sin(r.start.heading), sz = Math.cos(r.start.heading), fx = Math.cos(r.start.heading), fz = Math.sin(r.start.heading);
  const parkedAt = (k, a) => ({ kind: 'car', parked: true, x: r.start.x + sx * k * RIVAL_GRID_SIDE + fx * a, z: r.start.z + sz * k * RIVAL_GRID_SIDE + fz * a, heading: r.start.heading, speed: 0 });
  const g1 = fakeGame();
  const s1 = createJobs(g1);
  put(g1, r.start.x, r.start.z, r.start.heading);
  for (const k of [-1, 1]) g1.vehicles.push(parkedAt(k, 0));
  s1.start('race');
  assert.equal(s1.rival.grid, 'lane');
  const a1 = rel(g1.player.vehicle, s1.rival.car.x, s1.rival.car.z);
  assert.ok(Math.abs(Math.abs(a1.right) - RIVAL_GRID_SIDE) < 0.3 && Math.abs(Math.abs(a1.along) - 5.5) < 0.5, JSON.stringify(a1));
  for (const c of g1.vehicles) assert.ok(Math.hypot(c.x - s1.rival.car.x, c.z - s1.rival.car.z) > 3, 'in no car');

  // A full row of parked cars on both sides: in front of the player, in its lane.
  const g2 = fakeGame();
  const s2 = createJobs(g2);
  put(g2, r.start.x, r.start.z, r.start.heading);
  for (const k of [-1, 1]) for (let a = -18; a <= 18; a += 6) g2.vehicles.push(parkedAt(k, a));
  s2.start('race');
  assert.equal(s2.rival.grid, 'ahead');
  const a2 = rel(g2.player.vehicle, s2.rival.car.x, s2.rival.car.z);
  assert.ok(Math.abs(a2.along - RIVAL_GRID_AHEAD) < 0.5 && Math.abs(a2.right) < 0.5);
  assert.equal(s2.rival.d, 0, 'meters raced count from its grid place');
});

test('race in the system: a parked car on the rival line is not driven through', () => {
  const r = byId.race;
  const game = fakeGame();
  const sys = createJobs(game);
  put(game, r.start.x, r.start.z, r.start.heading);
  const line = rivalLine(r.rival), o = { x: 0, z: 0, heading: 0 };
  rivalPose(line, { d: 60, side: 0, yaw: 0 }, o);
  const parked = { kind: 'car', parked: true, x: o.x, z: o.z, heading: o.heading, speed: 0 };
  game.vehicles.push(parked);
  sys.start('race');
  let near = Infinity;
  for (let i = 0; i < (COUNTDOWN + 25) / DT; i++) {
    tick(sys);
    const v = sys.rival.car;
    near = Math.min(near, Math.hypot(v.x - parked.x, v.z - parked.z));
  }
  assert.ok(near > 1.9, 'never nearer than a car width between the middles: ' + near);
});

test('taxi: the fare walks to the door on its side and is in only there; it gets out and walks away from the car', () => {
  const t = byId.taxi, pick = t.stages[0], drop = t.stages[1];
  const game = fakeGame();
  const sys = createJobs(game);
  const h = Math.atan2(drop.z - pick.z, drop.x - pick.x);
  put(game, t.start.x, t.start.z, h);
  sys.start('taxi');
  put(game, pick.x, pick.z, h);
  tick(sys, 2);
  assert.equal(sys.fare.state, 'walk');
  const w = sys.fare.walker, v = game.player.vehicle;
  const side0 = Math.sign(rel(v, w.x, w.z).right);
  // Still shown (state walk) until it stands at the door.
  let n = 0;
  while (sys.fare.state === 'walk' && n++ < 600) {
    const a = rel(v, w.x, w.z);
    assert.ok(Math.abs(a.right) > 0.95 + FARE_DOOR - 0.3, 'never inside the car before it is in: ' + a.right);
    tick(sys);
  }
  assert.equal(sys.fare.state, 'in');
  const door = rel(v, w.x, w.z);
  assert.ok(Math.abs(Math.abs(door.right) - (0.95 + FARE_DOOR)) < 0.3 && Math.abs(door.along) < 0.3, 'at the door: ' + JSON.stringify(door));
  assert.equal(sys.fare.seat, side0, 'seated on the side it came from');
  put(game, drop.x, drop.z, h);
  tick(sys, 2);
  assert.equal(sys.fare.state, 'out');
  const out0 = rel(v, w.x, w.z);
  assert.ok(Math.abs(out0.right - FARE_OUT) < 0.2, 'out of the right door: ' + out0.right);
  tick(sys, 180);
  const out1 = rel(v, w.x, w.z);
  assert.ok(Math.abs(out1.right - (FARE_OUT + FARE_AWAY)) < 0.1, 'walked away: ' + out1.right);
  assert.equal(w.moving, false, 'and stands');
  tick(sys, Math.ceil(PROPS_TIME / DT));
  assert.equal(sys.fare.state, '');
});

test('job props: the package on a roof rack in a car, the seated fare, built without a new kind of material', () => {
  const added = [];
  const props = createJobProps({ add: (o) => added.push(o) });
  props.showParcel(1, 1.5, 2, 0, 1.3);
  const rack = props.parcel.userData.rack;
  assert.ok(props.parcel.visible && rack.visible);
  assert.equal(rack.scale.z, 1.3);
  assert.equal(rack.children.length, 2);
  assert.ok(RACK.bar < 0.1);
  props.showParcel(1, 0.9, 2, 0);
  assert.equal(rack.visible, false, 'no rack on foot or on the ground');
  assert.equal(props.seated, null, 'the seated fare is built when first shown');
  props.showSeated(3, 1.1, 4, 0.5);
  assert.ok(props.seated.visible);
  assert.deepEqual([props.seated.position.x, props.seated.position.y, props.seated.position.z], [3, 1.1, 4]);
  assert.equal(props.seated.children.length, 3);
  for (const g of [props.parcel, props.seated]) g.traverse((o) => { if (o.isMesh) assert.equal(o.material.type, 'MeshBasicMaterial'); });
  props.hideSeated();
  assert.equal(props.seated.visible, false);
});

test('shop pins: near ones are one pin at a small scale and their own pins zoomed in; other kinds are left alone', () => {
  const marks = [
    { type: 'delivery', x: 0, z: 0 }, { type: 'shop', x: 100, z: 0, label: 'A' }, { type: 'shop', x: 100, z: 14, label: 'B' },
    { type: 'delivery', x: 100, z: 1 }, { type: 'shop', x: 100, z: 30, label: 'C' }, { type: 'shop', x: 900, z: 0, label: 'D' },
  ];
  const out = createPinMerge();
  assert.equal(mergePins(marks, 'shop', 0.4, 30, out), 2);
  assert.deepEqual(Array.from(out.count.subarray(0, 6)), [1, 3, 0, 1, 0, 1]);
  assert.deepEqual(Array.from(out.lead.subarray(0, 6)), [0, 1, 1, 3, 1, 5]);
  assert.ok(Math.abs(out.z[1] - 44 / 3) < 1e-9 && out.x[1] === 100, 'drawn at the middle of its group');
  assert.equal(mergePins(marks, 'shop', 4, 30, out), 0);
  assert.deepEqual(Array.from(out.count.subarray(0, 6)), [1, 1, 1, 1, 1, 1]);
  assert.equal(mergePins([], 'shop', 1, 30, out), 0);
  assert.equal(mergePins(null, 'shop', 1, 30, out), 0);
  assert.equal(nearestPin(marks, 'shop', 101, 13, 20), 2);
  assert.equal(nearestPin(marks, 'shop', 500, 500, 20), -1);
  assert.equal(nearestPin(marks, 'race', 100, 0, 20), -1);
  // The three doors of Ocean Drive: one pin at the scale of the whole map, three at street level.
  const places = planPlaces(city);
  const pins = places.map((p) => ({ type: 'shop', x: p.door.x, z: p.door.z }));
  assert.equal(mergePins(pins, 'shop', 0.15, 30, out), 2);
  assert.equal(mergePins(pins, 'shop', 5, 30, out), 0);
});

test('shop fronts: a front that holds a shop leaves its own neon name out; the others keep theirs', () => {
  const c = regionCity('south-beach');
  c.fronts = planFronts(c);
  const neon = (f) => { const s = countSink(); emitFront(f, s, 1); return s.neon.q + s.neon.t; };
  const before = new Map(c.fronts.map((f) => [f.id, neon(f)]));
  const places = markShopFronts(c, planPlaces(c));
  assert.equal(places.length, 3);
  const held = new Set(places.map((p) => p.front));
  assert.deepEqual(c.fronts.filter((f) => f.shop).map((f) => f.id).sort(), [...held].sort());
  for (const f of c.fronts) {
    if (held.has(f.id)) assert.ok(neon(f) < before.get(f.id) - 3, f.name + ': ' + neon(f) + ' against ' + before.get(f.id));
    else assert.equal(neon(f), before.get(f.id), f.name);
  }
  // Marking again with other places clears the old marks.
  markShopFronts(c, []);
  assert.equal(c.fronts.filter((f) => f.shop).length, 0);
});

test('tile mesh bounds: a mesh of more than one piece of points gets its true box', () => {
  const n = 40000, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[i * 3] = 5000 + (i % 100); pos[i * 3 + 1] = (i % 7); pos[i * 3 + 2] = -300 + (i % 50); }
  assert.equal(BOUND_PIECE % 3, 0);
  assert.ok(n * 3 > BOUND_PIECE * 3);
  const bb = new Float64Array(7);
  for (const step of boundsOf(pos, n * 3, bb, () => false)) assert.equal(step, 'mesh');
  assert.deepEqual(Array.from(bb.subarray(0, 6)), [5000, 0, -300, 5099, 6, -251]);
  assert.ok(bb[6] > 50 && bb[6] < 60, 'radius ' + bb[6]);
  // The same when it yields after every piece.
  const b2 = new Float64Array(7);
  let yields = 0;
  for (const _ of boundsOf(pos, n * 3, b2, () => true)) yields++;
  assert.ok(yields >= 6);
  assert.deepEqual(Array.from(b2), Array.from(bb));
});
