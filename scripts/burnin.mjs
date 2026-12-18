// Burn-in (owner: "Do burn-in testing with different screen resolutions,
// driving overnight, and testing to see how the game performs and make sure
// there's no glitches or flaking"). One headless Chromium page per profile
// (a screen size and pixel ratio, a graphics tier, a time of day, a weather)
// plays the real game for a requested number of game minutes under a scripted
// driver: city driving, fast straight runs, the Ocean Drive kicker, a police
// chase to Busted, a boat and a helicopter, a shop walked into and out of,
// pause and resume, the map, photo mode, the phone, a walk on foot, RESPAWN,
// a window resize or a turn of the phone, and (on the story profiles) a new
// game from the title's Play button through A1, A2 and A3.
//
// Nothing here runs on the wall clock: the page's frame loop is held, the
// harness steps the game in fixed 1/60 s steps under a seeded list of frame
// lengths (a minute as a 120 Hz phone gives them, a minute as a 60 Hz one,
// with a few long frames, the game's own rule for steps per frame), and the
// game's own clock reads (street tile time slices, route search slices) get
// a counted clock that moves a fixed amount per read. So a profile with the
// same seed plays the same game every time, and a failure can be played
// again. Real time is only measured (frame and step cost), never acted on.
// Every `real`th frame is really drawn by WebGL (software here, far slower
// than a phone: its time is reported apart); the others run all of a frame
// but the GPU work.
//
// Recorded per profile (docs/seen/burnin/<profile>.json, table in
// docs/BURNIN.md): JavaScript time per frame (median, p95, p99, worst),
// steps over 12 ms, draw calls, triangles, shader programs, JS heap growth
// per game hour after the warm-up, page and console errors, the longest
// time the player's car sat wedged with the gas held, camera jumps over 1 ft,
// cars in the air or under the ground, street tiles shown late, pictures
// that change with a 2 cm camera move (z-fighting), UI left open, UI outside
// the screen, and a save, reload and Continue at the end.
//
// usage: node scripts/burnin.mjs --profile=<name> [--minutes=10] [--seed=20261208] [--label=x]
//          [--real=N] [--no-build] [--dist=<built folder>] [--dev] [--heap-sites=<from game minute>] [--legs=city,kicker] [--no-story]
//          [--throttle=4] [--vq=0] [--map=south-beach]
//        node scripts/burnin.mjs --all [--jobs=2] [--minutes=10]     the short pass over every profile
//        node scripts/burnin.mjs --soaks [--jobs=2]                  the long soaks
//        node scripts/burnin.mjs --list | --summary
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'docs/seen/burnin');
const SAVE_KEY = 'rustwater.save.v1';

// ---- the matrix ------------------------------------------------------------------
const P = (name, w, h, dpr, tier, hour, weather, extra = {}) => ({ name, w, h, dpr, tier, hour, weather, touch: true, story: false, ...extra });
/** hour: a fixed clock (13 day, 23 night) or 'live'; weather: 'clear', 'rain' or 'live'. */
export const PROFILES = [
  // The owner's phone (Galaxy S24 Ultra, Chrome, landscape): 986x443 CSS pixels at 2.44.
  P('s24u-normal-day-clear', 986, 443, 2.44, 'Normal', 13, 'clear', { story: true }),
  P('s24u-high-night-rain', 986, 443, 2.44, 'High', 23, 'rain'),
  P('s24u-low-day-rain', 986, 443, 2.44, 'Low', 13, 'rain', { story: true }),
  P('p780-normal-night-clear', 780, 360, 1, 'Normal', 23, 'clear', { story: true }),
  P('p780-low-night-rain', 780, 360, 3, 'Low', 23, 'rain'),
  P('p915-high-day-clear', 915, 412, 1, 'High', 13, 'clear', { story: true }),
  P('p915-normal-day-rain', 915, 412, 2.625, 'Normal', 13, 'rain'),
  P('p1080-high-night-clear', 1080, 480, 1, 'High', 23, 'clear'),
  P('p640-low-day-clear', 640, 360, 1, 'Low', 13, 'clear'),
  P('p690-normal-night-rain', 690, 280, 1, 'Normal', 23, 'rain'),
  P('tablet-high-day-rain', 1280, 800, 1, 'High', 13, 'rain'),
  P('tablet-normal-night-clear', 1280, 800, 1, 'Normal', 23, 'clear'),
  P('desktop-high-day-clear', 1920, 1080, 1, 'High', 13, 'clear', { touch: false }),
  P('desktop-low-night-rain', 1920, 1080, 1, 'Low', 23, 'rain', { touch: false }),
  // A phone held upright: the rotate cover, then turned sideways and back while playing.
  P('portrait-normal-day-clear', 412, 915, 1, 'Normal', 13, 'clear', { portrait: true }),
  // The long soaks: the clock and the weather run by themselves.
  P('soak-s24u-normal-live', 986, 443, 2.44, 'Normal', 'live', 'live', { story: true, soak: true, minutes: 120 }),
  P('soak-p780-low-live', 780, 360, 3, 'Low', 'live', 'live', { story: true, soak: true, minutes: 120 }),
  P('soak-desktop-high-live', 1920, 1080, 1, 'High', 'live', 'live', { touch: false, soak: true, minutes: 60 }),
  P('soak-tablet-normal-night-rain', 1280, 800, 1, 'Normal', 23, 'rain', { soak: true, minutes: 90 }),
];
const QUALITY = { Low: 0.75, Normal: 1, High: 1.25 };

/** What fails a profile. Never loosened to pass a run: a failure is a finding. */
export const LIMITS = Object.freeze({
  programs: 60, // shader programs (docs/PERF.md; the street runs 58)
  heapMbPerHour: 20, // JS heap growth per game hour after the warm-up
  heapMinMinutes: 30, // shorter runs report the slope but only warn (a tile cache still filling reads as growth)
  wedgeS: 2, // s the player's car may sit still with the gas held
  frameMs: 100, // a frame's JavaScript outside loads
  camJumpM: 0.3048, // 1 ft between two drawn frames
});

// ---- pure helpers (test/burnin.test.js) ------------------------------------------
/** Least squares slope of [[gameMinute, MB], ...] after `warmup` minutes, in MB per game hour (null under 4 samples). */
export function heapSlope(samples, warmup = 3) {
  const s = samples.filter((q) => q[0] >= warmup);
  if (s.length < 4) return null;
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const [x, y] of s) { sx += x; sy += y; sxx += x * x; sxy += x * y; }
  const n = s.length, den = n * sxx - sx * sx;
  if (!den) return null;
  return ((n * sxy - sx * sy) / den) * 60;
}

/** The value at quantile q of a histogram (counts per `binMs`, the last bin holds everything above). */
export function histQuantile(hist, binMs, q) {
  let total = 0;
  for (let i = 0; i < hist.length; i++) total += hist[i];
  if (!total) return 0;
  let acc = 0;
  const want = total * q;
  for (let i = 0; i < hist.length; i++) {
    acc += hist[i];
    if (acc >= want) return (i + 1) * binMs;
  }
  return hist.length * binMs;
}

/** Warm-up minutes of a run: three, or a quarter of a long one. */
export const warmupOf = (minutes) => Math.max(3, Math.round(minutes * 0.25));

/** { fails: [...], warns: [...] } of a profile's numbers. */
export function judge(res) {
  const n = res.numbers || {}, fails = [], warns = [];
  const f = (ok, text) => { if (!ok) fails.push(text); };
  const w = (ok, text) => { if (!ok) warns.push(text); };
  f(!res.crashed, 'the run did not finish: ' + (res.crashed || ''));
  f((n.pageErrors || 0) === 0, `${n.pageErrors} page or console errors`);
  f((n.gameErrors || 0) === 0, `${n.gameErrors} errors caught by the game's own log`);
  f((n.programsMax || 0) <= LIMITS.programs, `${n.programsMax} shader programs (cap ${LIMITS.programs})`);
  if (n.heapMbPerHour !== null && n.heapMbPerHour !== undefined) {
    const over = n.heapMbPerHour > LIMITS.heapMbPerHour;
    if ((n.gameMinutes || 0) >= LIMITS.heapMinMinutes) f(!over, `heap grows ${n.heapMbPerHour} MB per game hour (limit ${LIMITS.heapMbPerHour})`);
    else w(!over, `heap grew at ${n.heapMbPerHour} MB per game hour over a short run (limit ${LIMITS.heapMbPerHour} applies from ${LIMITS.heapMinMinutes} minutes)`);
  }
  f((n.camJumps || 0) === 0, `${n.camJumps} camera jumps over 1 ft (worst ${n.camJumpWorstM} m)`);
  w((n.camEasedLong || 0) === 0, `${n.camEasedLong} long frames in which the camera's eased pull-in covered over 1 ft`);
  f((n.recorderCameraJumps || 0) === 0, `${n.recorderCameraJumps} camera jumps in the flight recorder`);
  f((n.wedgeMaxS || 0) <= LIMITS.wedgeS, `car wedged ${n.wedgeMaxS} s with the gas held (limit ${LIMITS.wedgeS})`);
  f((n.framesOver100 || 0) === 0, `${n.framesOver100} frames over ${LIMITS.frameMs} ms of JavaScript outside loads (worst ${n.frameMsMax})`);
  f((n.glitches || 0) === 0, `${n.glitches} glitches (a car in the air or under the ground, a bad number, inside a building)`);
  f((n.uiStuck || 0) === 0, `${n.uiStuck} times a screen stayed open or the game stayed paused`);
  f(n.saveRoundTrip !== 0, 'save, reload and Continue did not bring the game back as it was');
  w((n.lateCompiles || 0) === 0, `${n.lateCompiles} shader programs compiled after the warm-up`);
  w((n.tilesLate || 0) === 0, `${n.tilesLate} street tiles first shown near the camera`);
  w((n.carPops || 0) === 0, `${n.carPops} cars appeared in view inside 60 m`);
  w((n.simJumps || 0) === 0, `${n.simJumps} steps where the car moved further than its speed`);
  w((n.flickerMaxPct || 0) <= 0.05, `${n.flickerMaxPct} % of the picture changed in patches with a 2 cm camera move (z-fighting)`);
  w((n.uiOutside || 0) === 0, `${n.uiOutside} UI parts outside the screen`);
  w((n.uiSmall || 0) === 0, `${n.uiSmall} touch targets under 48 px`);
  w((n.uiMustFitScrolls || 0) === 0, `${n.uiMustFitScrolls} pages that must fit scroll`);
  w((n.trafficStalled || 0) === 0, `${n.trafficStalled} traffic cars stood still for a minute`);
  w((n.legFails || 0) === 0, `${n.legFails} legs the driver could not play`);
  w((n.recorderJumps || 0) === 0, `${n.recorderJumps} car jumps in the flight recorder`);
  w(n.storyDone === undefined || n.storyDone === 3, `story: ${n.storyDone} of 3 missions finished`);
  return { fails, warns };
}

const fx = (v, d = 1) => (v === null || v === undefined || Number.isNaN(v) ? 'n/a' : Number(v).toFixed(d));
/** The table of docs/BURNIN.md. */
export function summaryMarkdown(results) {
  const L = [];
  L.push('| profile | screen | tier | time, weather | game min | JS ms per frame p50 / p95 / p99 / worst | frames a second the JS allows (p95) | steps over 12 ms | worst step ms | draw calls max | triangles max | programs max | heap MB per game hour | errors | wedged s | camera jumps | glitches | UI outside | save and reload | result |');
  L.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const r of results) {
    const n = r.numbers || {}, p = r.profile || {};
    const verdict = r.fails && r.fails.length ? 'FAIL (' + r.fails.length + ')' : r.warns && r.warns.length ? 'pass, ' + r.warns.length + ' notes' : 'pass';
    L.push(`| ${p.name} | ${p.w}x${p.h} at ${p.dpr} | ${p.tier} | ${p.hour === 'live' ? 'live' : p.hour + ':00'}, ${p.weather} | ${fx(n.gameMinutes)} | ${fx(n.frameMsP50, 2)} / ${fx(n.frameMsP95, 2)} / ${fx(n.frameMsP99, 2)} / ${fx(n.frameMsMax)} | ${n.frameMsP95 ? Math.round(1000 / n.frameMsP95) : 'n/a'} | ${n.stepsOver12 ?? 'n/a'} | ${fx(n.stepMsMax)} | ${n.callsMax ?? 'n/a'} | ${n.trianglesMax ?? 'n/a'} | ${n.programsMax ?? 'n/a'} | ${fx(n.heapMbPerHour)} | ${(n.pageErrors || 0) + (n.gameErrors || 0)} | ${fx(n.wedgeMaxS)} | ${(n.camJumps || 0) + (n.recorderCameraJumps || 0)} | ${n.glitches ?? 'n/a'} | ${n.uiOutside ?? 'n/a'} | ${n.saveRoundTrip === 1 ? 'ok' : n.saveRoundTrip === 0 ? 'FAIL' : 'n/a'} | ${verdict} |`);
  }
  return L.join('\n');
}

// ---- in the page: before the game loads --------------------------------------------
// Holds the game's own frame loop (the first requestAnimationFrame asked for
// once the loop runs is the loop's: it is kept and never called, so no step
// runs that the harness did not ask for), fixes the calendar, and puts the
// saved settings in place on the first load only.
function initScript([key, save, t0]) {
  window.__realNow = performance.now.bind(performance);
  const raf = window.requestAnimationFrame.bind(window);
  let held = false;
  window.requestAnimationFrame = (cb) => {
    const g = window.__rw;
    if (!held && !window.__rafFree && g && g.loop && g.loop.running) { held = true; window.__rafHeld = cb; return 0; }
    return raf(cb);
  };
  try {
    if (sessionStorage.getItem('biFree')) window.__rafFree = true;
    if (!sessionStorage.getItem('biInit')) { sessionStorage.setItem('biInit', '1'); localStorage.setItem(key, save); }
  } catch { /* no storage */ }
  // The calendar: a fixed day (daily picks are date seeded).
  const RealDate = Date;
  window.__biDate = t0;
  class FixedDate extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(window.__biDate); }
    static now() { return window.__biDate; }
  }
  window.Date = FixedDate;
}

