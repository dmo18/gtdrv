// Long drive glitch detector (owner: "your phone test needs to test long
// drives, where the car and roads glitch"). In each Miami region a car
// (a sedan, then a box truck) drives many kilometers on the road network
// under the traffic driver of src/systems/traffic.js, its turns planned by
// the GPS router of src/core/route.js between distant road points (the
// least driven edges first, every road class, the ramps and bridges), in
// fixed 1/60 s steps with the game's own vehicle physics, collision world
// and ground. Every step is checked for:
//   stuck      under 1 m/s for over 2 s while the driver wants to go and nothing is ahead
//   jump       moved more in a step than its speed allows (a teleport, a push out of a solid)
//   pop        ground or body height changing over 0.15 m in a step on a road; under the
//              road or the sea; in the air without a ramp
//   wedge      over 40 percent of its speed lost in a step with no solid within 3 m
//   hit        a solid met on the planned lane (a prop or wall standing in the road)
//   offroad    center off the drivable surface for over 1 s
//   spin       heading jumps or spins (yaw over 2 rad/s, slip over 45 deg) with no contact
//   wrongway   on a one-way strip against its direction (crossed onto the other carriageway)
//   curb       a wheel up on a curb or sidewalk while the car is on its lane on a road
//   mesh       (--mesh) the drawn ground under the wheels away from the physics ground
// Each glitch is logged with region, vehicle, seed, step, simulated time,
// position, heading, speed, edge id and street name, a short cause and who
// it falls to (blame: 'road' when the car is on its lane, the road geometry
// or its reading; 'drive' when the driver is off its lane; 'physics').
// Stuck for 8 s: the car is put back on its lane further on; circling (a
// one-way trap) for 2 min: a fresh start elsewhere. Both are logged.
// Output: a ranked text summary per region (counts, the worst 10 places of
// each type with the edge, street, step to reproduce) and a JSON file
// (default docs/longdrive.json, --json none for none). The sedan drives
// --km, the truck a quarter of it. No bike: the game has none.
//
//   npm run longdrive            (every region, 60 km, with the mesh pass)
//   node scripts/longdrive.mjs [--region miami-beach,...] [--km 60] [--seed 1]
//        [--specs sedan,truck] [--mesh] [--json out.json]
//        [--until <step>] (stop at that step of the first run and print the car)
//
// Pure logic for the drive (no three.js, no DOM); the mesh pass loads
// three.js and the city builder of src/render (node can, with stand-in
// textures, as test/coplanar.test.js does). Seeded, no wall-clock time in
// the simulation. runLongDrive() is also run (2 km) by test/longdrive.test.js.
import fs from 'node:fs';
import { buildWorld } from './collision-sweep.mjs';
import { createRng } from '../src/core/rng.js';
import { createRouter, createRoute } from '../src/core/route.js';
import { createVehicle, stepVehicle, CLEARANCE } from '../src/entities/vehicle.js';
import { createDriver, placeDriver, driveStep, deadEndAhead } from '../src/systems/traffic.js';
import { canDrive } from '../src/world/citygen.js';
import { groundOf, SEA_LEVEL } from '../src/world/ground.js';
import { onJunction, curbsAt } from '../src/world/junctions.js';

export const DT = 1 / 60;
export const REGIONS = ['miami-beach', 'miami-downtown', 'miami-north', 'miami-west', 'miami-south'];
export const TYPES = ['stuck', 'jump', 'pop', 'wedge', 'hit', 'offroad', 'spin', 'wrongway', 'curb', 'mesh'];
const LIMIT = {
  stuckSpeed: 1, stuckS: 2, recoverS: 8,
  jumpMargin: 0.12, // m per step beyond speed * dt
  popDy: 0.15, // m per step
  wedgeLoss: 0.4, wedgeMin: 4, clearR: 3,
  offroadS: 1,
  yaw: 2, slipDeg: 45, slipMin: 5, dHead: 0.12,
  curbY: 0.1,
  meshDy: 0.08,
};
const otherEnd = (e, from) => (e.a === from ? e.b : e.a);
const isLink = (cls) => /_link$/.test(cls || '');

