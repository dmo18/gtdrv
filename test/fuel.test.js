// The shared fuel reserve, refills, rewarded videos (fake provider only)
// and the testing profile (docs/SOUTH_BEACH_LAUNCH.md 3, 4 and 5).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultFuel, sanitizeFuel, burn, isEmpty, refillPrice, crossedLow, useCan, canReady,
  FUEL_MAX, FULL_RANGE_M, LIMP_SPEED, EMERGENCY_FILL, EMERGENCY_COOLDOWN_S,
} from '../src/core/fuel.js';
import { createFakeAds, createNoAds, createRewardLedger, watchForReward, AD_REWARDED, AD_CANCELED, AD_FAILED, AD_OFF, AD_BUSY } from '../src/core/rewarded.js';
import { TEST_PREFIX, TEST_FLAG, testModeOn, setTestMode, profileStorage, applyTestPrivileges } from '../src/core/testmode.js';
import { defaultProgress, loadProgress, saveProgress, sanitizeProgress, SAVE_KEY } from '../src/core/save.js';
import { PRICES, balance, owns } from '../src/core/wallet.js';
import { createEvents } from '../src/core/events.js';
import { createScore } from '../src/systems/score.js';
import { createWallet } from '../src/systems/wallet.js';
import { createFuel } from '../src/systems/fuel.js';
import { createVehicle, stepVehicle } from '../src/entities/vehicle.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), keys: () => [...m.keys()] };
};
const DT = 1 / 60;

test('fuel: a full reserve covers the pilot range; parking costs almost nothing', () => {
  const f = defaultFuel();
  assert.equal(f.level, FUEL_MAX);
  // Measured South Beach driving (docs/ECONOMY.md): cruising 550 m a minute, driven hard 780.
  for (const [mPerMin, lo, hi] of [[550, 20, 23], [780, 14.5, 16.5]]) {
    const r = defaultFuel();
    let steps = 0;
    while (!isEmpty(r) && steps < 60 * 60 * 60) { burn(r, mPerMin / 60 * DT, DT, true); steps++; }
    const minutes = steps * DT / 60;
    assert.ok(minutes > lo && minutes < hi, mPerMin + ' m a minute: a full reserve lasted ' + minutes.toFixed(1) + ' min');
  }
  // a teleport-sized jump is not driving
  const g = defaultFuel();
  burn(g, 500, DT, true);
  assert.ok(g.level > FUEL_MAX - 0.01);
  // an idle minute costs little
  const h = defaultFuel();
  for (let i = 0; i < 3600; i++) burn(h, 0, DT, true);
  assert.ok(h.level > FUEL_MAX - 2);
  assert.equal(FULL_RANGE_M, 12000);
});

test('fuel: hostile saves read as a full reserve; an older save without fuel loads full', () => {
  for (const junk of [null, 5, 'x', [], { level: 'a' }]) assert.deepEqual(sanitizeFuel(junk), defaultFuel());
  assert.equal(sanitizeFuel({ level: -4 }).level, 0);
  assert.equal(sanitizeFuel({ level: 1e9 }).level, FUEL_MAX);
  assert.equal(sanitizeProgress({ version: 4 }).fuel.level, FUEL_MAX);
  const p = defaultProgress();
  p.fuel.level = 42.5;
  const s = memory();
  saveProgress(s, p);
  assert.equal(loadProgress(s).fuel.level, 42.5);
});

test('fuel: low marks, the refill price, and the free emergency can with its cooldown', () => {
  assert.equal(crossedLow(26, 24), 25);
  assert.equal(crossedLow(11, 10), 10);
  assert.equal(crossedLow(24, 23), 0);
  const f = { level: 0, canT: 0 };
  assert.equal(refillPrice({ level: FUEL_MAX }), 0);
  assert.equal(refillPrice(f), 500);
  assert.equal(canReady(f), true);
  assert.equal(useCan(f), true);
  assert.equal(f.level, EMERGENCY_FILL);
  assert.equal(useCan(f), false, 'only when empty');
  f.level = 0;
  assert.equal(canReady(f), false, 'cooldown');
  for (let i = 0; i < EMERGENCY_COOLDOWN_S * 60 + 1; i++) burn(f, 0, DT, false);
  assert.equal(canReady(f), true);
});

