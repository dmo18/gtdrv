// The owner, 2026-12-25: "when you're driving and you hit a car that's locked
// and unavailable, they're invincible and your car gets destroyed no matter
// how hard you hit them". The cars drawn in the parking lanes and the lot
// bays had no vehicle behind them: walls. A hit now puts a real car there
// (systems/parked.js shoveStatic) and throws it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { createCollisionWorld, attachLotCollision, CAR_SHOVE_V } from '../src/world/collision.js';
import { createParkedCars } from '../src/systems/parked.js';
import { createVehicle, stepVehicle, collideVehicles, sweepVehicles } from '../src/entities/vehicle.js';
import { makeFightGame } from './fightgame.js';

const DT = 1 / 60;
const data = JSON.parse(fs.readFileSync(new URL('../src/world/data/miami-downtown.json', import.meta.url), 'utf8'));
const city = createMiamiCity(data, { region: 'miami-downtown' });
const { x: sx, z: sz } = city.spawn;

function setup() {
  const collision = createCollisionWorld();
  attachLotCollision(city, collision);
  const g = makeFightGame({ city, collision, px: sx, pz: sz });
  g.clock = 13;
  g.kinds = { car: {}, boat: {}, plane: {}, heli: {}, tank: {} };
  const p = createParkedCars(g);
  for (let i = 0; i < 300; i++) p.fixedUpdate(0.1);
  return { g, p, collision };
}

// A static curb car with shapes and a clear 9 m run at its side: the car's index in the
// collision list and the unit direction of the run.
function sideRun(p, collision) {
  const f = p.curbField;
  for (let i = 0; i < f.nCol; i++) {
    const x = f.col[i * 3], z = f.col[i * 3 + 1], yaw = f.col[i * 3 + 2];
    for (const sgn of [1, -1]) {
      const dx = -Math.sin(yaw) * sgn, dz = Math.cos(yaw) * sgn;
      let clear = true;
      for (let d = 3.2; d <= 12 && clear; d += 0.8) clear = !collision.resolveCircle(x - dx * d, z - dz * d, 1.3, 0).hit;
      if (clear) return { i, x, z, yaw, dx, dz };
    }
  }
  return null;
}

function ram(speed) {
  const { g, p, collision } = setup();
  const run = sideRun(p, collision);
  assert.ok(run, 'a static curb car with a clear run at its side');
  assert.ok(collision.resolveCircle(run.x, run.z, 0.3, 0).hit, 'solid before the hit');
  const car = createVehicle('sedan', run.x - run.dx * 9, run.z - run.dz * 9, Math.atan2(run.dz, run.dx));
  car.vx = run.dx * speed;
  car.vz = run.dz * speed;
  car.speed = speed;
  g.addVehicle(car);
  g.player.vehicle = car;
  const health0 = car.health;
  const gas = { steer: 0, throttle: speed > 5 ? 0.5 : 0.15, brake: 0, handbrake: false };
  let minSpeed = speed, maxOther = 0, other = null;
  for (let k = 0; k < 120; k++) {
    for (const v of g.vehicles) if (!v.asleep) stepVehicle(v, v === car ? gas : null, DT, g.world);
    for (let a = 0; a < g.vehicles.length; a++) {
      for (let b = a + 1; b < g.vehicles.length; b++) {
        const A = g.vehicles[a], B = g.vehicles[b];
        if (A.asleep && B.asleep) continue;
        sweepVehicles(A, B, DT, collision);
        if (collideVehicles(A, B, collision)) { A.asleep = false; B.asleep = false; }
      }
    }
    g.player.x = car.x;
    g.player.z = car.z;
    p.fixedUpdate(DT);
    if (!other) other = g.vehicles.find((v) => v.shoved) || null;
    if (other) maxOther = Math.max(maxOther, Math.hypot(other.vx, other.vz));
    if (k < 45) minSpeed = Math.min(minSpeed, Math.hypot(car.vx, car.vz)); // through the hit (later it meets what stands behind)
  }
  return { g, p, collision, run, car, other, minSpeed, maxOther, lost: health0 - car.health };
}

test('ramming a drawn curb car makes it a real car and throws it: it is not a wall', () => {
  const r = ram(18);
  assert.ok(r.other, 'a real car stands where the drawn one stood');
  assert.ok(Math.hypot(r.other.px - r.run.x, r.other.pz - r.run.z) < 40);
  // Thrown: the struck car takes a good share of the speed, and the player keeps going.
  assert.ok(r.maxOther > 5, `the struck car reached ${r.maxOther.toFixed(1)} m/s`);
  assert.ok(Math.hypot(r.other.x - r.run.x, r.other.z - r.run.z) > 2, 'and moved from its place');
  assert.ok(r.minSpeed > 3, `the player's car never stopped dead (${r.minSpeed.toFixed(1)} m/s at the least)`);
  assert.ok(!r.car.wrecked && r.lost < r.car.spec.health * 0.35, `damage ${r.lost.toFixed(0)}`);
  assert.ok(r.other.health < r.other.spec.health, 'the struck car is damaged too');
  // Its place is empty now: no shape, no drawn car.
  assert.ok(Math.hypot(r.other.x - r.run.x, r.other.z - r.run.z) < 2.5 || !r.collision.resolveCircle(r.run.x, r.run.z, 0.3, 0).hit, 'no wall left behind');
  for (let i = 0; i < r.p.curbField.n; i++) assert.ok(Math.hypot(r.p.curbField.x[i] - r.run.x, r.p.curbField.z[i] - r.run.z) > 1, 'the drawn car is gone');
  // Like any parked car: empty, unlocked.
  assert.ok(!r.other.driver && r.other.kind === 'car');
});

