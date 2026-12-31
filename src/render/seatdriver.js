// The player seen in the driver's seat from outside (visual QA 2026-12-09:
// "the convertible looks empty from the chase camera"). One seated figure
// in the player's look rides on the car's rig (so it rolls and pitches with
// the body), placed from the cockpit eye point (render/carinterior.js) so
// the outside driver and the cockpit view agree. It shows in cars and on
// bikes and boats (aircraft draw their own or none) and hides at eye
// level, where the cockpit kit takes over. The hands follow
// the steering input the same way the cockpit wheel does. At a boat's helm
// it sits on the hull itself (BOAT_HELM). On a motorcycle
// the same figure sits astride the saddle in a helmet and leans with the
// bike (the rig rolls into the turn). Traffic drivers and riders reuse the
// seat, the poses and the helmet (render/occupants.js).
import * as THREE from 'three';
import { createPersonMesh, updatePersonMesh, setPersonCheap } from './personmesh.js';
import { carGeometry, measureCabin, eyePoint } from './carinterior.js';
import { HIP_Y, SHOULDER_Y } from './personbody.js';
import { styleFor } from './carbody.js';

// Seated figure (sit clip: hips drop 0.35, shift back 0.14): its eye is
// about 1.15 m above the figure's origin and 0.12 m behind it (measured on
// the built game), so the origin goes that far below and ahead of the eye.
export const SEAT_EYE_UP = 1.15;
export const SEAT_EYE_BEHIND = 0.12;
// The top of the hair is about 1.36 m above the origin; under a roof it
// keeps this much clear of the outer roof line (sports cars sit lower).
export const SEAT_HEAD_TOP = 1.36;
export const SEAT_ROOF_CLEAR = 0.07;
// In an open car (no roof over the eye) the figure sits this much higher
// than the cockpit eye asks (it is hidden at eye level anyway).
export const SEAT_OPEN_LIFT = 0.1;

const seats = new Map(); // seat point per car body

// The seat point (the figure's origin), car local ({x, y, z}), from the cockpit eye.
// `roofY` the roof height over the eye, or null for an open car. Pure.
export function seatPoint(eye, roofY, out) {
  out.x = eye.x + SEAT_EYE_BEHIND;
  out.y = eye.y - SEAT_EYE_UP;
  if (roofY != null) out.y = Math.min(out.y, roofY - SEAT_ROOF_CLEAR - SEAT_HEAD_TOP);
  out.z = eye.z;
  return out;
}

// The seat checked against the body itself (occupant audit 2026-12-30): the
// cockpit eye is fitted to a cabin measured on the center line, and on three
// authored bodies the figure came through (the Stockman's cab is shorter than
// its stand-in's, the Ironbark's roof is lower over the seat than at the
// middle, the Larkfield has a hood where the stand-in had a flat front).
// Sample points of the seated figure's head and shoulders, from its origin
// (m: back, up, to the side): each needs body or glass over it.
const FIT_PTS = [
  -0.33, 1.22, -0.09, -0.33, 1.22, 0.09, // back of the head (measured on the seated figure, hair included)
  -0.22, 1.34, -0.08, -0.22, 1.34, 0.08, // crown
  -0.08, 1.24, -0.08, -0.08, 1.24, 0.08, // brow
  -0.3, 0.98, -0.19, -0.3, 0.98, 0.19, // shoulders against the seat back
  0.4, 0.92, -0.16, 0.4, 0.92, 0.16, // hands on the wheel
];
export const FIT_CLEAR = 0.03; // the crown under the roof's outer surface
export const FIT_DROP = 0.3; // sink at most this far (the hips go into the cushion)
export const FIT_REACH = 1.2; // slide along the car at most this far
const FIT_STEP = 0.05;
const FIT_SINK_COST = 2.5;

/**
 * Move a seat point so the head and shoulders are under the roof (pure).
 * `over(x, y, z)` the outer surface (the highest body or glass) over a
 * point, or null when nothing is over it. Tries the seat itself, then steps
 * along the car; at each place the seat sinks until every point is FIT_CLEAR
 * under the surface over it, and the place that moves the figure least wins
 * (a sink counts FIT_SINK_COST times a slide). A seat that already fits is
 * returned untouched. Returns `seat` (changed in place); unchanged when
 * nothing fits.
 */
