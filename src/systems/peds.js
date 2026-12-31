// Pedestrians: townsfolk who stroll the sidewalks, chat, jog in parks
// and try to jump clear of anything coming their way. They are combat
// actors (team 'civ'): a hit or a car at speed knocks them down
// (cartoon style, no gore), and they run from gunfire and blasts.
//
// The first half of this file is a pure core (createPed / stepPed) that
// runs in node tests. The second half is the game system that spawns,
// recycles and draws them.
import { angleDiff, clamp, TAU, createRng } from '../core/rng.js';
import { groundFn, groundOf } from '../world/ground.js';
import { pushOutOfRect } from '../world/footprint.js';
import { craftBox } from '../entities/onfoot.js';
import { createPersonMesh, updatePersonMesh, releasePersonMesh, personPose, setPersonCheap, personGeometry, dressPerson, lookReady, PERSON_PALETTES, LOOKS_BY_ZONE } from '../render/personmesh.js';
import { ZONE_SHARE } from '../render/personlooks.js';
import { createCrowd } from '../render/crowd.js';
import { tierFor, drawnQuality } from '../core/tiers.js';
import { aheadOf } from '../core/viewside.js';
import { inView } from '../core/viewcheck.js';
import { asideNeed, collectSirens, ASIDE_WALK, ASIDE_HOLD } from '../core/yield.js';
import { initActor, resetActor, addActor, removeActor, layDown } from './combat.js';
import { inRoadway, inRoadwayTry, inRoadwayJob, leaveRoadJob, crossingAheadJob, crossingAhead, mayCross, carClosing, speederNear, leaveRoad, safeFleeDir, safeFleeDirJob, safeFleeDirTry, fleeOffRoadJob, fleeOffRoadTry, curbHoldTry, segDist2, CROSS_SPEED, HURRY_SPEED, MAX_WAIT, curbHold, spawnAhead } from '../core/pedsense.js';
import { PEOPLE } from '../core/realfeel.js';
import { signalState } from '../world/citygen.js';
import { createGridIndex, beginSpawnStep, takeSpawn, spawnsLeft, SPAWNER } from '../core/spatial.js';

// Sidewalk lines checked against the buildings and the road in one step at
// most (each is checked once; the rest wait for a later step).
export const LINE_CHECKS_PER_STEP = 6;
// Asking the map about ground nobody stood on yet is the dear part of this
// system (a cold point of the drawn ground was 0.2 to 0.5 ms on a desktop,
// and one step asked hundreds: 1.66 s on a phone in 0.17.0). Where the city
// can answer in slices (city.surfaceAtJob) those asks wait in a queue and
// each step works WORK_SLICES_PER_STEP slices of it: a slice is at most
// WORK_PROBES ground probes or WORK_POINTS cheap points. Counted, not timed.
export const WORK_SLICES_PER_STEP = 24, WORK_PROBES = 24, WORK_POINTS = 6;
const sliceOver = () => true; // the ground asks every 24 probes (ground.js NQ_PROBE): each ask ends the slice
// Spawn tries (a pick and up to ten placements, each with a sight line) in
// one step at most: a refill after a teleport or a quiet street could make a
// dozen failed tries in one step (the 16 ms peds spike of 0.11.2, docs/PERF.md).
export const SPAWN_TRIES_PER_STEP = 4;

const INSET = 2; // walking line, meters inside the block edge
const RADIUS = 0.35;
const STRIDE_LEN = 1.5;
const FLEE_SPEED = PEOPLE.flee + 1; // m/s: the real flee speed 5.0 plus a spread down from 6
const LOOKAHEAD_T = 1.2; // seconds
const THREAT_DIST = 3.5; // meters (plus a share of the craft's size)
const HYSTERESIS = 1.5;
const MOVING = 3; // m/s: faster craft are dodged, slower ones sidestepped

// Scratch results (no allocation per step).
const PT = { x: 0, z: 0 };
const TH = { found: false, dx: 0, dz: 0, ox: 0, oz: 0, thr: 0 };
const AS = { active: false, need: 0, dx: 0, dz: 0 };
const LR = { x: 0, z: 0 }, FD = { dx: 0, dz: 0 }, SPD = { x: 0, z: 0 }, TT = { t: 0 };

// ---------------------------------------------------------------------
// Loop geometry
// ---------------------------------------------------------------------
function loopDims(b) {
  if (b.seg) return { w: b.len, h: 0, p: 2 * b.len };
  const w = b.x1 - b.x0 - INSET * 2;
  const h = b.z1 - b.z0 - INSET * 2;
  return { w, h, p: 2 * (w + h) };
}

// Point on the walking rectangle at arc length s (clockwise as seen on a
// map with x east, z south). Writes to PT.
function pointAt(b, s) {
  if (b.seg) {
    // A sidewalk line: out along it and back (a loop of 2 x its length).
    const p2 = 2 * b.len;
    s %= p2;
    if (s < 0) s += p2;
    const t = s < b.len ? s : p2 - s;
    PT.x = b.ax + b.ux * t;
    PT.z = b.az + b.uz * t;
    return PT;
  }
  const w = b.x1 - b.x0 - INSET * 2, h = b.z1 - b.z0 - INSET * 2;
  const p = 2 * (w + h);
  s %= p;
  if (s < 0) s += p;
  const x0 = b.x0 + INSET, z0 = b.z0 + INSET, x1 = b.x1 - INSET, z1 = b.z1 - INSET;
  if (s < w) { PT.x = x0 + s; PT.z = z0; }
  else if (s < w + h) { PT.x = x1; PT.z = z0 + (s - w); }
  else if (s < 2 * w + h) { PT.x = x1 - (s - w - h); PT.z = z1; }
  else { PT.x = x0; PT.z = z1 - (s - 2 * w - h); }
  return PT;
}

// Arc length of the loop point nearest to (x, z).
function nearestS(b, x, z) {
  if (b.seg) return clamp((x - b.ax) * b.ux + (z - b.az) * b.uz, 0, b.len);
  const x0 = b.x0 + INSET, z0 = b.z0 + INSET, x1 = b.x1 - INSET, z1 = b.z1 - INSET;
  const w = x1 - x0, h = z1 - z0;
  const cx = clamp(x, x0, x1), cz = clamp(z, z0, z1);
  const dT = cz - z0, dB = z1 - cz, dL = cx - x0, dR = x1 - cx;
  const m = Math.min(dT, dB, dL, dR);
  if (m === dT) return cx - x0;
  if (m === dR) return w + (cz - z0);
  if (m === dB) return w + h + (x1 - cx);
  return 2 * w + h + (z1 - cz);
}

// ---------------------------------------------------------------------
// Creation and placement
// ---------------------------------------------------------------------
export const PANIC_T = 6; // seconds a ped runs from gunfire or a blast
export const SHOT_SCARE = 40, DOWN_SCARE = 25; // meters

export function createPed(rng) {
  const ped = {
    rng,
    active: false,
    state: 'walking', // walking | jogging | paused | chatting | fleeing
    kind: 'loop', // loop | jog | chat
    startled: false,
    lookT: 0, lookH: 0, // turning to watch something (watchAround): seconds left, the way to face
    x: 0, z: 0, y: 0, heading: 0,
    px: 0, pz: 0, pheading: 0,
    vx: 0, vz: 0, speed: 0, moving: false, stride: 0,
    radius: RADIUS,
    block: null,
    s: 0, travel: 0, dir: rng.chance(0.5) ? 1 : -1,
    pace: rng.range(1.1, 1.7),
    jogPace: rng.range(2.4, 3.2),
    tx: 0, tz: 0,
    nextPause: rng.range(6, 22),
    timer: 0, // pause / chat time left
    chat0: 0, chatRole: 0, chatMate: false, // a chat's starting time, which partner, a partner at all (core/pedanim.js social clips)
    fleeT: 0, fdx: 0, fdz: 0, fleeSpeed: FLEE_SPEED,
    stuckT: 0,
    panicT: 0, // running away from gunfire (seconds left)
    asideT: 0, atx: 0, atz: 0, // stepping off the road for a siren vehicle (src/core/yield.js)
    fax: 0, faz: 0, // the way away from the danger (fdx, fdz may turn toward a curb)
    act: 'idle', // what the person is doing (core/pedpose.js), set every step
    cs: { sx: 0, sz: 0, ex: 0, ez: 0, len: 0 }, cdx: 0, cdz: 0, nextBlock: null, crossNode: -1, crossHoriz: false, crossCool: rng.range(0, 8), crossBusy: false, waitT: 0, // C1: curb and crossing
    senseT: rng.range(0, 0.2), roadT: 0, stillT: 0, vanish: false, leaveT: 0, ltx: 0, ltz: 0, hurry: false, seat: null,
  };
  return initActor(ped, 'civ');
}

// A knocked-out passer-by wakes: back to full health, scared away from
// the player, then the get-up pose (combat turns 'getup' into 'ok').
export const PED_WAKE_T = 10;
export function wakePed(ped, ctx) {
  resetActor(ped);
  ped.y = 0;
  const pl = ctx && ctx.player;
  const px = pl && Number.isFinite(pl.x) ? pl.x : ped.x + Math.cos(ped.heading || 0);
  const pz = pl && Number.isFinite(pl.z) ? pl.z : ped.z + Math.sin(ped.heading || 0);
  scarePed(ped, px, pz);
  ped.life = 'getup';
  ped.lifeT = 0;
  return ped;
}

// Run away from (x, z) for `time` seconds (gunfire, someone downed).
export function scarePed(ped, x, z, time = PANIC_T) {
  if (!ped.active || (ped.life && ped.life !== 'ok')) return false;
  let dx = ped.x - x, dz = ped.z - z;
  const d = Math.sqrt(dx * dx + dz * dz);
  if (d > 1e-3) {
    dx /= d;
    dz /= d;
  } else {
    dx = Math.cos(ped.heading);
    dz = Math.sin(ped.heading);
  }
  ped.panicT = Math.max(ped.panicT, time);
  ped.fdx = ped.fax = dx;
  ped.fdz = ped.faz = dz;
  ped.fleeSpeed = FLEE_SPEED - ped.rng.next() * 1.5;
  ped.state = 'fleeing';
  ped.fleeT = 0;
  ped.timer = 0;
  return true;
}

function setPos(ped, x, z) {
  ped.glided = false;
  ped.gx = ped.gz = ped.gs = 0;
  ped.x = ped.px = x;
  ped.z = ped.pz = z;
  ped.vx = ped.vz = ped.speed = 0;
  ped.moving = false;
  ped.startled = false;
  ped.lookT = 0;
  ped.stillT = 0;
  ped.vanish = false;
  ped.fleeT = 0;
  ped.stuckT = 0;
  ped.panicT = 0;
  resetActor(ped);
}

function pickJogTarget(ped) {
  const b = ped.block, r = ped.rng;
  ped.tx = r.range(b.x0 + 6, b.x1 - 6);
  ped.tz = r.range(b.z0 + 6, b.z1 - 6);
}

// Put a ped on a block. kind: 'loop' (default), 'jog' (inside the block,
// meant for parks) or 'chat' (standing still on the loop).
export function placePed(ped, block, rng = ped.rng, kind = 'loop') {
  ped.block = block;
  ped.active = true;
  ped.kind = kind;
  ped.travel = 0;
  ped.timer = 0;
  ped.crossBusy = false;
  if (kind === 'jog') {
    ped.state = 'jogging';
    const x = rng.range(block.x0 + 6, block.x1 - 6), z = rng.range(block.z0 + 6, block.z1 - 6);
    setPos(ped, x, z);
    pickJogTarget(ped);
    ped.heading = ped.pheading = Math.atan2(ped.tz - z, ped.tx - x);
    return ped;
  }
  const { p } = loopDims(block);
  ped.s = rng.range(0, p);
  const q = pointAt(block, ped.s);
  setPos(ped, q.x, q.z);
  ped.state = kind === 'chat' ? 'chatting' : 'walking';
  if (kind === 'chat') {
    ped.timer = ped.chat0 = rng.range(45, 120);
    ped.chatRole = 0;
    ped.chatMate = false;
  }
  const a = pointAt(block, ped.s + ped.dir * 2);
  ped.heading = ped.pheading = Math.atan2(a.z - q.z, a.x - q.x);
  return ped;
}

// Stand `b` next to the chatting ped `a`, the two facing each other.
export function pairWith(a, b) {
  const block = a.block;
  placePed(b, block, a.rng, 'chat');
  const q = pointAt(block, a.s + 0.5);
  const dx = q.x - a.x, dz = q.z - a.z;
  const l = Math.hypot(dx, dz) || 1;
  const ux = dx / l, uz = dz / l; // along the sidewalk
  b.s = a.s;
  b.timer = b.chat0 = a.timer;
  a.chat0 = a.timer;
  a.chatRole = 0;
  b.chatRole = 1;
  a.chatMate = b.chatMate = true;
  setPos(b, a.x + ux * 0.9, a.z + uz * 0.9);
  a.heading = a.pheading = Math.atan2(uz, ux);
  b.heading = b.pheading = Math.atan2(-uz, -ux);
  return b;
}

