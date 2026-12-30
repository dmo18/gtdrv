// World streaming on a fast drive (campaign 3, Agent 8: scenery loading,
// invisible obstacles). The built game on South Beach (Normal tier unless
// --tier) drives the player's car on a seeded walk over the streets at
// --fast times each street's limit, one fixed step and one draw per frame,
// the frame clock set as the loop would (so the city stream gets the
// budget a 60 Hz frame leaves it).
// The software GL draws only every --gl-every frames (its time says nothing
// about a phone); the JavaScript of every draw runs.
// It records:
//   - stream time per frame (realcity.js update, the game's own frame
//     probe): mean, p95, p99, worst, frames over 4, 8 and 16 ms, and the
//     step's time beside it (the simulation; steps over 12 ms by slowest system);
//   - bare ground: frames where the street tile under the car, or the one
//     60 m ahead of the car, has no near detail built yet;
//   - invisible obstacles: solids within 3 m of the car's body that nothing
//     draws (a parked bay car the lot field does not show, a street or lot
//     feature on a tile not built or shown), each frame (exposure) and at
//     every hit (v.impact > 0).
//   node scripts/stream-drive.mjs [--seconds 180] [--fast 1.8] [--tier 1]
//        [--gl-every 6] [--seed 1] [--rail] [--cpu 4] [--no-build] [--json out.json]
//        [--reverse-every 8] [--look-spin 40]
// --reverse-every s (with --rail): a sudden turn, the car turns round on
// the way every s seconds, so the lead points at streets not built for it.
// --look-spin px: rapid camera, a drag of px pixels a frame, its direction
// changing every 2 s (the chase camera's orbit, the cockpit's look).
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildGame, serve } from './build.mjs';
import { buildWorld } from './collision-sweep.mjs';

let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SECONDS = +arg('--seconds', 180);
const FAST = +arg('--fast', 1.8);
const TIER = +arg('--tier', 1);
const GL_EVERY = Math.max(1, +arg('--gl-every', 6));
const SEED = +arg('--seed', 1);
// --rail: the car is carried along the way at the speed (no driver, no
// physics), so the stream sees exactly that speed; hits then mean nothing.
const RAIL = process.argv.includes('--rail');
// --cpu n: Chromium's CPU slowed n times (a mid-range phone is about 4).
const CPU = +arg('--cpu', 1);
const REVERSE = +arg('--reverse-every', 0);
const SPIN = +arg('--look-spin', 0);
// --trace-gc: V8's collection pauses on the page's main thread (Chrome
// tracing), so a slow step can be told from a collection landing in it.
const TRACE_GC = process.argv.includes('--trace-gc');
// --alloc: where the drive's garbage comes from (V8's sampling heap
// profiler with collected objects kept): top sites by bytes per frame.
const ALLOC = process.argv.includes('--alloc');
const t0 = Date.now();
const log = (s) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)} s] ${s}`);

// The way: a seeded walk over the street graph from the start (longer and
// faster streets first, no U-turns), on the right-hand lane, a point every
// 2 m with the street's limit; the driver slows for the bends itself.
const W = buildWorld('south-beach');
const city = W.city;
const path = [];
{
  let seed = SEED * 2654435761 >>> 0;
  const rnd = () => ((seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
  let node = city.nodes[0], bd = Infinity;
  for (const n of city.nodes) { const d = Math.hypot(n.x - city.spawn.x, n.z - city.spawn.z); if (d < bd) { bd = d; node = n; } }
  let prevEdge = -1, meters = 0;
  const want = SECONDS * 40 * FAST;
  const recent = [];
  while (meters < want) {
    const opts = node.edges.filter((e) => e !== prevEdge && !city.edges[e].bridge && !(city.edges[e].oneway && city.edges[e].a !== node.id));
    if (!opts.length) { if (prevEdge < 0) break; opts.push(prevEdge); }
    // Weight: length and speed, streets driven lately much less.
    let tot = 0; const w = opts.map((e) => { const E = city.edges[e]; const x = (E.length + 30) * (E.mph || 25) * (recent.includes(e) ? 0.05 : 1); tot += x; return x; });
    let r = rnd() * tot, pick = opts[0];
    for (let k = 0; k < opts.length; k++) { r -= w[k]; if (r <= 0) { pick = opts[k]; break; } }
    const E = city.edges[pick];
    const fwd = E.a === node.id;
    const A = city.nodes[fwd ? E.a : E.b], B = city.nodes[fwd ? E.b : E.a];
    const ux = (B.x - A.x) / (E.length || 1), uz = (B.z - A.z) / (E.length || 1);
    const off = E.oneway ? 0 : (E.median || 0) / 2 + (E.laneW || 3.3) / 2;
    const rx = -uz * off, rz = ux * off;
    const sp = (E.mph || 25) * 0.447;
    for (let d = 0; d < E.length; d += 2) path.push(+(A.x + ux * d + rx).toFixed(2), +(A.z + uz * d + rz).toFixed(2), +sp.toFixed(2));
    meters += E.length;
    recent.push(pick); if (recent.length > 40) recent.shift();
    prevEdge = pick; node = B;
  }
}
log(`way: ${path.length / 3} points, ${((path.length / 3) * 2 / 1000).toFixed(1)} km`);

const out = process.env.DRIVE_BUILD || join(tmpdir(), 'rustwater-stream-build');
if (!process.argv.includes('--no-build')) await buildGame({ minify: false, outDir: out });
const server = await serve(0, out);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
page.setDefaultTimeout(600000);
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e.stack || e).slice(0, 300)));
await page.goto(`http://127.0.0.1:${server.address().port}/?autostart&map=south-beach`);
await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 240000 });

