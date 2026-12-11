// The external QA report on 0.48.2 (0.48.4): the A1 Check-In result while
// the car moves (PJ-0482-01), the "Hold GAS. Floor it!" line beside FIRE
// at 568x320 (PJ-REG-02), at three phone sizes.
// node scripts/qa-0482-shots.mjs [--out dir] [--dist dir] [--no-build] [--tag name]
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildGame, serve } from './build.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const shots = path.resolve(opt('--out', path.join(here, '..', 'dist', 'qa-0482')));
const dist = path.resolve(opt('--dist', path.join(here, '..', 'dist', 'qa-0482-build')));
const tag = opt('--tag', 'after');
const sizes = (opt('--sizes', '844x390,667x375,568x320')).split(',').map((s) => s.split('x').map(Number));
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
    // A fresh session, the way a new player starts: the title, Play, the cold open.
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
      g.__tick(60 * 8);
    });
    await tap('.rw-menu-ask button[aria-checked="true"], .rw-menu-ask button');
    // 1. The floor stage: its line in the prompt strip, GAS held.
    const a = await pg.evaluate(() => {
      const g = window.__rw;
      g.__tick(30);
      g.__gas.throttle = 1;
      g.__tick(20);
      const box = (q) => { const e = [...document.querySelectorAll(q)].find((n) => n.getBoundingClientRect().width > 0); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); };
      const pr = box('.rw-prompt'), btns = [...document.querySelectorAll('.rw-touch .rw-btn')].filter((n) => n.getBoundingClientRect().width > 0);
      const hits = [];
      if (pr) for (const b of btns) { const r = b.getBoundingClientRect(); if (r.left < pr[2] && r.right > pr[0] && r.top < pr[3] && r.bottom > pr[1]) hits.push((b.textContent || '').trim()); }
      return { active: g.story.active, stage: g.story.stage && g.story.stage.text, prompt: pr, overlaps: hits };
    });
    console.log(tag, w, 'A1', JSON.stringify(a));
    await pg.waitForTimeout(150);
    await pg.screenshot({ path: path.join(shots, `${tag}-floor-${w}x${h}.png`) });
    // 2. SKIP to the end while the car rolls: the bronze result.
    const b = await pg.evaluate(() => {
      const g = window.__rw;
      const v = g.player.vehicle;
      g.__gas.throttle = 1;
      g.__tick(90);
      for (let k = 0; k < 6 && g.story.active; k++) { g.story.skip(); g.__tick(2); }
      g.__tick(30);
      const el = document.querySelector('[data-role="story-result"]');
      const r = el && !el.classList.contains('rw-story-off') ? el.getBoundingClientRect() : null;
      return { speed: v ? Math.round(v.speed * 2.237) : -1, resultOn: g.story.resultOn, look: g.story.resultLook, rect: r && [r.left, r.top, r.width, r.height].map(Math.round), last: g.story.lastResult && g.story.lastResult.medal };
    });
    console.log(tag, w, 'result moving', JSON.stringify(b));
    await pg.waitForTimeout(150);
    await pg.screenshot({ path: path.join(shots, `${tag}-result-moving-${w}x${h}.png`) });
    // 3. Stop: the full card.
    const c = await pg.evaluate(() => {
      const g = window.__rw;
      const v = g.player.vehicle;
      g.__gas.throttle = 0; g.__gas.brake = 1;
      g.__tick(100);
      const el = document.querySelector('[data-role="story-result"]');
      const r = el && !el.classList.contains('rw-story-off') ? el.getBoundingClientRect() : null;
      return { speed: v ? Math.round(v.speed * 2.237) : -1, resultOn: g.story.resultOn, look: g.story.resultLook, rect: r && [r.left, r.top, r.width, r.height].map(Math.round) };
    });
    console.log(tag, w, 'result stopped', JSON.stringify(c));
    await pg.waitForTimeout(150);
    await pg.screenshot({ path: path.join(shots, `${tag}-result-stopped-${w}x${h}.png`) });
    // 4. Pause after the result: what can be reviewed there.
    await pg.evaluate(() => { const g = window.__rw; g.story.closeResult(); g.__tick(400); g.menu.open(); });
    await pg.waitForTimeout(400);
    await pg.screenshot({ path: path.join(shots, `${tag}-pause-${w}x${h}.png`) });
    if (await pg.evaluate(() => { const t = document.querySelector('[data-role="lastresult"]'); if (t) t.click(); return !!t; })) {
      await pg.waitForTimeout(400);
      await pg.screenshot({ path: path.join(shots, `${tag}-pause-result-${w}x${h}.png`) });
    }
    await ctx.close();
  }
} finally {
  await br.close();
  srv.close();
}
if (failed) process.exit(1);
