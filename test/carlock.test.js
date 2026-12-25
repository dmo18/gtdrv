import test from 'node:test';
import assert from 'node:assert/strict';
import { isPremiumCar, PREMIUM_CARS, PREMIUM_PRICE, streetLocked, lockHow, lockPrompt } from '../src/core/carlock.js';
import { defaultWallet, grantOwned, carKey, priceOf, STARTER_CARS, PRICES } from '../src/core/wallet.js';
import { VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { PARKED_MIX } from '../src/systems/parked.js';
import { MIX } from '../src/systems/traffic.js';
import { savable } from '../src/core/garage.js';

const car = (id, extra = {}) => ({ kind: 'car', spec: VEHICLE_SPECS[id], streetCar: true, ...extra });

test('premium is the dear end of the price list and the three achievement cars', () => {
  for (const id of ['sports', 'muscle', 'vesper', 'outlaw', 'keyrunner', 'ember-428', 'voltline-gt', 'sportbike']) assert.equal(isPremiumCar(id), true, id);
  for (const id of ['sunchaser', 'tidewinder', 'nightheron']) assert.equal(isPremiumCar(id), true, id);
  for (const id of ['compact', 'sedan', 'midsize', 'taxi', 'pickup', 'van', 'minivan', 'crossover', 'crewcab', 'suv', 'convertible', 'truck', 'police', 'citybus']) assert.equal(isPremiumCar(id), false, id);
  for (const id of PREMIUM_CARS) assert.ok(priceOf(carKey(id)) >= PREMIUM_PRICE);
  for (const k of STARTER_CARS) assert.equal(isPremiumCar(k.slice(4)), false, k);
});

test('ordinary street cars are still there to steal in every district', () => {
  for (const mix of [PARKED_MIX, MIX]) {
    for (const [district, ids] of Object.entries(mix)) {
      const open = ids.filter((id) => !isPremiumCar(id));
      assert.ok(open.length * 2 > ids.length, district + ': most cars can be taken');
    }
  }
});

test('a premium street car is shut until its model is owned', () => {
  const w = defaultWallet();
  assert.equal(streetLocked(car('sports'), w), true);
  assert.equal(streetLocked(car('sports', { driver: {} }), w), true, 'a driven one cannot be jacked either');
  assert.equal(streetLocked(car('sedan'), w), false);
  assert.equal(streetLocked(car('convertible'), w), false);
  assert.equal(streetLocked({ kind: 'car', spec: VEHICLE_SPECS.sports, parked: true, shoved: true }, w), true, 'a drawn parked car that a ram made real');
  assert.equal(streetLocked({ kind: 'car', spec: VEHICLE_SPECS.suv, parked: true, shoved: true }, w), false);
  grantOwned(w, 'car-sports');
  assert.equal(streetLocked(car('sports'), w), false);
  assert.equal(streetLocked(car('muscle'), w), true, 'owning one model opens only that model');
});

test('cars the street did not put there are never locked', () => {
  const w = defaultWallet();
  assert.equal(streetLocked(car('sports', { streetCar: undefined }), w), false, 'a saved, mission, garage or showroom car');
  assert.equal(streetLocked(car('sports', { streetCar: false }), w), false);
  assert.equal(streetLocked(null, w), false);
  assert.equal(streetLocked(car('sports'), null), false);
  assert.equal(streetLocked({ kind: 'boat', spec: { id: 'sports' }, streetCar: true }, w), false);
});

test('the lines say it is locked and how it is had', () => {
  assert.equal(lockPrompt('Kestrel'), 'Locked: Kestrel');
  assert.equal(lockHow('sports', { onSale: true }), 'Buy it at Coral Motors: ' + PRICES['car-sports'].toLocaleString('en-US') + ' points');
  assert.equal(lockHow('sports', { onSale: true, gift: 'Check-In' }), 'Win it in Check-In');
  assert.equal(lockHow('vesper', { onSale: false }), 'Not for sale yet');
  assert.equal(lockHow('sunchaser', { onSale: true, earn: 'Finish Sun Run in South Beach' }), 'Finish Sun Run in South Beach');
  assert.equal(lockHow('nightheron'), 'Earn it in South Beach');
  for (const id of PREMIUM_CARS) assert.ok(lockHow(id, { onSale: true }).length <= 42, id + ': fits a phone row');
});

test('a lent premium car is not kept in the garage', () => {
  const v = { ...car('sports'), loan: true, x: 0, z: 0, heading: 0, health: 100 };
  assert.equal(savable(v), false);
});
