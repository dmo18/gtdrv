// AI traffic: cars that follow the lanes of the road graph, turn at
// junctions, stop for red lights, give way and keep their distance.
//
// The core (createDriver / placeDriver / driveStep) is pure logic and is
// tested in node. createTraffic is the game system that spawns and
// despawns traffic around the player.
//
// Each driver keeps a short local path as a polyline: the lane of the
// edge it is on (A -> B), a curve through the next junction (B -> C) and
// the lane of the following edge (C -> D). When the car gets onto C -> D
// the route moves one hop on and the polyline is rebuilt.
import { lanesPerDirection, laneOffset, signalState, signalClusters, canDrive } from '../world/citygen.js';
import { createVehicle, steerLock, VEHICLE_SPECS } from '../entities/vehicle.js';
import { inView, seenClear, lastView, VIEW_FAR_M } from '../core/viewcheck.js';
import { boxesOverlap, SPAWN_GAP } from '../core/spawnclear.js';
import { beginSpawnStep, takeSpawn, spawnsLeft, belowLiveCap, createWarmer, SPAWNER } from '../core/spatial.js';
import { exitPosition } from '../entities/onfoot.js';
import { clamp, createRng } from '../core/rng.js';
import { createYield, stepYield, pullShift, collectSirens, crossHoldAny, sirenBehind, PULL_SPEED, createMakeWay, stepMakeWay } from '../core/yield.js';
import { driverFactor, edgeCruise, driverAccel, driverBrake, driverTurn, createAccelLimit, stepAccelLimit } from '../core/trafficspeed.js';
import { limitMph, mphToMs } from '../core/realfeel.js';
import { pickTrafficService, onCallDraw, TRAFFIC_RULES } from '../entities/servicevehicles.js';
import { stopDistance, drawnLanePoint } from '../world/junctions.js';
import { TIERS, drawnQuality } from '../core/tiers.js';
import { quietLeft, quietCap, quietSpawnOk } from '../core/quietstart.js';

// A lane point on the drawn lane (world/junctions.js drawnLanePoint: its
// edge's drawn strip, `eoff` and a tapered end's `stripShift`).
const lanePoint = drawnLanePoint;

const K = 12; // interior samples of the junction path
const NPTS = K + 4; // A, B, K samples, C, D
const NSEG = NPTS - 1;
const IB = 1;
const IC = K + 2;

const STRAIGHT = 0, RIGHT = 1, LEFT = 2, UTURN = 3;

// Kept for src/systems/police.js (its cruisers read it); traffic itself reads the limit (core/realfeel.js).
export const LANE_SPEED = { street: 11, avenue: 16, causeway: 18 };
const TURN_SPEED = [0, 4.5, 5.5, 3.5]; // [straight, right, left, U-turn]; only the U-turn is used now
const BEND_ACC = 3; // m/s^2 of lateral acceleration a bend is driven at, at most
const BEND_AIM_K = 1 / 40; // 1/m: a straight-on curve tighter than this is steered like a turn
const MIN_GAP = 3.5; // standstill gap to the car ahead (m)
// A walker in the lane (the player on foot): half their width, how far
// beside the car's own half width still counts as in the way, and the
// extra room a car keeps to a person (it stops MIN_GAP + this short).
const WALKER_R = 0.35, WALKER_CLEAR = 0.6, WALKER_EXTRA = 1.5;
const YIELD_CREEP = 2; // m/s: a car held at a line or in a queue edging right for a siren
const YIELD_SEEK = 3; // m/s: a car giving way rolling on beside parked cars to a gap
const STOPLINE_BACK = 1; // stop line sits this far before the junction box
const LEFT_R = 11; // left turns are wide so opposing left turns pass
const CLOSE_GAP = 2; // m: a car this close ahead of the bumper stops this one, on the path or not
const MERGE_NEAR = 35, MERGE_IN = 10; // m: the zipper holds this close to the exit, the other this close to its turn
const DEAD_END_KEEP = 0.5; // m: a dead end's U-turn stays this far short of the end node
const CURB_TURN_R = 12; // m: a turn whose inside curbs allow no wider radius is a curb turn (rear-axle aim)
const TURN_AIM_RAMP = 4; // m before and after a turn over which the steering aim moves to the rear axle and back
// Traffic stays off the airfield causeway for now: where it meets the
// islet, city.shoreDist dips below 2 m and the vehicle's keep-on-land
// push stops cars dead. Raise this once that seam is fixed.
const CAUSEWAY_WEIGHT = 0;

const legacyLaneSpeed = (e) => (e.causeway ? LANE_SPEED.causeway : e.avenue ? LANE_SPEED.avenue : LANE_SPEED.street);
// The limit in m/s (the map's edge.mph, else by name and class: core/realfeel.js).
const laneSpeedOf = (e) => mphToMs(limitMph(e));
// Lanes of an edge driven away from node `from` (docs/MAP.md "Edge contract").
const lanesFrom = (e, from) => lanesPerDirection(e, e.a === from);
// A stop sign at node n for traffic arriving on edge e (world/miami.js:
// the minor approaches, or all of them where none is a main road).
const STOP_WAIT = 0.8; // s at a standstill on the line
export const STEADY_M = 450; // m a staged car stays steady (past a 420 m trap run)
// Stunt ramps stand in the lane of real streets (a jump event's Kicker,
// world/eventspots.js). A driver goes over one at a crawl, well under the
// speed that throws a craft off its crest (systems/stunts.js LAUNCH_VY,
// 1.6 m/s of climb: 6.4 m/s on a 1 in 4 slope). At the limit a bus flew
// off the two on Ocean Drive, landed badly (the bad landing is combat
// damage), its driver got out and ran, and the empty bus stood in the
// lane for good: the a1 Ocean Drive trip lost up to 100 s pushing it.
export const RAMP_CRAWL = 4; // m/s over a ramp
const RAMP_LOOK = 60; // m ahead a driver looks for one
// The speed a car may have now to be at RAMP_CRAWL on reaching a land ramp
// on its way (braking at `brake`), RAMP_CRAWL while on one; Infinity when
// none is ahead. Allocates nothing.
export function rampSpeed(spots, v, brake) {
  const hx = Math.cos(v.heading), hz = Math.sin(v.heading);
  const halfL = v.spec.length / 2, halfW = v.spec.width / 2;
  let best = Infinity;
  for (let i = 0; i < spots.length; i++) {
    const sp = spots[i];
    if (sp.water) continue;
    const rx = sp.x - v.x, rz = sp.z - v.z;
    const along = rx * hx + rz * hz;
    if (along > RAMP_LOOK + sp.r) continue;
    // The ramp's half extents along and across this car's way.
    const c = Math.abs(sp.ax * hx + sp.az * hz), s = Math.sqrt(Math.max(0, 1 - c * c));
    const hAlong = c * sp.half + s * sp.width / 2, hAcross = s * sp.half + c * sp.width / 2;
    if (along < -hAlong - halfL || Math.abs(-rx * hz + rz * hx) > hAcross + halfW) continue;
    const d = along - hAlong - halfL;
    const lim = d <= 0 ? RAMP_CRAWL : Math.sqrt(RAMP_CRAWL * RAMP_CRAWL + 2 * brake * d);
    if (lim < best) best = lim;
  }
  return best;
}
function stopSignFor(city, n, e) {
  if (!n.stop || n.signal) return false;
  if (!e.avenue) return true;
  for (let i = 0; i < n.edges.length; i++) if (!city.edges[n.edges[i]].avenue) return false;
  return true;
}
const extAt = (node, e) => (e.horizontal ? node.hx : node.hz);
// Roads at a node, walking-only streets (e.ped) not counted.
function roadsAt(city, n) {
  let k = 0;
  for (let i = 0; i < n.edges.length; i++) if (!city.edges[n.edges[i]].ped) k++;
  return k;
}
const otherEnd = (e, from) => (e.a === from ? e.b : e.a);

// Scratch objects (no allocations per step).
const LP = { x: 0, z: 0, heading: 0 };
const EXIT = { x: 0, z: 0, ok: false };
const LA = { x: 0, z: 0, ux: 0, uz: 0 };
const PR = { along: 0, lat: 0, ux: 0, uz: 0 };

export function createDriver(city, rng) {
  const dr = {
    city, rng,
    // Stagger offset for the sparse checks; seeded so runs are repeatable.
    id: Math.floor(rng.next() * 1e9),
    speedFactor: driverFactor(rng.next()),
    // Route: hop 0 (current), hop 1 (after the next junction), hop 2.
    e0: -1, f0: -1, l0: 0, e1: -1, f1: -1, l1: 0, e2: -1, f2: -1,
    t1: STRAIGHT, t2: STRAIGHT,
    px: new Float64Array(NPTS), pz: new Float64Array(NPTS), cum: new Float64Array(NPTS),
    ux: new Float64Array(NSEG), uz: new Float64Array(NSEG), slen: new Float64Array(NSEG),
    stopS: 0, turnSpeed: 5, rmin: 6, halfW: 0.95, curbTurn: false,
    seg: 0, s: 0, lat: 0, latAbs: 0,
    tick: 0,
    // Results of the sparse scan.
    obsGap: Infinity, obsSpeed: 0, obsAlong: Infinity, obsVeh: null, forWalker: false,
    boxBusy: false, boxOcc: false, oncoming: false, exitBlocked: false,
    // Timers and state.
    yieldTime: 0, oncomingTime: 0, blockedTime: 0, waitTime: 0, noProgress: 0, nextAround: 6, pause: 0,
    nudge: 0, // small sideways shift away from things beside the lane
    yClear: Infinity, yClearAll: Infinity, // m right of the lane line to the nearest standing (any) thing beside or just ahead
    mode: 0, // 0 normal, 1 backing up, 2 steering around
    modeTime: 0, tries: 0, aroundVeh: null, offset: 0, override: 0,
    junctions: 0, targetSpeed: 0, inJunction: false,
    stopDone: false, stopWait: 0, // the stop sign of the junction ahead
    sigDec: 0, sigE: -1, sigN: -1, // the light ahead: 0 not decided, 1 stop, 2 go (for edge sigE to node sigN)
    steady: false, // a staged event car: holds its speed and lane (no lights, signs, turns, pauses)
    stageX: 0, stageZ: 0, // where a steady car was staged (it is released STEADY_M m on)
    stuck: false, dead: false,
    // Real-feel rates (core/trafficspeed.js), spread by the driver's id.
    accel: 2, brake: 3, turnV: 5, al: createAccelLimit(),
    yld: createYield(), yShift: 0, yFull: 0, crossHold: false, // giving way to a siren (src/core/yield.js)
    plan: null, planI: 0, planMiss: 0, // a planned route (pickNext), none for traffic
    offWalks: false, // an ambient traffic car: never onto a walking-only street (e.ped; createTraffic sets it)
    arterial: false, // keeps to the arterials where it can (a bus: placeDriver)
  };
  dr.accel = driverAccel(dr.id);
  dr.brake = driverBrake(dr.id);
  dr.turnV = driverTurn(dr.id);
  return dr;
}

function turnType(city, ea, fa, eb, fb) {
  const A = city.edges[ea], Bd = city.edges[eb];
  const a0 = city.nodes[fa], a1 = city.nodes[otherEnd(A, fa)];
  const b0 = city.nodes[fb], b1 = city.nodes[otherEnd(Bd, fb)];
  const hx = (a1.x - a0.x) / A.length, hz = (a1.z - a0.z) / A.length;
  const gx = (b1.x - b0.x) / Bd.length, gz = (b1.z - b0.z) / Bd.length;
  const dot = hx * gx + hz * gz;
  if (dot > 0.7) return STRAIGHT;
  if (dot < -0.7) return UTURN;
  return hx * gz - hz * gx > 0 ? RIGHT : LEFT;
}

// Random next edge out of `node`, arriving along `edgeId`. No U-turns
// unless it is a dead end; going straight is a little more likely.
// A driver with a plan (dr.plan, an array of edge ids, and its cursor
// dr.planI; scripts/longdrive.mjs) takes the planned edge while it leaves
// this node, else drops the plan and picks as below.
function pickNext(dr, edgeId, nodeId) {
  const city = dr.city;
  const n = city.nodes[nodeId];
  if (dr.plan) {
    if (dr.planI < dr.plan.length) {
      const id = dr.plan[dr.planI];
      const e = city.edges[id];
      if (e && (e.a === nodeId || e.b === nodeId)) {
        dr.planI++;
        return id;
      }
    }
    dr.planMiss = (dr.planMiss || 0) + 1;
  }
  if (n.edges.length <= 1) return edgeId;
  const from = otherEnd(city.edges[edgeId], nodeId);
  // The draw over the street weights without the walking-street rule
  // first, so a car picks just as before wherever that pick is still
  // allowed; only a pick that is now barred (a walking-only street, or a
  // road that ends in one) is drawn again over the allowed ways.
  // (Only for an ambient traffic car, dr.offWalks: the police, the crew
  // and the test drivers pick as before.)
  let last = drawNext(dr, edgeId, from, nodeId, false);
  if (!dr.offWalks) {
    if (last === edgeId) {
      // Only excluded roads lead on: a legal one anyway (a one-way is never
      // entered against its direction), else back the way it came where
      // that is legal, else anything rather than stand.
      for (let i = 0; i < n.edges.length; i++) if (n.edges[i] !== edgeId && canDrive(city.edges[n.edges[i]], nodeId) && !city.edges[n.edges[i]].causeway) return n.edges[i];
      if (canDrive(city.edges[edgeId], nodeId)) return edgeId;
      for (let i = 0; i < n.edges.length; i++) if (n.edges[i] !== edgeId) return n.edges[i];
    }
    return last;
  }
  if (last !== edgeId && weightOf(dr, edgeId, from, last, nodeId, true) <= 0) last = drawNext(dr, edgeId, from, nodeId, true);
  if (last === edgeId) {
    // The same for an ambient car, but never onto a walking-only street (e.ped, Espanola Way, Lincoln Road): a road whose
    // only way on is one turns the car round instead. A street that leads
    // on is taken before turning round, and turning round before one that
    // only ends.
    for (let i = 0; i < n.edges.length; i++) if (n.edges[i] !== edgeId && fallbackOk(city, n.edges[i], nodeId) && roadEndAhead(city, n.edges[i], nodeId) !== 1) return n.edges[i];
    if (canDrive(city.edges[edgeId], nodeId)) return edgeId;
    for (let i = 0; i < n.edges.length; i++) if (n.edges[i] !== edgeId && fallbackOk(city, n.edges[i], nodeId)) return n.edges[i];
    for (let i = 0; i < n.edges.length; i++) if (n.edges[i] !== edgeId && !city.edges[n.edges[i]].ped) return n.edges[i];
    for (let i = 0; i < n.edges.length; i++) if (n.edges[i] !== edgeId) return n.edges[i];
  }
  return last;
}

// A legal road out of `node` for pickNext's fallback: no causeway, no walking-only street.
function fallbackOk(city, id, node) {
  const e = city.edges[id];
  return canDrive(e, node) && !e.causeway && !e.ped;
}

