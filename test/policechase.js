// Scripted police chase on a real region (docs/RECOVERY.md step 3): the
// player car is driven by a traffic driver (seeded route, city speed, no
// yielding to sirens) while the police system runs with the heat held at
// one level. Measures what the owner sees: how soon a cruiser gets close,
// how much of the time one stays close, units that stop for good, units
// off the roadway, and police cars overlapping other cars.
// Not a test file itself (the runner only picks up *.test.js).
import { buildWorld } from '../scripts/collision-sweep.mjs';
import { groundOf } from '../src/world/ground.js';
import { createVehicle, stepVehicle, collideVehicles } from '../src/entities/vehicle.js';
import { stepTank } from '../src/entities/tank.js';
import { createDriver, placeDriver, driveStep, createTraffic } from '../src/systems/traffic.js';
import { createParkedCars } from '../src/systems/parked.js';
import { createPolice, DIRECT_OUT } from '../src/systems/police.js';
import { createRng } from '../src/core/rng.js';
import { createEvents } from '../src/core/events.js';
import { createWalker, exitPosition } from '../src/entities/onfoot.js';
import { createCombat } from '../src/systems/combat.js';
import { createArms } from '../src/core/weapons.js';

export const DT = 1 / 60;
const worlds = new Map();
export function world(region) {
  if (!worlds.has(region)) {
    const W = buildWorld(region);
    W.ground = groundOf(W.city);
    worlds.set(region, W);
  }
  return worlds.get(region);
}

function chaseGame(W, seed) {
  const { city, collision } = W;
  const vehicles = [];
  const walker = createWalker(0, 0, 0);
  walker.arms = createArms('pistol');
  const game = {
    city, collision, events: createEvents(), rng: createRng(seed + 7), vehicles, actors: [], time: 0,
    seaY: -0.6,
    world: { collision, waterCollision: W.waterCollision, city, crafts: vehicles, time: 0 },
    player: { mode: 'car', vehicle: null, walker, x: 0, z: 0, y: 0, heading: 0, health: 100, wanted: 0 },
    progress: { settings: { police: true }, stats: {} },
    hud: { toast: () => {} },
    score: { add: (pts) => pts },
    addVehicle(v) { vehicles.push(v); return v; },
    removeVehicle(v) {
      const i = vehicles.indexOf(v);
      if (i >= 0) vehicles.splice(i, 1);
      v.removed = true;
    },
  };
  createCombat(game, { seed });
  return game;
}

// A seeded start: a long drivable edge not far from the city spawn.
function startEdge(city, rng) {
  const ok = [];
  for (const e of city.edges) {
    if (e.causeway || e.bridge || e.length < 90) continue;
    const a = city.nodes[e.a];
    if (Math.hypot(a.x - city.spawn.x, a.z - city.spawn.z) < 900) ok.push(e.id);
  }
  return ok[rng.int(0, ok.length - 1)];
}

// Least overlap of two oriented car rectangles (scripts/caraudit.mjs).
function rectDepth(A, B) {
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
}

// DBG=1 in the environment adds the steering, aim, target speed, mode and
// next turns to each trace line.
const DBG = typeof process !== 'undefined' && !!process.env.DBG;
function dbg(city, v) {
  const c = v.cop, E = city.edges[c.e];
  if (!E) return '';
  const F = city.nodes[c.f], T = city.nodes[c.t];
  const ux = (T.x - F.x) / E.length, uz = (T.z - F.z) / E.length;
  const d = (v.x - F.x) * ux + (v.z - F.z) * uz, lat = (v.x - F.x) * -uz + (v.z - F.z) * ux;
  return `e${c.e} L${E.length.toFixed(0)} d${d.toFixed(0)} lat${lat.toFixed(1)} n1=${c.n1} lane${c.lane} pass${c.pass.toFixed(1)} sp${v.speed.toFixed(0)} rev${c.reverse.toFixed(1)} lpd${E.lanes || ''} med${E.median || 0} w${E.width || ''}${DBG ? ` st${(v.controls ? v.controls.steer : 0).toFixed(2)} rm${(c.room || 0).toFixed(2)} aim(${(c.ax - v.x).toFixed(1)},${(c.az - v.z).toFixed(1)}) vt${(c.targetSpeed || 0).toFixed(1)} dir${c.state} n2=${c.n2}` : ''}`;
}

