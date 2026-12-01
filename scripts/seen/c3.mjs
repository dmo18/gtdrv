// C3 Police finish (docs/DESIGN_SB.md section 3, "C3 Police finish"): the
// proof in the running game on South Beach. Run: npm run seen -- c3
//   - a scripted 3 minute chase at each wanted level (1 to 4), two seeds: the
//     player's car follows a seeded city route (the traffic driver in node,
//     no police there) replayed step by step in the game while the game's
//     own police system chases it with the heat held at the level;
//   - measured from what the game simulates: first contact (a cruiser within
//     60 m), share of time one is within 60 m, cruisers still for more than
//     8 s while chasing (20 m or more from the player), police cars on the
//     sidewalk, median, off the road or across a curb (city.surfaceAt under
//     the middle and the four corners 0.3 m in; split near the player, the
//     ram zone, and away) and police overlapping another car (0.3 m);
//   - the player on foot in Lummus Park 30 m from Ocean Drive at heat 1
//     and 2: seconds until an officer reaches the player (within 10 m);
//   - pictures: a cruiser alongside the player at each level, a roadblock,
//     the officer reaching the player in the park.
// The drawn-ground classes (sidewalk mesh, curb) come from
// scripts/caraudit.mjs --regions south-beach (separate run).
// --quick: 60 s chases, seed 1 only.
import { buildWorld } from '../collision-sweep.mjs';
import { groundOf } from '../../src/world/ground.js';
import { createVehicle, stepVehicle } from '../../src/entities/vehicle.js';
import { createDriver, placeDriver, driveStep } from '../../src/systems/traffic.js';
import { createRng } from '../../src/core/rng.js';

export const item = 'c3';
const REGION = 'south-beach';
const DT = 1 / 60;

// Thresholds (the brief's acceptance).
const FIRST_MAX = 25, SHARE_MIN = 0.6, STILL_MAX = 8, PARK_REACH_MAX = 40;

let W = null;
function world() {
  if (!W) {
    W = buildWorld(REGION);
    groundOf(W.city);
  }
  return W;
}

// The player's way: a traffic driver on a seeded route from a long edge near
// the spawn (as test/policechase.js), x, z, heading, vx, vz per step.
export function playerPath(seed, seconds) {
  const { city, collision, waterCollision } = world();
  const rng = createRng(seed * 131 + 1);
  const ok = [];
  for (const e of city.edges) {
    if (e.causeway || e.bridge || e.length < 90) continue;
    const a = city.nodes[e.a];
    if (Math.hypot(a.x - city.spawn.x, a.z - city.spawn.z) < 900) ok.push(e.id);
  }
  const e0 = ok[rng.int(0, ok.length - 1)];
  const car = createVehicle('sedan', 0, 0, 0, createRng(seed));
  car.driver = 'player';
  const dr = createDriver(city, createRng(seed + 1));
  dr.speedFactor = 1.1;
  placeDriver(dr, car, e0, city.edges[e0].a, 20);
  car.vx = Math.cos(car.heading) * 8;
  car.vz = Math.sin(car.heading) * 8;
  car.speed = 8;
  const wld = { collision, waterCollision, city, crafts: [car], time: 0 };
  const ctx = { time: 0, vehicles: [car], sirens: [] };
  const n = Math.round(seconds / DT), out = new Array(n * 5);
  for (let k = 0; k < n; k++) {
    ctx.time = wld.time = k * DT;
    driveStep(dr, car, DT, ctx);
    car.px = car.x; car.pz = car.z; car.pheading = car.heading;
    stepVehicle(car, car.controls, DT, wld);
    out[5 * k] = +car.x.toFixed(3); out[5 * k + 1] = +car.z.toFixed(3); out[5 * k + 2] = +car.heading.toFixed(4);
    out[5 * k + 3] = +car.vx.toFixed(3); out[5 * k + 4] = +car.vz.toFixed(3);
  }
  return out;
}

