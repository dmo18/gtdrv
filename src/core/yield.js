// Giving way to a siren (pure logic, node-testable; no three.js, no DOM).
//
// A vehicle with `siren` on (the player's stolen police car, an AI police
// car in a chase, later a fire truck or an ambulance) clears the road:
//  - AI cars ahead of it in the same or the neighboring lane, and oncoming
//    ones close by, slow down, pull to the curb on the right, stop, and
//    start again a moment after it has passed or its siren goes off
//    (yieldTarget, stepYield, used by driveStep in src/systems/traffic.js);
//  - pedestrians on the road in front of it step to the curb side and wait
//    (asideNeed, used by stepPed in src/systems/peds.js).
// Nothing here allocates per call: results go into caller-owned objects.

// A craft counts as an emergency vehicle when its spec says so. Police
// specs carry `police`; later fire trucks and ambulances carry `emergency`.
export const hasSiren = (spec) => !!(spec && (spec.police || spec.emergency));

export const YIELD_RANGE = 80; // m ahead of the siren vehicle (same direction)
export const YIELD_ONCOMING = 40; // m (oncoming cars close by, they are on the other side)
export const YIELD_PAST = 30; // m: a car waits until the siren vehicle is this far past it
export const YIELD_LATERAL = 6.5; // m: the same or the neighboring lane
export const START_SPEED = 4; // m/s: a parked car with its siren on moves nobody
export const KEEP_SPEED = -1; // m/s: once pulled over, cars wait whatever its speed (MAX_YIELD caps it)
export const MAX_YIELD = 25; // s: no car is held longer than this in one go
export const COOLDOWN = 8; // s: after a maximum hold a car drives on before it may yield again
export const BLOCKED_SPEED = 2, BLOCKED_AHEAD = 18, BLOCKED_LAT = 2.2; // a siren car this slow, this close behind in the lane: drive on
export const PULL_SPEED = 6; // m/s: speed cap while moving to the curb

// Is this vehicle a siren vehicle that traffic should react to?
export function isSirenCar(v) {
  return !!(v && v.siren && v.kind === 'car' && !v.removed && !v.wrecked && !((v.y || 0) > 3));
}

// Fill `out` (cleared first) with the siren vehicles of `vehicles`.
export function collectSirens(vehicles, out) {
  out.length = 0;
  if (!vehicles) return out;
  for (let i = 0; i < vehicles.length; i++) if (isSirenCar(vehicles[i])) out.push(vehicles[i]);
  return out;
}


// Should `car` give way to `siren`? Fills out.yield (bool), out.along (meters
// of the car ahead of the siren vehicle, negative once passed) and out.lat
// (to the right of the siren vehicle). `engaged` is true when the car is
// already pulling over: the speed bar is lower then, so a siren car that
// slows in traffic does not release the cars at once.
export function yieldTarget(car, siren, out, engaged = false) {
  out.yield = false;
  out.along = 0;
  out.lat = 0;
  if (!car || !siren || car === siren || siren.removed) return out;
  if (siren.soft) return softTarget(car, siren, out, engaged);
  const sp = siren.speed || 0;
  // (Once pulled over a car waits while the siren car is about at any speed, standing
  // in a queue too: it released them and a queue at a red light never let it through, C2.)
  if (!(sp > (engaged ? KEEP_SPEED : START_SPEED))) return out;
  const fx = Math.cos(siren.heading), fz = Math.sin(siren.heading);
  const dx = car.x - siren.x, dz = car.z - siren.z;
  const along = dx * fx + dz * fz;
  const lat = -dx * fz + dz * fx; // right of the siren vehicle
  out.along = along;
  out.lat = lat;
  if (Math.abs(lat) >= YIELD_LATERAL) return out;
  const ch = Math.cos(car.heading) * fx + Math.sin(car.heading) * fz;
  // In its lane right ahead of a siren car that has come to a stop behind
  // it: no room was found to pull over, so it drives on and clears the way
  // (it stood there and held the cruiser for up to MAX_YIELD, C3 round 3).
  if (ch > 0.5 && sp < BLOCKED_SPEED && along > 0 && along < BLOCKED_AHEAD && Math.abs(lat) < BLOCKED_LAT) return out;
  const passed = -YIELD_PAST;
  if (ch > 0.5) out.yield = along > passed && along < YIELD_RANGE;
  else if (ch < -0.5) out.yield = along > passed && along < YIELD_ONCOMING;
  return out;
}

// --- Making way for the player (plan 1.3). ---
// No siren, but the player honks, or closes in fast on a slower car in the
// same lane: that one car (not oncoming or crossing traffic, not a police
// car, ambulance or fire truck, never a story or chase car: the caller leaves
// those out) moves to the curb and slows down to let the player by, with
// the siren pull-over code. On a one-lane street the player had no way past.
export const SOFT_RANGE = 35; // m ahead of the player
export const SOFT_LAT = 2.6; // m: the player's own lane only
export const SOFT_PAST = 6; // m: it waits until the player is this far past it
export const SOFT_MIN_SPEED = 9; // m/s: closing in counts from this speed
export const SOFT_CLOSE = 4; // m/s faster than the car ahead
export const HONK_KEEP = 2; // s a honk keeps asking after the horn is let go

