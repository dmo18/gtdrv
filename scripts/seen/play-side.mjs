// Seen: wanted payoffs and two side jobs (docs/DESIGN_PLAY.md 3.4, 3.5 and
// 4, package 10), in the running game on South Beach.
//   1. A 2 star escape: stars set to 2 where the drive begins, 580 m from
//      Room 6, with no unit near; the player lies low until the police give
//      up. The escape pays turf in that district and parks the patrol car
//      trophy in Room 6's last bay (pictured at the end).
//   2. Fare Streak: in a taxi, stopped, the EXTRA button shows FARES; a tap
//      starts it. A scripted driver follows the GPS route as first drawn to
//      each drop and stops there: three fares in a row, the tip paid rising
//      fare by fare, the best saved.
//   3. Night Shift: in a patrol car, START on the phone's Odd jobs row (the
//      Jobs app is grouped as Contacts and Odd jobs). The driver chases each
//      getaway car and rams it to a stop: two cars stopped inside their
//      60 s. The police are off for this drive (the rams would raise the
//      stars, see STATUS: still wrong).
// The driver is a script, not a traffic dodger: once a second the moving
// traffic within 60 m of it goes. No shader program is added. `--quick`
// runs the same. Deterministic: the same numbers 3 runs in a row (the side
// jobs' own createRng stream picks the drops and the getaway cars' places).
// Fixed detail, and every draw finishes its street tiles (as play-slice.mjs).
// `--only=escape`, `--only=fare` or `--only=shift` (debugging) skips the other drives.
export const item = 'play-side';

const MAX_CALLS = 230; // scripts/seen/_example.mjs
const MAX_TRIANGLES = 330000; // scripts/seen/_example.mjs
const MAX_PROGRAMS = 58; // the street's count (docs/STATUS.md, budget 60)
const CHUNK = 60;

