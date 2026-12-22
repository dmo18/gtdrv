// The race proof's traffic sense (scripts/seen/avoid.mjs): pass a stopped car in a free lane,
// stay off the sidewalk, brake behind a queue when no lane is free, hold the lane when clear.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickLane, pickLaneSource } from '../scripts/seen/avoid.mjs';

// A straight road along +x, 4 lanes wide (z from -7 to +7); the car on the line z = 0.
const road = (x, z) => Math.abs(z) < 7;
const base = (cars, extra = {}) => ({ x: 0, z: 0, speed: 14, ax: 0, az: 0, ux: 1, uz: 0, off: 0, cars, onRoad: road, ...extra });
const car = (x, z, vx = 0) => [x, z, vx, 0, 2.3, 0.95];

test('clear road: keeps the route line', () => {
  assert.deepEqual(pickLane(base([])), { off: 0, clear: Infinity });
});

test('a stopped car ahead: moves out a lane to pass it', () => {
  const r = pickLane(base(car(25, 0)));
  assert.equal(r.clear, Infinity);
  assert.equal(Math.abs(r.off), 3.4);
});

test('the lane beside is taken too: passes on the other side', () => {
  // Right of +x is +z here (x east, z south): the blocked side is +3.4.
  const r = pickLane(base([...car(25, 0), ...car(22, 3.4)]));
  assert.equal(r.off, -3.4);
  assert.equal(r.clear, Infinity);
});

test('never passes over the sidewalk: brakes behind the queue instead', () => {
  const narrow = (x, z) => Math.abs(z) < 2;
  const r = pickLane(base(car(25, 0), { onRoad: narrow }));
  assert.ok(r.clear < 30, 'brakes for the car ahead, clear ' + r.clear);
  assert.equal(r.off, 0);
});

test('a car ahead going as fast: no pass needed', () => {
  assert.equal(pickLane(base(car(25, 0, 14))).off, 0);
});

test('the source runs on its own (it is sent into the page)', () => {
  const fn = new Function('return ' + pickLaneSource)();
  assert.deepEqual(fn(base(car(25, 0))), pickLane(base(car(25, 0))));
});

test('a palm or post in the passing lane: picks the lane with nothing standing in it', () => {
  // A post at z = -3.4 (the left lane), 20 m ahead: the left pass is blocked, the right one is free.
  const lineClear = (x0, z0, x1, z1) => !(Math.min(x0, x1) <= 20 && Math.max(x0, x1) >= 19 && Math.min(z0, z1) <= -3 && Math.max(z0, z1) >= -3.8);
  const r = pickLane(base(car(25, 0), { lineClear }));
  assert.equal(r.off, 3.4);
});

test('back on the route line once the car is passed', () => {
  assert.equal(pickLane(base(car(-8, 0), { off: -3.4, z: -3.4 })).off, 0);
});

test('stopped close behind a standing car: no way past at speed, a way past when squeezing by', () => {
  // The car stands 6 m ahead and 1 m to the right; the driver has stopped behind it (speed 0).
  const s = base(car(6, 1), { speed: 0 });
  const wide = pickLane(s);
  assert.ok(wide.clear < 8, 'at racing room every lane touches it: ' + wide.clear);
  const tight = pickLane({ ...s, tight: true });
  assert.equal(tight.clear, Infinity);
  assert.equal(tight.off, -3.4, 'past on the free side, the left');
});

test('squeezing by still never leaves the road or goes through a car', () => {
  const narrow = (x, z) => Math.abs(z) < 2;
  const r = pickLane(base(car(6, 0), { speed: 0, onRoad: narrow, tight: true }));
  assert.ok(r.clear < 8, 'blocked on a one lane road: ' + r.clear);
});
