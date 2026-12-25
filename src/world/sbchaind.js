// Chain D: Front Page (docs/DESIGN_PLAY.md 2.4 chain D, 4 package 11): Nia
// Castellane's four missions. Plain data and pure rules only, no three.js,
// no DOM: src/systems/storychaind.js registers them with game.story and
// runs the people, the cars and the camera checks.
//
//   D1 Money Shot      three Anchors at three hotel fronts, each runs when
//                      the shutter fires; the third leaves on a scooter and
//                      is shot from the moving car within 30 m
//   D2 Tail Light      tail the courier 25 to 70 m back over three legs,
//                      follow him on foot, shoot the handoff
//   D3 Paparazzi Run   Nia rides along: beside the publicist for 2 s, three times
//   D4 Extra Edition   five newsstand rings without stopping, then lose two stars
//
// Every place is taken from the map (street names, junctions, the named
// fronts of Ocean Drive, the walking streets), never written as coordinates.
// Every scripted car runs on a fixed lane line (the race rival's line of
// core/jobs.js), so no mission depends on the traffic AI driving well.
import { resolvePlace } from './storyplaces.js';
import { junction, drivePath, lanePoint, edgeBeside } from './sbjobs.js';
import { photoMiss, PHOTO_DIST } from '../core/jobs.js';

// ---- Nia's lines (one short line each: at most 30 characters, no dashes) ----
export const NIA = {
  hello: 'Nia. Deco Dispatch. Hi.',
  d1: 'Catch them in the act.',
  ran: 'He saw the flash. Run!',
  got: 'Sharp. That one prints.',
  scoot: 'Scooter! Shoot from the car.',
  close: 'Within 100 ft. From the car.',
  d2: 'Stay 80 to 230 ft back.',
  near: 'Too close. Ease off.',
  far: 'You are losing him.',
  parked: 'He parked. Follow on foot.',
  planter: 'Stay back. Shoot the handoff.',
  handoff: 'The handoff! Front page.',
  d3: 'I ride. You get me beside him.',
  snap: 'Got him! Again.',
  carpet: 'Red carpet. He will not stop.',
  d4: 'Fresh ink. Do not stop.',
  bundle: 'Bundle away!',
  window: 'Through his window. Classic.',
  marla: 'Marla: You will regret ink.',
  stars: 'Two stars. Lose them.',
  free: 'Clean. Lincoln Road is ours.',
  radio: 'Gullspeak reads us now.',
};

// ---- D1 Money Shot ----
// Three named hotel fronts at the north end of Ocean Drive, in the order a
// southbound car meets them; the third leaves on a scooter down Ocean Drive.
export const D1_HOTELS = ['HOTEL STARFISH', 'THE BLUEBIRD', 'PUFFIN HOTEL'];
export const D1_NAMES = ['the Starfish', 'the Bluebird', 'the Puffin'];
export const SUBJECT_OUT = 1.2; // m in front of the door where the Anchor works
export const SPOOK_R = 80; // m: a shutter this near makes the subject run
export const SPOOK_NEAR = 9; // m: walking up this close makes him run too
export const SUBJECT_DIST = PHOTO_DIST; // m: a subject on foot is in the photo this far at most (the photo hunt's rule)
export const SCOOTER_DIST = 30; // m: the scooter is in the photo this far at most
export const SCOOTER_MOVING = 3; // m/s: the player's car counts as moving at this speed
export const SCOOTER_NEAR = 25; // m: driving up this close sends him off
export const SCOOTER_PACE = 10.5; // m/s on his line (about 23 mph)
export const SCOOTER_LINE = 900; // m of Ocean Drive he rides at most
export const LOST_R = 120; // m: a subject further than this ...
export const LOST_S = 8; // ... for this long: that subject restarts at its hotel
export const D1_FAIL = ['Lost him. Back at the Starfish', 'Lost him. Back at the Bluebird', 'Lost him. Back at the Puffin'];
export function d1Stages() {
  return [
    { key: 'p1', kind: 'photograph', text: 'Snap the Anchor: the Starfish', need: 1, checkpoint: true },
    { key: 'p2', kind: 'photograph', text: 'Snap the Anchor: the Bluebird', need: 1, checkpoint: true },
    { key: 'p3', kind: 'photograph', text: 'Snap the Anchor: the Puffin', need: 1, checkpoint: true },
  ];
}

/**
 * The photo rule (the photo hunt's, core/jobs.js photoMiss) for a person or a
 * rider: cam { x, z, fx, fz, half } as the lens points; subject at (x, z);
 * in the frame, not behind a building, at most `maxDist` m away. Returns ''
 * when the subject is in the photo, else 'far', 'side' or 'hidden'. `mark`
 * is a scratch object (no allocation).
 */
