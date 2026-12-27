// Feel bench (owner, 0.58.24: "sluggish, choppy, the audio feels delayed"):
// the built game in headless Chromium at phone size, with real touch events
// on the on-screen controls, and the screen's refresh played by the bench:
// every animation frame is a virtual vsync of a 60 or 120 Hz phone (with the
// refresh misses a busy phone has, seeded), so the game's own loop, pacing,
// interpolation, camera and touch code run exactly as on the phone, only the
// wall clock is slower. The software renderer's raster is not the phone's
// GPU, so the draw calls themselves are left out (their JavaScript stays).
// It separates the three ways a game feels slow:
//   input latency  ms from a touch to the input state, to the car's own
//                  state (the simulation took it), and to the drawn frame
//                  that shows it (the car's mesh or the camera moved); then
//                  the response itself: the time to 1 and 10 m/s on GAS,
//                  and to half the steady turn rate on the wheel;
//   simulation     steps per drawn frame (0 or 2+ on an even refresh is
//                  judder), the craft steps' main-thread time;
//   rendering      the drawn motion: how evenly the car and the camera move
//                  frame to frame at a steady speed (choppiness), the draw's
//                  JavaScript, tile streaming, heap drops (collections).
// Plus the audio context's own output latency as set up (hint, base, output).
// usage: node scripts/feel-bench.mjs [--hz 120] [--trials 12] [--pace 600]
//          [--dist dir] [--out build/feel-bench] [--label name] [--miss 0.08]
//   --dist  measure an existing build (another version) instead of building
//   --pace  drawn frames of steady driving for the smoothness sample
//   --miss  share of refreshes a busy phone misses in the smoothness sample
//   --quality the saved graphics setting (0.75 Low, 1 Normal, 1.25 High)
//   --realtime rates  the real-time pass's CPU throttle rates (default 1,4; none: '')
//   --profile  a CPU profile of the real-time passes: the hottest functions
//   --people v2  the People v2 lab style (pedestrian detail and social clips)
//   --alloc sample the heap's allocations in the smoothness drive: the top
//           allocating functions (an unminified build names them)
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const arg = (n, d) => {
  const i = process.argv.indexOf('--' + n);
  return i > 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : d;
};