// A spot in Lummus Park: east of Ocean Drive (it runs south, the park on its
// east side), `back` m from the nearest roadway, on open ground.
export function parkSpot(back = 30) {
  const { city } = world();
  const sf = city.surfaceAt;
  const cands = [];
  for (const e of city.edges) {
    if (!/ocean/i.test(e.name || '') || e.length < 60) continue;
    const a = city.nodes[e.a], b = city.nodes[e.b];
    for (let f = 0.3; f <= 0.7; f += 0.1) {
      const x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f;
      // East edge of the roadway, then `back` m on.
      let r = 0;
      while (r < 30 && sf(x + r + 0.5, z) === 1) r += 0.5;
      if (sf(x + r + 0.5, z) === 1) continue;
      const px = x + r + back, pz = z;
      let clear = true;
      for (let q = 0; q <= back + 6; q += 1) if (q > 6 && sf(x + r + q, z) === 1) clear = false;
      if (!clear || sf(px, pz) === 1) continue;
      cands.push({ x: +px.toFixed(1), z: +pz.toFixed(1), roadX: +(x + r).toFixed(1), name: e.name, mid: Math.abs(z - city.spawn.z) });
    }
  }
  cands.sort((p, q) => p.mid - q.mid);
  return cands[0] || null;
}

function pageSetup() {
  const g = window.__rw, P = g.police, city = g.city, sf = city.surfaceAt;
  const rectDepth = (A, B) => {
    let d = Infinity;
    for (let r = 0; r < 2; r++) {
      const R = r ? B : A;
      for (let k = 0; k < 2; k++) {
        const ax = k ? -Math.sin(R.heading) : Math.cos(R.heading), az = k ? Math.cos(R.heading) : Math.sin(R.heading);
        let s = -Math.abs((B.x - A.x) * ax + (B.z - A.z) * az);
        for (let q = 0; q < 2; q++) {
          const Q = q ? B : A;
          s += Math.abs(Math.cos(Q.heading) * ax + Math.sin(Q.heading) * az) * Q.spec.length / 2 +
            Math.abs(-Math.sin(Q.heading) * ax + Math.cos(Q.heading) * az) * Q.spec.width / 2;
        }
        d = Math.min(d, s);
      }
    }
    return d;
  };
  // Ground under a car: 'sidewalk' | 'median' | 'off' | 'curb' | ''.
  const ground = (v) => {
    const s = sf(v.x, v.z);
    if (s === 2) return 'sidewalk';
    if (s === 3) return 'median';
    if (s !== 1) return 'off';
    const ch = Math.cos(v.heading), sh = Math.sin(v.heading), hl = v.spec.length / 2 - 0.3, hw = v.spec.width / 2 - 0.3;
    for (let c = 0; c < 4; c++) {
      const al = c & 1 ? hl : -hl, la = c & 2 ? hw : -hw;
      if (sf(v.x + ch * al - sh * la, v.z + sh * al + ch * la) !== 1) return 'curb';
    }
    return '';
  };
  // What holds a still car: the nearest car ahead in its way, its state.
  const why = (c) => {
    const ch = Math.cos(c.heading), sh = Math.sin(c.heading);
    let best = Infinity, what = 'none';
    for (const o of g.vehicles) {
      if (o === c || o.removed || o.kind !== 'car') continue;
      const lx = (o.x - c.x) * ch + (o.z - c.z) * sh, ly = -(o.x - c.x) * sh + (o.z - c.z) * ch;
      if (lx > 0 && lx < 20 && Math.abs(ly) < 2.5 && lx < best) {
        best = lx;
        what = (o === g.player.vehicle ? 'player' : o.police ? 'police:' + o.role : o.parked ? 'parked' : o.traffic ? 'traffic' + (o.ai && o.ai.mode !== undefined ? ':m' + o.ai.mode : '') : 'other') + '@' + lx.toFixed(1);
      }
    }
    const cop = c.cop || {};
    const E = city.edges[cop.e];
    return `${what}${c.wrecked ? " WRECK" : ""} hp${c.health !== undefined ? Math.round(c.health) : "-"} st${cop.state} e${cop.e}${E ? `(${E.name} ${cop.f}>${cop.t} n${city.nodes[cop.t].edges.length}${E.oneway ? ' 1w' : ''}${city.nodes[cop.t].cropEnd ? ' crop' : ''})` : ''} n1=${cop.n1} sp${c.speed.toFixed(1)} lane${cop.lane} pass${(cop.pass || 0).toFixed(1)} rev${(cop.reverse || 0).toFixed(1)} gap${Number.isFinite(cop.obsGap) ? cop.obsGap.toFixed(1) : '-'} vt${(cop.targetSpeed || 0).toFixed(1)} s${sf(c.x, c.z)}`;
  };
  const resetPolice = () => {
    g.progress.settings.police = false;
    g.step(1 / 60);
    g.progress.settings.police = true;
  };
  const inCar = (x, z, h) => {
    let v = g.player.vehicle;
    if (!v || v.kind !== 'car') {
      if (v) { v.driver = null; g.player.vehicle = null; g.setPlayerMode('foot'); }
      v = g.debug.spawnCar('sedan', x, z, h);
      g.enterVehicle(v);
    }
    v.x = v.px = x; v.z = v.pz = z; v.heading = v.pheading = h; v.vx = v.vz = v.speed = 0;
    return v;
  };
  const ROLES = { chase: 1, out: 1, stage: 1, block: 1, blockOut: 1 };
  // One chase: state kept on window.__c3 so it can stop for a picture and go on.
  window.__c3start = (level, path) => {
    const v = inCar(path[0], path[1], path[2]);
    resetPolice();
    window.__c3 = {
      level, path, k: 0, n: path.length / 5, v,
      first: -1, near: 0, held: 0, still: new Map(), stillMax: 0, stuck: new Set(),
      bad: { sidewalk: new Set(), median: new Set(), off: new Set(), curb: new Set() },
      badNear: { sidewalk: new Set(), median: new Set(), off: new Set(), curb: new Set() },
      overlap: new Set(), seen: new Set(), touch: new Map(), pushed: new Set(), where: [], shotSide: false, shotBlock: false,
    };
  };
  // Run until the chase ends or a picture is due ('side' | 'block'); returns that.
  window.__c3run = (wantSide, wantBlock) => {
    const C = window.__c3, v = C.v, P2 = C.path, h = P.heat, vs = g.vehicles;
    while (C.k < C.n) {
      const k = C.k++;
      h.level = C.level; h.unseen = 0; h.points = 0; h.bustTime = 0; h.grace = 99;
      v.px = v.x; v.pz = v.z; v.pheading = v.heading;
      v.x = P2[5 * k]; v.z = P2[5 * k + 1]; v.heading = P2[5 * k + 2]; v.vx = P2[5 * k + 3]; v.vz = P2[5 * k + 4];
      v.speed = Math.cos(v.heading) * v.vx + Math.sin(v.heading) * v.vz;
      g.step(1 / 60);
      let best = Infinity, side = null, block = null;
      for (let i = 0; i < vs.length; i++) {
        const c = vs[i];
        if (!c.police || c.kind !== 'car' || c.removed || !ROLES[c.role] || c === v) continue;
        C.seen.add(c);
        const d = Math.hypot(c.x - v.x, c.z - v.z);
        if (d < best) best = d;
        if (c.role !== 'chase') C.still.delete(c); // parked with officers out, a roadblock
        if (c.role === 'chase') {
          // Still: not 4 m from where it was, 20 m or more from the player
          // (backing and filling on one spot counts).
          let A = C.still.get(c);
          if (!A) C.still.set(c, (A = { x: c.x, z: c.z, k }));
          if (Math.hypot(c.x - A.x, c.z - A.z) > 4 || d < 20) { A.x = c.x; A.z = c.z; A.k = k; }
          const t = (k - A.k) / 60;
          if (t > C.stillMax) C.stillMax = t;
          if (t > 8 && !C.stuck.has(c)) { C.stuck.add(c); C.where.push(['still', +c.x.toFixed(1), +c.z.toFixed(1), +d.toFixed(0), why(c)]); }
          const ch = Math.cos(v.heading), sh = Math.sin(v.heading);
          const lx = (c.x - v.x) * ch + (c.z - v.z) * sh, ly = -(c.x - v.x) * sh + (c.z - v.z) * ch;
          if (d < 9 && Math.abs(ly) > 1.6 && Math.abs(lx) < 4 && Math.abs(v.speed) > 3) side = c;
        }
        if (c.role === 'block') {
          const fx = c.x - v.x, fz = c.z - v.z;
          if (d < 30 && d > 12 && (fx * Math.cos(v.heading) + fz * Math.sin(v.heading)) / d > 0.85) block = c;
        }
        // Touching the player's car (the replayed car does not give way: a
        // cruiser it runs into is shoved): the next 2 s count as pushed.
        if (d < 7 && rectDepth(c, v) > -0.3) C.touch.set(c, k);
        if (k % 6 === 0) {
          const gr = ground(c);
          const pushed = C.touch.has(c) && k - C.touch.get(c) < 120;
          if (gr && pushed) {
            if (!C.pushed.has(c)) { C.pushed.add(c); C.where.push(['pushed:' + gr, +c.x.toFixed(1), +c.z.toFixed(1), +d.toFixed(0), c.role]); }
          } else if (gr) {
            const set = d > 28 ? C.bad[gr] : C.badNear[gr];
            if (!set.has(c)) { set.add(c); C.where.push([gr, +c.x.toFixed(1), +c.z.toFixed(1), +d.toFixed(0), c.role, +(k / 60).toFixed(1), why(c)]); }
          }
          for (let j = 0; j < vs.length; j++) {
            const o = vs[j];
            if (o === c || o === v || o.kind !== 'car' || o.removed || !o.spec) continue;
            if (Math.abs(o.x - c.x) > 7 || Math.abs(o.z - c.z) > 7) continue;
            if (rectDepth(c, o) > 0.3 && !C.overlap.has(c)) {
              C.overlap.add(c);
              C.where.push(['overlap', +c.x.toFixed(1), +c.z.toFixed(1), +d.toFixed(0), c.role, o.police ? 'police' : 'other']);
            }
          }
        }
      }
      if (best < 60) { C.near++; if (C.first < 0) C.first = k / 60; }
      C.held++;
      if (wantSide && side && !C.shotSide && k > 600) { C.shotSide = true; return 'side'; }
      if (wantBlock && block && !C.shotBlock) { C.shotBlock = true; return 'block'; }
    }
    return 'done';
  };
  window.__c3result = () => {
    const C = window.__c3, n = (s) => s.size;
    return {
      first: C.first < 0 ? 999 : +C.first.toFixed(1), share: +(C.near / C.held).toFixed(2), units: C.seen.size,
      stillMax: +C.stillMax.toFixed(1), stuck: C.stuck.size,
      sidewalk: n(C.bad.sidewalk), median: n(C.bad.median), off: n(C.bad.off), curb: n(C.bad.curb),
      nearSidewalk: n(C.badNear.sidewalk), nearMedian: n(C.badNear.median), nearOff: n(C.badNear.off), nearCurb: n(C.badNear.curb),
      pushed: C.pushed.size, overlap: C.overlap.size, roadblocks: P.stats.roadblocks, where: C.where.slice(0, 30),
    };
  };
  // The player on foot at (x, z), heat held at `level`: seconds until an
  // officer is within 10 m (or the player is pulled over), at most `max`.
  window.__parkStart = (x, z, level) => {
    let v = g.player.vehicle;
    resetPolice();
    if (v) { g.exitVehicle(); v = g.player.vehicle; if (v) { v.driver = null; g.player.vehicle = null; g.setPlayerMode('foot'); } }
    const w = g.player.walker;
    w.x = w.px = x; w.z = w.pz = z; w.vx = w.vz = 0; w.heading = w.pheading = Math.PI;
    g.player.x = x; g.player.z = z;
    window.__park = { level, k: 0, reached: -1, busted: false, minD: Infinity, cars: new Set(), stillMax: 0, still: new Map(), trace: [] };
    let busted = false;
    if (!window.__parkHook) {
      window.__parkHook = true;
      g.events.on('busted', () => { if (window.__park) window.__park.busted = true; });
    }
    return busted;
  };
  window.__parkRun = (max) => {
    const S = window.__park, h = P.heat, w = g.player.walker;
    while (S.k < max * 60) {
      S.k++;
      if (!S.busted) { h.level = S.level; h.unseen = 0; h.points = 0; h.grace = 99; }
      const x = w.x, z = w.z;
      g.step(1 / 60);
      w.x = w.px = x; w.z = w.pz = z; w.vx = w.vz = 0;
      g.player.x = x; g.player.z = z;
      let od = Infinity;
      for (const o of P.officers) if (o.active && o.life === 'ok') od = Math.min(od, Math.hypot(o.x - x, o.z - z));
      if (od < S.minD) S.minD = od;
      if (S.k % 120 === 0) for (const c of P.cars) S.trace.push(`${S.k / 60} ${c.role}/${c.officers || 0} (${c.x.toFixed(0)},${c.z.toFixed(0)}) sp${c.speed.toFixed(1)} park${c.cop ? c.cop.parkE : '-'} out${P.officers.filter((o) => o.active).length} act${(g.actors || []).length} ${c.cop ? why(c) : ''}`);
      for (const c of P.cars) {
        S.cars.add(c);
        if (c.role !== 'chase') continue;
        const t = Math.abs(c.speed) < 0.5 ? (S.still.get(c) || 0) + 1 / 60 : 0;
        S.still.set(c, t);
        if (t > S.stillMax) S.stillMax = t;
      }
      if (od < 10 || S.busted) { S.reached = S.k / 60; return 'reached'; }
    }
    return 'timeout';
  };
  window.__parkResult = () => {
    const S = window.__park;
    let cx = 0, cz = 0, cd = Infinity;
    for (const c of P.cars) { const d = Math.hypot(c.x - g.player.x, c.z - g.player.z); if (d < cd) { cd = d; cx = c.x; cz = c.z; } }
    const parked = cd < Infinity ? sf(cx, cz) : -1;
    return { reached: S.reached < 0 ? 999 : +S.reached.toFixed(1), busted: S.busted, minD: S.minD === Infinity ? 999 : +S.minD.toFixed(1), units: S.cars.size, stillMax: +S.stillMax.toFixed(1), carSurface: parked, carDist: cd === Infinity ? 999 : +cd.toFixed(1), out: P.officers.filter((o) => o.active).length, trace: S.trace.slice(0, 60) };
  };
}