export function subjectMiss(cam, x, z, maxDist, blocked, mark) {
  const dx = x - cam.x, dz = z - cam.z, d = Math.sqrt(dx * dx + dz * dz) || 1;
  mark.x = x; mark.z = z;
  mark.nx = -dx / d; mark.nz = -dz / d; // a person faces any lens: never 'behind'
  return photoMiss(cam, mark, blocked, maxDist);
}

// ---- D2 Tail Light: the tail rule ----
export const TAIL_NEAR = 25; // m: closer than this ...
export const TAIL_NEAR_S = 4; // ... for this long: spotted
export const TAIL_FAR = 70; // m: further than this ...
export const TAIL_FAR_S = 8; // ... for this long: lost
export const COURIER_PACE = 10; // m/s (about 22 mph)
export const COURIER_LEAD = 55; // m ahead of Nia's stand where he sets off
export const FOOT_NEAR = 8; // m: on foot in Espanola Way, closer than this for TAIL_NEAR_S: spotted
export const FOOT_FAR = 60; // m: on foot, further than this for TAIL_FAR_S: lost
export const WALK_M = 55; // m he walks along Espanola Way to the handoff
export const HANDOFF_R = 2; // m: he is at the handoff
export const HANDOFF_DIST = PHOTO_DIST; // m: the handoff is in the photo this far at most
export const D2_LEGS = 3; // route checkpoints
export const TAIL_OK = 0, TAIL_SPOTTED = 1, TAIL_LOST = 2;
export const TAIL_FAIL = ['He spotted you. Back off', 'Lost him. Try that leg again'];

/** A tail counter: seconds too close and too far, and the band now (-1 near, 0 good, 1 far). */
export function createTail() {
  return { nearT: 0, farT: 0, band: 0 };
}
export function resetTail(t) {
  t.nearT = 0; t.farT = 0; t.band = 0;
  return t;
}

/**
 * One step of the tail rule at distance d (m): under `near` m for `nearS` s
 * is TAIL_SPOTTED, over `far` m for `farS` s is TAIL_LOST, else TAIL_OK.
 * Mercy (tier 1 or 2) narrows the near band and widens the far one by 10
 * percent a step. Each counter starts again once the distance is back in.
 */
export function tailStep(t, d, dt, tier = 0, near = TAIL_NEAR, far = TAIL_FAR, nearS = TAIL_NEAR_S, farS = TAIL_FAR_S) {
  const m = 1 + 0.1 * (tier > 0 ? Math.min(2, tier) : 0);
  const n = near / m, f = far * m;
  if (d < n) { t.band = -1; t.nearT += dt; t.farT = 0; } else if (d > f) { t.band = 1; t.farT += dt; t.nearT = 0; } else { t.band = 0; t.nearT = 0; t.farT = 0; }
  if (t.nearT + 1e-9 >= nearS) return TAIL_SPOTTED;
  if (t.farT + 1e-9 >= farS) return TAIL_LOST;
  return TAIL_OK;
}

/** The meter in the prompt strip (one line, at most 30 characters): the distance and the band. */
export function tailLine(d, band, foot = false) {
  const ft = Math.max(0, Math.min(3200, Math.round(d * 3.28084 / 10) * 10)); // feet, to the nearest ten
  if (band < 0) return 'Too close! ' + ft + ' ft';
  if (band > 0) return (foot ? 'Keep up: ' : 'Losing him: ') + ft + ' ft';
  return (foot ? 'On foot, ' : 'Tail, ') + ft + ' ft. Good';
}

export function d2Stages() {
  return [
    { key: 'leg1', kind: 'wait', text: 'Tail the courier', wait: 3600, beat: true, checkpoint: true },
    { key: 'leg2', kind: 'wait', text: 'Keep tailing him', wait: 3600, beat: true, checkpoint: true },
    { key: 'leg3', kind: 'wait', text: 'Tail him to the stash', wait: 3600, beat: true, checkpoint: true },
    { key: 'walk', kind: 'wait', text: 'Follow him on foot', wait: 3600, beat: true, checkpoint: true },
    { key: 'shot', kind: 'photograph', text: 'Shoot the handoff', need: 1, checkpoint: true },
  ];
}

