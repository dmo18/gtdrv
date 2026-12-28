// The owner's 0.19.0 report from South Beach: "The ramp is glitching. Car
// stuck inside it too." The ramp is the Ocean Drive jump event's Kicker at
// map x 4856.7, z 389.6 (world/eventspots.js), 6.5 m wide on a street whose
// east half is a parking lane. What was wrong there:
//   - two curb spaces lie inside the ramp, so an SUV and a sports car parked
//     in it (the SUV's roof through the deck), and a car going over the ramp
//     hit them, although it was 1.5 m above the street;
//   - a car that met the ramp from the side was put on its surface in one
//     step (up to 1.5 m up) and put back down as fast on the far side.
// Now: no parked car, live or drawn, stands on a ramp (systems/parked.js),
// two cars one clear above the other do not touch (world/stunts.js
// carsClear, game.js), a ramp's sides are walls and a car that leaves one
// over its side falls (systems/stunts.js). In the game: scripts/seen/ramp.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEvents } from '../src/core/events.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { createVehicle, stepVehicle, collideVehicles, VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { makeSpot, rampHeight, rampUnder, carsClear, RAMP_LAND, RAMP_RUN, RAMP_PARK_GAP } from '../src/world/stunts.js';
import { createStunts, SIDE_STEP } from '../src/systems/stunts.js';
import { jumpDistance, JUMP_CAP } from '../src/core/streetevents.js';
import { keepShown, shownY } from '../src/core/camfollow.js';
import { readFileSync } from 'node:fs';
import { createParkedCars } from '../src/systems/parked.js';
import { placeEvents, eventRamps } from '../src/world/eventspots.js';
import { rectRectDepth } from '../src/world/footprint.js';
import { buildWorld } from '../scripts/collision-sweep.mjs';
import { makeFightGame } from './fightgame.js';
import { regionCity } from './regionfixture.js';

const DT = 1 / 60;
const MPH = 0.44704;
const flatCity = { nodes: [], edges: [], shoreDist: () => 500 };
const gas = (throttle = 1, steer = 0) => ({ steer, throttle, brake: 0, handbrake: false, steerShape: true });

// The game loop's order (game.js): each car's step, the car pairs, then the
// systems (the stunt ramps). `each` is called after every step (v.ps: the
// car's speed before the step).
function drive(cars, spots, steps, controls, each) {
  const game = { events: createEvents(), vehicles: cars, progress: { medals: {} }, player: { vehicle: cars[0] }, time: 0 };
  const stunts = createStunts(game, { spots });
  const world = { collision: createCollisionWorld(), city: flatCity, time: 0 };
  let crashes = 0;
  for (let i = 0; i < steps; i++) {
    for (const v of cars) {
      keepShown(v); // as the game's loop does it (game.js)
      v.ps = Math.hypot(v.vx, v.vz);
      if (v.asleep) continue;
      stepVehicle(v, v === cars[0] ? controls : null, DT, world);
    }
    for (let a = 0; a < cars.length; a++) for (let b = a + 1; b < cars.length; b++) {
      if (carsClear(cars[a], cars[b])) continue;
      if (collideVehicles(cars[a], cars[b])) { cars[a].asleep = cars[b].asleep = false; crashes++; }
    }
    stunts.fixedUpdate(DT);
    game.time += DT;
    if (each) each(i);
  }
  return { crashes, stunts };
}
const along = (sp, v) => (v.x - sp.x) * sp.ax + (v.z - sp.z) * sp.az;
const across = (sp, v) => -(v.x - sp.x) * sp.az + (v.z - sp.z) * sp.ax;
const inAir = (v) => !!(v.air && v.air.on);

