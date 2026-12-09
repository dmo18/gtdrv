// Chain F: Air Mail (docs/DESIGN_PLAY.md 2.4 chain F, 4 package 13): Toad
// Lisk's four helicopter missions from his pad on the beach. Plain data and
// pure rules only, no three.js, no DOM: src/systems/storychainf.js
// registers them with game.story and runs the crafts, the people and the
// cars.
//
//   F1 Banner Day      six low rings over the sand (any order: a missed ring
//                      stays lit), then a 2 s hover over three hotel roofs,
//                      the last the Tangerine Court
//   F2 Roof Service    land on an oceanfront tower roof, four Anchors out on
//                      foot, three cases, then lose three stars back at the pad
//   F3 Eye in the Sky  the searchlight on the getaway car 45 s in all (gaps
//                      allowed), Pip's tow truck behind it, then land ahead
//   F4 Paint the Town  five violet trucks up Collins; a paint bomb on each
//                      before one reaches the rally at the Grand Crescent
//
// Every place comes from the map (the helipad, the beach, the named hotel
// fronts, the building boxes, Collins Avenue by name), never typed
// coordinates. The ring rule is the sky courses' rule (systems/activities.js:
// the craft's path over the last step passes within r of the ring's middle)
// and the roof height is the sky courses' roof look (world/courses.js
// tallestNear). Scripted cars run on fixed lane lines (Collins Avenue's curb
// lane of world/sbpinks.js), so no mission depends on the traffic AI.
import { resolvePlace } from './storyplaces.js';
import { tallestNear } from './courses.js';
import { laneLine } from './sbchaind.js';
import { b4Course, lineAt } from './sbpinks.js';

export const TOAD_COLOR = 0x7ec8f2; // sky blue (core/storyhost.js CONTACT_COLORS toad)
export const ANCHOR_VIOLET = 0x6a3fa6; // world/sbchainc.js
export const PAINT = 0xff8a2a; // tangerine: the paint bomb's color
export const STEP = 1 / 60;

// ---- Toad's lines (one short line each: at most 30 characters, no dashes) ----
export const TOAD = {
  hello: 'Toad. Eyes shut, mostly.',
  f1: 'You fly. I hold on, narrate.',
  ring: 'Ring! Do not look down.',
  rings: 'Rings done. Now the roofs.',
  flyer: 'Flyers away!',
  oda: 'Oda: Off my roof, birdbrain!',
  f2: 'Roof pad. Four Anchors. Eek.',
  out: 'Out you go. I keep it warm.',
  clear: 'Roof clear. Grab the cases.',
  case: 'Case! Heavy one.',
  aboard: 'Go! Three stars! Eek!',
  copter: 'Police chopper. Stay low.',
  home: 'Home. I need a lie down.',
  f3: 'Beam on the car. Pip follows.',
  lit: 'Lit! Keep him in the beam.',
  dark: 'Beam off! Find him!',
  mark: 'Fifteen more. Keep it up.',
  land: 'Now land right in front.',
  hands: 'Hands up! Pip has them.',
  f4: 'Paint bombs. Five trucks.',
  roll: 'They roll. Get over them.',
  painted: 'Tangerine! Gorgeous.',
  done: 'The rally went home. Ours.',
};

// Miss lines (the runner's failText: at most 30 characters).
export const F1_CLOCK_LINE = 'Out of time. Last ring again';
export const F2_WRECK_LINE = 'Wrecked. Back on the roof';
export const F3_DARK_LINE = 'Beam off 10 s. Back 15 s';
export const F3_AWAY_LINE = 'He got away. Again';
export const F4_ARRIVED_LINE = 'A truck reached the rally';
export const OUT_LINE = 'Back in the helicopter';

// The crafts (entities/aircraft.js specs): Toad's own, the searchlight one,
// the bomber (the only helicopter with the bomb mount).
export const F_CRAFT = { F1: 'heli', F2: 'heli', F3: 'patrolheli', F4: 'heavyheli' };

// ---- the sky course ring rule ----

/**
 * Squared distance from (cx, cy, cz) to the segment a-b: the sky courses'
 * ring test (systems/activities.js segDist2, 3D).
 */
