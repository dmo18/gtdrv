// Cars seen in the running game (owner report: "four wheels appear first and
// then a car builds around them", and "the cars look bad").
//   1. pop probe: a drive down the start street on each tier with a draw every
//      other step. Every part of every car mesh reports when the main camera
//      really draws it (onBeforeRender), so each frame says, for each car in
//      300 m: which level is on screen and which parts. Counted:
//        partial  frames where a car in view shows wheels without a body, a
//                 body without wheels, or two levels at once without a fade;
//        pops     a car that is drawn this frame, could not have been drawn
//                 the frame before (not there, hidden, or no part switched
//                 on), is inside 200 m, in view, and shows more than a
//                 quarter of itself at once (fog haze times the share of its
//                 pixels drawn while it dissolves in);
//        swaps    hard level changes on screen (no cross-fade);
//        static   a lot or curb car (instanced, no vehicle) that turns up in
//                 view inside 200 m.
//   2. budget: draw calls, triangles and shader programs of the street view on
//      Low, Normal and High, and the draw time of a frame.
//   3. pictures: eight car types at close, mid and far range, day and night
//      on Normal, day on Low (docs/preview/seen-cars-<tag>-*.png; --tag=before
//      keeps a set from before a change).
// Stated limit: headless Chromium draws on the CPU (SwiftShader); the frame
// times say what changed, not what a phone GPU does. Pops are not tested for
// buildings in the way, so the count is an upper bound.
import { writeFileSync } from 'node:fs';
import { TIERS } from '../../src/core/tiers.js';

export const item = 'cars';
const SAVE_KEY = 'rustwater.save.v1';
const TIER_Q = [['Low', 0.75], ['Normal', 1], ['High', 1.25]];
const TYPES = ['sports', 'muscle', 'sedan', 'convertible', 'suv', 'crewcab', 'pickup', 'midsize'];
const MAX_PARTIAL = 0, MAX_POPS = 0, MAX_SWAPS = 0;

const ready = (page) => page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 200000 });

async function open(h, quality, size = h.size) {
  const ctx = await h.page.context().browser().newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1 });
  await ctx.addInitScript(([key, q]) => {
    localStorage.setItem(key, JSON.stringify({ version: 4, settings: { quality: q, qualityChosen: true } }));
  }, [SAVE_KEY, quality]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(600000);
  page.on('pageerror', (e) => h.errors.push(String(e)));
  await page.goto(h.page.url());
  await ready(page);
  await page.evaluate(() => {
    const g = window.__rw;
    g.loop.stop();
    for (const k of ['car', 'foot', 'boat', 'plane', 'heli', 'first']) g.progress.medals['hint_' + k] = 'bronze';
    g.daynight.setHour(13);
    for (let i = 0; i < 90; i++) { g.step(1 / 60); if (i % 6 === 0) g.draw(1, 1 / 60); }
  });
  return { ctx, page };
}

