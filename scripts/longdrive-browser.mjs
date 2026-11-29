// Long drive, browser pass (owner: "your phone test needs to test long
// drives, where the car and roads glitch"). The real game in headless
// Chromium at the phone size (915x412, touch) on one region (Downtown by
// default) drives the player's car for 10 simulated minutes (the game's own
// clock: a 14 minute day, so the drive goes from afternoon into the night)
// along the way scripts/longdrive.mjs drove it in node (the traffic
// driver's lane path, recorded every 2 m), with an in-page autopilot on the
// player's controls. The loop is stopped and stepped at 1/60 s, a draw every
// --draw-every steps (20: three draws a simulated second; the software GL
// here draws a frame in about a second under load, so drawing every step
// would take hours; the steps and the draw JS are timed one by one). A
// frame is one step plus its draw when it has one. It records:
//   - frames over 33 ms (a step, plus its draw JS when it has one), with the
//     place, the draw time and the slowest system of the frame (each
//     system's always / fixedUpdate / update / render timed as
//     scripts/perf.mjs does);
//   - JS errors (page errors, console errors, the game's error log);
//   - jumps and height pops of the car (as the node pass);
//   - a screenshot every 60 s and at frame spikes over 50 ms (into the
//     scratch folder), of which at most 8 small ones are copied to
//     docs/preview/longdrive-*.png.
// The software GL time (gl.finish after each draw) is kept apart (glMs):
// it says little about a phone; the step, draw JS and system times compare.
//
//   node scripts/longdrive-browser.mjs [--region miami-downtown] [--minutes 10]
//        [--draw-every 20] [--no-build] [--json out.json] [--shots <dir>]
import { createRequire } from 'node:module';
import { mkdir, writeFile, readdir, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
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
const REGION = arg('--region', 'miami-downtown');
const MINUTES = +arg('--minutes', 10);
const DRAW_EVERY = Math.max(1, +arg('--draw-every', 20));
const SHOTS = arg('--shots', join(tmpdir(), 'rustwater-longdrive-shots'));
const PREVIEW = new URL('../docs/preview/', import.meta.url).pathname;
const MAX_PREVIEW = 8;
const t0 = Date.now();
const log = (s) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)} s] ${s}`);

// ---- the way: the node pass's car, every 2 m, with its speed ----
const W = buildWorld(REGION);
const path = [];
let lx = NaN, lz = NaN;
runLongDrive(W, {
  region: REGION, seed: 1, spec: 'sedan', km: 60, maxSteps: Math.round((MINUTES * 60 + 120) * 60),
  onStep(step, car) {
    if (!(Math.hypot(car.x - lx, car.z - lz) < 2)) { path.push(+car.x.toFixed(2), +car.z.toFixed(2), +Math.max(0, car.speed).toFixed(2)); lx = car.x; lz = car.z; }
  },
});
log(`way: ${path.length / 3} points, ${((path.length / 3) * 2 / 1000).toFixed(1)} km`);

// ---- the game ----
const priv = process.env.DRIVE_BUILD || join(tmpdir(), 'rustwater-drive-build');
if (!process.argv.includes('--no-build')) await buildGame({ minify: false, outDir: priv });
const server = await serve(0, priv);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
page.setDefaultTimeout(300000);
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + (e.stack || String(e)).slice(0, 400)));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 400)); });
await page.goto(`http://127.0.0.1:${server.address().port}/?autostart&map=${REGION}`);
await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 180000 });
await page.addStyleTag({ content: 'body > :not(canvas) { visibility: hidden !important; }' });

