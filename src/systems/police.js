// Police: reckless driving (ramming traffic, making pedestrians dive,
// heavy speeding in sight of a patrol car) and violence (docs/COMBAT.md
// "Police": shots near witnesses, hurting people, explosions) raise
// "heat" 0..4. Level 1: a car follows. 2: officers step out when close
// or stopped and shoot pistols. 3: more cars, ramming, SMGs. 4: a
// roadblock ahead. Slip out of sight long enough and they give up; stop
// next to one and you are pulled over (no fine). The owner's
// `settings.police` off means no police at all.
//
// The heat rules (createHeat / updateHeat / updateBust) and the pursuit
// driver (createCop / chaseStep) are pure logic, tested in node.
// createPolice is the game system that spawns cars and officers.
import { seenClear } from '../core/viewcheck.js';
import { quietLeft } from '../core/quietstart.js';
import { lanesPerDirection, canDrive, laneOffset as edgeLaneOffset } from '../world/citygen.js';
import { drawnLanePoint } from '../world/junctions.js';
import { createVehicle, steerLock } from '../entities/vehicle.js';
import { createDriver, placeDriver, driveStep, LANE_SPEED, edgesAround, deadEndAhead } from './traffic.js';
import { setVehicleLights } from '../render/vehiclemesh.js';
import { clamp, createRng } from '../core/rng.js';
import { exitPosition } from '../entities/onfoot.js';
import { createPersonMesh, updatePersonMesh } from '../render/personmesh.js';
import { addActor, removeActor, isPlayerSource, isCraft, canBeHit, layDown, damage, setPush, occupantsAlive, HP } from './combat.js';
import {
  createFootActor, placeFootActor, stepFoot, faceToward, aiShoot, hitChance,
  takeSlot, releaseSlot, losRay, playerSpeedOf, playerUp,
} from './crew.js';
import { WEAPONS, selectWeapon } from '../core/weapons.js';
import { fogSightScale } from '../core/weather.js';
import { hasSiren } from '../core/yield.js';
import { spawnPoliceHeli, setOrder as setHeliOrder } from './helipilot.js';
import { createTank, barrelRay } from '../entities/tank.js';
import { createTankUnit, tankDrive, tankGunnerStep } from './armor.js';
import { beginSpawnStep, takeSpawn, spawnsLeft, belowLiveCap, createWarmer, SPAWNER } from '../core/spatial.js';
import { VEHICLE_SPECS } from '../entities/vehicle.js';
import { TANK_SPECS } from '../entities/tank.js';
import { AIRCRAFT_SPECS } from '../entities/aircraft.js';
import { tierFor, drawnQuality } from '../core/tiers.js';
import {
  heatRules as rulesFor, pursuitCap, wantedStars, nextUnit, unitSpare, heatMessage,
  createHeat, resetHeat, updateHeat, updateCatch, escapeReward, HEAVY_SPEEDING,
  CORNER_DIST, CORNER_TIME, BUST_ARREST, CLOSE_R, BAIL_POINTS, REPRIEVE, canPayBail, blockDue,
  isFleeing, stopDeal, STOP_STAY, STOP_TALK, STOP_RUN, FLEE_TO, LULL, RECORD_S, STOP_BELOW, RAM_POLICE_STOP, pursuitOn,
} from '../core/heat.js';
import { createBustPrompt, createStopPrompt } from '../ui/bustprompt.js';
import { videosOn, adLeft, adOpts } from './adctx.js';
import { createRewardLedger, watchForReward, AD_CANCELED } from '../core/rewarded.js';
import { findRespawnSpot, HOME_NEAR } from '../core/respawn.js';
import { brakeLit } from '../core/brakelight.js';

// --- Heat rules (the ladder itself: src/core/heat.js). ---
export * from '../core/heat.js';

export const TOWN_LIMIT = 22; // m/s
export const RAM_SPEED = 6; // closing speed (m/s) that counts as ramming
// No star for car contact under 11 mph of relative speed, or for breaking
// props (docs/PLAN_V3.md 2.3 item 6): RAM_SPEED (13.4 mph) is above it, and
// a startled pedestrian counts only with the car at this speed or more.
export const STAR_CONTACT_MPH = 11;
export const STAR_CONTACT = STAR_CONTACT_MPH / 2.23694; // m/s
export const CONTACT_LINE = 'The police have eyes on you!'; // the first unit sees a wanted player
export const HAIL_LINE = 'Pull over, or run for it!'; // the same at 1 star: the stop (core/heat.js)
export const FLED_LINE = 'Running? Now it is a pursuit!';
export const WAVED_LINE = 'Watch it. You are free to go.';
export const SIGHT = 90; // police see this far, given a clear line
let sightNow = SIGHT; // SIGHT shortened by fog (updated each tick)
// Violence heat (COMBAT.md "Police").
export const VIOLENCE = {
  shot: 0.3, civHit: 0.6, civDown: 1, officerHit: 1, officerDown: 1.5,
  explosion: 1, craft: 0.7, crewSeen: 0.3,
};
export const WITNESS_DIST = 40;
export const OFFICERS_MAX = 4;
export const TANK_DELAY = 8, TANK_REPEAT = 60; // s after the fifth star / after losing a tank
export const TANK_MAX = 1;
const HELI_DELAY = 6, HELI_REPEAT = 30; // s after the third star / after losing a heli
// A crime called in (the first star): the units know where the player is
// for up to this long, until one of them has the player in sight. Before
// 0.19.1 the escape clock ran from the first second, while the one unit was
// still 120 to 200 m off behind the blocks, and the one star went out after
// 12 s before any car came near (the owner on the live 0.19.0: "Police
// don't chase you").
export const REPORT_T = 30;
// Blowing past a patrol car: this close, at heavy speed (TOWN_LIMIT +
// HEAVY_SPEEDING), in its sight. Once per car in PASS_COOL s.
export const PASS_NEAR = 25, PASS_COOL = 10;

// Is a person startled near the player's car a crime (heat)? Only where
// the car drove at them: the person was on the roadway (a crossing, a step
// into the street) or the car was off it (on the sidewalk, a lawn). A person
// on the sidewalk who jumps aside from a car keeping to its lane is not one:
// the a1 drive (law-abiding, 20 mph down Ocean Drive) scared people walking
// 4.4 m to the side, 11 to 29 counted a trip, and it got 3 to 5 stars and a
// chase (0.19.1's call-in window kept the first star from going out).
export function startleIsCrime(city, car, ped) {
  if (!city || !city.onRoad) return true;
  return city.onRoad(ped.x, ped.z) || !city.onRoad(car.x, car.z);
}

// Did the player ram `other` hard enough to count? Only traffic and police
// cars count, and only when the player was the faster one into the hit:
// each car's speed toward the other (0.13.5: was each car's whole speed,
// so a patrol car swiping a faster player from the side or behind gave
// the player the heat).
export function isRam(player, other, strength, dt = 1 / 60) {
  if (!player || !other || player === other) return false;
  if (!(other.traffic || other.police)) return false;
  if (!(strength >= RAM_SPEED)) return false;
  let nx = other.x - player.x, nz = other.z - player.z;
  const d = Math.hypot(nx, nz);
  if (!(d > 1e-6)) return false;
  nx /= d; nz /= d;
  const ps = ((player.x - player.px) * nx + (player.z - player.pz) * nz) / dt;
  const os = -((other.x - other.px) * nx + (other.z - other.pz) * nz) / dt;
  return ps >= 4 && ps >= os;
}

// --- Pursuit driver. ---

const ROAD = 1, DIRECT = 2;
const V_AVENUE = 36, V_STREET = 30;
const DECEL = 7;
const TURN_V = 8, UTURN_V = 5;
const KTURN_V = 2.5; // m/s turning round on the spot (a three-point turn)
const REV_V = 3.5; // m/s backing up at most
const BACK_V = 6, BACK_MAX = 20, BACK_DONE = 14; // backing down a lane to a player behind: m/s, s at most, m off where it stops
const MEET_NEAR = 70, MEET_MAX = 6.5; // m from the junction (both cars) to wait for the target there; s at most
const NARROW = 5; // m: a street this narrow has room for one car and no more
// A car drives at the target itself (off its lane if it must) only this
// close: the final ram or box-in. Farther out it keeps to the drawn lanes
// like traffic (0.14.0 roads: 60 m of straight-line chasing cut across
// sidewalks, medians and lawns, docs/STATUS.md S3).
export const DIRECT_IN = 22, DIRECT_OUT = 28;

const otherEnd = (e, from) => (e.a === from ? e.b : e.a);
const LP = { x: 0, z: 0, heading: 0 };
// Where edge e's drawn strip meets the junction at `node` (m from it): the
// road geometry's trim on a real map, the junction half size otherwise.
function mouthAt(city, e, node) {
  const g = city.roadGeo;
  if (g && g.trim) return g.trim[2 * e.id + (node === e.b ? 1 : 0)] || 0;
  const n = city.nodes[node];
  return (e.horizontal ? n.hx : n.hz) || 0;
}
// Lanes in the direction of travel from node `from` (not the forward ones).
const lanesFrom = (e, from) => lanesPerDirection(e, from === e.a);
// May a car pull onto the other side of this street to overtake? Two-way
// with no median between (a one-way or a divided road has curb there).
const otherSideFree = (e) => !(e.median > 0) && (e.lanesF === undefined || (e.lanesF > 0 && e.lanesB > 0));
// May a car pull out to the left round a car standing in its lane? The
// other side of a two-way street as above, or on a one-way the roadway left
// of its lane (passRoom checks it is roadway). (0.19.1: a cruiser on Ocean
// Drive, one lane one way, stood 6 s behind a car its driver had left in the
// lane, the player driving off.)
const passSideFree = (e) => otherSideFree(e) || (!(e.median > 0) && e.lanesF !== undefined && (e.lanesF === 0 || e.lanesB === 0));
// Is a car-wide strip along the straight line from (x0, z0) to (x1, z1) on
// the roadway (city surfaceAt 1)? The middle line and two lines `hw` m to
// each side, every 2 m. (Five points on the middle line let a car cut a
// junction corner over the sidewalk: South Beach, C3.) True where the city
// has no surface map.
function roadLine(city, x0, z0, x1, z1, hw = 0) {
  const sf = city.surfaceAt;
  if (typeof sf !== 'function') return true;
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(2, Math.ceil(L / 2));
  const ox = L > 1e-6 ? (-(z1 - z0) / L) * hw : 0, oz = L > 1e-6 ? ((x1 - x0) / L) * hw : 0;
  for (let k = 0; k <= n; k++) {
    const f = k / n, x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f;
    if (sf(x, z) !== 1) return false;
    if (hw > 0 && (sf(x + ox, z + oz) !== 1 || sf(x - ox, z - oz) !== 1)) return false;
  }
  return true;
}

export function createCop(city, rng) {
  return {
    city, rng,
    police: true,
    state: 0,
    e: -1, f: -1, t: -1, n1: -1, n2: -1,
    lane: 0, pass: 0, passTime: 0, shy: 0,
    routeTimer: 0,
    los: false, roadLine: false, slot: 0, ax: 0, az: 0, curbL: false, curbR: false, lostTime: 99, tick: Math.floor(rng.next() * 4),
    side: 1,
    obsGap: Infinity, obsSpeed: 0,
    n3: -1, turnT: 0, backT: 0, heldT: 0, obsCar: null, stuckTime: 0, reverse: 0, revStraight: false, waitBehind: 0, creep: false, parkE: -1, room: 0,
    targetSpeed: 0,
    turning: false, kturn: false, directHold: 0, meet: false, meetT: 0, meetLeft: 0,
    // Fields traffic drivers read from other cars' `ai`.
    mode: 2, stuck: false, dead: false, obsVeh: null, waitTime: 0, t1: 0, f1: -1,
  };
}

// Edge out of `nodeId` (arriving on `edgeId`) whose far node is closest
// to the target. No U-turns unless it is a dead end; never the wrong way
// up a one-way (two cars meeting head on in its lanes block each other
// for good), unless there is no other way out. A street that only ends
// is taken only when the target is on it (the turn at its end took the
// sidewalk).
function pickToward(city, edgeId, nodeId, tx, tz) {
  const n = city.nodes[nodeId];
  if (n.edges.length <= 1) return edgeId;
  let best = Infinity, be = edgeId;
  for (let pass = 0; pass < 2 && best === Infinity; pass++) for (let i = 0; i < n.edges.length; i++) {
    const id = n.edges[i];
    if (id === edgeId || (pass === 0 && !canDrive(city.edges[id], nodeId))) continue;
    const far = city.nodes[otherEnd(city.edges[id], nodeId)];
    let d = Math.hypot(far.x - tx, far.z - tz);
    if (deadEndAhead(city, id, nodeId) && segDist(city, city.edges[id], tx, tz) > 30) d += 2000;
    // A hairpin (a loop ramp's turn back) is no corner for a car at speed.
    if (cornerSpeed(city, edgeId, otherEnd(city.edges[edgeId], nodeId), id, nodeId, 0) === UTURN_V) d += 1000;
    if (d < best) {
      best = d;
      be = id;
    }
  }
  return be;
}

// Shortest legal way (one-ways their way, no U-turn first) from node S to
// the target's road: the first edge of it, or -1. Dijkstra over the road
// graph with arrays kept per city (nothing allocated per call); it stops
// once no cheaper way to the target can turn up, or after ROUTE_MAX nodes.
// Greedy "the next node nearest the target" took cars the wrong way round
// one-way blocks and away from the player for good (docs/STATUS.md S3).
const ROUTES = new WeakMap();
let routeCost = Infinity; // length of the way routeFirst last found (m)
let routeTe = -1; // the target's road it took
let routeHead = -1, routeRem = 0; // the junction a moving target drives to, m to it
const TV = { x: 0, z: 0 }; // the target's velocity (chaseStep sets it)
const ROUTE_MAX = 1500;
function routeData(city) {
  let r = ROUTES.get(city);
  if (!r) {
    const n = city.nodes.length, m = 2 * city.edges.length + 8;
    r = {
      dist: new Float64Array(n).fill(Infinity), via: new Int32Array(n), first: new Int32Array(n),
      touched: new Int32Array(n), nt: 0, hn: new Int32Array(m), hk: new Float64Array(m), size: 0,
    };
    ROUTES.set(city, r);
  }
  return r;
}
function heapPush(r, node, key) {
  if (r.size >= r.hn.length) return;
  let i = r.size++;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (r.hk[p] <= key) break;
    r.hn[i] = r.hn[p];
    r.hk[i] = r.hk[p];
    i = p;
  }
  r.hn[i] = node;
  r.hk[i] = key;
}
function heapPop(r) {
  const top = r.hn[0];
  const n = --r.size;
  const node = r.hn[n], key = r.hk[n];
  let i = 0;
  for (;;) {
    let c = 2 * i + 1;
    if (c >= n) break;
    if (c + 1 < n && r.hk[c + 1] < r.hk[c]) c++;
    if (r.hk[c] >= key) break;
    r.hn[i] = r.hn[c];
    r.hk[i] = r.hk[c];
    i = c;
  }
  r.hn[i] = node;
  r.hk[i] = key;
  return top;
}
// The target's road (the nearest edge to it, routeTe), how far along it
// it is (routeAlong) and, moving (TV), the junction it drives to
// (routeHead, routeRem m off; -1 when slow). Returns routeTe.
let routeAlong = 0;
function targetRoad(city, tx, tz) {
  const ids = edgesAround(city, tx, tz, 40);
  let te = -1, bd = 40;
  const n0 = ids ? ids.length : 0;
  for (let j = 0; j < n0; j++) {
    const d = segDist(city, city.edges[ids[j]], tx, tz);
    if (d < bd) {
      bd = d;
      te = ids[j];
    }
  }
  routeTe = te;
  routeHead = -1;
  routeRem = 0;
  if (te < 0) return te;
  const T = city.edges[te], A = city.nodes[T.a], B = city.nodes[T.b];
  routeAlong = clamp(((tx - A.x) * (B.x - A.x) + (tz - A.z) * (B.z - A.z)) / T.length, 0, T.length);
  if (TV.x * TV.x + TV.z * TV.z > 9) {
    const fwd = TV.x * (B.x - A.x) + TV.z * (B.z - A.z) > 0;
    routeHead = fwd ? T.b : T.a;
    routeRem = fwd ? T.length - routeAlong : routeAlong;
  }
  return te;
}
// A one-way entered against its arrows to a target stopped on it within
// WRONG_NEAR m of that end (siren on): a unit on Ocean Drive went round
// the block for a player stopped 50 m down it, facing it, and the star
// ran out (South Beach L1 seed 15).
const WRONG_NEAR = 70;
function wrongIn(T, n, along) {
  return T.oneway && n === T.b && TV.x * TV.x + TV.z * TV.z < 4 && T.length - along < WRONG_NEAR;
}
// Is edge id, entered from node `from` against its arrows, the way to a
// stopped target on it close by?
function wrongNear(city, id, from, tx, tz) {
  return targetRoad(city, tx, tz) === id && wrongIn(city.edges[id], from, routeAlong);
}
function routeFirst(city, S, X, tx, tz) {
  const te = targetRoad(city, tx, tz);
  if (te < 0) return -1;
  const T = city.edges[te];
  const along = routeAlong;
  // A moving target: the junction it is driving to is a way to it too,
  // from any side (its road may be a one-way the car can only enter far
  // behind it: cars went round the block to arrive at its tail, C3).
  const head = routeHead, rem = routeRem;
  const r = routeData(city);
  r.size = 0;
  r.nt = 0;
  r.dist[S] = 0;
  let best = Infinity, bestFirst = -1, popped = 0;
  // At an end of the target's road with the target driving away from it:
  // straight on after it (the search only counts ways that start with
  // another road, and found a way round the block to its far end).
  if ((S === T.a || S === T.b) && te !== X && (canDrive(T, S) || wrongIn(T, S, along)) && head !== S) {
    best = S === T.a ? along : T.length - along;
    bestFirst = te;
  }
  r.first[S] = -1;
  r.touched[r.nt++] = S;
  heapPush(r, S, 0);
  const lonely = city.nodes[S].edges.length <= 1;
  while (r.size > 0 && popped < ROUTE_MAX) {
    const k = r.hk[0], u = heapPop(r);
    if (k > r.dist[u]) continue;
    if (k >= best) break;
    popped++;
    // At an end of the target's road: the rest of the way along it.
    if (u === T.a && canDrive(T, T.a) && k + along < best && r.first[u] >= 0) {
      best = k + along;
      bestFirst = r.first[u];
    }
    if (u === T.b && (canDrive(T, T.b) || wrongIn(T, T.b, along)) && k + T.length - along < best && r.first[u] >= 0) {
      best = k + T.length - along;
      bestFirst = r.first[u];
    }
    if (u === head && k + rem * 0.5 < best && r.first[u] >= 0) {
      best = k + rem * 0.5;
      bestFirst = r.first[u];
    }
    const es = city.nodes[u].edges;
    for (let i = 0; i < es.length; i++) {
      const id = es[i], e = city.edges[id];
      if (e.ped || !canDrive(e, u)) continue;
      if (u === S && id === X && !lonely) continue;
      // A lane as narrow as a car (Española Way, 3.9 m) only when it is the
      // way: turning in at pursuit speed put the corner on the curb.
      const w = otherEnd(e, u), nd = k + (e.width > 0 && e.width < NARROW ? e.length * 4 + 60 : e.length);
      if (nd < r.dist[w]) {
        if (r.dist[w] === Infinity) r.touched[r.nt++] = w;
        r.dist[w] = nd;
        r.first[w] = u === S ? id : r.first[u];
        heapPush(r, w, nd);
      }
    }
  }
  // Starting on the target's road itself, heading its way.
  if (bestFirst < 0 && (S === T.a || S === T.b) && te !== X && canDrive(T, S)) bestFirst = te;
  for (let i = 0; i < r.nt; i++) r.dist[r.touched[i]] = Infinity;
  routeCost = best;
  return bestFirst;
}
// The next edge out of `nodeId` (arriving on `edgeId`) toward the target:
// the shortest way where there is one, else the greedy pick.
function nextToward(city, edgeId, nodeId, tx, tz) {
  let id = routeFirst(city, nodeId, edgeId, tx, tz);
  // The target on the road the car is on, between it and the junction: on
  // to where the target is going (not round the block back to its tail).
  if (routeTe === edgeId) {
    const qx = tx + TV.x * 4, qz = tz + TV.z * 4;
    id = TV.x * TV.x + TV.z * TV.z > 4 ? routeFirst(city, nodeId, edgeId, qx, qz) : -1;
    if (id < 0 || routeTe === edgeId) return pickToward(city, edgeId, nodeId, qx, qz);
  }
  // No way found (or no edge index): the greedy pick, toward where the
  // target will be in a few seconds.
  const px = tx + TV.x * 4, pz = tz + TV.z * 4;
  if (id >= 0 && deadEndAhead(city, id, nodeId) && segDist(city, city.edges[id], tx, tz) > 30) return pickToward(city, edgeId, nodeId, px, pz);
  return id >= 0 ? id : pickToward(city, edgeId, nodeId, px, pz);
}

function segDist(city, e, x, z) {
  const a = city.nodes[e.a], b = city.nodes[e.b];
  const ux = (b.x - a.x) / e.length, uz = (b.z - a.z) / e.length;
  const t = clamp((x - a.x) * ux + (z - a.z) * uz, 0, e.length);
  return Math.hypot(a.x + ux * t - x, a.z + uz * t - z);
}

const byId = (a, b) => a - b;