// ---- the solids near a point (buildings and posts, lots, props, walls) ----
function makeShapeIndex(W) {
  const C = 32, map = new Map();
  const key = (i, j) => i * 100003 + j;
  const put = (s, x0, z0, x1, z1) => {
    for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let j = Math.floor(z0 / C); j <= Math.floor(z1 / C); j++) {
      const k = key(i, j);
      let l = map.get(k);
      if (!l) map.set(k, (l = []));
      l.push(s);
    }
  };
  for (const b of W.statics.boxes) put(b, b.x0, b.z0, b.x1, b.z1);
  for (const c of W.statics.circles) put(c, c.x - c.r, c.z - c.r, c.x + c.r, c.z + c.r);
  for (const g of W.collision.segments) put(g, Math.min(g.x0, g.x1) - g.r, Math.min(g.z0, g.z1) - g.r, Math.max(g.x0, g.x1) + g.r, Math.max(g.z0, g.z1) + g.r);
  const col = W.collision;
  const layers = [col.lotLayer, col.layerNamed && col.layerNamed('props'), col.layerNamed && col.layerNamed('edges')].filter(Boolean);
  const gap = (s, x, z) => {
    if (s.kind === 0) {
      const px = x < s.x0 ? s.x0 : x > s.x1 ? s.x1 : x, pz = z < s.z0 ? s.z0 : z > s.z1 ? s.z1 : z;
      return Math.hypot(x - px, z - pz);
    }
    if (s.kind === 2) {
      const sx = s.x1 - s.x0, sz = s.z1 - s.z0, L2 = sx * sx + sz * sz;
      let t = L2 > 1e-12 ? ((x - s.x0) * sx + (z - s.z0) * sz) / L2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      return Math.hypot(x - s.x0 - sx * t, z - s.z0 - sz * t) - s.r;
    }
    return Math.hypot(x - s.x, z - s.z) - s.r;
  };
  // The nearest solid taller than y within r of (x, z): { shape, gap } or null.
  return function nearest(x, z, r, y) {
    let best = null, bd = Infinity;
    const look = (l) => {
      if (!l) return;
      for (let q = 0; q < l.length; q++) {
        const s = l[q];
        if (s.off || !(s.h > y)) continue;
        const d = gap(s, x, z);
        if (d < bd) { bd = d; best = s; }
      }
    };
    for (let i = Math.floor((x - r) / C); i <= Math.floor((x + r) / C); i++) for (let j = Math.floor((z - r) / C); j <= Math.floor((z + r) / C); j++) {
      look(map.get(key(i, j)));
      for (const L of layers) look(L.cell(i, j));
    }
    return best && bd <= r ? { shape: best, gap: bd } : null;
  };
}

// ---- the plan: router legs between distant points, least driven first ----
function makePlanner(city, rng, driven) {
  const router = createRouter(city);
  const route = createRoute();
  const E = city.edges, N = city.nodes;
  // Edges worth aiming at: drivable, not a pedestrian street, both ends joined on.
  const aims = [];
  for (const e of E) {
    if (e.ped || e.length < 15) continue;
    if (N[e.a].edges.length < 2 || N[e.b].edges.length < 2) continue;
    aims.push(e.id);
  }
  // Rare kinds weigh more: links (ramps), bridges, motorways, one-way pairs.
  const kindW = (e) => (isLink(e.cls) ? 4 : 0) + (e.bridge ? 4 : 0) + (e.causeway ? 2 : 0) + (/motorway|trunk/.test(e.cls) ? 2 : 0) + (e.pair >= 0 ? 1.5 : 0) + (e.oneway ? 0.5 : 0);
  const legs = [];
  const why = { search: 0, snap: 0 };
  // Next leg from the end of edge `last` driven away from `from`: appends
  // the leg's edges (after `last`) to plan / planFrom. True when one was found.
  function extend(last, from, plan, planFrom) {
    const e = E[last], to = otherEnd(e, from);
    const dx = (N[to].x - N[from].x) / e.length, dz = (N[to].z - N[from].z) / e.length;
    const back = Math.min(2, e.length * 0.2);
    const sx = N[to].x - dx * back, sz = N[to].z - dz * back, hd = Math.atan2(dz, dx);
    for (let tries = 0; tries < 24; tries++) {
      // A handful of candidates: the least driven, far away, rare kinds first.
      let best = -1, bs = -Infinity;
      for (let c = 0; c < 30; c++) {
        const g = E[aims[Math.floor(rng.next() * aims.length)]];
        const mx = (N[g.a].x + N[g.b].x) / 2, mz = (N[g.a].z + N[g.b].z) / 2;
        const d = Math.hypot(mx - sx, mz - sz);
        const far = d < 500 ? d / 500 - 1 : d > 3000 ? 1 - (d - 3000) / 2000 : 1;
        const sc = far * 2 + (driven[g.id] ? -6 : kindW(g)) + rng.next();
        if (sc > bs) { bs = sc; best = g.id; }
      }
      const g = E[best];
      const t = 0.3 + rng.next() * 0.4;
      const tx = N[g.a].x + (N[g.b].x - N[g.a].x) * t, tz = N[g.a].z + (N[g.b].z - N[g.a].z) * t;
      if (!router.search(sx, sz, hd, tx, tz, route) || route.startUturn || route.edges < 3) { why.search++; if (process.env.LONGDRIVE_DEBUG) console.log("search", last, from, route.ok, route.startUturn, route.edges, route.partial, route.pathE[0]); continue; }
      if (route.pathE[0] !== last || route.pathFrom[0] !== from) { why.snap++; if (process.env.LONGDRIVE_DEBUG) console.log('snap', last, from, route.pathE[0], route.pathFrom[0], route.partial); continue; }
      // Each edge leaves the node the one before it reached.
      let ok = true;
      for (let i = 1; i < route.edges && ok; i++) {
        const pe = E[route.pathE[i - 1]];
        if (route.pathFrom[i] !== otherEnd(pe, route.pathFrom[i - 1]) || !canDrive(E[route.pathE[i]], route.pathFrom[i])) ok = false;
      }
      // Not into a dead end (the goal's other carriageway can be one).
      const le = route.edges - 1;
      if (!ok || deadEndAhead(city, route.pathE[le], route.pathFrom[le])) continue;
      for (let i = 1; i < route.edges; i++) { plan.push(route.pathE[i]); planFrom.push(route.pathFrom[i]); }
      legs.push({ from: [+sx.toFixed(1), +sz.toFixed(1)], to: [+tx.toFixed(1), +tz.toFixed(1)], edges: route.edges, m: Math.round(route.length) });
      return true;
    }
    return false;
  }
  return { extend, legs, router, why };
}