export function fitUnderRoof(seat, over) {
  let bestCost = Infinity, bestDx = 0, bestDrop = 0;
  for (let i = 0; i <= 2 * FIT_REACH / FIT_STEP; i++) {
    const dx = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * FIT_STEP; // 0, +step, -step, +2 step, ...
    if (Math.abs(dx) >= bestCost) break; // no nearer place is left
    let drop = 0, ok = true;
    for (let k = 0; k < FIT_PTS.length && ok; k += 3) {
      const y = seat.y + FIT_PTS[k + 1];
      const c = over(seat.x + dx + FIT_PTS[k], y - FIT_DROP, seat.z + FIT_PTS[k + 2]);
      if (c == null) ok = false;
      else if (y > c) drop = Math.max(drop, y - c + FIT_CLEAR);
    }
    if (!ok || drop > FIT_DROP) continue;
    // Sinking shows more than sliding: a low seat puts the eyes at the door line.
    const cost = Math.abs(dx) + FIT_SINK_COST * drop;
    if (cost < bestCost) { bestCost = cost; bestDx = dx; bestDrop = drop; }
  }
  if (bestCost === Infinity) return seat;
  seat.x += bestDx;
  seat.y -= bestDrop;
  return seat;
}

// The highest surface of these geometries over a point, from the triangles in a band along the seat.
function roofOver(geos, z0) {
  const tris = [];
  for (const geo of geos) {
    if (!geo || !geo.attributes || !geo.attributes.position) continue;
    const a = geo.attributes.position, idx = geo.index, n = idx ? idx.count : a.count;
    for (let t = 0; t + 2 < n; t += 3) {
      const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
      const za = a.getZ(i0), zb = a.getZ(i1), zc = a.getZ(i2);
      if (Math.max(za, zb, zc) < z0 - 0.25 || Math.min(za, zb, zc) > z0 + 0.25) continue;
      tris.push(a.getX(i0), a.getY(i0), za, a.getX(i1), a.getY(i1), zb, a.getX(i2), a.getY(i2), zc);
    }
  }
  return (x, y, z) => {
    let best = null;
    for (let t = 0; t < tris.length; t += 9) {
      const x0 = tris[t], z0t = tris[t + 2], x1 = tris[t + 3], z1 = tris[t + 5], x2 = tris[t + 6], z2 = tris[t + 8];
      const d = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0t - z2);
      if (d === 0) continue;
      const u = ((z1 - z2) * (x - x2) + (x2 - x1) * (z - z2)) / d;
      const w = ((z2 - z0t) * (x - x2) + (x0 - x2) * (z - z2)) / d;
      if (u < 0 || w < 0 || u + w > 1) continue;
      const h = u * tris[t + 1] + w * tris[t + 4] + (1 - u - w) * tris[t + 7];
      if (h >= y && (best === null || h > best)) best = h;
    }
    return best;
  };
}

// The driver's seat point of a car (car local, cached per spec and body).
export function seatFor(v) {
  const ud = v.mesh.userData;
  const geo = carGeometry(v.mesh);
  const key = (v.spec && v.spec.id) + ':' + (geo.body ? geo.body.uuid : '-');
  let s = seats.get(key);
  if (!s) {
    const spec = v.spec || ud.spec;
    const cab = measureCabin(spec, geo.body, geo.glass);
    const eye = eyePoint(spec, cab);
    // An open car (no roof, only the windshield frame over the eye): sit up
    // a little, so the head and shoulders clear the door and the seat backs.
    const open = !!styleFor(spec).open;
    s = seatPoint(eye, open ? null : cab.at(eye.x).roofY, { x: 0, y: 0, z: 0 });
    if (open) s.y += SEAT_OPEN_LIFT;
    else if (geo.body) fitUnderRoof(s, roofOver([geo.body, geo.glass], s.z));
    seats.set(key, s);
  }
  return s;
}
/** True once the seat of this car's spec and body is measured (seatFor costs nothing). */
export function seatKnown(v) {
  const geo = carGeometry(v.mesh);
  return seats.has((v.spec && v.spec.id) + ':' + (geo.body ? geo.body.uuid : '-'));
}

