// Police chase from real crimes (owner, live 0.19.0: "Police don't chase
// you"). Run: node scripts/seen.mjs scripts/chase-crimes.mjs [--no-build]
// Kept out of scripts/seen (not a gate item): the drive after each crime is
// a bot in live traffic, so single runs vary; read the numbers, not PASS.
// In the running game on South Beach, from a fresh start (the guided intro
// on, as a new player has it) with traffic and people about, the player
// commits one crime at a time, in view of traffic: rams a car, runs into a
// pedestrian, shoots, steals a car with a driver in it, speeds past a patrol
// car, destroys a car. Then drives off along the streets at about 30 mph.
// Nothing is held: the heat is the game's own. Measured for each crime over
// `seconds` (90, --quick 45):
//   - the seconds until the first star and the highest level reached;
//   - police cars spawned on the chase, the nearest one's distance each
//     second, the seconds until one is within 60 m and the share of time
//     one is within 60 m;
//   - the siren while chasing and after the stars are gone.
// Thresholds (the brief): a star within 3 s of each crime; a unit within
// 60 m within 25 s of the star; within 60 m at least 40 percent of the
// time while wanted; the siren on while wanted, off at no stars. The
// 'escape' row rams, then flees at 60 mph until no unit is within 120 m for
// 3 s, and must get away within the run. 'steal' is judged only with
// --strict (a civilian carjack is pinned small, test/carjack.test.js).
// --crimes=ram,ped,... picks some; --seconds=90.
export const item = 'chase';
// The same play on any machine: the city stream's draw-time work counted, not timed (scripts/seen.mjs).
export const fixedWork = true;

const STAR_MAX = 3, CONTACT_MAX = 25, SHARE_MIN = 0.4;
const CRIMES = ['ram', 'ped', 'shoot', 'steal', 'speed', 'destroy', 'escape'];

