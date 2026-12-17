// Night lamp check: a row of cars of different families facing the chase
// camera at 21:30 (not parked, so their lamps count as in use), Low and
// Normal, with calls and triangles. Shows whether headlight glows sit on
// each model's lamps. Run once per build with a different --tag.
// Usage: node scripts/night-lamps.mjs [--size=844x390] [--out=DIR] [--tag=after] [--no-build]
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
const out = opt('out') || join(root, 'dist', 'night-lamps');
const tag = opt('tag') || 'shot';
const ROW = ['baywood-grand', 'sedan', 'suv', 'sports', 'police', 'compact', 'pickup', 'muscle'];
await mkdir(out, { recursive: true });
const { buildGame, serve } = await import('./build.mjs');
if (!process.argv.includes('--no-build')) await buildGame({ minify: false });
const server = await serve(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  for (const q of [0.5, 1]) {
    const page = await browser.newPage({ viewport: { width: CW, height: CH }, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => console.error('page error:', e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/?autostart`);
    await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 90000 });
    await page.waitForTimeout(4000);
    await page.evaluate(() => window.__rw.renderer.domElement.setAttribute('data-main', '1'));
    await page.addStyleTag({ content: '* { visibility: hidden !important; } canvas[data-main] { visibility: visible !important; }' });
    await page.evaluate(({ q, row }) => {
      const g = window.__rw;
      g.quality = q;
      g.daynight.setHour(21.5);
      const me = g.player.vehicle, h = me.heading;
      const fx = Math.cos(h), fz = Math.sin(h), rx = -Math.sin(h), rz = Math.cos(h);
      for (const v of g.vehicles.slice()) if (v !== me && v.kind === 'car' && Math.hypot(v.x - me.x, v.z - me.z) < 120) g.removeVehicle(v);
      window.__mine = [];
      row.forEach((id, i) => {
        const d = 12 + (i >> 1) * 7, side = i & 1 ? 2.6 : -0.4;
        const v = g.debug.spawnCar(id, me.x + fx * d + rx * side, me.z + fz * d + rz * side, h + Math.PI);
        v.parked = false;
        window.__mine.push(v);
      });
    }, { q, row: ROW });
    await page.waitForTimeout(2500);
    await page.evaluate(() => {
      const g = window.__rw;
      for (const v of g.vehicles.slice()) if (v !== g.player.vehicle && v.kind === 'car' && !window.__mine.includes(v)) g.removeVehicle(v);
      for (const v of window.__mine) { v.parked = false; v.vx = v.vz = v.speed = 0; }
    });
    await page.waitForTimeout(800);
    const st = await page.evaluate(() => { const r = window.__rw.renderer.info.render; return { calls: r.calls, tris: r.triangles }; });
    const file = join(out, `${q < 1 ? 'low' : 'normal'}-${CW}x${CH}-${tag}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 82 });
    console.log(q < 1 ? 'low' : 'normal', JSON.stringify(st), '->', file);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