export const RAM_ZONE = DIRECT_OUT; // m from the player: the final ram or box-in may leave the lane

// Run one chase. Returns the metrics and the per-unit faults.
// traffic: true adds the game's parked cars and traffic (as in the running game,
// scripts/seen/c3.mjs); the chase gates below run without, unless asked.
export function runChase({ region = 'miami-downtown', level = 1, seconds = 180, seed = 1, police = null, trace = null, make = createPolice, traffic = false } = {}) {
  const W = world(region);
  const city = W.city, surf = W.ground.surfaceAt;
  const game = chaseGame(W, seed);
  const rng = createRng(seed * 131 + level);
  const car = createVehicle('sedan', 0, 0, 0, createRng(seed));
  car.driver = 'player';
  const dr = createDriver(city, createRng(seed + 1));
  dr.speedFactor = 1.1;
  const e0 = startEdge(city, rng);
  placeDriver(dr, car, e0, city.edges[e0].a, 20);
  car.vx = Math.cos(car.heading) * 8;
  car.vz = Math.sin(car.heading) * 8;
  car.speed = 8;
  game.vehicles.push(car);
  game.player.vehicle = car;
  const sys = make(game, police || {});
  game.police = sys;
  const extra = [];
  if (traffic) {
    game.quality = 1;
    game.clock = 13;
    game.kinds = { car: {}, boat: {}, plane: {}, heli: {}, tank: {} };
    game.player.mode = 'car';
    game.player.x = car.x; game.player.z = car.z;
    const parked = createParkedCars(game);
    game.systems = [parked];
    extra.push(parked, createTraffic(game));
  }
  // The player's driver sees no police car: it drives its route and pushes
  // through a box-in the way a player would, rather than waiting behind it.
  const dctx = { time: 0, vehicles: [car], sirens: [] };
  const vs = game.vehicles;
  const n = Math.round(seconds / DT);
  let first = -1, near = 0, held = 0;
  const born = new Map(), onRoad = new Map(), left = new Set(), still = new Map(), stuck = new Set(), off = new Set(), overlap = new Set(), seen = new Set();
  const offAt = [], overlapAt = [];
  // The drawn-ground classes of scripts/seen/c3.mjs: 'sidewalk' | 'median' |
  // 'off' | 'curb' (a corner 0.3 m in off the roadway); `bad` away from the
  // player (over 28 m), `badNear` up close, a car counted once per class.
  // A car the player's car touched in the last 2 s does not count (shoved).
  const bad = { sidewalk: new Set(), median: new Set(), off: new Set(), curb: new Set() };
  const badNear = { sidewalk: new Set(), median: new Set(), off: new Set(), curb: new Set() };
  const badAt = [];
  const ground = (v) => {
    const s = surf(v.x, v.z);
    if (s === 2) return 'sidewalk';
    if (s === 3) return 'median';
    if (s !== 1) return 'off';
    const ch = Math.cos(v.heading), sh = Math.sin(v.heading), hl = v.spec.length / 2 - 0.3, hw = v.spec.width / 2 - 0.3;
    for (let c = 0; c < 4; c++) {
      const al = c & 1 ? hl : -hl, la = c & 2 ? hw : -hw;
      if (surf(v.x + ch * al - sh * la, v.z + sh * al + ch * la) !== 1) return 'curb';
    }
    return '';
  };
  const touch = new Map();
  let driven = 0, badSpawn = 0, playerOff = 0, playerSamples = 0, stillMax = 0;
  // Still: a chase car that has not moved 4 m from where it was, 20 m or
  // more from the player (backing and filling on one spot counts).
  const anchor = new Map(), stillSeen = new Set(), stillAt = [];
  for (let k = 0; k < n; k++) {
    game.time += DT;
    game.world.time = dctx.time = game.time;
    const h = sys.heat;
    h.level = level;
    h.unseen = 0;
    h.points = 0;
    h.escort = 0; // (nor is it waved off: core/heat.js WAVE_S)
    h.flee = 0; // held at one level: the driver here never stops, and running would make one star two (core/heat.js "The stop")
    h.bust = 0;
    h.grace = 99;
    driveStep(dr, car, DT, dctx);
    const p = game.player;
    p.x = car.x; p.z = car.z; p.heading = car.heading;
    sys.fixedUpdate(DT);
    for (let i = 0; i < extra.length; i++) extra[i].fixedUpdate(DT);
    game.combat.fixedUpdate(DT);
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i];
      if (v.asleep) continue;
      v.px = v.x; v.pz = v.z; v.pheading = v.heading;
      if (v.kind === 'car') stepVehicle(v, v === car ? car.controls : v.controls || null, DT, game.world);
      else if (v.kind === 'tank') stepTank(v, v.controls, DT, game.world);
    }
    for (let i = 0; i < vs.length; i++) {
      for (let j = i + 1; j < vs.length; j++) {
        if (vs[i].kind === 'car' && vs[j].kind === 'car') collideVehicles(vs[i], vs[j]);
      }
    }
    p.x = car.x; p.z = car.z; p.heading = car.heading;
    driven += Math.abs(car.speed) * DT;
    // Metrics.
    let best = Infinity;
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i];
      if (!v.police || v.kind !== 'car' || v.removed) continue;
      if (v.role !== 'chase' && v.role !== 'out' && v.role !== 'stage' && v.role !== 'block' && v.role !== 'blockOut') continue;
      seen.add(v);
      if (!born.has(v)) {
        born.set(v, k);
        if (v.role === 'chase' && surf(v.x, v.z) !== 1) badSpawn++;
      }
      const d = Math.hypot(v.x - car.x, v.z - car.z);
      if (d < best) best = d;
      if (v.role !== 'chase') anchor.delete(v); // parked with officers out, a roadblock
      if (v.role === 'chase') {
        let A = anchor.get(v);
        if (!A) anchor.set(v, (A = { x: v.x, z: v.z, k }));
        if (Math.hypot(v.x - A.x, v.z - A.z) > 4 || d < 20) { A.x = v.x; A.z = v.z; A.k = k; }
        stillMax = Math.max(stillMax, (k - A.k) * DT);
        if ((k - A.k) * DT > 8 && !stillSeen.has(v)) {
          // What holds it: the nearest car ahead in its way (as scripts/seen/c3.mjs).
          stillSeen.add(v);
          const ch = Math.cos(v.heading), sh = Math.sin(v.heading);
          let bestL = Infinity, what = 'none';
          for (const o of vs) {
            if (o === v || o.removed || o.kind !== 'car') continue;
            const lx = (o.x - v.x) * ch + (o.z - v.z) * sh, ly = -(o.x - v.x) * sh + (o.z - v.z) * ch;
            if (lx > 0 && lx < 20 && Math.abs(ly) < 2.5 && lx < bestL) {
              bestL = lx;
              what = (o === car ? 'player' : o.police ? 'police:' + o.role : o.parked ? 'parked' : o.traffic ? 'traffic' : 'other') + '@' + lx.toFixed(1);
            }
          }
          stillAt.push([+v.x.toFixed(1), +v.z.toFixed(1), +d.toFixed(0), +(k * DT).toFixed(1), what, v.cop ? dbg(city, v) : '']);
          if (trace && trace.get(v)) trace.stills = (trace.stills || []).concat([trace.get(v).slice()]);
        }
        if (trace && (k - A.k) * DT > (trace.longAt || 20) && !trace.longSeen) { trace.longSeen = true; if (trace.get(v)) trace.long = trace.get(v).slice(); }
        if (trace && (k - A.k) * DT > 8 && !trace.stillSeen) { trace.stillSeen = true; if (trace.get(v)) trace.still = trace.get(v).slice(); }
        const t = Math.abs(v.speed) < 0.5 && d > 20 ? (still.get(v) || 0) + DT : 0;
        still.set(v, t);
        if (t >= 5 && !stuck.has(v)) {
          stuck.add(v);
          if (trace && trace.get(v)) trace.stuck = (trace.stuck || []).concat([trace.get(v).slice()]);
        }
      }
      if (trace && k % 10 === 0 && v.cop) {
        if (!trace.has(v)) trace.set(v, []);
        const T = trace.get(v);
        let nb = '';
        if (Math.abs(v.speed) < 1.5) {
          const ch = Math.cos(v.heading), sh = Math.sin(v.heading);
          for (let j = 0; j < vs.length; j++) {
            const o = vs[j];
            if (o === v || o.removed || Math.hypot(o.x - v.x, o.z - v.z) > 14) continue;
            const lx = (o.x - v.x) * ch + (o.z - v.z) * sh, ly = -(o.x - v.x) * sh + (o.z - v.z) * ch;
            nb += ` [${o === car ? 'PLAYER' : o.police ? 'cop:' + o.role : o.parked ? 'parked' : o.traffic ? 'traf' : o.kind} ${lx.toFixed(1)},${ly.toFixed(1)} sp${o.speed.toFixed(1)}${o.ai && o.ai.yielding ? ' Y' : ''}]`;
          }
          nb += ` c(${v.controls.throttle.toFixed(1)},${v.controls.brake.toFixed(1)},${v.controls.steer.toFixed(1)}) gap${v.cop.obsGap !== undefined && Number.isFinite(v.cop.obsGap) ? v.cop.obsGap.toFixed(1) : '-'} vt${(v.cop.targetSpeed || 0).toFixed(1)}`;
        }
        T.push(`${(k * DT).toFixed(1)} (${v.x.toFixed(1)},${v.z.toFixed(1)}) h${v.heading.toFixed(2)} s${surf(v.x, v.z)} st${v.cop.state} ${v.role}/${v.officers || 0} D${d.toFixed(0)} P(${car.x.toFixed(0)},${car.z.toFixed(0)} ${car.speed.toFixed(0)}) ${dbg(city, v)}${nb}`);
        if (T.length > (trace.keep || 14)) T.shift();
      }
      if (d < 7 && rectDepth(v, car) > -0.3) touch.set(v, k);
      if (k % 6 === 0) {
        const gr = ground(v);
        const pushed = touch.has(v) && k - touch.get(v) < 120;
        if (gr && !pushed) {
          const set = d > 28 ? bad[gr] : badNear[gr];
          if (!set.has(v)) {
            set.add(v);
            badAt.push([gr, +v.x.toFixed(1), +v.z.toFixed(1), +d.toFixed(0), v.role, +(k * DT).toFixed(1), v.cop ? dbg(city, v) : '']);
            if (trace && trace.get(v)) trace.bad = (trace.bad || []).concat([trace.get(v).slice()]);
          }
        }
      }
      if (k % 6 === 0) {
        // Off the roadway: `left` counts a car that drove off it while
        // farther than RAM_ZONE from the player (its own steering); `off`
        // also a car seen off it out there after a scuffle up close.
        const s = surf(v.x, v.z), was = onRoad.has(v) ? onRoad.get(v) : true;
        onRoad.set(v, s === 1);
        if (s !== 1 && d > RAM_ZONE) {
          if (trace && !off.has(v) && trace.get(v)) trace.dump = (trace.dump || []).concat([trace.get(v).slice()]);
          if (was && !left.has(v)) left.add(v);
          if (!off.has(v)) {
            off.add(v);
            offAt.push([+v.x.toFixed(1), +v.z.toFixed(1), s, v.role, +d.toFixed(0), +((k - born.get(v)) * DT).toFixed(1), v.cop ? v.cop.state : -1, v.cop ? dbg(city, v) : '']);
          }
        }
      }
      if (k % 6 === 0) {
        for (let j = 0; j < vs.length; j++) {
          const o = vs[j];
          if (o === v || o === car || o.kind !== 'car' || o.removed) continue;
          if (Math.abs(o.x - v.x) > 7 || Math.abs(o.z - v.z) > 7) continue;
          if (rectDepth(v, o) > 0.3 && !overlap.has(v)) {
            overlap.add(v);
            if (trace && trace.get(v)) trace.ov = (trace.ov || []).concat([trace.get(v).slice()]);
            overlapAt.push([+v.x.toFixed(1), +v.z.toFixed(1), v.role, o.police ? 'police' : 'other', +d.toFixed(0), +((k - born.get(v)) * DT).toFixed(1), +v.speed.toFixed(1), +o.speed.toFixed(1), o.role || '']);
          }
        }
      }
    }
    if (k % 6 === 0) { playerSamples++; if (surf(car.x, car.z) !== 1) playerOff++; }
    if (best < 60) {
      near++;
      if (first < 0) first = k * DT;
    }
    held++;
  }
  return {
    region, level, seed,
    first: first < 0 ? Infinity : +first.toFixed(1),
    share: +(near / held).toFixed(2),
    units: seen.size, badSpawn, stillMax: +stillMax.toFixed(1), playerOff: +(playerOff / Math.max(1, playerSamples)).toFixed(3), stuck: stuck.size, left: left.size, off: off.size, overlap: overlap.size,
    km: +(driven / 1000).toFixed(2), roadblocks: sys.stats.roadblocks,
    offAt, overlapAt, stillAt,
    sidewalk: bad.sidewalk.size, median: bad.median.size, offRoad: bad.off.size, curb: bad.curb.size,
    near: badNear.sidewalk.size + badNear.median.size + badNear.off.size + badNear.curb.size, badAt,
  };
}