export function segDist2(ax, ay, az, bx, by, bz, cx, cy, cz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const L2 = dx * dx + dy * dy + dz * dz;
  let t = L2 > 1e-9 ? ((cx - ax) * dx + (cy - ay) * dy + (cz - az) * dz) / L2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const px = ax + dx * t - cx, py = ay + dy * t - cy, pz = az + dz * t - cz;
  return px * px + py * py + pz * pz;
}

// ---- F1 Banner Day ----
export const RING_N = 6;
export const RING_Y = 9; // m: palm height
export const RING_R = 8; // m
export const RING_SHARE = 0.5; // of the way from Ocean Drive's lane to the sea
export const F1_CLOCK = 180; // s for the six rings
export const ROOF_HOTELS = ['CORAL CROWN HOTEL', 'SEASHELL HOTEL', 'HOTEL CONCH']; // the last is the Tangerine Court (world/storyplaces.js)
export const ROOF_NAMES = ['the Coral Crown', 'the Seashell', 'the Tangerine Court'];
export const HOVER_S = 2; // s over the roof, unbroken
export const HOVER_R = 7; // m from the roof's middle
export const HOVER_LOW = 1.5, HOVER_HIGH = 16; // m above the roof
export const HOVER_SPEED = 5; // m/s at most

/** Rings passed so far (a bit set) and how many. */
export function createRings(n = RING_N) {
  return { passed: new Uint8Array(n), count: 0, last: -1 };
}
export function resetRings(r) {
  r.passed.fill(0); r.count = 0; r.last = -1;
  return r;
}

/**
 * One step of the ring rule: the craft went from a to b this step. Any ring
 * not yet passed whose middle is within r (mercy `ease` under 1 widens it)
 * of that path is passed; the others stay lit. Returns the index passed
 * now, or -1.
 */
export function ringStep(state, rings, ax, ay, az, bx, by, bz, ease = 1) {
  const k = ease > 0 && ease < 1 ? 1 / ease : 1;
  for (let i = 0; i < rings.length; i++) {
    if (state.passed[i]) continue;
    const g = rings[i], r = g.r * k;
    if (segDist2(ax, ay, az, bx, by, bz, g.x, g.y, g.z) < r * r) {
      state.passed[i] = 1;
      state.count++;
      state.last = i;
      return i;
    }
  }
  return -1;
}

/** Over the roof (x, y, z) at horizontal speed `speed`: close to its middle, a little above it, slow. */
export function overRoof(roof, x, y, z, speed, ease = 1) {
  const k = ease > 0 && ease < 1 ? 1 / ease : 1;
  const dx = x - roof.x, dz = z - roof.z, up = y - roof.h;
  return dx * dx + dz * dz <= HOVER_R * HOVER_R * k * k && up >= HOVER_LOW && up <= HOVER_HIGH * k && speed <= HOVER_SPEED * k;
}

/** An unbroken hold: t grows while `on`, back to 0 when not. True once it reaches `need` s. */
export function holdStep(h, on, dt, need) {
  h.t = on ? h.t + dt : 0;
  return h.t + 1e-9 >= need;
}

export function f1Stages(rings) {
  return [
    { key: 'board', kind: 'board', text: 'Get in Toad\'s helicopter', vehicle: F_CRAFT.F1, checkpoint: true },
    { key: 'rings', kind: 'timer', text: 'Six low rings: 0 of 6', hold: STEP, limit: F1_CLOCK, craft: true, vehicle: F_CRAFT.F1, checkpoint: true, failText: F1_CLOCK_LINE, rings: rings.length },
    { key: 'roof1', kind: 'timer', text: 'Flyers: hover over Coral Crown', hold: HOVER_S, reset: true, craft: true, vehicle: F_CRAFT.F1, checkpoint: true },
    { key: 'roof2', kind: 'timer', text: 'Flyers: hover over Seashell', hold: HOVER_S, reset: true, craft: true, vehicle: F_CRAFT.F1, checkpoint: true },
    { key: 'roof3', kind: 'timer', text: 'Flyers: the Tangerine Court', hold: HOVER_S, reset: true, craft: true, vehicle: F_CRAFT.F1, checkpoint: true },
  ];
}
/** The rings line: "Six low rings: 4 of 6". */
export const ringLine = (n, of = RING_N) => 'Six low rings: ' + n + ' of ' + of;