// ---------------------------------------------------------------------------
// Pure statistics (test/feel-bench.test.js)
// ---------------------------------------------------------------------------
export function pct(xs, p) {
  const a = xs.filter((x) => Number.isFinite(x)).sort((x, y) => x - y);
  if (!a.length) return null;
  const i = Math.min(a.length - 1, Math.max(0, Math.round((a.length - 1) * p)));
  return Math.round(a[i] * 10) / 10;
}
export function summary(xs) {
  const a = xs.filter((x) => Number.isFinite(x));
  return { n: a.length, missed: xs.length - a.length, p50: pct(a, 0.5), p90: pct(a, 0.9), max: pct(a, 1) };
}
// The first row index at or after i0 where test(row) holds, or -1.
export function firstFrom(rows, i0, test) {
  for (let i = Math.max(0, i0); i < rows.length; i++) if (test(rows[i], i)) return i;
  return -1;
}
// Smoothness of drawn motion: rows { ts, gt, mx, mz, cx, cz, heap }.
// Each drawn frame's car move divided by the move its time asked for
// (speed x interval): 1 everywhere is smooth; the spread is choppiness.
// The car relative to the camera (its place on screen) should not wobble.
export function smoothStats(rows, speed) {
  const ratio = [], rel = [], steps = [0, 0, 0, 0];
  let gcs = 0;
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    const dt = (b.ts - a.ts) / 1000;
    if (!(dt > 0)) continue;
    ratio.push(Math.hypot(b.mx - a.mx, b.mz - a.mz) / (speed * dt));
    rel.push(Math.abs(Math.hypot(b.mx - b.cx, b.mz - b.cz) - Math.hypot(a.mx - a.cx, a.mz - a.cz)) * 100);
    const n = Math.round((b.gt - a.gt) * 60);
    steps[Math.min(3, Math.max(0, n))]++;
    if (a.heap > 0 && b.heap > 0 && a.heap - b.heap > 1048576) gcs++;
  }
  const m = ratio.reduce((s, x) => s + x, 0) / (ratio.length || 1);
  const sd = Math.sqrt(ratio.reduce((s, x) => s + (x - m) * (x - m), 0) / (ratio.length || 1));
  return {
    frames: ratio.length,
    moveRatio: { mean: Math.round(m * 1000) / 1000, sd: Math.round(sd * 1000) / 1000, p05: pct(ratio, 0.05), p95: pct(ratio, 0.95) },
    camGapCm: { p50: pct(rel, 0.5), p95: pct(rel, 0.95), max: pct(rel, 1) },
    stepsPerFrame: { zero: steps[0], one: steps[1], two: steps[2], more: steps[3] },
    gcFrames: gcs,
  };
}
// Real-time rows { wall, gt, run, heap }: game time against wall time,
// frame intervals, each refresh's callback time, heap growth (allocation)
// and drops (collections), with the frame interval of collection frames.
export function realStats(rows) {
  const iv = [], run = [], gcIv = [];
  let grow = 0, gcs = 0, sim = 0, wall = 0;
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i], d = b.wall - a.wall, dg = b.gt - a.gt;
    if (!(d > 0) || dg < 0 || dg > 1) continue; // a reset between samples
    iv.push(d);
    run.push(b.run);
    wall += d;
    sim += dg * 1000;
    if (a.heap > 0 && b.heap > 0) {
      if (b.heap >= a.heap) grow += b.heap - a.heap;
      else if (a.heap - b.heap > 524288) { gcs++; gcIv.push(d); }
    }
  }
  const s = wall / 1000 || 1;
  return {
    frames: iv.length, seconds: Math.round(s * 10) / 10,
    simPerReal: Math.round((sim / (wall || 1)) * 1000) / 1000,
    frameMs: { p50: pct(iv, 0.5), p95: pct(iv, 0.95), p99: pct(iv, 0.99), max: pct(iv, 1) },
    callbackMs: { p50: pct(run, 0.5), p95: pct(run, 0.95), p99: pct(run, 0.99) },
    allocMBps: Math.round((grow / 1048576 / s) * 10) / 10,
    gcPerSec: Math.round((gcs / s) * 10) / 10,
    gcFrameMs: { p50: pct(gcIv, 0.5), max: pct(gcIv, 1) },
  };
}
// Which part of the frame each timed label belongs to (the owner's list).
export const PARTS = {
  traffic: ['parked', 'traffic', 'police', 'service', 'helipilot', 'carjack', 'crew', 'serviceCalls'],
  pedestrians: ['peds'],
  audio: ['audio', 'radio'],
  ui: ['hud', 'map', 'fuelgauge', 'combathud', 'objective', 'tutorial', 'introreel', 'phone'],
  effects: ['graphics', 'effects', 'combatfx', 'jetfx', 'cinematic', 'replay', 'photomode', 'highlights', 'daynight'],
};
export function partOf(label) {
  if (label === 'shadows') return 'shadows';
  if (label === 'renderer' || label === 'renderFrame') return 'draw';
  const n = label.replace(/^(step|draw):/, '');
  for (const k in PARTS) if (PARTS[k].includes(n)) return k;
  return 'gameplay';
}
// Frame parts: rows [total, craftSteps, tiles, ...labels]. The draw's own
// time is the outer draw (renderFrame, else renderer.render) less the
// shadow pass inside it; "other" is the frame's callback time not timed
// by any part (the loop's own step: collisions between cars, the camera,
// the scene's matrices). Mean and p95 ms per frame, largest first.
export function partStats(rows, labels) {
  const n = rows.length || 1, by = {};
  const add = (k, i, v) => { (by[k] || (by[k] = new Float64Array(rows.length)))[i] += v; };
  const outer = labels.includes('renderFrame') ? 'renderFrame' : 'renderer';
  rows.forEach((r, i) => {
    let timed = r[1] + r[2];
    add('physics (craft steps)', i, r[1]);
    add('streaming (tiles)', i, r[2]);
    labels.forEach((l, j) => {
      const v = r[j + 3] || 0;
      if (l === 'renderer' && outer === 'renderFrame') return; // inside renderFrame
      const p = partOf(l);
      if (p === 'draw') { add('rendering (draw)', i, v - (r[3 + labels.indexOf('shadows')] || 0)); timed += v; return; }
      if (p === 'shadows') { add('shadows', i, v); return; } // counted in the draw's total
      add(p, i, v);
      timed += v;
    });
    add('other (loop, camera, scene)', i, Math.max(0, r[0] - timed));
    add('total', i, r[0]);
  });
  return Object.entries(by).map(([k, a]) => ({ part: k, meanMs: Math.round((a.reduce((x, y) => x + y, 0) / n) * 100) / 100, p95Ms: pct(Array.from(a), 0.95) }))
    .sort((a, b) => b.meanMs - a.meanMs);
}
// The top systems by mean ms per frame (labels, not parts).
export function topLabels(rows, labels, k = 12) {
  const n = rows.length || 1;
  return labels.map((l, j) => ({ label: l, meanMs: Math.round((rows.reduce((s, r) => s + (r[j + 3] || 0), 0) / n) * 100) / 100 }))
    .sort((a, b) => b.meanMs - a.meanMs).slice(0, k);
}
// V8 collections on the page's main thread from a trace: count, total and
// longest pause (ms), per second of trace.
export function gcFromTrace(events, seconds) {
  const main = new Set();
  for (const e of events) if (e.name === 'thread_name' && e.args && e.args.name === 'CrRendererMain') main.add(e.pid + ':' + e.tid);
  let n = 0, total = 0, worst = 0, minor = 0;
  for (const e of events) {
    if (e.ph !== 'X' || !(e.name === 'MinorGC' || e.name === 'MajorGC')) continue;
    if (main.size && !main.has(e.pid + ':' + e.tid)) continue;
    const ms = (e.dur || 0) / 1000;
    n++; total += ms; if (ms > worst) worst = ms; if (e.name === 'MinorGC') minor++;
  }
  const s = seconds || 1;
  return { perSec: Math.round((n / s) * 10) / 10, minorShare: n ? Math.round((minor / n) * 100) / 100 : 0, msPerSec: Math.round((total / s) * 10) / 10, worstMs: Math.round(worst * 10) / 10 };
}
// A seeded vsync train: n refresh intervals (ms) at `hz`, a share `miss`
// of them missed (two refreshes long), with a little timestamp noise.
export function vsyncTrain(n, hz, miss, seed = 1) {
  let s = seed >>> 0;
  const rnd = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const iv = 1000 / hz, out = [];
  for (let i = 0; i < n; i++) out.push(iv * (rnd() < miss ? 2 : 1) + (rnd() - 0.5) * 0.4);
  return out;
}