// ---- in the page: the harness -------------------------------------------------------
function pageInstall(cfg) {
  const g = window.__rw, c = g.city, N = c.nodes, E = c.edges, cam = g.camera;
  const RN = window.__realNow || performance.now.bind(performance);
  const STEP = 1 / 60, KEEP = 0.999999, MAXS = cfg.maxSteps || 3;
  g.loop.stop();
  for (const k of ['car', 'foot', 'boat', 'plane', 'heli', 'first', 'stores', 'mapkey']) g.progress.medals['hint_' + k] = 'bronze';
  if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
  // The counted clock: every read moves it `vq` ms (the game's time slices then hold a counted amount of work).
  let vnow = RN();
  if (cfg.vq > 0) performance.now = () => (vnow += cfg.vq);
  const el = g.renderer.domElement;
  const px = el.width * el.height;
  const real = cfg.real > 0 ? cfg.real : Math.max(24, Math.min(360, Math.round((24 * px) / 280800)));
  const HB = 0.25, HN = 800; // frame histogram: 0.25 ms bins to 200 ms
  const B = (window.__bi = {
    cfg, real, steps: 0, frames: 0, realFrames: 0, acc: 0, fdt: 0, fsteps: 0, fwork: 0, seed: cfg.seed >>> 0, legSeed: (cfg.seed ^ 0x9e3779b9) >>> 0,
    hist: new Uint32Array(HN), glHist: new Uint32Array(400), stepHist: new Uint32Array(HN),
    over: { f16: 0, f33: 0, f50: 0, f100: 0, s8: 0, s12: 0 }, worstFrames: [], worstSteps: [], frameMax: 0, stepMax: 0, workSum: 0, workN: 0, stepSum: 0,
    callsMax: 0, trisMax: 0, callsSum: 0, trisSum: 0, programs: 0, programsStart: 0,
    quietF: 60, loadUntil: 600, leg: 'start', notes: {}, counts: {}, caught: [], heap: [], legLog: [],
    wedge: 0, wedgeMax: 0, wedgeAt: null, air: 0, inB: 0, walkB: 0, prevGap: -1, prevCy: 0, prevH: 0, lastHit: -999, lastTele: -999,
    px: 0, pz: 0, psp: 0, pv: null, meters: 0, tileShown: new Map(), seenCar: new WeakSet(), still: new WeakMap(), flagged: new WeakSet(),
    yOff: 0, flickerMax: 0, flickerEdgeMax: 0, flickerSum: 0, flickerN: 0, streamMs: new Uint32Array(200), story: { done: {}, start: {}, cuts: [] }, recJumps: {}, uiStuck: 0,
    sysNames: ['core'], sysMs: [0], forceReal: false, maxSp: 0, modes: {},
  });
  const rnd = () => (B.seed = (Math.imul(B.seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  B.rnd2 = () => (B.legSeed = (Math.imul(B.legSeed, 1664525) + 1013904223) >>> 0) / 4294967296;
  // Frame lengths as a phone gives them (scripts/seen/hunt.mjs): a minute at 120 Hz, a minute at 60 Hz.
  const frameS = () => {
    const r = rnd(), fast = ((B.steps / 3600) | 0) % 2 === 0;
    if (fast) return (r < 0.004 ? 50 + rnd() * 40 : r < 0.02 ? 33.3 : r < 0.08 ? 16.7 : 8.33 + (rnd() - 0.5) * 2) / 1000;
    return (r < 0.03 ? 50 + rnd() * 40 : r < 0.15 ? 33.3 : r < 0.5 ? 16.7 + (rnd() - 0.5) * 4 : 16.7) / 1000;
  };
  B.fdt = frameS(); B.acc = B.fdt;
  const keep = (where, e) => { if (B.caught.length < 40) B.caught.push(where + ': ' + (e && e.stack ? String(e.stack).slice(0, 600) : String(e))); B.counts.caught = (B.counts.caught || 0) + 1; };
  const gameS = () => +(B.steps / 60).toFixed(1);
  const here = () => { const p = g.player; return { t: gameS(), leg: B.leg, x: Math.round(p.x), z: Math.round(p.z), mode: p.mode }; };
  /** A finding: counted, the first 12 and the largest 12 of each kind kept. */
  const note = (kind, value, extra) => {
    B.counts[kind] = (B.counts[kind] || 0) + 1;
    const list = B.notes[kind] || (B.notes[kind] = []);
    const a = { value: +(+value).toFixed(3), ...here(), ...extra };
    if (list.length < 24) { list.push(a); return; }
    let low = 12;
    for (let k = 13; k < list.length; k++) if (list[k].value < list[low].value) low = k;
    if (a.value > list[low].value) list[low] = a;
  };
  B.note = note;
  B.quiet = (frames = 40) => { if (frames > B.quietF) B.quietF = frames; B.prevGap = -1; };
  B.load = (steps = 180) => { if (B.steps + steps > B.loadUntil) B.loadUntil = B.steps + steps; B.lastTele = B.steps; B.quiet(60); if (g.flight && g.flight.rec) g.flight.rec.tag(2); };

  // One input source for every driver (each bot call asked for a new one: the list grew for ever).
  const ZERO = { steer: 0, throttle: 0, brake: 0, handbrake: false, moveX: 0, moveY: 0, sprint: false, pitch: 0, boost: false };
  const src = (B.src = g.input.addSource({ ...ZERO }));
  g.input.addSource = (o) => { Object.assign(src, ZERO, o || {}); return src; };
  B.idle = () => { Object.assign(src, ZERO); };

  // The time of every system, so a long frame names its cause.
  const wrap = (s, fn, idx) => {
    const f = s[fn];
    if (typeof f !== 'function') return;
    s[fn] = function (a, b) { const t = RN(); try { return f.call(this, a, b); } finally { B.sysMs[idx] += RN() - t; } };
  };
  g.systems.forEach((s) => { const idx = B.sysNames.push(s.name || '?') - 1; B.sysMs.push(0); wrap(s, 'fixedUpdate', idx); wrap(s, 'always', idx); wrap(s, 'render', idx); });
  const st = g.cityMesh && g.cityMesh.userData.stream;
  let streamIdx = -1;
  if (st) { streamIdx = B.sysNames.push('stream') - 1; B.sysMs.push(0); wrap(st, 'update', streamIdx); }
  const topSys = () => { let top = 1; for (let k = 2; k < B.sysMs.length; k++) if (B.sysMs[k] > B.sysMs[top]) top = k; return B.sysNames[top] + ' ' + B.sysMs[top].toFixed(1); };

  // Events: what makes a camera move or a long frame expected.
  const ev = g.events;
  const mine = (v) => !!v && v === g.player.vehicle;
  ev.on('vehicleImpact', (v) => { if (mine(v)) { B.lastHit = B.steps; B.quiet(20); } });
  ev.on('vehicleCrash', (a, b) => { if (mine(a) || mine(b)) { B.lastHit = B.steps; B.quiet(20); } });
  ev.on('respawn', () => { B.load(120); });
  ev.on('mode', () => { B.quiet(40); B.lastTele = B.steps; });
  // The last events of the game (name, steps ago when read), for the notes on a jump.
  B.evNames = new Array(16).fill(''); B.evSteps = new Int32Array(16); B.evN = 0;
  { const emit0 = ev.emit; ev.emit = function (name, x, y, z) { if (name !== 'ui' && name !== 'progress') { const i = B.evN++ & 15; B.evNames[i] = name; B.evSteps[i] = B.steps; } return emit0.call(this, name, x, y, z); }; }
  // Where the player's craft stood after its own step (the pairs and the systems come after it),
  // so a sim jump says which part of the step moved it.
  B.ownX = 0; B.ownZ = 0;
  for (const k of Object.keys(g.kinds || {})) {
    const K = g.kinds[k], real = K && K.step;
    if (typeof real !== 'function') continue;
    K.step = function (veh, c, dt, w) { const r = real.call(this, veh, c, dt, w); if (veh === g.player.vehicle) { B.ownX = veh.x; B.ownZ = veh.z; } return r; };
  }
  // The craft within 9 m of the player's: what, how far, how fast, asleep, how many steps it has existed.
  B.around = (v) => {
    const out = [];
    for (let k = 0; k < g.vehicles.length && out.length < 5; k++) {
      const q = g.vehicles[k];
      if (q === v) continue;
      const dd = Math.hypot(q.x - v.x, q.z - v.z);
      if (dd < 9) out.push([(q.traffic ? 'traffic ' : q.parked ? 'parked ' : q.police ? 'police ' : '') + (q.spec ? q.spec.id : q.kind), +(q.x - v.x).toFixed(2), +(q.z - v.z).toFixed(2), +(q.heading || 0).toFixed(2), +(q.speed || 0).toFixed(1), q.asleep ? 'asleep' : 'awake', B.steps - (q.__biBorn || 0), +(q.y || 0).toFixed(2)]);
    }
    return out;
  };
  B.lastEvents = () => { const out = []; for (let k = 1; k <= 16; k++) { const i = (B.evN - k) & 15; if (B.evNames[i] && B.steps - B.evSteps[i] < 600) out.push(B.evNames[i] + ' -' + (B.steps - B.evSteps[i])); } return out; };
  ev.on('enter', () => { B.quiet(40); });
  ev.on('exit', () => { B.quiet(40); });
  ev.on('pause', () => { B.quiet(30); });
  ev.on('photoMode', () => { B.quiet(40); });
  ev.on('storyDone', (e) => { if (e && e.id) B.story.done[e.id] = { t: g.time, medal: e.medal || '' }; });
  ev.on('storyStart', (e) => { if (e && e.id) B.story.start[e.id] = g.time; });
  // A miss puts the player back at the last checkpoint: a cut, not a jump.
  for (const n of ['storyMiss', 'storyRetry']) ev.on(n, (e) => { B.counts[n] = (B.counts[n] || 0) + 1; B.quiet(90); B.lastTele = B.steps; if (B.story.cuts.length < 40) B.story.cuts.push({ what: n, t: gameS(), reason: (e && e.reason) || '', x: Math.round(g.player.x), z: Math.round(g.player.z) }); });
  ev.on('busted', () => { B.busted = (B.busted || 0) + 1; B.load(180); });

  const realRender = g.renderer.render, noop = () => {};
  const gl = g.renderer.getContext();
  const slots = g.peds ? g.peds.slots : [];
  const lateR = cfg.lateR;
  const inView = (x, y, z) => {
    const e = cam.matrixWorldInverse.elements, pe = cam.projectionMatrix.elements;
    const vx = e[0] * x + e[4] * y + e[8] * z + e[12], vy = e[1] * x + e[5] * y + e[9] * z + e[13], vz = e[2] * x + e[6] * y + e[10] * z + e[14];
    if (vz > -0.5) return false;
    return Math.abs((pe[0] * vx) / -vz) < 0.95 && Math.abs((pe[5] * vy) / -vz) < 0.95;
  };
  const busy = () => g.paused || (g.titleCam && g.titleCam.active) || (g.photoMode && g.photoMode.active) || (g.replay && g.replay.active) || (g.timeScale && g.timeScale !== 1) || (g.introReel && g.introReel.active);

  const PM = performance.memory || null;
  // A 2D canvas call that takes long by itself (the maps, the HUD): which call, on which canvas, from what picture.
  B.slowCanvas = [];
  for (const op of ['drawImage', 'fillText', 'strokeText', 'stroke', 'fill', 'getImageData', 'putImageData', 'clearRect', 'fillRect']) {
    const P = CanvasRenderingContext2D.prototype, real = P[op];
    P[op] = function (...a) {
      const t = RN();
      const r = real.apply(this, a);
      const ms = RN() - t;
      if (ms > 12) { B.counts.slowCanvas = (B.counts.slowCanvas || 0) + 1; if (B.slowCanvas.length < 40) B.slowCanvas.push({ op, ms: +ms.toFixed(1), on: (this.canvas.id || this.canvas.className || '') + ' ' + this.canvas.width + 'x' + this.canvas.height, from: a[0] && a[0].width ? a[0].width + 'x' + a[0].height : '', ...here() }); }
      return r;
    };
  }
  // Vertex and index data sent to the GPU, by drawn frame (a tile's first draw; render/realcity.js REVEAL).
  B.up = { bytes: 0, bufs: 0, maxKb: 0, maxBufs: 0, at: null, top: [] };
  if (typeof WebGL2RenderingContext !== 'undefined') {
    for (const op of ['bufferData', 'bufferSubData']) {
      const P = WebGL2RenderingContext.prototype, real = P[op];
      P[op] = function (...a) {
        const d = op === 'bufferData' ? a[1] : a[2];
        B.up.bytes += typeof d === 'number' ? d : d && d.byteLength ? d.byteLength : 0;
        B.up.bufs++;
        return real.apply(this, a);
      };
    }
  }
  // Textures: what is made (size and source, counted), what is freed, and who in the scene holds the new ones.
  B.tex = { made: {}, freed: 0, live: 0, seen: new Set(), owners: [], ownerCount: {} };
  if (typeof WebGL2RenderingContext !== 'undefined') {
    const P = WebGL2RenderingContext.prototype;
    const mk = P.createTexture, del = P.deleteTexture;
    P.createTexture = function () { B.tex.live++; return mk.call(this); };
    P.deleteTexture = function (t) { if (t) { B.tex.freed++; B.tex.live--; } return del.call(this, t); };
    for (const op of ['texImage2D', 'texStorage2D']) {
      const real = P[op];
      P[op] = function (...a) {
        const src = a[a.length - 1];
        const w = op === 'texStorage2D' ? a[3] : typeof a[3] === 'number' && typeof a[4] === 'number' ? a[3] : src && (src.width || src.videoWidth) || 0;
        const h = op === 'texStorage2D' ? a[4] : typeof a[3] === 'number' && typeof a[4] === 'number' ? a[4] : src && (src.height || src.videoHeight) || 0;
        const kind = op === 'texStorage2D' ? 'storage' : src && src.tagName ? src.tagName.toLowerCase() : src && src.constructor ? src.constructor.name : 'empty';
        const k = w + 'x' + h + ' ' + kind;
        B.tex.made[k] = (B.tex.made[k] || 0) + 1;
        return real.apply(this, a);
      };
    }
  }
  const TEX_KEYS = ['map', 'emissiveMap', 'alphaMap', 'normalMap', 'lightMap', 'aoMap', 'envMap', 'roughnessMap', 'metalnessMap', 'bumpMap', 'specularMap', 'gradientMap'];
  B.texCensus = () => {
    const T = B.tex; let inScene = 0;
    const tmp = new Set();
    g.scene.traverse((o) => {
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : null;
      if (!ms) return;
      for (const m of ms) {
        for (const k of TEX_KEYS) {
          const t = m[k];
          if (!t || !t.isTexture || tmp.has(t.uuid)) continue;
          tmp.add(t.uuid); inScene++;
          if (T.seen.has(t.uuid)) continue;
          T.seen.add(t.uuid);
          let p = o, path = '';
          for (let i = 0; i < 4 && p; i++, p = p.parent) path = (p.name || p.type) + (path ? '>' + path : '');
          const img = t.image || {};
          const key = path + ' ' + k + ' ' + (img.width || 0) + 'x' + (img.height || 0);
          T.ownerCount[key] = (T.ownerCount[key] || 0) + 1;
          if (B.steps > 7200 && T.owners.length < 200) T.owners.push({ min: +(B.steps / 3600).toFixed(1), key, leg: B.leg });
        }
      }
    });
    return inScene;
  };
  B.tr = new Float64Array(64 * 6); B.trN = 0;
  B.cr = new Float64Array(48 * 10); B.crN = 0; B.camTrails = [];
  // ---- after every step ----
  function postStep(ms) {
    B.stepSum += ms;
    B.stepHist[Math.min(HN - 1, (ms / HB) | 0)]++;
    if (ms > 8) B.over.s8++;
    if (ms > 12 && B.steps > B.loadUntil) B.over.s12++;
    if (ms > B.stepMax && B.steps > B.loadUntil) B.stepMax = ms;
    if (ms > 12 && B.steps > B.loadUntil) {
      const a = { ms: +ms.toFixed(1), top: topSys(), heapKb: PM ? Math.round((PM.usedJSHeapSize - B.h0) / 1024) : 0, geometries: g.renderer.info.memory.geometries - B.g0, vehicles: g.vehicles.length - B.v0, stars: g.police ? g.police.stars | 0 : 0, ...here() };
      const w = B.worstSteps;
      if (w.length < 12) w.push(a); else { let low = 0; for (let k = 1; k < w.length; k++) if (w[k].ms < w[low].ms) low = k; if (a.ms > w[low].ms) w[low] = a; }
    }
    const p = g.player, v = p.vehicle;
    for (let k = 0; k < g.vehicles.length; k++) if (g.vehicles[k].__biBorn === undefined) g.vehicles[k].__biBorn = B.steps;
    if (g.paused) { B.wedge = 0; return; }
    B.modes[p.mode] = (B.modes[p.mode] || 0) + 1;
    if (v !== B.pv) { B.pv = v; B.px = v ? v.x : p.x; B.pz = v ? v.z : p.z; B.psp = 0; B.wedge = 0; B.lastTele = B.steps; }
    if (v) {
      if (!Number.isFinite(v.x) || !Number.isFinite(v.z) || !Number.isFinite(v.heading) || !Number.isFinite(v.speed)) { if (!B.flagged.has(v)) { B.flagged.add(v); note('glitch: bad number on the player craft', 1, { kind: v.kind }); } return; }
      const dx = v.x - B.px, dz = v.z - B.pz, d = Math.hypot(dx, dz), sp = Math.hypot(v.vx || 0, v.vz || 0);
      if (d > 30) B.load(120);
      else {
        B.meters += d;
        if (B.steps - B.lastTele > 30 && B.steps - B.lastHit > 45 && d > Math.max(B.psp, sp) * STEP * 1.5 + 0.3) {
          // The steps before it, oldest first: x, z, y, speed, heading, in the air.
          const trail = [];
          for (let k = Math.max(0, B.trN - 12); k < B.trN; k++) { const o = (k % 64) * 6; trail.push([+B.tr[o].toFixed(2), +B.tr[o + 1].toFixed(2), +B.tr[o + 2].toFixed(2), +B.tr[o + 3].toFixed(2), +B.tr[o + 4].toFixed(3), B.tr[o + 5]]); }
          let near = 1e9, nearKind = '';
          for (let k = 0; k < g.vehicles.length; k++) { const q = g.vehicles[k]; if (q === v) continue; const dd = Math.hypot(q.x - v.x, q.z - v.z); if (dd < near) { near = dd; nearKind = (q.traffic ? 'traffic ' : q.parked ? 'parked ' : q.police ? 'police ' : '') + (q.spec ? q.spec.id : q.kind); } }
          note('sim jump', d, { speed: +sp.toFixed(1), kind: v.kind, now: [+v.x.toFixed(2), +v.z.toFixed(2), +(v.y || 0).toFixed(2), +sp.toFixed(2), +v.heading.toFixed(3), v.air && v.air.on ? 1 : 0], trail, nearM: +near.toFixed(1), nearKind, ownStepM: +Math.hypot(B.ownX - B.px, B.ownZ - B.pz).toFixed(2), afterOwnM: +Math.hypot(v.x - B.ownX, v.z - B.ownZ).toFixed(2), around: B.around(v), surface: v.surface || '', sinceHit: B.steps - B.lastHit, events: B.lastEvents(), unsticks: v.unsticks || 0, grind: +(v.grind || 0).toFixed(2), ramp: v.stuntRamp ? 1 : 0, wanted: g.police && g.police.heat ? g.police.heat.level : 0, ground: +(c.heightAt ? c.heightAt(v.x, v.z, 0) : 0).toFixed(2) });
        }
      }
      { const o = (B.trN % 64) * 6; B.tr[o] = v.x; B.tr[o + 1] = v.z; B.tr[o + 2] = v.y || 0; B.tr[o + 3] = sp; B.tr[o + 4] = v.heading; B.tr[o + 5] = v.air && v.air.on ? 1 : 0; B.trN++; }
      if (sp > B.maxSp) B.maxSp = sp;
      B.px = v.x; B.pz = v.z; B.psp = sp;
      if (v.kind === 'car') {
        // Wedged: the gas held (or backing with the brake), not moving.
        const push = (g.input.throttle > 0.5 || (g.input.brake > 0.5 && v.speed <= 0.05)) && !g.input.handbrake && !v.wrecked;
        const flying = !!(v.air && v.air.on);
        // (Not a car that went into the water: it sinks to the sea floor and stays, by the game's rule.)
        const wet = !!(g.city.shoreDist && g.city.shoreDist(v.x, v.z) < 0);
        if (push && sp < 0.3 && !flying && !wet) {
          B.wedge++;
          if (B.wedge > B.wedgeMax) { B.wedgeMax = B.wedge; }
          if (B.wedge === 121) {
            let near = '', nd = 9;
            for (const o of g.vehicles) { if (o === v) continue; const dd = Math.hypot(o.x - v.x, o.z - v.z); if (dd < nd) { nd = dd; near = (o.police ? 'police ' : o.parked ? 'parked ' : o.traffic || o.ai ? 'traffic ' : '') + ((o.spec && o.spec.id) || o.kind) + ' at ' + dd.toFixed(1) + ' m'; } }
            B.wedgeAt = { ...here(), heading: +v.heading.toFixed(2), near, inBuilding: !!(c.inBuilding && c.inBuilding(v.x, v.z)), onRoad: !!(c.onRoad && c.onRoad(v.x, v.z)), throttle: g.input.throttle, brake: g.input.brake, stars: g.police ? g.police.stars : 0, fx: +v.x.toFixed(2), fz: +v.z.toFixed(2), y: +(v.y || 0).toFixed(2) };
            note('wedged over 2 s', 2, B.wedgeAt);
          }
        } else {
          if (B.wedge > 120) note('wedge ended', B.wedge / 60, {});
          B.wedge = 0;
        }
        B.air = flying ? B.air + 1 : 0;
        if (B.air === 480) note('glitch: player car in the air for 8 s', 8, { y: +(v.y || 0).toFixed(1) });
        if (c.inBuilding && c.inBuilding(v.x, v.z)) { B.inB++; if (B.inB === 120) note('glitch: player car inside a building for 2 s', 2, {}); } else B.inB = 0;
      }
    } else {
      const w = p.walker;
      if (w) {
        if (!Number.isFinite(w.x) || !Number.isFinite(w.z)) { if (!B.flagged.has(w)) { B.flagged.add(w); note('glitch: bad number on the walker', 1, {}); } return; }
        const d = Math.hypot(w.x - B.px, w.z - B.pz);
        if (d > 30) B.load(120);
        B.px = w.x; B.pz = w.z;
        const inRoom = g.interiors && g.interiors.inside;
        if (!inRoom && c.inBuilding && c.inBuilding(w.x, w.z, -0.4)) { B.walkB++; if (B.walkB === 180) note('glitch: walker inside a building for 3 s', 3, {}); } else B.walkB = 0;
      }
    }
    // Everything else on the map, twice a second.
    if (B.steps % 30 === 0) {
      const vs = g.vehicles;
      for (let k = 0; k < vs.length; k++) {
        const o = vs[k];
        if (B.flagged.has(o)) continue;
        const y = o.y || 0;
        let bad = '';
        if (!Number.isFinite(o.x) || !Number.isFinite(o.z) || !Number.isFinite(y) || !Number.isFinite(o.heading)) bad = 'bad number';
        else if (o.kind === 'car') {
          const sp = Math.hypot(o.vx || 0, o.vz || 0);
          if (y > 4 && !(o.air && o.air.on)) bad = 'car above the ground';
          else if (y > 14) bad = 'car high in the air';
          else if (y < -0.6 && !(g.city.shoreDist && g.city.shoreDist(o.x, o.z) < 0)) bad = 'car under the ground'; // in the water a car is on the sea floor
          else if (sp > 110) bad = 'car over 245 mph';
        }
        if (bad) { B.flagged.add(o); note('glitch: ' + bad, 1, { ox: Math.round(o.x), oz: Math.round(o.z), y: +y.toFixed(2), kind: o.kind, spec: (o.spec && o.spec.id) || '', role: o === v ? 'player' : o.police ? 'police' : o.parked ? 'parked' : o.traffic || o.ai ? 'traffic' : 'other' }); }
      }
      for (let k = 0; k < slots.length; k++) {
        const q = slots[k].ped;
        if (!q || !q.active || B.flagged.has(q)) continue;
        if (!Number.isFinite(q.x) || !Number.isFinite(q.z) || (typeof q.y === 'number' && (!Number.isFinite(q.y) || q.y < -1 || q.y > 30))) { B.flagged.add(q); note('glitch: a person with a bad place', 1, { ox: q.x, oz: q.z, y: q.y }); }
      }
    }
    if (B.steps % 120 === 0) {
      const av = g.audio ? g.audio.activeVoices : 0;
      if (av > (B.voicesMax || 0)) B.voicesMax = av;
      const vs = g.vehicles;
      for (let k = 0; k < vs.length; k++) {
        const o = vs[k];
        if (o === v || o.kind !== 'car' || !(o.traffic || o.ai) || o.parked || o.wrecked) continue;
        if (Math.hypot(o.x - p.x, o.z - p.z) > 150) continue;
        if (Math.abs(o.speed || 0) < 0.2) {
          const s = (B.still.get(o) || 0) + 2;
          B.still.set(o, s);
          if (s === 60) note('traffic car stood still for a minute', 60, { ox: Math.round(o.x), oz: Math.round(o.z), spec: (o.spec && o.spec.id) || '', police: !!o.police });
        } else B.still.set(o, 0);
      }
    }
    // How busy the machine is: the same small loop timed every 10 game seconds, against its best time.
    if (B.steps % 600 === 0) {
      let best = 1e9;
      for (let r = 0; r < 3; r++) { const t = RN(); let q = 0; for (let i = 0; i < 150000; i++) q += Math.sqrt(i ^ (q & 7)); const d = RN() - t; if (d < best) best = d; B.sink = q; }
      if (!(B.calMin <= best)) B.calMin = best;
      B.calSum = (B.calSum || 0) + best; B.calN = (B.calN || 0) + 1;
      if (!(B.calMax >= best)) B.calMax = best;
    }
    // The heap, once a game minute, after a collection.
    if (B.steps % 3600 === 0) {
      if (typeof window.gc === 'function') window.gc();
      const mem = performance.memory ? performance.memory.usedJSHeapSize / 1e6 : 0;
      const info = g.renderer.info;
      B.heap.push([B.steps / 3600, +mem.toFixed(2), info.memory.geometries, info.memory.textures, g.vehicles.length, document.getElementsByTagName('*').length, g.audio ? g.audio.activeVoices : 0, B.texCensus(), B.tex.live]);
    }
  }

  // ---- one drawn frame ----
  function drawFrame(alpha, dt) {
    const isReal = B.forceReal || B.frames % B.real === 0;
    g.renderer.render = isReal ? realRender : noop;
    const built0 = st ? st.stats.built : 0;
    const dh0 = PM ? PM.usedJSHeapSize : 0, dg0 = g.renderer.info.memory.geometries;
    const t0 = RN();
    try { g.draw(alpha, dt); } catch (e) { keep('draw', e); }
    const dms = RN() - t0;
    B.frames++;
    if (st && streamIdx > 0) B.streamMs[Math.min(199, (B.sysMs[streamIdx] / 0.25) | 0)]++;
    const loading = B.steps <= B.loadUntil || (st && st.stats.built !== built0 && B.steps - B.lastTele < 600);
    const work = isReal ? B.fwork : B.fwork + dms;
    if (!isReal) {
      B.hist[Math.min(HN - 1, (work / HB) | 0)]++;
      B.workSum += work; B.workN++;
      if (work > 16.7) B.over.f16++;
      if (work > 33.4) B.over.f33++;
      if (work > 50) B.over.f50++;
    } else {
      B.realFrames++;
      B.glHist[Math.min(399, (dms / 25) | 0)]++;
      const info = g.renderer.info, gr = g.graphics || {};
      const calls = gr.calls || info.render.calls, tris = gr.triangles || info.render.triangles;
      if (calls > B.callsMax) { B.callsMax = calls; B.callsAt = here(); }
      if (B.up.bytes > 262144 && !busy() && B.steps > B.loadUntil) {
        const kb = Math.round(B.up.bytes / 1024);
        if (kb > B.up.maxKb) { B.up.maxKb = kb; B.up.at = here(); }
        if (B.up.bufs > B.up.maxBufs) B.up.maxBufs = B.up.bufs;
        const top = B.up.top;
        if (top.length < 12 || kb > top[top.length - 1].kb) { top.push({ kb, bufs: B.up.bufs, drawMs: +dms.toFixed(1), ...here() }); top.sort((p, q) => q.kb - p.kb); if (top.length > 12) top.length = 12; }
      }
      B.up.bytes = 0; B.up.bufs = 0;
      if (tris > B.trisMax) { B.trisMax = tris; B.trisAt = here(); }
      B.callsSum += calls; B.trisSum += tris;
      const progs = info.programs ? info.programs.length : 0;
      if (!B.programsStart) B.programsStart = progs;
      if (B.programs && progs > B.programs && B.steps > 3600) note('shader program compiled after the warm-up', progs - B.programs, { programs: progs, drawMs: Math.round(dms), inside: (g.interiors && g.interiors.inside) || '', hour: +(g.clock || 0).toFixed(1), weather: g.weather ? g.weather.name : '' });
      if (progs > B.programs) { B.programs = progs; B.programsAt = here(); }
    }
    if (work > 33.4 && !loading) {
      const a = { ms: +work.toFixed(1), stepMs: +B.fwork.toFixed(1), drawMs: isReal ? -1 : +dms.toFixed(1), steps: B.fsteps, top: topSys(), drawHeapKb: PM ? Math.round((PM.usedJSHeapSize - dh0) / 1024) : 0, drawGeometries: g.renderer.info.memory.geometries - dg0, tile: st ? (st.stats.frameSlice || '') : '', ...here() };
      const w = B.worstFrames;
      if (w.length < 16) w.push(a); else { let low = 0; for (let k = 1; k < w.length; k++) if (w[k].ms < w[low].ms) low = k; if (a.ms > w[low].ms) w[low] = a; }
      if (work > B.frameMax) B.frameMax = work;
      if (work > 100) { B.over.f100++; note('frame over 100 ms outside loads', work, { top: a.top, stepMs: a.stepMs, drawMs: a.drawMs }); }
    } else if (work > B.frameMax && !loading) B.frameMax = work;
    for (let k = 0; k < B.sysMs.length; k++) B.sysMs[k] = 0;
    // ---- the camera against what it follows ----
    const ct = g.camTarget, p = g.player, v = p.vehicle;
    if (ct && Number.isFinite(ct.x)) {
      const gap = Math.hypot(ct.x - cam.position.x, ct.z - cam.position.z), cy = cam.position.y;
      if (!Number.isFinite(gap) || !Number.isFinite(cy)) { if (!B.camBad) { B.camBad = 1; note('glitch: bad number on the camera', 1, {}); } }
      // The height the camera follows lies between the craft's heights of its last two steps.
      if (v && v === B.yCraft && v.kind === 'car' && B.steps - B.lastTele > 30 && !busy()) {
        const y = v.y || 0, lo = Math.min(B.y0, y) - 0.05, hi = Math.max(B.y0, y) + 0.05;
        if ((ct.y < lo || ct.y > hi) && B.yOff++ % 600 === 0) note('glitch: the camera follows a height the car is not at', Math.max(lo - ct.y, ct.y - hi) + 0.05, { carY: +y.toFixed(2), before: +B.y0.toFixed(2), targetY: +(ct.y || 0).toFixed(2), alpha: +alpha.toFixed(2) });
      }
      if (busy()) B.quiet(20);
      if (B.quietF > 0) B.quietF--;
      else if (B.prevGap >= 0) {
        const d = Math.abs(gap - B.prevGap);
        let turn = (ct.heading || 0) - B.prevH;
        while (turn > Math.PI) turn -= 2 * Math.PI;
        while (turn < -Math.PI) turn += 2 * Math.PI;
        // A frame of two or three steps carries the camera's eased pull-in (core/camfollow.js ZOOM.inMax, 12 m/s) over 1 ft
        // at the same speed as the frames around it: counted apart. Anything faster than that ease is a jump.
        const eased = dt > 0.024 && d <= 12 * dt * 1.02;
        if (d > cfg.camJumpM && Math.abs(turn) < 0.03 && !eased && B.camTrails.length < 6) {
          // The frames before it, oldest first: frame ms, steps, target x z heading, camera x z y, speed, what stands at the camera (m high).
          const rows = [];
          for (let k = Math.max(0, B.crN - 30); k < B.crN; k++) { const o = (k % 48) * 10, row = []; for (let q = 0; q < 10; q++) row.push(+B.cr[o + q].toFixed(q === 4 ? 3 : 2)); rows.push(row); }
          rows.push([+(dt * 1000).toFixed(1), B.fsteps, +ct.x.toFixed(2), +ct.z.toFixed(2), +(ct.heading || 0).toFixed(3), +cam.position.x.toFixed(2), +cam.position.z.toFixed(2), +cy.toFixed(2), +(ct.speed || 0).toFixed(2), +(g.collision && g.collision.heightAt ? g.collision.heightAt(cam.position.x, cam.position.z, 0.45) : 0).toFixed(2)]);
          B.camTrails.push({ ...here(), rows });
        }
        if (d > cfg.camJumpM) note(Math.abs(turn) >= 0.03 ? 'camera swing over 1 ft in a turn' : eased ? 'camera eased over 1 ft in a long frame' : 'camera jump over 1 ft', d, { frameMs: +(dt * 1000).toFixed(1), steps: B.fsteps, speed: +(ct.speed || 0).toFixed(1), turn: +turn.toFixed(3), gap: +gap.toFixed(2), wallAtCam: +(g.collision && g.collision.heightAt ? g.collision.heightAt(B.prevCx, B.prevCz, 0) : 0).toFixed(1), camY: +B.prevCy.toFixed(2), stars: g.police ? g.police.stars | 0 : 0, inside: (g.interiors && g.interiors.inside) || '', kind: v ? v.kind : 'foot' });
        if (Math.abs(cy - B.prevCy) > 0.6) note('camera height step over 2 ft', Math.abs(cy - B.prevCy), { from: +B.prevCy.toFixed(2), to: +cy.toFixed(2), frameMs: +(dt * 1000).toFixed(1), targetY: +(ct.y || 0).toFixed(2), carY: v ? +(v.y || 0).toFixed(2) : 0, air: v && v.air && v.air.on ? 1 : 0, gap: +gap.toFixed(2), speed: +(ct.speed || 0).toFixed(1), kind: v ? v.kind : 'foot', inside: (g.interiors && g.interiors.inside) || '' });
      }
      { const o = (B.crN % 48) * 10, r = B.cr; r[o] = dt * 1000; r[o + 1] = B.fsteps; r[o + 2] = ct.x; r[o + 3] = ct.z; r[o + 4] = ct.heading || 0; r[o + 5] = cam.position.x; r[o + 6] = cam.position.z; r[o + 7] = cy; r[o + 8] = ct.speed || 0; r[o + 9] = g.collision && g.collision.heightAt ? g.collision.heightAt(cam.position.x, cam.position.z, 0.45) : 0; B.crN++; }
      if (B.camLog && B.camLog.length < 1500) B.camLog.push([gameS(), +(dt * 1000).toFixed(1), B.fsteps, +alpha.toFixed(2), +(ct.y || 0).toFixed(2), +cy.toFixed(2), +gap.toFixed(2), B.quietF]);
      B.prevGap = gap; B.prevCy = cy; B.prevCx = cam.position.x; B.prevCz = cam.position.z; B.prevH = ct.heading || 0;
    }
    // ---- the drawn car against the physics ----
    if (v && v.mesh && v.kind === 'car' && B.steps - B.lastHit > 60 && B.steps - B.lastTele > 60 && !(v.speed < 0)) {
      const mp = v.mesh.position, ex = v.px + (v.x - v.px) * alpha, ez = v.pz + (v.z - v.pz) * alpha, off = Math.hypot(mp.x - ex, mp.z - ez);
      if (off > 0.35 && Math.abs(v.drift || 0) < 0.05) note('drawn car off its physics', off, {});
    }
    // ---- what turns up near the camera ----
    const fresh = B.steps - B.lastTele > 600 && B.steps > 600 && !busy(); // 10 s after the driver put the car somewhere: the streets there are still being laid
    for (let k = 0; k < g.vehicles.length; k++) {
      const q = g.vehicles[k];
      if (B.seenCar.has(q)) continue;
      B.seenCar.add(q);
      if (!fresh || q.kind !== 'car' || !q.mesh || !q.mesh.visible || q.shopFresh || q.story) continue;
      const dist = Math.hypot(q.x - cam.position.x, q.z - cam.position.z);
      if (dist < 60 && inView(q.x, 0.8, q.z) && g.collision.lineClear(cam.position.x, cam.position.z, q.x, q.z)) note('car appeared in view inside 60 m', 60 - dist, { dist: Math.round(dist), what: q.traffic ? 'traffic' : q.parked ? 'parked' : q.police ? 'police' : 'other', spec: q.spec.id });
    }
    if (st && st.tiles) {
      for (let k = 0; k < st.tiles.length; k++) {
        const t = st.tiles[k], was = B.tileShown.get(k) || false, now = !!(t.group && t.shown);
        if (now && !was && fresh) {
          const x = cam.position.x, z = cam.position.z;
          const ddx = x < t.x0 ? t.x0 - x : x > t.x1 ? x - t.x1 : 0, ddz = z < t.z0 ? t.z0 - z : z > t.z1 ? z - t.z1 : 0, dd = Math.hypot(ddx, ddz);
          B.counts.tilesShown = (B.counts.tilesShown || 0) + 1;
          if (dd < lateR) note('street tile first shown near the camera', lateR - dd, { dist: Math.round(dd), speed: +(B.psp || 0).toFixed(0) });
        }
        if (now !== was) B.tileShown.set(k, now);
      }
    }
  }

  // ---- the pump: n fixed steps under the seeded frames (the rule of core/loop.js) ----
  B.pump = (n) => {
    let done = 0;
    while (done < n) {
      if (B.acc >= STEP && B.fsteps < MAXS) {
        window.__biDate = cfg.t0 + Math.floor((B.steps * 1000) / 60);
        // What a long step did besides its own work: the heap before (a drop is a collection), the meshes and the cars.
        B.h0 = PM ? PM.usedJSHeapSize : 0; B.g0 = g.renderer.info.memory.geometries; B.v0 = g.vehicles.length;
        B.yCraft = g.player.vehicle; B.y0 = B.yCraft ? B.yCraft.y || 0 : 0;
        const t = RN();
        try { g.step(STEP); } catch (e) { keep('step', e); }
        const ms = RN() - t;
        B.acc -= STEP; B.fsteps++; B.fwork += ms; B.steps++; done++;
        postStep(ms);
      } else {
        if (B.acc >= STEP) B.acc = STEP * KEEP;
        drawFrame(B.acc / STEP, B.fdt);
        B.fdt = frameS(); B.acc += B.fdt; B.fsteps = 0; B.fwork = 0;
      }
    }
  };
  g.__tick = (n) => B.pump(n);

  // ---- the streets: crossings by name and the way between them (scripts/seen/hunt.mjs) ----
  const adj = N.map(() => []);
  for (const e of E) { adj[e.a].push(e); adj[e.b].push(e); }
  const cross = (a, b) => {
    let best = -1, bd = 1e9;
    for (let i = 0; i < N.length; i++) {
      let ha = false, hb = false;
      for (const e of adj[i]) { if (e.name === a) ha = true; if (e.name === b) hb = true; }
      if (ha && hb) return i;
      if (ha) for (const e of E) if (e.name === b) { const d = Math.hypot(N[e.a].x - N[i].x, N[e.a].z - N[i].z); if (d < bd) { bd = d; best = i; } }
    }
    return best;
  };
  const nearestNode = (x, z) => { let b = 0, bd = 1e9; for (let i = 0; i < N.length; i++) { if (!adj[i].length) continue; let ok = false; for (const e of adj[i]) if (!e.ped && !e.bridge) ok = true; if (!ok) continue; const d = Math.hypot(N[i].x - x, N[i].z - z); if (d < bd) { bd = d; b = i; } } return b; };
  const dist = new Float64Array(N.length), prev = new Int32Array(N.length), done = new Uint8Array(N.length), via = new Array(N.length);
  const path = (from, to) => {
    dist.fill(1e12); prev.fill(-1); done.fill(0);
    dist[from] = 0;
    for (;;) {
      let u = -1, ud = 1e12;
      for (let i = 0; i < N.length; i++) if (!done[i] && dist[i] < ud) { ud = dist[i]; u = i; }
      if (u < 0 || u === to) break;
      done[u] = 1;
      for (const e of adj[u]) {
        const w = e.a === u ? e.b : e.a;
        const legal = e.a === u || !e.oneway;
        const cost = e.length * (e.ped ? 60 : 1) * (legal ? 1 : 8);
        if (ud + cost < dist[w]) { dist[w] = ud + cost; prev[w] = u; via[w] = e; }
      }
    }
    const out = [];
    for (let n = to; n !== from && prev[n] >= 0; n = prev[n]) out.unshift({ e: via[n], from: prev[n] });
    return out;
  };
  const lanePts = (e, from, pts) => {
    const to = e.a === from ? e.b : e.a, a = N[from], b = N[to];
    const ux = (b.x - a.x) / e.length, uz = (b.z - a.z) / e.length;
    const lw = e.laneW || 3.3, ctr = e.center || 0;
    const sdiv = (e.off || 0) - e.width / 2 + 0.3 + (e.parkL || 0) + (e.lanesB || 0) * lw + ctr / 2;
    const fwd = e.a === from, legal = fwd || !e.oneway;
    const o = !legal ? -(sdiv + 0.5 * lw) : fwd ? sdiv + ctr / 2 + 0.5 * lw : -sdiv + ctr / 2 + 0.5 * lw;
    for (let d = 9; d < e.length - 7; d += 10) pts.push({ x: a.x + ux * d - uz * o, z: a.z + uz * d + ux * o });
    pts.push({ x: b.x - ux * 6 - uz * o, z: b.z - uz * 6 + ux * o });
  };
  /** Lane points from the car to each named crossing in turn ([street, street] pairs; unknown names are skipped). */
  B.routeVia = (x, z, names) => {
    const pts = [];
    let at = nearestNode(x, z);
    for (const nm of names) {
      const to = cross(nm[0], nm[1]);
      if (to < 0 || to === at) continue;
      for (const s of path(at, to)) lanePts(s.e, s.from, pts);
      at = to;
    }
    return pts;
  };
  B.crossAt = (a, b) => { const i = cross(a, b); return i < 0 ? null : { x: N[i].x, z: N[i].z, i }; };
  /** A place to put a car: the lane of the longest drivable street at the node nearest x, z. */
  B.roadSpot = (x, z, awayFrom) => {
    let best = null, bs = -1;
    const i0 = nearestNode(x, z);
    for (const e of adj[i0]) {
      if (e.ped || e.bridge || e.length < 30) continue;
      if (e.length > bs) { bs = e.length; best = e; }
    }
    if (!best) return null;
    const from = best.oneway ? best.a : i0, pts = [];
    lanePts(best, from, pts);
    const k = Math.min(pts.length - 2, Math.max(1, awayFrom ? pts.length >> 1 : 2));
    const q = pts[Math.max(0, k)], r = pts[Math.min(pts.length - 1, k + 1)];
    return { x: q.x, z: q.z, h: Math.atan2(r.z - q.z, r.x - q.x) };
  };
  /** The street ahead of the car, as scripts/seen.mjs routeAhead. */
  B.routeAhead = (meters) => {
    const v = g.player.vehicle;
    const at = c.streetAt(v.x, v.z);
    let e = E[at && at.edge >= 0 ? at.edge : 0];
    let from = Math.cos(v.heading) * e.ux + Math.sin(v.heading) * e.uz >= 0 ? e.a : e.b;
    const pts = [{ x: v.x, z: v.z }];
    const seen = new Set();
    let total = 0, d0 = Math.max(0, Math.min(e.length, Math.hypot(v.x - N[from].x, v.z - N[from].z)));
    while (total < meters && seen.size < 200) {
      seen.add(e.id);
      const to = e.a === from ? e.b : e.a, a = N[from], b = N[to];
      const ux = (b.x - a.x) / e.length, uz = (b.z - a.z) / e.length;
      const lw = e.laneW || 3.3, ctr = e.center || 0;
      const sdiv = (e.off || 0) - e.width / 2 + 0.3 + (e.parkL || 0) + (e.lanesB || 0) * lw + ctr / 2;
      const fwd = e.a === from, legal = fwd || !e.oneway;
      const o = !legal ? -(sdiv + 0.5 * lw) : fwd ? sdiv + ctr / 2 + 0.5 * lw : -sdiv + ctr / 2 + 0.5 * lw;
      for (let d = d0 + 10; d < e.length && total + (d - d0) <= meters; d += 10) pts.push({ x: a.x + ux * d - uz * o, z: a.z + uz * d + ux * o });
      total += e.length - d0; d0 = 0;
      let best = null, bs = -1e9;
      for (const q of adj[to]) {
        if (q === e || q.bridge || q.ped || q.length < 1) continue;
        const o2 = N[q.a === to ? q.b : q.a];
        const dot = ((o2.x - b.x) * ux + (o2.z - b.z) * uz) / q.length;
        if (dot < -0.7) continue;
        const s = dot * 3 + (q.name && q.name === e.name ? 3 : 0) + (!(q.oneway && q.b === to) ? 2 : 0) - (seen.has(q.id) ? 8 : 0);
        if (s > bs) { bs = s; best = q; }
      }
      if (!best) break;
      from = to; e = best;
    }
    return pts;
  };

  // ---- putting the player somewhere (a load: tagged, never judged as a jump) ----
  B.placeCar = (v, x, z, h, speed = 0) => {
    v.x = v.px = x; v.z = v.pz = z; v.heading = v.pheading = h; v.yawRate = 0;
    v.vx = Math.cos(h) * speed; v.vz = Math.sin(h) * speed; v.speed = speed;
    if (v.kind === 'car') { v.y = v.py = 0; if (v.air) v.air.on = false; v.stuntRamp = false; v.rampH = 0; v.airPitch = 0; v.airRoll = 0; }
    g.player.x = x; g.player.z = z;
    g.snapCam();
    B.px = x; B.pz = z; B.psp = speed;
    B.load(240);
  };
  /** The player at the wheel of a working car (the one they have, the one kept, or a new sedan on the nearest street). */
  B.ensureCar = () => {
    const p = g.player;
    let v = p.vehicle;
    if (g.interiors && g.interiors.inside) g.interiors.leave(true);
    if (v && v.kind === 'car' && !v.wrecked && !v.removed) { B.car = v; return v; }
    if (v) { v.driver = null; v.speed = v.vx = v.vz = 0; p.vehicle = null; g.setPlayerMode('foot'); }
    const w = p.walker;
    v = B.car && !B.car.removed && !B.car.wrecked && B.car.kind === 'car' ? B.car : null;
    const sp = B.roadSpot(w.x, w.z, true) || { x: w.x, z: w.z, h: 0 };
    if (!v) { v = g.debug.spawnCar('sedan', sp.x, sp.z, sp.h); v.home = null; B.counts.carsSpawned = (B.counts.carsSpawned || 0) + 1; }
    v.health = v.spec.health; v.onFire = false;
    w.x = w.px = sp.x; w.z = w.pz = sp.z;
    g.enterVehicle(v);
    B.placeCar(v, sp.x, sp.z, sp.h);
    B.car = v;
    return v;
  };
  B.placeWalker = (x, z, h) => {
    const w = g.player.walker;
    w.x = w.px = g.player.x = x; w.z = w.pz = g.player.z = z; w.heading = w.pheading = h;
    g.snapCam();
    B.px = x; B.pz = z;
    B.load(180);
  };
  B.sky = () => {
    if (cfg.hour !== 'live') { g.timeLocked = true; if (Math.abs((g.clock || 0) - cfg.hour) > 0.01) g.daynight.setHour(cfg.hour); }
    if (cfg.weather !== 'live' && g.weather && g.weather.name !== cfg.weather) g.daynight.setWeather(cfg.weather, true);
  };
  B.sky();
  // Sound on, as after the title's Play (errors of the audio code reach the console and fail the run).
  try { if (g.audio && g.audio.unlock) g.audio.unlock(); } catch (e) { keep('audio unlock', e); }
  B.audio = () => {
    const a = g.audio, out = a && a.output, ctx = out && out.context;
    return ctx ? { state: ctx.state, rate: ctx.sampleRate, seconds: +ctx.currentTime.toFixed(1), voices: a.activeVoices, voicesMax: B.voicesMax || 0 } : { state: 'none', voices: a ? a.activeVoices : 0, voicesMax: B.voicesMax || 0 };
  };

  // ---- what is open ----
  B.uiState = () => {
    const open = [];
    if (g.paused) open.push('paused');
    if (g.menu && g.menu.isOpen()) open.push('menu ' + g.menu.screen());
    if (g.menu && g.menu.isAsking && g.menu.isAsking()) open.push('steering question');
    if (g.map && g.map.fullMap.isOpen()) open.push('map');
    if (g.photoMode && g.photoMode.active) open.push('photo');
    if (g.replay && g.replay.active) open.push('replay');
    if (g.phone && g.phone.isOpen && g.phone.isOpen()) open.push('phone');
    if (g.tuning && g.tuning.isOpen) open.push('tuning');
    if (g.wallet && g.wallet.open) open.push('weapons shop');
    if (g.interiors && g.interiors.panelOpen) open.push('store panel');
    if (g.interiors && g.interiors.inside) open.push('inside ' + g.interiors.inside);
    return open;
  };
  B.closeAll = () => {
    if (g.photoMode && g.photoMode.active) g.photoMode.close();
    if (g.replay && g.replay.active) g.replay.close();
    if (g.tuning && g.tuning.isOpen) g.tuning.close();
    if (g.wallet && g.wallet.open) g.wallet.closeShop();
    if (g.interiors && g.interiors.panelOpen) g.interiors.closePanel();
    if (g.interiors && g.interiors.inside) g.interiors.leave(true);
    if (g.phone && g.phone.isOpen && g.phone.isOpen()) g.phone.close();
    if (g.map.fullMap.isOpen()) g.map.fullMap.close();
    if (g.menu.isOpen()) g.menu.close();
    const ask = document.querySelector('.rw-menu-ask button');
    if (ask) ask.click();
    g.paused = false;
  };

  // ---- the picture twice, the camera 2 cm apart: the share of pixels that change a lot (z-fighting) ----
  let fbA = null, fbB = null, fbM = null, fbS = null, nudge = false;
  const hasRF = typeof g.renderFrame === 'function';
  const rf0 = hasRF ? g.renderFrame : null;
  const dirV = cam.position.clone();
  if (hasRF) {
    g.renderFrame = function (dt) {
      if (nudge) { cam.getWorldDirection(dirV); cam.position.addScaledVector(dirV, 0.02); cam.updateMatrixWorld(true); }
      return rf0.call(this, dt);
    };
  }
  B.flicker = () => {
    if (!hasRF || busy() || (g.interiors && g.interiors.inside)) return -1;
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, n = W * H * 4;
    if (!fbA || fbA.length !== n) { fbA = new Uint8Array(n); fbB = new Uint8Array(n); }
    B.flickerLast = null;
    const shot = (buf) => {
      g.renderer.render = realRender;
      try { g.draw(B.acc / STEP, 0); } catch (e) { keep('draw', e); }
      g.renderer.setRenderTarget(null);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    };
    // First the picture must stand still by itself: street tiles being staged in after a
    // respawn, a car fading in and rain change it between two draws with the camera where it
    // was (the first soaks on the staged tiles counted that as z-fighting). Up to 8 draws
    // until two in a row are the same; what still changes by itself is left out below.
    if (!fbS || fbS.length !== W * H) fbS = new Uint8Array(W * H);
    shot(fbB);
    let self = 0;
    for (let tries = 0; tries < 8; tries++) {
      shot(fbA);
      self = 0;
      for (let i = 0, k = 0; i < n; i += 4, k++) {
        const c = Math.abs(fbA[i] - fbB[i]) > 24 || Math.abs(fbA[i + 1] - fbB[i + 1]) > 24 || Math.abs(fbA[i + 2] - fbB[i + 2]) > 24 ? 1 : 0;
        fbS[k] = c; self += c;
      }
      if (!self) break;
      if (tries < 7) fbB.set(fbA);
    }
    nudge = true;
    shot(fbB);
    nudge = false;
    // Every pixel that changed by over 48 of 255. An edge that moved a pixel changes a line one pixel wide (there is
    // no smoothing in this GL); two surfaces fighting for the same depth change a patch. So the patches count.
    if (!fbM || fbM.length !== W * H) fbM = new Uint8Array(W * H);
    let edge = 0;
    for (let i = 0, k = 0; i < n; i += 4, k++) {
      const c = Math.abs(fbA[i] - fbB[i]) > 48 || Math.abs(fbA[i + 1] - fbB[i + 1]) > 48 || Math.abs(fbA[i + 2] - fbB[i + 2]) > 48 ? 1 : 0;
      fbM[k] = c && !fbS[k] ? 1 : 0; edge += fbM[k];
    }
    let bad = 0, bx = 0, by = 0;
    // 2 cm moves the edge of a thing 3 m away by several pixels, so a patch is at least 9 pixels across both ways
    // (scaled with the picture's height from 1080).
    const R = Math.max(2, Math.round((4 * H) / 1080));
    for (let y = R; y < H - R; y++) {
      for (let x = R, k = y * W + R; x < W - R; x++, k++) {
        if (!fbM[k]) continue;
        let all = true;
        for (let q = 1; q <= R && all; q++) all = !!(fbM[k - q] && fbM[k + q] && fbM[k - q * W] && fbM[k + q * W]);
        if (all) { bad++; bx += x; by += y; }
      }
    }
    const tot = W * H;
    const pct = (bad / Math.max(1, tot)) * 100, edgePct = (edge / Math.max(1, tot)) * 100;
    B.flickerSum += pct; B.flickerN++;
    if (edgePct > B.flickerEdgeMax) B.flickerEdgeMax = edgePct;
    if (pct > B.flickerMax) B.flickerMax = pct;
    B.flickerLast = { pct: +pct.toFixed(3), edgePct: +edgePct.toFixed(3), selfPct: +((self / Math.max(1, tot)) * 100).toFixed(3), W, H };
    if (pct > 0.02) note('picture changed with a 2 cm camera move', pct, { edgePct: +edgePct.toFixed(2), selfPct: B.flickerLast.selfPct, sx: bad ? +(bx / bad / W).toFixed(2) : 0, sy: bad ? +(1 - by / bad / H).toFixed(2) : 0, hour: +(g.clock || 0).toFixed(1), weather: g.weather ? g.weather.name : '', heading: +(g.player.heading || 0).toFixed(2), cx: +cam.position.x.toFixed(1), cy: +cam.position.y.toFixed(1), cz: +cam.position.z.toFixed(1) });
    B.quiet(10);
    return +pct.toFixed(3);
  };

  // The last probe's picture as a PNG data URL, every changed pixel in red.
  B.flickerPng = () => {
    const L = B.flickerLast;
    if (!L || !fbA || !fbM) return '';
    const cv = document.createElement('canvas'); cv.width = L.W; cv.height = L.H;
    const cx = cv.getContext('2d'), im = cx.createImageData(L.W, L.H), d = im.data;
    for (let y = 0; y < L.H; y++) {
      for (let x = 0; x < L.W; x++) {
        const k = (L.H - 1 - y) * L.W + x, o = (y * L.W + x) * 4, m = fbM[k];
        d[o] = m ? 255 : fbA[k * 4]; d[o + 1] = m ? 0 : fbA[k * 4 + 1]; d[o + 2] = m ? 0 : fbA[k * 4 + 2]; d[o + 3] = 255;
      }
    }
    cx.putImageData(im, 0, 0);
    return cv.toDataURL('image/png');
  };

  // ---- after a leg ----
  B.afterLeg = (name, allowInside) => {
    B.idle();
    for (const k of ['enter', 'pause', 'map', 'respawn', 'fire', 'horn', 'extra', 'siren']) g.input.release(k);
    const open = B.uiState().filter((s) => !(allowInside && s.indexOf('inside') === 0));
    if (open.length) { B.uiStuck++; note('left open after a leg', 1, { open: open.join(', '), after: name }); B.closeAll(); }
    if (g.flight && g.flight.summary) {
      const s = g.flight.summary(20);
      for (const j of s.jumps) { B.recJumps[j.kind] = (B.recJumps[j.kind] || 0) + 1; note('flight recorder jump: ' + j.kind, j.m, { ago: +j.ago.toFixed(1), speed: +j.speed.toFixed(1), jx: Math.round(j.x), jz: Math.round(j.z), ms: Math.round(j.ms), after: name }); }
      if (g.flight.rec) g.flight.rec.reset();
    }
    // One really drawn frame, so the counts and the programs of this leg's view are read.
    B.forceReal = true; B.pump(2); B.forceReal = false;
    const p = g.player;
    return { t: gameS(), x: Math.round(p.x), z: Math.round(p.z), mode: p.mode, stars: g.police ? g.police.stars : 0, hour: +(g.clock || 0).toFixed(1), weather: g.weather ? g.weather.name : '', programs: B.programs, vehicles: g.vehicles.length };
  };

  // ---- the legs ----
  const SB = [['Ocean Drive', '9th Street'], ['Ocean Drive', '5th Street'], ['Washington Avenue', '5th Street'], ['Washington Avenue', 'Lincoln Road'], ['Collins Avenue', 'Lincoln Road'], ['Collins Avenue', '13th Street'], ['Ocean Drive', '13th Street'], ['Ocean Drive', '10th Street'], ['Washington Avenue', '17th Street'], ['Collins Avenue', '17th Street']];
  const NORTH = [['Collins Avenue', '17th Street'], ['Collins Avenue', '26th Street'], ['Collins Avenue', '34th Street'], ['Collins Avenue', '41st Street'], ['Collins Avenue', '43rd Street']];
  const pick = (list) => list[Math.min(list.length - 1, (B.rnd2() * list.length) | 0)];
  /** Drive along pts for at most maxS, in bot legs of 12 s, until the last point is near. */
  const drive = (pts, mph, maxS, o = {}) => {
    const b = g.__bot, out = { backs: 0, sides: 0, uts: 0, steps: 0 };
    if (!pts || pts.length < 2) { out.why = 'no route'; return out; }
    const end = pts[pts.length - 1], stop = B.steps + Math.round(maxS * 60);
    while (B.steps < stop) {
      const v = g.player.vehicle;
      if (!v) { out.why = 'out of the car'; break; }
      if (Math.hypot(end.x - v.x, end.z - v.z) < 14) { out.why = 'arrived'; break; }
      if (o.until && o.until()) { out.why = 'until'; break; }
      const r = b.go({ pts, mph, maxS: Math.min(12, (stop - B.steps) / 60), untilStage: false, yield: o.yield, police: o.police });
      out.steps += r.steps;
      if (r.dbg) { out.backs += r.dbg.stuckBacks; out.sides += r.dbg.sides; out.uts += r.dbg.uts; }
      if (r.why !== 'time') { out.why = r.why; break; }
    }
    B.idle();
    B.counts.botBackOuts = (B.counts.botBackOuts || 0) + out.backs;
    return out;
  };
  B.drive = drive;
  const L = (B.legs = {});
  L.city = (a) => {
    const v = B.ensureCar();
    let pts = B.routeVia(v.x, v.z, [pick(SB), pick(SB), pick(SB)]);
    if (pts.length < 8) pts = B.routeAhead(900);
    const r = drive(pts, 28 + Math.round(B.rnd2() * 10), a.s || 60);
    return { ...r, points: pts.length };
  };
  L.highway = (a) => {
    const v = B.ensureCar();
    const from = B.crossAt('Collins Avenue', '17th Street');
    let pts;
    if (from) {
      const sp = B.roadSpot(from.x, from.z, false);
      if (sp) B.placeCar(v, sp.x, sp.z, sp.h);
      B.pump(60);
      pts = B.routeVia(v.x, v.z, NORTH);
    }
    if (!pts || pts.length < 8) pts = B.routeAhead(2000);
    const r = drive(pts, 70 + Math.round(B.rnd2() * 25), a.s || 45);
    return { ...r, points: pts.length, maxMph: Math.round(B.maxSp * 2.237) };
  };
  L.kicker = () => {
    const v = B.ensureCar();
    const spots = (g.stunts && g.stunts.spots) || [];
    const sp = spots.find((s) => s.id === 'stunt_miami_jump_2') || spots[0];
    if (!sp) return { skipped: 'no ramp on this map' };
    const rev = B.rnd2() < 0.5, hd = sp.heading + (rev ? Math.PI : 0), ch = Math.cos(hd), sh = Math.sin(hd);
    B.placeCar(v, sp.x - ch * 55, sp.z - sh * 55, hd, 0);
    B.pump(40);
    if (cfg.trace) B.camLog = [];
    const want = (30 + B.rnd2() * 30) * 0.44704;
    let air = 0, maxY = 0, stuck = 0, run = 0, n = 0;
    while (n < 60 * 18) {
      const al = (v.x - sp.x) * ch + (v.z - sp.z) * sh, flying = !!(v.air && v.air.on);
      if (al > 60 && !flying) break;
      // Aim down the ramp's own line.
      const tx = sp.x + ch * (al + 25), tz = sp.z + sh * (al + 25);
      let d = Math.atan2(tz - v.z, tx - v.x) - v.heading;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      const s = Math.hypot(v.vx, v.vz);
      src.steer = Math.max(-1, Math.min(1, d * 2)); src.throttle = s < want || Math.abs(al) < 12 ? 1 : 0; src.brake = 0;
      B.pump(1); n++;
      if (flying) air++;
      if ((v.y || 0) > maxY) maxY = v.y || 0;
      if (Math.abs(al) < (sp.half || 8) + 3 && s < 0.5 && n > 60) { run++; if (run > stuck) stuck = run; } else run = 0;
      if (g.player.vehicle !== v) break;
    }
    B.idle();
    if (stuck > 30) note('stood still at the kicker', stuck / 60, {});
    const camLog = B.camLog; B.camLog = null;
    return { airS: +(air / 60).toFixed(2), maxY: +maxY.toFixed(2), stuckS: +(stuck / 60).toFixed(2), s: +(n / 60).toFixed(1), rev, ...(camLog ? { camLog } : {}) };
  };
  L.chase = (a) => {
    const v = B.ensureCar();
    const heat = g.police && g.police.heat;
    if (!heat) return { skipped: 'no police' };
    if (g.story && g.story.active) return { skipped: 'in a mission' };
    if (g.story && g.story.closeResult) g.story.closeResult();
    // 4 stars: busts only happen from 4 (core/heat.js ARREST_FROM); automation takes jail (police autoBust).
    heat.level = 4; heat.points = 0; heat.grace = 0; heat.unseen = 0;
    const b0 = B.busted || 0, bal0 = g.wallet ? g.wallet.balance : 0, t0 = B.steps;
    let pts = B.routeVia(v.x, v.z, [pick(SB), pick(SB)]);
    if (pts.length < 8) pts = B.routeAhead(700);
    const fl = drive(pts, 45, a.flee || 25, { police: false, until: () => (B.busted || 0) > b0 || heat.level === 0 });
    // Then stop, as a player who gives up: Busted comes with two units within 20 m for 4 s.
    let n = 0;
    src.brake = 1;
    while (n < 60 * (a.wait || 75) && (B.busted || 0) === b0 && heat.level > 0) { if (n > 90) { src.brake = 0; src.handbrake = true; } B.pump(1); n++; }
    B.idle();
    const busted = (B.busted || 0) > b0;
    const out = { busted, lost: !busted && heat.level === 0, fleeS: +(fl.steps / 60).toFixed(1), waitS: +(n / 60).toFixed(1), s: +((B.steps - t0) / 60).toFixed(1), fine: g.wallet ? bal0 - g.wallet.balance : 0, starsAfter: heat.level };
    if (!busted && heat.level > 0) { note('chase did not end', (B.steps - t0) / 60, { stars: heat.level, cars: g.police.cars ? g.police.cars.length : 0 }); heat.level = 0; heat.points = 0; g.player.wanted = 0; }
    // The card closes by itself.
    B.pump(60 * 6);
    const card = document.querySelector('[data-role=story-result]');
    out.cardOpenAfter = !!card && !card.classList.contains('rw-story-off');
    if (out.cardOpenAfter) { note('left open after a leg', 1, { open: 'Busted card after 6 s' }); B.uiStuck++; if (g.story.closeResult) g.story.closeResult(); }
    return out;
  };
  const craft = (kind) => {
    const p = g.player;
    let best = null, bd = 1e12;
    for (const o of g.vehicles) { if (o.kind !== kind || o.wrecked || o.removed || o.driver) continue; const d = Math.hypot(o.x - p.x, o.z - p.z); if (d < bd) { bd = d; best = o; } }
    if (!best) return null;
    const v = p.vehicle;
    if (v) { v.driver = null; v.speed = v.vx = v.vz = 0; p.vehicle = null; g.setPlayerMode('foot'); }
    const w = p.walker;
    w.x = w.px = best.x; w.z = w.pz = best.z;
    g.enterVehicle(best);
    g.snapCam();
    B.load(240);
    return g.player.vehicle === best ? best : null;
  };
  L.boat = (a) => {
    const o = craft('boat');
    if (!o) return { skipped: 'no boat on this map' };
    B.pump(60);
    const x0 = o.x, z0 = o.z, N2 = Math.round((a.s || 40) * 60);
    let land = 0, maxSp = 0;
    for (let n = 0; n < N2 && g.player.vehicle === o; n++) {
      src.throttle = 1; src.steer = Math.sin(n / 140) * 0.5; src.boost = n % 600 > 420;
      B.pump(1);
      const s = Math.hypot(o.vx || 0, o.vz || 0);
      if (s > maxSp) maxSp = s;
      if (c.isGround && c.isGround(o.x, o.z) && s < 0.5) land++; else land = 0;
      if (land === 300) note('boat stood on land for 5 s', 5, {});
    }
    B.idle();
    const out = { moved: Math.round(Math.hypot(o.x - x0, o.z - z0)), maxMph: Math.round(maxSp * 2.237), wrecked: !!o.wrecked };
    B.ensureCar();
    B.pump(60);
    return out;
  };
  L.heli = (a) => {
    const o = craft('heli');
    if (!o) return { skipped: 'no helicopter on this map' };
    B.pump(60);
    const x0 = o.x, z0 = o.z, N2 = Math.round((a.s || 45) * 60);
    let maxY = 0, n = 0;
    for (; n < N2 && g.player.vehicle === o && !o.wrecked; n++) {
      const y = o.y || 0;
      // Up to about 60 m, forward and round, then down again for the last third.
      const down = n > N2 * 0.66;
      src.throttle = !down && y < 60 ? 1 : 0; src.brake = down ? 0.6 : 0; src.pitch = !down && y > 25 ? 0.7 : 0; src.steer = y > 25 ? Math.sin(n / 200) * 0.6 : 0;
      B.pump(1);
      if (y > maxY) maxY = y;
    }
    B.idle();
    const out = { moved: Math.round(Math.hypot(o.x - x0, o.z - z0)), maxY: Math.round(maxY), endY: +(o.y || 0).toFixed(1), wrecked: !!o.wrecked, s: +(n / 60).toFixed(1) };
    B.ensureCar();
    B.pump(60);
    return out;
  };
  L.shop = () => {
    const I = g.interiors, b = g.__bot;
    if (!I || !I.places || !I.places.length) return { skipped: 'no shops on this map' };
    if (g.police && g.police.heat && g.police.heat.level > 0) { g.police.heat.level = 0; g.police.heat.points = 0; g.player.wanted = 0; B.pump(120); }
    B.ensureCar();
    b.out();
    if (g.player.mode !== 'foot') return { fail: 'could not step out' };
    const pl = I.places[(B.rnd2() * I.places.length) | 0], f = pl.frame;
    const wpt = (u, v) => ({ x: f.ox + f.tx * u - f.nx * v, z: f.oz + f.tz * u - f.nz * v });
    B.placeWalker(pl.door.x + f.nx * 2.5, pl.door.z + f.nz * 2.5, Math.atan2(-f.nz, -f.nx));
    B.pump(40);
    // Walk to the door and press ENTER.
    let n = 0;
    const w = g.player.walker;
    while (n < 60 * 8 && !I.inside) {
      if (Math.hypot(pl.door.x - w.x, pl.door.z - w.z) > 0.8) b.stick(src, pl.door.x, pl.door.z); else { src.moveX = src.moveY = 0; src.throttle = 0; }
      if (n % 30 === 10) g.input.press('enter'); else if (n % 30 === 16) g.input.release('enter');
      B.pump(1); n++;
    }
    g.input.release('enter'); B.idle();
    // A wanted level keeps a shop's door shut (systems/interiors.js): not a failed leg.
    const out = { shop: pl.id, walkedIn: !!I.inside, wantedAtDoor: !I.inside && !!((g.police && g.police.stars > 0) || g.player.wanted > 0) };
    if (!I.inside) { out.forced = !!I.enter(pl.id); if (!out.forced) return { ...out, fail: 'could not enter' }; }
    B.load(120);
    B.pump(60);
    // To the counter, the panel open and shut.
    const cu = I.layout && I.layout.customer, cp = cu ? wpt(cu.u, cu.v) : null;
    n = 0;
    while (cp && n < 60 * 10 && !(I.prompt && /ENTER/.test(I.prompt) && Math.hypot(cp.x - w.x, cp.z - w.z) < 0.7)) { b.stick(src, cp.x, cp.z); B.pump(1); n++; }
    B.idle();
    out.atCounter = !!(I.prompt && /ENTER/.test(I.prompt));
    g.input.press('enter'); B.pump(3); g.input.release('enter'); B.pump(30);
    out.panel = !!(I.panelOpen || (g.wallet && g.wallet.open));
    B.pump(60);
    g.input.press('pause'); B.pump(3); g.input.release('pause'); B.pump(20);
    out.panelClosed = !(I.panelOpen || (g.wallet && g.wallet.open)) && !g.paused;
    if (!out.panelClosed) { note('left open after a leg', 1, { open: 'store panel after the pause key' }); B.uiStuck++; B.closeAll(); if (!I.inside) I.enter(pl.id); }
    // Back out through the door.
    const dw = { x: pl.door.x + f.nx * 2, z: pl.door.z + f.nz * 2 };
    n = 0;
    while (n < 60 * 12 && I.inside) { b.stick(src, dw.x, dw.z); B.pump(1); n++; }
    B.idle();
    out.walkedOut = !I.inside;
    if (I.inside) { I.leave(true); }
    B.load(120);
    B.pump(40);
    out.fail = !out.walkedIn && !out.wantedAtDoor ? 'the door did not take ENTER' : !out.atCounter ? 'never reached the counter' : !out.panel ? 'the counter did not open its panel' : !out.walkedOut ? 'could not walk out' : undefined;
    B.ensureCar();
    B.pump(30);
    return out;
  };
  L.pause = () => {
    const p = g.player, v = p.vehicle;
    const t0 = g.time, x0 = p.x, z0 = p.z, sp0 = v ? v.speed : 0;
    g.input.press('pause'); B.pump(2); g.input.release('pause');
    const paused = g.paused, menu = g.menu.isOpen();
    B.pump(180);
    const frozen = g.time === t0 || Math.abs(g.time - t0) < 0.05;
    const moved = Math.hypot(p.x - x0, p.z - z0);
    g.input.press('pause'); B.pump(2); g.input.release('pause'); B.pump(4);
    if (g.menu.isOpen()) g.menu.close();
    const resumed = !g.paused && !g.menu.isOpen();
    B.pump(60);
    const out = { paused, menu, frozen, moved: +moved.toFixed(2), resumed, runsAfter: g.time > t0 + 0.5, speedKept: v ? Math.abs((v.speed || 0) - sp0) < 6 : true };
    out.fail = !paused ? 'the pause key did not pause' : !frozen || moved > 0.5 ? 'the game moved while paused' : !resumed ? 'did not resume' : !out.runsAfter ? 'the clock stood still after resume' : undefined;
    return out;
  };
  L.map = () => {
    g.input.press('map'); B.pump(2); g.input.release('map'); B.pump(4);
    const open = g.map.fullMap.isOpen(), paused = g.paused;
    B.pump(90);
    g.input.press('map'); B.pump(2); g.input.release('map'); B.pump(4);
    if (g.map.fullMap.isOpen()) g.map.fullMap.close();
    const closed = !g.map.fullMap.isOpen();
    B.pump(20);
    return { open, paused, closed, runs: !g.paused, fail: !open ? 'the map did not open' : !closed ? 'the map did not close' : g.paused ? 'paused after the map' : undefined };
  };
  L.photo = () => {
    const pm = g.photoMode;
    if (!pm) return { skipped: 'no photo mode' };
    const clock0 = g.clock;
    const ok = pm.open();
    B.pump(40);
    try { if (pm.nudge) pm.nudge(0.4); if (pm.setFilter) pm.setFilter('noir'); } catch (e) { keep('photo', e); }
    B.pump(40);
    const active = pm.active;
    pm.close();
    B.pump(20);
    return { opened: ok, active, closed: !pm.active, runs: !g.paused, clockBack: Math.abs((g.clock || 0) - (clock0 || 0)) < 0.2, fail: !ok ? 'photo mode did not open' : pm.active ? 'photo mode did not close' : g.paused ? 'paused after photo mode' : undefined };
  };
  L.phone = () => {
    const ph = g.phone;
    if (!ph || !ph.open) return { skipped: 'no phone' };
    const ok = ph.open();
    B.pump(30);
    try { if (ph.app) ph.app('camera'); } catch (e) { keep('phone', e); }
    B.pump(40);
    ph.close();
    B.pump(20);
    return { opened: ok, closed: !ph.isOpen(), runs: !g.paused, fail: ph.isOpen() ? 'the phone did not close' : g.paused ? 'paused after the phone' : undefined };
  };
  L.foot = (a) => {
    const b = g.__bot, v = B.ensureCar();
    src.brake = 1; let n = 0; while (Math.abs(v.speed || 0) > 0.2 && n < 600) { B.pump(1); n++; } B.idle();
    if (!b.out()) return { fail: 'could not step out' };
    const w = g.player.walker, h = v.heading, x0 = w.x, z0 = w.z;
    // Along the car's street, a walk of about 25 m and back.
    const to = { x: w.x + Math.cos(h) * 22 - Math.sin(h) * 3, z: w.z + Math.sin(h) * 22 + Math.cos(h) * 3 };
    const r1 = b.walk(to, a.s ? a.s / 2 : 14);
    const far = Math.hypot(w.x - x0, w.z - z0);
    const r2 = b.walk({ x: x0, z: z0 }, a.s ? a.s / 2 : 14);
    const back = b.board(v, 20);
    if (!back) { note('could not get back in the car on foot', 1, { d: +Math.hypot(v.x - w.x, v.z - w.z).toFixed(1) }); B.ensureCar(); }
    B.idle();
    return { walked: +far.toFixed(1), detours: (r1.detours || 0) + (r2.detours || 0), boarded: back };
  };
  L.respawn = () => {
    const p = g.player;
    B.ensureCar();
    g.input.press('respawn'); B.pump(2); g.input.release('respawn'); B.pump(60);
    const onRoad = c.onRoad ? !!c.onRoad(p.x, p.z) : true, inB = c.inBuilding ? !!c.inBuilding(p.x, p.z) : false;
    return { onRoad, inBuilding: inB, mode: p.mode, fail: inB ? 'respawned inside a building' : undefined };
  };
  L.wait = (a) => { B.pump(Math.round((a.s || 5) * 60)); return {}; };
  B.runLeg = (name, a) => {
    B.leg = name;
    B.sky();
    const t0 = B.steps;
    let r;
    try { r = L[name](a || {}); } catch (e) { keep('leg ' + name, e); r = { fail: 'threw: ' + String(e && e.message) }; }
    if (r && r.fail) { B.counts.legFails = (B.counts.legFails || 0) + 1; note('leg failed: ' + name, 1, { why: r.fail }); }
    const after = B.afterLeg(name);
    const rec = { leg: name, t0: +(t0 / 60).toFixed(1), s: +((B.steps - t0) / 60).toFixed(1), ...r, ...after };
    if (B.legLog.length < 4000) B.legLog.push(rec);
    return rec;
  };

  // ---- the numbers ----
  B.finish = () => {
    const info = g.renderer.info;
    const errs = g.errors && g.errors.list ? g.errors.list.map((e) => `${e.where} (${e.n}x): ${String(e.stack || e.message).slice(0, 500)}`) : [];
    const cnt = (k) => B.counts[k] || 0;
    let glitches = 0;
    for (const k of Object.keys(B.counts)) if (k.indexOf('glitch:') === 0) glitches += B.counts[k];
    let recOther = 0;
    for (const k of Object.keys(B.recJumps)) if (k !== 'camera') recOther += B.recJumps[k];
    return {
      numbers: {
        gameMinutes: +(B.steps / 3600).toFixed(2), steps: B.steps, frames: B.frames, framesDrawnByGpu: B.realFrames, metersMoved: Math.round(B.meters), maxMph: Math.round(B.maxSp * 2.237),
        frameMsMean: +(B.workSum / Math.max(1, B.workN)).toFixed(2), frameMsMax: +B.frameMax.toFixed(1),
        framesOver16: B.over.f16, framesOver33: B.over.f33, framesOver50: B.over.f50, framesOver100: B.over.f100,
        stepMsMean: +(B.stepSum / Math.max(1, B.steps)).toFixed(3), stepMsMax: +B.stepMax.toFixed(1), stepsOver8: B.over.s8, stepsOver12: B.over.s12,
        uploadKbMax: B.up.maxKb, uploadBufsMax: B.up.maxBufs, callsMax: B.callsMax, callsAvg: Math.round(B.callsSum / Math.max(1, B.realFrames)), trianglesMax: B.trisMax, trianglesAvg: Math.round(B.trisSum / Math.max(1, B.realFrames)),
        programsStart: B.programsStart, programsMax: B.programs, lateCompiles: cnt('shader program compiled after the warm-up'),
        gameErrors: errs.length + B.caught.length,
        wedgeMaxS: +(B.wedgeMax / 60).toFixed(2), wedges: cnt('wedged over 2 s'),
        camJumps: cnt('camera jump over 1 ft'), camSwings: cnt('camera swing over 1 ft in a turn'), camEasedLong: cnt('camera eased over 1 ft in a long frame'), camJumpWorstM: +Math.max(0, ...(B.notes['camera jump over 1 ft'] || []).map((q) => q.value)).toFixed(2),
        recorderCameraJumps: B.recJumps.camera || 0, recorderJumps: recOther,
        glitches, simJumps: cnt('sim jump'), meshOff: cnt('drawn car off its physics'),
        tilesShown: cnt('tilesShown'), tilesLate: cnt('street tile first shown near the camera'), carPops: cnt('car appeared in view inside 60 m'),
        flickerMaxPct: +B.flickerMax.toFixed(3), flickerEdgeMaxPct: +B.flickerEdgeMax.toFixed(2), flickerMeanPct: +(B.flickerSum / Math.max(1, B.flickerN)).toFixed(3), flickerProbes: B.flickerN,
        uiStuck: B.uiStuck, trafficStalled: cnt('traffic car stood still for a minute'), legFails: cnt('legFails'), botBackOuts: cnt('botBackOuts'), busted: B.busted || 0, carsSpawned: cnt('carsSpawned'),
        geometries: info.memory.geometries, textures: info.memory.textures, vehiclesAtEnd: g.vehicles.length,
        machineLoadMean: +((B.calSum || 0) / Math.max(1, B.calN || 0) / (B.calMin || 1)).toFixed(2), machineLoadMax: +((B.calMax || 0) / (B.calMin || 1)).toFixed(2), calibrationMs: +(B.calMin || 0).toFixed(3),
        pixelRatio: +g.renderer.getPixelRatio().toFixed(3), drawnWidth: el.width, drawnHeight: el.height, realEvery: B.real,
      },
      hist: Array.from(B.hist), stepHist: Array.from(B.stepHist), glHist: Array.from(B.glHist), streamHist: Array.from(B.streamMs),
      textures: { made: B.tex.made, freed: B.tex.freed, live: B.tex.live, everInScene: B.tex.seen.size, owners: B.tex.ownerCount, late: B.tex.owners },
      heap: B.heap, counts: B.counts, notes: B.notes, worstFrames: B.worstFrames.sort((a, b) => b.ms - a.ms), worstSteps: B.worstSteps.sort((a, b) => b.ms - a.ms),
      at: { calls: B.callsAt, triangles: B.trisAt, programs: B.programsAt, wedge: B.wedgeAt }, modes: B.modes, slowCanvas: B.slowCanvas, uploads: B.up.top, camTrails: B.camTrails, story: B.story, gameErrors: errs, caught: B.caught, legs: B.legLog,
    };
  };
  const tn = g.graphics && g.graphics.tierNow ? g.graphics.tierNow() : null;
  return { real, drawn: [el.width, el.height], ratio: g.renderer.getPixelRatio(), tier: tn ? tn.name : '?', quality: g.quality, programs: g.renderer.info.programs ? g.renderer.info.programs.length : 0, map: c.mapId || c.map || '', hour: g.clock, weather: g.weather ? g.weather.name : '', nodes: N.length, gc: typeof window.gc === 'function', mode: g.player.mode, story: !!(g.story && g.story.on), active: g.story ? g.story.active : '' };
}

// ---- node side ---------------------------------------------------------------------
async function loadChromium() {
  try {
    return (await import('playwright')).chromium;
  } catch {
    return createRequire('/opt/node-tools/node_modules/')('playwright').chromium;
  }
}
const flagsOf = (argv) => { const f = {}; for (const a of argv) if (a.startsWith('--')) { const [k, v] = a.slice(2).split('='); f[k] = v === undefined ? true : v; } return f; };
const T0 = Date.UTC(2026, 11, 8, 15, 0, 0); // the fixed calendar day of every run

/** The story from the title's Play button: the cold open, A1, A2 and A3 (the driver of scripts/seen/play-slice.mjs). */
async function playStory(page, log) {
  const out = {};
  const ev = (f, a) => page.evaluate(f, a);
  // The cold open: pump until A1 runs; the steering question is answered as a player would.
  out.open = await ev(() => {
    const g = window.__rw, B = window.__bi, s = g.story;
    B.leg = 'story: cold open';
    let n = 0, asked = 0;
    while (s.active !== 'A1' && n < 60 * 40) {
      B.pump(1); n++;
      const ask = document.querySelector('.rw-menu-ask button');
      if (ask) { ask.click(); asked++; }
    }
    B.load(240);
    return { active: s.active, waitedS: +(n / 60).toFixed(1), asked, reel: !!(g.introReel && g.introReel.active) };
  });
  log('story: cold open ' + JSON.stringify(out.open));
  if (out.open.active !== 'A1') return out;
  out.a1 = await ev(() => {
    const g = window.__rw, B = window.__bi, s = g.story, b = g.__bot, home = g.storySlice.home;
    B.leg = 'story: A1';
    const answer = () => { const ask = document.querySelector('.rw-menu-ask button'); if (ask) { ask.click(); return 1; } return 0; };
    let asked = 0;
    const route = B.routeAhead(560);
    const legs = [];
    for (let k = 0; k < 4 && s.active === 'A1' && s.run.stage < 3; k++) { asked += answer(); const r = b.go({ pts: route, mph: 36, maxS: 60 }); legs.push([r.why, r.steps, r.stage]); }
    asked += answer();
    legs.push(['bay', b.go({ goal: home.bay, mph: 25, stop: true, stopR: 1.6, maxS: 80 }).why]);
    if (s.active === 'A1' && s.run.stage === 4) legs.push(['bay2', b.go({ goal: home.bay, mph: 25, stop: true, stopR: 1.2, maxS: 60 }).why]);
    asked += answer();
    // "Tap the mini-map twice": two real pointer taps.
    const cv = g.hud.minimapCanvas, r = cv.getBoundingClientRect();
    const tap = () => cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch', clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
    tap(); B.pump(6); tap();
    let n = 0;
    while (n < 60 && !g.map.fullMap.isOpen()) { B.pump(1); n++; }
    const mapOpen = g.map.fullMap.isOpen();
    B.pump(30);
    if (g.map.fullMap.isOpen()) { g.input.press('map'); B.pump(2); g.input.release('map'); B.pump(2); }
    if (g.map.fullMap.isOpen()) g.map.fullMap.close();
    if (g.paused) g.paused = false;
    b.wait(5, 12);
    const w = b.walk(home.door, 40);
    n = 0;
    while (s.active === 'A1' && n < 60 * 3) { B.pump(1); n++; }
    const d = B.story.done.A1;
    B.idle();
    return { legs, asked, mapOpen, walk: w ? +w.d.toFixed(1) : -1, done: !!d, s: d ? +(d.t - B.story.start.A1).toFixed(1) : -1, medal: d ? d.medal : '', stage: s.run ? s.run.stage : -1 };
  });
  log('story: A1 ' + JSON.stringify(out.a1));
  await ev(() => window.__bi.afterLeg('story A1'));
  if (!out.a1.done) return out;
  out.a2 = await ev(() => {
    const g = window.__rw, B = window.__bi, s = g.story, b = g.__bot, sl = g.storySlice, src = B.src;
    B.leg = 'story: A2';
    const o = {};
    const p = s.placeOf('A2');
    if (!p) return { done: false, why: 'no A2 place' };
    b.out();
    const w = g.player.walker;
    let n = 0;
    while (s.active !== 'A2' && n < 60 * 90) {
      if (Math.hypot(p.x - w.x, p.z - w.z) > 1.2) b.stick(src, p.x, p.z); else { src.moveX = src.moveY = 0; src.throttle = 0; }
      if (s.offered === 'A2' && n % 20 === 0) { const el = document.querySelector('[data-role="story-start"]'); if (el && el.offsetParent !== null) el.click(); }
      B.pump(1); n++;
    }
    B.idle();
    o.walkS = +(n / 60).toFixed(1); o.started = s.active === 'A2';
    if (!o.started) return { ...o, done: false };
    o.boarded = b.board(sl.van, 30);
    o.legs = [];
    for (let k = 0; k < 6 && s.active === 'A2'; k++) o.legs.push(b.go({ mph: 35, stop: true, stopR: 2.5, maxS: 80 }).why);
    let m = 0;
    while (s.active === 'A2' && m < 60 * 3) { B.pump(1); m++; }
    const d = B.story.done.A2;
    B.idle();
    o.done = !!d; o.s = d ? +(d.t - B.story.start.A2).toFixed(1) : -1; o.medal = d ? d.medal : '';
    return o;
  });
  log('story: A2 ' + JSON.stringify(out.a2));
  await ev(() => window.__bi.afterLeg('story A2'));
  if (!out.a2.done) return out;
  out.a3 = await ev(() => {
    const g = window.__rw, B = window.__bi, s = g.story, b = g.__bot, sl = g.storySlice;
    B.leg = 'story: A3';
    const o = {};
    const p = s.placeOf('A3');
    if (!p) return { done: false, why: 'no A3 place' };
    if (g.map.setWaypoint) g.map.setWaypoint({ x: p.x, z: p.z });
    B.pump(30);
    o.toClub = g.player.vehicle ? b.go({ goal: p, mph: 35, stop: true, stopR: 3, untilStage: false, maxS: 120 }).why : 'no car';
    let n = 0;
    while (s.active !== 'A3' && n < 60 * 20) {
      if (s.offered === 'A3' && n % 20 === 0) { const el = document.querySelector('[data-role="story-start"]'); if (el && el.offsetParent !== null) el.click(); }
      B.pump(1); n++;
    }
    o.started = s.active === 'A3';
    if (!o.started) return { ...o, done: false };
    b.out();
    o.boarded = b.board(sl.sports, 30);
    if (!o.boarded) return { ...o, done: false };
    o.legs = [];
    const x0 = g.player.vehicle.x, z0 = g.player.vehicle.z;
    const goals = [sl.home.bay, s.placeOf('A1'), sl.home.bay, s.placeOf('A1'), sl.home.bay];
    let flee = null, last = null;
    for (let k = 0; k < goals.length * 3 && s.active === 'A3' && s.run.stage === 1; k++) {
      const gk = goals[Math.floor(k / 3)];
      const goal = flee || { x: gk.x, z: gk.z };
      const car = g.player.vehicle;
      if (!flee && last === 'time' && car && Math.hypot(car.x - x0, car.z - z0) < 120) {
        let cop = null, cd = 1e9;
        for (const q of g.police.cars) { if (!q || q.removed) continue; const d = Math.hypot(q.x - car.x, q.z - car.z); if (d < cd) { cd = d; cop = q; } }
        if (cop && cd < 60) {
          const ax = (car.x - cop.x) / (cd || 1), az = (car.z - cop.z) / (cd || 1);
          let best = -2;
          for (const nd of g.city.nodes) {
            const dx = nd.x - car.x, dz = nd.z - car.z, d = Math.hypot(dx, dz);
            if (d < 300 || d > 600) continue;
            const dot = (dx * ax + dz * az) / d;
            if (dot > best) { best = dot; goal.x = nd.x; goal.z = nd.z; }
          }
          if (best > -2) flee = goal;
        }
      }
      if (g.map.setWaypoint) g.map.setWaypoint(goal);
      B.pump(20);
      last = b.go({ goal, mph: 50, police: false, maxS: 15 }).why;
      o.legs.push(last);
    }
    if (g.map.clearWaypoint) g.map.clearWaypoint();
    for (let k = 0; k < 3 && s.active === 'A3'; k++) o.legs.push(b.go({ mph: 40, stop: true, stopR: 3, maxS: 90 }).why);
    let m = 0;
    while (s.active === 'A3' && m < 60 * 3) { B.pump(1); m++; }
    const d = B.story.done.A3;
    B.idle();
    o.done = !!d; o.s = d ? +(d.t - B.story.start.A3).toFixed(1) : -1; o.medal = d ? d.medal : '';
    return o;
  });
  log('story: A3 ' + JSON.stringify(out.a3));
  await ev(() => window.__bi.afterLeg('story A3'));
  return out;
}

/** Every HUD part and menu at this screen size (the measures of scripts/seen/ui.mjs). */
async function uiCheck(page, profile) {
  const { measure, MUST_FIT } = await import('./seen/ui.mjs');
  const ev = (f, a) => page.evaluate(f, a);
  const res = { screens: 0, outside: [], small: [], tiny: [], scrolls: [], hud: null };
  await ev(() => { window.__bi.closeAll(); window.__bi.ensureCar(); window.__bi.pump(30); });
  // The HUD in play: every visible button and panel of the UI layer inside the screen, no two touch buttons over each other.
  res.hud = await ev(() => {
    const root = document.getElementById('ui');
    const W = innerWidth, H = innerHeight, out = { parts: 0, outside: [], overlap: [] };
    if (!root) return out;
    const vis = (e) => { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05) return false; const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2; };
    const shown = (e) => { for (let p = e; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05) return false; } return true; };
    const btns = [];
    for (const e of root.querySelectorAll('button, canvas, [role="button"], .rw-pill, .rw-prompt')) {
      if (!vis(e) || !shown(e)) continue;
      const r = e.getBoundingClientRect();
      out.parts++;
      const name = (e.getAttribute('aria-label') || e.textContent || e.className || e.tagName).toString().trim().slice(0, 24);
      if (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1) out.outside.push(`${name} [${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}]`);
      if (e.tagName === 'BUTTON' && getComputedStyle(e).pointerEvents !== 'none') btns.push([name, r]);
    }
    for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) {
      const A = btns[i][1], C = btns[j][1];
      const ox = Math.min(A.right, C.right) - Math.max(A.left, C.left), oz = Math.min(A.bottom, C.bottom) - Math.max(A.top, C.top);
      if (ox > 6 && oz > 6) out.overlap.push(btns[i][0] + ' / ' + btns[j][0]);
    }
    return out;
  });
  const menu = (id, group) => () => ev(([id, group]) => {
    const g = window.__rw;
    g.menu.open(id);
    if (group) { const b = [...document.querySelectorAll('.rw-menu-groups button')].find((x) => x.dataset.group === group); if (b) b.click(); }
    return g.menu.isOpen() ? '.rw-menu' : null;
  }, [id, group || '']);
  const SCREENS = [
    ['pause', menu('resume')], ['stats', menu('stats')], ['settings-controls', menu('settings', 'controls')], ['settings-sound', menu('settings', 'sound')],
    ['settings-game', menu('settings', 'game')], ['settings-display', menu('settings', 'display')], ['help', menu('help')], ['access', menu('access')],
    ['newgame', menu('newgame')], ['records', menu('records')],
    ['map', () => ev(() => { const g = window.__rw; g.input.press('map'); window.__bi.pump(2); g.input.release('map'); window.__bi.pump(2); return g.map.fullMap.isOpen() ? '.rw-map-root' : null; })],
    ['phone-home', () => ev(() => { const g = window.__rw; if (!g.phone) return null; g.phone.open(); return g.phone.isOpen() ? '.rw-ph' : null; })],
    ['photo', () => ev(() => { const g = window.__rw; if (!g.photoMode) return null; g.photoMode.open(); window.__bi.pump(2); return g.photoMode.active ? '.rw-pm' : null; })],
    ['weapons-shop', () => ev(() => { const g = window.__rw; return g.wallet && g.wallet.openShop && g.wallet.openShop() ? '.rw-shop' : null; })],
  ];
  for (const [name, open] of SCREENS) {
    await ev(() => window.__bi.closeAll());
    let sel;
    try { sel = await open(); } catch { sel = null; }
    if (!sel) continue;
    await page.waitForTimeout(200);
    await ev(() => window.__bi.pump(2));
    const m = await ev(measure, [sel, 0, 48, 16, 12]);
    res.screens++;
    for (const x of m.outside) res.outside.push(name + ': ' + x);
    for (const x of m.small) res.small.push(name + ': ' + x);
    for (const x of m.tiny) res.tiny.push(name + ': ' + x);
    if (m.scrolls && profile.h >= 360 && name in MUST_FIT && profile.w >= MUST_FIT[name]) res.scrolls.push(name + ': ' + m.scroll.join(' | '));
  }
  await ev(() => { window.__bi.closeAll(); window.__bi.pump(20); });
  return res;
}

