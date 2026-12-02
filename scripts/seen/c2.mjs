// C2 Traffic and siren (docs/DESIGN_SB.md section 3): the proof in the running
// game. Run: npm run seen -- c2   (South Beach is the default map)
//   - the siren drive: the player in a police car with the siren on drives
//     Washington Avenue 5th to 17th Street (and back, 17th to 5th, until at
//     least 20 cars were met) at 35 mph through the game's own traffic. Every
//     car ahead of the player in its lane or the next (within 80 m, same
//     direction) is followed; when the player is first within 15 m of it,
//     does it stand (under 1 m/s) and sit right of its lane's center line
//     (it pulled over)? Share of cars that did, before and after;
//   - mean traffic speed per avenue on free road against its limit;
//   - red light runs (a car crossing its stop line at speed on red);
//   - the queue at a red light and the cars pulled over (pictures).
// --quick: one pass north only, fewer pictures.
import { routes } from './a1.mjs';

export const item = 'c2';
const MIN_CARS = 20;

// In the page: the siren drive along one route. Returns the per-car records.
const SIREN_DRIVE = ([route, mph, maxS, drawEvery, shotAt, trace, base]) => {
  window.__c2trace = !!trace;
  const g = window.__rw, v = g.player.vehicle;
  const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
  const pts = route.pts, n = pts.length;
  const target = mph * 0.44704;
  const rec = new Map();
  const cars = g.traffic.cars;
  let backT = 0, shiftBack = 0, shift = base, blockedS = 0, staged = 0, k = 0, steps = 0, maxAlive = 0, maxNear = 0;
  const out = [];
  const shots = [];
  // The drive is at heat 0: street event gates are shut while it runs. Washington
  // Avenue has a 'Lose them' gate near 12th Street; driven through, it started a
  // heat 3 chase mid-drive (160 s in), and how long that chase lasted decided the
  // traffic met in the later passes (the share went 0.91 to 0.78 with the police
  // rounds 4 and 5 for that reason only). Any heat during the drive fails the proof.
  const se = g.streetEvents || null;
  const gates = se && Array.isArray(se.list) ? se.list.splice(0) : [];
  let heatMax = 0, heatWhy = '';
  // What the drive ran into (heat comes from a ram or startled pedestrians) and what held it up.
  const crashes = [], stalls = new Map(), path = [];
  const evs = g.events;
  const onCrash = (a, b, strength) => {
    const o = a === v ? b : b === v ? a : null;
    if (!o || crashes.length > 40) return;
    const fx = Math.cos(v.heading), fz = Math.sin(v.heading), rx = o.x - v.x, rz = o.z - v.z;
    crashes.push({ t: +(g.time || 0).toFixed(1), id: o.id, str: +(+strength).toFixed(1), sp: +v.speed.toFixed(1), osp: +(o.speed || 0).toFixed(1), along: +(rx * fx + rz * fz).toFixed(1), lat: +(-rx * fz + rz * fx).toFixed(1), y: o.ai && o.ai.yld && o.ai.yld.on ? 1 : 0, box: o.ai && o.ai.inJunction ? 1 : 0, mode: o.ai ? o.ai.mode : -1, off: o.ai ? +(o.ai.offset || 0).toFixed(1) : 0, dlat: o.ai ? +(o.ai.lat || 0).toFixed(1) : 0, shift, pl: 0, police: o.police ? 1 : 0, pos: [Math.round(v.x), Math.round(v.z)] });
  };
  const onPed = () => { if (crashes.length < 40 && Math.abs(v.speed) > 4) crashes.push({ t: +(g.time || 0).toFixed(1), ped: 1, sp: +v.speed.toFixed(1) }); };
  const offs = evs && evs.on ? [evs.on('vehicleCrash', onCrash), evs.on('pedStartled', onPed)] : [];
  while (k < n - 2 && steps < maxS * 60) {
    const fx = Math.cos(v.heading), fz = Math.sin(v.heading);
    while (k < n - 1 && Math.hypot(pts[k].x - v.x, pts[k].z - v.z) < 25 && ((pts[k].x - v.x) * fx + (pts[k].z - v.z) * fz < 2)) k++; // (not past points far off: a car turned round by a bump)
    const aim0 = pts[Math.min(k + 3, n - 1)], aim1 = pts[Math.min(k + 4, n - 1)];
    const al = Math.hypot(aim1.x - aim0.x, aim1.z - aim0.z) || 1;
    const aim = { x: aim0.x + ((aim1.z - aim0.z) / al) * shift, z: aim0.z - ((aim1.x - aim0.x) / al) * shift };
    let d = Math.atan2(aim.z - v.z, aim.x - v.x) - v.heading;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const sp = Math.abs(v.speed || 0);
    let tgt = target, lim = null;
    // The player's own offset right of the route line, and slow while moving over to the shifted line.
    const q0 = pts[Math.max(0, k - 1)], q1 = pts[Math.min(n - 1, Math.max(1, k))], ql = Math.hypot(q1.x - q0.x, q1.z - q0.z) || 1;
    const pl = -((v.x - q0.x) * (q1.z - q0.z) - (v.z - q0.z) * (q1.x - q0.x)) / ql;
    if (Math.abs(pl + shift) > 1) tgt = Math.min(tgt, 4);
    // Washington Avenue carries a few cars at a time (the cap is for the whole
    // ring): every 3 s, if fewer than 3 drive ahead, the game's own stageAhead
    // puts ordinary drivers 140 to 200 m on, released at once (no steady mode).
    if (steps % 180 === 0) {
      let ahead = 0;
      for (let c = 0; c < cars.length; c++) {
        const o = cars[c], rx = o.x - v.x, rz = o.z - v.z, al = rx * fx + rz * fz, la = -rx * fz + rz * fx;
        if (al > 0 && al < 230 && Math.abs(la) < 5 && Math.cos(o.heading) * fx + Math.sin(o.heading) * fz > 0.5) ahead++;
      }
      if (ahead < 5) {
        g.traffic.stageAhead(v.x, v.z, fx, fz, [120, 135, 150, 165, 180, 195, 210, 225], 10);
        for (let c = 0; c < cars.length; c++) if (cars[c].staged && cars[c].ai && cars[c].ai.steady) { cars[c].ai.steady = false; staged++; }
      }
    }
    if (cars.length > maxAlive) maxAlive = cars.length;
    let nearN = 0;
    for (let c = 0; c < cars.length; c++) {
      const o = cars[c];
      if (!o || o.removed || !o.ai) continue;
      const rx = o.x - v.x, rz = o.z - v.z, along = rx * fx + rz * fz, lat = -rx * fz + rz * fx;
      if (Math.hypot(rx, rz) < 100) nearN++;
      const dot = Math.cos(o.heading) * fx + Math.sin(o.heading) * fz;
      // The car ahead in the lane: never closer than 6 m of gap (no ramming).
      // The car ahead: 4 m of gap on the line it steers for (its lane, or the next one to the
      // left once held up), 1 m from where it is while it moves over (a player steers round).
      // (A car's offset from the route line is pl + lat: the line it steers for was read as
      // lat + shift - pl, which on that line is two lanes left, and while changing lanes it
      // took the lane it was leaving for the one it steered for and stood behind that car.)
      if (along > 0 && along < 30 && dot > 0.5 && (Math.abs(lat) < (o.spec.width + v.spec.width) / 2 + 0.15 || Math.abs(lat + pl + shift) < 2.2)) tgt = Math.min(tgt, Math.sqrt(2 * 5 * Math.max(0, along - o.spec.length / 2 - v.spec.length / 2 - (Math.abs(lat + pl + shift) < 2.2 ? 4 : 1))));
      if (tgt < target - 0.01 && !lim && along > 0 && along < 30 && dot > 0.5) lim = o;
      if (dot > 0.5 && Math.abs(lat) < 6.5 && along > 0 && along < 80 && !o.ai.dead) {
        let r = rec.get(o.id);
        if (!r) {
          r = { id: o.id, done: false, spd80: +Math.abs(o.speed).toFixed(1), mps0: +Math.abs(o.speed).toFixed(1), body: o.spec.body, at80: [Math.round(o.x), Math.round(o.z)], injunction: false };
          rec.set(o.id, r);
        }
      }
      const r = rec.get(o.id);
      if (r && !r.done && steps % 20 === 0 && window.__c2trace) (r.tr = r.tr || []).push([steps / 60 | 0, Math.round(along), +o.speed.toFixed(1), +(o.ai.stopS - o.ai.s - o.spec.length / 2).toFixed(0), +o.ai.targetSpeed.toFixed(1), o.ai.yld.on ? 1 : 0, +o.ai.yld.hold.toFixed(1), o.ai.inJunction ? 1 : 0, +o.ai.offset.toFixed(1), o.ai.t1, +(o.ai.s - o.ai.cum[1]).toFixed(0), +(o.ai.cum[14] - o.ai.s).toFixed(0), o.ai.obsGap < 1e3 ? +o.ai.obsGap.toFixed(1) : -1, o.ai.obsVeh ? o.ai.obsVeh.id : -1, +(o.ai.lat || 0).toFixed(1), +o.ai.yShift.toFixed(1), o.ai.l0].join(','));
      if (r && !r.done) {
        if (o.ai.yld && o.ai.yld.on && r.onAt === undefined) r.onAt = Math.round(along);
        if (r.onAt !== undefined && r.stopAt === undefined && Math.abs(o.speed) < 1) r.stopAt = Math.round(along);
      }
      if (r && !r.done) {
        const dist = Math.hypot(rx, rz);
        if (dist <= 15 || (along < -2 && r.seen)) {
          r.done = true;
          r.dist = +dist.toFixed(1);
          r.speed = +Math.abs(o.speed).toFixed(2);
          r.right = +(o.ai.lat || 0).toFixed(2);
          r.lat = +lat.toFixed(1);
          r.on = !!(o.ai.yld && o.ai.yld.on);
          r.stopped = Math.abs(o.speed) < 1;
          r.moved = Math.abs(o.speed) >= 1;
          r.inBox = !!o.ai.inJunction;
          r.t = +(g.time || 0).toFixed(1);
          r.dl = +(o.ai.stopS - o.ai.s - o.spec.length / 2).toFixed(1);
          r.yShift = +(o.ai.yShift || 0).toFixed(2);
          r.offset = +(o.ai.offset || 0).toFixed(2);
          r.mode = o.ai.mode;
          r.hold = +(o.ai.yld ? o.ai.yld.hold : 0).toFixed(1);
          r.l0 = o.ai.l0;
          r.t1 = o.ai.t1;
          r.pos = [Math.round(o.x), Math.round(o.z)];
          if (shotAt && dist <= 15 && r.stopped && shots.length < 1) shots.push(r.id);
        }
        r.seen = true;
      }
    }
    if (nearN > maxNear) maxNear = nearN;
    // Anything else in the lane ahead (police units, which are not in the traffic list): a player
    // sees those too. (The drive only looked at traffic cars and rammed a patrol car standing in
    // its lane at 15.6 m/s, heat 1 at 115 s.)
    const all = g.vehicles || [];
    for (let c = 0; c < all.length; c++) {
      const o = all[c];
      if (!o || o === v || o.removed || o.traffic || o.kind !== 'car' || !o.spec || (o.y || 0) > 2.5) continue;
      const rx = o.x - v.x, rz = o.z - v.z, along = rx * fx + rz * fz, lat = -rx * fz + rz * fx;
      if (!(along > 0 && along < 30)) continue;
      const ch = Math.abs(Math.cos(o.heading) * fx + Math.sin(o.heading) * fz), sh = Math.sqrt(Math.max(0, 1 - ch * ch));
      const oHalfL = (ch * o.spec.length + sh * o.spec.width) / 2, oHalfW = (sh * o.spec.length + ch * o.spec.width) / 2;
      // (Where it is, not the line it steers for: parked cars beside the curb lane held it for good.)
      if (Math.abs(lat) < oHalfW + v.spec.width / 2 + 0.15) {
        const lim2 = Math.sqrt(2 * 5 * Math.max(0, along - oHalfL - v.spec.length / 2 - 3));
        if (lim2 < tgt) { tgt = lim2; lim = o; }
      }
    }
    if (sp < 3) {
      const key = lim ? lim.id : -1;
      let st = stalls.get(key);
      if (!st) { st = { id: key, s: 0, t0: +(g.time || 0).toFixed(1), pos: [Math.round(v.x), Math.round(v.z)], shift, snap: lim && lim.ai ? [+lim.speed.toFixed(1), lim.ai.yld.on ? 1 : 0, lim.ai.mode, lim.ai.inJunction ? 1 : 0, +(lim.ai.lat || 0).toFixed(1), +(lim.ai.stopS - lim.ai.s - lim.spec.length / 2).toFixed(0), lim.ai.t1, lim.police ? 1 : 0, lim.ai.steady ? 1 : 0] : null }; stalls.set(key, st); }
      st.s += 1 / 60;
    }
    // Blocked by a standing car in the lane: take the next lane to the left (as a player does), back after 40 m.
    if (sp < 1 && tgt < 0.5) blockedS += 1 / 60; else if (sp > 4) blockedS = 0;
    // Held up: the other lane (from the left lane, the right one; from the right, the left
    // and then the one beyond), back to its own lane 60 m on.
    // (Backing off a car length first when nose to tail with the car ahead, as a player does.)
    if (blockedS > 3 && shift === base) { shift = base > 0 ? 0 : 3.3; backT = 1.2; }
    else if (blockedS > 9 && base === 0 && shift < 6.6) shift = 6.6;
    if (shift !== base && sp > 8 && blockedS === 0) { shiftBack += sp / 60; if (shiftBack > 60) { shift = base; shiftBack = 0; } }
    src.steer = Math.max(-1, Math.min(1, d * 2.2));
    const err = tgt - sp;
    src.throttle = err > 0 ? Math.min(1, err * 0.6) : 0;
    src.brake = err < -0.3 ? Math.min(1, -err * 0.5) : 0;
    // Rolling backwards (after backing off a car length): the brake pedal is reverse at a
    // standstill, so holding it to slow down drove the car backwards at up to 10 m/s into
    // the sidewalk (heat from startled pedestrians at 294 s). Forward throttle stops it.
    if (backT <= 0 && (v.speed || 0) < -0.2) { src.brake = 0; src.throttle = Math.min(1, -(v.speed || 0) * 0.5 + 0.2); }
    if (sp < 0.3 && err <= 0.3) src.brake = 0;
    if (steps % 120 === 0 && (sp < 3 || (v.speed || 0) < 0) && path.length < 400) path.push([Math.round(g.time || 0), Math.round(v.x), Math.round(v.z), +(v.speed || 0).toFixed(1), +tgt.toFixed(1), shift, +blockedS.toFixed(1), k, lim ? lim.id : -1].join(','));
    if (backT > 0) { backT -= 1 / 60; src.throttle = 0; src.brake = 0.6; src.steer = 0; blockedS = 0; }
    g.__tick(1, steps % drawEvery === 0 ? 1 : 0, false);
    if (g.police && g.police.heat && g.police.heat.level > heatMax) {
      if (!heatMax) heatWhy = (se && se.run && se.run.on && se.run.ev ? 'event ' + se.run.ev.tpl : 'no event') + ' at ' + Math.round(g.time || 0) + ' s (' + Math.round(v.x) + ', ' + Math.round(v.z) + ')';
      heatMax = g.police.heat.level;
    }
    steps++;
  }
  for (const q of gates) se.list.push(q);
  for (const f of offs) if (typeof f === 'function') f();
  const stallList = [...stalls.values()].filter((q) => q.s > 2).sort((a, b) => b.s - a.s).slice(0, 12).map((q) => ({ ...q, s: +q.s.toFixed(1) }));
  src.steer = src.throttle = src.brake = 0;
  for (const r of rec.values()) if (r.done) out.push(r);
  return { path, crashes, stallList, heatMax, heatWhy, gatesShut: gates.length, staged, maxAlive, maxNear, recSize: rec.size, sample: cars.slice(0, 3).map((o) => [o.id, o.x | 0, o.z | 0, +o.heading.toFixed(2), +v.heading.toFixed(2), v.x | 0, v.z | 0]), recs: out, reached: k >= n - 2, seconds: +(steps / 60).toFixed(1), at: [Math.round(v.x), Math.round(v.z)] };
};