// ---------------------------------------------------------------------------
// The page side
// ---------------------------------------------------------------------------
function initScript() {
  const fb = (window.__fb = { on: false, ev: [], frames: [], ctx: [], manual: false, vt: 0, q: new Map(), id: 0, sched: false });
  for (const t of ['touchstart', 'touchmove', 'touchend']) {
    addEventListener(t, () => { if (fb.on) fb.ev.push({ t, frame: fb.frames.length }); }, { capture: true, passive: true });
  }
  const nraf = window.requestAnimationFrame.bind(window);
  // Per-part timers (install() wraps the systems): cumulative ms by label
  // index; each refresh's share is copied out after its callbacks.
  fb.labels = [];
  fb.T = new Float64Array(128);
  fb.T0 = new Float64Array(128);
  fb.last = new Float64Array(128);
  const run = (ts) => {
    const cbs = [...fb.q.values()];
    fb.q.clear();
    fb.T0.set(fb.T);
    const t0 = performance.now();
    for (const cb of cbs) cb(ts);
    fb.runMs = performance.now() - t0;
    for (let i = 0; i < fb.labels.length; i++) fb.last[i] = fb.T[i] - fb.T0[i];
    if (fb.partsOn && fb.probe) {
      const pr = fb.probe, row = new Array(fb.labels.length + 3);
      row[0] = fb.runMs; row[1] = pr.physics - fb.pp0; row[2] = pr.tiles - fb.pt0;
      for (let i = 0; i < fb.labels.length; i++) row[i + 3] = fb.last[i];
      fb.parts.push(row);
    }
    if (fb.probe) { fb.pp0 = fb.probe.physics; fb.pt0 = fb.probe.tiles; }
  };
  fb.parts = [];
  fb.pp0 = 0; fb.pt0 = 0;
  window.requestAnimationFrame = (cb) => {
    const id = ++fb.id;
    fb.q.set(id, cb);
    if (!fb.manual && !fb.sched) {
      fb.sched = true;
      nraf((ts) => { fb.sched = false; if (!fb.manual) run(ts); });
    }
    return id;
  };
  window.cancelAnimationFrame = (id) => { fb.q.delete(id); };
  fb.pump = (ts) => { fb.vt = ts; run(ts); };
  for (const k of ['AudioContext', 'webkitAudioContext']) {
    const C = window[k];
    if (typeof C !== 'function') continue;
    window[k] = class extends C {
      constructor(...a) { super(...a); fb.ctx.push({ ctx: this, opts: a[0] || null }); }
    };
  }
}