// The player on foot standing at (x, z) with the heat held at `level`
// (the on-foot rule, docs/DESIGN_SB.md C3): seconds until an officer is
// within `reach` m of the player (or the player is pulled over), Infinity
// if not within `seconds`. Also the parked car's ground and the cars that
// stood still while chasing.
export function runFoot({ region = 'south-beach', level = 1, seed = 1, x, z, seconds = 60, reach = 10, make = createPolice, trace = null, traffic = false } = {}) {
  const W = world(region);
  const surf = W.ground.surfaceAt;
  const game = chaseGame(W, seed);
  const p = game.player;
  p.mode = 'foot';
  p.vehicle = null;
  p.x = p.walker.x = x;
  p.z = p.walker.z = z;
  p.heading = Math.PI;
  const sys = make(game, {});
  game.police = sys;
  const extra = [];
  if (traffic) {
    // Parked cars and traffic, as in the running game (scripts/seen/c3.mjs).
    game.quality = 1;
    game.clock = 13;
    game.kinds = { car: {}, boat: {}, plane: {}, heli: {}, tank: {} };
    const parked = createParkedCars(game);
    game.systems = [parked];
    extra.push(parked, createTraffic(game));
  }
  let busted = false;
  game.events.on('busted', () => { busted = true; });
  const vs = game.vehicles;
  const n = Math.round(seconds / DT);
  let reached = Infinity, minD = Infinity, offRoad = 0;
  const off = new Set();
  for (let k = 0; k < n; k++) {
    game.time += DT;
    game.world.time = game.time;
    const h = sys.heat;
    if (!busted) {
      h.level = level;
      h.unseen = 0;
      h.points = 0;
      h.grace = 99;
    }
    p.x = p.walker.x = x;
    p.z = p.walker.z = z;
    sys.fixedUpdate(DT);
    for (let i = 0; i < extra.length; i++) extra[i].fixedUpdate(DT);
    game.combat.fixedUpdate(DT);
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i];
      v.px = v.x; v.pz = v.z; v.pheading = v.heading;
      if (v.kind === 'car') stepVehicle(v, v.controls || null, DT, game.world);
    }
    for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) collideVehicles(vs[i], vs[j]);
    for (const o of sys.officers) if (o.active && o.life === 'ok') minD = Math.min(minD, Math.hypot(o.x - x, o.z - z));
    if (k % 6 === 0) {
      for (const v of vs) {
        if (!v.police || off.has(v)) continue;
        if (surf(v.x, v.z) !== 1) { off.add(v); offRoad++; }
      }
    }
    if (trace && k % 60 === 0) {
      for (const v of sys.cars) trace.push(`${(k * DT).toFixed(0)} ${v.role}/${v.officers || 0} (${v.x.toFixed(0)},${v.z.toFixed(0)}) sp${v.speed.toFixed(1)} park${v.cop ? v.cop.parkE : '-'} D${Math.hypot(v.x - x, v.z - z).toFixed(0)}`);
      for (const o of sys.officers) if (o.active) trace.push(`  officer ${o.state} (${o.x.toFixed(0)},${o.z.toFixed(0)}) D${Math.hypot(o.x - x, o.z - z).toFixed(0)}`);
    }
    if (reached === Infinity && (minD < reach || busted)) reached = +(k * DT).toFixed(1);
  }
  return { reached, busted, minD: +minD.toFixed(1), offRoad, units: sys.cars.length };
}


