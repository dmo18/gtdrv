// The static cars of the parking lot bays (R6): which model stands in a
// bay, where exactly and at what angle, so that the drawn car (render/
// parkedfield.js, render/lotmesh.js), its collision shapes (world/collision.js
// addBayCars) and a live car in a listed bay (systems/parked.js) all keep to
// the room the bay has. A bay is 2.5 by 5 m; the room is how far a car may
// reach from the bay center along its axis before it meets another row's
// bays, a solid lot feature (a hedge, a sign, a lamp), a building or the end
// of the lot's paving (world/collision.js bayRooms). A model that does not
// fit is swapped for the longest one of the district's mix that does, and a
// bay where none fits stays empty. Pure: no three.js, no DOM.
import { VEHICLE_SPECS } from '../entities/vehicle.js';

// Which cars stand in the lots of a district (spec ids of VEHICLE_SPECS).
// The sedan and hatchback roles are the fleet bodies (docs/FLEET.md),
// drawn as their L2 shell (systems/parked.js).
export const LOT_CAR_MIX = {
  // Downtown: two bodies (each body in view is a draw and a shadow draw; the paint varies).
  downtown: ['midsize', 'midsize', 'suv', 'midsize', 'suv', 'midsize'],
  midtown: ['midsize', 'suv', 'crewcab', 'pickup', 'van', 'muscle', 'midsize'],
  residential: ['suv', 'midsize', 'pickup', 'midsize', 'muscle', 'crewcab'],
  beach: ['sports', 'suv', 'muscle', 'midsize', 'pickup', 'suv'],
  docks: ['pickup', 'van', 'midsize', 'crewcab'],
  industrial: ['pickup', 'van', 'crewcab', 'midsize'],
  park: ['suv', 'midsize', 'pickup'],
};
// Every spec id a lot can show, in a fixed order (the index is stored per car).
export const LOT_CAR_SPECS = [...new Set(Object.values(LOT_CAR_MIX).flat())];
export const LOT_MIX_IDX = {};
for (const k of Object.keys(LOT_CAR_MIX)) LOT_MIX_IDX[k] = LOT_CAR_MIX[k].map((id) => LOT_CAR_SPECS.indexOf(id));
// Half length and half width by spec index.
const HL = new Float32Array(LOT_CAR_SPECS.length), HW = new Float32Array(LOT_CAR_SPECS.length);
LOT_CAR_SPECS.forEach((id, i) => { HL[i] = VEHICLE_SPECS[id].length / 2; HW[i] = VEHICLE_SPECS[id].width / 2; });
export const lotCarHalf = (si) => HL[si];
export const lotCarHalfW = (si) => HW[si];

// Paint by fleet palette: the spec's own colors, plus the two most common
// street colors (white and black), so a lot is not a row of one hue.
const COMMON = [0xe8e8e6, 0x24272b];
export function lotCarColor(specIdx, r) {
  const spec = VEHICLE_SPECS[LOT_CAR_SPECS[specIdx]];
  const cols = spec.colors;
  const n = cols.length + COMMON.length;
  const k = Math.floor(r * n);
  return k < cols.length ? cols[k] : COMMON[k - cols.length];
}

// The bay hash (model, facing, paint, a little play).
export function bayHash(x, z, k) {
  let h = Math.imul(x * 374761393 ^ z * 668265263 ^ k * 2246822519, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// The bay's room: a car's sides stay within BAY_SIDE of the bay's center
// line (bays are 2.5 m wide: 5 cm to the next bay's car at worst), and it may
// stand at most BAY_SHIFT m off the bay center along its axis (toward the
// aisle, when the row behind leaves no room for its length).
export const BAY_SIDE = 1.22;
export const BAY_SHIFT = 0.25;
export const BAY_REACH = 3.6; // the most room asked for along the axis
export const BAY_GAP = 0.05; // m kept to whatever ends the room

// The pose of the car in a bay, into out ({ x, z, yaw, spec, color, hl, hw }):
// bay center (bx, bz), row heading, the room ahead (fwd, along heading + 90
// degrees) and behind (back), the district's mix (LOT_MIX_IDX). False when no
// model of the mix fits (the bay stays empty). The model, facing and play are
// the bay hash's (as before R6) when the car fits as it is; a long car may
// stand up to BAY_SHIFT off center, a wide one with less play.
export function bayPose(bx, bz, heading, fwd, back, mix, out) {
  const bi = Math.round(bx * 5), bj = Math.round(bz * 5);
  const r1 = bayHash(bi, bj, 1), r2 = bayHash(bi, bj, 2), r3 = bayHash(bi, bj, 3), r4 = bayHash(bi, bj, 4);
  let si = mix[Math.floor(r1 * mix.length)];
  if (!fitIn(si, fwd, back, r2, r4)) {
    // The longest model of the mix that fits.
    si = -1;
    let best = -1;
    for (let k = 0; k < mix.length; k++) {
      const m = mix[k];
      if (HL[m] > best && fitIn(m, fwd, back, r2, r4)) { best = HL[m]; si = m; }
    }
    if (si < 0) return false;
    fitIn(si, fwd, back, r2, r4);
  }
  const ca = Math.cos(heading), sa = Math.sin(heading);
  // The car's axis is across the row: (-sa, ca).
  out.x = bx - sa * FIT.c + ca * FIT.p;
  out.z = bz + ca * FIT.c + sa * FIT.p;
  out.yaw = heading + Math.PI / 2 + (r3 < 0.3 ? Math.PI : 0) + FIT.j;
  out.spec = si;
  out.color = lotCarColor(si, bayHash(bi, bj, 5));
  out.hl = HL[si];
  out.hw = HW[si];
  return true;
}
// Does model si fit the room with the bay's play (r2 yaw, r4 slide)? Sets
// FIT (c: the shift along the axis, j: yaw play, p: slide along the row).
const FIT = { c: 0, j: 0, p: 0 };
function fitIn(si, fwd, back, r2, r4) {
  const hl = HL[si], hw = HW[si];
  let j = (r2 - 0.5) * 0.12, p = (r4 - 0.5) * 0.3;
  // Sideways: the corners within BAY_SIDE (less play for a wide car).
  const sj = Math.abs(Math.sin(j));
  const side = hw * Math.cos(j) + hl * sj + Math.abs(p);
  if (side > BAY_SIDE) {
    const play = hl * sj + Math.abs(p);
    const t = play > 1e-9 ? Math.max(0, (BAY_SIDE - hw) / play) : 0;
    if (hw > BAY_SIDE) return false;
    j *= t;
    p *= t;
  }
  // Along: the half extent with the yaw play, then the shift.
  const e = hl * Math.cos(j) + hw * Math.abs(Math.sin(j)) + BAY_GAP;
  let c = 0;
  if (e > fwd || e > back) {
    if (e * 2 > fwd + back) return false;
    c = e > back ? e - back : fwd - e;
    if (Math.abs(c) > BAY_SHIFT) return false;
  }
  FIT.c = c;
  FIT.j = j;
  FIT.p = p;
  return true;
}
// The longest half length (m) a car standing exactly at the bay center, square
// to the row, may have in this room (a live car in a listed bay).
export function bayHalfAt(fwd, back) {
  return Math.min(fwd, back) - BAY_GAP;
}
