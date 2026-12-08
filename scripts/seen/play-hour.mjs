// Seen: the first hour (docs/DESIGN_PLAY.md 4, package 14). One new game
// played from the cold open to A5 High Tide by the shortest path the
// chain rules allow (16 missions):
//   A1 A2 A3 (the cold open and the slice, scripts/seen/play-slice.mjs run)
//   B1 B2 B3 B4 (Pip: the races, the three marked cars to the lift)
//   E1 E2 E3 (Brine: crates, the smuggler, the ferry defended from wave 1)
//   F1 F2 F3 F4 (Toad: rings and roofs, the tower, the beam, the paint)
//   A4 (the cash van rammed, taken and driven to the pier with three stars)
//   A5 (the limo up Collins, the copter over her boat, the drop into
//       Brine's boat and the yacht rammed three times)
// then the nightly fireworks at 9 (the daynight hour hook). Every mission
// is started by game.story.start (or its ring) and every objective is
// played with the input; between missions the player may be put at the next
// start (the drive there is not the proof), as the other play-* scripts do.
// Each mission's counted time, misses and medal go into the numbers (the
// table in docs/seen/play-hour.json). Passes when the whole run is under 80
// minutes of game time, no mission ever offered SKIP, the page raised no
// error and the shader programs are within the street's 58 (the helicopter
// shadow program, render/hullkit.js 'rwskindepth', is not counted: it is
// being fixed separately; its count is reported). Game time only (fixed
// 1/60 s steps), fixed detail, every draw finishing its street tiles, the
// street director off: the run is the same every time. `--quick` runs the
// same; `--debug` prints each mission's legs.
import { installBot, run as runSlice } from './play-slice.mjs';
import { installDriver } from './play-e.mjs';
import { installBot as installPilot } from './play-f.mjs';

export const item = 'play-hour';

export const PATH = ['A1', 'A2', 'A3', 'B1', 'B2', 'B3', 'B4', 'E1', 'E2', 'E3', 'F1', 'F2', 'F3', 'F4', 'A4', 'A5'];
const MAX_GAME_MIN = 80;
const MAX_CALLS = 230, MAX_TRIANGLES = 330000, MAX_PROGRAMS = 58; // the street's 58 (docs/STATUS.md, budget 60)
const MEDAL = { bronze: 1, silver: 2, gold: 3 };