// Parked player, cars all round: free-road speed per street and red light
// runs. A car is free when nothing slows it (its target speed is its cruise
// speed: no car ahead, no line to stop at) and it is not in a junction.
const MEASURE = ([seconds, drawEvery]) => {
  const g = window.__rw, N = g.city.nodes, E = g.city.edges;
  const PL = { 80: [40, 4, 2, 28, 4, 2], 100: [56, 4, 2, 32, 4, 2] };
  const light = (n, hor, at) => {
    if (!n.signal || !n.plan) return 'green';
    const p = PL[n.plan], off = n.phase !== undefined ? n.phase : n.offset !== undefined ? n.offset : (n.sigC === undefined ? n.id : n.sigC) * 7;
    let t = ((at) + off) % n.plan;
    if (t < 0) t += n.plan;
    if (hor === n.mainH) return t < p[0] ? 'green' : t < p[0] + p[1] ? 'amber' : 'red';
    const u = t - (p[0] + p[1] + p[2]);
    return u >= 0 && u < p[3] ? 'green' : u >= p[3] && u < p[3] + p[4] ? 'amber' : 'red';
  };
  const src = g.input.addSource({ steer: 0, throttle: 0, brake: 1, handbrake: true });
  const cars = g.traffic.cars;
  const sums = {}, last = new Map(), hist = new Map();
  let runs = 0, crossings = 0;
  const runList = [];
  for (let i = 0; i < seconds * 60; i++) {
    g.__tick(1, i % drawEvery === 0 ? 1 : 0, false);
    for (let c = 0; c < cars.length; c++) {
      const o = cars[c], dr = o.ai;
      if (!dr || o.removed || dr.dead || dr.e0 < 0) continue;
      const e = E[dr.e0], T = N[dr.f1];
      const dl = dr.stopS - dr.s - o.spec.length / 2;
      const prev = last.get(o.id);
      last.set(o.id, dl);
      if (i % 6 === 0 && dl < 25 && dl > -1) { const q = hist.get(o.id) || []; q.push(dl.toFixed(1) + '@' + o.speed.toFixed(1) + ':' + dr.targetSpeed.toFixed(1) + (dr.sigDec !== undefined ? 's' + dr.sigDec : '')); if (q.length > 12) q.shift(); hist.set(o.id, q); }
      // Crossing the stop line this step, at speed.
      if (prev !== undefined && prev > 0 && dl <= 0 && o.speed > 1.5 && T.signal) {
        crossings++;
        // A run: it entered on red that had already shown for half a second (not a car caught by the change).
        if (light(T, e.horizontal, g.time || 0) === 'red' && light(T, e.horizontal, (g.time || 0) - 0.5) === 'red') { runs++; runList.push([o.id, Math.round(o.x), Math.round(o.z), +o.speed.toFixed(1), +(g.time || 0).toFixed(1), 't1=' + dr.t1, 'node=' + T.id, 'plan=' + T.plan, 'stopDone=' + dr.stopDone, 'steady=' + dr.steady, 'dl=' + dl.toFixed(1), 'prev=' + prev.toFixed(1), 'edge=' + e.name, 'sig=' + dr.sigDec, 'ov=' + (+dr.override).toFixed(1), 'vt=' + (+dr.targetSpeed).toFixed(1), 'gap=' + (+dr.obsGap).toFixed(1), 'mode=' + dr.mode, 'y=' + (dr.yld && dr.yld.on ? 1 : 0), 'thr=' + (+o.controls.throttle).toFixed(2), 'brk=' + (+o.controls.brake).toFixed(2), 'hb=' + o.controls.handbrake, 'hist=' + (hist.get(o.id) || []).join('|')]); }
      }
      if (!dr.inJunction && dr.targetSpeed > 0 && Math.abs(dr.lat) < 1.5 && o.speed > 0.5) {
        const cruise = (e.mph > 0 ? e.mph : 25) * 0.44704;
        // Free: its target is its cruise (the cruise is the limit times its own factor, so within 12 percent).
        if (dr.obsGap > 80 && dr.targetSpeed >= cruise * 0.88 && Math.abs(o.speed - dr.targetSpeed) < 1) {
          const k = e.name || e.cls;
          const q = sums[k] || (sums[k] = { n: 0, mph: 0, limit: e.mph, ok: 0 });
          q.n++; q.mph += o.speed * 2.23694; q.limit = e.mph;
        }
      }
    }
  }
  src.brake = 0; src.handbrake = false;
  const out = {};
  for (const k of Object.keys(sums)) if (sums[k].n > 20) out[k] = { samples: sums[k].n, meanMph: +(sums[k].mph / sums[k].n).toFixed(1), limit: sums[k].limit };
  return { speeds: out, crossings, runs, runList: runList.slice(0, 10), alive: cars.length };
};

