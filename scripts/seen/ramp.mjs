// Seen proof for the owner's 0.19.0 report from South Beach: "The ramp is
// glitching. Car stuck inside it too." The ramp is the Ocean Drive jump
// event's Kicker (map x 4856.7, z 389.6). What stood wrong there: an SUV and
// a sports car parked in the curb spaces inside the ramp, hit by a car
// going over it; a car meeting the ramp's side was put on top in one step.
//
// 1. Normal tier, day: nothing parked on the ramp (live or drawn). The
//    player's car is driven over the ramp along the street both ways at
//    3 to 60 mph with the gas held, and into both sides at the top; per run
//    the time it sat still at the ramp, the collision events the flight
//    recorder reports, the largest step of the camera's distance to the
//    drawn car between two frames, and the largest step up or down on the
//    ground. Driven traffic is taken away before each run (its queue at the
//    ramp is its own matter); the parked cars stay.
// 2. High tier (saved before the start, as on the owner's phone), 23:30, in
//    a car at the ramp with the lights on, after a jump over it: the shader
//    programs, at most 60; then two wrecks in view (they compile none) and
//    every camera view (the cockpit), still at most 60.
//
// usage: npm run seen -- ramp [--quick] [--no-build]
import { SAVE_KEY } from '../../src/core/save.js';

export const item = 'ramp';

const RAMP_ID = 'stunt_miami_jump_2';
const MAX_STUCK_S = 0.5; // s under 0.5 m/s at the ramp in a run along the street
const MAX_EVENTS = 1; // flight recorder collision events in a run
const MAX_CAM_M = 0.3; // m (1 ft) the camera's distance to the car may change between two frames
const MAX_STEP_Y = 0.2; // m up or down between two steps on the ground
const MAX_SIDE_Y = 0.46; // m a car that met the side may be lifted (a side under 0.45 m is a step it takes)
const MAX_PROGRAMS = 60; // docs/PERF.md
const BACK = 22, PAST = 24; // m before and beyond the ramp's middle a run along the street covers (the ramp is 16 m long)

function probe([runs, holdS, id]) {
  const g = window.__rw;
  const sp = g.stunts.spots.find((s) => s.id === id);
  const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
  const realRender = g.renderer.render;
  g.renderer.render = () => {}; // everything of a frame but the GPU work
  const res = [];
  let crashes = 0;
  let hit = '';
  const off = g.events.on('vehicleCrash', (a, b) => {
    if (a !== g.player.vehicle && b !== g.player.vehicle) return;
    crashes++;
    const o = a === g.player.vehicle ? b : a;
    if (hit.length < 80) hit += (o.parked ? 'parked ' : o.ai || o.driver ? 'driven ' : '') + o.spec.id + ' ';
  });
  for (const r of runs) {
    const v = g.player.vehicle;
    const hd = sp.heading + (r.rev ? Math.PI : 0) + (r.turn || 0);
    const c = Math.cos(hd), s = Math.sin(hd), lat = r.lat || 0;
    if (g.traffic && g.traffic.clearNear) g.traffic.clearNear(sp.x, sp.z, 160);
    v.x = v.px = sp.x - c * r.back - sp.az * lat; v.z = v.pz = sp.z - s * r.back + sp.ax * lat;
    v.heading = v.pheading = hd; v.yawRate = 0; v.y = v.py = 0;
    v.vx = c * r.mph * 0.44704; v.vz = s * r.mph * 0.44704; v.speed = r.mph * 0.44704;
    v.health = v.spec.health; v.wrecked = false;
    if (v.air) v.air.on = false;
    v.stuntRamp = false; v.rampH = 0; v.airPitch = 0; v.airRoll = 0;
    g.player.x = v.x; g.player.z = v.z;
    g.snapCam();
    g.flight.rec.reset();
    crashes = 0; hit = '';
    let run = 0, stuck = 0, maxY = 0, stepY = 0, air = 0, cam = 0, gap0 = -1, wasGround = false, frames = 0;
    const N = Math.round(holdS * 60);
    for (let i = 0; i < N; i++) {
      // Along the street: until it is PAST m beyond the ramp's middle and on the ground again.
      if (!r.turn && (v.x - sp.x) * c + (v.z - sp.z) * s > r.past && !(v.air && v.air.on)) break;
      frames++;
      src.throttle = 1;
      const py = v.y || 0;
      g.__tick(1, 1);
      g.flight.frame(1 / 60);
      const y = v.y || 0, flying = !!(v.air && v.air.on);
      if (y > maxY) maxY = y;
      if (!flying && wasGround && Math.abs(y - py) > stepY) stepY = Math.abs(y - py);
      wasGround = !flying;
      if (flying) air++;
      const u = (v.x - sp.x) * sp.ax + (v.z - sp.z) * sp.az;
      if (Math.abs(u) < sp.half + 3 && Math.hypot(v.vx, v.vz) < 0.5) { run++; if (run > stuck) stuck = run; } else run = 0;
      const m = v.mesh ? v.mesh.position : v;
      const gap = Math.hypot(m.x - g.camera.position.x, m.z - g.camera.position.z);
      if (gap0 >= 0 && i > 2 && Math.abs(gap - gap0) > cam) cam = Math.abs(gap - gap0);
      gap0 = gap;
    }
    src.throttle = 0;
    const sum = g.flight.summary(frames / 60 + 1);
    const past = (v.x - sp.x) * c + (v.z - sp.z) * s;
    res.push({
      name: r.name, side: !!r.turn, stuckS: +(stuck / 60).toFixed(2), events: sum.events.filter((e) => e.tags & 1).length, crashes, hit: hit.trim(), s: +(frames / 60).toFixed(1),
      camM: +cam.toFixed(2), stepY: +stepY.toFixed(2), maxY: +maxY.toFixed(2), airS: +(air / 60).toFixed(2), past: +past.toFixed(1), endMph: +(Math.hypot(v.vx, v.vz) * 2.23694).toFixed(1),
    });
  }
  if (off) off();
  src.throttle = 0;
  g.renderer.render = realRender;
  return res;
}

