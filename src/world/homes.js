// The real houses (docs/REAL_BUILDINGS.md "The laser scan"): each is its
// own wings, turned as the real one stands, with the eaves and the roof the
// public laser scan measured (homes.gen.js), in place of the square boxes
// its outline was cut into. The boxes stay in city.buildings for whatever
// plans round a building (lots, parking, secrets); what is drawn
// (render/homemesh.js) and what is solid (world/collision.js) is this. A
// house the scan could not settle keeps its boxes as wings, so every house
// is drawn by the one recipe; one the scan shows torn down is not drawn. Pure: no three.js, no DOM.
import { HOME_CODES } from './homes.gen.js';
import { useOf, yearOf, roofOf, USE_HOUSE, USE_CONDO } from './buildlook.js';
import { LIDAR_GONE, LIDAR_SHAPES } from './lidarshapes.gen.js';
import { landmarkShapesOf } from './landmarkshapes.js';

const HALF = Math.PI / 2;
const DIGIT = new Int16Array(128).fill(-1);
for (let c = 35, k = 0; c < 127; c++) if (c !== 92 && c !== 96) DIGIT[c] = k++;

/** Roofs of a wing: flat, hipped, or gabled along the u or the v axis. */
export const FLAT = 0, HIP = 1, GABLE_U = 2, GABLE_V = 3;
export const HOME_MAX_H = 14; // m: a "house" record on anything taller is not one

/**
 * True for a building the house recipe draws: a house by its record, or a
 * small low one recorded as flats or not at all (a duplex, a guest house),
 * which is a house to anyone who drives past. ground: its area in m2.
 */
export function isHome(tags, h, ground) {
  const u = useOf(tags);
  if (u === USE_HOUSE) return h <= HOME_MAX_H;
  return (u === 0 || u === USE_CONDO) && (h <= 10 ? ground < 450 : h <= 12 && ground < 250);
}

// m east: Miami Beach and its islands, where the records are (scripts/real-buildings/lib.mjs JOIN_WEST).
// West of it, the mainland, a house is what the scan fitted as one (scripts/real-buildings/home-ids.mjs).
export const HOME_WEST = 1400;

let table = null;
/** Footprint id -> { a, x, z, wings: [{ u0, v0, u1, v1, eave, rise, roof }] }. */
export function homeTable() {
  if (!table) unpack(HOME_CODES, (table = new Map()));
  return table;
}
function unpack(codes, table) {
  let p = 0;
  const take = (n) => { let v = 0; for (let k = 0; k < n; k++) v = v * 90 + DIGIT[codes.charCodeAt(p++)]; return v; };
  while (p < codes.length) {
    const fp = take(3), a = (take(2) / 8100) * HALF, x = take(3) / 10 - 9000, z = take(3) / 10 - 9000, wings = [];
    for (let n = take(1); n > 0; n--) wings.push({ u0: take(1) / 2, v0: take(1) / 2, u1: take(1) / 2, v1: take(1) / 2, eave: take(1) * 0.15, rise: take(1) / 10, roof: take(1) });
    table.set(fp, { a, x, z, wings });
  }
}
/**
 * The mainland's scan (homes-main.gen.js, lidarshapes-main.gen.js), before a
 * mainland map is built (world/maps.js): South Beach never loads it.
 */
export function addScan(homes, shapes) {
  unpack(homes.HOME_CODES, homeTable());
  for (const [fp, row] of shapes.LIDAR_SHAPES) LIDAR_SHAPES.set(fp, row);
  for (const fp of shapes.LIDAR_GONE) LIDAR_GONE.add(fp);
}

// The wings of a house the scan has no word on: its boxes as they are.
function boxWings(boxes) {
  let x = Infinity, z = Infinity;
  for (const b of boxes) { x = Math.min(x, b.x0); z = Math.min(z, b.z0); }
  const tile = roofOf(boxes[0].tags) >= 2;
  return {
    a: 0, x, z,
    wings: boxes.map((b) => {
      const w = b.x1 - b.x0, d = b.z1 - b.z0, m = Math.min(w, d), rise = tile && m >= 5 ? Math.min(2.4, m * 0.2) : 0;
      return { u0: b.x0 - x, v0: b.z0 - z, u1: b.x1 - x, v1: b.z1 - z, eave: Math.max(2.8, b.h - rise * 0.5), rise, roof: rise ? HIP : FLAT };
    }),
  };
}

