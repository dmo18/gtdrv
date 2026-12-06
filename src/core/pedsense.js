// What a pedestrian knows about the street (docs/DESIGN_SB.md C1). Pure: no
// three.js, no DOM, no allocation per call (results go to scratch objects the
// caller passes in). The ped system (src/systems/peds.js) steps people with
// these rules:
//   - cross only where a walking line ends at a street and another line on
//     the far side continues it (a corner), on the walk phase of a signal, or
//     at a junction without a signal when no car arrives within GAP_T s;
//   - never choose a target on the carriageway except the far curb of a crossing;
//   - flee toward the curb, never along or into the roadway.
import { onCarriageway } from '../world/footprint.js';
import { signalState } from '../world/citygen.js';
import { PEOPLE } from './realfeel.js';

export const WALK_SPEED = PEOPLE.walk; // m/s, from realfeel.js
export const CROSS_SPEED = PEOPLE.brisk; // a crossing is walked briskly
export const HURRY_SPEED = 3.2; // a car closing on a person in the road
export const GAP_T = 4; // s: no car may reach the crossing within this plus the walk
export const SIGNAL_GAP_T = 1.2; // on a walk phase only a late car matters
export const MAX_WAIT = 45; // s at a curb before giving up and walking on
export const PROBE_MAX = 30; // m: widest roadway crossed
export const CAR_FAST = 12; // m/s: a car this fast within CAR_NEAR scares people
export const CAR_NEAR = 9; // m
export const CAR_PATH = 3.5; // m: the fast car's line passes this close to the person
// No new person appears ahead of the player's moving car: within SPAWN_AHEAD_M
// (plus 2 s of the car's speed) along its heading and SPAWN_AHEAD_SIDE to either side.
export const SPAWN_AHEAD_M = 40, SPAWN_AHEAD_SIDE = 20, SPAWN_AHEAD_MOVING = 2;

// Layout of the craft snapshot of peds.js (createVehicleSnap): stride and slots.
export const VS_STRIDE = 10, VS_X = 0, VS_Z = 1, VS_VX = 2, VS_VZ = 3, VS_Y = 4, VS_F = 6;

/** True when (x, z) is on a street's roadway (curb to curb) or a junction. */
export function inRoadway(city, x, z) {
  // The drawn ground says road too (paved gaps and junction fans between strips).
  return onCarriageway(city, x, z, 0.2) || (typeof city.surfaceAt === 'function' && city.surfaceAt(x, z) === 1);
}

/**
 * inRoadway when the answer is cheap: 1 on the roadway, 0 off it, -1 when the
 * drawn ground has not worked that spot out yet (city.surfaceTry; ask
 * inRoadwayJob). Without a surfaceTry it is inRoadway itself.
 */
export function inRoadwayTry(city, x, z) {
  if (onCarriageway(city, x, z, 0.2)) return 1;
  if (typeof city.surfaceAt !== 'function') return 0;
  if (typeof city.surfaceTry !== 'function') return city.surfaceAt(x, z) === 1 ? 1 : 0;
  const r = city.surfaceTry(x, z);
  return r < 0 ? -1 : r === 1 ? 1 : 0;
}

/**
 * inRoadway in slices, for ground nobody asked about yet (a cold ask of the
 * drawn ground costs up to a few ms on a phone): a generator that yields
 * between the ground's probes (city.surfaceAtJob, world/ground.js) and
 * returns exactly inRoadway(city, x, z). `over` says when a slice ends.
 */
export function* inRoadwayJob(city, x, z, over) {
  if (onCarriageway(city, x, z, 0.2)) return true;
  if (typeof city.surfaceAt !== 'function') return false;
  if (typeof city.surfaceAtJob !== 'function') return city.surfaceAt(x, z) === 1;
  return (yield* city.surfaceAtJob(x, z, over)) === 1;
}

function bad(city, x, z) {
  if (city.inBuilding && city.inBuilding(x, z, 0.5)) return true;
  if (city.isGround && !city.isGround(x, z)) return true;
  return false;
}

/**
 * From a curb point (x, z) looking along the unit vector (dx, dz): where does
 * the roadway start and end, and is there walkable ground just past it?
 * Result in out: sx, sz (roadway entry), ex, ez (landing, 1.2 m past the
 * far curb), len (entry to landing). False when there is no roadway within
 * 8 m, it is wider than PROBE_MAX, or the landing is a wall or water.
 */