// ---------------------------------------------------------------------
// Threat detection
// ---------------------------------------------------------------------
// Finds a moving craft that will pass within `extra + threshold` of the
// ped in the next LOOKAHEAD_T seconds. Result in TH.
// The craft round the peds as plain numbers, read once a step (VS_* slots of
// VS.a): every ped tests every craft twice a step, and the craft are many
// object shapes, so reading their fields a ped at a time was the slowest part
// of the system and boxed a number per read (docs/PERF.md, 0.12.0).
// H, HL, HW: heading and half length and width of a car or tank (HL 0: a
// circle of R, a boat or an aircraft).
const VS_N = 10, VS_X = 0, VS_Z = 1, VS_VX = 2, VS_VZ = 3, VS_Y = 4, VS_R = 5, VS_F = 6, VS_H = 7, VS_HL = 8, VS_HW = 9; // F: 0 none, 1 craft, 2 wrecked
export function createVehicleSnap() {
  return { n: 0, list: null, a: new Float64Array(VS_N * 64) };
}
export function snapVehicles(vehicles, vs) {
  const n = vehicles ? vehicles.length : 0;
  if (vs.a.length < n * VS_N) vs.a = new Float64Array(Math.max(n, 64) * VS_N * 2);
  const a = vs.a;
  for (let i = 0, o = 0; i < n; i++, o += VS_N) {
    const c = vehicles[i];
    if (!c) { a[o + VS_F] = 0; continue; }
    a[o + VS_X] = c.x; a[o + VS_Z] = c.z; a[o + VS_VX] = c.vx; a[o + VS_VZ] = c.vz;
    a[o + VS_Y] = c.y; a[o + VS_R] = c.radius || 2; a[o + VS_F] = c.wrecked ? 2 : 1;
    const box = craftBox(c);
    a[o + VS_H] = box ? c.heading : 0; a[o + VS_HL] = box ? c.spec.length / 2 : 0; a[o + VS_HW] = box ? c.spec.width / 2 : 0;
  }
  vs.n = n;
  vs.list = vehicles || null;
  return vs;
}
const VS_LOCAL = createVehicleSnap(); // stepPed without a snapshot from its system (node tests)

function scanThreat(ped, vs, extra) {
  TH.found = false;
  if (!vs.list) return;
  const px = ped.x, pz = ped.z;
  const a = vs.a;
  let best = Infinity;
  for (let i = 0, o = 0; i < vs.n; i++, o += VS_N) {
    if (a[o + VS_F] !== 1 || a[o + VS_Y] > 3) continue;
    const rx = px - a[o + VS_X], rz = pz - a[o + VS_Z];
    if (rx > 50 || rx < -50 || rz > 50 || rz < -50) continue;
    const vx = a[o + VS_VX], vz = a[o + VS_VZ];
    const sp2 = vx * vx + vz * vz;
    if (!(sp2 > MOVING * MOVING)) continue;
    let t = (rx * vx + rz * vz) / sp2;
    if (t < 0) t = 0;
    else if (t > LOOKAHEAD_T) t = LOOKAHEAD_T;
    const dx = rx - vx * t, dz = rz - vz * t;
    const d = Math.sqrt(dx * dx + dz * dz);
    const thr = THREAT_DIST + a[o + VS_R] * 0.4 + extra;
    if (d >= thr) continue;
    if (t < best) {
      best = t;
      const sp = Math.sqrt(sp2);
      TH.found = true;
      TH.thr = thr;
      // Unit normal to the craft's path, and the ped's offset along it.
      TH.dx = -vz / sp;
      TH.dz = vx / sp;
      TH.ox = rx * TH.dx + rz * TH.dz;
      TH.oz = d;
    }
  }
}

function startFlee(ped, ctx) {
  const { city, collision } = ctx;
  // Choose the side to jump: natural side of the path, not into a wall,
  // not onto the road if the sidewalk is free.
  let bestSide = 1, bestScore = -Infinity;
  for (let k = 0; k < 2; k++) {
    const side = k === 0 ? 1 : -1;
    const x = ped.x + TH.dx * side * 2.6, z = ped.z + TH.dz * side * 2.6;
    let score = TH.ox * side > 0.4 ? 0.5 : 0;
    if (collision && collision.resolveCircle(x, z, RADIUS, 0).hit) score -= 10;
    if (city && city.isGround && !city.isGround(x, z)) score -= 10;
    if (city && city.onRoad && city.onRoad(x, z)) score -= 1;
    if (score > bestScore) { bestScore = score; bestSide = side; }
  }
  ped.fdx = TH.dx * bestSide;
  ped.fdz = TH.dz * bestSide;
  ped.fleeSpeed = FLEE_SPEED - ped.rng.next();
  ped.state = 'fleeing';
  ped.fleeT = 0;
  ped.startled = true;
  ped.timer = 0;
}

function releaseSeat(ped) {
  if (ped.seat) { ped.seat.taken = false; ped.seat = null; }
}

function resumeWalking(ped, ctx) {
  releaseSeat(ped);
  ped.nextBlock = null;
  if (ped.kind === 'jog') {
    ped.state = 'jogging';
    return;
  }
  ped.kind = 'loop';
  ped.state = 'walking';
  const b = ped.block;
  ped.s = nearestS(b, ped.x, ped.z);
  // Ended up far from the old line (a scare in the road): take the nearest line here.
  if (ctx && ctx.findLine && b.seg) {
    pointAt(b, ped.s);
    const ex = PT.x - ped.x, ez = PT.z - ped.z;
    if (ex * ex + ez * ez > 36) {
      const nb = ctx.findLine(ped.x, ped.z, 0, 0, b);
      if (nb) {
        ctx.moveBlock(ped, nb);
        ped.s = nearestS(nb, ped.x, ped.z);
      }
    }
  }
}

// What a person is doing, in the words of core/pedpose.js.
function actOf(ped) {
  if (ped.life && ped.life !== 'ok') return 'down';
  switch (ped.state) {
    case 'fleeing': return ped.panicT > 0 ? 'run' : 'flee';
    case 'jogging': return 'run';
    case 'walking': return ped.speed > 0.2 ? 'walk' : 'idle';
    case 'crossing': return ped.hurry ? 'run' : 'walk';
    case 'waiting': return 'wait';
    case 'sitting': return 'sit';
    case 'chatting': return 'chat';
    default: return 'idle';
  }
}

// Once every 0.2 s: keep out of the roadway, run from a fast car, hurry
// across when one comes (docs/DESIGN_SB.md C1).
function sense(ped, dt, ctx, vs) {
  ped.senseT -= dt;
  if (ped.senseT > 0) return;
  if (ctx.senseLeft !== undefined) {
    if (ctx.senseLeft <= 0) { ped.senseT = 0; return; } // a few looks a step; the rest next step
    ctx.senseLeft--;
  }
  ped.senseT = 0.2;
  const city = ctx.city;
  if (!city || (ped.block && ped.block.onStreet)) return;
  const st = ped.state, x = ped.x, z = ped.z;
  // Standing on the roadway? A spot the ground has not worked out yet keeps the
  // last answer for the step or two the work queue needs (a new spot every 10 in. of a walk).
  let onRoad;
  if (ctx.ask) {
    const r = inRoadwayTry(city, x, z);
    if (r >= 0) onRoad = ped.onRoad = r === 1;
    else {
      onRoad = ped.onRoad === true;
      askSpot(ped, ctx, x, z);
    }
  } else onRoad = inRoadway(city, x, z);
  // Pinned in the road (a barrier, a prop, a jam): out of sight, the system takes the person off.
  if (onRoad && ped.speed < 0.2) {
    ped.stillT += 0.2;
    if (ped.stillT >= 1.4 && ctx.player) {
      const dx = x - ctx.player.x, dz = z - ctx.player.z;
      if (dx * dx + dz * dz > 400) ped.vanish = true;
    }
  } else ped.stillT = 0;
  if (st === 'fleeing') {
    if (ped.panicT <= 0) return;
    if (ctx.ask) {
      // Up to 22 ground asks (the turns round the heading, or the way off the
      // roadway): answered now where the ground knows every spot, else
      // through the work queue, one look at a time per person and at most
      // FLEE_JOBS in it (a shot scares a whole block: the crossings and
      // sidewalk lines keep their turn). Meanwhile the heading stays.
      if (ped.fleeAsk) return;
      const r = onRoad ? fleeOffRoadTry(city, x, z, ped.fdx, ped.fdz, FO) : safeFleeDirTry(city, x, z, ped.fdx, ped.fdz, FO);
      if (r === 1) {
        ped.fdx = FO.dx;
        ped.fdz = FO.dz;
      } else if (r < 0 && (ctx.fleeJobs | 0) < FLEE_JOBS) {
        ped.fleeAsk = true;
        ctx.fleeJobs = (ctx.fleeJobs | 0) + 1;
        ctx.ask(fleeJob(ped, ctx, x, z, onRoad, ped.fdx, ped.fdz), true);
      }
      return;
    }
    if (onRoad) {
      // Away from the danger when that way reaches a curb within 12 m, else the nearest curb.
      let clear = false;
      for (let r = 3; r <= 12 && !clear; r += 3) clear = !inRoadway(city, x + ped.fdx * r, z + ped.fdz * r);
      if (!clear && leaveRoad(city, x, z, LR)) {
        const dx = LR.x - x, dz = LR.z - z, l = Math.sqrt(dx * dx + dz * dz) || 1;
        ped.fdx = dx / l;
        ped.fdz = dz / l;
      }
    } else if (safeFleeDir(city, x, z, ped.fdx, ped.fdz, FD)) {
      ped.fdx = FD.dx;
      ped.fdz = FD.dz;
    }
    return;
  }
  if (st === 'crossing') {
    ped.hurry = carClosing(vs.a, vs.n, x, z, 25) > 4;
    return;
  }
  if (onRoad) {
    ped.roadT += 0.2;
    if (ctx.ask) {
      // The way to the nearest curb is up to 120 ground asks: through the work queue.
      if (ped.roadT > 0.4 && ped.asideT <= 0 && ped.leaveT <= 0 && !ped.leaveAsk) {
        ped.leaveAsk = true;
        ctx.ask(leaveJob(ped, ctx, x, z), true);
      }
    } else if (ped.roadT > 0.4 && ped.asideT <= 0 && ped.leaveT <= 0 && leaveRoad(city, x, z, LR)) {
      ped.leaveT = 1.5;
      ped.ltx = LR.x;
      ped.ltz = LR.z;
    }
  } else {
    ped.roadT = 0;
    if (speederNear(vs.a, vs.n, x, z, SPD)) scarePed(ped, SPD.x, SPD.z, 2.5);
    else if (st === 'walking' && ped.kind === 'loop' && ped.block) lookAhead(ped, ctx, city);
  }
}

// A walk that runs on into the roadway (a block's box over a street on a
// real map, a sidewalk line past a gap in the curb) turns back at the curb:
// before, the person walked in, was sent back to the curb, and walked in
// again (the c1 road share). Sidewalk line ends stay walkable (the corner,
// where tryCross looks across).
const AHEAD = 2;
function lookAhead(ped, ctx, city) {
  const b = ped.block;
  if (b.seg) {
    const p2 = 2 * b.len;
    let sm = ped.s % p2;
    if (sm < 0) sm += p2;
    const t = sm < b.len ? sm : p2 - sm;
    if (t < 3 || t > b.len - 3) return;
  }
  // The carrot itself (a person just back at the curb heads for it) and the
  // walk 2 m past it.
  let r = 0;
  for (let k = 0; k < 2 && r !== 1; k++) {
    pointAt(b, ped.s + ped.dir * AHEAD * k);
    if (ctx.ask) {
      r = inRoadwayTry(city, PT.x, PT.z);
      if (r < 0) { askSpot(ped, ctx, PT.x, PT.z); return; }
    } else r = inRoadway(city, PT.x, PT.z) ? 1 : 0;
  }
  if (r !== 1) return;
  if (b.seg) {
    // The same spot on the way back of the out-and-back loop.
    const p2 = 2 * b.len;
    let sm = ped.s % p2;
    if (sm < 0) sm += p2;
    ped.s = p2 - sm;
  } else ped.dir = -ped.dir;
}

// At the end of a sidewalk line: a corner to cross? Sets the ped waiting.
function tryCross(ped, ctx) {
  const b = ped.block, city = ctx.city;
  const p2 = 2 * b.len;
  let sm = ped.s % p2;
  if (sm < 0) sm += p2;
  const t = sm < b.len ? sm : p2 - sm;
  const along = (sm < b.len ? 1 : -1) * ped.dir;
  let dx, dz, node;
  if (t > b.len - 1.2 && along > 0) { dx = b.ux; dz = b.uz; node = b.nb; } else if (t < 1.2 && along < 0) { dx = -b.ux; dz = -b.uz; node = b.na; } else return;
  const ex = b.ax + b.ux * (along > 0 ? b.len : 0) - ped.x, ez = b.az + b.uz * (along > 0 ? b.len : 0) - ped.z;
  if (ex * ex + ez * ez > 6.25) return;
  ped.crossCool = 6;
  const sts = ctx.stats;
  if (sts) sts.atEnd++;
  if (!ped.rng.chance(0.8)) return;
  if (ctx.ask) {
    // The look across the road is dozens of ground asks: the person stops at the
    // corner while the work queue answers it (crossJob), then waits for the light.
    ped.state = 'paused';
    ped.timer = 3;
    ped.speed = 0;
    ped.crossAsk = (ped.crossAsk | 0) + 1;
    ped.crossBusy = true;
    ctx.ask(crossJob(ped, ctx, ped.crossAsk, b, dx, dz, node), true);
    return;
  }
  if (!crossingAhead(city, ped.x, ped.z, dx, dz, ped.cs)) { if (sts) sts.noRoad++; return; }
  startCross(ped, ctx, b, dx, dz, node);
}