// ---- F2 Roof Service ----
export const TOWER_H = [45, 66]; // m: an oceanfront tower's roof
export const TOWER_MIN = 40; // m: the roof's shorter side at least
export const TOWER_SEA = 320; // m: the sea at most this far east of it
export const ROOF_IN = 2; // m kept from the roof's edge
export const ANCHORS = 4;
export const CASES = 3;
export const CASE_R = 1.8; // m: walk this close to pick a case up
export const BOARD_R = 6; // m from the helicopter: Toad pulls you in
export const LANDED_R = 18; // m from the roof's middle: landed on the roof
export const PAD_R = 16; // m from Toad's pad: home
export const F2_STARS = 3;

export function f2Stages() {
  return [
    { key: 'board', kind: 'board', text: 'Get in Toad\'s helicopter', vehicle: F_CRAFT.F2, checkpoint: true },
    { key: 'land', kind: 'wait', text: 'Land on the tower roof', wait: 3600, beat: true, craft: true, vehicle: F_CRAFT.F2, checkpoint: true },
    { key: 'fight', kind: 'wait', text: 'KO the roof crew: 0 of 4', wait: 3600, beat: true, checkpoint: true },
    { key: 'cases', kind: 'wait', text: 'Pick up the cases: 0 of 3', wait: 3600, beat: true, checkpoint: true },
    { key: 'aboard', kind: 'wait', text: 'Back in the helicopter', wait: 3600, beat: true, checkpoint: true },
    { key: 'escape', kind: 'wait', text: 'Lose three stars at the pad', wait: 3600, beat: true, craft: true, vehicle: F_CRAFT.F2, keepHeat: true, failText: F2_WRECK_LINE },
  ];
}
export const fightLine = (n) => 'KO the roof crew: ' + n + ' of ' + ANCHORS;
export const caseLine = (n) => 'Pick up the cases: ' + n + ' of ' + CASES;

// ---- F3 Eye in the Sky: the beam rule ----
export const BEAM_TILT = 0.55; // rad forward of straight down (render/aircraftmesh.js: the beam when not aimed)
export const BEAM_R0 = 6, BEAM_RK = 0.2; // m: the lit patch's radius at height h is R0 + RK h
export const BEAM_LOW = 8, BEAM_HIGH = 90; // m above the ground: the beam reaches the car
export const BEAM_NEED = 45; // s on the car in all
export const BEAM_MARK = 15; // s: a retry starts at the last whole mark
export const BEAM_OFF = 10; // s off the car in a row: a miss
export const BEAM_FIND_R = 150; // m: the car sets off once the helicopter is this near
export const BEAM_OK = 0, BEAM_DARK = 1;
export const GETAWAY_PACE = 12; // m/s (about 27 mph)
export const TOW_BACK = 30; // m behind the getaway car: Pip's tow truck
export const LAND_AHEAD = 90; // m in front of the car at most, and ...
export const LAND_SIDE = 20; // ... this far to its side at most
export const F3_HOUR = 23;

/** The beam counter: seconds on the car in all, seconds off it in a row. */
export function createBeam() {
  return { total: 0, off: 0, on: false };
}
/** Back to a mark (a retry): the total kept at that mark, the gap forgiven. */
export function beamResume(b, mark) {
  b.total = mark > 0 ? mark : 0; b.off = 0; b.on = false;
  return b;
}
/** The whole BEAM_MARK mark at or under the total: where a retry starts. */
export const beamMark = (total) => Math.floor((total + 1e-9) / BEAM_MARK) * BEAM_MARK;

/**
 * One step of the beam: on the car adds to the total (gaps do not reset
 * it); off the car counts a run of darkness, which a single lit step
 * forgives. BEAM_DARK once that run reaches BEAM_OFF s (mercy `ease` under
 * 1 lengthens it).
 */