export function crossingAhead(city, x, z, dx, dz, out) {
  let d = 0;
  while (d <= 8 && !inRoadway(city, x + dx * d, z + dz * d)) d += 0.5;
  if (d > 8) return false;
  const d0 = d;
  while (d <= PROBE_MAX && inRoadway(city, x + dx * d, z + dz * d)) d += 0.5;
  if (d > PROBE_MAX) return false;
  const ex = x + dx * (d + 1.2), ez = z + dz * (d + 1.2);
  if (inRoadway(city, ex, ez) || bad(city, ex, ez)) return false;
  out.sx = x + dx * d0; out.sz = z + dz * d0;
  out.ex = ex; out.ez = ez;
  out.len = d + 1.2 - d0;
  return true;
}

/** crossingAhead in slices (see inRoadwayJob): the same answer, the same out. */
export function* crossingAheadJob(city, x, z, dx, dz, out, over) {
  let d = 0;
  while (d <= 8 && !(yield* inRoadwayJob(city, x + dx * d, z + dz * d, over))) d += 0.5;
  if (d > 8) return false;
  const d0 = d;
  while (d <= PROBE_MAX && (yield* inRoadwayJob(city, x + dx * d, z + dz * d, over))) d += 0.5;
  if (d > PROBE_MAX) return false;
  const ex = x + dx * (d + 1.2), ez = z + dz * (d + 1.2);
  if ((yield* inRoadwayJob(city, ex, ez, over)) || bad(city, ex, ez)) return false;
  out.sx = x + dx * d0; out.sz = z + dz * d0;
  out.ex = ex; out.ez = ez;
  out.len = d + 1.2 - d0;
  return true;
}

/**
 * Is the crossing from (sx, sz) to (ex, ez) free of cars? `a` is the craft
 * snapshot (n craft). Any craft that would reach the line within `gap` s plus
 * the `dur` s of the walk blocks it; a craft standing on it blocks it.
 */
export function gapClear(a, n, sx, sz, ex, ez, dur, gap) {
  const sdx = ex - sx, sdz = ez - sz;
  const l2 = sdx * sdx + sdz * sdz || 1;
  for (let i = 0, o = 0; i < n; i++, o += VS_STRIDE) {
    if (a[o + VS_F] !== 1 || a[o + VS_Y] > 3) continue;
    const cx = a[o + VS_X], cz = a[o + VS_Z];
    if (cx < Math.min(sx, ex) - 160 || cx > Math.max(sx, ex) + 160 || cz < Math.min(sz, ez) - 160 || cz > Math.max(sz, ez) + 160) continue;
    let t = ((cx - sx) * sdx + (cz - sz) * sdz) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = sx + sdx * t, qz = sz + sdz * t;
    const rx = qx - cx, rz = qz - cz;
    const dist = Math.sqrt(rx * rx + rz * rz);
    if (dist < 2) return false;
    const vx = a[o + VS_VX], vz = a[o + VS_VZ];
    const sp = Math.sqrt(vx * vx + vz * vz);
    if (sp < 0.5) continue;
    if (rx * vx + rz * vz <= 0) continue; // moving away
    if (dist / sp < dur + gap) return false;
  }
  return true;
}

/**
 * May a person step off the curb now? With a signal at the junction: only
 * on the street's own green (walking along the street `horizontal` crosses
 * the other one, whose traffic is stopped then) and with no late car. With no
 * signal: when the gap rule holds.
 */
export function mayCross(node, horizontal, time, a, n, c) {
  const dur = c.len / CROSS_SPEED;
  if (node && node.signal) {
    if (signalState(node, horizontal, time) !== 'green') return false;
    if (signalState(node, horizontal, time + dur) === 'red') return false; // the light turns before the far curb
    return gapClear(a, n, c.sx, c.sz, c.ex, c.ez, dur, SIGNAL_GAP_T);
  }
  return gapClear(a, n, c.sx, c.sz, c.ex, c.ez, dur, GAP_T);
}

/** Largest speed (m/s) at which a craft within `range` m closes on (x, z). */
export function carClosing(a, n, x, z, range) {
  let best = 0;
  const r2 = range * range;
  for (let i = 0, o = 0; i < n; i++, o += VS_STRIDE) {
    if (a[o + VS_F] !== 1 || a[o + VS_Y] > 3) continue;
    const rx = x - a[o + VS_X], rz = z - a[o + VS_Z];
    const d2 = rx * rx + rz * rz;
    if (d2 > r2 || d2 < 1e-6) continue;
    const c = (a[o + VS_VX] * rx + a[o + VS_VZ] * rz) / Math.sqrt(d2);
    if (c > best) best = c;
  }
  return best;
}

/**
 * A fast craft passing near (x, z): writes its position to out (x, z) and
 * returns true. Fast: over CAR_FAST m/s, within CAR_NEAR m, not yet past.
 */