// One weighted draw of the way on out of `nodeId` (edgeId itself when
// nothing has weight). `walk`: with the walking-street rule (weightOf).
function drawNext(dr, edgeId, from, nodeId, walk) {
  const n = dr.city.nodes[nodeId];
  let total = 0;
  for (let i = 0; i < n.edges.length; i++) {
    const id = n.edges[i];
    if (id === edgeId) continue;
    total += weightOf(dr, edgeId, from, id, nodeId, walk);
  }
  let r = dr.rng.next() * total;
  let last = edgeId;
  for (let i = 0; i < n.edges.length; i++) {
    const id = n.edges[i];
    if (id === edgeId) continue;
    const w = weightOf(dr, edgeId, from, id, nodeId, walk);
    if (w <= 0) continue;
    last = id;
    r -= w;
    if (r <= 0) return id;
  }
  return last;
}

function weightOf(dr, ea, fa, eb, fb, walk) {
  const e = dr.city.edges[eb];
  // One-way streets only along their direction (real traffic keeps the law).
  if (!canDrive(e, fb)) return 0;
  // Never onto a walking-only street (the walking player and the crowd are there).
  if (walk && e.ped) return 0;
  // A bus only onto a main road (where none leads on: pickNext's fallback).
  if (dr.arterial && !isArterial(e)) return 0;
  let w = turnType(dr.city, ea, fa, eb, fb) === STRAIGHT ? (dr.steady ? 60 : 1.7) : 1;
  if (e.causeway) w *= CAUSEWAY_WEIGHT;
  // Busy main roads, calm side streets (streetShare below).
  if (!dr.steady) w *= streetShare(e);
  // A street that only ends (0.13.5): through traffic does not drive into
  // a cul-de-sac; a road to the crop edge is taken now and then.
  // (With the walking-street rule a road that ends in one ends: roadEndAhead.)
  const de = walk ? roadEndAhead(dr.city, eb, fb) : deadEndAhead(dr.city, eb, fb);
  if (de) w *= de === 2 ? CROP_END_WEIGHT : 0;
  // A one-way loop too small to drive round (pickNext's fallback can still take it).
  if (microLoops(dr.city)[eb]) return 0;
  return w;
}

// The edges of one-way loops of two or three edges and under MICRO_LOOP_M
// all round. The map draws a few such knots (South Beach, 6th Street at
// (3870, 483): 9 -> 145 -> 1328 -> 9, 19 m round): a car sent round one
// turned 120 degrees every 5 m and ran up on the sidewalk (v0.58 traffic
// audit, seed 2). Through traffic passes them by. Cached per city.
const MICRO_LOOP_M = 30;
const LOOP_CACHE = new WeakMap();
export function microLoops(city) {
  let m = LOOP_CACHE.get(city);
  if (m) return m;
  const E = city.edges || [];
  m = new Uint8Array(E.length);
  const outOf = (node, skip) => {
    // The one-way edges leaving `node` (their a end).
    const n = city.nodes[node];
    const out = [];
    if (!n || !n.edges) return out;
    for (const id of n.edges) { const e = E[id]; if (e && id !== skip && e.oneway && e.a === node) out.push(id); }
    return out;
  };
  for (let i = 0; i < E.length; i++) {
    const e = E[i];
    if (!e || !e.oneway || !(e.length < MICRO_LOOP_M)) continue;
    for (const j of outOf(e.b, i)) {
      const f = E[j];
      if (f.b === e.a && e.length + f.length < MICRO_LOOP_M) { m[i] = m[j] = 1; continue; }
      for (const k of outOf(f.b, j)) {
        const g = E[k];
        if (g.b === e.a && e.length + f.length + g.length < MICRO_LOOP_M) m[i] = m[j] = m[k] = 1;
      }
    }
  }
  LOOP_CACHE.set(city, m);
  return m;
}

// Does edge `edgeId`, driven away from `from`, run (through two-way
// bends only) into a node with no other road? 0 no, 1 a dead end (the
// barricades of world/deadends.js), 2 the crop edge of the region.
// A crop end reached over a one-way counts as 1: no legal way back from
// it (scripts/longdrive.mjs: a car on the Rickenbacker Causeway's cut
// outbound carriageway in South turned at its end onto the one-way the
// wrong way, over the median, and back in, for good).
// Cached per city, two entries an edge (0 unknown, else value + 1).
const DEAD_CACHE = new WeakMap();
const CROP_END_WEIGHT = 0.2;
const DEAD_HOPS = 16;
export function deadEndAhead(city, edgeId, from) {
  return endAhead(city, edgeId, from, false);
}
// The same for traffic: a walking-only street (e.ped, Espanola Way,
// Lincoln Road) is no road here, so a street that leads on only into one
// ends (James Avenue at Lincoln Road), and a street with one at each end
// (Lincoln Court) ends both ways. Its own cache.
export function roadEndAhead(city, edgeId, from) {
  return endAhead(city, edgeId, from, true);
}
function endAhead(city, edgeId, from, noPed) {
  let c = DEAD_CACHE.get(city);
  if (!c) {
    c = { memo: new Int8Array(city.edges.length * 2), road: new Int8Array(city.edges.length * 2), crop: null };
    if (city.roadEnds) {
      c.crop = new Uint8Array(city.nodes.length);
      for (const re of city.roadEnds) if (re && re.node >= 0) c.crop[re.node] = 1;
    }
    DEAD_CACHE.set(city, c);
  }
  const memo = noPed ? c.road : c.memo;
  const e0 = city.edges[edgeId];
  const slot = 2 * edgeId + (from === e0.a ? 0 : 1);
  if (memo[slot]) return memo[slot] - 1;
  let e = e0, node = otherEnd(e0, from), res = 0, oneway = !!e0.oneway;
  for (let k = 0; k < DEAD_HOPS; k++) {
    const n = city.nodes[node];
    let roads = n.edges.length, other = n.edges[0] === e.id ? n.edges[1] : n.edges[0];
    if (noPed) {
      roads = 0;
      other = -1;
      for (let i = 0; i < n.edges.length; i++) {
        const id = n.edges[i];
        if (city.edges[id].ped && id !== e.id) continue;
        roads++;
        if (id !== e.id) other = id;
      }
    }
    if (roads === 1) {
      res = c.crop && c.crop[node] && !oneway ? 2 : 1;
      break;
    }
    if (roads !== 2 || other < 0) break;
    const next = city.edges[other];
    if (!canDrive(next, node)) break;
    if (next.oneway) oneway = true;
    e = next;
    node = otherEnd(next, node);
  }
  memo[slot] = res + 1;
  return res;
}

// The lane on edge `edgeId` driven away from `from`: lane 0 is the inner
// (left) lane, so left turns and U-turns take it and right turns the
// outer one; straight on keeps the lane it had where it can.
function laneFor(dr, edgeId, from, turnOut, prevLane, prevEdge) {
  const e = dr.city.edges[edgeId];
  const n = lanesFrom(e, from);
  if (n < 2) return 0;
  if (turnOut === RIGHT) return n - 1;
  if (turnOut === LEFT || turnOut === UTURN) return 0;
  if (prevEdge >= 0 && prevLane < n) return prevLane;
  return Math.min(n - 1, Math.floor(dr.rng.next() * n));
}

function setPt(dr, i, x, z) {
  dr.px[i] = x;
  dr.pz[i] = z;
}

// Build the polyline for hops 0 and 1.
function buildPath(dr) {
  const city = dr.city;
  const e0 = city.edges[dr.e0], e1 = city.edges[dr.e1];
  const F = city.nodes[dr.f0], T = city.nodes[dr.f1];
  const N2 = city.nodes[otherEnd(e1, dr.f1)];
  lanePoint(city, e0, dr.f0, Math.min(extAt(F, e0), e0.length * 0.3), dr.l0, LP);
  setPt(dr, 0, LP.x, LP.z);
  // Sample the shift where the painted lane ends. Inside the junction
  // its extrapolated taper can put the entire approach through a mast.
  const trim = city.roadGeo?.trim;
  const approach = trim ? trim[2 * e0.id + (T.id === e0.b ? 1 : 0)] : 0;
  const inset = Math.max(0, approach - extAt(T, e0));
  lanePoint(city, e0, dr.f0, e0.length - extAt(T, e0) - inset, dr.l0, LP);
  const h0x = Math.cos(LP.heading), h0z = Math.sin(LP.heading);
  let bx = LP.x + h0x * inset, bz = LP.z + h0z * inset;
  lanePoint(city, e1, dr.f1, extAt(T, e1), dr.l1, LP);
  let cx = LP.x, cz = LP.z;
  const h1x = Math.cos(LP.heading), h1z = Math.sin(LP.heading);
  lanePoint(city, e1, dr.f1, e1.length - Math.min(extAt(N2, e1), e1.length * 0.3), dr.l1, LP);
  const dx = LP.x, dz = LP.z;
  const t = dr.t1;
  let back = 0; // how far the curve starts before the box edge
  dr.curbTurn = false;

  if (t === UTURN) {
    // Keyhole: tangent out to a circle beyond the node, round it to the
    // left, and tangent back into the opposite lane.
    // Stay near the median when rounding onto the opposite carriageway.
    const split = e0.oneway && e1.oneway && e0 !== e1;
    let R = split ? dr.rmin : Math.max(dr.rmin, 7);
    const lead = R * (split ? 0.2 : 0.7);
    let qx = T.x + h0x * lead, qz = T.z + h0z * lead;
    // A dead end (0.13.5): a barricade or the road end posts stand just
    // past the node (world/deadends.js), so the turn is as tight as the
    // car can make it and stays short of the node, between the two lanes.
    // (A1c: a road end at a finished region's crop, node.cropEnd, too: its
    // barrier stands just past the node.)
    // (A road whose only way on is a walking-only street ends there too:
    // the turn stays out of the walking street's mouth.)
    if (T.edges.length === 1 || T.cropEnd || (dr.offWalks && roadsAt(city, T) === 1)) {
      const R2 = dr.rmin;
      const nx = -h0z, nz = h0x;
      const latB = (bx - T.x) * nx + (bz - T.z) * nz, latC = (cx - T.x) * nx + (cz - T.z) * nz;
      const qa = -(R2 + DEAD_END_KEEP), ql = (latB + latC) / 2;
      const db = latB - ql, dc = latC - ql;
      // Along the road from the node: outside the circle, before it.
      let aB = Math.min((bx - T.x) * h0x + (bz - T.z) * h0z, qa - Math.sqrt(Math.max(0, R2 * R2 - db * db)) - 0.6);
      let aC = Math.min((cx - T.x) * h0x + (cz - T.z) * h0z, qa - Math.sqrt(Math.max(0, R2 * R2 - dc * dc)) - 0.6);
      // Room on the edge for it (else the wide keyhole as before).
      const room = -(e0.length - Math.min(extAt(F, e0), e0.length * 0.3)) + 1;
      const roomOk = aB > room && aC > room;
      // A crop end turns tight even where the room check failed (its barrier
      // stands just past the node), but its turn points are kept on the
      // edge: never drawn back past the edge's start, over the curb (C2).
      if (roomOk || T.cropEnd) {
        if (!roomOk) {
          aB = Math.max(aB, room);
          aC = Math.max(aC, room);
        }
        R = R2;
        qx = T.x + h0x * qa + nx * ql;
        qz = T.z + h0z * qa + nz * ql;
        bx = T.x + h0x * aB + nx * latB;
        bz = T.z + h0z * aB + nz * latB;
        cx = T.x + h0x * aC + nx * latC;
        cz = T.z + h0z * aC + nz * latC;
      }
    }
    const a0 = tangentAngle(bx, bz, qx, qz, R, h0x, h0z, 1);
    const a1 = tangentAngle(cx, cz, qx, qz, R, h0x, h0z, -1);
    // Going left means the position angle decreases.
    let sweep = a0 - a1;
    while (sweep <= 0) sweep += Math.PI * 2;
    for (let i = 0; i < K; i++) {
      const a = a0 - (sweep * i) / (K - 1);
      setPt(dr, IB + 1 + i, qx + Math.cos(a) * R, qz + Math.sin(a) * R);
    }
  } else {
    let k0, k1;
    if (t === STRAIGHT) {
      const L = Math.hypot(cx - bx, cz - bz);
      k0 = k1 = L / 3;
    } else {
      // Corner where the two lane lines meet.
      const wx = cx - bx, wz = cz - bz;
      const den = h0x * h1z - h0z * h1x;
      let dB = (wx * h1z - wz * h1x) / den;
      let dC = (wx * h0z - wz * h0x) / den;
      // (A bend is no junction: no opposing left turn to pass, and a wide
      // curve there runs off a short bent street, 0.13.5.)
      let rWant = t === LEFT && !T.bend ? Math.max(LEFT_R, dr.rmin, Math.min(dB, dC) * 1.25) : dr.rmin;
      // Never wider than the two edges hold (0.13.5: onto a 15 m link of a
      // cluster junction the curve ended past the link's far node, and cars
      // ran 5 to 7 m off it into each other).
      if (t === LEFT) rWant = Math.max(dr.rmin, Math.min(rWant, dC + e1.length * 0.45 - extAt(T, e1), dB + e0.length * 0.6 - extAt(T, e0)));
      const ox = bx + h0x * dB, oz = bz + h0z * dB; // corner
      // Never wider than the inside curbs allow (scripts/longdrive.mjs: a
      // left turn from the left lane of a one-way onto another, LEFT_R
      // wide, ran 3 m over the corner of the junction; a wide box did the
      // same with a curve as wide as the box). The curve keeps half the car
      // and a margin inside both curbs of the corner; the turn starts later
      // (and ends sooner) when the lane lines meet further off.
      const left = t === LEFT;
      const capR = insideCap(e0, dr.f0, dr.l0, e1, dr.f1, dr.l1, left, dr.halfW + 0.3, h0x, h0z, h1x, h1z);
      const cap = Math.max(dr.rmin, capR);
      // The inside corner's curbs close enough to bind (a right turn, a left
      // from a one-way): the steering aims from the rear axle (driveStep).
      dr.curbTurn = capR < CURB_TURN_R;
      if (rWant > cap) rWant = cap;
      if (dB > cap) {
        back = cap - dB;
        dB = cap;
        bx = ox - h0x * dB;
        bz = oz - h0z * dB;
      }
      if (dC > cap) {
        dC = cap;
        cx = ox + h1x * dC;
        cz = oz + h1z * dC;
      }
      if (dB < rWant) {
        back = rWant - dB;
        dB = rWant;
        bx = ox - h0x * dB;
        bz = oz - h0z * dB;
      }
      if (dC < rWant) {
        dC = rWant;
        cx = ox + h1x * dC;
        cz = oz + h1z * dC;
      }
      // Reserve the far end of a short exit for its next bend. Otherwise
      // the final segment can point backwards, reversing the steering.
      if (t === RIGHT && e1.length < 20 && !T.bend) {
        const room = Math.max(2, e1.length * 0.55 - ((ox - T.x) * h1x + (oz - T.z) * h1z));
        if (dC > room) {
          dC = room;
          cx = ox + h1x * dC;
          cz = oz + h1z * dC;
        }
      }
      k0 = 0.5523 * dB;
      k1 = 0.5523 * dC;
    }
    const p1x = bx + h0x * k0, p1z = bz + h0z * k0;
    const p2x = cx - h1x * k1, p2z = cz - h1z * k1;
    for (let i = 0; i < K; i++) {
      const u = (i + 1) / (K + 1), w = 1 - u;
      const b0 = w * w * w, b1 = 3 * w * w * u, b2 = 3 * w * u * u, b3 = u * u * u;
      setPt(dr, IB + 1 + i, b0 * bx + b1 * p1x + b2 * p2x + b3 * cx, b0 * bz + b1 * p1z + b2 * p2z + b3 * cz);
    }
  }
  setPt(dr, IB, bx, bz);
  setPt(dr, IC, cx, cz);
  setPt(dr, IC + 1, dx, dz);
  dr.cum[0] = 0;
  for (let i = 0; i < NSEG; i++) {
    const ex = dr.px[i + 1] - dr.px[i], ez = dr.pz[i + 1] - dr.pz[i];
    const L = Math.hypot(ex, ez);
    dr.slen[i] = L;
    dr.ux[i] = L > 1e-9 ? ex / L : h0x;
    dr.uz[i] = L > 1e-9 ? ez / L : h0z;
    dr.cum[i + 1] = dr.cum[i] + L;
  }
  dr.stopS = dr.cum[IB] + back - STOPLINE_BACK;
  // On a real map, the painted stop bar (world/junctions.js): the car's
  // front stops at it, however far the junction reaches.
  const bar = stopDistance(city, dr.e0, dr.f1);
  if (bar > 0) dr.stopS = Math.min(dr.stopS, dr.cum[IB] + back + extAt(T, e0) - bar);
  // Turns at 9 to 13 mph by driver (a right turn no faster than 5 m/s: the curb radius); a U-turn as before.
  const ts = t === UTURN ? TURN_SPEED[UTURN] : t === RIGHT ? Math.min(dr.turnV, 5) : dr.turnV;
  dr.turnSpeed = t === STRAIGHT ? Math.min(legacyLaneSpeed(e0), legacyLaneSpeed(e1)) : ts; // (straight on: the old lane speeds, so cruisers are not held to the limit)
  // Straight on round a bend (a ramp's chain of short edges): no faster
  // than the curve's tightest radius holds at BEND_ACC (scripts/
  // longdrive.mjs: at lane speed the cars ran 1 m wide onto the curbs).
  if (t === STRAIGHT) {
    let kmax = 0;
    for (let i = IB; i < IC; i++) {
      const cr = dr.ux[i] * dr.uz[i + 1] - dr.uz[i] * dr.ux[i + 1], dt = dr.ux[i] * dr.ux[i + 1] + dr.uz[i] * dr.uz[i + 1];
      const len = (dr.slen[i] + dr.slen[i + 1]) / 2;
      const k = len > 0.05 ? Math.abs(Math.atan2(cr, dt)) / len : 0;
      if (k > kmax) kmax = k;
    }
    if (kmax > 1e-3) dr.turnSpeed = Math.min(dr.turnSpeed, Math.max(Math.min(dr.turnV, 5), Math.sqrt(BEND_ACC / kmax)));
    // Aim from the center on bridge entries so the nose clears the rails.
    dr.curbTurn = kmax > BEND_AIM_K && !(e1.bridge && !e0.bridge);
  }
}

