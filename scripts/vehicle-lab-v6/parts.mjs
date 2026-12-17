// Vehicle Lab V6 shared parts: primitives every category builder uses
// (passenger cars, pickups, vans, trucks, buses). Pure JS, deterministic.
// All write plain triangle arrays into a part ({ position, normal, color,
// cls }, as body.mjs createBody parts) in the game frame (x forward, y up,
// z right), outward winding (the normal follows (b - a) x (c - a)).
import { sub, cross, norm } from './body.mjs';

export const CLS = { PAINT: 0, LIVERY: 1, TRIM: 2, CHROME: 3, GLASS: 4, RUBBER: 5, ALLOY: 6, PLATE: 7, GLOW: 8 };
export const RGB = {
  PAINT: [1, 1, 1], BLACK: [0.012, 0.012, 0.014], UNDER: [0.02, 0.02, 0.022], CLAD: [0.03, 0.032, 0.036],
  CHROME: [0.74, 0.75, 0.78], STEEL: [0.32, 0.33, 0.35], ALUMINIUM: [0.55, 0.56, 0.58], RUBBER: [0.018, 0.018, 0.02],
  GLASS: [0.04, 0.065, 0.08], WHITE: [1, 1, 1], RED: [0.85, 0.05, 0.04], AMBER: [0.95, 0.45, 0.03], PLATE: [0.8, 0.8, 0.76],
};

export function newPart() { return { position: [], normal: [], color: [], cls: [] }; }

const DEFAULT = [RGB.PAINT, RGB.PAINT, RGB.CLAD, RGB.CHROME, RGB.GLASS, RGB.RUBBER, RGB.ALUMINIUM, RGB.PLATE, RGB.WHITE];
function push(part, p, n, cls, color = DEFAULT[cls] || RGB.PAINT) {
  part.position.push(p[0], p[1], p[2]); part.normal.push(n[0], n[1], n[2]);
  part.color.push(color[0], color[1], color[2]); part.cls.push(cls);
}
/** One triangle with per-vertex normals (flat when N is omitted); mirror adds its z-mirror. */
export function tri(part, P, N, cls, color, mirror = false) {
  const n = N || (() => { const f = norm(cross(sub(P[1], P[0]), sub(P[2], P[0]))); return [f, f, f]; })();
  for (let j = 0; j < 3; j++) push(part, P[j], n[j], cls, color);
  if (mirror) for (const j of [0, 2, 1]) push(part, [P[j][0], P[j][1], -P[j][2]], [n[j][0], n[j][1], -n[j][2]], cls, color);
}
export function quad(part, a, b, c, d, cls, color, mirror = false) {
  tri(part, [a, b, c], null, cls, color, mirror);
  tri(part, [a, c, d], null, cls, color, mirror);
}

/**
 * Box with chamfered edges: flat faces (hard light) and a bevel band on every
 * edge and corner, the look of pressed panels, rails and bumpers.
 * c center, h half sizes [x, y, z], bevel (m, < min half size).
 */
export function bevelBox(part, c, h, bevel, cls, color, mirror = false) {
  const b = Math.min(bevel, h[0] * 0.9, h[1] * 0.9, h[2] * 0.9);
  const ix = h[0] - b, iy = h[1] - b, iz = h[2] - b;
  // Each face: the inner rectangle, pushed out to the full half size.
  const faces = [
    [0, 1, [0, 1, 2]], [0, -1, [0, 2, 1]], [1, 1, [1, 2, 0]], [1, -1, [1, 0, 2]], [2, 1, [2, 0, 1]], [2, -1, [2, 1, 0]],
  ];
  const inner = [ix, iy, iz];
  const P = (v) => [c[0] + v[0], c[1] + v[1], c[2] + v[2]];
  for (const [ax, sg, [, u, w]] of faces) {
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([su, sw]) => {
      const v = [0, 0, 0];
      v[ax] = sg * h[ax]; v[u] = su * inner[u]; v[w] = sw * inner[w];
      return P(v);
    });
    const n = [0, 0, 0]; n[ax] = sg;
    const order = orient(corners, n);
    quad(part, ...order, cls, color, mirror);
  }
  // Edge bevels: for each pair of axes, four strips.
  for (let a = 0; a < 3; a++) for (let bAx = a + 1; bAx < 3; bAx++) {
    const k = 3 - a - bAx;
    for (const sa of [-1, 1]) for (const sb of [-1, 1]) {
      const v = (ka, kb, kk) => { const p = [0, 0, 0]; p[a] = ka; p[bAx] = kb; p[k] = kk; return P(p); };
      const q = [v(sa * h[a], sb * inner[bAx], -inner[k]), v(sa * h[a], sb * inner[bAx], inner[k]), v(sa * inner[a], sb * h[bAx], inner[k]), v(sa * inner[a], sb * h[bAx], -inner[k])];
      const n = [0, 0, 0]; n[a] = sa; n[bAx] = sb;
      quad(part, ...orient(q, n), cls, color, mirror);
    }
  }
  // Corner triangles.
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const t = [P([sx * h[0], sy * iy, sz * iz]), P([sx * ix, sy * h[1], sz * iz]), P([sx * ix, sy * iy, sz * h[2]])];
    const n = [sx, sy, sz];
    const f = cross(sub(t[1], t[0]), sub(t[2], t[0]));
    tri(part, f[0] * n[0] + f[1] * n[1] + f[2] * n[2] >= 0 ? t : [t[0], t[2], t[1]], null, cls, color, mirror);
  }
}
// Order a planar quad so its winding normal points along n.
function orient(q, n) {
  const f = cross(sub(q[1], q[0]), sub(q[2], q[0]));
  return f[0] * n[0] + f[1] * n[1] + f[2] * n[2] >= 0 ? q : [q[0], q[3], q[2], q[1]];
}