// ---- D3 Paparazzi Run: the beside rule ----
export const BESIDE_ALONG = 6; // m ahead or behind of his middle at most
export const BESIDE_MIN = 2.2; // m to his side at least (not inside him) ...
export const BESIDE_MAX = 9; // ... and at most
export const BESIDE_S = 2; // s held, unbroken: Nia shoots
export const AHEAD_R = 150; // m ahead of the player ...
export const AHEAD_S = 8; // ... for this long: he got away
export const BEHIND_M = 30; // m behind him after a retry
export const PUBLICIST_LEAD = 35; // m ahead of Nia's stand where he sets off
export const PUBLICIST_PACE = 12.5; // m/s (about 28 mph)
export const PUBLICIST_LOOPS = 3; // times round City Center at most
export const D3_FAIL = 'He shook you. Again, closer';

/** Is (px, pz) beside a car at (tx, tz) heading th? Along within BESIDE_ALONG, off to a side within BESIDE_MIN..BESIDE_MAX (mercy `ease` under 1 widens it). */
export function besideOf(px, pz, tx, tz, th, ease = 1) {
  const fx = Math.cos(th), fz = Math.sin(th), dx = px - tx, dz = pz - tz;
  const along = dx * fx + dz * fz, lat = Math.abs(-dx * fz + dz * fx);
  const k = ease > 0 && ease < 1 ? 1 / ease : 1;
  return Math.abs(along) <= BESIDE_ALONG * k && lat >= BESIDE_MIN && lat <= BESIDE_MAX * k;
}

export function d3Stages() {
  return [
    { key: 's1', kind: 'timer', text: 'Pull up beside him', hold: BESIDE_S, reset: true, craft: true, checkpoint: true },
    { key: 's2', kind: 'timer', text: 'Beside him again', hold: BESIDE_S, reset: true, craft: true, checkpoint: true },
    { key: 's3', kind: 'timer', text: 'One more, beside him', hold: BESIDE_S, reset: true, craft: true, checkpoint: true },
  ];
}

// ---- D4 Extra Edition ----
// Five newsstands on the way from Nia's stand to Club Undertow; the last is
// its doorstep (Club Undertow stands for Collins Avenue at 13th Street,
// world/storyplaces.js). Each ring is the middle of its junction, so either
// carriageway of a divided avenue reaches it. The clock is three minutes in
// all, split by the legs.
export const D4_RINGS = [
  { key: 'r1', text: 'Newsstand at 16th Street', at: ['Washington Avenue', '16th Street'] },
  { key: 'r2', text: 'Newsstand at 15th Street', at: ['Washington Avenue', '15th Street'] },
  { key: 'r3', text: 'Newsstand at 14th Street', at: ['Washington Avenue', '14th Street'] },
  { key: 'r4', text: 'Newsstand: Collins and 14th', at: ['Collins Avenue', '14th Street'] },
  { key: 'r5', text: 'Club Undertow doorstep', at: ['Collins Avenue', '13th Street'] },
];
export const D4_CLOCK = 180; // s for the five rings
export const RING_R = 12; // m (a junction's middle)
export const STOP_SPEED_D4 = 1.5; // m/s: slower than this ...
export const STOP_S = 2.5; // ... for this long, once rolling: you stopped
export const ROLL_SPEED = 5; // m/s: rolling
export const D4_STARS = 2;
export const D4_ESCAPE_LIMIT = 180; // s
export const ESCAPE_FAR_M = 350; // m from the club with no chasing police car within ...
export const ESCAPE_CLEAR_M = 60; // ... this many m: they have lost you
export const RAMMERS = 2; // Anchors in one car that come for you at the second ring
export const D4_STOP_LINE = 'You stopped. Keep rolling';
export const D4_CLOCK_LINE = 'Out of time. Last ring again';

/** The ring stages (rings: [{ x, z }] from chainDPlaces) with the clock split by leg length from `from` ({ x, z }). */
export function d4Stages(rings, from) {
  let total = 0;
  const legs = [];
  let px = from.x, pz = from.z;
  for (const p of rings) { const l = Math.hypot(p.x - px, p.z - pz) + 40; legs.push(l); total += l; px = p.x; pz = p.z; }
  const out = D4_RINGS.map((r, i) => ({
    key: r.key, kind: 'goto', text: r.text, x: rings[i].x, z: rings[i].z, r: RING_R, craft: true, checkpoint: true,
    limit: Math.max(20, Math.floor((D4_CLOCK * legs[i]) / total)),
  }));
  out.push({ key: 'escape', kind: 'timer', text: 'Lose two stars', hold: 1, limit: D4_ESCAPE_LIMIT, craft: true, checkpoint: true, keepHeat: true });
  return out;
}