// Room from the center of `lane` (driven away from `from`) to the curb on
// its left (left) or right at a corner: the strip's edge, gutter
// included, less the parking lane on that side (it ends before the
// junction, where the curb comes out to the lane).
function curbRoom(e, from, lane, left) {
  const fwd = e.a === from;
  const off = e.off || 0, hw = (e.width || 0) / 2;
  const lo = laneOffset(e, lane, fwd);
  const park = (left === fwd ? e.parkL : e.parkR) || 0;
  if (left) return lo + (fwd ? hw - off : hw + off) - park;
  return (fwd ? hw + off : hw - off) - lo - park;
}

// The widest turn radius whose circle (tangent to both lane lines, which
// meet at the corner) keeps `hw` inside the corner of the two inside
// curbs (Infinity: no limit). h0: the way in, h1: the way out.
function insideCap(e0, f0, l0, e1, f1, l1, left, hw, h0x, h0z, h1x, h1z) {
  const a = curbRoom(e0, f0, l0, left), b = curbRoom(e1, f1, l1, left);
  // Inside normals of the two lane lines.
  const sg = left ? 1 : -1;
  const n0x = h0z * sg, n0z = -h0x * sg, n1x = h1z * sg, n1z = -h1x * sg;
  const det = n0x * n1z - n0z * n1x;
  if (Math.abs(det) < 0.05) return Infinity; // near straight on
  // u: u.n0 = u.n1 = 1 (the circle center is R u from the corner);
  // p: p.n0 = a, p.n1 = b (the curbs' corner).
  const ux = (n1z - n0z) / det, uz = (n0x - n1x) / det;
  const px = (a * n1z - b * n0z) / det, pz = (b * n0x - a * n1x) / det;
  const uu = ux * ux + uz * uz - 1, up = ux * px + uz * pz - hw, pp = px * px + pz * pz - hw * hw;
  if (uu < 1e-6) return Infinity;
  const disc = up * up - uu * pp;
  if (disc < 0) return 0;
  return (up + Math.sqrt(disc)) / uu;
}

// Angle (around q) of the tangent point from p to the circle (q, R) on
// the right (side = 1) or left (side = -1) of direction h.
function tangentAngle(px, pz, qx, qz, R, hx, hz, side) {
  const vx = px - qx, vz = pz - qz;
  const d = Math.max(Math.hypot(vx, vz), R + 0.01);
  const base = Math.atan2(vz, vx);
  const al = Math.acos(R / d);
  const a = base + al, b = base - al;
  // Lateral (right of h) coordinate of each tangent point.
  const ra = -hz * Math.cos(a) + hx * Math.sin(a);
  const rb = -hz * Math.cos(b) + hx * Math.sin(b);
  return (side > 0 ? ra > rb : ra < rb) ? a : b;
}

// Put the driver on edge `edgeId`, driving away from node `from`, `d`
// meters along, in `lane` (-1 = choose). Places `v` there if given.
export function placeDriver(dr, v, edgeId, from, d = 0, lane = -1) {
  const city = dr.city;
  if (v) {
    const s = v.spec;
    const ang = steerLock(s, 5);
    dr.rmin = Math.max(5.5, (1.1 * s.wheelBase) / Math.tan(ang));
    dr.halfW = s.width / 2;
    // A bus keeps to the main roads (pickBus puts it on one): it cannot make
    // the turn into a narrow street. One that wandered down 11th Street
    // wedged its nose on the signal mast across one lane Ocean Drive and
    // stood there for good (stuck cars only go out of sight), and the a1
    // Ocean Drive trip waited behind it until its time ran out.
    dr.arterial = s.body === 'bus';
  }
  dr.e0 = edgeId;
  dr.f0 = from;
  dr.f1 = otherEnd(city.edges[edgeId], from);
  dr.e1 = pickNext(dr, edgeId, dr.f1);
  dr.t1 = turnType(city, dr.e0, dr.f0, dr.e1, dr.f1);
  dr.l0 = lane >= 0 ? Math.min(lane, lanesFrom(city.edges[edgeId], from) - 1) : laneFor(dr, edgeId, from, dr.t1, 0, -1);
  dr.f2 = otherEnd(city.edges[dr.e1], dr.f1);
  dr.e2 = pickNext(dr, dr.e1, dr.f2);
  dr.t2 = turnType(city, dr.e1, dr.f1, dr.e2, dr.f2);
  dr.l1 = laneFor(dr, dr.e1, dr.f1, dr.t2, dr.l0, dr.e0);
  dr.stopDone = false;
  dr.stopWait = 0;
  buildPath(dr);
  dr.seg = 0;
  dr.mode = 0;
  dr.offset = 0;
  dr.aroundVeh = null;
  dr.obsGap = Infinity;
  dr.obsVeh = null;
  dr.yieldTime = 0;
  dr.oncomingTime = 0;
  if (v) {
    lanePoint(city, city.edges[edgeId], from, d, dr.l0, LP);
    v.x = v.px = LP.x;
    v.z = v.pz = LP.z;
    v.heading = v.pheading = LP.heading;
    project(dr, v.x, v.z);
  }
  return dr;
}

function advance(dr) {
  const city = dr.city;
  dr.e0 = dr.e1;
  dr.f0 = dr.f1;
  dr.l0 = dr.l1;
  dr.t1 = dr.t2;
  dr.e1 = dr.e2;
  dr.f1 = dr.f2;
  dr.f2 = otherEnd(city.edges[dr.e1], dr.f1);
  dr.e2 = pickNext(dr, dr.e1, dr.f2);
  dr.t2 = turnType(city, dr.e1, dr.f1, dr.e2, dr.f2);
  dr.l1 = laneFor(dr, dr.e1, dr.f1, dr.t2, dr.l0, dr.e0);
  dr.stopDone = false;
  dr.stopWait = 0;
  buildPath(dr);
  dr.seg = 0;
  dr.junctions++;
  dr.yieldTime = 0;
  dr.oncomingTime = 0;
  dr.boxBusy = false;
  dr.boxOcc = false;
  dr.oncoming = false;
  dr.exitBlocked = false;
}

// Closest point on the polyline near the current segment.
function project(dr, x, z) {
  let best = Infinity, bj = dr.seg, bt = 0;
  const j0 = Math.max(0, dr.seg - 1), j1 = Math.min(NSEG - 1, dr.seg + 3);
  for (let j = j0; j <= j1; j++) {
    const ax = dr.px[j], az = dr.pz[j], ux = dr.ux[j], uz = dr.uz[j];
    let t = (x - ax) * ux + (z - az) * uz;
    if (t < 0) t = 0;
    else if (t > dr.slen[j]) t = dr.slen[j];
    const qx = ax + ux * t - x, qz = az + uz * t - z;
    const d2 = qx * qx + qz * qz;
    if (d2 <= best + 1e-9) {
      best = d2;
      bj = j;
      bt = t;
    }
  }
  dr.seg = bj;
  dr.s = dr.cum[bj] + bt;
  const ux = dr.ux[bj], uz = dr.uz[bj];
  const qx = x - (dr.px[bj] + ux * bt), qz = z - (dr.pz[bj] + uz * bt);
  dr.lat = qx * -uz + qz * ux;
  dr.latAbs = Math.sqrt(best);
}

// Point `sa` meters along the path (extrapolates past the end).
function pointAt(dr, sa, out) {
  let j = dr.seg;
  while (j < NSEG - 1 && dr.cum[j + 1] < sa) j++;
  const t = sa - dr.cum[j];
  out.ux = dr.ux[j];
  out.uz = dr.uz[j];
  out.x = dr.px[j] + out.ux * t;
  out.z = dr.pz[j] + out.uz * t;
  return out;
}

// Project an arbitrary point onto the path ahead of the car, within
// `range` meters. Returns false when it is not near the path ahead.
function projectAhead(dr, x, z, range, out) {
  let best = Infinity;
  const sMax = dr.s + range;
  for (let j = dr.seg; j < NSEG; j++) {
    if (dr.cum[j] > sMax) break;
    const ax = dr.px[j], az = dr.pz[j], ux = dr.ux[j], uz = dr.uz[j];
    let t = (x - ax) * ux + (z - az) * uz;
    if (t < 0) t = 0;
    else if (t > dr.slen[j]) t = dr.slen[j];
    const qx = x - (ax + ux * t), qz = z - (az + uz * t);
    const d2 = qx * qx + qz * qz;
    if (d2 < best) {
      best = d2;
      out.along = dr.cum[j] + t;
      out.lat = qx * -uz + qz * ux;
      out.ux = ux;
      out.uz = uz;
    }
  }
  return best < 64 && out.along <= sMax;
}

// Re-attach to the nearest lane (after being shoved off the route).
// Edges to look at near (x, z): a real map's edge grid (city.edgesNear,
// ids in ascending order, as a full scan would visit them), else every
// edge (null). Grows the radius until something is found.
const NEAR_IDS = [];
const byId = (a, b) => a - b;
export function edgesAround(city, x, z, r, out = NEAR_IDS) {
  if (!city.edgesNear) return null;
  for (let k = 0; k < 3; k++, r *= 4) {
    city.edgesNear(x, z, r, out);
    if (out.length) {
      out.sort(byId);
      return out;
    }
  }
  return null;
}

function attachNearest(dr, v) {
  const city = dr.city;
  let best = Infinity, be = -1, bf = -1, bl = 0;
  const fx = Math.cos(v.heading), fz = Math.sin(v.heading);
  const ids = edgesAround(city, v.x, v.z, 60);
  const n = ids ? ids.length : city.edges.length;
  for (let j = 0; j < n; j++) {
    const i = ids ? ids[j] : j;
    const e = city.edges[i];
    if (e.ped && dr.offWalks) continue; // an ambient car never onto a walking-only street
    for (let k = 0; k < 2; k++) {
      const from = k ? e.b : e.a;
      const a = city.nodes[from], b = city.nodes[otherEnd(e, from)];
      const ux = (b.x - a.x) / e.length, uz = (b.z - a.z) / e.length;
      const d = clamp((v.x - a.x) * ux + (v.z - a.z) * uz, 0, e.length);
      if (!canDrive(e, from)) continue;
      const lanes = lanesFrom(e, from);
      for (let l = 0; l < lanes; l++) {
        lanePoint(city, e, from, d, l, LP);
        const dist = Math.hypot(v.x - LP.x, v.z - LP.z);
        const cost = dist + 6 * (1 - (fx * ux + fz * uz));
        if (cost < best) {
          best = cost;
          be = i; bf = from; bl = l;
        }
      }
    }
  }
  if (be < 0) return false;
  placeDriver(dr, null, be, bf, 0, bl);
  project(dr, v.x, v.z);
  return true;
}