// One spot ask a person at a time, and at most one every SPOT_EVERY steps: the
// queue's slices are for the sidewalk lines and crossings first.
const SPOT_EVERY = 45;
const CROSS_ASK_HOLD = 4; // s a person stays at the corner past the pause for the crossing's answer
function askSpot(ped, ctx, x, z) {
  if (ped.roadAsk || ctx.stepNo - (ped.spotAt | 0) < SPOT_EVERY) return;
  ped.roadAsk = true;
  ped.spotAt = ctx.stepNo;
  ctx.ask(spotJob(ped, ctx.city, x, z), true);
}

// The flee heading worked out in slices (sense, fleeing): set when the
// person still runs once the answer is in.
const FLEE_JOBS = 4;
const FO = { x: 0, z: 0, dx: 0, dz: 0 };
function* fleeJob(ped, ctx, x, z, onRoad, fdx, fdz) {
  const out = { x: 0, z: 0, dx: 0, dz: 0 }, city = ctx.city;
  const ok = onRoad ? yield* fleeOffRoadJob(city, x, z, fdx, fdz, out, sliceOver) : yield* safeFleeDirJob(city, x, z, fdx, fdz, out, sliceOver);
  ped.fleeAsk = false;
  ctx.fleeJobs--;
  if (!ok || !ped.active || ped.state !== 'fleeing') return;
  ped.fdx = out.dx;
  ped.fdz = out.dz;
}

// The spots a fleeing person's curb look needs (curbHoldTry said -1).
function* curbJob(ped, ctx, city, x0, z0, x1, z1, x2, z2) {
  yield* city.surfaceAtJob(x0, z0, sliceOver);
  yield* city.surfaceAtJob(x1, z1, sliceOver);
  yield* city.surfaceAtJob(x2, z2, sliceOver);
  ped.curbAsk = false;
  ctx.curbJobs--;
}

function* spotJob(ped, city, x, z) {
  yield* city.surfaceAtJob(x, z, sliceOver);
  ped.roadAsk = false;
}

function* leaveJob(ped, ctx, x, z) {
  const out = { x: 0, z: 0 };
  const ok = yield* leaveRoadJob(ctx.city, x, z, out, sliceOver);
  ped.leaveAsk = false;
  if (!ok || !ped.active || !(ped.roadT > 0.4) || ped.leaveT > 0) return;
  ped.leaveT = 1.5;
  ped.ltx = out.x;
  ped.ltz = out.z;
}

function* crossJob(ped, ctx, ask, b, dx, dz, node) {
  const ok = yield* crossingAheadJob(ctx.city, ped.x, ped.z, dx, dz, ped.cs, sliceOver);
  // Scared off, sent home or moved on meanwhile: the answer is dropped.
  if (!ped.active || ped.crossAsk !== ask || ped.state !== 'paused' || ped.block !== b) { if (ped.crossAsk === ask) ped.crossBusy = false; return; }
  if (!ok) { ped.crossBusy = false; if (ctx.stats) ctx.stats.noRoad++; return; }
  // The landing line, checked here when nobody has yet (it used to be a
  // lost crossing: noLine while the line waited in the queue).
  const nb = ctx.findLineJob ? yield* ctx.findLineJob(ped.cs.ex, ped.cs.ez, dx, dz, b) : ctx.findLine(ped.cs.ex, ped.cs.ez, dx, dz, b);
  ped.crossBusy = false;
  if (!ped.active || ped.crossAsk !== ask || ped.state !== 'paused' || ped.block !== b) return;
  startCross(ped, ctx, b, dx, dz, node, nb);
}

function startCross(ped, ctx, b, dx, dz, node, nb = ctx.findLine(ped.cs.ex, ped.cs.ez, dx, dz, b)) {
  const sts = ctx.stats;
  if (!nb) { if (sts) sts.noLine++; return; }
  ped.nextBlock = nb;
  ped.cdx = dx;
  ped.cdz = dz;
  ped.crossNode = node;
  ped.crossHoriz = b.horiz;
  ped.state = 'waiting';
  ped.waitT = 0;
  ped.speed = 0;
}

function landCrossing(ped, ctx) {
  const nb = ped.nextBlock;
  ped.nextBlock = null;
  ped.crossCool = 10;
  ped.hurry = false;
  if (ctx.stats) ctx.stats.landed++;
  ped.kind = 'loop';
  ped.state = 'walking';
  if (!nb) return;
  ctx.moveBlock(ped, nb);
  const t = nearestS(nb, ped.x, ped.z);
  ped.dir = 1;
  ped.s = ped.cdx * nb.ux + ped.cdz * nb.uz >= 0 ? t : 2 * nb.len - t;
}

// ---------------------------------------------------------------------
// Step
// ---------------------------------------------------------------------
// Far walkers at half rate (campaign 3 performance: the peds step was the
// second-largest cost of a frame at a 4x throttle). Beyond HALF_RATE_R m
// of the player a calm walker (up, not fleeing, not stepping aside, not
// crossing a road) runs stepPed every other step with twice the dt; the
// step between only glides it on its velocity for the draw.
export const HALF_RATE_R = 45;
const HALF_RATE_R2 = HALF_RATE_R * HALF_RATE_R;
export function calmFar(ped) {
  return (!ped.life || ped.life === 'ok') && !(ped.panicT > 0) && ped.state !== 'fleeing' && ped.state !== 'crossing' && !(ped.asideT > 0) && !(ped.fade > 0);
}
export function glide(ped, dt) {
  ped.px = ped.x;
  ped.pz = ped.z;
  ped.pheading = ped.heading;
  ped.startled = false;
  const gx = (ped.vx || 0) * dt, gz = (ped.vz || 0) * dt;
  ped.x += gx;
  ped.z += gz;
  ped.gx = (ped.glided ? ped.gx : 0) + gx;
  ped.gz = (ped.glided ? ped.gz : 0) + gz;
  // The legs keep walking too (taken back by catchUp's full step).
  const ds = (Math.hypot(gx, gz) / STRIDE_LEN) * TAU;
  ped.stride = (ped.stride + ds) % TAU;
  ped.gs = (ped.glided ? ped.gs : 0) + ds;
  ped.glided = true;
}
// The step after a glide: back to where the last full step left the
// walker, one step of twice the dt from there, drawn from the glided place.
export function catchUp(ped, dt, ctx) {
  const x = ped.x, z = ped.z, h = ped.heading;
  ped.x -= ped.gx;
  ped.z -= ped.gz;
  ped.stride = (ped.stride - ped.gs + TAU) % TAU;
  ped.glided = false;
  ped.gx = ped.gz = ped.gs = 0;
  stepPed(ped, dt * 2, ctx);
  ped.px = x;
  ped.pz = z;
  ped.pheading = h;
  return ped;
}

