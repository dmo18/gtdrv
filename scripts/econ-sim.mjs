// Economy simulation across player types (docs/ECONOMY.md "Player types").
// Plays seeded players second by second through the real economy code
// (core/wallet.js buy and spend, core/fuel.js burn and the free can,
// core/ammo.js, core/rewarded.js watchForReward with a fake provider, and a
// save round trip through core/save.js sanitizeProgress after every
// session). Earning comes from the measured driving rates
// (docs/economy/model.json) and the activities' own pay code, as in
// scripts/earn-model.mjs. Deterministic: the same seeds give the same report.
//
//   node scripts/econ-sim.mjs [--seeds 12] [--hours 60] [--json out.json] [--md out.md]
//
// Invariant breaks (a negative balance, a lost or duplicated item, a save
// that does not round trip, a video over its daily limit, an achievement car
// bought or opened by a video) are listed under `violations` and make the
// command exit 1. Balance findings (grind, deadlocks, exploits) are reported.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRng } from '../src/core/rng.js';
import { jobPay } from '../src/core/jobs.js';
import { farePay, fareLimit, FARE_MIN_M, FARE_MAX_M } from '../src/core/sidejobs.js';
import { PAY as ENC_PAY } from '../src/core/encounters.js';
import { GARAGE_BONUS } from '../src/world/garages.js';
import { SECRET_BONUS, FINALE_BONUS } from '../src/world/secrets.js';
import { SPOT_BONUS } from '../src/world/hiddenspots.js';
import { PRICES, VIDEO_UNLOCK, VIDEO_KEYS, STARTER_CARS, balance, buy, spend, earn, owns, grantOwned, BUY_OK, BUY_UNKNOWN } from '../src/core/wallet.js';
import { REWARD_CAR_KEYS } from '../src/core/rewardcars.js';
import { CAR_IDS } from '../src/core/shopstock.js';
import { burn, isEmpty, refillPrice, fillUp, useCan, LIMP_SPEED } from '../src/core/fuel.js';
import { wearOf, setWear, stepWear, repairPrice, patchReady, MAX_WEAR, PATCH_TO, PATCH_COOLDOWN_S } from '../src/core/wear.js';
import { takeForReload, refillAllCost, fillAll, stepAmmo, GUN_IDS } from '../src/core/ammo.js';
import { createFakeAds, createRewardLedger, watchForReward, stepAds, LIMITS, AD_REWARDED } from '../src/core/rewarded.js';
import { defaultProgress, sanitizeProgress } from '../src/core/save.js';
import { LEVEL_PRICES, TUNE_STATS, SPOILERS, BUMPERS } from '../src/core/tuning.js';
import { eventPoints, medalRank, MEDALS } from '../src/core/streetevents.js';
import { QUOTA } from '../src/world/eventspots.js';
import { DAILY_ALL_BONUS } from '../src/systems/daily.js';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const MODEL = JSON.parse(readFileSync(HERE + '../docs/economy/model.json', 'utf8'));
const DRIVE = MODEL.drive; // measured: { cruise, spirited } with pointsPerMin, metersPerMin
const JOBS = MODEL.jobs; // the South Beach jobs that build: { id, par, limit }
const DOUBLE_MAX = 5000; // systems/wallet.js
const EVENT_IDS = Object.entries(QUOTA).flatMap(([tpl, n]) => Array.from({ length: n }, (_, i) => tpl + i)); // South Beach street events
// Seconds one street event run takes, by template (measured trap run: 16 s in the starter car, worlds/eventspots.js runs).
const EVENT_S = { trap: 18, miss: 40, jump: 15, dash: 55, heat: 45, wreck: 40 };
const DISCOVERIES = [...Array(3).fill(GARAGE_BONUS), ...Array(6).fill(SECRET_BONUS), FINALE_BONUS, ...Array(3).fill(SPOT_BONUS)];