// The page side: the mission log and the helpers the legs share.
function installHour() {
  const g = window.__rw, s = g.story;
  const H = (g.__hr = { rows: {}, t0: g.time, skip: {}, order: [] });
  const row = (id) => H.rows[id] || (H.rows[id] = { start: -1, end: -1, time: -1, medal: '', misses: 0, retries: 0, first: false });
  g.events.on('storyStart', (e) => { if (e && e.id) { const r = row(e.id); r.start = g.time; H.order.push(e.id); } });
  g.events.on('storyMiss', (e) => { if (e && e.id) { const r = row(e.id); r.misses++; (r.why || (r.why = [])).push(e.index + ':' + e.reason); } });
  g.events.on('storyRetry', (e) => { if (e && e.id) row(e.id).retries++; });
  g.events.on('storyDone', (e) => { if (e && e.id) { const r = row(e.id); r.end = g.time; r.time = e.time; r.medal = e.medal || ''; r.first = !!e.first; progs(r); } });
  // Which shader programs each mission brought in (read once at its end).
  const seenProg = new Set();
  const progs = (r) => {
    const list = (g.renderer && g.renderer.info && g.renderer.info.programs) || [];
    r.programs = list.length; r.newPrograms = [];
    for (const p of list) { const k = p.name + '|' + String(p.cacheKey); if (!seenProg.has(k)) { seenProg.add(k); r.newPrograms.push(k); } }
  };
  // SKIP offered at any step of a run (3 misses at one checkpoint).
  const step0 = g.step;
  g.step = (dt) => {
    step0(dt);
    const r = s.run;
    if (r && r.canSkip && s.active) H.skip[s.active] = 1;
  };
  H.close = () => { if (s.closeResult) s.closeResult(); g.__tick(5, 5); };
  // Out of whatever is driven or flown, on foot at (x, z).
  H.foot = (x, z, heading = 0) => {
    const p = g.player, v = p.vehicle;
    if (v) { v.driver = null; p.vehicle = null; v.vx = v.vy = v.vz = 0; v.speed = 0; g.setPlayerMode('foot'); }
    const w = p.walker;
    w.x = w.px = x; w.z = w.pz = z; w.y = 0; w.heading = w.pheading = heading;
    p.x = x; p.z = z;
    g.snapCam();
    const st = g.cityMesh && g.cityMesh.userData.stream;
    if (st) st.flush(g.camera);
    g.__tick(10, 5);
  };
  // A sedan at (x, z), the player in it.
  H.car = (x, z, heading) => {
    const c = g.debug.spawnCar('sedan', x, z, heading);
    g.__put(c, x, z, heading);
    g.__tick(10, 5);
    return c;
  };
  // Into a start ring by car, stop: the briefing, then the mission starts by itself (scripts/seen/play-b.mjs).
  H.startAt = (id) => {
    const p = s.placeOf(id);
    if (!g.player.vehicle) H.car(p.x, p.z, p.heading);
    const v = g.player.vehicle;
    const back = 6;
    v.x = v.px = p.x - Math.cos(p.heading) * back; v.z = v.pz = p.z - Math.sin(p.heading) * back;
    v.heading = v.pheading = p.heading; v.vx = v.vz = 0; v.speed = 0; v.wrecked = false;
    if (v.spec && v.spec.health > 0) v.health = v.spec.health;
    g.player.x = v.x; g.player.z = v.z;
    if (g.traffic && g.traffic.clearNear) g.traffic.clearNear(p.x, p.z, 30);
    g.snapCam();
    let n = 0;
    while (s.active !== id && n < 60 * 12) { g.__tick(1, n % 30 === 0 ? 1 : 0); n++; }
    const ring = s.active === id;
    const why = { offered: s.offered, stars: g.police ? g.police.stars : 0, gate: !!(g.streetEvents && g.streetEvents.active) };
    if (!ring) s.start(id); // the ring held the offer back (stars after the last mission): started as the other legs are
    return { ok: s.active === id, ring, waited: +(n / 60).toFixed(2), why };
  };
  // The running race along its course from the next gate on, in chunks (scripts/seen/play-b.mjs __race).
  H.race = (id, mph, maxS, lineK) => {
    const P = g.storyPinks, b = g.__bot, c = P.courses[id];
    const line = lineK >= 0 ? c.lines[lineK] : c.player;
    const legs = [];
    let t = 0;
    while (s.active === id && t < maxS) {
      const gs = P.gate < c.gates.length ? c.gates[Math.max(0, P.gate - 1)].s : c.endS;
      const pts = [];
      for (let i = 0; i < line.pts.length; i++) if (line.ps[i] >= gs - 25) pts.push(line.pts[i]);
      const v = g.player.vehicle;
      if (v && g.traffic && g.traffic.clearNear) g.traffic.clearNear(v.x + Math.cos(v.heading) * 40, v.z + Math.sin(v.heading) * 40, 70);
      const r = b.go({ pts, mph, maxS: 5, police: false, trace: false });
      t += r.steps / 60;
      legs.push([r.why, Math.round(r.x), Math.round(r.z), P.gate, s.run ? s.run.stage : -1]);
    }
    return legs;
  };
  // Drive by the bot in chunks of 5 s with the traffic ahead cleared, until the stage changes.
  H.drive = (o, maxS) => {
    const id = s.active, st0 = s.run ? s.run.stage : -1;
    const legs = [];
    let t = 0;
    while (s.active === id && (s.run ? s.run.stage : -1) === st0 && t < maxS) {
      const v = g.player.vehicle;
      if (!v) break;
      if (g.traffic && g.traffic.clearNear) g.traffic.clearNear(v.x + Math.cos(v.heading) * 40, v.z + Math.sin(v.heading) * 40, 70);
      const pts = o.route ? H.routePts() : o.pts;
      const goal = typeof o.goalAt === 'function' ? o.goalAt() : o.goal;
      const r = g.__bot.go({ ...o, pts, goal, maxS: 5 });
      t += r.steps / 60;
      legs.push([r.why, Math.round(r.x), Math.round(r.z)]);
      if (r.why === 'no goal' || r.why === 'out' || r.why === 'no car' || (r.why === 'stopped' && o.untilStage === false)) break;
      if (o.until && o.until()) break;
    }
    return legs;
  };
  // The GPS route's points from the one nearest the car on (the bot drives points without slowing for every bend of the lane line).
  H.routePts = () => {
    const r = g.objective && g.objective.route;
    if (!r || !r.ok || r.n < 2) return undefined;
    const pts = [];
    for (let i = 0; i < r.n; i++) pts.push({ x: r.x[i], z: r.z[i] });
    return pts;
  };
  // Along the GPS route at about `mph` (a look-ahead point on it; slow only where that point is off to the side),
  // to `goal` (default the stage's) and stopped in it when o.stop. The traffic ahead is cleared. Returns why it ended.
  H.routeDrive = (o) => {
    const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
    const id = s.active, st0 = s.run ? s.run.stage : -1;
    let n = 0, why = 'time', back = 0, px = 0, pz = 0;
    const max = (o.maxS || 120) * 60;
    while (n < max) {
      const v = g.player.vehicle;
      if (!v) { why = 'out'; break; }
      if (s.active !== id || (s.run ? s.run.stage : -1) !== st0) { why = 'stage'; break; }
      if (o.until && o.until()) { why = 'until'; break; }
      const st = s.stage;
      const goal = typeof o.goalAt === 'function' ? o.goalAt() : o.goal || (st && Number.isFinite(st.x) ? st : null);
      const sp = Math.abs(v.speed || 0);
      const gd = goal ? Math.hypot(goal.x - v.x, goal.z - v.z) : 1e9;
      let ax = goal ? goal.x : v.x, az = goal ? goal.z : v.z, corner = false;
      const r = g.objective && g.objective.route;
      if (!o.noRoute && gd > 18 && r && r.ok && r.n >= 2) {
        let bi = 0, bd = 1e18, along = 0;
        for (let i = 0; i < r.n - 1; i++) {
          const sx = r.x[i + 1] - r.x[i], sz = r.z[i + 1] - r.z[i], l2 = sx * sx + sz * sz || 1;
          let t = ((v.x - r.x[i]) * sx + (v.z - r.z[i]) * sz) / l2;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const qx = r.x[i] + sx * t - v.x, qz = r.z[i] + sz * t - v.z, d = qx * qx + qz * qz;
          if (d < bd) { bd = d; bi = i; along = r.cum[i] + (r.cum[i + 1] - r.cum[i]) * t; }
        }
        const want = along + Math.max(10, sp * 1.2);
        let j = bi;
        while (j < r.n - 2 && r.cum[j + 1] < want) j++;
        const seg = r.cum[j + 1] - r.cum[j] || 1, f = Math.max(0, Math.min(1, (want - r.cum[j]) / seg));
        ax = r.x[j] + (r.x[j + 1] - r.x[j]) * f; az = r.z[j] + (r.z[j + 1] - r.z[j]) * f;
        // A corner coming: the route 25 m further on points well away from the car.
        let k = j;
        while (k < r.n - 2 && r.cum[k + 1] < want + 25) k++;
        let e = Math.atan2(r.z[k + 1] - v.z, r.x[k + 1] - v.x) - v.heading;
        while (e > Math.PI) e -= 2 * Math.PI;
        while (e < -Math.PI) e += 2 * Math.PI;
        corner = Math.abs(e) > 0.6;
      } else if (!goal) { why = 'no goal'; break; }
      let d = Math.atan2(az - v.z, ax - v.x) - v.heading;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      let target = (o.mph || 40) * 0.44704;
      if (Math.abs(d) > 0.5) target = Math.min(target, 8);
      if (corner) target = Math.min(target, 10);
      if (o.stop && goal) target = Math.min(target, Math.max(2, (gd - 1) * 0.5));
      if (o.stop && goal && gd < (o.stopR || 3)) {
        src.steer = 0; src.throttle = 0; src.brake = 1;
        if (sp < 0.3) { why = 'stopped'; if (o.untilStage === false) break; }
      } else if (back > 0) {
        back--; src.steer = -Math.sign(d || 1); src.throttle = 0; src.brake = 1;
      } else {
        src.steer = Math.max(-1, Math.min(1, d * 2.2));
        src.throttle = sp < target ? 1 : 0;
        src.brake = sp > target * 1.2 ? 1 : 0;
      }
      if (n % 20 === 0 && g.traffic && g.traffic.clearNear) g.traffic.clearNear(v.x + Math.cos(v.heading) * 35, v.z + Math.sin(v.heading) * 35, 45);
      if (n % 120 === 0) {
        if (n > 0 && back === 0 && Math.hypot(v.x - px, v.z - pz) < 1.5 && !(o.stop && goal && gd < (o.stopR || 3))) back = 90;
        px = v.x; pz = v.z;
      }
      g.__tick(1, n % 30 === 0 ? 1 : 0);
      n++;
    }
    src.steer = src.throttle = 0; src.brake = 1;
    g.__tick(1, 0);
    src.brake = 0;
    return why;
  };
  // Out of the car at once (no waiting for it to stop: the door opens below jogging speed).
  H.hop = () => {
    const v = g.player.vehicle;
    if (!v) return true;
    if (g.exitVehicle && g.exitVehicle()) { g.__tick(2, 1); return g.player.mode === 'foot'; }
    return g.__bot.out();
  };
  // On foot straight at a stopped, driven car; ENTER the moment the game offers it (player.near): true once in.
  H.jack = (car, maxS) => {
    const w = g.player.walker;
    if (!w || !car) return false;
    const src = g.input.addSource({ steer: 0, throttle: 0, moveX: 0, moveY: 0 });
    let n = 0, pressed = -99;
    const J = (H.lastJack = { near: 0, presses: 0, busy: 0, minD: 1e9, minSp: 1e9 });
    while (n < maxS * 60 && g.player.vehicle !== car) {
      J.minD = Math.min(J.minD, Math.round(Math.hypot(car.x - w.x, car.z - w.z) * 10) / 10);
      J.minSp = Math.min(J.minSp, Math.round(Math.abs(car.speed || 0) * 10) / 10);
      if (g.player.near === car) J.near++;
      if (g.player.vehicle) break; // in another car by mistake
      const jacking = g.carjack && g.carjack.busy;
      if (!jacking) {
        const a = Math.atan2(car.z - w.z, car.x - w.x) - (g.camHeading || 0);
        const dd = Math.hypot(car.x - w.x, car.z - w.z);
        src.moveX = dd > 1.5 ? Math.sin(a) : 0; src.moveY = dd > 1.5 ? Math.cos(a) : 0; src.throttle = dd > 1.5 ? 1 : 0;
        if (g.player.near === car && n - pressed > 12) { g.input.press('enter'); pressed = n; J.presses++; }
      } else { J.busy++; src.moveX = src.moveY = src.throttle = 0; }
      if (n - pressed === 4) g.input.release('enter');
      g.__tick(1, n % 30 === 0 ? 1 : 0);
      n++;
    }
    src.moveX = src.moveY = src.throttle = 0;
    g.input.release('enter');
    g.__tick(30, 5);
    return g.player.vehicle === car;
  };
  // The nearest police car (m).
  H.copNear = () => {
    const P = g.police, v = g.player;
    let d = 1e9;
    const cars = P && P.cars ? P.cars : [];
    for (const c of cars) if (c && !c.removed && !c.wrecked) d = Math.min(d, Math.hypot(c.x - v.x, c.z - v.z));
    return d;
  };
  // With the police close, drive away from them before stopping (a stop near two units is a bust,
  // core/heat.js updateCatch): up to maxS, until the nearest is `far` m off. Returns the distance left.
  H.shake = (far, maxS) => {
    if (!g.player.vehicle || H.copNear() >= far) return H.copNear();
    const away = { x: 0, z: 0 };
    H.routeDrive({
      mph: 40, maxS, noRoute: true,
      goalAt: () => {
        const P = g.police, p = g.player;
        let c = null, d = 1e9;
        for (const u of (P && P.cars) || []) { const e = Math.hypot(u.x - p.x, u.z - p.z); if (!u.removed && e < d) { d = e; c = u; } }
        const dx = c ? p.x - c.x : Math.cos(p.heading), dz = c ? p.z - c.z : Math.sin(p.heading), l = Math.hypot(dx, dz) || 1;
        away.x = p.x + (dx / l) * 250; away.z = p.z + (dz / l) * 250;
        return away;
      },
      until: () => H.copNear() >= far,
    });
    return H.copNear();
  };
  // Close behind a moving car (gap m), until it is slow beside the player: true then.
  // A negative gap is a point ahead of it: the player cuts in front and slows, and it stops behind.
  H.follow = (tgt, until, maxS, gap = 8) => {
    const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
    let n = 0, ok = false;
    while (n < maxS * 60 && !until()) {
      const v = g.player.vehicle, t = tgt();
      if (!v || !t || t.removed) break;
      const bx = t.x - Math.cos(t.heading) * gap, bz = t.z - Math.sin(t.heading) * gap;
      let d = Math.atan2(bz - v.z, bx - v.x) - v.heading;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      const dist = Math.hypot(t.x - v.x, t.z - v.z), back = Math.hypot(bx - v.x, bz - v.z), sp = v.speed || 0, ts = Math.abs(t.speed || 0);
      if (dist < 12 && ts < 2 && sp < 2.5) { ok = true; break; }
      const want = back > 25 ? ts + 10 : back > 6 ? ts + 3 : ts * 0.5;
      src.steer = Math.max(-1, Math.min(1, d * 2.2));
      src.throttle = sp < want ? 1 : 0;
      src.brake = sp > want + 1.5 || dist < gap - 2 ? 1 : 0;
      if (n % 20 === 0 && g.traffic && g.traffic.clearNear) g.traffic.clearNear(v.x + Math.cos(v.heading) * 30, v.z + Math.sin(v.heading) * 30, 50);
      g.__tick(1, n % 30 === 0 ? 1 : 0);
      n++;
    }
    src.steer = src.throttle = 0; src.brake = 1;
    g.__tick(2, 0);
    src.brake = 0;
    return ok;
  };
  // A car rammed from behind: the player's car aimed at the target's rear, a little faster than it.
  H.ram = (tgt, until, maxS, hits) => {
    const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
    let n = 0, away = 0, h0 = hits ? hits() : 0;
    while (n < maxS * 60 && !until()) {
      const v = g.player.vehicle, t = tgt();
      if (!v || !t) break;
      const ax = t.x + (t.vx || 0) * 0.25, az = t.z + (t.vz || 0) * 0.25;
      let d = Math.atan2(az - v.z, ax - v.x) - v.heading;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      const dist = Math.hypot(ax - v.x, az - v.z), sp = v.speed || 0, ts = Math.abs(t.speed || 0);
      // After a hit that counted (or a long shove), drop back 15 m and come again.
      const h = hits ? hits() : 0;
      if (h !== h0 || (dist < 6.5 && away === 0 && n % 90 === 89)) { h0 = h; away = 1; }
      if (away && dist > 16) away = 0;
      const want = away ? Math.max(0, ts - 5) : dist > 25 ? ts + 9 : ts + 5;
      src.steer = Math.max(-1, Math.min(1, d * 2.2));
      src.throttle = sp < want ? 1 : 0;
      src.brake = sp > want + (away ? 0.5 : 3) ? 1 : 0;
      if (n % 20 === 0 && g.traffic && g.traffic.clearNear) g.traffic.clearNear(t.x + Math.cos(t.heading) * 30, t.z + Math.sin(t.heading) * 30, 60);
      g.__tick(1, n % 30 === 0 ? 1 : 0);
      n++;
    }
    src.steer = src.throttle = 0; src.brake = 0;
    return n;
  };
}