export function beamStep(b, on, dt, ease = 1) {
  b.on = !!on;
  if (on) { b.total += dt; b.off = 0; } else b.off += dt;
  const limit = BEAM_OFF * (ease > 0 && ease < 1 ? 1 / ease : 1);
  return b.off + 1e-9 >= limit ? BEAM_DARK : BEAM_OK;
}

/** Where the beam meets the ground from a craft at (x, y above `ground`, z) heading h: out { x, z, r }. */
export function beamSpot(x, y, z, h, ground, out) {
  const up = Math.max(0, y - ground);
  const ahead = Math.tan(BEAM_TILT) * up;
  out.x = x + Math.cos(h) * ahead;
  out.z = z + Math.sin(h) * ahead;
  out.r = BEAM_R0 + BEAM_RK * up;
  return out;
}

/** Is the car at (cx, cz) in the beam of a craft at (x, y, z) heading h? `spot` is scratch. */
export function beamOnCar(x, y, z, h, ground, cx, cz, spot, ease = 1) {
  const up = y - ground;
  if (up < BEAM_LOW || up > BEAM_HIGH) return false;
  beamSpot(x, y, z, h, ground, spot);
  const r = spot.r * (ease > 0 && ease < 1 ? 1 / ease : 1);
  const dx = cx - spot.x, dz = cz - spot.z;
  return dx * dx + dz * dz <= r * r;
}

/** Landed (on the ground) in front of a car at (cx, cz) heading ch: ahead along its way, near its line. */
export function landedAhead(onGround, x, z, cx, cz, ch) {
  if (!onGround) return false;
  const fx = Math.cos(ch), fz = Math.sin(ch), dx = x - cx, dz = z - cz;
  const along = dx * fx + dz * fz, side = Math.abs(-dx * fz + dz * fx);
  return along > 0 && along <= LAND_AHEAD && side <= LAND_SIDE;
}

export function f3Stages() {
  const t = (k, text) => ({ key: k, kind: 'wait', text, wait: 3600, beat: true, craft: true, vehicle: F_CRAFT.F3, checkpoint: true, failText: F3_DARK_LINE });
  return [
    { key: 'board', kind: 'board', text: 'Get in the searchlight copter', vehicle: F_CRAFT.F3, checkpoint: true },
    { key: 'find', kind: 'wait', text: 'Find the getaway car', wait: 3600, beat: true, craft: true, vehicle: F_CRAFT.F3, checkpoint: true },
    t('b1', 'Beam on the car: 0 of 45 s'),
    t('b2', 'Beam on the car: 15 of 45 s'),
    t('b3', 'Beam on the car: 30 of 45 s'),
    { key: 'land', kind: 'wait', text: 'Land in front of him', wait: 3600, beat: true, craft: true, vehicle: F_CRAFT.F3, failText: F3_AWAY_LINE },
  ];
}
export const beamLine = (s) => 'Beam on the car: ' + Math.max(0, Math.min(BEAM_NEED, Math.floor(s + 1e-9))) + ' of ' + BEAM_NEED + ' s';

// ---- F4 Paint the Town: the convoy ----
export const TRUCKS = 5;
export const TRUCK_SPEC = 'truck';
export const TRUCK_GAP = 18; // m between two trucks
export const CONVOY_PACE = 8; // m/s (about 18 mph)
export const CONVOY_RUN = 1400; // m from the lead truck's start to the rally
export const CONVOY_BACK = 300; // m: a retry sets the convoy back this far
export const CONVOY_SEE = 300; // m: the convoy rolls once the helicopter is this near
export const PAINT_R = 8; // m from a truck's middle: a hit
export const SKID_S = 1.2; // s a painted truck skids to the curb
export const SKID_SIDE = 3.5; // m to the side it ends up

/**
 * The convoy after a miss: every truck not yet painted goes back `back` m
 * along the line from where it was, keeping its order and gaps; a truck
 * that would start before the line does pushes the lot forward (the last
 * one at 0). Painted trucks stay where they skidded. `along` and `painted`
 * have one entry a truck (index 0 leads). Changes `along` in place.
 */
