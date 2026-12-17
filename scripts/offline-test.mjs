// Proves the service worker gives full offline play: load the built game
// over http, wait for the worker to take control, go offline, reload, and
// check the game still starts and nothing was fetched from outside.
// usage: node scripts/offline-test.mjs
import { createRequire } from 'node:module';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildGame, serve } from './build.mjs';
import { DEFAULT_REGION } from '../src/world/regions.js';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
// Own output folder: dist/ is shared with other test scripts that rebuild it.
const out = await mkdtemp(join(tmpdir(), 'rw-offline-'));
await buildGame({ outDir: out });
const server = await serve(0, out);
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true });
const page = await context.newPage();
const errors = [];
const outside = [];
page.on('crash', () => console.log('PAGE CRASH'));
page.on('close', () => console.log('PAGE CLOSED'));
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('request', (r) => {
  if (!r.url().startsWith(base) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) outside.push(r.url());
});
let failed = false;
const check = (ok, label) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`);
  if (!ok) failed = true;
};
async function navigate(label, url) {
  const start = Date.now();
  console.log('navigation start:', label);
  try {
    // The game readiness checks below are stricter than a document load.
    await page.goto(url, { waitUntil: 'commit', timeout: 30000 });
  } finally {
    console.log('navigation elapsed:', label, Date.now() - start, 'ms');
  }
}
try {
  await navigate('online install', `${base}?pwa`);
  console.log('step: loaded');
  await page.waitForFunction(() => window.__rw, null, { timeout: 30000 });
  console.log('step: game object ready');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 60000 });
  const ctl = await page.evaluate(async () => {
    const names = await caches.keys();
    const cache = await caches.open(names[0]);
    return { caches: names, files: (await cache.keys()).length };
  });
  check(ctl.caches.length === 1 && ctl.files >= 15, `worker active, cache ${ctl.caches[0]} holds ${ctl.files} files`);
  await context.setOffline(true);
  await navigate('offline drive', `${base}?pwa&autostart`);
  await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const state = await page.evaluate(() => ({ t: window.__rw.time, ctl: !!navigator.serviceWorker.controller }));
  check(state.ctl, 'page is controlled by the service worker');
  check(true, 'offline reload: the game started and is running');
  // South Beach is the only launch map (src/world/regions.js LAUNCH_MAPS):
  // the travel this used to check (to miami-west, 0.57) is refused now, so
  // it waited 60 s for a reload that never comes. Offline instead: the
  // title loads, a travel to another map is refused without a reload, and
  // Play from the title starts the drive.
  // Stop only the outgoing frame loop after validating the offline drive.
  // Keep this tab, the same service worker and the offline context.
  await page.evaluate(() => window.__rw.loop.stop());
  await navigate('offline title', `${base}?pwa`);
  await page.waitForFunction((start) => window.__rw && window.__rw.session && window.__rw.city.mapId === start, DEFAULT_REGION, { timeout: 30000 });
  const refused = await page.evaluate(() => window.__rw.session.travelTo('miami-west'));
  await page.waitForTimeout(500);
  const stay = await page.evaluate(() => window.__rw.city.mapId);
  check(refused === '' && stay === DEFAULT_REGION, `offline, launch lock: travel to another map refused, ${stay} stays (${JSON.stringify(refused)})`);
  await page.waitForFunction(() => document.querySelector('#play:not(:disabled)'), null, { timeout: 60000 });
  const box = await page.locator('#play').boundingBox();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  // A new profile is asked once how it wants to steer: take the suggested style, as a tap would.
  const played = await page.waitForFunction(() => {
    const ask = document.querySelector('.rw-menu-ask [aria-checked="true"], .rw-menu-ask button');
    if (ask) ask.click();
    return window.__rw.player.vehicle && !window.__rw.titleCam.active && !window.__rw.paused;
  }, null, { timeout: 60000, polling: 500 }).then(() => true, () => false);
  const drive = await page.evaluate(() => ({ id: window.__rw.city.mapId, mode: window.__rw.player.mode, title: window.__rw.titleCam.active, ctl: !!navigator.serviceWorker.controller }));
  check(played && drive.id === DEFAULT_REGION && drive.mode === 'car' && drive.ctl, `offline Play from the title: driving in South Beach ${JSON.stringify(drive)}`);
  const probe = await page.evaluate(() => caches.match('privacy.html', { ignoreSearch: true }).then((r) => (r ? r.status : -1)));
  check(probe === 200, `privacy page held in the offline cache (${probe})`);
  const manifest = await page.evaluate(() => caches.match('manifest.webmanifest').then((r) => r.json()).then((j) => j.name));
  check(manifest === 'Palmjacked', 'manifest held in the offline cache');
  check(outside.length === 0, `no outside requests (${outside.length})`);
  check(errors.length === 0, `no page errors (${errors.length})`);
  errors.slice(0, 5).forEach((e) => console.log('   ', e));
} catch (e) {
  console.log('FAIL', e.message);
  failed = true;
} finally {
  await browser.close();
  server.close();
  await rm(out, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