/** Save, reload, Continue from the title: the same place, craft, points and story. */
async function saveRoundTrip(page, url, errors, log) {
  const snap = () => page.evaluate(() => {
    const g = window.__rw, p = g.player, v = p.vehicle, w = g.progress;
    return {
      x: p.x, z: p.z, mode: p.mode, spec: v ? (v.spec && v.spec.id) || v.kind : '', balance: g.wallet ? g.wallet.balance : null,
      medals: Object.keys(w.medals || {}).length, quality: g.quality, owned: (w.wallet && w.wallet.owned ? w.wallet.owned.length : 0), map: g.city.mapId || '',
      keys: (() => {
        // Every leaf of the saved progress by its path (the session, the place, is judged by the distance).
        const flat = {};
        const walk = (o, pre) => { if (o && typeof o === 'object') { for (const k of Object.keys(o)) walk(o[k], pre + '.' + k); } else if (o !== undefined) flat[pre] = o; };
        for (const k of Object.keys(w)) if (k !== 'session') walk(w[k], k);
        return flat;
      })(),
    };
  });
  const out = { ok: false };
  const before = await page.evaluate(() => {
    const g = window.__rw, B = window.__bi;
    B.closeAll(); B.ensureCar();
    const src = B.src; src.brake = 1; B.pump(180); B.idle(); B.pump(30);
    const ok = g.saveSession();
    try { sessionStorage.setItem('biFree', '1'); } catch { /* no storage */ }
    return { saved: ok, bytes: (localStorage.getItem('rustwater.save.v1') || '').length };
  });
  const a = await snap();
  const e0 = errors.length;
  await page.goto(url.replace('?autostart&', '?').replace('?autostart', '?'));
  await page.waitForFunction(() => { const b = document.getElementById('play'); return b && !b.disabled && window.__rw; }, null, { timeout: 300000, polling: 250 });
  const can = await page.evaluate(() => { const c = document.getElementById('continue'); return !!c && !c.hidden && !c.disabled; });
  out.continueOffered = can;
  if (!can) { out.why = 'Continue is not offered after the reload'; out.before = a; return out; }
  await page.evaluate(() => document.getElementById('continue').click());
  // Continue fades through a veil on real timers, with the game's own loop running.
  await page.waitForFunction(() => { const g = window.__rw, b = document.getElementById('boot'); return g && g.loop.running && b && b.style.display === 'none'; }, null, { timeout: 60000, polling: 250 });
  // The game has to run a full game second on its own loop (however busy this machine is).
  // The software GL takes seconds for a frame at phone density: the loop's own frames go undrawn here.
  await page.evaluate(() => { window.__rw.renderer.render = () => {}; });
  // A save from before the story began opens it now: its one question is answered as a player would.
  await page.waitForFunction(() => { const ask = document.querySelector('.rw-menu-ask button'); if (ask) ask.click(); return window.__rw.time > 1; }, null, { timeout: 120000, polling: 250 }).catch(() => {});
  const b = await snap();
  const ran = await page.evaluate(() => {
    const g = window.__rw; const t = g.time, running = g.loop.running; g.loop.stop();
    const shown = (id) => { const e = document.getElementById(id); return !!e && !e.hidden && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden'; };
    return { time: t, paused: g.paused, errors: g.errors ? g.errors.count : 0, running, titleCam: !!(g.titleCam && g.titleCam.active), menu: !!(g.menu && g.menu.isOpen && g.menu.isOpen()), rotate: shown('rotate'), boot: shown('boot'), hidden: document.hidden, audio: g.audio && g.audio.output && g.audio.output.context ? g.audio.output.context.state : '', story: g.story && g.story.active ? g.story.active.id || true : null, cards: [...document.querySelectorAll('[class*=card],[id*=card],[class*=veil],[id*=veil]')].filter((e) => getComputedStyle(e).display !== 'none' && e.offsetWidth > 0).map((e) => e.id || e.className).slice(0, 8) };
  });
  const moved = Math.hypot(a.x - b.x, a.z - b.z);
  out.before = a; out.after = b; out.movedM = +moved.toFixed(1); out.saved = before.saved; out.bytes = before.bytes; out.ranS = +ran.time.toFixed(1); out.ran = ran; out.errorsAfter = errors.length - e0 + ran.errors;
  out.differs = [...new Set([...Object.keys(a.keys), ...Object.keys(b.keys)])].filter((k) => !Object.is(a.keys[k], b.keys[k]))
    // The steering question of a story that begins after Continue leaves its own mark.
    .filter((k) => !(k === 'medals.hint_steer' && a.keys[k] === undefined))
    // The odometers count the game second that ran after Continue (the place is judged by the distance moved).
    .filter((k) => !((k === 'stats.distance' || k.startsWith('loop.dist.')) && Math.abs(a.keys[k] - b.keys[k]) < 25));
  out.differsDetail = out.differs.slice(0, 12).map((k) => `${k}: ${String(a.keys[k]).slice(0, 80)} -> ${String(b.keys[k]).slice(0, 80)}`);
  delete a.keys; delete b.keys;
  const same = a.mode === b.mode && a.spec === b.spec && a.balance === b.balance && a.quality === b.quality && a.owned === b.owned && out.differs.length === 0;
  out.ok = !!before.saved && same && moved < 25 && ran.time > 0.5 && out.errorsAfter === 0;
  if (!out.ok) out.why = !before.saved ? 'the save was refused' : !same ? 'the state differs' : moved >= 25 ? 'the place differs by ' + moved.toFixed(0) + ' m' : ran.time <= 0.5 ? 'the game did not run after Continue' : 'errors after Continue';
  log('save round trip: ' + JSON.stringify({ ok: out.ok, why: out.why, movedM: out.movedM, ranS: out.ranS }));
  return out;
}

export // The game goes full screen on a real tap (main.js goFullscreen); a full screen window cannot be resized.
async function setSize(page, size) {
  await page.evaluate(() => (document.fullscreenElement && document.exitFullscreen ? document.exitFullscreen().catch(() => {}) : null));
  await page.setViewportSize(size);
}
async function runProfile(profile, flags = {}) {
  const { buildGame, serve } = await import('./build.mjs');
  const { installBot } = await import('./seen/play-slice.mjs');
  const { NEAR_BY_TIER } = await import('../src/render/realcity.js');
  const { MAX_STEPS } = await import('../src/core/loop.js');
  const t0 = Date.now();
  const log = (s) => console.log(`[${profile.name} ${((Date.now() - t0) / 1000).toFixed(0)} s] ${s}`);
  const dist = flags.dist ? resolve(String(flags.dist)) : join(tmpdir(), 'rustwater-burnin-dist' + (flags.dev ? '-dev' : ''));
  if (!flags['no-build'] && !flags.dist) await buildGame(flags.dev ? { minify: false, outDir: dist } : { outDir: dist });
  const minutes = Number(flags.minutes) || profile.minutes || 10;
  const seed = Number(flags.seed) || 20261208;
  const map = typeof flags.map === 'string' ? flags.map : 'south-beach';
  const story = profile.story && !flags['no-story'] && map === 'south-beach';
  const server = await serve(0, dist);
  const chromium = await loadChromium();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc', '--autoplay-policy=no-user-gesture-required'] });
  // A portrait profile loads held upright (the rotate cover over a paused game), is turned sideways to play, and upright again in its turn legs.
  const size = profile.portrait ? { width: profile.h, height: profile.w } : { width: profile.w, height: profile.h };
  const ctx = await browser.newContext({ viewport: profile.portrait ? { width: profile.w, height: profile.h } : size, deviceScaleFactor: profile.dpr, hasTouch: profile.touch, isMobile: profile.touch });
  const settings = { quality: QUALITY[profile.tier], qualityChosen: true, qualityBenchmarked: true };
  if (profile.hour !== 'live') { settings.liveTime = false; settings.timeOfDay = profile.hour; }
  await ctx.addInitScript(initScript, [SAVE_KEY, JSON.stringify({ version: 4, settings }), T0]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(3600000);
  const errors = [], warnings = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + (e.stack || String(e)).slice(0, 700)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 400));
    else if (m.type() === 'warning' && warnings.length < 60 && !/GPU stall|Automatic fallback to software WebGL|GroupMarkerNotSet/.test(m.text())) warnings.push(m.text().slice(0, 240));
  });
  page.on('crash', () => errors.push('the page crashed'));
  const url = `http://127.0.0.1:${server.address().port}/?${story ? '' : 'autostart&'}map=${map}`;
  const res = { profile, seed, minutes, map, story, startedAt: new Date(t0).toISOString(), build: flags.dev ? 'dev' : 'prod' };
  let crashed = '';
  try {
    await page.goto(url);
    if (story) {
      // A new game as a player starts it: the title, then Play.
      await page.waitForFunction(() => { const b = document.getElementById('play'); return b && !b.disabled && window.__rw; }, null, { timeout: 300000, polling: 250 });
      await page.waitForTimeout(4000);
      await page.evaluate(() => document.getElementById('play').click());
    } else {
      await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 300000, polling: 250 });
      await page.waitForTimeout(4000); // the car shapes are built in idle slots behind the title
    }
    if (profile.portrait) {
      res.upright = await page.evaluate(() => {
        const g = window.__rw, rot = document.getElementById('rotate'), r = rot.getBoundingClientRect(), cs = getComputedStyle(rot);
        return { cover: cs.display !== 'none', paused: g.paused, w: innerWidth, h: innerHeight, coverFits: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, fontPx: parseFloat(cs.fontSize), menuOpen: g.menu.isOpen() };
      });
      await setSize(page, size);
      await page.waitForTimeout(300);
      res.upright.after = await page.evaluate(() => { const g = window.__rw, rot = document.getElementById('rotate'); return { cover: getComputedStyle(rot).display !== 'none', paused: g.paused, menuOpen: g.menu.isOpen() }; });
      log('upright at the start: ' + JSON.stringify(res.upright));
    }
    const cfg = { seed, trace: !!flags.trace, real: Number(flags.real) || 0, vq: flags.vq !== undefined ? Number(flags.vq) : 0, maxSteps: MAX_STEPS || 3, hour: profile.hour, weather: profile.weather, t0: T0, camJumpM: LIMITS.camJumpM, lateR: profile.tier === 'Low' ? NEAR_BY_TIER[0] - 40 : 240 };
    const info = await page.evaluate(pageInstall, cfg);
    await page.evaluate(installBot);
    res.install = info;
    log(`installed: ${JSON.stringify(info)}`);
    if (Number(flags.throttle) > 1) { const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(flags.throttle) }); res.throttle = Number(flags.throttle); }
    const total = Math.round(minutes * 3600);
    const stepsNow = () => page.evaluate(() => window.__bi.steps);
    const leg = async (name, a) => { const r = await page.evaluate(([n, a]) => window.__bi.runLeg(n, a), [name, a || {}]); log(`${name}: ${JSON.stringify(r)}`); return r; };
    if (res.upright && !(res.upright.cover && res.upright.paused && res.upright.coverFits && !res.upright.after.cover && !res.upright.after.paused)) await page.evaluate((u) => { const B = window.__bi; B.counts.legFails = (B.counts.legFails || 0) + 1; B.note('leg failed: upright at the start', 1, { why: JSON.stringify(u) }); if (u.after.paused) { B.uiStuck++; B.closeAll(); } }, res.upright);
    await page.evaluate(() => window.__bi.pump(120));
    if (story) res.storyRun = await playStory(page, log);
    await page.evaluate(() => { const g = window.__rw, B = window.__bi; if (g.story && g.story.active && g.story.quit) { B.note('story still active before free roam', 1, { id: g.story.active }); g.story.quit(); } B.closeAll(); B.ensureCar(); B.pump(60); });
    // The legs, in a seeded order each round.
    const only = typeof flags.legs === 'string' ? flags.legs.split(',') : null;
    const ROUND = ['city', 'highway', 'kicker', 'chase', 'boat', 'heli', 'shop', 'pause', 'map', 'photo', 'phone', 'foot', 'respawn', 'turn', 'city', 'kicker'];
    let round = 0, flick = 0, shots = 0, lseed = (seed ^ 0x51ed270b) >>> 0;
    // --heap-sites=N: from game minute N on, sample where memory is allocated; at the end the
    // sites whose objects are still alive are listed (what holds the heap growth).
    let hp = null;
    const heapFrom = flags['heap-sites'] ? Math.round(Number(flags['heap-sites']) * 3600) || 1 : 0;
    const lr = () => (lseed = (Math.imul(lseed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const SIZES = [[780, 360], [915, 412], [1080, 480], [640, 360], [690, 280], [1280, 800]];
    while ((await stepsNow()) < total) {
      const order = ROUND.filter((n) => !only || only.includes(n));
      for (let i = order.length - 1; i > 0; i--) { const j = (lr() * (i + 1)) | 0; [order[i], order[j]] = [order[j], order[i]]; }
      for (const name of order) {
        if ((await stepsNow()) >= total) break;
        if (heapFrom && !hp && (await stepsNow()) >= heapFrom) {
          hp = await ctx.newCDPSession(page);
          await hp.send('HeapProfiler.enable');
          await hp.send('HeapProfiler.collectGarbage');
          await hp.send('HeapProfiler.startSampling', { samplingInterval: 16384 });
          log('heap sites: sampling from here');
        }
        if (name === 'turn') {
          // The window changes size while playing: a phone turned upright and back (the rotate cover pauses), or another window size.
          const upright = profile.touch;
          const to = upright ? { width: size.height, height: size.width } : (() => { const s = SIZES[(lr() * SIZES.length) | 0]; return { width: s[0], height: s[1] }; })();
          await page.evaluate(() => { window.__bi.leg = 'turn'; window.__bi.load(240); });
          await setSize(page, to);
          await page.waitForTimeout(150);
          const mid = await page.evaluate(() => { const g = window.__rw, B = window.__bi; B.pump(90); const rot = document.getElementById('rotate'); return { paused: g.paused, cover: !!rot && getComputedStyle(rot).display !== 'none', w: innerWidth, h: innerHeight, cw: g.renderer.domElement.width, ch: g.renderer.domElement.height }; });
          await page.evaluate(() => window.__bi.load(240));
          await setSize(page, size);
          await page.waitForTimeout(150);
          const r = await page.evaluate(([mid, upright]) => {
            const g = window.__rw, B = window.__bi;
            B.pump(90);
            const fail = upright && !mid.cover ? 'no rotate cover when upright' : upright && !mid.paused ? 'not paused under the rotate cover' : g.paused ? 'still paused after turning back' : (g.menu.isOpen() ? 'the pause menu opened by the turn stayed open' : undefined);
            if (fail) { B.counts.legFails = (B.counts.legFails || 0) + 1; B.note('leg failed: turn', 1, { why: fail }); }
            const after = B.afterLeg('turn');
            const rec = { leg: 'turn', mid, back: [innerWidth, innerHeight, g.renderer.domElement.width, g.renderer.domElement.height], fail, ...after };
            B.legLog.push(rec);
            return rec;
          }, [mid, upright]);
          log(`turn: ${JSON.stringify(r)}`);
          continue;
        }
        const r = await leg(name, {});
        // The picture twice 2 cm apart, after the driving legs.
        if (/city|highway|kicker|respawn/.test(name) && !r.skipped && flick++ % 2 === 0) { const pc = await page.evaluate(() => window.__bi.flicker());
          if (pc > 0.05) {
            log(`flicker ${pc} % in patches at ${r.x}, ${r.z}`);
            if (flags.shots && shots++ < 12) { const url = await page.evaluate(() => window.__bi.flickerPng()); if (url) { mkdirSync(String(flags.shots), { recursive: true }); writeFileSync(join(String(flags.shots), `${profile.name}-flicker-${shots}-${r.x}_${r.z}.png`), Buffer.from(url.split(',')[1], 'base64')); } }
          }
        }
      }
      round++;
      // A long run leaves its numbers behind as it goes.
      if (round % 3 === 0) { const part = await page.evaluate(() => window.__bi.finish()); writeOut({ ...res, ...part, partial: true, pageErrors: errors.slice(0, 40) }, flags); }
    }
    res.rounds = round;
    if (hp) {
      await hp.send('HeapProfiler.collectGarbage');
      const { profile: prof } = await hp.send('HeapProfiler.stopSampling');
      const sites = new Map();
      const walk = (n, path) => {
        const cf = n.callFrame, me = (cf.functionName || '(anonymous)') + ' ' + String(cf.url || '').split('/').pop() + ':' + cf.lineNumber + ':' + cf.columnNumber;
        const p2 = path.length < 5 ? [...path, me] : [...path.slice(1), me];
        if (n.selfSize > 0) { const k = p2.slice().reverse().join(' < '); sites.set(k, (sites.get(k) || 0) + n.selfSize); }
        for (const c of n.children || []) walk(c, p2);
      };
      walk(prof.head, []);
      let sum = 0;
      for (const v of sites.values()) sum += v;
      res.heapSites = { fromMinute: +(heapFrom / 3600).toFixed(1), liveMb: +(sum / 1e6).toFixed(2), top: [...sites.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, v]) => [+(v / 1e6).toFixed(3), k]) };
      log('heap sites: ' + res.heapSites.liveMb + ' MB still alive of what was sampled');
    }
    const fin = await page.evaluate(() => window.__bi.finish());
    Object.assign(res, fin);
    res.audio = await page.evaluate(() => window.__bi.audio());
    try { res.ui = await uiCheck(page, profile); } catch (e) { res.ui = { error: String(e && e.stack || e).slice(0, 400) }; }
    const fin2 = await page.evaluate(() => { const B = window.__bi; return { gameErrors: B.finish().gameErrors, caught: B.caught }; });
    res.gameErrors = fin2.gameErrors; res.caught = fin2.caught;
    res.numbers.gameErrors = fin2.gameErrors.length + fin2.caught.length;
    try { res.save = await saveRoundTrip(page, url, errors, log); } catch (e) { res.save = { ok: false, why: 'threw: ' + String(e && e.message || e).slice(0, 300) }; }
  } catch (e) {
    crashed = String(e && e.stack || e).slice(0, 600);
    log('CRASHED ' + crashed);
    try { const part = await page.evaluate(() => window.__bi.finish()); Object.assign(res, part); } catch { /* the page is gone */ }
  }
  await browser.close();
  server.close();
  const n = (res.numbers = res.numbers || {});
  res.crashed = crashed;
  res.pageErrors = errors.slice(0, 60);
  res.consoleWarnings = warnings;
  n.pageErrors = errors.length;
  if (res.hist) {
    n.frameMsP50 = histQuantile(res.hist, 0.25, 0.5); n.frameMsP95 = histQuantile(res.hist, 0.25, 0.95); n.frameMsP99 = histQuantile(res.hist, 0.25, 0.99);
    n.stepMsP50 = histQuantile(res.stepHist, 0.25, 0.5); n.stepMsP99 = histQuantile(res.stepHist, 0.25, 0.99);
    n.softwareGlMsP50 = histQuantile(res.glHist, 25, 0.5);
    n.streamMsP95 = histQuantile(res.streamHist, 0.25, 0.95);
  }
  if (res.heap) {
    const s = heapSlope(res.heap, warmupOf(n.gameMinutes || minutes));
    n.heapMbPerHour = s === null ? null : +s.toFixed(1);
    n.heapStartMb = res.heap.length ? res.heap[Math.min(res.heap.length - 1, warmupOf(n.gameMinutes || minutes))][1] : null;
    n.heapEndMb = res.heap.length ? res.heap[res.heap.length - 1][1] : null;
  }
  if (res.ui && !res.ui.error) {
    n.uiOutside = res.ui.outside.length + (res.ui.hud ? res.ui.hud.outside.length + res.ui.hud.overlap.length : 0);
    n.uiSmall = res.ui.small.length; n.uiTiny = res.ui.tiny.length; n.uiMustFitScrolls = res.ui.scrolls.length; n.uiScreens = res.ui.screens;
  }
  if (res.save) n.saveRoundTrip = res.save.ok ? 1 : 0;
  if (story && res.storyRun) n.storyDone = ['a1', 'a2', 'a3'].filter((k) => res.storyRun[k] && res.storyRun[k].done).length;
  n.wallSeconds = Math.round((Date.now() - t0) / 1000);
  const v = judge(res);
  res.fails = v.fails; res.warns = v.warns;
  delete res.partial;
  const file = writeOut(res, flags);
  log(`done: ${v.fails.length ? 'FAIL' : 'pass'}; ${v.fails.join('; ')}${v.warns.length ? ' | notes: ' + v.warns.join('; ') : ''}`);
  log('written ' + file);
  return res;
}

