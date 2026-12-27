// The stored save is never destroyed: missing, valid, corrupt, newer and
// inaccessible saves are told apart, a newer or unreadable one is never
// written over without a copy, and only a full storage costs a photo
// (Director brief, first assignment, "Protect player data first").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadProgress, saveProgress, saveFailure, inspectSave, defaultProgress, isQuotaError, migrateMapChoice, SAVE_KEY, SAVE_GOOD_KEY, SAVE_BAD_KEY, SAVE_VERSION } from '../src/core/save.js';
import { createGallery, PHOTO_KEY } from '../src/core/photo.js';
import { createEconomy } from '../src/systems/economy.js';
import { createEvents } from '../src/core/events.js';
import { profileStorage as testStorage } from '../src/core/testmode.js';

const quota = () => Object.assign(new Error('full'), { name: 'QuotaExceededError', code: 22 });
// A storage with an optional size limit (all values together) and an optional
// rule that makes a write fail with any error.
function memory(entries = {}, { limit = Infinity, fail = null } = {}) {
  const m = new Map(Object.entries(entries));
  const used = (skip) => { let n = 0; for (const [k, v] of m) if (k !== skip) n += v.length; return n; };
  return {
    m, writes: 0,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem(k, v) {
      const e = fail && fail(k, String(v));
      if (e) throw e;
      if (used(k) + String(v).length > limit) throw quota();
      this.writes++;
      m.set(k, String(v));
    },
    removeItem: (k) => { m.delete(k); },
  };
}
function played(total = 4200) {
  const p = defaultProgress();
  p.score.total = total;
  p.medals = { race1: 'gold' };
  return p;
}
const goodText = (total) => { const s = memory(); saveProgress(s, played(total)); return s.getItem(SAVE_KEY); };
const NEWER = JSON.stringify({ version: SAVE_VERSION + 1, score: { total: 900 }, wallet: { points: 5 }, tomorrow: { garage: ['a', 'b'] } });
const pic = (i) => ({ data: 'data:image/jpeg;base64,' + String(i).padStart(4, '0') + 'A'.repeat(400), w: 640, h: 360, t: i });

test('the five states are told apart', () => {
  assert.equal(inspectSave(null).state, 'inaccessible');
  assert.equal(inspectSave({ getItem() { throw new Error('denied'); } }).state, 'inaccessible');
  assert.equal(inspectSave(memory()).state, 'missing');
  assert.equal(inspectSave(memory({ [SAVE_KEY]: goodText(1) })).state, 'valid');
  assert.equal(inspectSave(memory({ [SAVE_KEY]: JSON.stringify({ version: 1, money: 50 }) })).state, 'valid', 'an old version is valid: it migrates');
  assert.equal(inspectSave(memory({ [SAVE_KEY]: NEWER })).state, 'newer');
  const t = goodText(1);
  for (const bad of ['', '{not json', t.slice(0, t.length >> 1), 'null', '[1]', '42', '{"version":4,"pad":"' + 'x'.repeat(100001) + '"}']) {
    assert.equal(inspectSave(memory({ [SAVE_KEY]: bad })).state, 'corrupt', bad.slice(0, 20));
  }
});

test('a newer save is read for what this build knows and is never written over', () => {
  const s = memory({ [SAVE_KEY]: NEWER });
  const p = loadProgress(s);
  assert.equal(p.score.total, 900);
  for (let i = 0; i < 3; i++) {
    assert.equal(saveProgress(s, p), false);
    assert.equal(saveFailure(s), 'newer');
  }
  assert.equal(s.getItem(SAVE_KEY), NEWER, 'the bytes are untouched');
  assert.equal(s.writes, 0, 'nothing at all was written');
  // the migrations at the start go through the same door
  migrateMapChoice(s);
  assert.equal(s.getItem(SAVE_KEY), NEWER);
});