// The sparse check: obstacles on the path ahead, the junction box, and
// oncoming traffic for a left turn.
function scan(dr, v, ctx) {
  const list = ctx.vehicles;
  const city = dr.city;
  const T = city.nodes[dr.f1];
  const e0 = city.edges[dr.e0];
  const sp = Math.max(0, v.speed);
  const halfL = v.spec.length / 2, halfW = v.spec.width / 2;
  const range = Math.min(70, 10 + halfL + sp * 1.2 + (sp * sp) / (2 * dr.brake));
  const r2 = (range + 8) * (range + 8);
  const distLine = dr.stopS - dr.s - halfL;
  const approaching = distLine > -0.5 && distLine < 30;
  const h0x = dr.ux[0], h0z = dr.uz[0];
  const vch = Math.cos(v.heading), vsh = Math.sin(v.heading);
  // Time to reach the junction box, measured like it is for others below.
  const mtx = v.x - T.x, mtz = v.z - T.z;
  const myDbo = Math.max(0, Math.abs(mtx) - T.hx, Math.abs(mtz) - T.hz);
  const myTime = myDbo / Math.max(sp, 1);
  // Too late to stop comfortably: carry on.
  const committed = distLine < (sp * sp) / (2 * 6);
  let gap = Infinity, gSpeed = 0, gAlong = Infinity, gVeh = null;
  let boxBusy = false, boxOcc = false, oncoming = false, nudge = 0, yClear = Infinity, yClearAll = Infinity;
  for (let i = 0; i < list.length; i++) {
    const o = list[i];
    if (o === v || o.removed || (o.y || 0) > 2.5) continue;
    const rx = o.x - v.x, rz = o.z - v.z;
    if (rx * rx + rz * rz > r2 && !approaching) continue;
    const os = o.spec;
    const oL = os ? os.length : 4, oW = os ? os.width : 2;
    const onPath = rx * rx + rz * rz <= r2 && projectAhead(dr, o.x, o.z, range, PR);
    if (!onPath && rx * rx + rz * rz < 100) {
      // Off the local path but right at the bumper (a path cut short by a
      // chain of short edges, a car swung wide across it, 0.13.5): closing
      // on it in the car's own frame counts too, so the two do not touch.
      const fwd = rx * vch + rz * vsh, side = -rx * vsh + rz * vch;
      const ch = Math.abs(Math.cos(o.heading) * vch + Math.sin(o.heading) * vsh);
      const sh = Math.sqrt(Math.max(0, 1 - ch * ch));
      const oHalfL = ch * oL / 2 + sh * oW / 2, oHalfW = sh * oL / 2 + ch * oW / 2;
      const g = fwd - halfL - oHalfL;
      const os2 = o.vx * vch + o.vz * vsh;
      // (The deadlock breaker below holds here too: two cars nose to flank.)
      if (o.ai && o.ai.obsVeh === v && dr.waitTime > 1.5 && o.ai.waitTime > 1.5 && v.id < o.id) dr.override = 2;
      const waived = dr.override > 0 && o.ai && o.ai.obsVeh === v;
      if (!waived && fwd > 0 && g < CLOSE_GAP && Math.abs(side) < oHalfW + halfW - 0.2 && os2 < sp - 0.2 && g < gap) {
        gap = g;
        gSpeed = os2;
        gAlong = dr.s + halfL + g;
        gVeh = o;
      }
    }
    if (onPath) {
      const around = o === dr.aroundVeh && dr.mode !== 0;
      const ch = Math.abs(Math.cos(o.heading) * PR.ux + Math.sin(o.heading) * PR.uz);
      const sh = Math.sqrt(Math.max(0, 1 - ch * ch));
      const oHalfL = ch * oL / 2 + sh * oW / 2;
      const oHalfW = sh * oL / 2 + ch * oW / 2;
      // While steering around, the car being passed is judged against
      // where this car really is, and may be approached closer.
      const lat = around ? PR.lat - dr.lat : PR.lat - dr.offset;
      const need = oHalfW + halfW + 0.1;
      // Something just beside the lane (a parked car): edge away from it.
      if (!around && PR.along > dr.s - halfL && PR.along < dr.s + 25 && Math.abs(o.speed) < 1 &&
        Math.abs(lat) >= need && Math.abs(lat) < need + 0.6) {
        const n = (lat > 0 ? -1 : 1) * (need + 0.6 - Math.abs(lat));
        if (Math.abs(n) > Math.abs(nudge)) nudge = n;
      }
      // Standing things to the right just ahead (the parking strip's cars): how far a car
      // giving way to a siren may move over (C2: it pulled into parked cars).
      // (yClearAll: anything to the right, moving too, for an inner lane's car moving over
      // into the next lane once that is clear.)
      // (Not a car ahead in its lane that is giving way too: it follows that one over; and
      // nothing past the car ahead, last scan, which it cannot reach.)
      if (!around && PR.along > dr.s - halfL - oHalfL - 2 && PR.along < dr.s + halfL + Math.min(10, dr.obsGap + 1) && !(o.ai && o.ai.yld && o.ai.yld.on && PR.along > dr.s + halfL)) {
        const cl = PR.lat - oHalfW;
        if (cl > 0.3 && cl < yClearAll && PR.along < dr.s + halfL + oHalfL + 1) yClearAll = cl;
        if (cl > 0.3 && cl < yClear && Math.abs(o.speed) < 1) yClear = cl;
      }
      if (Math.abs(lat) < need && PR.along > dr.s + 0.5) {
        let g = PR.along - dr.s - halfL - oHalfL;
        if (around && dr.mode === 2) g += MIN_GAP - 0.8;
        // Deadlock breaker: two cars waiting on each other.
        if (o.ai && o.ai.obsVeh === v && dr.waitTime > 1.5 && o.ai.waitTime > 1.5 && v.id < o.id) {
          dr.override = 2;
        }
        if (dr.override > 0 && o.ai && o.ai.obsVeh === v) g = Infinity;
        if (g < gap) {
          gap = g;
          gSpeed = o.vx * PR.ux + o.vz * PR.uz;
          gAlong = PR.along - oHalfL;
          gVeh = o;
        }
      }
    }
    // Merging (0.13.5): another approach into the same lane of the same
    // exit (a side street onto a one-way, the arms of a fan junction), or a
    // car from this approach whose turn crosses this one's (into the far
    // lane of the exit, for its next turn), meets this car past the box,
    // where neither sees the other on its path. Zipper: whoever is nearer
    // the exit is the car ahead, at that distance before the exit, and the
    // other keeps its gap to it as to any car ahead.
    const oa = o.ai;
    if (oa && oa !== dr && oa.f1 === dr.f1 && oa.e1 === dr.e1 && !oa.dead && !T.bend && dr.s < dr.cum[IC] &&
      (oa.e0 !== dr.e0 ? oa.l1 === dr.l1 : (oa.l0 !== dr.l0 || oa.l1 !== dr.l1) && (oa.l0 - dr.l0) * (oa.l1 - dr.l1) <= 0)) {
      const myLeft = dr.cum[IC] - dr.s, oLeft = oa.cum[IC] - oa.s;
      // (The deadlock breaker holds here too: the car ahead wedged on this one.)
      if (oa.obsVeh === v && dr.waitTime > 1.5 && oa.waitTime > 1.5 && v.id < o.id) dr.override = 2;
      // Only near the merge, and not behind a car still waiting at its own
      // line (a red light, far up a U-turn: it merges after this one).
      const near = myLeft < MERGE_NEAR && oa.s > oa.cum[IB] - MERGE_IN && (oa.inJunction || Math.abs(o.speed) > 1);
      if (near && (oLeft < myLeft || (oLeft === myLeft && o.id < v.id)) && !(dr.override > 0 && oa.obsVeh === v)) {
        const g = myLeft - oLeft - halfL - oL / 2;
        if (g < gap) {
          gap = g;
          gSpeed = Math.max(0, o.speed);
          gAlong = dr.cum[IC] - oLeft - oL / 2;
          gVeh = o;
        }
      }
    }
    if (approaching) {
      const tx = o.x - T.x, tz = o.z - T.z;
      const inBox = Math.abs(tx) < T.hx + 0.5 && Math.abs(tz) < T.hz + 0.5;
      // A crossing car moving in the box (or about to be): wait for it
      // however long this car has waited (0.13.5: the give-way timeout
      // below and a light gone green sent cars into it). Stopped cars in
      // the box are obstacles on the path instead.
      if (!T.bend && !committed && o.kind === 'car' && Math.abs(o.speed) > 0.5 && !boxOcc &&
        Math.abs(Math.cos(o.heading) * h0x + Math.sin(o.heading) * h0z) < 0.7) {
        if (inBox) boxOcc = true;
        else if (!T.signal && Math.abs(tx) < T.hx + 4 && Math.abs(tz) < T.hz + 4) {
          const td = Math.hypot(tx, tz) || 1;
          if (-(o.vx * tx + o.vz * tz) / td > 2) boxOcc = true;
        }
      }
      // Bend nodes (degree two, real maps) are not junctions: no giving way.
      if (!T.signal && !T.bend) {
        if (inBox) boxBusy = true;
        else if (o.kind === 'car' && Math.abs(o.speed) > 1) {
          // Someone else about to enter first? First come, first served.
          const dbo = Math.max(Math.abs(tx) - T.hx, Math.abs(tz) - T.hz);
          const td = Math.hypot(tx, tz) || 1;
          const closing = -(o.vx * tx + o.vz * tz) / td;
          // Only crossing traffic: same or opposite direction is not a conflict.
          const along = Math.abs(Math.cos(o.heading) * h0x + Math.sin(o.heading) * h0z) > 0.7;
          if (!committed && dbo < 30 && closing > 1 && !along) {
            const oTime = Math.max(0, dbo) / Math.max(closing, 1);
            if (oTime < myTime - 0.3 || (Math.abs(oTime - myTime) <= 0.3 && o.id < v.id)) boxBusy = true;
          }
        }
      }
      if (dr.t1 === LEFT && !T.bend && o.kind === 'car' && !(o.ai && o.ai.t1 === LEFT && o.ai.f1 === dr.f1)) {
        const fo = Math.cos(o.heading) * h0x + Math.sin(o.heading) * h0z;
        const along = tx * h0x + tz * h0z;
        const side = tx * -h0z + tz * h0x; // right of my travel direction
        if (fo < -0.7 && along > -extAt(T, e0) - 1 && along < 50 && side < 0.5 && side > -(e0.width / 2 + 1) &&
          (o.speed > 0.8 || inBox)) oncoming = true;
      }
    }
  }
  // The player on foot in the lane (0.48.3: a fire truck on call ran a
  // walker down; nothing here looked for people). Every driver, siren or
  // not, stops for them like for a car standing there, a little farther
  // back; a walker who steps out too close to stop for is still hit.
  dr.forWalker = false;
  const w = ctx.walker;
  if (w && !((w.y || 0) > 2) && Number.isFinite(w.x)) {
    const rx = w.x - v.x, rz = w.z - v.z;
    if (rx * rx + rz * rz <= r2) {
      let g = Infinity;
      if (projectAhead(dr, w.x, w.z, range, PR) && Math.abs(PR.lat - dr.offset) < halfW + WALKER_CLEAR && PR.along > dr.s) {
        g = PR.along - dr.s - halfL - WALKER_R;
      } else {
        // Right at the bumper, off the local path (a car swinging wide).
        const fwd = rx * vch + rz * vsh, side = -rx * vsh + rz * vch;
        if (fwd > 0 && fwd < halfL + 12 && Math.abs(side) < halfW + WALKER_CLEAR) g = fwd - halfL - WALKER_R;
      }
      g -= WALKER_EXTRA;
      if (g < gap) {
        gap = g;
        gSpeed = 0;
        gAlong = dr.s + halfL + g;
        gVeh = null;
        dr.forWalker = true;
      }
    }
  }
  dr.obsGap = gap;
  dr.obsSpeed = gSpeed;
  dr.obsAlong = gAlong;
  dr.obsVeh = gVeh;
  dr.boxBusy = boxBusy;
  dr.boxOcc = boxOcc;
  dr.oncoming = oncoming;
  dr.nudge = nudge;
  dr.yClear = yClear;
  dr.yClearAll = yClearAll;
  // Do not enter the junction when the exit is queued up.
  dr.exitBlocked = gVeh !== null && gAlong > dr.cum[IB] && gSpeed < 1.5 && gAlong < dr.cum[IC] + 2 * halfL + 3;
  // Steering around: done once the obstacle is well behind.
  if (dr.mode === 2 && dr.aroundVeh) {
    const a = dr.aroundVeh;
    const rel = (a.x - v.x) * Math.cos(v.heading) + (a.z - v.z) * Math.sin(v.heading);
    if (a.removed || rel < -(halfL + a.spec.length / 2 + 2)) {
      dr.mode = 0;
      dr.aroundVeh = null;
    }
  }
}

// Stop (1) or go (2) for a light that is not green, decided once per approach.
// Amber: go only when it cannot stop at 5 m/s2 and is over the line (and over the
// far line of a divided road's junction, the same signal group) before the red; else
// it stops, at up to 9 m/s2. Red: stop unless even 8 m/s2 cannot.
function lightDecision(dr, T, E, light, distLine, sp, time, nE, nN) {
  if (sp < 1) return 1;
  if (light === 'red') return distLine > (sp * sp) / (2 * 8) ? 1 : 2;
  if (distLine > (sp * sp) / (2 * 5)) return 1;
  let d = distLine;
  const city = dr.city;
  if (nE >= 0 && nN >= 0) {
    const F = city.nodes[nN];
    if (F.signal && F.sigC !== undefined && F.sigC === T.sigC) d += city.edges[nE].length;
  }
  const late = signalState(T, E.horizontal, time + d / sp) === 'red';
  return late && distLine > (sp * sp) / (2 * 9) ? 1 : 2;
}

// The light at node nId for a car on edge eId, its line `d` m ahead: true when the car
// holds for it. One decision per light and approach, kept to the line (C2 round 2): a car
// that had started to stop for a red, braking at its own gentle rate, used to drop the stop
// once within its 8 m/s2 stopping distance of the line and roll over it at 2 to 11 m/s (the
// measured red light runs). Go is only chosen where the light changes too late to stop; a car
// that chose to go and then slows (a car ahead) stops after all. A light seen early (the
// line after a short edge, below) keeps its decision when the car gets onto that edge.
function lightHold(dr, eId, nId, nE, nN, light, d, sp, time) {
  if (light === 'green') {
    dr.sigDec = 0;
    return false;
  }
  const city = dr.city, T = city.nodes[nId];
  if (dr.sigE !== eId || dr.sigN !== nId) {
    // Into the next line of the same junction (a divided road's two lines): a car that
    // went on at the first one goes on through (it was over it before the red).
    const same = dr.sigDec === 2 && dr.sigN >= 0 && city.nodes[dr.sigN].sigC !== undefined && city.nodes[dr.sigN].sigC === T.sigC;
    dr.sigE = eId;
    dr.sigN = nId;
    dr.sigDec = same ? 2 : 0;
  }
  // Re-decided on red when it can still stop at a firm 6 m/s2 (it slowed after choosing to go).
  if (dr.sigDec === 0 || (dr.sigDec === 2 && (sp < 1 || (light === 'red' && d > (sp * sp) / (2 * 6) + 0.3)))) {
    dr.sigDec = lightDecision(dr, T, city.edges[eId], light, d, sp, time, nE, nN);
  }
  return dr.sigDec === 1;
}