// The probe lives in the page: hooks on the car parts, one sample a draw.
const installProbe = (page) => page.evaluate(() => {
  const g = window.__rw;
  const P = (g.__carProbe = {
    frames: 0, carFrames: 0, partial: 0, pops: 0, swaps: 0, fadeFrames: 0, staticPops: 0,
    popDist: [], partialLog: [], popLog: [], swapLog: [], levelFrames: [0, 0, 0], prev: new Map(), prevStatic: new Set(),
    minPop: 1e9,
  });
  const BIT = { body: 1, bodyMid: 2, far: 4, glass: 8, lamps: 16, wheels: 32, other: 64 };
  const hook = (v) => {
    const m = v.mesh, ud = m.userData;
    if (ud.__probe) return;
    ud.__probe = { bits: 0 };
    const named = new Map();
    for (const k of ['body', 'bodyMid', 'far', 'glass', 'lamps']) if (ud[k]) named.set(ud[k], BIT[k]);
    for (const l of ud.glassLevels || []) named.set(l, BIT.glass);
    for (const l of ud.lampLevels || []) named.set(l, BIT.lamps);
    for (const l of ud.wheelLevels || []) named.set(l, BIT.wheels);
    m.traverse((o) => {
      if (!o.isMesh || o.name === 'car-shadow') return;
      const bit = named.get(o) || BIT.other;
      const old = o.onBeforeRender;
      o.onBeforeRender = function (r, s, cam, geo, mat) {
        if (cam === g.camera) ud.__probe.bits |= bit;
        if (ud.__probe.fadeSeen !== undefined && mat && mat.userData && mat.userData.rwFade) ud.__probe.fadeSeen = true;
        return old.apply(this, arguments);
      };
    });
  };
  const clip = [0, 0, 0, 0];
  const project = (x, y, z) => {
    const cam = g.camera, e = cam.matrixWorldInverse.elements, p = cam.projectionMatrix.elements;
    const vx = e[0] * x + e[4] * y + e[8] * z + e[12], vy = e[1] * x + e[5] * y + e[9] * z + e[13], vz = e[2] * x + e[6] * y + e[10] * z + e[14];
    clip[0] = p[0] * vx + p[8] * vz; clip[1] = p[5] * vy + p[9] * vz; clip[3] = -vz;
    return clip;
  };
  // In view with a margin: the whole car is inside the picture.
  const inView = (x, z, margin) => {
    const c = project(x, 0.7, z);
    return c[3] > 1 && Math.abs(c[0]) < c[3] * margin && Math.abs(c[1]) < c[3] * margin;
  };
  const fogVis = (d) => {
    const f = g.scene.fog;
    if (!f || !(f.far > 0)) return 1;
    return Math.max(0, Math.min(1, (f.far - d) / (f.far - f.near)));
  };
  P.sample = () => {
    const cam = g.camera, own = g.player.vehicle;
    const now = new Map();
    P.frames++;
    for (const v of g.vehicles) {
      if (v.kind !== 'car' || !v.mesh) continue;
      hook(v);
      const ud = v.mesh.userData, pr = ud.__probe;
      const bits = pr.bits;
      pr.bits = 0;
      const d = Math.hypot(v.x - cam.position.x, v.z - cam.position.z);
      // Could this car be drawn at all (root shown, some part switched on)?
      const drawable = v.mesh.visible && v.mesh.parent != null;
      const fading = !!ud.fx;
      const cover = ud.fadeNow === undefined ? 1 : ud.fadeNow;
      now.set(v.id, { drawable, bits, level: ud.level, d });
      if (d > 300 || v === own) continue;
      const was = P.prev.get(v.id);
      const hasBody = (bits & 7) !== 0, levels = ((bits & 1) ? 1 : 0) + ((bits & 2) ? 1 : 0) + ((bits & 4) ? 1 : 0);
      // Wheels are in the body at the mid and far levels of a fleet car.
      const hasWheels = (bits & 32) !== 0 || (ud.fleet && (bits & 6) !== 0) || (!ud.fleet && (bits & 4) !== 0);
      if (bits) {
        P.carFrames++;
        if (ud.level >= 0 && ud.level <= 2) P.levelFrames[ud.level]++;
        if (fading) P.fadeFrames++;
        const whole = inView(v.x, v.z, 0.8);
        let why = '';
        // Only a car wholly inside the picture counts: at the edge of the
        // screen one part's bounds can be in view and another's out.
        if (whole && !hasBody) why = 'no body';
        else if (whole && !hasWheels) why = 'no wheels';
        else if (levels > 1 && !fading) why = 'two levels';
        if (why) {
          P.partial++;
          if (P.partialLog.length < 40) P.partialLog.push({ f: P.frames, id: v.id, spec: v.spec.id, d: +d.toFixed(1), bits, why });
        }
        const vis = fogVis(d);
        if ((!was || !was.drawable) && d < 200 && vis * cover > 0.26 && inView(v.x, v.z, 1)) {
          P.pops++;
          P.minPop = Math.min(P.minPop, d);
          P.popDist.push(+d.toFixed(1));
          if (P.popLog.length < 60) P.popLog.push({ f: P.frames, id: v.id, spec: v.spec.id, d: +d.toFixed(1), vis: +vis.toFixed(2), why: !was ? 'new' : 'unhidden', traffic: !!v.traffic });
        }
        if (was && was.bits && was.level !== ud.level && !fading && inView(v.x, v.z, 1)) {
          P.swaps++;
          if (P.swapLog.length < 40) P.swapLog.push({ f: P.frames, spec: v.spec.id, d: +d.toFixed(1), from: was.level, to: ud.level });
        }
      }
    }
    P.prev = now;
    // Static lot and curb cars: instanced meshes named lot* or curb*.
    const st = new Set();
    const scan = (o) => {
      if (!o.isInstancedMesh || !o.visible || !o.count) return;
      const a = o.instanceMatrix.array, per = /wheel/.test(o.name) ? 0 : 1;
      if (!per) return;
      for (let i = 0; i < o.count; i++) {
        const x = a[i * 16 + 12], z = a[i * 16 + 14];
        const key = Math.round(x * 4) + ':' + Math.round(z * 4);
        st.add(key);
        if (P.frames > 1 && !P.prevStatic.has(key)) {
          const d = Math.hypot(x - cam.position.x, z - cam.position.z);
          const mu = o.material.userData || {};
          const cover = mu.rwFadeFar ? Math.max(0, Math.min(1, (mu.rwFadeFar - d) / mu.rwFadeBand)) : 1;
          if (d < 200 && fogVis(d) * cover > 0.26 && inView(x, z, 1)) {
            P.staticPops++;
            if (P.popLog.length < 60) P.popLog.push({ f: P.frames, spec: o.name || 'static', d: +d.toFixed(1), why: 'static' });
          }
        }
      }
    };
    for (const root of g.scene.children) if (/^(lotcars|curbcars)/.test(root.name)) root.traverse(scan);
    P.prevStatic = st;
  };
});

