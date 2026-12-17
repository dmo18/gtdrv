// Street-level pictures around the start of South Beach from the chase
// camera, the car turned to four headings (ahead, right, back, left) at
// one or more spots, as one contact sheet. For looking at storefronts and
// the beach edge before and after a change: run once per build with a
// different --tag.
// Usage: node scripts/spot-shots.mjs [--size=844x390] [--out=DIR] [--tag=after] [--no-build]
//   [--q=1] [--hour=16] [--at=dx,dz;dx,dz] (meters from the start spot, along and right of its heading)
import { mkdir } from 'node:fs/promises';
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
const out = opt('out') || join(root, 'dist', 'spot-shots');
const tag = opt('tag') || 'shot';
const Q = +(opt('q') || 1), HOUR = +(opt('hour') || 16);
const AT = (opt('at') || '0,0').split(';').map((p) => p.split(',').map(Number));
await mkdir(out, { recursive: true });

const { buildGame, serve } = await import('./build.mjs');
if (!process.argv.includes('--no-build')) await buildGame({ minify: false });
const server = await serve(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const files = [];
try {
  const page = await browser.newPage({ viewport: { width: CW, height: CH }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/?autostart`);
  await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 90000 });
  await page.waitForTimeout(4000);
  await page.evaluate(() => window.__rw.renderer.domElement.setAttribute('data-main', '1'));
  await page.addStyleTag({ content: '* { visibility: hidden !important; } canvas[data-main] { visibility: visible !important; }' });
  const s0 = await page.evaluate(({ q, hour }) => {
    const g = window.__rw, v = g.player.vehicle;
    g.quality = q;
    g.daynight.setHour(hour);
    return { x: v.x, z: v.z, h: v.heading };
  }, { q: Q, hour: HOUR });
  for (let a = 0; a < AT.length; a++) {
    for (let k = 0; k < 4; k++) {
      const st = await page.evaluate(({ s0, d, k }) => {
        const g = window.__rw, v = g.player.vehicle;
        const fx = Math.cos(s0.h), fz = Math.sin(s0.h);
        v.x = v.px = s0.x + fx * d[0] - fz * d[1];
        v.z = v.pz = s0.z + fz * d[0] + fx * d[1];
        v.heading = v.pheading = s0.h + k * Math.PI / 2;
        v.vx = v.vz = v.speed = 0;
        g.player.x = v.x; g.player.z = v.z;
        g.snapCam();
        return { x: Math.round(v.x), z: Math.round(v.z) };
      }, { s0, d: AT[a], k });
      await page.waitForTimeout(2500);
      const file = join(out, `spot${a}-${k}-${tag}.jpg`);
      await page.screenshot({ path: file, type: 'jpeg', quality: 80 });
      files.push(file);
      console.log(`spot${a}-${k}`, JSON.stringify(st));
    }
  }
} finally {
  await browser.close();
  server.close();
}
console.log(JSON.stringify(files));