// What one car class costs to tune fully, and the listed catalog.
export const TUNE_ALL = TUNE_STATS.length * LEVEL_PRICES.reduce((a, b) => a + b, 0) + SPOILERS.concat(BUMPERS).reduce((a, s) => a + s[1], 0);
const LISTED_CARS = CAR_IDS.map((id) => 'car-' + id).filter((k) => !STARTER_CARS.includes(k));
const byPrice = (keys) => keys.slice().sort((a, b) => PRICES[a] - PRICES[b] || (a < b ? -1 : 1));
const WEAPONS = byPrice(Object.keys(PRICES).filter((k) => k.startsWith('weapon-')));
const OUTFITS = byPrice(Object.keys(PRICES).filter((k) => k.startsWith('outfit-')));
const LOOKS = byPrice(Object.keys(PRICES).filter((k) => k.startsWith('look-')));
const CARS = byPrice(LISTED_CARS);
export const CATALOG = [...CARS, ...WEAPONS, ...OUTFITS, ...LOOKS];

// Player types. mix: share of play time in each activity; day: minutes a
// day played; ads: which optional videos they take; buys: what they want.
// combat: pistol or smg rounds fired a minute while in an encounter.
export const TYPES = {
  casual: { label: 'Casual driver: cruises the lanes', skill: 0, day: 20, mix: { cruise: 1 }, ads: '', buys: [...CARS, ...OUTFITS] },
  mission: { label: 'Mission focused: jobs and fares back to back', skill: 0.6, day: 45, mix: { job: 0.55, fares: 0.25, spirited: 0.2 }, ads: '', buys: [...WEAPONS.slice(0, 2), ...CARS, ...WEAPONS.slice(2)] },
  explorer: { label: 'Explorer: drives to see the map, finds the secrets', skill: 0.3, day: 30, mix: { cruise: 0.6, explore: 0.25, encounter: 0.15 }, ads: '', buys: [...CARS, ...LOOKS, ...OUTFITS] },
  switcher: { label: 'Vehicle switcher: changes car every 90 s', skill: 0.5, day: 30, mix: { spirited: 0.45, job: 0.3, fares: 0.1, encounter: 0.15 }, ads: '', switchS: 90, buys: [...CARS] },
  returning: { label: 'Returning player: 3 days, 3 weeks away, then daily', skill: 0.5, day: 30, gap: { after: 3, days: 21 }, mix: { spirited: 0.45, job: 0.3, fares: 0.1, encounter: 0.15 }, ads: '', buys: [...CARS, ...LOOKS] },
  noAds: { label: 'Never watches a video', skill: 0.5, day: 40, mix: { spirited: 0.45, job: 0.3, fares: 0.1, encounter: 0.15 }, ads: '', buys: [...WEAPONS.slice(0, 1), ...CARS, ...LOOKS] },
  adUser: { label: 'Takes every optional video (same play as above)', skill: 0.5, day: 40, mix: { spirited: 0.45, job: 0.3, fares: 0.1, encounter: 0.15 }, ads: 'all', buys: [...WEAPONS.slice(0, 1), ...CARS, ...LOOKS] },
  completionist: { label: 'Owns everything, then tunes', skill: 0.8, day: 120, mix: { job: 0.5, fares: 0.3, encounter: 0.2 }, ads: 'some', buys: CATALOG, tunes: true },
  careless: { label: 'Careless driver: crashes four times as much, never watches a video', skill: 0.5, day: 40, mix: { spirited: 0.45, job: 0.3, fares: 0.1, encounter: 0.15 }, ads: '', crash: 4, buys: [...WEAPONS.slice(0, 1), ...CARS, ...LOOKS] },
  canOnly: { label: 'Probe: never pays for fuel, lives on the free can', skill: 0, day: 30, mix: { cruise: 1 }, ads: '', buys: [...CARS], noRefill: true },
  daily: { label: 'Daily player: 15 min a day, the Daily Three first, then events', skill: 0.5, day: 15, daily: true, mix: { events: 0.6, spirited: 0.4 }, ads: '', buys: [...CARS, ...LOOKS] },
  trapFarm: { label: 'Probe: repeats one speed trap gold with RETRY', skill: 1, day: 30, mix: { trapFarm: 1 }, ads: '', buys: CATALOG },
};
// Car damage a minute of driving (core/wear.js: a share of the car's health). A hard hit at 60 mph costs a sedan
// 27 percent and bumps under 20 mph under 1 percent (entities/vehicle.js impactDamage); D's log of 2026-12-30 had
// 54 contacts in under 4 minutes, nearly all of them light. Ordinary spirited play: one hard hit every 7 minutes;
// the careless type (crash: 4) is at the worst damage in about 5 minutes of it. The player repairs at half damage.
export const WEAR_PER_MIN = { cruise: 0.01, spirited: 0.04 };
export const REPAIR_AT = 0.5;
export const CHECKPOINTS_MIN = [15, 60, 300, 1200, 3600]; // 15 minutes, 1 hour, 5 hours, 20 hours, 60 hours