// ---- the legs (each a page function) ----

function legB1() {
  const g = window.__rw, s = g.story, H = g.__hr, b = g.__bot, P = g.storyPinks;
  const out = { start: H.startAt('B1') };
  b.out();
  out.board = b.board(P.muscle, 30);
  let n = 0;
  while (s.run && s.run.stage < 1 && n < 120) { g.__tick(1, 0); n++; }
  out.legs = H.race('B1', 42, 400, -1);
  return out;
}

function legB2() {
  const g = window.__rw, s = g.story, H = g.__hr, b = g.__bot, P = g.storyPinks;
  const out = { start: H.startAt('B2'), legs: [] };
  const t0 = g.time;
  const T = () => Math.round(g.time - t0);
  let mine = null; // the car the player left behind to jack the valet's
  for (let k = 0; k < 200 && T() < 1200 && s.active === 'B2'; k++) {
    if (s.run.phase !== 'run') { g.__tick(30, 10); continue; }
    const st = s.run.stage, i = st >> 1, car = P.marked[i];
    if (!(st & 1)) {
      // Take car i.
      if (!car) break;
      if (car.removed) { g.__tick(30, 10); continue; } // being put back after a miss
      const take = () => s.active !== 'B2' || s.run.stage !== st;
      if (!g.player.vehicle) {
        // On foot behind a driven car that got away: back into the car left behind, and again.
        // (Too far from it, say after a retry: a car off the street beside the player, as anyone would take.)
        if (car.driver) {
          const near = mine && !mine.removed && !mine.wrecked && Math.hypot(mine.x - g.player.x, mine.z - g.player.z) < 40;
          if (near) out.legs.push(['back', i, H.jack(mine, 20), T()]);
          else { const h = g.player.heading || 0; mine = H.car(g.player.x + Math.cos(h) * 4, g.player.z + Math.sin(h) * 4, h); out.legs.push(['street', i, H.jack(mine, 15), T()]); }
        } else out.legs.push(['walk', i, b.board(car, 20), T()]);
        continue;
      }
      if (car.driver) {
        // The valet's car drives: close behind it until it stops (a light), then out and in.
        out.legs.push(['to', i, H.routeDrive({ goalAt: () => ({ x: car.x, z: car.z }), mph: 45, maxS: 120, until: () => Math.hypot(car.x - g.player.x, car.z - g.player.z) < 40 }), T()]);
        const cur = () => P.marked[i];
        let got = H.follow(cur, take, 25, 5);
        out.legs.push(['follow', i, got, T()]);
        if (!got && g.player.vehicle && !take()) { got = H.follow(cur, take, 40, -9); out.legs.push(['block', i, got, T()]); }
        if (!got || take()) continue;
        mine = g.player.vehicle;
        H.hop();
        const jc = cur(), ok = H.jack(jc, 10);
        out.legs.push(['jack', i, ok, T(), +(jc.speed || 0).toFixed(1), +Math.hypot(jc.x - g.player.x, jc.z - g.player.z).toFixed(1), g.player.mode, !!jc.driver, H.lastJack,
          ok ? null : { y: jc.y, kind: jc.kind, wrecked: !!jc.wrecked, removed: !!jc.removed, listed: g.vehicles.includes(jc), canEnter: !!(g.carjack && g.carjack.canEnter(jc)), radius: jc.radius, near: g.player.near ? (g.player.near.spec && g.player.near.spec.id) || '?' : '', life: g.player.walker && g.player.walker.life, crewOut: !!(jc.crewGroup && jc.crewGroup.car !== jc) }]);
      } else {
        out.legs.push(['to', i, H.routeDrive({ goal: { x: car.x, z: car.z }, mph: 45, stop: true, stopR: 30, untilStage: false, maxS: 120 }), T()]);
        if (H.copNear() < 40) out.legs.push(['shake', i, Math.round(H.shake(60, 40)), T()]);
        out.legs.push(['to', i, H.routeDrive({ goal: { x: car.x, z: car.z }, mph: 45, stop: true, stopR: 9, untilStage: false, maxS: 120 }), T()]);
        b.out();
        out.legs.push(['board', i, b.board(car, 30), T()]);
      }
    } else {
      const v = g.player.vehicle;
      out.legs.push(['drive', i, H.routeDrive({ mph: 40, stop: true, stopR: 2.5, maxS: 200 }), T(), Math.round(P.clock || 0), v && v.spec ? Math.round(100 * v.health / v.spec.health) : -1, (H.rows.B2.why || []).slice(-1)[0] || '']);
    }
  }
  out.why = H.rows.B2 ? H.rows.B2.why : null;
  return out;
}

