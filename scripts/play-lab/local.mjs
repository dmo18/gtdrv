// The Play Lab's suites in desktop headless Chromium at a phone size: the
// quick way to develop a check before it runs on the Android emulators,
// and a cheap first gate in CI. Restart is a page reload (storage kept),
// background freezes the page, rotation swaps the viewport. Android Back
// and native touch have no desktop form: those checks are reported skipped.
//
//   npm run build && node scripts/play-lab/local.mjs [--suites drive,garage] [--size 844x390] [--cpu 4] [--quality 0.75] [--out play-lab-local]
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { serve } from '../build.mjs';
import { selectSuites, runSuites } from './suites.mjs';

const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : def; };
const suites = selectSuites(arg('suites', 'drive,world,garage,lifecycle'));
const [W, H] = arg('size', '844x390').split('x').map(Number);
const out = arg('out', 'play-lab-local');
await mkdir(out, { recursive: true });

const server = await serve(0, arg('dist', 'dist'));
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true });
// --quality 0.75: boot at that saved graphics setting (0.75: Low), as a slow phone's first-run probe stores it.
const quality = arg('quality', '');
if (quality) await context.addInitScript((q) => { if (!localStorage.getItem('rustwater.save.v1')) localStorage.setItem('rustwater.save.v1', JSON.stringify({ settings: { quality: q, qualityBenchmarked: true, qualityChosen: true } })); }, Number(quality));
const report = { runner: 'desktop-chromium', size: `${W}x${H}`, suites, checks: {}, failures: [], results: [], pageErrors: [] };
const check = (ok, name) => {
  report.checks[name] = Boolean(ok);
  if (!ok && !report.failures.includes(name)) report.failures.push(name);
};

const hook = (p) => p.on('pageerror', (e) => report.pageErrors.push(String(e.message).slice(0, 300)));
let page = await context.newPage();
hook(page);
// --cpu N: slow the page's CPU N times (CDP), to stand in for a slow phone.
const cpu = Number(arg('cpu', '1'));
if (cpu > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: cpu });

// `resume`: tap Continue when the title offers it (a returning player's way back to the saved place).
async function play(p, resume = false) {
  const t0 = Date.now();
  await p.waitForFunction(() => window.__rw && document.querySelector('#play:not(:disabled)'), null, { timeout: 240000, polling: 500 });
  const titleMs = Date.now() - t0;
  // Continue appears a moment after Play enables.
  const btn = resume && await p.locator('#continue').waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false) ? '#continue' : '#play';
  const box = await p.locator(btn).boundingBox();
  await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  // A new profile is asked once how it wants to steer: take the suggested style, as a tap would.
  const ready = await p.waitForFunction(() => {
    const ask = document.querySelector('.rw-menu-ask [aria-checked="true"], .rw-menu-ask button');
    if (ask) ask.click();
    return window.__rw.player.vehicle && !window.__rw.titleCam.active && !window.__rw.paused;
  }, null, { timeout: 60000, polling: 500 }).catch(() => null);
  if (!ready) {
    await p.screenshot({ path: out + '/play-timeout.png' }).catch(() => {});
    const why = await p.evaluate(() => ({ text: document.body.innerText.slice(0, 300), mode: window.__rw && window.__rw.player.mode,
      title: window.__rw && window.__rw.titleCam.active, paused: window.__rw && window.__rw.paused })).catch((e) => e.message);
    throw new Error('Play did not start: ' + JSON.stringify(why));
  }
  return { titleMs, playMs: Date.now() - t0 };
}