// Fill v.controls for one simulation step.
export function driveStep(dr, v, dt, ctx = {}) {
  let c = v.controls;
  if (!c) c = v.controls = { steer: 0, throttle: 0, brake: 0, handbrake: false };
  if (v.wrecked || dr.dead) {
    dr.dead = true;
    c.steer = 0;
    c.throttle = 0;
    c.brake = 0;
    c.handbrake = true;
    return c;
  }
  if (dr.e0 < 0) attachNearest(dr, v);
  if (v.impact > 3 && !dr.steady) {
    dr.pause = Math.max(dr.pause, 1.2 + dr.rng.next() * 1.5);
    dr.mode = 0;
    dr.aroundVeh = null;
  }
  project(dr, v.x, v.z);
  for (let k = 0; k < 2 && dr.seg >= IC; k++) {
    advance(dr);
    project(dr, v.x, v.z);
  }
  if (dr.latAbs > 9) {
    attachNearest(dr, v);
    if (dr.latAbs > 15) dr.stuck = true;
  }

  const sp = v.speed;
  // Sparse checks, staggered between drivers.
  if ((dr.tick + dr.id) % 3 === 0 && ctx.vehicles) scan(dr, v, ctx);
  else if (dr.obsGap < Infinity) dr.obsGap -= (sp - dr.obsSpeed) * dt;
  dr.tick++;
  if (dr.override > 0) dr.override -= dt;

  const city = dr.city;
  const T = city.nodes[dr.f1];
  const e0 = city.edges[dr.e0];
  const halfL = v.spec.length / 2;
  const s = dr.s;
  dr.inJunction = s > dr.cum[IB] && s < dr.cum[IC];

  // --- Target speed. ---
  // Real-feel speeds are for civil traffic; police cruisers (police.js) keep the lane speeds they were tuned on.
  const civil = !(v.spec.police || v.siren);
  // (Their factor is the old 0.93 to 1.04 draw: the same seeded number, mapped back.)
  const fct = civil ? dr.speedFactor : 0.93 + ((dr.speedFactor - 0.9) / 0.18) * 0.11;
  let vt = civil ? edgeCruise(e0, dr.speedFactor) : legacyLaneSpeed(e0) * fct;
  const ts = dr.turnSpeed * (dr.t1 === STRAIGHT ? fct : 1);
  const holdSpeed = dr.steady && dr.t1 === STRAIGHT; // a staged car goes straight on at its own speed
  if (!holdSpeed && s < dr.cum[IB]) vt = Math.min(vt, Math.sqrt(ts * ts + 2 * dr.brake * (dr.cum[IB] - s)));
  else if (!holdSpeed && s < dr.cum[IC]) vt = Math.min(vt, ts);
  // Over a stunt ramp in the lane at a crawl (not a siren car on a call or a chase).
  if (city.rampSpots && city.rampSpots.length && !v.siren) vt = Math.min(vt, rampSpeed(city.rampSpots, v, dr.brake));

  // Stop line: lights, giving way, oncoming traffic, queued exit.
  const distLine = dr.stopS - s - halfL;
  let mustStop = false, lightStop = false;
  if (distLine > -0.3 && !dr.steady) {
    const light = signalState(T, e0.horizontal, ctx.time || 0);
    // (A car standing at the line holds on red and amber: C2, it used to roll through once
    // its stopping distance was at most its gap to the line, i.e. at rest right on the line.)
    // (Decided once per approach and kept, lightHold below.)
    if (T.signal) mustStop = lightStop = lightHold(dr, dr.e0, dr.f1, dr.e1, dr.f2, light, distLine, sp, ctx.time || 0);
    if (dr.boxBusy && dr.yieldTime < 3) {
      mustStop = true;
      if (sp < 0.5 && distLine < 2) dr.yieldTime += dt;
    }
    if (dr.oncoming && dr.oncomingTime < 8) {
      mustStop = true;
      if (sp < 0.5 && distLine < 2) dr.oncomingTime += dt;
    }
    if (dr.exitBlocked || dr.boxOcc) mustStop = true;
    // A siren vehicle about to cross this junction: cross traffic holds at
    // the line (not when too late to stop; src/core/yield.js crossHold).
    if (!mustStop && !v.spec.police && !v.siren && ctx.sirens && ctx.sirens.length && distLine > (sp * sp) / (2 * 8) &&
      crossHoldAny(T.x, T.z, extAt(T, e0), dr.ux[0], dr.uz[0], ctx.sirens)) mustStop = true;
    // About to turn left or U-turn with a siren vehicle coming up behind: wait at the line,
    // moved over (where there is no room to move over it turns off out of the way).
    if (!mustStop && (dr.t1 === LEFT || dr.t1 === UTURN) && dr.yShift > 0.9 && !v.spec.police && !v.siren && ctx.sirens && ctx.sirens.length &&
      distLine > (sp * sp) / (2 * 6) && sirenBehind(v, ctx.sirens)) mustStop = true;
    // A stop sign: a full stop on the line, then on (giving way as above).
    if (!dr.stopDone && stopSignFor(city, T, e0)) {
      if (sp < 0.4 && distLine < 2.5) {
        dr.stopWait += dt;
        if (dr.stopWait >= STOP_WAIT) dr.stopDone = true;
      }
      if (!dr.stopDone) mustStop = true;
    }
  }
  if (mustStop) vt = Math.min(vt, distLine <= 0.3 ? 0 : Math.sqrt(2 * dr.brake * (distLine - 0.3)));
  // The light after a short edge (a bend node or a crop end before the junction): seen
  // from here, not first from 10 m off its line (cars came off a short last edge too fast
  // to stop and went over on red, C2).
  let d2 = Infinity;
  if (!T.signal && !dr.steady && dr.e1 >= 0 && dr.f2 >= 0 && city.nodes[dr.f2].signal) {
    const e1 = city.edges[dr.e1], F2 = city.nodes[dr.f2];
    const bar2 = stopDistance(city, dr.e1, dr.f2);
    d2 = dr.cum[IC] - s - halfL + e1.length - extAt(T, e1) - (bar2 > 0 ? bar2 : extAt(F2, e1) + STOPLINE_BACK);
    if (d2 < 80 && d2 > 0.3 && lightHold(dr, dr.e1, dr.f2, -1, -1, signalState(F2, e1.horizontal, ctx.time || 0), d2, sp, ctx.time || 0)) {
      vt = Math.min(vt, Math.sqrt(2 * dr.brake * (d2 - 0.3)));
      lightStop = true;
    } else d2 = Infinity;
  }
  // The deceleration that still stops it on the line (fed to the brake pedal below: following
  // the speed profile alone lagged by 1 to 2 m/s and the car ran 0 to 0.2 m over the line, C2).
  let lineNeed = mustStop && sp > 0.5 ? (sp * sp) / (2 * Math.max(0.05, distLine - 0.3)) : 0;
  if (d2 < Infinity && sp > 0.5) lineNeed = Math.max(lineNeed, (sp * sp) / (2 * Math.max(0.05, d2 - 0.3)));

  // A siren vehicle behind or coming: pull over and wait (src/core/yield.js).
  // Never stopped inside a junction, nor when about to enter one at speed.
  const yl = dr.yld;
  // (The player's honk or fast closing too, ctx.makeWay, for an ordinary car: never a
  // staged event car, a car on a planned route (a chase or story car) or a police car.)
  const soft = ctx.makeWay && civil && !dr.steady && !dr.plan;
  stepYield(yl, v, soft ? ctx.makeWay : ctx.sirens, dt, dr.id);
  // (Inside a junction box going straight on it moves over but does not stop there: C2
  // round 2, cars caught in a long box drove on in the middle of the lane.)
  const yFree = dr.mode === 0 && (!dr.inJunction || dr.t1 === STRAIGHT);
  const yOn = yl.on && yFree;
  // (Too late to stop before the line at the driver's braking rate: goes on through and pulls over past it.)
  const yStop = yFree && !dr.inJunction && !(sp > 1 && s < dr.cum[IB] && distLine > 0.3 && distLine < 25 && sp * sp / (2 * 6) > distLine + 0.5);
  if (yOn) {
    const fwdE = dr.f0 === e0.a, lo = laneOffset(e0, dr.l0, fwdE);
    const edgeR = (e0.width || 9) / 2 - 0.3 + (fwdE ? e0.off || 0 : -(e0.off || 0)), inner = e0.lanesF !== undefined && dr.l0 < lanesFrom(e0, dr.f0) - 1;
    // How far over it may go here (standing cars in the parking strip beside it), and
    // how far it would with the strip clear (yFull: then it rolls on to a gap, below).
    // An inner lane's car moves over into the next lane as far as that is clear of cars
    // (C2 round 2: held to its own lane, both lanes of a queue at a red light still filled
    // the road and the siren car stood behind them); it does not roll on to look for room.
    // (Not when the siren car comes up on its right, in the next lane: it stops where it is.)
    dr.yShift = inner ? (yl.lat < -1.2 ? 0 : pullShift(edgeR, lo, v.spec.width / 2, dr.yClearAll, false)) : pullShift(edgeR, lo, v.spec.width / 2, dr.yClear, false);
    dr.yFull = inner ? dr.yShift : pullShift(edgeR, lo, v.spec.width / 2, Infinity, false);
    // Giving way ahead of a junction: stop short of its line, not in its way.
    if (yStop && s < dr.cum[IB] && distLine < 40) {
      vt = Math.min(vt, distLine <= 0.3 ? 0 : Math.sqrt(2 * dr.brake * (distLine - 0.3)));
      // (Braked for on the pedal too: tracking the profile a little fast, it was soon
      // "too late to stop" and went on into the junction in front of the siren car.)
      if (sp > 0.5) lineNeed = Math.max(lineNeed, (sp * sp) / (2 * Math.max(0.05, distLine - 0.3)));
    }
  }

  // Car (or anything) ahead on the path.
  let obsLimited = false;
  if (dr.obsGap < Infinity) {
    const u = Math.max(0, dr.obsSpeed);
    const g = dr.obsGap - MIN_GAP;
    const vf = g <= 0 ? 0 : Math.min(Math.sqrt(u * u + 2 * 4 * g), u + 0.7 * g);
    if (vf < vt) {
      vt = vf;
      obsLimited = true;
    }
    // (And the deceleration that keeps the gap, for the pedal below: a car closing fast on
    // one standing at a red light shoved it over the line, C2.)
    if (sp > u + 0.5 && dr.mode === 0) {
      const need = (sp * sp - u * u) / (2 * Math.max(0.05, g));
      if (need > lineNeed) lineNeed = need;
    }
  }
  if (dr.override > 0) vt = Math.max(Math.min(vt, 1.5), Math.min(1.5, laneSpeedOf(e0)));
  // (The deadlock breaker's creep never takes a car over a line held by its light.)
  const dHold = d2 < Infinity ? d2 : distLine;
  if (lightStop) vt = Math.min(vt, dHold <= 0.3 ? 0 : Math.sqrt(2 * dr.brake * (dHold - 0.3)));

  // Pulling over: slow to a walk, stop once at the curb; then wait out the delay.
  const yHold = !yl.on && yl.hold > 0 && yStop;
  if ((yOn && yStop) || yHold) {
    // (Slowing as it moves over, so it stands once over: 2.5 m/s for the last of it.)
    const left = dr.yShift > 0.05 ? clamp(1 - dr.lat / dr.yShift, 0, 1) : 0;
    // Beside a parked car with no room yet: on at a crawl to the next gap, while the
    // siren car is still 25 m or more back (then it stands as far over as it is).
    const seek = yOn && dr.yShift < dr.yFull - 0.35 && dr.lat > dr.yShift - 0.35 && yl.ahead > 25;
    // (With the siren car 20 m off it stands where it is once 0.3 m over and clear of its
    // line: still rolling at a walk beside it, C2.)
    // (Only once clear of the siren car's own line: stopped half way over, it held it up.)
    // (Deeper in than the room here allows, a parked car just ahead: on, easing back out, to
    // stop behind it with room to pull out later; it clipped the parked car pulling out, C2.)
    const deep = dr.lat > dr.yShift + 0.5;
    const over = (dr.lat > dr.yShift - 0.35 && !seek && !deep) || (yl.ahead < 25 && dr.lat > 0.3 && yl.lat > 1.8 && !deep);
    vt = yHold || over ? 0 : Math.min(vt, seek ? YIELD_SEEK : 2.5 + (PULL_SPEED - 2.5) * left);
    dr.blockedTime = 0;
    dr.waitTime = 0;
    // Held at a red light or in a queue, not yet over: creep forward and right (over the
    // line, 4 m into the junction box going straight on, to 1.5 m of the car ahead) so the
    // siren car gets by (C2); it stands once the siren car is 20 m off (over, above).
    if (yOn && !yHold && !over && dr.lat < dr.yShift - 0.35 && vt < YIELD_CREEP && Math.abs(sp) < 2 && dr.obsGap > 1.5 &&
      dr.s + halfL < dr.cum[IB] + (dr.t1 === STRAIGHT ? 4 : -0.2) && dr.pause <= 0) {
      vt = YIELD_CREEP;
      lineNeed = 0;
    }
  }

  // Blocked: wait, back up a little, then try to steer around.
  // Waiting in a queue behind another working driver does not count.
  const ov = dr.obsVeh;
  const queued = ov && ov.ai && !ov.ai.stuck && !ov.ai.dead && ov.ai.mode === 0;
  // (Held at the line by a queued exit counts too, 0.13.5: a car turning
  // across a queue and the queue's head each waited on the other, and the
  // deadlock breaker never saw the one held at its line.)
  if ((obsLimited || (dr.exitBlocked && ov)) && vt < 0.5 && Math.abs(sp) < 0.5) dr.waitTime += dt;
  else dr.waitTime = 0;
  if (obsLimited && vt < 0.5 && Math.abs(sp) < 0.5 && !mustStop && !queued && !dr.forWalker && dr.mode === 0) dr.blockedTime += dt; // (a person in the road is waited for)
  else if (sp > 2 && dr.mode === 0) {
    dr.blockedTime = 0;
    dr.nextAround = 6;
  }
  if (dr.blockedTime > 20) dr.stuck = true;
  // Wants to go but is not getting anywhere (wedged against something).
  if (vt > 3 && Math.abs(sp) < 0.5 && dr.pause <= 0) {
    dr.noProgress += dt;
    if (dr.noProgress > 20) dr.stuck = true;
  } else dr.noProgress = 0;
  if (dr.steady) dr.blockedTime = 0; // a staged car never swings round anything: it keeps its lane
  if (dr.mode === 0 && dr.blockedTime > dr.nextAround && ov && Math.abs(dr.obsSpeed) < 0.3) {
    dr.mode = 1;
    dr.modeTime = 0;
    dr.aroundVeh = ov;
    dr.tries = 0;
    dr.nextAround = dr.blockedTime + 6;
  }
  dr.modeTime += dt;
  let reverse = false;
  if (dr.mode === 1) {
    if (dr.obsGap > MIN_GAP + 7 || dr.modeTime > 4) {
      dr.mode = 2;
      dr.modeTime = 0;
    } else reverse = true;
  }
  // Wide vehicles keep a little left of the lane center.
  let offTarget = -Math.max(0, v.spec.width / 2 - 0.95) + (dr.steady ? 0 : clamp(dr.nudge, -0.6, 0.6));
  if (yOn) offTarget = Math.max(offTarget, dr.yShift);
  if (dr.mode === 2 || (dr.mode === 1 && dr.tries > 0)) offTarget = -3.5;
  if (dr.mode === 2) {
    vt = Math.min(vt, 3);
    if (Math.abs(sp) < 0.3 && vt < 0.5 && dr.modeTime > 1.5 && dr.tries < 3) {
      // Wedged beside it: back up again and have another go.
      dr.mode = 1;
      dr.modeTime = 0;
      dr.tries++;
    } else if (dr.modeTime > 15) {
      dr.mode = 0;
      dr.aroundVeh = null;
    }
  }
  // Back out of the parking strip after giving way: at a walk until near the lane again
  // (it drove on still over to the right and clipped the parked car ahead, C2).
  const outOfStrip = !yOn && dr.mode === 0 && dr.lat > 0.3;
  if (outOfStrip) vt = Math.min(vt, 1.6);

  const rate = dr.mode === 0 && !yOn && !outOfStrip ? 1.5 : 4;
  dr.offset += clamp(offTarget - dr.offset, -rate * dt, rate * dt);
  if (dr.mode === 0 && dr.offset === 0 && dr.blockedTime === 0) dr.aroundVeh = null;

  if (dr.pause > 0) {
    dr.pause -= dt;
    vt = 0;
  }
  dr.targetSpeed = vt;

  // --- Steering: pure pursuit toward a look-ahead point. ---
  // Through a left or right turn it is aimed from the rear axle, where the
  // bicycle geometry of atan(kappa * L) is exact, with a shorter look-ahead
  // (scripts/longdrive.mjs, 0.14: aimed from the car's center the pursuit
  // settled 0.7 to 1.4 m inside every turn of 6 to 10 m radius, and cars
  // ran over the inside curbs of the corners). Elsewhere (lanes, U-turns,
  // pulling over, steering round) from the center as before: there the
  // nose swinging out from a rear-axle aim brushed the parked cars.
  const turnK = dr.mode === 0 && !yOn && dr.curbTurn && dr.t1 !== UTURN ? clamp(1 - Math.max(dr.cum[IB] - s, s - dr.cum[IC]) / TURN_AIM_RAMP, 0, 1) : 0;
  // (Pulling back out of the parking strip: a short look-ahead, so it is back in its lane
  // before the parked car ahead, C2.)
  const L = outOfStrip ? 2.8 : clamp(3.5 - 1.5 * turnK + 0.45 * Math.abs(sp), 4.5 - 1.5 * turnK, 11);
  pointAt(dr, s + L, LA);
  const tx = LA.x - LA.uz * dr.offset, tz = LA.z + LA.ux * dr.offset;
  const ch = Math.cos(v.heading), sh = Math.sin(v.heading);
  const spec = v.spec;
  const hb = turnK * 0.5 * (spec.wheelBase || spec.length * 0.6);
  const dx = tx - (v.x - ch * hb), dz = tz - (v.z - sh * hb);
  const lx = dx * ch + dz * sh;
  const ly = -dx * sh + dz * ch;
  const maxAng = steerLock(spec, sp);
  let steer;
  if (lx < 0.5 + hb) steer = ly >= 0 ? 1 : -1;
  else {
    const kappa = (2 * ly) / (lx * lx + ly * ly);
    steer = Math.atan(kappa * spec.wheelBase) / maxAng;
  }
  // Backing up with the wheels turned right swings the nose out left.
  c.steer = clamp(reverse ? 0.6 : steer, -1, 1);

  // --- Pedals. ---
  c.throttle = 0;
  c.brake = 0;
  c.handbrake = false;
  if (reverse) {
    if (sp > 0.3) c.handbrake = true;
    else c.brake = 0.3;
    return c;
  }
  const err = vt - sp;
  if (vt < 0.3 && sp < 1) {
    c.handbrake = true;
  } else if (err > 0.05) {
    c.throttle = clamp(err * 0.4, 0, 1);
  } else if (err < -0.6) {
    // Gain scaled to the car's own brake, so a firm stop asks for the same pedal in every car.
    if (sp > 1) c.brake = clamp(-err * 0.35, 0, 1);
    else c.handbrake = true;
  }
  // Braking for a line: at least the pedal that gives the deceleration needed (with a margin).
  if (lineNeed > 0.7 * dr.brake && dr.pause <= 0) {
    c.throttle = 0;
    c.handbrake = false;
    c.brake = Math.max(c.brake, clamp((lineNeed * 1.2) / (spec.brake || 9), 0, 1));
  }
  // Pull away at the driver's own rate (1.5 to 2.5 m/s2, core/trafficspeed.js).
  if (civil) c.throttle = stepAccelLimit(dr.al, sp, c.throttle, dr.accel, dt);
  return c;
}