// The start: a long edge near (x, z) (the spawn), driven its legal way,
// from which the router finds a way on (not in a one-way trap): fills
// plan / planFrom with it and a first leg.
function startOn(city, rng, planner, plan, planFrom, sp = city.spawn) {
  const E = city.edges, N = city.nodes;
  const list = [];
  for (const e of E) {
    if (e.ped || e.bridge || e.causeway || e.length < 60) continue;
    if (N[e.a].edges.length < 2 || N[e.b].edges.length < 2) continue;
    list.push([Math.hypot((N[e.a].x + N[e.b].x) / 2 - sp.x, (N[e.a].z + N[e.b].z) / 2 - sp.z) + rng.next() * 40, e.id]);
  }
  list.sort((a, b) => a[0] - b[0]);
  for (let k = 0; k < list.length && k < 40; k++) {
    const e = E[list[k][1]], from = canDrive(e, e.a) ? e.a : e.b;
    plan.length = 0; planFrom.length = 0;
    plan.push(e.id); planFrom.push(from);
    if (planner.extend(e.id, from, plan, planFrom)) return { edge: e.id, from };
  }
  const e = E[list[0][1]];
  return { edge: e.id, from: canDrive(e, e.a) ? e.a : e.b };
}

// ---- one long drive ----
// opts: region, seed, spec, km, speedFactor, maxSteps, until, samples (wheel
// points for the mesh pass, every sampleM meters).
export function runLongDrive(W, opts = {}) {
  const { region = '?', seed = 1, spec = 'sedan', km = 20, speedFactor = 1.15, until = -1, sampleM = 0 } = opts;
  const maxSteps = opts.maxSteps || Math.round((km * 1000 / 4) / DT); // at least 4 m/s on average
  const city = W.city, E = city.edges;
  const G = groundOf(city);
  const ground = G.groundAt, surface = G.surfaceAt;
  const rng = createRng(seed * 7919 + spec.length);
  const driven = new Uint8Array(E.length);
  const planner = makePlanner(city, rng, driven);
  const nearSolid = makeShapeIndex(W);
  const car = createVehicle(spec, 0, 0, 0, createRng(seed));
  car.driver = 'longdrive';
  const dr = createDriver(city, createRng(seed + 1));
  dr.speedFactor = speedFactor;
  const plan = [], planFrom = [];
  dr.plan = plan;
  const st = startOn(city, rng, planner, plan, planFrom); // (plan[0]: the start edge itself)
  planner.extend(plan[plan.length - 1], planFrom[planFrom.length - 1], plan, planFrom);
  dr.planI = 1;
  placeDriver(dr, car, st.edge, st.from, Math.min(20, E[st.edge].length * 0.3));
  car.vx = Math.cos(car.heading) * 8; car.vz = Math.sin(car.heading) * 8;
  const world = { collision: W.collision, waterCollision: W.waterCollision, city, time: 0, crafts: [car] };
  const ctx = { time: 0, vehicles: [car], sirens: [] };
  const glitches = [];
  const counts = Object.fromEntries(TYPES.map((t) => [t, 0]));
  const samples = [];
  const SA = { edge: -1, name: '', cross: '', d: 0, side: 1 };
  const where = (x, z, h) => {
    const s = city.streetAt ? city.streetAt(x, z, SA, h) : null;
    return s ? { edge: s.edge, street: s.name || '' } : { edge: -1, street: '' };
  };
  // Whose glitch it is: 'road' (the geometry or its reading: the car is
  // on its lane), 'drive' (the driver is off its lane), 'physics'.
  const blameOf = (type, cause) => {
    const la = Math.abs(dr.lat);
    if (/^circling/.test(cause)) return 'road';
    if (type === 'hit' || type === 'stuck' || type === 'wrongway') return la < 0.8 ? 'road' : 'drive';
    if (type === 'offroad') return la < 1.2 ? 'road' : 'drive';
    if (type === 'curb') return la < 0.5 ? 'road' : 'drive';
    if (type === 'mesh' || (type === 'pop' && /road|wheel ground/.test(cause))) return 'road';
    return 'physics';
  };
  const log = (type, step, cause, sev, extra = null) => {
    counts[type]++;
    const w = where(car.x, car.z, car.heading);
    const e0 = E[dr.e0];
    glitches.push({
      type, region, spec, seed, step, t: +(step * DT).toFixed(2),
      x: +car.x.toFixed(2), z: +car.z.toFixed(2), y: +(car.y || 0).toFixed(3),
      heading: +car.heading.toFixed(3), speed: +car.speed.toFixed(2),
      edge: w.edge, street: w.street, driverEdge: dr.e0, driverStreet: e0 ? e0.name || '' : '', cls: e0 ? e0.cls : '',
      bridge: !!(e0 && e0.bridge), oneway: !!(e0 && e0.oneway), inJunction: dr.inJunction, lat: +dr.lat.toFixed(2),
      sev: +sev.toFixed(3), cause, blame: blameOf(type, cause), ...(extra || {}),
    });
  };
  // Episode timers.
  let stuckT = 0, stuckLogged = false, offT = 0, offLogged = false, curbOn = false, spinOn = false, wrongOn = false, airOn = false;
  let px = car.x, pz = car.z, pspeed = car.speed, pyc = NaN, pgc = NaN, ph = car.heading, skip = 0;
  const pwg = new Float64Array(4);
  let meters = 0, lastSample = 0, recoveries = 0, lastE = -1, planWait = 0;
  const ring = [car.x, car.z, car.x, car.z], entered = [];
  let step = 0;
  const kmGoal = km * 1000;
  for (; step < maxSteps && meters < kmGoal; step++) {
    if (step === until) break;
    // Keep the plan a few edges ahead of the driver; off the plan (a
    // re-attach to the nearest lane, a dead end) plan again from the
    // driver's last committed hop. A failed search waits 2 s.
    if ((dr.planMiss || plan.length - dr.planI < 8) && step >= planWait) {
      const li = plan.length - 1;
      let ok = !dr.planMiss && planner.extend(plan[li], planFrom[li], plan, planFrom);
      if (!ok) {
        plan.length = 0; planFrom.length = 0; dr.planMiss = 0;
        plan.push(dr.e2); planFrom.push(dr.f2);
        dr.planI = 1;
        ok = planner.extend(dr.e2, dr.f2, plan, planFrom);
      }
      if (!ok) planWait = step + 120;
    }
    ctx.time = step * DT;
    world.time = ctx.time;
    const c = driveStep(dr, car, DT, ctx);
    stepVehicle(car, c, DT, world);
    if (opts.onStep) opts.onStep(step, car, dr);
    if (dr.e0 !== lastE) { lastE = dr.e0; entered.push([step, lastE]); if (opts.onEdge) opts.onEdge(step, dr, plan, planFrom); if (lastE >= 0 && driven[lastE] < 255) driven[lastE]++; }
    const dx = car.x - px, dz = car.z - pz, moved = Math.hypot(dx, dz);
    meters += moved;
    const sp = Math.hypot(car.vx, car.vz);
    const gc = ground(car.x, car.z);
    const surf = surface(car.x, car.z);
    const yc = Number.isFinite(car.y) ? car.y : 0;
    if (skip > 0) skip--;
    else {
      // (b) jump: more than the speed allows.
      const allow = Math.max(sp, Math.abs(pspeed)) * DT + LIMIT.jumpMargin;
      if (moved > allow) log('jump', step, car.impact > 0 ? 'pushed out of a solid' : city.shoreDist(car.x, car.z) < 0 ? 'keep-on-land push at the shore' : 'moved without speed', moved - allow, { moved: +moved.toFixed(3) });
      // (c) pops on a road.
      if (surf === 1 && Number.isFinite(pgc) && Math.abs(gc - pgc) > LIMIT.popDy + 1e-6) log('pop', step, 'road ground height step under the center', Math.abs(gc - pgc), { dy: +(gc - pgc).toFixed(3) });
      else if (Number.isFinite(pyc) && Math.abs(yc - pyc) > LIMIT.popDy + 1e-6 && surf !== 0) log('pop', step, 'body height step', Math.abs(yc - pyc), { dy: +(yc - pyc).toFixed(3) });
      if (car.wg) {
        for (let i = 0; i < 4; i++) {
          const wdy = car.wg[i] - pwg[i];
          if (surf === 1 && step > 1 && Math.abs(wdy) > LIMIT.popDy + 0.02) { log('pop', step, 'wheel ground step on a road (curb edge or hole under a wheel)', Math.abs(wdy), { wheel: i, dy: +wdy.toFixed(3) }); break; }
        }
      }
      if (surf === 1 && gc < -0.05) log('pop', step, gc <= SEA_LEVEL ? 'road surface over the sea (ground at sea level)' : 'road ground below 0', -gc, { ground: +gc.toFixed(3) });
      if (yc < gc - CLEARANCE - 0.02) log('pop', step, 'body below the ground', gc - CLEARANCE - yc);
      const inAir = !!((car.air && car.air.on) || car.stuntRamp || car.tossing);
      if (inAir && !airOn) log('pop', step, 'in the air on a drive (no ramp planned)', yc - gc);
      airOn = inAir;
      // (d) wedge / hit.
      if (pspeed > LIMIT.wedgeMin && (pspeed - car.speed) / pspeed > LIMIT.wedgeLoss) {
        const n = nearSolid(car.x, car.z, car.spec.length / 2 + LIMIT.clearR, yc);
        if (!n) log('wedge', step, 'speed lost with no solid within 3 m (invisible wall)', (pspeed - car.speed) / pspeed, { from: +pspeed.toFixed(2) });
      }
      if (car.impact > 0.5) {
        const n = nearSolid(car.x, car.z, car.spec.length / 2 + 1.5, yc);
        log('hit', step, n ? `ran into ${n.shape.tag || ['box', 'post', 'wall'][n.shape.kind]} ${Math.abs(dr.lat) < 0.8 ? 'standing in the lane' : `${dr.lat.toFixed(1)} m off the lane`}` : 'contact with nothing near', car.impact, n ? { tag: n.shape.tag || '', shapeAt: n.shape.kind === 1 ? [+n.shape.x.toFixed(1), +n.shape.z.toFixed(1)] : [+((n.shape.x0 + n.shape.x1) / 2).toFixed(1), +((n.shape.z0 + n.shape.z1) / 2).toFixed(1)] } : null);
      }
      // (a) stuck.
      const wants = dr.targetSpeed > 2 && dr.obsGap === Infinity && dr.pause <= 0;
      if (wants && Math.abs(car.speed) < LIMIT.stuckSpeed) stuckT += DT; else { stuckT = 0; stuckLogged = false; }
      if (stuckT > LIMIT.stuckS && !stuckLogged) {
        stuckLogged = true;
        const n = nearSolid(car.x, car.z, car.spec.length / 2 + 1, yc);
        log('stuck', step, n ? `held by ${n.shape.tag || 'a solid'} ${n.gap.toFixed(2)} m away` : surf !== 1 ? `stopped off the road (surface ${surf})` : car.wade > 0 ? 'bogged in water' : 'stopped on a clear road', stuckT, { want: +dr.targetSpeed.toFixed(1) });
      }
      // (e) off road.
      if (surf !== 1) offT += DT; else { offT = 0; offLogged = false; }
      if (offT > LIMIT.offroadS && !offLogged) {
        offLogged = true;
        const kind = ['land', 'road', 'sidewalk', 'median'][surf] || String(surf);
        log('offroad', step, Math.abs(dr.lat) < 1.2 ? `the lane path runs over ${kind} (road geometry)` : `the car left its lane by ${dr.lat.toFixed(1)} m onto ${kind} (steering)`, offT, { surface: kind });
      }
      // (f) spin / heading flip.
      let dh = car.heading - ph;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      const slip = sp > LIMIT.slipMin ? Math.abs(Math.atan2(-car.vx * Math.sin(car.heading) + car.vz * Math.cos(car.heading), car.vx * Math.cos(car.heading) + car.vz * Math.sin(car.heading))) * 180 / Math.PI : 0;
      const spinning = car.impact === 0 && (Math.abs(dh) > LIMIT.dHead || Math.abs(car.yawRate) > LIMIT.yaw || (slip > LIMIT.slipDeg && slip < 135));
      if (spinning && !spinOn) log('spin', step, Math.abs(dh) > LIMIT.dHead ? 'heading jump in one step' : slip > LIMIT.slipDeg ? `sliding ${slip.toFixed(0)} deg off its heading` : `yaw rate ${car.yawRate.toFixed(2)} rad/s`, Math.max(Math.abs(dh) / LIMIT.dHead, Math.abs(car.yawRate) / LIMIT.yaw, slip / LIMIT.slipDeg));
      spinOn = spinning;
      // (g) wrong way on a one-way strip (not in a junction).
      let wrong = false;
      if (sp > 3 && !dr.inJunction && surf === 1) {
        const s = city.streetAt ? city.streetAt(car.x, car.z, SA) : null;
        const e = s && s.edge >= 0 ? E[s.edge] : null;
        // streetAt reads the untapered strip and the inner roads: only a
        // point on the edge's own tapered strip, off junction asphalt,
        // counts (docs/LONGDRIVE.md).
        let real = !!e;
        const geo = city.roadGeo;
        if (real && geo) {
          if (geo.inner[e.id] || onJunction(geo, car.x, car.z)) real = false;
          else {
            const a = city.nodes[e.a], along = (car.x - a.x) * e.ux + (car.z - a.z) * e.uz;
            const C = curbsAt(geo, e, Math.max(0, Math.min(e.length, along)));
            if (s.d < C.l || s.d > C.r) real = false;
          }
        }
        if (real && e.oneway && s.edge !== dr.e0 && s.edge !== dr.e1) {
          const fx = e.oneway === -1 ? -e.ux : e.ux, fz = e.oneway === -1 ? -e.uz : e.uz;
          if ((car.vx * fx + car.vz * fz) / sp < -0.5) wrong = s.edge;
        }
      }
      if (wrong !== false && !wrongOn) log('wrongway', step, Math.abs(dr.lat) < 0.8 ? `the lane of edge ${dr.e0} lies inside the strip of one-way edge ${wrong} the other way (overlapping carriageways)` : `the car left its lane by ${dr.lat.toFixed(1)} m onto one-way edge ${wrong} the other way`, 1, { other: wrong });
      wrongOn = wrong !== false;
      // (h) curb: a wheel raised while the car sits on its lane on a road.
      let curb = false;
      if (car.wg && surf === 1 && Math.abs(dr.lat) < 1 && !dr.inJunction) for (let i = 0; i < 4; i++) if (car.wg[i] >= LIMIT.curbY) curb = true;
      if (curb && !curbOn) {
        let w = 0;
        for (let i = 1; i < 4; i++) if (car.wg[i] > car.wg[w]) w = i;
        log('curb', step, Math.abs(dr.lat) < 0.5 ? 'a wheel up on a curb or sidewalk with the car on its lane (the lane runs at or over the curb)' : `a wheel up on a curb, the car ${dr.lat.toFixed(1)} m off its lane`, car.wg[w], { wheel: w });
      }
      curbOn = curb;
    }
    // Recover a car stuck for long: back onto its lane further on (logged
    // above as stuck; the next steps are not checked for the jump).
    if (stuckT > LIMIT.recoverS) {
      recoveries++;
      stuckT = 0; stuckLogged = false;
      placeDriver(dr, car, dr.e1, dr.f1, Math.min(10, E[dr.e1].length * 0.5));
      car.vx = car.vz = car.yawRate = 0; car.speed = 0;
      skip = 3;
    }
    // Circling (a trap with no way on, a U-turn loop): under 150 m from
    // where it was two minutes ago, on under 5 edges in that time. Logged,
    // then a fresh start elsewhere.
    if (step % 3600 === 0) {
      while (entered.length && entered[0][0] < step - 7200) entered.shift();
      const distinct = new Set(entered.map((q) => q[1])).size;
      if (step >= 7200 && distinct < 5 && Math.hypot(car.x - ring[0], car.z - ring[1]) < 150) {
        log('stuck', step, `circling within 150 m for 2 min (a trap with no way on) on edge ${dr.e0}`, 120);
        recoveries++;
        const N = city.nodes, n = N[Math.floor(rng.next() * N.length)];
        const s2 = startOn(city, rng, planner, plan, planFrom, n);
        dr.planMiss = 0;
        dr.planI = 1;
        placeDriver(dr, car, s2.edge, s2.from, Math.min(20, E[s2.edge].length * 0.3));
        car.vx = car.vz = car.yawRate = 0; car.speed = 0;
        skip = 3; stuckT = 0; offT = 0;
      }
      ring[0] = ring[2]; ring[1] = ring[3]; ring[2] = car.x; ring[3] = car.z;
    }
    if (sampleM > 0 && meters - lastSample >= sampleM && car.wg) {
      lastSample = meters;
      const ch = Math.cos(car.heading), sh = Math.sin(car.heading), s = car.spec;
      const hb = (s.wheelBase || s.length * 0.6) / 2, ht = Math.max(0.3, s.width / 2 - 0.15);
      for (let i = 0; i < 4; i++) {
        const lo = i < 2 ? hb : -hb, la = i % 2 === 0 ? ht : -ht;
        const x = car.x + ch * lo - sh * la, z = car.z + sh * lo + ch * la;
        samples.push({ x, z, g: ground(x, z), surf: surface(x, z), step, edge: dr.e0, wheel: i });
      }
    }
    px = car.x; pz = car.z; pspeed = car.speed; pyc = yc; pgc = gc; ph = car.heading;
    if (car.wg) for (let i = 0; i < 4; i++) pwg[i] = car.wg[i];
  }
  // Coverage: share of the drivable edges driven, by class.
  const cover = {};
  let all = 0, got = 0, allM = 0, gotM = 0;
  for (const e of E) {
    if (e.ped) continue;
    const k = e.bridge ? 'bridge' : isLink(e.cls) ? 'link' : e.cls || '?';
    const c = cover[k] || (cover[k] = [0, 0]);
    c[1]++; all++; allM += e.length;
    if (driven[e.id]) { c[0]++; got++; gotM += e.length; }
  }
  return {
    region, spec, seed, steps: step, simS: +(step * DT).toFixed(1), km: +(meters / 1000).toFixed(2), recoveries,
    coverage: { edges: got, of: all, share: +(got / all).toFixed(3), kmRoad: +(gotM / 1000).toFixed(1), ofKm: +(allM / 1000).toFixed(1), byClass: Object.fromEntries(Object.entries(cover).map(([k, [a, b]]) => [k, `${a}/${b}`])) },
    counts, glitches, legs: planner.legs, samples,
    car: { x: car.x, z: car.z, heading: car.heading, speed: car.speed, y: car.y, e0: dr.e0, e1: dr.e1, seg: dr.seg, lat: dr.lat },
    live: { car, dr },
  };
}

