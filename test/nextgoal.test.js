import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextGoal } from '../src/core/nextgoal.js';
import { defaultWallet, PRICES, STARTER_CARS, buy, carKey } from '../src/core/wallet.js';
import { CAR_IDS, EARNED_CARS } from '../src/core/shopstock.js';

test('the next goal: the cheapest car not owned, what is missing, and the garage count', () => {
  const w = { ...defaultWallet(), grant: 0, owned: [] };
  const g = nextGoal(w, 0);
  const first = CAR_IDS.find((id) => !STARTER_CARS.includes(carKey(id)));
  assert.equal(g.next.id, first);
  assert.equal(g.next.short, PRICES[carKey(first)]);
  assert.equal(g.owned, STARTER_CARS.length);
  assert.ok(g.of >= CAR_IDS.length + EARNED_CARS.length);
  assert.match(g.text, new RegExp('^' + PRICES[carKey(first)].toLocaleString('en-US') + ' pts to the .+ {2}· {2}Garage ' + g.owned + ' of ' + g.of + '$'));
  // Enough points: it says so, and after buying the goal moves to the next car.
  const rich = nextGoal(w, PRICES[carKey(first)]);
  assert.equal(rich.next.short, 0);
  assert.match(rich.text, /^You can buy the .+ now/);
  assert.equal(buy(w, 1e7, carKey(first)), 'ok');
  const after = nextGoal(w, 1e7);
  assert.notEqual(after.next.id, first);
  assert.equal(after.owned, STARTER_CARS.length + 1);
});

test('everything on sale owned: the rest are earned; with those too, complete', () => {
  const w = { ...defaultWallet(), grant: 0, owned: CAR_IDS.map(carKey).filter((k) => !STARTER_CARS.includes(k)) };
  let g = nextGoal(w, 0);
  assert.equal(g.next, null);
  assert.match(g.text, /the rest are earned, not bought$/);
  w.owned.push(...EARNED_CARS.map(carKey));
  g = nextGoal(w, 0);
  assert.equal(g.owned, g.of);
  assert.match(g.text, /complete$/);
});