if (CPU > 1) { const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU }); }
await page.evaluate(([path, FAST, TIER, GL_EVERY, RAIL, REVERSE, SPIN]) => {
  const g = window.__rw;
  g.loop.stop();
  for (const k of ['car', 'foot', 'boat', 'plane', 'heli', 'first']) g.progress.medals['hint_' + k] = 'bronze';
  g.quality = [0.75, 1, 1.25][TIER];
  if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
  if (g.daynight && g.daynight.setHour) g.daynight.setHour(13);
  const p = g.player;
  let v = p.vehicle;
  if (!v || v.kind !== 'car') {
    if (v) { v.driver = null; v.speed = v.vx = v.vz = 0; p.vehicle = null; g.setPlayerMode('foot'); }
    v = g.debug.spawnCar('sedan', path[0], path[1], 0); p.walker.x = v.x; p.walker.z = v.z; g.enterVehicle(v);
  }
  v.x = v.px = path[0]; v.z = v.pz = path[1];
  v.heading = v.pheading = Math.atan2(path[4] - path[1], path[3] - path[0]);
  v.vx = v.vz = v.speed = 0;
  if (g.snapCam) g.snapCam();
  const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false, moveX: 0, moveY: 0, sprint: false, pitch: 0, boost: false });
  const N = path.length / 3;
  // Each system's step time (as scripts/perf.mjs wraps them), for the slow steps.
  const T = {};
  for (const sy of g.systems) {
    for (const key of ['always', 'fixedUpdate']) {
      const fn = sy[key];
      if (typeof fn !== 'function') continue;
      const label = (sy.name || '?') + '.' + key;
      sy[key] = function (...a) { const t = performance.now(); try { return fn.apply(this, a); } finally { T[label] = (T[label] || 0) + performance.now() - t; } };
    }
  }
  const stream = g.cityMesh.userData.stream;
  const parked = g.systems.find((s) => s.name === 'parked');
  const probe = (g.frameProbe = g.frameProbe || { tiles: 0, draw: 0, frames: 0 });
  // The GL draw only every GL_EVERY frames.
  const realRender = g.renderFrame ? g.renderFrame.bind(g) : null;
  let drawK = 0;
  if (realRender) g.renderFrame = (dt) => { if (drawK % GL_EVERY === 0) realRender(dt); };
  const S = (window.__sd = { u: 0, i: 0, k: 0, km: 0, recovers: 0, streamMs: [], stepMs: [], bare: 0, bareAhead: 0, exposure: {}, hits: 0, hitsInvisible: [], hitsSeen: {}, slowStream: [], slowSteps: {}, slowList: [], frames8: {}, over8By: {}, maxSpeed: 0, sumSpeed: 0, done: false, lastX: v.x, lastZ: v.z });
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
    const look = Math.max(3, Math.min(16, 2 + 0.45 * Math.abs(sp)));
    const j = Math.min(N - 1, S.i + Math.ceil(look / 2));
    const hb = (v.spec.wheelBase || 2.7) / 2;
    const ch = Math.cos(v.heading), sh = Math.sin(v.heading);
    const dx = path[3 * j] - (v.x - ch * hb), dz = path[3 * j + 1] - (v.z - sh * hb);
    const lx = dx * ch + dz * sh, ly = -dx * sh + dz * ch;
    const kappa = (2 * ly) / Math.max(0.5, lx * lx + ly * ly);
    const full = Math.max(0.04, Math.min(1 / 5, 7 / Math.max(1, sp * sp)));
    src.steer = Math.max(-1, Math.min(1, kappa / full));
    // The way's speed times FAST, but slowed for the bends ahead.
    let want = path[3 * Math.min(N - 1, S.i + 4) + 2] * FAST;
    let bend = 0;
    for (let q = 4; q < 30 && S.i + q + 2 < N; q += 2) {
      const a = Math.atan2(path[3 * (S.i + q) + 1] - path[3 * (S.i + q - 2) + 1], path[3 * (S.i + q)] - path[3 * (S.i + q - 2)]);
      const b = Math.atan2(path[3 * (S.i + q + 2) + 1] - path[3 * (S.i + q) + 1], path[3 * (S.i + q + 2)] - path[3 * (S.i + q)]);
      let d = Math.abs(b - a); if (d > Math.PI) d = 2 * Math.PI - d;
      bend = Math.max(bend, d / (q * 2));
    }
    if (bend > 0.004) want = Math.min(want, Math.max(path[3 * Math.min(N - 1, S.i + 4) + 2], Math.sqrt(6 / bend)));
    if (want < 0.5 && path[3 * Math.min(N - 1, S.i + 2) + 2] < 0.5) want = 0;
    const err = want - sp;
    src.throttle = err > 0.05 ? Math.min(1, err * 0.4) : 0;
    src.brake = err < -0.6 ? Math.min(1, -err * 0.35) : 0;
    src.handbrake = want === 0 && sp < 1;
    return off;
  };
  const recover = (v) => {
    const j = Math.min(N - 2, S.i + 10);
    S.i = j;
    v.x = v.px = path[3 * j]; v.z = v.pz = path[3 * j + 1];
    v.heading = v.pheading = Math.atan2(path[3 * j + 4] - path[3 * j + 1], path[3 * j + 3] - path[3 * j]);
    v.vx = v.vz = v.speed = 0; v.yawRate = 0;
    S.recovers++;
    S.lastX = v.x; S.lastZ = v.z;
  };
  // Solids near a point, from the collision world's joined lists (a grid made once).
  const SG = new Map(), SC = 8;
  const addG = (s, x0, z0, x1, z1) => {
    for (let i = Math.floor(x0 / SC); i <= Math.floor(x1 / SC); i++) for (let j = Math.floor(z0 / SC); j <= Math.floor(z1 / SC); j++) {
      const k = i * 100000 + j; let L = SG.get(k); if (!L) SG.set(k, (L = [])); L.push(s);
    }
  };
  for (const s of g.collision.boxes) addG(s, s.x0, s.z0, s.x1, s.z1);
  for (const s of g.collision.circles) addG(s, s.x - s.r, s.z - s.r, s.x + s.r, s.z + s.r);
  for (const s of g.collision.segments) addG(s, Math.min(s.x0, s.x1) - s.r, Math.min(s.z0, s.z1) - s.r, Math.max(s.x0, s.x1) + s.r, Math.max(s.z0, s.z1) + s.r);
  const gap = (s, x, z) => {
    if (s.kind === 1) return Math.hypot(x - s.x, z - s.z) - s.r;
    if (s.kind === 0) { const dx = Math.max(s.x0 - x, 0, x - s.x1), dz = Math.max(s.z0 - z, 0, z - s.z1); return Math.hypot(dx, dz); }
    const ax = s.x1 - s.x0, az = s.z1 - s.z0, L2 = ax * ax + az * az || 1;
    const t = Math.max(0, Math.min(1, ((x - s.x0) * ax + (z - s.z0) * az) / L2));
    return Math.hypot(x - s.x0 - ax * t, z - s.z0 - az * t) - s.r;
  };
  const mid = (s) => (s.kind === 1 ? [s.x, s.z] : [(s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2]);
  // Is a solid drawn now? Bay cars: the parked field's drawn cars (or a
  // real vehicle there); the rest: their street tile built and shown.
  const carDrawn = (x, z) => {
    const f = parked && parked.carField;
    if (f) for (let i = 0; i < f.n; i++) if (Math.abs(f.x[i] - x) < 1.2 && Math.abs(f.z[i] - z) < 1.2) return true;
    for (const o of g.vehicles || []) if (o && !o.removed && Math.abs(o.x - x) < 2 && Math.abs(o.z - z) < 2) return true;
    return false;
  };
  const tileDrawn = (x, z) => {
    const k = stream.tileOf(x, z);
    const t = k >= 0 ? stream.tiles[k] : null;
    return !!(t && t.group && t.shown);
  };
  const drawn = (s) => {
    const [x, z] = mid(s);
    if (s.tag === 'car') return carDrawn(x, z);
    if (s.tag === 'building' || s.tag === 'house' || s.tag === 'warehouse' || s.tag === 'garage') return true; // the far level draws every building
    return tileDrawn(x, z);
  };
  const seen = new Set();
  const nearSolids = (v, reach, fn) => {
    const ch = Math.cos(v.heading), sh = Math.sin(v.heading);
    const hl = (v.spec.length || 4.5) / 2;
    seen.clear();
    for (const o of [-hl, 0, hl]) {
      const x = v.x + ch * o, z = v.z + sh * o;
      for (let i = Math.floor((x - reach) / SC); i <= Math.floor((x + reach) / SC); i++) for (let j = Math.floor((z - reach) / SC); j <= Math.floor((z + reach) / SC); j++) {
        const L = SG.get(i * 100000 + j); if (!L) continue;
        for (const s of L) { if (s.off || seen.has(s) || (s.h ?? 9) < 0.3) continue; if (gap(s, x, z) < reach) { seen.add(s); fn(s); } }
      }
    }
  };
  window.__sdRun = (n) => {
    for (let q = 0; q < n && !S.done; q++) {
      const v = g.player.vehicle;
      if (!v) { S.done = 'out of the car'; break; }
      const off = control(v);
      const tf = performance.now();
      g.frameStartMs = tf;
      for (const key in T) T[key] = 0;
      if (SPIN) g.input.lookX = (g.input.lookX || 0) + (Math.floor(S.k / 120) % 2 ? -SPIN : SPIN);
      if (REVERSE && S.k > 0 && S.k % Math.round(REVERSE * 60) === 0) { S.dir = -(S.dir || 1); S.turns = (S.turns || 0) + 1; }
      g.step(1 / 60);
      if (RAIL) {
        // Along the way at its speed, from where the rail stood.
        const j = Math.min(N - 2, Math.floor(S.u));
        const sp = path[3 * j + 2] * FAST;
        const dir = S.dir || 1;
        S.u = Math.max(0, Math.min(N - 2, S.u + (dir * sp) / 60 / 2));
        const a = Math.floor(S.u), f = S.u - a;
        const x = path[3 * a] + (path[3 * a + 3] - path[3 * a]) * f, z = path[3 * a + 1] + (path[3 * a + 4] - path[3 * a + 1]) * f;
        const h = Math.atan2(path[3 * a + 4] - path[3 * a + 1], path[3 * a + 3] - path[3 * a]) + (dir < 0 ? Math.PI : 0);
        v.x = x; v.z = z; v.heading = h; v.speed = sp; v.vx = Math.cos(h) * sp; v.vz = Math.sin(h) * sp; v.yawRate = 0;
        S.i = a;
      }
      const tStep = performance.now() - tf;
      S.k++;
      const before = probe.tiles, build0 = stream.stats.buildMs;
      drawK++;
      g.draw(1, 1 / 60);
      // Draw calls and triangles of the pictures really drawn (every GL_EVERY-th).
      if (drawK % GL_EVERY === 0 && g.renderer && g.renderer.info) {
        (S.calls || (S.calls = [])).push(g.renderer.info.render.calls);
        (S.tris || (S.tris = [])).push(g.renderer.info.render.triangles);
      }
      const sm = probe.tiles - before;
      S.streamMs.push(+sm.toFixed(2));
      {
        // Frames over 8 ms by cause: one long slice (over 5 ms), or many
        // slices (the budget); and at a fast drive (stats.fast) or not.
        const st = stream.stats, f = st.fast ? 'fast' : 'other';
        S.frames8[f] = (S.frames8[f] || 0) + 1;
        if (st.capped) S.capped = (S.capped || 0) + 1;
        if (sm > 8) {
          // Tile building (the budgeted loop) or the rest of the update
          // (reveal, trees, far level, bulbs); capped or a burst, and why.
          const bm = st.buildMs - build0;
          const c = f + (bm < sm / 2 ? 'Outside' : (st.frameSliceMs || 0) > 5 ? 'LongSlice' : st.capped ? 'CappedSlices' : 'Burst:' + (st.why || '?'));
          S.over8By[c] = (S.over8By[c] || 0) + 1;
        }
      }
      if (sm > 16 && S.slowStream.length < 40) {
        const st = stream.stats;
        S.slowStream.push({ t: +g.time.toFixed(2), ms: +sm.toFixed(1), slice: st.frameSlice, sliceMs: +(st.frameSliceMs || 0).toFixed(1), built: st.built, revealBytes: st.revealBytes, near: st.near, x: +v.x.toFixed(0), z: +v.z.toFixed(0) });
      }
      S.stepMs.push(+tStep.toFixed(2));
      {
        // Shader programs made and released during the drive (each one a
        // compile on the phone): by name, with the time of the first few.
        const pr = g.renderer && g.renderer.info.programs;
        if (pr) {
          const ids = S.progIds || (S.progIds = new Set(pr.map((x) => x.id)));
          if (pr.length !== S.progN || S.k % 30 === 0) {
            S.progN = pr.length;
            const now = new Set();
            for (const x of pr) {
              now.add(x.id);
              if (!ids.has(x.id)) { ids.add(x.id); const k = x.name || '?'; (S.progMade ||= {})[k] = (S.progMade[k] || 0) + 1; if ((S.progList ||= []).length < 40) S.progList.push({ t: +g.time.toFixed(2), name: k, key: S.k > 60 ? String(x.cacheKey || '').slice(0, 400) : undefined }); }
            }
            for (const id of ids) if (!now.has(id)) { ids.delete(id); S.progGone = (S.progGone || 0) + 1; }
          }
        }
      }
      if (tStep > 12) {
        let top = '', tm = 0;
        for (const key in T) if (T[key] > tm) { tm = T[key]; top = key; }
        S.slowSteps[top] = (S.slowSteps[top] || 0) + 1;
        if (S.slowList.length < 40) S.slowList.push({ t: +g.time.toFixed(2), ms: +tStep.toFixed(1), top, topMs: +tm.toFixed(1) });
      }
      const d = Math.hypot(v.x - S.lastX, v.z - S.lastZ);
      S.km += d / 1000; S.lastX = v.x; S.lastZ = v.z;
      S.maxSpeed = Math.max(S.maxSpeed, v.speed); S.sumSpeed += Math.abs(v.speed);
      // Bare ground: the tile under the car, or 60 m ahead of it.
      const sp = Math.hypot(v.vx, v.vz) || 1;
      if (!tileDrawn(v.x, v.z)) S.bare++;
      else if (!tileDrawn(v.x + (v.vx / sp) * 60, v.z + (v.vz / sp) * 60)) S.bareAhead++;
      // Solids within 3 m nobody draws (every 6th frame), and at a hit.
      if (S.k % 6 === 0) nearSolids(v, 3, (s) => { if (!drawn(s)) { const k = (s.tag ?? '?') + (s.ptype ? ':' + s.ptype : ''); S.exposure[k] = (S.exposure[k] || 0) + 1; } });
      if (v.impact > 0.5) {
        let best = null, bg = Infinity;
        nearSolids(v, 1.5, (s) => { const [x, z] = mid(s); const gg = Math.hypot(x - v.x, z - v.z); if (gg < bg) { bg = gg; best = s; } });
        if (best) {
          S.hits++;
          const k = (best.tag ?? '?') + (best.ptype ? ':' + best.ptype : '');
          S.hitsSeen[k] = (S.hitsSeen[k] || 0) + 1;
          if (!drawn(best) && S.hitsInvisible.length < 200) { const [x, z] = mid(best); S.hitsInvisible.push({ t: +g.time.toFixed(2), kind: k, x: +x.toFixed(1), z: +z.toFixed(1), speed: +v.speed.toFixed(1), impact: +v.impact.toFixed(1) }); }
        }
      }
      S.offT = off > 10 ? (S.offT || 0) + 1 / 60 : 0;
      S.slowT = Math.abs(v.speed) < 1 && path[3 * Math.min(N - 1, S.i + 4) + 2] > 3 ? (S.slowT || 0) + 1 / 60 : 0;
      if (!RAIL && (S.offT > 3 || S.slowT > 6)) { recover(v); S.offT = S.slowT = 0; }
      if (S.i >= N - 3) S.done = 'end of the way';
    }
    const pv = g.player.vehicle;
    return { k: S.k, done: S.done, sp: pv ? +pv.speed.toFixed(1) : 0, i: S.i, x: g.player.vehicle ? g.player.vehicle.x : 0, z: g.player.vehicle ? g.player.vehicle.z : 0 };
  };
}, [path, FAST, TIER, GL_EVERY, RAIL, REVERSE, SPIN]);