// ---- a rider on a motorcycle (render/bikemesh.js) ----------------------------
// The seat sits at x = -wheelBase / 2 + 0.5, y = 0.7 height; the bars at
// x = wheelBase / 2 - 0.26 (bikemesh.js buildBike). The sit clip's hips sit
// 0.55 m over the figure's origin and 0.14 m behind it.
const SIT_HIP_UP = 0.55, SIT_HIP_BACK = 0.14;
export function bikeSeat(spec, out) {
  const sport = spec.id === 'sportbike';
  const seatX = -spec.wheelBase / 2 + 0.5 + (sport ? 0.12 : 0.02);
  const seatTop = spec.height * 0.7 + (sport ? 0.045 : 0.075);
  out.x = seatX + SIT_HIP_BACK;
  out.y = seatTop + 0.06 - SIT_HIP_UP;
  out.z = 0;
  return out;
}

// ---- the player at a boat's helm (render/boatmesh.js builders) --------------
// D 2026-12-13: "You don't show up inside the boat." Per hull: the
// figure's origin in boat local meters (x forward, z to starboard, y up
// from the waterline) and whether it sits at a wheel, rides astride a
// saddle or stands. Measured from the builders: the runabout's helm seat
// (x -0.55, top 0.51, starboard W * 0.2), the jet ski's saddle (top
// 0.74), the fishing boat's deck at the wheelhouse door (deck 0.65; its
// wheelhouse glass is dark, a skipper inside would not show), the
// yacht's flybridge (deck 3.2 behind the windshield), the inflatable's
// stern thwart.
export const BOAT_HELM = {
  runabout: { x: -0.41, y: -0.1, z: 0.46, astride: false, stand: false },
  jetski: { x: -0.16, y: 0.25, z: 0, astride: true, stand: false },
  fisher: { x: -0.25, y: 0.65, z: 0.45, astride: false, stand: true },
  yacht: { x: -1.2, y: 3.2, z: 0.5, astride: false, stand: true },
  inflatable: { x: -0.9, y: -0.14, z: 0, astride: false, stand: false },
};
export function boatHelm(spec) {
  return BOAT_HELM[spec && spec.hull] || BOAT_HELM.runabout;
}

// One helmet per figure: an open-face shell on the head bone, a plain lit
// color (the program of the held weapons and the buoys, no new shader).
const HELMET_COLORS = [0x15161a, 0xf2f0ea, 0xc8161e, 0x1e5fc8, 0xe8b60f, 0x2a2d33, 0x0f9e92];
let helmetGeo = null;
const helmetMats = [];
export function helmetMaterial(i) {
  const k = ((i % HELMET_COLORS.length) + HELMET_COLORS.length) % HELMET_COLORS.length;
  return helmetMats[k] || (helmetMats[k] = new THREE.MeshLambertMaterial({ color: HELMET_COLORS[k] }));
}
export function addHelmet(mesh, colorIndex = 0) {
  if (!helmetGeo) {
    // A shell from the crown down past the ears, open at the face (+x).
    helmetGeo = new THREE.SphereGeometry(0.142, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.6);
    helmetGeo.rotateZ(0.42); // the opening tips toward the face
    helmetGeo.scale(1.08, 1.02, 0.94);
    helmetGeo.translate(-0.008, 0.176, 0);
  }
  const P = mesh.userData.person;
  const h = new THREE.Mesh(helmetGeo, helmetMaterial(colorIndex));
  h.castShadow = false;
  h.visible = false;
  P.head.add(h);
  P.helmet = h;
  return h;
}

// Shoulders ride on the chest: the arm roots follow the torso lean (as in
// personmesh.js updatePersonMesh).
function armRoots(P) {
  const lean = P.torso.rotation.z, twist = P.torso.rotation.y;
  const up = SHOULDER_Y - HIP_Y;
  const sx = -Math.sin(lean) * up, sy = HIP_Y + Math.cos(lean) * up;
  const tz = Math.sin(twist) * P.az;
  P.armL.position.x = sx - tz;
  P.armR.position.x = sx + tz;
  P.armL.position.y = P.armR.position.y = sy;
}