await page.evaluate(([path, drawEvery]) => {
  const g = window.__rw;
  g.loop.stop();
  for (const k of ['car', 'foot', 'boat', 'plane', 'heli', 'first']) g.progress.medals['hint_' + k] = 'bronze';
  if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
  if (g.daynight && g.daynight.setHour) g.daynight.setHour(13);
  // Per-frame time of each system (scripts/perf.mjs wraps them the same way).
  const T = (window.__ldSys = {});
  const wrap = (obj, key, label) => {
    const f = obj[key];
    if (typeof f !== 'function') return;
    obj[key] = function (...a) {
      const t = performance.now();
      try { return f.apply(this, a); } finally { T[label] = (T[label] || 0) + performance.now() - t; }
    };
  };
  for (const s of g.systems) for (const k of ['always', 'fixedUpdate', 'update', 'render']) wrap(s, k, (s.name || '?') + '.' + k);
  if (g.renderFrame) wrap(g, 'renderFrame', 'renderFrame');
  else wrap(g.renderer, 'render', 'gl.render');
  // The player's car at the start of the way.
  const p = g.player;
  if (p.vehicle && p.vehicle.kind !== 'car') { const o = p.vehicle; o.driver = null; o.speed = o.vx = o.vz = 0; p.vehicle = null; g.setPlayerMode('foot'); }
  let v = p.vehicle;
  if (!v) { v = g.debug.spawnCar('sedan', path[0], path[1], 0); p.walker.x = v.x; p.walker.z = v.z; g.enterVehicle(v); }
  const h0 = Math.atan2(path[4] - path[1], path[3] - path[0]);
  v.x = v.px = path[0]; v.z = v.pz = path[1]; v.heading = v.pheading = h0; v.vx = v.vz = v.speed = 0;
  if (g.snapCam) g.snapCam();
  const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false, moveX: 0, moveY: 0, sprint: false, pitch: 0, boost: false });
  const N = path.length / 3;
  const S = (window.__ld = { i: 0, k: 0, frame: 0, offT: 0, slowT: 0, recovers: 0, spikes: [], glitches: [], frames: 0, draws: 0, over33: 0, over50: 0, worst: 0, sumMs: 0, stepMs: 0, drawMs: 0, glMs: 0, done: false, lastX: v.x, lastZ: v.z, lastY: NaN, km: 0 });
  const nearest = (x, z) => {
    let bi = S.i, bd = Infinity;
    for (let j = Math.max(0, S.i - 5); j < Math.min(N, S.i + 40); j++) {
      const d = (path[3 * j] - x) ** 2 + (path[3 * j + 1] - z) ** 2;
      if (d < bd) { bd = d; bi = j; }
    }
    S.i = bi;
    return Math.sqrt(bd);
  };
  // Pure pursuit from the rear axle on the way, the speed it was driven at.
  const control = (v) => {
    const off = nearest(v.x, v.z);
    const sp = v.speed;
    const look = Math.max(3, Math.min(11, 2 + 0.45 * Math.abs(sp)));
    const j = Math.min(N - 1, S.i + Math.ceil(look / 2));
    const hb = (v.spec.wheelBase || 2.7) / 2;
    const ch = Math.cos(v.heading), sh = Math.sin(v.heading);
    const dx = path[3 * j] - (v.x - ch * hb), dz = path[3 * j + 1] - (v.z - sh * hb);
    const lx = dx * ch + dz * sh, ly = -dx * sh + dz * ch;
    const kappa = (2 * ly) / Math.max(0.5, lx * lx + ly * ly);
    // Full lock is about 0.6 rad at town speed, a share of the grip above.
    const full = Math.max(0.04, Math.min(1 / 5, 7 / Math.max(1, sp * sp)));
    src.steer = Math.max(-1, Math.min(1, kappa / full));
    let want = path[3 * Math.min(N - 1, S.i + 4) + 2];
    if (want < 0.5 && path[3 * Math.min(N - 1, S.i + 2) + 2] < 0.5) want = 0;
    const err = want - sp;
    src.throttle = err > 0.05 ? Math.min(1, err * 0.4) : 0;
    src.brake = err < -0.6 ? Math.min(1, -err * 0.35) : 0;
    src.handbrake = want === 0 && sp < 1;
    return off;
  };
  const recover = (v, why) => {
    const j = Math.min(N - 2, S.i + 10);
    S.i = j;
    v.x = v.px = path[3 * j]; v.z = v.pz = path[3 * j + 1];
    v.heading = v.pheading = Math.atan2(path[3 * j + 4] - path[3 * j + 1], path[3 * j + 3] - path[3 * j]);
    v.vx = v.vz = v.speed = 0; v.yawRate = 0;
    S.recovers++;
    S.glitches.push({ type: 'recover', why, t: +g.time.toFixed(1), x: +v.x.toFixed(1), z: +v.z.toFixed(1) });
    S.lastX = v.x; S.lastZ = v.z; S.lastY = NaN;
  };
  // n steps (stops early after a frame over spikeMs, for its screenshot).
  // A frame is one step plus, every drawEvery steps, a draw (its JS: the
  // software GL's own work is waited for with gl.finish and kept apart as
  // glMs, so the queue never runs ahead of the screenshots).
  const gl = g.renderer.getContext();
  window.__ldRun = (n, spikeMs) => {
    let spiked = null;
    for (let q = 0; q < n && !S.done; q++) {
      const v = g.player.vehicle;
      if (!v) { S.done = 'out of the car'; break; }
      const off = control(v);
      for (const k in T) T[k] = 0;
      const t1 = performance.now();
      try { g.step(1 / 60); } catch (e) { S.glitches.push({ type: 'error', where: 'step', msg: String(e && e.stack || e).slice(0, 300) }); }
      const ms = performance.now() - t1;
      S.stepMs += ms;
      S.k++;
      // Jumps and pops of the car.
      const d = Math.hypot(v.x - S.lastX, v.z - S.lastZ), sp = Math.hypot(v.vx, v.vz);
      if (d > sp / 60 + 0.3) S.glitches.push({ type: 'jump', t: +g.time.toFixed(2), x: +v.x.toFixed(1), z: +v.z.toFixed(1), d: +d.toFixed(2), speed: +sp.toFixed(1) });
      const y = Number.isFinite(v.y) ? v.y : 0;
      if (Number.isFinite(S.lastY) && Math.abs(y - S.lastY) > 0.15) S.glitches.push({ type: 'pop', t: +g.time.toFixed(2), x: +v.x.toFixed(1), z: +v.z.toFixed(1), dy: +(y - S.lastY).toFixed(3) });
      S.km += d / 1000;
      S.lastX = v.x; S.lastZ = v.z; S.lastY = y;
      S.offT = off > 10 ? S.offT + 1 / 60 : 0;
      S.slowT = Math.abs(v.speed) < 1 && path[3 * Math.min(N - 1, S.i + 4) + 2] > 3 ? S.slowT + 1 / 60 : 0;
      if (S.offT > 3) { recover(v, `off the way by ${off.toFixed(1)} m`); S.offT = 0; }
      if (S.slowT > 6) { recover(v, 'stuck'); S.slowT = 0; }
      if (S.i >= N - 3) S.done = 'end of the way';
      let dm = 0, glm = 0;
      if (S.k % drawEvery === 0) {
        const t2 = performance.now();
        try { g.draw(1, drawEvery / 60); } catch (e) { S.glitches.push({ type: 'error', where: 'draw', msg: String(e && e.stack || e).slice(0, 300) }); }
        const t3 = performance.now();
        gl.finish();
        const glCall = T['renderFrame'] || T['gl.render'] || 0;
        glm = performance.now() - t3 + glCall;
        dm = t3 - t2 - glCall;
        S.drawMs += dm; S.glMs += glm; S.draws++;
      }
      const frame = ms + dm;
      S.frames++; S.sumMs += frame;
      if (frame > S.worst) S.worst = frame;
      if (frame > 33 && S.k > 120) {
        S.over33++;
        let top = '', tm = 0;
        for (const k in T) if (k !== 'renderFrame' && k !== 'gl.render' && T[k] > tm) { tm = T[k]; top = k; }
        const rec = { t: +g.time.toFixed(2), frameMs: +frame.toFixed(1), stepMs: +ms.toFixed(1), drawMs: +dm.toFixed(1), glMs: +glm.toFixed(1), slowest: tm < frame / 2 ? (dm > ms ? "draw outside the systems (tile streaming, scene)" : "step outside the systems") + (top ? ", then " + top : "") : top, slowestMs: +tm.toFixed(1), x: +v.x.toFixed(1), z: +v.z.toFixed(1), speed: +v.speed.toFixed(1) };
        if (S.spikes.length < 4000) S.spikes.push(rec);
        if (frame > 50) { S.over50++; if (frame > spikeMs && dm > 0) spiked = rec; }
      }
      if (spiked) break;
    }
    return { t: g.time, k: S.k, done: S.done, spiked, x: g.player.vehicle ? g.player.vehicle.x : 0, z: g.player.vehicle ? g.player.vehicle.z : 0, errors: g.errors ? g.errors.count : 0 };
  };
}, [path, DRAW_EVERY]);