let gcEvents = null, cdpGc = null;
if (TRACE_GC) {
  cdpGc = await page.context().newCDPSession(page);
  gcEvents = [];
  cdpGc.on('Tracing.dataCollected', (e) => {
    for (const ev of e.value) if (ev.ph === 'X' && ev.dur > 1000 && /GC|Scavenge|MarkCompact/i.test(ev.name)) gcEvents.push({ name: ev.name, ms: +(ev.dur / 1000).toFixed(1) });
  });
  await cdpGc.send('Tracing.start', { traceConfig: { includedCategories: ['v8', 'disabled-by-default-v8.gc'] }, transferMode: 'ReportEvents' });
}
let cdpAlloc = null;
if (ALLOC) {
  cdpAlloc = await page.context().newCDPSession(page);
  await cdpAlloc.send('HeapProfiler.enable');
  await cdpAlloc.send('HeapProfiler.startSampling', { samplingInterval: 4096, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
}
const total = Math.round(SECONDS * 60);
let r = { k: 0 };
while (r.k < total && !r.done) {
  r = await page.evaluate((n) => window.__sdRun(n), Math.min(120, total - r.k));
  log(`sim ${(r.k / 60).toFixed(0)} s at (${r.x.toFixed(0)}, ${r.z.toFixed(0)}), ${r.sp} m/s`);
}
const S = await page.evaluate(() => window.__sd);
let alloc = null;
if (cdpAlloc) {
  const { profile } = await cdpAlloc.send('HeapProfiler.getSamplingProfile');
  await cdpAlloc.send('HeapProfiler.stopSampling');
  // Self bytes by function and line, and by function's stack (two callers up).
  const site = {}, stack = {};
  let all = 0;
  const walk = (n, path) => {
    const f = n.callFrame, me = `${f.functionName || '(anon)'} ${(f.url || '').split('/').pop()}:${f.lineNumber + 1}`;
    if (n.selfSize) {
      all += n.selfSize;
      site[me] = (site[me] || 0) + n.selfSize;
      const k = [...path.slice(-2), me].join(' < ');
      stack[k] = (stack[k] || 0) + n.selfSize;
    }
    for (const c of n.children || []) walk(c, [...path, f.functionName || '(anon)']);
  };
  walk(profile.head, []);
  const frames = Math.max(1, Math.round(SECONDS * 60));
  const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([k, v]) => [k, +(v / frames / 1024).toFixed(1)]);
  alloc = { kbPerFrame: +(all / frames / 1024).toFixed(1), sites: top(site), stacks: top(stack) };
}
let gc = null;
if (cdpGc) {
  const done = new Promise((r) => cdpGc.once('Tracing.tracingComplete', r));
  await cdpGc.send('Tracing.end');
  await done;
  // Pauses by name: count, total and worst (ms), and the ten longest.
  const by = {};
  for (const e of gcEvents) { const b = (by[e.name] ||= { n: 0, ms: 0, worst: 0 }); b.n++; b.ms = +(b.ms + e.ms).toFixed(1); b.worst = Math.max(b.worst, e.ms); }
  gc = { byName: by, longest: gcEvents.sort((a, b) => b.ms - a.ms).slice(0, 10) };
}
const worstSlice = await page.evaluate(() => window.__rw.cityMesh.userData.stream.stats.worst);
await browser.close();
server.close();
const pct = (a, q) => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[Math.min(b.length - 1, Math.floor(q * b.length))] : 0; };
const sum = (a) => a.reduce((s, x) => s + x, 0);
const frames = S.streamMs.length;
const report = {
  seconds: +(S.k / 60).toFixed(1), km: +S.km.toFixed(2), fast: FAST, tier: TIER, meanSpeed: +(S.sumSpeed / Math.max(1, S.k)).toFixed(1), maxSpeed: +S.maxSpeed.toFixed(1), recovers: S.recovers,
  stream: { meanMs: +(sum(S.streamMs) / frames).toFixed(2), p95: pct(S.streamMs, 0.95), p99: pct(S.streamMs, 0.99), worst: Math.max(...S.streamMs), over4: S.streamMs.filter((x) => x > 4).length, over8: S.streamMs.filter((x) => x > 8).length, over16: S.streamMs.filter((x) => x > 16).length, worstSliceByKind: worstSlice, frames: S.frames8, over8By: S.over8By, slowFrames: S.slowStream },
  step: { meanMs: +(sum(S.stepMs) / frames).toFixed(2), p95: pct(S.stepMs, 0.95), p99: pct(S.stepMs, 0.99), worst: Math.max(...S.stepMs), over8: S.stepMs.filter((x) => x > 8).length, over12BySystem: S.slowSteps, slowest: S.slowList.sort((a, b) => b.ms - a.ms).slice(0, 12) },
  programs: { made: S.progMade || {}, released: S.progGone || 0, first: S.progList || [] }, gc, alloc, rail: RAIL, cpu: CPU, reverseEvery: REVERSE, turns: S.turns || 0, lookSpin: SPIN, capped: S.capped || 0, bareUnderCar: S.bare, bareAhead60m: S.bareAhead, frames,
  // The pictures drawn: draw calls and triangles (three.js's counters after each real draw).
  drawn: S.calls && S.calls.length ? { samples: S.calls.length, callsMean: +(sum(S.calls) / S.calls.length).toFixed(1), callsP95: pct(S.calls, 0.95), callsMax: Math.max(...S.calls),
    trianglesMean: Math.round(sum(S.tris) / S.tris.length), trianglesP95: pct(S.tris, 0.95), trianglesMax: Math.max(...S.tris) } : null,
  invisibleExposure: S.exposure, hits: S.hits, hitsByKind: S.hitsSeen, hitsInvisible: S.hitsInvisible.length, hitsInvisibleList: S.hitsInvisible.slice(0, 30), pageErrors: errors.slice(0, 20),
};
const jo = arg('--json');
if (jo) await writeFile(jo, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
process.exit(errors.length ? 1 : 0);