test('over the ramp along the street, both ways, 3 to 60 mph with the gas held: never stuck, never moved in a jump', () => {
  // The Ocean Drive Kicker's own heading (south, a little west).
  const sp = makeSpot('stunt_t', 'T', 4856.7, 389.6, 1.764, RAMP_LAND, false);
  for (const rev of [0, 1]) {
    for (const mph of [3, 8, 15, 25, 40, 60]) {
      const hd = sp.heading + rev * Math.PI, c = Math.cos(hd), s = Math.sin(hd);
      const v = createVehicle('sedan', sp.x - c * 30, sp.z - s * 30, hd);
      v.vx = c * mph * MPH; v.vz = s * mph * MPH; v.speed = mph * MPH;
      let maxDy = 0, maxSlip = 0, slow = 0, top = 0;
      drive([v], [sp], 600, gas(1), () => {
        const air = inAir(v);
        if (!air && v.wasGround) maxDy = Math.max(maxDy, Math.abs(v.y - v.py));
        v.wasGround = !air;
        // Moved farther than its speed asks: a push or a teleport.
        const slip = Math.hypot(v.x - v.px, v.z - v.pz) - Math.max(v.ps, Math.hypot(v.vx, v.vz)) * DT;
        if (slip > maxSlip) maxSlip = slip;
        if (Math.abs(along(sp, v)) < sp.half + 3 && Math.hypot(v.vx, v.vz) < 0.5) slow++;
        if (v.y > top) top = v.y;
      });
      const tag = `${rev ? 'north' : 'south'} at ${mph} mph`;
      const fwd = (v.x - sp.x) * c + (v.z - sp.z) * s;
      assert.ok(fwd > sp.half + 20, `${tag}: got ${fwd.toFixed(1)} m past the middle`);
      assert.ok(top >= RAMP_LAND.height - 1e-9, `${tag}: went over the top (${top.toFixed(2)} m)`);
      assert.equal(slow, 0, `${tag}: ${slow} steps under 0.5 m/s at the ramp`);
      assert.ok(maxDy <= 0.2, `${tag}: a step of ${maxDy.toFixed(2)} m up or down on the ground`);
      assert.ok(maxSlip <= 0.05, `${tag}: moved ${maxSlip.toFixed(2)} m more than its speed in a step`);
      assert.ok(v.y === 0 && !v.stuntRamp, `${tag}: back on the street`);
    }
  }
});

test('into the side of the ramp: a wall, the car is never lifted onto it (it was put 1.4 m up in one step)', () => {
  const sp = makeSpot('stunt_t', 'T', 0, 0, 0, RAMP_LAND, false);
  // At the flat top and at two places on the slopes (0.75 and 0.88 m high).
  for (const u of [0, 5, -4.5]) {
    for (const side of [-1, 1]) {
      for (const mph of [3, 10, 25, 45]) {
        const hd = -side * Math.PI / 2;
        const v = createVehicle('sedan', u, side * 9, hd);
        v.vz = -side * mph * MPH; v.speed = mph * MPH;
        let maxDy = 0, maxSlip = 0, maxY = 0, deepest = 9;
        drive([v], [sp], 300, gas(1), () => {
          maxDy = Math.max(maxDy, Math.abs(v.y - v.py));
          maxY = Math.max(maxY, v.y);
          const slip = Math.hypot(v.x - v.px, v.z - v.pz) - Math.max(v.ps, Math.hypot(v.vx, v.vz)) * DT;
          if (slip > maxSlip) maxSlip = slip;
          deepest = Math.min(deepest, Math.abs(across(sp, v)));
        });
        const tag = `u ${u}, side ${side}, ${mph} mph`;
        assert.ok(maxY <= SIDE_STEP + 1e-9, `${tag}: lifted to ${maxY.toFixed(2)} m`);
        assert.ok(maxDy <= 0.2, `${tag}: a step of ${maxDy.toFixed(2)} m`);
        assert.ok(deepest >= sp.width / 2 - 1e-6, `${tag}: its middle got ${(sp.width / 2 - deepest).toFixed(2)} m inside the ramp`);
        // Eased out of the side at 2 m/s at most, never thrown.
        assert.ok(maxSlip <= 0.06, `${tag}: moved ${maxSlip.toFixed(2)} m more than its speed in a step`);
      }
    }
  }
  // At an angle with the gas held: it glances off and goes on along the side, never onto the ramp there.
  for (const side of [-1, 1]) {
    const hd = -side * Math.PI / 4;
    const v = createVehicle('sedan', -3 - 6 * Math.cos(hd), side * (sp.width / 2 + 0.9) - 6 * Math.sin(hd), hd);
    v.vx = Math.cos(hd) * 10 * MPH; v.vz = Math.sin(hd) * 10 * MPH; v.speed = 10 * MPH;
    let maxY = 0, slow = 0;
    drive([v], [sp], 360, gas(1), (i) => { maxY = Math.max(maxY, v.y); if (i > 60 && Math.hypot(v.vx, v.vz) < 0.5) slow++; });
    assert.ok(maxY <= SIDE_STEP + 1e-9, `at 45 degrees, side ${side}: lifted to ${maxY.toFixed(2)} m`);
    assert.ok(slow === 0 && v.x > sp.half + 10, `at 45 degrees, side ${side}: went on along the side to x ${v.x.toFixed(1)} (${slow} steps standing)`);
  }
  // At a slope's foot the surface is a low step: the car drives onto it from the side.
  const v = createVehicle('sedan', 7.5, 9, -Math.PI / 2);
  v.vz = -4; v.speed = 4;
  let on = false, maxDy = 0;
  drive([v], [sp], 200, gas(0.3), () => { if (v.stuntRamp && v.y > 0) on = true; maxDy = Math.max(maxDy, Math.abs(v.y - v.py)); });
  assert.ok(on, 'onto the foot of the slope from the side');
  assert.ok(maxDy <= 0.2, `a step of ${maxDy.toFixed(2)} m at the foot`);
});

