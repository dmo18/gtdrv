// The fire truck hit and its replay (0.48.3, D's recording): the player
// walks down the street in first person, a fire truck drives into them,
// then the replay plays. Three frames of the replay (before the hit, the
// hit, after it) at the S24 Ultra's landscape size, plus the clip size.
// node scripts/replay-hit-shots.mjs [--out dir] [--dist dir] [--no-build] [--tag name]
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildGame, serve } from './build.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const shots = path.resolve(opt('--out', path.join(here, '..', 'dist', 'replay-hit')));
const dist = path.resolve(opt('--dist', path.join(here, '..', 'dist', 'replay-hit-build')));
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
  const ctx = await br.newContext({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { failed = true; console.log('pageerror', e.message); });
  await pg.goto(`${base}?autostart&map=miami-beach`);
  await pg.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 120000 });
  await pg.waitForFunction(() => !window.__rw.fleet || window.__rw.fleet.ready, null, { timeout: 240000 });
  const info = await pg.evaluate(() => {
    const g = window.__rw;
    g.loop.stop();
    if (g.player.vehicle) g.exitVehicle();
    for (let i = 0; i < 30; i++) g.step(1 / 60);
    g.chase.setView('Eye');
    const w = g.player.walker;
    const h = w.heading;
    const fx = Math.cos(h), fz = Math.sin(h);
    // A driven truck (no traffic driver: it goes straight at full throttle, then brakes past the walker).
    const truck = g.debug.spawnOccupied('firetruck', w.x - fx * 60, w.z - fz * 60, h);
    truck.siren = true;
    if (g.replay.buffer) g.replay.buffer.clear();
    let hitAt = -1;
    const dbg = [];
    let downs = 0;
    g.events.on('down', (d) => { if (d && d.target === w) downs++; });
    for (let i = 0; i < 60 * 9; i++) {
      const t = i / 60;
      // Walking ahead at 1.4 m/s; the truck runs at 15 m/s and stops 8 m past the walker.
      if (w.life === 'ok' && hitAt < 0) { w.x += fx * 1.4 / 60; w.z += fz * 1.4 / 60; }
      const ahead = (truck.x - w.x) * fx + (truck.z - w.z) * fz;
      const go = t > 1 && ahead < 4;
      // Held at 15 m/s on its line (the physics step still moves it and meets the walker).
      truck.controls.throttle = 0; truck.controls.brake = go ? 0 : 1; truck.controls.handbrake = !go; truck.controls.steer = 0;
      truck.asleep = false;
      if (go) { truck.vx = fx * 15; truck.vz = fz * 15; truck.speed = 15; truck.heading = h; truck.yawRate = 0; }
      if (i % 60 === 0) dbg.push(Math.round(ahead) + '/' + truck.speed.toFixed(1));
      if (hitAt < 0 && Math.abs(ahead) < 5) hitAt = t;
      g.step(1 / 60);
      g.draw(1, 1 / 60);
    }
    return { life: w.life, hitAt, fp: g.chase.isFirstPerson(), dbg: dbg.join(' '), downs };
  });
  console.log(tag, 'walker', JSON.stringify(info));
  await pg.evaluate(() => window.__rw.replay.open());
  const d = await pg.evaluate(() => { const r = window.__rw.replay; return { dur: r.player.k >= 0 ? (r.seconds) : 0, canvas: [window.__rw.renderer.domElement.width, window.__rw.renderer.domElement.height] }; });
  console.log(tag, 'replay', JSON.stringify(d));
  for (const [name, k] of [['1-before-hit', 0.3], ['2-hit', 0.62], ['3-after', 0.9]]) {
    await pg.evaluate((kk) => {
      const g = window.__rw, r = g.replay;
      for (let i = 0; i < 2000 && r.player.k < kk; i++) { r.always(1 / 60); g.draw(1, 1 / 60); }
      g.draw(1, 1 / 60);
    }, k);
    await pg.waitForTimeout(200);
    await pg.screenshot({ path: path.join(shots, `${tag}-${name}.png`) });
    console.log(tag, name, await pg.evaluate(() => { const r = window.__rw.replay; return `shot ${r.player.shot} k ${r.player.k.toFixed(2)}`; }));
  }
  await ctx.close();
} finally {
  await br.close();
  srv.close();
}
if (failed) process.exit(1);
