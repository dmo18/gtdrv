// Fixes from the independent review of the 0.16.0 candidate: one test (or
// more) per finding, each failing on the code as reviewed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEvents } from '../src/core/events.js';
import { loadProgress, defaultProgress, SAVE_KEY } from '../src/core/save.js';
import { neverChosen, preProbeTier, LOW, NORMAL, HIGH } from '../src/core/qualitybench.js';
import { PHOTO_KEY, PHOTO_CAP, PHOTO_BUDGET_CHARS, createGallery, dropOldestStored, photoChars } from '../src/core/photo.js';
import { createEconomy } from '../src/systems/economy.js';

// A storage with one quota for all keys together, as localStorage has.
function quota(limit = Infinity) {
  const m = new Map();
  const used = (skip) => { let n = 0; for (const [k, v] of m) if (k !== skip) n += v.length; return n; };
  return {
    m,
    setLimit(n) { limit = n; },
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem(k, v) { if (used(k) + String(v).length > limit) throw Object.assign(new Error('quota'), { name: 'QuotaExceededError', code: 22 }); m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}
const pic = (n, size = 40) => ({ data: 'data:image/jpeg;base64,' + 'A'.repeat(size) + String(n).padStart(4, 'A'), w: 960, h: 443, label: '' });

// ---- 1. the first-run benchmark is not marked before it measured ----
test('quality: nothing is stored before the probe unless the device alone decides', () => {
  const strong = { memory: 8, cores: 8, width: 915, height: 412, dpr: 3 };
  const weak = { memory: 2, cores: 8, width: 800, height: 360, dpr: 2 };
  const mid = { memory: 4, cores: 8, width: 915, height: 412, dpr: 3 };
  // A first run on a capable phone: no tier, no mark, measured at the next start too.
  assert.equal(preProbeTier(strong, undefined), null);
  assert.equal(preProbeTier(strong, NORMAL), null);
  assert.equal(preProbeTier(mid, undefined), null);
  assert.equal(preProbeTier({}, undefined), null);
  const st = loadProgress(null).settings;
  assert.equal(preProbeTier(strong, st.quality), null);
  assert.equal(st.qualityBenchmarked, undefined);
  assert.equal(neverChosen(st), true, 'an early Play leaves the next start to measure');
  // Decisive device signals: stored at once.
  assert.equal(preProbeTier(weak, undefined), LOW);
  assert.equal(preProbeTier(weak, NORMAL), LOW);
  assert.equal(preProbeTier(mid, HIGH), NORMAL);
  assert.equal(preProbeTier(strong, HIGH), null);
});

// ---- 2. photos never starve the progress save ----
test('photos: the roll stays inside its own budget, oldest out before the write', () => {
  const store = quota();
  const g = createGallery(store, PHOTO_CAP, 300);
  for (let i = 0; i < 10; i++) g.add(pic(i));
  assert.ok(photoChars(g.list()) <= 300 && g.count >= 2 && g.count < 10, 'count ' + g.count);
  assert.equal(g.at(0).data, pic(9).data, 'the newest is kept');
  assert.equal(g.saved, true);
  assert.equal(createGallery(store, PHOTO_CAP, 300).count, g.count);
  assert.ok(PHOTO_BUDGET_CHARS <= 1500000 && PHOTO_CAP <= 12);
  // An older, fatter stored roll is cut on load.
  assert.ok(createGallery(store, PHOTO_CAP, 150).count < g.count);
});

test('photos: a failed progress save drops photos oldest first and then succeeds', () => {
  const store = quota();
  const g = createGallery(store);
  for (let i = 0; i < 6; i++) g.add(pic(i, 2000));
  const toasts = [];
  const game = { events: createEvents(), progress: defaultProgress(), player: { x: 0, z: 0 }, phone: { gallery: g }, hud: { toast: (t) => toasts.push(t) } };
  const eco = createEconomy(game, store);
  assert.equal(eco.save(), true);
  const saveLen = store.getItem(SAVE_KEY).length;
  // The quota now leaves room for the save plus about three photos; the stored save goes missing.
  store.m.delete(SAVE_KEY);
  store.setLimit(saveLen + 3.5 * 2100);
  assert.equal(eco.save(), true, 'the save wins');
  assert.ok(store.getItem(SAVE_KEY));
  assert.ok(g.count >= 1 && g.count < 6, 'photos went: ' + g.count);
  assert.equal(g.at(0).data, pic(5, 2000).data, 'the newest photo stays');
  assert.equal(toasts.length, 0);
});

test('photos: without a gallery the stored roll is trimmed; a save that still fails says so once', () => {
  const store = quota();
  const g = createGallery(store);
  for (let i = 0; i < 3; i++) g.add(pic(i));
  assert.equal(dropOldestStored(store), true);
  assert.equal(createGallery(store).count, 2);
  assert.equal(createGallery(store).at(1).data, pic(1).data);
  assert.equal(dropOldestStored(store), true);
  assert.equal(dropOldestStored(store), true);
  assert.equal(store.getItem(PHOTO_KEY), null);
  assert.equal(dropOldestStored(store), false);
  assert.equal(dropOldestStored(null), false);
  const none = quota(10);
  const toasts = [];
  const game = { events: createEvents(), progress: defaultProgress(), player: { x: 0, z: 0 }, hud: { toast: (t) => toasts.push(t) } };
  const eco = createEconomy(game, none);
  assert.equal(eco.save(), false);
  assert.equal(eco.save(), false);
  assert.equal(toasts.length, 1, 'one line, not one per attempt');
  assert.match(toasts[0], /save/i);
});