export function speederNear(a, n, x, z, out) {
  let best = CAR_NEAR * CAR_NEAR;
  let found = false;
  for (let i = 0, o = 0; i < n; i++, o += VS_STRIDE) {
    if (a[o + VS_F] !== 1 || a[o + VS_Y] > 3) continue;
    const vx = a[o + VS_VX], vz = a[o + VS_VZ];
    if (vx * vx + vz * vz < CAR_FAST * CAR_FAST) continue;
    const rx = x - a[o + VS_X], rz = z - a[o + VS_Z];
    const d2 = rx * rx + rz * rz;
    if (d2 >= best) continue;
    if (rx * vx + rz * vz < -2) continue; // the person is ahead or beside, not behind
    // Only a car whose line passes close: one going by in its lane does not
    // send the whole sidewalk running (0.16.1 glitch C).
    const sp = Math.sqrt(vx * vx + vz * vz);
    if (Math.abs(rx * vz - rz * vx) > CAR_PATH * sp) continue;
    best = d2;
    out.x = a[o + VS_X]; out.z = a[o + VS_Z];
    found = true;
  }
  return found;
}

const RING = 8;
const RC = new Float64Array(RING), RS = new Float64Array(RING);
for (let k = 0; k < RING; k++) { RC[k] = Math.cos((k / RING) * 2 * Math.PI); RS[k] = Math.sin((k / RING) * 2 * Math.PI); }

/**
 * The nearest point off the roadway (and clear of walls), searched in rings
 * of 12 directions 1.5 m apart up to 15 m. Result in out (x, z).
 */
export function leaveRoad(city, x, z, out) {
  for (let r = 1.5; r <= 15; r += 1.5) {
    for (let k = 0; k < RING; k++) {
      const px = x + RC[k] * r, pz = z + RS[k] * r;
      if (!inRoadway(city, px, pz) && !bad(city, px, pz)) {
        out.x = px; out.z = pz;
        return true;
      }
    }
  }
  return false;
}

/** leaveRoad in slices (see inRoadwayJob): the same answer, the same out. */
export function* leaveRoadJob(city, x, z, out, over) {
  for (let r = 1.5; r <= 15; r += 1.5) {
    for (let k = 0; k < RING; k++) {
      const px = x + RC[k] * r, pz = z + RS[k] * r;
      if (!(yield* inRoadwayJob(city, px, pz, over)) && !bad(city, px, pz)) {
        out.x = px; out.z = pz;
        return true;
      }
    }
  }
  return false;
}

const TURNS = [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2, Math.PI];
const TC = TURNS.map(Math.cos), TS = TURNS.map(Math.sin);

/**
 * A flee heading near (dx, dz) (unit) that does not lead into the roadway or a
 * wall within 3 m: the heading itself when it is fine, else the nearest turn
 * that is. Result in out (dx, dz); false when none is.
 */
export function safeFleeDir(city, x, z, dx, dz, out) {
  for (let k = 0; k < TURNS.length; k++) {
    const ux = dx * TC[k] - dz * TS[k], uz = dx * TS[k] + dz * TC[k];
    if (inRoadway(city, x + ux * 3, z + uz * 3) || bad(city, x + ux * 3, z + uz * 3)) continue;
    if (inRoadway(city, x + ux * 1.5, z + uz * 1.5)) continue;
    out.dx = ux; out.dz = uz;
    return true;
  }
  return false;
}

/** Point-to-segment distance squared; the parameter t in 0..1 goes to out.t. */
export function segDist2(px, pz, ax, az, bx, bz, out) {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz || 1;
  let t = ((px - ax) * dx + (pz - az) * dz) / l2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  if (out) out.t = t;
  const rx = ax + dx * t - px, rz = az + dz * t - pz;
  return rx * rx + rz * rz;
}

/**
 * Is (x, z) ahead of the player's moving car, where nobody may appear? The car
 * is at (px, pz) with the unit heading (hx, hz) and `speed` m/s. False while
 * the car stands (under SPAWN_AHEAD_MOVING).
 */
export function spawnAhead(px, pz, hx, hz, speed, x, z) {
  if (!(speed > SPAWN_AHEAD_MOVING)) return false;
  const dx = x - px, dz = z - pz;
  const along = dx * hx + dz * hz;
  if (along < 0 || along > SPAWN_AHEAD_M + speed * 2) return false;
  return Math.abs(-dx * hz + dz * hx) < SPAWN_AHEAD_SIDE;
}

/**
 * Would a person off the roadway at (x, z), moving with (vx, vz), be on the
 * roadway within `reach` m? Then they hold at the curb: nobody flees or jumps
 * off the sidewalk into the lane. False for a person already on the roadway
 * (they are getting off it) and for one standing.
 */