function legB3() {
  const g = window.__rw, H = g.__hr;
  const out = { start: H.startAt('B3') };
  g.__tick(40, 4);
  out.legs = H.race('B3', 62, 200, -1);
  g.daynight.setHour(13);
  return out;
}

function legB4() {
  const g = window.__rw, H = g.__hr;
  const out = { start: H.startAt('B4') };
  out.legs = H.race('B4', 68, 700, 0);
  return out;
}

// Brine's three (scripts/seen/play-e.mjs, the run kept, the shots and budgets left out; E3 defended from wave 1).
function legE1() {
  const g = window.__rw, s = g.story, ch = g.storyChainE, H = g.__hr;
  const st = ch.layouts.start;
  if (!g.player.vehicle) H.car(st.x, st.z, 0);
  g.__put(g.player.vehicle, st.x, st.z, 0);
  g.__tick(20, 5);
  const out = { started: s.start('E1') };
  g.__tick(30, 5);
  const L = ch.layouts.e1, b = ch.boat;
  g.__put(b, b.x, b.z, b.heading);
  g.__tick(10, 5);
  const crate = (i) => ({ tx: () => ch.e1.x[i], tz: () => ch.e1.z[i] });
  for (let i = 0; i < 4; i++) g.__boatTo({ ...crate(i), maxS: 30, until: () => ch.e1.state[i] !== 0 || s.active !== 'E1' });
  const r = L.ramp, pv = () => g.player.vehicle;
  g.__boatTo({ tx: () => r.x, tz: () => r.z + 110, maxS: 20, until: () => Math.hypot(pv().x - r.x, pv().z - (r.z + 110)) < 12 });
  g.__boatTo({ tx: () => r.x, tz: () => pv().z - 30, maxS: 20, until: () => pv().z < L.bar.z0 - 8 && !(pv().air && pv().air.on) });
  g.__boatTo({ ...crate(4), maxS: 20, until: () => ch.e1.state[4] !== 0 || s.active !== 'E1' });
  g.__boatTo({ tx: () => L.round.x, tz: () => L.round.z, maxS: 20, until: () => Math.hypot(pv().x - L.round.x, pv().z - L.round.z) < 15 || s.active !== 'E1' });
  g.__boatTo({ tx: () => L.drop.x, tz: () => L.drop.z, maxS: 40, hold: 25, until: () => s.active !== 'E1' });
  let k = 0;
  while (s.active === 'E1' && k < 300) { g.__tick(1, 0); k++; }
  out.landed = ch.e1.landed;
  return out;
}

