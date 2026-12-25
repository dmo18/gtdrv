// Main-thread cost of a frame on a slow phone, approximated: headless
// Chromium at phone size with CPU throttling (default 4x), the game booted
// at a quality tier from the saved setting, the player's car driven straight
// at 20 m/s for 600 steps, one draw a step. Prints step and draw JavaScript
// times (p50, p95) and how many frames went over 16.7 and 33 ms.
// The GPU is the software renderer, so only the JavaScript side counts:
// at 60 a second a phone has 16.7 ms for all of it.
//   node scripts/phone-proxy.mjs [quality 0.75|1|1.25] [throttle 4]
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { buildGame, serve } from './build.mjs';
import { LAUNCH_ARGS } from './perf-scenarios.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const quality = Number(process.argv[2] || 0.75), rate = Number(process.argv[3] || 4);
const dir = await mkdtemp(join(tmpdir(), 'rw-proxy-'));
await buildGame({ minify: true, outDir: dir });
const server = await serve(0, dir);
const browser = await chromium.launch({ args: LAUNCH_ARGS });
try {
  const ctx = await browser.newContext({ viewport: { width: 915, height: 412 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  await ctx.addInitScript((q) => localStorage.setItem('rustwater.save.v1', JSON.stringify({ settings: { quality: q, qualityBenchmarked: true, qualityChosen: true } })), quality);
  const page = await ctx.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/?autostart`);
  await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 120000 });
  await page.waitForTimeout(3000);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  const r = await page.evaluate(() => {
    const g = window.__rw;
    g.loop.stop();
    const car = g.player.vehicle;
    const ss = g.cityMesh.userData.stream && g.cityMesh.userData.stream.stats;
    const built0 = ss ? ss.built : 0;
    const st = new Float64Array(600), dr = new Float64Array(600);
    for (let i = 0; i < 600; i++) {
      if (car) { car.vx = Math.cos(car.heading) * 20; car.vz = Math.sin(car.heading) * 20; car.speed = 20; }
      const t0 = performance.now();
      g.frameStartMs = t0; // as the loop sets it (game.js loopStep)
      g.step(1 / 60);
      const t1 = performance.now();
      g.draw(1, 1 / 60);
      st[i] = t1 - t0;
      dr[i] = performance.now() - t1;
    }
    const q = (a, p) => Math.round([...a].sort((x, y) => x - y)[Math.floor(a.length * p)] * 10) / 10;
    const tot = st.map((x, i) => x + dr[i]);
    return { tiles: ss ? ss.built - built0 : -1, pending: ss && 'queued' in ss ? ss.queued : -1, quality: g.quality, calls: g.renderer.info.render.calls, step: [q(st, 0.5), q(st, 0.95)], draw: [q(dr, 0.5), q(dr, 0.95)], total: [q(tot, 0.5), q(tot, 0.95)], over16: tot.filter((x) => x > 16.7).length, over33: tot.filter((x) => x > 33.3).length };
  });
  console.log(`quality ${r.quality} at ${rate}x, ${r.calls} draw calls: step p50/p95 ${r.step.join('/')} ms, draw ${r.draw.join('/')} ms, frame ${r.total.join('/')} ms; over 16.7 ms ${r.over16} of 600, over 33 ms ${r.over33}; street tiles built ${r.tiles}`);
} finally {
  await browser.close();
  server.close();
}