/** Every line of chain D (for the length test). */
export function chainDLines() {
  const out = Object.values(NIA);
  for (const s of d1Stages()) out.push(s.text);
  for (const s of d2Stages()) out.push(s.text);
  for (const s of d3Stages()) out.push(s.text);
  for (const r of D4_RINGS) out.push(r.text);
  out.push(...D1_FAIL, ...TAIL_FAIL, D3_FAIL, D4_STOP_LINE, D4_CLOCK_LINE, 'Lose two stars');
  for (const d of [0, 12, 47, 133, 999, 5000]) for (const b of [-1, 0, 1]) out.push(tailLine(d, b, false), tailLine(d, b, true));
  return out;
}

// ---- places ----
// Every chain D mission starts at Nia's newsstand on Lincoln Road (a walking
// street): the ring is in Washington Avenue's lane beside it.
export const D_START = { street: 'Washington Avenue', front: 'Lincoln Road' };

// A lane line through a list of junctions ([street, cross] pairs), each leg
// the shortest legal drive (world/sbjobs.js drivePath), corners cut like the
// race rival's line; `laps` times round when given. Points { x, z } about
// every 10 m, or null.
const CUT = 9;
export function laneLine(city, stops, laps = 0) {
  const nodes = [];
  for (const [a, b] of stops) {
    const n = junction(city, a, b);
    if (n < 0) return null;
    nodes.push(n);
  }
  const all = [nodes[0]];
  const hops = laps > 0 ? nodes.length * laps : nodes.length - 1;
  for (let i = 1; i <= hops; i++) {
    const to = nodes[i % nodes.length], from = all[all.length - 1];
    if (to === from) continue;
    const p = drivePath(city, from, to);
    if (p.length < 2) return null;
    for (let k = 1; k < p.length; k++) all.push(p[k]);
  }
  const pts = [];
  for (let i = 0; i + 1 < all.length; i++) {
    const a = city.nodes[all[i]], b = city.nodes[all[i + 1]], len = Math.hypot(b.x - a.x, b.z - a.z), cut = Math.min(CUT, len / 3);
    const p = lanePoint(city, all[i], all[i + 1], i > 0 ? cut : 0);
    pts.push({ x: p.x, z: p.z });
    for (let d = cut + 10; d < len - cut - 5; d += 10) { const q = lanePoint(city, all[i], all[i + 1], d); pts.push({ x: q.x, z: q.z }); }
    const q = lanePoint(city, all[i], all[i + 1], len - (i + 2 < all.length ? cut : 0));
    pts.push({ x: q.x, z: q.z });
  }
  return pts.length >= 2 ? pts : null;
}

/** The index of the point of `pts` nearest (x, z), searched from `from`. */
export function nearestIndex(pts, x, z, from = 0) {
  let bi = from, bd = Infinity;
  for (let i = from; i < pts.length; i++) { const d = Math.hypot(pts[i].x - x, pts[i].z - z); if (d < bd) { bd = d; bi = i; } }
  return bi;
}

/** The points of `pts` from the one nearest (x, z) on, at most `meters` long. */
export function lineFrom(pts, x, z, meters = Infinity) {
  const out = [];
  let total = 0;
  for (let i = nearestIndex(pts, x, z); i < pts.length; i++) {
    if (out.length) total += Math.hypot(pts[i].x - out[out.length - 1].x, pts[i].z - out[out.length - 1].z);
    out.push(pts[i]);
    if (total >= meters) break;
  }
  return out;
}

/** Meters along a polyline of points. */
export function lineLength(pts) {
  let t = 0;
  for (let i = 1; i < pts.length; i++) t += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  return t;
}

// Where Espanola Way (a walking street, not in the driving graph) meets a
// drivable avenue: the walking street's node and the avenue's lane beside it.
function espanolaAt(city, avenue) {
  let best = null, bd = Infinity;
  for (const e of city.edges) {
    if (!e.ped || e.name !== 'Española Way') continue;
    for (const k of [e.a, e.b]) {
      const p = city.nodes[k];
      const eb = edgeBeside(city, avenue, p.x, p.z);
      if (!eb) continue;
      const q = lanePoint(city, eb.from, eb.to, eb.along);
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d < bd) { bd = d; best = { ped: { x: p.x, z: p.z }, lane: q }; }
    }
  }
  return best && bd < 30 ? best : null;
}
const frontNamed = (city, name) => (city.fronts || []).find((f) => f && f.name === name) || null;