// The player's car as a soft siren: a caller-owned proxy, filled each step.
export function createMakeWay() {
  return { soft: true, removed: false, x: 0, z: 0, heading: 0, speed: 0, honk: false, active: false, honkT: 0 };
}

// One step: copy the player's car into the proxy. `car` is the car the player
// drives (or null), `honk` true while the horn is held. Returns proxy.active.
export function stepMakeWay(mw, car, honk, dt) {
  if (mw.honkT > 0) mw.honkT -= dt;
  if (honk) mw.honkT = HONK_KEEP;
  mw.active = false;
  mw.honk = false;
  if (!car || car.kind !== 'car' || car.removed || car.wrecked || car.siren || (car.y || 0) > 3) return false;
  mw.x = car.x;
  mw.z = car.z;
  mw.heading = car.heading;
  mw.speed = Math.max(0, car.speed || 0);
  mw.honk = mw.honkT > 0;
  mw.active = true;
  return true;
}

function softTarget(car, mw, out, engaged) {
  if (car.siren || (car.spec && (car.spec.police || car.spec.emergency))) return out;
  const fx = Math.cos(mw.heading), fz = Math.sin(mw.heading);
  if (Math.cos(car.heading) * fx + Math.sin(car.heading) * fz < 0.7) return out;
  const dx = car.x - mw.x, dz = car.z - mw.z;
  const along = dx * fx + dz * fz;
  const lat = -dx * fz + dz * fx;
  out.along = along;
  out.lat = lat;
  if (engaged) {
    // (Once over it waits for the player to go by: wider, since it has moved to the curb.)
    out.yield = along > -SOFT_PAST && along < SOFT_RANGE + 10 && Math.abs(lat) < SOFT_LAT + 2.5;
    return out;
  }
  if (Math.abs(lat) >= SOFT_LAT || along < 3 || along > SOFT_RANGE) return out;
  const sp = mw.speed;
  out.yield = mw.honk || (sp > SOFT_MIN_SPEED && sp - Math.max(0, car.speed || 0) > SOFT_CLOSE);
  return out;
}

// Cross traffic (docs/DESIGN_SB.md C2): a car whose next junction the siren
// vehicle is about to cross holds at its stop line. (nx, nz) is the node,
// `ext` the half size of its box, (hx, hz) the unit heading of the car on
// its approach. True from when the siren is CROSS_RANGE m before the box
// until it is CROSS_PAST m beyond it; only for a road that crosses the
// siren's (not the same or the opposite direction: yieldTarget handles those).
export const CROSS_RANGE = 80;
export const CROSS_PAST = 12;
export function crossHold(nx, nz, ext, hx, hz, siren) {
  if (!siren || siren.removed || siren.soft || !((siren.speed || 0) > START_SPEED)) return false;
  const fx = Math.cos(siren.heading), fz = Math.sin(siren.heading);
  if (Math.abs(hx * fx + hz * fz) > 0.7) return false;
  const dx = nx - siren.x, dz = nz - siren.z;
  const along = dx * fx + dz * fz;
  const lat = -dx * fz + dz * fx;
  return Math.abs(lat) < ext + 3 && along > -(ext + CROSS_PAST) && along < CROSS_RANGE + ext;
}
export function crossHoldAny(nx, nz, ext, hx, hz, sirens) {
  if (!sirens) return false;
  for (let i = 0; i < sirens.length; i++) if (crossHold(nx, nz, ext, hx, hz, sirens[i])) return true;
  return false;
}

const YT = { yield: false, along: 0, lat: 0 };

// A siren vehicle coming up behind `car` in its direction within `range` m (and the
// same or the next lane): a car about to turn across the road or U-turn waits at its
// line for it to go by (C2: turning cars caught in a long junction box in front of it).
export const TURN_HOLD_RANGE = 160;
export function sirenBehind(car, sirens, range = TURN_HOLD_RANGE) {
  if (!sirens) return false;
  for (let i = 0; i < sirens.length; i++) {
    const sv = sirens[i];
    if (!sv || sv === car || sv.removed || sv.soft || !((sv.speed || 0) > START_SPEED)) continue;
    const fx = Math.cos(sv.heading), fz = Math.sin(sv.heading);
    if (Math.cos(car.heading) * fx + Math.sin(car.heading) * fz < 0.7) continue;
    const dx = car.x - sv.x, dz = car.z - sv.z, along = dx * fx + dz * fz, lat = -dx * fz + dz * fx;
    if (along > 0 && along < range && Math.abs(lat) < YIELD_LATERAL) return true;
  }
  return false;
}