export function stepPed(ped, dt, ctx) {
  ped.px = ped.x;
  ped.pz = ped.z;
  ped.pheading = ped.heading;
  ped.startled = false;
  if (!ped.active || !(dt > 0)) return ped;
  // Knocked out, never killed (Teen rating): after PED_WAKE_T s out cold a
  // passer-by comes to, gets up and runs off from the player. (Combat
  // counts lifeT; a body already fading out of sight stays down.)
  if (ped.life === 'out' && ped.lifeT >= PED_WAKE_T && !(ped.fade > 0)) wakePed(ped, ctx);
  // Knocked down, out or getting up: combat moves them, not their legs.
  if (ped.life && ped.life !== 'ok') {
    ped.vx = ped.vz = ped.speed = 0;
    ped.moving = false;
    ped.act = 'down';
    releaseSeat(ped);
    return ped;
  }
  const { city, collision, vehicles, player } = ctx;
  // The system snapshots the craft once a step (ctx.vs); alone, each call does.
  const vs = ctx.vs && ctx.vs.list === vehicles ? ctx.vs : snapVehicles(vehicles, VS_LOCAL);

  // --- Decide what to do. ---
  if (ped.panicT > 0) {
    ped.panicT -= dt;
    ped.state = 'fleeing';
    if (ped.panicT <= 0) {
      ped.panicT = 0;
      resumeWalking(ped, ctx);
    }
  } else if (ped.state === 'fleeing') {
    ped.fleeT += dt;
    scanThreat(ped, vs, HYSTERESIS);
    if (!TH.found && ped.fleeT > 0.4) resumeWalking(ped, ctx);
  } else {
    scanThreat(ped, vs, 0);
    if (TH.found) startFlee(ped, ctx);
  }

  if (ctx.city) sense(ped, dt, ctx, vs);

  // A siren vehicle coming up the road: step to the curb side and wait.
  // This is not a scare: no panic, no heat, nobody runs into traffic.
  if (ped.asideT > 0) ped.asideT -= dt;
  if (ped.leaveT > 0) ped.leaveT -= dt;
  const sirens = ctx.sirens;
  if (sirens && sirens.length && ped.panicT <= 0 && ped.state !== 'fleeing') {
    for (let i = 0; i < sirens.length; i++) {
      if (!asideNeed(ped, sirens[i], AS)) continue;
      const was = ped.asideT > 0;
      ped.asideT = ASIDE_HOLD;
      if (AS.need > 0) {
        ped.atx = ped.x + AS.dx * (AS.need + 0.3);
        ped.atz = ped.z + AS.dz * (AS.need + 0.3);
      } else if (!was) {
        ped.atx = ped.x;
        ped.atz = ped.z;
      }
    }
  }

  // --- Wanted velocity. ---
  let wvx = 0, wvz = 0, accel = 8;
  const st = ped.state;
  if (st === 'fleeing' && ped.panicT > 0) {
    accel = 12;
    // Running from gunfire: away from the source, sliding along walls.
    wvx = ped.fdx * ped.fleeSpeed;
    wvz = ped.fdz * ped.fleeSpeed;
    if (ped.vx * ped.fdx + ped.vz * ped.fdz < 1.2 && ped.fleeT > 0.3) {
      // Blocked: turn a quarter away and keep going.
      const t = ped.fdx;
      ped.fdx = -ped.fdz * ped.dir;
      ped.fdz = t * ped.dir;
      ped.fleeT = 0;
      ped.senseT = 0.8; // let the turn run before the road sense looks again
    }
    ped.fleeT += dt;
  } else if (st === 'fleeing') {
    accel = 40;
    // Keep jumping until clear of the path; then stand still.
    scanThreat(ped, vs, 0);
    if (TH.found) {
      wvx = ped.fdx * ped.fleeSpeed;
      wvz = ped.fdz * ped.fleeSpeed;
    }
  } else if (st === 'waiting') {
    // At the curb: stand and face the far side until the walk phase or a gap.
    ped.waitT += dt;
    ped.heading = Math.atan2(ped.cdz, ped.cdx);
    if (mayCross(ctx.city.nodes[ped.crossNode], ped.crossHoriz, ctx.time || 0, vs.a, vs.n, ped.cs)) {
      ped.state = 'crossing';
      ped.hurry = false;
      if (ctx.stats) {
        ctx.stats.started++;
        const nd = ctx.city.nodes[ped.crossNode];
        if (nd && nd.signal && signalState(nd, ped.crossHoriz, ctx.time || 0) === 'red') ctx.stats.onRed++;
      }
    } else if (ped.waitT > MAX_WAIT) {
      ped.crossCool = 20;
      if (ctx.stats) ctx.stats.gaveUp++;
      resumeWalking(ped, ctx);
    }
  } else if (st === 'crossing') {
    // Straight across to the far curb, briskly; hurry when a car closes.
    const ex = ped.cs.ex - ped.x, ez = ped.cs.ez - ped.z;
    const d = Math.sqrt(ex * ex + ez * ez);
    accel = 10;
    if (d < 0.8) landCrossing(ped, ctx);
    else {
      const sp = ped.hurry ? HURRY_SPEED : CROSS_SPEED;
      wvx = (ex / d) * sp;
      wvz = (ez / d) * sp;
    }
  } else if (st === 'sitting') {
    accel = 20;
    ped.timer -= dt;
    if (ped.timer <= 0) resumeWalking(ped, ctx);
  } else if (st === 'paused' || st === 'chatting') {
    // An onlooker turns to what it watches.
    if (ped.lookT > 0) {
      ped.lookT -= dt;
      ped.heading = angleDiff(ped.heading + angleDiff(ped.lookH, ped.heading) * Math.min(1, WATCH_TURN * dt), 0);
    }
    ped.timer -= dt;
    if (ped.timer <= 0) {
      if (st === 'chatting') resumeWalking(ped, ctx);
      else if (!(ped.crossBusy && ped.timer > -CROSS_ASK_HOLD)) ped.state = ped.kind === 'jog' ? 'jogging' : 'walking';
    }
  } else {
    let tx, tz, pace;
    if (st === 'jogging') {
      tx = ped.tx;
      tz = ped.tz;
      pace = ped.jogPace;
      if ((tx - ped.x) * (tx - ped.x) + (tz - ped.z) * (tz - ped.z) < 1.44) {
        pickJogTarget(ped);
        tx = ped.tx;
        tz = ped.tz;
      }
    } else {
      pace = ped.pace;
      const b0 = ped.block;
      const q = pointAt(ped.block, ped.s);
      tx = q.x;
      tz = q.z;
      const ex = tx - ped.x, ez = tz - ped.z;
      if (ex * ex + ez * ez < 1) {
        // Close enough to the carrot: it moves on.
        ped.s += ped.dir * pace * dt;
        ped.travel += pace * dt;
      }
      if (ped.crossCool > 0) ped.crossCool -= dt;
      else if (ctx.findLine && ped.kind === 'loop' && b0.seg && !b0.onStreet && b0.na !== undefined) tryCross(ped, ctx);
      ped.nextPause -= dt;
      if (ped.nextPause <= 0 && ped.state === 'walking') {
        ped.nextPause = ped.rng.range(8, 25);
        ped.state = 'paused';
        ped.timer = ped.rng.range(1.5, 5);
      }
    }
    const ex = tx - ped.x, ez = tz - ped.z;
    const d = Math.sqrt(ex * ex + ez * ez);
    if (d > 0.05) {
      const sp = d < 0.3 ? pace * (d / 0.3) : pace;
      wvx = (ex / d) * sp;
      wvz = (ez / d) * sp;
    }
    // Stuck behind something? Skip the target ahead (or choose another).
    if (ped.speed < pace * 0.3) {
      ped.stuckT += dt;
      if (ped.stuckT > 1.2) {
        ped.stuckT = 0;
        if (st === 'jogging') pickJogTarget(ped);
        else ped.s += ped.dir * 3;
      }
    } else ped.stuckT = 0;
  }

  // Nobody runs or jumps off the sidewalk into the roadway (0.16.1 glitch C,
  // the owner: "people jump in front of the car"): a flight that would be on
  // the road within a step or two holds at the curb instead. (A panic run
  // then turns a quarter, as when a wall blocks it.)
  // Spots the ground has not worked out keep the last answer while the work
  // queue asks them (a step or two).
  let hold = false;
  if (st === 'fleeing' && city && (wvx !== 0 || wvz !== 0)) {
    if (ctx.ask) {
      const r = curbHoldTry(city, ped.x, ped.z, wvx, wvz);
      if (r >= 0) hold = ped.curbHeld = r === 1;
      else {
        hold = ped.curbHeld === true;
        if (!ped.curbAsk && (ctx.curbJobs | 0) < FLEE_JOBS) {
          ped.curbAsk = true;
          ctx.curbJobs = (ctx.curbJobs | 0) + 1;
          const sp = Math.sqrt(wvx * wvx + wvz * wvz), ux = wvx / sp, uz = wvz / sp;
          ctx.ask(curbJob(ped, ctx, city, ped.x, ped.z, ped.x + ux * 1.4, ped.z + uz * 1.4, ped.x + ux * 0.7, ped.z + uz * 0.7), true);
        }
      }
    } else hold = curbHold(city, ped.x, ped.z, wvx, wvz);
  }
  if (hold) {
    wvx = 0;
    wvz = 0;
    accel = 40;
  }

  if (ped.leaveT > 0 && ped.asideT <= 0 && st !== 'fleeing' && st !== 'crossing') {
    const ex = ped.ltx - ped.x, ez = ped.ltz - ped.z;
    const d = Math.sqrt(ex * ex + ez * ez);
    accel = 12;
    wvx = wvz = 0;
    if (d > 0.1) {
      wvx = (ex / d) * CROSS_SPEED;
      wvz = (ez / d) * CROSS_SPEED;
    }
  }
  if (ped.asideT > 0 && st !== 'fleeing') {
    const ex = ped.atx - ped.x, ez = ped.atz - ped.z;
    const d = Math.sqrt(ex * ex + ez * ez);
    accel = 12;
    wvx = wvz = 0;
    if (d > 0.1) {
      wvx = (ex / d) * ASIDE_WALK;
      wvz = (ez / d) * ASIDE_WALK;
    }
  }

  // --- Move. ---
  const k = Math.min(1, accel * dt);
  ped.vx += (wvx - ped.vx) * k;
  ped.vz += (wvz - ped.vz) * k;
  const ox = ped.x, oz = ped.z;
  let nx = ox + ped.vx * dt, nz = oz + ped.vz * dt;

  // Step out of the way of the player on foot.
  if (player && !player.vehicle && !(player.y > 2)) {
    const ex = nx - player.x, ez = nz - player.z;
    const rr = 1.0;
    const d2 = ex * ex + ez * ez;
    if (d2 < rr * rr) {
      const d = Math.sqrt(d2);
      const push = Math.min(rr - d, 3 * dt);
      if (d > 1e-6) {
        nx += (ex / d) * push;
        nz += (ez / d) * push;
      } else nx += push;
    }
  }

  // Craft bodies: never stand inside one. A car or a tank is its rectangle
  // (R6), left at once by the nearest side (the ped slides along it); a
  // boat or an aircraft its circle: slow ones push gently, fast ones (a last
  // resort, the dodge should have worked) at once.
  let crafted = false;
  if (vs.list) crafted = pushFromCrafts(ped, vs, nx, nz, dt);
  if (crafted) { nx = PP.x; nz = PP.z; }

  // Buildings and trees (then the craft again, when a wall moved the ped
  // back against one).
  if (collision) {
    const r = collision.resolveCircle(nx, nz, RADIUS, 0);
    if (r.hit && crafted && pushFromCrafts(ped, vs, r.x, r.z, dt)) {
      const r2 = collision.resolveCircle(PP.x, PP.z, RADIUS, 0);
      nx = r2.x;
      nz = r2.z;
    } else {
      nx = r.x;
      nz = r.z;
    }
  }
  // Stay on the island.
  if (city && city.isGround && !city.isGround(nx, nz) && city.isGround(ox, oz)) {
    nx = ox;
    nz = oz;
  }
  if (!Number.isFinite(nx) || !Number.isFinite(nz)) {
    nx = ox;
    nz = oz;
    ped.vx = ped.vz = 0;
  }
  ped.x = nx;
  ped.z = nz;
  // On the ground (curbs): the same height function as the cars.
  // (Asked only after a move, and where the ground has not worked the spot out
  // yet the height waits a step or two for the work queue: 0.17.0 asked for
  // every person every step, most of this system's time and its cold spikes.)
  if (!ctx.ask) {
    if (city) ped.y = groundFn(city)(nx, nz);
  } else if ((nx !== ped.gx || nz !== ped.gz) && (ped.gTick = !ped.gTick)) {
    // Every second step of a move (an inch of walking): the ask is the dearest line of a step.
    if (city.surfaceTry(nx, nz) >= 0) {
      ped.y = groundFn(city)(nx, nz);
      ped.gx = nx;
      ped.gz = nz;
    } else askSpot(ped, ctx, nx, nz);
  }

  const dist = Math.hypot(nx - ox, nz - oz);
  ped.speed = dist / dt;
  ped.moving = ped.speed > 0.2;
  ped.vx = (nx - ox) / dt;
  ped.vz = (nz - oz) / dt;
  ped.stride = (ped.stride + (dist / STRIDE_LEN) * TAU) % TAU;
  if (ped.speed > 0.3) {
    const want = Math.atan2(nz - oz, nx - ox);
    ped.heading = angleDiff(ped.heading + angleDiff(want, ped.heading) * Math.min(1, 10 * dt), 0);
  }
  ped.act = actOf(ped);
  return ped;
}

// The craft pushes of one ped step from (nx, nz): the result in PP; true
// when any craft touched the ped.
const PP = { x: 0, z: 0 };
const PR = { x: 0, z: 0, nx: 0, nz: 0, depth: 0 };
function pushFromCrafts(ped, vs, nx, nz, dt) {
  let hit = false;
  {
    const a = vs.a;
    for (let i = 0, o = 0; i < vs.n; i++, o += VS_N) {
      if (a[o + VS_F] === 0 || a[o + VS_Y] > 3) continue;
      const ex = nx - a[o + VS_X], ez = nz - a[o + VS_Z];
      if (ex > 12 || ex < -12 || ez > 12 || ez < -12) continue;
      if (a[o + VS_HL] > 0) {
        const q = pushOutOfRect(nx, nz, RADIUS, a[o + VS_X], a[o + VS_Z], a[o + VS_H], a[o + VS_HL], a[o + VS_HW], PR);
        if (!(q.depth > 0)) continue;
        // The car's own speed toward the ped, from its middle (PLAN_V3 2.3
        // item 5), whichever side the ped is pushed out by.
        const ed = Math.sqrt(ex * ex + ez * ez) || 1;
        const closing = (a[o + VS_VX] || 0) * (ex / ed) + (a[o + VS_VZ] || 0) * (ez / ed);
        if (closing > (ped.bumpV || 0)) {
          ped.bumpBy = vs.list[i];
          ped.bumpV = closing;
        }
        nx = q.x;
        nz = q.z;
        hit = true;
        continue;
      }
      const rr = a[o + VS_R] * 0.6 + RADIUS;
      const d2 = ex * ex + ez * ez;
      if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2);
      const cvx = a[o + VS_VX], cvz = a[o + VS_VZ];
      const fast = cvx * cvx + cvz * cvz > MOVING * MOVING;
      const push = fast ? rr - d : Math.min(rr - d, 5 * dt);
      if (d > 1e-6) {
        // Remember a hard hit for combat (closing speed along the push).
        // The car's own speed toward the ped (never the ped's, PLAN_V3 2.3 item 5).
        const closing = (cvx || 0) * (ex / d) + (cvz || 0) * (ez / d);
        if (closing > (ped.bumpV || 0)) {
          ped.bumpBy = vs.list[i];
          ped.bumpV = closing;
        }
        nx += (ex / d) * push;
        nz += (ez / d) * push;
      } else nx += push;
      hit = true;
    }
  }
  PP.x = nx;
  PP.z = nz;
  return hit;
}