// Drive `meters` of the street ahead at `mph`, a draw and a sample every other step.
const probeDrive = (page, meters, mph) => page.evaluate(([meters, mph]) => {
  const g = window.__rw, c = g.city, v = g.player.vehicle, N = c.nodes, E = c.edges, P = g.__carProbe;
  // The street ahead, as scripts/seen.mjs routeAhead.
  const adj = N.map(() => []);
  for (const e of E) { adj[e.a].push(e); adj[e.b].push(e); }
  const at = c.streetAt(v.x, v.z);
  let e = E[at && at.edge >= 0 ? at.edge : 0];
  let from = Math.cos(v.heading) * e.ux + Math.sin(v.heading) * e.uz >= 0 ? e.a : e.b;
  const route = [];
  const seen = new Set();
  let total = 0, d0 = Math.max(0, Math.min(e.length, Math.hypot(v.x - N[from].x, v.z - N[from].z)));
  while (total < meters && seen.size < 300) {
    seen.add(e.id);
    const to = e.a === from ? e.b : e.a, a = N[from], b = N[to];
    const ux = (b.x - a.x) / e.length, uz = (b.z - a.z) / e.length;
    const lw = e.laneW || 3.3, ctr = e.center || 0;
    const sdiv = (e.off || 0) - e.width / 2 + 0.3 + (e.parkL || 0) + (e.lanesB || 0) * lw + ctr / 2;
    const fwd = e.a === from, legal = fwd || !e.oneway;
    const o = !legal ? -(sdiv + 0.5 * lw) : fwd ? sdiv + ctr / 2 + 0.5 * lw : -sdiv + ctr / 2 + 0.5 * lw;
    for (let d = d0 + 10; d < e.length && total + (d - d0) <= meters; d += 10) route.push({ x: a.x + ux * d - uz * o, z: a.z + uz * d + ux * o });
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
  const target = mph * 0.44704;
  const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
  let i = 0, steps = 0, dist = 0, px = v.x, pz = v.z, drawMs = 0, draws = 0, worst = 0;
  while (i < route.length && steps < 60 * 240) {
    const p = route[i];
    if (Math.hypot(p.x - v.x, p.z - v.z) < 6) { i++; continue; }
    let d = Math.atan2(p.z - v.z, p.x - v.x) - v.heading;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    src.steer = Math.max(-1, Math.min(1, d * 2));
    const sp = Math.hypot(v.vx || 0, v.vz || 0) || Math.abs(v.speed || 0);
    src.throttle = sp < target ? 1 : 0;
    src.brake = sp > target * 1.15 ? 1 : 0;
    g.step(1 / 60);
    if (steps % 2 === 1) {
      const t = performance.now();
      g.draw(1, 1 / 30);
      const ms = performance.now() - t;
      drawMs += ms; draws++; worst = Math.max(worst, ms);
      P.sample();
    }
    dist += Math.hypot(v.x - px, v.z - pz); px = v.x; pz = v.z;
    steps++;
  }
  src.steer = src.throttle = src.brake = 0;
  P.popDist.sort((a, b) => a - b);
  return {
    meters: Math.round(dist), frames: P.frames, carFrames: P.carFrames, partial: P.partial, pops: P.pops, swaps: P.swaps, staticPops: P.staticPops,
    fadeFrames: P.fadeFrames, levelFrames: P.levelFrames, nearestPop: P.pops ? P.minPop : -1, medianPop: P.pops ? P.popDist[P.popDist.length >> 1] : -1,
    drawMs: +(drawMs / Math.max(1, draws)).toFixed(2), worstDrawMs: +worst.toFixed(1),
    partialLog: P.partialLog, popLog: P.popLog, swapLog: P.swapLog,
  };
}, [meters, mph]);

const budget = (page) => page.evaluate(() => {
  const g = window.__rw, info = g.renderer.info, gr = g.graphics || {};
  g.draw(1, 1 / 60);
  return { calls: gr.calls || info.render.calls, triangles: gr.triangles || info.render.triangles, programs: info.programs ? info.programs.length : 0 };
});

// Stage the eight types ahead of the player's car and let the game draw them
// with its own camera and its own level switch.
const stage = (page, range, half, hour) => page.evaluate(([range, half, hour, TYPES]) => {
  const g = window.__rw;
  g.daynight.setHour(hour);
  for (const v of window.__show || []) g.removeVehicle(v);
  window.__show = [];
  const pv = g.player.vehicle;
  const b = window.__base || (window.__base = { x: pv.x, z: pv.z, h: pv.heading });
  pv.x = pv.px = b.x; pv.z = pv.pz = b.z; pv.heading = pv.pheading = b.h; pv.vx = pv.vz = 0; pv.speed = 0;
  const fx = Math.cos(b.h), fz = Math.sin(b.h), rx = -Math.sin(b.h), rz = Math.cos(b.h);
  for (const v of g.vehicles.slice()) if (v !== pv && v.kind === 'car' && Math.hypot(v.x - b.x, v.z - b.z) < 260) g.removeVehicle(v);
  const put = (sid, d, side, hh) => {
    const v = g.debug.spawnCar(sid, b.x + fx * d + rx * side, b.z + fz * d + rz * side, hh);
    v.asleep = false;
    window.__show.push(v);
  };
  if (range === 'close') {
    // Four a picture, two rows, turned three quarters to the camera.
    TYPES.slice(half * 4, half * 4 + 4).forEach((sid, k) => put(sid, 1 + (k >> 1) * 6.5, (k % 2 ? 3.6 : -3.6), b.h + (k % 2 ? 2.5 : -2.5) + (k >> 1 ? Math.PI : 0)));
  } else {
    const d0 = range === 'mid' ? 30 : range === 'chase' ? 12 : 80;
    TYPES.forEach((sid, k) => put(sid, d0 + (k >> 1) * (range === 'far' ? 13 : 6.5), (k % 2 ? 1 : -1) * (2.2 + (k >> 1) * 1.5), b.h + (k % 2 ? 2.3 : -0.8)));
  }
  g.snapCam();
  // Let the level switch, the fades and the lamps settle; freeze the staged cars.
  for (let i = 0; i < 150; i++) {
    for (const v of window.__show) { v.vx = v.vz = 0; v.speed = 0; }
    g.step(1 / 60);
    if (i % 3 === 0) g.draw(1, 1 / 20);
  }
  // The level switch has run with the chase camera; now a longer lens from
  // the same place (close: turned to the staged cars, the player's car hidden).
  const cam = g.camera, fov0 = cam.fov;
  // chase: the game's own view, the player's car (the starter) in front.
  if (range !== 'chase') cam.fov = range === 'far' ? 14 : range === 'mid' ? 24 : 40;
  if (range === 'close') {
    let mx = 0, mz = 0;
    for (const v of window.__show) { mx += v.x / window.__show.length; mz += v.z / window.__show.length; }
    pv.mesh.visible = false;
    cam.position.y = 2.1;
    cam.lookAt(mx, 0.6, mz);
  }
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  if (g.renderFrame) g.renderFrame(1 / 60);
  else g.renderer.render(g.scene, cam);
  pv.mesh.visible = true;
  cam.fov = fov0;
  cam.updateProjectionMatrix();
  const out = window.__show.map((v) => ({ id: v.spec.id, level: v.mesh.userData.level, d: Math.round(Math.hypot(v.x - g.camera.position.x, v.z - g.camera.position.z)) }));
  return out;
}, [range, half, hour, TYPES]);

async function pictures(h, tag, quality, tierName, hours) {
  const { ctx, page } = await open(h, quality, [915, 412]);
  await page.addStyleTag({ content: '.rw-hud, .rw-touch, .rw-prompt, .rw-toast { visibility: hidden !important; }' });
  for (const hour of hours) {
    const when = hour > 6 && hour < 19 ? 'day' : 'night';
    // --chase adds the game's own chase view (player's starter car in front).
    const ranges = [['close', 0], ['close', 1], ['mid', 0], ['far', 0], ...(h.flags.chase ? [['chase', 0]] : [])];
    for (const [range, half] of ranges) {
      if (typeof h.flags.range === 'string' && h.flags.range !== range) continue;
      await stage(page, range, half, hour);
      const name = `${tag}-${tierName}-${when}-${range}${range === 'close' ? half + 1 : ''}`;
      const p = new URL(`../../docs/preview/seen-cars-${name}.png`, import.meta.url).pathname;
      await page.screenshot({ path: p });
      h.pics.push(p);
    }
  }
  await ctx.close();
}

export async function run(h) {
  const tag = typeof h.flags.tag === 'string' ? h.flags.tag : 'after';
  const numbers = {};
  const logs = {};
  const meters = h.quick ? 200 : 500;
  let pass = true;
  const tiers = typeof h.flags.tier === 'string' ? TIER_Q.filter((t) => t[0] === h.flags.tier) : h.quick ? TIER_Q.slice(1, 2) : TIER_Q;
  if (!h.flags['shots-only']) {
    for (const [name, q] of tiers) {
      const { ctx, page } = await open(h, q);
      const b0 = await budget(page);
      await installProbe(page);
      const r = await probeDrive(page, meters, 32);
      const b = await budget(page);
      logs[name] = { partial: r.partialLog, pops: r.popLog, swaps: r.swapLog, levelFrames: r.levelFrames };
      const n = (k, v) => { numbers[name + '_' + k] = v; };
      n('meters', r.meters); n('frames', r.frames); n('carFrames', r.carFrames);
      n('partialFrames', r.partial); n('pops', r.pops); n('staticPops', r.staticPops); n('hardSwaps', r.swaps); n('fadeFrames', r.fadeFrames);
      n('nearestPopM', r.nearestPop); n('medianPopM', r.medianPop);
      n('calls', Math.max(b0.calls, b.calls)); n('triangles', Math.max(b0.triangles, b.triangles)); n('programs', Math.max(b0.programs, b.programs));
      n('drawMs', r.drawMs); n('worstDrawMs', r.worstDrawMs);
      const T = TIERS[name];
      if (r.partial > MAX_PARTIAL || r.pops > MAX_POPS || r.swaps > MAX_SWAPS) pass = false;
      // Programs are held to the tier's budget (60 at most). Triangles are
      // reported, not judged here: this drive's peak on Low was over the
      // tier's 120,000 before any car change (128,220 on 0.16.0), which is
      // the street's, and scripts/seen/a2.mjs judges the tiers.
      if (Math.max(b0.programs, b.programs) > Math.min(60, T.programs)) pass = false;
      n('triangleBudget', T.triangles);
      if (r.meters < meters * 0.6) pass = false;
      await ctx.close();
    }
    // The event lists (first 40 to 60 of each kind), for reading by hand.
    writeFileSync(new URL(`../../docs/seen/cars-events-${tag}.json`, import.meta.url).pathname, JSON.stringify(logs, null, 1) + '\n');
  }
  if (!h.flags['no-shots'] && !h.quick) {
    const only = typeof h.flags.pics === 'string' ? h.flags.pics : '';
    if (!only || only === 'normal') await pictures(h, tag, 1, 'normal', only ? [13] : [13, 22]);
    if (!only || only === 'low') await pictures(h, tag, 0.75, 'low', [13]);
  }
  if (h.flags.baseline) pass = true;
  return { numbers, pass };
}