/** Hands up on the wheel after the sit clip; `steer` -1..1 lifts one hand and drops the other. */
// A car seat is low: the hips sit DRIVE_DROP m lower than the sit clip's
// chair (hips at about the heels' height plus a cushion, not a chair's
// 0.45 m), the thighs run nearly level to the pedals, the shins slope down,
// and the back reclines. Upright on a chair the figure's head and chest
// stood a hand over the door line (owner 2026-12-10: "a big person in a
// little go-kart"); in this pose the door line is at the chest, as in a
// real car. The cockpit eye point (carinterior.js) is unchanged: the figure
// hides at eye level.
export const DRIVE_DROP = 0.1;
export function poseAtWheel(P, steer) {
  P.body.position.y = -0.35 - DRIVE_DROP;
  P.legL.rotation.z = 1.42;
  P.legR.rotation.z = 1.42;
  P.kneeL.rotation.z = -0.75;
  P.kneeR.rotation.z = -0.75;
  P.torso.rotation.z = 0.16;
  P.head.rotation.z = -0.12;
  armRoots(P);
  // Elbows bent, hands forward and a little under the shoulders, on the
  // rim (campaign 2 owner review: the arms reached out straight at
  // shoulder height, hands open, like a sleepwalker). Steering lifts one
  // hand and drops the other.
  const k = Math.max(-1, Math.min(1, steer || 0));
  armReach(GRIP.fwd, GRIP.down - k * GRIP.lift, ARM_OUT);
  P.armL.rotation.z = ARM_OUT.a;
  P.elbowL.rotation.z = ARM_OUT.e;
  armReach(GRIP.fwd, GRIP.down + k * GRIP.lift, ARM_OUT);
  P.armR.rotation.z = ARM_OUT.a;
  P.elbowR.rotation.z = ARM_OUT.e;
  P.armL.rotation.x = 0.14;
  P.armR.rotation.x = -0.14;
}

// The driver's grip relative to the shoulder joint (m): forward, down,
// and how far a hand rises or drops at full steering lock.
export const GRIP = { fwd: 0.47, down: 0.24, lift: 0.1 };
// Upper arm (shoulder to elbow, personbody ELBOW_DY) and elbow to the palm
// (the hand sits 0.64 m under the shoulder joint, personbody.js).
export const ARM_UPPER = 0.3, ARM_LOWER = 0.34;
const ARM_OUT = { a: 0, e: 0 };

/**
 * Two-bone reach in the figure's side plane (pure): the shoulder's forward
 * swing `a` from hanging and the elbow's further bend `e` (radians, both
 * the bones' +z rotations) that put the palm `fwd` m ahead of and `down` m
 * under the shoulder, the elbow below the line. Out of reach: arm straight.
 */
export function armReach(fwd, down, out, l1 = ARM_UPPER, l2 = ARM_LOWER) {
  const d = Math.max(Math.abs(l1 - l2) + 1e-4, Math.min(l1 + l2 - 1e-4, Math.hypot(fwd, down)));
  const phi = Math.atan2(fwd, down); // from straight down toward forward
  const inner = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2))));
  const alpha = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
  out.a = phi - alpha;
  out.e = Math.PI - inner;
  return out;
}

/** A passenger: the sit clip with the hands in the lap, upright. */
export function posePassenger(P) {
  P.armL.rotation.z = 0.55;
  P.armR.rotation.z = 0.5;
  P.elbowL.rotation.z = 0.7;
  P.elbowR.rotation.z = 0.75;
}

/** Astride a bike after the sit clip: chest forward, knees to the tank, hands on the bars. */
export function poseOnBike(P, spec, steer) {
  const sport = spec.id === 'sportbike';
  P.body.position.x = -SIT_HIP_BACK;
  P.body.position.y = -0.35;
  P.body.rotation.x = 0;
  P.torso.rotation.z = sport ? -0.62 : -0.22;
  P.torso.rotation.y = 0;
  armRoots(P);
  // Thighs down to the pegs, knees out round the tank, shins back.
  const thigh = sport ? 1.05 : 0.95, knee = sport ? -1.75 : -1.45;
  P.legL.rotation.z = thigh;
  P.legR.rotation.z = thigh;
  P.kneeL.rotation.z = knee;
  P.kneeR.rotation.z = knee;
  P.legL.rotation.x = 0.16;
  P.legR.rotation.x = -0.16;
  // Arms forward and out to the grips; steering pushes one bar and pulls the other.
  const fwd = sport ? 0.62 : 0.95;
  P.armL.rotation.z = fwd + steer * 0.12;
  P.armR.rotation.z = fwd - steer * 0.12;
  P.elbowL.rotation.z = sport ? 0.3 : 0.4;
  P.elbowR.rotation.z = sport ? 0.3 : 0.4;
  P.armL.rotation.x = 0.3;
  P.armR.rotation.x = -0.3;
  P.head.rotation.z = sport ? 0.5 : 0.18; // eyes up the road
  P.head.rotation.y = -steer * 0.2;
}