const median = (a) => { const b = a.slice().sort((x, y) => x - y); const n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2) : NaN; };
const pick = (rng, a) => a[Math.floor(rng() * a.length)];

/** One player for `minutes` of play. Returns checkpoints, findings and violations. */
export async function simulatePlayer(type, seed, minutes) {
  const T = TYPES[type];
  const rng = createRng(seed * 7919 + type.length).next;
  const between = (a, b) => a + (b - a) * rng();
  let p = defaultProgress();
  const ads = () => p.ads;
  const provider = createFakeAds([AD_REWARDED]);
  const ledger = createRewardLedger();
  const violations = [], cps = [];
  const spentOn = { car: 0, weapon: 0, outfit: 0, look: 0, tuning: 0, fuel: 0, ammo: 0, repair: 0 };
  const videos = { 'fuel-refill': 0, 'ammo-refill': 0, unlock: 0, 'double-reward': 0, repair: 0 };
  const videoValue = { fuel: 0, ammo: 0, unlock: 0, double: 0, repair: 0 };
  const st = { limpS: 0, limpRun: 0, maxLimpRun: 0, cans: 0, refills: 0, refillsPoints: 0, poorAtEmpty: 0, emptyEvents: 0, buys: 0, lastBuyMin: 0, maxGapMin: 0, firstBuyMin: -1, allOwnedMin: -1, dailyAll: 0, unlockedByVideo: 0, tuned: 0, switches: 0, discoveries: 0, ammoEmptyS: 0, repairs: 0, repairsFree: 0, patches: 0, damagedS: 0 };
  let day = 20270101, dayIdx = 0, playedS = 0, sessionS = 0, cpI = 0;
  let disc = 0, doubleN = 0;
  const wish = T.buys.slice();
  const playS = minutes * 60;
  const total = () => p.score.total;
  const bal = () => balance(p.wallet, total());
  const rawBal = () => p.wallet.grant + p.score.total - p.wallet.spent;
  const addDay = (n) => { for (let i = 0; i < n; i++) { const d = new Date(Date.UTC(Math.floor(day / 10000), (Math.floor(day / 100) % 100) - 1, day % 100 + 1)); day = d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); } };
  const video = async (placement, grant, claim = '') => {
    const r = await watchForReward(ledger, provider, placement, grant, false, { ads: ads(), day, claim });
    if (r === AD_REWARDED) videos[placement]++;
    if (ads().used[placement] > LIMITS[placement].perDay) violations.push(`${placement}: ${ads().used[placement]} videos on day ${day}`);
    return r === AD_REWARDED;
  };
  const score = (pts) => { if (pts > 0) p.score.total += Math.round(pts); };
  const kindOf = (k) => k.slice(0, k.indexOf('-'));
  const reserve = () => (T.noRefill ? 0 : refillPrice({ level: 0 })); // keep a tank's worth back

  async function shop() {
    // Points first, in wishlist order; the next video unlock in the list for video takers.
    for (let i = 0; i < wish.length; i++) {
      const k = wish[i];
      if (owns(p.wallet, k)) { wish.splice(i--, 1); continue; }
      if (bal() - PRICES[k] < reserve()) break; // saving up for this one
      const r = buy(p.wallet, total(), k);
      if (r !== BUY_OK) { violations.push(`buy ${k}: ${r} with balance ${bal()}`); break; }
      spentOn[kindOf(k)] += PRICES[k];
      bought();
      wish.splice(i--, 1);
    }
    if (T.ads && wish.length) {
      const k = wish.find((x) => VIDEO_KEYS.includes(x));
      if (k && !owns(p.wallet, k)) {
        await video('unlock', () => {
          const n = Math.min(VIDEO_UNLOCK[k], (ads().unlock[k] | 0) + 1);
          ads().unlock[k] = n;
          videoValue.unlock += PRICES[k] / VIDEO_UNLOCK[k];
          if (n >= VIDEO_UNLOCK[k] && grantOwned(p.wallet, k)) { st.unlockedByVideo++; bought(); }
        });
      }
    }
    if (!wish.length && st.allOwnedMin < 0) st.allOwnedMin = playedS / 60;
    if (!wish.length && T.tunes) {
      while (bal() - TUNE_ALL / 40 >= reserve() && st.tuned * (TUNE_ALL / 40) < TUNE_ALL * (CARS.length + 3)) {
        if (!spend(p.wallet, total(), TUNE_ALL / 40)) break;
        spentOn.tuning += TUNE_ALL / 40; st.tuned++;
      }
    }
  }
  function bought() {
    const m = playedS / 60;
    st.buys++;
    if (st.firstBuyMin < 0) st.firstBuyMin = m;
    st.maxGapMin = Math.max(st.maxGapMin, m - st.lastBuyMin);
    st.lastBuyMin = m;
  }
  async function refuel() {
    const f = p.fuel;
    if (T.noRefill) return;
    const price = refillPrice(f);
    if (price <= 0) return;
    if (T.ads === 'all' && await video('fuel-refill', () => { videoValue.fuel += refillPrice(f); fillUp(f); })) { st.refills++; return; }
    if (spend(p.wallet, total(), price)) { fillUp(f); spentOn.fuel += price; st.refills++; st.refillsPoints++; }
  }
  async function reammo() {
    const guns = GUN_IDS.filter((id) => owns(p.wallet, 'weapon-' + id) || id === 'pistol');
    const cost = refillAllCost(p.ammo, guns);
    if (cost <= 0) return;
    if (T.ads === 'all' && await video('ammo-refill', () => { videoValue.ammo += cost; fillAll(p.ammo, guns); })) return;
    if (bal() - cost >= reserve() && spend(p.wallet, total(), cost)) { fillAll(p.ammo, guns); spentOn.ammo += cost; }
  }

  // The car the player drives: the dearest one owned (the dearest repair), else the starter.
  const myCar = () => { let best = 'car-keyrunner'; for (const k of CARS) if (owns(p.wallet, k) && PRICES[k] > PRICES[best]) best = k; return best; };
  // Damage (core/wear.js): repair at half damage with points when the player has them (the first is free), the
  // optional video for those who take them, the free patch-up for a player who cannot pay, else drive on damaged.
  async function wearSecond(mps) {
    const w = p.wear, key = myCar(), id = key.slice(4);
    stepWear(w, 1);
    const style = mps > DRIVE.cruise.metersPerMin / 60 + 0.01 ? 'spirited' : 'cruise';
    const d = Math.min(MAX_WEAR, wearOf(w, id) + WEAR_PER_MIN[style] * (T.crash || 1) / 60);
    setWear(w, id, d);
    if (d > PATCH_TO) st.damagedS++;
    if (d < REPAIR_AT) return;
    const price = repairPrice(d, PRICES[key]);
    if (w.free > 0) { w.free--; setWear(w, id, 0); st.repairs++; st.repairsFree++; return; }
    if (T.ads === 'all' && await video('repair', () => { videoValue.repair += price; setWear(w, id, 0); })) { st.repairs++; return; }
    if (spend(p.wallet, total(), price)) { setWear(w, id, 0); spentOn.repair += price; st.repairs++; return; }
    if (patchReady(w, d, false)) { w.patchT = PATCH_COOLDOWN_S; setWear(w, id, PATCH_TO); st.patches++; }
  }

  // One second of driving at `mps`, earning `pps`. The fuel rules: refill at
  // 10% when the player can, the free can when empty, else limp.
  async function second(mps, pps, firing = 0) {
    const f = p.fuel;
    const before = f.level;
    let speed = mps, rate = pps;
    if (isEmpty(f)) {
      st.emptyEvents += before > 0 ? 1 : 0;
      if (!T.noRefill) await refuel();
      if (isEmpty(f) && useCan(f, bal() >= refillPrice(f))) st.cans++;
      if (isEmpty(f)) { speed = Math.min(mps, LIMP_SPEED); rate = pps * speed / mps; st.limpS++; st.limpRun++; st.maxLimpRun = Math.max(st.maxLimpRun, st.limpRun); }
      else st.limpRun = 0;
    } else st.limpRun = 0;
    if (f.level <= 10 && f.level > 0 && !T.noRefill && refillPrice(f) <= bal() - 0) await refuel();
    burn(f, speed, 1, true);
    await wearSecond(speed);
    if (isEmpty(f) && before > 0 && !T.noRefill && bal() < refillPrice(f)) st.poorAtEmpty++;
    score(rate);
    stepAds(ads(), 1);
    stepAmmo(p.ammo, 1);
    if (firing > 0) {
      const id = owns(p.wallet, 'weapon-smg') ? 'smg' : 'pistol';
      const got = takeForReload(p.ammo, id, firing);
      if (got < firing) { st.ammoEmptyS++; if (p.ammo[id] === 0) await reammo(); }
    }
    playedS++; sessionS++;
    if (T.switchS && playedS % T.switchS === 0) {
      const lv = f.level; st.switches++; // a different car draws from the same reserve
      if (p.fuel.level !== lv) violations.push('fuel changed on a car switch');
    }
    while (cpI < CHECKPOINTS_MIN.length && playedS >= CHECKPOINTS_MIN[cpI] * 60) checkpoint();
    if (rawBal() < 0) violations.push(`negative balance ${rawBal()} at ${playedS} s`);
  }
  function checkpoint() {
    const owned = CATALOG.filter((k) => owns(p.wallet, k)).length;
    cps.push({
      minutes: CHECKPOINTS_MIN[cpI++], earned: p.score.total + (p.wallet.grant), balance: bal(), owned, cars: CARS.filter((k) => owns(p.wallet, k)).length,
      spent: { ...spentOn }, videos: { ...videos }, videoValue: Math.round(videoValue.fuel + videoValue.ammo + videoValue.unlock + videoValue.double + videoValue.repair),
      repairs: st.repairs, patches: st.patches, damagedMin: +(st.damagedS / 60).toFixed(1),
      limpMin: +(st.limpS / 60).toFixed(1), cans: st.cans, maxGapMin: Math.round(Math.max(st.maxGapMin, playedS / 60 - st.lastBuyMin)),
    });
  }
  // Activities, from their own pay code (as scripts/earn-model.mjs).
  async function drive(style, s, firing = 0) {
    const d = DRIVE[style];
    for (let i = 0; i < s && playedS < playS; i++) await second(d.metersPerMin / 60, d.pointsPerMin / 60, firing);
  }
  async function activity(what) {
    const sk = T.skill;
    if (what === 'trapFarm') { await drive('spirited', 20); score(eventPoints('gold', false, held.trap0 !== 'gold')); held.trap0 = 'gold'; return; }
    if (what === 'events') {
      const id = pick(rng, EVENT_IDS);
      const tpl = id.replace(/[0-9]+$/, '');
      await drive('cruise', Math.round(between(40, 120)));
      await drive('spirited', EVENT_S[tpl]);
      const m = medalOf(sk);
      score(eventPoints(m, false, medalRank(m) > medalRank(held[id] || '')));
      if (medalRank(m) > medalRank(held[id] || '')) held[id] = m;
      return;
    }
    if (what === 'cruise' || what === 'spirited') return drive(what, 60);
    if (what === 'explore') {
      await drive('cruise', Math.round(between(120, 300)));
      if (disc < DISCOVERIES.length) { score(DISCOVERIES[disc++]); st.discoveries++; }
      return;
    }
    if (what === 'encounter') {
      const k = pick(rng, Object.keys(ENC_PAY));
      await drive('spirited', Math.round(between(30, 60)), 2);
      if (rng() < 0.45 + 0.35 * sk) score(ENC_PAY[k]);
      return;
    }
    if (what === 'job') {
      const def = pick(rng, JOBS);
      await drive('cruise', Math.round(between(40, 110)));
      if (rng() < 0.25 - 0.15 * sk) { await drive('spirited', Math.round(def.limit * 0.6)); return; }
      const t = between(def.par, def.par + (def.limit - def.par) * (1 - 0.6 * sk));
      await drive('spirited', Math.round(t));
      const pay = jobPay(def, t, Math.floor(rng() * (3 - 2 * sk)));
      score(pay);
      if (T.ads === 'all' || (T.ads === 'some' && rng() < 0.3)) {
        // systems/wallet.js doubleReward: the claim names this payout (Agent 5's screen: job-<id>-<lifetime total>).
        const claim = `job-${def.id}-${total()}`;
        const extra = Math.min(DOUBLE_MAX, Math.round(pay));
        if (await video('double-reward', () => { earn(p.wallet, extra); videoValue.double += extra; }, claim)) {
          doubleN++;
          // The same claim again must be refused (a duplicate tap, a reload).
          const again = await watchForReward(ledger, provider, 'double-reward', () => violations.push('double reward granted twice for ' + claim), false, { ads: ads(), day, claim });
          if (again === AD_REWARDED) videos['double-reward']++;
        }
      }
      return;
    }
    if (what === 'fares') {
      const n = 3 + Math.floor(rng() * 4);
      const out = { base: 0, tip: 0, total: 0 };
      for (let k = 0; k < n; k++) {
        const m = between(FARE_MIN_M, FARE_MAX_M);
        await drive('cruise', Math.round(fareLimit(m) * between(0.75 - 0.15 * sk, 0.95 - 0.15 * sk)));
        score(farePay(m, between(0.3, 0.5 + 0.4 * sk), k, out).total);
      }
    }
  }
  const held = {}; // street event id -> best medal
  const medalOf = (sk) => { const r = rng(); return r < 0.2 + 0.5 * sk ? MEDALS[2] : r < 0.55 + 0.3 * sk ? MEDALS[1] : r < 0.85 + 0.1 * sk ? MEDALS[0] : null; };
  async function dailyThree() {
    let n = 0;
    for (let k = 0; k < 3; k++) {
      const tpl = pick(rng, Object.keys(EVENT_S));
      await drive('cruise', 30); // the daily screen stages the player at the gate
      await drive('spirited', EVENT_S[tpl]);
      const m = medalOf(T.skill);
      if (m) { score(eventPoints(m, false, true)); n++; }
    }
    if (n === 3) { score(DAILY_ALL_BONUS); st.dailyAll++; }
  }
  const acts = Object.entries(T.mix);
  const choose = () => { let r = rng(); for (const [k, w] of acts) { if ((r -= w) <= 0) return k; } return acts[acts.length - 1][0]; };

  // Days of play, with a save round trip after every session.
  while (playedS < playS) {
    sessionS = 0;
    if (T.daily) await dailyThree();
    while (sessionS < T.day * 60 && playedS < playS) { await activity(choose()); await shop(); }
    const keep = JSON.stringify({ w: p.wallet, f: p.fuel, a: p.ads, m: p.ammo, s: p.score.total, d: p.wear });
    p = sanitizeProgress(JSON.parse(JSON.stringify(p)));
    const back = JSON.stringify({ w: p.wallet, f: p.fuel, a: p.ads, m: p.ammo, s: p.score.total, d: p.wear });
    if (keep !== back) violations.push(`save round trip changed the economy on day ${dayIdx}`);
    dayIdx++;
    const away = T.gap && dayIdx === T.gap.after ? T.gap.days : 1;
    addDay(away);
  }
  while (cpI < CHECKPOINTS_MIN.length && CHECKPOINTS_MIN[cpI] <= minutes) checkpoint();
  // Achievement cars: no points or video path, whatever the balance.
  for (const k of REWARD_CAR_KEYS) {
    const w2 = JSON.parse(JSON.stringify(p.wallet)); w2.grant = 2e9;
    if (buy(w2, 0, k) !== BUY_UNKNOWN) violations.push(`${k} can be bought`);
    if (Object.prototype.hasOwnProperty.call(VIDEO_UNLOCK, k)) violations.push(`${k} has a video unlock`);
    if (owns(p.wallet, k)) violations.push(`${k} owned without the achievement`);
  }
  if (new Set(p.wallet.owned).size !== p.wallet.owned.length) violations.push('an item owned twice');
  return { type, seed, days: dayIdx, checkpoints: cps, stats: st, doubles: doubleN, violations };
}