export function convoyRestart(along, painted, back = CONVOY_BACK, gap = TRUCK_GAP) {
  let lowest = Infinity;
  for (let i = 0; i < along.length; i++) {
    if (painted[i]) continue;
    along[i] -= back;
    if (along[i] < lowest) lowest = along[i];
  }
  if (lowest < 0) for (let i = 0; i < along.length; i++) if (!painted[i]) along[i] -= lowest;
  // Keep the gaps: each truck at least `gap` behind the unpainted one ahead of it.
  let ahead = Infinity;
  for (let i = 0; i < along.length; i++) {
    if (painted[i]) continue;
    if (along[i] > ahead - gap) along[i] = ahead - gap;
    ahead = along[i];
  }
  return along;
}

/** The truck that is hit by a paint bomb landing at (x, z): the nearest unpainted within PAINT_R, or -1. */
export function paintHit(xs, zs, painted, x, z, r = PAINT_R) {
  let best = -1, bd = r * r;
  for (let i = 0; i < xs.length; i++) {
    if (painted[i]) continue;
    const dx = xs[i] - x, dz = zs[i] - z, d = dx * dx + dz * dz;
    if (d <= bd) { bd = d; best = i; }
  }
  return best;
}

export function f4Stages() {
  const p = (k, text) => ({ key: k, kind: 'wait', text, wait: 3600, beat: true, craft: true, vehicle: F_CRAFT.F4, checkpoint: true, failText: F4_ARRIVED_LINE });
  return [
    { key: 'board', kind: 'board', text: 'Get in the bomber copter', vehicle: F_CRAFT.F4, checkpoint: true },
    { key: 'find', kind: 'wait', text: 'Catch the parade on Collins', wait: 3600, beat: true, craft: true, vehicle: F_CRAFT.F4, checkpoint: true, failText: F4_ARRIVED_LINE },
    p('p1', 'Paint the trucks: 0 of 5'),
    p('p2', 'Paint the trucks: 1 of 5'),
    p('p3', 'Paint the trucks: 2 of 5'),
    p('p4', 'Paint the trucks: 3 of 5'),
    p('p5', 'Paint the trucks: 4 of 5'),
  ];
}

/** Every line of chain F (for the length test). */
export function chainFLines() {
  const out = Object.values(TOAD);
  for (const f of [f1Stages([]), f2Stages(), f3Stages(), f4Stages()]) for (const s of f) { out.push(s.text); if (s.failText) out.push(s.failText); }
  out.push(F1_CLOCK_LINE, F2_WRECK_LINE, F3_DARK_LINE, F3_AWAY_LINE, F4_ARRIVED_LINE, OUT_LINE);
  for (let i = 0; i <= RING_N; i++) out.push(ringLine(i));
  for (let i = 0; i <= ANCHORS; i++) out.push(fightLine(i));
  for (let i = 0; i <= CASES; i++) out.push(caseLine(i));
  for (let s = 0; s <= BEAM_NEED; s++) out.push(beamLine(s));
  return out;
}

// ---- polylines with meters (made once; reading them allocates nothing) ----

/** A polyline from points [{ x, z }]: { x, z, m (meters at each point), total }. */
export function makeLine(pts) {
  const n = pts.length;
  const L = { x: new Float64Array(n), z: new Float64Array(n), m: new Float64Array(n), total: 0 };
  for (let i = 0; i < n; i++) {
    L.x[i] = pts[i].x; L.z[i] = pts[i].z;
    if (i) L.m[i] = L.m[i - 1] + Math.hypot(L.x[i] - L.x[i - 1], L.z[i] - L.z[i - 1]);
  }
  L.total = n ? L.m[n - 1] : 0;
  return L;
}
/** The point `s` meters along a line: out { x, z, heading } (clamped to its ends). */
export function pointAt(L, s, out) {
  const n = L.x.length;
  if (n < 2) { out.x = n ? L.x[0] : 0; out.z = n ? L.z[0] : 0; out.heading = 0; return out; }
  let lo = 0, hi = n - 1;
  const t = s < 0 ? 0 : s > L.total ? L.total : s;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (L.m[mid] <= t) lo = mid; else hi = mid; }
  const span = L.m[hi] - L.m[lo] || 1, k = (t - L.m[lo]) / span;
  out.x = L.x[lo] + (L.x[hi] - L.x[lo]) * k;
  out.z = L.z[lo] + (L.z[hi] - L.z[lo]) * k;
  out.heading = Math.atan2(L.z[hi] - L.z[lo], L.x[hi] - L.x[lo]);
  return out;
}

