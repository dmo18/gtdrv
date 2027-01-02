// Come-back reminders (core/reminders.js, systems/reminders.js; D 2027-01-01).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultReminders, sanitizeReminders, planReminders, noteSession, usualMinute, addDays,
  OFFSETS, REMINDER_IDS, CHANNELS, OPEN_TARGETS, TITLE_MAX, BODY_MAX, EARLIEST_MIN, LATEST_MIN, DEFAULT_MIN,
} from '../src/core/reminders.js';
import { createReminders, nativeReminders } from '../src/systems/reminders.js';
import { defaultGift, takeGift, giftPoints, GIFT_NAME } from '../src/core/gift.js';
import { defaultProgress, sanitizeProgress } from '../src/core/save.js';
import { dayNumber } from '../src/core/special.js';
import { seasonOf } from '../src/core/season.js';

const on = () => ({ ...defaultReminders(), on: true, asked: true });
const base = (over = {}) => ({
  today: 20270104, r: on(), testMode: false, gift: defaultGift(), shirtOwned: false,
  dailyText: () => 'Ocean Drive jump in a Redtail', specialName: () => 'Kestrel', specialPercent: 25, paintLeft: 0, ...over,
});
// Pressure wording the project rules forbid: nothing is lost by staying away, so nothing may say so.
const BANNED = /\b(lose|losing|lost|last chance|expires|expiring|hurry|now or never|don't miss|miss out|ends tonight|running out)\b|!/i;

test('off, the testing profile and a bad day get no reminder', () => {
  assert.deepEqual(planReminders(base({ r: defaultReminders() })), []);
  assert.deepEqual(planReminders(base({ testMode: true })), []);
  assert.deepEqual(planReminders(base({ today: 5 })), []);
  assert.deepEqual(planReminders(null), []);
});

test('one reminder on days 1, 3, 7, 14 and 30 after the last session, then silence', () => {
  const list = planReminders(base());
  assert.deepEqual(list.map((n) => dayNumber(n.day) - dayNumber(20270104)), OFFSETS);
  assert.deepEqual(list.map((n) => n.id), REMINDER_IDS);
  assert.equal(new Set(list.map((n) => n.day)).size, list.length, 'never two on one day');
  assert.ok(list.every((n) => n.day > 20270104), 'a player who played today hears nothing today');
  assert.equal(Math.max(...OFFSETS), 30);
});

test('every text names a real reward, fits the phone and never presses', () => {
  const names = ['Ocean Drive jump in a Redtail', 'Washington Avenue wrecking spree under gray skies', '', 'x'.repeat(200)];
  const cars = ['Kestrel', 'Baywood Grand V6', '', 'A very long car name that would never fit in a reminder at all, really not'];
  let seen = 0;
  for (let d = 0; d < 60; d++) {
    const g = defaultGift();
    let day = 20261201;
    for (let s = 0; s < d % 9; s++) takeGift(g, day++);
    const list = planReminders(base({ today: addDays(20270101, d), gift: g, dailyText: () => names[d % names.length], specialName: () => cars[d % cars.length], shirtOwned: d % 2 === 0, paintLeft: d % 3 === 0 ? 4000 : 0 }));
    assert.equal(list.length, OFFSETS.length);
    for (const n of list) {
      seen++;
      assert.ok(n.title.length > 0 && n.title.length <= TITLE_MAX, n.title);
      assert.ok(n.body.length > 0 && n.body.length <= BODY_MAX, n.body);
      assert.ok(!BANNED.test(n.title + ' ' + n.body), n.title + ' / ' + n.body);
      assert.ok(n.minute >= EARLIEST_MIN && n.minute <= LATEST_MIN, 'inside 9 AM to 8:30 PM');
      assert.ok(OPEN_TARGETS.includes(n.open));
      assert.ok(CHANNELS.some((c) => c.id === n.channel));
    }
  }
  assert.ok(seen >= 300);
});

test('the gift in a reminder is the gift the ladder really holds', () => {
  const g = defaultGift();
  takeGift(g, 20270101); takeGift(g, 20270102); takeGift(g, 20270103); takeGift(g, 20270104); // next is day 5
  const list = planReminders(base({ today: 20270104, gift: g, dailyText: () => '' }));
  assert.equal(list[0].title, 'Day 5 gift is ready');
  assert.ok(list[0].body.includes(giftPoints(5).toLocaleString('en-US')));
  assert.equal(list[0].open, 'gift');
  assert.ok(list[1].title.includes('Day 5') && /does not expire/.test(list[1].body), 'day 3 says plainly that nothing is lost');
  // day seven with the shirt still to earn names the shirt; once owned it names points only
  takeGift(g, 20270105); takeGift(g, 20270106);
  const seven = planReminders(base({ today: 20270106, gift: g }))[0];
  assert.ok(seven.body.includes(GIFT_NAME) && seven.body.includes('1,500'));
  assert.ok(!planReminders(base({ today: 20270106, gift: g, shirtOwned: true, dailyText: () => '' }))[0].body.includes(GIFT_NAME));
});

test('the gift and the Daily Three take turns, and the later days carry the special and the new season', () => {
  const a = planReminders(base({ today: 20270104 }))[0], b = planReminders(base({ today: 20270105 }))[0];
  assert.notEqual(a.open, b.open);
  const d = a.open === 'daily' ? a : b;
  assert.equal(d.title, "Today's Daily Three");
  assert.ok(d.body.startsWith('Ocean Drive jump in a Redtail'));
  const list = planReminders(base());
  assert.equal(list[2].title, 'This week at Coral Motors');
  assert.equal(list[2].body, 'The Kestrel is 25% off through Sunday.');
  // no special that week: the Daily Three takes its place; none either: the gift
  assert.equal(planReminders(base({ specialName: () => '' }))[2].open, 'daily');
  assert.equal(planReminders(base({ specialName: () => '', dailyText: () => '' }))[2].open, 'gift');
  // 14 days on: a new season only when one really began
  let t = 20270104;
  while (seasonOf(addDays(t, 14)) === seasonOf(t)) t = addDays(t, 1);
  assert.equal(planReminders(base({ today: t }))[3].title, 'A new season started');
  let u = 20270104;
  while (seasonOf(addDays(u, 14)) !== seasonOf(u)) u = addDays(u, 1);
  assert.notEqual(planReminders(base({ today: u }))[3].title, 'A new season started');
  // a season paint one session away is said on a Daily Three day
  const p = [20270104, 20270105].map((x) => planReminders(base({ today: x, paintLeft: 4000 }))[0]).find((n) => n.open === 'season');
  assert.ok(p && p.body.startsWith('4,000 points of play'));
});

test('the hour is learned on the phone and stays inside the day', () => {
  const r = defaultReminders();
  assert.equal(usualMinute(r), DEFAULT_MIN);
  noteSession(r, 12); noteSession(r, 12);
  assert.equal(usualMinute(r), DEFAULT_MIN, 'two sessions are not a habit yet');
  noteSession(r, 12);
  assert.equal(usualMinute(r), 12 * 60);
  for (let i = 0; i < 9; i++) noteSession(r, 23);
  assert.equal(usualMinute(r), LATEST_MIN, 'a night player is reminded in the evening, never at night');
  for (let i = 0; i < 20; i++) noteSession(r, 6);
  assert.equal(usualMinute(r), EARLIEST_MIN);
  noteSession(r, 99); noteSession(r, -1); noteSession(null, 3);
});

test('hostile saved reminders read as off, and an old save has them off', () => {
  for (const raw of [null, 7, [], { on: 'yes', hours: [1, 2] }, { hours: new Array(24).fill(-5), opened: -2 }]) {
    assert.deepEqual(sanitizeReminders(raw), defaultReminders());
  }
  const r = sanitizeReminders({ on: true, hours: new Array(24).fill(1e12), opened: 3.5, granted: 2 });
  assert.equal(r.on, true);
  assert.equal(r.asked, true);
  assert.equal(r.hours[0], 9999);
  assert.equal(r.opened, 0);
  assert.equal(r.granted, 2);
  const old = JSON.parse(JSON.stringify(defaultProgress()));
  delete old.reminders;
  assert.deepEqual(sanitizeProgress(old).reminders, defaultReminders());
  const p = defaultProgress();
  p.reminders.on = true;
  assert.equal(sanitizeProgress(JSON.parse(JSON.stringify(p))).reminders.on, true);
});

test('addDays crosses months and years', () => {
  assert.equal(addDays(20261231, 1), 20270101);
  assert.equal(addDays(20270228, 1), 20270301);
  assert.equal(addDays(20270101, 30), 20270131);
});

// ---- the system, against a fake phone ----
function fakePhone(perm = 'prompt', answer = 'granted') {
  const phone = { perm, asks: 0, pending: new Map(), channels: [], tap: null, calls: [] };
  phone.provider = {
    check: async () => phone.perm,
    ask: async () => { phone.asks++; phone.perm = answer; return answer; },
    cancel: async (ids) => { phone.calls.push('cancel'); for (const id of ids) phone.pending.delete(id); },
    channels: async (list) => { phone.channels = list.map((c) => c.id); },
    replace: async (ids, list) => {
      assert.equal(phone.perm, 'granted', 'never scheduled without the permission');
      phone.calls.push('replace');
      for (const id of ids) phone.pending.delete(id);
      for (const n of list) phone.pending.set(n.id, n);
      return true;
    },
    onTap: (fn) => { phone.tap = fn; },
  };
  return phone;
}
function fakeGame(over = {}) {
  const handlers = {};
  const game = {
    progress: defaultProgress(), testMode: false, saves: 0,
    adDay: () => 20270104,
    loopSave() { game.saves++; },
    events: { on: (k, f) => { handlers[k] = f; }, emit: (k, ...a) => handlers[k] && handlers[k](...a) },
    daily: { picksFor: () => [{ ev: { name: 'Ocean Drive jump' }, twist: { text: 'in a Redtail' } }] },
    special: { nameOn: () => 'Kestrel', percent: 25 },
    gift: { shirtOwned: false },
    menu: { opened: [], isOpen: () => false, open(id) { game.menu.opened.push(id); } },
    ...over,
  };
  return game;
}
const NOON = () => new Date(2027, 0, 4, 12, 0, 0);

test('nothing happens in a browser, and the offer waits for a first gift', async () => {
  assert.equal(nativeReminders(null), null);
  assert.equal(nativeReminders({}), null);
  const game = fakeGame();
  const rem = createReminders(game, { provider: null, now: NOON });
  assert.equal(rem.available, false);
  assert.equal(rem.canOffer, false);
  assert.equal(await rem.enable(), false);
  assert.equal(await rem.sync(), 0);
  rem.update(1 / 60);
  const phone = fakePhone();
  const g2 = fakeGame();
  const r2 = createReminders(g2, { provider: phone.provider, now: NOON });
  await r2.idle();
  assert.equal(r2.canOffer, false, 'no gift taken yet');
  assert.equal(phone.asks, 0, 'Android is never asked at start');
  assert.equal(phone.pending.size, 0);
  takeGift(g2.progress.gift, 20270104);
  assert.equal(r2.canOffer, true);
});

test('turning them on asks Android once, schedules five, and leaving the game replaces the set', async () => {
  const phone = fakePhone();
  const game = fakeGame();
  takeGift(game.progress.gift, 20270104);
  const rem = createReminders(game, { provider: phone.provider, now: NOON });
  assert.equal(await rem.enable(), true);
  assert.equal(phone.asks, 1);
  assert.equal(rem.on, true);
  assert.equal(rem.canOffer, false);
  assert.deepEqual(phone.channels, CHANNELS.map((c) => c.id));
  assert.deepEqual([...phone.pending.keys()], REMINDER_IDS);
  const first = phone.pending.get(REMINDER_IDS[0]);
  assert.equal(first.title, 'Day 2 gift is ready');
  const at = new Date(first.at);
  assert.equal(at.getDate(), 5);
  assert.ok(at.getHours() >= 9 && at.getHours() <= 20);
  assert.ok(game.saves > 0);
  // the next day's session: the set moves on, still five, none today
  game.adDay = () => 20270105;
  await rem.sync();
  assert.equal(phone.pending.size, 5);
  assert.equal(new Date(phone.pending.get(REMINDER_IDS[0]).at).getDate(), 6);
  assert.deepEqual(rem.counts, { offered: 1, granted: 1, scheduled: 2, opened: 0 });
  // a gift taken changes tomorrow's words
  takeGift(game.progress.gift, 20270105);
  game.events.emit('gift');
  await rem.idle();
  assert.ok([...phone.pending.values()].some((n) => n.title.includes('Day 3')));
  // off: nothing stays on the phone
  await rem.disable();
  assert.equal(phone.pending.size, 0);
  assert.equal(rem.on, false);
  assert.equal(await rem.sync(), 0);
});

test('a no from Android is final for the offer, and a permission taken away schedules nothing', async () => {
  const phone = fakePhone('prompt', 'denied');
  const game = fakeGame();
  takeGift(game.progress.gift, 20270104);
  const rem = createReminders(game, { provider: phone.provider, now: NOON });
  assert.equal(await rem.enable(), false);
  assert.equal(rem.on, false);
  assert.equal(rem.canOffer, false, 'not offered again; Settings keeps the switch');
  assert.equal(phone.pending.size, 0);
  // granted once, then switched off in Android's settings
  const p2 = fakePhone();
  const g2 = fakeGame();
  const r2 = createReminders(g2, { provider: p2.provider, now: NOON });
  await r2.enable();
  p2.perm = 'denied';
  p2.pending.clear();
  assert.equal(await r2.sync(), 0);
  assert.equal(r2.on, false);
  assert.equal(p2.pending.size, 0);
});

test('the testing profile never gets reminders', async () => {
  const phone = fakePhone('granted');
  const game = fakeGame({ testMode: true });
  game.progress.reminders.on = true;
  const rem = createReminders(game, { provider: phone.provider, now: NOON });
  await rem.idle();
  assert.equal(rem.available, false);
  assert.equal(await rem.sync(), 0);
  assert.equal(phone.pending.size, 0);
});

test('a tapped reminder opens its screen once the title is gone, and only a known screen', async () => {
  const phone = fakePhone('granted');
  const game = fakeGame();
  let title = true;
  const rem = createReminders(game, { provider: phone.provider, now: NOON, atTitle: () => title });
  phone.tap('gift');
  rem.update(1 / 60);
  assert.deepEqual(game.menu.opened, [], 'never over the title');
  title = false;
  rem.update(1 / 60);
  rem.update(1 / 60);
  assert.deepEqual(game.menu.opened, ['gift']);
  phone.tap('wallet; drop table');
  rem.update(1 / 60);
  assert.deepEqual(game.menu.opened, ['gift'], 'an unknown screen just opens the game');
  assert.equal(rem.counts.opened, 2);
});
