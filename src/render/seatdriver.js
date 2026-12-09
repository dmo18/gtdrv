// The player seen in the driver's seat from outside (visual QA 2026-12-09:
// "the convertible looks empty from the chase camera"). One seated figure
// in the player's look rides on the car's rig (so it rolls and pitches with
// the body), placed from the cockpit eye point (render/carinterior.js) so
// the outside driver and the cockpit view agree. It shows in cars only
// (bikes, boats and aircraft draw their own or none) and hides at eye
// level, where the cockpit kit and its hands take over. The hands follow
// the steering input the same way the cockpit wheel does.
import * as THREE from 'three';
import { createPersonMesh, updatePersonMesh } from './personmesh.js';
import { carGeometry, measureCabin, eyePoint } from './carinterior.js';

// Seated figure (sit clip: hips drop 0.35, shift back 0.14): its eye is
// about 1.15 m above the figure's origin and 0.12 m behind it (measured on
// the built game), so the origin goes that far below and ahead of the eye.
export const SEAT_EYE_UP = 1.15;
export const SEAT_EYE_BEHIND = 0.12;
// The top of the hair is about 1.36 m above the origin; under a roof it
// keeps this much clear of the outer roof line (sports cars sit lower).
export const SEAT_HEAD_TOP = 1.36;
export const SEAT_ROOF_CLEAR = 0.07;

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

function seatFor(v) {
  const ud = v.mesh.userData;
  const geo = carGeometry(v.mesh);
  const key = (v.spec && v.spec.id) + ':' + (geo.body ? geo.body.uuid : '-');
  let s = seats.get(key);
  if (!s) {
    const spec = v.spec || ud.spec;
    const cab = measureCabin(spec, geo.body, geo.glass);
    const eye = eyePoint(spec, cab);
    s = seatPoint(eye, cab.at(eye.x).roofY, { x: 0, y: 0, z: 0 });
    seats.set(key, s);
  }
  return s;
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
  let rig = null;

  function detach() {
    if (rig) rig.remove(holder);
    rig = null;
    holder.visible = false;
  }

  return {
    holder,
    mesh,
    // `v` the player's craft or null; `eyeLevel` true in the Hood and Cockpit views.
    update(v, eyeLevel) {
      const ud = v && v.kind === 'car' && v.mesh && v.mesh.userData;
      const want = ud && ud.rig && !(v.spec && v.spec.body === 'bike') ? ud.rig : null;
      if (want !== rig) {
        detach();
        if (want) {
          const s = seatFor(v);
          holder.position.set(s.x, s.y, s.z);
          want.add(holder);
          rig = want;
        }
      }
      if (!rig) return;
      // Off at eye level (the cockpit's own hands) and in a burnt-out shell.
      holder.visible = !eyeLevel && !v.wrecked;
      if (!holder.visible) return;
      updatePersonMesh(mesh, w, 1);
      // Hands up on the wheel: upper arms forward, forearms bent toward the rim;
      // steering lifts one hand and drops the other like the cockpit wheel.
      const steer = Math.max(-1, Math.min(1, v.steer || 0));
      P.armL.rotation.z = 1.0 + steer * 0.25;
      P.armR.rotation.z = 1.0 - steer * 0.25;
      P.elbowL.rotation.z = 0.55;
      P.elbowR.rotation.z = 0.55;
      P.armL.rotation.x = 0.12;
      P.armR.rotation.x = -0.12;
      P.head.rotation.y = -steer * 0.25; // positive steer turns right (heading grows), three.js +y yaw turns left
    },
    detach,
  };
}