test('rewarded: one grant per completed video; cancel and failure grant nothing; blocked shows nothing', async () => {
  const ledger = createRewardLedger();
  let grants = 0;
  const grant = () => { grants++; };
  const ads = createFakeAds([AD_REWARDED, AD_CANCELED, AD_FAILED]);
  assert.equal(await watchForReward(ledger, ads, 'fuel-refill', grant), AD_REWARDED);
  assert.equal(await watchForReward(ledger, ads, 'fuel-refill', grant), AD_CANCELED);
  assert.equal(await watchForReward(ledger, ads, 'fuel-refill', grant), AD_FAILED);
  assert.equal(grants, 1);
  assert.deepEqual([ledger.granted, ledger.canceled, ledger.failed], [1, 1, 1]);
  assert.equal(await watchForReward(ledger, ads, 'fuel-refill', grant, true), AD_OFF, 'blocked: testing profile or wanted');
  assert.equal(await watchForReward(ledger, ads, 'bogus', grant), AD_OFF, 'unknown placement');
  assert.equal(await watchForReward(ledger, createNoAds(), 'fuel-refill', grant), AD_OFF, 'the shipped game has no ads');
  assert.equal(ads.shown.length, 3);
  // one at a time
  const slow = { available: () => true, show: () => new Promise((r) => setTimeout(() => r(AD_REWARDED), 5)) };
  const a = watchForReward(ledger, slow, 'fuel-refill', grant);
  assert.equal(await watchForReward(ledger, slow, 'fuel-refill', grant), AD_BUSY);
  assert.equal(await a, AD_REWARDED);
  assert.equal(grants, 2);
  // a provider that throws grants nothing
  const bad = { available: () => true, show: () => { throw new Error('x'); } };
  assert.equal(await watchForReward(ledger, bad, 'fuel-refill', grant), AD_FAILED);
  assert.equal(grants, 2);
});

function fakeGame(opts = {}) {
  const game = {
    events: createEvents(),
    progress: (() => { const p = defaultProgress(); p.wallet.grant = 0; return p; })(), // the rig tests earned points: no welcome balance
    hudState: { score: 0, pending: 0, combo: 1 },
    hud: { toasts: [], toast(t) { this.toasts.push(t); } },
    player: { x: 0, z: 0, y: 0, vehicle: null, mode: 'foot', wanted: 0, walker: null },
    vehicles: [],
    testMode: !!opts.testMode,
    ads: opts.ads,
  };
  game.score = createScore(game);
  createWallet(game, null);
  createFuel(game);
  return game;
}
const drive = (g, car, metersPerStep, steps) => {
  for (let i = 0; i < steps; i++) {
    car.px = car.x; car.pz = car.z;
    car.x += metersPerStep;
    g.fuel.fixedUpdate(DT);
  }
};

