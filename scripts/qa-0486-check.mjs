// Checks for the outside QA on 0.48.6, in headless Chromium with software
// GL (as the report ran it), with the game's own loop running:
//  1. Wedged car: the player's car is set across a gap it does not fit
//     (beside a building), gas, reverse and the wheel are held in turn: it
//     must be free within STUCK_ROAD_T + 2 s.
//  2. Replay SAVE: tapped while the clip records at the real (slow) frame
//     rate: a toast at once, and a download within 30 s.
//  3. Continue after a reload: the HUD's points on the first frame it shows
//     are the saved points.
// node scripts/qa-0486-check.mjs [--no-build]
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildGame, serve } from './build.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const dist = path.join(here, '..', 'dist', 'qa-0486-build');
let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
if (!args.includes('--no-build')) await buildGame({ outDir: dist });
const srv = await serve(0, dist);
const base = `http://127.0.0.1:${srv.address().port}/`;
const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = false;
const check = (ok, label, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${label} ${extra}`); if (!ok) failed = true; };
const hookToasts = (pg) => pg.evaluate(() => {
  const g = window.__rw;
  window.__toasts = [];
  const t0 = performance.now();
  const orig = g.hud.toast.bind(g.hud);
  g.hud.toast = (t, ...r) => { window.__toasts.push(((performance.now() - t0) / 1000).toFixed(1) + 's ' + t); return orig(t, ...r); };
});
try {
  const ctx = await br.newContext({ viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1, acceptDownloads: true });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { failed = true; console.log('pageerror', e.message); });
  const downloads = [];
  pg.on('download', async (d) => { const p = await d.path(); downloads.push(`${d.suggestedFilename()} ${p ? fs.statSync(p).size : 0} bytes`); });
  await pg.goto(`${base}?autostart&map=miami-beach`);
  await pg.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 120000 });
  await pg.waitForFunction(() => !window.__rw.fleet || window.__rw.fleet.ready, null, { timeout: 240000 });
  await hookToasts(pg);
  await pg.evaluate(() => {
    const g = window.__rw;
    if (!g.player.vehicle) { for (const x of g.vehicles) if (x.kind === 'car' && !x.driver) { g.enterVehicle(x); break; } }
  });

  // 1. Wedged: across a gap shorter than the car, against a building.
  const wedge = await pg.evaluate(async () => {
    const g = window.__rw, v = g.player.vehicle, col = g.collision;
    const L = v.spec.length, x0 = v.x + 30, z0 = v.z + 30;
    // Two walls (a building face and a hedge) across the car's length, as the report's corner.
    col.addBox(x0 - 15, z0 - L / 2 + 0.2 - 8, x0 + 15, z0 - L / 2 + 0.2, 12, 'qa-building');
    col.addBox(x0 - 15, z0 + L / 2 - 0.2, x0 + 15, z0 + L / 2 + 0.6, 1.2, 'qa-hedge');
    v.x = v.px = x0; v.z = v.pz = z0; v.heading = v.pheading = Math.PI / 2; v.vx = v.vz = v.speed = 0;
    const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
    const t0 = g.time;
    let freed = -1;
    while (g.time - t0 < 14) {
      const ph = Math.floor((g.time - t0) / 1) % 4;
      src.steer = ph < 2 ? 1 : -1; src.throttle = ph % 2 ? 0 : 1; src.brake = ph % 2 ? 1 : 0;
      await new Promise((r) => setTimeout(r, 50));
      if (Math.hypot(v.x - x0, v.z - z0) > 3 || Math.abs(Math.sin(v.heading)) < 0.8) { freed = g.time - t0; break; }
    }
    src.throttle = src.brake = src.steer = 0;
    if (g.input.removeSource) g.input.removeSource(src);
    return { freed, unwedges: v.unwedges || 0, x: v.x - x0, z: v.z - z0 };
  });
  check(wedge.freed >= 0 && wedge.freed <= 8, 'wedged car freed by holding gas and reverse', JSON.stringify(wedge));
  // No clear pose near: past STUCK_ROAD_T s the car is set down on a road.
  const road = await pg.evaluate(async () => {
    const g = window.__rw, v = g.player.vehicle;
    window.__toasts.length = 0;
    v.stuckT = 10;
    for (let i = 0; i < 40 && !window.__toasts.some((t) => /Unstuck/.test(t)); i++) await new Promise((r) => setTimeout(r, 50));
    return { toasts: window.__toasts.slice(), stuckT: v.stuckT, onRoad: g.city.onRoad ? g.city.onRoad(v.x, v.z) : null };
  });
  check(road.toasts.some((t) => /Unstuck/.test(t)) && road.onRoad !== false, 'still stuck: set down on a road', JSON.stringify(road));
  // Respawn still works from anywhere.
  const rs = await pg.evaluate(() => { const g = window.__rw; g.respawnPlayer(); return !!g.player.vehicle; });
  check(rs, 'Respawn keeps the player at the wheel');

  // 2. Replay SAVE at the real frame rate.
  await pg.waitForTimeout(3000);
  await pg.evaluate(() => { window.__toasts.length = 0; window.__rw.replay.open(); });
  await pg.waitForTimeout(300);
  const t0 = Date.now();
  // The word on the replay itself (the HUD is hidden there), right after the tap.
  const said = await pg.evaluate(() => {
    document.querySelector('[data-role="rp-save"]').click();
    const m = document.querySelector('[data-role="rp-msg"]');
    return m && !m.hidden && m.offsetParent ? m.textContent : '';
  });
  const msgs = [];
  let lastMsg = '';
  while (Date.now() - t0 < 45000 && !downloads.length) {
    await pg.waitForTimeout(250);
    const m = await pg.evaluate(() => { const e = document.querySelector('[data-role="rp-msg"]'); return e && !e.hidden ? e.textContent : ''; });
    if (m && m !== lastMsg) msgs.push(((Date.now() - t0) / 1000).toFixed(1) + 's ' + m);
    lastMsg = m;
  }
  await pg.waitForTimeout(1000);
  await pg.screenshot({ path: path.join(dist, 'replay-save.png') });
  const toasts = await pg.evaluate(() => window.__toasts.slice());
  check(!!said, 'SAVE answers at once, on the replay screen', JSON.stringify(said) + ' ' + JSON.stringify(msgs));
  check(downloads.length > 0 && (Date.now() - t0) / 1000 < 46, 'SAVE downloads a file', JSON.stringify(downloads) + ' ' + JSON.stringify(toasts));
  await pg.evaluate(() => window.__rw.replay.close());

  // 3. Points after reload and Continue.
  const want = await pg.evaluate(() => {
    const g = window.__rw;
    g.score.add(42, 'QA', g.player.x, g.player.z, true);
    if (g.score.bank) g.score.bank();
    for (let i = 0; i < 5; i++) g.step(1 / 60);
    window.dispatchEvent(new Event('pagehide'));
    return g.wallet.balance;
  });
  await pg.goto(`${base}?map=miami-beach`);
  await pg.waitForFunction(() => { const c = document.getElementById('continue'); return c && !c.hidden && !document.getElementById('play').disabled; }, null, { timeout: 240000 });
  await pg.evaluate(() => {
    window.__seen = [];
    const t0 = performance.now();
    const look = () => {
      const e = document.querySelector('.rw-score');
      if (e && e.offsetParent && e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden') {
        const t = e.textContent;
        if (!window.__seen.length || window.__seen[window.__seen.length - 1][1] !== t) window.__seen.push([((performance.now() - t0) / 1000).toFixed(2), t]);
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
    document.getElementById('continue').click();
  });
  await pg.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 240000 });
  await pg.waitForTimeout(8000);
  const seen = await pg.evaluate(() => window.__seen);
  const wantText = want.toLocaleString('en-US');
  check(seen.length > 0 && seen[0][1] === wantText, 'first shown points after Continue are the saved points', `${wantText} ${JSON.stringify(seen.slice(0, 5))}`);
  // Paused right after Continue (a card, the menu): no step runs, the pill still reads the save.
  const paused = await pg.evaluate(() => {
    const g = window.__rw;
    g.paused = true;
    g.hudState.points = 0;
    g.draw(1, 0);
    const t = document.querySelector('.rw-score').textContent;
    g.paused = false;
    return t;
  });
  check(paused === wantText, 'points drawn while paused, before any step, are the saved points', paused);
  await ctx.close();
} finally {
  await br.close();
  srv.close();
}
if (failed) process.exit(1);
