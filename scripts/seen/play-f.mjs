// Seen: Chain F, Air Mail (docs/DESIGN_PLAY.md 4, package 13). Toad's
// missions in the running game with a scripted pilot that flies the real
// helicopter through the input (steer, pitch, climb, sink):
//   F1  six low rings over the sand and three slow hovers over hotel roofs;
//   F2  a landing on the tower roof, four Anchors shot on foot (real crew,
//       real shots), three cases picked up, Toad's pull aboard, three stars
//       shaken off by flying home and landing on the pad;
//   F3  the searchlight kept on the getaway car up Collins for 45 s, then a
//       landing in front of him;
//   F4  five paint bombs on the convoy (the real bomb button, the real
//       ballistic bomb), the trucks skidding to the curb.
// The story's earlier missions are marked done (A1 to A3, D1) and each
// mission is started with game.story.start. Between missions the player is
// moved to the next mission's craft at Toad's pad (the ferry flight is not
// part of the proof); every objective is flown. Moving traffic is cleared
// round the player every 20 steps, the detail is fixed and the street tiles
// finish on every draw, so the run is the same every time. `--quick` runs
// the same; `--debug` prints each mission.
export const item = 'play-f';

const MAX_CALLS = 230; // scripts/seen/_example.mjs
const MAX_TRIANGLES = 330000; // scripts/seen/_example.mjs
const MAX_PROGRAMS = 58; // the street's count (docs/STATUS.md, budget 60)
const MAX_ACTORS = 40; // CAPS.actors (src/systems/combat.js)

