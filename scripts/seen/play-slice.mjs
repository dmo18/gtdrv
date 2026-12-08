// Seen: the story slice (docs/DESIGN_PLAY.md 4, package 4). A new game on
// South Beach played by a scripted driver: the cold open (the reel's best
// shot, then A1 Check-In as the camera blends back; the Next line and the
// gold pin show A1), A1 driven through (floor it, skim, the ramp truck, the
// star, park in the bay, the map, the front door), the pistol in hand;
// A2 Room Service (the van, three cake drops) and A3 Valet Roulette (the
// sports car, lose two stars, park at the lift), and the sports car in the
// Room 6 bay. Times are game time (fixed 1/60 s steps), so the run is the
// same every time (the detail is fixed and every draw finishes its street
// tiles, so a loaded machine plays the same game). `--quick` runs the same;
// `--debug` prints the driver's legs, `--upto=door|a2` stops early.
export const item = 'play-slice';

const MAX_A1_S = 150, MAX_A2_S = 240, MAX_A3_S = 240;
const MAX_CALLS = 230, MAX_TRIANGLES = 330000, MAX_PROGRAMS = 60;

// The scripted driver, put in the page once. go(o) drives the player's car
// until the story's stage changes (or the run ends, or o.maxS of game time):
// along o.pts if given, else along the objective's route, else straight at
// the goal; at about o.mph, slowing for turns, for the car ahead and near the
// goal, and brakes to a stop in the goal's ring when o.stop. Backs out when stuck.
export function installBot() {
  const g = window.__rw;
  const N = { idx: 0, wt: [] };
  const WAIT = 150; // steps behind a stopped car (a red light) before going round it (on the left)
  function aimRoute(v, look, out) {
    const r = g.objective && g.objective.route;
    if (!r || !r.ok || r.n < 2) return false;
    // The nearest point on the polyline (segment bi..bi+1, at `along` m of the route).
    let bi = 0, bd = 1e18, along = 0;
    for (let i = 0; i < r.n - 1; i++) {
      const sx = r.x[i + 1] - r.x[i], sz = r.z[i + 1] - r.z[i], l2 = sx * sx + sz * sz || 1;
      let t = ((v.x - r.x[i]) * sx + (v.z - r.z[i]) * sz) / l2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = r.x[i] + sx * t, qz = r.z[i] + sz * t, d = (qx - v.x) * (qx - v.x) + (qz - v.z) * (qz - v.z);
      if (d < bd) { bd = d; bi = i; along = r.cum[i] + (r.cum[i + 1] - r.cum[i]) * t; }
    }
    if (bd > 30 * 30) return false;
    // The point `look` m further along the route.
    const want = along + look;
    let j = bi;
    while (j < r.n - 2 && r.cum[j + 1] < want) j++;
    const seg = r.cum[j + 1] - r.cum[j] || 1, f = Math.max(0, Math.min(1, (want - r.cum[j]) / seg));
    out.x = r.x[j] + (r.x[j + 1] - r.x[j]) * f; out.z = r.z[j] + (r.z[j + 1] - r.z[j]) * f;
    j = Math.min(r.n - 1, j + 1);
    // A turn in the next 30 m: slow for it (out.turn, the bend in radians).
    let k = j;
    while (k < r.n - 1 && r.cum[k] - r.cum[j] < 30) k++;
    let bend = 0;
    for (let a = bi + 1; a < k; a++) {
      const h0 = Math.atan2(r.z[a] - r.z[a - 1], r.x[a] - r.x[a - 1]), h1 = Math.atan2(r.z[a + 1] - r.z[a], r.x[a + 1] - r.x[a]);
      let d = h1 - h0;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      bend += Math.abs(d);
    }
    out.turn = bend;
    return true;
  }
  function aimPts(pts, v, look, out) {
    while (N.idx < pts.length - 1 && Math.hypot(pts[N.idx].x - v.x, pts[N.idx].z - v.z) < look) N.idx++;
    out.x = pts[N.idx].x; out.z = pts[N.idx].z;
    return true;
  }
  function blocked(v, ahead, noPolice) {
    const fx = Math.cos(v.heading), fz = Math.sin(v.heading);
    const list = g.vehicles || (g.traffic && g.traffic.cars) || [];
    for (const o of list) {
      if (!o || o === v || o.removed || (o.parked && !o.driver) || (noPolice && o.police)) continue; // curb cars stand clear of the lane
      const dx = o.x - v.x, dz = o.z - v.z, al = dx * fx + dz * fz;
      if (al > 2 && al < ahead && Math.abs(-dx * fz + dz * fx) < 2.4) return true;
    }
    return false;
  }
  // The walker's stick is relative to the camera: aim the stick at a world heading.
  function stick(src, x, z) {
    const w = g.player.walker;
    const a = Math.atan2(z - w.z, x - w.x) - (g.camHeading || 0);
    src.moveX = Math.sin(a); src.moveY = Math.cos(a); src.throttle = 1;
  }
  // Lateral meters to move the aim by so the car clears the curb cars ahead
  // (a route's lane point can sit close to cars parked half in the lane).
  function clearParked(v) {
    const fx = Math.cos(v.heading), fz = Math.sin(v.heading), hw = ((v.spec && v.spec.width) || 2) / 2;
    let shift = 0;
    for (const o of g.vehicles) {
      if (!o || o === v || o.removed || !(o.parked && !o.driver)) continue;
      const dx = o.x - v.x, dz = o.z - v.z, al = dx * fx + dz * fz;
      if (al < -2 || al > 16) continue;
      const lat = -dx * fz + dz * fx, need = hw + ((o.spec && o.spec.width) || 2) / 2 + 0.35;
      if (Math.abs(lat) >= need) continue;
      const sh = (need - Math.abs(lat)) * (lat > 0 ? -1 : 1);
      if (Math.abs(sh) > Math.abs(shift)) shift = sh;
    }
    return Math.max(-1.8, Math.min(1.8, shift));
  }
  g.__bot = {
    stick,
    go(o) {
      const v0 = g.player.vehicle;
      if (!v0) return { why: 'no car' };
      const s = g.story;
      const stage0 = s.run ? s.run.stage : -1, id0 = s.active;
      const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
      const aim = { x: 0, z: 0, turn: 0 };
      N.idx = 0; N.backs = 0; N.sides = 0; N.uts = 0;
      if (o.pts) {
        let bd = 1e18;
        for (let i = 0; i < o.pts.length; i++) { const dd = Math.hypot(o.pts[i].x - v0.x, o.pts[i].z - v0.z); if (dd < bd) { bd = dd; N.idx = i; } }
      }
      let n = 0, back = 0, held = 0, side = 0, sgn = 1, why = 'time', px = v0.x, pz = v0.z, ut = 0, utT = 0, utS = 1, ux = v0.x, uz = v0.z, hx0 = 0, hz0 = 0;
      const trace = [];
      const max = (o.maxS || 120) * 60;
      while (n < max) {
        const v = g.player.vehicle;
        if (!v) { why = 'out'; break; }
        if (o.untilStage !== false && (s.active !== id0 || (s.run ? s.run.stage : -1) !== stage0)) { why = 'stage'; break; }
        const st = s.stage;
        const goal = o.goal || (st && Number.isFinite(st.x) ? st : null);
        const sp = Math.hypot(v.vx || 0, v.vz || 0) || Math.abs(v.speed || 0);
        const look = o.pts ? Math.max(9, sp * 1.1) : Math.max(6, sp * 0.7);
        const gd = goal ? Math.hypot(goal.x - v.x, goal.z - v.z) : 1e9;
        if (o.reach && gd < o.reach) { why = 'reached'; break; }
        if (goal && gd < 14) { aim.x = goal.x; aim.z = goal.z; } else if (o.pts) aimPts(o.pts, v, look, aim);
        else if (!aimRoute(v, look, aim)) { if (!goal) { why = 'no goal'; break; } aim.x = goal.x; aim.z = goal.z; }
        const cp = goal && gd < 12 ? 0 : clearParked(v);
        if (cp !== 0) { aim.x += -Math.sin(v.heading) * cp; aim.z += Math.cos(v.heading) * cp; }
        if (side > 0) { side--; const hx = Math.cos(v.heading), hz = Math.sin(v.heading); aim.x += hz * 2 * sgn; aim.z -= hx * 2 * sgn; }
        let d = Math.atan2(aim.z - v.z, aim.x - v.x) - v.heading;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        let target = (o.mph || 30) * 0.44704;
        if (aim.turn > 0.6) target = Math.min(target, 6.5);
        aim.turn = 0;
        if (Math.abs(d) > 0.35) target = Math.min(target, 7);
        if (goal && o.stop) target = Math.min(target, Math.max(2.5, (gd - 1) * 0.45));
        const stopNow = goal && o.stop && gd < (o.stopR || 2);
        // The way on is behind: a three-point turn (forward on full lock
        // until it stops gaining, back on the other lock, again).
        if (ut === 0 && back === 0 && Math.abs(d) > 1.5 && sp < 6 && !stopNow) { ut = 1; utT = 0; utS = Math.sign(d) || 1; N.uts = (N.uts || 0) + 1; }
        if (ut > 0) {
          utT++;
          if (Math.abs(d) < 0.7 || utT > 600) ut = 0;
          else {
            const fwd = ut === 1;
            src.steer = fwd ? utS : -utS; src.throttle = fwd && sp < 3.5 ? 1 : 0; src.brake = fwd ? (sp > 4 ? 1 : 0) : 1;
            if (utT % 20 === 0) {
              const moved = Math.hypot(v.x - ux, v.z - uz);
              if ((utT > 40 && moved < 0.15) || (utT % 120 === 0)) { ut = fwd ? 2 : 1; }
              ux = v.x; uz = v.z;
            }
            px = v.x; pz = v.z;
          }
        }
        if (ut > 0) {
          // turning
        } else if (back > 0) {
          back--;
          if (back === 0) { side = 120; sgn = -sgn; }
          src.steer = -Math.sign(d || 1); src.throttle = 0; src.brake = 1;
          if (sp < 0.5 && (v.speed || 0) >= -0.1) { src.brake = 1; }
        } else if (stopNow || (o.yield !== false && side === 0 && !(goal && gd < 12) && blocked(v, Math.max(7, sp * 1.4), o.police === false) && ++held < (o.wait || WAIT))) {
          src.steer = Math.max(-1, Math.min(1, d * 2)); src.throttle = 0; src.brake = 1;
          if (stopNow && sp < 0.3) { why = 'stopped'; if (o.untilStage === false) break; }
        } else {
          src.steer = Math.max(-1, Math.min(1, d * 2));
          src.throttle = sp < target ? 1 : 0;
          src.brake = sp > target * 1.2 ? 1 : 0;
        }
        if (held >= (o.wait || WAIT)) { held = 0; side = 150; N.sides = (N.sides || 0) + 1; }
        // Waiting counts until the car has really moved on (a queue creeps).
        if (held === 1) { hx0 = v.x; hz0 = v.z; }
        if (held > 0 && src.throttle && Math.hypot(v.x - hx0, v.z - hz0) > 5) held = 0;
        // No progress for 2 s while wanting to move: back out.
        if (n % 120 === 0) {
          if (back === 0 && ut === 0 && !stopNow && (held === 0 || src.throttle) && Math.hypot(v.x - px, v.z - pz) < 1.5 && n > 0) { back = 110; N.backs = (N.backs || 0) + 1; }
          px = v.x; pz = v.z;
        }
        if (o.trace && n % 60 === 0) trace.push([Math.round(v.x), Math.round(v.z), +sp.toFixed(1), g.police ? g.police.stars : 0, held, side, Math.round(gd), Math.round(aim.x), Math.round(aim.z), back]);
        g.__tick(1, n % 30 === 0 ? 1 : 0, true);
        n++;
      }
      src.steer = src.throttle = 0; src.brake = 1;
      g.__tick(1, 0);
      src.brake = 0;
      const v = g.player.vehicle;
      const dbg = v ? { sp: +(v.speed || 0).toFixed(2), wrecked: !!v.wrecked, paused: !!g.paused, mode: g.player.mode, air: !!(v.air && v.air.on), y: +(v.y || 0).toFixed(2), stuckBacks: N.backs || 0, uts: N.uts || 0, sides: N.sides || 0, heat: g.police && g.police.stars, near: g.vehicles.filter((o) => o !== v && !o.removed && Math.hypot(o.x - v.x, o.z - v.z) < 14).map((o) => [o.kind, o.spec && o.spec.id, +o.x.toFixed(1), +o.z.toFixed(1), +o.heading.toFixed(2), +(o.speed || 0).toFixed(1), !!o.driver, !!o.parked, o.police ? 'P' : '']), vh: +v.heading.toFixed(2), vx: +v.x.toFixed(1), vz: +v.z.toFixed(1) } : null;
      return { dbg, trace, why, steps: n, x: v ? Math.round(v.x) : 0, z: v ? Math.round(v.z) : 0, stage: s.run ? s.run.stage : -1, active: s.active };
    },
    /** Stop the car and step out. */
    out() {
      const v = g.player.vehicle;
      if (v && g.player.mode !== 'foot') {
        const src = g.input.addSource({ steer: 0, throttle: 0, brake: 1, handbrake: false });
        let n = 0;
        while (Math.abs(v.speed || 0) > 0.2 && n < 600) { g.__tick(1, n % 30 === 0 ? 1 : 0); n++; }
        src.brake = 0;
      }
      for (let k = 0; k < 4 && g.player.mode !== 'foot'; k++) { g.input.press('enter'); g.__tick(20, 10); g.input.release('enter'); g.__tick(40, 10); }
      return g.player.mode === 'foot';
    },
    /** Walk on foot until the stage changes (or maxS). */
    walk(to, maxS = 60) {
      const s = g.story, w0 = s.run ? s.run.stage : -1, id0 = s.active;
      this.out();
      const w = g.player.walker;
      if (!w || g.player.mode !== 'foot') return { why: 'not on foot' };
      const src = g.input.addSource({ steer: 0, throttle: 0, moveX: 0, moveY: 0 });
      // Stuck against a car or a wall: walk round it (a few meters off to one side, then the other).
      let n = 0, lx = w.x, lz = w.z, det = 0, side = 1;
      const via = { x: 0, z: 0 };
      while (n < maxS * 60 && s.active === id0 && (s.run ? s.run.stage : -1) === w0 && Math.hypot(to.x - w.x, to.z - w.z) > 0.6) {
        if (det > 0 && Math.hypot(via.x - w.x, via.z - w.z) < 0.5) det = 0;
        if (det > 0) { det--; stick(src, via.x, via.z); } else stick(src, to.x, to.z);
        if (n % 40 === 39) {
          if (det === 0 && Math.hypot(w.x - lx, w.z - lz) < 0.4) {
            // Round the nearest car's end (on the walker's side of it), else a step to one side.
            let o = null, od = 5;
            for (const c of g.vehicles) { const dd = Math.hypot(c.x - w.x, c.z - w.z); if (!c.removed && dd < od) { od = dd; o = c; } }
            if (o) {
              const fx = Math.cos(o.heading), fz = Math.sin(o.heading), rx = w.x - o.x, rz = w.z - o.z;
              const al = rx * fx + rz * fz >= 0 ? 1 : -1, lat = -rx * fz + rz * fx >= 0 ? 1 : -1;
              const half = ((o.spec && o.spec.length) || 4.6) / 2 + 1.3;
              via.x = o.x + fx * al * half - fz * lat * 1.8; via.z = o.z + fz * al * half + fx * lat * 1.8;
            } else {
              const a = Math.atan2(to.z - w.z, to.x - w.x) + side * 1.6;
              via.x = w.x + Math.cos(a) * 4; via.z = w.z + Math.sin(a) * 4;
            }
            det = 150; side = -side; N.det = (N.det || 0) + 1;
          }
          lx = w.x; lz = w.z;
        }
        g.__tick(1, n % 30 === 0 ? 1 : 0);
        n++;
      }
      src.moveX = src.moveY = src.throttle = 0;
      g.__tick(1, 0);
      return { steps: n, d: Math.hypot(to.x - w.x, to.z - w.z), detours: N.det || 0, wx: w.x, wz: w.z, sp: w.speed, vx: w.vx, my: g.input.moveY, mx: g.input.moveX, paused: g.paused, map: g.map.fullMap.isOpen(), life: w.life, mode: g.player.mode, near: g.vehicles.filter((o) => Math.hypot(o.x - w.x, o.z - w.z) < 9).map((o) => [o.kind, +o.x.toFixed(1), +o.z.toFixed(1), +o.heading.toFixed(2), !!o.parked, o.spec && o.spec.id]), inside: g.interiors && g.interiors.active, cut: g.cutscene && g.cutscene.active };
    },
    /** Get into the car `v` (walk to its door side, press enter). */
    board(v, maxS = 30) {
      const w = g.player.walker;
      if (!w || !v) return false;
      const src = g.input.addSource({ steer: 0, throttle: 0, moveX: 0, moveY: 0 });
      let n = 0;
      while (n < maxS * 60 && g.player.vehicle !== v) {
        // In another car by mistake (ENTER takes the nearest): out again.
        if (g.player.vehicle) { g.input.release('enter'); this.out(); continue; }
        const dd = Math.hypot(v.x - w.x, v.z - w.z);
        // ENTER takes the nearest car: with a curb car nearer than `v`, walk
        // to the side of `v` away from it first.
        let o = null, od = dd;
        for (const c of g.vehicles) { if (c === v || c.removed) continue; const d = Math.hypot(c.x - w.x, c.z - w.z); if (d < od) { od = d; o = c; } }
        if (o) {
          const ax = v.x - o.x, az = v.z - o.z, al = Math.hypot(ax, az) || 1;
          stick(src, v.x + (ax / al) * 2.2, v.z + (az / al) * 2.2);
        } else if (dd > 2.4) stick(src, v.x, v.z); else { src.moveX = src.moveY = 0; src.throttle = 0; }
        if (dd < 4 && !o) { if (n % 30 === 0) g.input.press('enter'); else if (n % 30 === 5) g.input.release('enter'); } else if (n % 30 === 5) g.input.release('enter');
        g.__tick(1, n % 30 === 0 ? 1 : 0);
        n++;
      }
      src.moveX = src.moveY = src.throttle = 0;
      g.input.release('enter');
      g.__tick(60, 8);
      return g.player.vehicle === v;
    },
    wait(stageFrom, maxS) {
      const s = g.story, id0 = s.active;
      let n = 0;
      while (n < maxS * 60 && s.active === id0 && (s.run ? s.run.stage : -1) === stageFrom) { g.__tick(1, n % 30 === 0 ? 1 : 0); n++; }
      return n;
    },
  };
}