const onRamp = (id) => {
  const g = window.__rw, s = g.stunts.spots.find((q) => q.id === id);
  const inside = (x, z, m) => { const dx = x - s.x, dz = z - s.z; return Math.abs(dx * s.ax + dz * s.az) < s.half + m && Math.abs(-dx * s.az + dz * s.ax) < s.width / 2 + m; };
  let live = 0, drawn = 0, parkedNear = 0;
  for (const v of g.vehicles) {
    if (!v.parked) continue;
    if (Math.hypot(v.x - s.x, v.z - s.z) < 60) parkedNear++;
    if (inside(v.x, v.z, v.spec.width / 2)) live++;
  }
  const cc = g.collision.layerNamed('curbcars');
  if (cc && cc.shapes) for (let i = 0; i < cc.count; i++) { const c = cc.shapes[i]; if (!c.off && inside(c.x, c.z, 0.5)) drawn++; }
  return { live, drawn, parkedNear, x: s.x, z: s.z, heading: s.heading, ax: s.ax, az: s.az };
};

async function highNight(h, sp) {
  const ctx = await h.page.context().browser().newContext({ viewport: { width: h.size[0], height: h.size[1] }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  await ctx.addInitScript(([key]) => { localStorage.setItem(key, JSON.stringify({ version: 4, settings: { quality: 1.25, qualityChosen: true } })); }, [SAVE_KEY]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(300000);
  page.on('pageerror', (e) => h.errors.push(String(e)));
  await page.goto(h.page.url());
  await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 200000 });
  const r = await page.evaluate(([x, z, hd, ax, az]) => {
    const g = window.__rw, v = g.player.vehicle;
    g.loop.stop();
    for (const k of ['car', 'foot', 'boat', 'plane', 'heli', 'first']) g.progress.medals['hint_' + k] = 'bronze';
    g.daynight.setHour(23.5);
    const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
    const start = g.renderer.info.programs.length;
    // 45 m before the ramp in the lane, at 30 mph: over it, then the brakes (the stop lights).
    v.x = v.px = x - ax * 45 + az * 1.3; v.z = v.pz = z - az * 45 - ax * 1.3; v.heading = v.pheading = hd;
    v.vx = ax * 13.4; v.vz = az * 13.4; v.speed = 13.4;
    g.player.x = v.x; g.player.z = v.z;
    g.snapCam();
    const st = g.cityMesh && g.cityMesh.userData.stream;
    if (st) st.flush(g.camera);
    let air = 0;
    for (let i = 0; i < 420; i++) {
      src.throttle = i < 200 ? 1 : 0; src.brake = i > 260 ? 1 : 0;
      g.step(1 / 60);
      if (v.air && v.air.on) air++;
      if (i % 6 === 0) g.draw(1, 1 / 60);
    }
    src.throttle = src.brake = 0;
    g.draw(1, 1 / 60);
    const gr = g.graphics || {};
    const out = { start, programs: g.renderer.info.programs.length, quality: g.quality, hour: g.clock, air, mode: g.player.mode, calls: gr.calls || g.renderer.info.render.calls };
    // A wreck in view (a sedan and a city bus, blown up 14 m ahead): its sooty
    // wheels were two programs of their own, compiled then (58 to 60).
    const run = (n) => { for (let i = 0; i < n; i++) { g.step(1 / 60); if (i % 6 === 0) g.draw(1, 1 / 60); } g.draw(1, 1 / 60); };
    // Every program compiled from here on: what it is, how its key differs
    // from the nearest older one, and the objects drawn with it.
    const ids = new Set(), keys = [];
    for (const q of g.renderer.info.programs) { ids.add(q.id); keys.push(String(q.cacheKey).split(',')); }
    out.compiled = [];
    const note = (when) => {
      for (const q of g.renderer.info.programs) {
        if (ids.has(q.id)) continue;
        ids.add(q.id);
        const parts = String(q.cacheKey).split(',');
        let best = null, bd = 1e9;
        for (const o of keys) { if (o.length !== parts.length) continue; let d = 0; for (let i = 0; i < o.length; i++) if (o[i] !== parts[i]) d++; if (d < bd) { bd = d; best = o; } }
        const diff = [];
        if (best) for (let i = 0; i < parts.length && diff.length < 8; i++) if (best[i] !== parts[i]) diff.push(i + ':' + String(best[i]).slice(0, 24) + '>' + String(parts[i]).slice(0, 24));
        const users = [];
        g.scene.traverse((o) => {
          const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
          for (const m of ms) {
            const pp = g.renderer.properties.get(m);
            if (!pp || users.length >= 4 || !(pp.currentProgram === q || (pp.programs && [...pp.programs.values()].includes(q)))) continue;
            const up = [];
            for (let p = o; p && up.length < 4; p = p.parent) up.push(p.name || p.type);
            users.push(up.join('<') + '/' + m.type + (m.map ? '/map' : '') + (o.isInstancedMesh ? '/inst' : ''));
          }
        });
        keys.push(parts);
        out.compiled.push({ when, type: parts[0].slice(0, 24), diff, users });
      }
    };
    const ch = Math.cos(v.heading), sh = Math.sin(v.heading);
    let wrecks = 0;
    for (const [id, d, side] of [['sedan', 14, -2], ['citybus', 24, 2]]) {
      const w = g.debug.spawnCar(id, v.x + ch * d - sh * side, v.z + sh * d + ch * side, v.heading);
      run(30);
      w.health = 1;
      for (let k = 0; k < 4 && !w.wrecked; k++) { g.combat.explode(w.x, 0.6, w.z, 6); run(40); }
      if (!w.wrecked) { w.health = 0; w.wrecked = true; w.meshDirty = true; } // a blast that left it burning: burnt out now
      run(60);
      if (w.wrecked && w.mesh && w.mesh.userData.wrecked) wrecks++;
      run(120);
      note('wreck ' + id);
    }
    out.wrecks = wrecks;
    out.programsWreck = g.renderer.info.programs.length;
    // Every view of the car in turn (the cockpit has its own cabin).
    for (let k = 0; k < 6; k++) { g.chase.cycleView(); run(30); note('view ' + k); }
    out.programsViews = g.renderer.info.programs.length;
    return out;
  }, [sp.x, sp.z, sp.heading, sp.ax, sp.az]);
  const p = new URL(`../../docs/preview/seen-${h.item}-high-night.png`, import.meta.url).pathname;
  await page.screenshot({ path: p });
  h.pics.push(p);
  await ctx.close();
  return r;
}

export async function run(h) {
  const numbers = {};
  const notes = [];
  const need = (ok, text) => { if (!ok) notes.push(text); };

  // ---- 1. the ramp, parked cars, the runs ----
  let sp = await h.page.evaluate(onRamp, RAMP_ID);
  if (h.flags.only !== 'high') {
  await h.at(sp.x - sp.ax * 30 + sp.az * 1.3, sp.z - sp.az * 30 - sp.ax * 1.3, sp.heading);
  await h.steps(360, 20); // the curb cars fill in
  sp = await h.page.evaluate(onRamp, RAMP_ID);
  numbers.parkedOnRamp = sp.live; numbers.drawnOnRamp = sp.drawn; numbers.parkedNear = sp.parkedNear;
  need(sp.live === 0 && sp.drawn === 0, `parked on the ramp: ${sp.live} live, ${sp.drawn} drawn`);
  need(sp.parkedNear >= 3, `only ${sp.parkedNear} parked cars within 60 m`);
  await h.at(sp.x - sp.ax * 17 + sp.az * 1.3, sp.z - sp.az * 17 - sp.ax * 1.3, sp.heading);
  await h.shot('ramp');

  const runs = [];
  const speeds = h.quick ? [3, 15, 40] : [3, 8, 15, 25, 40, 60];
  // In the driving lane (1.3 m west of the ramp's middle) and half a meter nearer the parked row.
  // From BACK m before the middle (the street bends farther south) to PAST m beyond it.
  for (const rev of [false, true]) for (const mph of speeds) for (const lat of h.quick ? [-1.3] : [-1.3, -0.8]) runs.push({ name: `${rev ? 'north' : 'south'}-${mph}${lat > -1 ? '-in' : ''}`, rev, mph, lat, back: BACK, past: PAST });
  for (const mph of h.quick ? [10] : [3, 10, 25]) for (const turn of [Math.PI / 2, -Math.PI / 2]) runs.push({ name: `side-${turn > 0 ? 'west' : 'east'}-${mph}`, turn, mph, back: 7.5 });
  const res = await h.page.evaluate(probe, [runs, 8, RAMP_ID]);
  let stuck = 0, events = 0, cam = 0, stepY = 0, sideY = 0, over = 0;
  for (const r of res) {
    console.log(JSON.stringify(r));
    cam = Math.max(cam, r.camM); stepY = Math.max(stepY, r.stepY); events = Math.max(events, r.events);
    if (r.side) {
      sideY = Math.max(sideY, r.maxY);
      need(r.maxY <= MAX_SIDE_Y, `${r.name}: lifted ${r.maxY} m at the side`);
    } else {
      stuck = Math.max(stuck, r.stuckS);
      if (r.past >= PAST && r.maxY >= 1.49) over++;
      need(r.past >= PAST, `${r.name}: ${r.past} m past the ramp's middle`);
      need(r.maxY >= 1.49, `${r.name}: top height ${r.maxY} m`);
      need(r.stuckS <= MAX_STUCK_S, `${r.name}: stuck ${r.stuckS} s`);
      need(r.events <= MAX_EVENTS, `${r.name}: ${r.events} collision events`);
    }
    need(r.camM <= MAX_CAM_M, `${r.name}: camera step ${r.camM} m`);
    need(r.stepY <= MAX_STEP_Y, `${r.name}: step of ${r.stepY} m up or down`);
  }
  Object.assign(numbers, { runs: res.length, runsOver: over, maxStuckS: stuck, maxEvents: events, maxCamM: cam, maxStepY: stepY, maxSideY: sideY });
  }

  // ---- 2. High, night, in a car at the ramp: shader programs ----
  const hn = await highNight(h, sp);
  console.log('high night:', JSON.stringify(hn));
  numbers.highPrograms = hn.programs; numbers.highProgramsStart = hn.start; numbers.highAirSteps = hn.air; numbers.highCalls = hn.calls;
  need(hn.quality > 1 && hn.mode === 'car', `not High in a car (${hn.quality}, ${hn.mode})`);
  numbers.highWrecks = hn.wrecks; numbers.highProgramsWreck = hn.programsWreck; numbers.highProgramsViews = hn.programsViews;
  need(hn.programs <= MAX_PROGRAMS, `High at night: ${hn.programs} programs over ${MAX_PROGRAMS}`);
  need(hn.wrecks === 2, `only ${hn.wrecks} of 2 cars wrecked`);
  need(hn.programsWreck === hn.programs, `the wrecks compiled ${hn.programsWreck - hn.programs} programs`);
  need(hn.programsViews <= MAX_PROGRAMS, `High at night with a wreck and every view: ${hn.programsViews} programs over ${MAX_PROGRAMS}`);

  for (const n of notes) console.log('FAIL', n);
  return { numbers, pass: notes.length === 0 && h.errors.length === 0 };
}