// ---- places ----
const frontNamed = (city, name) => (city.fronts || []).find((f) => f && f.name === name) || null;
function clearGround(city, x, z) {
  return (!city.isGround || city.isGround(x, z)) && !(city.inBuilding && city.inBuilding(x, z)) && !(city.onRoad && city.onRoad(x, z));
}
// The building box under (x, z), or null.
function boxAt(city, x, z) {
  let best = null;
  for (const b of city.buildings || []) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && (!best || b.h > best.h)) best = b;
  return best;
}

// Toad's pad: the city's helipad on the beach (the penthouse pad of
// world/safehouses.js is beside it). The mission craft waits on clear sand
// next to it; the start ring is on the sand on the land side.
function padPlaces(city) {
  const hp = (city.helipads || [])[0];
  if (!hp) return null;
  let craft = null;
  for (let k = 0; k < 16 && !craft; k++) {
    const x = hp.x + 4 + k * 2, z = hp.z + 18;
    if (clearGround(city, x, z) && clearGround(city, x + 6, z) && clearGround(city, x - 6, z)) craft = { x, z, heading: -Math.PI / 2 };
  }
  let start = null;
  for (let k = 0; k < 16 && !start; k++) {
    const x = hp.x - 6, z = hp.z + 20 + k * 2;
    if (clearGround(city, x, z)) start = { x, z, heading: -Math.PI / 2 };
  }
  if (!craft || !start) return null;
  return { pad: { x: hp.x, z: hp.z }, craft, start };
}

// F1: six rings over the sand between Ocean Drive's lane and the sea, from
// 14th Street south to 7th (the order a southbound flight meets them).
function f1Places(city) {
  const od = laneLine(city, [['Ocean Drive', '14th Street'], ['Ocean Drive', '7th Street']]);
  if (!od || od.length < 10) return null;
  const L = makeLine(od);
  const rings = [];
  const P = { x: 0, z: 0, heading: 0 };
  for (let i = 0; i < RING_N; i++) {
    pointAt(L, L.total * (i + 0.5) / RING_N, P);
    // East (toward the sea): the lane's right-hand side for a southbound lane is west, so look both ways and keep the sea side.
    let sea = -1, ux = 0, uz = 0;
    for (const sg of [1, -1]) {
      const nx = -Math.sin(P.heading) * sg, nz = Math.cos(P.heading) * sg;
      for (let d = 10; d < 400; d += 4) if (city.isGround && !city.isGround(P.x + nx * d, P.z + nz * d)) { if (sea < 0 || d < sea) { sea = d; ux = nx; uz = nz; } break; }
    }
    if (sea < 0) return null;
    let d = sea * RING_SHARE, x = P.x + ux * d, z = P.z + uz * d;
    for (let k = 0; k < 10 && !clearGround(city, x, z); k++) { d += 4; x = P.x + ux * d; z = P.z + uz * d; }
    const tall = tallestNear(city, x, z, RING_R + 4);
    rings.push({ x: Math.round(x * 10) / 10, y: Math.max(RING_Y, tall + RING_R + 2), z: Math.round(z * 10) / 10, r: RING_R });
  }
  const roofs = [];
  for (let i = 0; i < ROOF_HOTELS.length; i++) {
    const f = frontNamed(city, ROOF_HOTELS[i]);
    if (!f) return null;
    const dx = f.ox + f.tx * f.w / 2, dz = f.oz + f.tz * f.w / 2;
    const b = boxAt(city, dx - f.nx * 6, dz - f.nz * 6);
    if (!b) return null;
    const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2;
    roofs.push({ name: ROOF_NAMES[i], front: ROOF_HOTELS[i], x, z, h: Math.max(b.h, tallestNear(city, x, z, 3)), door: { x: dx, z: dz } });
  }
  return { rings, roofs };
}