// Put a police car under the player at (x, z) facing `heading`, siren as asked.
const PLACE_POLICE = ([x, z, heading, siren]) => {
  const g = window.__rw;
  const car = g.debug.spawnCar('police', x, z, heading);
  g.enterVehicle(car);
  car.siren = siren;
  car.speed = 0;
  car.x = car.px = x; car.z = car.pz = z; car.heading = car.pheading = heading;
  g.player.x = x; g.player.z = z;
  g.snapCam();
  const st = g.cityMesh && g.cityMesh.userData.stream;
  if (st) st.flush(g.camera);
  return car.id;
};


// The stopped bus (owner report, Ocean Drive): a city bus stands in the lane
// with its brake on; ordinary drivers are staged behind it and released. Is
// the lane clear of them after `seconds`? Returns, per car, its distance
// behind the bus (negative: still behind) at the end and the mode it is in.
const BUS_PROBE = ([bx, bz, heading, fx, fz, seconds]) => {
  const g = window.__rw;
  const bus = g.debug.spawnOccupied('citybus', bx, bz, heading);
  bus.x = bus.px = bx; bus.z = bus.pz = bz; bus.heading = bus.pheading = heading;
  const cars = g.traffic.cars;
  const before = new Set(cars);
  g.traffic.stageAhead(bx - fx * 110, bz - fz * 110, fx, fz, [0, 12, 24, 36, 48, 60, 72, 84], 8);
  const mine = [];
  for (const o of cars) if (!before.has(o) && o.ai) { o.ai.steady = false; mine.push(o); }
  const log = [];
  for (let t = 0; t < seconds; t += 10) {
    g.__tick(600, 0, false);
    log.push(mine.map((o) => [o.id, +((o.x - bus.x) * fx + (o.z - bus.z) * fz).toFixed(0), o.ai.mode, +o.speed.toFixed(1), o.ai.stuck ? 1 : 0, o.removed ? 1 : 0, +(o.ai.blockedTime || 0).toFixed(0)].join(':')).join(' '));
  }
  const res = mine.filter((o) => !o.removed).map((o) => ({ id: o.id, ahead: +((o.x - bus.x) * fx + (o.z - bus.z) * fz).toFixed(1), mode: o.ai.mode, stuck: !!o.ai.stuck, speed: +o.speed.toFixed(1) }));
  g.removeVehicle(bus);
  return { staged: mine.length, res, log };
};