function writeOut(res, flags) {
  mkdirSync(OUT, { recursive: true });
  const file = join(OUT, `${res.profile.name}${typeof flags.label === 'string' ? '-' + flags.label : ''}.json`);
  writeFileSync(file, JSON.stringify(res, null, 1) + '\n');
  return file;
}

/** docs/BURNIN.md from the JSON files in docs/seen/burnin. */
export function writeSummary() {
  if (!existsSync(OUT)) return null;
  const all = readdirSync(OUT).filter((f) => f.endsWith('.json')).map((f) => { try { return { file: f, ...JSON.parse(readFileSync(join(OUT, f), 'utf8')) }; } catch { return null; } }).filter(Boolean);
  const order = (r) => { const i = PROFILES.findIndex((p) => p.name === (r.profile && r.profile.name)); return i < 0 ? 999 : i; };
  all.sort((a, b) => order(a) - order(b) || a.file.localeCompare(b.file));
  const short = all.filter((r) => !(r.profile && r.profile.soak)), soaks = all.filter((r) => r.profile && r.profile.soak);
  const L = ['# Burn-in', ''];
  L.push('Written by `node scripts/burnin.mjs --summary` from `docs/seen/burnin/*.json`. Headless Chromium with software WebGL on a 4 core machine: the JavaScript times compare between profiles and between runs, the GPU does not (a phone draws far faster than software GL, so no frame rate of a phone is claimed here). Every profile plays the same seeded game in fixed 1/60 s steps; see the head of `scripts/burnin.mjs` for what is driven and what fails a run.', '');
  if (short.length) { L.push('## The short pass', '', summaryMarkdown(short), ''); }
  if (soaks.length) { L.push('## The long soaks', '', summaryMarkdown(soaks), ''); }
  L.push('## What failed, and notes', '');
  for (const r of all) {
    if (!(r.fails && r.fails.length) && !(r.warns && r.warns.length)) continue;
    L.push(`- \`${r.file}\`${r.partial ? ' (partial, still running or cut short)' : ''}`);
    for (const f of r.fails || []) L.push(`  - FAIL: ${f}`);
    for (const w of r.warns || []) L.push(`  - note: ${w}`);
  }
  L.push('');
  const file = join(ROOT, 'docs/BURNIN.md');
  const keep = existsSync(file) ? readFileSync(file, 'utf8').split('\n<!-- findings -->\n')[1] : null;
  writeFileSync(file, L.join('\n') + (keep ? '\n<!-- findings -->\n' + keep : ''));
  return file;
}