/**
 * Every place of chain D on the map, or null when one is missing:
 *   stand     Nia's newsstand: Washington Avenue's lane beside Lincoln Road (the start ring)
 *   hotels    [{ name, door, at (where the Anchor works), heading (he faces the door), lane }]
 *   scooter   the third Anchor's line down Ocean Drive
 *   courier   { line, start (m along it where he sets off), legs: [m, m, m] (where each tail
 *             leg ends), park, walk: [from, to] (Espanola Way), handoff, contact }
 *   publicist { line, start } (City Center loops: Washington, 16th Street, Pennsylvania,
 *             17th Street past the Sound Garden Hall)
 *   rings     the five newsstands of D4 [{ x, z }]
 */
export function chainDPlaces(city) {
  if (!city || !Array.isArray(city.edges) || !Array.isArray(city.nodes)) return null;
  const stand = resolvePlace(city, D_START);
  if (!stand) return null;
  // D1: the hotels; the scooter's line down Ocean Drive from the third.
  const hotels = [];
  for (let i = 0; i < D1_HOTELS.length; i++) {
    const f = frontNamed(city, D1_HOTELS[i]);
    const lane = f ? resolvePlace(city, { street: 'Ocean Drive', front: D1_HOTELS[i] }) : null;
    if (!lane) return null;
    const door = f.door ? { x: f.door.x, z: f.door.z } : { x: f.ox + f.tx * f.w / 2, z: f.oz + f.tz * f.w / 2 };
    hotels.push({ name: D1_NAMES[i], door, at: { x: door.x + f.nx * SUBJECT_OUT, z: door.z + f.nz * SUBJECT_OUT }, heading: Math.atan2(-f.nz, -f.nx), lane });
  }
  const od = laneLine(city, [['Ocean Drive', '15th Street'], ['Ocean Drive', '10th Street']]);
  if (!od) return null;
  const scooter = lineFrom(od, hotels[2].lane.x, hotels[2].lane.z, SCOOTER_LINE);
  // D2: the courier south down Washington, round by Collins, back up Washington to Espanola Way.
  const route = laneLine(city, [['Washington Avenue', '17th Street'], ['Collins Avenue', '16th Street'], ['Collins Avenue', '14th Street'], ['Washington Avenue', '14th Street'], ['Washington Avenue', '15th Street']]);
  const eWash = espanolaAt(city, 'Washington Avenue');
  if (!route || !eWash) return null;
  const s0 = nearestIndex(route, stand.x, stand.z);
  const end = nearestIndex(route, eWash.lane.x, eWash.lane.z, s0 + 10);
  if (end - s0 < 10 || Math.hypot(route[end].x - eWash.lane.x, route[end].z - eWash.lane.z) > 25) return null;
  const cl = route.slice(s0, end + 1);
  const total = lineLength(cl);
  const start = COURIER_LEAD;
  const legs = [start + (total - start) * 0.35, start + (total - start) * 0.7, total];
  // On foot: west along Espanola Way toward Drexel Avenue, where the contact waits.
  const eDrex = espanolaAt(city, 'Drexel Avenue');
  if (!eDrex) return null;
  const wl = Math.hypot(eDrex.ped.x - eWash.ped.x, eDrex.ped.z - eWash.ped.z) || 1;
  const ux = (eDrex.ped.x - eWash.ped.x) / wl, uz = (eDrex.ped.z - eWash.ped.z) / wl;
  const walkM = Math.min(WALK_M, wl - 4);
  const handoff = { x: eWash.ped.x + ux * walkM, z: eWash.ped.z + uz * walkM };
  const contact = { x: handoff.x + ux * 1.4, z: handoff.z + uz * 1.4 };
  // D3: round City Center, the way Nia's stand faces (south on Washington).
  const loop = laneLine(city, [['Washington Avenue', '17th Street'], ['Washington Avenue', '16th Street'], ['Pennsylvania Avenue', '16th Street'], ['Pennsylvania Avenue', '17th Street']], PUBLICIST_LOOPS);
  if (!loop) return null;
  const pl = loop.slice(nearestIndex(loop, stand.x, stand.z));
  // D4: the five rings.
  const rings = [];
  for (const r of D4_RINGS) {
    const n = junction(city, r.at[0], r.at[1]);
    if (n < 0) return null;
    rings.push({ x: city.nodes[n].x, z: city.nodes[n].z });
  }
  return {
    stand: { x: stand.x, z: stand.z, heading: stand.heading },
    hotels,
    scooter,
    courier: { line: cl, start, legs, park: cl[cl.length - 1], walk: [eWash.ped, handoff], handoff, contact },
    publicist: { line: pl, start: PUBLICIST_LEAD },
    rings,
  };
}