// ---------------------------------------------------------------------
// System
// ---------------------------------------------------------------------
// How busy each kind of place is through the day (hour 0..23, linear
// between hours): town centers peak at lunch and in the evening, beach
// and parks in the afternoon, homes in the morning and evening, docks
// and works in working hours (docs/PLAN_V1.md W8).
const PROFILES = {
  city: [0.1, 0.08, 0.06, 0.05, 0.06, 0.1, 0.25, 0.5, 0.75, 0.8, 0.85, 0.95, 1, 1, 1, 0.95, 0.95, 1, 0.95, 0.85, 0.7, 0.55, 0.35, 0.2],
  leisure: [0.03, 0.02, 0.02, 0.02, 0.03, 0.08, 0.2, 0.35, 0.5, 0.7, 0.9, 1, 1, 1, 1, 1, 0.95, 0.85, 0.7, 0.5, 0.3, 0.15, 0.08, 0.05],
  home: [0.05, 0.03, 0.03, 0.03, 0.05, 0.15, 0.4, 0.7, 0.6, 0.45, 0.45, 0.5, 0.55, 0.55, 0.5, 0.5, 0.6, 0.8, 0.85, 0.8, 0.6, 0.35, 0.15, 0.08],
  work: [0.03, 0.03, 0.03, 0.03, 0.05, 0.2, 0.5, 0.85, 0.95, 0.95, 0.95, 0.8, 0.8, 0.95, 0.95, 0.9, 0.7, 0.4, 0.2, 0.1, 0.05, 0.04, 0.03, 0.03],
};
const PROFILE_OF = {
  downtown: PROFILES.city, midtown: PROFILES.city, beach: PROFILES.leisure, park: PROFILES.leisure,
  residential: PROFILES.home, docks: PROFILES.work, industrial: PROFILES.work,
};
// Walkers per 100 m of sidewalk loop at the busiest hour.
export const DENSITY = {
  downtown: 2.4, midtown: 1.8, beach: 2.2, park: 1.6, residential: 0.9, docks: 0.4, industrial: 0.3, airfield: 0,
};
const BLOCK_MAX = 10; // most walkers on one block or plaza
export function crowdAt(district, clock) {
  const prof = PROFILE_OF[district];
  if (!prof) return 0;
  const h = (((clock % 24) + 24) % 24);
  const i = Math.floor(h), f = h - i;
  return prof[i] + (prof[(i + 1) % 24] - prof[i]) * f;
}
// Walkers a block or plaza holds at this hour.
export function blockCapacity(b, clock) {
  const d = b.dens || DENSITY[b.district] || 0;
  if (!(d > 0)) return 0;
  const per = b.seg ? b.len : 2 * (b.x1 - b.x0 + b.z1 - b.z0 - INSET * 4);
  return Math.min(BLOCK_MAX, Math.round((per / 100) * d * crowdAt(b.district, clock)));
}
const NEAR = 25, FAR = 110, RECYCLE = 150;
// People where the player looks (D 2026-12-30: "driving through a ghost town").
// At 30 mph on Ocean Drive 23 people were alive and 5 in sight (Low: 12 and 2):
// they stood all round the car, most behind it or behind buildings. From a car
// driven over GO_SPEED m/s a block ahead (within the AHEAD_COS cone) is chosen
// AHEAD_W times as readily and one behind BEHIND_W times, and a walker left
// RECYCLE_BEHIND m behind and out of the picture gives up its place. The
// number alive (the tier's row) is the same.
// Onlookers (D 2026-12-30: "the way the NPCs act and interact"): people
// walking within reach of something worth a look stop, turn to it and watch
// for WATCH_T s: the player's stunt landing (WATCH_STUNT_R), a crash of the
// player's car (WATCH_CRASH_R, from WATCH_IMPACT up), its horn (WATCH_HORN_R)
// and a slide at speed (WATCH_SLIDE_R). WATCH_SHARE of them do; nobody
// crossing, running, hurt or seated. No new body or draw: a pause that faces
// the event. Events 'pedWatches' (ped, kind) for the sound.
export const WATCH_SHARE = 0.75, WATCH_T = [2.5, 5.5], WATCH_TURN = 6, WATCH_AGAIN = 2.5;
export const WATCH_STUNT_R = 45, WATCH_CRASH_R = 32, WATCH_HORN_R = 20, WATCH_SLIDE_R = 26, WATCH_IMPACT = 4, WATCH_SLIP = 0.6, WATCH_SLIDE_SPEED = 8;
export const GO_SPEED = 4, AHEAD_COS = 0.35, AHEAD_W = 4, BEHIND_W = 0.2, RECYCLE_BEHIND = 70;
// Someone just walking, standing or talking (not hurt, running or seated: those stay to be seen).
const plainWalker = (p) => !p.down && !p.dead && !p.seat && (p.state === 'walking' || p.state === 'jogging' || p.state === 'paused' || p.state === 'chatting');
const FAR_SEEN = 60; // m: a new walker in plain view only this far off
const FAR_SEEN_DRIVING = 90; // from a car, which closes the distance in seconds
// Chatting pairs: about this share of the people alive stand talking. Under
// it a new person on a street is more likely one of a pair, and every
// CHAT_SCANS scans a far walker or two give up their places to one (a pair
// only appears with two places free, which a full street never has).
const CHAT_SHARE = 0.2, CHAT_SCANS = 4, CHAT_TRY = 5;
// A bench with no sidewalk line within SEAT_LINE m (the promenade benches of
// the beach strip stand a lawn's width, 40 m, from Ocean Drive's sidewalk)
// takes the nearest line within SEAT_LINE_FAR m when no roadway lies between.
const SEAT_LINE = 30, SEAT_LINE_FAR = 60;
const NEAR_FIRST = 8, FAR_FIRST = 80; // first fill and after a jump: people close around the camera
const JUMP = 150; // m moved between two scans that counts as a teleport
const SKY = 120; // above this altitude nobody is simulated
const SEA = -150; // this far out at sea nobody is simulated
const CELL = 128;
const SIDE_GAP = 2.4; // walking line, meters beyond the curb
const SEG_MIN = 20; // shortest sidewalk line worth using
const PED_DENSITY = 3.2; // walkers per 100 m on each line of a pedestrian street

// Walkable places: the city blocks plus the sidewalk on both sides of
// every street in the core, as lines walked out and back (real maps).
// Each has the id / district / x0..z1 fields a block has. Indexed by a
// coarse grid so a scan only looks near.
function buildAreas(city) {
  const areas = city.blocks.slice();
  // A region map is played whole (0.13.5): the old core box of the whole
  // map (MIAMI_CORE) left the Beach, North, West and South streets
  // without sidewalk walkers. It still trims the whole box (tests only).
  const inCore = city.region ? null : city.inCore;
  const nodes = city.nodes, edges = city.edges;
  if (edges && nodes && city.districtOf) {
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if (e.bridge || e.causeway) continue;
      const na = nodes[e.a], nb = nodes[e.b];
      const L = e.length;
      if (!(L > 0)) continue;
      const ux = (nb.x - na.x) / L, uz = (nb.z - na.z) / L;
      const t0 = (e.horizontal ? na.hx : na.hz) + 4, t1 = L - (e.horizontal ? nb.hx : nb.hz) - 4;
      const len = t1 - t0;
      if (!(len >= SEG_MIN)) continue;
      const mx = na.x + ux * (t0 + t1) / 2, mz = na.z + uz * (t0 + t1) / 2;
      if (inCore && !inCore(mx, mz)) continue;
      const district = city.districtOf(mx, mz);
      if (!(DENSITY[district] > 0)) continue;
      // The walking line SIDE_GAP past each curb: the cross section's
      // middle lies `off` right of the node line (a tight divided pair),
      // and a divided one-way has its raised median, not a sidewalk, along
      // its left curb (docs/MAP.md edge contract).
      const mid = e.off || 0;
      if (e.ped) {
        // A pedestrian street is paved curb to curb: two busy lines on the
        // street itself, a quarter of its width either side of the middle.
        for (let side = -1; side <= 1; side += 2) pushLine(areas, na, ux, uz, t0, len, mid + side * e.width / 4, district, PED_DENSITY, true, e);
        continue;
      }
      for (let side = -1; side <= 1; side += 2) {
        if (side < 0 && e.median > 0) continue;
        pushLine(areas, na, ux, uz, t0, len, mid + side * (e.width / 2 + SIDE_GAP), district, 0, false, e);
      }
    }
  }
  // Parks, plazas and beaches (real maps): a stroll along the long axis of
  // each big enough lot, kept on that lot (lineUsable). Parks and beaches
  // count as their own district for the hour of the crowd.
  if (city.lots && city.lotAt) {
    for (const l of city.lots) {
      if (!WALK_LOTS.has(l.type)) continue;
      const w = l.x1 - l.x0, h = l.z1 - l.z0, long = Math.max(w, h);
      if (!(long >= SEG_MIN + 8) || !(Math.min(w, h) >= 8)) continue;
      const cx = (l.x0 + l.x1) / 2, cz = (l.z0 + l.z1) / 2;
      if (inCore && !inCore(cx, cz)) continue;
      const district = l.type === 'plaza' ? l.district : l.type;
      if (!(DENSITY[district] > 0)) continue;
      const ux = w >= h ? 1 : 0, uz = w >= h ? 0 : 1, len = long - 8;
      LP.x = cx - ux * (long / 2); LP.z = cz - uz * (long / 2);
      pushLine(areas, LP, ux, uz, 4, len, 0, district, 0, true);
      areas[areas.length - 1].lot = l.id;
    }
  }
  const grid = new Map();
  for (let i = 0; i < areas.length; i++) {
    const b = areas[i];
    if (!((b.dens || DENSITY[b.district]) > 0)) continue;
    for (let cx = Math.floor(b.x0 / CELL); cx <= Math.floor(b.x1 / CELL); cx++) {
      for (let cz = Math.floor(b.z0 / CELL); cz <= Math.floor(b.z1 / CELL); cz++) {
        const key = cx * 8192 + cz;
        let list = grid.get(key);
        if (!list) grid.set(key, (list = []));
        list.push(i);
      }
    }
  }
  return { areas, grid };
}

const WALK_LOTS = new Set(['park', 'plaza', 'beach']);
const LP = { x: 0, z: 0 };

// One walking line `o` m right of the node line, `len` m from t0 on.
function pushLine(areas, na, ux, uz, t0, len, o, district, dens, onStreet, e) {
  const ax = na.x + ux * t0 - uz * o, az = na.z + uz * t0 + ux * o;
  const bx = ax + ux * len, bz = az + uz * len;
  areas.push({
    id: areas.length, x0: Math.min(ax, bx), z0: Math.min(az, bz), x1: Math.max(ax, bx), z1: Math.max(az, bz),
    district, seg: true, ax, az, ux, uz, len, ok: 0, dens, onStreet,
    na: e ? e.a : undefined, nb: e ? e.b : undefined, horiz: e ? !!e.horizontal : false,
  });
}

// A sidewalk line is used once checked clear of buildings and the road
// (done on first use, so the city start pays nothing).
function lineUsable(city, b) {
  if (b.ok) return b.ok === 1;
  let bad = 0, n = 0;
  for (let s = 0; s < b.len; s += 6, n++) {
    pointAt(b, s);
    if ((city.inBuilding && city.inBuilding(PT.x, PT.z, 0.6)) || (!b.onStreet && inRoadway(city, PT.x, PT.z))) bad++;
    else if (b.lot !== undefined) {
      // A lot stroll: on that lot, on land, off every road.
      const l = city.lotAt(PT.x, PT.z);
      if (!l || l.id !== b.lot || (city.onRoad && city.onRoad(PT.x, PT.z)) || (city.isLand && !city.isLand(PT.x, PT.z))) bad++;
    }
  }
  b.ok = bad <= n * 0.08 ? 1 : 2;
  return b.ok === 1;
}

// lineUsable in slices (the same rule and the same answer in b.ok).
function* lineJob(city, b) {
  let bad = 0, n = 0, cheap = 0;
  for (let s = 0; s < b.len; s += 6, n++) {
    pointAt(b, s);
    const x = PT.x, z = PT.z;
    if (++cheap >= WORK_POINTS) { cheap = 0; yield 0; }
    if ((city.inBuilding && city.inBuilding(x, z, 0.6)) || (!b.onStreet && (yield* inRoadwayJob(city, x, z, sliceOver)))) bad++;
    else if (b.lot !== undefined) {
      const l = city.lotAt(x, z);
      if (!l || l.id !== b.lot || (city.onRoad && city.onRoad(x, z)) || (city.isLand && !city.isLand(x, z))) bad++;
    }
  }
  b.ok = bad <= n * 0.08 ? 1 : 2;
  b.asked = false;
}

