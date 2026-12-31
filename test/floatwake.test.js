import test from 'node:test';
import assert from 'node:assert/strict';
import { floatWake } from '../src/core/floatwake.js';

test('float wake: none at rest or drifting, grows with speed, full by lift-off speed, same in reverse', () => {
  assert.equal(floatWake(0), 0);
  assert.equal(floatWake(1.5), 0);
  assert.equal(floatWake(NaN), 0);
  assert.ok(floatWake(3) > 0.15, 'above the trail\'s own floor once it moves');
  assert.ok(floatWake(10) > floatWake(5));
  assert.equal(floatWake(20), 1);
  assert.equal(floatWake(40), 1);
  assert.equal(floatWake(-10), floatWake(10));
});
