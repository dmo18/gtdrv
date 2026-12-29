// Real-look test pictures: the same spot and hour with the switch off and on.
// usage: node scripts/real-look/shots.mjs [outDir] [--scale 2] [--only name]
// Headless Chromium draws in software, so these show the look, never the speed.
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { buildGame, serve } from '../build.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const out = args[0] && !args[0].startsWith('--') ? args[0] : 'shots/real-look';
const LOOK = process.env.LOOK || 'real'; // or sharp
const scale = Number(flag('--scale', 2)), only = flag('--only', '');
// name, hour, query, speed (m/s, for the motion blur), hud
export const SHOTS = [
  { name: 'day', hour: 14, wet: '' },
  { name: 'day-wet', hour: 16.5, wet: '&wet=0.8' },
  { name: 'dusk', hour: 19.3, wet: '' },
  { name: 'dusk-wet', hour: 19.3, wet: '&wet=1' },
  { name: 'night-wet', hour: 22, wet: '&wet=1' },
  { name: 'day-speed', hour: 14, wet: '', speed: 38 },
];
if (!process.env.NO_BUILD) await buildGame({ minify: false });
const server = await serve(0);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const s of SHOTS) {
  if (only && s.name !== only) continue;
  for (const real of [false, true]) {
    const page = await browser.newPage({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, deviceScaleFactor: scale });
    page.on('pageerror', (e) => console.log('pageerror', String(e)));
    page.on('console', (m) => { if (m.type() === 'error' || /^look|THREE|WebGL|shader/i.test(m.text())) console.log('console', m.text().slice(0, 600)); });
    await page.goto(`http://127.0.0.1:${server.address().port}/?autostart${real ? '&look=' + LOOK + s.wet + (process.env.RLQ || '') : ''}`);
    await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 60000 });
    // Headless starts on Low, where the look is off: picture it on High, held.
    await page.evaluate((on) => {
      const g = window.__rw;
      g.graphics.adaptive = false;
      g.quality = 1.25;
      g.resize();
      if (on) g.realLook?.set?.(true);
    }, real);
    await page.evaluate(([h, wet]) => {
      const g = window.__rw;
      g.daynight?.setHour(h);
      if (wet && g.weather) g.weather.wet = 1;
    }, [s.hour, !!s.wet]);
    await page.waitForTimeout(2500);
    if (s.speed) {
      await page.evaluate((sp) => {
        const g = window.__rw, v = g.player.vehicle;
        v.vx = Math.cos(v.heading) * sp;
        v.vz = Math.sin(v.heading) * sp;
        if ('speed' in v) v.speed = sp;
      }, s.speed);
      await page.waitForTimeout(350);
    }
    await page.evaluate(() => {
      if (window.__rw.realLook?.on) console.log('look ' + window.__rw.realLook.describe());
      window.__rw.loop.stop();
      const c = document.getElementById('rw-real-chip');
      if (c) c.style.display = 'none';
    });
    await page.screenshot({ path: `${out}/${s.name}-${real ? 'real' : 'now'}.png` });
    console.log(s.name, real ? 'real' : 'now');
    await page.close();
  }
}
await browser.close();
server.close();
