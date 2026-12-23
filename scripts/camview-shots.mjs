// The car camera views (0.52.0): a picture of each view the VIEW button
// goes through, driving on South Beach, with the HUD and the view's toast.
// node scripts/camview-shots.mjs [--out dir] [--no-build] [--sizes 844x390,568x320]
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildGame, serve } from './build.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const shots = path.resolve(opt('--out', path.join(here, '..', 'dist', 'camview')));
const dist = path.resolve(opt('--dist', path.join(here, '..', 'dist', 'camview-build')));
const sizes = (opt('--sizes', '844x390,568x320')).split(',').map((s) => s.split('x').map(Number));
fs.mkdirSync(shots, { recursive: true });
let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
if (!args.includes('--no-build')) await buildGame({ outDir: dist });
const srv = await serve(0, dist);
const base = `http://127.0.0.1:${srv.address().port}/`;
const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = false;
try {
  for (const [w, h] of sizes) {
    const ctx = await br.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => { failed = true; console.log('pageerror', e.message); });
    await pg.goto(`${base}?map=south-beach`);
    await pg.waitForFunction(() => window.__rw && document.getElementById('play') && !document.getElementById('play').disabled, null, { timeout: 150000 });
    await pg.waitForTimeout(800);
    await pg.evaluate(() => document.getElementById('play').click());
    await pg.waitForFunction(() => window.__rw.loop.running && window.__rw.player.vehicle, null, { timeout: 150000 });
    await pg.evaluate(() => {
      const g = window.__rw;
      g.loop.stop();
      if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
      g.__gas = g.input.addSource({ steer: 0, throttle: 0, brake: 0 });
      // The camera moves in the draw: draw every step so each view settles.
      g.__tick = (n) => { for (let i = 0; i < n; i++) { if (g.touch && g.touch.update) g.touch.update(1 / 60); g.step(1 / 60); if (g.hud.tick) g.hud.tick(1 / 60); g.draw(1, 1 / 60); } };
      g.__tick(60 * 3);
      g.chase.setView('Chase');
      g.__gas.throttle = 0.5;
      g.__tick(90);
    });
    const names = await pg.evaluate(() => window.__rw.chase.viewNames());
    for (let i = 0; i < names.length; i++) {
      // Each view by name, as the ring picks it (a tap on VIEW only swaps the last two views since 2026-12-23).
      const r = await pg.evaluate((name) => {
        const g = window.__rw;
        const got = g.chase.pickView(name);
        if (got) g.hud.toast('Camera: ' + got, 1.2);
        g.__tick(72);
        const t = [...document.querySelectorAll('.rw-msg, .rw-toast')].find((n) => /Camera:/.test(n.textContent) && n.getBoundingClientRect().width > 0);
        return { view: g.chase.getView(), toast: t ? t.textContent : null, fps: g.chase.isFirstPerson(), calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles };
      }, names[(i + 1) % names.length]);
      console.log(w, JSON.stringify(r));
      await pg.waitForTimeout(100);
      await pg.screenshot({ path: path.join(shots, `${i + 1}-${r.view.toLowerCase().replace(/ /g, '-')}-${w}x${h}.png`) });
    }
    await ctx.close();
  }
} finally {
  await br.close();
  srv.close();
}
if (failed) process.exit(1);
