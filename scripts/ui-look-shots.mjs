// UI look shots: the driving HUD with the highlight chip, the replay bar (CLIP
// and SHARE states), the pause menu and the hidden game's panel, at the S24
// Ultra's landscape size and a small phone. Usage:
// node scripts/ui-look-shots.mjs [--out dir] [--no-build] [--dsf 2]
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildGame, serve } from './build.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const shots = path.resolve(opt('--out', path.join(here, '..', 'dist', 'ui-look')));
const dist = path.join(here, '..', 'dist', 'ui-look-build');
const DSF = Number(opt('--dsf', 1));
fs.mkdirSync(shots, { recursive: true });
let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
if (!args.includes('--no-build')) await buildGame({ outDir: dist });
const srv = await serve(0, dist);
const base = `http://127.0.0.1:${srv.address().port}/`;
const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  for (const [W, H] of [[915, 412], [568, 320]]) {
    const ctx = await br.newContext({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true, deviceScaleFactor: DSF, reducedMotion: 'reduce' });
    // As on Chrome for Android: a share sheet that takes files (headless desktop Chromium has none, so the button would read SAVE).
    if (!args.includes('--no-share-sheet')) await ctx.addInitScript(() => { navigator.share = async () => {}; navigator.canShare = () => true; });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => console.log('pageerror', e.message));
    await pg.goto(`${base}?autostart&map=miami-beach`);
    await pg.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 120000 });
    await pg.waitForFunction(() => !window.__rw.fleet || window.__rw.fleet.ready, null, { timeout: 240000 });
    await pg.evaluate(() => {
      const g = window.__rw;
      let v = null;
      for (const x of g.vehicles) if (x.kind === 'car') { v = x; break; }
      if (v && !g.player.vehicle) g.enterVehicle(v);
      for (let i = 0; i < 120; i++) g.step(1 / 60);
    });
    await pg.waitForTimeout(1500);
    const tag = `${W}x${H}`;
    // A highlight just happened: the chip shows.
    await pg.evaluate(() => {
      const g = window.__rw;
      g.loop.stop();
      for (let i = 0; i < 240; i++) g.step(1 / 60);
      g.highlights.core.note('Big air');
      for (let i = 0; i < 100; i++) g.step(1 / 60);
      g.draw(1, 1 / 60);
    });
    await pg.waitForTimeout(500);
    await pg.screenshot({ path: path.join(shots, `hud-chip-${tag}.png`) });
    // The chip opens the replay.
    await pg.evaluate(() => document.querySelector('[data-role="highlight"]').click());
    await pg.evaluate(() => { const g = window.__rw; for (let i = 0; i < 30; i++) g.step(1 / 60); g.draw(1, 1 / 60); });
    await pg.screenshot({ path: path.join(shots, `replay-${tag}.png`) });
    const box = await pg.evaluate(() => [...document.querySelectorAll('.rw-rp-bar button')].map((b) => {
      const r = b.getBoundingClientRect();
      return `${b.dataset.role}:${b.textContent.trim()} ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`;
    }));
    console.log(tag, box.join(' | '));
    // SHARE on the replay bar (or the chip's SHARE): recording, with its progress line.
    const share = await pg.evaluate(() => { const b = document.querySelector('[data-role="rp-clip"]'); if (!b) return false; b.click(); return b.textContent; });
    if (share !== false) {
      await pg.evaluate(() => { const g = window.__rw; for (let i = 0; i < 90; i++) { g.replay.always && g.replay.always(1 / 60); } g.draw(1, 1 / 60); });
      await pg.screenshot({ path: path.join(shots, `replay-rec-${tag}.png`) });
    }
    await pg.evaluate(() => window.__rw.replay.close && window.__rw.replay.close());
    // Pause menu.
    await pg.evaluate(() => { const g = window.__rw; g.menu.open(); });
    await pg.waitForTimeout(600);
    await pg.screenshot({ path: path.join(shots, `menu-${tag}.png`) });
    // The hidden spot's minigame page (same look as the game's buttons).
    await pg.goto(`${base}minyan/index.html`);
    await pg.waitForTimeout(4000);
    await pg.screenshot({ path: path.join(shots, `minigame-${tag}.png`) });
    await ctx.close();
  }
} finally {
  await br.close();
  srv.close();
}