// Getting in (core/boarding.js): the clip pose of the bones is kept, the
// seated pose (hands on the wheel or the bars) is laid over it by `k`.
const KEEP_BONES = ['body', 'torso', 'head', 'legL', 'legR', 'kneeL', 'kneeR', 'armL', 'armR', 'elbowL', 'elbowR'];
const KEEP = new Float32Array(KEEP_BONES.length * 6);
function keepBones(P) {
  for (let i = 0; i < KEEP_BONES.length; i++) {
    const b = P[KEEP_BONES[i]], o = i * 6;
    KEEP[o] = b.rotation.x; KEEP[o + 1] = b.rotation.y; KEEP[o + 2] = b.rotation.z;
    KEEP[o + 3] = b.position.x; KEEP[o + 4] = b.position.y; KEEP[o + 5] = b.position.z;
  }
}
function mixKept(P, k) {
  const q = 1 - k;
  for (let i = 0; i < KEEP_BONES.length; i++) {
    const b = P[KEEP_BONES[i]], o = i * 6;
    b.rotation.set(KEEP[o] * q + b.rotation.x * k, KEEP[o + 1] * q + b.rotation.y * k, KEEP[o + 2] * q + b.rotation.z * k);
    b.position.set(KEEP[o + 3] * q + b.position.x * k, KEEP[o + 4] * q + b.position.y * k, KEEP[o + 5] * q + b.position.z * k);
  }
}

/**
 * Where the player sits in craft `v` for getting in and out (core/boarding.js),
 * craft frame, into `out`: x, y, z; `fig` the seated figure is drawn there
 * (a car, a bike, a boat); `door` a car body with doors; `sit` 1 seated, 0 standing.
 * Aircraft and tanks draw no figure of the player: the point is inside the cabin.
 */
export function boardSeat(v, out) {
  out.fig = false;
  out.door = false;
  out.sit = 1;
  out.x = 0;
  out.y = ((v && v.spec && v.spec.height) || 1.6) * 0.3;
  out.z = 0;
  if (!v || !v.mesh) return out;
  if (v.kind === 'boat') {
    const h = boatHelm(v.spec);
    out.x = h.x; out.y = h.y; out.z = h.z;
    out.fig = true;
    out.sit = h.stand ? 0 : 1;
    return out;
  }
  const ud = v.mesh.userData;
  if (v.kind === 'car' && ud && ud.rig) {
    const bike = !!(v.spec && v.spec.body === 'bike');
    if (bike) bikeSeat(v.spec, out);
    else {
      const s = seatFor(v);
      out.x = s.x; out.y = s.y; out.z = s.z;
    }
    out.fig = true;
    out.door = !bike;
    return out;
  }
  if (v.spec && v.spec.length) out.x = v.spec.length * 0.12; // a cockpit sits ahead of the middle
  return out;
}

// On their feet at a helm: hands forward on the wheel.
function standPose(P, steer) {
  armRoots(P);
  P.armL.rotation.z = 0.85 + steer * 0.2;
  P.armR.rotation.z = 0.85 - steer * 0.2;
  P.elbowL.rotation.z = 0.7;
  P.elbowR.rotation.z = 0.7;
  P.head.rotation.y = -steer * 0.25;
}