// ---- the mesh pass: the drawn ground under the wheel samples ----
// Builds the region's street tiles as the game does (render/realcity.js,
// stand-in textures) one 300 m tile at a time, takes their upward faces
// under 0.6 m over the physics ground and compares the top one under each
// sample with groundAt.
export async function meshPass(W, samples) {
  const [{ buildRealCity, TILE }, THREE] = await Promise.all([import('../src/render/realcity.js'), import('three')]);
  const { createCollisionWorld } = await import('../src/world/collision.js');
  const rect = { u0: 0, u1: 1, v0: 0, v1: 1, w: 64, h: 64 };
  const rects = new Proxy({}, { get: (o, k) => (typeof k === 'string' ? rect : undefined) });
  const tex = new Proxy({}, { get: (o, k) => (k === 'decals' || k === 'details' ? { rects } : {}) });
  const city = W.city;
  const warn = console.warn;
  console.warn = () => {};
  const out = [];
  try {
    const group = buildRealCity(city, createCollisionWorld(), { textures: tex, startNear: -1 });
    const stream = group.userData.stream;
    const bx0 = city.bounds.x0, bz0 = city.bounds.z0;
    const byTile = new Map();
    for (const s of samples) {
      const k = Math.floor((s.x - bx0) / TILE) + ',' + Math.floor((s.z - bz0) / TILE);
      let l = byTile.get(k);
      if (!l) byTile.set(k, (l = []));
      l.push(s);
    }
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (const [k, list] of byTile) {
      const [i, j] = k.split(',').map(Number);
      const cx = bx0 + (i + 0.5) * TILE, cz = bz0 + (j + 0.5) * TILE;
      stream.flush({ position: { x: cx, y: 2, z: cz } }, TILE * 1.6);
      // Upward faces of the near tile meshes, in a 2 m grid.
      const grid = new Map();
      group.updateMatrixWorld(true);
      group.traverse((o) => {
        if (!o.isMesh || o.isInstancedMesh || o.isBatchedMesh || !o.layers.isEnabled(0)) return;
        let p = o, tile = false;
        while (p) { if (p.name === 'tile') tile = true; p = p.parent; }
        if (!tile) return;
        const g = o.geometry, pos = g.attributes.position, idx = g.index;
        if (!pos) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        const n = idx ? idx.count : pos.count;
        const groups = g.groups.length ? g.groups : [{ start: 0, count: n, materialIndex: 0 }];
        for (const gr of groups) {
          const m = mats[gr.materialIndex || 0];
          if (!m || m.transparent || !m.colorWrite || m.visible === false) continue;
          for (let q = gr.start; q + 2 < gr.start + gr.count; q += 3) {
            for (let t = 0; t < 3; t++) v[t].fromBufferAttribute(pos, idx ? idx.getX(q + t) : q + t).applyMatrix4(o.matrixWorld);
            const ny = (v[1].z - v[0].z) * (v[2].x - v[0].x) - (v[1].x - v[0].x) * (v[2].z - v[0].z);
            if (Math.abs(ny) < 1e-6 || Math.max(v[0].y, v[1].y, v[2].y) > 30 || Math.min(v[0].y, v[1].y, v[2].y) < -3) continue;
            const tri = [v[0].x, v[0].y, v[0].z, v[1].x, v[1].y, v[1].z, v[2].x, v[2].y, v[2].z, o.name || m.name || ''];
            const gx0 = Math.floor(Math.min(tri[0], tri[3], tri[6]) / 2), gx1 = Math.floor(Math.max(tri[0], tri[3], tri[6]) / 2);
            const gz0 = Math.floor(Math.min(tri[2], tri[5], tri[8]) / 2), gz1 = Math.floor(Math.max(tri[2], tri[5], tri[8]) / 2);
            if ((gx1 - gx0) * (gz1 - gz0) > 62500) continue; // the sea plane and such (over 500 m square)
            for (let a = gx0; a <= gx1; a++) for (let b = gz0; b <= gz1; b++) {
              const key = a * 100003 + b;
              let l = grid.get(key);
              if (!l) grid.set(key, (l = []));
              l.push(tri);
            }
          }
        }
      });
      for (const s of list) {
        const l = grid.get(Math.floor(s.x / 2) * 100003 + Math.floor(s.z / 2)) || [];
        let top = -Infinity, what = '', over = Infinity, overWhat = '';
        for (const T of l) {
          const y = triY(T, s.x, s.z);
          if (y === null) continue;
          if (y > s.g + 0.6) { if (y < over) { over = y; overWhat = T[9]; } continue; }
          if (y > top) { top = y; what = T[9]; }
        }
        if (top === -Infinity) { out.push({ ...s, mesh: null, dy: null, what: 'no drawn ground', over: over < Infinity ? +over.toFixed(2) : null, overWhat }); continue; }
        // Roads draw 1.5 to 2 cm over the ground (paint and asphalt layers).
        const dy = top - s.g;
        if (Math.abs(dy) > LIMIT.meshDy) out.push({ ...s, mesh: +top.toFixed(3), dy: +dy.toFixed(3), what });
      }
    }
  } finally {
    console.warn = warn;
  }
  return out;
}
// Height of triangle T over (x, z), null when outside.
function triY(T, x, z) {
  const ax = T[0], az = T[2], bx = T[3], bz = T[5], cx = T[6], cz = T[8];
  const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
  if (Math.abs(den) < 1e-12) return null;
  const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den;
  const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den;
  const l3 = 1 - l1 - l2;
  if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) return null;
  return l1 * T[1] + l2 * T[4] + l3 * T[7];
}