// --- The game system. ---

// The fleet of docs/FLEET.md by district: SUVs, crossovers and pickups
// about half of the traffic; taxis downtown and at the beach, where
// convertibles and sports cars are common too; box trucks, cargo vans and
// semis in the docks and industrial areas. Buses join on arterials
// (pickBus). Retired and never drawn: the hatchback, the one-box van, the
// cab-over truck (their ids now carry the compact sedan, the cargo van and
// the box truck).
export const MIX = {
  downtown: ['taxi', 'taxi', 'taxi', 'sedan', 'sedan', 'midsize', 'midsize', 'compact', 'suv', 'suv', 'suv', 'suv', 'crossover', 'crossover', 'crossover', 'crossover', 'crewcab', 'crewcab', 'minivan', 'van', 'truck', 'sports'],
  midtown: ['midsize', 'midsize', 'sedan', 'compact', 'taxi', 'suv', 'suv', 'suv', 'crossover', 'crossover', 'crossover', 'crewcab', 'crewcab', 'crewcab', 'minivan', 'minivan', 'van', 'truck', 'muscle', 'convertible'],
  residential: ['midsize', 'midsize', 'compact', 'compact', 'sedan', 'suv', 'suv', 'suv', 'crossover', 'crossover', 'crossover', 'crewcab', 'crewcab', 'pickup', 'minivan', 'minivan', 'muscle', 'convertible', 'van', 'sports'],
  docks: ['crewcab', 'crewcab', 'pickup', 'pickup', 'suv', 'crossover', 'van', 'van', 'truck', 'truck', 'semi', 'semi', 'midsize'],
  industrial: ['truck', 'truck', 'truck', 'semi', 'semi', 'van', 'van', 'van', 'crewcab', 'crewcab', 'pickup', 'pickup', 'suv', 'crossover', 'midsize'],
  beach: ['convertible', 'convertible', 'convertible', 'sports', 'sports', 'sports', 'taxi', 'taxi', 'taxi', 'muscle', 'suv', 'suv', 'crossover', 'crossover', 'crewcab', 'midsize', 'compact', 'minivan'],
  park: ['suv', 'suv', 'crossover', 'crossover', 'midsize', 'minivan', 'compact', 'crewcab'],
  airfield: ['van', 'van', 'crewcab', 'suv', 'midsize', 'truck', 'crossover'],
};

// Buses on arterials (primary, secondary and trunk roads, the grid's
// avenues): one spawn in BUS_SHARE there is a bus, at most BUS_MAX alive;
// the school bus by day on school days' hours, the city bus at any hour.
const ARTERIAL = new Set(['trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link']);
export const BUS_SHARE = 0.12, BUS_MAX = 2, SCHOOL_HOURS = [6.5, 17];
export function isArterial(e) {
  return !!(e && (ARTERIAL.has(e.cls) || e.avenue));
}
export function pickBus(rng, clock, edge, alive) {
  if (!isArterial(edge) || alive >= BUS_MAX) return null;
  if (rng.next() >= BUS_SHARE) return null;
  const school = clock >= SCHOOL_HOURS[0] && clock < SCHOOL_HOURS[1];
  return school && rng.next() < 0.4 ? 'schoolbus' : 'citybus';
}

// Motorcycles in the moving traffic: the share of ordinary spawns by
// district that are a street or sport bike, at most BIKE_MAX alive.
export const BIKE_SHARE = { beach: 0.1, downtown: 0.07, midtown: 0.07, residential: 0.05 };
export const BIKE_MAX = 3;

const SPAWN_MIN = 90, SPAWN_MAX = 220;
// Busy main roads, calm side streets (D 2026-12-30: "busier on bigger
// streets... on smaller streets it should be less busy so you don't keep
// hitting things"). The same number of cars alive (the tier's cap), put where
// the player meets them: a driver choosing its way on takes a main road
// MAIN_PULL times as readily as an ordinary street and a small street
// SMALL_PULL times; a new car appears on a main road before a side street
// (SPAWN_MAIN, SPAWN_SMALL on the spawn score, beside `ahead`).
// A collector (the map's tertiary roads: Ocean Drive, West Avenue) sits
// between the two (COLLECTOR_PULL, SPAWN_COLLECTOR).
export const MAIN_PULL = 3, COLLECTOR_PULL = 2, SMALL_PULL = 0.35;
export const SPAWN_MAIN = 1.2, SPAWN_COLLECTOR = 0.8, SPAWN_SMALL = -1.2;
// And down the player's own street: LINE_TRIES of a spawn's eight tries look
// LINE_NEAR to LINE_FAR m straight ahead (past the distance cars are drawn
// to, core/viewcheck.js VIEW_FAR_M), for a street within LINE_SIDE m that
// runs the player's way; LINE_ONCOMING of those cars come toward the player.
export const LINE_TRIES = 3, LINE_NEAR = 184, LINE_FAR = 216, LINE_SIDE = 22, LINE_PARALLEL = 0.9, LINE_ONCOMING = 0.65;
export const SPAWN_LINE = 2.5;
// The share of those tries kept on a main road, a collector, an ordinary street, a small street.
export const LINE_SHARE = [1, 0.8, 0.25, 0.06];
const SMALL_CLS = new Set(['living_street', 'unclassified', 'service']);
const isCollector = (e) => e.cls === 'tertiary' || e.cls === 'tertiary_link';
/** A small street: a lane, a living street, a one-lane one-way side street. */
export function isSmallStreet(e) {
  return !!e && !isArterial(e) && !isCollector(e) && (SMALL_CLS.has(e.cls) || (e.lanesF || 0) + (e.lanesB || 0) <= 1);
}
/** How readily through traffic takes edge e, an ordinary street being 1. */
export function streetShare(e) {
  return isArterial(e) ? MAIN_PULL : isCollector(e) ? COLLECTOR_PULL : isSmallStreet(e) ? SMALL_PULL : 1;
}
// A car the player has driven past is gone once BEHIND_M behind and out of
// the picture (not DESPAWN m: at 30 mph that kept half the cap behind the
// player for twenty seconds), so its place is taken by one ahead.
export const BEHIND_M = 130, BEHIND_SPEED = 5, BEHIND_COS = 0.3;
// Drivers answer the player (D 2026-12-30: "the way the NPCs act and
// interact"): one held up behind the player's car for HONK_WAIT s sounds the
// horn ('blocked'), and one that has to brake for it at speed, within
// HONK_CLOSE_M, does at once ('close'). Each driver again after 4 to 8 s,
// the street as a whole HONK_GAP s apart. The system only says so:
// events 'carHonk' (vehicle, kind); the sound is src/systems/audio.js's.
export const HONK_WAIT = 1.6, HONK_NEAR_M = 30, HONK_CLOSE_M = 6, HONK_CLOSE_SPEED = 6, HONK_GAP = 0.7;
/**
 * Does this driver honk now? `wait` s held up behind the player's car, `gap` m
 * to it, at `speed` m/s; 0 no, 1 blocked, 2 a close call. Pure.
 */
export function honkKind(behindPlayer, wait, gap, speed) {
  if (!behindPlayer) return 0;
  if (gap < HONK_CLOSE_M && speed > HONK_CLOSE_SPEED) return 2;
  return wait > HONK_WAIT ? 1 : 0;
}
// On foot (owner 2026-12-20: "when you exit your car you have to go a mile
// running trying to find another car"): new cars come in a nearer ring and
// cars far behind go sooner, so the live traffic stays round a walker, and
// getting out ends the quiet first minute (core/quietstart.js).
export const FOOT_SPAWN_MIN = 55, FOOT_SPAWN_MAX = 150, FOOT_DESPAWN = 190;
const DESPAWN = 280, OUT_OF_VIEW = 120;
const CLEARANCE = 12;
const JAM_WAIT = 40, JAM_NEAR = 30; // s behind a car, m from the player
// A look from the player (a spawn spot hidden from view, a jammed car out of
// sight) asks collision.lineClearTry, which never fills a lazy collision
// cell: a line over cells nobody touched yet (driving fast into new streets)
// is taken as seen for now and queued, and its cells are filled
// WARM_PIECES_PER_STEP pieces a step (a piece: one lot's dressing, one raw
// cell of sea wall, one cell of props), counted, not timed (0.19 fast drive
// hunt: the fills cost 10 to 30 ms in one step). At most WARM_LINES lines wait.
export const WARM_LINES = 8, WARM_PIECES_PER_STEP = 3;

