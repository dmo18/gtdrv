import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import vm from 'node:vm';
import { shouldRegister, watchForUpdate } from '../src/pwa.js';
import { buildGame } from '../scripts/build.mjs';

const pub = new URL('../public/', import.meta.url).pathname;
const manifest = JSON.parse(readFileSync(join(pub, 'manifest.webmanifest'), 'utf8'));
const html = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');

test('manifest has the required fields', () => {
  for (const k of ['name', 'short_name', 'start_url', 'scope', 'display', 'orientation', 'background_color', 'theme_color', 'icons']) {
    assert.ok(manifest[k], `missing ${k}`);
  }
  assert.equal(manifest.name, 'Palmjacked');
  assert.equal(manifest.orientation, 'landscape');
  assert.ok(manifest.categories.includes('games'));
  assert.deepEqual(manifest.display_override.slice(0, 2), ['fullscreen', 'standalone']);
  assert.equal(manifest.display, 'standalone');
  assert.match(manifest.theme_color, /^#[0-9a-f]{6}$/i);
  assert.match(manifest.background_color, /^#[0-9a-f]{6}$/i);
});

test('manifest icons exist and cover 48 to 512, maskable and monochrome', () => {
  const sizes = new Set();
  const purposes = new Set();
  for (const icon of manifest.icons) {
    assert.ok(existsSync(join(pub, icon.src)), `missing file ${icon.src}`);
    purposes.add(icon.purpose);
    if (icon.type === 'image/png') {
      const [w, h] = icon.sizes.split('x').map(Number);
      assert.equal(w, h);
      const png = readFileSync(join(pub, icon.src));
      assert.equal(png.readUInt32BE(16), w, `${icon.src} real width`);
      assert.equal(png.readUInt32BE(20), h, `${icon.src} real height`);
      if (icon.purpose === 'any') sizes.add(w);
    }
  }
  for (const s of [48, 72, 96, 144, 192, 512]) assert.ok(sizes.has(s), `no ${s}px icon`);
  assert.ok(purposes.has('maskable'));
  assert.ok(purposes.has('monochrome'));
});

test('store artwork has the sizes Google Play asks for', () => {
  const root = new URL('../store/', import.meta.url).pathname;
  const dims = (f) => {
    const b = readFileSync(join(root, f));
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  };
  assert.deepEqual(dims('icon-512.png'), [512, 512]);
  assert.deepEqual(dims('feature-graphic-1024x500.png'), [1024, 500]);
  const shots = readdirSync(root).filter((f) => /^screenshot-\d+\.png$/.test(f));
  assert.ok(shots.length >= 8, `need 8 screenshots, have ${shots.length}`);
  for (const f of shots) {
    const [w, h] = dims(f);
    assert.ok(Math.min(w, h) >= 320 && Math.max(w, h) <= 3840 && Math.max(w, h) <= 2 * Math.min(w, h), `${f} ${w}x${h}`);
  }
});

test('index.html links the manifest and icons and keeps a strict CSP', () => {
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest">/);
  assert.match(html, /<meta name="theme-color"/);
  assert.match(html, /rel="apple-touch-icon" href="apple-touch-icon\.png"/);
  assert.ok(existsSync(join(pub, 'apple-touch-icon.png')));
  const csp = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
  for (const d of ["default-src 'self'", "manifest-src 'self'", "worker-src 'self'", "connect-src 'none'", "object-src 'none'"]) {
    assert.ok(csp.includes(d), `CSP lacks ${d}`);
  }
  // ('wasm-unsafe-eval' lets the page compile WebAssembly from its own bytes
  // and nothing else: no eval, no Function from text. JavaScript eval stays
  // forbidden, and only script-src may carry the WebAssembly word.)
  assert.ok(!/(?<!wasm-)unsafe-eval|https?:\/\/|\*/.test(csp), 'CSP must not allow other origins or eval');
  assert.equal((csp.match(/wasm-unsafe-eval/g) || []).length, 1);
  assert.match(csp, /script-src 'self' 'wasm-unsafe-eval' 'sha256-[^;]+;/);
});

test('service worker template is same-origin only and has build slots', () => {
  const sw = readFileSync(join(pub, 'sw.js'), 'utf8');
  assert.ok(sw.includes("'__VERSION__'"));
  assert.ok(sw.includes('const FILES = __FILES__;'));
  assert.ok(sw.includes('url.origin !== self.location.origin'));
  assert.ok(!/https?:\/\//.test(sw.replace(/\/\*[\s\S]*?\*\//, '')), 'no absolute URLs');
});

test('privacy policy page exists and makes no tracking claims it cannot keep', () => {
  const p = readFileSync(join(pub, 'privacy.html'), 'utf8');
  assert.match(p, /<title>Palmjacked privacy policy<\/title>/);
  assert.ok(!/<script|https?:\/\/(?!github)/.test(p), 'policy page has no scripts or external links');
});

test('no em or en dashes in the packaging files', () => {
  for (const f of ['manifest.webmanifest', 'privacy.html', 'terms.html', 'credits.html', 'sw.js']) {
    assert.ok(!/[\u2013\u2014]/.test(readFileSync(join(pub, f), 'utf8')), f);
  }
});

test('service worker registration is guarded', () => {
  const base = { prod: true, nav: { serviceWorker: {}, webdriver: false }, loc: { protocol: 'https:', hostname: 'x.github.io', search: '' }, cap: undefined };
  assert.equal(shouldRegister(base), true);
  assert.equal(shouldRegister({ ...base, prod: false }), false);
  assert.equal(shouldRegister({ ...base, cap: {} }), false, 'not inside the Android wrapper');
  assert.equal(shouldRegister({ ...base, nav: { serviceWorker: {}, webdriver: false, userAgent: 'Mozilla/5.0 (Linux; Android 15; SM-S928B Build/AP3A; wv) Chrome/130' } }), false, 'not in an Android WebView');
  assert.equal(shouldRegister({ ...base, nav: { serviceWorker: {}, webdriver: true } }), false, 'not in automated browsers');
  assert.equal(shouldRegister({ ...base, nav: { webdriver: false } }), false, 'no service worker support');
  assert.equal(shouldRegister({ ...base, loc: { ...base.loc, search: '?autostart' } }), false);
  assert.equal(shouldRegister({ ...base, nav: { serviceWorker: {}, webdriver: true }, loc: { ...base.loc, search: '?pwa' } }), true);
  assert.equal(shouldRegister({ ...base, loc: { protocol: 'http:', hostname: 'example.com', search: '' } }), false);
});

test('the build writes a valid service worker with the file list filled in', async () => {
  const out = mkdtempSync(join(tmpdir(), 'rw-pwa-'));
  try {
    await buildGame({ outDir: out });
    const sw = readFileSync(join(out, 'sw.js'), 'utf8');
    new vm.Script(sw); // throws on a syntax error
    assert.ok(!sw.includes("'__VERSION__'"), 'version filled');
    assert.match(sw, /const VERSION = '[0-9a-f]{12}';/);
    const list = JSON.parse(sw.match(/const FILES = (\[.*\]);/)[1]);
    for (const f of ['./', 'index.html', 'game.js', 'manifest.webmanifest', 'privacy.html', 'icons/icon-192.png']) assert.ok(list.includes(f), f);
    for (const f of list) if (f !== './') assert.ok(existsSync(join(out, f)), `listed file missing: ${f}`);
    for (const icon of manifest.icons) assert.ok(existsSync(join(out, icon.src)), icon.src);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

// A stand-in for navigator.serviceWorker: one registration, events by hand.
function fakeWorkers({ controller = true, waiting = null, updateFails = false } = {}) {
  const listeners = { swc: {}, reg: {} };
  const reg = {
    waiting, installing: null,
    addEventListener: (t, f) => { listeners.reg[t] = f; },
    update: () => (updateFails ? Promise.reject(new Error('offline')) : Promise.resolve()),
  };
  const swc = {
    controller: controller ? {} : null,
    register: () => Promise.resolve(reg),
    addEventListener: (t, f) => { listeners.swc[t] = f; },
  };
  const worker = () => {
    const w = { state: 'installing', posted: [], postMessage: (m) => w.posted.push(m), addEventListener: (t, f) => { w.on = f; } };
    return w;
  };
  return { swc, reg, listeners, worker };
}
const tick = () => new Promise((r) => setImmediate(r));
const timers = () => {
  const list = [];
  return { setTimeout: (f, ms) => list.push({ f, ms }), fire: (ms) => list.filter((t) => t.ms === ms).forEach((t) => t.f()) };
};

test('no newer version: the game is shown at once and nothing reloads', async () => {
  const f = fakeWorkers(), t = timers();
  let reloads = 0;
  const u = watchForUpdate(f.swc, () => reloads++, { setTimeout: t.setTimeout });
  await u.beforeShow();
  assert.equal(u.state, 'none');
  assert.equal(reloads, 0);
});

test('a newer version found while loading is fetched and taken before the game shows', async () => {
  const f = fakeWorkers(), t = timers();
  let reloads = 0, waited = 0, shown = false;
  const u = watchForUpdate(f.swc, () => reloads++, { setTimeout: t.setTimeout });
  await tick();
  const w = f.worker();
  f.reg.installing = w;
  f.listeners.reg.updatefound();
  u.beforeShow(() => waited++).then(() => { shown = true; });
  await tick();
  assert.equal(waited, 1, 'the loading bar says a new version is coming');
  assert.equal(shown, false, 'the game is held back while the files arrive');
  w.state = 'installed';
  w.on();
  await tick();
  assert.deepEqual(w.posted, ['skip-waiting']);
  assert.equal(shown, false);
  f.listeners.swc.controllerchange();
  assert.equal(reloads, 1);
});

test('a version already waiting from the last visit is taken at once', async () => {
  const w = { posted: [], postMessage(m) { this.posted.push(m); } };
  const f = fakeWorkers({ waiting: w }), t = timers();
  let reloads = 0;
  watchForUpdate(f.swc, () => reloads++, { setTimeout: t.setTimeout });
  await tick();
  assert.deepEqual(w.posted, ['skip-waiting']);
  f.listeners.swc.controllerchange();
  assert.equal(reloads, 1);
});

test('a version that turns up after the game is shown never reloads the page', async () => {
  const f = fakeWorkers(), t = timers();
  let reloads = 0;
  const u = watchForUpdate(f.swc, () => reloads++, { setTimeout: t.setTimeout });
  await u.beforeShow();
  const w = f.worker();
  f.reg.installing = w;
  f.listeners.reg.updatefound();
  w.state = 'installed';
  w.on();
  assert.deepEqual(w.posted, [], 'it waits for the next launch');
  assert.equal(reloads, 0);
});

test('offline, a first visit, a slow look and a slow fetch all let the game start', async () => {
  let reloads = 0;
  const a = watchForUpdate(fakeWorkers({ updateFails: true }).swc, () => reloads++, { setTimeout: timers().setTimeout });
  await a.beforeShow();
  const b = watchForUpdate(fakeWorkers({ controller: false }).swc, () => reloads++, { setTimeout: timers().setTimeout });
  await b.beforeShow();
  // The look never answers: shown after findMs.
  const f = fakeWorkers(), t = timers();
  f.reg.update = () => new Promise(() => {});
  const c = watchForUpdate(f.swc, () => reloads++, { setTimeout: t.setTimeout, findMs: 111 });
  let shown = false;
  c.beforeShow().then(() => { shown = true; });
  await tick();
  assert.equal(shown, false);
  t.fire(111);
  await tick();
  assert.equal(shown, true);
  // The fetch never ends: shown after installMs, and a late finish does not reload.
  const g = fakeWorkers(), t2 = timers();
  const d = watchForUpdate(g.swc, () => reloads++, { setTimeout: t2.setTimeout, installMs: 222 });
  await tick();
  const w = g.worker();
  g.reg.installing = w;
  g.listeners.reg.updatefound();
  let shown2 = false;
  d.beforeShow().then(() => { shown2 = true; });
  await tick();
  t2.fire(222);
  await tick();
  assert.equal(shown2, true);
  w.state = 'installed';
  w.on();
  assert.deepEqual(w.posted, []);
  assert.equal(reloads, 0);
});
