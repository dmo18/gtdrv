import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSampleAds, chooseAds, sampleAdsOn, setSampleAds, SAMPLE_SECONDS, SAMPLE_KEY } from '../src/ui/sampleads.js';
import { AD_REWARDED, AD_CANCELED, AD_FAILED, createRewardLedger, watchForReward, defaultAds } from '../src/core/rewarded.js';

function fakeDoc() {
  const mk = (tag) => ({ tag, dataset: {}, style: {}, children: [], parentNode: null, className: '', textContent: '',
    setAttribute() {}, append(...c) { for (const x of c) this.appendChild(x); },
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    removeChild(c) { this.children.splice(this.children.indexOf(c), 1); c.parentNode = null; } });
  const body = mk('body'), head = mk('head');
  const find = (n, role) => { if (n.dataset && n.dataset.role === role) return n; for (const c of n.children || []) { const r = find(c, role); if (r) return r; } return null; };
  return { body, head, createElement: mk, getElementById: (id) => head.children.find((c) => c.id === id) || null, find: (role) => find(body, role) };
}
function fakeTimer() {
  let fn = null;
  return { every(f) { fn = f; return () => { fn = null; }; }, tick(n = 1) { for (let i = 0; i < n && fn; i++) fn(); }, get running() { return !!fn; } };
}
const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

test('the stand-in pays only after the whole countdown; closing early gives nothing', async () => {
  const doc = fakeDoc(), timer = fakeTimer();
  const ads = createSampleAds(doc, () => true, timer);
  assert.equal(ads.available(), true);
  let p = ads.show('fuel-refill');
  assert.ok(doc.find('sample-ad'), 'the panel is up');
  assert.match(doc.find('sample-ad-line').textContent, /Reward in 15 s: a full tank/);
  assert.equal(await ads.show('fuel-refill'), AD_FAILED, 'one at a time');
  timer.tick(SAMPLE_SECONDS - 1);
  doc.find('sample-ad-close').onclick();
  assert.equal(await p, AD_CANCELED);
  assert.equal(doc.find('sample-ad'), null, 'the panel is gone');
  assert.equal(timer.running, false);
  p = ads.show('double-reward');
  doc.find('sample-ad-collect').onclick(); // tapped before it shows: still early
  assert.equal(await p, AD_CANCELED);
  p = ads.show('double-reward');
  timer.tick(SAMPLE_SECONDS + 3);
  assert.match(doc.find('sample-ad-line').textContent, /You earned double points/);
  doc.find('sample-ad-collect').onclick();
  assert.equal(await p, AD_REWARDED);
  assert.deepEqual(ads.shown, ['fuel-refill', 'double-reward', 'double-reward']);
});

test('through the ledger: one grant per finished sample video, none for an early close', async () => {
  const doc = fakeDoc(), timer = fakeTimer();
  const ads = createSampleAds(doc, () => true, timer);
  const ledger = createRewardLedger(), rec = defaultAds();
  let grants = 0;
  let p = watchForReward(ledger, ads, 'fuel-refill', () => grants++, false, { ads: rec, day: 20261230 });
  await Promise.resolve();
  doc.find('sample-ad-close').onclick();
  assert.equal(await p, AD_CANCELED);
  assert.equal(grants, 0);
  assert.equal(rec.used['fuel-refill'], 0);
  p = watchForReward(ledger, ads, 'fuel-refill', () => grants++, false, { ads: rec, day: 20261230 });
  await Promise.resolve();
  timer.tick(SAMPLE_SECONDS);
  doc.find('sample-ad-collect').onclick();
  assert.equal(await p, AD_REWARDED);
  assert.equal(grants, 1);
  assert.equal(rec.used['fuel-refill'], 1);
});

test('never in the store build, and it can be switched off', () => {
  const st = memory();
  assert.equal(sampleAdsOn(st, '', false), true);
  assert.equal(sampleAdsOn(st, '', true), false, 'store build');
  assert.equal(sampleAdsOn(st, '?autostart&sampleads=0', false), false);
  setSampleAds(st, false);
  assert.equal(st.getItem(SAMPLE_KEY), 'off');
  assert.equal(sampleAdsOn(st, '', false), false);
  setSampleAds(st, true);
  assert.equal(sampleAdsOn(st, '', false), true);
  assert.equal(createSampleAds(null).available(), false, 'no document: never');
  assert.equal(createSampleAds(fakeDoc(), () => false).available(), false);
});

test('the real plugin wins over the stand-in; with neither there is no video', async () => {
  const sample = createSampleAds(fakeDoc(), () => true, fakeTimer());
  const native = { present: false, ready: Promise.resolve(false), available: () => true, show: () => Promise.resolve(AD_REWARDED), id: 'admob', tick() { this.ticked = true; } };
  const both = chooseAds(native, sample);
  assert.equal(both.id, 'sample');
  assert.equal(both.present, false);
  assert.equal(both.sample, true);
  native.present = true;
  assert.equal(both.id, 'admob');
  assert.equal(both.present, true);
  assert.equal(both.sample, false);
  assert.equal(await both.show('unlock'), AD_REWARDED);
  both.tick();
  assert.equal(native.ticked, true);
  const none = chooseAds({ present: false, ready: Promise.resolve(false) }, createSampleAds(null));
  assert.equal(none.available(), false);
  assert.equal(await none.show('unlock'), AD_FAILED);
});