export async function run(h) {
  const page = h.page;
  const nums = {};
  const log = [];
  // Fixed detail (as scripts/soak.mjs): the adaptive resolution sheds detail
  // on a slow machine, and the curb cars' cap follows the tier drawn, so
  // traffic would differ from run to run on a loaded machine.
  nums.shedAtStart = await page.evaluate(() => {
    const g = window.__rw;
    if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
    // The street tiles stream in time slices while drawing, and the curb
    // cars of a lot wait for its tile: every draw finishes the tiles it
    // asked for, so what stands where does not hang on the machine's speed.
    const st = g.cityMesh && g.cityMesh.userData.stream;
    if (st && !g.__drawFlush) {
      const draw = g.draw;
      g.__drawFlush = true;
      g.draw = (a, dt) => { draw(a, dt); st.flush(g.camera); };
    }
    return g.graphics && g.graphics.res ? g.graphics.res.shed : 0;
  });
  await page.evaluate(installBot);
  await h.steps(30, 10);

  // A new game, as Play after the title: no ?autostart, the cold open.
  const open = await page.evaluate(() => {
    const g = window.__rw, s = g.story;
    if (g.streetEvents && g.streetEvents.active) g.streetEvents.cancel('Seen');
    g.autostart = false;
    g.__toasts = [];
    const t0 = g.hud.toast.bind(g.hud);
    g.hud.toast = (text, ...rest) => { g.__toasts.push(String(text)); return t0(text, ...rest); };
    g.__slice = { done: {} };
    g.events.on('storyDone', (e) => { if (e && e.id) g.__slice.done[e.id] = { t: g.time, medal: e.medal || '' }; });
    g.events.on('storyStart', (e) => { if (e && e.id) g.__slice['start' + e.id] = g.time; });
    // Where the arrow points as each stage starts (docs/PLAYTEST.md 5 and 6): the distance from it to what the line names.
    g.__slice.goal = {};
    g.events.on('storyStage', (e) => {
      const o = s.objective, st = s.stage, sl = g.storySlice;
      if (!e || !st || !sl) return;
      const to = e.id === 'A1' && st.key === 'star' ? sl.home.bay : e.id === 'A2' && st.key === 'van' ? sl.van : e.id === 'A3' && st.key === 'board' ? sl.sports : null;
      if (to) g.__slice.goal[e.id + st.key] = o ? Math.hypot(o.x - to.x, o.z - to.z) : -1;
    });
    const pin0 = s.pin ? s.pin.id : '';
    const ready = g.coldOpen && g.coldOpen.ready();
    g.coldOpen.prepare();
    let began = false;
    const reel = g.introReel.begin(null, null, { shots: 1, onBlend: () => { began = g.coldOpen.begin(); } });
    return { pin0, ready, reel, began, car: g.player.vehicle ? g.player.vehicle.kind || g.player.vehicle.spec && g.player.vehicle.spec.id : '' };
  });
  await h.steps(90, 6);
  await h.shot('cold-open');
  const startA1 = await page.evaluate(() => {
    const g = window.__rw, s = g.story;
    let n = 0;
    while (s.active !== 'A1' && n < 60 * 20) { g.__tick(1, n % 30 === 0 ? 1 : 0); n++; }
    return { active: s.active, t: g.time, waited: n, next: g.__toasts.find((t) => t.indexOf('Next:') === 0) || '' };
  });
  if (h.flags.debug) console.log(JSON.stringify({ open, startA1 }));
  nums.goldPinA1 = open.pin0 === 'A1' ? 1 : 0;
  nums.coldOpenReady = open.ready ? 1 : 0;
  nums.a1Started = startA1.active === 'A1' ? 1 : 0;
  nums.nextLineA1 = /Oda/.test(startA1.next) ? 1 : 0;
  nums.reelSeconds = Math.round(startA1.waited / 6) / 10;
  // Oda's hello comes before the first order (docs/PLAYTEST.md 4).
  const said = await page.evaluate(() => window.__rw.__toasts.slice());
  nums.helloFirst = said.indexOf('Oda here. Your room is ready.') >= 0 && said.indexOf('Oda here. Your room is ready.') < said.indexOf('Floor it. The season is open.') ? 1 : 0;
  // SKIP (always shown in the cold open) is clear of the middle of the
  // screen, where the road ahead is, and of every button and pill (docs/PLAYTEST.md 2).
  await h.steps(20, 5);
  const skip = await page.evaluate(() => {
    const e = document.querySelector('[data-role="story-skip"]');
    if (!e) return null;
    const r = e.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return null;
    const W = innerWidth, H = innerHeight;
    const midX = r.left < W * 0.65 && r.right > W * 0.35, midY = r.top < H * 0.8 && r.bottom > H * 0.2;
    let over = 0;
    for (const o of document.querySelectorAll('.rw-touch .rw-btn, .rw-pill, .rw-minimap, .rw-prompt')) {
      const q = o.getBoundingClientRect(), cs = getComputedStyle(o);
      if (!(q.width > 0 && q.height > 0) || cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity < 0.05) continue;
      if (q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top) over++;
    }
    return { mid: midX && midY, over, w: r.width, h: r.height, inside: r.left >= 0 && r.right <= W && r.top >= 0 && r.bottom <= H };
  });
  nums.skipShown = skip ? 1 : 0;
  nums.skipClear = skip && !skip.mid && skip.over === 0 && skip.inside && skip.h >= 48 ? 1 : 0;
  if (h.flags.debug) console.log(JSON.stringify({ skip }));
  await h.shot('a1-floor');

  // A1: south on Ocean Drive (floor it, skim, the ramp truck), then the bay.
  const route = await h.routeAhead(560);
  const legs = await page.evaluate((route) => {
    const g = window.__rw, s = g.story, b = g.__bot, home = g.storySlice.home;
    const out = [];
    for (let k = 0; k < 3 && s.active === 'A1' && s.run.stage < 3; k++) out.push(b.go({ pts: route, mph: 36, maxS: 60, trace: true }));
    // The star: back to the hotel (the bay hides a guest), park in the bay.
    out.push(b.go({ goal: home.bay, mph: 25, stop: true, stopR: 1.6, maxS: 80, trace: true }));
    if (s.active === 'A1' && s.run.stage === 4) out.push(b.go({ goal: home.bay, mph: 25, stop: true, stopR: 1.2, maxS: 60, trace: true }));
    return out;
  }, route);
  log.push(legs); if (h.flags.debug) console.log(JSON.stringify(log[log.length - 1]));
  await h.shot('a1-bay');
  const mapLeg = await page.evaluate(() => {
    const g = window.__rw, s = g.story;
    const st = s.run ? s.run.stage : -1;
    // As the line says ("Tap the mini-map twice"): two real pointer taps on the minimap, top left.
    const c = g.hud.minimapCanvas, r = c.getBoundingClientRect();
    const tap = () => c.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch', clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
    tap();
    g.__tick(6, 1);
    const grown = c.getAttribute('aria-expanded') === 'true', openAfterOne = g.map.fullMap.isOpen();
    tap();
    let n = 0;
    while (n < 60 && !(g.map.fullMap.isOpen && g.map.fullMap.isOpen())) { g.__tick(1, 0); n++; }
    return { stage: st, open: g.map.fullMap.isOpen(), grown, openAfterOne };
  });
  nums.mapByTwoTaps = mapLeg.grown && !mapLeg.openAfterOne && mapLeg.open ? 1 : 0;
  await h.shot('a1-map');
  await page.evaluate(() => {
    const g = window.__rw;
    if (g.map.fullMap.isOpen()) { g.input.press('map'); g.__tick(2, 1); g.input.release('map'); g.__tick(2, 1); }
    if (g.map.fullMap.isOpen()) g.map.fullMap.close();
    if (g.paused) g.paused = false;
    g.__bot.wait(5, 12);
  });
  const door = await page.evaluate(() => {
    const g = window.__rw, s = g.story, home = g.storySlice.home;
    const st = s.run ? s.run.stage : -1;
    const w = g.__bot.walk(home.door, 40);
    let n = 0;
    while (s.active === 'A1' && n < 60 * 3) { g.__tick(1, 0); n++; }
    const d = g.__slice.done.A1;
    const arms = g.player.walker && g.player.walker.arms;
    return { stage: st, w, done: !!d, t: d ? d.t - g.__slice.startA1 : -1, medal: d ? d.medal : '', weapon: arms ? arms.weapon : '', owned: (g.progress.wallet && g.progress.wallet.owned || []).indexOf('weapon-pistol') >= 0, pin: g.story.pin ? g.story.pin.id : '' };
  });
  log.push({ mapLeg, door }); if (h.flags.debug) console.log(JSON.stringify(log[log.length - 1]));
  if (h.flags.upto === 'door') return { numbers: nums, pass: false };
  nums.a1Done = door.done ? 1 : 0;
  nums.a1Seconds = Math.round(door.t * 10) / 10;
  nums.pistolInHand = door.weapon === 'pistol' ? 1 : 0;
  nums.goldPinA2 = door.pin === 'A2' ? 1 : 0;
  await h.shot('a1-done');

  // A2: walk to its start, the van, three drops.
  const a2 = await page.evaluate(() => {
    const g = window.__rw, s = g.story, b = g.__bot, sl = g.storySlice;
    const out = {};
    const p = s.placeOf('A2');
    out.place = p ? { x: Math.round(p.x), z: Math.round(p.z) } : null;
    if (!p) return out;
    // On foot to the start ring (it starts by itself after a moment in it).
    b.out();
    const w = g.player.walker;
    if (!w) return out;
    const src = g.input.addSource({ steer: 0, throttle: 0, moveX: 0, moveY: 0 });
    let n = 0;
    while (s.active !== 'A2' && n < 60 * 90) {
      if (Math.hypot(p.x - w.x, p.z - w.z) > 1.2) b.stick(src, p.x, p.z); else { src.moveX = src.moveY = 0; src.throttle = 0; }
      if (s.offered === 'A2' && n % 20 === 0) { const el = document.querySelector('[data-role="story-start"]'); if (el && el.offsetParent !== null) el.click(); }
      g.__tick(1, n % 30 === 0 ? 1 : 0); n++;
    }
    src.moveX = src.moveY = src.throttle = 0;
    out.walkS = Math.round(n / 6) / 10;
    out.started = s.active === 'A2';
    out.boarded = b.board(sl.van, 30);
    out.legs = [];
    for (let k = 0; k < 6 && s.active === 'A2'; k++) out.legs.push(b.go({ mph: 35, stop: true, stopR: 2.5, maxS: 80, trace: true }));
    let m = 0;
    while (s.active === 'A2' && m < 60 * 3) { g.__tick(1, 0); m++; }
    const d = g.__slice.done.A2;
    out.done = !!d; out.t = d ? d.t - g.__slice.startA2 : -1; out.medal = d ? d.medal : ''; out.hits = sl.hits;
    out.pin = s.pin ? s.pin.id : '';
    return out;
  });
  log.push({ a2 }); if (h.flags.debug) console.log(JSON.stringify(log[log.length - 1]));
  if (h.flags.upto === 'a2') return { numbers: nums, pass: false };
  nums.a2Done = a2.done ? 1 : 0;
  nums.a2Seconds = Math.round(a2.t * 10) / 10;
  await h.shot('a2-done');

  // A3: drive the van to the club, the sports car, lose two stars, the lift.
  const a3 = await page.evaluate(() => {
    const g = window.__rw, s = g.story, b = g.__bot, sl = g.storySlice;
    const out = {};
    const p = s.placeOf('A3');
    out.place = p ? { x: Math.round(p.x), z: Math.round(p.z) } : null;
    if (!p) return out;
    if (g.map.setWaypoint) g.map.setWaypoint({ x: p.x, z: p.z });
    g.__tick(30, 8);
    out.toClub = g.player.vehicle ? b.go({ goal: p, mph: 35, stop: true, stopR: 3, untilStage: false, maxS: 120, trace: true }) : null;
    let n = 0;
    while (s.active !== 'A3' && n < 60 * 20) {
      if (s.offered === 'A3' && n % 20 === 0) { const el = document.querySelector('[data-role="story-start"]'); if (el && el.offsetParent !== null) el.click(); }
      g.__tick(1, n % 30 === 0 ? 1 : 0); n++;
    }
    out.started = s.active === 'A3';
    b.out();
    out.sports0 = sl.sports ? [Math.round(sl.sports.x), Math.round(sl.sports.z), sl.sports.removed] : null;
    out.boarded = b.board(sl.sports, 30);
    if (!out.boarded) {
      const w = g.player.walker, c = sl.sports;
      out.why = { mode: g.player.mode, w: w ? [Math.round(w.x), Math.round(w.z)] : null, c: c ? [Math.round(c.x), Math.round(c.z), !!c.removed, !!c.asleep, !!c.driver] : null, veh: g.player.vehicle ? g.player.vehicle.spec.id : '' };
      return out;
    }
    // Lose two stars: south to the hotel by the route (about 900 m), not
    // waiting behind police cars, nor long behind a stopped car (stopped
    // in a queue with two police units near is a pull-over, core/heat.js
    // updateCatch, and the stage starts again); a leg that gets nowhere
    // tries again.
    out.legs = [];
    const x0 = g.player.vehicle.x, z0 = g.player.vehicle.z;
    const goals = [sl.home.bay, s.placeOf('A1'), sl.home.bay, s.placeOf('A1'), sl.home.bay];
    // Off the way the sports car faces first, as a player would: it stands
    // ahead of the van left in the lane at the club, and turning round
    // into the traffic queued at the van (a jam or not, as it happens) is
    // what made this time swing by a minute between runs. Round the block:
    // the crossing 120 to 350 m ahead that is nearest the hotel.
    const nodes0 = (g.city && g.city.nodes) || [];
    let flee = null;
    {
      const car = g.player.vehicle, fx = Math.cos(car.heading), fz = Math.sin(car.heading), gk = goals[0];
      let best = 1e18;
      for (const nd of nodes0) {
        const dx = nd.x - car.x, dz = nd.z - car.z, d = Math.hypot(dx, dz);
        if (d < 120 || d > 350 || (dx * fx + dz * fz) / d < 0.5) continue;
        const dg = Math.hypot(nd.x - gk.x, nd.z - gk.z);
        if (dg < best) { best = dg; flee = { x: nd.x, z: nd.z }; }
      }
      out.ahead = flee ? [Math.round(flee.x), Math.round(flee.z)] : null;
    }
    for (let k = 0; k < goals.length * 3 && s.active === 'A3' && s.run.stage === 1; k++) {
      const gk = goals[Math.floor(k / 3)];
      const here = g.player.vehicle;
      if (flee && here && Math.hypot(flee.x - here.x, flee.z - here.z) < 25) flee = null; // round: on to the goal
      const goal = flee || { x: gk.x, z: gk.z };
      // Boxed in (the last leg got nowhere: police cars, or the jam behind
      // the van left in the lane at the club): go round, as a player would,
      // by a crossing 150 to 400 m off on the far side from the nearest
      // police car (else from the way the car was trying to go), the one of
      // those nearest the leg's goal. (Fleeing to the crossing straight away
      // from the police, 300 to 600 m off, ran the car the wrong way from
      // the lift, and the time hung on where the jam happened to form.)
      const last = out.legs[out.legs.length - 1], car = g.player.vehicle;
      if (!flee && last && last.why === 'time' && car && Math.hypot(car.x - x0, car.z - z0) < 120) {
        let cop = null, cd = 1e9;
        for (const c of g.police.cars) { if (!c || c.removed) continue; const d = Math.hypot(c.x - car.x, c.z - car.z); if (d < cd) { cd = d; cop = c; } }
        const nodes = (g.city && g.city.nodes) || [];
        const ax = cop && cd < 60 ? (car.x - cop.x) / (cd || 1) : -Math.cos(car.heading);
        const az = cop && cd < 60 ? (car.z - cop.z) / (cd || 1) : -Math.sin(car.heading);
        let best = 1e18;
        for (const nd of nodes) {
          const dx = nd.x - car.x, dz = nd.z - car.z, d = Math.hypot(dx, dz);
          if (d < 150 || d > 400 || (dx * ax + dz * az) / d < 0.3) continue;
          const dg = Math.hypot(nd.x - gk.x, nd.z - gk.z);
          if (dg < best) { best = dg; goal.x = nd.x; goal.z = nd.z; }
        }
        if (best < 1e18) flee = goal;
        out.fled = (out.fled || 0) + 1;
      }
      if (g.map.setWaypoint) g.map.setWaypoint(goal);
      g.__tick(20, 10);
      out.legs.push(b.go({ goal, mph: 50, police: false, wait: 40, maxS: 15, reach: flee ? 20 : 0, trace: true }));
      if (flee && out.legs[out.legs.length - 1].why === 'reached') flee = null; // round: on to the goal
    }
    if (g.map.clearWaypoint) g.map.clearWaypoint();
    for (let k = 0; k < 3 && s.active === 'A3'; k++) out.legs.push(b.go({ mph: 40, stop: true, stopR: 3, maxS: 90, trace: true }));
    let m = 0;
    while (s.active === 'A3' && m < 60 * 3) { g.__tick(1, 0); m++; }
    const d = g.__slice.done.A3;
    out.done = !!d; out.t = d ? d.t - g.__slice.startA3 : -1; out.medal = d ? d.medal : '';
    return out;
  });
  log.push({ a3 }); if (h.flags.debug) console.log(JSON.stringify(log[log.length - 1]));
  nums.a3Done = a3.done ? 1 : 0;
  nums.a3Seconds = Math.round(a3.t * 10) / 10;
  await h.shot('a3-done');

  // The sports car in the Room 6 bay (put there while the player is away).
  const bay = await page.evaluate(() => {
    const g = window.__rw, sl = g.storySlice, home = sl.home;
    g.__tick(60, 10);
    const c = sl.bayCar;
    return { kind: c ? (c.spec && c.spec.id) || c.kind || '' : '', d: c ? Math.hypot(c.x - home.bay.x, c.z - home.bay.z) : -1, owned: !!(g.progress.garage) };
  });
  nums.sportsInBay = bay.kind === 'sports' && bay.d >= 0 && bay.d < 0.5 ? 1 : 0;
  const goal = await page.evaluate(() => window.__rw.__slice.goal);
  const onIt = (k) => (typeof goal[k] === 'number' && goal[k] >= 0 && goal[k] < 1 ? 1 : 0);
  nums.starArrowOnBay = onIt('A1star');
  nums.vanArrowOnVan = onIt('A2van');
  nums.sportsArrowOnCar = onIt('A3board');
  nums.a1Medal = { bronze: 1, silver: 2, gold: 3 }[door.medal] || 0;
  await page.evaluate(() => {
    const g = window.__rw, home = g.storySlice.home;
    g.__bot.out();
    const w = g.player.walker;
    if (w) { w.x = w.px = home.door.x + 8; w.z = w.pz = home.door.z + 6; w.heading = w.pheading = Math.atan2(home.bay.z - w.z, home.bay.x - w.x); }
    g.player.x = w ? w.x : g.player.x; g.player.z = w ? w.z : g.player.z;
    g.snapCam();
    const st = g.cityMesh && g.cityMesh.userData.stream;
    if (st) st.flush(g.camera);
  });
  await h.steps(40, 8);
  await h.shot('bay');
  const b = await h.budget();
  nums.calls = b.calls; nums.triangles = b.triangles; nums.programs = b.programs;
  nums.pageErrors = h.errors.length;

  const pass = nums.goldPinA1 === 1 && nums.coldOpenReady === 1 && nums.a1Started === 1 && nums.nextLineA1 === 1
    && nums.a1Done === 1 && door.t > 0 && door.t < MAX_A1_S && nums.pistolInHand === 1 && nums.goldPinA2 === 1
    && nums.a2Done === 1 && a2.t > 0 && a2.t < MAX_A2_S
    && nums.a3Done === 1 && a3.t > 0 && a3.t < MAX_A3_S && nums.sportsInBay === 1
    && nums.helloFirst === 1 && nums.skipShown === 1 && nums.skipClear === 1 && nums.mapByTwoTaps === 1
    && nums.starArrowOnBay === 1 && nums.vanArrowOnVan === 1 && nums.sportsArrowOnCar === 1
    && b.calls <= MAX_CALLS && b.triangles <= MAX_TRIANGLES && b.programs <= MAX_PROGRAMS && h.errors.length === 0;
  if (!pass) console.log('play-slice:', JSON.stringify({ open, startA1, log, bay, goal, skip, errors: h.errors.slice(0, 5) }));
  return { numbers: nums, pass };
}