test('corrupt text is copied aside before the first write replaces it', () => {
  const t = goodText(7000);
  const cut = t.slice(0, t.length - 9); // a write cut short
  const s = memory({ [SAVE_KEY]: cut });
  const p = loadProgress(s);
  assert.deepEqual(p, defaultProgress(), 'no good copy: a fresh start');
  assert.equal(s.getItem(SAVE_KEY), cut, 'loading writes nothing');
  assert.equal(saveProgress(s, p), true);
  assert.equal(s.getItem(SAVE_BAD_KEY), cut, 'the original bytes are kept');
  assert.equal(inspectSave(s).state, 'valid');
  // one bounded copy: the next saves leave it alone
  saveProgress(s, played(1));
  assert.equal(s.getItem(SAVE_BAD_KEY), cut);
  // far too large to keep: replaced without a copy, and never a throw
  const junk = memory({ [SAVE_KEY]: 'x'.repeat(1000001) });
  assert.equal(saveProgress(junk, defaultProgress()), true);
  assert.equal(junk.getItem(SAVE_BAD_KEY), null);
});

test('the save a run started from is the last known good copy, and a corrupt save falls back to it', () => {
  const first = goodText(5000);
  const s = memory({ [SAVE_KEY]: first });
  const p = loadProgress(s);
  assert.equal(s.getItem(SAVE_GOOD_KEY), null, 'loading writes nothing');
  p.score.total = 6000;
  assert.equal(saveProgress(s, p), true);
  assert.equal(s.getItem(SAVE_GOOD_KEY), first);
  p.score.total = 6500;
  saveProgress(s, p);
  assert.equal(s.getItem(SAVE_GOOD_KEY), first, 'one copy per run, not one per save');
  assert.equal(s.writes, 3);
  // the save is damaged (another run, so another storage object over the same data)
  const later = memory({ [SAVE_KEY]: '{"version":4,"score":{"tot', [SAVE_GOOD_KEY]: first });
  const back = loadProgress(later);
  assert.equal(back.score.total, 5000, 'the last good save, not a blank one');
  assert.equal(saveProgress(later, back), true);
  assert.equal(later.getItem(SAVE_BAD_KEY), '{"version":4,"score":{"tot');
  assert.equal(loadProgress(later).score.total, 5000);
  // a damaged copy is not trusted either
  assert.deepEqual(loadProgress(memory({ [SAVE_KEY]: '{', [SAVE_GOOD_KEY]: '{' })), defaultProgress());
  assert.deepEqual(loadProgress(memory({ [SAVE_KEY]: '{', [SAVE_GOOD_KEY]: NEWER })), defaultProgress());
});

test('storage full: the good copy is given up first, and the reason is kept', () => {
  const first = goodText(5000);
  const s = memory({ [SAVE_KEY]: first }, { limit: first.length + 40 });
  const p = loadProgress(s);
  p.score.total = 5001;
  assert.equal(saveProgress(s, p), true, 'no room for the copy is not a failed save');
  assert.equal(loadProgress(s).score.total, 5001);
  // a copy already there is removed to make room
  const t2 = memory({ [SAVE_KEY]: first, [SAVE_GOOD_KEY]: first }, { limit: first.length * 2 });
  const big = played(5002);
  for (let i = 0; i < 30; i++) big.medals['medal_' + i] = 'gold';
  assert.equal(saveProgress(t2, big), true);
  assert.equal(t2.getItem(SAVE_GOOD_KEY), null);
  assert.equal(loadProgress(t2).score.total, 5002);
  // truly full
  const full = memory({ other: 'y'.repeat(100) }, { limit: 120 });
  assert.equal(saveProgress(full, played()), false);
  assert.equal(saveFailure(full), 'quota');
  // any other failure is not called a full storage
  const odd = memory({}, { fail: () => new Error('denied') });
  assert.equal(saveProgress(odd, played()), false);
  assert.equal(saveFailure(odd), 'error');
  assert.equal(saveFailure(null), 'none');
  assert.equal(isQuotaError(quota()), true);
  assert.equal(isQuotaError(new Error('quota')), false);
  assert.equal(isQuotaError(null), false);
});

test('a write that fails halfway leaves the old save whole', () => {
  const first = goodText(5000);
  let on = false;
  const s = memory({ [SAVE_KEY]: first }, { fail: (k) => (on && k === SAVE_KEY ? new Error('interrupted') : null) });
  const p = loadProgress(s);
  on = true;
  p.score.total = 9999;
  assert.equal(saveProgress(s, p), false);
  assert.equal(s.getItem(SAVE_KEY), first);
  on = false;
  assert.equal(saveProgress(s, p), true);
  assert.equal(loadProgress(s).score.total, 9999);
});

