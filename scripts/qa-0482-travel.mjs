// Map travel to Downtown (QA report 0.48.2, item 4: once on 0.46.2 the
// arrival showed zero points, an empty street and a different-looking
// convertible before the proper state). A new game on South Beach, a
// score, then Travel to Downtown; after the reload a picture every
// 150 ms of wall clock from the first frame the veil lets through, with
// what the HUD and the car show at each.
// node scripts/qa-0482-travel.mjs [--out dir] [--dist dir] [--no-build] [--tag name]
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildGame, serve } from './build.mjs';
import { MAP_CHOICE_KEY as KEY } from '../src/world/maps.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const shots = path.resolve(opt('--out', path.join(here, '..', 'dist', 'qa-0482')));
const dist = path.resolve(opt('--dist', path.join(here, '..', 'dist', 'qa-0482-build')));
const tag = opt('--tag', 'after');
fs.mkdirSync(shots, { recursive: true });
let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
if (!args.includes('--no-build')) await buildGame({ outDir: dist });
const srv = await serve(0, dist);
const base = `http://127.0.0.1:${srv.address().port}/`;
const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = false;
try {
  const ctx = await br.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { failed = true; console.log('pageerror', e.message); });
  // The map choice as the picker stores it (a map in the URL would pin the page to it, travel included).
  await pg.goto(base);
  await pg.evaluate((k) => localStorage.setItem(k, 'miami-beach'), KEY);
  await pg.goto(base);
  await pg.waitForFunction(() => window.__rw && document.getElementById('play') && !document.getElementById('play').disabled, null, { timeout: 150000 });
  await pg.click('#play');
  await pg.waitForFunction(() => window.__rw.loop.running && window.__rw.player.vehicle, null, { timeout: 150000 });
  await pg.waitForTimeout(4000);
  const before = await pg.evaluate(() => {
    const g = window.__rw;
    g.progress.score = 123456;
    const v = g.player.vehicle;
    return { score: g.progress.score, car: v && v.spec.id, color: v && v.color, region: g.city.region && g.city.region.id };
  });
  console.log(tag, 'before', JSON.stringify(before));
  await pg.screenshot({ path: path.join(shots, `${tag}-travel-0-before.png`) });
  const why = await pg.evaluate(() => window.__rw.session.travelTo('miami-downtown'));
  console.log(tag, 'travel', JSON.stringify(why));
  await pg.waitForEvent('load', { timeout: 60000 });
  // The new page: wait for the game, then pictures as fast as the browser gives them.
  await pg.waitForFunction(() => window.__rw && window.__rw.city, null, { timeout: 240000 });
  const t0 = Date.now();
  const log = [];
  let shotN = 0;
  for (let i = 0; i < 400; i++) {
    const s = await pg.evaluate(() => {
      const g = window.__rw;
      const v = g.player.vehicle;
      const score = document.querySelector('.rw-score');
      const veils = [...document.querySelectorAll('div')].filter((d) => d.style && d.style.position === 'fixed' && d.style.background === 'rgb(0, 0, 0)').map((d) => d.style.opacity);
      const hud = document.getElementById('ui');
      let cars = 0;
      for (const c of g.vehicles || []) if (!c.removed && c !== v && Math.hypot(c.x - g.player.x, c.z - g.player.z) < 80) cars++;
      return {
        run: g.loop.running, region: g.city.region && g.city.region.id, title: !!(g.titleCam && g.titleCam.active),
        ui: hud ? hud.style.visibility || 'shown' : '-', score: score ? score.textContent : '', veil: veils.join('/'),
        car: v ? v.spec.id : '', color: v ? v.color : -1, cars,
        drawn: g.drawn, t: +(g.time || 0).toFixed(2), points: g.hudState ? g.hudState.points : -1,
      };
    });
    s.ms = Date.now() - t0;
    log.push(s);
    // A picture at the first sample with the HUD up and the veil not black, and a few after.
    const open = s.ui === 'shown' && s.veil !== '1';
    if (open && shotN < 4) { shotN++; await pg.screenshot({ path: path.join(shots, `${tag}-travel-${shotN}.png`) }); }
    if (shotN >= 4) break;
    await pg.waitForTimeout(50);
  }
  for (const s of log) console.log(tag, JSON.stringify(s));
} finally {
  await br.close();
  srv.close();
}
if (failed) process.exit(1);