function attach(cop, v, tx, tz) {
  const city = cop.city;
  let best = Infinity, be = -1;
  // A real map: only the edges near the car (its edge grid).
  const ids = edgesAround(city, v.x, v.z, 60);
  const n = ids ? ids.length : city.edges.length;
  // Moving: a road across its way counts 6 m farther (in a junction box the
  // cross street was nearest and a car going straight on at 12 m/s was put
  // on it, turned and ran onto the sidewalk, C3 round 5).
  const ch = Math.cos(v.heading), sh = Math.sin(v.heading), moving = Math.abs(v.speed) > 3;
  for (let j = 0; j < n; j++) {
    const i = ids ? ids[j] : j;
    const ed = city.edges[i];
    let d = segDist(city, ed, v.x, v.z);
    if (moving) {
      const ea = city.nodes[ed.a], eb = city.nodes[ed.b];
      d += 6 * (1 - Math.abs((ch * (eb.x - ea.x) + sh * (eb.z - ea.z)) / ed.length));
    }
    if (d < best) {
      best = d;
      be = i;
    }
  }
  const e = city.edges[be];
  const a = city.nodes[e.a], b = city.nodes[e.b];
  const ux = (b.x - a.x) / e.length, uz = (b.z - a.z) / e.length;
  const dot = Math.cos(v.heading) * ux + Math.sin(v.heading) * uz;
  let from;
  // The way it faces, backing up too (a car backing off a queue was put on
  // the road the other way and U-turned over the sidewalk, C3 round 3).
  if (Math.abs(v.speed) > 4 && Math.abs(dot) > 0.3) from = dot >= 0 ? e.a : e.b;
  else if (Math.abs(v.speed) > 4) from = (dot >= 0) === (v.speed >= 0) ? e.a : e.b;
  // Slow but facing along the road: on the way it faces (a U-turn on the
  // spot takes a narrow street's sidewalk); it turns at a junction.
  else if (Math.abs(dot) > 0.5) from = dot >= 0 ? e.a : e.b;
  else {
    const ca = Math.hypot(b.x - tx, b.z - tz) + (dot < 0 ? 40 : 0);
    const cb = Math.hypot(a.x - tx, a.z - tz) + (dot > 0 ? 40 : 0);
    from = ca <= cb ? e.a : e.b;
  }
  if (!canDrive(e, from) && !wrongNear(city, be, from, tx, tz)) from = otherEnd(e, from); // a one-way its way
  cop.e = be;
  cop.f = from;
  cop.t = otherEnd(e, from);
  cop.n1 = nextToward(city, be, cop.t, tx, tz);
  cop.n2 = nextToward(city, cop.n1, otherEnd(city.edges[cop.n1], cop.t), tx, tz);
  cop.lane = 0;
  cop.state = ROAD;
}

function cornerSpeed(city, ea, fa, eb, fb, vNext) {
  if (ea === eb) return KTURN_V; // turning round: a three-point turn
  const A = city.edges[ea], B = city.edges[eb];
  const a0 = city.nodes[fa], a1 = city.nodes[otherEnd(A, fa)];
  const b0 = city.nodes[fb], b1 = city.nodes[otherEnd(B, fb)];
  const dot = ((a1.x - a0.x) * (b1.x - b0.x) + (a1.z - a0.z) * (b1.z - b0.z)) / (A.length * B.length);
  // A bend (a curved street drawn as short straight pieces, Drexel Avenue's
  // 9 and 12 m pieces at 35 degrees each): about the speed its curve allows.
  // Taken as straight on, cars came round it at 23 m/s, C3 round 5.
  if (dot > 0.7) {
    const th = Math.acos(Math.min(1, dot));
    if (vNext < 0 || th < 0.12) return vNext;
    return Math.min(vNext, Math.max(TURN_V, Math.sqrt(A_BEND * Math.min(A.length, B.length) / th)));
  }
  if (dot < -0.7) return UTURN_V;
  return B.width > 0 && B.width < NARROW ? UTURN_V : TURN_V;
}

const vmaxOf = (e) => (e.avenue || e.causeway ? V_AVENUE : V_STREET);

// Road following: sets AIM to a look-ahead point on the route and
// AIM.vt to the speed planned for the next corners.
const AIM = { x: 0, z: 0, vt: 0 };
function roadAim(cop, v, dt, tx, tz) {
  const city = cop.city;
  let E = city.edges[cop.e];
  let F = city.nodes[cop.f], T = city.nodes[cop.t];
  let ux = (T.x - F.x) / E.length, uz = (T.z - F.z) / E.length;
  let d = (v.x - F.x) * ux + (v.z - F.z) * uz;
  const lat = (v.x - F.x) * -uz + (v.z - F.z) * ux;
  if (Math.abs(lat) > 14 || d < -15 || d > E.length + 25) {
    attach(cop, v, tx, tz);
    return roadAim2(cop, v);
  }
  // Onto the next edge once nearer to it than to this one.
  // (Told to turn round where it stands: at once, wherever it is.)
  if (cop.turnT > 0 && cop.n1 === cop.e && v.speed < KTURN_V + 1 && d < E.length - 30) {
    cop.turnT = 0;
    cop.f = cop.t;
    cop.t = otherEnd(E, cop.f);
    cop.n1 = nextToward(city, cop.e, cop.t, tx, tz);
    cop.n2 = nextToward(city, cop.n1, otherEnd(city.edges[cop.n1], cop.t), tx, tz);
    cop.n3 = -1;
    cop.routeTimer = 0.5;
    F = city.nodes[cop.f];
    T = city.nodes[cop.t];
    ux = (T.x - F.x) / E.length;
    uz = (T.z - F.z) / E.length;
    d = (v.x - F.x) * ux + (v.z - F.z) * uz;
  }
  if (d > E.length - 30) {
    const N = city.edges[cop.n1];
    const advanceNow = cop.n1 === cop.e ? (d > E.length - 8 || (d > E.length - 30 && cop.obsGap < 3)) && v.speed < KTURN_V + 1 : segDist(city, N, v.x, v.z) < segDist(city, E, v.x, v.z);
    if (advanceNow) cop.turnT = 0;
    if (advanceNow) {
      const far = otherEnd(N, cop.t);
      cop.e = cop.n1;
      cop.f = cop.t;
      cop.t = far;
      cop.n1 = cop.n2;
      cop.n2 = nextToward(city, cop.n1, otherEnd(city.edges[cop.n1], cop.t), tx, tz);
      cop.n3 = -1;
      if (cop.passTime <= 0) cop.lane = 0;
      E = city.edges[cop.e];
      F = city.nodes[cop.f];
      T = city.nodes[cop.t];
      ux = (T.x - F.x) / E.length;
      uz = (T.z - F.z) / E.length;
      d = (v.x - F.x) * ux + (v.z - F.z) * uz;
    }
  }
  // Re-plan the turns ahead while there is still room to brake.
  const sp = Math.max(0, v.speed);
  const distT = E.length - d;
  cop.routeTimer -= dt;
  if (cop.routeTimer <= 0) {
    cop.routeTimer = 0.5;
    if (distT > (sp * sp) / (2 * DECEL) + 10 && !(cop.turnT > 0)) cop.n1 = nextToward(city, cop.e, cop.t, tx, tz);
    const N1 = city.edges[cop.n1], far1 = otherEnd(N1, cop.t);
    cop.n2 = nextToward(city, cop.n1, far1, tx, tz);
    // A third turn where the next two streets are short links (a divided
    // road's crossing): a car came through 25, 9 and 12 m links at 25 m/s
    // into the turn after them and ran onto the median, C3 round 5.
    const N2 = city.edges[cop.n2];
    cop.n3 = N2 && cop.n2 !== cop.n1 && N1.length + N2.length < 70 ? nextToward(city, cop.n2, otherEnd(N2, far1), tx, tz) : -1;
  }
  return roadAim2(cop, v);
}

// The way round a corner from edge E (from f to t) onto N: from the end of
// this lane (a) to the start of the next (b), a quadratic curve with its
// corner where the two lane lines cross (c). Where a junction has no box
// (the road geometry trims nothing, as at the links between the two halves
// of a divided street) a and b sit on the corner and the curve is a point:
// the car turned past it and ran 3 to 5 m wide onto the curb (C3 round 4,
// most of the misses in the first 10 m after a turn). Each end is set back
// from the corner far enough for a curve of TURN_R m.
const CRN = { ax: 0, az: 0, bx: 0, bz: 0, cx: 0, cz: 0, endE: 0, startN: 0, v: 0, hb: 0 };
const TURN_R = 6;
// The set back is cut where the curve, a car's half width in toward the
// inside of the turn, leaves the roadway: on Espanola Way's 3.9 m a 6 m
// curve took the car over the inside corner's sidewalk (C3 round 5).
const CURVE_IN = 1.8; // m: a car's half width and its tail swinging in
function cornerPath(city, E, f, t, N, lane, lane1, ux, uz) {
  const sf = city.surfaceAt;
  cornerTry(city, E, f, t, N, lane, lane1, ux, uz, 1);
  // Only out of a narrow street (on a two-way street a wide swing put the
  // car across the other lane, into the units standing there).
  if (!(E.width > 0 && E.width < 7) || typeof sf !== 'function' || insideClear(sf, ux, uz)) return;
  // Swing wide: the corner point moved out along the turn's bisector, so the
  // curve keeps off the inside corner (its tail followed inside it).
  const cx0 = CRN.cx, cz0 = CRN.cz;
  const gx = Math.cos(CRN.hb), gz = Math.sin(CRN.hb);
  let ox = ux - gx, oz = uz - gz;
  const ol = Math.hypot(ox, oz) || 1;
  ox /= ol;
  oz /= ol;
  for (let k = 1; k <= 3; k++) {
    CRN.cx = cx0 + ox * k;
    CRN.cz = cz0 + oz * k;
    if (insideClear(sf, ux, uz)) return;
  }
  CRN.cx = cx0;
  CRN.cz = cz0;
}
function insideClear(sf, ux, uz) {
  const { ax, az, bx, bz, cx, cz } = CRN;
  const gx = Math.cos(CRN.hb), gz = Math.sin(CRN.hb);
  const right = ux * gz - uz * gx > 0;
  for (let k = 1; k < 4; k++) {
    const q = k / 4, q1 = 1 - q;
    const px = q1 * q1 * ax + 2 * q1 * q * cx + q * q * bx, pz = q1 * q1 * az + 2 * q1 * q * cz + q * q * bz;
    let tx = 2 * q1 * (cx - ax) + 2 * q * (bx - cx), tz = 2 * q1 * (cz - az) + 2 * q * (bz - cz);
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    const nx = right ? -tz : tz, nz = right ? tx : -tx;
    if (sf(px + nx * CURVE_IN, pz + nz * CURVE_IN) !== 1) return false;
  }
  return true;
}
function cornerTry(city, E, f, t, N, lane, lane1, ux, uz, scale) {
  let endE = E.length - mouthAt(city, E, t);
  let startN = Math.min(mouthAt(city, N, t), N.length * 0.5);
  let ax = 0, az = 0, bx = 0, bz = 0, cx = 0, cz = 0;
  for (let k = 0; k < 2; k++) {
    drawnLanePoint(city, E, f, Math.max(0, endE), lane, LP);
    ax = LP.x;
    az = LP.z;
    drawnLanePoint(city, N, t, startN, lane1, LP);
    bx = LP.x;
    bz = LP.z;
    const gx = Math.cos(LP.heading), gz = Math.sin(LP.heading);
    // Corner: a + s u = b - r g.
    const den = ux * gz - uz * gx;
    cx = (ax + bx) / 2;
    cz = (az + bz) / 2;
    if (Math.abs(den) <= 0.2) break;
    const sA = ((bx - ax) * gz - (bz - az) * gx) / den;
    if (!(sA > -10 && sA < 40)) break;
    cx = ax + ux * sA;
    cz = az + uz * sA;
    if (k) break;
    const sB = (bx - cx) * gx + (bz - cz) * gz;
    const cos = clamp(ux * gx + uz * gz, -0.95, 1);
    const want = Math.min(8, TURN_R * scale * Math.sqrt((1 - cos) / (1 + cos)));
    const shortA = want - sA, shortB = want - sB;
    if (shortA < 0.3 && shortB < 0.3) break;
    if (shortA >= 0.3) endE = Math.max(0, endE - shortA);
    if (shortB >= 0.3) startN = Math.min(N.length * 0.6, startN + shortB);
  }
  CRN.ax = ax; CRN.az = az; CRN.bx = bx; CRN.bz = bz; CRN.cx = cx; CRN.cz = cz;
  CRN.endE = endE;
  CRN.startN = startN;
  CRN.hb = LP.heading;
  // The speed the curve allows (A_TURN across): its radius is about the
  // shorter of its two arms over tan(half the turn). At TURN_V a 6 m curve
  // asks 10 m/s2, more than the tires give: the car ran wide (C3 round 4).
  const gx = Math.cos(LP.heading), gz = Math.sin(LP.heading);
  const cos = clamp(ux * gx + uz * gz, -0.95, 0.99);
  const arm = Math.min(Math.hypot(cx - ax, cz - az), Math.hypot(bx - cx, bz - cz));
  CRN.v = clamp(Math.sqrt(A_TURN * arm / Math.sqrt((1 - cos) / (1 + cos))), 4, TURN_V);
}
const A_TURN = 5; // m/s2 across round a corner
const A_BEND = 6; // m/s2 across round a bend

function roadAim2(cop, v) {
  const city = cop.city;
  const E = city.edges[cop.e];
  const F = city.nodes[cop.f], T = city.nodes[cop.t];
  const ux = (T.x - F.x) / E.length, uz = (T.z - F.z) / E.length;
  const d = (v.x - F.x) * ux + (v.z - F.z) * uz;
  const sp = Math.max(0, v.speed);
  const N = city.edges[cop.n1];
  const far1 = otherEnd(N, cop.t);
  const L = clamp(6 + 0.45 * sp, 7, 20);
  const lane = Math.min(cop.lane, lanesFrom(E, cop.f) - 1);
  // A turn: the look-ahead runs along this lane to its end at the junction
  // mouth, then along a curve (quadratic, its corner where the two lane
  // lines cross, as traffic's junction path) to the next lane's start, so
  // the car never cuts the corner over the sidewalk.
  const turn = cop.n1 !== cop.e && cornerSpeed(city, cop.e, cop.f, cop.n1, cop.t, -1) !== -1;
  const lane1 = Math.min(cop.lane, lanesFrom(N, cop.t) - 1);
  if (turn) cornerPath(city, E, cop.f, cop.t, N, lane, lane1, ux, uz);
  const endE = turn ? CRN.endE : E.length;
  // Round a corner on a short look-ahead (pure pursuit cuts inside a curve
  // by about its look-ahead).
  // (Round a bend too: on the full look-ahead the car cut the inside of
  // Drexel Avenue's bend onto the curb, C3 round 5.)
  let bend = false;
  if (!turn && cop.n1 !== cop.e && d + L > E.length) {
    const nx = city.nodes[far1].x - city.nodes[cop.t].x, nz = city.nodes[far1].z - city.nodes[cop.t].z;
    bend = (ux * nx + uz * nz) / N.length < 0.95;
  }
  const ahead = turn && d + L > endE ? Math.max(endE, d + clamp(3 + 0.3 * sp, 4, 7)) : bend ? d + clamp(3 + 0.3 * sp, 4, 7) : d + L;
  if (ahead <= endE) {
    drawnLanePoint(city, E, cop.f, ahead, lane, LP);
    AIM.x = LP.x - uz * cop.pass;
    AIM.z = LP.z + ux * cop.pass;
  } else if (!turn) {
    drawnLanePoint(city, N, cop.t, Math.min(ahead - E.length, N.length), lane1, LP);
    const gx = Math.cos(LP.heading), gz = Math.sin(LP.heading);
    AIM.x = LP.x - gz * cop.pass;
    AIM.z = LP.z + gx * cop.pass;
  } else {
    const { ax, az, bx, bz, cx, cz } = CRN;
    const len = (Math.hypot(cx - ax, cz - az) + Math.hypot(bx - cx, bz - cz) + Math.hypot(bx - ax, bz - az)) / 2;
    const s = ahead - endE;
    if (s < len) {
      const q = s / len, q1 = 1 - q;
      AIM.x = q1 * q1 * ax + 2 * q1 * q * cx + q * q * bx;
      AIM.z = q1 * q1 * az + 2 * q1 * q * cz + q * q * bz;
    } else {
      drawnLanePoint(city, N, cop.t, Math.min(CRN.startN + s - len, N.length), lane1, LP);
      AIM.x = LP.x;
      AIM.z = LP.z;
    }
  }
  const distT = E.length - d;
  // Pace raises the top speed only: on the corner speeds too it brought
  // heat 4 cars into turns 16 percent fast and wide (C3 round 4).
  let vt = vmaxOf(E) * (cop.pace || 1);
  let c1 = cornerSpeed(city, cop.e, cop.f, cop.n1, cop.t, vmaxOf(N));
  if (turn) c1 = Math.min(c1, CRN.v);
  // Down to the corner speed by the junction mouth, where the turn starts,
  // with 0.3 s of room for the brakes to come on (the car runs 2 to 3 m/s
  // behind the planned slowdown: cars came into the turn onto 5th Street
  // from Collins Avenue at 12 m/s, planned 8, C3 round 4).
  const lag = 0.3 * sp;
  vt = Math.min(vt, Math.sqrt(c1 * c1 + 2 * DECEL * Math.max(0, distT - (turn ? E.length - endE : mouthAt(city, E, cop.t)) - 2 - lag)));
  // Turning round: at a walk by where the turn starts, 8 m short of the end.
  if (cop.n1 === cop.e) vt = Math.min(vt, Math.sqrt(KTURN_V * KTURN_V + 2 * DECEL * 0.6 * Math.max(0, distT - 10)));
  // Told to turn round where it is (room for it before the end): brake now.
  if (cop.n1 === cop.e && cop.turnT > 0 && distT > 30) vt = Math.min(vt, KTURN_V);
  const N2 = city.edges[cop.n2];
  const c2 = cornerSpeed(city, cop.n1, cop.t, cop.n2, far1, vmaxOf(N2));
  // (By that turn's own mouth: after a short link, Washington Avenue at 12th
  // Street's 10 m, the turn starts about where the link does, and cars came
  // in at 14 m/s and ran wide onto the median, C3 round 4.)
  vt = Math.min(vt, Math.sqrt(c2 * c2 + 2 * DECEL * Math.max(0, distT + N.length - mouthAt(city, N, far1) - 2 - lag)));
  const N3 = cop.n3 >= 0 && N2 ? city.edges[cop.n3] : null;
  if (N3) {
    const far2 = otherEnd(N2, far1);
    if (N3.a === far2 || N3.b === far2) {
      const c3 = cornerSpeed(city, cop.n2, far1, cop.n3, far2, vmaxOf(N3));
      vt = Math.min(vt, Math.sqrt(c3 * c3 + 2 * DECEL * Math.max(0, distT + N.length + N2.length - mouthAt(city, N2, far2) - 2 - lag)));
    }
  }
  AIM.vt = vt;
  return AIM;
}

// Nearest vehicle ahead in the car's path (not the target).
// Two corridors: straight ahead, and toward the last aim point when the car
// is turning (round a corner the car stopped in the new lane is off the
// straight one until too late to stop: cruisers ran into queues, C3).
const PARK_CLEAR = 0.5, PARK_OWN = 2.2; // m: a parked car this clear of the lane is not in the way; while the car is this near its lane
const SHY_MAX = 0.45, SHY_ROOM = 0.25; // m: a parked car this little into the way is steered round; with this much to spare
function scanAhead(cop, v, target, vehicles) {
  const ch = Math.cos(v.heading), sh = Math.sin(v.heading);
  const sp = Math.max(0, v.speed);
  const range = Math.min(80, 12 + sp * 2);
  let ax = cop.ax - v.x, az = cop.az - v.z;
  const al = Math.hypot(ax, az);
  let turn = false;
  if (al > 4 && cop.state === ROAD) {
    ax /= al;
    az /= al;
    turn = ax * ch + az * sh < 0.995;
  }
  let gap = Infinity, gs = 0, ob = null, shy = 0;
  // Its own street, for the parked cars along it (below).
  const SE = cop.state === ROAD && cop.e >= 0 && !cop.turning ? cop.city.edges[cop.e] : null;
  const SF = SE ? cop.city.nodes[cop.f] : null, ST = SE ? cop.city.nodes[cop.t] : null;
  for (let i = 0; i < vehicles.length; i++) {
    const o = vehicles[i];
    if (o === v || o === target || o.removed || (o.y || 0) > 2.5 || o.kind === 'plane' || o.kind === 'heli') continue;
    const rx = o.x - v.x, rz = o.z - v.z;
    if (rx * rx + rz * rz > (range + 8) * (range + 8)) continue;
    const ow = o.spec ? o.spec.width : 2, ol = o.spec ? o.spec.length : 4;
    // A car parked along this street clear of the car's own lane is no car
    // in its way, wherever the nose points: a cruiser still swinging out of
    // the turn into Ocean Drive (33 degrees off the street, 1.4 m off its
    // lane) braked to a stop for a car in the parking row 4 m to the side
    // and stood there askew until it was replaced (2026-12-30, three units
    // in one chase). Only while the car is near its lane itself.
    if (SE && (o.parked || o.asleep)) {
      const ux = (ST.x - SF.x) / SE.length, uz = (ST.z - SF.z) / SE.length;
      const oa = (o.x - SF.x) * ux + (o.z - SF.z) * uz;
      if (oa > 0 && oa < SE.length) {
        drawnLanePoint(cop.city, SE, cop.f, oa, Math.min(cop.lane, lanesFrom(SE, cop.f) - 1), LP);
        const gx = Math.cos(LP.heading), gz = Math.sin(LP.heading);
        const olat = -(o.x - LP.x) * gz + (o.z - LP.z) * gx, vlat = -(v.x - LP.x) * gz + (v.z - LP.z) * gx;
        if (Math.abs(olat) > ow / 2 + v.spec.width / 2 + PARK_CLEAR && Math.abs(vlat) < PARK_OWN && vlat * olat < Math.abs(olat) * (Math.abs(olat) - ow / 2 - v.spec.width / 2 - PARK_CLEAR)) continue;
      }
    }
    for (let k = 0; k < (turn ? 2 : 1); k++) {
      const dx = k ? ax : ch, dz = k ? az : sh;
      const lx = rx * dx + rz * dz;
      if (lx <= 0 || lx > range + 6) continue;
      // Its extent across and along this way, turned as it stands (a car
      // stopped at an angle, an officer's car pulled in askew, reaches past
      // its plain half width: cruisers ran into its corner, C3 round 4).
      const oc = Math.abs(Math.cos(o.heading || 0) * dx + Math.sin(o.heading || 0) * dz), os = Math.sqrt(Math.max(0, 1 - oc * oc));
      // Room to pass: a parked car at the curb is no car in the lane (0.5 m
      // spare stopped cruisers behind the parking lane on South Beach's
      // 9.6 m streets for good).
      const side = os * ol / 2 + oc * ow / 2 + v.spec.width / 2 + (o.parked || o.asleep ? 0.1 : 0.3);
      const ly = -rx * dz + rz * dx;
      if (Math.abs(ly) > side) continue;
      // A parked car that only clips the edge of the way (SHY_MAX m or less):
      // steer that much clear of it and drive on. (2026-12-30: a cruiser
      // turning into 10th Street stood 4 s behind a parked car 0 to 7 cm
      // into its way, and the one unit of a first star was lost for good.)
      if ((o.parked || o.asleep) && side - Math.abs(ly) < SHY_MAX) {
        const want = (ly > 0 ? -1 : 1) * (side - Math.abs(ly) + SHY_ROOM);
        if (Math.abs(want) > Math.abs(shy)) shy = want;
        continue;
      }
      const g = lx - v.spec.length / 2 - (oc * ol / 2 + os * ow / 2);
      if (g < gap) {
        gap = g;
        gs = (o.vx || 0) * dx + (o.vz || 0) * dz;
        ob = o;
      }
    }
  }
  cop.obsGap = gap;
  cop.obsSpeed = gs;
  cop.obsCar = ob;
  cop.shy = shy;
}

