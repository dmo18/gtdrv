// No car is ever put down on another (owner report 2026-12-10: "when the
// game first starts, you're stuck in traffic with cars directly to your left
// and right actually stuck onto you. This shouldn't happen anywhere in the
// game"). Footprints are boxes (half length, half width, heading); a spot is
// free when its box, grown by `gap` m all round, meets no vehicle's box.
// Pure: no three.js, no DOM, no allocation.

export const SPAWN_GAP = 0.6; // m kept clear round a car put down
export const START_SAFE_M = 2.5; // m kept clear round the player's car at a start
// Owner 2026-12-10: "when the game starts, the street in front shouldn't be
// blocked by traffic". At every start and respawn the player's lane is
// emptied LANE_AHEAD_M m ahead (and LANE_BACK_M behind): any car whose
// footprint reaches into a strip LANE_HALF_W m either side of the player's
// line goes. Cars parked at the curb (their inner side past the strip) stay.
// Moving cars (a driver at the wheel) go from the lanes beside it too
// (LANE_WIDE_W m either side), so the start is an open road.
export const LANE_AHEAD_M = 90, LANE_BACK_M = 6, LANE_HALF_W = 1.9, LANE_WIDE_W = 5.5;

// Do two heading boxes overlap? (separating axis test on the four axes)
export function boxesOverlap(ax, az, ah, ahl, ahw, bx, bz, bh, bhl, bhw) {
  const ac = Math.cos(ah), as = Math.sin(ah), bc = Math.cos(bh), bs = Math.sin(bh);
  const dx = bx - ax, dz = bz - az;
  // axis a forward
  if (Math.abs(dx * ac + dz * as) > ahl + Math.abs(bhl * (bc * ac + bs * as)) + Math.abs(bhw * (-bs * ac + bc * as))) return false;
  // axis a side
  if (Math.abs(-dx * as + dz * ac) > ahw + Math.abs(bhl * (-bc * as + bs * ac)) + Math.abs(bhw * (bs * as + bc * ac))) return false;
  // axis b forward
  if (Math.abs(dx * bc + dz * bs) > bhl + Math.abs(ahl * (ac * bc + as * bs)) + Math.abs(ahw * (-as * bc + ac * bs))) return false;
  // axis b side
  if (Math.abs(-dx * bs + dz * bc) > bhw + Math.abs(ahl * (-ac * bs + as * bc)) + Math.abs(ahw * (as * bs + ac * bc))) return false;
  return true;
}

const halfL = (v) => ((v.spec && v.spec.length) || 4.6) / 2;
const halfW = (v) => ((v.spec && v.spec.width) || 1.9) / 2;

/**
 * The first vehicle of game.vehicles (or `list`) whose footprint meets the
 * box at (x, z, heading) of half length hl and half width hw grown by gap,
 * or null when the spot is free. Craft in the air (y over 5 m) and `skip`
 * do not count.
 */
export function carOnSpot(game, x, z, heading, hl, hw, gap = SPAWN_GAP, skip = null, list = null) {
  const vs = list || (game && game.vehicles) || [];
  const reach = hl + hw + gap + 12; // no vehicle is longer than about 2 x 12 m
  for (let i = 0; i < vs.length; i++) {
    const o = vs[i];
    if (!o || o === skip || o.removed || (o.y || 0) > 5) continue;
    const dx = o.x - x, dz = o.z - z;
    if (dx * dx + dz * dz > reach * reach) continue;
    if (boxesOverlap(x, z, heading || 0, hl + gap, hw + gap, o.x, o.z, o.heading || 0, halfL(o), halfW(o))) return o;
  }
  return null;
}

/** Is the spot free for a car of `spec` (length, width)? */
export function spotFree(game, x, z, heading, spec, gap = SPAWN_GAP, skip = null) {
  return !carOnSpot(game, x, z, heading, ((spec && spec.length) || 4.6) / 2, ((spec && spec.width) || 1.9) / 2, gap, skip);
}

/**
 * The start: every vehicle whose footprint is within `gap` m of the player's
 * car `pv` is taken away (moving, parked or left there), except the
 * player's own saved cars (garageEntry) and safehouse bay cars (home),
 * which are only counted. `remove(v)` takes one away. Returns how many went.
 */
export function clearAroundCar(game, pv, remove, gap = START_SAFE_M) {
  if (!pv || !game || !game.vehicles) return 0;
  const vs = game.vehicles;
  let n = 0;
  for (let i = vs.length - 1; i >= 0; i--) {
    const o = vs[i];
    if (!o || o === pv || o.removed || o.driver === 'player' || (o.y || 0) > 5) continue;
    if (o.garageEntry || o.home || o.svcHome) continue;
    if (!boxesOverlap(pv.x, pv.z, pv.heading || 0, halfL(pv) + gap, halfW(pv) + gap, o.x, o.z, o.heading || 0, halfL(o), halfW(o))) continue;
    remove(o);
    n++;
  }
  return n;
}

/**
 * The start and respawn: every vehicle reaching into the player's lane
 * strip ahead of `pv` (LANE_AHEAD_M m on, LANE_HALF_W m either side of its
 * line; LANE_WIDE_W for a car with a driver) is taken away, with the same keeps as clearAroundCar (own garage
 * cars, safehouse bays, the player's own). Returns how many went.
 */
export function clearLaneAhead(game, pv, remove, ahead = LANE_AHEAD_M, side = LANE_HALF_W, wide = LANE_WIDE_W) {
  if (!pv || !game || !game.vehicles) return 0;
  const h = pv.heading || 0, c = Math.cos(h), s = Math.sin(h);
  const hl = (ahead + LANE_BACK_M) / 2, mid = (ahead - LANE_BACK_M) / 2;
  const cx = pv.x + c * mid, cz = pv.z + s * mid;
  const vs = game.vehicles;
  let n = 0;
  for (let i = vs.length - 1; i >= 0; i--) {
    const o = vs[i];
    if (!o || o === pv || o.removed || o.driver === 'player' || (o.y || 0) > 5) continue;
    if (o.garageEntry || o.home || o.svcHome) continue;
    if (!boxesOverlap(cx, cz, h, hl, o.driver ? wide : side, o.x, o.z, o.heading || 0, halfL(o), halfW(o))) continue;
    remove(o);
    n++;
  }
  return n;
}