function installBot() {
  const g = window.__rw;
  const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
  const A = { x: 0, z: 0, turn: 0 };
  const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  // The point `look` m on along the objective's route (after scripts/seen/play-slice.mjs
  // aimRoute). A leg running against the car's heading counts 20 m further
  // off, so the route's first hairpin back to the far lane is not chased.
  const P = { x: 0, z: 0 };
  function pointAt(r, s, out) {
    let j = 0;
    while (j < r.n - 2 && r.cum[j + 1] < s) j++;
    const seg = r.cum[j + 1] - r.cum[j] || 1, f = Math.max(0, Math.min(1, (s - r.cum[j]) / seg));
    out.x = r.x[j] + (r.x[j + 1] - r.x[j]) * f; out.z = r.z[j] + (r.z[j + 1] - r.z[j]) * f;
  }
  // The GPS route as first drawn to this drop, kept: the game's later
  // searches (a U-turn offered after a stop) are a player's choice to make.
  const F = { ok: false, n: 0, x: [], z: [], cum: [], dx: NaN, dz: NaN };
  function keepRoute(drop) {
    if (F.dx === drop.x && F.dz === drop.z && F.ok) return;
    const r = g.objective && g.objective.route;
    F.ok = false;
    if (!r || !r.ok || r.n < 2 || Math.hypot(r.x[r.n - 1] - drop.x, r.z[r.n - 1] - drop.z) > 30) return;
    F.n = r.n; F.x.length = F.z.length = F.cum.length = 0;
    for (let i = 0; i < r.n; i++) { F.x.push(r.x[i]); F.z.push(r.z[i]); F.cum.push(r.cum[i]); }
    F.dx = drop.x; F.dz = drop.z; F.ok = true;
  }
  function aimRoute(v, look, out, live) {
    const r = live ? g.objective && g.objective.route : F;
    if (!r || !r.ok || r.n < 2) return false;
    const hx = Math.cos(v.heading), hz = Math.sin(v.heading);
    let bd = 1e18, along = 0, raw = 1e18;
    for (let i = 0; i < r.n - 1; i++) {
      const sx = r.x[i + 1] - r.x[i], sz = r.z[i + 1] - r.z[i], l2 = sx * sx + sz * sz;
      if (l2 < 1e-6) continue;
      let t = ((v.x - r.x[i]) * sx + (v.z - r.z[i]) * sz) / l2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = r.x[i] + sx * t, qz = r.z[i] + sz * t, d0 = (qx - v.x) * (qx - v.x) + (qz - v.z) * (qz - v.z);
      const d = (sx * hx + sz * hz) / Math.sqrt(l2) < -0.5 ? d0 + 400 : d0;
      if (d0 < raw) raw = d0;
      if (d < bd) { bd = d; along = r.cum[i] + (r.cum[i + 1] - r.cum[i]) * t; }
    }
    if (raw > 30 * 30) return false;
    // The bend: the heading of the route 2 s on (brake in time) against the car's.
    const sp = Math.abs(v.speed || 0), far = along + Math.max(look, sp * 2);
    pointAt(r, far, P);
    pointAt(r, far + 15, out);
    out.turn = Math.abs(wrap(Math.atan2(out.z - P.z, out.x - P.x) - v.heading));
    pointAt(r, along + look, out);
    return true;
  }
  function blocked(v, ahead) {
    const fx = Math.cos(v.heading), fz = Math.sin(v.heading);
    for (const o of g.vehicles) {
      if (!o || o === v || o.removed || (o.parked && !o.driver)) continue;
      const dx = o.x - v.x, dz = o.z - v.z, al = dx * fx + dz * fz;
      if (al > 2 && al < ahead && Math.abs(-dx * fz + dz * fx) < 2.4) return true;
    }
    return false;
  }
  function steer(v, ax, az, want) {
    const d = wrap(Math.atan2(az - v.z, ax - v.x) - v.heading);
    src.steer = Math.max(-1, Math.min(1, d * 2.2));
    const sp = Math.abs(v.speed || 0);
    const w = Math.abs(d) > 0.5 ? Math.min(want, 7) : want;
    src.throttle = sp < w ? 1 : 0;
    src.brake = sp > w * 1.15 + 0.3 ? 1 : 0;
    src.handbrake = false;
    return d;
  }
  const st = g.__side = { fall: 0, uturns: 0, cleared: 0, stuck: 0, clears: 0, back: 0, backs: 0, steps: 0, px: 0, pz: 0, k: 0, sgn: 1 };
  // No progress for 2 s while wanting to move: clear a queue ahead, else back
  // out on the other lock (play-slice.mjs drives the same way). True while backing.
  function unstick(v, wantMove, mayClear) {
    if (st.back > 0) {
      st.back--;
      src.steer = -st.sgn; src.throttle = 0; src.brake = 1; src.handbrake = false;
      if (st.back === 0) { st.px = v.x; st.pz = v.z; st.k = 0; }
      return true;
    }
    if (++st.k >= 120) {
      st.k = 0;
      if (wantMove && Math.hypot(v.x - st.px, v.z - st.pz) < 1.5) {
        if (mayClear && blocked(v, 14) && g.traffic && g.traffic.clearNear) { st.clears++; g.traffic.clearNear(v.x, v.z, 25); }
        else { st.back = 150; st.backs++; st.sgn = src.steer >= 0 ? 1 : -1; }
      }
      st.px = v.x; st.pz = v.z;
    }
    return false;
  }
  // Fare Streak: to the drop on the GPS route, stop in its ring. Runs n steps (or until the streak ends).
  // The way on is behind: a three-point turn, forward on full lock until it
  // stops gaining, back on the other lock, again (play-slice.mjs). True while turning.
  const U = { on: 0, t: 0, s: 1, x: 0, z: 0 };
  function uturn(v, err, sp, may) {
    if (U.on === 0) {
      if (!may || st.back > 0 || Math.abs(err) < 1.5 || sp > 6) return false;
      U.on = 1; U.t = 0; U.s = Math.sign(err) || 1; U.x = v.x; U.z = v.z; st.uturns++;
    }
    U.t++;
    if (Math.abs(err) < 0.7 || U.t > 600) { U.on = 0; st.px = v.x; st.pz = v.z; st.k = 0; return false; }
    const fwd = U.on === 1;
    src.steer = fwd ? U.s : -U.s; src.throttle = fwd && sp < 3.5 ? 1 : 0; src.brake = fwd ? (sp > 4 ? 1 : 0) : 1; src.handbrake = false;
    if (U.t % 20 === 0) {
      if ((U.t > 40 && Math.hypot(v.x - U.x, v.z - U.z) < 0.15) || U.t % 120 === 0) U.on = fwd ? 2 : 1;
      U.x = v.x; U.z = v.z;
    }
    return true;
  }
  // The driver is a script, not a traffic dodger: once a second the moving
  // traffic within 60 m goes (counted; the getaway cars are not traffic).
  function thin(v) { if (st.steps % 60 === 0 && g.traffic && g.traffic.clearNear) st.cleared += g.traffic.clearNear(v.x, v.z, 60); }
  g.__fare = (n) => {
    const S = g.sidejobs;
    for (let i = 0; i < n; i++) {
      const v = g.player.vehicle;
      if (!S.active || !v) break;
      const dist = Math.hypot(S.drop.x - v.x, S.drop.z - v.z);
      let ax = S.drop.x, az = S.drop.z, want = 19;
      const sp = Math.abs(v.speed || 0);
      keepRoute(S.drop);
      if (dist > 25 && aimRoute(v, Math.max(8, sp * 0.9), A)) { ax = A.x; az = A.z; if (A.turn > 0.9) want = 8; else if (A.turn > 0.35) want = 12; }
      if (dist < 45) want = Math.min(want, Math.max(0, (dist - 5) * 0.45));
      thin(v);
      const err = steer(v, ax, az, want);
      const bl = blocked(v, 12);
      if (dist < 8) { src.throttle = 0; src.brake = 1; }
      else if (bl) { src.throttle = 0; src.brake = 1; }
      if (!uturn(v, err, sp, dist > 12)) unstick(v, dist > 12, true);
      if (st.tr && st.steps % 30 === 0) st.tr.push([Math.round(v.x), Math.round(v.z), +sp.toFixed(1), +err.toFixed(2), +want.toFixed(1), +A.turn.toFixed(2), src.throttle, src.brake, st.back, bl ? 1 : 0, Math.round(dist)]);
      g.__tick(1, i % 8 === 0 ? 1 : 0);
      st.steps++;
    }
  };
  // Night Shift: at the getaway car, flat out; backs off and rams again when pinned against it.
  g.__shift = (n) => {
    const S = g.sidejobs;
    for (let i = 0; i < n; i++) {
      const v = g.player.vehicle;
      if (!S.active || !v) break;
      const t = S.target;
      thin(v);
      if (!t) { src.throttle = 0; src.brake = 1; src.steer = 0; g.__tick(1, i % 8 === 0 ? 1 : 0); continue; }
      const dist = Math.hypot(t.x - v.x, t.z - v.z), sp = Math.abs(v.speed || 0);
      const lead = Math.min(1.2, dist / 25);
      const ax = t.x + (t.vx || Math.cos(t.heading) * (t.speed || 0)) * lead, az = t.z + (t.vz || Math.sin(t.heading) * (t.speed || 0)) * lead;
      let gx = ax, gz = az, want = dist > 30 ? 40 : 22;
      // Far off: the GPS route to the getaway car (the game searches it again as the car moves).
      if (dist > 45 && aimRoute(v, Math.max(8, sp * 0.9), A, true)) { gx = A.x; gz = A.z; want = A.turn > 0.9 ? 9 : A.turn > 0.35 ? 13 : 30; }
      const err = steer(v, gx, gz, want);
      if (uturn(v, err, sp, dist > 45)) { /* turning */ } else if (!unstick(v, dist > 9, false)) {
        // Riding its bumper counts no ram: drop back a few meters, then charge.
        if (st.fall > 0) { st.fall--; src.throttle = 0; src.brake = st.fall > 28 ? 1 : 0; }
        else if (dist < 6.5 && Math.abs(t.speed || 0) > 3) st.fall = 40;
        // Pinned against the stopped car: back off a little and ram again.
        if (dist < 7 && sp < 1.5 && Math.abs(t.speed || 0) < 1.5) { if (++st.stuck > 50) { st.stuck = 0; st.back = 40; st.sgn = 0; } } else st.stuck = 0;
      }
      g.__tick(1, i % 8 === 0 ? 1 : 0);
      st.steps++;
    }
  };
}

