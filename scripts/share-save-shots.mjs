// SHARE and SAVE side by side, from the first tap (0.48.0): the highlight
// chip, the replay bar while the clip records (SAVE tapped: it waits, then
// downloads by itself), the bar once the clip is ready, and photo mode. Also
// proves SAVE really downloads (the browser's download event, with the file
// name and size). At the S24 Ultra's landscape size and a small phone.
// node scripts/share-save-shots.mjs [--out dir] [--no-build] [--dsf 2]
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildGame, serve } from './build.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const shots = path.resolve(opt('--out', path.join(here, '..', 'dist', 'share-save')));
const dist = path.join(here, '..', 'dist', 'share-save-build');
const DSF = Number(opt('--dsf', 1));
fs.mkdirSync(shots, { recursive: true });
let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
if (!args.includes('--no-build')) await buildGame({ outDir: dist });
const srv = await serve(0, dist);
const base = `http://127.0.0.1:${srv.address().port}/`;
const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const bar = (pg, sel) => pg.evaluate((s) => [...document.querySelectorAll(s)].filter((b) => b.offsetParent).map((b) => {
  const r = b.getBoundingClientRect();
  return `${b.dataset.role}:${b.textContent.trim()}${b.dataset.state ? '[' + b.dataset.state + ']' : ''} ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`;
}).join(' | '), sel);
let failed = false;
try {
  for (const [W, H] of [[915, 412], [568, 320]]) {
    const ctx = await br.newContext({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true, deviceScaleFactor: DSF, reducedMotion: 'reduce', acceptDownloads: true });
    // As on Chrome for Android: a share sheet that takes files (headless desktop Chromium has none).
    await ctx.addInitScript(() => { navigator.share = async () => { window.__shared = (window.__shared || 0) + 1; }; navigator.canShare = () => true; });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => { failed = true; console.log('pageerror', e.message); });
    const downloads = [];
    pg.on('download', async (d) => { const p = await d.path(); downloads.push(`${d.suggestedFilename()} ${p ? fs.statSync(p).size : 0} bytes`); });
    await pg.goto(`${base}?autostart&map=miami-beach`);
    await pg.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 120000 });
    await pg.waitForFunction(() => !window.__rw.fleet || window.__rw.fleet.ready, null, { timeout: 240000 });
    await pg.evaluate(() => {
      const g = window.__rw;
      let v = null;
      for (const x of g.vehicles) if (x.kind === 'car') { v = x; break; }
      if (v && !g.player.vehicle) g.enterVehicle(v);
      g.loop.stop();
      for (let i = 0; i < 360; i++) g.step(1 / 60);
      g.highlights.core.note('Big air');
      for (let i = 0; i < 100; i++) g.step(1 / 60);
      g.draw(1, 1 / 60);
    });
    await pg.waitForTimeout(400);
    const tag = `${W}x${H}`;
    await pg.screenshot({ path: path.join(shots, `1-chip-${tag}.png`) });
    console.log(tag, 'chip', await bar(pg, '.rw-hl button'));
    // The chip's SAVE: the replay opens, the clip records at once, SAVE waits for it.
    await pg.evaluate(() => document.querySelector('[data-role="highlight-save"]').click());
    await pg.evaluate(() => { const g = window.__rw; for (let i = 0; i < 40; i++) { g.replay.always(1 / 60); g.draw(1, 1 / 60); } });
    await pg.screenshot({ path: path.join(shots, `2-replay-recording-${tag}.png`) });
    console.log(tag, 'rec', await pg.evaluate(() => window.__rw.replay.clipState + '/' + window.__rw.replay.clipPending), await bar(pg, '.rw-rp-bar button'));
    // Play it out in real time steps so the recorder gets frames, then the file goes out by itself.
    await pg.evaluate(async () => {
      const g = window.__rw;
      for (let i = 0; i < 400 && g.replay.clipState === 'rec'; i++) {
        g.replay.always(1 / 20);
        g.draw(1, 1 / 20);
        await new Promise((r) => setTimeout(r, 30));
      }
      for (let i = 0; i < 100 && g.replay.clipState === 'rec'; i++) await new Promise((r) => setTimeout(r, 50));
    });
    await pg.waitForTimeout(1500);
    await pg.evaluate(() => { const g = window.__rw; g.draw(1, 1 / 60); });
    await pg.screenshot({ path: path.join(shots, `3-replay-ready-${tag}.png`) });
    console.log(tag, 'ready', await pg.evaluate(() => window.__rw.replay.clipState), await bar(pg, '.rw-rp-bar button'));
    // SHARE on the ready clip: straight to the share sheet.
    await pg.click('[data-role="rp-share"]');
    await pg.waitForTimeout(500);
    console.log(tag, 'downloads', JSON.stringify(downloads), 'shared', await pg.evaluate(() => window.__shared || 0));
    if (!downloads.length) { failed = true; console.log('no clip download'); }
    await pg.evaluate(() => window.__rw.replay.close());
    // Photo mode: SAVE and SHARE beside SNAP.
    await pg.evaluate(() => { const g = window.__rw; g.photoMode.open(); g.draw(1, 1 / 60); });
    await pg.waitForTimeout(400);
    await pg.screenshot({ path: path.join(shots, `4-photo-${tag}.png`) });
    console.log(tag, 'photo', await bar(pg, '.rw-pm-row button'));
    await pg.click('[data-role="pm-save"]');
    await pg.waitForTimeout(2500);
    console.log(tag, 'downloads', JSON.stringify(downloads));
    await ctx.close();
  }
} finally {
  await br.close();
  srv.close();
}
if (failed) process.exit(1);