// The speed that stops the car short of the junction it is coming to while
// another unit bound for the same next street gets there first (or has just
// gone in and is still in the junction). Infinity when none.
function mergeLimit(cop, v, vehicles) {
  const city = cop.city, T = city.nodes[cop.t];
  if (!T) return Infinity;
  const myD = Math.hypot(v.x - T.x, v.z - T.z);
  if (myD > 45) return Infinity;
  const sp = Math.max(1, v.speed);
  const myT = myD / sp;
  let first = false;
  for (let i = 0; i < vehicles.length && !first; i++) {
    const o = vehicles[i], oc = o.cop;
    if (o === v || !oc || o.removed || o.role !== 'chase' || oc.state !== ROAD) continue;
    const oD = Math.hypot(o.x - T.x, o.z - T.z);
    if (oD > 45) continue;
    if (oc.e === cop.n1) {
      // Just gone in ahead: still in the junction.
      if (oD < (o.spec ? o.spec.length : 5) + 3 && oc.f === cop.t) first = true;
    } else if (oc.n1 === cop.n1 && oc.t === cop.t && oc.e !== cop.e && o.speed > 1.5) {
      const oT = oD / Math.max(1, o.speed);
      if (oT < myT - 0.3 || (Math.abs(oT - myT) <= 0.3 && (oD < myD - 0.5 || (Math.abs(oD - myD) <= 0.5 && oc.slot < cop.slot)))) first = true;
    }
  }
  if (!first) return Infinity;
  const stop = Math.max(0, myD - mouthAt(city, city.edges[cop.e], cop.t) - v.spec.length / 2 - 1.5);
  return Math.sqrt(2 * 6 * stop);
}

// Is the other side of the street roadway for a car one lane to the left,
// 8 and 18 m ahead (a narrow street's far lane is its curb: cruisers that
// pulled out round a car went over the sidewalk, C3)? Both body edges.
function passRoom(cop, v, E) {
  const city = cop.city, sf = city.surfaceAt;
  if (typeof sf !== 'function') return true;
  const F = city.nodes[cop.f], T = city.nodes[cop.t];
  const ux = (T.x - F.x) / E.length, uz = (T.z - F.z) / E.length;
  const d = (v.x - F.x) * ux + (v.z - F.z) * uz;
  const off = E.laneW || 3.3, hw = v.spec.width / 2 + 0.2;
  for (let k = 0; k < 2; k++) {
    const at = d + (k ? 18 : 8);
    if (at > E.length - mouthAt(city, E, cop.t)) break;
    drawnLanePoint(city, E, cop.f, at, Math.min(cop.lane, lanesFrom(E, cop.f) - 1), LP);
    const gx = Math.cos(LP.heading), gz = Math.sin(LP.heading);
    // Left of travel: (gz, -gx).
    for (const o of PASS_OFF) {
      const q = off + o * hw;
      if (sf(LP.x + gz * q, LP.z - gx * q) !== 1) return false;
    }
  }
  return true;
}
const PASS_OFF = [-1, 1];

// Room ahead (m) along the car's road in the corridor `off` m right of its
// lane line (negative: the other side of the street), to the nearest car
// in it. The cruiser picks the side with more room: one that had pulled
// out stopped behind a car pulled over for it on the far side, tried the
// same side again and stood there until it was replaced (C3 round 3).
function laneGap(cop, v, vehicles, target, off) {
  const city = cop.city, E = city.edges[cop.e];
  const F = city.nodes[cop.f], T = city.nodes[cop.t];
  const ux = (T.x - F.x) / E.length, uz = (T.z - F.z) / E.length;
  const d = clamp((v.x - F.x) * ux + (v.z - F.z) * uz, 0, E.length);
  drawnLanePoint(city, E, cop.f, d, Math.min(cop.lane, lanesFrom(E, cop.f) - 1), LP);
  const bx = LP.x, bz = LP.z, gx = Math.cos(LP.heading), gz = Math.sin(LP.heading);
  let gap = Infinity;
  for (let i = 0; i < vehicles.length; i++) {
    const o = vehicles[i];
    if (o === v || o === target || o.removed || (o.y || 0) > 2.5 || o.kind === 'plane' || o.kind === 'heli') continue;
    const rx = o.x - bx, rz = o.z - bz;
    const lx = rx * gx + rz * gz;
    if (lx <= 0 || lx > 45) continue;
    const ly = -rx * gz + rz * gx;
    const ow = o.spec ? o.spec.width : 2, ol = o.spec ? o.spec.length : 4;
    if (Math.abs(ly - off) > ow / 2 + v.spec.width / 2 + 0.3) continue;
    // One coming the other way closes the room it leaves.
    const closing = -((o.vx || 0) * gx + (o.vz || 0) * gz);
    const g = lx - v.spec.length / 2 - ol / 2 - Math.max(0, closing) * 2;
    if (g < gap) gap = g;
  }
  return gap;
}

// How far (m) the car is to the right of its lane line (left: negative).
function laneOffset(cop, v) {
  const city = cop.city, E = city.edges[cop.e];
  const F = city.nodes[cop.f], T = city.nodes[cop.t];
  const ux = (T.x - F.x) / E.length, uz = (T.z - F.z) / E.length;
  const d = clamp((v.x - F.x) * ux + (v.z - F.z) * uz, 0, E.length);
  drawnLanePoint(city, E, cop.f, d, Math.min(cop.lane, lanesFrom(E, cop.f) - 1), LP);
  return -(v.x - LP.x) * Math.sin(LP.heading) + (v.z - LP.z) * Math.cos(LP.heading);
}

function slotFree(city, col, tx, tz, dx, dz, off) {
  if (col.raycast(tx, tz, dx, dz, off + 1.5) < off + 1.2) return false;
  const sf = city.surfaceAt;
  return typeof sf !== 'function' || sf(tx + dx * off, tz + dz * off) === 1;
}

function wideClear(col, x0, z0, x1, z1, w) {
  const d = Math.hypot(x1 - x0, z1 - z0);
  if (d < 1e-6) return true;
  const ox = (-(z1 - z0) / d) * w, oz = ((x1 - x0) / d) * w;
  return col.lineClear(x0, z0, x1, z1) && col.lineClear(x0 + ox, z0 + oz, x1 + ox, z1 + oz) &&
    col.lineClear(x0 - ox, z0 - oz, x1 - ox, z1 - oz);
}

// Fill v.controls for one step of chasing `target` (any craft or the
// player on foot: { x, z, vx, vz, heading, spec?, y? }).
// ctx: { collision, vehicles, time }.
export function chaseStep(cop, v, dt, target, ctx = {}) {
  let c = v.controls;
  if (!c) c = v.controls = { steer: 0, throttle: 0, brake: 0, handbrake: false };
  if (v.wrecked || !target) {
    c.steer = 0;
    c.throttle = 0;
    c.brake = 0;
    c.handbrake = true;
    return c;
  }
  const col = ctx.collision;
  const sp = v.speed;
  const tx = target.x, tz = target.z;
  const dist = Math.hypot(tx - v.x, tz - v.z);
  const ch = Math.cos(v.heading), sh = Math.sin(v.heading);
  if (cop.backT > 0 && backDown(cop, v, dt, tx, tz, dist, ch, sh, ctx)) return c;

  if (cop.tick % 4 === 0) {
    // A car-wide clear line, not just a sight line, so it never cuts
    // across a building corner.
    cop.los = dist < sightNow && (target.y || 0) < 4 && (!col || wideClear(col, v.x, v.z, tx, tz, 1.2));
    // Straight at the target only over the roadway (or for a ram up close).
    // (The last aim point too: the slot beside or ahead of the target.)
    const hw = v.spec.width / 2 - 0.2;
    cop.roadLine = dist < DIRECT_OUT && roadLine(cop.city, v.x, v.z, tx, tz, hw) && (
      cop.state !== DIRECT || roadLine(cop.city, v.x, v.z, cop.ax, cop.az, hw));
  }
  if (cop.tick % 3 === 0 && ctx.vehicles) scanAhead(cop, v, target, ctx.vehicles);
  else if (cop.obsGap < Infinity) cop.obsGap -= (sp - cop.obsSpeed) * dt;
  cop.tick++;
  if (cop.turnT > 0) cop.turnT -= dt;
  if (cop.los) cop.lostTime = 0;
  else cop.lostTime += dt;

  // Straight at the target only over the roadway (a ram too), and for a
  // moving target only going its way with it ahead or beside: one turning
  // across the car's path or left behind is followed down the lanes (cars
  // swung in at 14 m/s, overshot and climbed the curb, C3).
  const tvx0 = target.vx || 0, tvz0 = target.vz || 0, tsp0 = Math.hypot(tvx0, tvz0);
  let along = true;
  if (tsp0 > 3) {
    const rel = (tx - v.x) * ch + (tz - v.z) * sh;
    along = (tvx0 * ch + tvz0 * sh) / tsp0 > (cop.state === DIRECT ? 0.6 : 0.8) && rel > -3;
  }
  // And only with the target in front (within about 45 degrees to start):
  // one beside or behind is reached by a turn on the spot, a circle wider
  // than a 10 m street (C3 round 4: 34 of 85 cars off the roadway were in
  // this mode, most swinging round to a target behind them).
  const relT = (tx - v.x) * ch + (tz - v.z) * sh;
  // (Beside a target going its way is fine: no turn to make.)
  const inFront = cop.state === DIRECT || (tsp0 > 3 && along) ? relT > -3 : relT > 0.7 * dist;
  if (cop.directHold > 0) cop.directHold -= dt;
  const direct = cop.lostTime < 1 && dist < (cop.state === DIRECT ? DIRECT_OUT : DIRECT_IN) && cop.roadLine && along && inFront &&
    !(cop.directHold > 0) && !(cop.parkE >= 0);
  // Heat 3: some cars ram a target craft instead of boxing it in.
  const ram = !!cop.ram && direct && !!target.spec;
  let ax, az, vt;
  const tvx = target.vx || 0, tvz = target.vz || 0;
  TV.x = tvx;
  TV.z = tvz;
  const tsp = Math.hypot(tvx, tvz);
  const tw = target.spec ? target.spec.width : 0.8;
  const tl = target.spec ? target.spec.length : 0.8;
  if (direct) {
    cop.state = DIRECT;
    cop.turning = false;
    cop.pass = 0;
    cop.passTime = 0;
    let hx, hz;
    if (tsp > 1) {
      hx = tvx / tsp;
      hz = tvz / tsp;
    } else {
      hx = Math.cos(target.heading || 0);
      hz = Math.sin(target.heading || 0);
    }
    const rx = -hz, rz = hx;
    // Slot beside the target: keep to the side the car is already on.
    const relLat = (v.x - tx) * rx + (v.z - tz) * rz;
    if (Math.abs(relLat) > 2 && (relLat > 0 ? 1 : -1) !== cop.side) cop.side = -cop.side;
    let off = tw / 2 + v.spec.width / 2 + 1.3;
    if (col && cop.tick % 4 === 1) {
      // The slot beside must be clear of walls and on the roadway (not the
      // sidewalk or median beside a stopped target).
      if (!slotFree(cop.city, col, tx, tz, rx * cop.side, rz * cop.side, off)) {
        cop.side = -cop.side;
        cop.blocked = !slotFree(cop.city, col, tx, tz, rx * cop.side, rz * cop.side, off);
      } else cop.blocked = false;
    }
    const blend = clamp((28 - dist) / 14, 0, 1);
    let back = 0;
    if (ram) off = 0;
    // One car beside the target, the rest in a file behind it, each its
    // own slot (cop.slot, set by the system): two never aim at one spot.
    const slot = cop.slot || 0;
    if ((cop.blocked || slot > 0) && !ram) {
      off = 0;
      // No room beside, or the slot beside is taken: wait behind.
      back = tl / 2 + v.spec.length / 2 + 2.5 + Math.max(0, slot - 1) * (v.spec.length + 2.5);
    }
    const lead = clamp(dist / 30, 0, 1);
    const sx = tx + tvx * lead * (1 - blend) + (rx * cop.side * off - hx * back) * blend;
    const sz = tz + tvz * lead * (1 - blend) + (rz * cop.side * off - hz * back) * blend;
    const ahead = tsp > 1.5 ? 1 + 0.3 * tsp : 0;
    ax = sx + hx * ahead;
    az = sz + hz * ahead;
    const da = Math.hypot(sx - v.x, sz - v.z);
    if (ram) {
      ax = tx + tvx * 0.25;
      az = tz + tvz * 0.25;
      vt = Math.max(tsp + 9, 14);
    } else if (tsp < 1.5) {
      vt = Math.min(V_STREET, Math.sqrt(2 * 5 * Math.max(0, da - 0.8)));
      if (da < 2) {
        ax = v.x + ch * 5;
        az = v.z + sh * 5;
      }
    } else {
      const behind = (sx - v.x) * hx + (sz - v.z) * hz;
      vt = tsp + clamp(behind * 0.6, -6, dist < 12 ? 4 : 10);
    }
    // The aim swung out to the side (the target turned off, or the car is
    // past it): back to the lanes for a moment rather than a tight circle.
    const alx = (ax - v.x) * ch + (az - v.z) * sh, ad = Math.hypot(ax - v.x, az - v.z);
    if (!ram && ad > 3 && alx < 0.5 * ad) cop.directHold = 1.5;
  } else {
    if (cop.state !== ROAD || cop.e < 0) attach(cop, v, tx, tz);
    roadAim(cop, v, dt, tx, tz);
    ax = AIM.x;
    az = AIM.z;
    vt = AIM.vt;
    // Facing more than 100 degrees off the way its lane runs (turning round
    // at a dead end, just put back on the road the other way): at a walk, a
    // three-point turn below. A U-turn in one sweep needs some 13 m of
    // roadway (C3 round 4: cars went over the sidewalk at the ends of the
    // cut-off streets west of Meridian Avenue). Not in a plain turn: a car
    // onto the next road before it faces along it is about 90 degrees off.
    {
      const Ed = cop.city.edges[cop.e], F = cop.city.nodes[cop.f], T = cop.city.nodes[cop.t];
      cop.turning = (ch * (T.x - F.x) + sh * (T.z - F.z)) / Ed.length < -0.2;
    }
    if (cop.turning) vt = Math.min(vt, KTURN_V);
    // The target coming down another road into the junction ahead: wait
    // short of it and pull out after the target. Driven on, the car met it
    // head on and, with no U-turn, went round the block (C3 round 4: most
    // of the time lost at heat 1, the one unit 100 to 300 m off).
    if (cop.tick % 4 === 3) {
      targetRoad(cop.city, tx, tz);
      const Em = cop.city.edges[cop.e], Fm = cop.city.nodes[cop.f], Tm = cop.city.nodes[cop.t];
      const left = Em.length - ((v.x - Fm.x) * (Tm.x - Fm.x) + (v.z - Fm.z) * (Tm.z - Fm.z)) / Em.length;
      cop.meet = routeHead === cop.t && routeTe !== cop.e && routeTe >= 0 && routeRem < MEET_NEAR && left < MEET_NEAR;
      cop.meetLeft = left;
    }
    if (cop.meet && cop.meetT < MEET_MAX) {
      cop.meetT += dt;
      vt = Math.min(vt, Math.sqrt(2 * 5 * Math.max(0, cop.meetLeft - mouthAt(cop.city, cop.city.edges[cop.e], cop.t) - 4)));
    } else if (!cop.meet) cop.meetT = 0;
    // Overtake slower cars: change lane, or use the other side of a street.
    // A car stopped ahead (a queue at a light, a car parked in the lane)
    // counts once the cruiser has waited behind it a moment: it pulls out.
    if (cop.obsGap < 12 && cop.obsSpeed < 0.5 && sp < 2) {
      cop.waitBehind += dt;
      cop.heldT += dt;
    } else cop.waitBehind = cop.heldT = 0;
    // Wedged out of its lane (pulled in at the curb for its officers, or
    // left askew by a box-in) with a stopped car (not a unit) close ahead: it cannot turn
    // back into the lane without room, so it backs a car length first (it
    // stood 10 s nose to a parked car with the brakes on, C3 round 5).
    // Held behind a unit that stands at the scene (its officers out, a
    // roadblock) where there is no passing it, the player gone on: it turns
    // round where it is and finds another way (cars queued 20 s behind one
    // whose officers were walking back, C3 round 5).
    const ob = cop.obsCar;
    if (cop.heldT > 3 && !(cop.turnT > 0) && dist > 40 && ob && ob.police && (ob.role === 'out' || ob.role === 'blockOut' || ob.role === 'block' || ob.role === 'stage') &&
      cop.passTarget === 0 && Math.abs(cop.pass) < 0.5 && canDrive(cop.city.edges[cop.e], cop.t) && !(cop.city.edges[cop.e].width < NARROW + 2)) {
      cop.turnT = 8;
      cop.n1 = cop.e;
      cop.waitBehind = cop.heldT = 0;
    }
    if (cop.waitBehind > 2 && cop.obsGap < 4 && cop.reverse <= 0 && ob && !ob.police && Math.abs(laneOffset(cop, v) - cop.pass) > 1.2) {
      cop.reverse = 1.2;
      cop.revStraight = true;
      cop.waitBehind = 0;
    }
    if (cop.obsGap < 30 && (cop.obsSpeed < Math.max(0, sp) - 1 || cop.waitBehind > 1.5) && cop.passTime <= 0) {
      const E = cop.city.edges[cop.e];
      if (lanesFrom(E, cop.f) > 1) cop.lane = 1 - cop.lane;
      // The other side of the street only where there is one: two-way,
      // no median between (a one-way or a divided road has curb there).
      // One lane over (4 m put it on the far parking lane of a 9.6 m street).
      else if (passSideFree(E) && passRoom(cop, v, E)) {
        const out = -(E.laneW || 3.3);
        if (ctx.vehicles) {
          const g0 = laneGap(cop, v, ctx.vehicles, target, 0), g1 = laneGap(cop, v, ctx.vehicles, target, out);
          // Out only for clearly more room; already out, back when its own lane has more.
          cop.passTarget = (cop.pass < -1 ? g1 >= g0 : g1 > g0 + 6) ? out : 0;
        } else cop.passTarget = out;
      }
      // (Or it is out of its lane, left there by the box-in beside the target,
      // with the car in its way standing in the other lane: at a walk back
      // over to its own. Held at the stopped car's bumper it stood 6 s and
      // more, C3 round 4.)
      cop.creep = cop.waitBehind > 1.5 && (lanesFrom(E, cop.f) > 1 || cop.passTarget < 0 || cop.pass < -1 || Math.abs(laneOffset(cop, v) - cop.pass) > 1.6);
      // Too close to steer out: back off a car length first.
      if (cop.creep && cop.obsGap < 1) {
        cop.reverse = 0.8;
        cop.revStraight = true;
      }
      cop.passTime = cop.waitBehind > 1.5 ? 5 : 3;
      cop.waitBehind = 0;
    }
    if (cop.passTime > 0) cop.passTime -= dt;
    else {
      cop.passTarget = 0;
      cop.creep = false;
    }
    // Closing in along the road: no faster than it can still follow the
    // lane when it gets there (no overshoot onto a curb near the target).
    if (dist < DIRECT_IN * 3) vt = Math.min(vt, tsp + Math.max(6, (dist - DIRECT_IN * 0.5) * 0.45));
    const pt = (passSideFree(cop.city.edges[cop.e]) ? cop.passTarget || 0 : 0) + (cop.shy || 0);
    cop.pass += clamp(pt - cop.pass, -4 * dt, 4 * dt);
  }
  vt = Math.min(direct ? vt * (cop.pace || 1) : vt, V_AVENUE);

  cop.ax = ax;
  cop.az = az;
  // Never ram the target (unless told to): hold back when it is right in front.
  if (!ram) {
    const rx = tx - v.x, rz = tz - v.z;
    const lx = rx * ch + rz * sh, ly = -rx * sh + rz * ch;
    if (lx > 0 && Math.abs(ly) < tw / 2 + v.spec.width / 2 + 0.6) {
      const gap = lx - v.spec.length / 2 - tl / 2;
      const along = Math.max(0, tvx * ch + tvz * sh);
      vt = Math.min(vt, along + Math.max(0, gap - 1.5) * 0.9);
    }
  }
  // Other cars ahead.
  if (cop.obsGap < Infinity) {
    const u = Math.max(0, cop.obsSpeed);
    // (No faster than it can still stop behind it at 6 m/s2: the plain closing rate let
    // cruisers at 25 m/s run into the car ahead, C3 round 2.)
    // (And 0.3 s of its own speed for the brakes to come on: the car runs 2 to 5 m/s
    // behind a sudden drop in the speed asked, and ran into a cruiser slowing
    // for a corner ahead of it, C3 round 4.)
    const room = Math.max(0, cop.obsGap - 3 - 0.3 * Math.max(0, sp - u));
    let lim = Math.min(u + room * 0.9, Math.sqrt(u * u + 2 * 6 * room));
    // Pulling out round a stopped car: at a walk, steering out of its way.
    if (cop.creep && cop.obsGap > 0.6) lim = Math.max(lim, 3);
    vt = Math.min(vt, lim);
  }
  // Two units into the same street from two sides of a junction: the one
  // that gets there later waits at the mouth until the other is through
  // (one ran 16 m/s into another turning in ahead of it, C3 round 5).
  if (cop.state === ROAD && ctx.vehicles && cop.n1 >= 0 && cop.n1 !== cop.e) vt = Math.min(vt, mergeLimit(cop, v, ctx.vehicles));

  // Steering: pure pursuit toward the aim point.
  const dx = ax - v.x, dz = az - v.z;
  const lx = dx * ch + dz * sh;
  const ly = -dx * sh + dz * ch;
  const spec = v.spec;
  const maxAng = steerLock(spec, sp);
  let steer;
  if (lx < 0.5) steer = ly >= 0 ? 1 : -1;
  else steer = Math.atan(((2 * ly) / (lx * lx + ly * ly)) * spec.wheelBase) / maxAng;
  const cosA = lx / (Math.hypot(lx, ly) || 1);
  vt = Math.min(vt, 5 + 31 * Math.max(0, cosA) * Math.max(0, cosA));
  // No faster than the curve it is steering round allows (6 m/s2 across):
  // cruisers swinging in beside a turning target ran wide onto the curb.
  if (!ram) {
    const kappa = Math.abs((2 * ly) / (lx * lx + ly * ly || 1));
    if (kappa > 1e-3) vt = Math.min(vt, Math.max(4, Math.sqrt(6 / kappa)));
  }

  // Room round the car (C3 round 2: in the box-in up close and in a file behind one
  // another cruisers pushed into each other and into traffic): another car (not the
  // target) within 1 m of its side or 2.5 m of its nose slows it and steers it away.
  if (ctx.vehicles && !ram) {
    const list = ctx.vehicles, hl = v.spec.length / 2, hw = v.spec.width / 2;
    let push = 0;
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (o === v || o === target || o.removed || o.kind !== 'car' || !o.spec) continue;
      const rx = o.x - v.x, rz = o.z - v.z;
      if (rx * rx + rz * rz > 81) continue;
      const lx = rx * ch + rz * sh, ly = -rx * sh + rz * ch;
      const oc = Math.abs(Math.cos(o.heading - v.heading)), os = Math.sqrt(Math.max(0, 1 - oc * oc));
      const ohl = oc * o.spec.length / 2 + os * o.spec.width / 2, ohw = os * o.spec.length / 2 + oc * o.spec.width / 2;
      const side = Math.abs(ly) - hw - ohw; // clear width beside
      const front = lx - hl - ohl; // clear length ahead
      // Closing sideways (one merging into its lane, or it into theirs) counts
      // as in the way by what that closing takes in 0.6 s (C3 round 4: most
      // cruiser-on-cruiser overlaps were two converging at an angle).
      const conv = clamp(-Math.sign(ly) * (-((o.vx || 0) - (v.vx || 0)) * sh + ((o.vz || 0) - (v.vz || 0)) * ch), 0, 3) * 0.6;
      if (side < 1 + conv && lx > -hl && front < 2.5 + Math.max(0, sp) * 0.7) {
        // Ahead in its way: no faster than it can still stop short of it.
        if (side < 0.3 + conv && front > -0.5) vt = Math.min(vt, Math.max(0, (o.vx || 0) * ch + (o.vz || 0) * sh) + Math.sqrt(2 * 6 * Math.max(0, front - 0.8)));
        else if (front < 0) push += (ly > 0 ? -1 : 1) * (1 - Math.max(0, side));
      }
    }
    if (push !== 0) cop.room = clamp(push, -1, 1) * 0.35;
    else cop.room = 0;
  }
  const want = vt;
  // Feelers: ease off and steer away from walls.
  if (col) {
    const asp = Math.abs(sp);
    const fl = Math.min(45, 4 + asp * 1.2);
    const fwd = col.raycast(v.x, v.z, ch, sh, fl);
    if (fwd < fl) vt = Math.min(vt, Math.sqrt(2 * 8 * Math.max(0, fwd - 3.5)));
    const sl = Math.min(18, 3 + asp * 0.5);
    const a = 0.45, ca = Math.cos(a), sa = Math.sin(a);
    const lh = col.raycast(v.x, v.z, ch * ca + sh * sa, sh * ca - ch * sa, sl);
    const rh = col.raycast(v.x, v.z, ch * ca - sh * sa, sh * ca + ch * sa, sl);
    const push = (sl - lh) / sl - (sl - rh) / sl;
    steer += push * (direct ? 0.7 : 0.35);
  }
  // Curb feelers: the front corners a little ahead off the roadway (the
  // sidewalk, a median, a lawn): ease off and steer back. Not for a ram.
  const sf = cop.city.surfaceAt;
  if (typeof sf === 'function' && !ram && cop.turning && !direct && sp < KTURN_V + 1.5) {
    // Turning round: full lock toward the aim; the nose near the curb, it
    // backs up on the other lock (a three-point turn).
    steer = steer >= 0 ? 1 : -1;
    if (sp > -0.5 && endOff(sf, v, ch, sh, 1, 0.6 + 0.3 * Math.max(0, sp))) {
      cop.reverse = 1.6;
      cop.revStraight = false;
      cop.kturn = true;
    }
  } else if (typeof sf === 'function' && !ram) {
    if (cop.tick % 4 === 2) {
      // Along the curve it is steering for, not straight on: in a turn the
      // straight-on feeler found the inside corner and steered the car out
      // wide onto the far curb (C3 round 4, Meridian Avenue at Lincoln Road).
      const ahead = v.spec.length / 2 + clamp(2 + 0.3 * Math.abs(sp), 2, 10);
      const k = (2 * ly) / (lx * lx + ly * ly || 1);
      const phi = clamp(k * ahead, -1.2, 1.2);
      const dxl = Math.abs(k) > 1e-3 ? Math.sin(phi) / k : ahead, dyl = Math.abs(k) > 1e-3 ? (1 - Math.cos(phi)) / k : 0;
      const fx = v.x + ch * dxl - sh * dyl, fz = v.z + sh * dxl + ch * dyl, hw = v.spec.width / 2;
      const cp = Math.cos(v.heading + phi), spf = Math.sin(v.heading + phi);
      cop.curbL = sf(fx + spf * hw, fz - cp * hw) !== 1;
      cop.curbR = sf(fx - spf * hw, fz + cp * hw) !== 1;
    }
    if (cop.curbL !== cop.curbR) {
      steer += cop.curbL ? 0.5 : -0.5;
      vt = Math.min(vt, 9);
    } else if (cop.curbL) vt = Math.min(vt, 6);
  }
  if (cop.room) steer += cop.room;
  steer = clamp(steer, -1, 1);
  if (!Number.isFinite(steer)) steer = 0;
  if (!Number.isFinite(vt)) vt = 0;
  cop.targetSpeed = vt;

  // Stuck against something: back up for a moment and try again.
  if (cop.reverse <= 0) {
    if (want > 2.5 && Math.abs(sp) < 1.2) cop.stuckTime += dt;
    else cop.stuckTime = Math.max(0, cop.stuckTime - 2 * dt);
    if (cop.stuckTime >= 2) {
      cop.stuckTime = 0;
      cop.reverse = 1.5;
    }
  }
  c.throttle = 0;
  c.brake = 0;
  c.handbrake = false;
  // Backing up: not into a car behind (C3 round 2: most cruiser-on-cruiser overlaps were
  // one backing blindly into another).
  if (cop.reverse > 0 && ctx.vehicles && behindBlocked(v, ctx.vehicles)) {
    cop.reverse = 0;
    cop.state = 0;
    cop.revStraight = false;
  }
  // Backing up: not over the curb behind (C3 round 4: 9 cars off the roadway
  // were backing up, the tail swung onto the sidewalk).
  if (cop.reverse > 0 && typeof sf === 'function' && sp < 0.3 && endOff(sf, v, ch, sh, -1, 0.5 + 0.35 * Math.max(0, -sp))) cop.reverse = Math.min(cop.reverse, dt * 0.5);
  if (cop.reverse > 0) {
    cop.reverse -= dt;
    // Straight back when it backs off to pull out or to try again (turned
    // back it swung its tail over the curb of a narrow street, C3).
    c.steer = cop.revStraight ? 0 : -steer;
    c.brake = sp > 0.8 ? 1 : 0.8;
    // (A three-point turn: into reverse as soon as it stops, without the
    // half second a driver's foot rests on the brake: the turn round took
    // 4.6 s, 0.6 of it standing still.)
    if (cop.kturn && sp < 0.3) v.revHold = 0;
    // At a walk: on full reverse pedal a cruiser backed off at 10 m/s (C3 round 4).
    if (sp < -REV_V) {
      c.brake = 0;
      c.throttle = sp < -REV_V - 1 ? 0.6 : 0;
    }
    if (cop.reverse <= 0) {
      // Re-plan from where it ends up (a three-point turn goes on).
      if (!cop.kturn) cop.state = 0;
      cop.kturn = false;
      cop.revStraight = false;
    }
    return c;
  }
  c.steer = steer;
  const err = vt - sp;
  if (vt < 0.3 && sp < 1) c.handbrake = true;
  else if (err > 0.05) c.throttle = clamp(err * 0.5, 0, 1);
  else if (err < -0.5) {
    // (A firm pedal from the first meter per second over: at 0.3 per m/s the car ran 2 to
    // 3 m/s over its planned corner speed and wide over the curb or a median, C3 round 2.)
    if (sp > 1) c.brake = clamp(0.3 + (-err - 0.5) * 0.35, 0, 1);
    else c.handbrake = true;
  }
  return c;
}