/** Every type over `seeds` seeds. */
export async function simulate({ seeds = 12, hours = 60 } = {}) {
  const minutes = hours * 60;
  const out = { seeds, hours, catalog: CATALOG.length, catalogCost: CATALOG.reduce((a, k) => a + PRICES[k], 0), tuneAllPerCar: TUNE_ALL, types: {}, violations: [] };
  for (const type of Object.keys(TYPES)) {
    const runs = [];
    for (let s = 1; s <= seeds; s++) runs.push(await simulatePlayer(type, s, minutes));
    for (const r of runs) for (const v of r.violations) out.violations.push(`${type} seed ${r.seed}: ${v}`);
    const at = CHECKPOINTS_MIN.filter((m) => m <= minutes).map((m, i) => {
      const c = runs.map((r) => r.checkpoints[i]);
      const med = (f) => Math.round(median(c.map(f)));
      return { minutes: m, earned: med((x) => x.earned), balance: med((x) => x.balance), cars: med((x) => x.cars), owned: med((x) => x.owned), videos: med((x) => Object.values(x.videos).reduce((a, b) => a + b, 0)), videoValue: med((x) => x.videoValue), fuelSpent: med((x) => x.spent.fuel), repairSpent: med((x) => x.spent.repair), repairs: med((x) => x.repairs), patches: med((x) => x.patches), damagedMin: +median(c.map((x) => x.damagedMin)).toFixed(1), limpMin: +median(c.map((x) => x.limpMin)).toFixed(1), maxGapMin: med((x) => x.maxGapMin), cans: med((x) => x.cans) };
    });
    const sm = (f) => +median(runs.map(f)).toFixed(1);
    out.types[type] = {
      label: TYPES[type].label, minutesADay: TYPES[type].day, at,
      firstBuyMin: sm((r) => r.stats.firstBuyMin), allOwnedHours: runs.every((r) => r.stats.allOwnedMin >= 0) ? sm((r) => r.stats.allOwnedMin / 60) : null,
      maxLimpRunS: Math.max(...runs.map((r) => r.stats.maxLimpRun)), poorAtEmpty: Math.max(...runs.map((r) => r.stats.poorAtEmpty)),
      unlockedByVideo: sm((r) => r.stats.unlockedByVideo), dailyAllShare: sm((r) => r.stats.dailyAll / r.days), refillsPoints: sm((r) => r.stats.refillsPoints), tunedShare: sm((r) => r.stats.tuned / 40 / (CARS.length + 3)),
      days: sm((r) => r.days),
    };
  }
  return out;
}