/** Several profiles, `jobs` browsers at a time, each its own process. */
async function runMany(list, flags) {
  const jobs = Math.max(1, Number(flags.jobs) || 2);
  const queue = list.slice();
  const pass = ['--no-build'];
  for (const k of ['minutes', 'seed', 'label', 'real', 'dist', 'dev', 'legs', 'no-story', 'throttle', 'vq', 'map', 'shots']) if (flags[k] !== undefined) pass.push(flags[k] === true ? `--${k}` : `--${k}=${flags[k]}`);
  const results = [];
  const one = () => new Promise((done) => {
    const p = queue.shift();
    if (!p) { done(); return; }
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), `--profile=${p.name}`, ...pass], { stdio: 'inherit' });
    child.on('exit', (code) => { results.push([p.name, code]); one().then(done); });
  });
  await Promise.all(Array.from({ length: jobs }, one));
  return results;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const flags = flagsOf(process.argv.slice(2));
  if (flags.list) {
    for (const p of PROFILES) console.log(`${p.name.padEnd(32)} ${p.w}x${p.h} at ${p.dpr}  ${p.tier.padEnd(6)} ${String(p.hour).padEnd(4)} ${p.weather.padEnd(5)}${p.story ? ' story' : ''}${p.soak ? ' soak ' + p.minutes + ' min' : ''}`);
  } else if (flags.summary) {
    console.log('written ' + writeSummary());
  } else if (flags.all || flags.soaks) {
    const { buildGame } = await import('./build.mjs');
    const dist = flags.dist ? resolve(String(flags.dist)) : join(tmpdir(), 'rustwater-burnin-dist' + (flags.dev ? '-dev' : ''));
    if (!flags['no-build'] && !flags.dist) await buildGame(flags.dev ? { minify: false, outDir: dist } : { outDir: dist });
    const only = typeof flags.only === 'string' ? flags.only.split(',') : null;
    const whole = (p) => { try { const r = JSON.parse(readFileSync(join(OUT, `${p.name}${typeof flags.label === 'string' ? '-' + flags.label : ''}.json`), 'utf8')); return !r.crashed && !r.partial; } catch { return false; } };
    // --resume: a run that was cut short goes on with the profiles that have no whole result yet.
    const list = PROFILES.filter((p) => (flags.soaks ? p.soak : !p.soak) && (!only || only.includes(p.name)) && !(flags.resume && whole(p)));
    const results = await runMany(list, flags);
    writeSummary();
    for (const [name, code] of results) console.log(`${name.padEnd(32)} ${code === 0 ? 'pass' : 'FAIL'}`);
    process.exit(results.some((r) => r[1] !== 0) ? 1 : 0);
  } else {
    const p = PROFILES.find((q) => q.name === flags.profile);
    if (!p) { console.error('usage: node scripts/burnin.mjs --profile=<name> | --all | --soaks | --list | --summary'); process.exit(2); }
    const res = await runProfile(p, flags);
    process.exit(res.fails.length ? 1 : 0);
  }
}