// Pictures. PIC_STAGE puts ordinary drivers ahead of the player and releases
// them. PIC_DRIVE drives the police car (siren on) up behind them and stops
// when a car ahead in the lane or the next stands within `near` m (mode
// 'near'), or when the player is level with a standing car (mode 'level').
// QUEUE_WAIT parks the player and waits until three or more cars stand in a
// line ahead (a red light).
const PIC_STAGE = ([dists, speed]) => {
  const g = window.__rw, v = g.player.vehicle, fx = Math.cos(v.heading), fz = Math.sin(v.heading);
  const before = new Set(g.traffic.cars);
  g.traffic.stageAhead(v.x, v.z, fx, fz, dists, speed);
  let n = 0;
  for (const o of g.traffic.cars) if (!before.has(o) && o.ai) { o.ai.steady = false; n++; }
  return n;
};
const PIC_DRIVE = ([route, mph, near, mode, maxS]) => {
  const g = window.__rw, v = g.player.vehicle, cars = g.traffic.cars, pts = route.pts, n = pts.length;
  const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
  let k = 0, steps = 0, hit = null;
  while (k < n - 2 && steps < maxS * 60) {
    const fx = Math.cos(v.heading), fz = Math.sin(v.heading);
    while (k < n - 1 && ((pts[k].x - v.x) * fx + (pts[k].z - v.z) * fz < 2)) k++;
    const aim = pts[Math.min(k + 3, n - 1)];
    let d = Math.atan2(aim.z - v.z, aim.x - v.x) - v.heading;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const sp = Math.abs(v.speed || 0);
    let tgt = mph * 0.44704, close = null, cd = 1e9, standing = 0;
    for (const o of cars) {
      if (!o.ai || o.removed) continue;
      const rx = o.x - v.x, rz = o.z - v.z, along = rx * fx + rz * fz, lat = -rx * fz + rz * fx;
      if (Math.cos(o.heading) * fx + Math.sin(o.heading) * fz < 0.5 || Math.abs(lat) > 6.5) continue;
      if (along > 0 && along < 30 && Math.abs(lat) < 2.2) tgt = Math.min(tgt, Math.sqrt(2 * 5 * Math.max(0, along - o.spec.length / 2 - v.spec.length / 2 - 3.5)));
      if (mode === 'queue' && along > 0 && along < 70 && Math.abs(o.speed) < 0.3) standing++;
      if (mode === 'near' && along > 0 && along < near && Math.abs(o.speed) < 1 && along < cd) { cd = along; close = o; }
      if (mode === 'level' && Math.abs(o.speed) < 1 && Math.abs(along) < 4 && Math.abs(lat) < 7) close = o;
    }
    if (mode === 'queue' && standing >= 3) { hit = [standing, 0]; break; }
    if (close) { hit = [close.id, +cd.toFixed(0)]; break; }
    src.steer = Math.max(-1, Math.min(1, d * 2.2));
    const err = tgt - sp;
    src.throttle = err > 0 ? Math.min(1, err * 0.6) : 0;
    src.brake = err < -0.3 ? Math.min(1, -err * 0.5) : 0;
    g.__tick(1, steps % 40 === 0 ? 1 : 0, false);
    steps++;
  }
  src.steer = src.throttle = src.brake = 0;
  return { hit, seconds: +(steps / 60).toFixed(1) };
};