// ---- the report ----
// Glitches of one type grouped by place (10 m), the worst first.
export function worstPlaces(glitches, type, n = 10) {
  const by = new Map();
  for (const g of glitches) {
    if (g.type !== type) continue;
    const k = Math.round(g.x / 10) + ',' + Math.round(g.z / 10);
    const c = by.get(k);
    if (!c) by.set(k, { ...g, hits: 1 });
    else { c.hits++; if (g.sev > c.sev) Object.assign(c, g, { hits: c.hits }); }
  }
  return [...by.values()].sort((a, b) => b.sev * Math.sqrt(b.hits) - a.sev * Math.sqrt(a.hits)).slice(0, n);
}
export function summarize(runs) {
  const lines = [];
  const json = {};
  const byRegion = new Map();
  for (const r of runs) {
    if (!byRegion.has(r.region)) byRegion.set(r.region, []);
    byRegion.get(r.region).push(r);
  }
  for (const [region, rs] of byRegion) {
    const all = rs.flatMap((r) => r.glitches);
    const counts = Object.fromEntries(TYPES.map((t) => [t, 0]));
    for (const g of all) counts[g.type]++;
    lines.push(`== ${region}: ${rs.map((r) => `${r.spec} ${r.km} km in ${r.simS} s, ${(r.coverage.share * 100).toFixed(0)}% of edges, ${r.recoveries} recoveries`).join('; ')}`);
    lines.push('   counts ' + TYPES.map((t) => `${t} ${counts[t]}`).join(', '));
    const blame = {};
    for (const g of all) blame[g.blame] = (blame[g.blame] || 0) + 1;
    lines.push('   by cause ' + Object.entries(blame).map(([k, n]) => `${k} ${n}`).join(', '));
    const worst = {};
    for (const t of TYPES) {
      const w = worstPlaces(all, t);
      if (!w.length) continue;
      worst[t] = w;
      lines.push(`   ${t}:`);
      for (const g of w) lines.push(`     [${g.blame}] (${g.x}, ${g.z}) edge ${g.edge} "${g.street}" [${g.cls}${g.bridge ? ' bridge' : ''}${g.oneway ? ' oneway' : ''}] x${g.hits} sev ${g.sev}: ${g.cause} | ${g.spec} seed ${g.seed} step ${g.step}${g.dy !== undefined ? ' dy ' + g.dy : ''}`);
    }
    json[region] = { blame, runs: rs.map((r) => ({ spec: r.spec, seed: r.seed, km: r.km, simS: r.simS, steps: r.steps, recoveries: r.recoveries, coverage: r.coverage, counts: r.counts, legs: r.legs.length })), counts, worst };
  }
  return { text: lines.join('\n'), json };
}

