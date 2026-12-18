// South Beach look pass (graphics batches 1 and 2): the driving camera at
// the opening spot on Low and Normal at noon, golden hour, night and just
// after rain, plus a high view down the street. One build per run; run once
// on the old build and once on the new one with a different --tag, then
// put the pairs side by side (scripts/look-sheet.py).
// Prints draw calls and triangles for each picture.
// Usage: node scripts/look-shots.mjs [--size=844x390] [--out=DIR] [--tag=after] [--no-build] [--only=a,b]
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const opt = (k) => (process.argv.find((a) => a.startsWith('--' + k + '=')) || '').split('=')[1];
const [CW, CH] = (opt('size') || '844x390').split('x').map(Number);
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const out = opt('out') || join(root, 'dist', 'look-shots');
const tag = opt('tag') || 'shot';
// q: game.quality (0.75 Low, 1 Normal). lift: extra camera height (m) for
// the high view. speed: m/s for the speed-feel shots.
const SHOTS = [
  { name: 'low-noon', q: 0.75, hour: 12.5 },
  { name: 'low-golden', q: 0.75, hour: 18.3 },
  { name: 'low-night', q: 0.75, hour: 22 },
  { name: 'normal-noon', q: 1, hour: 12.5 },
  { name: 'normal-golden', q: 1, hour: 18.3 },
  { name: 'normal-night', q: 1, hour: 22 },
  { name: 'normal-rain', q: 1, hour: 15, weather: 'rain' },
  { name: 'low-high-view', q: 0.75, hour: 17.4, lift: 40 },
  { name: 'low-top', q: 0.75, hour: 16.8, lift: 70, down: true },
  { name: 'normal-sunward', q: 1, hour: 18.6, lift: 6, sun: true },
  { name: 'low-sunward', q: 0.75, hour: 7.4, lift: 6, sun: true },
];
const only = opt('only') ? new Set(opt('only').split(',')) : null;
await mkdir(out, { recursive: true });

const { buildGame, serve } = await import('./build.mjs');
if (!process.argv.includes('--no-build')) await buildGame({ minify: false });
const server = await serve(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const report = [];
let failed = 0;
try {
  for (const s of SHOTS) {
    if (only && !only.has(s.name)) continue;
    const page = await browser.newPage({ viewport: { width: CW, height: CH }, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => { failed++; console.error('page error:', e.message); });
    await page.goto(`http://127.0.0.1:${server.address().port}/?autostart`);
    await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 120000 });
    await page.waitForTimeout(3000);
    await page.evaluate(() => window.__rw.renderer.domElement.setAttribute('data-main', '1'));
    await page.addStyleTag({ content: '* { visibility: hidden !important; } canvas[data-main] { visibility: visible !important; }' });
    await page.evaluate(({ q, hour, weather }) => {
      const g = window.__rw;
      // Hold the tier: headless software drawing is slow, and the adaptive
      // resolution would shed detail (down to Low) at random times.
      if (g.graphics) g.graphics.adaptive = false;
      g.quality = q;
      g.daynight.setHour(hour);
      g.daynight.setWeather(weather || 'clear', true);
      if (weather === 'rain' && g.weather) g.weather.wet = 1;
    }, s);
    if (s.weather === 'rain') {
      // A bright spell straight after the shower: wet streets, no streaks.
      await page.waitForTimeout(1500);
      await page.evaluate(() => { const g = window.__rw; g.daynight.setWeather('clear', true); g.weather.wet = 1; });
    }
    // The tier change rebuilds the lighting; set the hour again after it,
    // so the sky and light are redone for the new tier.
    await page.waitForTimeout(1500);
    await page.evaluate((hour) => { const g = window.__rw; g.daynight.setHour(hour - 0.02); g.daynight.setHour(hour); }, s.hour);
    await page.waitForTimeout(2500);
    if (s.lift) {
      await page.evaluate(([lift, sun, down]) => {
        const g = window.__rw;
        g.loop.stop();
        const v = g.player.vehicle, sd = g.daynight.sky && g.daynight.sky.sunDir;
        const h = sun && sd ? Math.atan2(sd.z, sd.x) : v.heading;
        const back = down ? 10 : 30;
        g.camera.position.set(v.x - Math.cos(h) * back, lift, v.z - Math.sin(h) * back);
        const ahead = down ? 45 : 60;
        g.camera.lookAt(v.x + Math.cos(h) * ahead, sun ? lift * 0.7 : 0, v.z + Math.sin(h) * ahead);
        g.camera.updateMatrixWorld();
        const st = g.cityMesh && g.cityMesh.userData.stream;
        for (let i = 0; i < 40; i++) if (st) st.flush(g.camera);
        if (g.renderFrame) g.renderFrame(1 / 60); else g.renderer.render(g.scene, g.camera);
      }, [s.lift, !!s.sun, !!s.down]);
    }
    const st = await page.evaluate(() => {
      const g = window.__rw, r = g.renderer.info.render;
      const t = g.graphics && g.graphics.tierNow ? g.graphics.tierNow() : {};
      return { calls: r.calls, tris: r.triangles, tier: t.name, shed: t.shed };
    });
    const file = join(out, `${s.name}-${tag}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 82 });
    report.push({ shot: s.name, tag, ...st });
    console.log(s.name, JSON.stringify(st));
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
await writeFile(join(out, `report-${tag}.json`), JSON.stringify(report, null, 1));
if (failed) { console.error(failed + ' page errors'); process.exitCode = 1; }
