// Car footprints (R6): a parked car as an oriented rectangle (center x, z,
// heading yaw, half length hl, half width hw) against the boxes, circles and
// capsules of the collision world and against other cars. Depths are how far
// two shapes overlap (<= 0: apart). Pure, nothing allocated.
import { curbsAt, onJunction } from './junctions.js';

// Rectangle against an axis-aligned box (separating axes).
export function rectBoxDepth(x, z, yaw, hl, hw, x0, z0, x1, z1) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const c = Math.abs(cs), s = Math.abs(sn);
  const ex = (x1 - x0) / 2, ez = (z1 - z0) / 2;
  const dx = (x0 + x1) / 2 - x, dz = (z0 + z1) / 2 - z;
  let d = hl * c + hw * s + ex - Math.abs(dx);
  const d2 = hl * s + hw * c + ez - Math.abs(dz);
  if (d2 < d) d = d2;
  const d3 = hl + ex * c + ez * s - Math.abs(dx * cs + dz * sn);
  if (d3 < d) d = d3;
  const d4 = hw + ex * s + ez * c - Math.abs(-dx * sn + dz * cs);
  if (d4 < d) d = d4;
  return d;
}

// How far a circle (cx, cz, r) is inside the rectangle.
export function rectCircleDepth(x, z, yaw, hl, hw, cx, cz, r) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const dx = cx - x, dz = cz - z;
  const lx = dx * cs + dz * sn, lz = -dx * sn + dz * cs;
  const qx = lx < -hl ? -hl : lx > hl ? hl : lx, qz = lz < -hw ? -hw : lz > hw ? hw : lz;
  const ox = lx - qx, oz = lz - qz;
  if (ox === 0 && oz === 0) return r + Math.min(hl - Math.abs(lx), hw - Math.abs(lz));
  return r - Math.sqrt(ox * ox + oz * oz);
}

// Two rectangles (separating axes).
export function rectRectDepth(x, z, yaw, hl, hw, x2, z2, yaw2, hl2, hw2) {
  const ac = Math.cos(yaw), as = Math.sin(yaw), bc = Math.cos(yaw2), bs = Math.sin(yaw2);
  const dx = x2 - x, dz = z2 - z;
  let d = Infinity;
  for (let k = 0; k < 4; k++) {
    const ux = k === 0 ? ac : k === 1 ? -as : k === 2 ? bc : -bs;
    const uz = k === 0 ? as : k === 1 ? ac : k === 2 ? bs : bc;
    const ra = hl * Math.abs(ac * ux + as * uz) + hw * Math.abs(-as * ux + ac * uz);
    const rb = hl2 * Math.abs(bc * ux + bs * uz) + hw2 * Math.abs(-bs * ux + bc * uz);
    const v = ra + rb - Math.abs(dx * ux + dz * uz);
    if (v < d) d = v;
  }
  return d;
}

// A collision shape (kind 0 box, 1 circle, 2 capsule) against the rectangle.
export function rectShapeDepth(x, z, yaw, hl, hw, s) {
  if (s.kind === 0) return rectBoxDepth(x, z, yaw, hl, hw, s.x0, s.z0, s.x1, s.z1);
  if (s.kind === 1) return rectCircleDepth(x, z, yaw, hl, hw, s.x, s.z, s.r);
  // A capsule: its center line sampled every 0.2 m.
  const L = Math.hypot(s.x1 - s.x0, s.z1 - s.z0), n = Math.max(1, Math.ceil(L / 0.2));
  let d = -Infinity;
  for (let k = 0; k <= n; k++) {
    const v = rectCircleDepth(x, z, yaw, hl, hw, s.x0 + ((s.x1 - s.x0) * k) / n, s.z0 + ((s.z1 - s.z0) * k) / n, s.r);
    if (v > d) d = v;
  }
  return d;
}