async function picture(h, name, from) {
  await h.page.evaluate((from) => {
    const g = window.__rw;
    g.snapCam();
    const st = g.cityMesh && g.cityMesh.userData.stream;
    if (st) st.flush(from ? { position: { x: from.x, y: 2, z: from.z } } : g.camera, 160);
    for (let i = 0; i < 4; i++) g.draw(1, 1 / 60);
  }, from || null);
  return h.shot(name);
}

export async function run(h) {
  const seconds = h.quick ? 60 : 180;
  const seeds = h.flags.seeds ? String(h.flags.seeds).split(',').map(Number) : h.quick ? [1] : [1, 2];
  const levels = h.flags.levels ? String(h.flags.levels).split(',').map(Number).filter((l) => l > 0) : [1, 2, 3, 4];
  const label = h.flags.label ? String(h.flags.label) : '';
  await h.page.evaluate(pageSetup);
  const runs = [];
  for (const seed of seeds) {
    const path = playerPath(seed, seconds);
    for (const level of levels) {
      await h.page.evaluate(([l, p]) => window.__c3start(l, p), [level, path]);
      const rb0 = await h.page.evaluate(() => window.__rw.police.stats.roadblocks);
      for (;;) {
        const r = await h.page.evaluate(([a, b]) => window.__c3run(a, b), [seed === seeds[0], seed === seeds[0] && level === 4]);
        if (r === 'done') break;
        await picture(h, `${label}${r === 'side' ? 'alongside-' + level : 'roadblock'}`);
      }
      const res = await h.page.evaluate(() => window.__c3result());
      res.roadblocks -= rb0;
      runs.push({ seed, level, ...res });
      console.log(JSON.stringify({ seed, level, ...res, where: undefined }));
      if (res.where.length) console.log('  ', JSON.stringify(res.where.slice(0, 12)));
    }
  }
  // On foot in Lummus Park.
  const spot = parkSpot(30);
  const park = [];
  if (spot && !h.flags['no-park']) {
    for (const level of [1, 2]) {
      await h.page.evaluate(([s, l]) => window.__parkStart(s.x, s.z, l), [spot, level]);
      const r = await h.page.evaluate((m) => window.__parkRun(m), PARK_REACH_MAX + 20);
      const res = await h.page.evaluate(() => window.__parkResult());
      park.push({ level, ...res });
      console.log('park', JSON.stringify({ spot, level, r, ...res, trace: undefined }));
      if (h.flags.trace) console.log(res.trace.join('\n'));
      if (level === 2 || r === 'reached') await picture(h, `${label}park-${level}`);
    }
  }
  if (!runs.length) runs.push({ first: 0, share: 1, stillMax: 0, stuck: 0, sidewalk: 0, median: 0, off: 0, curb: 0, nearSidewalk: 0, nearMedian: 0, nearOff: 0, nearCurb: 0, overlap: 0, pushed: 0, roadblocks: 0 });
  const sum = (k) => runs.reduce((s, r) => s + r[k], 0);
  const mean = (k) => runs.reduce((s, r) => s + r[k], 0) / Math.max(1, runs.length);
  const numbers = {
    chases: runs.length,
    firstWorst: Math.max(...runs.map((r) => r.first)),
    firstMean: +mean('first').toFixed(1),
    shareWorst: Math.min(...runs.map((r) => r.share)),
    shareMean: +mean('share').toFixed(2),
    stillWorst: Math.max(...runs.map((r) => r.stillMax)),
    stuck8s: sum('stuck'),
    sidewalk: sum('sidewalk'), median: sum('median'), offRoad: sum('off'), curb: sum('curb'),
    nearSidewalk: sum('nearSidewalk'), nearMedian: sum('nearMedian'), nearOffRoad: sum('nearOff'), nearCurb: sum('nearCurb'),
    overlap: sum('overlap'),
    pushedByPlayer: sum('pushed'),
    roadblocks: sum('roadblocks'),
    parkSpotX: spot ? spot.x : 0, parkSpotZ: spot ? spot.z : 0,
  };
  for (const r of runs) {
    numbers[`L${r.level}s${r.seed}First`] = r.first;
    numbers[`L${r.level}s${r.seed}Share`] = r.share;
  }
  for (const p of park) {
    numbers[`parkL${p.level}Reached`] = p.reached;
    numbers[`parkL${p.level}MinDist`] = p.minD;
  }
  const bad = numbers.sidewalk + numbers.median + numbers.offRoad + numbers.curb + numbers.nearSidewalk + numbers.nearMedian + numbers.nearOffRoad + numbers.nearCurb;
  const pass = !!spot && numbers.firstWorst < FIRST_MAX && numbers.shareWorst >= SHARE_MIN && numbers.stuck8s === 0 &&
    numbers.stillWorst <= STILL_MAX && bad === 0 && numbers.overlap === 0 && park.every((p) => p.reached <= PARK_REACH_MAX);
  return { numbers, pass };
}
