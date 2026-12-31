// The weekly special (core/special.js, systems/special.js; D 2026-12-30).
import test from 'node:test';
import assert from 'node:assert/strict';
import { weekOf, weekDaysLeft, weeklySpecial, SPECIAL_CARS, SPECIAL_FROM, dayNumber } from '../src/core/special.js';
import { createSpecial } from '../src/systems/special.js';
import { PRICES, STARTER_CARS, priceOf, listPrice, setSpecial, specialKey, SPECIAL_OFF, defaultWallet, buy, balance, BUY_OK, BUY_POOR, carKey } from '../src/core/wallet.js';
import { REWARD_CAR_KEYS } from '../src/core/rewardcars.js';
import { isPremiumCar } from '../src/core/carlock.js';
import { nextGoal } from '../src/core/nextgoal.js';

test.afterEach(() => { setSpecial(''); });

test('weeks run Monday to Sunday and are counted from the day alone', () => {
  // 2027-01-04 is a Monday.
  assert.equal(weekDaysLeft(20270104), 7);
  assert.equal(weekDaysLeft(20270110), 1);
  assert.equal(weekOf(20270104), weekOf(20270110));
  assert.equal(weekOf(20270111), weekOf(20270104) + 1);
  assert.equal(weekOf(20270103), weekOf(20270104) - 1);
  assert.equal(dayNumber(19700101), 0);
  assert.equal(weekOf(0), 0);
  assert.equal(weeklySpecial(0), '');
});

test('the special is a car on sale above the entry class, never a starter or an achievement car', () => {
  assert.ok(SPECIAL_CARS.length >= 8);
  for (const id of SPECIAL_CARS) {
    const k = carKey(id);
    assert.ok(PRICES[k] >= SPECIAL_FROM && !STARTER_CARS.includes(k) && !REWARD_CAR_KEYS.includes(k), id);
  }
  const w0 = weekOf(20270104);
  const seen = new Set();
  for (let i = 0; i < SPECIAL_CARS.length; i++) seen.add(weeklySpecial(w0 + i));
  assert.equal(seen.size, SPECIAL_CARS.length, 'every car has its week before one repeats');
  assert.notEqual(weeklySpecial(w0), weeklySpecial(w0 + 1));
  // An owned special moves on to a car the player can still use it for; all owned: none.
  const first = weeklySpecial(w0);
  assert.notEqual(weeklySpecial(w0, (k) => k === carKey(first)), first);
  assert.equal(weeklySpecial(w0, () => true), '');
});

test('the special is a quarter off wherever a price is read or charged, and nothing else moves', () => {
  const key = carKey(SPECIAL_CARS[SPECIAL_CARS.length - 1]);
  const list = PRICES[key];
  assert.equal(setSpecial(key), key);
  assert.equal(priceOf(key), Math.round(list * (1 - SPECIAL_OFF) / 100) * 100);
  assert.equal(listPrice(key), list);
  assert.equal(PRICES[key], list);
  assert.equal(isPremiumCar(key.slice(4)), true, 'a special never opens a street lock');
  const other = carKey(SPECIAL_CARS[0]);
  assert.equal(priceOf(other), PRICES[other]);
  const w = { ...defaultWallet(), grant: priceOf(key) - 1 };
  assert.equal(buy(w, 0, key), BUY_POOR);
  w.grant += 1;
  assert.equal(buy(w, 0, key), BUY_OK);
  assert.equal(balance(w, 0), 0, 'charged the special price');
  // Not a priced car, a starter, a weapon: no special.
  for (const bad of ['car-nope', 'weapon-pistol', STARTER_CARS[0], REWARD_CAR_KEYS[0], null, 5]) assert.equal(setSpecial(bad), '');
  assert.equal(specialKey(), '');
  assert.equal(priceOf(key), list);
});

test('the system sets the week\'s car, moves on when it is bought and gives the testing profile none', () => {
  let day = 20270104;
  const handlers = {};
  const game = {
    progress: { wallet: { ...defaultWallet(), grant: 0 } }, adDay: () => day, testMode: false,
    events: { on(n, f) { handlers[n] = f; }, emit() {} },
  };
  const sp = createSpecial(game);
  const first = sp.id;
  assert.ok(SPECIAL_CARS.includes(first));
  assert.equal(specialKey(), carKey(first));
  assert.equal(sp.daysLeft, 7);
  assert.equal(sp.percent, 25);
  assert.ok(sp.price < sp.was && sp.carName.length > 0);
  // The next goal reads the same price the shop charges.
  assert.ok(nextGoal(game.progress.wallet, 0).next.price <= PRICES[carKey(nextGoal(game.progress.wallet, 0).next.id)]);
  game.progress.wallet.owned.push(carKey(first));
  handlers.bought(carKey(first));
  assert.notEqual(sp.id, first);
  assert.equal(specialKey(), carKey(sp.id));
  day = 20270111;
  sp.refresh();
  assert.equal(sp.daysLeft, 7);
  game.testMode = true;
  assert.equal(sp.refresh(), '');
  assert.equal(specialKey(), '');
});
