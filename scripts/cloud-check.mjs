// Browser check of cloud saves (docs/CLOUD_SAVES.md) on the built game: two
// phones (browser contexts) share one pretend Play Games behind the app's own
// bridge. Usage: npm run build && node scripts/cloud-check.mjs [web folder]
// Pictures land in dist/cloud-check/. Exits non-zero on failure.
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { SAVE_KEY, defaultProgress } from '../src/core/save.js';

const web = path.resolve(process.argv[2] || 'dist');
const out = path.resolve('dist/cloud-check');
await mkdir(out, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer(async (q, r) => {
  const f = path.join(web, path.normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/\/$/, '/index.html'));
  try {
    const b = await readFile(f);
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
    r.end(b);
  } catch {
    r.writeHead(404).end();
  }
}).listen(0);
await new Promise((ok) => server.once('listening', ok));
const url = `http://127.0.0.1:${server.address().port}/`;

const cloud = { v: [], n: 0 };
async function phone(browser, name, total) {
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const on = { on: false };
  await ctx.exposeFunction('__pgs', (m, a) => {
    if (m === 'state') return { configured: true, enabled: on.on };
    if (m === 'connect') { on.on = true; return { player: 'one' }; }
    if (m === 'forget') on.on = false;
    if (m === 'load') return { versions: cloud.v };
    if (m === 'erase') cloud.v = [];
    if (m === 'commit') {
      if (cloud.v.some((x) => !a.tags.includes(x.tag))) return { __err: 'CHANGED' };
      cloud.v = [{ text: a.text, tag: 't' + ++cloud.n, device: name }];
    }
    return {};
  });
  const save = defaultProgress();
  save.score.total = total;
  save.settings.quality = 0.75;
  await ctx.addInitScript(({ key, text }) => {
    window.Capacitor = { isNativePlatform: () => true, nativePromise: async (p, m, a) => {
      if (p !== 'PlayGamesSaves') throw { code: 'UNIMPLEMENTED' };
      const r = await window.__pgs(m, a);
      if (r.__err) throw { code: r.__err };
      return r;
    } };
    if (text && !localStorage.getItem('seeded')) { localStorage.setItem('seeded', '1'); localStorage.setItem(key, text); }
  }, { key: SAVE_KEY, text: total ? JSON.stringify(save) : '' });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e)));
  await page.goto(url);
  await ready(page);
  return page;
}
// The checks read menus, not the 3D view: its loop stops as soon as it can (a CPU drawing two games takes minutes).
const still = (page) => page.evaluate(() => window.__rw.loop.stop());
const ready = async (page) => {
  await page.waitForFunction(() => window.__rw && window.__rw.cloud && !document.getElementById('play').disabled, null, { timeout: 120000 });
  await still(page);
};
const play = async (page) => {
  await page.locator('#play').click();
  await page.waitForFunction(() => document.getElementById('boot').style.display === 'none', null, { timeout: 60000 });
  await still(page);
};
const total = (page) => page.evaluate(() => window.__rw.progress.score.total);
const openCloud = async (page) => {
  await page.evaluate(() => { const g = window.__rw; if (!g.menu.isOpen()) g.menu.open('settings'); });
  await page.locator('[data-group=game]').click();
  await page.locator('[data-role=cloud]').click();
};
const shot = (page, n) => page.screenshot({ path: path.join(out, n + '.png') });

const browser = await chromium.launch();
try {
  const [a, b] = await Promise.all([phone(browser, 'Phone A', 45000), phone(browser, 'Phone B', 0)]);
  // Phone A turns it on from the menu.
  await play(a);
  await openCloud(a);
  await shot(a, '1-off');
  await a.locator('[data-role=cloud-on]').click();
  await a.waitForFunction(() => window.__rw.cloud.status === 'synced');
  await shot(a, '2-on');
  assert.equal(cloud.v.length, 1);
  // Phone B is new: the title offers the save.
  await shot(b, '3-title-new-phone');
  const nav = b.waitForEvent('load');
  await b.locator('#cloudbtn').click();
  await nav;
  await ready(b);
  assert.ok(await total(b) >= 45000, 'phone B got the save');
  // Both play apart, B finds two saves.
  await b.evaluate(() => { window.__rw.progress.score.total += 1000; });
  await a.evaluate(() => { window.__rw.progress.score.total += 9000; return window.__rw.cloud.syncNow(); });
  await play(b);
  await openCloud(b);
  await b.waitForFunction(() => window.__rw.cloud.status === 'ask');
  await shot(b, '4-choose');
  await b.locator('[data-role=cloud-pick-0]').click();
  const nav2 = b.waitForEvent('load');
  await b.locator('[data-role=cloud-pick-0-confirm]').click();
  await nav2;
  await ready(b);
  assert.ok(await total(b) >= 54000);
  await play(b);
  await openCloud(b);
  await shot(b, '5-backup');
  assert.equal(await b.locator('[data-role=cloud-backup]').count(), 1);
  assert.deepEqual([...a.errors, ...b.errors], []);
  console.log('cloud check passed, pictures in ' + out);
} finally {
  await browser.close();
  server.close();
}