test('the testing profile has its own save and its own copies', () => {
  const real = goodText(5000);
  const s = memory({ [SAVE_KEY]: real });
  const t = testStorage(s);
  saveProgress(t, played(1));
  saveProgress(t, played(2));
  assert.equal(s.getItem(SAVE_KEY), real, 'the real save is untouched');
  assert.equal(s.getItem(SAVE_GOOD_KEY), null);
});

// ---- photos ----

test('gallery: an error that is not a full storage loses no photo', () => {
  let broken = false;
  const s = memory({}, { fail: () => (broken ? new Error('SecurityError') : null) });
  const g = createGallery(s);
  for (let i = 0; i < 3; i++) g.add(pic(i));
  const before = s.getItem(PHOTO_KEY);
  broken = true;
  g.add(pic(3));
  assert.equal(g.count, 4, 'all four are still in the roll');
  assert.equal(g.saved, false);
  assert.equal(g.saveError, 'error');
  assert.equal(s.getItem(PHOTO_KEY), before, 'the three stored ones are untouched');
  broken = false;
  g.add(pic(4)); // the next change saves all of them
  assert.equal(g.saved, true);
  assert.equal(g.saveError, '');
  assert.equal(createGallery(s).count, 5);
});

function economyWith(storage) {
  const toasts = [];
  const game = { events: createEvents(), progress: defaultProgress(), player: { x: 0, z: 0, mode: 'foot' }, hud: { toast: (t) => toasts.push(t) } };
  const eco = createEconomy(game, storage);
  return { game, eco, toasts };
}

test('economy: a failed save that is not a full storage removes no photo, stays dirty and retries on the timer', () => {
  let broken = false;
  const s = memory({}, { fail: (k) => (broken && k === SAVE_KEY ? new Error('denied') : null) });
  const g = createGallery(s);
  for (let i = 0; i < 3; i++) g.add(pic(i));
  const { game, eco, toasts } = economyWith(s);
  broken = true;
  assert.equal(eco.save(), false);
  assert.equal(eco.save(), false);
  assert.equal(eco.saveFailure, 'error');
  assert.equal(createGallery(s).count, 3, 'all three photos are still stored');
  assert.deepEqual(toasts, ['Could not save progress. Trying again shortly'], 'one accurate warning');
  // the retry is on the save timer (20 s), not every frame
  let tries = 0;
  const set = s.setItem;
  s.setItem = function (k, v) { if (k === SAVE_KEY) tries++; return set.call(this, k, v); };
  for (let i = 0; i < 60 * 45; i++) eco.fixedUpdate(1 / 60);
  assert.equal(tries, 2, '45 seconds: two tries');
  broken = false;
  for (let i = 0; i < 60 * 21; i++) eco.fixedUpdate(1 / 60);
  assert.equal(eco.saveFailure, '');
  assert.equal(inspectSave(s).state, 'valid');
  assert.ok(game);
});

test('economy: a full storage still gives up photos, oldest first, and only as many as needed', () => {
  const s = memory();
  const g = createGallery(s);
  for (let i = 0; i < 3; i++) g.add(pic(i));
  let size = 0;
  for (const v of s.m.values()) size += v.length;
  const { eco } = economyWith(s);
  const text = s.getItem(SAVE_KEY) || JSON.stringify(defaultProgress());
  // room for the save and two photos, not three
  const tight = memory(Object.fromEntries(s.m), { limit: size + text.length - 200 });
  tight.m.delete(SAVE_KEY);
  tight.m.delete(SAVE_GOOD_KEY);
  const e2 = economyWith(tight);
  assert.equal(e2.eco.save(), true);
  const left = createGallery(tight);
  assert.equal(left.count, 2);
  assert.equal(left.at(0).data, pic(2).data, 'the newest is kept');
  assert.equal(left.at(1).data, pic(1).data);
  assert.ok(eco);
});

test('economy: a newer save says so and keeps every byte and every photo', () => {
  const s = memory({ [SAVE_KEY]: NEWER });
  const g = createGallery(s);
  g.add(pic(1));
  const { eco, toasts } = economyWith(s);
  assert.equal(eco.save(), false);
  assert.equal(eco.saveFailure, 'newer');
  assert.equal(s.getItem(SAVE_KEY), NEWER);
  assert.equal(createGallery(s).count, 1);
  assert.deepEqual(toasts, ['This save is from a newer version of the game. Update to keep saving']);
});
