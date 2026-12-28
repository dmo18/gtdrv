// The owner, 2026-12-28: "do another review for things exactly like that. Logical things
// that you should have caught." Cars that nobody is in stay put after a hit, a tank goes
// through what a car can knock over, and a blast throws the drawn parked cars.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createVehicle, stepVehicle, collideVehicles } from '../src/entities/vehicle.js';
import { createTank, stepTank } from '../src/entities/tank.js';
import { createCollisionWorld, CAR_BRK } from '../src/world/collision.js';

const DT = 1 / 60;

test('a car you got out of is in park once it has stopped: a hit shoves it and it stays', () => {
  const a = createVehicle('sedan', -12, 0, 0);
  const b = createVehicle('sedan', 0, 0, 0);
  // Somebody was at the wheel (drove it here), then got out with it at rest.
  stepVehicle(b, { steer: 0, throttle: 0, brake: 1 }, DT, null);
  assert.equal(b.parked, undefined, 'not one of the world\'s parked cars');
  for (let i = 0; i < 30; i++) stepVehicle(b, null, DT, null);
  a.vx = 18;
  a.speed = 18;
  for (let i = 0; i < 600; i++) {
    stepVehicle(a, { steer: 0, throttle: 0, brake: 1 }, DT, null);
    stepVehicle(b, null, DT, null);
    collideVehicles(a, b);
  }
  assert.ok(b.x > 2 && b.x < 10, `moved ${b.x.toFixed(1)} m`);
  assert.ok(Math.hypot(b.vx, b.vz) < 0.05, 'and stopped');
  assert.equal(b.brake, 0, 'no brake lights on an empty car');
});

test('a car you jump out of at speed still rolls on', () => {
  const c = createVehicle('sedan', 0, 0, 0);
  c.vx = 12;
  c.speed = 12;
  for (let i = 0; i < 120; i++) stepVehicle(c, null, DT, null);
  assert.ok(c.x > 14, `rolled ${c.x.toFixed(1)} m in 2 s`);
});

test('a tank goes through a bench, a sign and a lamp post instead of stopping at them', () => {
  for (const [name, brk] of [['bench', { breakSpeed: 0, slow: 0.06 }], ['lamp post', { breakSpeed: 8, slow: 0.12 }]]) {
    const col = createCollisionWorld();
    const s = col.addCircle(10, 0, 0.3, 5);
    s.brk = brk;
    const t = createTank(undefined, 0, 0, 0);
    for (let i = 0; i < 600; i++) stepTank(t, { steer: 0, throttle: 1, brake: 0 }, DT, { collision: col });
    assert.ok(t.x > 14, `${name}: the tank is past it (${t.x.toFixed(1)} m)`);
    assert.ok(s.off, `${name}: broken`);
  }
});

test('a tank driving into a drawn parked car asks for a real one (it was a wall)', () => {
  const col = createCollisionWorld();
  const s = col.addBox(9, -1, 11, 1, 1.4, 'car');
  s.brk = CAR_BRK;
  let asked = 0;
  col.setCarBreak((shape) => { asked++; shape.off = true; return true; });
  const t = createTank(undefined, 0, 0, 0);
  for (let i = 0; i < 600; i++) stepTank(t, { steer: 0, throttle: 1, brake: 0 }, DT, { collision: col });
  assert.equal(asked, 1);
  assert.ok(t.x > 12, `past it (${t.x.toFixed(1)} m)`);
});