const host = {
  page,
  async coldStart() {
    const t0 = Date.now();
    await page.goto(url);
    const r = await play(page);
    const x0 = await page.evaluate(() => [window.__rw.player.x, window.__rw.player.z]);
    // Software GL draws slowly, and the fixed-step simulation follows the frames: hold up to three times.
    let holds = 0, s;
    do {
      holds++;
      await page.keyboard.down('ArrowUp');
      await page.waitForTimeout(6000);
      await page.keyboard.up('ArrowUp');
      s = await page.evaluate(() => ({ x: window.__rw.player.x, z: window.__rw.player.z }));
    } while (Math.hypot(s.x - x0[0], s.z - x0[1]) <= 3 && holds < 3);
    s = await page.evaluate(() => ({ x: window.__rw.player.x, z: window.__rw.player.z, presses: window.__rw.startInput.presses, firstPressMs: window.__rw.startInput.firstPressMs }));
    const moved = Math.hypot(s.x - x0[0], s.z - x0[1]);
    return { native: false, holds, ...r, firstDriveMs: Date.now() - t0, moved: Math.round(moved * 10) / 10, drove: moved > 3, presses: s.presses, firstPressMs: s.firstPressMs };
  },
  async restart(opt = {}) {
    await page.evaluate(() => dispatchEvent(new Event('pagehide')));
    await page.reload();
    await play(page, !!opt.resume);
    return page;
  },
  // No Android here: the page reloads, and a stand-in app shell answers once, as MainActivity
  // does for a screen Android made again (src/core/resumenote.js). It removes itself on that
  // answer, so nothing else on the page meets an app bridge.
  async remake() {
    if (!this.remakeShell) {
      this.remakeShell = true;
      await page.addInitScript(() => {
        try {
          if (sessionStorage.getItem('lab.remade') !== '1') return;
          sessionStorage.removeItem('lab.remade');
          window.Capacitor = {
            isNativePlatform: () => true,
            nativePromise: (plugin, method) => {
              if (plugin !== 'AppLife' || method !== 'launch') return Promise.reject(new Error('lab shell: no such plugin'));
              delete window.Capacitor;
              return Promise.resolve({ remade: true });
            },
          };
        } catch { /* no storage: an ordinary start */ }
      });
    }
    await page.evaluate(() => { dispatchEvent(new Event('pagehide')); sessionStorage.setItem('lab.remade', '1'); });
    await page.reload();
    await page.waitForFunction(() => window.__rw && document.querySelector('#play:not(:disabled)'), null, { timeout: 120000, polling: 500 });
    return { page, killed: true, native: false };
  },
  async background(ms) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Page.setWebLifecycleState', { state: 'frozen' });
    await page.waitForTimeout(ms);
    await cdp.send('Page.setWebLifecycleState', { state: 'active' });
    return { page, samePid: true };
  },
  async rotate(o) {
    await page.evaluate(() => document.fullscreenElement && document.exitFullscreen()).catch(() => {});
    await page.setViewportSize(o === 'portrait' ? { width: H, height: W } : { width: W, height: H });
    return { native: false };
  },
  // Desktop offline: every request that leaves the local server is refused.
  async offline() {
    const external = [];
    await context.route((u) => !u.href.startsWith(url), (route) => { external.push(route.request().url()); return route.abort(); });
    await page.reload();
    await play(page);
    const ok = await page.evaluate(() => !!window.__rw.player.vehicle);
    await context.unrouteAll();
    return ok && external.length === 0;
  },
};

try {
  await page.goto(url);
  const started = await play(page);
  const ctx = { page, host, state: {}, results: report.results, titleMs: (started && started.titleMs) || 0 };
  await runSuites(ctx, suites, check);
} catch (error) {
  check(false, 'runner: ' + error.message);
} finally {
  await writeFile(out + '/report.json', JSON.stringify(report, null, 2) + '\n');
  await browser.close();
  server.close();
}
const pass = report.results.filter((r) => r.result === 'pass').length;
console.log(`PLAY_LAB_LOCAL ${pass} pass, ${report.failures.length} fail, ${report.results.filter((r) => r.result === 'skipped').length} skipped; page errors ${report.pageErrors.length}`);
if (report.failures.length || report.pageErrors.length) process.exitCode = 1;