export function createTraffic(game, { max = 14 } = {}) {
  const city = game.city;
  signalClusters(city); // one phase per junction (world/citygen.js)
  const cars = [];
  const wrecks = []; // cars their drivers left: cleared once out of view
  const near = [];
  const sirens = [];
  // The sirens plus the player's car while it asks for room (plan 1.3, src/core/yield.js).
  const makeWayList = [];
  const makeWay = createMakeWay();
  const ctx = { time: 0, vehicles: game.vehicles, sirens, makeWay: null, walker: null };
  let nearTimer = 0, spawnTimer = 0;
  let honkGate = 0, honks = 0;
  const warmQ = new Float64Array(WARM_LINES * 4);
  let warmN = 0, warmHead = 0;
  const warmStats = { queued: 0, filled: 0, unknown: 0 };
  // Is the line from (x0, z0) to (x1, z1) clear of solids? Not known yet: clear, and queued.
  function lineSeen(col, x0, z0, x1, z1) {
    if (!col.lineClearTry) return col.lineClear(x0, z0, x1, z1);
    const r = col.lineClearTry(x0, z0, x1, z1);
    if (r >= 0) return r === 1;
    warmStats.unknown++;
    if (warmN < WARM_LINES) {
      const i = ((warmHead + warmN) % WARM_LINES) * 4;
      warmQ[i] = x0; warmQ[i + 1] = z0; warmQ[i + 2] = x1; warmQ[i + 3] = z1;
      warmN++;
      warmStats.queued++;
    }
    return true;
  }
  function stepWarm(col) {
    if (!col || !col.warmLine) return;
    let budget = WARM_PIECES_PER_STEP;
    while (warmN > 0 && budget > 0) {
      const i = warmHead * 4;
      const n = col.warmLine(warmQ[i], warmQ[i + 1], warmQ[i + 2], warmQ[i + 3], budget);
      budget -= n;
      warmStats.filled += n;
      if (budget > 0) { warmHead = (warmHead + 1) % WARM_LINES; warmN--; }
    }
  }
  // Is (x, z) seen now: in the picture with a clear line to it (a line over
  // cells not filled yet counts as clear, so as seen).
  const seeLine = (x0, z0, x1, z1) => lineSeen(game.collision, x0, z0, x1, z1);
  function seenNow(x, z) {
    const col = game.collision;
    return seenClear(game, x, z, col && col.lineClear ? seeLine : null, 3);
  }
  // Service vehicles in traffic (docs/REVAMP.md 6.11): their own seeded
  // draw per spawn, so the ordinary mix keeps its random sequence.
  const svcRng = createRng(61101);
  const svcAlive = [];
  // Buses: their own seeded draw too.
  const busRng = createRng(61102);
  // Motorcycles: their own seeded draw too.
  const bikeRng = createRng(61103);
  // Only models that can enter ordinary traffic belong on the startup
  // path. Service vehicles warm with their fittings in game.js, and
  // graphics prebuilds specialty cars in idle time.
  const trafficIds = new Set([...Object.values(MIX).flat(), 'citybus', 'schoolbus', 'streetbike', 'sportbike']);
  const warmer = createWarmer(Array.from(trafficIds, id => ['car', VEHICLE_SPECS[id]]), 6, 2);

  const onFoot = () => !!(game.player && game.player.mode === 'foot');
  const spawnMin = () => (onFoot() ? FOOT_SPAWN_MIN : SPAWN_MIN);
  const spawnMax = () => (onFoot() ? FOOT_SPAWN_MAX : SPAWN_MAX);
  const despawnR = () => (onFoot() ? FOOT_DESPAWN : DESPAWN);
  const cap = () => {
    const q = drawnQuality(game);
    const n = typeof q === 'number' && q > 0 ? Math.max(1, Math.round(max * Math.min(q, 1.5))) : max;
    // The Low tier never has more traffic alive than its table row (A2).
    const c = typeof q === 'number' && q > 0 && q < 1 ? Math.min(n, TIERS.Low.trafficAlive) : n;
    // The first minute after Start is quiet (core/quietstart.js).
    return quietCap(c, quietLeft(game));
  };

  function release(v) {
    v.ai = null;
    v.traffic = false;
    v.controls = null;
    if (v.onCall) { v.siren = false; v.onCall = false; }
  }

  // The driver gets out and runs as a pedestrian (task 27): pulled out
  // by a hijacking player, or bailing from a shot, burning or wrecked car.
  function bailOut(v, fromX, fromZ) {
    const peds = game.peds;
    exitPosition(v, game.world || { collision: game.collision, city }, EXIT);
    if (peds && peds.spawnFleeing) {
      const x = EXIT.ok ? EXIT.x : v.x, z = EXIT.ok ? EXIT.z : v.z;
      peds.spawnFleeing(x, z, fromX, fromZ);
    }
    if (game.events && game.events.emit) game.events.emit('driverBailed', v);
  }

  // A street whose only ways on, both ends, are walking-only streets or a
  // dead end, where the walking streets made it so (Lincoln Court between
  // its barricade and Lincoln Road): a car there could only turn and turn.
  function pedIsland(e) {
    if (e.oneway || roadEndAhead(city, e.id, e.a) !== 1 || roadEndAhead(city, e.id, e.b) !== 1) return false;
    return deadEndAhead(city, e.id, e.a) !== 1 || deadEndAhead(city, e.id, e.b) !== 1;
  }

  const nearIds = [];
  function refreshNear(px, pz) {
    near.length = 0;
    // Only edges within reach (the edge grid on a real map).
    const sMax = spawnMax(), sMin = spawnMin();
    const ids = city.edgesNear ? city.edgesNear(px, pz, sMax, nearIds).sort(byId) : null;
    const n = ids ? ids.length : city.edges.length;
    for (let j = 0; j < n; j++) {
      const i = ids ? ids[j] : j;
      const e = city.edges[i];
      if (e.ped || pedIsland(e)) continue; // no traffic spawns on a walking-only street, nor on one cut off by them
      const a = city.nodes[e.a], b = city.nodes[e.b];
      const ux = (b.x - a.x) / e.length, uz = (b.z - a.z) / e.length;
      const t = clamp((px - a.x) * ux + (pz - a.z) * uz, 0, e.length);
      const d = Math.hypot(a.x + ux * t - px, a.z + uz * t - pz);
      if (d < sMax) {
        // Edge reaches the spawn ring if its far end is far enough.
        const far = Math.max(Math.hypot(a.x - px, a.z - pz), Math.hypot(b.x - px, b.z - pz));
        if (far > sMin) near.push(i);
      }
    }
  }

  // The driving street that runs along the player's line `ahead` m on: the
  // edge nearest that point and within LINE_SIDE m of it that points the
  // player's way (either direction), or null. Its distance from node a along
  // the edge goes into LINE_T.
  let LINE_T = 0;
  const lineIds = [];
  function lineEdge(px, pz, fx, fz, ahead) {
    if (!city.edgesNear) return null;
    const x = px + fx * ahead, z = pz + fz * ahead;
    const ids = city.edgesNear(x, z, LINE_SIDE, lineIds);
    let best = null, bd = LINE_SIDE, bi = Infinity;
    for (let j = 0; j < ids.length; j++) {
      const e = city.edges[ids[j]];
      if (e.ped || Math.abs(e.ux * fx + e.uz * fz) < LINE_PARALLEL || pedIsland(e)) continue;
      const a = city.nodes[e.a];
      const t = clamp((x - a.x) * e.ux + (z - a.z) * e.uz, 0, e.length);
      const d = Math.hypot(a.x + e.ux * t - x, a.z + e.uz * t - z);
      if (d < bd - 1e-9 || (Math.abs(d - bd) <= 1e-9 && e.id < bi)) { bd = d; bi = e.id; best = e; LINE_T = t; }
    }
    return best;
  }

  function trySpawn() {
    if (!near.length) return;
    const p = game.player, rng = game.rng;
    const pv = p.vehicle;
    let fx, fz;
    if (pv && Math.hypot(pv.vx || 0, pv.vz || 0) > 2) {
      const l = Math.hypot(pv.vx, pv.vz);
      fx = pv.vx / l;
      fz = pv.vz / l;
    } else {
      fx = Math.cos(p.heading || 0);
      fz = Math.sin(p.heading || 0);
    }
    let best = -Infinity, be = -1, bf = -1, bd = 0, bl = 0;
    const quiet = quietLeft(game) > 0, foot = onFoot();
    for (let k = 0; k < 8; k++) {
      // The first tries look down the player's own street, past where cars
      // are drawn (LINE_TRIES); the rest anywhere round the player.
      let onLine = k < LINE_TRIES && !quiet && !foot ? lineEdge(p.x, p.z, fx, fz, rng.range(LINE_NEAR, LINE_FAR)) : null;
      // Fewer of them the smaller the street (LINE_SHARE).
      if (onLine && rng.next() >= (isArterial(onLine) ? LINE_SHARE[0] : isCollector(onLine) ? LINE_SHARE[1] : isSmallStreet(onLine) ? LINE_SHARE[3] : LINE_SHARE[2])) onLine = null;
      const e = onLine || city.edges[near[rng.int(0, near.length - 1)]];
      if (e.causeway && CAUSEWAY_WEIGHT <= 0) continue;
      // Down the line, more come toward the player than drive away.
      let from = e.oneway ? e.a : onLine ? (rng.next() < LINE_ONCOMING === (e.ux * fx + e.uz * fz < 0) ? e.a : e.b) : rng.next() < 0.5 ? e.a : e.b;
      // Leaving a cul-de-sac, not driving into it.
      if (!e.oneway && roadEndAhead(city, e.id, from) === 1 && roadEndAhead(city, e.id, otherEnd(e, from)) !== 1) from = otherEnd(e, from);
      const to = otherEnd(e, from);
      const d0 = extAt(city.nodes[from], e) + 12, d1 = e.length - extAt(city.nodes[to], e) - 22;
      if (d1 <= d0) continue;
      const d = onLine ? clamp(from === e.a ? LINE_T : e.length - LINE_T, d0, d1) : rng.range(d0, d1);
      const lane = rng.int(0, lanesFrom(e, from) - 1);
      lanePoint(city, e, from, d, lane, LP);
      const qx = LP.x, qz = LP.z;
      const dist = Math.hypot(qx - p.x, qz - p.z);
      if (dist < spawnMin() || dist > spawnMax()) continue;
      if (quiet && !quietSpawnOk(p.x, p.z, fx, fz, qx, qz)) continue;
      if (off && off(qx, qz)) continue;
      let clear = true;
      const vs = game.vehicles;
      for (let i = 0; i < vs.length; i++) {
        const o = vs[i];
        if ((o.y || 0) > 5) continue;
        const ox = o.x - qx, oz = o.z - qz;
        if (ox * ox + oz * oz < CLEARANCE * CLEARANCE) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;
      const ahead = ((qx - p.x) * fx + (qz - p.z) * fz) / dist;
      // Never in plain sight (owner 2026-12-10: cars "glitching in and out
      // of frame"): out of the picture, behind a building, or past the
      // distance cars are drawn to (core/viewcheck.js).
      const col = game.collision;
      const pic = inView(game, qx, qz, 3);
      const hidden = pic && col && col.lineClear ? !lineSeen(col, lastView().x, lastView().z, qx, qz) : !pic;
      if (pic && !hidden) continue;
      const score = ahead + (pic ? 1.5 : 0) + rng.next() * 0.2 + (isArterial(e) ? SPAWN_MAIN : isSmallStreet(e) ? SPAWN_SMALL : isCollector(e) ? SPAWN_COLLECTOR : 0) + (onLine ? SPAWN_LINE : 0);
      if (score > best) {
        best = score;
        be = e.id; bf = from; bd = d; bl = lane;
      }
    }
    if (be < 0 || !takeSpawn(game)) return;
    const e = city.edges[be];
    lanePoint(city, e, bf, bd, bl, LP);
    const kinds = MIX[city.districtOf(LP.x, LP.z)] || MIX.midtown;
    svcAlive.length = 0;
    for (let i = 0; i < cars.length; i++) if (cars[i].spec.service && !cars[i].removed) svcAlive.push(cars[i]);
    // (A region map is played whole, 0.13.5: the whole map's core box kept
    // service vehicles out of four of the five regions.)
    const svc = pickTrafficService(svcRng, game.clock, svcAlive, LP.x, LP.z, city.inCore && !city.region ? city.inCore(LP.x, LP.z) : true);
    let buses = 0;
    for (let i = 0; i < cars.length; i++) if (cars[i].spec.body === 'bus' && !cars[i].removed) buses++;
    const bus = svc ? null : pickBus(busRng, game.clock, e, buses);
    let kind = svc || bus || rng.pick(kinds);
    // A motorcycle now and then (its own seeded draw, so the car mix keeps its sequence).
    const bikeShare = svc || bus ? 0 : BIKE_SHARE[city.districtOf(LP.x, LP.z)] || 0;
    if (bikeShare > 0 && bikeRng.next() < bikeShare) {
      let bikes = 0;
      for (let i = 0; i < cars.length; i++) if (cars[i].spec.body === 'bike' && !cars[i].removed) bikes++;
      const pick = bikeRng.next() < 0.6 ? 'streetbike' : 'sportbike';
      if (bikes < BIKE_MAX && VEHICLE_SPECS[pick]) kind = pick;
    }
    const v = createVehicle(kind, LP.x, LP.z, LP.heading, rng);
    const dr = createDriver(city, rng);
    dr.offWalks = true;
    placeDriver(dr, v, be, bf, bd, bl);
    // One in four ambulance or fire truck spawns is on call: siren and
    // lamps on, faster, and traffic gives way (src/core/yield.js).
    if (svc && onCallDraw(svc, svcRng.next())) {
      v.siren = true;
      v.onCall = true;
      dr.speedFactor *= TRAFFIC_RULES.onCallSpeed;
    }
    const v0 = Math.min(edgeCruise(e, dr.speedFactor), v.spec.maxSpeed * 0.8);
    v.vx = Math.cos(v.heading) * v0;
    v.vz = Math.sin(v.heading) * v0;
    v.speed = v0;
    v.controls = { steer: 0, throttle: 0, brake: 0, handbrake: false };
    v.ai = dr;
    v.driver = dr;
    v.traffic = true;
    v.streetCar = true; // core/carlock.js
    v.asleep = false;
    game.addVehicle(v);
    cars.push(v);
  }

  // The designed first view (docs/REVAMP.md 6.8): `n` moving cars on the
  // start street ahead of the spawn, half with the player's direction and
  // half oncoming, placed from the spawn alone (no rng but the game's, drawn
  // in a fixed order). Returns how many were placed.
  const SEED_LP = { x: 0, z: 0, heading: 0 };
  const SEED_STEP = 17, SEED_SLIDE = [0, 7, -7, 14, -14, 21]; // m
  const START_GAP = 8.5; // no two start cars closer than this (m)
  const ONEWAY_SEED = [10, 19, 28, 37, 46, -11, 55, 64]; // m ahead of the spawn
  function seedStart(n) {
    const sv = city.startView;
    if (!sv || !sv.spawn || !(n > 0)) return 0;
    const sp = sv.spawn, rng = game.rng;
    const fx = Math.cos(sp.heading), fz = Math.sin(sp.heading);
    // The edge of the start street the spawn is on.
    let be = null, bd = Infinity, bt = 0;
    const ids = edgesAround(city, sp.x, sp.z, 40, nearIds);
    const ne = ids ? ids.length : city.edges.length;
    for (let j = 0; j < ne; j++) {
      const e = city.edges[ids ? ids[j] : j];
      if (e.name !== sp.street || e.ped) continue;
      const a = city.nodes[e.a];
      const t = clamp((sp.x - a.x) * e.ux + (sp.z - a.z) * e.uz, 0, e.length);
      const d = Math.hypot(a.x + e.ux * t - sp.x, a.z + e.uz * t - sp.z);
      if (d < bd) { bd = d; be = e; bt = t; }
    }
    if (!be || bd > 12) return 0;
    // `with` the player's heading: leave from node a when the edge runs that way.
    const same = be.ux * fx + be.uz * fz >= 0;
    const fwdFrom = same ? be.a : be.b, backFrom = same ? be.b : be.a;
    const spAlong = same ? bt : be.length - bt; // spawn distance from fwdFrom
    let placed = 0;
    for (let i = 0; i < n; i++) {
      // A one-way start street: everyone with the traffic.
      const oncoming = i % 2 === 1 && !be.oneway;
      const from = oncoming ? backFrom : fwdFrom;
      if (!canDrive(be, from)) continue;
      const dMin = extAt(city.nodes[from], be) + 12, dMax = be.length - extAt(city.nodes[oncoming ? fwdFrom : backFrom], be) - 22;
      // Spread along the street ahead of the spawn; if a spot is taken or
      // off the street, slide it along until one is free (never within
      // START_GAP of another car, so the first view has no queue).
      // A one-way start street: one car every 9 m ahead, all with the
      // traffic, the sixth between the title camera and the spawn.
      const base = be.oneway ? ONEWAY_SEED[i % ONEWAY_SEED.length] : 14 + Math.floor(i / 2) * SEED_STEP + (oncoming ? 8 : 0);
      let d = -1, qx = 0, qz = 0, lane = 0;
      for (let k = 0; k < SEED_SLIDE.length && d < 0; k++) {
        const ahead = base + SEED_SLIDE[k];
        const dd = oncoming ? be.length - (spAlong + ahead) : spAlong + ahead;
        if (dd < dMin || dd > dMax) continue;
        // One lane on a one-way start street (a column, not a jam abreast).
        lane = k === 0 ? (be.oneway ? lanesFrom(be, from) - 1 : rng.int(0, lanesFrom(be, from) - 1)) : lane;
        lanePoint(city, be, from, dd, lane, SEED_LP);
        qx = SEED_LP.x;
        qz = SEED_LP.z;
        let clear = true;
        for (let m = 0; m < game.vehicles.length; m++) {
          const o = game.vehicles[m];
          if ((o.x - qx) * (o.x - qx) + (o.z - qz) * (o.z - qz) < START_GAP * START_GAP) { clear = false; break; }
        }
        if (clear) d = dd;
      }
      if (d < 0) continue;
      const kinds = MIX[city.districtOf(qx, qz)] || MIX.midtown;
      const v = createVehicle(rng.pick(kinds), qx, qz, SEED_LP.heading, rng);
      const dr = createDriver(city, rng);
      dr.offWalks = true;
      placeDriver(dr, v, be.id, from, d, lane);
      const v0 = Math.min(edgeCruise(be, dr.speedFactor), v.spec.maxSpeed * 0.8);
      v.vx = Math.cos(v.heading) * v0;
      v.vz = Math.sin(v.heading) * v0;
      v.speed = v0;
      v.controls = { steer: 0, throttle: 0, brake: 0, handbrake: false };
      v.ai = dr;
      v.driver = dr;
      v.traffic = true;
      v.streetCar = true; // core/carlock.js
      v.asleep = false;
      game.addVehicle(v);
      cars.push(v);
      placed++;
    }
    return placed;
  }

  // Staged cars (the first run, docs/LOOP.md section e): a slow moving car
  // in the lane at each of `dists` m along (dx, dz) from (x, z), driving
  // that way at `speed` m/s (lane speed scaled down, so it keeps to it
  // after turns too). Marked `staged`, so the intro's lane clearing keeps
  // them. Skips a spot off a street, at a junction or next to another car.
  // Returns how many were placed. Called once per first run, not per step.
  const STAGE_LP = { x: 0, z: 0, heading: 0 };
  const STAGE_GAP = 14; // m: clearance to a driven car
  const STAGE_HL = 2.6, STAGE_HW = 1.0; // the longest staged car's half footprint (a parked car may not meet it)
  const STAGE_TRIES = 4, STAGE_SLIDE = 12; // m
  // A staged spot in sight moves to STAGE_HIDDEN_M on; none past STAGE_MAX_M
  // (traffic past DESPAWN goes).
  const STAGE_HIDDEN_M = VIEW_FAR_M + 6, STAGE_MAX_M = DESPAWN - 30;
  // A staged car needs a way past it, and one lane between two rows of
  // parked cars has none. The car moves on at 6 m/s while the player closes
  // up (up to 100 m by the time it is passed: the pass of the first car, put
  // 95 m ahead of a player at 50 mph, ends about 130 m from where it was put),
  // so the side of the lane with
  // fewer parked cars (strip 1.2 to 4.2 m out, from 6 m behind the car to
  // 130 m ahead of it) is cleared of them: a bay to pass in. The other row stays.
  // STAGE_APART: m between two staged cars, so the pass of one ends before the next begins.
  const STAGE_SIDE_A = 1.2, STAGE_SIDE_B = 4.2, STAGE_BAY = [-6, 130], STAGE_APART = 30;
  function stageBay(lp) {
    const hx = Math.cos(lp.heading), hz = Math.sin(lp.heading);
    let n1 = 0, nm = 0;
    for (let pass = 0; pass < 2; pass++) {
      let best = 0;
      if (pass === 1) best = n1 <= nm ? 1 : -1;
      for (let m = game.vehicles.length - 1; m >= 0; m--) {
        const o = game.vehicles[m];
        if (!o.parked || o.home || o.svcHome || o.staged || o === game.player.vehicle) continue;
        const rx = o.x - lp.x, rz = o.z - lp.z;
        const al = rx * hx + rz * hz;
        if (al < STAGE_BAY[0] || al > STAGE_BAY[1]) continue;
        const lat = -rx * hz + rz * hx; // right of the lane's way is +
        const side = lat > STAGE_SIDE_A && lat < STAGE_SIDE_B ? 1 : lat < -STAGE_SIDE_A && lat > -STAGE_SIDE_B ? -1 : 0;
        if (!side) continue;
        if (pass === 0) { if (side > 0) n1++; else nm++; } else if (side === best) game.removeVehicle(o);
      }
    }
  }
  function stageAhead(x, z, dx, dz, dists, speed = 6) {
    // Nothing is put in the player's lane during the quiet first minute.
    if (quietLeft(game) > 0) return 0;
    const rng = game.rng;
    let placed = 0, full = false;
    for (let k = 0; k < dists.length && !full; k++) {
      // a spot that is taken, off the street or at a junction slides on a little
      for (let tr = 0; tr < STAGE_TRIES; tr++) {
        let dk = dists[k] + tr * STAGE_SLIDE;
        // Never put down in plain sight (core/viewcheck.js): a spot the
        // player sees moves on to past the distance cars are drawn to.
        if (seenNow(x + dx * dk, z + dz * dk)) dk = Math.max(dk, STAGE_HIDDEN_M + tr * STAGE_SLIDE);
        if (dk > STAGE_MAX_M) break;
        const qx = x + dx * dk, qz = z + dz * dk;
        const ids = edgesAround(city, qx, qz, 30, nearIds);
        const ne = ids ? ids.length : city.edges.length;
        let be = null, bd = 12, bt = 0;
        for (let j = 0; j < ne; j++) {
          const e = city.edges[ids ? ids[j] : j];
          if (e.ped || Math.abs(e.ux * dx + e.uz * dz) < 0.9) continue;
          const a = city.nodes[e.a];
          const t = clamp((qx - a.x) * e.ux + (qz - a.z) * e.uz, 0, e.length);
          const d = Math.hypot(a.x + e.ux * t - qx, a.z + e.uz * t - qz);
          if (d < bd) { bd = d; be = e; bt = t; }
        }
        if (!be) continue;
        const fwd = be.ux * dx + be.uz * dz >= 0;
        const from = fwd ? be.a : be.b;
        if (!canDrive(be, from)) continue;
        const along = fwd ? bt : be.length - bt;
        const d0 = extAt(city.nodes[from], be) + 8, d1 = be.length - extAt(city.nodes[otherEnd(be, from)], be) - 14;
        if (along < d0 || along > d1) continue;
        lanePoint(city, be, from, along, 0, STAGE_LP);
        if (seenNow(STAGE_LP.x, STAGE_LP.z)) continue;
        let clear = true;
        for (let m = 0; m < game.vehicles.length; m++) {
          const o = game.vehicles[m];
          // parked cars line the curb beside the lane: only one whose body
          // meets the staged car's (core/spawnclear.js) blocks it
          if (o.parked || !(o.ai || o.driver)) {
            if ((o.y || 0) <= 5 && boxesOverlap(STAGE_LP.x, STAGE_LP.z, STAGE_LP.heading, STAGE_HL + SPAWN_GAP, STAGE_HW + SPAWN_GAP,
              o.x, o.z, o.heading || 0, ((o.spec && o.spec.length) || 4.6) / 2, ((o.spec && o.spec.width) || 1.9) / 2)) { clear = false; break; }
            continue;
          }
          const r = o.staged ? STAGE_APART : STAGE_GAP;
          if ((o.x - STAGE_LP.x) * (o.x - STAGE_LP.x) + (o.z - STAGE_LP.z) * (o.z - STAGE_LP.z) < r * r) { clear = false; break; }
        }
        if (!clear) continue;
        // Within the traffic cap (the street view's draw budget): at the cap,
        // the ordinary traffic car farthest from the player makes way.
        let live = 0, far = null, fd = -1;
        for (let m = 0; m < cars.length; m++) {
          const o = cars[m];
          if (o.removed) continue;
          live++;
          if (o.staged || o.driver !== o.ai || seenNow(o.x, o.z)) continue;
          const d = (o.x - x) * (o.x - x) + (o.z - z) * (o.z - z);
          if (d > fd) { fd = d; far = o; }
        }
        if (live >= cap()) {
          if (!far) { full = true; break; }
          game.removeVehicle(far);
        }
        const kinds = MIX[city.districtOf(STAGE_LP.x, STAGE_LP.z)] || MIX.midtown;
        const v = createVehicle(rng.pick(kinds), STAGE_LP.x, STAGE_LP.z, STAGE_LP.heading, rng);
        const dr = createDriver(city, rng);
        dr.offWalks = true;
        dr.speedFactor = Math.min(1, speed / edgeCruise(be, 1));
        placeDriver(dr, v, be.id, from, along, -1);
        const v0 = Math.min(edgeCruise(be, dr.speedFactor), v.spec.maxSpeed * 0.8);
        v.vx = Math.cos(v.heading) * v0;
        v.vz = Math.sin(v.heading) * v0;
        v.speed = v0;
        v.controls = { steer: 0, throttle: 0, brake: 0, handbrake: false };
        v.ai = dr;
        v.driver = dr;
        v.traffic = true;
        v.streetCar = true; // core/carlock.js
        v.staged = true;
        dr.steady = true;
        dr.stageX = STAGE_LP.x;
        dr.stageZ = STAGE_LP.z;
        v.asleep = false;
        game.addVehicle(v);
        cars.push(v);
        stageBay(STAGE_LP);
        placed++;
        break;
      }
    }
    return placed;
  }

  // Start (core/quietstart.js): the moving cars within r of (x, z) go.
  // Returns how many. Called once at Start, never per step.
  function clearNear(x, z, r) {
    let n = 0;
    for (let i = cars.length - 1; i >= 0; i--) {
      const v = cars[i];
      if (v.removed || v.driver === 'player') continue;
      if ((v.x - x) * (v.x - x) + (v.z - z) * (v.z - z) > r * r) continue;
      game.removeVehicle(v);
      release(v);
      cars.splice(i, 1);
      n++;
    }
    return n;
  }

  // Streets a mission keeps free of traffic (the cold open's getaway lap,
  // systems/storyslice.js): `off(x, z)` true means no car is put down there,
  // and a car that drives in is taken away while the player cannot see it
  // (never out of the picture's middle: core/viewcheck.js). null: no rule.
  let off = null, offT = 0;
  function sweepOff() {
    for (let i = cars.length - 1; i >= 0; i--) {
      const v = cars[i];
      if (v.removed || v.driver === 'player' || v === game.player.vehicle || !off(v.x, v.z)) continue;
      if (seenNow(v.x, v.z)) continue;
      game.removeVehicle(v);
      release(v);
      cars.splice(i, 1);
    }
  }

  return {
    name: 'traffic',
    cars,
    wrecks,
    seedStart,
    stageAhead,
    clearNear,
    keepOff(fn) { off = typeof fn === 'function' ? fn : null; offT = 0; },
    // The load screen builds the car bodies (game.js 'Placing traffic').
    warm(n) {
      return warmer.buildNow(game, n);
    },
    get warmed() {
      return warmer.done;
    },
    /** Horn answers to the player so far (events 'carHonk'). */
    get honks() { return honks; },
    get count() {
      return cars.length;
    },
    warmStats,
    fixedUpdate(dt) {
      beginSpawnStep(game, SPAWNER.traffic);
      warmer.step(game);
      // Out of the car the quiet first minute is over: the player wants a ride.
      if (onFoot() && game.quietUntil > 0) game.quietUntil = 0;
      if (off && (offT -= dt) <= 0) { offT = 0.25; sweepOff(); }
      const p = game.player;
      ctx.time = game.time;
      ctx.vehicles = game.vehicles;
      ctx.walker = p && !p.vehicle && p.walker && !(game.replay && game.replay.active) ? p.walker : null;
      collectSirens(game.vehicles, sirens);
      ctx.makeWay = null;
      const replaying = !!(game.replay && game.replay.active);
      const honk = !replaying && !!(game.input && game.input.held && game.input.held('horn'));
      if (!replaying && p && stepMakeWay(makeWay, p.vehicle, honk, dt)) {
        makeWayList.length = 0;
        for (let i = 0; i < sirens.length; i++) makeWayList.push(sirens[i]);
        makeWayList.push(makeWay);
        ctx.makeWay = makeWayList;
      }
      const idle = city.shoreDist(p.x, p.z) < -120 || (p.y || 0) > 150;
      // The way the player drives, when driving (for BEHIND_M).
      const pv = p.vehicle;
      const pvs = pv ? Math.hypot(pv.vx || 0, pv.vz || 0) : 0;
      const goFx = pvs > BEHIND_SPEED ? pv.vx / pvs : 0, goFz = pvs > BEHIND_SPEED ? pv.vz / pvs : 0;
      for (let i = wrecks.length - 1; i >= 0; i--) {
        const v = wrecks[i];
        if (v.removed || v.driver) {
          wrecks.splice(i, 1);
          continue;
        }
        const dx = v.x - p.x, dz = v.z - p.z;
        if (dx * dx + dz * dz > OUT_OF_VIEW * OUT_OF_VIEW && !seenNow(v.x, v.z)) {
          game.removeVehicle(v);
          wrecks.splice(i, 1);
        }
      }
      for (let i = cars.length - 1; i >= 0; i--) {
        const v = cars[i];
        if (v.removed) {
          cars.splice(i, 1);
          continue;
        }
        if (v.driver === 'player' || p.vehicle === v) {
          // Hijacked with the driver still inside: pulled out, runs off.
          if (v.ai && !v.ai.dead) bailOut(v, p.x, p.z);
          release(v);
          cars.splice(i, 1);
          continue;
        }
        const d = Math.hypot(v.x - p.x, v.z - p.z);
        const dr = v.ai;
        // Shot at, burning, wrecked or on a tow hook: stop, get out and run.
        if (v.combatHit || v.burning || v.wrecked || v.towed) {
          dr.dead = true;
          driveStep(dr, v, dt, ctx); // handbrake on
          if (Math.abs(v.speed) < 2.5 || v.wrecked) {
            const src = v.lastHitBy;
            bailOut(v, src && Number.isFinite(src.x) ? src.x : v.x, src && Number.isFinite(src.z) ? src.z : v.z);
            release(v);
            v.driver = null;
            v.bailed = true;
            cars.splice(i, 1);
            wrecks.push(v);
          }
          continue;
        }
        // A gridlock (cars in a junction cluster waiting on each other in a
        // ring, 0.13.5): one that has stood behind another car for
        // JAM_WAIT s goes, once out of the player's sight.
        const jammed = dr.waitTime > JAM_WAIT && d > JAM_NEAR;
        const behind = d > BEHIND_M && !dr.steady && !v.onCall && (v.x - p.x) * goFx + (v.z - p.z) * goFz < -BEHIND_COS * d;
        // Only where nobody sees it go (core/viewcheck.js).
        if ((d > despawnR() || ((dr.stuck || dr.dead || v.wrecked) && d > OUT_OF_VIEW) || jammed || behind) && !seenNow(v.x, v.z)) {
          game.removeVehicle(v);
          release(v);
          cars.splice(i, 1);
          continue;
        }
        // A staged car is steady only for its run: 450 m past where it was staged it
        // is an ordinary driver again (lights, signs, giving way, pauses after a bump).
        if (dr.steady && (v.x - dr.stageX) * (v.x - dr.stageX) + (v.z - dr.stageZ) * (v.z - dr.stageZ) > STEADY_M * STEADY_M) dr.steady = false;
        if (idle) {
          const c = v.controls;
          c.steer = 0;
          c.throttle = 0;
          c.brake = 0;
          c.handbrake = true;
          continue;
        }
        driveStep(dr, v, dt, ctx);
        // The horn, for the player's car in the way.
        if (pv && dr.obsVeh === pv && d < HONK_NEAR_M && game.time >= honkGate && game.time >= (dr.honkAt || 0)) {
          const k = honkKind(true, dr.waitTime, dr.obsGap, Math.abs(v.speed));
          if (k) {
            dr.honkAt = game.time + 4 + (dr.id % 5);
            honkGate = game.time + HONK_GAP;
            honks++;
            if (game.events && game.events.emit) game.events.emit('carHonk', v, k === 2 ? 'close' : 'blocked');
          }
        }
      }
      if (idle) return;
      stepWarm(game.collision);
      nearTimer -= dt;
      if (nearTimer <= 0) {
        nearTimer = 1;
        refreshNear(p.x, p.z);
      }
      spawnTimer -= dt;
      // At most a couple of spawns a step across the game and no more than
      // the live cap (core/spatial.js): when the gate is full this step the
      // spawn waits for the next one.
      if (spawnTimer <= 0 && cars.length < cap() && belowLiveCap(game) && spawnsLeft(game) > 0) {
        spawnTimer = cars.length < cap() / 2 ? 0.15 : 0.4;
        trySpawn();
      }
    },
  };
}
