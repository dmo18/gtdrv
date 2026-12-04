// 0.16.1, the owner's glitch report: the pure rules behind the fixes.
// The running game is measured by scripts/seen/glitch.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { followStep, followRate } from '../src/core/camfollow.js';
import { QUIET_S, QUIET_HOLD_S, QUIET_CARS, QUIET_SPAWN_M, QUIET_LANE_M, quietLeft, quietCap, quietSpawnOk } from '../src/core/quietstart.js';
import { spawnAhead, curbHold, speederNear, inRoadway, SPAWN_AHEAD_M, SPAWN_AHEAD_SIDE } from '../src/core/pedsense.js';
import { createVehicle } from '../src/entities/vehicle.js';
import { createPed, placePed, stepPed, createVehicleSnap, snapVehicles, scarePed } from '../src/systems/peds.js';
import { createRng } from '../src/core/rng.js';

// The gap behind a target moving at v m/s after `secs` of frames `dt` long.
function gapAfter(v, rate, dt, secs) {
  let x = 0, t = 0;
  for (let s = 0; s < secs; s += dt) {
    const t1 = t + v * dt;
    x = followStep(x, t, t1, rate, dt);
    t = t1;
  }
  return t - x;
}

test('A: the camera keeps the same gap behind the car at every frame length', () => {
  const rate = followRate(12), v = 26.8; // 60 mph
  const g60 = gapAfter(v, rate, 1 / 60, 6);
  assert.ok(Math.abs(g60 - v / rate) < 1e-6, 'the gap is speed over rate');
  for (const dt of [1 / 120, 1 / 30, 0.05, 0.088, 0.2]) {
    assert.ok(Math.abs(gapAfter(v, rate, dt, 6) - g60) < 1e-6, `same gap at ${dt} s frames`);
  }
  // The old follow, for the record: the gap moved by more than a meter between frame lengths.
  const old = (dt) => (v * (1 - Math.min(1, 12 * dt))) / 12;
  assert.ok(old(1 / 60) - old(0.088) > 1.5);
});

test('A: a frame of any length lands where two half frames land; uneven frames never jump', () => {
  const rate = followRate(12);
  const one = followStep(3, 10, 14, rate, 0.08);
  const half = followStep(followStep(3, 10, 12, rate, 0.04), 12, 14, rate, 0.04);
  assert.ok(Math.abs(one - half) < 1e-9);
  // A phone's frames: mostly 16.7 ms, some 33 ms, a few long ones. The gap stays put.
  const rng = createRng(7), v = 17;
  let x = -v / rate, t = 0, lo = Infinity, hi = -Infinity;
  for (let i = 0; i < 4000; i++) {
    const r = rng.next();
    const dt = r < 0.03 ? 0.05 + rng.next() * 0.04 : r < 0.15 ? 0.0333 : 0.0167;
    const t1 = t + v * dt;
    x = followStep(x, t, t1, rate, dt);
    t = t1;
    lo = Math.min(lo, t - x);
    hi = Math.max(hi, t - x);
  }
  assert.ok(hi - lo < 1e-6, `gap range ${hi - lo}`);
  assert.equal(followStep(5, 0, 9, rate, 0), 5, 'no time, no move');
  assert.ok(Math.abs(followRate(12) - 15) < 1e-9, 'the 60 frames a second look is kept');
  // A target that stands is closed in on, never passed.
  let y = 0;
  for (let i = 0; i < 600; i++) { const n = followStep(y, 10, 10, rate, 1 / 60); assert.ok(n >= y && n <= 10); y = n; }
  assert.ok(10 - y < 1e-3);
});

test('E: the first minute is quiet, then traffic comes back a car at a time', () => {
  assert.equal(quietLeft({}), 0, 'a game without a quiet start');
  assert.equal(quietLeft({ quietUntil: 60, time: 61 }), 0);
  assert.equal(quietLeft({ quietUntil: 60, time: 15 }), 45);
  assert.equal(quietCap(14, 0), 14, 'over: the usual cap');
  for (let t = 0; t < QUIET_HOLD_S; t += 1) assert.equal(quietCap(14, QUIET_S - t), 0, `no moving car at ${t} s`);
  let last = 0;
  for (let t = QUIET_HOLD_S; t < QUIET_S; t += 1) {
    const c = quietCap(14, QUIET_S - t);
    assert.ok(c >= last && c >= 1 && c <= QUIET_CARS, `${c} cars at ${t} s`);
    last = c;
  }
  assert.equal(quietCap(2, 1), 2, 'never over the tier cap');
});

