// Audio latency probe (owner 0.58.24: "delayed audio"). Builds the game,
// opens it at phone size in headless Chromium, waits on the title for the
// sound bank (built there since 0.58.25), taps Start, holds GAS and
// reports, in milliseconds after the Start tap: when the audio context
// exists, when the bank can play, when the engine first sounds, and how
// long the engine takes to rise after the gas registers. Also the
// context's own output latency. Headless frames are slow (software GL),
// so the absolute numbers are far above a phone's; compare runs.
// Usage: node scripts/audio-latency.mjs [--out file.json]
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { buildGame, serve } from './build.mjs';

const outIdx = process.argv.indexOf('--out');
await buildGame();
const server = await serve(0);
const port = server.address().port;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let res;
try {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  await page.goto(`http://localhost:${port}/index.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__rw && window.__rw.audio && document.getElementById('play') && !document.getElementById('play').disabled, null, { timeout: 120000 });
  const t0 = Date.now();
  await page.waitForFunction(() => window.__rw.audio.debug.genWallMs > 0, null, { timeout: 90000, polling: 250 }).catch(() => {});
  const titleBankMs = Date.now() - t0;
  await page.evaluate(() => {
    const a = window.__rw.audio, g = window.__rw, m = {};
    const t = performance.now();
    window.__L = { m };
    const tick = () => {
      const d = a.debug, now = Math.round(performance.now() - t), v = g.player.vehicle;
      if (d.master && m.context === undefined) m.context = now;
      if (d.ready && m.ready === undefined) m.ready = now;
      if (d.rpm > 0 && m.engine === undefined) m.engine = now;
      if (v && v.throttle > 0.5 && m.gas === undefined) m.gas = now;
      if (m.gas !== undefined && m.engineRise === undefined && d.rpm > 0.35) m.engineRise = now - m.gas;
      if (!m.done) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const play = await page.$('#play');
  const pb = await play.boundingBox();
  await page.touchscreen.tap(pb.x + pb.width / 2, pb.y + pb.height / 2);
  await page.waitForTimeout(3000);
  const gas = await page.$('button:has-text("GAS")');
  const gb = gas && await gas.boundingBox();
  const cdp = await page.context().newCDPSession(page);
  if (gb) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: gb.x + gb.width / 2, y: gb.y + gb.height / 2 }] });
  await page.waitForTimeout(5000);
  if (gb) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  res = await page.evaluate((titleBankMs) => {
    const d = window.__rw.audio.debug, c = d.master && d.master.context;
    window.__L.m.done = true;
    const { done, ...afterStart } = window.__L.m; // eslint-disable-line no-unused-vars
    return {
      titleBankMs, afterStart, bankWallMs: Math.round(d.genWallMs), bankCpuMs: Math.round(d.genCpuMs), slices: d.slices,
      baseLatencyMs: c ? Math.round(c.baseLatency * 1000) : null, outputLatencyMs: c && c.outputLatency ? Math.round(c.outputLatency * 1000) : null,
    };
  }, titleBankMs);
} finally {
  await browser.close();
  server.close();
}
console.log(JSON.stringify(res, null, 1));
const fails = [];
if (!(res.afterStart.ready <= res.afterStart.context + 50)) fails.push('the bank was not ready when play started');
if (res.afterStart.engineRise === undefined) fails.push('the engine did not rise with the gas');
for (const f of fails) console.log('FAIL ' + f);
if (outIdx > 0) await writeFile(process.argv[outIdx + 1], JSON.stringify(res, null, 1));
process.exit(fails.length ? 1 : 0);