export async function run(h) {
  const page = h.page;
  const nums = {};
  const log = {};
  // Fixed detail and every draw finishing its street tiles (as play-slice.mjs):
  // the curb cars and the traffic cap follow what is drawn, so a loaded machine
  // would otherwise drive a different street from run to run.
  nums.shedAtStart = await page.evaluate(() => {
    const g = window.__rw;
    if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
    const st = g.cityMesh && g.cityMesh.userData.stream;
    if (st && !g.__drawFlush) {
      const draw = g.draw;
      g.__drawFlush = true;
      g.draw = (a, dt) => { draw(a, dt); st.flush(g.camera); };
    }
    return g.graphics && g.graphics.res ? g.graphics.res.shed : 0;
  });
  await h.steps(60, 10);
  const setup = await page.evaluate(() => {
    const g = window.__rw;
    if (g.streetEvents && g.streetEvents.active) g.streetEvents.cancel('Seen');
    if (g.encounters) g.encounters.enabled = false; // the director's offers are its own proof (play-street)
    const S = g.sidejobs;
    if (!S || !S.on || !g.story || !g.story.on) return { ok: false };
    g.story.grant('safehouse-1');
    return { ok: true };
  });
  if (!setup.ok) { console.log('play-side: no side jobs on this map'); return { numbers: nums, pass: false }; }
  await page.evaluate(installBot);

  // ---- 1. A 2 star escape where the drive begins: turf there, the patrol car in Room 6's bay ----
  const skip = h.flags.only === 'escape'; // a debugging aid: the escape alone
  log.escape = await page.evaluate(() => {
    const g = window.__rw, p = g.player, pol = g.police, H = g.safehouses, v = p.vehicle;
    const door = H.places.room6.door;
    const bays = H.places.room6.bays;
    v.vx = v.vz = 0; v.speed = 0;
    if (pol.clearPatrols) pol.clearPatrols();
    const enc0 = JSON.parse(JSON.stringify(g.progress.story.extra));
    let escaped = 0;
    g.events.on('policeEscaped', (lv) => { escaped = lv; });
    let busted = 0;
    g.events.on('busted', () => { busted++; });
    pol.heat.level = 2; pol.heat.points = 0; pol.heat.calm = 0; pol.heat.grace = 0;
    let n = 0;
    const trace = [];
    for (; n < 60 * 90 && !escaped; n++) {
      v.speed = 0; v.vx = v.vz = 0;
      g.__tick(1, n % 30 === 0 ? 1 : 0);
      if (n % 120 === 0) {
        let cd = 1e9, nc = 0;
        for (const c of pol.cars) { if (c.role === 'leave' || c.role === 'dead') continue; nc++; cd = Math.min(cd, Math.hypot(c.x - p.x, c.z - p.z)); }
        trace.push([n, pol.stars, +(pol.heat.calm || 0).toFixed(1), nc, Math.round(cd), pol.pursuers, busted]);
      }
    }
    const d = g.turf.districtOf(p.x, p.z);
    const enc1 = g.progress.story.extra;
    g.__tick(40, 10); // the valet parks it on the next look at the bays (the player is far)
    const last = bays.length - 1;
    const c = H.craftAt('room6', last);
    return {
      escaped, seconds: +(n / 60).toFixed(1), district: d, encBefore: d ? enc0[d].enc : -1, encAfter: d ? enc1[d].enc : -1,
      trophies: g.progress.story.trophies.slice(), far: Math.round(Math.hypot(p.x - door.x, p.z - door.z)),
      bay: c ? { spec: c.spec.id, reward: c.reward, inBay: Math.hypot(c.x - bays[last].x, c.z - bays[last].z) < 0.5 } : null,
      trace, stars: pol.stars, cardShown: !!(g.story.resultOn),
    };
  });
  nums.escapedAtStars = log.escape.escaped;
  nums.escapeSeconds = log.escape.seconds;
  nums.escapeTurf = log.escape.encAfter - log.escape.encBefore;
  nums.trophies = log.escape.trophies.length;
  nums.trophy2 = log.escape.trophies.includes(2) ? 1 : 0;
  nums.trophyCardShown = log.escape.cardShown ? 1 : 0;
  nums.patrolCarInBay = log.escape.bay && log.escape.bay.spec === 'police' && log.escape.bay.reward === 'trophy-patrol' && log.escape.bay.inBay ? 1 : 0;

  // ---- 2. Fare Streak ----
  log.taxi = await page.evaluate(() => {
    const g = window.__rw, p = g.player, old = p.vehicle;
    const x = old.x, z = old.z, hd = old.heading;
    g.__home0 = { x, z, hd };
    g.exitVehicle();
    g.removeVehicle(old);
    const taxi = g.debug.spawnCar('taxi', x, z, hd);
    g.enterVehicle(taxi);
    g.__tick(20, 4);
    const btn = document.querySelector('.rw-touch');
    return { offer: g.sidejobs.offer, extraOn: btn ? btn.classList.contains('rw-extra-on') : false, caption: (document.querySelector('[data-action="extra"] .rw-face span') || {}).textContent || '' };
  });
  nums.extraOffersFares = log.taxi.offer === 'fare' && log.taxi.extraOn && log.taxi.caption === 'FARES' ? 1 : 0;
  await page.evaluate(() => { const g = window.__rw; g.input.press('extra'); g.__tick(1, 1); g.input.release('extra'); g.__tick(1, 1); });
  nums.fareStarted = (await page.evaluate(() => window.__rw.sidejobs.active)) === 'fare' ? 1 : 0;
  await h.steps(1, 1);
  await h.shot('fare-start');
  for (let k = 0; k < (skip || h.flags.only === 'shift' ? 0 : 400); k++) {
    const s = await page.evaluate(([n, dbg]) => {
      const g = window.__rw, S = g.sidejobs, v = g.player.vehicle;
      g.__side.tr = dbg ? [] : null;
      g.__fare(n);
      const o = { on: !!S.active, n: S.fare.n, t: +S.fare.t.toFixed(1), lim: S.fare.limit, d: Math.round(Math.hypot(S.drop.x - v.x, S.drop.z - v.z)), sp: +Math.abs(v.speed).toFixed(1) };
      if (dbg) { const r = g.objective && g.objective.route; o.tr = g.__side.tr; o.drop = [Math.round(S.drop.x), Math.round(S.drop.z)]; o.pts = r && r.ok ? Array.from({ length: r.n }, (_, i) => [Math.round(r.x[i]), Math.round(r.z[i])]) : []; }
      return o;
    }, [CHUNK, !!h.flags.debug]);
    if (h.flags.debug) console.log('fare', JSON.stringify(s));
    if (!s.on || s.n >= 3) break;
  }
  log.fare = await page.evaluate(() => {
    const g = window.__rw, S = g.sidejobs;
    return { fares: S.stats.fares, n: S.fare.n, on: !!S.active, best: g.progress.story.side.fare, clears: g.__side.clears, cleared: g.__side.cleared, uturns: g.__side.uturns, tipMeter: +S.fare.tip.toFixed(3) };
  });
  await h.shot('fare-3');
  await page.evaluate(() => window.__rw.sidejobs.quit());
  nums.faresInARow = log.fare.n;
  const tips = log.fare.fares.map((f) => f.tip);
  nums.tip1 = tips[0] || 0; nums.tip2 = tips[1] || 0; nums.tip3 = tips[2] || 0;
  nums.tipRising = tips.length >= 3 && tips[0] < tips[1] && tips[1] < tips[2] ? 1 : 0;
  nums.fareSecondsMax = log.fare.fares.length ? Math.max(...log.fare.fares.map((f) => f.t)) : 0;
  nums.fareBestSaved = log.fare.best;
  nums.fareTrafficClears = log.fare.clears;
  nums.fareUTurns = log.fare.uturns;

  // ---- 3. Night Shift, started from the phone's Odd jobs row ----
  await page.evaluate(() => {
    const g = window.__rw, p = g.player, old = p.vehicle;
    g.progress.settings.police = false;
    // Back where the drive began (the same start for the shift whatever the fares did).
    const { x, z, hd } = g.__home0;
    g.exitVehicle();
    g.removeVehicle(old);
    if (g.traffic && g.traffic.clearNear) g.traffic.clearNear(x, z, 30);
    const car = g.debug.spawnCar('police', x, z, hd);
    g.enterVehicle(car);
    g.__tick(20, 4);
    g.phone.open();
    g.phone.app('jobs');
  });
  log.phone = await page.evaluate(() => ({
    heads: [...document.querySelectorAll('.rw-ph-body .rw-ph-h')].map((e) => e.textContent),
    contacts: document.querySelectorAll('.rw-ph-row[data-contact]').length,
    side: [...document.querySelectorAll('.rw-ph-row[data-side]')].map((e) => e.dataset.side),
    jobs: document.querySelectorAll('.rw-ph-row[data-job]').length,
  }));
  await h.shot('phone-jobs');
  nums.phoneGroups = log.phone.heads.slice(0, 2).join(', ') === 'Contacts, Odd jobs' ? 1 : 0;
  nums.phoneContactRows = log.phone.contacts;
  nums.phoneSideRows = log.phone.side.length;
  nums.phoneOddJobRows = log.phone.jobs;
  await page.click('.rw-ph-row[data-side="shift"] .rw-ph-start');
  await h.steps(1, 1);
  nums.shiftStarted = (await page.evaluate(() => window.__rw.sidejobs.active)) === 'shift' ? 1 : 0;
  let pictured = false;
  for (let k = 0; k < (skip || h.flags.only === 'fare' ? 0 : 300); k++) {
    const s = await page.evaluate((n) => { window.__rw.__shift(n); const S = window.__rw.sidejobs; return { on: !!S.active, n: S.shift.n, t: +S.shift.t.toFixed(1), rams: S.rams, sp: S.target ? +Math.abs(S.target.speed).toFixed(1) : -1, me: +Math.abs(window.__rw.player.vehicle.speed).toFixed(1), d: S.target ? Math.hypot(S.target.x - window.__rw.player.x, S.target.z - window.__rw.player.z) : -1 }; }, CHUNK);
    if (h.flags.debug) console.log('shift', JSON.stringify(s));
    if (!pictured && s.d > 0 && s.d < 30) { pictured = true; await h.shot('shift-chase'); }
    if (!s.on || s.n >= 2) break;
  }
  log.shift = await page.evaluate(() => {
    const g = window.__rw, S = g.sidejobs;
    return { cars: S.stats.cars, n: S.shift.n, on: !!S.active, best: g.progress.story.side.shift, why: S.stats.why, cleared: g.__side.cleared };
  });
  await page.evaluate(() => { const g = window.__rw; g.sidejobs.quit(); g.progress.settings.police = true; });
  nums.shiftCarsStopped = log.shift.n;
  nums.shiftSecondsMax = log.shift.cars.length ? Math.max(...log.shift.cars.map((c) => c.t)) : 0;
  nums.shiftRams = log.shift.cars.reduce((a, c) => a + c.rams, 0);
  nums.shiftBestSaved = log.shift.best;
  nums.trafficCleared = log.shift.cleared; // the moving cars the script driver took away (both drives)

  // The view of the bays from the lane behind them.
  const start = await page.evaluate(() => {
    const g = window.__rw, s = g.safehouses.places.room6.start, b = g.safehouses.places.room6.bays[0];
    if (g.traffic && g.traffic.clearNear) g.traffic.clearNear(b.x, b.z, 60);
    return s;
  });
  await h.at(start.x - Math.cos(start.heading) * 22, start.z - Math.sin(start.heading) * 22, start.heading);
  await h.steps(10, 2);
  await h.shot('trophy-bay');
  const b = await h.budget();
  nums.calls = b.calls; nums.triangles = b.triangles; nums.programs = b.programs;
  nums.patrolCarStillInBay = await page.evaluate(() => {
    const H = window.__rw.safehouses, last = H.places.room6.bays.length - 1, c = H.craftAt('room6', last);
    return c && c.reward === 'trophy-patrol' ? 1 : 0;
  });
  nums.pageErrors = h.errors.length;

  const pass = nums.extraOffersFares === 1 && nums.fareStarted === 1 && nums.faresInARow >= 3 && nums.tipRising === 1 && nums.fareBestSaved >= 3
    && nums.phoneGroups === 1 && nums.phoneSideRows === 2 && nums.shiftStarted === 1 && nums.shiftCarsStopped >= 2 && nums.shiftBestSaved >= 2
    && nums.escapedAtStars === 2 && nums.escapeTurf === 4 && nums.trophies === 1 && nums.trophy2 === 1 && nums.patrolCarInBay === 1 && nums.patrolCarStillInBay === 1
    && nums.calls <= MAX_CALLS && nums.triangles <= MAX_TRIANGLES && nums.programs <= MAX_PROGRAMS && h.errors.length === 0;
  if (!pass || h.flags.debug) console.log('play-side:', JSON.stringify({ log, errors: h.errors.slice(0, 5) }));
  return { numbers: nums, pass };
}
