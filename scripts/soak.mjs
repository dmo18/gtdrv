// Soak test: drives the game for a fixed simulated time with the loop
// stopped (step 1/60, draw every few steps), across a loop of places over
// the whole map so tiles stream in and out, traffic and parked cars cycle
// and LODs switch. Along the way it switches craft (car, boat, plane,
// helicopter, tank), gets out and in, carjacks, blows up cars near traffic,
// uses a garage, boost and the siren, the fire truck's water and the tow
// hook. Fails on any page error, console error or exception thrown from a
// step or a draw (printed with its stack from an unminified build).
// usage: node scripts/soak.mjs [simSeconds=600] [drawEvery=12]
import { createRequire } from 'node:module';
import { appendFileSync, closeSync, mkdirSync, openSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { buildGame, serve } from './build.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const simSeconds = Number(process.argv[2]) || 600;
const drawEvery = Math.max(1, Number(process.argv[3]) || 12);
const t0 = Date.now();
await buildGame({ minify: false });
const server = await serve(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + (e.stack || String(e))));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('console: ' + m.text());
});
const tLoad = Date.now();
// SOAK_GL_TRACE=1: every three.js texture not disposed is kept with the
// code that made it (three marks one with this.isTexture = true in its
// constructor), for LAB_TEXTURES: counts by call site, and how many of
// them the page no longer holds (a texture dropped without dispose()
// keeps its GPU copy).
if (process.env.SOAK_GL_TRACE) {
  await page.addInitScript(() => {
    const live = new Set();
    window.__texLive = live;
    Error.stackTraceLimit = 24;
    Object.defineProperty(Object.prototype, 'isTexture', {
      configurable: true,
      set(v) {
        Object.defineProperty(this, 'isTexture', { value: v, writable: true, configurable: true, enumerable: true });
        const st = (new Error().stack || '').split('\n').slice(2).map((l) => l.trim().replace(/^at /, '').replace(/\(?https?:\/\/[^/]+\//, '').replace(/\)$/, ''));
        const at = st.filter((l) => !/^(new _?\w*Texture|_?\w*Texture\.|Object\.defineProperty|new _?WebGL|_?PMREMGenerator|_?WebGLRenderTarget|new _?RenderTarget|_?RenderTarget)/.test(l)).slice(0, 3).join(' < ');
        const e = { at, ref: new WeakRef(this) };
        live.add(e);
        if (this.addEventListener) this.addEventListener('dispose', () => live.delete(e));
      },
    });
  });
}
await page.goto(`http://127.0.0.1:${server.address().port}/?autostart&map=south-beach`);
await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 180000 });
const startupMs = Date.now() - tLoad;
// Cache comparisons (south-beach-heap.yml, suite caches): SOAK_QUALITY sets
// the graphics tier (0.75 Low, 1 Normal: the original baseline), and
// SOAK_CACHE="dress,shapes[,keepR]" overrides the lot cache limits after it.
const soakQuality = Number(process.env.SOAK_QUALITY) || 0;
const soakCache = (process.env.SOAK_CACHE || '').split(',').map(Number).filter((n) => n > 0);
const cacheConfig = await page.evaluate(([q, c]) => {
  const g = window.__rw;
  if (q > 0) { g.quality = q; if (g.graphics && 'adaptive' in g.graphics) g.graphics.adaptive = false; g.draw(1, 1 / 60); }
  const st = g.cityMesh && g.cityMesh.userData.stream;
  if (st && st.setCacheLimits && c.length >= 2) st.setCacheLimits({ dress: c[0], shapes: c[1], keepR: c[2] || 0 });
  return { quality: g.quality, limits: st && st.cacheLimits ? { ...st.cacheLimits() } : null };
}, [soakQuality, soakCache]);

// The in-page driver: run(n) steps n times, drawing every `drawEvery`
// steps; exceptions are kept with their stacks (and the step carries on so
// one failure does not hide the next).
await page.evaluate((drawEvery) => {
  const g = window.__rw;
  g.loop.stop();
  for (const k of ['car', 'foot', 'boat', 'plane', 'heli', 'first']) g.progress.medals['hint_' + k] = 'bronze';
  if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
  const caught = (window.__soakErr = []);
  const seen = new Set();
  const keep = (where, e) => {
    const s = where + ': ' + (e && e.stack ? e.stack : String(e));
    const key = where + String(e && e.message);
    if (seen.has(key)) return;
    seen.add(key);
    caught.push(s);
  };
  const src = (window.__soakSrc = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false, moveX: 0, moveY: 0, sprint: false, pitch: 0, boost: false }));
  // Craft the soak spawns are pinned by debug.spawn* (never swept). Tag
  // them so each leg can let go of the ones left behind, as a player's
  // abandoned car would be; otherwise they pile up and inflate the heap.
  for (const name of Object.keys(g.debug)) {
    if (!name.startsWith('spawn')) continue;
    const f = g.debug[name];
    g.debug[name] = (...a) => { const v = f(...a); if (v) v.soakSpawned = true; return v; };
  }
  window.__soakRelease = () => {
    for (const v of g.vehicles) if (v.soakSpawned && v !== g.player.vehicle && v.home && v.home.craft === v) v.home = null;
  };
  let k = 0;
  // Step and draw times since the last heap sample (LAB_FRAMES): a frame is
  // the steps between two draws plus the draw (software GPU: compare
  // configurations, not against a phone budget).
  const fr = (window.__soakFrames = { n: 0, sum: 0, worst: 0, over33: 0, stepSum: 0, steps: 0, stepWorst: 0, acc: 0 });
  window.__soakRun = (n) => {
    for (let i = 0; i < n; i++) {
      // Weave a little so the car does not just hit the first wall.
      src.steer = Math.sin(g.time * 0.7) * 0.35;
      const t0 = performance.now();
      try { g.step(1 / 60); } catch (e) { keep('step', e); }
      const t1 = performance.now(), sm = t1 - t0;
      fr.steps++; fr.stepSum += sm; if (sm > fr.stepWorst) fr.stepWorst = sm;
      fr.acc += sm;
      if (++k % drawEvery === 0) {
        try { g.draw(1, drawEvery / 60); } catch (e) { keep('draw', e); }
        const f = fr.acc + performance.now() - t1;
        fr.acc = 0; fr.n++; fr.sum += f; if (f > fr.worst) fr.worst = f; if (f > 33.3) fr.over33++;
      }
    }
    return { t: g.time, vehicles: g.vehicles.length, mode: g.player.mode };
  };
  window.__soakTry = (label, f) => {
    try { return f(); } catch (e) { keep(label, e); return null; }
  };
}, drawEvery);