function markdown(r) {
  const L = [`Seeds: ${r.seeds} per type, ${r.hours} hours of play each. Catalog: ${r.catalog} items for ${r.catalogCost} points; full tuning ${r.tuneAllPerCar} points per car.`, ''];
  L.push('| Player type | Play time | Earned | Balance | Cars owned | Items owned | Videos | Video value | Fuel spent | Repairs | Repairs spent | Free patch-ups | Badly damaged (min) | Limping (min) | Longest wait for a buy (min) |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  const hm = (m) => (m < 60 ? m + ' min' : m / 60 + ' h');
  for (const [k, t] of Object.entries(r.types)) for (const a of t.at) L.push(`| ${k} | ${hm(a.minutes)} | ${a.earned} | ${a.balance} | ${a.cars}/${CARS.length} | ${a.owned}/${r.catalog} | ${a.videos} | ${a.videoValue} | ${a.fuelSpent} | ${a.repairs} | ${a.repairSpent} | ${a.patches} | ${a.damagedMin} | ${a.limpMin} | ${a.maxGapMin} |`);
  L.push('', '| Player type | First buy (min) | Wishlist done (h) | Longest limp (s) | Video unlocks | Days played |', '|---|---|---|---|---|---|');
  for (const [k, t] of Object.entries(r.types)) L.push(`| ${k} | ${t.firstBuyMin} | ${t.allOwnedHours ?? 'not reached'} | ${t.maxLimpRunS} | ${t.unlockedByVideo} | ${t.days} |`);
  L.push('', r.violations.length ? `Violations (${r.violations.length}):\n` + r.violations.slice(0, 30).map((v) => '- ' + v).join('\n') : 'Violations: none.');
  return L.join('\n') + '\n';
}

const isMain = process.argv[1] && process.argv[1].endsWith('econ-sim.mjs');
if (isMain) {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const r = await simulate({ seeds: +arg('--seeds', 12), hours: +arg('--hours', 60) });
  if (arg('--json', '')) writeFileSync(arg('--json', ''), JSON.stringify(r, null, 1) + '\n');
  const md = markdown(r);
  if (arg('--md', '')) writeFileSync(arg('--md', ''), md);
  console.log(md);
  if (r.violations.length) process.exitCode = 1;
}