/** Closed tube (cylinder) from a to b, radius r: rails, arms, exhaust pipes. */
export function tube(part, a, b, r, sides, cls, color, mirror = false, caps = true) {
  const d = norm(sub(b, a));
  const t = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm(cross(d, t)), w = cross(d, u);
  const ring = (p, ang) => [p[0] + r * (Math.cos(ang) * u[0] + Math.sin(ang) * w[0]), p[1] + r * (Math.cos(ang) * u[1] + Math.sin(ang) * w[1]), p[2] + r * (Math.cos(ang) * u[2] + Math.sin(ang) * w[2])];
  const nrm = (ang) => [Math.cos(ang) * u[0] + Math.sin(ang) * w[0], Math.cos(ang) * u[1] + Math.sin(ang) * w[1], Math.cos(ang) * u[2] + Math.sin(ang) * w[2]];
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * 2 * Math.PI, a1 = ((i + 1) / sides) * 2 * Math.PI;
    const P = [ring(a, a0), ring(b, a0), ring(b, a1), ring(a, a1)], N = [nrm(a0), nrm(a0), nrm(a1), nrm(a1)];
    const f = cross(sub(P[1], P[0]), sub(P[2], P[0])), out = f[0] * N[0][0] + f[1] * N[0][1] + f[2] * N[0][2] >= 0;
    if (out) { tri(part, [P[0], P[1], P[2]], [N[0], N[1], N[2]], cls, color, mirror); tri(part, [P[0], P[2], P[3]], [N[0], N[2], N[3]], cls, color, mirror); }
    else { tri(part, [P[0], P[2], P[1]], [N[0], N[2], N[1]], cls, color, mirror); tri(part, [P[0], P[3], P[2]], [N[0], N[3], N[2]], cls, color, mirror); }
    if (caps) {
      for (const [c, s] of [[a, -1], [b, 1]]) {
        const T = [c, ring(c, a0), ring(c, a1)], n = [d[0] * s, d[1] * s, d[2] * s];
        const g = cross(sub(T[1], T[0]), sub(T[2], T[0]));
        tri(part, g[0] * n[0] + g[1] * n[1] + g[2] * n[2] >= 0 ? T : [T[0], T[2], T[1]], [n, n, n], cls, color, mirror);
      }
    }
  }
}

/** Flat disc facing n (unit), center c, radius r: reflectors, hub caps, lug nuts. */
export function disc(part, c, n, r, sides, cls, color, mirror = false) {
  const t = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm(cross(n, t)), w = cross(n, u);
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * 2 * Math.PI, a1 = ((i + 1) / sides) * 2 * Math.PI;
    const p = (a) => [c[0] + r * (Math.cos(a) * u[0] + Math.sin(a) * w[0]), c[1] + r * (Math.cos(a) * u[1] + Math.sin(a) * w[1]), c[2] + r * (Math.cos(a) * u[2] + Math.sin(a) * w[2])];
    const T = [c, p(a0), p(a1)], g = cross(sub(T[1], T[0]), sub(T[2], T[0]));
    tri(part, g[0] * n[0] + g[1] * n[1] + g[2] * n[2] >= 0 ? T : [T[0], T[2], T[1]], [n, n, n], cls, color, mirror);
  }
}

/**
 * A wheel in the game's wheel frame (axle along z, outer face toward +z,
 * centered at the origin, as the packed models' wheel part). The game draws
 * four instances (flipping the right side), so one part serves every corner.
 * kind: 'alloy' (spoked, bright), 'steel' (painted dish with holes),
 * 'commercial' (deep dish, big hub, 8 or 10 studs, thick sidewall).
 * r: tire radius; width: tire width; rim: rim radius / r (default by kind).
 */