// The scripted pilot, put in the page once.
export function installBot() {
  const g = window.__rw;
  const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false, pitch: 0, moveX: 0, moveY: 0 });
  const stats = { actorsMax: 0 };
  const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  function idle() { src.steer = src.pitch = src.throttle = src.brake = src.moveX = src.moveY = 0; src.sprint = false; }
  // One step of the pilot: fly toward (tx, ty, tz), arriving with velocity
  // (vx, vz); `face` (a heading) when hovering, `maxV` the top speed asked.
  function fly(v, tx, ty, tz, vx = 0, vz = 0, maxV = 30, face = null) {
    const s = v.spec;
    const dx = tx - v.x, dz = tz - v.z;
    let wx = vx + dx * 0.6, wz = vz + dz * 0.6;
    const ws = Math.hypot(wx, wz);
    if (ws > maxV) { wx *= maxV / ws; wz *= maxV / ws; }
    // Climb before moving far (the rotor first, then clear of the roofs).
    const low = ty - v.y > 12 && Math.hypot(dx, dz) > 40;
    if (low) { wx *= 0.1; wz *= 0.1; }
    const want = Math.hypot(wx, wz);
    const head = want > 2.5 ? Math.atan2(wz, wx) : face !== null ? face : v.heading;
    const d = wrap(head - v.heading);
    src.steer = clamp(d * 2.5, -1, 1);
    const ch = Math.cos(v.heading), sh = Math.sin(v.heading);
    const fwd = (wx * ch + wz * sh) * (Math.abs(d) > 1.2 ? 0.3 : 1);
    src.pitch = clamp(fwd / s.maxSpeed, -1, 1);
    const dy = ty - v.y;
    src.throttle = clamp(dy * 0.5, 0, 1);
    src.brake = clamp(-dy * 0.5, 0, 1);
    if (v.onGround && ty > v.y + 1) src.throttle = 1;
    return Math.hypot(dx, dz);
  }
  // Cruise height on the way: above every roof near the line.
  function cruise(v, tx, tz, ty, near = 60, high = 95) {
    return Math.hypot(tx - v.x, tz - v.z) > near ? Math.max(ty, high) : ty;
  }
  function tick(n) {
    if (n % 20 === 0 && g.traffic && g.traffic.clearNear) g.traffic.clearNear(g.player.x, g.player.z, 90);
    g.__tick(1, n % 30 === 0 ? 1 : 0);
    const a = g.actors ? g.actors.length : 0;
    if (a > stats.actorsMax) stats.actorsMax = a;
  }
  // The walker's stick is relative to the camera: aim the stick at a world point.
  function stick(x, z) {
    const w = g.player.walker;
    const a = Math.atan2(z - w.z, x - w.x) - (g.camHeading || 0);
    src.moveX = Math.sin(a); src.moveY = Math.cos(a); src.throttle = 1; src.sprint = true;
  }
  // Walk toward (x, z); when no nearer for a second, step aside for 40 steps (alternating sides).
  const WK = { bx: NaN, bz: NaN, best: 1e9, t: 0, side: 1, aside: 0 };
  function walkTo(x, z) {
    const w = g.player.walker;
    const d = Math.hypot(x - w.x, z - w.z);
    if (x !== WK.bx || z !== WK.bz) { WK.bx = x; WK.bz = z; WK.best = d; WK.t = 0; WK.aside = 0; }
    if (WK.aside > 0) {
      WK.aside--;
      const ux = (x - w.x) / (d || 1), uz = (z - w.z) / (d || 1);
      stick(w.x - uz * WK.side * 5 + ux, w.z + ux * WK.side * 5 + uz);
      return d;
    }
    if (d < WK.best - 0.3) { WK.best = d; WK.t = 0; } else if (++WK.t > 60) { WK.t = 0; WK.aside = 40; WK.side = -WK.side; WK.best = d; }
    stick(x, z);
    return d;
  }
  // Onto the mission craft at Toad's pad (the ferry): out of whatever is flown, beside it, in.
  function swap(craft) {
    const p = g.player, v = p.vehicle;
    idle();
    if (v && v !== craft) {
      v.driver = null; p.vehicle = null;
      v.vx = v.vy = v.vz = 0; v.speed = 0;
      g.setPlayerMode('foot');
    }
    if (p.vehicle === craft) return true;
    const w = p.walker;
    w.x = w.px = craft.x - 6; w.z = w.pz = craft.z; w.y = 0;
    p.x = w.x; p.z = w.z;
    g.snapCam();
    g.__tick(10, 5);
    if (!craft.mesh) g.__tick(10, 5);
    return g.enterVehicle(craft);
  }
  // A line made by world/sbchainf.js makeLine: the point s m along.
  function pointAt(L, s, out) {
    const n = L.x.length;
    const t = Math.max(0, Math.min(L.total, s));
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (L.m[mid] <= t) lo = mid; else hi = mid; }
    const span = L.m[hi] - L.m[lo] || 1, k = (t - L.m[lo]) / span;
    out.x = L.x[lo] + (L.x[hi] - L.x[lo]) * k; out.z = L.z[lo] + (L.z[hi] - L.z[lo]) * k;
    out.heading = Math.atan2(L.z[hi] - L.z[lo], L.x[hi] - L.x[lo]);
    return out;
  }
  g.__fbot = { src, stats, idle, fly, cruise, tick, stick, walkTo, swap, pointAt, wrap };
}