test('fuel system: one reserve for every car, stolen or not; empty limps; points and the can refill', () => {
  const g = fakeGame();
  const a = { kind: 'car', x: 0, z: 0, px: 0, pz: 0 }, b = { kind: 'car', x: 0, z: 0, px: 0, pz: 0 };
  g.player.vehicle = a;
  drive(g, a, 0.25, 60 * 60); // a minute at 15 m/s: 900 m of a 12 km reserve
  const afterA = g.fuel.level;
  assert.ok(afterA < FUEL_MAX - 6.5 && afterA > FUEL_MAX - 8.5, String(afterA));
  // a different (stolen) car does not come with its own tank
  g.player.vehicle = b;
  drive(g, b, 0, 1);
  assert.ok(g.fuel.level <= afterA);
  // run it dry
  g.progress.fuel.level = 0.001;
  drive(g, b, 0.25, 2);
  assert.equal(g.fuel.empty, true);
  assert.equal(b.fuelLimp, true);
  assert.ok(g.hud.toasts.some((t) => /Out of fuel/.test(t)));
  // leaving the car clears the limp mark on it
  g.player.vehicle = null;
  g.fuel.fixedUpdate(DT);
  assert.equal(b.fuelLimp, false);
  // no points: refused; the free can works offline
  assert.equal(g.fuel.refillWithPoints(), 'poor');
  assert.equal(g.fuel.emergencyCan(), true);
  assert.equal(g.fuel.level, EMERGENCY_FILL);
  // with points: a full refill for its price
  g.progress.wallet.grant = 10000;
  const price = g.fuel.price;
  const before = g.wallet.balance;
  assert.equal(g.fuel.refillWithPoints(), 'ok');
  assert.equal(g.fuel.level, FUEL_MAX);
  assert.equal(before - g.wallet.balance, price);
  assert.equal(g.fuel.refillWithPoints(), 'full');
  // the reserve is in the save
  const s = memory();
  g.progress.fuel.level = 33;
  saveProgress(s, g.progress);
  assert.equal(loadProgress(s).fuel.level, 33);
});

test('fuel system: the video gives the same refill as points (fake provider), never while wanted', async () => {
  const ads = createFakeAds([AD_REWARDED]);
  const g = fakeGame({ ads });
  assert.equal(g.fuel.videoOffered(), true);
  g.progress.fuel.level = 10;
  g.player.wanted = 2;
  assert.equal(await g.fuel.refillWithVideo(), AD_OFF);
  assert.equal(ads.shown.length, 0);
  g.player.wanted = 0;
  const bal = g.wallet.balance;
  assert.equal(await g.fuel.refillWithVideo(), AD_REWARDED);
  assert.equal(g.fuel.level, FUEL_MAX);
  assert.equal(g.wallet.balance, bal, 'nothing charged');
  // the default (shipped) provider offers no video at all
  assert.equal(fakeGame().fuel.videoOffered(), false);
});

test('vehicle: an empty reserve makes the car crawl, never stop dead', () => {
  const v = createVehicle('sedan', 0, 0, 0);
  v.fuelLimp = true;
  for (let i = 0; i < 60 * 20; i++) stepVehicle(v, { throttle: 1, steer: 0, brake: 0, boost: true }, DT, null);
  assert.ok(v.speed > 1, 'moves: ' + v.speed);
  assert.ok(v.speed <= LIMP_SPEED + 0.5, 'crawls: ' + v.speed);
});

test('testing profile: its own keys, privileges on its own save, the normal save untouched', () => {
  const real = memory();
  const normal = defaultProgress();
  normal.score.total = 777;
  normal.wallet.owned.push('weapon-smg');
  saveProgress(real, normal);
  const before = real.getItem(SAVE_KEY);
  assert.equal(testModeOn(real), false);
  setTestMode(real, true);
  assert.equal(real.getItem(TEST_FLAG), '1');
  const prof = profileStorage(real);
  assert.equal(prof.testProfile, true);
  const tp = applyTestPrivileges(loadProgress(prof));
  assert.equal(tp.score.total, 0, 'the profile starts clean');
  assert.ok(balance(tp.wallet, 0) >= Object.values(PRICES).reduce((a, b) => a + b, 0));
  for (const k of Object.keys(PRICES)) assert.ok(owns(tp.wallet, k), k);
  assert.equal(tp.fuel.level, FUEL_MAX);
  saveProgress(prof, tp);
  assert.equal(real.getItem(SAVE_KEY), before, 'the normal save is byte for byte the same');
  assert.ok(real.keys().includes(TEST_PREFIX + SAVE_KEY));
  assert.ok(TEST_PREFIX.startsWith('rustwater.'), 'a full reset erases the profile too');
  setTestMode(real, false);
  assert.equal(testModeOn(real), false);
  assert.equal(loadProgress(real).score.total, 777);
});
