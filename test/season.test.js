// Four week seasons (core/season.js, systems/season.js; D 2026-12-30).
import test from 'node:test';
import assert from 'node:assert/strict';
import { SEASON_DAYS, TIERS, TIER_COUNT, seasonOf, seasonDaysLeft, seasonPaint, defaultSeason, sanitizeSeason, rollSeason, seasonEarned, tiersReached, claimTier } from '../src/core/season.js';
import { createSeason } from '../src/systems/season.js';
import { SEASON_PAINTS, SEASON_BASE, BRAND_PAINTS, BRAND_BASE, PAINT_LIST, LOOK_SIZE, unlocked, seasonPaintId, sanitizeLook, paintName } from '../src/core/custom.js';
import { defaultWallet, balance, PRICES, VIDEO_KEYS } from '../src/core/wallet.js';
import { defaultProgress, sanitizeProgress } from '../src/core/save.js';

test('a season is four weeks from a Monday, counted from the day alone', () => {
  assert.equal(SEASON_DAYS, 28);
  const a = seasonOf(20270104);
  // find the first day of a season near 2027-01-04 and walk it
  let d = 20270104, n = 0;
  while (seasonDaysLeft(d) !== 28 && n++ < 40) d = d % 100 < 28 ? d + 1 : 20270201 + (d - 20270128 - 1);
  assert.equal(seasonDaysLeft(d), 28);
  assert.ok(seasonOf(d) === a || seasonOf(d) === a + 1);
  assert.equal(seasonOf(0), 0);
  assert.equal(seasonDaysLeft(0), 0);
  for (let i = 0; i < SEASON_PAINTS.length * 2; i++) assert.equal(seasonPaint(a + i), seasonPaint(a + i + SEASON_PAINTS.length));
});

test('the track counts play since the season began, pays each step once and ends in the paint', () => {
  const s = defaultSeason();
  assert.equal(claimTier(s, 999999), null, 'no season yet: nothing due');
  assert.equal(rollSeason(s, 20270104, 40000), true);
  assert.equal(rollSeason(s, 20270105, 90000), false, 'the same season: the count goes on');
  assert.equal(seasonEarned(s, 40000), 0);
  assert.equal(tiersReached(s, 40000 + 4999), 0);
  assert.equal(tiersReached(s, 40000 + 5000), 1);
  assert.deepEqual(claimTier(s, 45000), { tier: 1, points: 500, paint: -1 });
  assert.equal(claimTier(s, 45000), null);
  // A big jump pays every step it passed, one by one, the last with the paint.
  const total = 40000 + TIERS[TIER_COUNT - 1].need;
  const got = [];
  for (let r = claimTier(s, total); r; r = claimTier(s, total)) got.push({ ...r });
  assert.equal(got.length, TIER_COUNT - 1);
  const j = seasonPaint(s.id);
  assert.deepEqual(got[got.length - 1], { tier: TIER_COUNT, points: 5000, paint: j });
  assert.deepEqual(s.paints, [j]);
  // The next season starts the count again; the paint stays. A clock set back changes nothing.
  assert.equal(rollSeason(s, 20270301, total + 100), true);
  assert.equal(s.claimed, 0);
  assert.equal(seasonEarned(s, total + 100), 0);
  assert.deepEqual(s.paints, [j]);
  assert.equal(rollSeason(s, 20270104, 0), false);
  for (let i = 1; i < TIER_COUNT; i++) assert.ok(TIERS[i].need > TIERS[i - 1].need && TIERS[i].points >= TIERS[i - 1].points);
});

test('hostile saved seasons read as safe ones and a real one round trips', () => {
  for (const raw of [null, 3, [], { id: -1, base: 'x', claimed: 99, paints: 'no' }, { id: 5, claimed: 99, paints: [0, 0, 77, -1, 2.5] }]) {
    const s = sanitizeSeason(raw);
    assert.ok(s.claimed <= TIER_COUNT && s.base >= 0 && Array.isArray(s.paints));
    for (const p of s.paints) assert.ok(Number.isInteger(p) && p >= 0 && p < SEASON_PAINTS.length);
  }
  assert.deepEqual(sanitizeSeason({ id: 5, claimed: 99, paints: [0, 0, 77] }).paints, [0]);
  const p = defaultProgress();
  p.season = { id: 742, base: 1200, claimed: 3, paints: [1, 4] };
  assert.deepEqual(sanitizeProgress(JSON.parse(JSON.stringify(p))).season, p.season);
});

test('season paints follow every older paint, stay shut until earned and are never sold', () => {
  assert.equal(SEASON_BASE, BRAND_BASE + BRAND_PAINTS.length, 'older saved looks keep their meaning');
  assert.equal(LOOK_SIZE.paint, SEASON_BASE + SEASON_PAINTS.length);
  assert.equal(PAINT_LIST.length, LOOK_SIZE.paint);
  assert.equal(paintName(SEASON_BASE), SEASON_PAINTS[0][0]);
  const has = (id) => id === seasonPaintId(2);
  assert.equal(unlocked('paint', SEASON_BASE + 2, 0, 0, has), true);
  assert.equal(unlocked('paint', SEASON_BASE + 1, 99, 99, has), false, 'medals do not open it');
  assert.equal(unlocked('paint', SEASON_BASE + 2, 99, 99, null), false);
  assert.equal(unlocked('paint', BRAND_BASE, 0, 0, null), true, 'the brand paints stay free');
  assert.equal(unlocked('paint', LOOK_SIZE.paint, 0, 0, () => true), false);
  assert.equal(sanitizeLook({ paint: SEASON_BASE }).paint, SEASON_BASE);
  for (const k of Object.keys(PRICES).concat(VIDEO_KEYS)) assert.ok(!k.includes('season'), k);
  const colors = new Set(PAINT_LIST.map((q) => q[1]));
  assert.equal(colors.size, PAINT_LIST.length, 'every paint is its own color');
});

test('the system pays steps as play earns them, as spendable points, and gives the testing profile nothing', () => {
  let day = 20270104;
  const toasts = [];
  const game = {
    progress: { wallet: { ...defaultWallet(), grant: 0 }, score: { total: 10000 }, season: defaultSeason() },
    adDay: () => day, testMode: false, events: { emit() {} }, hud: { toast: (t) => toasts.push(t) },
  };
  const sys = createSeason(game);
  assert.equal(sys.on, true);
  assert.equal(sys.earned, 0);
  game.progress.score.total = 10000 + 15000;
  for (let i = 0; i < 61; i++) sys.update(1 / 60);
  assert.equal(balance(game.progress.wallet, 0), 1500, 'steps 1 and 2');
  assert.equal(game.progress.score.total, 25000, 'the lifetime score is never touched');
  assert.equal(toasts.length, 2);
  assert.equal(sys.reached, 2);
  game.progress.score.total = 10000 + 120000;
  assert.equal(sys.settle(), 4);
  assert.equal(sys.paintOwned, true);
  assert.match(toasts[toasts.length - 1], /paint$/);
  assert.equal(sys.settle(), 0);
  // four weeks later: a new season, the count starts again
  day = 20270301;
  assert.equal(sys.refresh(), true);
  assert.equal(sys.earned, 0);
  assert.equal(sys.reached, 0);
  const t = createSeason({ progress: { wallet: defaultWallet(), score: { total: 999999 }, season: defaultSeason() }, adDay: () => day, testMode: true });
  assert.equal(t.on, false);
  assert.equal(t.settle(), 0);
});
