// Car damage that stays and paid repairs (core/wear.js, systems/repair.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultWear, sanitizeWear, wearOf, setWear, powerShare, repairPrice, fullPrice, patchReady, crossedWarn, conditionPercent,
  MAX_WEAR, PRICE_MIN, PRICE_MAX, PATCH_TO, PATCH_COOLDOWN_S, POWER_LOSS, FINE_BELOW,
} from '../src/core/wear.js';
import { createFakeAds, AD_REWARDED, AD_CANCELED, LIMITS } from '../src/core/rewarded.js';
import { defaultProgress, sanitizeProgress } from '../src/core/save.js';
import { PRICES, MEASURED, balance, setSpecial, listPrice } from '../src/core/wallet.js';
import { refillPrice } from '../src/core/fuel.js';
import { createEvents } from '../src/core/events.js';
import { createScore } from '../src/systems/score.js';
import { createWallet } from '../src/systems/wallet.js';
import { createRepair } from '../src/systems/repair.js';
import { createVehicle, damageVehicle, VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { createRng } from '../src/core/rng.js';

const DT = 1 / 60;

test('wear: power falls with damage and never to a stop', () => {
  assert.equal(powerShare(1), 1);
  assert.equal(powerShare(0.6), 1);
  assert.ok(powerShare(0.4) < 1 && powerShare(0.4) > powerShare(0.2));
  assert.ok(Math.abs(powerShare(0.15) - (1 - POWER_LOSS)) < 1e-9);
  assert.ok(Math.abs(powerShare(0) - (1 - POWER_LOSS)) < 1e-9);
  assert.ok(powerShare(0) >= 0.7, 'a wreck of a car still pulls');
});

test('wear: prices follow the damage and the car, light bumps are free, and stay small next to earnings', () => {
  assert.equal(repairPrice(0, 30000), 0);
  assert.equal(repairPrice(FINE_BELOW - 0.001, 30000), 0);
  assert.ok(repairPrice(0.1, 0) > 0 && repairPrice(0.1, 0) < repairPrice(0.5, 0));
  assert.equal(fullPrice(0), PRICE_MIN);
  assert.equal(fullPrice(1e9), PRICE_MAX);
  assert.ok(repairPrice(0.5, 1e9) > repairPrice(0.5, 0), 'a dear car costs more to mend');
  const dearest = Math.max(...Object.keys(PRICES).filter((k) => k.startsWith('car-')).map((k) => PRICES[k]));
  // The worst bill there is: under 6 minutes of typical play, and the cheap cars under two fuel tanks.
  assert.ok(repairPrice(MAX_WEAR, dearest) <= MEASURED.typical * 6, String(repairPrice(MAX_WEAR, dearest)));
  assert.ok(repairPrice(MAX_WEAR, 0) <= 2 * refillPrice({ level: 0 }));
  assert.equal(repairPrice(0.33, 0) % 10, 0);
});

test('wear: an older or hostile save reads as whole cars', () => {
  assert.deepEqual(sanitizeWear(undefined), defaultWear());
  assert.deepEqual(sanitizeWear({ cars: { sedan: 5, 'bad id!': 0.4, suv: -1, pickup: NaN, muscle: 0.4 }, free: 99, patchT: -3 }), { cars: { sedan: MAX_WEAR, muscle: 0.4 }, free: 1, patchT: 0 });
  const old = JSON.parse(JSON.stringify(defaultProgress()));
  delete old.wear;
  assert.deepEqual(sanitizeProgress(old).wear, defaultWear());
  const p = defaultProgress();
  setWear(p.wear, 'sedan', 0.4);
  p.wear.free = 0;
  assert.deepEqual(sanitizeProgress(JSON.parse(JSON.stringify(p))).wear, p.wear, 'damage survives a reload');
  assert.equal(crossedWarn(0.4, 0.55), 0.5);
  assert.equal(crossedWarn(0.4, 0.8), 0.75);
  assert.equal(crossedWarn(0.55, 0.6), 0);
  assert.equal(conditionPercent(0.25), 75);
  assert.ok(!patchReady(defaultWear(), 0.4, false) && patchReady(defaultWear(), 0.8, false) && !patchReady(defaultWear(), 0.8, true));
});

function fakeGame(opts = {}) {
  const game = {
    events: createEvents(),
    progress: (() => { const p = defaultProgress(); p.wallet.grant = opts.points || 0; p.wear.free = opts.free === undefined ? 0 : opts.free; return p; })(),
    hudState: { score: 0, pending: 0, combo: 1 },
    hud: { toasts: [], toast(t) { this.toasts.push(t); } },
    player: { x: 0, z: 0, y: 0, vehicle: null, mode: 'foot', wanted: 0, walker: null },
    vehicles: [],
    testMode: !!opts.testMode,
    ads: opts.ads,
    adDay: () => 20270101,
  };
  game.score = createScore(game);
  createWallet(game, null);
  createRepair(game);
  return game;
}
const rng = createRng(5);
const car = (id) => createVehicle(id, 0, 0, 0, rng);
const enter = (g, v) => { g.player.vehicle = v; g.events.emit('enter', v); g.repair.fixedUpdate(DT); };
const step = (g, n = 1) => { for (let i = 0; i < n; i++) g.repair.fixedUpdate(DT); };

test('repair: damage stays through Respawn, a new delivery and another car of the model', () => {
  const g = fakeGame({ points: 5000 });
  const a = car('sedan'); // owned from the start
  enter(g, a);
  damageVehicle(a, a.spec.health * 0.4, 'crash');
  step(g);
  assert.ok(Math.abs(wearOf(g.progress.wear, 'sedan') - 0.4) < 0.01);
  // Respawn's full health does not hold
  a.health = a.spec.health;
  step(g);
  assert.ok(Math.abs(a.health / a.spec.health - 0.6) < 0.01);
  // a fresh one from the showroom, or the same model taken off the street, wears it too
  const b = car('sedan');
  enter(g, b);
  assert.ok(Math.abs(b.health / b.spec.health - 0.6) < 0.01);
  // a reload keeps it
  const back = sanitizeProgress(JSON.parse(JSON.stringify(g.progress)));
  assert.ok(Math.abs(wearOf(back.wear, 'sedan') - 0.4) < 0.01);
  // a car the player does not own is as it stands, and never enters the record
  const m = car('muscle');
  enter(g, m);
  assert.equal(m.health, m.spec.health);
  damageVehicle(m, 300, 'crash');
  step(g);
  assert.equal(wearOf(g.progress.wear, 'muscle'), 0);
  // a lent car of an owned model is not tracked either
  const l = car('suv');
  l.loan = true;
  enter(g, l);
  damageVehicle(l, 300, 'crash');
  step(g);
  assert.equal(wearOf(g.progress.wear, 'suv'), 0);
});

test('repair: points by the damage, shown before paying; stopped and without stars only', () => {
  const g = fakeGame({ points: 5000 });
  const a = car('sedan');
  enter(g, a);
  assert.equal(g.repair.blocked(), 'fine');
  damageVehicle(a, a.spec.health * 0.5, 'crash');
  step(g);
  const vw = g.repair.view();
  assert.equal(vw.condition, 50);
  assert.equal(vw.price, repairPrice(0.5, PRICES['car-sedan']));
  assert.ok(vw.price > 0 && vw.affordable);
  a.speed = 10;
  assert.equal(g.repair.repairWithPoints(), 'moving');
  a.speed = 0;
  g.player.wanted = 2;
  assert.equal(g.repair.repairWithPoints(), 'wanted');
  g.player.wanted = 0;
  const before = balance(g.progress.wallet, g.progress.score.total);
  assert.equal(g.repair.repairWithPoints(), 'ok');
  assert.equal(balance(g.progress.wallet, g.progress.score.total), before - vw.price);
  assert.equal(a.health, a.spec.health);
  assert.equal(wearOf(g.progress.wear, 'sedan'), 0);
  assert.equal(g.repair.repairWithPoints(), 'fine');
  // a marks toast told the player on the way down
  assert.ok(g.hud.toasts.some((t) => /50 percent damaged/.test(t)), g.hud.toasts.join('|'));
});

test('repair: the first one is free; a player with no points is patched up, on a cooldown, never fully', () => {
  const g = fakeGame({ points: 0, free: 1 });
  const a = car('sedan');
  enter(g, a);
  damageVehicle(a, a.spec.health * 0.8, 'crash');
  step(g);
  assert.ok(g.repair.view().free);
  assert.equal(g.repair.view().price, 0);
  assert.equal(g.repair.repairWithPoints(), 'free');
  assert.equal(a.health, a.spec.health);
  assert.equal(g.progress.wear.free, 0);
  // the second time there are no points
  damageVehicle(a, a.spec.health * 0.8, 'crash');
  step(g);
  assert.equal(g.repair.repairWithPoints(), 'poor');
  assert.ok(g.repair.view().patch.ready);
  assert.ok(g.repair.patchUp());
  assert.ok(Math.abs(a.health / a.spec.health - (1 - PATCH_TO)) < 0.01);
  assert.ok(Math.abs(wearOf(g.progress.wear, 'sedan') - PATCH_TO) < 0.01);
  // not again at once, and not for a car that is only half damaged
  damageVehicle(a, a.spec.health * 0.3, 'crash');
  step(g);
  assert.ok(!g.repair.patchUp());
  step(g, PATCH_COOLDOWN_S * 60 + 1);
  assert.ok(g.repair.patchUp());
  assert.ok(!g.repair.patchUp(), 'half damage is no emergency');
  // a player who can pay is not offered the patch-up
  const rich = fakeGame({ points: 5000 });
  const b = car('sedan');
  enter(rich, b);
  damageVehicle(b, b.spec.health * 0.8, 'crash');
  step(rich);
  assert.ok(!rich.repair.view().patch.ready && !rich.repair.patchUp());
});

test('repair: a wreck is remembered as the worst damage, never as a dead model', () => {
  const g = fakeGame();
  const a = car('sedan');
  enter(g, a);
  damageVehicle(a, a.spec.health * 3, 'bullet');
  assert.ok(a.wrecked);
  step(g);
  assert.equal(wearOf(g.progress.wear, 'sedan'), MAX_WEAR);
  const b = car('sedan');
  enter(g, b);
  assert.ok(!b.wrecked && b.health > 0 && Math.abs(b.health / b.spec.health - (1 - MAX_WEAR)) < 0.01, 'the next one drives');
});

test('repair: a story mission neither repairs nor bills the player', () => {
  const g = fakeGame();
  const a = car('sedan');
  enter(g, a);
  damageVehicle(a, a.spec.health * 0.3, 'crash');
  step(g);
  g.story = { active: 'A1' };
  a.health = a.spec.health; // the mission sets its own health
  step(g);
  assert.equal(a.health, a.spec.health);
  damageVehicle(a, a.spec.health * 0.6, 'crash');
  step(g);
  assert.equal(g.repair.blocked(), 'mission');
  g.story.active = null;
  step(g);
  assert.ok(Math.abs(a.health / a.spec.health - 0.7) < 0.01, 'back to what it was before the mission');
  assert.ok(Math.abs(wearOf(g.progress.wear, 'sedan') - 0.3) < 0.01);
});

test('repair: the optional video gives the same repair, within its limits; the testing profile pays nothing', async () => {
  const g = fakeGame({ ads: createFakeAds([AD_CANCELED, AD_REWARDED]) });
  const a = car('sedan');
  enter(g, a);
  damageVehicle(a, a.spec.health * 0.5, 'crash');
  step(g);
  assert.ok(g.repair.view().video.offered);
  assert.equal(g.repair.view().video.left, LIMITS.repair.perDay);
  assert.equal(await g.repair.repairWithVideo(), AD_CANCELED);
  assert.ok(wearOf(g.progress.wear, 'sedan') > 0.4, 'a closed video repairs nothing');
  assert.equal(await g.repair.repairWithVideo(), AD_REWARDED);
  assert.equal(a.health, a.spec.health);
  assert.equal(g.progress.ads.used.repair, 1);
  // no provider (offline): no video is offered, points and the patch-up still work
  const off = fakeGame();
  const b = car('sedan');
  enter(off, b);
  damageVehicle(b, b.spec.health * 0.8, 'crash');
  step(off);
  assert.ok(!off.repair.view().video.offered);
  assert.ok(off.repair.patchUp());
  // testing profile
  const t = fakeGame({ testMode: true });
  const c = car('sedan');
  enter(t, c);
  damageVehicle(c, c.spec.health * 0.5, 'crash');
  step(t);
  assert.equal(t.repair.view().price, 0);
  assert.equal(t.repair.repairWithPoints(), 'ok');
  assert.equal(c.health, c.spec.health);
  assert.equal(Object.keys(t.progress.wear.cars).length, 0);
  assert.ok(VEHICLE_SPECS.sedan.health > 0);
});

test('repair: the weekly special does not make that car\'s repairs cheaper', () => {
  const g = fakeGame({ points: 50000 });
  g.progress.wallet.owned.push('car-muscle');
  const a = car('muscle');
  enter(g, a);
  damageVehicle(a, a.spec.health * 0.5, 'crash');
  step(g);
  const before = g.repair.view().price;
  assert.equal(setSpecial('car-muscle'), 'car-muscle');
  try {
    assert.equal(g.repair.view().price, before);
    assert.equal(before, repairPrice(0.5, listPrice('car-muscle')));
  } finally {
    setSpecial('');
  }
});