export function createPeds(game, { max = 30 } = {}) {
  const city = game.city;
  const slots = []; // { ped, mesh }
  const pool = []; // walker bodies built ahead by warm(), not yet in a slot
  const ctx = { city, collision: game.collision, vehicles: game.vehicles, player: game.player, sirens: [], vs: createVehicleSnap(), time: 0, findLine: null, moveBlock: null, stats: { started: 0, landed: 0, onRed: 0, atEnd: 0, noRoad: 0, noLine: 0, gaveUp: 0 } };
  const { areas: blocks, grid } = buildAreas(city);
  const onBlock = new Int16Array(blocks.length); // active peds per block or plaza
  // The sidewalk line (not a pedestrian street) within 4 m of (x, z), and
  // when (dx, dz) is given, running along it; never `skip`. For landing a
  // crossing and for a person who ended far from their line.
  // The work queue (see WORK_SLICES_PER_STEP): crossings and seats first, then
  // sidewalk lines, the nearest to the player first.
  // (The sliced ask belongs to the city's own ground: attached here beside its surfaceAt.)
  if (typeof city.surfaceAt === 'function' && typeof city.surfaceAtJob !== 'function') {
    const G = groundOf(city);
    if (G && G.surfaceAt === city.surfaceAt && G.surfaceAtJob && G.surfaceTry) { city.surfaceAtJob = G.surfaceAtJob; city.surfaceTry = G.surfaceTry; }
  }
  const slow = typeof city.surfaceAtJob === 'function' && typeof city.surfaceTry === 'function';
  const workNow = [], workLines = [];
  let job = null;
  const ask = (gen, first) => { if (first) workNow.push(gen); };
  const askLine = (b) => { if (!b.asked) { b.asked = true; workLines.push(b); } };
  if (slow) ctx.ask = ask;
  function runWork() {
    for (let k = 0; k < WORK_SLICES_PER_STEP; k++) {
      if (!job) {
        if (workNow.length) job = workNow.shift();
        else if (workLines.length) {
          const px = game.player.x, pz = game.player.z;
          let at = 0, bd = Infinity;
          for (let i = 0; i < workLines.length; i++) {
            const b = workLines[i];
            const d = Math.abs((b.x0 + b.x1) / 2 - px) + Math.abs((b.z0 + b.z1) / 2 - pz);
            if (d < bd) { bd = d; at = i; }
          }
          const b = workLines[at];
          workLines[at] = workLines[workLines.length - 1];
          workLines.pop();
          if (b.ok) continue; // checked meanwhile by an asker's own job (findLineJob)
          // Left far behind: forgotten, asked again when someone needs it.
          if (bd > 900) { b.asked = false; continue; }
          job = lineJob(city, b);
        } else return;
      }
      if (job.next().done) job = null;
    }
  }
  const pendingLines = []; // the unchecked lines the last findLine passed over (at most 8)
  ctx.findLine = (x, z, dx, dz, skip, r2 = 16) => {
    ctx.linePending = false;
    pendingLines.length = 0;
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let best = null, bd = r2;
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (let gz = cz - 1; gz <= cz + 1; gz++) {
        const list = grid.get(gx * 8192 + gz);
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const b = blocks[list[k]];
          if (!b.seg || b.onStreet || b === skip || b.na === undefined) continue;
          if (dx !== 0 || dz !== 0) { const dot = b.ux * dx + b.uz * dz; if (dot < 0.85 && dot > -0.85) continue; }
          // Only a line near enough to be the answer is worth a check (an
          // unchecked line 300 m off kept every bench and landing waiting).
          const d2 = segDist2(x, z, b.ax, b.az, b.ax + b.ux * b.len, b.az + b.uz * b.len, TT);
          if (d2 >= bd) continue;
          if (!b.ok) {
            if (slow) { // answered on a later step, or by the asker's own job (findLineJob)
              askLine(b);
              ctx.linePending = true;
              if (pendingLines.length < 8) pendingLines.push(b);
              continue;
            }
            if (!lineUsable(city, b)) continue;
          }
          if (b.ok === 2) continue;
          if (d2 < bd) { bd = d2; best = b; }
        }
      }
    }
    return best;
  };
  // findLine for a job on the work queue: the unchecked lines near the spot
  // are checked right in the job (a crossing's landing waits for its own
  // line, not for the whole street's queue). Returns the line or null.
  ctx.findLineJob = function* (x, z, dx, dz, skip, r2 = 16) {
    for (let k = 0; k < 8; k++) {
      const nb = ctx.findLine(x, z, dx, dz, skip, r2);
      if (nb || !ctx.linePending) return nb;
      const list = pendingLines.slice();
      for (let i = 0; i < list.length; i++) if (!list[i].ok) yield* lineJob(city, list[i]);
    }
    return null;
  };
  ctx.moveBlock = (ped, nb) => {
    if (ped.block) onBlock[ped.block.id]--;
    ped.block = nb;
    onBlock[nb.id]++;
  };
  const cand = new Int32Array(blocks.length);
  const candW = new Float32Array(blocks.length);
  const seenScan = new Int32Array(blocks.length);
  let scanNo = 0, lastX = NaN, lastZ = NaN;
  const clockNow = () => (Number.isFinite(game.clock) ? game.clock : 12);
  let timer = 0;
  let active = 0;
  let first = true;
  let hidden = false;
  let lineChecks = 0; // sidewalk lines checked this step
  let lineSkipped = false; // a pick passed over lines left for a later step
  let fillLeft = 0; // spawns the last scan asked for, made a couple a step
  let firstLeft = 1; // s: the start fill may place people anywhere for this long
  let misses = 0;
  let chatters = 0, chatScan = 0; // people chatting now; scans since room was made for a pair
  let chatDue = 0; // scans left in which the next person on a street is one of a pair
  let chatWait = CHAT_SCANS; // scans to the next room; it doubles while no pair comes of it (a park, a street in plain view)
  let warmTick = 0, warmNext = 0; // body geometry of every look, built ahead
  // The body geometry of every look (near and far, 3 to 20 ms each at 1x),
  // built one a drawn frame after the first frames of play (game.later), so
  // the first crowd of a check or a teleport refill finds them cached instead
  // of building them inside a step (the 12.8 ms peds call of 0.14.0, docs/PERF.md).
  // The step-side cadence below stays as the fallback where there is no
  // later queue.
  if (game.scene && typeof game.later === 'function') {
    for (let k = 0; k < PERSON_PALETTES.length * 2; k++) game.later(() => { personGeometry(PERSON_PALETTES[k >> 1], k & 1); });
  }
  // Blocks with a sidewalk loop, in a grid (nearestBlock no longer walks
  // every block).
  const loopIds = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.seg || b.district === 'airfield' || b.x1 - b.x0 < INSET * 2 + 2 || b.z1 - b.z0 < INSET * 2 + 2) continue;
    loopIds.push(i);
  }
  const loopIndex = createGridIndex(loopIds.length, (k, o) => {
    const b = blocks[loopIds[k]];
    o.x0 = b.x0; o.z0 = b.z0; o.x1 = b.x1; o.z1 = b.z1;
  }, 96);

  // The far crowd: one instanced draw (render/crowd.js). Only with a scene.
  const STAGE_MAX = 48;
  let crowd = null; // made at the first draw: nothing is built while the system is made
  const NEAR_MAX = 25, NEAR_MIN = 12, NEAR_MIN_LOW = 8; // m: the skinned ring around the camera
  let nearR = NEAR_MAX;
  const drawn = { skinned: 0, crowd: 0, behind: 0 };
  let drawLow = false, drawX = 0, drawZ = 0, drawR2 = 0, skinned = 0, far = 0;
  // The camera of this picture, for the people behind it (core/viewside.js); null: every near person is posed.
  const BEHIND_M = 3; // m: a body lying down reaches 2.5 m from its place
  let viewPos = null, viewQ = null;
  const staged = []; // figures placed by stage(): drawn, never simulated (proof scripts, previews)
  function drawOne(s, alpha) {
    const ped = s.ped;
    const dx = ped.x - drawX, dz = ped.z - drawZ;
    // A seated person is drawn on the bench itself (the logic keeps the body beside its solid box).
    const seat = ped.seat && ped.act === 'sit' && ped.life === 'ok' ? ped.seat : null;
    const near = !crowd || dx * dx + dz * dz < drawR2 || ped.life !== 'ok' || ped.hitT > 0 || ped.fade > 0;
    // Behind the camera (people cast no shadow of their own): not posed and
    // not drawn, near or far. Still counted, so the near ring is the size it was.
    const behind = viewPos !== null && aheadOf(viewPos, viewQ, seat ? seat.x : ped.x, ped.y || 0, seat ? seat.z : ped.z) < -BEHIND_M;
    if (near) {
      skinned++;
      if (behind) {
        s.mesh.visible = false;
        drawn.behind++;
        return;
      }
      s.mesh.visible = true;
      setPersonCheap(s.mesh, drawLow);
      updatePersonMesh(s.mesh, ped, alpha);
      if (seat) {
        s.mesh.position.x = seat.x;
        s.mesh.position.z = seat.z;
        s.mesh.rotation.y = -seat.h;
      }
      if (ped.life !== 'ok') layDown(s.mesh, ped);
      else if (s.mesh.rotation.z !== 0) s.mesh.rotation.z = 0;
    } else {
      far++;
      s.mesh.visible = false;
      if (behind) {
        drawn.behind++;
        return;
      }
      const x = seat ? seat.x : ped.px + (ped.x - ped.px) * alpha, z = seat ? seat.z : ped.pz + (ped.z - ped.pz) * alpha;
      const h = seat ? seat.h : ped.pheading + angleDiff(ped.heading, ped.pheading) * alpha;
      crowd.add(x, ped.y || 0, z, h, personPose(s.mesh, ped), s.mesh.userData.person.look);
    }
  }
  // Replace the staged figures. Each item: { x, z, heading, act, speed, look } (look: palette index).
  function stage(list) {
    for (let i = 0; i < staged.length; i++) releasePersonMesh(staged[i].mesh);
    staged.length = 0;
    for (let i = 0; list && i < list.length && i < STAGE_MAX; i++) {
      const it = list[i], sp = it.speed || 0;
      const mesh = createPersonMesh(PERSON_PALETTES[(it.look === undefined ? i : it.look) % PERSON_PALETTES.length]);
      if (game.scene) game.scene.add(mesh);
      staged.push({ mesh, ped: { active: true, x: it.x, z: it.z, px: it.x, pz: it.z, y: it.y || 0, heading: it.heading || 0, pheading: it.heading || 0, moving: sp > 0, speed: sp, stride: i * 1.3, act: it.act || (sp > 3 ? 'run' : sp > 0 ? 'walk' : 'idle'), life: 'ok', hitT: 0, fade: 0, chat0: it.chat0 || 0, timer: it.timer || 0, chatRole: it.chatRole || 0, chatMate: !!it.chatMate } });
    }
    return staged.length;
  }

  // Clothes for a new walker from the place it appears in (render/personlooks.js):
  // swimwear and sundresses on the sand, suits downtown, joggers in the parks;
  // never swimwear off the beach. A private random source, so the walkers'
  // own rolls (game.rng) are the same as before. Only looks whose bodies are
  // built already are used: dressing never builds inside a step.
  const lookRng = createRng(0x7ea5e1);
  const STREET_LOOKS = [], SHORE_LOOKS = [], SAND_LOOKS = [];
  for (let i = 0; i < PERSON_PALETTES.length; i++) {
    const z = PERSON_PALETTES[i].zone;
    if (z !== 'beach') STREET_LOOKS.push(i);
    SHORE_LOOKS.push(i);
    if (z !== 'city') SAND_LOOKS.push(i); // no suits on the sand
  }
  function dressFor(slot, block, street = false) {
    if (!game.scene || !block) return;
    const d = street ? '' : block.district;
    const sand = block.lot !== undefined && d === 'beach';
    const share = ZONE_SHARE[sand ? 'beachLot' : d];
    let list = sand ? SAND_LOOKS : d === 'beach' ? SHORE_LOOKS : STREET_LOOKS;
    if (share && lookRng.next() < share[1]) list = LOOKS_BY_ZONE[share[0]];
    const pal = PERSON_PALETTES[list[Math.floor(lookRng.next() * list.length)]];
    if (pal && lookReady(pal)) dressPerson(slot.mesh, pal);
  }

  function freeSlot() {
    for (let i = 0; i < slots.length; i++) if (!slots[i].ped.active) return slots[i];
    if (slots.length >= max) return null;
    // A body built ahead (warm) when there is one: building one here was up
    // to 7.5 ms at a 4x throttle, two in one step at times (the 16 ms peds
    // step of the fast-drive bench, campaign 3). The same palette pick
    // either way, so the seeded run is unchanged.
    const pal = game.rng.pick(PERSON_PALETTES);
    const mesh = pool.length ? pool.pop() : createPersonMesh(pal);
    if (mesh.userData.person.palette !== pal) dressPerson(mesh, pal);
    mesh.visible = false;
    if (mesh.rotation) mesh.rotation.order = 'YXZ'; // lets layDown tip it over
    if (game.scene) game.scene.add(mesh);
    const slot = { ped: createPed(game.rng), mesh };
    slots.push(slot);
    return slot;
  }

  function deactivate(slot) {
    const p = slot.ped;
    if (p.block) onBlock[p.block.id]--;
    if (p.seat) { p.seat.taken = false; p.seat = null; }
    removeActor(game, p);
    p.active = false;
    p.block = null;
    slot.mesh.visible = false;
  }

  function hideAll() {
    for (let i = 0; i < slots.length; i++) if (slots[i].ped.active) deactivate(slots[i]);
    active = 0;
    hidden = true;
  }

  function cap() {
    const q = clamp(+drawnQuality(game) || 1, 0.25, 1);
    // Fewer people at night and where the place is quiet at this hour.
    const busy = crowdAt(city.districtOf ? city.districtOf(game.player.x, game.player.z) : 'downtown', clockNow());
    const n = Math.max(1, Math.round(max * q * (0.3 + 0.7 * busy)));
    // The Low tier never has more people alive than its table row (A2).
    return q < 1 ? Math.min(n, tierFor(q).peopleAlive) : n;
  }

  // Is the point probably hidden from the player?
  function unseen(px, pz, x, z) {
    if (!collision_lineClear(px, pz, x, z)) return true;
    if (game.camHeading === undefined) return false;
    // From the camera itself when there is one (it stands several meters behind the player).
    const cp = game.camera && game.camera.position;
    const cx = cp && Number.isFinite(cp.x) ? cp.x : px, cz = cp && Number.isFinite(cp.z) ? cp.z : pz;
    const a = Math.atan2(z - cz, x - cx);
    return Math.abs(angleDiff(a, game.camHeading)) > 1.1;
  }
  function collision_lineClear(x0, z0, x1, z1) {
    return game.collision.lineClear(x0, z0, x1, z1);
  }

  // Pick a block or plaza near the player by weight (busier places at
  // this hour and closer ones first). Returns it or null.
  // The way the player's car is going, while it is driven (scan sets it).
  let goSet = false, goX = 1, goZ = 0;
  function pickBlock(px, pz, nearMin, farMax) {
    let n = 0, total = 0;
    const clock = clockNow();
    scanNo++;
    const c0x = Math.floor((px - farMax) / CELL), c1x = Math.floor((px + farMax) / CELL);
    const c0z = Math.floor((pz - farMax) / CELL), c1z = Math.floor((pz + farMax) / CELL);
    for (let cx = c0x; cx <= c1x; cx++) {
      for (let cz = c0z; cz <= c1z; cz++) {
        const list = grid.get(cx * 8192 + cz);
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const i = list[k];
          if (seenScan[i] === scanNo) continue;
          seenScan[i] = scanNo;
          const b = blocks[i];
          if (onBlock[i] >= blockCapacity(b, clock)) continue;
          const dx = px < b.x0 ? b.x0 - px : px > b.x1 ? px - b.x1 : 0;
          const dz = pz < b.z0 ? b.z0 - pz : pz > b.z1 ? pz - b.z1 : 0;
          const d = Math.hypot(dx, dz);
          if (d > farMax) continue;
          // Farthest corner must reach into the band too.
          const fx = Math.max(Math.abs(px - b.x0), Math.abs(px - b.x1));
          const fz = Math.max(Math.abs(pz - b.z0), Math.abs(pz - b.z1));
          if (Math.hypot(fx, fz) < nearMin) continue;
          if (b.seg) {
            if (!b.ok) {
              if (slow) { askLine(b); lineSkipped = true; continue; } // answered by the work queue
              if (lineChecks >= LINE_CHECKS_PER_STEP) { lineSkipped = true; continue; } // checked on a later step
              lineChecks++;
            }
            if (!lineUsable(city, b)) continue;
          }
          cand[n] = i;
          let w = (b.dens || DENSITY[b.district]) * (d < 40 ? 3 : d < 80 ? 2 : 1);
          // From a moving car the people are put where it is going (AHEAD_W, BEHIND_W).
          if (goSet) {
            const mx = (b.x0 + b.x1) / 2 - px, mz = (b.z0 + b.z1) / 2 - pz, ml = Math.hypot(mx, mz) || 1;
            const c = (mx * goX + mz * goZ) / ml;
            w *= c > AHEAD_COS ? AHEAD_W : c < -AHEAD_COS ? BEHIND_W : 1;
          }
          candW[n] = w;
          total += candW[n];
          n++;
        }
      }
    }
    if (n === 0) return null;
    let r = game.rng.next() * total;
    for (let i = 0; i < n; i++) {
      r -= candW[i];
      if (r <= 0) return blocks[cand[i]];
    }
    return blocks[cand[n - 1]];
  }

  function spawnOne(px, pz, anywhere) {
    const slot = freeSlot();
    if (!slot) return false;
    const nearMin = anywhere ? NEAR_FIRST : NEAR, farMax = anywhere ? FAR_FIRST : FAR;
    const block = pickBlock(px, pz, nearMin, farMax);
    if (!block) return false;
    const ped = slot.ped;
    const rng = game.rng;
    const park = block.district === 'park' && !block.seg;
    const lim = cap();
    let kind = park ? (rng.chance(0.5) ? 'jog' : 'loop') : (rng.chance(chatters < CHAT_SHARE * lim ? 0.6 : 0.3) || chatDue > 0) && active + 1 < lim ? 'chat' : 'loop';
    if (kind === 'chat' && spawnsLeft(game) < 2) kind = 'loop'; // a pair is two spawns
    let ok = false;
    const pv = game.player.vehicle;
    const drv = !!pv && pv.kind === 'car';
    const dhx = drv ? Math.cos(pv.heading) : 1, dhz = drv ? Math.sin(pv.heading) : 0, dsp = drv ? Math.abs(pv.speed || 0) : 0;
    for (let tries = 0; tries < 10 && !ok; tries++) {
      placePed(ped, block, rng, kind);
      // A third of the walkers on a street's sidewalk start 3 to 30 m from a corner, walking to it.
      if (kind === 'loop' && block.seg && !block.onStreet && block.na !== undefined && block.len > 40 && rng.chance(0.35)) {
        const r = rng.range(3, 30);
        if (rng.chance(0.5)) { ped.dir = 1; ped.s = block.len - r; } else { ped.dir = -1; ped.s = r; }
        const q = pointAt(block, ped.s);
        setPos(ped, q.x, q.z);
        ped.crossCool = 0;
      }
      const d = Math.hypot(ped.x - px, ped.z - pz);
      if (d < nearMin || d > farMax) continue;
      // Never ahead of the player's moving car (core/pedsense.js spawnAhead).
      if (drv && spawnAhead(px, pz, dhx, dhz, dsp, ped.x, ped.z)) continue;
      if (unseen(px, pz, ped.x, ped.z) || anywhere) ok = true;
      // Visible but far: an acceptable last resort, taken where it is (it
      // was the last try's place before 0.13.5, which could be 25 m off
      // in plain view: a pop-in).
      else if (d > (drv ? FAR_SEEN_DRIVING : FAR_SEEN) && tries >= 6) ok = true;
    }
    ped.active = ok;
    if (!ok) return false;
    if (game.actors && !addActor(game, ped)) {
      ped.active = false;
      return false;
    }
    takeSpawn(game);
    if (kind === 'jog') {
      const r = game.collision.resolveCircle(ped.x, ped.z, RADIUS, 0);
      setPos(ped, r.x, r.z);
    }
    onBlock[block.id]++;
    active++;
    dressFor(slot, block);
    if (kind === 'chat') {
      const other = freeSlot();
      if (other && (!game.actors || addActor(game, other.ped))) {
        dressFor(other, block);
        takeSpawn(game);
        pairWith(ped, other.ped);
        onBlock[block.id]++;
        active++;
        chatters += 2;
        chatDue = 0;
        chatWait = CHAT_SCANS;
        other.mesh.visible = true;
      } else ped.kind = 'loop', ped.state = 'walking';
    }
    slot.mesh.visible = true;
    return true;
  }

  function scan() {
    const px = game.player.x, pz = game.player.z;
    // A teleport or respawn: fill again around the new place at once.
    if (Number.isFinite(lastX) && Math.hypot(px - lastX, pz - lastZ) > JUMP) {
      first = true;
      firstLeft = 1;
    }
    lastX = px;
    lastZ = pz;
    const pv = game.player.vehicle;
    const sp = pv && pv.kind === 'car' ? Math.hypot(pv.vx || 0, pv.vz || 0) : 0;
    goSet = sp > GO_SPEED;
    if (goSet) { goX = pv.vx / sp; goZ = pv.vz / sp; }
    // Recycle the far ones and count. Behind a driven car they go sooner
    // (RECYCLE_BEHIND, out of the picture only), for people ahead.
    active = 0;
    chatters = 0;
    for (let i = 0; i < slots.length; i++) {
      const p = slots[i].ped;
      if (!p.active) continue;
      const dx = p.x - px, dz = p.z - pz, d = Math.hypot(dx, dz);
      const left = goSet && d > RECYCLE_BEHIND && dx * goX + dz * goZ < -AHEAD_COS * d && plainWalker(p) && !inView(game, p.x, p.z, 1);
      if (d > RECYCLE || p.fade >= 1 || left) deactivate(slots[i]);
      else {
        active++;
        if (p.state === 'chatting') chatters++;
      }
    }
    const limit = cap();
    // Too many after a quality drop: let the farthest go.
    while (active > limit) {
      let far = -1, fd = -1;
      for (let i = 0; i < slots.length; i++) {
        const p = slots[i].ped;
        if (!p.active || p.state === 'sitting') continue;
        const d = Math.hypot(p.x - px, p.z - pz);
        if (d > fd) { fd = d; far = i; }
      }
      if (far < 0) break;
      deactivate(slots[far]);
      active--;
    }
    // Too few pairs talking on a full street: the farthest walkers (never
    // one within 30 m) leave two places, and the next person is a pair.
    // The pair is tried on every scan for CHAT_TRY scans (it must appear
    // out of sight); when none came, the next room is made later.
    if (first) { chatScan = 0; chatDue = 0; chatWait = CHAT_SCANS; } else if (chatDue > 0) {
      if (--chatDue === 0) chatWait = Math.min(chatWait * 2, 64);
    } else if (chatters < CHAT_SHARE * limit && limit >= 4 && ++chatScan >= chatWait) {
      chatScan = 0;
      chatDue = CHAT_TRY;
      for (let n = 0; n < 2 && active + 1 >= limit; n++) {
        const far = farWalker(px, pz);
        if (far < 0) break;
        deactivate(slots[far]);
        active--;
      }
    }
    fillLeft = first ? limit + 6 : active < limit * 0.6 ? 3 : 1;
    misses = 0;
    fill();
    trySit(px, pz, first);
  }

  // The spawns the last scan asked for, a couple a step through the shared
  // spawn gate (core/spatial.js): the start crowd fills over the first
  // second instead of in one step.
  function fill() {
    if (fillLeft <= 0) return;
    const px = game.player.x, pz = game.player.z;
    const limit = cap();
    let tries = 0;
    while (fillLeft > 0 && active < limit && spawnsLeft(game) > 0) {
      if (++tries > SPAWN_TRIES_PER_STEP) break; // the rest on the next step
      lineSkipped = false;
      if (spawnOne(px, pz, first)) {
        fillLeft--;
        continue;
      }
      // Lines still to check: not a miss, try again next step.
      if (lineSkipped) break;
      fillLeft--;
      if (++misses > (first ? 12 : 3)) {
        fillLeft = 0;
        break;
      }
    }
    if (active >= limit) fillLeft = 0;
    if (fillLeft <= 0 && firstLeft <= 0) first = false;
  }

  // Benches: the lots' own dressing (city.dressLot), read one lot a step as
  // the player nears it; people sit on free ones (docs/DESIGN_SB.md C1).
  const SIT_MAX = 8;
  const lotGrid = new Map();
  const benchCache = new Map(); // lot id -> [{ x, z, h, taken }]
  let lotsReady = false;
  const benchPending = new Set();
  function indexLots() {
    lotsReady = true;
    const lots = city.lots;
    if (!lots || typeof city.dressLot !== 'function') return;
    for (let i = 0; i < lots.length; i++) {
      const l = lots[i];
      if (l.type === 'carpark' || l.type === 'garage') continue;
      for (let cx = Math.floor(l.x0 / CELL); cx <= Math.floor(l.x1 / CELL); cx++) {
        for (let cz = Math.floor(l.z0 / CELL); cz <= Math.floor(l.z1 / CELL); cz++) {
          const key = cx * 8192 + cz;
          let list = lotGrid.get(key);
          if (!list) lotGrid.set(key, (list = []));
          list.push(l);
        }
      }
    }
  }
  function benchesOf(l, build) {
    let arr = benchCache.get(l.id);
    if (arr || !build) return arr;
    arr = [];
    const feats = city.dressLot(l, []);
    for (let i = 0; i < feats.length; i++) {
      const f = feats[i];
      if (f.kind === 'bench') arr.push({ x: f.x, z: f.z, h: f.heading || 0, taken: false });
    }
    benchCache.set(l.id, arr);
    return arr;
  }
  function trySit(px, pz, anywhere) {
    if (!lotsReady) indexLots();
    if (lotGrid.size === 0 || spawnsLeft(game) < 1) return;
    let seated = 0;
    for (let i = 0; i < slots.length; i++) if (slots[i].ped.active && slots[i].ped.state === 'sitting') seated++;
    if (seated >= SIT_MAX) return;
    const cx0 = Math.floor((px - FAR) / CELL), cx1 = Math.floor((px + FAR) / CELL);
    const cz0 = Math.floor((pz - FAR) / CELL), cz1 = Math.floor((pz + FAR) / CELL);
    let built = 0;
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const list = lotGrid.get(cx * 8192 + cz);
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const l = list[k];
          if (l.x1 < px - FAR || l.x0 > px + FAR || l.z1 < pz - FAR || l.z0 > pz + FAR) continue;
          let arr = benchCache.get(l.id);
          if (!arr) {
            // Dressing a lot costs hundreds of map queries: in the later queue (idle frames) when there is one.
            if (typeof game.later === 'function') {
              if (!benchPending.has(l.id) && benchPending.size < 4) { benchPending.add(l.id); game.later(() => { benchesOf(l, true); benchPending.delete(l.id); }); }
              continue;
            }
            if (built >= 1) continue;
            built++;
            arr = benchesOf(l, true);
          }
          for (let j = 0; j < arr.length; j++) {
            const b = arr[j];
            if (b.taken) continue;
            const d = Math.hypot(b.x - px, b.z - pz);
            if (d > FAR || (d < NEAR && !anywhere)) continue;
            if (!anywhere && !unseen(px, pz, b.x, b.z) && d < FAR_SEEN) continue;
            if (game.rng.next() > (anywhere ? 0.6 : 0.25)) continue;
            if (seatOn(b)) return;
          }
        }
      }
    }
  }
  // The farthest plain walker over 30 m from (px, pz), or -1: the one who
  // gives up a place to a sitter or a pair.
  function farWalker(px, pz) {
    let far = -1, fd = 30 * 30;
    for (let i = 0; i < slots.length; i++) {
      const p = slots[i].ped;
      if (!p.active || p.kind !== 'loop' || (p.state !== 'walking' && p.state !== 'paused') || (p.life && p.life !== 'ok')) continue;
      const d = (p.x - px) * (p.x - px) + (p.z - pz) * (p.z - pz);
      if (d > fd) { fd = d; far = i; }
    }
    return far;
  }
  // The sidewalk line a person on bench b belongs to (where they walk on
  // when they get up): the nearest within SEAT_LINE m, or a farther one
  // (SEAT_LINE_FAR) when the straight way to it crosses no roadway.
  function seatLine(b) {
    if (b.line !== undefined) return b.line;
    if (b.asked) return null;
    if (slow) {
      // The whole look (the lines near it checked as needed, then the way
      // to a far one) in one job: a bench in view gets its line in a step
      // or two instead of waiting for every line around it in the queue.
      b.asked = true;
      ask(seatJob(b), true);
      return null;
    }
    let line = ctx.findLine(b.x, b.z, 0, 0, null, SEAT_LINE * SEAT_LINE);
    if (!line) {
      line = ctx.findLine(b.x, b.z, 0, 0, null, SEAT_LINE_FAR * SEAT_LINE_FAR);
      if (line) {
        const q = pointAt(line, nearestS(line, b.x, b.z));
        const ex = q.x - b.x, ez = q.z - b.z;
        const n = Math.ceil(Math.sqrt(ex * ex + ez * ez) / 2);
        for (let k = 1; k < n && line; k++) if (inRoadway(city, b.x + (ex * k) / n, b.z + (ez * k) / n)) line = null;
      }
    }
    b.line = line;
    return line;
  }
  // seatLine in slices: the near lines, then a far one and the roadway test
  // on the way to it. Still unsure (lines left unchecked): asked again later.
  function* seatJob(b) {
    let line = yield* ctx.findLineJob(b.x, b.z, 0, 0, null, SEAT_LINE * SEAT_LINE);
    let pending = ctx.linePending; // read before the next yield (other asks reset it)
    if (!line && !pending) {
      line = yield* ctx.findLineJob(b.x, b.z, 0, 0, null, SEAT_LINE_FAR * SEAT_LINE_FAR);
      pending = ctx.linePending;
      if (line) {
        const q = pointAt(line, nearestS(line, b.x, b.z));
        const ex = q.x - b.x, ez = q.z - b.z;
        const n = Math.ceil(Math.sqrt(ex * ex + ez * ez) / 2);
        for (let k = 1; k < n && line; k++) if (yield* inRoadwayJob(city, b.x + (ex * k) / n, b.z + (ez * k) / n, sliceOver)) line = null;
      }
    }
    if (line || !pending) b.line = line;
    b.asked = false;
  }
  function seatOn(b) {
    const line = seatLine(b);
    if (!line) return false;
    if (active >= cap()) {
      // Full: a walker far off gives up the place (sitters count toward the cap).
      const far = farWalker(game.player.x, game.player.z);
      if (far < 0) return false;
      deactivate(slots[far]);
      active--;
    }
    const slot = freeSlot();
    if (!slot) return false;
    const ped = slot.ped;
    placePed(ped, line, game.rng, 'loop');
    setPos(ped, b.x, b.z);
    if (game.actors && !addActor(game, ped)) { ped.active = false; ped.block = null; return false; }
    takeSpawn(game);
    ped.state = 'sitting';
    ped.timer = game.rng.range(60, 180);
    ped.heading = ped.pheading = b.h;
    ped.s = nearestS(line, b.x, b.z);
    ped.seat = b;
    b.taken = true;
    onBlock[line.id]++;
    active++;
    dressFor(slot, line);
    slot.mesh.visible = true;
    return true;
  }

  // Nearest block that has a sidewalk loop (for a ped placed off-loop).
  function nearestBlock(x, z) {
    const k = loopIndex.nearest(x, z, 4000);
    if (k >= 0) return blocks[loopIds[k]];
    return nearestBlockScan(x, z);
  }
  function nearestBlockScan(x, z) {
    let best = null, bd = Infinity;
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.seg || b.district === 'airfield' || b.x1 - b.x0 < INSET * 2 + 2 || b.z1 - b.z0 < INSET * 2 + 2) continue;
      const dx = x < b.x0 ? b.x0 - x : x > b.x1 ? x - b.x1 : 0;
      const dz = z < b.z0 ? b.z0 - z : z > b.z1 ? z - b.z1 : 0;
      const d = dx * dx + dz * dz;
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    return best;
  }

  // A driver who bailed out of a car (task 27): a ped at (x, z) running
  // from (fx, fz). Takes a free slot, else recycles the farthest ped.
  // Returns the ped or null.
  function spawnFleeing(x, z, fx, fz, time = PANIC_T + 2) {
    if (hidden || !Number.isFinite(x) || !Number.isFinite(z)) return null;
    let slot = freeSlot();
    const px = game.player.x, pz = game.player.z;
    if (!slot) {
      let far = -1, fd = -1;
      for (let i = 0; i < slots.length; i++) {
        const p = slots[i].ped;
        if (!p.active) continue;
        const d = (p.x - px) * (p.x - px) + (p.z - pz) * (p.z - pz);
        if (d > fd) { fd = d; far = i; }
      }
      if (far < 0) return null;
      deactivate(slots[far]);
      active--;
      slot = slots[far];
    }
    const block = nearestBlock(x, z);
    if (!block) return null;
    const ped = slot.ped;
    placePed(ped, block, game.rng, 'loop');
    setPos(ped, x, z);
    ped.s = nearestS(block, x, z);
    if (game.actors && !addActor(game, ped)) {
      ped.active = false;
      ped.block = null;
      return null;
    }
    onBlock[block.id]++;
    active++;
    scarePed(ped, fx, fz, time);
    dressFor(slot, block, true); // a driver who bailed out: street clothes
    slot.mesh.visible = true;
    return ped;
  }

  // Gunfire nearby or someone knocked down: everyone close runs.
  function scareAround(x, z, r) {
    const r2 = r * r;
    for (let i = 0; i < slots.length; i++) {
      const p = slots[i].ped;
      if (!p.active) continue;
      const dx = p.x - x, dz = p.z - z;
      if (dx * dx + dz * dz < r2) scarePed(p, x, z);
    }
  }
  // People walking within r of (x, z) stop and turn to watch; returns how many.
  let watchGate = 0, watched = 0;
  function watchAround(x, z, r, kind) {
    const now = game.time || 0;
    if (now < watchGate) return 0;
    watchGate = now + WATCH_AGAIN;
    const r2 = r * r;
    let n = 0;
    for (let i = 0; i < slots.length; i++) {
      const p = slots[i].ped;
      if (!p.active || p.state !== 'walking' || p.kind !== 'loop' || p.crossBusy || p.down || p.dead || (p.life && p.life !== 'ok')) continue;
      const dx = x - p.x, dz = z - p.z, d2 = dx * dx + dz * dz;
      if (d2 > r2 || d2 < 4 || !p.rng.chance(WATCH_SHARE)) continue;
      p.state = 'paused';
      p.timer = p.rng.range(WATCH_T[0], WATCH_T[1]);
      p.speed = 0;
      p.lookT = p.timer;
      p.lookH = Math.atan2(dz, dx);
      n++;
      if (game.events.emit) game.events.emit('pedWatches', p, kind);
    }
    watched += n;
    return n;
  }
  // The player's car, where it is driven: its horn and its slides draw looks.
  let hornWas = false;
  function watchPlayer() {
    const pl = game.player, v = pl && pl.vehicle;
    if (!v || v.kind !== 'car' || (game.replay && game.replay.active)) { hornWas = false; return; }
    const horn = !!(game.input && game.input.held && game.input.held('horn'));
    if (horn && !hornWas) watchAround(v.x, v.z, WATCH_HORN_R, 'horn');
    hornWas = horn;
    if ((v.slip || 0) > WATCH_SLIP && Math.hypot(v.vx || 0, v.vz || 0) > WATCH_SLIDE_SPEED) watchAround(v.x, v.z, WATCH_SLIDE_R, 'slide');
  }
  if (game.events && game.events.on) {
    game.events.on('stunt', (e) => {
      const v = e && e.player && game.player ? game.player.vehicle : null;
      if (v && e.ok) watchAround(v.x, v.z, WATCH_STUNT_R, 'stunt');
    });
    game.events.on('vehicleImpact', (v, hard) => {
      if (v && game.player && v === game.player.vehicle && hard >= WATCH_IMPACT) watchAround(v.x, v.z, WATCH_CRASH_R, 'crash');
    });
    game.events.on('shot', (s) => scareAround(s.x, s.z, SHOT_SCARE));
    game.events.on('down', (d) => {
      if (d && d.target) scareAround(d.target.x, d.target.z, DOWN_SCARE);
    });
    game.events.on('explosion', (e) => scareAround(e.x, e.z, SHOT_SCARE));
  }

  return {
    name: 'peds',
    // People within r of (x, z) stop and watch it (`kind` goes with the event); how many did.
    watchAround,
    get watched() { return watched; },
    // Up to n look bodies built now (game.finishWarm); true while some are left.
    // Every look's body geometry, then the walkers' bodies themselves (up
    // to `max`, kept for freeSlot), n at a time; true while work is left.
    warm(n) {
      let k = 0;
      for (; k < n && game.scene && warmNext < PERSON_PALETTES.length * 2; k++) {
        personGeometry(PERSON_PALETTES[warmNext >> 1], warmNext & 1);
        warmNext++;
      }
      for (; k < n && game.scene && slots.length + pool.length < max; k++) pool.push(createPersonMesh(PERSON_PALETTES[pool.length % PERSON_PALETTES.length]));
      return !!game.scene && (warmNext < PERSON_PALETTES.length * 2 || slots.length + pool.length < max);
    },
    get count() { return active; },
    slots,
    spawnFleeing,
    stats: ctx.stats,
    fixedUpdate(dt) {
      const p = game.player;
      if (p.y > SKY || (city.shoreDist && city.shoreDist(p.x, p.z) < SEA)) {
        if (!hidden) hideAll();
        return;
      }
      if (hidden) {
        hidden = false;
        first = true;
        firstLeft = 1;
        timer = 0;
      }
      beginSpawnStep(game, SPAWNER.peds);
      lineChecks = 0;
      ctx.stepNo = (ctx.stepNo | 0) + 1;
      if (slow) runWork();
      // Meshes built ahead: one look's body (near or far) every third step
      // in the first seconds, so a new face in the crowd later is no hitch.
      // (Behind the title one every step, and game.finishWarm builds what is left at Play:
      // in play they were 2 to 10 ms hitches for the first five seconds, plan 2.2.)
      // Then the walkers' own bodies, the same way (freeSlot takes them).
      if (game.scene && (++warmTick % 3 === 0 || (game.titleCam && game.titleCam.active))) {
        if (warmNext < PERSON_PALETTES.length * 2) {
          personGeometry(PERSON_PALETTES[warmNext >> 1], warmNext & 1);
          warmNext++;
        } else if (slots.length + pool.length < max) pool.push(createPersonMesh(PERSON_PALETTES[pool.length % PERSON_PALETTES.length]));
      }
      timer -= dt;
      if (timer <= 0) {
        timer = 0.5;
        scan();
      } else fill();
      if (first) {
        firstLeft -= dt;
        if (firstLeft <= 0 && fillLeft <= 0) first = false;
      } else firstLeft = 0;
      watchPlayer();
      ctx.vehicles = game.vehicles;
      ctx.time = game.time || 0;
      ctx.senseLeft = 4;
      ctx.player = p;
      collectSirens(game.vehicles, ctx.sirens);
      snapVehicles(game.vehicles, ctx.vs);
      const px = p.x, pz = p.z, odd = ctx.stepNo & 1;
      for (let i = 0; i < slots.length; i++) {
        const ped = slots[i].ped;
        if (!ped.active) continue;
        // Far, calm walkers think every other step (twice the dt) and glide
        // on their velocity in between, so the drawn motion stays smooth;
        // the full step starts from where the last one left them.
        const fx = ped.x - px, fz = ped.z - pz;
        if (fx * fx + fz * fz > HALF_RATE_R2 && calmFar(ped)) {
          if (((i & 1) ^ odd) === 1) { glide(ped, dt); continue; }
          if (ped.glided) catchUp(ped, dt, ctx);
          else stepPed(ped, dt, ctx);
        } else if (ped.glided) catchUp(ped, dt, ctx);
        else stepPed(ped, dt, ctx);
        if (ped.startled) game.events.emit('pedStartled', ped);
        if (ped.vanish) { deactivate(slots[i]); continue; }
        // Faded out after a knock-out: free the slot (respawns out of view).
        if (ped.fade >= 1) deactivate(slots[i]);
      }
    },
    // Who is drawn how (B2): people inside the near ring get the skinned
    // body, everybody else goes into the one-call crowd. The ring shrinks
    // while more than the tier's skinned count are inside it, never under
    // NEAR_MIN. People who are down, hit or fading are always skinned.
    get crowd() { return crowd; },
    get drawn() { return drawn; },
    get nearRing() { return nearR; },
    stage,
    render(alpha) {
      if (hidden) {
        if (crowd) { crowd.begin(); crowd.end(); }
        return;
      }
      if (!crowd && game.scene) {
        crowd = createCrowd(max + STAGE_MAX);
        game.scene.add(crowd.mesh);
      }
      const q = drawnQuality(game) ?? 1;
      const cam = game.camera && game.camera.position ? game.camera.position : game.player;
      drawLow = q < 1;
      drawX = cam.x;
      drawZ = cam.z;
      drawR2 = nearR * nearR;
      skinned = 0;
      far = 0;
      drawn.behind = 0;
      const c3 = game.camera && game.camera.quaternion && game.camera.position ? game.camera : null;
      viewPos = c3 ? c3.position : null;
      viewQ = c3 ? c3.quaternion : null;
      if (crowd) crowd.begin();
      for (let i = 0; i < slots.length; i++) if (slots[i].ped.active) drawOne(slots[i], alpha);
      for (let i = 0; i < staged.length; i++) {
        // Staged figures walk on the spot: only the stride moves.
        const w = staged[i].ped;
        if (w.moving) w.stride = (w.stride + (w.speed / 60 / STRIDE_LEN) * TAU) % TAU;
        drawOne(staged[i], 1);
      }
      if (crowd) crowd.end();
      drawn.skinned = skinned;
      drawn.crowd = far;
      const want = tierFor(q).peopleSkinned;
      const min = drawLow ? NEAR_MIN_LOW : NEAR_MIN;
      if (skinned > want) nearR = Math.max(min, nearR * 0.97);
      else if (skinned < want) nearR = Math.min(NEAR_MAX, nearR * 1.02);
    },
  };
}
