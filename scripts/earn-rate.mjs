// Earning rate, measured (docs/ECONOMY.md). The real game in headless
// Chromium on South Beach drives the player's car with an autopilot for
// --minutes simulated minutes per driving style, stepped at 1/60 s (the
// game's own clock, never the wall clock), and records what the lifetime
// score actually banked, where the points came from, the meters driven and
// the fuel burned. The way is the traffic driver's lane path
// (scripts/longdrive.mjs, seeded), so every run with the same seed and
// build drives the same streets.
//
// Styles:
//   cruise    the lane path at the speed traffic drove it (a casual drive)
//   spirited  the same path at 1.6x that speed, capped (a player having fun)
//
// Activities (jobs, side jobs, encounters, discoveries) are not driven
// here: their pay comes from their own tables (scripts/earn-model.mjs).
//
//   node scripts/earn-rate.mjs [--minutes 10] [--seed 1] [--styles cruise,spirited]
//        [--no-build] [--json out.json]
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildGame, serve } from './build.mjs';
import { buildWorld } from './collision-sweep.mjs';
import { runLongDrive } from './longdrive.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const REGION = 'south-beach';
const MINUTES = +arg('--minutes', 10);
const SEED = +arg('--seed', 1);
const STYLES = String(arg('--styles', 'cruise,spirited')).split(',');
const JSON_OUT = arg('--json', '');
const t0 = Date.now();
const log = (s) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)} s] ${s}`);

// ---- the way: the node pass's car, every 2 m, with its speed ----
const W = buildWorld(REGION);
const path = [];
let lx = NaN, lz = NaN;
runLongDrive(W, {
  region: REGION, seed: SEED, spec: 'sedan', km: 80, maxSteps: Math.round((MINUTES * 60 * 1.7 + 120) * 60),
  onStep(step, car) {
    if (!(Math.hypot(car.x - lx, car.z - lz) < 2)) { path.push(+car.x.toFixed(2), +car.z.toFixed(2), +Math.max(0, car.speed).toFixed(2)); lx = car.x; lz = car.z; }
  },
});
log(`way: ${path.length / 3} points, ${((path.length / 3) * 2 / 1000).toFixed(1)} km`);

const priv = process.env.DRIVE_BUILD || join(tmpdir(), 'rustwater-earn-build');
if (!process.argv.includes('--no-build')) await buildGame({ minify: false, outDir: priv });
const server = await serve(0, priv);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function drive(style) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  page.setDefaultTimeout(600000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e && e.message || e).slice(0, 300)));
  await page.goto(`http://127.0.0.1:${server.address().port}/?autostart&map=${REGION}`);
  await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 180000 });
  await page.evaluate(([path, style]) => {
    const g = window.__rw;
    g.loop.stop();
    for (const k of ['car', 'foot', 'boat', 'plane', 'heli', 'first']) g.progress.medals['hint_' + k] = 'bronze';
    if (g.daynight && g.daynight.setHour) g.daynight.setHour(13);
    const pace = style === 'spirited' ? 1.6 : 1;
    const cap = style === 'spirited' ? 34 : 22;
    // Where the points came from: every scored event by reason (after the multiplier).
    const by = {};
    g.events.on('scored', (pts, reason) => {
      const k = String(reason || '?').replace(/\s*[0-9][0-9.,]*.*$/, '').trim() || '?';
      by[k] = (by[k] || 0) + (pts > 0 ? Math.round(pts) : 0);
    });
    const p = g.player;
    if (p.vehicle && p.vehicle.kind !== 'car') { const o = p.vehicle; o.driver = null; o.speed = o.vx = o.vz = 0; p.vehicle = null; g.setPlayerMode('foot'); }
    let v = p.vehicle;
    if (!v) { v = g.debug.spawnCar('sedan', path[0], path[1], 0); p.walker.x = v.x; p.walker.z = v.z; g.enterVehicle(v); }
    v.x = v.px = path[0]; v.z = v.pz = path[1]; v.heading = v.pheading = Math.atan2(path[4] - path[1], path[3] - path[0]); v.vx = v.vz = v.speed = 0;
    if (g.snapCam) g.snapCam();
    const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false, moveX: 0, moveY: 0, sprint: false, pitch: 0, boost: false });
    const N = path.length / 3;
    const S = (window.__er = { i: 0, k: 0, m: 0, recovers: 0, done: '', total0: g.progress.score.total, fuel0: g.fuel ? g.fuel.level : 100, by, wantedT: 0, maxWanted: 0, lastX: v.x, lastZ: v.z, trace: [], wl: 0, vmax: 0 });
    // What the police saw (a short trace for reading a drive): each change of stars and each wreck.
    const mark = (what) => { if (S.trace.length < 80) S.trace.push(`${(S.k / 60).toFixed(0)} s ${what} at ${Math.abs(g.player.vehicle ? g.player.vehicle.speed : 0).toFixed(0)} m/s ${g.police && g.police.causes ? JSON.stringify(g.police.causes) : ''}`); };
    // (A takedown is a wrecked car or a person put down: say which, and whose.)
    g.events.on('takedown', (t) => {
      const a = t && t.target;
      if (!a) return;
      mark(a.hp !== undefined ? `person down (${a.team || '?'}) by ${t.kind}` : `wreck ${t.kind} ${a.police || a.team === 'police' ? 'police car' : 'car'}`);
    });
    const nearest = (x, z) => {
      let bi = S.i, bd = Infinity;
      for (let j = Math.max(0, S.i - 5); j < Math.min(N, S.i + 40); j++) {
        const d = (path[3 * j] - x) ** 2 + (path[3 * j + 1] - z) ** 2;
        if (d < bd) { bd = d; bi = j; }
      }
      S.i = bi;
      return Math.sqrt(bd);
    };
    const control = (v) => {
      const off = nearest(v.x, v.z);
      const sp = v.speed;
      const look = Math.max(3, Math.min(14, 2 + 0.45 * Math.abs(sp)));
      const j = Math.min(N - 1, S.i + Math.ceil(look / 2));
      const hb = (v.spec.wheelBase || 2.7) / 2;
      const ch = Math.cos(v.heading), sh = Math.sin(v.heading);
      const dx = path[3 * j] - (v.x - ch * hb), dz = path[3 * j + 1] - (v.z - sh * hb);
      const lx = dx * ch + dz * sh, ly = -dx * sh + dz * ch;
      const kappa = (2 * ly) / Math.max(0.5, lx * lx + ly * ly);
      const full = Math.max(0.04, Math.min(1 / 5, 7 / Math.max(1, sp * sp)));
      src.steer = Math.max(-1, Math.min(1, kappa / full));
      let want = Math.min(cap, path[3 * Math.min(N - 1, S.i + 4) + 2] * pace);
      if (want < 0.5 && path[3 * Math.min(N - 1, S.i + 2) + 2] < 0.5) want = 0;
      const err = want - sp;
      src.throttle = err > 0.05 ? Math.min(1, err * 0.4) : 0;
      src.brake = err < -0.6 ? Math.min(1, -err * 0.35) : 0;
      src.handbrake = want === 0 && sp < 1;
      return off;
    };
    let offT = 0, slowT = 0;
    const recover = (v) => {
      const j = Math.min(N - 2, S.i + 10);
      S.i = j;
      v.x = v.px = path[3 * j]; v.z = v.pz = path[3 * j + 1];
      v.heading = v.pheading = Math.atan2(path[3 * j + 4] - path[3 * j + 1], path[3 * j + 3] - path[3 * j]);
      v.vx = v.vz = v.speed = 0; v.yawRate = 0;
      S.recovers++;
      S.lastX = v.x; S.lastZ = v.z;
    };
    window.__erRun = (n) => {
      for (let q = 0; q < n && !S.done; q++) {
        let v = g.player.vehicle;
        if (!v) { S.done = 'out of the car'; break; }
        const off = control(v);
        g.step(1 / 60);
        S.k++;
        v = g.player.vehicle;
        if (!v) continue;
        const d = Math.hypot(v.x - S.lastX, v.z - S.lastZ);
        if (d < 5) S.m += d;
        S.lastX = v.x; S.lastZ = v.z;
        const wl = g.player.wanted || 0;
        if (wl > 0) S.wantedT += 1 / 60;
        if (wl > S.maxWanted) S.maxWanted = wl;
        if (wl !== S.wl) { mark(`stars ${S.wl} to ${wl}`); S.wl = wl; }
        if (Math.abs(v.speed) > S.vmax) S.vmax = Math.abs(v.speed);
        offT = off > 10 ? offT + 1 / 60 : 0;
        slowT = Math.abs(v.speed) < 1 && path[3 * Math.min(N - 1, S.i + 4) + 2] > 3 ? slowT + 1 / 60 : 0;
        if (offT > 3 || slowT > 6) { recover(v); offT = slowT = 0; }
        // The way loops back to its start (the same streets again) rather than ending.
        if (S.i >= N - 3) { S.i = 0; recover(v); S.recovers--; }
        // Keep the reserve from running dry mid-measure: the burn is still recorded.
        if (g.fuel && g.progress.fuel && g.progress.fuel.level < 5) { S.fuelUsedExtra = (S.fuelUsedExtra || 0) + (100 - g.progress.fuel.level); g.progress.fuel.level = 100; }
      }
      if (S.k % 600 === 0 && g.draw) g.draw(1, 10);
      return { k: S.k, done: S.done };
    };
  }, [path, style]);
  const total = Math.round(MINUTES * 3600);
  let r = { k: 0 };
  while (r.k < total && !r.done) {
    r = await page.evaluate((n) => window.__erRun(n), Math.min(600, total - r.k));
    if (r.k % 3600 === 0) log(`${style}: ${(r.k / 60).toFixed(0)} s`);
  }
  const out = await page.evaluate(() => {
    const g = window.__rw, S = window.__er;
    // Pending flow or combo points bank when the drive goes quiet: count them as earned.
    const pend = g.flow && g.flow.pending > 0 ? g.flow.pending : (g.score.pending > 0 ? g.score.pending : 0);
    const fuelUsed = (S.fuel0 - (g.progress.fuel ? g.progress.fuel.level : S.fuel0)) + (S.fuelUsedExtra || 0);
    return { banked: g.progress.score.total - S.total0, pending: Math.round(pend), simS: S.k / 60, m: Math.round(S.m), fuelUsed: +fuelUsed.toFixed(2), recovers: S.recovers, causes: g.police && g.police.causes ? { ...g.police.causes } : null, wantedS: Math.round(S.wantedT), maxWanted: S.maxWanted, topSpeed: +S.vmax.toFixed(1), trace: S.trace, by: S.by, done: S.done };
  });
  await page.close();
  const min = out.simS / 60;
  const res = {
    style, ...out,
    pointsPerMin: Math.round(out.banked / min),
    km: +(out.m / 1000).toFixed(2),
    avgSpeed: +(out.m / out.simS).toFixed(1),
    fuelPerMin: +(out.fuelUsed / min).toFixed(2),
    tankMinutes: out.fuelUsed > 0 ? +(100 / (out.fuelUsed / min)).toFixed(1) : null,
    errors,
  };
  log(`${style}: ${res.pointsPerMin} pts/min, ${res.km} km, a tank lasts ${res.tankMinutes} min, ${res.recovers} recoveries`);
  return res;
}

const results = [];
for (const s of STYLES) results.push(await drive(s));
await browser.close();
server.close();
const report = { region: REGION, seed: SEED, minutes: MINUTES, styles: results };
if (JSON_OUT) await writeFile(JSON_OUT, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