// True when any siren vehicle of the list asks `car` to give way.
// (`y`, a yield state, gets `ahead` and `lat`: meters the car is ahead of and to the right
// of the nearest such siren.)
export function wantsYield(car, sirens, engaged, y = null) {
  if (y) y.ahead = Infinity;
  if (!sirens) return false;
  let any = false;
  for (let i = 0; i < sirens.length; i++) {
    if (yieldTarget(car, sirens[i], YT, engaged).yield) {
      if (!y) return true;
      any = true;
      if (YT.along < y.ahead) {
        y.ahead = YT.along;
        y.lat = YT.lat;
      }
    }
  }
  return any;
}

// Per-driver state. on: pulling over or waiting at the curb; hold: seconds
// left before it drives off again; total: seconds in this yield; cool:
// seconds before it may yield again after a maximum hold.
export function createYield() {
  return { on: false, hold: 0, total: 0, cool: 0, ahead: Infinity, lat: 0 };
}

// Resume delay after the siren has gone: 0.8 to 1.8 s, spread over the
// cars by their id so they do not all start at once (no random draw).
export const resumeDelay = (id) => 0.8 + (((id | 0) >>> 0) % 1000) / 1000;

// One step of the state machine. Returns y.on. The caller decides whether
// it can act on it (not inside a junction); the state runs regardless.
export function stepYield(y, car, sirens, dt, id) {
  if (y.cool > 0) y.cool -= dt;
  if (y.hold > 0) y.hold -= dt;
  const want = y.cool <= 0 && wantsYield(car, sirens, y.on, y);
  if (want && !y.on) {
    y.on = true;
    y.total = 0;
    y.hold = 0;
  } else if (y.on) {
    y.total += dt;
    if (!want) {
      y.on = false;
      y.hold = resumeDelay(id);
    } else if (y.total > MAX_YIELD) {
      // Never hold a car for good (a siren car idling beside the road).
      y.on = false;
      y.hold = 0;
      y.cool = COOLDOWN;
    }
  }
  return y.on;
}

// How far from the curb-side edge of the lane a pulled-over car goes: the
// room between its side and the road edge, with a margin, capped so a car
// in the inner lane of an avenue only shifts within its own lane.
export function curbShift(roadWidth, laneOff, halfW, innerLane) {
  const room = roadWidth / 2 - laneOff - halfW - 0.5;
  const cap = innerLane ? 1.2 : 2.4;
  return room < 0 ? 0 : room > cap ? cap : room;
}

// --- Pedestrians. ---
export const ASIDE_AHEAD = 25; // m ahead of the siren vehicle
export const ASIDE_BEHIND = 3; // m: still in the way when level with it
export const ASIDE_SPEED = 5; // m/s: the siren vehicle must be moving at least this fast
export const ASIDE_LAT = 5.2; // m from the siren vehicle's line: further than this is safe
export const ASIDE_WALK = 3; // m/s
export const ASIDE_HOLD = 1.2; // s they wait after the last siren vehicle has gone by

// Is `ped` in the way of `siren`? Fills out.need (meters still to walk to
// be clear, 0 when clear but still close) and the unit direction out.dx,
// out.dz away from the siren vehicle's line, on the ped's own side.
export function asideNeed(ped, siren, out) {
  out.active = false;
  out.need = 0;
  out.dx = 0;
  out.dz = 0;
  if (!ped || !siren || siren.removed || !((siren.speed || 0) > ASIDE_SPEED)) return false;
  const fx = Math.cos(siren.heading), fz = Math.sin(siren.heading);
  const dx = ped.x - siren.x, dz = ped.z - siren.z;
  const along = dx * fx + dz * fz;
  if (along < -ASIDE_BEHIND || along > ASIDE_AHEAD) return false;
  const lat = -dx * fz + dz * fx;
  const a = Math.abs(lat);
  if (a >= ASIDE_LAT + 0.5) return false;
  const side = lat < 0 ? -1 : 1;
  out.active = true;
  out.need = a < ASIDE_LAT ? ASIDE_LAT - a : 0;
  out.dx = -fz * side;
  out.dz = fx * side;
  return true;
}

// How far a car giving way to a siren moves to the right: from its lane
// center to the curb side of the carriageway (`rightEdge` and `laneOff` in
// the same frame: meters to the right of the node line), keeping 0.2 m off
// the curb and out of the parking strip's standing cars (`clear`: meters from
// the lane line to the nearest standing object on the right, Infinity when
// none). A car in an inner lane (`inner`) only shifts within its lane. In the
// outer lane the car goes into the parking strip, which leaves its lane free
// for the siren vehicle (a car 1.9 m wide, a lane 3.3 m).
export const PULL_MAX = 3.0, PULL_INNER = 1.2;
export function pullShift(rightEdge, laneOff, halfW, clear, inner) {
  let room = rightEdge - laneOff - halfW - 0.45;
  if (clear < Infinity) room = Math.min(room, clear - halfW - 0.1);
  const cap = inner ? PULL_INNER : PULL_MAX;
  return room < 0 ? 0 : room > cap ? cap : room;
}
