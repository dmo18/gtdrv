// Car grounding pictures from the normal driving camera (chase), Low and
// Normal quality, midday and late afternoon, with the draw calls and
// triangles of each frame. For before / after comparisons of contact
// shadows: run once per build with a different --tag.
// Usage: node scripts/shadow-shots.mjs [--size=844x390] [--out=DIR] [--tag=after] [--no-build] [--hour=21]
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
const out = opt('out') || join(root, 'dist', 'shadow-shots');
const tag = opt('tag') || 'shot';
const SHOTS = [
  { name: 'low-noon', q: 0.5, hour: 12.5 },
  { name: 'low-late', q: 0.5, hour: 17.2 },
  { name: 'normal-late', q: 1, hour: 17.2 },
];
// --hour=21 puts every shot at that hour (night lighting checks).
if (opt('hour')) for (const s of SHOTS) { s.hour = +opt('hour'); s.name = s.name.split('-')[0] + '-h' + opt('hour'); }
const uniq = new Set();
for (let i = SHOTS.length - 1; i >= 0; i--) { if (uniq.has(SHOTS[i].name)) SHOTS.splice(i, 1); else uniq.add(SHOTS[i].name); }
await mkdir(out, { recursive: true });

const { buildGame, serve } = await import('./build.mjs');
if (!process.argv.includes('--no-build')) await buildGame({ minify: false });
const server = await serve(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const report = [];
try {
  for (const s of SHOTS) {
    const page = await browser.newPage({ viewport: { width: CW, height: CH }, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => console.error('page error:', e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/?autostart`);
    await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 90000 });
    await page.waitForTimeout(4000);
    await page.evaluate(() => window.__rw.renderer.domElement.setAttribute('data-main', '1'));
    await page.addStyleTag({ content: '* { visibility: hidden !important; } canvas[data-main] { visibility: visible !important; }' });
    await page.evaluate(({ q, hour }) => {
      const g = window.__rw;
      g.quality = q;
      g.daynight.setHour(hour);
      const p0 = g.player.vehicle;
      const h = p0.heading, fx = Math.cos(h), fz = Math.sin(h), rx = -Math.sin(h), rz = Math.cos(h);
      const x0 = p0.x + fx * 30, z0 = p0.z + fz * 30;
      for (const v of g.vehicles.slice()) {
        if (v === g.player.vehicle || v.kind !== 'car') continue;
        if (Math.hypot(v.x - x0, v.z - z0) < 90) g.removeVehicle(v);
      }
      const put = (id, d, side, hh) => {
        const v = g.debug.spawnCar(id, x0 + fx * d + rx * side, z0 + fz * d + rz * side, hh);
        v.parked = true;
        (window.__mine = window.__mine || []).push(v);
        return v;
      };
      const old = g.player.vehicle;
      const me = put(old.spec.id, 0, 0, h);
      g.removeVehicle(old);
      g.enterVehicle(me);
      put('sedan', 9, 2.6, h + Math.PI + 0.4);
      put('suv', 17, -2.4, h + 0.3);
    }, s);
    await page.waitForTimeout(2500);
    await page.evaluate(() => {
      const g = window.__rw;
      for (const v of g.vehicles.slice()) {
        if (v === g.player.vehicle || v.kind !== 'car' || (window.__mine || []).includes(v)) continue;
        g.removeVehicle(v);
      }
    });
    await page.waitForTimeout(800);
    const st = await page.evaluate(() => {
      const r = window.__rw.renderer.info.render;
      return { calls: r.calls, tris: r.triangles, car: window.__rw.player.vehicle.spec.id };
    });
    const file = join(out, `${s.name}-${CW}x${CH}-${tag}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 80 });
    report.push({ shot: s.name, tag, ...st, file });
    console.log(s.name, JSON.stringify(st), '->', file);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log(JSON.stringify(report));
