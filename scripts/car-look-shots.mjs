// Before and after pictures of the car looks in the real game, with the
// game's own chase camera and LOD choice (the hero Blender models switch
// on for the nearest cars only while the game runs, so a frozen camera
// moved by hand would show the traffic models).
// Usage: node scripts/car-look-shots.mjs [--size=844x390] [--out=DIR] [--tag=after] [shot ...]
// Shots: chase-sports, chase-muscle, chase-suv (driving the car, traffic
// around), swat (the SWAT unit beside you), street (on foot by a row of
// parked cars), night (the chase at 21:00), close-<id> (one car close
// ahead of yours, three quarters).
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const opt = (k) => (process.argv.find((a) => a.startsWith('--' + k + '=')) || '').split('=')[1];
const [CW, CH] = (opt('size') || '844x390').split('x').map(Number);
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const out = opt('out') || join(root, 'dist', 'car-look');
const tag = opt('tag') || 'shot';
const ALL = ['chase-sports', 'chase-suv', 'swat', 'street', 'night', 'close-swat', 'close-suv', 'close-muscle'];
const want = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const shots = want.length ? want : ALL;
await mkdir(out, { recursive: true });

const { buildGame, serve } = await import('./build.mjs');
await buildGame({ minify: false });
const server = await serve(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  for (const name of shots) {
    const page = await browser.newPage({ viewport: { width: CW, height: CH }, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => console.error('page error:', e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/?autostart`);
    await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 90000 });
    await page.waitForTimeout(5000);
    await page.evaluate(() => window.__rw.renderer.domElement.setAttribute('data-main', '1'));
    await page.addStyleTag({ content: '* { visibility: hidden !important; } canvas[data-main] { visibility: visible !important; }' });
    const info = await page.evaluate((name) => {
      const g = window.__rw;
      g.daynight.setHour(name === 'night' ? 21 : 17.2);
      const p0 = g.player.vehicle || g.player;
      const h = p0.heading, fx = Math.cos(h), fz = Math.sin(h), rx = -Math.sin(h), rz = Math.cos(h);
      // 30 m up the road from the start (clear of the palm by the start spot)
      const x0 = p0.x + Math.cos(h) * 30, z0 = p0.z + Math.sin(h) * 30;
      for (const v of g.vehicles.slice()) {
        if (v === g.player.vehicle || v.kind !== 'car') continue;
        if (Math.hypot(v.x - x0, v.z - z0) < 90) g.removeVehicle(v);
      }
      // One paint per model in both builds, so before and after compare the shapes.
      const PAINT = { sports: 0xe8b60f, suv: 0x2b1648, muscle: 0xa31621, compact: 0x2a9a8a };
      const put = (id, d, side, hh = h) => {
        let v;
        const add = g.addVehicle;
        if (PAINT[id]) g.addVehicle = (c) => { c.color = PAINT[id]; return add(c); };
        try {
          v = g.debug.spawnCar(id, x0 + fx * d + rx * side, z0 + fz * d + rz * side, hh);
        } finally {
          g.addVehicle = add;
        }
        v.parked = true;
        (window.__mine = window.__mine || []).push(v);
        return v;
      };
      const drive = (id) => {
        const old = g.player.vehicle;
        const v = put(id, 0, 0);
        if (old) g.removeVehicle(old);
        g.enterVehicle(v);
        return v;
      };
      if (name.startsWith('chase-') || name === 'night') {
        drive(name === 'night' ? 'muscle' : name.slice(6));
        // oncoming in the other lane (their faces to the camera), one ahead in ours
        put(name === 'chase-suv' ? 'sports' : 'suv', 11, 2.5, h + Math.PI + 0.35);
        put('swat', 20, 2.6, h + Math.PI + 0.3);
        put('police', 29, 2.5, h + Math.PI + 0.3);
      } else if (name.startsWith('close-')) {
        // one car close ahead, turned three quarters to the camera
        drive('compact');
        put(name.slice(6), name === 'close-firetruck' ? 12 : 8.5, -0.2, h + Math.PI + 0.75);
      } else if (name === 'swat') {
        drive('sports');
        put('swat', 10, 2.7, h + Math.PI + 0.5);
        put('police', 19, 2.5, h + Math.PI + 0.3);
      } else if (name === 'street') {
        drive('compact');
        g.exitVehicle();
        const pl = g.player;
        pl.x = x0 - rx * 2.5; pl.z = z0 - rz * 2.5;
        pl.heading = h;
        if (g.player.vehicle) g.player.vehicle = null;
        put('sports', 7, 2.4, h + Math.PI + 0.6);
        put('suv', 13.5, 2.6, h + Math.PI + 0.6);
        put('swat', 21, 2.8, h + Math.PI + 0.6);
        put('muscle', 28.5, 2.6, h + Math.PI + 0.6);
      }
      return { x: x0, z: z0, h };
    }, name);
    await page.waitForTimeout(2200);
    // Parked cars the game put down since: out of the picture.
    await page.evaluate(() => {
      const g = window.__rw;
      for (const v of g.vehicles.slice()) {
        if (v === g.player.vehicle || v.kind !== 'car' || (window.__mine || []).includes(v)) continue;
        g.removeVehicle(v);
      }
    });
    await page.waitForTimeout(800);
    const st = await page.evaluate(() => {
      const g = window.__rw;
      let heroes = 0;
      for (const v of g.vehicles) if (v.mesh && v.mesh.userData.heroOn) heroes++;
      const r = g.renderer.info.render;
      return { heroes, calls: r.calls, tris: r.triangles };
    });
    const file = join(out, `${name}-${CW}x${CH}-${tag}.png`);
    await page.screenshot({ path: file });
    console.log(name, JSON.stringify({ ...info, ...st }), '->', file);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