test('off the side of the top: the car falls to the street (it was put there in one step)', () => {
  const sp = makeSpot('stunt_t', 'T', 0, 0, 0, RAMP_LAND, false);
  for (const mph of [4, 12, 30]) {
    const v = createVehicle('sedan', 0, 0, Math.PI / 2);
    v.y = v.py = RAMP_LAND.height; v.rampH = RAMP_LAND.height; v.stuntRamp = true;
    v.vz = mph * MPH; v.speed = mph * MPH;
    let maxDy = 0, falling = 0, rose = false, maxSlip = 0;
    drive([v], [sp], 240, gas(0.5), () => {
      const dy = v.y - v.py;
      maxDy = Math.max(maxDy, Math.abs(dy));
      if (dy < 0) falling++;
      if (dy > 1e-9) rose = true;
      const slip = Math.hypot(v.x - v.px, v.z - v.pz) - Math.max(v.ps, Math.hypot(v.vx, v.vz)) * DT;
      if (slip > maxSlip) maxSlip = slip;
    });
    assert.ok(v.z > sp.width / 2 + 2 && v.y === 0 && !v.stuntRamp, `${mph} mph: on the street beside the ramp`);
    assert.ok(falling >= 25, `${mph} mph: fell for ${falling} steps`);
    assert.ok(maxDy <= 0.12 && !rose, `${mph} mph: a step of ${maxDy.toFixed(2)} m`);
    assert.ok(maxSlip <= 0.05, `${mph} mph: moved ${maxSlip.toFixed(2)} m more than its speed in a step`);
  }
});

test('a car put low on a ramp (or under a ramp that has just appeared) climbs to its surface, it does not pop up', () => {
  const sp = makeSpot('stunt_t', 'T', 0, 0, 0, RAMP_LAND, false);
  const v = createVehicle('sedan', 0, 0, 0);
  let maxDy = 0;
  drive([v], [sp], 60, gas(0), () => { maxDy = Math.max(maxDy, Math.abs(v.y - v.py)); });
  assert.ok(Math.abs(v.y - RAMP_LAND.height) < 1e-9, 'on the top');
  assert.ok(maxDy <= 0.06, `a step of ${maxDy.toFixed(2)} m`);
});

test('two cars one clear above the other do not touch; at the same height, or one a little above the other, they do', () => {
  const low = createVehicle('suv', 0, 0, 0), high = createVehicle('sedan', 0.5, 0.2, 0.3);
  assert.equal(carsClear(low, high), false);
  high.y = RAMP_LAND.height; // on the ramp's top, the SUV (1.85 m) under it
  assert.equal(carsClear(low, high), false, 'an SUV is higher than the ramp');
  high.y = VEHICLE_SPECS.suv.height + 0.05;
  assert.equal(carsClear(low, high), true);
  assert.equal(carsClear(high, low), true);
  const sports = createVehicle('sports', 0, 0, 0);
  high.y = RAMP_LAND.height;
  assert.equal(carsClear(sports, high), true, 'a sports car (1.2 m) under the top');
  // Over a parked sports car beside the middle of the top at 8 mph (the run that hit one there).
  const sp = makeSpot('stunt_t', 'T', 0, 0, 0, RAMP_LAND, false);
  const parked = createVehicle('sports', 0, 1.6, 0);
  parked.asleep = true;
  const v = createVehicle('sedan', -30, -1.3, 0);
  v.vx = 8 * MPH; v.speed = 8 * MPH;
  const r = drive([v, parked], [sp], 600, gas(0.4));
  assert.equal(r.crashes, 0, 'no crash with the car under the ramp');
  assert.ok(v.x > 20, 'went on');
});

