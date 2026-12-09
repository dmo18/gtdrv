// The 90 minute burn-in soak (tablet, night, rain): a car that came off the Ocean Drive
// Kicker at an angle fell onto the bench beside it. The moment its height dropped under
// the bench's top (0.9 m) the flight code treated the bench as a wall: the car was put
// 1.4 m beside it in one step and lost four fifths of its speed (10.9 to 2.2 m/s), although
// a bench gives way to any car on the street. Now a prop that gives way does so to a craft
// in the air too, and a craft that comes down onto a low hard solid is eased off it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEvents } from '../src/core/events.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { createVehicle, stepVehicle } from '../src/entities/vehicle.js';
import { makeSpot, RAMP_LAND } from '../src/world/stunts.js';
import { createStunts } from '../src/systems/stunts.js';
import { keepShown } from '../src/core/camfollow.js';

const DT = 1 / 60;
const MPH = 0.44704;
const flatCity = { nodes: [], edges: [], shoreDist: () => 500 };

// A jump off the ramp along its axis at `mph`; `put(col, sp)` places solids. Returns what
// the flight did.
function jump(mph, put) {
  const sp = makeSpot('stunt_t', 'T', 0, 0, 0, RAMP_LAND, false);
  const col = createCollisionWorld();
  const v = createVehicle('sedan', -30, 0, 0);
  v.vx = mph * MPH;
  v.speed = mph * MPH;
  const game = { events: createEvents(), vehicles: [v], progress: { medals: {} }, player: { vehicle: v }, time: 0, collision: col };
  const stunts = createStunts(game, { spots: [sp] });
  const world = { collision: col, city: flatCity, time: 0 };
  const gas = { steer: 0, throttle: 1, brake: 0, handbrake: false, steerShape: true };
  const out = { v, sp, col, maxSlip: 0, slipInAir: 0, airSteps: 0, minAirSpeed: 99, lowAir: 0, landedAt: null };
  if (put) put(col, sp, out);
  for (let i = 0; i < 600; i++) {
    keepShown(v);
    const ps = Math.hypot(v.vx, v.vz), px = v.x, pz = v.z;
    stepVehicle(v, gas, DT, world);
    stunts.fixedUpdate(DT);
    game.time += DT;
    const air = !!(v.air && v.air.on);
    const slip = Math.hypot(v.x - px, v.z - pz) - Math.max(ps, Math.hypot(v.vx, v.vz)) * DT;
    if (slip > out.maxSlip) out.maxSlip = slip;
    if (air) {
      out.airSteps++;
      if (slip > out.slipInAir) out.slipInAir = slip;
      out.minAirSpeed = Math.min(out.minAirSpeed, Math.hypot(v.vx, v.vz));
      if (v.y < 0.9) out.lowAir++;
    } else if (out.airSteps > 0 && !out.landedAt) out.landedAt = { x: v.x, z: v.z };
  }
  return out;
}

// Where a clean jump at this speed is in the air under 0.9 m (coming down), for the solids.
function lowSpot(mph) {
  const sp = makeSpot('stunt_t', 'T', 0, 0, 0, RAMP_LAND, false);
  const col = createCollisionWorld();
  const v = createVehicle('sedan', -30, 0, 0);
  v.vx = mph * MPH;
  v.speed = mph * MPH;
  const game = { events: createEvents(), vehicles: [v], progress: { medals: {} }, player: { vehicle: v }, time: 0, collision: col };
  const stunts = createStunts(game, { spots: [sp] });
  const world = { collision: col, city: flatCity, time: 0 };
  const gas = { steer: 0, throttle: 1, brake: 0, handbrake: false, steerShape: true };
  let top = 0;
  for (let i = 0; i < 600; i++) {
    keepShown(v);
    stepVehicle(v, gas, DT, world);
    stunts.fixedUpdate(DT);
    const air = !!(v.air && v.air.on);
    if (air && v.y > top) top = v.y;
    // Past the ramp, falling, just under the solid's top.
    if (air && v.vy < 0 && v.y < 0.8 && v.x > sp.half + 2) return { x: v.x, y: v.y, top };
  }
  return null;
}

test('a falling car meets a bench (a prop that gives way): it goes through, as on the street (it was put 1.4 m aside and stopped)', () => {
  for (const mph of [30, 45, 60]) {
    const at = lowSpot(mph);
    assert.ok(at && at.top > 1.2, `${mph} mph: the jump comes down past the ramp (${JSON.stringify(at)})`);
    let bench = null;
    const r = jump(mph, (col) => {
      bench = col.addBox(at.x - 0.3, -0.85, at.x + 0.3, 0.85, 0.9, 'prop');
      bench.brk = { breakSpeed: 0, slow: 0.06 };
    });
    assert.equal(bench.off, true, `${mph} mph: the bench gave way`);
    assert.ok(r.slipInAir <= 0.05, `${mph} mph: moved ${r.slipInAir.toFixed(2)} m more than its speed in a step in the air`);
    assert.ok(r.minAirSpeed > mph * MPH * 0.7, `${mph} mph: kept its speed (${r.minAirSpeed.toFixed(1)} m/s at the least)`);
    assert.ok(r.maxSlip <= 0.05, `${mph} mph: never moved in a jump (${r.maxSlip.toFixed(2)} m)`);
  }
});

test('a falling car comes down onto a low hard solid: eased off it, a quarter meter a step at most (it was one move)', () => {
  for (const mph of [30, 45, 60]) {
    const at = lowSpot(mph);
    // A planter in the flight line, its near face a little before the place where the car is under its top.
    const r = jump(mph, (col) => { col.addBox(at.x - 0.6, -1.2, at.x + 3, 1.2, 0.9, 'planter'); });
    assert.ok(r.lowAir > 0, `${mph} mph: the car came down`);
    assert.ok(r.slipInAir <= 0.25 + 0.02, `${mph} mph: moved ${r.slipInAir.toFixed(2)} m more than its speed in a step in the air`);
    assert.ok(r.minAirSpeed < mph * MPH * 0.5, `${mph} mph: the crash took its speed`);
    assert.ok(Number.isFinite(r.v.x) && r.v.y === 0, `${mph} mph: back on the street`);
  }
});

test('a wall in the flight line taller than the car flies still stops it at once', () => {
  const at = lowSpot(45);
  const r = jump(45, (col, sp) => { col.addBox(sp.half + 6, -8, sp.half + 7, 8, 12, 'building'); });
  assert.ok(at && r.v.x < 15 + 0.5, `stopped at the wall (x ${r.v.x.toFixed(1)})`);
  assert.ok(r.minAirSpeed < 5, 'the crash took its speed');
});
