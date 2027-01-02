// Economy simulation across player types (scripts/econ-sim.mjs) and the two
// rules it led to: the free can is a safety net only, and the daily video
// limits only move forward in time. Fake providers only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { simulate, simulatePlayer } from '../scripts/econ-sim.mjs';
import { defaultFuel, canReady, useCan, refillPrice, EMERGENCY_FILL } from '../src/core/fuel.js';
import {
  defaultAds, rollAds, adStatus, sanitizeAds, watchForReward, createRewardLedger, createFakeAds, createNoAds,
  fromCallbackBridge, LIMITS, AD_REWARDED, AD_LIMIT, AD_OFF, AD_CANCELED,
} from '../src/core/rewarded.js';
import { defaultProgress } from '../src/core/save.js';
import { createEvents } from '../src/core/events.js';
import { createScore } from '../src/systems/score.js';
import { createWallet } from '../src/systems/wallet.js';
import { createFuel } from '../src/systems/fuel.js';

test('econ sim: 8 player types for 5 hours keep every invariant; videos speed progress without replacing play', async () => {
  const r = await simulate({ seeds: 2, hours: 5 });
  assert.deepEqual(r.violations, []);
  const at = (type, min) => r.types[type].at.find((a) => a.minutes === min);
  // Every type buys something inside its first hour of play.
  for (const [k, t] of Object.entries(r.types)) if (k !== 'canOnly') assert.ok(t.firstBuyMin >= 0 && t.firstBuyMin <= 60, `${k} first buy ${t.firstBuyMin}`);
  // The optional videos help, but a player who never watches one gets the same cars in under twice the play.
  const no = at('noAds', 300), yes = at('adUser', 300);
  assert.ok(yes.cars >= no.cars && yes.cars <= no.cars * 2, `${no.cars} vs ${yes.cars}`);
  // Repeating one speed trap gold with RETRY: no longer the fastest way to everything (it was 24 times typical play).
  // "Typical" is the measured rate in docs/economy/model.json, which the simulation itself runs on (it was the
  // number 374 copied in here, which went stale when the rates were measured again). The factor stays 4.
  const typical = JSON.parse(readFileSync(new URL('../docs/economy/model.json', import.meta.url), 'utf8')).types.typical.pointsPerMin;
  assert.ok(typical > 100 && typical < 1000, 'typical rate ' + typical);
  assert.ok(at('trapFarm', 60).earned < 4 * typical * 60, 'trap farm ' + at('trapFarm', 60).earned + ' vs typical ' + typical);
  // The Daily Three pays its bonus to a player who plays a short session a day.
  assert.ok(r.types.daily.dailyAllShare > 0.1, 'daily bonus share ' + r.types.daily.dailyAllShare);
  // Nobody who pays for fuel is ever left crawling.
  for (const k of ['casual', 'mission', 'explorer', 'switcher', 'returning', 'noAds', 'adUser', 'completionist']) assert.equal(r.types[k].maxLimpRunS, 0, k);
});

test('econ sim: the free can no longer replaces paying for fuel', async () => {
  const p = await simulatePlayer('canOnly', 1, 120);
  assert.deepEqual(p.violations, []);
  assert.ok(p.stats.limpS > 20 * 60, `a player who refuses to pay crawls: ${p.stats.limpS} s in 2 h`);
});

test('fuel: the free can is offered only to a player who cannot pay for a refill', () => {
  const f = defaultFuel();
  f.level = 0;
  assert.equal(canReady(f, true), false);
  assert.equal(useCan(f, true), false);
  assert.equal(f.level, 0);
  assert.equal(canReady(f, false), true);
  assert.equal(useCan(f, false), true);
  assert.equal(f.level, EMERGENCY_FILL);
  // through the system: the wallet decides
  const game = { events: createEvents(), progress: defaultProgress(), hudState: { score: 0, pending: 0, combo: 1 }, hud: { toast() {} }, player: { vehicle: null, wanted: 0 }, vehicles: [] };
  game.score = createScore(game);
  createWallet(game, null);
  createFuel(game);
  game.progress.fuel.level = 0;
  game.progress.wallet.grant = refillPrice(game.progress.fuel);
  assert.equal(game.fuel.view().can.ready, false);
  assert.equal(game.fuel.emergencyCan(), false);
  assert.equal(game.fuel.refillWithPoints(), 'ok');
  game.progress.fuel.level = 0; // now broke: the can is there
  assert.equal(game.fuel.view().can.ready, true);
  assert.equal(game.fuel.emergencyCan(), true);
});