// Backing down its lane to a target behind it (a one-way, or a street too
// narrow to turn in): straight back along the lane line, the tail aimed at
// a point on it 7 m behind, then round the corner at the target. Ends by the target, once it is no longer
// behind, at a car or the curb behind, or after BACK_MAX s. True while on.
function backDown(cop, v, dt, tx, tz, dist, ch, sh, ctx) {
  const c = v.controls, city = cop.city, E = city.edges[cop.e];
  cop.backT -= dt;
  const rel = (tx - v.x) * ch + (tz - v.z) * sh;
  const sf = city.surfaceAt;
  if (!E || cop.backT <= 0 || dist < BACK_DONE || rel > -0.5 * dist || (ctx.vehicles && behindBlocked(v, ctx.vehicles)) ||
    (typeof cop.city.surfaceAt === 'function' && endOff(sf, v, ch, sh, -1, 0.5 + 0.35 * Math.max(0, -v.speed)))) {
    cop.backT = 0;
    // Still behind it on a street with room: round where it is now.
    attach(cop, v, tx, tz);
    const A = city.edges[cop.e];
    if (dist >= BACK_DONE && rel < -0.5 * dist && canDrive(A, cop.t) && !(A.width < NARROW + 2)) {
      cop.turnT = 8;
      cop.n1 = cop.e;
    }
    return false;
  }
  const F = city.nodes[cop.f], T = city.nodes[cop.t];
  const ux = (T.x - F.x) / E.length, uz = (T.z - F.z) / E.length;
  const d = (v.x - F.x) * ux + (v.z - F.z) * uz - 7;
  // (Out of the street's end, round the corner: the tail at the target.)
  let qx = tx, qz = tz;
  if (d > 2) {
    drawnLanePoint(city, E, cop.f, Math.min(d, E.length), Math.min(cop.lane, lanesFrom(E, cop.f) - 1), LP);
    qx = LP.x;
    qz = LP.z;
  }
  const dx = qx - v.x, dz = qz - v.z;
  const lx = -(dx * ch + dz * sh), ly = -dx * sh + dz * ch;
  // (The tail goes the way the wheel turns.)
  c.steer = clamp(Math.atan(((2 * ly) / (lx * lx + ly * ly || 1)) * v.spec.wheelBase) / steerLock(v.spec, v.speed), -1, 1);
  c.handbrake = false;
  const want = -Math.min(BACK_V, 1.5 + 0.5 * (dist - BACK_DONE));
  if (v.speed > 0.8) {
    c.throttle = 0;
    c.brake = 1;
  } else if (v.speed > want) {
    c.throttle = 0;
    c.brake = 0.8;
  } else {
    c.brake = 0;
    c.throttle = v.speed < want - 1 ? 0.6 : 0;
  }
  return true;
}

// Is the ground `m` m ahead of the car's nose (dir 1) or behind its tail
// (dir -1) off the roadway, at either corner or the middle?
function endOff(sf, v, ch, sh, dir, m) {
  const a = dir * (v.spec.length / 2 + m), hw = v.spec.width / 2;
  const x = v.x + ch * a, z = v.z + sh * a;
  return sf(x, z) !== 1 || sf(x + sh * hw, z - ch * hw) !== 1 || sf(x - sh * hw, z + ch * hw) !== 1;
}

// Is there a car (or the target) within 1.2 m behind the car's tail, in its width?
function behindBlocked(v, list) {
  const ch = Math.cos(v.heading), sh = Math.sin(v.heading), hl = v.spec.length / 2, hw = v.spec.width / 2;
  for (let i = 0; i < list.length; i++) {
    const o = list[i];
    if (o === v || o.removed || o.kind !== 'car' || !o.spec) continue;
    const rx = o.x - v.x, rz = o.z - v.z;
    if (rx * rx + rz * rz > 100) continue;
    const lx = rx * ch + rz * sh, ly = -rx * sh + rz * ch;
    const oc = Math.abs(Math.cos(o.heading - v.heading)), os = Math.sqrt(Math.max(0, 1 - oc * oc));
    const ohl = oc * o.spec.length / 2 + os * o.spec.width / 2, ohw = os * o.spec.length / 2 + oc * o.spec.width / 2;
    if (lx < 0 && -lx - hl - ohl < 1.2 && Math.abs(ly) < hw + ohw + 0.3) return true;
  }
  return false;
}

// Roadblock placement into BLK ([x, z, heading] of two cars): across the
// drawn roadway at `t` m along edge e (from e.a), on the side the player
// drives (forward: a -> b). The roadway is found from the lane 0 point
// outward while the ground is road (city.surfaceAt; else the plain cross
// section), so it stops at a median or a curb. The two cars share it, one
// in each half, turned from straight across as little as lets each fit
// its half. False when the road is too narrow or a corner is off it.
const BLK = new Float64Array(6);
export function placeBlock(city, e, t, forward, spec, out = BLK) {
  const from = forward ? e.a : e.b;
  const a = city.nodes[e.a], b = city.nodes[e.b];
  const ux = (b.x - a.x) / e.length, uz = (b.z - a.z) / e.length;
  const nx = -uz, nz = ux;
  drawnLanePoint(city, e, from, forward ? t : e.length - t, 0, LP);
  const px = LP.x, pz = LP.z;
  const sf = typeof city.surfaceAt === 'function' ? city.surfaceAt : null;
  let lo = 0, hi = 0;
  if (sf) {
    if (sf(px, pz) !== 1) return false;
    while (hi < 14 && sf(px + nx * (hi + 0.25), pz + nz * (hi + 0.25)) === 1) hi += 0.25;
    while (lo > -14 && sf(px + nx * (lo - 0.25), pz + nz * (lo - 0.25)) === 1) lo -= 0.25;
  } else {
    const o = (px - a.x) * nx + (pz - a.z) * nz, w = e.width || (e.avenue ? 14 : 9);
    lo = -w / 2 - o;
    hi = w / 2 - o;
  }
  const W = hi - lo, half = W / 2 - 0.3;
  let th = -1;
  for (let k = 0; k <= 16 && th < 0; k++) {
    const q = (k * 5 * Math.PI) / 180;
    if (spec.length * Math.cos(q) + spec.width * Math.sin(q) <= half) th = q;
  }
  if (th < 0) return false;
  const mid = (lo + hi) / 2, across = Math.atan2(nz, nx);
  for (let k = 0; k < 2; k++) {
    const sd = k === 0 ? 1 : -1;
    const o = mid + (sd * W) / 4;
    const x = px + nx * o, z = pz + nz * o, h = across + (sd > 0 ? th : Math.PI - th);
    if (sf) {
      const ch = Math.cos(h), sh = Math.sin(h), hl = spec.length / 2 - 0.3, hw = spec.width / 2 - 0.3;
      for (let c = 0; c < 4; c++) {
        const al = c & 1 ? hl : -hl, la = c & 2 ? hw : -hw;
        if (sf(x + ch * al - sh * la, z + sh * al + ch * la) !== 1) return false;
      }
    }
    out[3 * k] = x;
    out[3 * k + 1] = z;
    out[3 * k + 2] = h;
  }
  return true;
}

// --- The game system. ---

const SPAWN_MIN = 120, SPAWN_MAX = 200; // m: a patrol car starts this far off
const SPAWN_NEAR = 70; // m: no spawn road ends nearer than this
// A chase car starts 150 to 300 m off, out of the player's sight (in sight
// only from CHASE_SEEN_MIN on). Before 0.19.1 one could start 70 m off
// behind a block, or in plain sight at 120 m.
export const CHASE_MIN = 150, CHASE_MAX = 300, CHASE_SEEN_MIN = 230;
const PATROL_DESPAWN = 280, CHASE_DESPAWN = 320;
const LEAVE_GONE = 130;
const CLEARANCE = 12;
const PATROL_DELAY = 10; // seconds after a chase before a patrol returns
const BODIES_MAX = 4;
const STEP_OUT = 22, STEP_OUT_BLOCK = 35; // officers get out this close
const OUT_COOL = 8; // seconds after re-boarding before stepping out again
const BLOCK_COOL = 20; // seconds between roadblocks
// Running a roadblock: passed at more than RUN_SPEED m/s (20 mph) with
// a car of it within RUN_NEAR m: points, a replay highlight, the chase report.
export const RUN_SPEED = 9, RUN_NEAR = 25, RUN_POINTS = 500;
const BLOCK_MIN = 100, BLOCK_MAX = 190;
const OFFICER_THINK = 0.2;
const STALL_OUT = 45; // m: held up this close to the player, its officers get out
const STAGE_MAX = 130, STAGE_TIME = 8; // m from a stopped player a held-up unit stands by; s before it tries the way again
const LOST_MIN = 90; // m: a chase car this far off, out of sight and falling back for 6 s is replaced
const LAG_MIN = 100, LAG_N = 3; // m, 3 s samples: this far off, out of sight and not closing in for 9 s, it is replaced too
const STALL_GONE = 5; // s a chase car may make no way before it is replaced or backs off
const RETURN_MAX = 8;
const FOOT_LANE = 6; // m from a lane: farther on foot, a car pulls over and officers walk
const PARK_AT = 7; // m from the park point (the car stops short of it)
const PARK_NEAR = 35; // m: held up this close to it, the car pulls over where it is
const TACKLE_RUN = 5.8; // m/s: officers running a player on foot down (the player sprints at 5)
const TACKLE_HOLD = 8; // m: no shots this close while running a player down
const TURN_NEAR = 90; // m: this close behind on a one-way or a narrow street, a unit backs down to the player
const TURN_BACK = 250; // m: a chase car going away from a stopped player this close turns round
const SURROUND = 9; // m: officers stand this far round a stopped car whose driver holds fire
const SURROUND_AFTER = 2; // s stopped before officers at 3 stars and up come in from 14 m to SURROUND
const PARK_WALK = 85; // m: held in a queue this close to the player on foot, the officers walk from there // s an officer walks back to his car at most
const extAt = (node, e) => (e.horizontal ? node.hx : node.hz);
const OFFICER_LOOK = { shirt: 0x26406b, trousers: 0x1a2233, skin: 0xb98060, hair: 0x22180f };
// The four-star SWAT truck and the five-star army truck: existing chassis
// (the Tallgrass SUV, the pickup) with their own paint, strength and a
// siren. They keep the chassis id, so bodies, handling and saves are the
// chassis'. (Owner 2026-12-10: SWAT drives a police SUV, not a van.)
// The SWAT unit has its own body (owner 2026-12-11: the black SUV "looks
// like something from a Benny Hill movie"): the Bulwark armored truck
// (scripts/blender/bulwark.py, `model: 'swat'` in render/vehiclemesh.js),
// bigger than the SUV, on the SUV's handling and mass (the chase keeps its tune).
export const SWAT_SPEC = Object.assign({}, VEHICLE_SPECS.suv, {
  label: 'Bulwark Tactical', police: true, siren: true, lightbar: true, unit: 'swat', health: 2000, colors: [0x101215],
  model: 'swat', length: 6.1, width: 2.35, height: 2.6, wheelBase: 3.5, wheelRadius: 0.48,
  eye: { x: 0.35, y: 2.02, z: -0.45 },
});
export const MILITARY_SPEC = Object.assign({}, VEHICLE_SPECS.pickup, {
  label: 'Fieldguard', police: true, siren: true, unit: 'military', health: 2600, maxSpeed: 40, colors: [0x4b5a2c],
});
const unitOf = (v) => v.unit || 'police';