const log = (s) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)} s] ${s}`);
// A progress line every 5 wall minutes, with the finish projected from the
// pace so far, so a run heading past its job's time limit shows it early
// (and the line goes to the job summary too when there is one).
let beatAt = 0;
function heartbeat(simT) {
  const wall = (Date.now() - t0) / 1000;
  if (wall < beatAt) return;
  beatAt = wall + 300;
  const eta = simT > 0 ? (wall * simSeconds) / simT : NaN;
  const line = `soak heartbeat: sim ${simT.toFixed(0)} of ${simSeconds} s after ${(wall / 60).toFixed(0)} min wall, projected finish ${(eta / 60).toFixed(0)} min`;
  log(line);
  if (process.env.GITHUB_STEP_SUMMARY) { try { appendFileSync(process.env.GITHUB_STEP_SUMMARY, `- ${line}\n`); } catch { /* summary is optional */ } }
}
const run = (n) => page.evaluate((n) => window.__soakRun(n), n);
const act = (label, fn, arg) => page.evaluate(([label, fn, arg]) => window.__soakTry(label, () => new Function('g', 'arg', fn)(window.__rw, arg)), [label, `return (${fn.toString()})(g, arg);`, arg ?? null]);

// Regressions first (docs/STATUS.md, frame loop errors): the car left at
// the start is swept away while the player is far off, then entered again
// (the Phone check did that: every later draw threw on its null mesh), and
// a craft removed with the player still in it.
const reg = await page.evaluate(() => {
  const g = window.__rw, p = g.player, out = [];
  const v0 = g.debug.spawnCar('sedan', p.x, p.z, p.heading);
  v0.home = null;
  if (p.vehicle) { const o = p.vehicle; o.driver = null; o.speed = o.vx = o.vz = 0; p.vehicle = null; g.setPlayerMode('foot'); }
  // The player's car goes on a road node 450-900 m from v0 (a bare +400 m
  // offset can land off-road, where the car is pushed back toward v0 and
  // ends within the 300 m sweep radius).
  let spot = null;
  for (const n of g.city.nodes) {
    const d = Math.hypot(n.x - v0.x, n.z - v0.z);
    if (d >= 450 && d <= 900) { spot = n; break; }
  }
  if (!spot) return ['no road node 450-900 m from the start'];
  const car = g.debug.spawnCar('sedan', spot.x, spot.z, 0);
  g.enterVehicle(car);
  window.__soakRun(300); // the 3 s sweep clears v0 (over 300 m away)
  if (Math.hypot(car.x - v0.x, car.z - v0.z) <= 300) out.push('harness: the player car ended within 300 m of the left car');
  if (!v0.removed) out.push('the left car was not swept');
  if (g.enterVehicle(v0) !== false) out.push('entered a removed car');
  window.__soakRun(12);
  const v1 = g.player.vehicle;
  g.removeVehicle(v1);
  if (g.player.vehicle || g.player.mode !== 'foot') out.push('left inside a removed car');
  window.__soakRun(12);
  return out;
});
if (reg.length) errors.push('regression: ' + reg.join('; '));
log(`regressions ${reg.length ? 'FAILED: ' + reg.join('; ') : 'ok'}`);

// Ten places on a loop over the whole map: the road node nearest each.
const places = await page.evaluate(() => {
  const g = window.__rw, c = g.city;
  const b = c.bounds || { x0: -3000, z0: -3000, x1: 3000, z1: 3000 };
  const out = [];
  const pts = [[0.2, 0.2], [0.5, 0.15], [0.8, 0.2], [0.85, 0.5], [0.8, 0.8], [0.5, 0.85], [0.2, 0.8], [0.15, 0.5], [0.4, 0.45], [0.6, 0.55]];
  for (const [fx, fz] of pts) {
    const x = b.x0 + (b.x1 - b.x0) * fx, z = b.z0 + (b.z1 - b.z0) * fz;
    let best = null, bd = Infinity;
    for (const e of c.edges) {
      if (e.bridge || e.causeway || e.length < 40) continue;
      const a = c.nodes[e.a], n = c.nodes[e.b];
      const d = Math.hypot((a.x + n.x) / 2 - x, (a.z + n.z) / 2 - z);
      if (d < bd) { bd = d; best = e; }
    }
    const a = c.nodes[best.a], n = c.nodes[best.b];
    out.push({ x: a.x + (n.x - a.x) * 0.3, z: a.z + (n.z - a.z) * 0.3, h: Math.atan2(n.z - a.z, n.x - a.x) });
  }
  return out;
});

// Helpers run in the page.
const getInCar = (g, spec) => {
  const p = g.player;
  if (p.vehicle && p.vehicle.kind === 'car' && (!spec || p.vehicle.spec.id === spec)) return p.vehicle;
  if (p.vehicle) { const o = p.vehicle; o.driver = null; o.speed = o.vx = o.vz = 0; p.vehicle = null; g.setPlayerMode('foot'); }
  const v = g.debug.spawnCar(spec || 'sedan', p.x, p.z, p.heading);
  g.player.walker.x = v.x; g.player.walker.z = v.z;
  g.enterVehicle(v);
  return v;
};
const teleport = (g, pl) => {
  const v = g.player.vehicle;
  if (!v) return;
  v.x = v.px = pl.x; v.z = v.pz = pl.z; v.heading = v.pheading = pl.h;
  v.vx = Math.cos(pl.h) * 25; v.vz = Math.sin(pl.h) * 25; v.speed = 25;
  v.y = v.py = v.kind === 'plane' || v.kind === 'heli' ? 80 : 0;
  if (g.snapCam) g.snapCam();
};

// A fast 2 km drive (50 m/s along a chain of roads from the start, the
// car carried along it step by step, each step a full g.step with a draw
// every drawEvery steps): the worst and mean step time, as the lot
// collision cells are filled by the queries the first time they are
// touched (world/collision.js, the lazy lot layer).
const drive = await page.evaluate((drawEvery) => {
  const g = window.__rw, c = g.city;
  const p = g.player;
  if (p.vehicle) { const o = p.vehicle; o.driver = null; o.speed = o.vx = o.vz = 0; p.vehicle = null; g.setPlayerMode('foot'); }
  const v = g.debug.spawnCar('sedan', p.x, p.z, p.heading);
  g.player.walker.x = v.x; g.player.walker.z = v.z;
  g.enterVehicle(v);
  // The road chain: from the node nearest the car, the most straight-on
  // edge each time (not back, a visited node only when nothing else is
  // left), until 2 km.
  let n = c.nodes.reduce((b, q) => (Math.hypot(q.x - v.x, q.z - v.z) < Math.hypot(b.x - v.x, b.z - v.z) ? q : b), c.nodes[0]);
  const pts = [n.x, n.z], seen = new Set([n.id]);
  let hx = Math.cos(v.heading), hz = Math.sin(v.heading), len = 0, back = -1;
  for (let hop = 0; hop < 400 && len < 2000; hop++) {
    let best = null, bs = -Infinity;
    for (const eid of n.edges) {
      const e = c.edges[eid], o = c.nodes[e.a === n.id ? e.b : e.a];
      if (o.id === back || e.causeway) continue;
      const l = Math.hypot(o.x - n.x, o.z - n.z) || 1;
      const sc = ((o.x - n.x) * hx + (o.z - n.z) * hz) / l - (seen.has(o.id) ? 4 : 0);
      if (sc > bs) { bs = sc; best = o; }
    }
    back = n.id;
    if (!best) break;
    const l = Math.hypot(best.x - n.x, best.z - n.z) || 1;
    hx = (best.x - n.x) / l; hz = (best.z - n.z) / l;
    len += l;
    pts.push(best.x, best.z);
    seen.add(best.id);
    n = best;
  }
  const SPEED = 50, dt = 1 / 60;
  let seg = 0, along = 0, worst = 0, sum = 0, steps = 0, over8 = 0, done = 0;
  while (seg + 3 < pts.length) {
    const ax = pts[seg], az = pts[seg + 1], bx = pts[seg + 2], bz = pts[seg + 3];
    const l = Math.hypot(bx - ax, bz - az) || 1;
    if (along > l) { along -= l; seg += 2; continue; }
    const h = Math.atan2(bz - az, bx - ax);
    v.x = v.px = ax + ((bx - ax) * along) / l; v.z = v.pz = az + ((bz - az) * along) / l;
    v.heading = v.pheading = h;
    v.vx = Math.cos(h) * SPEED; v.vz = Math.sin(h) * SPEED; v.speed = SPEED;
    const t0 = performance.now();
    g.step(dt);
    const ms = performance.now() - t0;
    if (++steps % drawEvery === 0) g.draw(1, drawEvery / 60);
    worst = Math.max(worst, ms);
    sum += ms;
    if (ms > 8) over8++;
    along += SPEED * dt;
    done += SPEED * dt;
  }
  const L = g.cityMesh.userData.stream && g.cityMesh.userData.stream.lotLayer ? g.cityMesh.userData.stream.lotLayer() : null;
  return { m: Math.round(done), steps, worstStepMs: +worst.toFixed(2), meanStepMs: +(sum / Math.max(1, steps)).toFixed(3), over8ms: over8, lotCells: L ? L.stats.cells : null, lotShapes: L ? L.stats.shapes : null };
}, drawEvery);
log(`fast drive: ${JSON.stringify(drive)}`);

log('LAB_STARTUP ' + JSON.stringify({ startupMs, ...cacheConfig }));
const startT = await page.evaluate(() => window.__rw.time);
const samples = [];
const inspector = await page.context().newCDPSession(page);
const heapDir = process.env.SOAK_HEAP_DIR;
// Heap snapshot times in simulated s (SOAK_CHECKPOINTS="3000,7200" for the late window).
const checkpoints = (process.env.SOAK_CHECKPOINTS || '600,3000').split(',').map(Number).filter((n) => n > 0);
if (heapDir) mkdirSync(heapDir, { recursive: true });
async function snapshotHeap(seconds) {
  const fd = openSync(join(heapDir, `heap-${seconds}.heapsnapshot`), 'w');
  const append = ({ chunk }) => writeSync(fd, chunk);
  inspector.on('HeapProfiler.addHeapSnapshotChunk', append);
  try {
    await inspector.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
  } finally {
    inspector.off('HeapProfiler.addHeapSnapshotChunk', append);
    closeSync(fd);
  }
}
// SOAK_ALLOC_FROM=3000: from that simulated s on, the sampling heap profiler
// records where memory still alive at the end was allocated (objects the
// collector freed drop out), written to alloc-live.json by call site.
const allocFrom = Number(process.env.SOAK_ALLOC_FROM || 0);
let allocOn = false;
async function writeAllocProfile() {
  await inspector.send('HeapProfiler.collectGarbage');
  const { profile } = await inspector.send('HeapProfiler.getSamplingProfile');
  await inspector.send('HeapProfiler.stopSampling');
  const site = new Map(), stack = new Map();
  let total = 0;
  const name = (f) => `${f.functionName || '(anon)'} ${(f.url || '').split('/').pop()}:${f.lineNumber + 1}`;
  (function walk(node, path) {
    const p = path.concat(name(node.callFrame)).slice(-4);
    if (node.selfSize) {
      total += node.selfSize;
      const top = p[p.length - 1];
      site.set(top, (site.get(top) || 0) + node.selfSize);
      const k = p.join(' < ');
      stack.set(k, (stack.get(k) || 0) + node.selfSize);
    }
    for (const c of node.children) walk(c, p);
  })(profile.head, []);
  const top = (m) => [...m].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, v]) => ({ bytes: v, at: k }));
  const fd = openSync(join(heapDir || '.', 'alloc-live.json'), 'w');
  writeSync(fd, JSON.stringify({ from: allocFrom, to: Math.round(simDone), liveBytes: total, sites: top(site), stacks: top(stack) }, null, 1));
  closeSync(fd);
  log('LAB_ALLOC ' + JSON.stringify({ liveMB: +(total / 1048576).toFixed(1), top: top(site).slice(0, 5) }));
}
let baselineHeap = 0;
// Diagnostic only (D, 2026-12-18): the heap without V8's compiled code
// (its code and trusted spaces: bytecode and machine code, from a
// memory-infra dump). The browser compiles
// more of the game as play reaches more of it (about 8% of the baseline in
// two hours, heap snapshots 300 to 6000 s), which the game cannot control;
// this line shows what is left. The +10% target stays on usedSize above.
let baselineNoCode = 0;
const CODE_SPACES = /^v8\/main\/heap\/(code_space|code_large_object_space|trusted_space|trusted_large_object_space)$/;
async function compiledCodeBytes() {
  try {
    const events = [];
    const onData = (e) => events.push(...e.value);
    inspector.on('Tracing.dataCollected', onData);
    const done = new Promise((r) => inspector.once('Tracing.tracingComplete', r));
    await inspector.send('Tracing.start', { traceConfig: { includedCategories: ['disabled-by-default-memory-infra'], memoryDumpConfig: { triggers: [] } }, transferMode: 'ReportEvents' });
    await inspector.send('Tracing.requestMemoryDump', { deterministic: false, levelOfDetail: 'detailed' });
    await inspector.send('Tracing.end');
    await done;
    inspector.off('Tracing.dataCollected', onData);
    // The renderer is the process with the largest old space.
    const byPid = new Map();
    for (const e of events) {
      const al = e.args && e.args.dumps && e.args.dumps.allocators;
      if (!al) continue;
      const r = byPid.get(e.pid) || { old: 0, code: 0 };
      for (const [k, v] of Object.entries(al)) {
        const at = v.attrs && (v.attrs.allocated_objects_size || v.attrs.size);
        if (!at) continue;
        const n = parseInt(at.value, 16);
        if (k === 'v8/main/heap/old_space') r.old = Math.max(r.old, n);
        else if (CODE_SPACES.test(k)) r.code += n;
      }
      byPid.set(e.pid, r);
    }
    let best = null;
    for (const r of byPid.values()) if (!best || r.old > best.old) best = r;
    return best && best.old ? best.code : null;
  } catch {
    return null;
  }
}
let nextSample = 300;
let simDone = 0, leg = 0;
const legSteps = 600; // 10 simulated seconds per leg
while (simDone < simSeconds) {
  const pl = places[leg % places.length];
  const what = leg % 9;
  await page.evaluate(() => window.__soakRelease());
  await page.evaluate(() => { window.__soakSrc.throttle = 1; window.__soakSrc.boost = false; });
  if (what === 0 || what === 3 || what === 6) {
    // Plain driving at speed with boost and the siren (police car).
    await act('car', getInCar, what === 3 ? 'police' : null);
    await act('teleport', teleport, pl);
    await page.evaluate(() => { window.__soakSrc.boost = true; window.__rw.input.press('siren'); window.__rw.input.release('siren'); });
  } else if (what === 1) {
    // Blow up the traffic round the player: hulls, parts, bodies.
    await act('car', getInCar, null);
    await act('teleport', teleport, pl);
    await run(120);
    await act('explode', (g) => {
      const p = g.player;
      let n = 0;
      for (const v of g.vehicles.slice()) {
        if (v === p.vehicle || v.kind !== 'car') continue;
        const d = Math.hypot(v.x - p.x, v.z - p.z);
        if (d < 120 && n < 3) { g.combat.explode(v.x, 1, v.z, 8); n++; }
      }
      // Also one by a person on the sidewalk, if any.
      const a = g.actors.find((x) => x !== p.walker && x.life === 'ok' && Math.hypot(x.x - p.x, x.z - p.z) < 80);
      if (a) g.combat.explode(a.x, 1, a.z, 6);
      return n;
    });
  } else if (what === 2) {
    // Out, on foot, then carjack the nearest driven car (or any car).
    await act('car', getInCar, null);
    await act('teleport', teleport, pl);
    await run(180);
    await act('exit', (g) => { const v = g.player.vehicle; v.speed = v.vx = v.vz = 0; return g.exitVehicle(); });
    await run(60);
    await act('jack', (g) => {
      const p = g.player;
      let best = null, bd = Infinity;
      for (const v of g.vehicles) {
        if (v.kind !== 'car' || v.wrecked) continue;
        const d = Math.hypot(v.x - p.x, v.z - p.z);
        if (d < bd) { bd = d; best = v; }
      }
      if (!best) best = g.debug.spawnOccupied('sedan', p.x + 3, p.z, 0, 'civ');
      g.player.walker.x = g.player.walker.px = best.x + 2.5;
      g.player.walker.z = g.player.walker.pz = best.z;
      return g.tryEnterVehicle(best);
    });
    await run(240);
    await act('carjackDone', (g) => { if (!g.player.vehicle && g.carjack && g.carjack.cancel) g.carjack.cancel(); });
  } else if (what === 4) {
    // Each craft in turn: boat, plane, helicopter, tank, then a car.
    for (const kind of ['boat', 'plane', 'heli', 'tank']) {
      await act('craft-' + kind, (g, kind) => {
        const p = g.player;
        let c = g.vehicles.find((v) => v.kind === kind && !v.wrecked && v !== p.vehicle);
        if (!c) return false;
        if (p.vehicle) { const o = p.vehicle; o.driver = null; o.speed = o.vx = o.vz = 0; p.vehicle = null; g.setPlayerMode('foot'); }
        g.player.walker.x = c.x; g.player.walker.z = c.z;
        g.enterVehicle(c);
        return true;
      }, kind);
      await run(150);
    }
    await act('car', getInCar, null);
  } else if (what === 5) {
    // A garage: drive to its door, open, store, take out, close.
    await act('car', getInCar, null);
    await act('garage', (g) => {
      const gs = g.garages;
      if (!gs || !gs.list.length) return false;
      const gg = gs.list[(g.time | 0) % gs.list.length];
      const v = g.player.vehicle;
      const d = gg.door || gg;
      v.x = v.px = d.x; v.z = v.pz = d.z; v.speed = v.vx = v.vz = 0;
      if (g.snapCam) g.snapCam();
      return true;
    });
    await run(180);
    await act('garageUse', (g) => {
      const gs = g.garages;
      for (let i = 0; i < gs.list.length; i++) if (gs.open(i)) break;
      gs.store();
      gs.takeOut(0);
      gs.close();
      if (g.menu && g.menu.close) g.menu.close();
    });
    await act('car', getInCar, null);
  } else if (what === 7) {
    // Fire truck: drive, then spray at a burning hull.
    await act('car', getInCar, 'firetruck');
    await act('teleport', teleport, pl);
    await run(120);
    await act('fire', (g) => {
      const p = g.player, v = p.vehicle;
      v.speed = v.vx = v.vz = 0;
      const t = g.debug.spawnCar('sedan', p.x + Math.cos(p.heading) * 12, p.z + Math.sin(p.heading) * 12, 0);
      g.combat.explode(t.x, 1, t.z, 6);
      g.input.press('extra');
    });
    await page.evaluate(() => { window.__soakSrc.throttle = 0; });
    await run(240);
    await act('fireOff', (g) => g.input.release('extra'));
  } else if (what === 8) {
    // Tow truck: hook a parked car and drive off with it.
    await act('car', getInCar, 'towtruck');
    await act('teleport', teleport, pl);
    await act('tow', (g) => {
      const p = g.player, v = p.vehicle;
      v.speed = v.vx = v.vz = 0;
      g.debug.spawnCar('sedan', p.x - Math.cos(p.heading) * 7, p.z - Math.sin(p.heading) * 7, p.heading);
      g.input.press('extra');
      g.input.release('extra');
    });
    await page.evaluate(() => { window.__soakSrc.throttle = 0; });
    await run(150);
    await page.evaluate(() => { window.__soakSrc.throttle = 0.6; });
  }
  const before = await page.evaluate(() => window.__rw.time);
  let s = await run(legSteps);
  if (s.t - before < legSteps / 120) {
    // The world stopped advancing: something holds the pause. The pad
    // travel prompt is expected when the car stops on a pad (answer Stay);
    // anything else is a finding.
    const held = await page.evaluate(() => {
      const g = window.__rw;
      const stay = document.querySelector('.rw-tp-stay');
      const dialogs = [...document.querySelectorAll('[role=dialog], .rw-tp, .rw-menu')].filter((e) => e.offsetParent).map((e) => (e.className + ': ' + e.textContent).slice(0, 120));
      if (stay) stay.click();
      return { paused: g.paused, travelPrompt: !!stay, dialogs, x: Math.round(g.player.x), z: Math.round(g.player.z), mode: g.player.mode };
    });
    log('LAB_STALL ' + JSON.stringify(held));
    if (!held.travelPrompt) {
      errors.push('the world stopped advancing (sim ' + s.t.toFixed(0) + ' s): ' + JSON.stringify(held));
      break;
    }
    s = await run(legSteps);
  }
  simDone = s.t - startT;
  if (allocFrom && !allocOn && simDone >= allocFrom) {
    await inspector.send('HeapProfiler.collectGarbage');
    await inspector.send('HeapProfiler.startSampling', { samplingInterval: 16384 });
    allocOn = true;
    log('LAB_ALLOC_START ' + Math.round(simDone));
  }
  if (heapDir && checkpoints.length && simDone >= checkpoints[0]) {
    await inspector.send('HeapProfiler.collectGarbage');
    const checkpoint = checkpoints.shift();
    await snapshotHeap(checkpoint);
    log('LAB_SNAPSHOT ' + checkpoint);
  }
  if (simDone >= nextSample || simDone >= simSeconds) {
    await inspector.send('HeapProfiler.collectGarbage');
    const { usedSize } = await inspector.send('Runtime.getHeapUsage');
    if (!baselineHeap) baselineHeap = usedSize;
    const growth = 100 * (usedSize / baselineHeap - 1);
    const code = await compiledCodeBytes();
    const noCode = code === null ? null : usedSize - code;
    if (noCode !== null && !baselineNoCode) baselineNoCode = noCode;
    const growthNoCode = noCode !== null && baselineNoCode ? +(100 * (noCode / baselineNoCode - 1)).toFixed(2) : null;
    log('LAB_HEAP ' + JSON.stringify({ seconds: Math.round(simDone), usedSize, growth: +growth.toFixed(2), codeBytes: code, growthNoCode }));
    // Bounded caches (dressed lots, lot shapes, vehicle materials): their fill shows
    // whether growth is a cache warming toward its cap or something unbounded.
    const caches = await page.evaluate(() => (window.__rw.debug.caches ? window.__rw.debug.caches() : null));
    log('LAB_CACHES ' + JSON.stringify(caches));
    // Geometry and texture memory the renderer holds, and frame times since
    // the last sample.
    const gpu = await page.evaluate(() => {
      const g = window.__rw, mem = g.renderer.info.memory, seen = new Set();
      let bytes = 0;
      g.scene.traverse((o) => {
        const geo = o.geometry;
        if (!geo || seen.has(geo)) return;
        seen.add(geo);
        for (const k in geo.attributes) { const a = geo.attributes[k].array; if (a) bytes += a.byteLength; }
        if (geo.index && geo.index.array) bytes += geo.index.array.byteLength;
      });
      const fr = window.__soakFrames, out = { geometries: mem.geometries, textures: mem.textures, sceneGeoMB: +(bytes / 1048576).toFixed(1), frames: fr.n, frameMeanMs: +(fr.sum / Math.max(1, fr.n)).toFixed(1), frameWorstMs: +fr.worst.toFixed(1), framesOver33: fr.over33, stepMeanMs: +(fr.stepSum / Math.max(1, fr.steps)).toFixed(2), stepWorstMs: +fr.stepWorst.toFixed(1) };
      Object.assign(fr, { n: 0, sum: 0, worst: 0, over33: 0, stepSum: 0, steps: 0, stepWorst: 0 });
      return out;
    });
    log('LAB_FRAMES ' + JSON.stringify(gpu));
    if (process.env.SOAK_GL_TRACE) {
      const tex = await page.evaluate(() => {
        const by = new Map();
        let gone = 0;
        for (const e of window.__texLive) {
          const dead = !e.ref.deref();
          if (dead) gone++;
          const r = by.get(e.at) || by.set(e.at, [0, 0]).get(e.at);
          r[0]++;
          if (dead) r[1]++;
        }
        return { live: window.__texLive.size, goneUndisposed: gone, top: [...by].sort((a, b) => b[1][0] - a[1][0]).slice(0, 15) };
      });
      log('LAB_TEXTURES ' + JSON.stringify(tex));
    }
    samples.push({ seconds: Math.round(simDone), usedSize, growth: +growth.toFixed(2), codeBytes: code, growthNoCode, caches, gpu });
    nextSample += 300;
  }
  // Every other leg, also flush the streamed tiles round the camera.
  if (leg % 2 === 0) await act('flush', (g) => { const st = g.cityMesh.userData.stream; if (st) st.flush(g.camera); });
  // Every drawable in the scene has a material (three.js reads
  // material.visible for each one it draws).
  const bad = await page.evaluate(() => {
    const out = [];
    window.__rw.scene.traverse((o) => {
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
      const m = o.material;
      if (!m || (Array.isArray(m) && m.some((x) => !x))) out.push(o.name || o.type);
      for (const c of o.children) if (!c) out.push('undefined child of ' + (o.name || o.type));
    });
    return out.slice(0, 5);
  });
  if (bad.length) errors.push('meshes without a material: ' + bad.join(', '));
  const errs = await page.evaluate(() => window.__soakErr.length + window.__rw.errors.count);
  log(`leg ${leg} (${what}) sim ${s.t.toFixed(0)} s, ${s.vehicles} vehicles, ${s.mode}, ${errs} caught, ${errors.length} page errors`);
  heartbeat(s.t);
  leg++;
}
if (allocOn) await writeAllocProfile();
if (heapDir) {
  const fd = openSync(join(heapDir, 'soak-result.json'), 'w');
  writeSync(fd, JSON.stringify({ simSeconds, drawEvery, startupMs, config: cacheConfig, cacheEnv: process.env.SOAK_CACHE || '', baselineHeap, samples }, null, 1));
  closeSync(fd);
}
const caught = await page.evaluate(() => window.__soakErr.concat(window.__rw.errors.list.map((e) => `${e.where} (${e.n}x): ${e.stack || e.message}`)));
const simT = await page.evaluate(() => window.__rw.time);
await browser.close();
server.close();
for (const e of caught) console.log('CAUGHT ' + e);
for (const e of errors) console.log('ERROR ' + e);
console.log(`soak: ${simT.toFixed(0)} simulated s in ${((Date.now() - t0) / 1000).toFixed(0)} s wall, ${caught.length} exceptions, ${errors.length} page/console errors`);
process.exit(caught.length || errors.length ? 1 : 0);