function pageSetup() {
  const g = window.__rw, city = g.city, N = city.nodes, E = city.edges;
  const adj = N.map(() => []);
  for (const e of E) { adj[e.a].push(e); adj[e.b].push(e); }
  const S = (window.__ch = { route: [], ri: 0, src: g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false, moveX: 0, moveY: 0 }), sirenEvents: [] });
  g.events.on('siren', (on) => { if (on === true || on === false) S.sirenEvents.push([+g.time.toFixed(2), on]); });
  // Hard hits of the player's car (the ram rule's 6 m/s), on traffic and on police: what else raises the stars on the drive.
  S.rams = { traffic: 0, police: 0 };
  g.events.on('vehicleCrash', (a, b, strength) => {
    const pv = g.player.vehicle;
    if (!pv || !(strength >= 6)) return;
    const o = a === pv ? b : b === pv ? a : null;
    if (o && o.police) S.rams.police++;
    else if (o && o.traffic) S.rams.traffic++;
  });
  S.boomAt = -1;
  g.events.on('explosion', () => { if (S.boomAt < 0) S.boomAt = g.time; });
  // One step; the first star after a crime is timed here (the crime's own steps too).
  const step1 = () => {
    g.step(1 / 60);
    if (S.crimeAt >= 0 && S.starAt < 0 && g.police.heat.level > 0) S.starAt = g.time;
  };
  const run = (n, drawEvery = 60) => { for (let i = 0; i < n; i++) { step1(); if (drawEvery && i % drawEvery === 0) g.draw(1, 1 / 60); } };
  window.__chRun = run;
  // A route of `meters` along the streets from the car (straight on where it can, legal way).
  const routeFrom = (x, z, h, meters, seed) => {
    const at = city.streetAt(x, z);
    let e = E[at && at.edge >= 0 ? at.edge : 0];
    let from = Math.cos(h) * e.ux + Math.sin(h) * e.uz >= 0 ? e.a : e.b;
    if (e.oneway && from !== e.a) from = e.a;
    const pts = [];
    const seen = new Set();
    let total = 0, d0 = Math.max(0, Math.min(e.length, Math.hypot(x - N[from].x, z - N[from].z)));
    let k = seed;
    while (total < meters && seen.size < 400) {
      seen.add(e.id);
      const to = e.a === from ? e.b : e.a, a = N[from], b = N[to];
      const ux = (b.x - a.x) / e.length, uz = (b.z - a.z) / e.length;
      const lw = e.laneW || 3.3, ctr = e.center || 0;
      const sdiv = (e.off || 0) - e.width / 2 + 0.3 + (e.parkL || 0) + (e.lanesB || 0) * lw + ctr / 2;
      const fwd = e.a === from;
      const o = fwd ? sdiv + ctr / 2 + 0.5 * lw : -sdiv + ctr / 2 + 0.5 * lw;
      for (let d = d0 + 10; d < e.length - 4; d += 10) pts.push({ x: a.x + ux * d - uz * o, z: a.z + uz * d + ux * o, turn: false });
      total += e.length - d0; d0 = 0;
      let best = null, bs = -1e9;
      for (const q of adj[to]) {
        if (q === e || q.bridge || q.ped || q.causeway || q.length < 1) continue;
        if (q.oneway && q.b === to) continue;
        const far = N[q.a === to ? q.b : q.a];
        const dot = ((far.x - b.x) * ux + (far.z - b.z) * uz) / q.length;
        if (dot < -0.5) continue;
        k = (k * 1103515245 + 12345) % 2147483648;
        const s = dot * 2 + (k / 2147483648) * 2.5 - (seen.has(q.id) ? 8 : 0) + (q.length > 60 ? 0.5 : 0);
        if (s > bs) { bs = s; best = q; }
      }
      if (!best) break;
      if (pts.length) pts[pts.length - 1].turn = true;
      from = to; e = best;
    }
    return pts;
  };
  const ensureCar = () => {
    let v = g.player.vehicle;
    if (!v || v.kind !== 'car') {
      const w = g.player.walker;
      v = g.debug.spawnCar('sedan', w.x, w.z, w.heading || 0);
      g.enterVehicle(v);
    }
    return v;
  };
  // Drive the route at about `mph` for one step (the player's own controls).
  const driveStep = (mph) => {
    const v = g.player.vehicle, src = S.src;
    if (!v) return;
    while (S.ri < S.route.length && Math.hypot(S.route[S.ri].x - v.x, S.route[S.ri].z - v.z) < 7) S.ri++;
    if (S.ri >= S.route.length) { S.route = routeFrom(v.x, v.z, v.heading, 3000, S.seed = (S.seed || 7) + 13); S.ri = 0; }
    const p = S.route[S.ri];
    if (!p) return;
    let d = Math.atan2(p.z - v.z, p.x - v.x) - v.heading;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    src.steer = Math.max(-1, Math.min(1, d * 2.2));
    let target = mph * 0.44704;
    // Slow for a turn ahead, as a person does.
    for (let j = S.ri; j < Math.min(S.route.length, S.ri + 3); j++) if (S.route[j].turn) target = Math.min(target, 7);
    if (Math.abs(d) > 0.5) target = Math.min(target, 6);
    const sp = Math.abs(v.speed);
    // A car in the way ahead: slow behind it and steer past it, as a person
    // does (the stars here should come from the crime, not from a robot
    // driving into the back of every queue).
    const ch = Math.cos(v.heading), sh = Math.sin(v.heading), look = 6 + sp * 1.2;
    // Held behind a car that does not move for 1.5 s: round it at a crawl, to the left.
    if (S.bypass > 0) S.bypass -= 1 / 60;
    let held = false;
    for (const o of S.noAvoid || S.bypass > 0 ? [] : g.vehicles) {
      if (o === v || o.removed || (o.y || 0) > 3) continue;
      const rx = o.x - v.x, rz = o.z - v.z;
      if (rx * rx + rz * rz > (look + 6) * (look + 6)) continue;
      const lx = rx * ch + rz * sh, ly = -rx * sh + rz * ch;
      if (lx > 0 && lx < look && Math.abs(ly) < 2.4) {
        const ov = Math.max(0, (o.vx || 0) * ch + (o.vz || 0) * sh);
        target = Math.min(target, ov + Math.max(0, lx - 7) * 0.6);
        if (ov < 0.5 && lx < 12) held = true;
        if (lx < 14) src.steer = Math.max(-1, Math.min(1, src.steer + (ly > 0 ? -0.5 : 0.5)));
      }
    }
    S.heldT = held && sp < 1 ? (S.heldT || 0) + 1 / 60 : 0;
    if (S.heldT > 1.5) { S.bypass = 3; S.heldT = 0; }
    if (S.bypass > 0) { target = Math.min(target, 5); src.steer = Math.max(-1, Math.min(1, src.steer - (S.bypass > 1.5 ? 0.6 : -0.3))); }
    src.throttle = sp < target ? 1 : 0;
    src.brake = sp > target * 1.2 + 0.5 ? 1 : 0;
    // Stuck against something (a car across the way, a wall): back off a bit.
    S.stuck = sp < 1 && target > 2 ? (S.stuck || 0) + 1 / 60 : 0;
    if (S.stuck > 2.5) { src.throttle = 0; src.brake = 1; if (S.stuck > 4) S.stuck = 0; }
  };
  const release = () => { const s = S.src; s.steer = s.throttle = s.brake = 0; s.moveX = s.moveY = 0; s.handbrake = false; };
  const nearestOther = (pred, x, z, maxD) => {
    let best = null, bd = maxD;
    for (const o of g.vehicles) {
      if (o.removed || o === g.player.vehicle || !pred(o)) continue;
      const d = Math.hypot(o.x - x, o.z - z);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  };
  // Back to a calm start: the police off and on (no units, no stars), the
  // player in a car at a street spot with traffic about.
  window.__chReset = (spot) => {
    g.progress.settings.police = false;
    g.step(1 / 60);
    g.progress.settings.police = true;
    const v = ensureCar();
    v.x = v.px = spot.x; v.z = v.pz = spot.z; v.heading = v.pheading = spot.h; v.vx = v.vz = v.speed = 0;
    v.health = v.spec.health || 1000; v.wrecked = false;
    g.player.x = spot.x; g.player.z = spot.z;
    g.snapCam();
    release();
    run(60 * 6);
    S.route = routeFrom(v.x, v.z, v.heading, 3000, S.seed = (S.seed || 7) + 1);
    S.ri = 0;
    S.sirenEvents.length = 0;
    return { level: g.police.heat.level, units: g.police.cars.length };
  };
  // Commit a crime; returns a note. Ends with the player in a car.
  window.__chCrime = (kind) => {
    const v0 = g.player.vehicle;
    S.boomAt = -1;
    S.crimeAt = g.time;
    S.starAt = -1;
    S.actAt = -1; // the moment of the act itself (the hit, the fourth shot, the theft, the pass, the blast)
    const note = { kind };
    if (kind === 'ram' || kind === 'escape') {
      // Drive into the back of the nearest moving traffic car at ~45 mph.
      const o = nearestOther((o) => o.traffic && o.kind === 'car' && Math.abs(o.speed) > 2, v0.x, v0.z, 260) || nearestOther((o) => o.traffic && o.kind === 'car', v0.x, v0.z, 400);
      if (!o) return { kind, fail: 'no traffic' };
      const v = v0;
      v.x = v.px = o.x - Math.cos(o.heading) * 14; v.z = v.pz = o.z - Math.sin(o.heading) * 14; v.heading = v.pheading = o.heading;
      v.vx = Math.cos(o.heading) * 20; v.vz = Math.sin(o.heading) * 20; v.speed = 20;
      let hit = false;
      const off = g.events.on('vehicleCrash', (a, b) => { if ((a === v && b === o) || (b === v && a === o)) { hit = true; if (S.actAt < 0) S.actAt = g.time; } });
      for (let i = 0; i < 90 && !hit; i++) {
        let d = Math.atan2(o.z - v.z, o.x - v.x) - v.heading;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        S.src.steer = Math.max(-1, Math.min(1, d * 3)); S.src.throttle = 1; S.src.brake = 0;
        run(1, 0);
      }
      if (off) off();
      note.hit = hit;
    } else if (kind === 'ped') {
      const v = v0;
      const peds = g.peds.slots.map((s) => s.ped).filter((p) => p.active && p.life === 'ok' && city.surfaceAt(p.x, p.z) === 1 || (p.active && p.life === 'ok'));
      peds.sort((a, b) => Math.hypot(a.x - v.x, a.z - v.z) - Math.hypot(b.x - v.x, b.z - v.z));
      const ped = peds[0];
      if (!ped) return { kind, fail: 'no peds' };
      const h = Math.atan2(ped.z - v.z, ped.x - v.x);
      v.x = v.px = ped.x - Math.cos(h) * 9; v.z = v.pz = ped.z - Math.sin(h) * 9; v.heading = v.pheading = h;
      v.vx = Math.cos(h) * 16; v.vz = Math.sin(h) * 16; v.speed = 16;
      for (let i = 0; i < 90 && ped.life === 'ok'; i++) {
        let d = Math.atan2(ped.z - v.z, ped.x - v.x) - v.heading;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        S.src.steer = Math.max(-1, Math.min(1, d * 3)); S.src.throttle = 1; S.src.brake = 0;
        run(1, 0);
      }
      if (ped.life !== 'ok') S.actAt = g.time;
      note.pedLife = ped.life;
    } else if (kind === 'shoot' || kind === 'destroy') {
      // Out of the car, a few shots (at the ground ahead, or into a parked car till it blows).
      v0.vx = v0.vz = v0.speed = 0;
      g.exitVehicle();
      run(30, 0);
      const w = g.player.walker;
      let tgt = null;
      if (kind === 'destroy') {
        // A car at the curb ahead of the player's own (so traffic cannot take it away while it burns).
        const h0 = v0.heading;
        tgt = g.debug.spawnCar('sedan', v0.x + Math.cos(h0) * 12, v0.z + Math.sin(h0) * 12, h0);
        w.x = w.px = tgt.x - Math.sin(h0) * 9; w.z = w.pz = tgt.z + Math.cos(h0) * 9;
        // A rocket's worth: one blast from the player blows the car (the
        // lobber is bought in the shop; the hit is what counts here).
        g.combat.damage(tgt, (tgt.health || 1000) * 2 + 500, w, 'blast');
        // It burns, then blows: the player watches from 9 m (at most 12 s).
        for (let i = 0; i < 60 * 12 && S.boomAt < 0; i++) run(1, 0);
        note.wrecked = !!tgt.wrecked;
      }
      let shots = 0;
      const offS = g.events.on('shot', (e) => { if (e && e.shooter === w) shots++; });
      g.input.press('fire');
      // Four trigger pulls (docs/COMBAT.md: four witnessed shots are a star), or a car blown up.
      let t0 = -1;
      for (let i = 0; i < 60 * 12 && !tgt && shots < 4; i++) {
        if (shots > 0 && t0 < 0) t0 = g.time;
        const tx = tgt ? tgt.x : w.x + Math.cos(w.heading) * 12, tz = tgt ? tgt.z : w.z + Math.sin(w.heading) * 12;
        const dx = tx - w.x, dz = tz - w.z, dy = tgt ? -0.6 : -1.2, l = Math.hypot(dx, dy, dz) || 1;
        g.aim.dx = dx / l; g.aim.dy = dy / l; g.aim.dz = dz / l; g.aim.manual = true;
        w.heading = Math.atan2(dz, dx);
        run(1, 0);
      }
      if (shots >= 4) S.actAt = g.time;
      g.input.release('fire');
      if (offS) offS();
      note.shots = shots;
      note.shootS = t0 < 0 ? -1 : +(g.time - t0).toFixed(2);
      note.pointsNow = +g.police.heat.points.toFixed(2);
      note.levelNow = g.police.heat.level;
      g.aim.manual = false;
      run(30, 0);
      // Back into a car (the one left at the curb).
      const back = v0 && !v0.removed && !v0.wrecked ? v0 : null;
      if (back) { w.x = w.px = back.x - Math.sin(back.heading) * 2.2; w.z = w.pz = back.z + Math.cos(back.heading) * 2.2; }
      if (back) g.enterVehicle(back); else ensureCar();
    } else if (kind === 'steal') {
      // A car with a driver stopped at the curb ahead: walk up, ENTER, the driver is thrown out.
      v0.vx = v0.vz = v0.speed = 0;
      g.exitVehicle();
      run(30, 0);
      const w = g.player.walker;
      const h = v0.heading;
      const sx = v0.x + Math.cos(h) * 14, sz = v0.z + Math.sin(h) * 14;
      const car = g.debug.spawnOccupied('sports', sx, sz, h, 'civ');
      w.x = w.px = car.x - Math.sin(h) * 2.4 - Math.cos(h) * 1; w.z = w.pz = car.z + Math.cos(h) * 2.4 - Math.sin(h) * 1;
      w.heading = Math.atan2(car.z - w.z, car.x - w.x);
      run(2, 0);
      g.input.press('enter');
      run(1, 0);
      g.input.release('enter');
      for (let i = 0; i < 60 * 6 && g.player.vehicle !== car; i++) run(1, 0);
      note.stole = g.player.vehicle === car;
      if (note.stole) S.actAt = g.time;
      if (!note.stole) ensureCar();
    } else if (kind === 'speed') {
      // A patrol car: the player comes up behind it and passes at ~75 mph.
      const P = g.police;
      let pc = P.cars.find((c) => c.role === 'patrol');
      for (let i = 0; i < 60 * 40 && !pc; i++) { run(1, 0); pc = P.cars.find((c) => c.role === 'patrol'); }
      if (!pc) return { kind, fail: 'no patrol' };
      const v = v0;
      // From 70 m behind it, a lane to its left, straight past (no braking for it).
      v.x = v.px = pc.x - Math.cos(pc.heading) * 70 + Math.sin(pc.heading) * 3.2; v.z = v.pz = pc.z - Math.sin(pc.heading) * 70 - Math.cos(pc.heading) * 3.2; v.heading = v.pheading = pc.heading;
      S.noAvoid = true;
      S.route = routeFrom(v.x, v.z, v.heading, 3000, 5); S.ri = 0;
      v.vx = Math.cos(v.heading) * 30; v.vz = Math.sin(v.heading) * 30; v.speed = 30;
      let dmin = Infinity;
      for (let i = 0; i < 60 * 3; i++) {
        S.src.steer = 0; S.src.throttle = Math.abs(v.speed) < 33 ? 1 : 0; S.src.brake = 0; run(1, 0);
        const d = Math.hypot(pc.x - v.x, pc.z - v.z);
        if (d < dmin) { dmin = d; S.actAt = g.time; }
      }
      S.noAvoid = false;
      note.patrolD = +dmin.toFixed(0);
    }
    release();
    const v = g.player.vehicle;
    if (v) { S.route = routeFrom(v.x, v.z, v.heading, 3000, S.seed = (S.seed || 7) + 3); S.ri = 0; }
    note.level = g.police.heat.level;
    note.points = +g.police.heat.points.toFixed(2);
    return note;
  };
  // Drive on for `seconds`, sampling each second.
  // 'escape': after the ram, flee at 60 mph, then pull over and lie low.
  window.__chMeasure = (seconds, mph, trace, flee) => {
    S.trace = trace ? [] : null;
    S.hide = false;
    S.clearT = 0;
    let escapedAt = -1, busts = 0;
    const offE = g.events.on('policeEscaped', () => { if (escapedAt < 0) escapedAt = g.time; });
    const offB = g.events.on('busted', () => { busts++; });
    const P = g.police, out = { t: [], level: [], near: [], units: [], siren: [] };
    S.rams.traffic = S.rams.police = 0;
    let spawned = new Set(), firstStar = -1, contact = -1, within = 0, wanted = 0, sirenWrong = 0, sirenRight = 0;
    let maxLevel = 0;
    for (let k = 0; k < seconds * 60; k++) {
      // (Stopped with the handbrake: the brake pedal on a stopped car backs it up.)
      // Fled far enough (no unit within 120 m for 3 s, or a minute on): pull up and lie low.
      if (flee && !S.hide) {
        let nb = Infinity;
        for (const c of P.cars) if (!c.removed && c.police && c.role !== 'leave') nb = Math.min(nb, Math.hypot(c.x - g.player.x, c.z - g.player.z));
        S.clearT = nb > 120 ? (S.clearT || 0) + 1 / 60 : 0;
        if (S.clearT > 3 || k > 60 * 60) S.hide = true;
      }
      if (flee && S.hide) { const s0 = S.src; s0.steer = 0; s0.throttle = 0; s0.brake = 0; s0.handbrake = true; } else { S.src.handbrake = false; driveStep(flee ? 60 : mph); }
      step1();
      if (k % 60 === 0) g.draw(1, 1 / 60);
      const p = g.player, lv = P.heat.level;
      if (lv > maxLevel) maxLevel = lv;
      if (lv > 0 && firstStar < 0) firstStar = g.time;
      let best = Infinity, units = 0, bc = null;
      for (const c of P.cars) {
        if (c.removed || !c.police) continue;
        if (c.role === 'chase' || c.role === 'out' || c.role === 'stage' || c.role === 'block' || c.role === 'blockOut') {
          spawned.add(c); units++;
          const d = Math.hypot(c.x - p.x, c.z - p.z);
          if (d < best) { best = d; bc = c; }
        }
      }
      if (S.trace && k % 60 === 0) {
        const cop = bc && bc.cop, E = cop && city.edges[cop.e];
        S.trace.push(`${(k / 60).toFixed(0)} L${lv} d${best.toFixed(0)} unseen${P.heat.unseen.toFixed(1)} flee${(P.heat.flee || 0).toFixed(1)} pv${g.player.vehicle ? g.player.vehicle.speed.toFixed(1) : '-'}` +
          (bc ? ` ${bc.role} sp${bc.speed.toFixed(1)} st${cop ? cop.state : '-'} ${E ? E.name + (E.oneway ? '(1w)' : '') : ''} gap${cop && Number.isFinite(cop.obsGap) ? cop.obsGap.toFixed(0) : '-'} vt${cop ? cop.targetSpeed.toFixed(1) : '-'} meet${cop ? +cop.meet : '-'} prog${(bc.progT || 0).toFixed(1)}` +
          (cop && cop.obsCar ? ` ob:${cop.obsCar === g.player.vehicle ? 'player' : cop.obsCar.police ? 'police:' + cop.obsCar.role : cop.obsCar.parked ? 'parked' : cop.obsCar.traffic ? 'traffic' : 'other'} obsp${(cop.obsCar.speed || 0).toFixed(1)} obm${cop.obsCar.ai ? cop.obsCar.ai.mode + '/' + (cop.obsCar.ai.yieldT !== undefined ? cop.obsCar.ai.yieldT : '') : ''} lanes${E ? E.lanesF + '/' + E.lanesB : ''}` : '') : ''));
      }
      if (lv > 0) {
        wanted++;
        if (best < 60) { within++; if (contact < 0) contact = g.time; }
      }
      const anySiren = P.cars.some((c) => c.siren);
      if (lv > 0 && units > 0) { if (anySiren) sirenRight++; else sirenWrong++; }
      if (lv === 0 && P.cars.some((c) => c.siren)) sirenWrong++;
      if (k % 60 === 59) {
        out.t.push(k / 60 + 1 / 60); out.level.push(lv); out.near.push(best === Infinity ? -1 : Math.round(best)); out.units.push(units);
      }
    }
    // Destroyed: the act is the blast that ends the car (it burns first).
    if (offE) offE();
    if (offB) offB();
    const act = S.boomAt >= 0 ? S.boomAt : S.actAt;
    const star = S.starAt;
    return {
      act: act >= 0 ? +(act - S.crimeAt).toFixed(2) : -1,
      starAfterAct: act < 0 ? 999 : star < 0 ? 999 : +Math.max(0, star - act).toFixed(2),
      contactAfterStar: star < 0 || contact < 0 ? 999 : +Math.max(0, contact - star).toFixed(2),
      maxLevel, endLevel: P.heat.level, spawned: spawned.size, contact, within: wanted ? +(within / wanted).toFixed(2) : 0,
      wantedS: +(wanted / 60).toFixed(1), sirenWrong, sirenRight, near: out.near, level: out.level,
      ramsTraffic: S.rams.traffic, ramsPolice: S.rams.police, trace: S.trace,
      busts,
      escapedAfterStar: escapedAt < 0 || star < 0 ? 999 : +(escapedAt - star).toFixed(1),
    };
  };
}