test('a touch under the shove speed leaves the drawn car standing', () => {
  const r = ram(CAR_SHOVE_V * 0.5);
  assert.equal(r.other, null);
  assert.ok(r.collision.resolveCircle(r.run.x, r.run.z, 0.3, 0).hit, 'still solid');
});

test('the same ram twice gives the same cars in the same places', () => {
  const a = ram(18), b = ram(18);
  assert.equal(a.other.spec.id, b.other.spec.id);
  assert.equal(a.other.x, b.other.x);
  assert.equal(a.car.x, b.car.x);
});

test('a drawn lot bay car hit by a vehicle becomes a real one too, and its bay empties', () => {
  const { g, p, collision } = setup();
  const f = p.lotField;
  assert.ok(f.n > 0, 'lot cars near the start');
  let at = -1, shape = null;
  for (let i = 0; i < f.n && at < 0; i++) {
    const res = collision.resolveCircle(f.x[i], f.z[i], 0.3, 0);
    if (res.brk && res.brk.brk.car && res.brk.kind === 0) { at = i; shape = res.brk; }
  }
  assert.ok(at >= 0, 'a bay car with its box');
  const x = f.x[at], z = f.z[at], spec = p.carSpecs[f.spec[at]], color = f.color[at];
  const by = createVehicle('sedan', x - 4, z, 0);
  assert.equal(collision.breakShape(shape, 0, 0, null), null, 'not by a blast (no vehicle)');
  assert.ok(collision.breakShape(shape, 12, 0, by));
  const made = g.vehicles.find((v) => v.shoved);
  assert.ok(made && made.spec.id === spec && made.color === color, 'the same model and paint');
  assert.ok(Math.hypot(made.x - x, made.z - z) < 0.01);
  assert.ok(!collision.resolveCircle(x, z, 0.3, 0).hit, 'the box no longer stops anything');
  // Through an hour change and the refreshes the bay stays empty while the player is near.
  g.clock = 14;
  for (let i = 0; i < 20; i++) p.fixedUpdate(0.1);
  assert.ok(!collision.resolveCircle(x, z, 0.3, 0).hit || Math.hypot(made.x - x, made.z - z) < 3);
  for (let i = 0; i < f.n; i++) assert.ok(Math.hypot(f.x[i] - x, f.z[i] - z) > 1, 'no drawn car in the bay');
});

// The owner, 2026-12-28: "once you hit a car it keeps rolling ... it was initially in
// park so it should move but stay in park". A rear hit at 40 mph rolled it 52 m.
test('a struck parked car is shoved a few car lengths and stops: it stands in park', () => {
  for (const [name, yaw] of [['from behind', 0], ['from the side', Math.PI / 2], ['head on', Math.PI], ['at an angle', 0.6]]) {
    const a = createVehicle('sedan', -8, 0, 0);
    a.vx = 18;
    a.speed = 18;
    const b = createVehicle('sedan', 0, 0, yaw);
    b.parked = true;
    let max = 0, stopAt = -1, back = 0;
    for (let i = 0; i < 600; i++) {
      stepVehicle(a, { steer: 0, throttle: 0, brake: 1 }, DT, null);
      stepVehicle(b, null, DT, null);
      collideVehicles(a, b);
      const s = Math.hypot(b.vx, b.vz);
      if (s > max) max = s;
      if (max > 1 && s < 0.05 && stopAt < 0) stopAt = i * DT;
      if (stopAt >= 0) back = Math.max(back, s);
    }
    assert.ok(max > 8, `${name}: thrown at ${max.toFixed(1)} m/s`);
    const moved = Math.hypot(b.x, b.z);
    assert.ok(moved > 2 && moved < 10, `${name}: moved ${moved.toFixed(1)} m`);
    assert.ok(stopAt > 0 && stopAt < 2.5, `${name}: at rest after ${stopAt.toFixed(1)} s`);
    assert.ok(back < 0.1, `${name}: and stays there (never backs up or rolls on)`);
  }
  // A car somebody drove and left (not parked any more) still coasts as before.
  const c = createVehicle('sedan', 0, 0, 0);
  c.vx = 10;
  c.speed = 10;
  for (let i = 0; i < 120; i++) stepVehicle(c, null, DT, null);
  assert.ok(c.x > 12, `a left car rolls on (${c.x.toFixed(1)} m in 2 s)`);
});

// A rocket beside a drawn parked car did nothing to it (2026-12-28 review).
test('an explosion beside a drawn parked car makes it a real one and damages it', () => {
  const { g, p, collision } = setup();
  const run = sideRun(p, collision);
  assert.ok(run);
  const combat = g.combat;
  combat.explode(run.x, 0.5, run.z, 6);
  for (let i = 0; i < 30; i++) combat.fixedUpdate(DT);
  const made = g.vehicles.find((v) => v.shoved && Math.hypot(v.px - run.x, v.pz - run.z) < 12);
  assert.ok(made, 'a real car stands where the drawn one stood');
  assert.ok(g.vehicles.some((v) => v.shoved && v.health < v.spec.health), 'and the blast damaged it');
});

test('shooting a drawn parked car makes it a real one that takes the damage', () => {
  const { g, p, collision } = setup();
  const run = sideRun(p, collision);
  assert.ok(run);
  const combat = g.combat;
  const actor = g.player.walker;
  actor.x = run.x - run.dx * 8;
  actor.z = run.z - run.dz * 8;
  for (let i = 0; i < 180; i++) {
    combat.fire(actor, run.dx, -0.05, run.dz, null, 'pistol');
    combat.fixedUpdate(DT);
  }
  const hit = g.vehicles.find((v) => v.shoved && v.health < v.spec.health);
  assert.ok(hit, 'a real car, damaged');
  assert.ok(Math.hypot(hit.x - run.x, hit.z - run.z) < 3);
});