// F2: an oceanfront tower between 23rd and 34th Street with a wide flat roof
// and nothing taller beside it; the Anchors at its four quarters, the cases
// between them, the helicopter's spot in its middle.
function f2Places(city) {
  const C = 'Collins Avenue';
  const zs = [];
  for (const c of ['23rd Street', '34th Street']) {
    const p = resolvePlace(city, { street: C, cross: c });
    if (!p) return null;
    zs.push(p.z);
  }
  const z0 = Math.min(zs[0], zs[1]), z1 = Math.max(zs[0], zs[1]);
  let best = null, bs = -Infinity;
  for (const b of city.buildings || []) {
    const w = b.x1 - b.x0, d = b.z1 - b.z0;
    if (b.h < TOWER_H[0] || b.h > TOWER_H[1] || Math.min(w, d) < TOWER_MIN) continue;
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    if (cz < z0 || cz > z1) continue;
    let sea = false;
    for (let k = 0; k * 10 <= TOWER_SEA; k++) if (city.isGround && !city.isGround(b.x1 + k * 10, cz)) { sea = true; break; }
    if (!sea || tallestNear(city, cx, cz, 30) > b.h + 0.5) continue;
    const score = Math.min(w, d) * 1000 + w * d / 100;
    if (score > bs) { bs = score; best = b; }
  }
  if (!best) return null;
  const b = best, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, hw = (b.x1 - b.x0) / 2 - ROOF_IN, hd = (b.z1 - b.z0) / 2 - ROOF_IN;
  const at = (fx, fz) => ({ x: Math.round((cx + fx * hw) * 10) / 10, z: Math.round((cz + fz * hd) * 10) / 10 });
  return {
    x0: b.x0 + ROOF_IN, z0: b.z0 + ROOF_IN, x1: b.x1 - ROOF_IN, z1: b.z1 - ROOF_IN, h: b.h,
    land: { x: cx, z: cz },
    out: at(-0.25, 0), // where the player steps out (beside the helicopter, on the land side)
    posts: [at(0.6, 0.6), at(-0.6, 0.6), at(0.6, -0.6), at(-0.6, -0.6)],
    cases: [at(0.7, 0), at(0, 0.7), at(0, -0.7)],
  };
}

/**
 * Every place of chain F on the map, or null when one is missing:
 *   pad     { pad (the helipad), craft (the mission craft's spot), start (the ring) }
 *   f1      { rings [{ x, y, z, r }], roofs [{ name, x, z, h, door }] }
 *   tower   F2's roof { x0, z0, x1, z1 (the walkable box), h, land, out, posts [4], cases [3] }
 *   chase   F3's getaway line up Collins (makeLine), from 17th Street to the Grand Crescent
 *   convoy  F4's line (makeLine): CONVOY_RUN m up Collins to the rally at the Grand Crescent
 */
export function chainFPlaces(city) {
  if (!city || !Array.isArray(city.edges) || !Array.isArray(city.nodes) || !Array.isArray(city.buildings)) return null;
  const pad = padPlaces(city);
  const f1 = pad ? f1Places(city) : null;
  const tower = f1 ? f2Places(city) : null;
  if (!tower) return null;
  // Collins Avenue north, the curb lane (B4's course of world/sbpinks.js).
  const course = b4Course(city);
  if (!course || !course.player) return null;
  const line = course.player, end = course.endS, s17 = course.checks[1];
  const sample = (s0, s1) => {
    const pts = [];
    for (let s = s0; s < s1; s += 10) { const p = lineAt(line, s); pts.push({ x: p.x, z: p.z }); }
    const p = lineAt(line, s1);
    pts.push({ x: p.x, z: p.z });
    return makeLine(pts);
  };
  const chase = sample(s17, end);
  const convoy = sample(Math.max(0, end - CONVOY_RUN), end);
  if (chase.total < 1000 || convoy.total < CONVOY_RUN - 50) return null;
  return { pad, f1, tower, chase, convoy };
}
