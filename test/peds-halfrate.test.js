// Far, calm walkers at half rate (systems/peds.js glide + catchUp): the
// glide moves the drawn place smoothly, and the full step after it starts
// from where the last full step left the walker, with twice the dt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { glide, catchUp, calmFar, HALF_RATE_R } from '../src/systems/peds.js';

const ped = () => ({ active: true, life: 'ok', state: 'walking', x: 10, z: 5, px: 10, pz: 5, heading: 0, pheading: 0, vx: 1.2, vz: -0.4, speed: 1.26, stride: 1, panicT: 0, asideT: 0, fade: 0 });

test('half rate: only calm walkers, beyond the ring', () => {
  assert.ok(HALF_RATE_R >= 30);
  assert.equal(calmFar(ped()), true);
  for (const k of [{ state: 'fleeing' }, { state: 'crossing' }, { panicT: 1 }, { asideT: 0.5 }, { life: 'down' }, { fade: 0.3 }]) assert.equal(calmFar({ ...ped(), ...k }), false, JSON.stringify(k));
});

test('half rate: a glide moves the drawn place by v dt; catchUp undoes it before the full step', () => {
  const p = ped(), dt = 1 / 60;
  glide(p, dt);
  assert.ok(Math.abs(p.x - (10 + 1.2 * dt)) < 1e-12 && Math.abs(p.z - (5 - 0.4 * dt)) < 1e-12);
  assert.equal(p.px, 10);
  assert.ok(p.stride > 1, 'legs keep walking');
  const gx = p.x, gz = p.z;
  // An inactive walker's stepPed returns at once: catchUp then leaves it
  // back at the full step's place, drawn from the glided one.
  p.active = false;
  catchUp(p, dt, {});
  assert.ok(Math.abs(p.x - 10) < 1e-12 && Math.abs(p.z - 5) < 1e-12, 'back where the last full step left it');
  assert.ok(Math.abs(p.stride - 1) < 1e-9, 'stride taken back');
  assert.equal(p.px, gx);
  assert.equal(p.pz, gz);
  assert.equal(p.glided, false);
});