await rm(SHOTS, { recursive: true, force: true });
await mkdir(SHOTS, { recursive: true });
const shots = [];
const shoot = async (name, info) => {
  const file = join(SHOTS, `${name}.png`);
  for (let k = 0; ; k++) {
    try { await page.screenshot({ path: file, timeout: 120000 }); break; } catch (err) { if (k >= 2) throw err; }
  }
  shots.push({ file, name, ...info });
};
const total = Math.round(MINUTES * 3600);
let nextShot = 3600, spikeShots = 0;
const run = (n, spikeMs) => page.evaluate(([n, s]) => window.__ldRun(n, s), [n, spikeMs]);
let r = { k: 0 };
while (r.k < total) {
  // Spike screenshots (frames over 50 ms not counting the software GL draw), a few at most.
  r = await run(Math.min(600, total - r.k, nextShot - r.k), spikeShots < 6 ? 50 : Infinity);
  if (r.spiked) { spikeShots++; await shoot(`spike-${String(spikeShots).padStart(2, '0')}`, { t: r.spiked.t, x: r.spiked.x, z: r.spiked.z, frameMs: r.spiked.frameMs, slowest: r.spiked.slowest }); }
  if (r.k >= nextShot) { await shoot(`t${String(Math.round(nextShot / 60)).padStart(3, '0')}`, { t: +r.t.toFixed(1), x: +r.x.toFixed(1), z: +r.z.toFixed(1) }); nextShot += 3600; }
  if (process.env.LONGDRIVE_DEBUG || r.k % 3600 < 600) log(`sim ${(r.k / 60).toFixed(0)} s at (${r.x.toFixed(0)}, ${r.z.toFixed(0)}), ${errors.length} page errors, game errors ${r.errors}`);
  if (r.done) { log(`stopped: ${r.done}`); break; }
}
const S = await page.evaluate(() => {
  const g = window.__rw, S = window.__ld;
  const list = g.errors && g.errors.list ? g.errors.list.map((e) => `${e.where} (${e.n}x): ${String(e.stack || e.message).slice(0, 300)}`) : [];
  return { ...S, gameErrors: list };
});
await browser.close();
server.close();