// After load: the per-drawn-frame log (chained on game.onDrawn), no draw
// calls, and a straight street near the player.
function install() {
  const g = window.__rw, fb = window.__fb;
  const probe = { physics: 0, tiles: 0, draw: 0, frames: 0 };
  g.frameProbe = probe;
  fb.probe = probe;
  const gl = g.renderer.getContext();
  const none = () => {};
  for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) if (gl[k]) gl[k] = none;
  // Time every system's step and draw, the HUD, the shadow pass and the
  // final draw, by label (fb.parts groups them; see PARTS).
  const label = (n) => { let i = fb.labels.indexOf(n); if (i < 0) { i = fb.labels.length; fb.labels.push(n); } return i; };
  const wrap = (o, k, n) => {
    const f = o && o[k];
    if (typeof f !== 'function' || f.__fbWrapped) return;
    const i = label(n);
    const w = function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { fb.T[i] += performance.now() - t; } };
    w.__fbWrapped = true;
    o[k] = w;
  };
  g.systems.forEach((sys, i) => { const n = sys.name || 'system' + i; wrap(sys, 'fixedUpdate', 'step:' + n); wrap(sys, 'render', 'draw:' + n); });
  wrap(g.hud, 'update', 'hud');
  wrap(g.renderer.shadowMap, 'render', 'shadows');
  wrap(g.renderer, 'render', 'renderer');
  if (g.renderFrame) wrap(g, 'renderFrame', 'renderFrame');
  let lp = 0, lt = 0, ld = 0;
  const prev = g.onDrawn;
  g.onDrawn = function () {
    if (prev) prev.call(this);
    if (!fb.on) return;
    const v = g.player.vehicle, m = v && v.mesh, inp = g.input, ce = g.camera.matrixWorld.elements;
    fb.frames.push({
      ts: fb.vt, gt: g.time,
      inSteer: inp.steer, inThr: inp.throttle,
      vSteer: v ? v.steer : 0, vThr: v ? v.throttle : 0, speed: v ? v.speed : 0, yawRate: v ? v.yawRate : 0,
      mx: m ? m.position.x : 0, mz: m ? m.position.z : 0, myaw: m ? m.rotation.y : 0,
      cx: ce[12], cz: ce[14], camYaw: Math.atan2(ce[8], ce[10]),
      aRpm: g.audio && g.audio.debug ? g.audio.debug.rpm || 0 : 0,
      run: fb.runMs, wall: performance.now(),
      phys: probe.physics - lp, tiles: probe.tiles - lt, draw: probe.draw - ld,
      heap: performance.memory ? performance.memory.usedJSHeapSize : 0,
    });
    lp = probe.physics; lt = probe.tiles; ld = probe.draw;
  };
  // ?autostart skips the Start tap that unlocks the sound: unlock it here
  // (the browser runs with autoplay allowed).
  if (g.audio && g.audio.unlock) g.audio.unlock();
  const c = g.city, p = g.player;
  let best = null, bd = Infinity;
  for (const e of c.edges || []) {
    if (!(e.length >= 120) || e.bridge || e.causeway) continue;
    const a = c.nodes[e.a], b = c.nodes[e.b];
    const d = Math.hypot((a.x + b.x) / 2 - p.x, (a.z + b.z) / 2 - p.z);
    if (d < bd) { bd = d; best = e; }
  }
  if (!best) return { error: 'no street' };
  const a = c.nodes[best.a], b = c.nodes[best.b];
  const h = Math.atan2(b.z - a.z, b.x - a.x);
  fb.street = { x: a.x + Math.cos(h) * 15, z: a.z + Math.sin(h) * 15, h, len: best.length };
  const why = g.teleportPlayer(fb.street.x, fb.street.z);
  const v = g.player.vehicle;
  if (v) { fb.street.x = v.x; fb.street.z = v.z; }
  return { street: fb.street, why, veh: v && v.spec.id, quality: g.quality };
}