test('E: a quiet-time car appears far off and never in the lane ahead', () => {
  // Player at the origin heading +x.
  assert.ok(!quietSpawnOk(0, 0, 1, 0, QUIET_SPAWN_M - 60, 60), 'too near');
  assert.ok(!quietSpawnOk(0, 0, 1, 0, 200, 0), 'ahead in the lane');
  assert.ok(!quietSpawnOk(0, 0, 1, 0, 200, QUIET_LANE_M - 1), 'ahead beside the lane');
  assert.ok(quietSpawnOk(0, 0, 1, 0, 200, QUIET_LANE_M + 40), 'a side street far ahead');
  assert.ok(quietSpawnOk(0, 0, 1, 0, -200, 0), 'far behind');
});

const street = { onRoad: (x, z) => Math.abs(z) < 5, inBuilding: () => false, isGround: () => true, nodes: [{ signal: false }] };

test('C: nobody appears ahead of the moving car', () => {
  const v = 15;
  assert.ok(spawnAhead(0, 0, 1, 0, v, 30, 6), '30 m ahead on the sidewalk');
  assert.ok(spawnAhead(0, 0, 1, 0, v, SPAWN_AHEAD_M + v * 2 - 1, 0), 'two seconds farther at speed');
  assert.ok(!spawnAhead(0, 0, 1, 0, v, SPAWN_AHEAD_M + v * 2 + 1, 0));
  assert.ok(!spawnAhead(0, 0, 1, 0, v, 30, SPAWN_AHEAD_SIDE + 1), 'well off to the side');
  assert.ok(!spawnAhead(0, 0, 1, 0, v, -10, 3), 'behind');
  assert.ok(!spawnAhead(0, 0, 1, 0, 0.5, 30, 6), 'the car stands: the street fills as before');
  assert.ok(spawnAhead(0, 0, 0, 1, v, 4, 30), 'any heading');
});

test('C: a flight holds at the curb; a person on the road may leave it', () => {
  assert.ok(curbHold(street, 0, 5.6, 0, -4), 'running at the road from the sidewalk');
  assert.ok(!curbHold(street, 0, 5.6, 0, 4), 'running away from it');
  assert.ok(!curbHold(street, 0, 5.6, 4, 0), 'along the sidewalk');
  assert.ok(!curbHold(street, 0, 2, 0, -4), 'already on the road: free to get off it');
  assert.ok(!curbHold(street, 0, 5.6, 0, 0), 'standing');
});

test('C: a frightened person on the sidewalk never runs into the roadway', () => {
  const ctx = { city: street, collision: null, vehicles: [], player: { x: 500, z: 500 }, time: 0, vs: null };
  for (let k = 0; k < 12; k++) {
    const ped = createPed(createRng(100 + k));
    placePed(ped, { x0: -40, z0: 5.5, x1: 40, z1: 12, district: 'downtown', id: 0 }, ped.rng);
    ped.x = ped.px = k * 3 - 18;
    ped.z = ped.pz = 5.8 + (k % 3) * 0.4;
    ped.active = true;
    // The scare comes from behind them (away from the road): the run points at the roadway.
    scarePed(ped, ped.x + (k % 2 ? 2 : -2), 14);
    for (let i = 0; i < 360; i++) {
      stepPed(ped, 1 / 60, ctx);
      assert.ok(!inRoadway(street, ped.x, ped.z), `ped ${k} on the road at step ${i} (z ${ped.z.toFixed(2)})`);
    }
  }
});

test('C: a fast car going by in its lane does not scare the sidewalk; one coming at a person does', () => {
  const snap = (list) => { const vs = createVehicleSnap(); snapVehicles(list, vs); return vs; };
  const car = (x, z, vx, vz) => { const v = createVehicle('sedan', x, z, Math.atan2(vz, vx)); v.vx = vx; v.vz = vz; v.speed = Math.hypot(vx, vz); return v; };
  const o = { x: 0, z: 0 };
  assert.ok(!speederNear(snap([car(-6, 0, 17, 0)]).a, 1, 0, 6, o), 'the lane is 6 m from the person');
  assert.ok(speederNear(snap([car(-6, 0, 17, 0)]).a, 1, 0, 2, o), 'the car passes 2 m off');
});
