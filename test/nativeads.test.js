// The Android provider of the optional videos (core/nativeads.js) over a fake
// bridge, and the build rules that keep ads off by default and test only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createNativeAds } from '../src/core/nativeads.js';
import { createFuel } from '../src/systems/fuel.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { AD_REWARDED, AD_CANCELED, AD_FAILED, AD_OFF } from '../src/core/rewarded.js';
import { videosOn, videoWait } from '../src/systems/adctx.js';
import { fillAbout } from '../src/ui/title.js';

const flush = () => new Promise((r) => setImmediate(r));

function bridge(over = {}) {
  const calls = [];
  const replies = { status: { mode: 'test', privacyOptions: false }, prepare: { result: 'ready' }, show: { result: 'rewarded' }, cancel: undefined, privacyOptions: { result: 'ok' }, ...over };
  const win = { navigator: { onLine: true }, Capacitor: { isNativePlatform: () => true, nativePromise: async (p, m) => {
    assert.equal(p, 'RewardedAds');
    calls.push(m);
    const r = replies[m];
    if (r instanceof Error) throw r;
    return typeof r === 'function' ? r() : r;
  } } };
  return { win, calls };
}

function game(ads) {
  const g = { events: createEvents(), progress: defaultProgress(), ads, adDay: () => 20261222, player: { wanted: 0, vehicle: null } };
  createFuel(g);
  g.progress.fuel.level = 20;
  return g;
}

test('no video in a browser, in an app without the plugin, or in an unknown mode', async () => {
  for (const win of [{}, bridge({ status: new Error('no plugin') }).win, bridge({ status: { mode: 'other' } }).win]) {
    const ads = createNativeAds(win);
    assert.equal(await ads.ready, false);
    assert.equal(ads.available(), false);
    const g = game(ads);
    assert.equal(g.fuel.videoOffered(), false);
    assert.equal(await g.fuel.refillWithVideo(), AD_OFF);
    assert.equal(g.progress.fuel.level, 20);
  }
});

test('only the status is read until the player taps; a watched video pays once', async () => {
  const { win, calls } = bridge();
  const ads = createNativeAds(win);
  await ads.ready;
  const g = game(ads);
  assert.equal(g.fuel.view().video.offered, true);
  assert.deepEqual(calls, ['status']);
  assert.equal(await g.fuel.refillWithVideo(), AD_REWARDED);
  assert.deepEqual(calls, ['status', 'prepare', 'show']);
  assert.equal(g.progress.fuel.level, 100);
  assert.equal(g.progress.ads.used['fuel-refill'], 1);
});

test('a close, a failure, no consent and a broken bridge give nothing and count nothing', async () => {
  const cases = [[{ show: { result: 'canceled' } }, AD_CANCELED], [{ show: { result: 'failed' } }, AD_FAILED], [{ show: new Error('x') }, AD_FAILED],
    [{ show: undefined }, AD_FAILED], [{ prepare: { result: 'consent' } }, AD_FAILED], [{ prepare: { result: 'failed' } }, AD_FAILED], [{ prepare: new Error('x') }, AD_FAILED]];
  for (const [over, want] of cases) {
    const ads = createNativeAds(bridge(over).win);
    await ads.ready;
    const g = game(ads);
    assert.equal(await g.fuel.refillWithVideo(), want, JSON.stringify(over));
    assert.equal(g.progress.fuel.level, 20);
    assert.equal(g.progress.ads.used['fuel-refill'], 0);
    assert.equal(g.adLedger.pending, null, 'the next tap works');
  }
});

test('back to driving while the video loads: it never opens, and the next tap works', async () => {
  let done;
  const { win, calls } = bridge({ prepare: () => new Promise((r) => { done = r; }) });
  const ads = createNativeAds(win);
  await ads.ready;
  const g = game(ads);
  const p = g.fuel.refillWithVideo();
  await flush();
  assert.equal(ads.loading, true);
  g.fuel.fixedUpdate(1 / 60); // the simulation runs: the menu was closed
  assert.equal(await p, AD_CANCELED);
  done({ result: 'ready' });
  await flush();
  assert.ok(calls.includes('cancel') && !calls.includes('show'));
  const again = g.fuel.refillWithVideo();
  await flush();
  done({ result: 'ready' });
  assert.equal(await again, AD_REWARDED);
});

