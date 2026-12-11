// The outside graphics QA on 0.48.4 (0.48.5): the result medal after Exit,
// the steering hint, launch smoke, VIEW in the parking stage, the Display
// row's effective quality. node scripts/qa-0484-shots.mjs [--out dir] [--no-build] [--sizes 844x390,568x320] [--tag after]
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildGame, serve } from './build.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const shots = path.resolve(opt('--out', path.join(here, '..', 'dist', 'qa-0484')));
const dist = path.resolve(opt('--dist', path.join(here, '..', 'dist', 'qa-0484-build')));
const tag = opt('--tag', 'after');
const sizes = (opt('--sizes', '844x390,568x320')).split(',').map((s) => s.split('x').map(Number));
fs.mkdirSync(shots, { recursive: true });
let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
if (!args.includes('--no-build')) await buildGame({ outDir: dist });
const srv = await serve(0, dist);
const base = `http://127.0.0.1:${srv.address().port}/`;
const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = false;
const shot = async (pg, name, w, h) => { await pg.waitForTimeout(150); await pg.screenshot({ path: path.join(shots, `${tag}-${name}-${w}x${h}.png`) }); };
try {
  for (const [w, h] of sizes) {
    const ctx = await br.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => { failed = true; console.log('pageerror', e.message); });
    const cdp = await ctx.newCDPSession(pg);
    const tapAt = async (x, y) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const tap = async (sel) => {
      const r = await pg.evaluate((q) => { const e = [...document.querySelectorAll(q)].find((n) => n.getBoundingClientRect().width > 0); if (!e) return null; const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }, sel);
      if (r) await tapAt(r[0], r[1]);
      return !!r;
    };
    await pg.goto(`${base}?map=south-beach`);
    await pg.waitForFunction(() => window.__rw && document.getElementById('play') && !document.getElementById('play').disabled, null, { timeout: 150000 });
    await pg.waitForTimeout(800);
    await tap('#play');
    await pg.waitForFunction(() => window.__rw.loop.running && window.__rw.introReel && (window.__rw.introReel.active || window.__rw.story.active), null, { timeout: 150000 });
    await pg.evaluate(() => {
      const g = window.__rw;
      g.loop.stop();
      if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
      g.__gas = g.input.addSource({ steer: 0, throttle: 0, brake: 0 });
      g.__tick = (n) => { for (let i = 0; i < n; i++) { if (g.touch && g.touch.update) g.touch.update(1 / 60); g.step(1 / 60); if (g.hud.tick) g.hud.tick(1 / 60); } g.draw(1, 1 / 60); };
      g.__tick(60 * 3);
    });
    // The steering hint (first drive).
    const hint = await pg.evaluate(() => {
      const g = window.__rw;
      g.__tick(20);
      const m = [...document.querySelectorAll('.rw-msg')].find((n) => /steering/i.test(n.textContent) && n.getBoundingClientRect().width > 0);
      return m ? { text: m.textContent, cut: m.scrollWidth > m.clientWidth + 1, w: Math.round(m.getBoundingClientRect().width) } : null;
    });
    console.log(tag, w, 'hint', JSON.stringify(hint));
    await shot(pg, 'hint', w, h);
    // Launch smoke: full throttle from a stop, boost on.
    await pg.evaluate(() => { const g = window.__rw; g.__gas.throttle = 1; g.__tick(40); });
    await shot(pg, 'launch', w, h);
    // A block of Ocean Drive with traffic, benches and palms (0.48.6 art pass).
    await pg.evaluate(() => { const g = window.__rw; g.__gas.throttle = 0.6; g.__tick(150); g.__gas.throttle = 0; g.__gas.brake = 1; g.__tick(60); g.__gas.brake = 0; });
    await shot(pg, 'street', w, h);
    // The parking stage: skip to it, then VIEW three times.
    const v = await pg.evaluate(() => {
      const g = window.__rw;
      for (let k = 0; k < 8 && g.story.active && !/park/i.test((g.story.stage && g.story.stage.text) || ''); k++) { g.story.skip(); g.__tick(2); }
      return { stage: g.story.stage && g.story.stage.text, view: g.chase.getView() };
    });
    const views = [v.view];
    for (let i = 0; i < 3; i++) {
      if (process.env.QA_DEBUG) console.log('pre', JSON.stringify(await pg.evaluate(() => { const b = document.querySelector('[data-action="view"]'); const r = b.getBoundingClientRect(); const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { fan: window.__rw.touch.isFanOpen(), r: [r.x, r.y, r.width, r.height].map(Math.round), hit: t && String(t.className) }; })));
      const ok = await tap('[data-action="view"]');
      await pg.evaluate(() => window.__rw.__tick(6));
      views.push(await pg.evaluate(() => window.__rw.chase.getView()) + (ok ? '' : ' (no button)'));
    }
    console.log(tag, w, 'park view', JSON.stringify({ stage: v.stage, views }));
    await shot(pg, 'park-view', w, h);
    // The result while driving, then Exit, walking, re-entry.
    const r = await pg.evaluate(() => {
      const g = window.__rw;
      g.__gas.throttle = 1; g.__tick(60);
      for (let k = 0; k < 6 && g.story.active; k++) { g.story.skip(); g.__tick(2); }
      g.__tick(20);
      const out = { moving: g.story.resultLook };
      g.__gas.throttle = 0; g.__gas.brake = 1; g.__tick(30);
      g.input.press && g.input.press('enter');
      return out;
    });
    await pg.evaluate(() => { const g = window.__rw; if (g.player.vehicle && g.exitVehicle) g.exitVehicle(); g.__gas.brake = 0; g.__tick(40); });
    const r2 = await pg.evaluate(() => { const g = window.__rw; return { foot: !g.player.vehicle, look: g.story.resultLook }; });
    console.log(tag, w, 'result exit', JSON.stringify({ ...r, ...r2 }));
    await shot(pg, 'result-exit', w, h);
    // Display row.
    await pg.evaluate(() => { const g = window.__rw; g.story.closeResult(); g.menu.open(); });
    await pg.waitForTimeout(300);
    await pg.evaluate(() => { const b = [...document.querySelectorAll('button')].find((n) => /settings/i.test(n.textContent)); if (b) b.click(); });
    await pg.waitForTimeout(300);
    // The QA case: Normal picked, the game stepped down to Low with detail shed.
    await pg.evaluate(() => { const g = window.__rw; g.graphics.tierNow = () => ({ name: 'Low', ratio: 1, max: 2.25, shed: 2 }); });
    await pg.evaluate(() => { const b = [...document.querySelectorAll('button, [role="tab"]')].find((n) => n.textContent.trim() === 'Display'); if (b) b.click(); });
    await pg.waitForTimeout(300);
    const disp = await pg.evaluate(() => [...document.querySelectorAll('.rw-menu-tier')].map((n) => ({ text: n.textContent, cut: n.scrollWidth > n.clientWidth + 1 })));
    console.log(tag, w, 'display', JSON.stringify(disp));
    await shot(pg, 'display', w, h);
    await ctx.close();
  }
} finally {
  await br.close();
  srv.close();
}
if (failed) process.exit(1);