export async function run(h) {
  const seconds = Number(h.flags.seconds) || (h.quick ? 45 : 90);
  const crimes = h.flags.crimes ? String(h.flags.crimes).split(',') : CRIMES;
  const mph = Number(h.flags.mph) || 30;
  await h.page.evaluate(pageSetup);
  // A fresh game (the guided intro on, as a new player has it), past the quiet first minute.
  await h.page.evaluate(() => {
    const g = window.__rw;
    g.session.startFresh();
    window.__chRun(60 * 62, 120);
  });
  if (h.flags['intro-done']) await h.page.evaluate(() => { const t = window.__rw.systems.find((s) => s && s.name === 'tutorial'); if (t) t.skip(); });
  const spot = await h.page.evaluate(() => { const v = window.__rw.player.vehicle; return { x: v.x, z: v.z, h: v.heading }; });
  const rows = [];
  for (const kind of crimes) {
    await h.page.evaluate((s) => window.__chReset(s), spot);
    const note = await h.page.evaluate((k) => window.__chCrime(k), kind);
    const m = await h.page.evaluate(([s, mph, tr, k]) => window.__chMeasure(s, mph, tr, k === 'escape'), [seconds, mph, !!h.flags.trace, kind]);
    const row = { kind, ...note, ...m };
    rows.push(row);
    console.log(JSON.stringify({ ...row, near: undefined, level: undefined, trace: undefined }));
    if (m.trace) console.log(m.trace.join('\n'));
    console.log('   near', JSON.stringify(m.near));
    console.log('   level', m.level.join(''));
  }
  const numbers = {};
  let pass = true;
  for (const r of rows) {
    numbers[`${r.kind}StarAfterAct`] = r.starAfterAct;
    numbers[`${r.kind}MaxLevel`] = r.maxLevel;
    numbers[`${r.kind}Units`] = r.spawned;
    numbers[`${r.kind}ContactAfterStar`] = r.contactAfterStar;
    numbers[`${r.kind}Within60`] = r.within;
    numbers[`${r.kind}WantedS`] = r.wantedS;
    numbers[`${r.kind}SirenWrong`] = r.sirenWrong;
    numbers[`${r.kind}RamsTraffic`] = r.ramsTraffic;
    numbers[`${r.kind}RamsPolice`] = r.ramsPolice;
    numbers[`${r.kind}EscapedAfterStar`] = r.escapedAfterStar;
    // The getaway: fled at 60 mph, then lay low; it must end in an escape.
    const ok = r.kind === 'escape' ? r.starAfterAct <= STAR_MAX && r.escapedAfterStar <= seconds && r.sirenWrong === 0
      : r.starAfterAct <= STAR_MAX && r.contactAfterStar <= CONTACT_MAX && r.within >= SHARE_MIN && r.sirenWrong === 0;
    // Stealing a civilian's car is pinned as a small crime on its own
    // (test/carjack.test.js: under 0.5 of a star with civilians about):
    // reported, not judged here (docs/STATUS.md).
    if (!ok && !(r.kind === 'steal' && !h.flags.strict)) pass = false;
  }
  return { numbers, pass };
}