test('rewarded: setting the date back does not refill the daily limits; ahead buys one day at most', async () => {
  const ads = defaultAds();
  const led = createRewardLedger();
  const fake = createFakeAds([AD_REWARDED]);
  let got = 0;
  const watch = (day) => watchForReward(led, fake, 'unlock', () => got++, false, { ads, day });
  for (let i = 0; i < LIMITS.unlock.perDay; i++) assert.equal(await watch(20270110), AD_REWARDED);
  assert.equal(await watch(20270110), AD_LIMIT);
  assert.equal(await watch(20270109), AD_LIMIT, 'back a day');
  assert.equal(adStatus(ads, 'unlock', 20270109).left, 0);
  rollAds(ads, 20270101);
  assert.equal(ads.day, 20270110);
  // ahead one day: a new day's count, then back to the real date: still that count
  for (let i = 0; i < LIMITS.unlock.perDay; i++) assert.equal(await watch(20270111), AD_REWARDED);
  assert.equal(await watch(20270110), AD_LIMIT);
  assert.equal(got, LIMITS.unlock.perDay * 2);
  // a reload keeps the count
  const back = sanitizeAds(JSON.parse(JSON.stringify(ads)));
  assert.equal(adStatus(back, 'unlock', 20270111).left, 0);
});

test('rewarded: offline, unavailable, throwing, canceled and never-answering providers grant nothing', async () => {
  const ads = defaultAds();
  let got = 0;
  const grant = () => got++;
  const opts = { ads, day: 20270110 };
  assert.equal(await watchForReward(createRewardLedger(), createNoAds(), 'fuel-refill', grant, false, opts), AD_OFF);
  assert.equal(await watchForReward(createRewardLedger(), null, 'fuel-refill', grant, false, opts), AD_OFF);
  const down = fromCallbackBridge({ available: () => { throw new Error('no network'); }, show() {} });
  assert.equal(await watchForReward(createRewardLedger(), down, 'fuel-refill', grant, false, opts), AD_OFF);
  const cancel = fromCallbackBridge({ available: () => true, show: (_p, done) => { done(AD_CANCELED); done(AD_REWARDED); } });
  assert.equal(await watchForReward(createRewardLedger(), cancel, 'fuel-refill', grant, false, opts), AD_CANCELED);
  assert.equal(got, 0);
  assert.equal(ads.used['fuel-refill'], 0, 'nothing counted, no cooldown');
  assert.equal(ads.cool['fuel-refill'], 0);
});

test('repeat pay: a medal pays in full the first time and on a daily run; repeats pay a share', async () => {
  const { eventPoints, POINTS, REPEAT_SHARE } = await import('../src/core/streetevents.js');
  const { racePoints, RACE_POINTS } = await import('../src/systems/score.js');
  assert.equal(eventPoints('gold', false, true), POINTS.gold);
  assert.equal(eventPoints('gold', false, false), Math.round(POINTS.gold * REPEAT_SHARE));
  assert.equal(eventPoints('gold', true, false), Math.round(POINTS.gold * REPEAT_SHARE) + POINTS.best);
  assert.equal(eventPoints(null, true, true), 0);
  assert.equal(racePoints('gold', false, true), RACE_POINTS.gold);
  assert.equal(racePoints('gold', false, false), RACE_POINTS.finished);
  assert.equal(racePoints(null, false, true), RACE_POINTS.finished);
  // The farm this closes: a speed trap gold every 20 s (16 s run in the free starter car, plus the retry).
  const perMin = (fresh) => eventPoints('gold', false, fresh) * 3;
  assert.ok(perMin(true) > 20 * 374, 'full pay was over 20 times typical play');
  assert.ok(perMin(false) < 3 * 374, 'a repeat is now under 3 times typical play');
});

