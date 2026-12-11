// The veil after travel or Continue (QA report 0.48.2, item 4): it lifts
// only after the new place was drawn and played a moment (the HUD has its
// points), with some traffic about, and never waits for ever.
import test from 'node:test';
import assert from 'node:assert/strict';
import { arrivalReady, carsNear, ARRIVE_FRAMES, ARRIVE_CARS, ARRIVE_MAX_MS, ARRIVE_HARD_MS, ARRIVE_NEAR, ARRIVE_PLAY_S } from '../src/core/travel.js';

test('arrivalReady: frames, play and cars first, a time limit after that', () => {
  const P = ARRIVE_PLAY_S;
  assert.equal(arrivalReady(0, 0, 10, 0), false, 'nothing drawn yet');
  assert.equal(arrivalReady(ARRIVE_FRAMES, 0, 10, 100), false, 'drawn but not stepped: the HUD has no points yet');
  assert.equal(arrivalReady(1, P, 10, ARRIVE_MAX_MS * 2), false, 'a slow first frame is waited for');
  assert.equal(arrivalReady(0, 0, 0, ARRIVE_HARD_MS), true, 'but not for ever');
  assert.equal(arrivalReady(ARRIVE_FRAMES, P, ARRIVE_CARS - 1, 100), false, 'an empty street waits');
  assert.equal(arrivalReady(ARRIVE_FRAMES, P, ARRIVE_CARS, 100), true);
  assert.equal(arrivalReady(ARRIVE_FRAMES, P, 0, ARRIVE_MAX_MS), true, 'never longer than the limit for traffic');
});

test('carsNear: other cars within reach, not the player\'s, not removed', () => {
  const mine = { x: 0, z: 0 };
  const list = [mine, { x: 10, z: 0 }, { x: ARRIVE_NEAR + 1, z: 0 }, { x: 0, z: 5, removed: true }, null];
  assert.equal(carsNear(list, 0, 0, mine), 1);
  assert.equal(carsNear(null, 0, 0), 0);
});