// The ramp of the reports stood on Ocean Drive until 2026-12-28 (the owner flagged it: it hid the street). The same
// ramp is put back at its place here, the busiest curb in the region, so the rules are still tried there.
function oceanKicker(ramps) {
  assert.ok(!ramps.some((r) => Math.hypot(r.x - 4856.8, r.z - 389.6) < 200), 'no jump ramp on Ocean Drive');
  const r = makeSpot('stunt_ocean', 'Ocean Dr Kicker', 4856.8, 389.6, 1.764, RAMP_LAND, false);
  ramps.push(r);
  return r;
}

test('South Beach: curb spaces lie inside the Ocean Drive jump ramp, and no parked car, live or drawn, stands on any ramp', () => {
  const city = regionCity('south-beach');
  const ramps = [...(city.rampSpots || []).filter((r) => !r.water && !r.event), ...eventRamps(placeEvents(city))];
  const kicker = oceanKicker(ramps);
  assert.equal(kicker.width, RAMP_LAND.width);
  // The cause was two curb spaces inside the ramp's footprint. Between the
  // real curbs (2026-12-27) the Kicker stands clear of them, so the same ramp
  // is put over the curb nearest it as well, where two spaces lie inside.
  const curb = city.parkingSpots.filter((s) => !s.lot);
  assert.equal(curb.filter((s) => rampHeight(kicker, s.x, s.z) > 0).length, 0, 'the Kicker stands clear of the curb spaces');
  const near = curb.filter((s) => Math.hypot(s.x - kicker.x, s.z - kicker.z) < 60).map((s) => makeSpot('stunt_c', 'C', s.x, s.z, kicker.heading, RAMP_LAND, false));
  const over = near.find((r) => curb.filter((s) => rampHeight(r, s.x, s.z) > 0).length >= 2);
  assert.ok(over, 'a ramp over the curb');
  ramps.push(over);
  const inside = curb.filter((s) => rampHeight(over, s.x, s.z) > 0);
  assert.equal(rampUnder([over], inside[0].x, inside[0].z, inside[0].heading, 2.6, 1), over);
  assert.equal(rampUnder([kicker], kicker.x - kicker.az * 6, kicker.z + kicker.ax * 6, kicker.heading, 2.6, 1), null, 'a car beside the ramp is not on it');

  const W = buildWorld('south-beach', city);
  const fill = (spots, back = 25) => {
    const g = makeFightGame({ city, collision: W.collision, px: kicker.x - kicker.ax * back, pz: kicker.z - kicker.az * back });
    g.clock = 13;
    g.kinds = { car: {}, boat: {}, plane: {}, heli: {}, tank: {} };
    g.stunts = { spots };
    const p = createParkedCars(g);
    for (let i = 0; i < 300; i++) { g.time += 0.1; p.fixedUpdate(0.1); }
    return { g, p };
  };
  const onAny = (list, x, z, yaw, hl, hw) => list.some((r) => rectRectDepth(x, z, yaw, hl, hw, r.x, r.z, r.heading, r.half, r.width / 2) > 0);
  // Without the ramps a car parks in each of those spaces (as 0.19.0 had it with them).
  const before = fill([]);
  const there = before.g.vehicles.filter((v) => v.parked && rampHeight(over, v.x, v.z) > 0);
  assert.ok(there.length >= 2, `${there.length} parked cars where the ramp is`);
  // With them: none on a ramp, live or drawn, and the street still has its parked cars.
  const { g, p } = fill(ramps);
  const live = g.vehicles.filter((v) => v.parked);
  assert.ok(live.length >= 10, `${live.length} live parked cars near`);
  for (const v of live) assert.ok(!onAny(ramps, v.x, v.z, v.heading, v.spec.length / 2, v.spec.width / 2), `a ${v.spec.id} parked on a ramp at ${v.x.toFixed(1)}, ${v.z.toFixed(1)}`);
  const f = fill(ramps, 80).p.curbField; // (most near ones are live: seen from further back)
  assert.ok(f && f.n > 0, 'drawn curb cars near');
  for (let i = 0; i < f.n; i++) assert.ok(!onAny(ramps, f.x[i], f.z[i], f.yaw[i], 2.0, 0.9), `a drawn curb car on a ramp at ${f.x[i].toFixed(1)}, ${f.z[i].toFixed(1)}`);
  // A ramp that appears under a parked car (a mission's ramp truck): the car goes.
  const car = live.find((v) => !v.removed);
  const spot = makeSpot('story_t', 'T', car.x, car.z, car.heading, { slope: 6, top: 4, height: 1.5, width: 4.2 }, false);
  ramps.push(spot);
  for (let i = 0; i < 10; i++) { g.time += 0.1; p.fixedUpdate(0.1); }
  assert.ok(car.removed, 'the parked car under the new ramp is gone');
  assert.ok(p.stats.offRamp >= 1);
  ramps.pop();
});