// A plain sedan under the player, parked at (x, z) facing `heading`.
const PLACE_SEDAN = ([x, z, heading]) => {
  const g = window.__rw;
  const car = g.debug.spawnCar('sedan', x, z, heading);
  g.enterVehicle(car);
  car.x = car.px = x; car.z = car.pz = z; car.heading = car.pheading = heading;
  g.player.x = x; g.player.z = z;
  g.snapCam();
  const st = g.cityMesh && g.cityMesh.userData.stream;
  if (st) st.flush(g.camera);
};

export async function run(h) {
  const numbers = {}, fails = [];
  const siren = h.flags.siren === 'off' ? false : true;
  const mph = +(h.flags.mph || 35);
  const north = routes.tripRoute('Washington Avenue', '5th Street', '17th Street');
  const south = routes.tripRoute('Washington Avenue', '17th Street', '5th Street');
  if (!north || !south) throw new Error('no Washington Avenue route');
  const all = [];
  const only = h.flags.only ? String(h.flags.only) : '';
  const maxPassS = +(h.flags.maxs || 300);
  const passes = only === 'measure' || only === 'bus' || only === 'pics' || only === 'queue' ? [] : h.quick ? [north] : [north, south, north, south, north, south];
  let seconds = 0;
  for (let p = 0; p < passes.length; p++) {
    const r = passes[p];
    const a = r.pts[0], b = r.pts[4];
    const hd = Math.atan2(b.z - a.z, b.x - a.x);
    await h.page.evaluate(PLACE_POLICE, [a.x, a.z, hd, siren]);
    await h.steps(240, 20); // traffic spawns around the player
    // The siren car keeps to the left lane of Washington Avenue's two (an emergency run;
    // cars move right out of it), --lane=right for the curb lane.
    const res = await h.page.evaluate(SIREN_DRIVE, [r, mph, maxPassS, 40, p === 0, !!h.flags.trace, h.flags.lane === 'right' ? 0 : 3.3]);
    seconds += res.seconds;
    console.log('pass', p, 'cars', res.recs.length, 'game s', res.seconds, 'heat max', res.heatMax, res.heatWhy, 'gates shut', res.gatesShut);
    console.log('pass', p, 'crashes', JSON.stringify(res.crashes));
    console.log('pass', p, 'stalls', JSON.stringify(res.stallList));
    console.log('pass', p, 'slow', res.path.join(' '));
    for (const q of res.recs) all.push(q);
    numbers['pass' + p + 'Cars'] = res.recs.length;
    numbers.heatMax = Math.max(numbers.heatMax || 0, res.heatMax);
    if (res.heatMax > 0) fails.push('pass ' + p + ': heat ' + res.heatMax + ' during the siren drive (it must stay 0): ' + res.heatWhy);
    numbers['pass' + p + 'Staged'] = res.staged;
    if (!res.reached) fails.push('pass ' + p + ' did not reach the end: ' + JSON.stringify(res.at));
    if (all.filter((q) => q.spd80 >= 1 && q.dist <= 15.5).length >= MIN_CARS && p >= 1) break;
  }
  if (only === 'bus') {
    const r = routes.tripRoute('Ocean Drive', '15th Street', '5th Street');
    const i = Math.floor(r.pts.length * 0.4), a = r.pts[i], b = r.pts[i + 2];
    const hd = Math.atan2(b.z - a.z, b.x - a.x), fx = Math.cos(hd), fz = Math.sin(hd);
    await h.page.evaluate(PLACE_SEDAN, [a.x - fx * 60, a.z - fz * 60, hd]);
    await h.steps(120, 30);
    const res = await h.page.evaluate(BUS_PROBE, [a.x, a.z, hd, fx, fz, +(h.flags.seconds || 120)]);
    console.log(JSON.stringify(res, null, 0));
    return { numbers: { staged: res.staged, cleared: res.res.filter((q) => q.ahead > 8).length }, pass: true };
  }
  if (only === 'pics' || only === 'queue' || (!only && !h.quick)) {
    const tag = String(h.flags.tag || 'after');
    if (only !== 'queue') {
    // Cars pulled to the curb with the siren car passing (Washington, 9th to 15th Street).
    const r = routes.tripRoute('Washington Avenue', '9th Street', '15th Street');
    const a = r.pts[0], b = r.pts[4], hd = Math.atan2(b.z - a.z, b.x - a.x);
    await h.page.evaluate(PLACE_POLICE, [a.x, a.z, hd, true]);
    await h.steps(240, 30);
    const staged = await h.page.evaluate(PIC_STAGE, [[90, 120, 150, 180, 210], 10]);
    const d1 = await h.page.evaluate(PIC_DRIVE, [r, 30, 45, 'near', 60]);
    await h.shot(tag + '-curb-approach');
    const d2 = await h.page.evaluate(PIC_DRIVE, [r, 15, 0, 'level', 30]);
    await h.shot(tag + '-curb-passing');
    numbers.picStaged = staged;
    numbers.picApproachHit = d1.hit ? 1 : 0;
    numbers.picLevelHit = d2.hit ? 1 : 0;
    }
    // A queue at a red light (Collins Avenue): the player waits 75 m before a signal's stop line until
    // its light turns red for this direction, then ordinary drivers are staged between the player and the line.
    const rc = routes.tripRoute('Washington Avenue', '5th Street', '17th Street');
    const qa = rc.pts[2], qb = rc.pts[6];
    await h.page.evaluate(PLACE_POLICE, [qa.x, qa.z, Math.atan2(qb.z - qa.z, qb.x - qa.x), false]);
    await h.steps(120, 30);
    // Ordinary drivers staged ahead (released at once) meet the lights; drive up (siren off) until three stand in a line.
    numbers.queueStaged = await h.page.evaluate(PIC_STAGE, [[60, 75, 90, 105, 120, 135, 150, 165, 180, 195, 210, 225], 8]);
    const q = await h.page.evaluate(PIC_DRIVE, [rc, 25, 0, 'queue', h.quick ? 60 : 150]);
    numbers.queueFound = q.hit ? q.hit[0] : 0;
    numbers.queueWaitS = q.seconds;
    await h.steps(120, 30);
    await h.shot(tag + '-queue');
    if (only === 'pics' || only === 'queue') return { numbers, pass: true };
  }
  // Free-road speed per street and red light runs (parked player, cars round it).
  // --secs=N: N s of sampling in all (split over the streets); --streets=w,c,o: some of them only.
  const secs = only === 'siren' ? 0 : h.flags.secs ? +h.flags.secs : h.quick ? 120 : 600;
  const spots0 = ['Washington Avenue', 'Collins Avenue', 'Ocean Drive'];
  const pick = h.flags.streets ? String(h.flags.streets).split(',') : null;
  const spots = pick ? spots0.filter((q) => pick.includes(q[0].toLowerCase())) : spots0;
  const sp = { washington: null, collins: null, ocean: null };
  let runs = 0, crossings = 0;
  const runList = [];
  const speedRows = {};
  for (const street of secs ? spots : []) {
    const r = routes.tripRoute(street, '5th Street', '15th Street') || routes.tripRoute(street, '15th Street', '5th Street');
    if (!r) { fails.push('no route ' + street); continue; }
    const mid = r.pts[Math.floor(r.pts.length * 0.45)], nxt = r.pts[Math.floor(r.pts.length * 0.45) + 2];
    await h.page.evaluate(PLACE_SEDAN, [mid.x, mid.z, Math.atan2(nxt.z - mid.z, nxt.x - mid.x)]);
    await h.steps(300, 30);
    const m = await h.page.evaluate(MEASURE, [secs / spots.length, 40]);
    runs += m.runs; crossings += m.crossings;
    for (const q of m.runList) runList.push(q);
    for (const k of Object.keys(m.speeds)) speedRows[k] = m.speeds[k];
    sp[street.split(' ')[0].toLowerCase()] = m;
  }
  for (const [k, q] of Object.entries(speedRows)) {
    const key = k.replace(/[^A-Za-z0-9]+/g, '_');
    numbers['free_' + key + '_mph'] = q.meanMph;
    numbers['free_' + key + '_limit'] = q.limit;
    numbers['free_' + key + '_n'] = q.samples;
    if (/Ocean Drive|Collins Avenue|Washington Avenue/.test(k) && Math.abs(q.meanMph - q.limit) > 3) fails.push(`mean speed on ${k} ${q.meanMph} mph, limit ${q.limit}`);
  }
  numbers.signalCrossings = crossings;
  numbers.redLightRuns = runs;
  if (runs > 0) fails.push('red light runs ' + runs + ': ' + JSON.stringify(runList));
  // Only cars that reached 15 m of the player (not ones that turned away), and, for the headline
  // share, only cars that were MOVING when first met within 80 m: a car already standing at a red
  // light did not answer the siren.
  for (let i = all.length - 1; i >= 0; i--) if (!(all[i].dist <= 15.5)) all.splice(i, 1);
  // Cleared the siren's way: stopped, and moved right (0.3 m or more), or already as far right as the
  // road allows (no room: a curb with no parking strip), or standing outside the siren's own lane.
  // Cars that left the lane band (more than 6.5 m to the side at 15 m) are not counted.
  const cleared = (q) => q.stopped && (q.right >= 0.3 || (q.yShift < 0.6 && q.right >= q.yShift - 0.35 && !q.inBox) || Math.abs(q.lat) > 2.6);
  const moving = all.filter((q) => q.spd80 >= 1 && Math.abs(q.lat) < 6.5);
  numbers.movingClearedShare = moving.length ? +(moving.filter(cleared).length / moving.length).toFixed(3) : 0;
  numbers.movingCars = moving.length;
  numbers.movingPulledOverAndStopped = moving.filter((q) => q.stopped && q.right >= 0.3).length;
  numbers.movingStopped = moving.filter((q) => q.stopped).length;
  numbers.movingYieldShare = moving.length ? +(numbers.movingPulledOverAndStopped / moving.length).toFixed(3) : 0;
  numbers.movingStoppedShare = moving.length ? +(numbers.movingStopped / moving.length).toFixed(3) : 0;
  const n = all.length;
  const pulled = all.filter((q) => q.stopped && q.right >= 0.3).length;
  const stopped = all.filter((q) => q.stopped).length;
  const onFlag = all.filter((q) => q.on).length;
  numbers.sirenOn = siren ? 1 : 0;
  numbers.playerMph = mph;
  numbers.cars = n;
  numbers.stopped = stopped;
  numbers.pulledOverAndStopped = pulled;
  numbers.yieldFlagOn = onFlag;
  numbers.yieldShare = n ? +(pulled / n).toFixed(3) : 0;
  numbers.stoppedShare = n ? +(stopped / n).toFixed(3) : 0;
  numbers.stoppedAlreadyAt80 = all.filter((q) => q.spd80 < 1).length;
  numbers.driveSeconds = +seconds.toFixed(1);
  h.detail = all;
  const fs = await import('node:fs');
  fs.mkdirSync('docs/seen', { recursive: true });
  fs.writeFileSync('docs/seen/c2-cars.json', JSON.stringify(all, null, 1));
  if (only !== 'measure' && only !== 'pics' && only !== 'bus' && moving.length < MIN_CARS) fails.push('only ' + moving.length + ' moving cars met (need ' + MIN_CARS + ')');
  if (only !== 'measure' && siren && numbers.movingClearedShare < 0.9) fails.push('share of moving cars that cleared the way ' + numbers.movingClearedShare + ' under 0.90');
  for (const f of fails) console.log('c2 fail:', f);
  return { numbers, pass: fails.length === 0 };
}