export function createSeatDriver(palette) {
  const holder = new THREE.Group();
  holder.name = 'seat-driver';
  const mesh = createPersonMesh(palette);
  holder.add(mesh);
  holder.visible = false;
  // A still walker that sits: the figure stays at the holder's origin.
  const w = { x: 0, z: 0, px: 0, pz: 0, y: 0, heading: 0, pheading: 0, act: 'sit', life: 'ok', moving: false, speed: 0, stride: 0 };
  const P = mesh.userData.person;
  P.anim.sit = 1; // seated from the first frame, no ease in from standing
  addHelmet(mesh, 1); // white, worn on a motorcycle only
  let rig = null, open = false, stand = false, moved = false;
  const SEAT = { x: 0, y: 0, z: 0 };
  const AT = { x: 0, y: 0, z: 0 }; // where the seated figure belongs on the rig

  function detach() {
    if (rig) rig.remove(holder);
    rig = null;
    holder.visible = false;
  }

  return {
    holder,
    mesh,
    // `v` the player's craft or null; `eyeLevel` true in the Hood and Cockpit views;
    // `low` the Low tier: under a roof the figure is the coarse body (seen
    // through the glass from the chase camera; 3.6k triangles near), as the
    // traffic drivers on Low (occupants.js). Open cars and bikes keep it near.
    // `bp` while the player is getting in (a pose of core/boarding.js, else null): the
    // figure is on its way from the street to the seat, turned `yaw` from the craft's way.
    update(v, eyeLevel, low = false, bp = null, yaw = 0) {
      const ud = v && v.kind === 'car' && v.mesh && v.mesh.userData;
      const boat = !!(v && v.kind === 'boat' && v.mesh);
      const want = boat ? v.mesh : ud && ud.rig ? ud.rig : null;
      const helm = boat ? boatHelm(v.spec) : null;
      const bike = !!(want && v.spec && (v.spec.body === 'bike' || (helm && helm.astride)));
      if (want !== rig) {
        detach();
        if (want) {
          const s = helm || (bike ? bikeSeat(v.spec, SEAT) : seatFor(v));
          AT.x = s.x; AT.y = s.y; AT.z = s.z;
          holder.position.set(s.x, s.y, s.z);
          holder.rotation.y = 0;
          moved = false;
          want.add(holder);
          rig = want;
          open = bike || boat || !!styleFor(v.spec).open;
          P.helmet.visible = bike && !boat;
          stand = !!(helm && helm.stand);
          w.act = stand ? 'idle' : 'sit';
          P.anim.sit = stand ? 0 : 1; // no ease between a standing helm and a seat
        }
      }
      if (!rig) return;
      // Off at eye level (the cockpit kit) and in a burnt-out shell.
      holder.visible = !eyeLevel && !v.wrecked;
      if (!holder.visible) return;
      if (bp) {
        // On the way in: out on the street the near body, the walker's own clips.
        moved = true;
        holder.position.set(bp.x, bp.y, bp.z);
        holder.rotation.y = -yaw;
        w.act = bp.run ? 'idle' : stand ? 'idle' : 'sit';
        w.moving = bp.run > 0;
        w.speed = bp.run ? 6 : 0;
        if (bp.run) w.stride = (w.stride + 0.45) % (Math.PI * 2);
        P.anim.sit = bp.sit;
        P.anim.getin = bp.crouch;
        if (!bp.run) P.anim.move = Math.min(P.anim.move, 1 - bp.w);
        P.helmet.visible = bike && !boat && bp.w > 0.55; // on as the leg swings over
      } else if (moved) {
        moved = false;
        P.helmet.visible = bike && !boat;
        holder.position.set(AT.x, AT.y, AT.z);
        holder.rotation.y = 0;
        w.act = stand ? 'idle' : 'sit';
        w.moving = false;
        w.speed = 0;
        P.anim.sit = stand ? 0 : 1;
        P.anim.getin = 0;
        P.anim.move = 0;
      }
      setPersonCheap(mesh, low && !open && !bp);
      updatePersonMesh(mesh, w, 1);
      const steer = Math.max(-1, Math.min(1, v.steer || 0));
      if (bp) {
        if (bp.hands <= 0) return;
        keepBones(P);
        if (bike) poseOnBike(P, v.spec, steer);
        else if (stand) standPose(P, steer);
        else {
          poseAtWheel(P, steer);
          if (boat) P.body.position.y = -0.35;
        }
        mixKept(P, bp.hands);
        return;
      }
      if (bike) {
        poseOnBike(P, v.spec, steer);
        return;
      }
      if (stand) {
        standPose(P, steer);
        return;
      }
      // Hands up on the wheel: upper arms forward, forearms bent toward the rim;
      // steering lifts one hand and drops the other like the cockpit wheel.
      poseAtWheel(P, steer);
      if (boat) P.body.position.y = -0.35; // a helm seat is a chair, not a low car seat
      P.head.rotation.y = -steer * 0.25; // positive steer turns right (heading grows), three.js +y yaw turns left
    },
    detach,
  };
}
