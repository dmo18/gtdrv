import test from 'node:test';
import assert from 'node:assert/strict';
import { createRepeat, repeatPay, repeatShare, REPEAT_FULL, REPEAT_FLOOR, REPEAT_REST, REPEAT_REST_CHASE } from '../src/core/repeatpay.js';

test('repeat pay: the first ones pay in full, later ones thin out to a floor', () => {
  for (let n = 1; n <= REPEAT_FULL; n++) assert.equal(repeatShare(n), 1);
  let prev = 1;
  for (let n = REPEAT_FULL + 1; n < 40; n++) {
    const s = repeatShare(n);
    assert.ok(s <= prev && s >= REPEAT_FLOOR, 'n ' + n);
    prev = s;
  }
  assert.equal(repeatShare(40), REPEAT_FLOOR);
  assert.equal(repeatShare(0), 1);
  assert.equal(repeatShare(NaN), 1);
});

test('repeat pay: counts per reason, a rest makes it fresh, other reasons are untouched', () => {
  const st = createRepeat();
  assert.equal(repeatPay(st, 'Roadblock run', 500, 0), 500);
  assert.equal(repeatPay(st, 'Roadblock run', 500, 5), 500);
  assert.equal(repeatPay(st, 'Roadblock run', 500, 10), 300);
  assert.equal(repeatPay(st, 'Cop wiped out', 300, 11), 300); // its own count
  assert.equal(repeatPay(st, 'Roadblock run', 500, 15), 180);
  assert.equal(repeatPay(st, 'Roadblock run', 500, 15 + REPEAT_REST + 1), 108); // a chase is longer than that
  assert.equal(repeatPay(st, 'Roadblock run', 500, 500 + REPEAT_REST_CHASE), 500); // rested
  assert.equal(repeatPay(st, 'nearMiss', 150, 1), 150);
  assert.equal(repeatPay(st, 'nearMiss', 150, 2), 150);
  assert.equal(repeatPay(st, 'nearMiss', 150, 3), 90);
  assert.equal(repeatPay(st, 'overtake', 40, 3), 40); // its own count
  assert.equal(repeatPay(st, 'nearMiss', 150, 4 + REPEAT_REST), 150);
  assert.equal(repeatPay(st, 'Taxi fare', 900, 16), 900);
  assert.equal(repeatPay(st, 'Taxi fare', 900, 17), 900);
  assert.equal(repeatPay(st, 'Taxi fare', 900, 18), 900);
  assert.equal(repeatPay(st, 'nearMiss', 0, 19), 0);
});

test('repeat pay: a long chain still pays something every time', () => {
  const st = createRepeat();
  let sum = 0;
  for (let i = 0; i < 60; i++) { const p = repeatPay(st, 'nearMiss', 150, i * 2); assert.ok(p >= 15); sum += p; }
  assert.ok(sum < 60 * 150 * 0.2, 'a chain of 60 pays under a fifth of 60 full payouts: ' + sum);
});