const HOMES = new WeakMap();
/**
 * The city's houses, worked out once: { list, skip } with skip the set of
 * building boxes they stand in for. A house: { fp, b (its largest box), a,
 * x, z, ca, sa, wings, year, real, cx, cz (the middle of its largest wing) }.
 */
export function homesOf(city) {
  let r = HOMES.get(city);
  if (r) return r;
  r = { list: [], skip: new Set() };
  HOMES.set(city, r);
  if (!city || city.map !== 'miami' || !city.buildings) return r;
  const T = homeTable(), LM = landmarkShapesOf(city).skip, fronts = city.frontBoxes;
  const byFp = new Map();
  for (const b of city.buildings) {
    if (LIDAR_GONE.has(b.fp) && !b.landmark && !LM.has(b)) { r.skip.add(b); continue; } // torn down
    if (!(b.fp >= 0) || b.h > HOME_MAX_H || b.landmark || !(b.x0 >= HOME_WEST ? isHome(b.tags, b.h, 0) : T.has(b.fp)) || LM.has(b) || LIDAR_SHAPES.has(b.fp) || (fronts && fronts.has(b))) continue;
    const l = byFp.get(b.fp);
    if (l) l.push(b); else byFp.set(b.fp, [b]);
  }
  const area = (b) => (b.x1 - b.x0) * (b.z1 - b.z0);
  for (const [fp, boxes] of byFp) {
    if (boxes[0].x0 >= HOME_WEST && !isHome(boxes[0].tags, boxes[0].h, boxes.reduce((s, q) => s + area(q), 0))) continue;
    const t = T.get(fp), H = t || boxWings(boxes);
    for (const q of boxes) r.skip.add(q);
    if (!H.wings.length) continue; // bare ground in the scan: torn down
    const b = boxes.reduce((m, q) => (area(q) > area(m) ? q : m));
    const ca = Math.cos(H.a), sa = Math.sin(H.a);
    const m = H.wings.reduce((q, w) => ((w.u1 - w.u0) * (w.v1 - w.v0) > (q.u1 - q.u0) * (q.v1 - q.v0) ? w : q));
    const u = (m.u0 + m.u1) / 2, v = (m.v0 + m.v1) / 2;
    const at = t ? besideRoad(city, H, ca, sa) : H;
    r.list.push({ fp, b, a: H.a, x: at.x, z: at.z, ca, sa, wings: H.wings, year: yearOf(b.tags), real: !!t, main: m, cx: at.x + u * ca - v * sa, cz: at.z + u * sa + v * ca });
  }
  return r;
}

// A house of the scan against a street as the game draws it (straight where
// the real curb bends): its place, or the nearest one up to 3 m back from the
// street where every wall stands clear of the road and its curb.
const WALL_CLEAR = 1.4; // m
function besideRoad(city, H, ca, sa) {
  if (!city.onRoad || !city.edgesNear) return H;
  const near = [], spots = (city.parkingSpots || []).filter((p) => !p.lot && Math.abs(p.x - H.x) < 60 && Math.abs(p.z - H.z) < 60);
  const hit = (x, z) => {
    for (const w of H.wings) for (const s of wingSides(w)) {
      const n = Math.max(1, Math.ceil(s.L));
      for (let k = 0; k <= n; k++) {
        const a = (s.L * k) / n, u = s.u + s.tu * a + s.nu * WALL_CLEAR, v = s.v + s.tv * a + s.nv * WALL_CLEAR;
        const px = x + u * ca - v * sa, pz = z + u * sa + v * ca;
        if (city.onRoad(px, pz)) return [px, pz];
      }
    }
    for (const p of spots) {
      const u = (p.x - x) * ca + (p.z - z) * sa, v = -(p.x - x) * sa + (p.z - z) * ca;
      for (const w of H.wings) if (u > w.u0 - WALL_CLEAR && u < w.u1 + WALL_CLEAR && v > w.v0 - WALL_CLEAR && v < w.v1 + WALL_CLEAR) return [p.x, p.z];
    }
    return null;
  };
  const at = { x: H.x, z: H.z };
  for (let k = 0; k < 10; k++) {
    const p = hit(at.x, at.z);
    if (!p) return at;
    // Straight back from the street it touches.
    let e = null, s = 0, bd = Infinity;
    for (const id of city.edgesNear(p[0], p[1], 4, near)) {
      const q = city.edges[id], a = city.nodes[q.a], o = -(p[0] - a.x) * q.uz + (p[1] - a.z) * q.ux - (q.off || 0);
      if (Math.abs(o) - q.width / 2 < bd) { bd = Math.abs(o) - q.width / 2; e = q; s = o > 0 ? 0.3 : -0.3; }
    }
    if (!e) return H;
    at.x -= e.uz * s;
    at.z += e.ux * s;
  }
  return hit(at.x, at.z) ? H : at;
}