// The burn-in (docs/BURNIN.md, 15 screen profiles): the scripted driver took
// the Ocean Drive Kicker straight at 41 mph and, 18 m past the ramp's middle
// and still 1.4 m up, met the roof of a drawn curb car: the flight stops a
// craft at anything taller than its height (systems/stunts.js stepFlight),
// so it lost four fifths of its speed in one step, was put 0.5 m aside, the
// camera jumped 1.5 ft and a jump event there ends in "Bad landing". The
// curb lane runs on under the flight line on both sides of the ramp. Now no
// car parks in a land ramp's landing run (world/stunts.js RAMP_RUN).
test('South Beach: no parked car, live or drawn, stands in the landing run of a ramp', () => {
  const city = regionCity('south-beach');
  const ramps = [...(city.rampSpots || []).filter((r) => !r.water && !r.event), ...eventRamps(placeEvents(city))];
  const kicker = oceanKicker(ramps);
  // The run is as long as the fastest flight a jump event asks for, and a car.
  assert.ok(RAMP_RUN >= jumpDistance(JUMP_CAP, kicker.angle, kicker.height) + 5, 'the run covers a jump event\'s longest flight');
  // The rule itself: a car on the ramp's line 30 m past its middle is in the run, one beside the line is not.
  const on = (al, lat) => rampUnder([kicker], kicker.x + kicker.ax * al - kicker.az * lat, kicker.z + kicker.az * al + kicker.ax * lat, kicker.heading, 2.6, 1, RAMP_PARK_GAP, RAMP_RUN);
  assert.equal(on(30, 0), kicker);
  assert.equal(on(-60, 1.5), kicker);
  assert.equal(on(30, 6), null, 'the lane beside the run keeps its cars');
  assert.equal(on(kicker.half + RAMP_RUN + 6, 0), null, 'past the run cars park again');
  assert.equal(rampUnder([kicker], kicker.x + kicker.ax * 30, kicker.z + kicker.az * 30, kicker.heading, 2.6, 1), null, 'without a run only the ramp itself counts');

  const W = buildWorld('south-beach', city);
  const inRun = (x, z, yaw, hl, hw) => ramps.some((r) => rectRectDepth(x, z, yaw, hl, hw, r.x, r.z, r.heading, r.half + RAMP_RUN, r.width / 2) > 0);
  const fill = (spots, al) => {
    const g = makeFightGame({ city, collision: W.collision, px: kicker.x + kicker.ax * al, pz: kicker.z + kicker.az * al });
    g.clock = 13;
    g.kinds = { car: {}, boat: {}, plane: {}, heli: {}, tank: {} };
    g.stunts = { spots };
    const p = createParkedCars(g);
    for (let i = 0; i < 300; i++) { g.time += 0.1; p.fixedUpdate(0.1); }
    return { g, p };
  };
  // The cause: without the rule cars park under the flight line (seen from both ends of the run).
  let under = 0;
  for (const al of [-25, 40]) {
    const { g, p } = fill([], al);
    under += g.vehicles.filter((v) => v.parked && inRun(v.x, v.z, v.heading, v.spec.length / 2, v.spec.width / 2)).length;
    const f = p.curbField;
    for (let i = 0; i < f.n; i++) if (inRun(f.x[i], f.z[i], f.yaw[i], 2.0, 0.9)) under++;
  }
  assert.ok(under >= 2, `${under} parked cars in a landing run without the rule`);
  let drawn = 0;
  for (const al of [-25, 40, -70]) {
    const { g, p } = fill(ramps, al);
    const live = g.vehicles.filter((v) => v.parked);
    assert.ok(live.length >= 10, `${live.length} live parked cars near (the street keeps its cars)`);
    for (const v of live) assert.ok(!inRun(v.x, v.z, v.heading, v.spec.length / 2, v.spec.width / 2), `a ${v.spec.id} parked in a landing run at ${v.x.toFixed(1)}, ${v.z.toFixed(1)}`);
    const f = p.curbField;
    drawn += f.n;
    for (let i = 0; i < f.n; i++) assert.ok(!inRun(f.x[i], f.z[i], f.yaw[i], 2.0, 0.9), `a drawn curb car in a landing run at ${f.x[i].toFixed(1)}, ${f.z[i].toFixed(1)}`);
  }
  assert.ok(drawn > 0, 'drawn curb cars near');
});