export function makeWheel({ r, width, kind = 'alloy', spokes = 5, rim } = {}) {
  const part = newPart(), S = 28;
  const rr = r * (rim || { alloy: 0.66, steel: 0.6, commercial: 0.58 }[kind] || 0.64);
  const hw = width / 2, side = kind === 'commercial' ? 0.03 : 0.018;
  const ringPts = (rad, z) => Array.from({ length: S }, (_, i) => { const a = (i / S) * 2 * Math.PI; return [rad * Math.cos(a), rad * Math.sin(a), z]; });
  const band = (A, B, cls, color, nA, nB) => {
    for (let i = 0; i < S; i++) {
      const j = (i + 1) % S;
      const t1 = [[A[i], B[i], B[j]], nA && [nA(i), nB(i), nB(j)]], t2 = [[A[i], B[j], A[j]], nA && [nA(i), nB(j), nA(j)]];
      for (const [T, N] of [t1, t2]) {
        // Keep the winding on the side of the given normals (outward).
        const f = cross(sub(T[1], T[0]), sub(T[2], T[0]));
        if (N && f[0] * N[0][0] + f[1] * N[0][1] + f[2] * N[0][2] < 0) tri(part, [T[0], T[2], T[1]], [N[0], N[2], N[1]], cls, color);
        else tri(part, T, N, cls, color);
      }
    }
  };
  const radial = (k, zN = 0) => (i) => { const a = (i / S) * 2 * Math.PI; return norm([Math.cos(a) * k, Math.sin(a) * k, zN]); };
  // Tire: tread, rounded shoulders, sidewalls down to the rim.
  const tread = ringPts(r, hw - side), tread2 = ringPts(r, -hw + side);
  const sh = ringPts(r - side, hw), sh2 = ringPts(r - side, -hw);
  const bead = ringPts(rr + 0.012, hw - 0.004), bead2 = ringPts(rr + 0.012, -hw + 0.004);
  band(tread2, tread, CLS.RUBBER, RGB.RUBBER, radial(1), radial(1));
  band(tread, sh, CLS.RUBBER, RGB.RUBBER, radial(1, 0.5), radial(0.6, 0.8));
  band(sh, bead, CLS.RUBBER, [0.03, 0.03, 0.032], radial(0.2, 1), radial(0.1, 1));
  band(sh2, tread2, CLS.RUBBER, RGB.RUBBER, radial(0.6, -0.8), radial(1, -0.5));
  band(bead2, sh2, CLS.RUBBER, [0.03, 0.03, 0.032], radial(0.1, -1), radial(0.2, -1));
  // Rim lip and barrel.
  const lip = ringPts(rr, hw - 0.006), dishZ = kind === 'commercial' ? hw - 0.09 : kind === 'steel' ? hw - 0.05 : hw - 0.03;
  const barrel = ringPts(rr * 0.97, dishZ);
  band(bead, lip, CLS.ALLOY, kind === 'alloy' ? RGB.ALUMINIUM : RGB.STEEL);
  band(lip, barrel, CLS.ALLOY, kind === 'alloy' ? RGB.ALUMINIUM : RGB.STEEL, radial(-1), radial(-1));
  const face = [0, 0, 1];
  if (kind === 'alloy') {
    disc(part, [0, 0, dishZ], face, rr * 0.97, S, CLS.TRIM, RGB.BLACK);
    for (let k = 0; k < spokes; k++) {
      const a = (k / spokes) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
      const L = rr * 0.92, w = rr * 0.11;
      const p = (rad, off, z) => [rad * c - off * s, rad * s + off * c, z];
      quad(part, p(rr * 0.2, -w, hw - 0.02), p(L, -w * 0.7, dishZ + 0.01), p(L, w * 0.7, dishZ + 0.01), p(rr * 0.2, w, hw - 0.02), CLS.ALLOY, RGB.ALUMINIUM);
    }
    disc(part, [0, 0, hw - 0.015], face, rr * 0.22, 16, CLS.ALLOY, RGB.CHROME);
  } else {
    // Dish face with vent holes (dark) and a hub.
    disc(part, [0, 0, dishZ], face, rr * 0.97, S, CLS.ALLOY, kind === 'commercial' ? RGB.ALUMINIUM : RGB.STEEL);
    const holes = kind === 'commercial' ? 10 : 6;
    for (let k = 0; k < holes; k++) {
      const a = (k / holes) * 2 * Math.PI;
      disc(part, [rr * 0.68 * Math.cos(a), rr * 0.68 * Math.sin(a), dishZ + 0.002], face, rr * 0.12, 10, CLS.TRIM, RGB.BLACK);
    }
    const hubR = kind === 'commercial' ? rr * 0.42 : rr * 0.3, hubZ = kind === 'commercial' ? hw - 0.02 : dishZ + 0.025;
    tube(part, [0, 0, dishZ], [0, 0, hubZ], hubR, 16, CLS.ALLOY, RGB.STEEL);
    const studs = kind === 'commercial' ? 10 : 5;
    for (let k = 0; k < studs; k++) {
      const a = (k / studs) * 2 * Math.PI;
      tube(part, [hubR * 0.75 * Math.cos(a), hubR * 0.75 * Math.sin(a), hubZ], [hubR * 0.75 * Math.cos(a), hubR * 0.75 * Math.sin(a), hubZ + 0.015], hubR * 0.09, 6, CLS.CHROME, RGB.CHROME);
    }
    if (kind === 'commercial') tube(part, [0, 0, hubZ], [0, 0, hubZ + 0.03], hubR * 0.45, 12, CLS.CHROME, RGB.CHROME);
  }
  // Inner face of the rim (dark), so the wheel reads solid from the inside.
  disc(part, [0, 0, -hw + 0.01], [0, 0, -1], rr, S, CLS.TRIM, RGB.UNDER);
  return part;
}
