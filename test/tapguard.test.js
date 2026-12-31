import test from 'node:test';
import assert from 'node:assert/strict';
import { carriedTap } from '../src/core/tapguard.js';

test('tap guard: a click whose press began before the screen opened is ignored', () => {
  assert.equal(carriedTap(1, false), true, 'the lift of the finger that pressed PAUSE');
  assert.equal(carriedTap(1, true), false, 'a press that went down on the screen');
  assert.equal(carriedTap(0, false), false, 'a key press or a scripted click');
  assert.equal(carriedTap(2, true), false);
});