test('daily three: all three pay a bonus once a day; the date set back pays nothing again', async () => {
  const { createDaily, DAILY_ALL_BONUS } = await import('../src/systems/daily.js');
  const { loopOf } = await import('../src/core/records.js');
  let date = new Date(2027, 0, 10);
  const events = createEvents();
  const game = { events, progress: defaultProgress(), hudState: { score: 0, pending: 0, combo: 1 }, hud: { toast() {} }, player: { vehicle: null, wanted: 0 }, vehicles: [] };
  game.score = createScore(game);
  createWallet(game, null);
  const d = createDaily(game, { now: () => date });
  const all = () => { for (let s = 0; s < 3; s++) events.emit('streetEventEnd', { daily: s, medal: 'bronze' }); };
  const before = game.wallet.balance;
  all();
  assert.equal(game.wallet.balance - before, DAILY_ALL_BONUS);
  all();
  assert.equal(game.wallet.balance - before, DAILY_ALL_BONUS, 'once a day');
  date = new Date(2027, 0, 9); d.refresh();
  all();
  assert.equal(game.wallet.balance - before, DAILY_ALL_BONUS, 'the date set back pays nothing');
  assert.equal(loopOf(game.progress).daily.day, 20270110);
  date = new Date(2027, 0, 12); d.refresh(); // two days later: a missed day costs nothing
  all();
  assert.equal(game.wallet.balance - before, DAILY_ALL_BONUS * 2);
  assert.equal(loopOf(game.progress).daily.streak, 2);
});

test('customization: every medal-locked look is reachable on South Beach alone, and each one points can buy has a price', async () => {
  const { FINISHES, WHEELS, LOOK_BUY, lookKey } = await import('../src/core/custom.js');
  const { QUOTA } = await import('../src/world/eventspots.js');
  const { PRICES } = await import('../src/core/wallet.js');
  const events = Object.values(QUOTA).reduce((a, b) => a + b, 0); // one medal each at most counts
  for (const f of FINISHES) assert.ok(f[5] <= events && f[6] <= events, `${f[0]} needs ${f[5]} medals, ${f[6]} gold; South Beach has ${events} events`);
  for (const w of WHEELS) assert.ok(w[2] <= events, `${w[0]} wheels need ${w[2]} medals`);
  for (const [key, list] of Object.entries(LOOK_BUY)) for (const i of list) assert.ok(PRICES[lookKey(key, i)] > 0, lookKey(key, i));
});

test('daily three bonus: the Bonus screen can double it once for one optional video', async () => {
  const { createDaily, DAILY_ALL_BONUS } = await import('../src/systems/daily.js');
  const { trackBonus, bonusOffered } = await import('../src/ui/offers.js');
  const events = createEvents();
  const game = { events, progress: defaultProgress(), hudState: { score: 0, pending: 0, combo: 1 }, hud: { toast() {} }, player: { vehicle: null, wanted: 0 }, vehicles: [], ads: createFakeAds([AD_REWARDED]), adDay: () => 20270110 };
  game.score = createScore(game);
  createWallet(game, null);
  trackBonus(game);
  createDaily(game, { now: () => new Date(2027, 0, 10) });
  for (let s = 0; s < 3; s++) events.emit('streetEventEnd', { daily: s, medal: 'gold' });
  assert.equal(game.bonus.claim, 'daily-20270110');
  assert.equal(game.bonus.points, DAILY_ALL_BONUS);
  assert.equal(bonusOffered(game), true);
  const before = game.wallet.balance;
  assert.equal(await game.wallet.doubleReward(game.bonus.claim, game.bonus.points), AD_REWARDED);
  assert.equal(game.wallet.balance - before, DAILY_ALL_BONUS);
  assert.equal(bonusOffered(game), false, 'once');
  assert.equal(await game.wallet.doubleReward(game.bonus.claim, game.bonus.points), 'claimed');
});