// Pushes a circle (x, z, r) out of a rectangle: the nearest way out, into
// out ({ x, z, nx, nz, depth }); depth 0 when they do not touch. The way a
// walker slides along a car's side rather than sticking to it.
export function pushOutOfRect(x, z, r, cx, cz, yaw, hl, hw, out) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const dx = x - cx, dz = z - cz;
  const lx = dx * cs + dz * sn, lz = -dx * sn + dz * cs;
  const qx = lx < -hl ? -hl : lx > hl ? hl : lx, qz = lz < -hw ? -hw : lz > hw ? hw : lz;
  let ox = lx - qx, oz = lz - qz, depth, nlx = 0, nlz = 0;
  const d2 = ox * ox + oz * oz;
  if (d2 > 1e-12) {
    if (d2 >= r * r) { out.x = x; out.z = z; out.nx = 0; out.nz = 0; out.depth = 0; return out; }
    const d = Math.sqrt(d2);
    nlx = ox / d; nlz = oz / d;
    depth = r - d;
  } else {
    // The center is inside: leave by the nearest side.
    const fx = hl - Math.abs(lx), fz = hw - Math.abs(lz);
    if (fx < fz) { nlx = lx < 0 ? -1 : 1; depth = fx + r; } else { nlz = lz < 0 ? -1 : 1; depth = fz + r; }
  }
  ox = nlx * cs - nlz * sn;
  oz = nlx * sn + nlz * cs;
  out.x = x + ox * depth;
  out.z = z + oz * depth;
  out.nx = ox;
  out.nz = oz;
  out.depth = depth;
  return out;
}

// Does the rectangle overlap a building box of the city (by more than tol)?
const IDS = [];
export function footprintInBuilding(city, x, z, yaw, hl, hw, tol = 0) {
  const B = city && city.buildings;
  if (!B || !B.length) return false;
  const e = hl + hw;
  if (typeof city.buildingsNear === 'function') {
    city.buildingsNear(x - e, z - e, x + e, z + e, IDS);
    for (let k = 0; k < IDS.length; k++) {
      const b = B[IDS[k]];
      if (rectBoxDepth(x, z, yaw, hl, hw, b.x0, b.z0, b.x1, b.z1) > tol) return true;
    }
    return false;
  }
  for (let k = 0; k < B.length; k++) {
    const b = B[k];
    if (b.x1 < x - e || b.x0 > x + e || b.z1 < z - e || b.z0 > z + e) continue;
    if (rectBoxDepth(x, z, yaw, hl, hw, b.x0, b.z0, b.x1, b.z1) > tol) return true;
  }
  return false;
}

// Does the rectangle overlap a shape of a lazy collision layer ({ cell(cx,
// cz) }, 32 m cells) taller than minH, other than the cars (tag 'car') and
// the open edge marks (beach, gap)?
export function footprintInLayer(layer, x, z, yaw, hl, hw, minH = 0.3, tol = 0) {
  if (!layer) return false;
  const e = hl + hw;
  for (let cx = Math.floor((x - e) / 32); cx <= Math.floor((x + e) / 32); cx++) {
    for (let cz = Math.floor((z - e) / 32); cz <= Math.floor((z + e) / 32); cz++) {
      const list = layer.cell(cx, cz);
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        // (A broken prop counts: it stands again later.)
        if (s.tag === 'car' || s.tag === 'beach' || s.tag === 'gap' || !(s.h > minH)) continue;
        if (rectShapeDepth(x, z, yaw, hl, hw, s) > tol) return true;
      }
    }
  }
  return false;
}

// Is (x, z) on the carriageway of a street (between its curbs, within tol
// of them) or on a junction's asphalt, and not on a parking lot's cells?
// The island city, with no street geometry: city.onRoad.
const EDGES = [];
export function onCarriageway(city, x, z, tol = 0.2) {
  if (typeof city.lotTypeAt === 'function' && city.lotTypeAt(x, z) === 'carpark') return false;
  const geo = city.roadGeo;
  if (!geo || typeof city.edgesNear !== 'function') return !!(city.onRoad && city.onRoad(x, z));
  if (onJunction(geo, x, z)) return true;
  city.edgesNear(x, z, 20, EDGES);
  for (let k = 0; k < EDGES.length; k++) {
    const e = city.edges[EDGES[k]];
    if (!e || e.bridge) continue;
    const a = city.nodes[e.a];
    const t = (x - a.x) * e.ux + (z - a.z) * e.uz;
    if (t < -1 || t > e.length + 1) continue;
    const lat = (x - a.x) * -e.uz + (z - a.z) * e.ux;
    const C = curbsAt(geo, e, t < 0 ? 0 : t > e.length ? e.length : t);
    if (lat >= C.l - tol && lat <= C.r + tol) return true;
  }
  return false;
}
// The rectangle's four corners (pulled in by inset) on the carriageway.
export function footprintOnRoad(city, x, z, yaw, hl, hw, inset = 0.2) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const a = hl - inset, b = hw - inset;
  for (let q = 0; q < 4; q++) {
    const u = q & 1 ? a : -a, v = q & 2 ? b : -b;
    if (!onCarriageway(city, x + cs * u - sn * v, z + sn * u + cs * v)) return false;
  }
  return true;
}
