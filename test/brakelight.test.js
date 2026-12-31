import test from 'node:test';
import assert from 'node:assert/strict';
import { brakeAsk, brakeLit } from '../src/core/brakelight.js';
import { createVehicle, stepVehicle } from '../src/entities/vehicle.js';

test('brake lights: lit by the pedal going forward and at rest, dark while reversing on the same button', () => {
  assert.equal(brakeLit({ brake: 1, throttle: 0, speed: 20, gear: 3 }), true);
  assert.equal(brakeLit({ brake: 1, throttle: 0, speed: 0, gear: 1 }), true);
  assert.equal(brakeLit({ brake: 1, throttle: 0, speed: -6, gear: 0 }), false);
  assert.equal(brakeLit({ brake: 0, throttle: 1, speed: -6, gear: 0 }), true, 'gas against a reverse roll is braking');
  assert.equal(brakeLit({ brake: 0, throttle: 0, speed: 0, gear: 1, handbrake: true }), true);
  assert.equal(brakeLit({ brake: 0.3, speed: 0 }), true, 'traffic cars carry no gear');
  assert.equal(brakeAsk({ brake: 0, throttle: 1, speed: 10, gear: 2 }), 0);
});

test('brake lights: a real car held on BRAKE from rest backs up with its brake lights off', () => {
  const v = createVehicle('sports', 0, 0, 0);
  const c = { steer: 0, throttle: 0, brake: 1, handbrake: false };
  let litWhileBacking = 0, backing = 0;
  for (let i = 0; i < 240; i++) {
    stepVehicle(v, c, 1 / 60);
    if (v.speed < -1) { backing++; if (brakeLit(v)) litWhileBacking++; }
  }
  assert.ok(backing > 60, 'the car reversed: ' + backing);
  assert.equal(litWhileBacking, 0);
});