// The four sides of a wing, each running left to right as seen from
// outside: n the outward normal (nu, nv), from (u, v) along (tu, tv) for L.
export function wingSides(w) {
  const U = w.u1 - w.u0, V = w.v1 - w.v0;
  return [
    { u: w.u0, v: w.v1, tu: 1, tv: 0, nu: 0, nv: 1, L: U },
    { u: w.u1, v: w.v0, tu: -1, tv: 0, nu: 0, nv: -1, L: U },
    { u: w.u1, v: w.v1, tu: 0, tv: -1, nu: 1, nv: 0, L: V },
    { u: w.u0, v: w.v0, tu: 0, tv: 1, nu: -1, nv: 0, L: V },
  ];
}

// The open stretches of a side: [a0, a1, y0], y0 the height it shows from
// (a lower wing against it hides its foot, a wing as high hides it all).
export function openRuns(H, w, s, out = []) {
  out.length = 0;
  const cuts = [0, s.L], by = [];
  for (const q of H.wings) {
    if (q === w) continue;
    // A line 0.3 m out from the side, inside q from a0 to a1.
    const pu = s.u + s.nu * 0.3, pv = s.v + s.nv * 0.3;
    if (s.tu ? !(pv > q.v0 && pv < q.v1) : !(pu > q.u0 && pu < q.u1)) continue;
    const e0 = s.tu ? (q.u0 - s.u) * s.tu : (q.v0 - s.v) * s.tv, e1 = s.tu ? (q.u1 - s.u) * s.tu : (q.v1 - s.v) * s.tv;
    const a0 = Math.max(0, Math.min(e0, e1)), a1 = Math.min(s.L, Math.max(e0, e1));
    if (a1 - a0 < 0.05) continue;
    by.push([a0, a1, q.eave]);
    cuts.push(a0, a1);
  }
  cuts.sort((p, q) => p - q);
  for (let k = 0; k + 1 < cuts.length; k++) {
    const a0 = cuts[k], a1 = cuts[k + 1], m = (a0 + a1) / 2;
    if (a1 - a0 < 0.05) continue;
    let y0 = 0;
    for (const q of by) if (m > q[0] && m < q[1] && q[2] > y0) y0 = q[2];
    if (y0 > w.eave - 0.3) continue;
    const l = out[out.length - 1];
    if (l && Math.abs(l[1] - a0) < 0.01 && Math.abs(l[2] - y0) < 0.01) l[1] = a1;
    else out.push([a0, a1, y0]);
  }
  return out;
}

const EN = [];
/**
 * Where the house meets its street: { side, wing, door (m along it), garage
 * (null or { wing, side, at, w }), reach (m from the garage to the road) }.
 * The street is the nearest road; the door is in the largest wing's face to
 * it, the garage in the wing face nearest the road that has the room.
 */