export function createPolice(game, { max = 3, seed = 27044 } = {}) {
  const city = game.city;
  const heat = createHeat();
  const orng = createRng(seed); // officers' own dice (deterministic)
  const srng = createRng(seed + 7); // where cruisers spawn: its own stream, so a spawn never moves the shots
  const cars = []; // managed police vehicles (v.role: 'patrol' | 'chase' | 'out' | 'stage' | 'block' | 'leave')
  const near = [];
  const facts = {
    speeding: 0, crashedTraffic: false, passedCop: false, startledPed: false, seenByPolice: false,
    inCar: false, atSea: false, airborne: false, enabled: true, violence: 0, spotted: false, close: false, hiding: false,
    quiet: false, fleeing: false, moving: false, escorted: false,
  };
  // What raised the stars, counted since the start (a tally for the measuring scripts: offences seen, level steps by kind).
  const causes = { ramTraffic: 0, ramPolice: 0, ped: 0, pass: 0, wreck: 0, violence: 0, up: 0, fled: 0, waved: 0 };
  const DRIVE_WRECK = { ram: true, crash: true, prop: true };
  let driveWreck = false; // true while a seat of a car wrecked by driving is being put down (occDown)
  let reportT = 0, contact = false; // the call-in window (REPORT_T) and whether a unit has seen the player since
  const bustFacts = { playerSpeed: 0, copDist: Infinity, onFoot: false, inCar: false, units: 0, fighting: false };
  // Busted (4 stars and up, core/heat.js updateCatch): the jail card's lines and where the player is let go.
  const BUST_CARD = { title: 'The police got you', medal: 'bronze', lines: ['Busted! A night in jail.', '', ''] };
  const bustHome = { x: 0, z: 0, heading: 0, sx: NaN, sz: NaN, sh: 0, house: '' };
  const bustSpot = { x: 0, z: 0, ok: false };
  const bustStreet = { edge: -1, name: '', cross: '', d: 0, side: 1 };
  // choice: 'pay' | 'jail' | 'fight' (the player's pick on the Busted prompt); fine: points paid.
  const lastBust = { level: 0, fine: 0, moved: false, home: false, card: false, time: -1, choice: '' };
  // The Busted prompt: open while the player chooses (the game is paused).
  // Without a document (node tests), or with `autoBust` set, the choice is
  // made at once: automation would otherwise sit paused behind the panel.
  let bustOpen = false, bustPaused = false, lawyerBusy = false;
  const bustPrompt = typeof document !== 'undefined' ? createBustPrompt(document, (c) => chooseBust(c)) : null;
  // The Pulled over prompt (1 and 2 stars, core/heat.js "The stop"): the same pause; automation stays put.
  let stopOpen = false, stopPaused = false;
  const stopPrompt = typeof document !== 'undefined' ? createStopPrompt(document, (c) => chooseStop(c)) : null;
  const lastStop = { level: 0, choice: '', fine: 0, ok: true, repeat: false, time: -1 };
  const trafficCtx = { time: 0, vehicles: game.vehicles };
  const chaseCtx = { collision: game.collision, vehicles: game.vehicles, time: 0 };
  const footTarget = { x: 0, z: 0, vx: 0, vz: 0, heading: 0, y: 0, spec: null };
  const officers = [];
  // Bodies of officers killed inside a car: a small pool of lying actors.
  const bodies = [];
  for (let i = 0; i < BODIES_MAX; i++) {
    const b = createFootActor('police', orng, 'pistol');
    b.car = null;
    bodies.push(b);
  }
  for (let i = 0; i < OFFICERS_MAX; i++) {
    const o = createFootActor('police', orng, 'pistol');
    o.car = null;
    officers.push(o);
  }
  const EXIT = { x: 0, z: 0, ok: false };
  let crashed = false, startled = false, pedCool = 0;
  let nearTimer = 0, spawnTimer = 0, patrolDelay = 3, seenTick = 0;
  let sirenOn = false, wasEnabled = true;
  let violence = 0, lastShotStamp = NaN, officerSees = false;
  // Wanted, holding fire, and stopped in a car or on foot: the units close in (thinkOfficer).
  let surrenderNow = false, surrenderT = 0;
  let bustPeak = 0, bustHinted = false; // the bust meter's high mark this squeeze; its hint toast shown once a session
  let blockCool = 0, stepTick = 0, enabledNow = true, blockSeq = 0, runBlock = 0;
  let heliPilot = null, heliWait = HELI_DELAY;
  // Pursuers on the chase: ground units by kind, and every active one
  // (roadblocks, helicopter and tank too; capped per level, core/heat.js).
  let chasing = 0, nPolice = 0, nSwat = 0, nMilitary = 0, pursuers = 0;
  const unitCount = { police: 0, swat: 0, military: 0, total: 0 };
  function countUnit(v, k) {
    chasing += k;
    const u = unitOf(v);
    if (u === 'swat') nSwat += k;
    else if (u === 'military') nMilitary += k;
    else nPolice += k;
  }
  const kindCount = (v) => {
    const u = unitOf(v);
    return u === 'swat' ? nSwat : u === 'military' ? nMilitary : nPolice;
  };
  let renders = 0, prebuilt = 0;
  function callOffHeli() {
    if (heliPilot && heliPilot.state !== 'done' && heliPilot.state !== 'crash') setHeliOrder(heliPilot, 'leave');
    heliPilot = null;
    heliWait = HELI_DELAY;
  }
  // The police car, SWAT truck, army truck, tank and helicopter meshes are
  // built on the load screen (game.js warm), so no unit is a hitch.
  const warmer = createWarmer([
    ['car', VEHICLE_SPECS.police],
    ['car', SWAT_SPEC],
    ['car', MILITARY_SPEC],
    ['tank', TANK_SPECS.rustbackpolice],
    ['heli', AIRCRAFT_SPECS.patrolheli],
  ], 6, 5);
  const stats = { officerShots: 0, officerHits: 0, roadblocks: 0, blockRuns: 0, stepOuts: 0, blockFail: '', tanks: 0, tankShells: 0 };

  // --- The heat 5 police tank (existing tank, armor and combat code). ---
  let tankWait = TANK_DELAY, tankUnit = null, tankLeave = 0;
  const tankBR = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, px: 0, py: 0, pz: 0 };
  const tankCtx = { collision: null, onFoot: false, hurtBy: false, seaY: -0.6 };
  const tankDriver = { dead: false, police: true };
  const tankOld = []; // retired or wrecked police tanks, removed once far away
  function retireTank(t) {
    if (t.driver === tankDriver) t.driver = null;
    t.controls = null;
    t.police = false;
    tankOld.push(t);
  }
  function dropTank(remove) {
    const t = tankUnit && tankUnit.t;
    tankUnit = null;
    if (!t) return;
    if (remove) game.removeVehicle(t);
    else retireTank(t);
  }
  function spawnTank() {
    if (!near.length) return null;
    const p = game.player, rng = game.rng, col = game.collision;
    let best = -Infinity, bx = 0, bz = 0, bh = 0;
    for (let k = 0; k < 12; k++) {
      const e = city.edges[near[rng.int(0, near.length - 1)]];
      const from = rng.next() < 0.5 ? e.a : e.b;
      const d0 = extAt(city.nodes[from], e) + 12, d1 = e.length - extAt(city.nodes[otherEnd(e, from)], e) - 18;
      if (d1 <= d0) continue;
      drawnLanePoint(city, e, from, rng.range(d0, d1), 0, LP);
      const dist = Math.hypot(LP.x - p.x, LP.z - p.z);
      if (dist < SPAWN_MIN || dist > SPAWN_MAX || !spotClear(LP.x, LP.z, CLEARANCE + 6)) continue;
      const hidden = col && col.lineClear ? !col.lineClear(p.x, p.z, LP.x, LP.z) : false;
      const score = (hidden ? 2 : 0) + rng.next() * 0.3;
      if (score > best) {
        best = score;
        bx = LP.x; bz = LP.z; bh = LP.heading;
      }
    }
    if (best === -Infinity || !takeSpawn(game)) return null;
    const t = createTank('rustbackpolice', bx, bz, bh, game.rng);
    t.police = true;
    t.role = 'tank';
    t.driver = tankDriver;
    t.controls = { steer: 0, throttle: 0, brake: 0, handbrake: false };
    t.asleep = false;
    t.occupantTeam = 'police';
    game.addVehicle(t);
    tankUnit = { t, u: createTankUnit(), shot: 0 };
    stats.tanks++;
    return t;
  }
  // One step of the police tank: roll toward the player, aim, shoot.
  function stepTankUnit(dt, want, idle) {
    const p = game.player;
    if (tankUnit) {
      const t = tankUnit.t;
      if (t.removed || t.wrecked || t.bailed) {
        if (!t.removed) retireTank(t);
        tankUnit = null;
        tankWait = TANK_REPEAT;
      } else if (!want) {
        // Heat dropped: it stops and is taken away once out of sight.
        hold(t.controls);
        tankLeave += dt;
        if (tankLeave > 8 || Math.hypot(t.x - p.x, t.z - p.z) > 150) {
          dropTank(true);
          tankLeave = 0;
          tankWait = TANK_DELAY;
        }
      } else if (idle) hold(t.controls);
      else {
        tankLeave = 0;
        const pv = p.vehicle;
        const target = pv && !pv.removed ? pv : p.walker;
        tankDrive(tankUnit.u, t, p.x, p.z, dt, t.controls);
        tankCtx.collision = game.collision;
        tankCtx.onFoot = !pv;
        tankCtx.seaY = Number.isFinite(game.seaY) ? game.seaY : -0.6;
        const ev = tankGunnerStep(tankUnit.u.g, t, target, tankCtx, dt);
        if (ev === 'aim') {
          if (game.armor && game.armor.telegraph) game.armor.telegraph(t, target);
        } else if (ev === 'fire' && game.combat && game.combat.fireMount) {
          barrelRay(t, tankBR);
          if (game.combat.fireMount(t, 0, tankBR.dx, tankBR.dy, tankBR.dz, null, target)) stats.tankShells++;
        }
      }
    } else if (want && !idle) {
      tankWait -= dt;
      if (tankWait <= 0 && spawnsLeft(game) > 0 && pursuers < pursuitCap(heat.level)) {
        if (spawnTank()) tankWait = TANK_REPEAT;
        else tankWait = 1;
      }
    } else tankWait = Math.max(tankWait, want ? 0 : TANK_DELAY);
    for (let i = tankOld.length - 1; i >= 0; i--) {
      const t = tankOld[i];
      if (t.removed) tankOld.splice(i, 1);
      else if (Math.hypot(t.x - p.x, t.z - p.z) > 150) {
        game.removeVehicle(t);
        tankOld.splice(i, 1);
      }
    }
  }

  // --- Witnesses for violence heat. ---
  function civNear(x, z, r) {
    const actors = game.actors;
    const r2 = r * r;
    if (actors) {
      for (let i = 0; i < actors.length; i++) {
        const a = actors[i];
        if (a.team !== 'civ' || !canBeHit(a)) continue;
        const dx = a.x - x, dz = a.z - z;
        if (dx * dx + dz * dz < r2) return true;
      }
    }
    // A driver in traffic sees it too and calls it in (docs/FEEL.md "people
    // call police"). Before 0.19.1 only people on foot counted, so shots or a
    // car blown up on a street full of traffic but with nobody on the
    // sidewalk raised nothing (the owner on the live 0.19.0).
    const vs = game.vehicles;
    if (vs) {
      for (let i = 0; i < vs.length; i++) {
        const o = vs[i];
        if (!o.traffic || o.parked || o.wrecked || o.removed || !o.ai || o.ai.dead) continue;
        const dx = o.x - x, dz = o.z - z;
        if (dx * dx + dz * dz < r2) return true;
      }
    }
    return false;
  }
  const policeSee = () => facts.seenByPolice || officerSees;
  const witnessed = (x, z) => policeSee() || civNear(x, z, WITNESS_DIST);

  const ev = game.events;
  if (ev && ev.on) {
    ev.on('vehicleCrash', (a, b, strength) => {
      const pv = game.player.vehicle;
      if (!pv || pv.kind !== 'car') return;
      const other = a === pv ? b : b === pv ? a : null;
      // (A bump with a police car while they are making a stop is no ram: core/heat.js RAM_POLICE_STOP.)
      if (other && isRam(pv, other, strength) && !(other.police && heat.level < STOP_BELOW && strength < RAM_POLICE_STOP)) {
        crashed = true;
        if (other.police) causes.ramPolice++; else causes.ramTraffic++;
      }
    });
    ev.on('pedStartled', (ped) => {
      const p = game.player, pv = p.vehicle;
      if (!pv || pv.kind !== 'car' || Math.abs(pv.speed) < STAR_CONTACT || !ped) return;
      if (Math.hypot(ped.x - p.x, ped.z - p.z) < 16 && pedCool <= 0 && startleIsCrime(city, pv, ped)) {
        startled = true;
        causes.ped++;
        pedCool = 1.5;
      }
    });
    ev.on('shot', (s) => {
      if (!enabledNow || !s || !isPlayerSource(game, s.shooter)) return;
      if (lastShotStamp === game.time) return; // one trigger pull (pellets) counts once
      lastShotStamp = game.time;
      if (witnessed(s.x, s.z)) violence += VIOLENCE.shot;
    });
    ev.on('hit', (h) => {
      if (!enabledNow || !h || !h.target || !isPlayerSource(game, h.source)) return;
      if (driveWreck) { crashed = true; return; }
      const t = h.target;
      if (t.team === 'civ') violence += VIOLENCE.civHit;
      else if (t.team === 'police') violence += VIOLENCE.officerHit;
      else if (t.team === 'crew' && policeSee()) violence += VIOLENCE.crewSeen;
    });
    ev.on('down', (d) => {
      if (!enabledNow || !d || !d.target || !isPlayerSource(game, d.source)) return;
      if (driveWreck) { crashed = true; return; }
      if (d.target.team === 'civ') violence += VIOLENCE.civDown;
      else if (d.target.team === 'police') violence += VIOLENCE.officerDown;
    });
    ev.on('down', (d) => {
      const t = d && d.target;
      if (t && t.team === 'police' && t.hp <= 0 && t.car && t.state !== 'dead') seatLost(t);
    });
    ev.on('explosion', (e) => {
      if (!enabledNow || !e || !isPlayerSource(game, e.source)) return;
      if (witnessed(e.x, e.z)) violence += VIOLENCE.explosion;
    });
    ev.on('takedown', (t) => {
      if (!enabledNow || !t || !isCraft(t.target)) return;
      if (!witnessed(t.target.x, t.target.z)) return;
      // A car wrecked by driving into it is a driving offence (it stops at DRIVE_MAX stars and
      // keeps a stop a stop); only a weapon, a blast or fire makes a wreck violence.
      if (DRIVE_WRECK[t.kind]) { crashed = true; causes.wreck++; } else violence += VIOLENCE.craft;
    });
  }

  // --- Officers on foot. ---
  function freeOfficer() {
    for (let i = 0; i < officers.length; i++) if (!officers[i].active) return officers[i];
    return null;
  }
  // Officers on foot share the near-person cap of the quality tier
  // (core/tiers.js peopleSkinned: 2 on Low), at most OFFICERS_MAX.
  function officerCap() {
    return Math.min(OFFICERS_MAX, tierFor(drawnQuality(game) ?? 1).peopleSkinned);
  }
  function officersOut() {
    let n = 0;
    for (let i = 0; i < officers.length; i++) if (officers[i].active) n++;
    return n;
  }

  function stepOut(v) {
    let n = 0;
    const seats = v.occ ? occupantsAlive(v) - (v.officers || 0) : 2;
    for (let k = 0; k < 2 && k < seats; k++) {
      const o = freeOfficer();
      if (!o) break;
      exitPosition(v, game.world || { collision: game.collision, city }, EXIT);
      const side = k === 0 ? 1 : -1;
      const h = v.heading;
      let x = EXIT.ok ? EXIT.x : v.x - Math.sin(h) * 2;
      let z = EXIT.ok ? EXIT.z : v.z + Math.cos(h) * 2;
      if (k === 1) {
        // The other side of the car.
        x = 2 * v.x - x;
        z = 2 * v.z - z;
        if (game.collision && game.collision.resolveCircle(x, z, 0.4, 0).hit) {
          x = v.x - Math.cos(h) * (v.spec.length / 2 + 0.8);
          z = v.z - Math.sin(h) * (v.spec.length / 2 + 0.8);
        }
      }
      placeFootActor(o, x, z, h + side * 1.2);
      if (game.actors && !addActor(game, o)) break;
      const wpn = heat.level >= 3 ? 'smg' : 'pistol';
      selectWeapon(o.arms, wpn);
      o.arms.mag[wpn] = WEAPONS[wpn].mag;
      o.active = true;
      o.car = v;
      o.seatNo = k;
      o.state = 'fight';
      o.retT = 0;
      o.think = (k * OFFICER_THINK) / 2;
      n++;
    }
    if (n) {
      v.officers = (v.officers || 0) + n;
      stats.stepOuts++;
    }
    return n;
  }

  // --- Officers inside cars: hurt through the car (combat.js occupants). ---
  function crewUp(v) {
    // A SWAT truck or an army truck carries four.
    v.occ = v.unit === 'swat' || v.unit === 'military' ? [HP.police, HP.police, HP.police, HP.police] : [HP.police, HP.police];
    v.occDown = occDown;
    v.copsDead = false;
  }
  function freeBody() {
    let old = null;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (!b.active) return b;
      if (!old || b.lifeT > old.lifeT) old = b;
    }
    releaseBody(old);
    return old;
  }
  function releaseBody(b) {
    removeActor(game, b);
    b.active = false;
    b.car = null;
    if (b.mesh) b.mesh.visible = false;
  }
  // A seat knocked out: the officer tumbles out beside the car, out cold (stars, heat,
  // score all come from the normal down event).
  function occDown(v, seat, source, kind) {
    const b = freeBody();
    if (v.spec && v.spec.width && (v.y || 0) < 3) exitPosition(v, game.world || { collision: game.collision, city }, EXIT);
    else EXIT.ok = false;
    let x = EXIT.ok ? EXIT.x : v.x - Math.sin(v.heading) * 2;
    let z = EXIT.ok ? EXIT.z : v.z + Math.cos(v.heading) * 2;
    if (seat % 2 === 1) {
      x = 2 * v.x - x;
      z = 2 * v.z - z;
    }
    placeFootActor(b, x, z, v.heading + 1.2);
    b.active = true;
    b.car = v;
    b.seatNo = seat;
    b.state = 'dead';
    addActor(game, b);
    const dx = b.x - v.x, dz = b.z - v.z;
    const d = Math.hypot(dx, dz) || 1;
    const push = kind === 'blast' ? 7 : 2;
    setPush((dx / d) * push, (dz / d) * push);
    // (Knocked out by a car driven into theirs: a driving offence, like the wreck itself.)
    driveWreck = !!DRIVE_WRECK[kind];
    damage(game, b, 999, source, kind === 'ram' ? 'bullet' : kind);
    driveWreck = false;
  }
  // An officer on foot died: that seat of his car is empty for good.
  function seatLost(o) {
    const v = o.car;
    if (!v || !v.occ) return;
    const k = o.seatNo;
    if (k >= 0 && v.occ[k] > 0) v.occ[k] = 0;
    else for (let i = 0; i < v.occ.length; i++) if (v.occ[i] > 0) { v.occ[i] = 0; break; }
  }

  function freeOfficerActor(o) {
    releaseSlot(game, o);
    removeActor(game, o);
    o.active = false;
    if (o.car) o.car.officers = Math.max(0, (o.car.officers || 0) - 1);
    o.car = null;
    if (o.mesh) o.mesh.visible = false;
  }

  function thinkOfficer(o) {
    const p = game.player;
    const dx = p.x - o.x, dz = p.z - o.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < sightNow && (p.y || 0) < 6) {
      const r = losRay(game, o.x, o.z, p.x, p.z);
      if (r >= 0) o.los = r === 1;
    } else o.los = false;
    if (o.los) {
      o.lastSeen = 0;
      o.seenX = p.x;
      o.seenZ = p.z;
    }
    const v = o.car;
    // The player driving off: back to the car at once (no catching a car on
    // foot; they came back once it was 30 m off at 8 m/s and the cars stood
    // 20 s behind a player long gone, C3 round 3).
    // (Or the player in a car 45 m off, moving or not: officers walked 80 m
    // after a car held at a light while their car stood in the junction and
    // the other units queued behind it for 30 s, C3 round 4.)
    const fast = p.vehicle && ((Math.abs(p.vehicle.speed) > 4 && d > 15) || d > 45);
    // Heat 1 with the player on foot: they walk up to make the arrest
    // (the on-foot rule, C3), no shots.
    const arrest = heat.level === 1 && !p.vehicle;
    // The player stopped or on foot, holding fire: they close in (owner,
    // phone: "cops don't really chase you once you stop or get out"; they
    // stood 9 m off at heat 2 and 14 m off at heat 3 and up for good). On
    // foot they run the player down for the catch (core/heat.js
    // updateCatch: an officer within reach); at a stopped car they stand
    // round it at SURROUND m (at 3 stars and up once it has stood
    // SURROUND_AFTER s: they stand 14 m off a car held at a light).
    const giveUp = !surrenderNow ? 0 : p.vehicle ? 1 : 2;
    if (heat.level < 1 || (heat.level < 2 && !arrest && !giveUp) || !playerUp(game) || fast || d > 90 || !v || v.removed) o.state = 'return';
    if (o.state === 'return') {
      o.shooting = false;
      releaseSlot(game, o);
      if (!v || v.removed) {
        o.moveV = 0;
        return;
      }
      o.tx = v.x;
      o.tz = v.z;
      o.moveV = 5.5;
      return;
    }
    const want = arrest || giveUp === 2 ? 2 : heat.level < 3 ? 9 : giveUp && surrenderT >= SURROUND_AFTER ? SURROUND : 14;
    if (giveUp === 2 && d > 1.5) {
      // On foot: straight at the player at a run, a step faster than the
      // player's sprint, where they are (or were last seen).
      o.tx = o.los || o.lastSeen >= 5 ? p.x : o.seenX;
      o.tz = o.los || o.lastSeen >= 5 ? p.z : o.seenZ;
      o.moveV = d > 4 ? TACKLE_RUN : 3;
    } else if (!o.los || d > want + 4) {
      o.tx = o.lastSeen < 5 ? o.seenX : p.x;
      o.tz = o.lastSeen < 5 ? o.seenZ : p.z;
      // At a run from farther off (a car held in a queue 80 m short).
      o.moveV = d > 30 ? 5.5 : 4.2;
    } else if (d < want - 3) {
      o.tx = o.x - (dx / d) * 3;
      o.tz = o.z - (dz / d) * 3;
      o.moveV = 2;
    } else if (d > want && !o.shooting) {
      // In sight inside the slack: on to the wanted distance at a walk
      // between bursts (on open ground, the beach lawn, they used to stop
      // at the first step inside 13 m and never came nearer).
      o.tx = p.x;
      o.tz = p.z;
      o.moveV = 2;
    } else o.moveV = 0;
    const w = WEAPONS[o.arms.weapon];
    // No shots at heat 1, nor up close while running a player down.
    const noShots = arrest || heat.level < 2 || (giveUp === 2 && d < TACKLE_HOLD);
    if (noShots && o.shooting) endOfficerBurst(o);
    if (!noShots && !o.shooting && o.los && d < w.range && o.burstCool <= 0 && takeSlot(game, o, game.time, 3)) {
      o.shooting = true;
      o.burst = 3 + Math.floor(orng.next() * 3);
    }
  }

  function stepOfficer(o, dt) {
    if (o.lastSeen < 99) o.lastSeen += dt;
    if (o.burstCool > 0) o.burstCool -= dt;
    if (o.life !== 'ok') {
      o.shooting = false;
      o.aimT = 0;
      releaseSlot(game, o);
      o.px = o.x;
      o.pz = o.z;
      if (o.fade >= 1) freeOfficerActor(o);
      return;
    }
    o.think -= dt;
    if (o.think <= 0) {
      o.think += OFFICER_THINK;
      thinkOfficer(o);
    }
    stepFoot(game, o, dt);
    const p = game.player;
    if (o.state === 'return') {
      const v = o.car;
      // Back in: at the door, stuck, or after RETURN_MAX s of walking round
      // something (a fence between him and the car kept both there for good).
      o.retT = (o.retT || 0) + dt;
      if (!v || v.removed || Math.hypot(v.x - o.x, v.z - o.z) < (v.radius || 2) * 0.7 + 1.3 || o.stuckT > 3 || o.retT > RETURN_MAX) freeOfficerActor(o);
      else if (o.moving) faceToward(o, o.x + o.vx, o.z + o.vz, dt);
      return;
    }
    if (o.los) {
      o.aimT += dt;
      faceToward(o, p.x, p.z, dt, 12);
      if (o.los) officerSees = true;
    } else {
      o.aimT = 0;
      if (o.moving) faceToward(o, o.x + o.vx, o.z + o.vz, dt);
    }
    if (o.shooting) {
      const d = Math.hypot(p.x - o.x, p.z - o.z);
      if (!o.los || !playerUp(game)) {
        if (o.lastSeen > 0.6) endOfficerBurst(o);
      } else if (!o.arms.reloading) {
        const w = WEAPONS[o.arms.weapon];
        const r = aiShoot(game, o, hitChance(d, w.range, playerSpeedOf(game), o.aimT), orng, null, null);
        if (r) {
          stats.officerShots++;
          if (r === 2) stats.officerHits++;
          if (--o.burst <= 0) endOfficerBurst(o);
        }
      } else endOfficerBurst(o);
    }
  }
  function endOfficerBurst(o) {
    o.shooting = false;
    o.burst = 0;
    o.burstCool = 0.9 + orng.next() * 1.1;
    releaseSlot(game, o);
  }

  function clearOfficers() {
    for (let i = 0; i < bodies.length; i++) if (bodies[i].active) releaseBody(bodies[i]);
    for (let i = 0; i < officers.length; i++) if (officers[i].active) freeOfficerActor(officers[i]);
  }

  // --- Cars. ---
  function release(v) {
    v.ai = null;
    v.cop = null;
    v.police = false;
    v.siren = false;
    v.occ = null;
    v.occDown = null;
    v.role = null;
    v.controls = null;
    if (v.driver !== 'player') v.driver = null;
    if (v.mesh) setVehicleLights(v.mesh, { brake: false, siren: false, time: game.time });
  }

  function dropOfficersOf(v) {
    for (let i = 0; i < officers.length; i++) if (officers[i].active && officers[i].car === v) officers[i].car = null;
  }

  // Is the car's middle or a corner (0.3 m in) off the roadway?
  function bodyOff(v) {
    const sf = city.surfaceAt;
    if (typeof sf !== 'function') return false;
    if (sf(v.x, v.z) !== 1) return true;
    const ch = Math.cos(v.heading), sh = Math.sin(v.heading), hl = v.spec.length / 2 - 0.3, hw = v.spec.width / 2 - 0.3;
    for (let k = 0; k < 4; k++) {
      const al = k & 1 ? hl : -hl, la = k & 2 ? hw : -hw;
      if (sf(v.x + ch * al - sh * la, v.z + sh * al + ch * la) !== 1) return true;
    }
    return false;
  }

  // Out of the player's picture (core/viewcheck.js, the rule traffic and
  // parked cars keep): a unit is only taken away where nobody sees it go
  // (2026-12-10: a passed roadblock's two cars vanished 10 to 20 m off).
  function unseen(v) {
    const col = game.collision;
    return !seenClear(game, v.x, v.z, col && col.lineClear ? col.lineClear : null, 4);
  }
  function despawn(i) {
    const v = cars[i];
    dropOfficersOf(v);
    game.removeVehicle(v);
    v.ai = null;
    v.cop = null;
    v.siren = false;
    cars.splice(i, 1);
  }

  function toChase(v) {
    if (!v.cop) v.cop = createCop(city, game.rng);
    v.cop.state = 0;
    v.ai = v.cop;
    v.driver = v.cop;
    v.role = 'chase';
    v.siren = true;
  }

  function toLeave(v) {
    const dr = createDriver(city, game.rng); // attaches to the nearest lane
    v.ai = dr;
    v.driver = dr;
    v.role = 'leave';
    v.siren = false;
    v.leaveTime = 0;
    if (v.cop) v.cop.ram = false;
  }

  // Let go after an arrest, close to where it happened: at the nearest open
  // safehouse only when it is within HOME_NEAR m (in a car: its car start by
  // the bays; on foot: its door), else at a curbside spot nearby, clear of
  // the police. Never across the map back to the start. The car comes
  // along. Not during a story mission: its retry puts the player at the
  // checkpoint (systems/story.js). True when the player was moved.
  function releaseAfterBust() {
    const p = game.player, pv = p.vehicle, w = p.walker;
    lastBust.home = false;
    if (game.story && game.story.active) return false;
    const col = game.collision;
    let x = p.x, z = p.z, h = pv ? pv.heading : p.heading || 0, found = false;
    if (game.homeSpot && game.homeSpot(bustHome, p.x, p.z) && Math.hypot(bustHome.x - p.x, bustHome.z - p.z) <= HOME_NEAR) {
      const car = !!pv && Number.isFinite(bustHome.sx) && Number.isFinite(bustHome.sz);
      x = car ? bustHome.sx : bustHome.x;
      z = car ? bustHome.sz : bustHome.z;
      h = car ? bustHome.sh : bustHome.heading;
      found = lastBust.home = true;
    } else if (game.combat && game.combat.respawnSpot) {
      game.combat.respawnSpot(p.x, p.z, bustSpot);
      x = bustSpot.x; z = bustSpot.z;
      found = true;
      // In a car: the curb lane of a street at that corner, half way along it, pointed its way.
      const at = pv && city.streetAt ? city.streetAt(x, z, bustStreet) : null;
      const e = at && at.edge >= 0 ? city.edges[at.edge] : null;
      if (e && city.nodes[e.a] && city.nodes[e.b]) {
        const a = city.nodes[e.a], b = city.nodes[e.b], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const ux = (b.x - a.x) / l, uz = (b.z - a.z) / l;
        const o = edgeLaneOffset(e, lanesPerDirection(e, true) - 1, true);
        x = (a.x + b.x) / 2 - uz * o;
        z = (a.z + b.z) / 2 + ux * o;
        h = Math.atan2(uz, ux);
      }
    }
    if (!found) return false;
    if (pv) {
      // A legal road spot at or beside it (the start lane may hold a car).
      if (game.traffic && game.traffic.clearNear) game.traffic.clearNear(x, z, 12);
      findRespawnSpot(city, col, x, z, pv.kind === 'boat' ? 'boat' : 'car', bustSpot, 60);
      if (bustSpot.ok) { x = bustSpot.x; z = bustSpot.z; }
      pv.x = pv.px = x; pv.z = pv.pz = z; pv.heading = pv.pheading = h;
      pv.vx = pv.vz = 0; pv.speed = 0; pv.yawRate = 0;
      pv.throttle = pv.brake = 0;
      pv.asleep = false;
      pv.meshDirty = true;
    } else if (w) {
      w.x = w.px = x; w.z = w.pz = z; w.heading = w.pheading = h;
      w.vx = w.vz = 0;
      if (w.speed !== undefined) w.speed = 0;
    }
    p.x = x; p.z = z; p.heading = h;
    if (game.snapCam) game.snapCam();
    return true;
  }

  // Pulled over at 1 or 2 stars: the player chooses (core/heat.js "The stop").
  // With a panel the game pauses until a button is pressed; else the
  // automatic choice (sys.autoStop, 'stay' when unset) is taken now.
  const stopFine = () => {
    const wal = game.wallet;
    return stopDeal(STOP_STAY, heat.record > 0, 0, wal ? wal.balance : 0).fine;
  };
  function caughtStop() {
    heat.bust = 0;
    // A staged star (a mission holds the ceiling at one, as the cold open does): no card,
    // the stop only takes the star, as before, and is no mark on the record.
    const staged = heat.ceiling <= 1;
    const auto = staged ? STOP_STAY : sys.autoStop;
    if (staged) heat.record = 0;
    if (!auto && stopPrompt) {
      const wal = game.wallet;
      stopPrompt.show(stopFine(), wal ? wal.balance : 0, !game.player.vehicle);
      if (stopPrompt.isOpen()) {
        stopOpen = true;
        stopPaused = !game.paused;
        game.paused = true;
        if (ev && ev.emit) ev.emit('stopChoice', heat.level);
        return;
      }
    }
    stopOpen = true;
    chooseStop(auto || STOP_STAY);
  }
  // The player's pick. Returns true when it was taken.
  function chooseStop(choice) {
    if (!stopOpen) return false;
    if (choice !== STOP_STAY && choice !== STOP_TALK && choice !== STOP_RUN) return false;
    stopOpen = false;
    if (stopPrompt && stopPrompt.isOpen()) stopPrompt.hide();
    if (stopPaused) game.paused = false;
    stopPaused = false;
    const level = heat.level, repeat = heat.record > 0;
    lastStop.level = level; lastStop.choice = choice; lastStop.repeat = repeat; lastStop.time = game.time || 0;
    lastStop.fine = 0; lastStop.ok = true;
    if (choice === STOP_RUN) {
      // Driving off: a pursuit, and the meter cannot fill for REPRIEVE s.
      heat.bust = 0;
      heat.reprieve = REPRIEVE;
      heat.ran = true;
      bustPeak = 0;
      const to = Math.min(FLEE_TO, heat.ceiling);
      if (heat.level < to) {
        heat.level = to;
        heat.unseen = 0;
        heat.cooldown = 0;
        for (let i = 0; i < cars.length; i++) if (cars[i].role === 'patrol') toChase(cars[i]);
      }
      if (game.hud && game.hud.toast) game.hud.toast(FLED_LINE, 2.5, 'police');
      if (ev && ev.emit) ev.emit('policeStop', lastStop);
      return true;
    }
    const wal = game.wallet;
    const deal = stopDeal(choice, repeat, orng.next(), wal ? wal.balance : 0);
    let fine = deal.fine;
    if (fine > 0 && !(wal && wal.spendPoints && wal.spendPoints(fine, 'Police ticket'))) fine = 0;
    lastStop.fine = fine; lastStop.ok = deal.ok;
    resetHeat(heat, 6);
    if (heat.ceiling > 1) heat.record = RECORD_S;
    if (game.hud && game.hud.toast) game.hud.toast(fine === deal.fine ? deal.line : 'Pulled over! Off with a warning.', 3, 'police');
    if (ev && ev.emit) {
      ev.emit('fail', 'Pulled over');
      ev.emit('busted', 'warning');
      ev.emit('policeStop', lastStop);
      ev.emit('progress');
    }
    endChase();
    return true;
  }

  // Caught at 4 stars and up: the player chooses (core/heat.js BAIL_POINTS).
  // With a panel, the game pauses until a button is pressed; else the
  // automatic choice (sys.autoBust, 'jail' when unset) is taken now.
  function caughtArrest() {
    heat.bust = 0;
    const auto = sys.autoBust;
    if (!auto && bustPrompt) {
      const wal = game.wallet;
      bustPrompt.show(BAIL_POINTS, wal ? wal.balance : 0, lawyerOffered());
      if (bustPrompt.isOpen()) {
        bustOpen = true;
        bustPaused = !game.paused;
        game.paused = true;
        if (ev && ev.emit) ev.emit('bustChoice', heat.level);
        return;
      }
    }
    bustOpen = true;
    if (!chooseBust(auto || 'jail')) chooseBust('jail'); // can't pay: jail
  }
  // The lawyer (D 2026-12-30: a video at the moment of need): one optional video clears the
  // stars like a payoff, without the points. The game is already held still by the prompt.
  const LAW = { left: 0, waitS: 0 };
  const lawyerOffered = () => videosOn(game) && adLeft(game, 'lawyer', LAW).left > 0;
  function callLawyer() {
    if (!bustOpen || lawyerBusy || !lawyerOffered()) return false;
    lawyerBusy = true;
    if (bustPrompt && bustPrompt.isOpen()) bustPrompt.hide();
    const ledger = game.adLedger || (game.adLedger = createRewardLedger());
    let won = false;
    watchForReward(ledger, game.ads, 'lawyer', () => { won = true; }, !!game.testMode, adOpts(game)).then((r) => {
      lawyerBusy = false;
      if (!bustOpen) return; // settled another way meanwhile
      if (won) {
        bustOpen = false;
        if (bustPaused) game.paused = false;
        bustPaused = false;
        walkFree();
        return;
      }
      // Closed early or no video: the same choice again, nothing given, nothing charged.
      const wal = game.wallet;
      if (bustPrompt) bustPrompt.show(BAIL_POINTS, wal ? wal.balance : 0, lawyerOffered(), r === AD_CANCELED ? 'Video closed early: nothing given. Your call.' : 'No video right now. Your call.');
      if (!bustPrompt || !bustPrompt.isOpen()) chooseBust('jail');
    });
    return true;
  }
  // The stars clear at no charge (the lawyer's video).
  function walkFree() {
    const level = heat.level;
    resetHeat(heat, 6);
    endChase();
    if (game.hud && game.hud.toast) game.hud.toast('Your lawyer got you off. Stars cleared.', 3, 'police');
    noteBust(level, 0, false, false, 'pay');
    if (ev && ev.emit) {
      ev.emit('policeBusted', lastBust);
      ev.emit('progress');
    }
  }
  // The player's pick. Returns true when it was taken.
  function chooseBust(choice) {
    if (!bustOpen) return false;
    if (choice === 'pay' && !(game.wallet && canPayBail(game.wallet.balance))) return false;
    if (choice === 'video') return callLawyer();
    if (choice !== 'pay' && choice !== 'jail' && choice !== 'fight') return false;
    bustOpen = false;
    if (bustPrompt && bustPrompt.isOpen()) bustPrompt.hide();
    if (bustPaused) game.paused = false;
    bustPaused = false;
    if (choice === 'pay') payOff();
    else if (choice === 'fight') fightOn();
    else arrest(ev);
    return true;
  }
  // Paid off: the points go, the stars clear, the player stays put with the
  // car, and a mission in progress carries on (no 'busted' event).
  function payOff() {
    const level = heat.level;
    if (!game.wallet.spendPoints(BAIL_POINTS, 'Police payoff')) { arrest(ev); return; }
    resetHeat(heat, 6);
    endChase();
    if (game.hud && game.hud.toast) game.hud.toast('Paid ' + BAIL_POINTS + ' points. Stars cleared.', 3, 'police');
    noteBust(level, BAIL_POINTS, false, false, 'pay');
    if (ev && ev.emit) {
      ev.emit('policePaid', BAIL_POINTS);
      ev.emit('policeBusted', lastBust);
      ev.emit('progress');
    }
  }
  // Keep fighting: the stars stay and the meter cannot fill for REPRIEVE s.
  function fightOn() {
    heat.bust = 0;
    heat.reprieve = REPRIEVE;
    bustPeak = 0;
    if (game.hud && game.hud.toast) game.hud.toast('Break free! Get moving!', 2.5, 'police');
    noteBust(heat.level, 0, false, false, 'fight');
    if (ev && ev.emit) ev.emit('policeBusted', lastBust);
  }
  function noteBust(level, fine, moved, card, choice) {
    lastBust.level = level; lastBust.fine = fine; lastBust.moved = moved; lastBust.card = card;
    lastBust.time = game.time || 0; lastBust.choice = choice;
  }

  // Jail: free, the old reset. The stars clear, a card (or a line when no
  // card can show), and the player is let go nearby. A mission in progress
  // takes its retry path on the 'busted' event.
  function arrest(ev) {
    const level = heat.level;
    const fine = 0;
    resetHeat(heat, 6);
    if (ev && ev.emit) {
      ev.emit('fail', 'Busted');
      ev.emit('busted', 'arrest');
    }
    endChase();
    const moved = releaseAfterBust();
    BUST_CARD.lines[1] = 'Stars cleared.';
    BUST_CARD.lines[2] = moved ? (lastBust.home ? 'Let out at home.' : 'Let out down the road.') : '';
    const card = !!(game.story && game.story.showCard && game.story.showCard(BUST_CARD));
    if (!card && game.hud && game.hud.toast) game.hud.toast('Busted! A night in jail.', 3, 'police');
    noteBust(level, fine, moved, card, 'jail');
    if (ev && ev.emit) {
      ev.emit('policeBusted', lastBust);
      ev.emit('progress');
    }
  }

  function endChase() {
    // Cars waiting for officers on foot leave once they are back in.
    for (let i = 0; i < cars.length; i++) if (cars[i].role !== 'leave' && !cars[i].officers) toLeave(cars[i]);
    patrolDelay = PATROL_DELAY;
    heat.lull = LULL; // left alone for a while (core/heat.js "The stop")
  }

  const nearIds = [];
  function refreshNear(px, pz) {
    near.length = 0;
    const ids = city.edgesNear ? city.edgesNear(px, pz, CHASE_MAX, nearIds).sort(byId) : null;
    const n = ids ? ids.length : city.edges.length;
    for (let j = 0; j < n; j++) {
      const i = ids ? ids[j] : j;
      const e = city.edges[i];
      if (e.causeway) continue;
      const a = city.nodes[e.a], b = city.nodes[e.b];
      const d = segDist(city, e, px, pz);
      const far = Math.max(Math.hypot(a.x - px, a.z - pz), Math.hypot(b.x - px, b.z - pz));
      if (d < CHASE_MAX && far > SPAWN_NEAR) near.push(i);
    }
  }

  function spotClear(qx, qz, r) {
    const vs = game.vehicles;
    for (let i = 0; i < vs.length; i++) {
      const o = vs[i];
      if ((o.y || 0) > 5) continue;
      // (A moving car by how far it goes in 2 s too: traffic ran into roadblocks
      // placed in front of it, C3 round 4.)
      const rr = r + 2 * Math.min(15, Math.abs(o.speed || 0));
      if ((o.x - qx) * (o.x - qx) + (o.z - qz) * (o.z - qz) < rr * rr) return false;
    }
    return true;
  }

  function trySpawn(role, unit = 'police') {
    if (!near.length) return null;
    const p = game.player, rng = srng, col = game.collision, pv0 = p.vehicle;
    let best = -Infinity, be = -1, bf = -1, bd = 0, bl = 0;
    for (let k = 0; k < (role === 'chase' ? 28 : 10); k++) {
      const e = city.edges[near[rng.int(0, near.length - 1)]];
      let from = rng.next() < 0.5 ? e.a : e.b;
      if (!canDrive(e, from)) from = otherEnd(e, from); // a one-way its way
      // A chase car faces the player where the street lets it (no loop
      // round the block first).
      if (role === 'chase' && canDrive(e, otherEnd(e, from))) {
        const F = city.nodes[from], T = city.nodes[otherEnd(e, from)];
        if ((T.x - F.x) * (p.x - F.x) + (T.z - F.z) * (p.z - F.z) < 0) from = otherEnd(e, from);
      }
      const to = otherEnd(e, from);
      const d0 = extAt(city.nodes[from], e) + 10, d1 = e.length - extAt(city.nodes[to], e) - 15;
      if (d1 <= d0) continue;
      const d = rng.range(d0, d1);
      const lane = rng.int(0, lanesFrom(e, from) - 1);
      drawnLanePoint(city, e, from, d, lane, LP);
      const qx = LP.x, qz = LP.z;
      const dist = Math.hypot(qx - p.x, qz - p.z);
      if (role === 'chase' ? dist < CHASE_MIN || dist > CHASE_MAX : dist < SPAWN_MIN || dist > SPAWN_MAX) continue;
      if (!spotClear(qx, qz, CLEARANCE)) continue;
      const hidden = col && col.lineClear ? !col.lineClear(p.x, p.z, qx, qz) : false;
      // A chase car in the player's sight only far off.
      if (role === 'chase' && !hidden && dist < CHASE_SEEN_MIN) continue;
      // A patrol car never turns up in the player's picture (owner
      // 2026-12-10: cars "glitching in and out of frame", core/viewcheck.js).
      if (role !== 'chase' && seenClear(game, qx, qz, col && col.lineClear ? col.lineClear : null, 3)) continue;
      const toward = (Math.cos(LP.heading) * (p.x - qx) + Math.sin(LP.heading) * (p.z - qz)) / dist;
      // A chase car comes from ahead of a moving player where it can.
      let ahead = 0;
      if (role === 'chase' && pv0) {
        const ps = Math.hypot(pv0.vx || 0, pv0.vz || 0);
        if (ps > 3) ahead = ((qx - p.x) * pv0.vx + (qz - p.z) * pv0.vz) / (ps * dist);
      }
      // ... and from where the road leads to the player (way length over
      // straight distance: a one-way grid can make 150 m into 400).
      // (The length of the way decides: 100 m of it weighs as much as being
      // out of sight. No way found: as 600 m.)
      let way = 0;
      if (role === 'chase') {
        const to1 = otherEnd(e, from);
        TV.x = pv0 ? pv0.vx || 0 : 0;
        TV.z = pv0 ? pv0.vz || 0 : 0;
        way = routeFirst(city, to1, e.id, p.x, p.z) >= 0 ? Math.min(600, routeCost + e.length - d) : 600;
      }
      const score = (hidden ? 2 : 0) + (role === 'chase' ? toward * 0.5 + ahead - way / 50 : 0) + rng.next() * 0.3;
      if (score > best) {
        best = score;
        be = e.id; bf = from; bd = d; bl = lane;
      }
    }
    if (be < 0 || !takeSpawn(game)) return null;
    return putUnit(be, bf, bd, bl, role, unit);
  }
  // A unit put down on edge `be`, leaving node `bf`, `bd` m along, in lane `bl`.
  function putUnit(be, bf, bd, bl, role, unit) {
    const p = game.player;
    const e = city.edges[be];
    drawnLanePoint(city, e, bf, bd, bl, LP);
    const uspec = unit === 'swat' ? SWAT_SPEC : unit === 'military' ? MILITARY_SPEC : null;
    const v = createVehicle(uspec ? uspec.id : 'police', LP.x, LP.z, LP.heading, uspec ? null : game.rng);
    if (uspec) {
      v.spec = uspec;
      v.color = uspec.colors[0];
      v.health = uspec.health;
    }
    v.unit = unit;
    v.police = true;
    v.controls = { steer: 0, throttle: 0, brake: 0, handbrake: false };
    v.asleep = false;
    v.officers = 0;
    v.outCool = 0;
    crewUp(v);
    let v0;
    if (role === 'chase') {
      toChase(v);
      // On the lane it was placed on (the nearest center line can be the
      // cross street or the other half of a pair: a U-turn at once).
      const cop = v.cop;
      cop.e = be;
      cop.f = bf;
      cop.t = otherEnd(e, bf);
      cop.n1 = nextToward(city, be, cop.t, p.x, p.z);
      cop.n2 = nextToward(city, cop.n1, otherEnd(city.edges[cop.n1], cop.t), p.x, p.z);
      cop.lane = bl;
      cop.state = ROAD;
      v0 = rulesFor(heat.level).launch;
      // No faster than it can stop behind a car ahead in its lane (cars that
      // arrived at 12 to 21 m/s ran into the back of a queue, C3 round 4).
      const ch0 = Math.cos(v.heading), sh0 = Math.sin(v.heading), vs = game.vehicles;
      for (let i = 0; i < vs.length; i++) {
        const o = vs[i];
        if (o === v || (o.y || 0) > 5) continue;
        const lx = (o.x - v.x) * ch0 + (o.z - v.z) * sh0, ly = -(o.x - v.x) * sh0 + (o.z - v.z) * ch0;
        if (lx > 0 && lx < 60 && Math.abs(ly) < 2.6) v0 = Math.min(v0, Math.sqrt(2 * 5 * Math.max(0, lx - 7)));
      }
    } else {
      const dr = createDriver(city, game.rng);
      placeDriver(dr, v, be, bf, bd, bl);
      v.ai = dr;
      v.driver = dr;
      v.role = 'patrol';
      v.siren = false;
      v0 = (e.avenue ? LANE_SPEED.avenue : LANE_SPEED.street) * 0.9;
    }
    v.vx = Math.cos(v.heading) * v0;
    v.vz = Math.sin(v.heading) * v0;
    v.speed = v0;
    game.addVehicle(v);
    cars.push(v);
    return v;
  }

  // A chase car sent from a given street (a mission's own police: the cold
  // open's getaway lap, systems/storyslice.js): on the edge nearest (x, z)
  // within 30 m, facing the player where the street lets it. Only while the
  // spot is out of the player's sight and clear, and within the spawn gate.
  // Returns the car, or null (the ordinary dispatch still sends its own).
  const sendIds = [];
  function sendUnit(x, z) {
    const p = game.player;
    if (!p || typeof city.edgesNear !== 'function') return null;
    const ids = city.edgesNear(x, z, 30, sendIds);
    let be = -1, bd2 = 30 * 30, bt = 0;
    for (let j = 0; j < ids.length; j++) {
      const e = city.edges[ids[j]];
      if (e.ped || e.length < 45) continue; // (a stub between two junctions has no room to start on)
      const a = city.nodes[e.a];
      const t = Math.max(0, Math.min(e.length, (x - a.x) * e.ux + (z - a.z) * e.uz));
      const dx = a.x + e.ux * t - x, dz = a.z + e.uz * t - z;
      if (dx * dx + dz * dz < bd2) { bd2 = dx * dx + dz * dz; be = e.id; bt = t; }
    }
    if (be < 0) return null;
    const e = city.edges[be];
    let from = e.a;
    if (!canDrive(e, from)) from = e.b;
    else if (canDrive(e, e.b)) {
      const F = city.nodes[e.a], T = city.nodes[e.b];
      if ((T.x - F.x) * (p.x - F.x) + (T.z - F.z) * (p.z - F.z) < 0) from = e.b;
    }
    const to = otherEnd(e, from);
    const d0 = extAt(city.nodes[from], e) + 10, d1 = e.length - extAt(city.nodes[to], e) - 15;
    if (d1 <= d0) return null;
    const d = Math.max(d0, Math.min(d1, from === e.a ? bt : e.length - bt));
    drawnLanePoint(city, e, from, d, 0, LP);
    if (!spotClear(LP.x, LP.z, CLEARANCE)) return null;
    const col = game.collision;
    if (seenClear(game, LP.x, LP.z, col && col.lineClear ? col.lineClear : null, 3)) return null;
    if (!takeSpawn(game)) return null;
    return putUnit(be, from, d, 0, 'chase', 'police');
  }

  // Two stars and up: two cars parked across a road the player is heading for.
  const blockIds = [];
  let blockE = -1, blockT = 0;
  function tryRoadblock() {
    const p = game.player, pv = p.vehicle;
    if (!pv || pv.kind !== 'car') return false;
    const sp = Math.hypot(pv.vx || 0, pv.vz || 0);
    if (sp < 5) return false;
    const fx = pv.vx / sp, fz = pv.vz / sp;
    const nodes = city.nodes, col = game.collision;
    // The road nearest to a point ~140 m ahead (any edge, however long).
    let ux = 1, uz = 0, found = false;
    for (let tries = 0; tries < 3 && !found; tries++) {
      const ahead = 140 + (tries === 1 ? -30 : tries === 2 ? 40 : 0);
      const qx = p.x + fx * ahead, qz = p.z + fz * ahead;
      let bd = 25, be = -1;
      // Only the roads near that point (the edge grid on a real map; ids
      // ascending, so ties go the way a full scan would).
      const ids = city.edgesNear ? city.edgesNear(qx, qz, bd, blockIds).sort(byId) : null;
      const ne = ids ? ids.length : city.edges.length;
      for (let j = 0; j < ne; j++) {
        const i = ids ? ids[j] : j;
        const e = city.edges[i];
        if (e.causeway) continue;
        const d = segDist(city, e, qx, qz);
        if (d < bd) {
          bd = d;
          be = i;
        }
      }
      if (be < 0) continue;
      const e = city.edges[be];
      const a = nodes[e.a], b = nodes[e.b];
      ux = (b.x - a.x) / e.length;
      uz = (b.z - a.z) / e.length;
      const lo = extAt(a, e) + 6, hi = e.length - extAt(b, e) - 6;
      if (hi <= lo) continue;
      const t = clamp((qx - a.x) * ux + (qz - a.z) * uz, lo, hi);
      const cx = a.x + ux * t, cz = a.z + uz * t;
      const dx = cx - p.x, dz = cz - p.z, d = Math.sqrt(dx * dx + dz * dz);
      if (d < BLOCK_MIN || d > BLOCK_MAX || (dx * fx + dz * fz) / d < 0.75) continue;
      if (col && col.lineClear && col.lineClear(p.x, p.z, cx, cz) && d < 120) continue; // too obvious
      blockE = be;
      blockT = t;
      found = true;
    }
    if (!found) {
      stats.blockFail = 'no road ahead';
      return false;
    }
    // Across the drawn lanes the player is coming down (not the median or
    // the sidewalk; the two cars side by side, never on each other).
    if (!placeBlock(city, city.edges[blockE], blockT, fx * ux + fz * uz >= 0, VEHICLE_SPECS.police)) {
      stats.blockFail = 'no room';
      return false;
    }
    for (let k = 0; k < 2; k++) {
      const x = BLK[3 * k], z = BLK[3 * k + 1];
      if (col && col.resolveCircle(x, z, 1.2, 0).hit) {
        stats.blockFail = 'wall';
        return false;
      }
      if (!spotClear(x, z, 7)) {
        stats.blockFail = 'cars';
        return false;
      }
    }
    if (!takeSpawn(game, 2)) {
      stats.blockFail = 'spawn gate';
      return false;
    }
    blockSeq++;
    for (let k = 0; k < 2; k++) {
      const v = createVehicle('police', BLK[3 * k], BLK[3 * k + 1], BLK[3 * k + 2], game.rng);
      v.police = true;
      v.role = 'block';
      v.blockId = blockSeq;
      v.siren = true;
      v.asleep = false;
      v.officers = 0;
      v.outCool = 0;
      crewUp(v);
      v.cop = createCop(city, game.rng);
      v.ai = v.cop;
      v.driver = v.cop;
      v.controls = { steer: 0, throttle: 0, brake: 0, handbrake: true };
      game.addVehicle(v);
      cars.push(v);
    }
    holdSpots();
    stats.roadblocks++;
    return true;
  }

  // The parked-car spots under a roadblock are taken while it stands: the
  // parked cars appear round the player as it comes (src/systems/parked.js
  // checks no other car), and one came up inside a roadblock car (C3 round 5).
  const heldSpots = []; // [spot, x, z] of the spots this system marked taken
  const spotIds = [];
  function parkedSys() {
    return game.systems ? game.systems.find((q) => q && q.name === 'parked') : null;
  }
  function holdSpots() {
    const ps = parkedSys();
    if (!ps || !ps.spots || !ps.spotsNear) return;
    for (let k = 0; k < 2; k++) {
      const x = BLK[3 * k], z = BLK[3 * k + 1];
      ps.spotsNear(x, z, 8, spotIds);
      for (let j = 0; j < spotIds.length; j++) {
        const s = ps.spots[spotIds[j]];
        if (s.used || s.vehicle || Math.hypot(s.x - x, s.z - z) > 7) continue;
        s.used = true;
        heldSpots.push(s, x, z);
      }
    }
  }
  // Each second: a spot is given back once no roadblock car stands within
  // 8 m of where it was placed.
  function releaseSpots() {
    for (let j = heldSpots.length - 3; j >= 0; j -= 3) {
      const x = heldSpots[j + 1], z = heldSpots[j + 2];
      let keep = false;
      for (let i = 0; i < cars.length && !keep; i++) {
        const c = cars[i];
        if ((c.role === 'block' || c.role === 'blockOut') && Math.abs(c.x - x) < 8 && Math.abs(c.z - z) < 8) keep = true;
      }
      if (!keep) {
        heldSpots[j].used = false;
        heldSpots.splice(j, 3);
      }
    }
  }

  // The on-foot rule: the player on foot more than FOOT_LANE m from any lane
  // (a lawn, the beach, a lot): the nearest chase car pulls over in the curb
  // lane at the roadway point closest to the player and two officers walk
  // the rest (before, cars circled the block for good and nobody came).
  // park: the lane point (edge, from node, meters along, lane) and how far
  // the player is from it.
  const park = { ok: false, e: -1, f: -1, d: 0, lane: 0, x: 0, z: 0, heading: 0, far: 0 };
  const parkTarget = { x: 0, z: 0, vx: 0, vz: 0, heading: 0, y: 0, spec: null };
  let parkTimer = 0;
  function findPark(px, pz) {
    park.ok = false;
    park.far = Infinity;
    const ids = edgesAround(city, px, pz, 60);
    const n = ids ? ids.length : 0;
    for (let j = 0; j < n; j++) {
      const e = city.edges[ids[j]];
      if (e.ped || e.causeway || e.bridge || (e.width > 0 && e.width < NARROW)) continue;
      for (let k = 0; k < 2; k++) {
        const from = k ? e.b : e.a, to = k ? e.a : e.b;
        if (!canDrive(e, from)) continue;
        const F = city.nodes[from], T = city.nodes[to];
        const ux = (T.x - F.x) / e.length, uz = (T.z - F.z) / e.length;
        const lo = mouthAt(city, e, from) + 6, hi = e.length - mouthAt(city, e, to) - 8;
        if (hi <= lo) continue;
        const d = clamp((px - F.x) * ux + (pz - F.z) * uz, lo, hi);
        const nl = lanesFrom(e, from);
        for (let q = 0; q < 2; q++) {
          const lane = q ? nl - 1 : 0;
          if (q && lane === 0) break;
          drawnLanePoint(city, e, from, d, lane, LP);
          const dist = Math.hypot(LP.x - px, LP.z - pz);
          if (dist < park.far) {
            park.ok = true;
            park.far = dist;
            park.e = e.id; park.f = from; park.d = d; park.lane = lane;
            park.x = LP.x; park.z = LP.z; park.heading = LP.heading;
          }
        }
      }
    }
  }

  function playerTarget() {
    const p = game.player;
    if (p.vehicle) return p.vehicle;
    const w = p.walker;
    footTarget.x = p.x;
    footTarget.z = p.z;
    footTarget.vx = w ? w.vx || 0 : 0;
    footTarget.vz = w ? w.vz || 0 : 0;
    footTarget.heading = p.heading || 0;
    footTarget.y = 0;
    return footTarget;
  }

  // The player's own siren and lights: a stolen police car (spec.police), later
  // any emergency vehicle (spec.emergency). The SIREN button (input 'siren')
  // toggles v.siren; the flag drives the lights, the audio loop and the traffic
  // and pedestrians that get out of the way (src/core/yield.js). Off by default,
  // and off again when the player leaves the car.
  const sirenEv = { craft: null, on: false, kind: '' };
  let ownSirenCar = null;
  function stepOwnSiren() {
    const pv = game.player.vehicle;
    const can = !!(pv && pv.kind === 'car' && !pv.wrecked && hasSiren(pv.spec));
    if (ownSirenCar && ownSirenCar !== pv) {
      const old = ownSirenCar;
      ownSirenCar = null;
      if (old.siren) {
        old.siren = false;
        sirenEv.craft = old;
        sirenEv.on = false;
        sirenEv.kind = old.spec ? old.spec.id : '';
        if (ev && ev.emit) ev.emit('siren', sirenEv);
      }
    }
    const input = game.input;
    if (can && input && input.consume && input.consume('siren')) {
      pv.siren = !pv.siren;
      pv.onCall = false;
      ownSirenCar = pv.siren ? pv : null;
      sirenEv.craft = pv;
      sirenEv.on = pv.siren;
      sirenEv.kind = pv.spec.id; // which siren sounds (docs/REVAMP.md 6.11 SIRENS)
      if (ev && ev.emit) ev.emit('siren', sirenEv);
    }
    if (game.touch && game.touch.setSiren) game.touch.setSiren(can, can && !!pv.siren);
  }

  function setSiren(on) {
    if (on !== sirenOn) {
      sirenOn = on;
      if (ev && ev.emit) ev.emit('siren', on);
    }
  }

  const hold = (c) => {
    c.steer = 0;
    c.throttle = 0;
    c.brake = 0;
    c.handbrake = true;
  };

  const sys = {
    name: 'police',
    // The load screen builds the police car, tank and helicopter (game.js).
    warm(n) {
      return warmer.buildNow(game, n);
    },
    heat,
    cars,
    sendUnit,
    // Start (core/quietstart.js): the patrol cars cruising at no heat go. Once at Start, never per step.
    clearPatrols() {
      let n = 0;
      for (let i = cars.length - 1; i >= 0; i--) if (cars[i].role === 'patrol' && heat.level === 0) { despawn(i); n++; }
      return n;
    },
    officers,
    bodies,
    crewUp,
    stats,
    stars: 0,
    pursuers: 0, // active pursuers last step (ground units, roadblock cars, helicopter, tank)
    violentAt: -1, // game.time of the last violence that raised heat (systems/tutorial.js never forgives it)
    hideout: null, // (x, z, speed) => line or '': a safehouse hides the player (systems/safehouses.js)
    lastBust, // the last arrest: { level, fine, moved, home, card, time, choice } (time -1: none yet)
    // The Busted prompt: '' shows it; 'pay', 'jail' or 'fight' answers at once (automation).
    autoBust: typeof navigator !== 'undefined' && navigator.webdriver ? 'jail' : '',
    get bustOpen() { return bustOpen || stopOpen; }, // either prompt (ui/backnav.js: Back makes no choice)
    chooseBust,
    causes,
    lastStop, // the last pull-over: { level, choice, fine, ok, repeat, time } (time -1: none yet)
    // The Pulled over prompt: '' shows it; 'stay', 'talk' or 'run' answers at once (automation).
    autoStop: typeof navigator !== 'undefined' && navigator.webdriver ? STOP_STAY : '',
    get stopOpen() { return stopOpen; },
    chooseStop,
    // While the prompt is open the game stays paused (the pause key cannot run it behind the panel).
    always() {
      if (bustOpen && bustPaused && !game.paused) game.paused = true;
      if (stopOpen && stopPaused && !game.paused) game.paused = true;
    },
    fixedUpdate(dt) {
      beginSpawnStep(game, SPAWNER.police);
      warmer.step(game);
      const p = game.player;
      stepOwnSiren();
      const settings = game.progress && game.progress.settings;
      const enabled = !settings || settings.police !== false;
      enabledNow = enabled;
      if (!enabled) {
        if (wasEnabled) {
          clearOfficers();
          for (let i = cars.length - 1; i >= 0; i--) {
            if (cars[i].driver === 'player' || p.vehicle === cars[i]) {
              release(cars[i]);
              cars.splice(i, 1);
            } else despawn(i);
          }
          // Police helicopters go at once too, the one on the chase and any
          // still flying off (not the player's own).
          const vs = game.vehicles;
          for (let i = vs.length - 1; i >= 0; i--) {
            const a = vs[i];
            if (a && a.kind === 'heli' && a.police && a.pilot && a.driver === 'ai') game.removeVehicle(a);
          }
          wasEnabled = false;
          if (heldSpots.length) releaseSpots();
        }
        resetHeat(heat);
        callOffHeli();
        if (tankUnit) { dropTank(true); tankWait = TANK_DELAY; }
        sys.stars = 0;
        crashed = startled = false;
        violence = 0;
        p.wanted = 0;
        setSiren(false);
        return;
      }
      wasEnabled = true;
      stepTick++;
      if (heldSpots.length && stepTick % 60 === 0) releaseSpots();
      trafficCtx.time = chaseCtx.time = game.time;
      sightNow = SIGHT * fogSightScale(game.weather ? game.weather.fog : 0);
      trafficCtx.vehicles = chaseCtx.vehicles = game.vehicles;
      chaseCtx.collision = game.collision;
      if (pedCool > 0) pedCool -= dt;
      if (blockCool > 0) blockCool -= dt;

      const pv = p.vehicle;
      const target = playerTarget();
      const col = game.collision;

      // Release cars the player took; drop removed ones.
      for (let i = cars.length - 1; i >= 0; i--) {
        const v = cars[i];
        if (v.removed) {
          dropOfficersOf(v);
          cars.splice(i, 1);
        } else if (v.driver === 'player' || pv === v) {
          dropOfficersOf(v);
          release(v);
          cars.splice(i, 1);
        }
      }

      // Stopped (or on foot) and holding fire: the units close in.
      surrenderNow = heat.level > 0 && !(sys.violentAt >= 0 && game.time - sys.violentAt < CORNER_TIME) &&
        (!pv || (pv.kind === 'car' && Math.abs(pv.speed) < 2));
      surrenderT = surrenderNow ? surrenderT + dt : 0;
      // Officers on foot first (they also tell us whether police see the player).
      officerSees = false;
      for (let i = 0; i < officers.length; i++) if (officers[i].active) stepOfficer(officers[i], dt);
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        if (!b.active) continue;
        b.px = b.x;
        b.pz = b.z;
        if (b.fade >= 1) releaseBody(b);
      }

      // Can any police car see the player?
      if (seenTick++ % 4 === 0) {
        let seen = false;
        for (let i = 0; i < cars.length && !seen; i++) {
          const v = cars[i];
          if (v.role === 'leave' || v.role === 'dead') continue;
          const d = Math.hypot(v.x - p.x, v.z - p.z);
          if (d < sightNow && (!col || col.lineClear(v.x, v.z, p.x, p.z))) seen = true;
        }
        facts.seenByPolice = seen;
        // The first unit to get eyes on a wanted player: a call-out, once a
        // chase (docs/PLAYTEST.md 7: the stars were up but nothing said the
        // police had found you).
        if (seen && heat.level > 0 && !contact) {
          contact = true;
          if (game.hud && game.hud.toast) game.hud.toast(heat.level < FLEE_TO ? HAIL_LINE : CONTACT_LINE, 2.5, 'police');
          if (ev && ev.emit) ev.emit('policeContact', heat.level);
        }
      }
      // Speeding past a patrol car, close and in its sight.
      facts.passedCop = false;
      if (pv && pv.kind === 'car' && Math.abs(pv.speed) > TOWN_LIMIT + HEAVY_SPEEDING) {
        for (let i = 0; i < cars.length; i++) {
          const v = cars[i];
          if (v.role !== 'patrol' || game.time < (v.passT || 0)) continue;
          const dx = v.x - p.x, dz = v.z - p.z;
          if (dx * dx + dz * dz > PASS_NEAR * PASS_NEAR || (col && !col.lineClear(v.x, v.z, p.x, p.z))) continue;
          v.passT = game.time + PASS_COOL;
          facts.passedCop = true;
          causes.pass++;
        }
      }

      facts.inCar = !!pv && pv.kind === 'car';
      facts.atSea = (!!pv && pv.kind === 'boat') || city.shoreDist(p.x, p.z) < -5;
      facts.airborne = !!pv && (pv.kind === 'plane' || pv.kind === 'heli') && (pv.y || 0) > 3;
      facts.speeding = facts.inCar && city.onRoad(p.x, p.z) ? Math.max(0, Math.abs(pv.speed) - TOWN_LIMIT) : 0;
      facts.crashedTraffic = crashed;
      facts.startledPed = startled;
      facts.violence = violence;
      if (violence > 0) { sys.violentAt = game.time; causes.violence++; }
      // The helicopter's beam keeps the escape clock slow; lying low (stopped,
      // out of every unit's sight) runs it faster (core/heat.js).
      facts.spotted = !!(heliPilot && heliPilot.sees);
      // A chasing unit close by (core/heat.js CLOSE_R): no lying low under its nose.
      let close = false;
      for (let i = 0; i < cars.length && !close; i++) {
        const v = cars[i];
        if (v.role === 'leave' || v.role === 'dead' || v.removed) continue;
        const dx = v.x - p.x, dz = v.z - p.z;
        if (dx * dx + dz * dz < CLOSE_R * CLOSE_R) close = true;
      }
      facts.close = close;
      facts.hiding = !close && playerSpeedOf(game) < 1;
      // The quiet opening raises nothing minor; running once a unit has found the player is a pursuit (core/heat.js).
      // (Not only with the unit near: the one cruiser of a first star is held up or outpaced within seconds,
      // and the star then ran out on a player who never slowed down.)
      facts.quiet = quietLeft(game) > 0;
      facts.fleeing = isFleeing(playerSpeedOf(game), facts.inCar, contact);
      facts.moving = playerSpeedOf(game) > 2;
      // (Found, not only called in: the report window counts as seen for the escape clock, and a player
      // no unit had reached was waved off after 30 s by nobody.)
      facts.escorted = contact && (facts.seenByPolice || close);
      const seenNow = facts.seenByPolice;
      // Hideout (docs/DESIGN_PLAY.md 3.4): stars on, no car, officer or
      // helicopter has the player in sight, slow in a safehouse's bay or at
      // its door (systems/safehouses.js sets the hook): the stars clear at once.
      if (heat.level > 0 && sys.hideout && !seenNow && !officerSees && !facts.spotted) {
        const line = sys.hideout(p.x, p.z, playerSpeedOf(game));
        if (line) {
          resetHeat(heat, 3);
          if (game.hud && game.hud.toast) game.hud.toast(line, 3);
          if (ev && ev.emit) ev.emit('hideout', line);
          endChase();
        }
      }
      if (officerSees) facts.seenByPolice = true;
      // Called in, no unit has had the player in sight yet: they know where
      // the player is (no escape clock) for up to REPORT_T s.
      if (heat.level > 0 && !contact && reportT > 0) {
        reportT -= dt;
        facts.seenByPolice = true;
      }
      crashed = startled = false;
      violence = 0;
      const before = heat.level;
      const res = updateHeat(heat, dt, facts);
      facts.seenByPolice = seenNow;
      if (res === 'up' || res === 'fled') {
        causes[res]++;
        if (before === 0) {
          reportT = REPORT_T;
          contact = facts.seenByPolice;
        }
        if (game.hud && game.hud.toast) game.hud.toast(res === 'fled' ? FLED_LINE : heatMessage(before, heat.level), 2, 'police');
        if (res === 'fled' && ev && ev.emit) ev.emit('policeFled', heat.level);
        for (let i = 0; i < cars.length; i++) if (cars[i].role === 'patrol') toChase(cars[i]);
      } else if (res === 'waved') {
        // Let go with a word (core/heat.js WAVE_S): no reward, nothing failed.
        causes.waved++;
        if (game.hud && game.hud.toast) game.hud.toast(WAVED_LINE, 3, 'police');
        if (ev && ev.emit) {
          ev.emit('policeWaved');
          ev.emit('progress');
        }
        endChase();
      } else if (res === 'escaped') {
        // No reward for stars no unit ever saw (the economy thread, 2026-12-30: a free points loop).
        const r = contact ? escapeReward(heat.escapedLevel) : 0;
        if (r > 0 && game.score && game.score.add) game.score.add(r, 'Lost the police', p.x, p.z);
        if (game.hud && game.hud.toast) game.hud.toast(r > 0 ? `You lost them!  +${r}` : 'The police lost interest.', 2.5, 'police');
        if (ev && ev.emit) {
          ev.emit('policeEscaped', heat.escapedLevel);
          ev.emit('progress');
        }
        endChase();
      }

      // Caught? (core/heat.js updateCatch.) Stopped beside a police car, or
      // cornered: stopped with two units (cars, officers on foot) within
      // CORNER_DIST m. 1 or 2 stars: pulled over with a warning; 3 stars and
      // up: busted. (Officers on foot count for the pull-over distance only
      // while it is still an arrest, heat 2 or less; above that it is a shootout.)
      let copDist = Infinity, unitsNear = 0;
      for (let i = 0; i < cars.length; i++) {
        const v = cars[i];
        if (v.role === 'leave' || v.role === 'dead') continue;
        const d = Math.hypot(v.x - p.x, v.z - p.z);
        if (d < copDist) copDist = d;
        if (d < CORNER_DIST) unitsNear++;
      }
      for (let i = 0; i < officers.length; i++) {
        const o = officers[i];
        if (!o.active || o.life !== 'ok') continue;
        const d = Math.hypot(o.x - p.x, o.z - p.z);
        // (Above heat 2 too for a player on foot holding fire: run down, caught.)
        if (d < copDist && (heat.level <= 2 || (!pv && surrenderNow))) copDist = d;
        if (d < CORNER_DIST) unitsNear++;
      }
      bustFacts.copDist = copDist;
      bustFacts.onFoot = !pv;
      bustFacts.inCar = facts.inCar;
      bustFacts.playerSpeed = pv ? pv.speed : 0;
      bustFacts.units = unitsNear;
      bustFacts.fighting = sys.violentAt >= 0 && game.time - sys.violentAt < CORNER_TIME;
      const caught = playerUp(game) ? updateCatch(heat, dt, bustFacts) : 0;
      // The bust meter on the HUD: a first fill says how to get out of it;
      // a near-full meter that drains away is a close call worth a cheer.
      if (heat.bust > bustPeak) bustPeak = heat.bust;
      if (!caught && heat.bust > 0.25 && !bustHinted) {
        bustHinted = true;
        if (game.hud && game.hud.toast) game.hud.toast('Keep moving or get busted!', 2, 'police');
      }
      if (!caught && heat.bust <= 0 && bustPeak >= 0.6 && heat.level > 0) {
        if (game.hud && game.hud.toast) game.hud.toast('Slipped free!', 2, 'police');
        if (ev && ev.emit) ev.emit('bustSlip', heat.level);
      }
      if (heat.bust <= 0 || caught) bustPeak = 0;
      if (caught === BUST_ARREST) caughtArrest();
      else if (caught) caughtStop();
      p.wanted = heat.level;
      const R = rulesFor(heat.level);
      // Three stars bring the helicopter (existing pilot code; its beam is
      // on the player); it leaves when the heat drops. A downed one is
      // replaced after a pause.
      if (heliPilot && (heliPilot.state === 'done' || heliPilot.state === 'crash')) {
        heliPilot = null;
        heliWait = HELI_REPEAT;
      }
      if (!R.heli) {
        if (heliPilot) callOffHeli();
        heliWait = HELI_DELAY;
      } else if (!heliPilot) {
        heliWait -= dt;
        if (heliWait <= 0 && !facts.atSea && pursuers < R.cap && takeSpawn(game)) {
          heliPilot = spawnPoliceHeli(game, { order: 'orbit' });
          heliWait = HELI_REPEAT;
        }
      }
      sys.stars = wantedStars(heat.level);
      stepTankUnit(dt, R.tank && !facts.atSea && !facts.airborne, city.shoreDist(p.x, p.z) < -120 || (p.y || 0) > 150);

      // Drive the cars, retire the ones no longer needed.
      const idle = city.shoreDist(p.x, p.z) < -120 || (p.y || 0) > 150;
      const psp = pv ? Math.abs(pv.speed) : 0;
      let patrols = 0, blocks = 0, blockOuts = 0, anySiren = false, chaseIx = 0;
      // Ground units on the chase by kind (the ladder's quotas, core/heat.js).
      chasing = nPolice = nSwat = nMilitary = 0;
      // The on-foot rule: which car pulls over, and where.
      let parker = null;
      parkTimer -= dt;
      if (!pv && heat.level > 0) {
        if (parkTimer <= 0) {
          parkTimer = 0.5;
          findPark(p.x, p.z);
        }
        if (park.ok && park.far > FOOT_LANE) {
          let bd = Infinity;
          for (let i = 0; i < cars.length; i++) {
            const c = cars[i];
            if (c.role !== 'chase' || !c.cop) continue;
            const dd = Math.hypot(c.x - park.x, c.z - park.z);
            if (dd < bd) { bd = dd; parker = c; }
          }
        }
      } else park.ok = false;
      // Which chasing units are one too many: the farthest of each kind
      // (in the order of the list the nearest went: at 2 stars both units
      // 17 and 23 m off a player about to stop drove away, and the one
      // left chasing was 110 m off, 22 s to come back).
      for (let i = 0; i < cars.length; i++) {
        const v = cars[i];
        v.spare = false;
        if (v.role !== 'chase' || heat.level === 0) continue;
        const u = unitOf(v), dv = (v.x - p.x) ** 2 + (v.z - p.z) ** 2;
        let rank = 0;
        for (let j = 0; j < cars.length; j++) {
          const o = cars[j];
          if (o === v || unitOf(o) !== u) continue;
          if (o.role === 'out' || o.role === 'stage') rank++;
          else if (o.role === 'chase') {
            const dO = (o.x - p.x) ** 2 + (o.z - p.z) ** 2;
            if (dO < dv || (dO === dv && j < i)) rank++;
          }
        }
        v.spare = unitSpare(heat.level, u, rank + 1, max);
      }
      for (let i = cars.length - 1; i >= 0; i--) {
        const v = cars[i];
        if (heat.level === 0 && (v.role === 'chase' || v.role === 'out' || v.role === 'stage' || v.role === 'block' || v.role === 'blockOut')) {
          // Nobody is chasing any more: sirens off at once, even on a car
          // still waiting for its officers to walk back.
          if (!v.officers) toLeave(v);
          else v.siren = false;
        }
        if (!R.block && v.role === 'block' && !v.officers) toLeave(v);
        if (heat.level > 0 && (v.role === 'chase' || v.role === 'out' || v.role === 'stage')) countUnit(v, 1);
        if (v.role === 'blockOut') blockOuts++;
        const d = Math.hypot(v.x - p.x, v.z - p.z);
        if (v.role === 'chase' && v.spare) {
          toLeave(v);
          countUnit(v, -1);
        }
        if (v.role === 'leave') {
          v.leaveTime += dt;
          const hidden = !col || !col.lineClear(v.x, v.z, p.x, p.z);
          if ((d > 250 || (d > LEAVE_GONE && hidden) || (v.leaveTime > 40 && hidden && d > 40)) && unseen(v)) {
            despawn(i);
            continue;
          }
        } else if (v.role === 'block') {
          // Passed or left far behind: gone.
          const behind = pv ? ((v.x - p.x) * (pv.vx || 0) + (v.z - p.z) * (pv.vz || 0)) < 0 : false;
          // Run through at speed (a car of it just behind the player, the
          // player still going): a Roadblock run, once a roadblock.
          if (behind && d < RUN_NEAR && v.blockId && v.blockId !== runBlock && heat.level > 0 && pv.kind === 'car' &&
            Math.hypot(pv.vx || 0, pv.vz || 0) > RUN_SPEED) {
            runBlock = v.blockId;
            stats.blockRuns++;
            if (game.score && game.score.add) game.score.add(RUN_POINTS, 'Roadblock run', p.x, p.z);
            if (ev && ev.emit) ev.emit('roadblockRun', v);
          }
          if ((d > 260 || (behind && d > 70 && (!col || !col.lineClear(v.x, v.z, p.x, p.z)))) && unseen(v)) {
            despawn(i);
            continue;
          }
          // Driven through and left behind: the unit takes up the chase where
          // there is room for it (a car of it the player shoved onto the
          // sidewalk stood there till it was out of sight, C3 round 4).
          // (At once when the shove left it over the curb: it stood on the
          // sidewalk 25 m behind the player, C3 round 5.)
          if (behind && (d > 25 || (d > 6 && bodyOff(v))) && !v.officers && v.cop && heat.level > 0) {
            if (!unitSpare(heat.level, unitOf(v), kindCount(v) + 1, max)) {
              toChase(v);
              countUnit(v, 1);
            } else toLeave(v);
          } else blocks++;
        } else if (d > (v.role === 'chase' || v.role === 'out' || v.role === 'stage' ? CHASE_DESPAWN : PATROL_DESPAWN) ||
          (v.role === 'patrol' && v.ai && (v.ai.stuck || v.ai.dead) && d > 120)) {
          if (!unseen(v)) continue;
          despawn(i);
          if (heat.level > 0 && (v.role === 'chase' || v.role === 'out' || v.role === 'stage')) countUnit(v, -1);
          continue;
        }
        if (v.role !== 'dead' && v.occ && !v.copsDead && occupantsAlive(v) === 0) {
          // Everyone aboard is dead: the car rolls to a stop and stays.
          v.copsDead = true;
          v.role = 'dead';
          v.siren = false;
          v.ai = null;
          v.cop = null;
          v.driver = null;
        }
        if (v.role === 'dead') {
          if (v.controls) hold(v.controls);
          continue;
        }
        if (v.role === 'patrol') patrols++;
        if (v.outCool > 0) v.outCool -= dt;
        if (idle) {
          hold(v.controls);
          continue;
        }
        // Heat 2 and up: get out and fight when close, or when the player stops.
        // (Heat 1 too once the player stops or gets out, holding fire, and
        // then without the wait after re-boarding: they drove on past a
        // stopped player and lost him, owner on the phone.)
        const giveUp = surrenderNow && (!v.occ || occupantsAlive(v) > (v.officers || 0));
        if ((v.role === 'chase' || v.role === 'block') && (heat.level >= 2 || giveUp) && !v.wrecked && (v.outCool <= 0 || (giveUp && heat.level < 2)) &&
          stepTick % 15 === i % 15 && playerUp(game) && (p.y || 0) < 3) {
          const reach = v.role === 'block' ? STEP_OUT_BLOCK : STEP_OUT;
          if (d < reach && (!pv || psp < 3 || v.role === 'block' || (d < 12 && Math.abs(v.speed) < 1.5)) && officersOut() < officerCap()) {
            v.role = v.role === 'block' ? 'blockOut' : 'out';
            v.outT = 0;
          }
        }
        if (v.role === 'out' || v.role === 'blockOut') {
          anySiren = true;
          const c = v.controls;
          v.outT += dt;
          if (v.speed > 1.5) {
            c.steer = 0;
            c.throttle = 0;
            c.brake = 1;
            c.handbrake = false;
          } else {
            hold(c);
            if (!v.officers && v.outT < 3 && !v.stepped) {
              v.stepped = stepOut(v) > 0;
              if (!v.stepped) v.outT = 99;
            }
          }
          // Everyone back in: drive on.
          if ((v.stepped && !v.officers) || (v.outT > 3 && !v.officers)) {
            v.stepped = false;
            v.outCool = OUT_COOL;
            if (v.role === 'blockOut') v.role = 'block';
            else if (heat.level > 0) toChase(v);
            else toLeave(v);
          }
          continue;
        }
        if (v.role === 'stage') {
          // Standing by behind the scene: on again when the player moves
          // off, or after a while to see if the way has cleared.
          anySiren = true;
          hold(v.controls);
          v.stageT += dt;
          if ((pv && psp >= 3) || v.stageT > STAGE_TIME || d > STAGE_MAX) {
            v.role = 'chase';
            v.progT = -1;
          }
          continue;
        }
        if (v.role === 'block') {
          anySiren = true;
          hold(v.controls);
          continue;
        }
        if (v.role === 'chase') {
          anySiren = true;
          // Heat 3: every other car rams for a few seconds at a time.
          if (v.cop) {
            v.cop.slot = chaseIx;
            // (SWAT trucks and army trucks ram whenever the rams are on.)
            v.cop.ram = heat.level >= 3 && (chaseIx % 2 === 0 || unitOf(v) !== 'police') && (game.time % 7) < 4;
            v.cop.pace = rulesFor(heat.level).pace;
            v.cop.parkE = v === parker ? park.e : -1;
          }
          chaseIx++;
          // No way on (a queue that does not move, two cars nose to nose):
          // out of the player's sight it is replaced by a fresh unit; in
          // sight it backs off and plans again. Progress is 4 m.
          if (Math.hypot(v.x - v.progX, v.z - v.progZ) > 4 || d < 20 || !(v.progT >= 0)) {
            v.progX = v.x;
            v.progZ = v.z;
            v.progT = 0;
          } else v.progT += dt;
          if (v.progT > STALL_GONE && d > 40 && (d > 90 || (col && !col.lineClear(v.x, v.z, p.x, p.z))) && unseen(v)) {
            despawn(i);
            countUnit(v, -1);
            continue;
          }
          // The player stopped behind it (it went by too fast to turn): on a
          // two-way street wide enough it turns round where it is rather than
          // going on round the block (a unit drove 230 m away from a stopped
          // player and the star ran out). Sampled each second: 2 samples
          // farther off by 3 m or more.
          // Plainly behind it (well off the nose, the car going on away):
          // round at once, checked 4 times a second, not after two 1 s
          // samples (a unit 50 m off a player stopped behind it drove on
          // 3 s at 20 m/s before it began to brake).
          v.awayT = (v.awayT || 0) + dt;
          v.backQ = (v.backQ || 0) + dt;
          if (v.awayT >= 1 || v.backQ >= 0.25) {
            v.backQ = 0;
            const back = surrenderNow && d > STEP_OUT && d < TURN_BACK && v.speed > 0.5 &&
              (p.x - v.x) * Math.cos(v.heading) + (p.z - v.z) * Math.sin(v.heading) < -0.5 * d;
            if (v.awayT >= 1) {
              v.awayT = 0;
              const awayNow = surrenderNow && d > STEP_OUT && d < TURN_BACK && v.awayD > 0 && d > v.awayD + 3;
              v.awayN = awayNow ? (v.awayN || 0) + 1 : 0;
              v.awayD = d;
            }
            if (back) v.awayN = 2;
            const cop = v.cop;
            let E = cop && cop.e >= 0 && v.awayN >= 2 ? city.edges[cop.e] : null;
            // (Not once its lane leads back to the player: turned round
            // already and swinging about. Told again, it turned back away.)
            if (E) {
              const Fn = city.nodes[cop.f], Tn = city.nodes[cop.t];
              if ((p.x - v.x) * (Tn.x - Fn.x) + (p.z - v.z) * (Tn.z - Fn.z) > 0) E = null;
            }
            const roomy = E && canDrive(E, cop.t) && !(E.width < NARROW + 2);
            if (back && !roomy && E && cop.state === ROAD && d < TURN_NEAR && !(cop.backT > 0)) {
              // (Close behind on a one-way or a street too narrow to turn
              // in: it backs down its lane to the player with the siren on.
              // Units on Ocean Drive drove 150 m off round the block and the
              // star ran out with the player 25 to 50 m behind them.)
              cop.backT = BACK_MAX;
              v.awayN = 0;
            } else if (E && cop.state === ROAD && !(cop.turnT > 0) && !(cop.backT > 0) && roomy) {
              cop.turnT = 8;
              cop.n1 = cop.e;
              v.awayN = 0;
            }
          }
          // Losing the player out of sight (it turned off behind the car: the
          // legal way back is round the block): a fresh unit takes over from
          // where the road leads to the player. Sampled every 3 s.
          v.lostT = (v.lostT || 0) + dt;
          if (v.lostT >= 3) {
            v.lostT = 0;
            const hid = !!col && !col.lineClear(v.x, v.z, p.x, p.z);
            const away = v.lostD > 0 && d > LOST_MIN && d > v.lostD + 10 && hid;
            // (0.19.1: or a unit LAG_MIN m off and out of sight, not closing in
            // for LAG_N samples: one stayed 100 to 150 m behind a player at 30
            // mph for 30 s, round the same corners, and the one star ran out.)
            const lag = v.lostD > 0 && d > LAG_MIN && d > v.lostD - 8 && hid;
            v.lostD = d;
            v.lostN = away ? (v.lostN || 0) + 1 : 0;
            v.lagN = lag ? (v.lagN || 0) + 1 : 0;
            if ((v.lostN >= 2 || v.lagN >= LAG_N) && unseen(v)) {
              despawn(i);
              countUnit(v, -1);
              continue;
            }
          }
          // Held up near the scene (behind a car whose officers are out, a
          // box-in) at heat 2 and up: its officers get out too.
          if (v.progT > 2 && d < STALL_OUT && heat.level >= 2 && v.outCool <= 0 && (!pv || psp < 3) &&
            playerUp(game) && (p.y || 0) < 3 && officersOut() < officerCap()) {
            v.role = 'out';
            v.outT = 0;
            continue;
          }
          // The player stopped and the way to the scene full of cars (other
          // units, their officers out): it stands by where it is. (It backed
          // and filled behind them for 40 s, C3 round 3.) Rolling up to 3 m/s
          // counts: backing and filling on one spot it is never below 1 m/s
          // when the 5 s run out (0.19.1: 25 s that way at heat 4, the
          // officer cap full so none could get out, South Beach seed 2).
          if (v.progT > STALL_GONE && d < STAGE_MAX && (!pv || psp < 3) && Math.abs(v.speed) < 3) {
            v.role = 'stage';
            v.stageT = 0;
            continue;
          }
          if (v.progT > STALL_GONE && v.cop && v.cop.reverse <= 0) {
            v.cop.reverse = 1.2;
            v.cop.revStraight = true;
            v.cop.lane = 1 - v.cop.lane;
            v.progT = 0;
          }
          if (v === parker) {
            parkTarget.x = park.x;
            parkTarget.z = park.z;
            parkTarget.heading = park.heading;
            chaseStep(v.cop, v, dt, parkTarget, chaseCtx);
            // Parked at the curb: the officers get out and walk.
            // (Or held up short of it, a queue at the light: where it stands,
            // on the roadway, once it has stood a second.)
            const dp = Math.hypot(v.x - park.x, v.z - park.z);
            const sf = city.surfaceAt;
            // (Or in a queue that does not move, the player in walking
            // reach: at a red light on Ocean Drive 70 m short of the point the
            // car stood until it was replaced, and the next one too, and the
            // officers came after 50 s, C3 round 5.)
            const queued = d < PARK_WALK && v.progT > 2 && v.cop.obsGap < 8;
            const held = (dp < PARK_NEAR || queued) && v.progT > 1 && (typeof sf !== 'function' || sf(v.x, v.z) === 1);
            if ((dp < PARK_AT || held) && Math.abs(v.speed) < 0.6 && v.outCool <= 0 &&
              playerUp(game) && officersOut() < officerCap()) {
              v.role = 'out';
              v.outT = 0;
            }
          } else chaseStep(v.cop, v, dt, target, chaseCtx);
        } else driveStep(v.ai, v, dt, trafficCtx);
      }
      pursuers = chasing + blocks + blockOuts + (heliPilot ? 1 : 0) + (tankUnit ? 1 : 0);
      sys.pursuers = pursuers;
      // No pursuer left (the cooldown ran out, a bust): no siren.
      setSiren(anySiren && heat.level > 0);
      if (idle) return;

      // Spawn what the heat level calls for.
      nearTimer -= dt;
      if (nearTimer <= 0) {
        nearTimer = 1;
        refreshNear(p.x, p.z);
      }
      if (patrolDelay > 0) patrolDelay -= dt;
      spawnTimer -= dt;
      // A spawn waits a step while the shared gate is full (core/spatial.js:
      // at most two vehicles or people a step; a roadblock is two).
      // (A roadblock once the level's chase units are all out, and only
      // within its pursuer cap.)
      // (Not for a player standing still or on foot: tryRoadblock needs a
      // car on the move, and a failed try would hold up the next unit.)
      unitCount.police = nPolice;
      unitCount.swat = nSwat;
      unitCount.military = nMilitary;
      unitCount.total = pursuers;
      const unit = heat.level > 0 && !facts.atSea && !facts.airborne ? nextUnit(heat.level, unitCount, max) : '';
      const blockNow = blockDue(heat.level, heat.chase, pursuitOn(heat)) && !unit && blocks === 0 && chasing > 0 && blockCool <= 0 && !facts.atSea && !facts.airborne &&
        pursuers + 2 <= R.cap && !!pv && pv.kind === 'car' && Math.hypot(pv.vx || 0, pv.vz || 0) >= 5;
      if (spawnTimer <= 0 && spawnsLeft(game) >= (blockNow ? 2 : 1)) {
        spawnTimer = R.every;
        if (blockNow) {
          blockCool = tryRoadblock() ? R.blockEvery || BLOCK_COOL : 3;
        } else if (unit) trySpawn('chase', unit);
        else if (heat.level === 0 && patrols === 0 && patrolDelay <= 0 && max > 0 && belowLiveCap(game) && !(quietLeft(game) > 0)) trySpawn('patrol'); // no patrol in the quiet first minute (core/quietstart.js)
      }
    },
    render(alpha) {
      for (let i = 0; i < cars.length; i++) {
        const v = cars[i];
        if (v.mesh) setVehicleLights(v.mesh, { brake: brakeLit(v), siren: !!v.siren, time: game.time });
      }
      // The player's own siren (game.js draws the player's car with it off first).
      const own = game.player.vehicle;
      if (own && own.siren && own.kind === 'car' && own.mesh) setVehicleLights(own.mesh, { brake: own.brake > 0.1 || own.handbrake, siren: true, time: game.time });
      if (!game.scene) return;
      // Officer bodies built ahead, one every few frames (no mesh building
      // when they first step out).
      if (++renders % 6 === 3 && prebuilt < officers.length + bodies.length) {
        const o = prebuilt < officers.length ? officers[prebuilt] : bodies[prebuilt - officers.length];
        if (!o.mesh) {
          o.mesh = createPersonMesh(OFFICER_LOOK);
          if (o.mesh.rotation) o.mesh.rotation.order = 'YXZ';
          o.mesh.visible = false;
          game.scene.add(o.mesh);
        }
        prebuilt++;
      }
      for (let i = 0; i < officers.length + bodies.length; i++) {
        const o = i < officers.length ? officers[i] : bodies[i - officers.length];
        if (!o.active) {
          if (o.mesh && o.mesh.visible) o.mesh.visible = false;
          continue;
        }
        if (!o.mesh) {
          o.mesh = createPersonMesh(OFFICER_LOOK);
          if (o.mesh.rotation) o.mesh.rotation.order = 'YXZ';
          game.scene.add(o.mesh);
        }
        o.mesh.visible = true;
        updatePersonMesh(o.mesh, o, alpha);
        if (o.life !== 'ok') layDown(o.mesh, o);
        else if (o.mesh.rotation.z !== 0) o.mesh.rotation.z = 0;
      }
    },
  };
  return sys;
}