export async function run(h) {
  const page = h.page;
  const nums = {};
  const log = {};
  await page.evaluate(() => {
    const g = window.__rw;
    if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
    const st = g.cityMesh && g.cityMesh.userData.stream;
    if (st && !g.__drawFlush) {
      const draw = g.draw;
      g.__drawFlush = true;
      g.draw = (a, dt) => { draw(a, dt); st.flush(g.camera); };
    }
    if (g.streetEvents && g.streetEvents.active) g.streetEvents.cancel('Seen');
    if (g.encounters) g.encounters.enabled = false; // the street director is not part of this proof
  });
  await page.evaluate(installBot);
  await page.evaluate((d) => { window.__fdebug = d; }, !!h.flags.debug);
  await h.steps(30, 10);

  log.setup = await page.evaluate(() => {
    const g = window.__rw, s = g.story, f = g.storyChainF;
    if (!s || !s.on || !f || !f.places) return { ok: false };
    const done = g.progress.story.done;
    for (const id of ['A1', 'A2', 'A3', 'D1']) if (!done[id]) done[id] = 'bronze';
    g.__f = { done: {}, misses: [] };
    g.events.on('storyDone', (e) => { if (e && e.id) g.__f.done[e.id] = { t: g.time, medal: e.medal || '' }; });
    g.events.on('storyStart', (e) => { if (e && e.id) g.__f['start' + e.id] = g.time; });
    g.events.on('storyMiss', (e) => { if (e) g.__f.misses.push(e.id + ':' + e.index + ':' + e.reason); });
    return { ok: true, why: f.why, programs0: g.renderer && g.renderer.info ? g.renderer.info.programs.length : -1 };
  });
  if (!log.setup.ok) { console.log('play-f: no story or no chain F on this map'); return { numbers: nums, pass: false }; }
  nums.registered = Object.values(log.setup.why).filter((w) => w === '').length;
  const result = (id) => `(() => {
    const g = window.__rw, dn = g.__f.done.${id};
    return { done: !!dn, t: dn ? Math.round((dn.t - g.__f.start${id}) * 10) / 10 : -1, medal: dn ? dn.medal : '' };
  })()`;

  // ---- F1 Banner Day ----
  log.f1 = await page.evaluate(() => {
    const g = window.__rw, s = g.story, f = g.storyChainF, b = g.__fbot, P = f.places;
    const out = { order: [] };
    const w = g.player.walker;
    w.x = w.px = P.pad.start.x; w.z = w.pz = P.pad.start.z;
    g.player.x = w.x; g.player.z = w.z;
    g.snapCam();
    g.__tick(20, 10);
    out.started = s.start('F1');
    g.__tick(5, 5);
    out.boarded = b.swap(f.craft);
    const R = P.f1.rings;
    let n = 0;
    while (s.active === 'F1' && f.stage !== 'roof1' && n < 60 * 150) {
      const v = g.player.vehicle;
      // The nearest ring still lit.
      let bi = -1, bd = 1e18;
      for (let i = 0; i < R.length; i++) if (!f.rings.passed[i]) { const d = Math.hypot(R[i].x - v.x, R[i].z - v.z); if (d < bd) { bd = d; bi = i; } }
      if (bi < 0) { b.idle(); b.tick(n++); continue; }
      const r = R[bi];
      b.fly(v, r.x, r.y, r.z, 0, 0, 26);
      b.tick(n++);
      if (f.rings.passed[bi] && out.order[out.order.length - 1] !== bi) out.order.push(bi);
    }
    out.ringsAt = Math.round(n / 6) / 10;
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
    out.stats = { ...f.stats };
    return out;
  });
  Object.assign(log.f1, await page.evaluate(result('F1')));
  if (h.flags.debug) console.log(JSON.stringify({ f1: log.f1 }));
  await h.shot('f1-roof');
  nums.f1Done = log.f1.done ? 1 : 0;
  nums.f1Rings = log.f1.rings || 0;
  nums.f1Hovers = (log.f1.stats || {}).hovers || 0;
  nums.f1Seconds = log.f1.t;

  // ---- F2 Roof Service ----
  log.f2 = await page.evaluate(() => {
    const g = window.__rw, s = g.story, f = g.storyChainF, b = g.__fbot, P = f.places, T = P.tower;
    const out = { shots: 0 };
    const miss0 = g.__f.misses.length;
    out.started = s.start('F2');
    g.__tick(5, 5);
    out.boarded = b.swap(f.craft);
    let n = 0;
    // Up, over, and down onto the roof.
    while (s.active === 'F2' && f.stage === 'land' && n < 60 * 150) {
      const v = g.player.vehicle;
      const d = Math.hypot(T.land.x - v.x, T.land.z - v.z);
      const ty = d > 50 ? Math.max(T.h + 30, 95) : d > 4 ? T.h + 8 : T.h - 3;
      b.fly(v, T.land.x, ty, T.land.z, 0, 0, d > 50 ? 40 : 10);
      b.tick(n++);
    }
    b.idle();
    out.landedAt = Math.round(n / 6) / 10;
    out.stageAfterLand = f.stage;
    // On foot: the four Anchors, each walked up to (clear of the helicopter) and shot with the pistol.
    const w = g.player.walker;
    let m = 0;
    while (s.active === 'F2' && f.stage === 'fight' && m < 60 * 60) {
      const a = f.anchors;
      let tgt = null;
      if (a) for (const c of a.members) if (c.active && c.group === a && c.life !== 'out' && !(c.life === 'down' && c.hp <= 0)) { tgt = c; break; }
      if (tgt) {
        const dx = tgt.x - w.x, dz = tgt.z - w.z, d = Math.hypot(dx, dz);
        out.last = { life: tgt.life, hp: tgt.hp, d: Math.round(d * 10) / 10, wx: Math.round(w.x), wz: Math.round(w.z), tx: Math.round(tgt.x), tz: Math.round(tgt.z) };
        if (d > 6) {
          // Round the helicopter: past its side first when it stands in the way.
          const cr = f.craft;
          let gx = tgt.x, gz = tgt.z;
          if (cr) {
            const t = Math.max(0, Math.min(1, ((cr.x - w.x) * dx + (cr.z - w.z) * dz) / (d * d)));
            const px = w.x + dx * t - cr.x, pz = w.z + dz * t - cr.z, pd = Math.hypot(px, pz);
            if (pd < 8) { const k = 10 / (pd || 1); gx = cr.x + (pd ? px : -dz / d) * k; gz = cr.z + (pd ? pz : dx / d) * k; }
          }
          b.walkTo(gx, gz);
        } else b.idle();
        // Shoot from where the walker is (in pistol range), walking on when a shot is blocked.
        if (d < 32 && m % 12 === 0) {
          w.heading = w.pheading = Math.atan2(dz, dx);
          if (g.combat.fire(w, dx, (tgt.y || 0) - (w.y || 0) - (tgt.life === 'down' ? 1.2 : 0.4), dz, null, 'pistol')) out.shots++;
        }
      } else b.idle();
      b.tick(n++); m++;
    }
    b.idle();
    out.fightAt = Math.round(n / 6) / 10;
    out.out = f.stats.out;
    out.stageAfterFight = f.stage;
    // The cases, walked to with the stick.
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
    out.cases = f.stats.cases;
    out.casesWalk = { wx: Math.round(w.x * 10) / 10, wz: Math.round(w.z * 10) / 10, seen, at: T.cases };
    // Back to the helicopter: Toad pulls you in.
    m = 0;
    while (s.active === 'F2' && f.stage === 'aboard' && m < 60 * 60) {
      const cr = f.craft;
      if (cr) b.walkTo(cr.x, cr.z);
      b.tick(n++); m++;
    }
    b.idle();
    out.stageAfterAboard = f.stage;
    // Three stars: home to the pad and down on it.
    const pad = P.pad.pad;
    m = 0;
    let stars = 0;
    while (s.active === 'F2' && m < 60 * 180) {
      const v = g.player.vehicle;
      if (!v) { b.tick(n++); m++; continue; }
      stars = Math.max(stars, g.police && g.police.heat ? g.police.heat.level : 0);
      const d = Math.hypot(pad.x - v.x, pad.z - v.z);
      const ty = d > 60 ? 95 : d > 4 ? 25 : -3;
      b.fly(v, pad.x, ty, pad.z, 0, 0, d > 60 ? 40 : 10);
      b.tick(n++); m++;
    }
    b.idle();
    out.stars = stars;
    out.misses = g.__f.misses.slice(miss0);
    out.stats = { ...f.stats };
    return out;
  });
  Object.assign(log.f2, await page.evaluate(result('F2')));
  if (h.flags.debug) console.log(JSON.stringify({ f2: log.f2 }));
  await h.shot('f2-home');
  nums.f2Done = log.f2.done ? 1 : 0;
  nums.f2Out = log.f2.out || 0;
  nums.f2Cases = log.f2.cases || 0;
  nums.f2Stars = log.f2.stars || 0;
  nums.f2Seconds = log.f2.t;

  // ---- F3 Eye in the Sky ----
  log.f3 = await page.evaluate(() => {
    const g = window.__rw, s = g.story, f = g.storyChainF, b = g.__fbot, P = f.places;
    const out = {};
    const miss0 = g.__f.misses.length;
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
    out.beamAt = Math.round(n / 6) / 10;
    out.beam = Math.round(f.beam.total * 10) / 10;
    // Down on the road ahead of him.
    let m = 0, spot = null;
    out.spots = 0;
    while (s.active === 'F3' && m < 60 * 90) {
      const v = g.player.vehicle;
      // A spot on his road 260 m ahead; a new one once he is past it (or close to it before the helicopter is over it).
      const ahead = spot ? (spot.x - car.x) * Math.cos(car.heading) + (spot.z - car.z) * Math.sin(car.heading) : -1;
      if (!spot || ahead < 0 || (!v.onGround && ahead < 60 && Math.hypot(spot.x - v.x, spot.z - v.z) > 6)) {
        b.pointAt(L, f.getaway.s + 260, pt); spot = { x: pt.x, z: pt.z }; out.spots++;
      }
      const d = Math.hypot(spot.x - v.x, spot.z - v.z);
      b.fly(v, spot.x, d > 6 ? UP : -3, spot.z, 0, 0, 30);
      if (window.__fdebug && m % 60 === 0) (out.trail || (out.trail = [])).push([Math.round(v.y * 10) / 10, v.onGround ? 1 : 0, Math.round(d), Math.round(ahead), Math.round(v.x), Math.round(v.z)]);
      b.tick(n++); m++;
    }
    b.idle();
    out.landT = Math.round(m / 6) / 10;
    out.misses = g.__f.misses.slice(miss0);
    out.stats = { ...f.stats };
    return out;
  });
  Object.assign(log.f3, await page.evaluate(result('F3')));
  if (h.flags.debug) console.log(JSON.stringify({ f3: log.f3 }));
  await h.shot('f3-caught');
  nums.f3Done = log.f3.done ? 1 : 0;
  nums.f3Beam = log.f3.beam || 0;
  nums.f3Seconds = log.f3.t;

  // ---- F4 Paint the Town ----
  log.f4 = await page.evaluate(() => {
    const g = window.__rw, s = g.story, f = g.storyChainF, b = g.__fbot;
    const out = { drops: 0 };
    const miss0 = g.__f.misses.length;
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
    out.misses = g.__f.misses.slice(miss0);
    out.stats = { ...f.stats };
    out.actorsMax = b.stats.actorsMax;
    return out;
  });
  Object.assign(log.f4, await page.evaluate(result('F4')));
  if (h.flags.debug) console.log(JSON.stringify({ f4: log.f4 }));
  await h.shot('f4-painted');
  nums.f4Done = log.f4.done ? 1 : 0;
  nums.f4Painted = log.f4.painted || 0;
  nums.f4Drops = log.f4.drops || 0;
  nums.f4Seconds = log.f4.t;
  nums.misses = (log.f2.misses || []).length + (log.f3.misses || []).length + (log.f4.misses || []).length;
  nums.actorsMax = Math.max(log.f4.actorsMax || 0, (log.f4.stats || {}).actorsMax || 0);

  const bud = await h.budget();
  nums.calls = bud.calls; nums.triangles = bud.triangles; nums.programs = bud.programs;
  nums.pageErrors = h.errors.length;
  // How many of the programs are the helicopter's shadow program
  // (render/hullkit.js skinDepth, 'rwskindepth'), for the report only.
  nums.programsAircraftShadow = await page.evaluate(() => (window.__rw.renderer.info.programs || []).filter((p) => String(p.cacheKey).includes('rwskindepth')).length);

  const pass = nums.registered === 4 && nums.f1Done === 1 && nums.f1Rings === 6 && nums.f1Hovers === 3
    && nums.f2Done === 1 && nums.f2Out === 4 && nums.f2Cases === 3 && nums.f2Stars === 3
    && nums.f3Done === 1 && nums.f3Beam >= 45
    && nums.f4Done === 1 && nums.f4Painted === 5
    && nums.actorsMax <= MAX_ACTORS
    && bud.calls <= MAX_CALLS && bud.triangles <= MAX_TRIANGLES && bud.programs <= MAX_PROGRAMS && h.errors.length === 0;
  if (!pass) console.log('play-f:', JSON.stringify({ log, errors: h.errors.slice(0, 5) }));
  return { numbers: nums, pass };
}