export function homeFront(city, H) {
  if (H.front) return H.front;
  let bx = 0, bz = 1, bd = Infinity, half = 0;
  if (city.edgesNear && city.edges) {
    city.edgesNear(H.cx, H.cz, 60, EN);
    for (let k = 0; k < EN.length; k++) {
      const e = city.edges[EN[k]], a = city.nodes[e.a], b = city.nodes[e.b];
      const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((H.cx - a.x) * dx + (H.cz - a.z) * dz) / (dx * dx + dz * dz || 1)));
      const qx = a.x + dx * t - H.cx, qz = a.z + dz * t - H.cz, d = Math.hypot(qx, qz) - e.width / 2;
      if (d < bd) { bd = d; bx = qx; bz = qz; half = e.width / 2; }
    }
  }
  // Toward the road, in the house's own axes.
  const du = bx * H.ca + bz * H.sa, dv = -bx * H.sa + bz * H.ca;
  const nu = Math.abs(du) > Math.abs(dv) ? Math.sign(du) : 0, nv = nu ? 0 : Math.sign(dv) || 1;
  const faces = [];
  for (const w of H.wings) {
    const s = wingSides(w).find((q) => q.nu === nu && q.nv === nv);
    for (const r of openRuns(H, w, s)) if (r[2] === 0 && r[1] - r[0] >= 1.6) faces.push({ w, s, a0: r[0], a1: r[1], out: s.u * nu + s.v * nv });
  }
  const F = (H.front = { nu, nv, side: null, wing: null, door: 0, garage: null, reach: 0 });
  if (!faces.length) return F;
  const door = faces.reduce((m, q) => (q.a1 - q.a0 + (q.w === H.main ? 3 : 0) > m.a1 - m.a0 + (m.w === H.main ? 3 : 0) ? q : m));
  F.wing = door.w;
  F.side = door.s;
  const seed = H.b.vseed >>> 0;
  // A garage: on the face nearest the road, at the end away from the door.
  let g = null;
  for (const q of faces) if (q.a1 - q.a0 >= (q === door ? 8.5 : 3.4) && (!g || q.out > g.out + 0.4 || (Math.abs(q.out - g.out) <= 0.4 && q !== door))) g = q;
  const room = bd - Math.max(0, g ? g.out - (H.main.u0 + H.main.u1) / 2 * nu - (H.main.v0 + H.main.v1) / 2 * nv : 0);
  const right = (seed >> 3) & 1;
  if (g && bd < 45 && room > 3) {
    const len = g.a1 - g.a0, w = len >= (g === door ? 11 : 5.6) ? 4.8 : 2.6;
    const at = g !== door ? (g.a0 + g.a1) / 2 : right ? g.a1 - w / 2 - 0.6 : g.a0 + w / 2 + 0.6;
    F.garage = { wing: g.w, side: g.s, at, w };
    F.reach = room;
  }
  const lo = door.a0 + (g === door && F.garage && !right ? F.garage.w + 1.2 : 0), hi = door.a1 - (g === door && F.garage && right ? F.garage.w + 1.2 : 0);
  F.door = lo + (hi - lo) * (0.4 + 0.2 * (((seed >> 5) & 7) / 7));
  F.half = half;
  return F;
}

/**
 * What of the houses is solid: fn(x0, z0, x1, z1, r, h), capsules. The
 * walls as drawn, and the inside of each wing filled down its middle.
 */
export function eachHomeSolid(city, fn) {
  for (const H of homesOf(city).list) {
    const X = (u, v) => H.x + u * H.ca - v * H.sa, Z = (u, v) => H.z + u * H.sa + v * H.ca;
    for (const w of H.wings) {
      const R = 0.3, h = w.eave + w.rise * 0.5, a = w.u0 + R, b = w.u1 - R, c = w.v0 + R, d = w.v1 - R;
      if (b <= a || d <= c) continue;
      fn(X(a, c), Z(a, c), X(b, c), Z(b, c), R, h);
      fn(X(b, c), Z(b, c), X(b, d), Z(b, d), R, h);
      fn(X(b, d), Z(b, d), X(a, d), Z(a, d), R, h);
      fn(X(a, d), Z(a, d), X(a, c), Z(a, c), R, h);
      const U = w.u1 - w.u0, V = w.v1 - w.v0, r = Math.min(U, V) / 2, mu = (w.u0 + w.u1) / 2, mv = (w.v0 + w.v1) / 2;
      if (U >= V) fn(X(w.u0 + r, mv), Z(w.u0 + r, mv), X(w.u1 - r, mv), Z(w.u1 - r, mv), r, h);
      else fn(X(mu, w.v0 + r), Z(mu, w.v0 + r), X(mu, w.v1 - r), Z(mu, w.v1 - r), r, h);
    }
  }
}

// Homes by CELL m square, for what a lot's dressing must keep off.
const CELL = 64;
const GRIDS = new WeakMap();
function gridOf(city) {
  let g = GRIDS.get(city);
  if (g) return g;
  GRIDS.set(city, (g = new Map()));
  for (const H of homesOf(city).list) {
    const k = Math.floor(H.cx / CELL) * 4096 + Math.floor(H.cz / CELL);
    const l = g.get(k);
    if (l) l.push(H); else g.set(k, [H]);
  }
  return g;
}