function legE2() {
  const g = window.__rw, s = g.story, ch = g.storyChainE, H = g.__hr, L = ch.layouts.e2;
  const st = ch.layouts.start;
  const v0 = g.player.vehicle;
  if (v0 && v0.kind === 'boat') g.exitVehicle();
  g.__tick(5, 5);
  H.car(st.x, st.z, 0);
  const out = { started: s.start('E2') };
  g.__tick(10, 5);
  g.__put(ch.boat, L.start.x, L.start.z, L.start.heading);
  g.__tick(30, 5);
  const T = () => ch.e2.target;
  g.__boatTo({
    tx: () => T().x - Math.cos(T().heading) * 60, tz: () => T().z - Math.sin(T().heading) * 60, maxS: 150, hold: 15,
    until: () => s.active !== 'E2' || (s.stage && s.stage.key === 'third1' && ch.e2.block && Math.hypot(ch.e2.block.x - g.player.vehicle.x, ch.e2.block.z - g.player.vehicle.z) < 120),
  });
  g.__boatTo({ tx: () => T().x + T().vx * 0.5, tz: () => T().z + T().vz * 0.5, maxS: 120, until: () => s.active !== 'E2' || ch.e2.stopped });
  let k = 0;
  while (s.active === 'E2' && k < 60 * 15) { g.__tick(1, k % 20 === 0 ? 1 : 0); k++; }
  out.rams = ch.e2.rams; out.beached = ch.e2.beached;
  return out;
}