test('offline and the testing profile offer no video', async () => {
  const { win } = bridge();
  const ads = createNativeAds(win);
  await ads.ready;
  assert.equal(videosOn({ ads }), true);
  assert.equal(videosOn({ ads, testMode: true }), false);
  win.navigator.onLine = false;
  assert.equal(videosOn({ ads }), false);
  assert.equal(videoWait({ left: 0, waitS: 9 }), 'none left today');
  assert.equal(videoWait({ left: 2, waitS: 61 }), 'ready in 2 min');
  assert.equal(videoWait({ left: 2, waitS: 0 }), '');
});

test('About tells the truth in both builds, with the way back to the consent choices where required', async () => {
  const doc = { createElement: (tag) => ({ tag, dataset: {}, children: [], appendChild(c) { this.children.push(c); }, textContent: '' }) };
  const about = (ads) => { const root = doc.createElement('div'); fillAbout(doc, root, { ads, storage: null }); return root.children; };
  const text = (els) => els.map((e) => e.textContent).join('\n');
  const off = createNativeAds({});
  assert.match(text(about(off)), /shows no ads/);
  const { win, calls } = bridge({ status: { mode: 'test', privacyOptions: true } });
  const ads = createNativeAds(win);
  await ads.ready;
  const els = about(ads);
  assert.match(text(els), /optional video/);
  assert.doesNotMatch(text(els), /no ads|no network requests/);
  els.find((e) => e.dataset.role === 'about-ad-privacy').onclick();
  await flush();
  assert.equal(calls.at(-1), 'privacyOptions');
});

test('a live build is offered like a test one, and About does not call it a test', async () => {
  const { win } = bridge({ status: { mode: 'live', privacyOptions: false } });
  const ads = createNativeAds(win);
  await ads.ready;
  assert.equal(ads.id, 'admob');
  assert.equal(ads.available(), true);
  const root = { children: [], appendChild(c) { this.children.push(c); } };
  const doc = { createElement: (tag) => ({ tag, dataset: {}, children: [], appendChild(c) { this.children.push(c); }, textContent: '' }) };
  fillAbout(doc, root, { ads, storage: null });
  const text = root.children.map((e) => e.textContent).join('\n');
  assert.match(text, /This app can show an optional video/);
  assert.doesNotMatch(text, /test version|shows no ads/);
});

test('the Android build: ads off by default, live only with the owner\'s ids, none in the repository', () => {
  const root = new URL('../android/native/app/', import.meta.url);
  const gradle = readFileSync(new URL('build.gradle', root), 'utf8');
  assert.match(gradle, /findProperty\('palmjackedAds'\) \?: 'off'/);
  assert.match(gradle, /in \['off', 'test', 'sample', 'live'\]/);
  // 'sample' (a release bundle for Play test tracks) can never carry the owner's ids: only 'live' reads them,
  // any other build fails on an id that is not Google's sample, and the app is told it is a test.
  assert.equal((gradle.match(/System\.getenv\('PALMJACKED_ADMOB_/g) || []).length, 2);
  assert.match(gradle, /if \(adsMode == 'live'\) \{\s+adsAppId = System\.getenv\('PALMJACKED_ADMOB_APP_ID'\)/);
  assert.match(gradle, /adsMode != 'live' && !\(adsAppId\.startsWith\(SAMPLE\) && adsUnitId\.startsWith\(SAMPLE\)\)\) throw new GradleException/);
  assert.match(gradle, /resValue 'string', 'ads_mode', adsMode == 'live' \? 'live' : 'test'/);
  assert.match(gradle, /if \(adsMode == 'test'\) \{\s+variant\.enable = false/); // the debug test mode still has no release
  assert.match(gradle, /live needs your own PALMJACKED_ADMOB_APP_ID/);
  const ids = gradle.match(/ca-app-pub-\d+/g) || [];
  for (const f of readdirSync(new URL('src/', root), { recursive: true })) {
    if (!/\.(java|xml)$/.test(f)) continue;
    ids.push(...(readFileSync(new URL('src/' + f, root), 'utf8').match(/ca-app-pub-\d+/g) || []));
  }
  assert.ok(ids.length >= 1);
  assert.ok(ids.every((id) => id === 'ca-app-pub-3940256099942544'), ids.join());
});
