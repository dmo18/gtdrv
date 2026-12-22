// Garage pictures: an open garage with four stored cars, seen from the
// normal driving camera 12 m out, Low and Normal, day and night, with the
// draw calls and triangles. For before / after comparisons of the garage
// look: run once per build with a different --tag.
// Usage: node scripts/garage-shots.mjs [--size=844x390] [--out=DIR] [--tag=after] [--no-build] [--garage=0] [--cars=a,b,c,d]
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
const GI = +(opt('garage') || 0);
// the four stored cars (specs), e.g. --cars=suv,crossover,sedan,midsize for lab candidates
const CARS = (opt('cars') || 'sports,suv,muscle,compact').split(',').slice(0, 4);
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const out = opt('out') || join(root, 'dist', 'garage-shots');
const tag = opt('tag') || 'shot';
const SHOTS = [
  { name: 'low-day', q: 0.5, hour: 13 },
  { name: 'normal-day', q: 1, hour: 13 },
  { name: 'normal-night', q: 1, hour: 21 },
];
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
    const info = await page.evaluate(({ q, hour, gi, cars }) => {
      const g = window.__rw;
      g.quality = q;
      g.daynight.setHour(hour);
      const G = g.explore.state.garages;
      G.cars.length = 0;
      const PAINT = [0x19c3c0, 0xff5e5b, 0xffd23f, 0x2b1550];
      cars.forEach((spec, i) => G.cars.push({ spec, color: PAINT[i] }));
      const gar = g.garages.list.filter((q) => !q.locked)[gi] || g.garages.list[gi];
      const ux = Math.cos(gar.heading), uz = Math.sin(gar.heading);
      const v = g.player.vehicle;
      v.x = v.px = gar.door.x + ux * 12; v.z = v.pz = gar.door.z + uz * 12;
      v.heading = v.pheading = gar.heading + Math.PI;
      v.vx = v.vz = 0; v.speed = 0;
      g.player.x = v.x; g.player.z = v.z;
      for (const o of g.vehicles.slice()) if (o !== v && o.kind === 'car' && Math.hypot(o.x - v.x, o.z - v.z) < 40) g.removeVehicle(o);
      g.snapCam();
      return { garage: gar.id || gi, x: v.x, z: v.z };
    }, { ...s, gi: GI, cars: CARS });
    // The door rolls up on game time (slow under software GL): wait for it.
    await page.waitForFunction((gi) => {
      const g = window.__rw, gar = g.garages.list.filter((q) => !q.locked)[gi] || g.garages.list[gi];
      return g.garages.doorOpen(g.garages.list.indexOf(gar)) >= 1;
    }, GI, { timeout: 60000 });
    await page.waitForTimeout(1500);
    const st = await page.evaluate(() => {
      const r = window.__rw.renderer.info.render;
      return { calls: r.calls, tris: r.triangles, shown: window.__rw.garages.storedShown() };
    });
    const file = join(out, `${s.name}-${CW}x${CH}-${tag}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 80, timeout: 90000 }); // software GL on CI runners can take over 30 s
    report.push({ shot: s.name, tag, ...info, ...st, file });
    console.log(s.name, JSON.stringify({ ...info, ...st }));
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log(JSON.stringify(report));