function legE3() {
  const g = window.__rw, s = g.story, ch = g.storyChainE, H = g.__hr, L = ch.layouts.e3;
  const st = ch.layouts.start;
  const v0 = g.player.vehicle;
  if (v0 && v0.kind === 'boat') g.exitVehicle();
  g.__tick(5, 5);
  H.car(st.x, st.z, 0);
  const out = { started: s.start('E3') };
  g.__tick(10, 5);
  g.__put(ch.boat, L.start.x - 30, L.start.z + 15, 0);
  g.__tick(30, 5);
  const F = () => ch.e3.ferry;
  const lead = (b) => { const v = g.player.vehicle; return Math.min(1, Math.hypot(b.x - v.x, b.z - v.z) / Math.max(12, v.speed)); };
  const pick = () => {
    const f = F();
    if (!f) return null;
    let best = null, bd = Infinity;
    for (const b of ch.e3.boats) {
      if (!b || b.removed || b.wrecked) continue;
      const d = Math.hypot(b.x - f.x, b.z - f.z);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  };
  const P = { x: 0, z: 0 };
  g.__boatTo({
    tx: () => { const b = pick(); if (b) P.x = b.x + b.vx * lead(b); else if (F()) P.x = F().x + 25; return P.x; },
    tz: () => { const b = pick(); if (b) P.z = b.z + b.vz * lead(b); else if (F()) P.z = F().z; return P.z; },
    maxS: 420, ram: true, until: () => s.active !== 'E3',
  });
  out.health = Math.round(ch.e3.health); out.bargeDown = ch.e3.bargeDown;
  return out;
}

// Toad's four (scripts/seen/play-f.mjs, the flying kept, the shots left out).
function legF1() {
  const g = window.__rw, s = g.story, f = g.storyChainF, b = g.__fbot, P = f.places;
  const out = { order: [] };
  out.started = s.start('F1');
  g.__tick(5, 5);
  out.boarded = b.swap(f.craft);
  const R = P.f1.rings;
  let n = 0;
  while (s.active === 'F1' && f.stage !== 'roof1' && n < 60 * 150) {
    const v = g.player.vehicle;
    let bi = -1, bd = 1e18;
    for (let i = 0; i < R.length; i++) if (!f.rings.passed[i]) { const d = Math.hypot(R[i].x - v.x, R[i].z - v.z); if (d < bd) { bd = d; bi = i; } }
    if (bi < 0) { b.idle(); b.tick(n++); continue; }
    const r = R[bi];
    b.fly(v, r.x, r.y, r.z, 0, 0, 26);
    b.tick(n++);
  }
  for (let k = 0; k < 3 && s.active === 'F1'; k++) {
    const roof = P.f1.roofs[k], key = 'roof' + (k + 1);
    let m = 0;
    while (s.active === 'F1' && f.stage === key && m < 60 * 60) {
      const v = g.player.vehicle;
      b.fly(v, roof.x, b.cruise(v, roof.x, roof.z, roof.h + 5, 30, Math.max(roof.h + 12, 30)), roof.z, 0, 0, 20);
      b.tick(n++); m++;
    }
  }
  b.idle();
  out.rings = f.rings.count;
  return out;
}

function legF2() {
  const g = window.__rw, s = g.story, f = g.storyChainF, b = g.__fbot, P = f.places, T = P.tower;
  const out = { shots: 0 };
  out.started = s.start('F2');
  g.__tick(5, 5);
  out.boarded = b.swap(f.craft);
  let n = 0;
  while (s.active === 'F2' && f.stage === 'land' && n < 60 * 150) {
    const v = g.player.vehicle;
    const d = Math.hypot(T.land.x - v.x, T.land.z - v.z);
    const ty = d > 50 ? Math.max(T.h + 30, 95) : d > 4 ? T.h + 8 : T.h - 3;
    b.fly(v, T.land.x, ty, T.land.z, 0, 0, d > 50 ? 40 : 10);
    b.tick(n++);
  }
  b.idle();
  const w = g.player.walker;
  let m = 0;
  while (s.active === 'F2' && f.stage === 'fight' && m < 60 * 60) {
    const a = f.anchors;
    let tgt = null;
    if (a) for (const c of a.members) if (c.active && c.group === a && c.life !== 'out' && !(c.life === 'down' && c.hp <= 0)) { tgt = c; break; }
    if (tgt) {
      const dx = tgt.x - w.x, dz = tgt.z - w.z, d = Math.hypot(dx, dz);
      if (d > 6) {
        const cr = f.craft;
        let gx = tgt.x, gz = tgt.z;
        if (cr) {
          const t = Math.max(0, Math.min(1, ((cr.x - w.x) * dx + (cr.z - w.z) * dz) / (d * d)));
          const px = w.x + dx * t - cr.x, pz = w.z + dz * t - cr.z, pd = Math.hypot(px, pz);
          if (pd < 8) { const k = 10 / (pd || 1); gx = cr.x + (pd ? px : -dz / d) * k; gz = cr.z + (pd ? pz : dx / d) * k; }
        }
        b.walkTo(gx, gz);
      } else b.idle();
      if (d < 32 && m % 12 === 0) {
        w.heading = w.pheading = Math.atan2(dz, dx);
        if (g.combat.fire(w, dx, (tgt.y || 0) - (w.y || 0) - (tgt.life === 'down' ? 1.2 : 0.4), dz, null, 'pistol')) out.shots++;
      }
    } else b.idle();
    b.tick(n++); m++;
  }
  b.idle();
  m = 0;
  const seen = [false, false, false];
  while (s.active === 'F2' && f.stage === 'cases' && m < 60 * 120) {
    let c = null;
    for (let i = 0; i < T.cases.length; i++) {
      if (!seen[i] && Math.hypot(T.cases[i].x - w.x, T.cases[i].z - w.z) < 1.5) seen[i] = true;
      if (!seen[i] && !c) c = T.cases[i];
    }
    if (!c) break;
    b.walkTo(c.x, c.z);
    b.tick(n++); m++;
  }
  b.idle();
  m = 0;
  while (s.active === 'F2' && f.stage === 'aboard' && m < 60 * 60) {
    const cr = f.craft;
    if (cr) b.walkTo(cr.x, cr.z);
    b.tick(n++); m++;
  }
  b.idle();
  const pad = P.pad.pad;
  m = 0;
  while (s.active === 'F2' && m < 60 * 180) {
    const v = g.player.vehicle;
    if (!v) { b.tick(n++); m++; continue; }
    const d = Math.hypot(pad.x - v.x, pad.z - v.z);
    const ty = d > 60 ? 95 : d > 4 ? 25 : -3;
    b.fly(v, pad.x, ty, pad.z, 0, 0, d > 60 ? 40 : 10);
    b.tick(n++); m++;
  }
  b.idle();
  out.out = f.stats.out; out.cases = f.stats.cases;
  return out;
}

function legF3() {
  const g = window.__rw, s = g.story, f = g.storyChainF, b = g.__fbot, P = f.places;
  const out = {};
  out.started = s.start('F3');
  g.__tick(5, 5);
  out.boarded = b.swap(f.craft);
  const car = f.getaway.v, L = P.chase, pt = { x: 0, z: 0, heading: 0 };
  const UP = 40, AHEAD = Math.tan(0.55) * UP;
  let n = 0;
  while (s.active === 'F3' && f.stage !== 'land' && n < 60 * 240) {
    const v = g.player.vehicle;
    const ch = car.heading, sp = car.speed || 0;
    const tx = car.x - Math.cos(ch) * AHEAD, tz = car.z - Math.sin(ch) * AHEAD;
    const d = Math.hypot(tx - v.x, tz - v.z);
    b.fly(v, tx, d > 80 ? 95 : UP, tz, Math.cos(ch) * sp, Math.sin(ch) * sp, 40, ch);
    b.tick(n++);
  }
  out.beam = Math.round(f.beam.total * 10) / 10;
  let m = 0, spot = null;
  while (s.active === 'F3' && m < 60 * 90) {
    const v = g.player.vehicle;
    const ahead = spot ? (spot.x - car.x) * Math.cos(car.heading) + (spot.z - car.z) * Math.sin(car.heading) : -1;
    if (!spot || ahead < 0 || (!v.onGround && ahead < 60 && Math.hypot(spot.x - v.x, spot.z - v.z) > 6)) {
      b.pointAt(L, f.getaway.s + 260, pt); spot = { x: pt.x, z: pt.z };
    }
    const d = Math.hypot(spot.x - v.x, spot.z - v.z);
    b.fly(v, spot.x, d > 6 ? UP : -3, spot.z, 0, 0, 30);
    b.tick(n++); m++;
  }
  b.idle();
  return out;
}

function legF4() {
  const g = window.__rw, s = g.story, f = g.storyChainF, b = g.__fbot;
  const out = { drops: 0 };
  out.started = s.start('F4');
  g.__tick(5, 5);
  out.boarded = b.swap(f.craft);
  const UP = 30;
  let n = 0, last = -999;
  while (s.active === 'F4' && n < 60 * 300) {
    const v = g.player.vehicle;
    let tr = null;
    for (let i = 0; i < f.trucks.length; i++) if (!f.trucks[i].v.color || f.trucks[i].v.color !== 0xff8a2a) { tr = f.trucks[i].v; break; }
    if (!tr) { b.idle(); b.tick(n++); continue; }
    const ch = tr.heading, sp = tr.speed || 0;
    const d = Math.hypot(tr.x - v.x, tr.z - v.z);
    b.fly(v, tr.x, d > 80 ? 95 : UP, tr.z, Math.cos(ch) * sp, Math.sin(ch) * sp, 32, ch);
    const rel = Math.hypot((v.vx || 0) - Math.cos(ch) * sp, (v.vz || 0) - Math.sin(ch) * sp);
    if (f.stage[0] === 'p' && d < 2.5 && rel < 1.5 && Math.abs(v.y - UP) < 4 && n - last > 200) {
      g.input.press('drop'); b.tick(n++); g.input.release('drop');
      last = n; out.drops++;
      continue;
    }
    b.tick(n++);
  }
  b.idle();
  out.painted = f.painted;
  return out;
}

// A4 Counting Night: Oda's car, the cash van rammed three times, taken, three stars to the pier.
function legA4() {
  const g = window.__rw, s = g.story, H = g.__hr, b = g.__bot, F = g.storyFinale;
  const P = F.places.A4;
  const out = { legs: [] };
  H.foot(P.start.x - Math.sin(P.start.heading) * 5, P.start.z + Math.cos(P.start.heading) * 5, P.start.heading);
  out.started = s.start('A4');
  g.__tick(10, 5);
  out.board = b.board(F.a4Car, 30);
  let k = 0;
  while (s.active === 'A4' && F.stage === 'ram' && k++ < 4) {
    H.ram(() => F.van, () => s.active !== 'A4' || F.stage !== 'ram', 160, () => F.rams);
    out.legs.push(['ram', F.rams, F.pulled, s.run ? s.run.misses : -1]);
  }
  for (k = 0; k < 3 && s.active === 'A4' && F.stage === 'take'; k++) {
    b.out();
    out.legs.push(['take', b.board(F.van, 30)]);
  }
  for (k = 0; k < 3 && s.active === 'A4' && F.stage === 'pier'; k++) {
    out.legs.push(['pier', H.routeDrive({ mph: 50, stop: true, stopR: 3, maxS: 200 }), Math.round(g.police ? g.police.heat.level : 0)]);
    let n = 0;
    while (s.active === 'A4' && s.run && s.run.phase !== 'run' && n < 600) { g.__tick(1, 0); n++; }
  }
  let n = 0;
  while (s.active === 'A4' && n < 60 * 3) { g.__tick(1, 0); n++; }
  out.stats = { ...F.stats };
  return out;
}

// A5 High Tide: the limo up Collins, the copter after her boat, the drop, the yacht.
function legA5() {
  const g = window.__rw, s = g.story, H = g.__hr, b = g.__bot, F = g.storyFinale, fb = g.__fbot;
  const P = F.places.A5;
  const out = { legs: [] };
  if (g.daynight.setHour) g.daynight.setHour(17);
  H.foot(P.start.x - Math.sin(P.start.heading) * 5, P.start.z + Math.cos(P.start.heading) * 5, P.start.heading);
  out.started = s.start('A5');
  g.__tick(10, 5);
  out.board = b.board(F.a5Car, 30);
  // Act 1: along her line behind her.
  const L = P.limo, pts = [];
  for (let i = 0; i < L.x.length; i++) pts.push({ x: L.x[i], z: L.z[i] });
  for (let k = 0; k < 3 && s.active === 'A5' && F.stage === 'limo'; k++) {
    out.legs.push(['limo', H.drive({ pts, mph: 52, police: false }, 220).length, F.stats.flashes, F.stats.fires]);
    let n = 0;
    while (s.active === 'A5' && s.run && s.run.phase !== 'run' && n < 600) { g.__tick(1, 0); n++; }
  }
  // Act 2: on foot to Toad's copter.
  for (let k = 0; k < 3 && s.active === 'A5' && F.stage === 'heli'; k++) {
    b.out();
    out.legs.push(['heli', b.board(F.heli, 60)]);
  }
  let n = 0;
  while (s.active === 'A5' && F.stage === 'follow' && n < 60 * 120) {
    const v = g.player.vehicle, m = F.marlaBoat;
    if (!v || !m) { fb.tick(n++); continue; }
    const mx = m.x - Math.cos(m.heading) * 30, mz = m.z - Math.sin(m.heading) * 30;
    fb.fly(v, mx, fb.cruise(v, mx, mz, 35, 120, 95), mz, m.vx || 0, m.vz || 0, 40, m.heading); // over the hotel roof first
    fb.tick(n++);
  }
  out.legs.push(['follow', Math.round(n / 6) / 10]);
  n = 0;
  while (s.active === 'A5' && F.stage === 'drop' && n < 60 * 60) {
    const v = g.player.vehicle, bb = F.brineBoat;
    if (!v || !bb) { fb.tick(n++); continue; }
    if (v.kind !== 'heli') { fb.idle(); fb.tick(n++); continue; }
    const d = Math.hypot(bb.x - v.x, bb.z - v.z);
    fb.fly(v, bb.x, d > 40 ? 30 : 8, bb.z, 0, 0, 25);
    fb.tick(n++);
  }
  fb.idle();
  out.legs.push(['drop', Math.round(n / 6) / 10, g.player.vehicle ? g.player.vehicle.kind : '']);
  // Act 3: ram the yacht, backing off after each counted ram.
  for (let r = 0; r < 8 && s.active === 'A5' && F.stage === 'yacht'; r++) {
    const y = () => F.yacht, r0 = F.yachtRams;
    g.__boatTo({ tx: () => y().x + (y().vx || 0) * 0.4, tz: () => y().z + (y().vz || 0) * 0.4, ram: true, maxS: 40, until: () => s.active !== 'A5' || F.stage !== 'yacht' || F.yachtRams > r0 });
    g.__boatTo({ tx: () => y().x - 45, tz: () => y().z - 20, maxS: 2.5, until: () => s.active !== 'A5' || F.stage !== 'yacht' });
    out.legs.push(['yacht', F.yachtRams]);
  }
  n = 0;
  while (s.active === 'A5' && n < 60 * 6) { g.__tick(1, n % 20 === 0 ? 1 : 0); n++; }
  out.stats = { ...F.stats };
  return out;
}

export async function run(h) {
  const page = h.page;
  const nums = {};
  const log = {};
  await page.evaluate(() => {
    const g = window.__rw;
    if (g.encounters) g.encounters.enabled = false; // the street director is not part of this proof
  });
  await page.evaluate(installHour);
  // A1 to A3 by the slice's own run (the cold open of a new game), its pictures left out.
  // --from=<id> (working on one leg only, never a pass): the missions before it marked done.
  const from = typeof h.flags.from === 'string' ? h.flags.from : '';
  if (from) {
    await page.evaluate(([path, from]) => {
      const g = window.__rw, st = JSON.parse(JSON.stringify(g.progress.story));
      for (const id of path) { if (id === from) break; st.done[id] = 'bronze'; }
      g.progress.story = st;
      if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
      const s = g.cityMesh && g.cityMesh.userData.stream;
      if (s && !g.__drawFlush) { const draw = g.draw; g.__drawFlush = true; g.draw = (a, dt) => { draw(a, dt); s.flush(g.camera); }; }
    }, [PATH, from]);
    await page.evaluate(installBot);
    nums.slicePass = 0;
  } else {
    const shot = h.shot;
    h.shot = async () => '';
    const slice = await runSlice(h);
    h.shot = shot;
    log.slice = slice.numbers;
    nums.slicePass = slice.pass ? 1 : 0;
  }
  await page.evaluate(installDriver);
  await page.evaluate(installPilot);
  await page.evaluate(() => {
    const g = window.__rw;
    if (g.encounters) g.encounters.enabled = false;
    if (g.streetEvents && g.streetEvents.active) g.streetEvents.cancel('Seen');
    g.__hr.close();
  });

  const legs = [['B1', legB1], ['B2', legB2], ['B3', legB3], ['B4', legB4], ['E1', legE1], ['E2', legE2], ['E3', legE3],
    ['F1', legF1], ['F2', legF2], ['F3', legF3], ['F4', legF4], ['A4', legA4], ['A5', legA5]];
  const skipTo = from ? legs.findIndex((l) => l[0] === from) : 0;
  for (const [id, fn] of legs.slice(Math.max(0, skipTo))) {
    log[id] = await page.evaluate(fn);
    await page.evaluate(() => { const g = window.__rw; g.__hr.close(); if (g.streetEvents && g.streetEvents.active) g.streetEvents.cancel('Seen'); });
    const done = await page.evaluate((id) => !!window.__rw.progress.story.done[id], id);
    if (h.flags.debug) console.log(JSON.stringify({ [id]: log[id], done }).slice(0, 4000));
    if (id === 'A4' || id === 'A5' || id === 'B2') await h.shot(id.toLowerCase() + '-done');
    if (!done || h.flags.to === id) break; // --to=<id>: stop after that leg (working on one leg only)
  }

  // The nightly show at 9 (the daynight hour hook), now that A5 is done.
  const show = await page.evaluate(() => {
    const g = window.__rw, F = g.storyFinale;
    const s0 = F.stats.shows, b0 = F.stats.bursts;
    g.daynight.setHour(20.97);
    const fa = F.fireAt, p = g.player, v = p.vehicle;
    if (fa) {
      if (v) { v.driver = null; p.vehicle = null; g.setPlayerMode('foot'); }
      const w = p.walker;
      w.x = w.px = fa.x - 150; w.z = w.pz = fa.z; w.heading = w.pheading = 0;
      p.x = w.x; p.z = w.z;
      g.snapCam();
    }
    let n = 0;
    while (F.stats.shows === s0 && n < 60 * 120) { g.__tick(1, n % 30 === 0 ? 1 : 0); n++; }
    const waited = n;
    g.__tick(60 * 8, 6);
    return { shows: F.stats.shows - s0, bursts: F.stats.bursts - b0, waited: +(waited / 60).toFixed(1), hour: +g.clock.toFixed(2), taunts: F.stats.taunts };
  });
  log.show = show;
  await h.shot('fireworks');

  const res = await page.evaluate((path) => {
    const g = window.__rw, H = g.__hr;
    const rows = {};
    for (const id of path) {
      const r = H.rows[id] || null;
      rows[id] = r ? { time: Math.round(r.time * 10) / 10, wall: r.end >= 0 ? Math.round((r.end - r.start) * 10) / 10 : -1, misses: r.misses, medal: r.medal, why: r.why || [], done: !!g.progress.story.done[id], programs: r.programs || 0, newPrograms: r.newPrograms || [] } : null;
    }
    const lastEnd = H.rows.A5 && H.rows.A5.end >= 0 ? H.rows.A5.end : g.time;
    return { rows, gameS: lastEnd - H.t0, skip: Object.keys(H.skip), order: H.order };
  }, PATH);
  log.res = res;
  let done = 0, misses = 0;
  for (const id of PATH) {
    const r = res.rows[id];
    nums[id + 'Seconds'] = r ? r.time : -1;
    nums[id + 'Misses'] = r ? r.misses : -1;
    nums[id + 'Medal'] = r && MEDAL[r.medal] ? MEDAL[r.medal] : 0;
    nums[id + 'Programs'] = r ? r.programs : -1;
    if (r && r.done) done++;
    if (r) misses += r.misses;
  }
  nums.missionsDone = done;
  nums.misses = misses;
  nums.skips = res.skip.length;
  nums.gameMinutes = Math.round(res.gameS / 6) / 10;
  nums.fireworksShows = show.shows;
  nums.fireworksBursts = show.bursts;
  nums.taunts = show.taunts;
  const bud = await h.budget();
  nums.calls = bud.calls; nums.triangles = bud.triangles; nums.programs = bud.programs;
  nums.programsAircraftShadow = await page.evaluate(() => (window.__rw.renderer.info.programs || []).filter((p) => String(p.cacheKey).includes('rwskindepth')).length);
  nums.programsCounted = bud.programs - nums.programsAircraftShadow;
  if (h.flags.debug || h.flags.programs) console.log('programs: ' + JSON.stringify(await page.evaluate(() => (window.__rw.renderer.info.programs || []).map((p) => p.name + '|' + String(p.cacheKey).slice(0, 160)))));
  nums.pageErrors = h.errors.length;
  if (h.flags.debug || h.flags.programs) {
    for (const id of PATH) if (res.rows[id] && res.rows[id].newPrograms.length) console.log('new programs in ' + id + ': ' + res.rows[id].newPrograms.join(' ; '));
  }
  if (h.flags.debug) console.log(JSON.stringify({ show, res }));
  const table = PATH.map((id) => { const r = res.rows[id]; return id + ' ' + (r ? r.time + ' s, ' + r.misses + ' misses, ' + (r.medal || 'none') : 'not played'); });
  console.log('play-hour:\n  ' + table.join('\n  ') + '\n  total ' + nums.gameMinutes + ' min of game time');

  const pass = done === PATH.length && nums.gameMinutes > 0 && nums.gameMinutes < MAX_GAME_MIN && nums.skips === 0
    && nums.fireworksShows === 1 && nums.fireworksBursts >= 3 && nums.taunts === 5
    && bud.calls <= MAX_CALLS && bud.triangles <= MAX_TRIANGLES && nums.programsCounted <= MAX_PROGRAMS && h.errors.length === 0;
  if (!pass) console.log('play-hour:', JSON.stringify({ log, errors: h.errors.slice(0, 5) }).slice(0, 12000));
  return { numbers: nums, pass };
}