// The player stops (owner, phone: "cops don't really chase you once you stop
// or get out"). The player's car is driven along the streets with the heat
// held at `level` (the chase forms) for at least `driveS` s and until a unit
// is 15 (`stopFrom`) to 60 m off with the player in its sight (they are on you), then it
// brakes to a stop and stays at the wheel, or (`foot`) gets out beside it,
// runs along the street for `run` s at the player's sprint (5 m/s) and
// stands. From the stop the heat is no longer held: no new crimes, it runs
// by its own rules (the stars stay while the police see the player, and
// cool only once out of every unit's sight). Measured each step after the
// stop until caught or `watchS` s: the nearest police unit (a car on the
// chase, an officer on foot not walking back) and when it is first within
// `reach` m; the seconds after that with no unit within `keep` m (lost
// interest); the officers out; the stars; the catch (pulled over or busted).
const EXIT = { x: 0, z: 0, ok: false };
export function runStop({ region = 'south-beach', level = 1, seed = 1, foot = false, run = 0, driveS = 20, stopFrom = 15, watchS = 40, reach = 12, keep = 20, make = createPolice, trace = null, recheck = false } = {}) {
  const W = world(region);
  const city = W.city, col = W.collision;
  const game = chaseGame(W, seed);
  const rng = createRng(seed * 131 + level);
  const car = createVehicle('sedan', 0, 0, 0, createRng(seed));
  car.driver = 'player';
  const dr = createDriver(city, createRng(seed + 1));
  dr.speedFactor = 1.1;
  const e0 = startEdge(city, rng);
  placeDriver(dr, car, e0, city.edges[e0].a, 20);
  car.vx = Math.cos(car.heading) * 8;
  car.vz = Math.sin(car.heading) * 8;
  car.speed = 8;
  game.vehicles.push(car);
  game.player.vehicle = car;
  const sys = make(game, {});
  game.police = sys;
  let caught = '';
  game.events.on('fail', (r) => { if (!caught) caught = r; });
  const dctx = { time: 0, vehicles: [car], sirens: [] };
  const vs = game.vehicles, p = game.player, w = p.walker;
  const stopCtl = { steer: 0, throttle: 0, brake: 1, handbrake: true };
  const nDrive = Math.round(driveS / DT), nMax = nDrive + Math.round(60 / DT), nWatch = Math.round(watchS / DT);
  let phase = -1, stopAt = -1, endK = nMax + nWatch;
  let firstNear = Infinity, dStop = Infinity, dNear = Infinity, lostT = 0, officersAt = Infinity, officersOut = 0, minD = Infinity;
  let stopEdge = -1, aheadFacing = false;
  let caughtT = Infinity, unitsAtStop = 0, starsLost = false, runX = 0, runZ = 0, ran = 0;
  // The stop's premise, checked at rest: a unit on the chase stopFrom to 60 m
  // off with a clear line to the car, and none already nearer than stopFrom.
  const unitInSight = () => {
    let seen = false;
    for (const v of sys.cars) {
      if (v.role === 'leave' || v.role === 'dead') continue;
      const dv = Math.hypot(v.x - car.x, v.z - car.z);
      if (dv < stopFrom) return false;
      if (dv < 60 && col.lineClear(v.x, v.z, car.x, car.z)) seen = true;
    }
    return seen;
  };
  for (let k = 0; k < endK && !caught; k++) {
    game.time += DT;
    game.world.time = dctx.time = game.time;
    const h = sys.heat;
    if (phase === -1) {
      h.level = level; h.unseen = 0; h.points = 0; h.bust = 0; h.grace = 99;
      driveStep(dr, car, DT, dctx);
      if (k >= nDrive && k % 6 === 0) {
        for (const v of sys.cars) {
          if (v.role === 'leave' || v.role === 'dead') continue;
          const dv = Math.hypot(v.x - car.x, v.z - car.z);
          if (dv >= stopFrom && dv < 60 && col.lineClear(v.x, v.z, car.x, car.z)) { phase = 0; break; }
        }
      }
      if (k >= nMax) break;
    } else if (phase === 0) {
      // Brake to a stop (the stars still held while braking).
      car.controls = stopCtl;
      h.level = level; h.unseen = 0; h.points = 0; h.bust = 0; h.grace = 99;
      // With `recheck`, the premise (a unit stopFrom to 60 m off, in sight)
      // is checked again once at rest: the braking can carry the car round a corner, out of
      // sight, or let a unit run up beside it. The run drives on to pick
      // another stop when it no longer holds.
      if (recheck && Math.abs(car.speed) < 0.3 && !unitInSight()) {
        phase = -1;
        car.controls = null; // the driver's own controls again (stopCtl stays as it is)
        if (k >= nMax) break;
      } else if (Math.abs(car.speed) < 0.3) {
        phase = 1;
        stopAt = k;
        endK = k + nWatch;
        if (foot) {
          exitPosition(car, game.world, EXIT);
          car.driver = null;
          w.x = w.px = EXIT.ok ? EXIT.x : car.x;
          w.z = w.pz = EXIT.ok ? EXIT.z : car.z;
          w.vx = w.vz = 0;
          p.vehicle = null;
          p.mode = 'foot';
          runX = Math.cos(car.heading);
          runZ = Math.sin(car.heading);
        }
      }
    } else {
      h.grace = 99; h.points = 0; // no new crimes
      if (foot && (k - stopAt) * DT < run) {
        const nx = w.x + runX * 5 * DT, nz = w.z + runZ * 5 * DT;
        if (!col.resolveCircle(nx, nz, 0.4, 0).hit) { w.x = nx; w.z = nz; ran += 5 * DT; }
        w.vx = runX * 5; w.vz = runZ * 5; w.speed = 5;
      } else if (foot) { w.vx = w.vz = 0; w.speed = 0; }
    }
    if (p.vehicle) { p.x = car.x; p.z = car.z; p.heading = car.heading; } else { w.px = w.x; w.pz = w.z; p.x = w.x; p.z = w.z; }
    sys.fixedUpdate(DT);
    game.combat.fixedUpdate(DT);
    if (!p.vehicle) { w.x = w.px; w.z = w.pz; } // the walker stays where the script put it
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i];
      if (v.asleep) continue;
      v.px = v.x; v.pz = v.z; v.pheading = v.heading;
      if (v.kind === 'car') stepVehicle(v, v === car ? car.controls : v.controls || null, DT, game.world);
      else if (v.kind === 'tank') stepTank(v, v.controls, DT, game.world);
    }
    for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) if (vs[i].kind === 'car' && vs[j].kind === 'car') collideVehicles(vs[i], vs[j]);
    if (p.vehicle) { p.x = car.x; p.z = car.z; }
    if (phase !== 1) continue;
    const t = (k - stopAt) * DT;
    if (caught) { caughtT = t; break; }
    if (sys.heat.level === 0) { starsLost = true; break; }
    let best = Infinity;
    for (const v of sys.cars) {
      if (v.role === 'leave' || v.role === 'dead' || v.removed) continue;
      if (k === stopAt) unitsAtStop++;
      best = Math.min(best, Math.hypot(v.x - p.x, v.z - p.z));
    }
    let out = 0;
    for (const o of sys.officers) {
      if (!o.active || o.life !== 'ok') continue;
      out++;
      if (o.state !== 'return') best = Math.min(best, Math.hypot(o.x - p.x, o.z - p.z));
    }
    if (out > 0 && officersAt === Infinity) officersAt = +t.toFixed(1);
    officersOut = Math.max(officersOut, out);
    if (k === stopAt) {
      dStop = best;
      // The stop's street and whether the nearest unit stands ahead, facing the car.
      stopEdge = dr.e0;
      let nd = Infinity, nv = null;
      for (const v of sys.cars) {
        if (v.role === 'leave' || v.role === 'dead' || v.removed) continue;
        const d = Math.hypot(v.x - car.x, v.z - car.z);
        if (d < nd) { nd = d; nv = v; }
      }
      if (nv && nd > 0) {
        const ux = (nv.x - car.x) / nd, uz = (nv.z - car.z) / nd;
        aheadFacing = ux * Math.cos(car.heading) + uz * Math.sin(car.heading) > 0.5 && -(ux * Math.cos(nv.heading) + uz * Math.sin(nv.heading)) > 0.5;
      }
    }
    if (best < reach && firstNear === Infinity) { firstNear = +t.toFixed(1); dNear = best; }
    if (firstNear < Infinity && !(best < keep)) lostT += DT;
    if (best < minD) minD = best;
    if (trace && (k - stopAt) % 60 === 0) {
      trace.push(`${t.toFixed(0)} L${sys.heat.level} unseen${sys.heat.unseen.toFixed(1)} best${best.toFixed(1)} out${out}`);
      for (const v of sys.cars) trace.push(`   ${v.role}/${v.officers || 0} D${Math.hypot(v.x - p.x, v.z - p.z).toFixed(0)} sp${v.speed.toFixed(1)}${v.cop ? ' ' + dbg(city, v) : ''}`);
      for (const o of sys.officers) if (o.active) trace.push(`   officer ${o.state} ${o.life} D${Math.hypot(o.x - p.x, o.z - p.z).toFixed(1)} v${o.moveV}`);
    }
  }
  if (caught && caughtT === Infinity) caughtT = 0; // caught on the step of the stop
  return {
    region, level, seed, foot, run, stopped: stopAt >= 0,
    dStop: +dStop.toFixed(1), firstNear, dNear: +dNear.toFixed(1), minD: +minD.toFixed(1), lostT: +lostT.toFixed(1),
    officersAt, officersOut, caught, caughtT: +caughtT.toFixed(1), starsLost, starsEnd: sys.heat.level, unitsAtStop, ran: +ran.toFixed(0),
    stopEdge, stopOneway: stopEdge >= 0 && !!city.edges[stopEdge].oneway, aheadFacing,
  };
}