const isMain = process.argv[1] && process.argv[1].endsWith('longdrive.mjs');
if (isMain) {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const regions = (arg('--region', REGIONS.join(','))).split(',');
  const km = +arg('--km', 60);
  const seed = +arg('--seed', 1);
  const specs = arg('--specs', 'sedan,truck').split(',');
  const until = +arg('--until', -1);
  const mesh = process.argv.includes('--mesh');
  const out = arg('--json', new URL('../docs/longdrive.json', import.meta.url).pathname);
  const runs = [];
  for (const id of regions) {
    const t0 = Date.now();
    const W = buildWorld(id);
    for (const spec of specs) {
      const t1 = Date.now();
      // The truck drives a shorter way (a quarter), the sedan the whole.
      const r = runLongDrive(W, { region: id, seed, spec, km: spec === 'sedan' ? km : Math.max(2, km / 4), until, sampleM: mesh ? 20 : 0 });
      if (until >= 0) { console.log(JSON.stringify(r.car)); process.exit(0); }
      if (mesh && r.samples.length) {
        const bad = await meshPass(W, r.samples);
        for (const s of bad) {
          r.counts.mesh++;
          r.glitches.push({ type: 'mesh', blame: 'road', region: id, spec, seed, step: s.step, t: +(s.step * DT).toFixed(2), x: +s.x.toFixed(2), z: +s.z.toFixed(2), y: s.g, heading: 0, speed: 0, edge: s.edge, street: W.city.edges[s.edge] ? W.city.edges[s.edge].name || '' : '', driverEdge: s.edge, cls: W.city.edges[s.edge] ? W.city.edges[s.edge].cls : '', sev: s.dy === null ? 1 : Math.abs(s.dy), dy: s.dy, cause: s.dy === null ? `no drawn ground under a wheel${s.over !== null ? ` (the nearest face over it at y ${s.over}${s.overWhat ? ', ' + s.overWhat : ''})` : ' (nothing drawn at all)'}` : `drawn ${s.what || 'ground'} ${s.dy > 0 ? 'over' : 'under'} the physics ground by ${Math.abs(s.dy).toFixed(2)} m (physics surface ${s.surf})` });
        }
      }
      r.samples = null;
      r.live = null;
      runs.push(r);
      console.log(`${id} ${spec}: ${r.km} km, ${r.simS} s sim, coverage ${(r.coverage.share * 100).toFixed(0)}%, ${JSON.stringify(r.counts)} (${((Date.now() - t1) / 1000).toFixed(1)} s)`);
    }
    console.log(`${id} built and driven in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }
  const S = summarize(runs);
  console.log(S.text);
  // The JSON: the summary, and the glitches (the first 15 of each type and region).
  const keep = [], seen = {};
  for (const g of runs.flatMap((r) => r.glitches)) {
    const k = g.region + g.type;
    seen[k] = (seen[k] || 0) + 1;
    if (seen[k] <= 15) keep.push(g);
  }
  // (One line per glitch and per worst place: a smaller file that diffs well.)
  const lines = (a) => '[\n' + a.map((g) => '  ' + JSON.stringify(g)).join(',\n') + '\n ]';
  const sum = Object.entries(S.json).map(([r, v]) => `  ${JSON.stringify(r)}: { "blame": ${JSON.stringify(v.blame)}, "counts": ${JSON.stringify(v.counts)}, "runs": ${JSON.stringify(v.runs)}, "worst": {${Object.entries(v.worst).map(([t, w]) => `\n   ${JSON.stringify(t)}: ${lines(w)}`).join(',')} } }`).join(',\n');
  if (out !== 'none') fs.writeFileSync(out, `{ "seed": ${seed}, "km": ${km}, "specs": ${JSON.stringify(specs)}, "mesh": ${mesh},\n "summary": {\n${sum}\n },\n "glitches": ${lines(keep)}\n}\n`);
}