// The burn-in's camera trace over the Kicker (docs/BURNIN.md): the height
// the camera follows was alpha * y, because a car's height before the step
// was never kept (py stood at 0). On a screen that draws two frames a step
// it went 1.36, 0.02, 0.07 ... 0.63, 2.69, 2.46, 0.01, 2.57 m while the car
// rose and fell smoothly, and the camera moved 2.5 ft up in one frame.
test('in a jump the height the camera follows stays between the car\'s heights of the last two steps (it was alpha * y)', () => {
  const sp = makeSpot('stunt_t', 'T', 4856.7, 389.6, 1.764, RAMP_LAND, false);
  const c = Math.cos(sp.heading), s = Math.sin(sp.heading);
  const v = createVehicle('sedan', sp.x - c * 30, sp.z - s * 30, sp.heading);
  v.vx = c * 40 * MPH; v.vz = s * 40 * MPH; v.speed = 40 * MPH;
  let top = 0, worst = 0, worstOld = 0, last = 0, maxMove = 0, frames = 0;
  let before = 0;
  drive([v], [sp], 420, gas(1), (i) => {
    // Two drawn frames a step (a 120 Hz screen), then uneven ones: the share of the step drawn.
    for (const alpha of i % 7 === 3 ? [0.03, 0.31, 0.9] : [0.5, 1]) {
      const y = shownY(v, alpha);
      const lo = Math.min(before, v.y), hi = Math.max(before, v.y);
      worst = Math.max(worst, lo - y, y - hi);
      worstOld = Math.max(worstOld, Math.abs(alpha * v.y - (before + (v.y - before) * alpha)));
      if (frames++) maxMove = Math.max(maxMove, Math.abs(y - last));
      last = y;
    }
    if (v.y > top) top = v.y;
    before = v.y;
  });
  assert.ok(top > 2, `the car flew (${top.toFixed(2)} m up)`);
  assert.ok(worstOld > 1, `the old height was up to ${worstOld.toFixed(2)} m off`);
  assert.ok(worst <= 1e-9, `the height followed is ${worst.toFixed(3)} m outside the last two steps`);
  assert.ok(maxMove < 0.25, `the height followed moves ${maxMove.toFixed(2)} m between two frames`);
  // A sleeping craft is not stepped: it stands at its own height, whatever was kept.
  assert.equal(shownY({ y: 1.5, py: 0, asleep: true }, 0.3), 1.5);
  assert.equal(shownY({ y: 1.5 }, 0.3), 1.5);
  // The game's loop keeps it for every craft before its step, and the camera and the drawn car use it.
  const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  assert.match(game, /keepShown\(v\);/);
  assert.match(game, /camTarget\.y = shownY\(v, alpha\);/);
  assert.match(readFileSync(new URL('../src/render/vehiclemesh.js', import.meta.url), 'utf8'), /const y = shownY\(v, alpha\);/);
});