// ---- the report ----
const bySys = {};
for (const s of S.spikes) bySys[s.slowest] = (bySys[s.slowest] || 0) + 1;
const worst = S.spikes.slice().sort((a, b) => b.frameMs - a.frameMs).slice(0, 10);
const report = {
  region: REGION, minutes: MINUTES, drawEvery: DRAW_EVERY, simS: +(S.k / 60).toFixed(1), km: +S.km.toFixed(2), recovers: S.recovers,
  frames: S.frames, meanFrameMs: +(S.sumMs / Math.max(1, S.frames)).toFixed(1), worstFrameMs: +S.worst.toFixed(1), over33: S.over33, over50: S.over50,
  meanStepMs: +(S.stepMs / Math.max(1, S.k)).toFixed(2), meanDrawJsMs: +(S.drawMs / Math.max(1, S.draws)).toFixed(1), meanGlMs: +(S.glMs / Math.max(1, S.draws)).toFixed(1),
  spikesBySlowestSystem: bySys, worstFrames: worst,
  glitches: S.glitches.slice(0, 200), pageErrors: errors.slice(0, 50), gameErrors: S.gameErrors,
  shots: shots.map((s) => ({ ...s, file: s.file })),
};
// At most 8 small files into docs/preview: the minute shots spread over the
// drive, then the worst spikes.
for (const f of await readdir(PREVIEW)) if (/^longdrive-.*\.png$/.test(f)) await rm(join(PREVIEW, f));
const minute = shots.filter((s) => s.name.startsWith('t'));
const spike = shots.filter((s) => s.name.startsWith('spike')).sort((a, b) => b.frameMs - a.frameMs);
const pick = [];
const nSpike = Math.min(2, spike.length), nMin = Math.min(MAX_PREVIEW - nSpike, minute.length);
for (let k = 0; k < nMin; k++) pick.push(minute[Math.round((k * (minute.length - 1)) / Math.max(1, nMin - 1))]);
pick.push(...spike.slice(0, nSpike));
report.preview = [];
for (const s of [...new Set(pick)]) {
  const out = join(PREVIEW, `longdrive-${s.name}.png`);
  try {
    execFileSync('convert', [s.file, '-resize', '640x', '-colors', '192', out]);
  } catch {
    execFileSync('cp', [s.file, out]);
  }
  report.preview.push({ file: `docs/preview/longdrive-${s.name}.png`, t: s.t, x: s.x, z: s.z, frameMs: s.frameMs, slowest: s.slowest });
}
const out = arg('--json', null);
if (out) await writeFile(out, JSON.stringify(report, null, 1));
console.log(JSON.stringify({ ...report, worstFrames: report.worstFrames.slice(0, 5), glitches: report.glitches.slice(0, 20), shots: undefined }, null, 1));
process.exit(errors.length || S.gameErrors.length || S.glitches.some((x) => x.type === 'error') ? 1 : 0);