const GROUND = new Set(['drive', 'bay', 'path', 'loading']); // flat paint: nothing to drive round
const CUT = [];
/**
 * Takes out of a lot's dressing (world/lots.js clearWalkways) what stands
 * on a house's driveway or inside its real walls: a small thing goes, a
 * fence, hedge or wall is cut open there.
 */
export function clearHomes(city, lot, out) {
  if (!homesOf(city).list.length) return out;
  const g = gridOf(city), i1 = Math.floor(lot.x1 / CELL) + 1, j1 = Math.floor(lot.z1 / CELL) + 1;
  for (let i = Math.floor(lot.x0 / CELL) - 1; i <= i1; i++) {
    for (let j = Math.floor(lot.z0 / CELL) - 1; j <= j1; j++) {
      const l = g.get(i * 4096 + j);
      if (!l) continue;
      for (const H of l) {
        const F = homeFront(city, H), q0 = H.span || (H.span = spanOf(H, F));
        if (q0[0] > lot.x1 || q0[2] < lot.x0 || q0[1] > lot.z1 || q0[3] < lot.z0) continue;
        for (const w of H.wings) cutOut(H, w.u0, w.v0, w.u1, w.v1, 0, out);
        const G = F.garage;
        if (!G) continue;
        const s = G.side, q = G.w / 2 + 0.3, r = F.reach;
        const a = s.u + s.tu * (G.at - q), b = s.u + s.tu * (G.at + q) + s.nu * r, c = s.v + s.tv * (G.at - q), d = s.v + s.tv * (G.at + q) + s.nv * r;
        cutOut(H, Math.min(a, b), Math.min(c, d), Math.max(a, b), Math.max(c, d), 0.3, out);
      }
    }
  }
  return out;
}
// The ground a house and its driveway may reach: [x0, z0, x1, z1].
function spanOf(H, F) {
  let r = 0;
  for (const w of H.wings) for (const u of [w.u0, w.u1]) for (const v of [w.v0, w.v1]) r = Math.max(r, Math.hypot(H.x + u * H.ca - v * H.sa - H.cx, H.z + u * H.sa + v * H.ca - H.cz));
  r += 1 + (F.garage ? F.reach + 2 : 0);
  return [H.cx - r, H.cz - r, H.cx + r, H.cz + r];
}
// Cuts the features out of a rectangle in the house's axes, m wider.
function cutOut(H, u0, v0, u1, v1, m, out) {
  CUT.length = 0;
  let n = 0;
  const mu = (u0 + u1) / 2, mv = (v0 + v1) / 2, R = Math.hypot(u1 - u0, v1 - v0) / 2 + 3;
  const mx = mu * H.ca - mv * H.sa, mz = mu * H.sa + mv * H.ca;
  for (let k = 0; k < out.length; k++) {
    const f = out[k], dx = f.x - H.x, dz = f.z - H.z, l = f.l || 0, reach = l / 2 + R;
    if (Math.abs(dx - mx) > reach || Math.abs(dz - mz) > reach || GROUND.has(f.kind)) { out[n++] = f; continue; }
    const e = m + (l > 2 ? (f.w || 0) / 2 : Math.max(f.r || 0, Math.min(l, f.w || 0) / 2));
    const u = dx * H.ca + dz * H.sa, v = -dx * H.sa + dz * H.ca;
    const hu = Math.cos((f.heading || 0) - H.a), hv = Math.sin((f.heading || 0) - H.a);
    // The part of the feature's middle line inside the rectangle, t0 to t1.
    let t0 = -l / 2, t1 = l / 2;
    for (const [p, h, a, b] of [[u, hu, u0 - e, u1 + e], [v, hv, v0 - e, v1 + e]]) {
      if (Math.abs(h) < 1e-6) { if (p < a || p > b) t1 = -Infinity; continue; }
      const s = (a - p) / h, q = (b - p) / h;
      t0 = Math.max(t0, Math.min(s, q)); t1 = Math.min(t1, Math.max(s, q));
    }
    if (t0 > t1) { out[n++] = f; continue; }
    if (l <= 2) continue;
    for (const [a, b] of [[-l / 2, t0], [t1, l / 2]]) {
      if (b - a < 1.2) continue;
      const o = (a + b) / 2;
      CUT.push({ ...f, l: b - a, x: f.x + Math.cos(f.heading) * o, z: f.z + Math.sin(f.heading) * o });
    }
  }
  out.length = n;
  for (const f of CUT) out.push(f);
}