export function curbHold(city, x, z, vx, vz, reach = 1.4) {
  const sp = Math.sqrt(vx * vx + vz * vz);
  if (!(sp > 0.05) || inRoadway(city, x, z)) return false;
  const ux = vx / sp, uz = vz / sp;
  return inRoadway(city, x + ux * reach, z + uz * reach) || inRoadway(city, x + ux * reach * 0.5, z + uz * reach * 0.5);
}

/** safeFleeDir in slices (see inRoadwayJob): the same answer, the same out. */
export function* safeFleeDirJob(city, x, z, dx, dz, out, over) {
  for (let k = 0; k < TURNS.length; k++) {
    const ux = dx * TC[k] - dz * TS[k], uz = dx * TS[k] + dz * TC[k];
    if ((yield* inRoadwayJob(city, x + ux * 3, z + uz * 3, over)) || bad(city, x + ux * 3, z + uz * 3)) continue;
    if (yield* inRoadwayJob(city, x + ux * 1.5, z + uz * 1.5, over)) continue;
    out.dx = ux; out.dz = uz;
    return true;
  }
  return false;
}

/**
 * The flee heading of a scared person standing on the roadway: (dx, dz) when
 * that way reaches ground off the roadway within 12 m, else the way to the
 * nearest point off it (leaveRoad). Result in out (dx, dz); false when the
 * heading stays. In slices (see inRoadwayJob).
 */
export function* fleeOffRoadJob(city, x, z, dx, dz, out, over) {
  for (let r = 3; r <= 12; r += 3) if (!(yield* inRoadwayJob(city, x + dx * r, z + dz * r, over))) return false;
  if (!(yield* leaveRoadJob(city, x, z, out, over))) return false;
  const ex = out.x - x, ez = out.z - z, l = Math.sqrt(ex * ex + ez * ez) || 1;
  out.dx = ex / l;
  out.dz = ez / l;
  return true;
}

/**
 * curbHold when the answer is cheap: 1 hold, 0 go, -1 when the drawn ground
 * has not worked out a spot the answer needs yet (inRoadwayTry). When it is
 * not -1 it is exactly curbHold.
 */
export function curbHoldTry(city, x, z, vx, vz, reach = 1.4) {
  const sp = Math.sqrt(vx * vx + vz * vz);
  if (!(sp > 0.05)) return 0;
  const h = inRoadwayTry(city, x, z);
  if (h === 1) return 0;
  const ux = vx / sp, uz = vz / sp;
  const a = inRoadwayTry(city, x + ux * reach, z + uz * reach);
  const b = inRoadwayTry(city, x + ux * reach * 0.5, z + uz * reach * 0.5);
  if (h < 0) return -1;
  if (a === 1 || b === 1) return 1;
  return a < 0 || b < 0 ? -1 : 0;
}

/**
 * safeFleeDir when the answer is cheap: 1 with out set, 0 none, -1 when a
 * spot the answer needs is not worked out yet (ask safeFleeDirJob).
 */
export function safeFleeDirTry(city, x, z, dx, dz, out) {
  for (let k = 0; k < TURNS.length; k++) {
    const ux = dx * TC[k] - dz * TS[k], uz = dx * TS[k] + dz * TC[k];
    const a = inRoadwayTry(city, x + ux * 3, z + uz * 3);
    if (a < 0) return -1;
    if (a === 1 || bad(city, x + ux * 3, z + uz * 3)) continue;
    const b = inRoadwayTry(city, x + ux * 1.5, z + uz * 1.5);
    if (b < 0) return -1;
    if (b === 1) continue;
    out.dx = ux; out.dz = uz;
    return 1;
  }
  return 0;
}

/** fleeOffRoadJob when the answer is cheap: 1 with out set, 0 the heading stays, -1 ask the job. */
export function fleeOffRoadTry(city, x, z, dx, dz, out) {
  for (let r = 3; r <= 12; r += 3) {
    const t = inRoadwayTry(city, x + dx * r, z + dz * r);
    if (t < 0) return -1;
    if (t === 0) return 0;
  }
  for (let r = 1.5; r <= 15; r += 1.5) {
    for (let k = 0; k < RING; k++) {
      const px = x + RC[k] * r, pz = z + RS[k] * r;
      const t = inRoadwayTry(city, px, pz);
      if (t < 0) return -1;
      if (t === 0 && !bad(city, px, pz)) {
        const ex = px - x, ez = pz - z, l = Math.sqrt(ex * ex + ez * ez) || 1;
        out.x = px; out.z = pz; out.dx = ex / l; out.dz = ez / l;
        return 1;
      }
    }
  }
  return 0;
}