// Put the car back at the street's start, facing down it, at `speed`.
function resetCar(speed) {
  const g = window.__rw, fb = window.__fb, v = g.player.vehicle, s = fb.street;
  if (!v) return false;
  v.x = v.px = s.x; v.z = v.pz = s.z;
  v.heading = v.pheading = s.h;
  v.vx = Math.cos(s.h) * speed; v.vz = Math.sin(s.h) * speed; v.speed = speed;
  v.yawRate = 0; v.steer = 0; v.asleep = false;
  if (speed === 0) { v.gear = 1; v.shiftT = 0; v.sinceShift = 1; }
  for (const o of g.vehicles) if (o !== v && !o.removed && Math.hypot(o.x - s.x, o.z - s.z) < 250) { o.x += 2000; o.px = o.x; }
  if (g.snapCam) g.snapCam();
  return true;
}

// ---------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------
async function main() {
  const HZ = Number(arg('hz', 120));
  const TRIALS = Number(arg('trials', 12));
  const PACE = Number(arg('pace', 600));
  const MISS = Number(arg('miss', 0.08));
  const OUT = resolve(arg('out', 'build/feel-bench'));
  const LABEL = arg('label', 'build');
  const ALLOC_BUILD = process.argv.includes('--alloc') || process.argv.includes('--profile');
  let chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
  }
  const { buildGame, serve } = await import('./build.mjs');
  let dir = arg('dist', '');
  if (!dir) {
    await buildGame(ALLOC_BUILD ? { minify: false, prod: true } : {});
    dir = join(process.cwd(), 'dist');
  }
  const server = await serve(0, resolve(dir));
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(initScript);
  // --quality: the saved setting before the page loads (0.75 Low, 1 Normal, 1.25 High).
  const QUALITY = arg('quality', '');
  // --people v2: the People v2 lab style (core/peoplestyle.js), for a before and after.
  if (arg('people', '') === 'v2') await page.addInitScript(() => { globalThis.__pjPeopleV2 = true; });
  if (QUALITY) await page.addInitScript((q) => { try { localStorage.setItem('rustwater.save.v1', JSON.stringify({ settings: { quality: q, qualityBenchmarked: true, qualityChosen: true } })); } catch { /* none */ } }, Number(QUALITY));
  await page.goto(`http://127.0.0.1:${server.address().port}/?autostart`);
  await page.waitForFunction(() => window.__rw && window.__rw.loop.running && window.__rw.player.vehicle, null, { timeout: 120000 });
  await page.waitForTimeout(3000);
  const where = await page.evaluate(install);
  if (where.error) throw new Error(where.error);
  await page.waitForTimeout(3000);
  // The engine sound is built after the unlock, which takes several seconds
  // (9 s on a plain container, longer on a busy runner). Until it is ready
  // its revs read nothing, and a trial run then can only "miss": run
  // 52042918627 read that as 12 of 12 late engine sounds. Wait for it, with a
  // limit, and say in the report whether the probe was live.
  const tAudio = Date.now();
  const audioReady = await page.waitForFunction(() => { const a = window.__rw.audio; return !!(a && a.debug && a.debug.ready && a.debug.rpm > 0); }, null, { timeout: 90000, polling: 250 }).then(() => true, () => false);
  const audioProbe = { ready: audioReady, waitedMs: Date.now() - tAudio, unavailable: 0 };
  const cdp = await page.context().newCDPSession(page);
  // The bench's clock from here: virtual refreshes at HZ.
  await page.evaluate(() => { const fb = window.__fb; fb.manual = true; fb.vt = performance.now(); });
  const IV = 1000 / HZ;
  const pump = (n) => page.evaluate(([k, iv]) => { const fb = window.__fb; for (let i = 0; i < k; i++) fb.pump(fb.vt + iv); return fb.frames.length; }, [n, IV]);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1 })) });
  const rect = (sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; }, sel);
  const take = () => page.evaluate(() => { const fb = window.__fb; const out = { ev: fb.ev, frames: fb.frames }; fb.ev = []; fb.frames = []; return out; });
  const on = (x) => page.evaluate((b) => { window.__fb.on = b; }, x);
  const gas = await rect('.rw-touch .rw-gas');
  const wheel = await rect('.rw-touch .rw-wheel');
  await pump(HZ);
  // ms from the refresh before the touch to the first drawn frame showing it.
  const ms = (rows, i0, i) => (i < 0 ? NaN : Math.round(rows[i].ts - rows[Math.max(0, i0 - 1)].ts));

  // --- throttle: from standing, GAS pressed ---
  const thr = { toInput: [], toSim: [], toEngineSound: [], toMoved: [], to1ms: [], to10ms: [] };
  for (let i = 0; i < TRIALS; i++) {
    await page.evaluate(resetCar, 0);
    await pump(Math.round(HZ * 0.5));
    await take();
    await on(true);
    await pump(2 + (i % 3));
    await touch('touchStart', [[gas.x, gas.y]]);
    await pump(Math.round(HZ * 3));
    await touch('touchEnd', []);
    await on(false);
    const r = await take();
    const ev = r.ev.find((e) => e.t === 'touchstart');
    if (!ev) continue;
    const F = r.frames, i0 = ev.frame, f0 = F[Math.max(0, i0 - 1)];
    thr.toInput.push(ms(F, i0, firstFrom(F, i0, (f) => f.inThr > 0)));
    thr.toSim.push(ms(F, i0, firstFrom(F, i0, (f) => f.vThr > 0)));
    // The engine sound's own revs (systems/audio.js) rising: what the ear
    // gets one audio ramp and the device's output latency later.
    // No revs before the touch means the probe was not live in this trial:
    // counted as unavailable, never as a late or missing sound.
    if (f0.aRpm > 0) thr.toEngineSound.push(ms(F, i0, firstFrom(F, i0, (f) => f.aRpm > f0.aRpm + 0.03)));
    else audioProbe.unavailable++;
    thr.toMoved.push(ms(F, i0, firstFrom(F, i0, (f) => Math.hypot(f.mx - f0.mx, f.mz - f0.mz) > 0.02)));
    thr.to1ms.push(ms(F, i0, firstFrom(F, i0, (f) => f.speed > 1)));
    thr.to10ms.push(ms(F, i0, firstFrom(F, i0, (f) => f.speed > 10)));
  }

  // --- steering: at 15 m/s with GAS held, a quarter turn of the wheel ---
  const st = { toInput: [], toSim: [], toCarYaw: [], toCamYaw: [], toHalfTurn: [], camLagDeg: [] };
  const R = wheel.w * 0.38;
  const at = (deg) => [wheel.x + Math.cos((deg * Math.PI) / 180) * R, wheel.y + Math.sin((deg * Math.PI) / 180) * R];
  for (let i = 0; i < TRIALS; i++) {
    await page.evaluate(resetCar, 15);
    await touch('touchStart', [[gas.x, gas.y]]);
    await pump(Math.round(HZ * 0.4));
    await take();
    await on(true);
    await pump(2 + (i % 3));
    await touch('touchStart', [[gas.x, gas.y], at(-90)]);
    await pump(1);
    // The thumb sweeps a quarter turn over about 60 ms, a move a refresh.
    const n = Math.max(2, Math.round(0.06 * HZ));
    for (let k = 1; k <= n; k++) {
      await touch('touchMove', [[gas.x, gas.y], at(-90 + (90 * k) / n)]);
      await pump(1);
    }
    await pump(Math.round(HZ * 1.2));
    await touch('touchEnd', []);
    await on(false);
    const r = await take();
    const s0 = r.ev.findIndex((e, k) => e.t === 'touchstart' && k > 0);
    const ev = r.ev.slice(s0 + 1).find((e) => e.t === 'touchmove');
    if (!ev) continue;
    const F = r.frames, i0 = ev.frame, f0 = F[Math.max(0, i0 - 1)];
    const dyaw = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    st.toInput.push(ms(F, i0, firstFrom(F, i0, (f) => Math.abs(f.inSteer) > 0.05)));
    st.toSim.push(ms(F, i0, firstFrom(F, i0, (f) => Math.abs(f.vSteer) > 0.05)));
    st.toCarYaw.push(ms(F, i0, firstFrom(F, i0, (f) => dyaw(f.myaw, f0.myaw) > 0.004)));
    st.toCamYaw.push(ms(F, i0, firstFrom(F, i0, (f) => dyaw(f.camYaw, f0.camYaw) > 0.004)));
    // The view behind the car: the camera's turn against the car's (ms
    // for the camera to have turned half as far as the car has, 0.3 s on).
    const k3 = Math.min(F.length - 1, i0 + Math.round(HZ * 0.3) / (HZ > 60 && where.quality <= 1 ? 2 : 1));
    st.camLagDeg.push(Math.round((dyaw(F[k3].myaw, f0.myaw) - dyaw(F[k3].camYaw, f0.camYaw)) * 573) / 10);
    const peak = Math.max(...F.slice(i0).map((f) => Math.abs(f.yawRate)));
    st.toHalfTurn.push(ms(F, i0, firstFrom(F, i0, (f) => Math.abs(f.yawRate) > peak * 0.5)));
  }

  // --- smoothness: a steady 20 m/s down the street, the refresh missing a share ---
  const SPEED = 20;
  await touch('touchStart', [[gas.x, gas.y]]);
  const ALLOC = process.argv.includes('--alloc');
  if (ALLOC) {
    await cdp.send('HeapProfiler.enable');
    await cdp.send('HeapProfiler.startSampling', { samplingInterval: 8192, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  }
  const train = vsyncTrain(PACE * 3, HZ, MISS, 7);
  const rows = [];
  let ti = 0;
  while (rows.length < PACE && ti < train.length) {
    await page.evaluate(resetCar, SPEED);
    await pump(3);
    await on(true);
    const chunk = train.slice(ti, ti + Math.round(HZ * 3));
    ti += chunk.length;
    await page.evaluate(([ivs, sp]) => {
      const fb = window.__fb, v = window.__rw.player.vehicle;
      for (const d of ivs) {
        // The speed held steady: the measure is the drawing, not the engine.
        v.vx = Math.cos(v.heading) * sp; v.vz = Math.sin(v.heading) * sp;
        fb.pump(fb.vt + d);
      }
    }, [chunk, SPEED]);
    await on(false);
    const r = await take();
    rows.push(...r.frames.slice(3));
  }
  await touch('touchEnd', []);
  const smooth = smoothStats(rows, SPEED);
  let alloc = null;
  if (ALLOC) {
    const { profile } = await cdp.send('HeapProfiler.stopSampling');
    const by = new Map();
    const walk = (n) => {
      const f = n.callFrame, k = `${f.functionName || '(anon)'} ${(f.url || '').split('/').pop()}:${f.lineNumber + 1}`;
      by.set(k, (by.get(k) || 0) + n.selfSize);
      for (const c of n.children || []) walk(c);
    };
    walk(profile.head);
    const frames = Math.max(1, rows.length);
    alloc = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, b]) => ({ fn: k, kbPerFrame: Math.round(b / frames / 102.4) / 10 }));
  }
  if (process.env.FB_DUMP) await writeFile(process.env.FB_DUMP, JSON.stringify(rows));
  const cost = { physMs: summary(rows.map((f) => f.phys)), drawMs: summary(rows.map((f) => f.draw)), tilesMs: summary(rows.map((f) => f.tiles)) };

  // --- real time: the browser's own refresh, draw calls stubbed, at 1x and
  // a 4x slower CPU (a mid-range phone stand-in): game time against wall
  // time, frame times, heap growth and collections while driving.
  const realtime = {};
  for (const rate of (arg('realtime', '1,4') || '').split(',').filter(Boolean).map(Number)) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    await page.evaluate(resetCar, SPEED);
    // A 60 Hz refresh from a timer on the page's real clock: the headless
    // compositor's own refresh (software raster) would set the pace instead
    // of the game's main-thread work, which is what this measures.
    await page.evaluate(() => {
      const fb = window.__fb;
      const tick = () => { fb.pump(performance.now()); fb.timer = setTimeout(tick, Math.max(0, 16.667 - (performance.now() - fb.vt))); };
      tick();
    });
    await touch('touchStart', [[gas.x, gas.y]]);
    await new Promise((r) => setTimeout(r, 1000));
    await take();
    await page.evaluate(() => { window.__fb.parts = []; window.__fb.partsOn = true; });
    const traceDone = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
    await cdp.send('Tracing.start', { traceConfig: { includedCategories: ['disabled-by-default-v8.gc', 'v8', '__metadata'] }, transferMode: 'ReturnAsStream' });
    const PROFILE = process.argv.includes('--profile');
    if (PROFILE) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
    const tTrace = Date.now();
    await on(true);
    const R2 = [];
    for (let k = 0; k < 4; k++) {
      await new Promise((r) => setTimeout(r, 2500));
      await page.evaluate(resetCar, SPEED);
      R2.push(...(await take()).frames.slice(4));
    }
    await on(false);
    const traceS = (Date.now() - tTrace) / 1000;
    let hot = null;
    if (PROFILE) {
      const { profile: pr } = await cdp.send('Profiler.stop');
      const cnt = new Map();
      pr.samples.forEach((id, i) => cnt.set(id, (cnt.get(id) || 0) + (pr.timeDeltas[i] || 0)));
      const self = new Map();
      for (const n of pr.nodes) {
        const f = n.callFrame, k = `${f.functionName || '(anon)'} ${(f.url || '').split('/').pop()}:${f.lineNumber + 1}`;
        self.set(k, (self.get(k) || 0) + (cnt.get(n.id) || 0));
      }
      const busy = [...self.entries()].filter(([k]) => !/^\((idle|program)\)/.test(k)).reduce((a, [, v]) => a + v, 0) || 1;
      hot = [...self.entries()].filter(([k]) => !/^\((idle|program)\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, v]) => ({ fn: k, pct: Math.round((v / busy) * 1000) / 10 }));
    }
    await cdp.send('Tracing.end');
    const { stream } = await traceDone;
    let txt = '';
    for (;;) { const c = await cdp.send('IO.read', { handle: stream, size: 1 << 20 }); txt += c.base64Encoded ? Buffer.from(c.data, 'base64').toString() : c.data; if (c.eof) break; }
    await cdp.send('IO.close', { handle: stream });
    let events = [];
    try { const j = JSON.parse(txt); events = Array.isArray(j) ? j : j.traceEvents || []; } catch { /* no trace */ }
    const P = await page.evaluate(() => { const fb = window.__fb; fb.partsOn = false; const out = { rows: fb.parts, labels: fb.labels.slice() }; fb.parts = []; return out; });
    await touch('touchEnd', []);
    await page.evaluate(() => clearTimeout(window.__fb.timer));
    realtime['x' + rate] = { ...realStats(R2), parts: partStats(P.rows, P.labels), top: topLabels(P.rows, P.labels), gc: gcFromTrace(events, traceS), hot };
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

  const audio = await page.evaluate(() => window.__fb.ctx.map(({ ctx, opts }) => ({ hint: opts && opts.latencyHint, state: ctx.state, rate: ctx.sampleRate, baseMs: Math.round((ctx.baseLatency || 0) * 10000) / 10, outputMs: Math.round((ctx.outputLatency || 0) * 10000) / 10 })));
  const report = {
    label: LABEL, hz: HZ, trials: TRIALS, refreshMs: Math.round(IV * 10) / 10, street: where.street, vehicle: where.veh, quality: where.quality,
    throttle: Object.fromEntries(Object.entries(thr).map(([k, v]) => [k, summary(v)])),
    // toEngineSound counts only trials where the engine sound was running; `unavailable` trials say nothing about lag.
    audioProbe,
    steering: Object.fromEntries(Object.entries(st).map(([k, v]) => [k, summary(v)])),
    smooth, cost, realtime, alloc, audio, errors: errors.slice(0, 5),
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(join(OUT, `report-${LABEL}-${HZ}hz.json`), JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report));
  await browser.close();
  server.close();
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
