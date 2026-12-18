// Commercial construction kit (V6): small solid primitives for vehicles that
// are assembled from parts (cab, chassis, load box), not lofted as one skin.
// Emits the packed model format (position, normal, color, cls per vertex).
// Coordinates: x forward, y up, z toward the viewer's right (+z outer side).
export const CLS = { PAINT: 0, LIVERY: 1, TRIM: 2, CHROME: 3, GLASS: 4, RUBBER: 5, ALLOY: 6, PLATE: 7, GLOW: 8 };

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function newParts() {
  const p = () => ({ position: [], normal: [], color: [], cls: [] });
  return { body: p(), glass: p(), lamps: p(), wheel: p() };
}

// One triangle; the winding follows the given normals (the packer's checks).
export function tri(part, a, b, c, na, nb, nc, cls, color) {
  const f = cross(sub(b, a), sub(c, a));
  if (dot(f, [na[0] + nb[0] + nc[0], na[1] + nb[1] + nc[1], na[2] + nb[2] + nc[2]]) < 0) { [b, c] = [c, b]; [nb, nc] = [nc, nb]; }
  for (const [p, n] of [[a, na], [b, nb], [c, nc]]) {
    part.position.push(p[0], p[1], p[2]); part.normal.push(n[0], n[1], n[2]);
    part.color.push(color[0], color[1], color[2]); part.cls.push(cls);
  }
}

// A transform applied to every point emitted by fn (shear, mirror).
export function mirrorZ(fn) { fn(1); fn(-1); }

// Rounded box: centre c, half sizes h, edge radius r (r <= min h). Flat faces,
// round edges and corners; seg rows per edge round. xf optional point warp.
export function rbox(part, c, h, r, cls, color, seg = 2, xf = null) {
  r = Math.min(r, h[0], h[1], h[2]);
  // Small parts (tape, hinges, seams) read as crisp boxes: 12 triangles, face normals.
  if (r < 0.012) seg = 0;
  const ins = [h[0] - r, h[1] - r, h[2] - r];
  const ticks = (k) => {
    if (!seg) return [-1, 1];
    const out = [-1];
    for (let i = 1; i <= seg; i++) out.push(-1 + (r / h[k]) * (i / seg));
    for (let i = seg; i >= 1; i--) out.push(1 - (r / h[k]) * (i / seg));
    out.push(1);
    return [...new Set(out.map((v) => Math.round(v * 1e6) / 1e6))].sort((a, b) => a - b);
  };
  const T = [ticks(0), ticks(1), ticks(2)];
  const at = (q) => {
    const P = [q[0] * h[0], q[1] * h[1], q[2] * h[2]];
    const Q = P.map((v, k) => Math.max(-ins[k], Math.min(ins[k], v)));
    let d = sub(P, Q); const L = Math.hypot(...d);
    d = L > 1e-9 ? [d[0] / L, d[1] / L, d[2] / L] : d;
    let p = [c[0] + Q[0] + d[0] * r, c[1] + Q[1] + d[1] * r, c[2] + Q[2] + d[2] * r];
    if (xf) p = xf(p);
    return { p, n: d };
  };
  for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
    const u = (ax + 1) % 3, v = (ax + 2) % 3;
    for (let i = 0; i < T[u].length - 1; i++) for (let j = 0; j < T[v].length - 1; j++) {
      const corner = (a, b) => { const q = [0, 0, 0]; q[ax] = s; q[u] = T[u][a]; q[v] = T[v][b]; const o = at(q); if (!seg || Math.hypot(...o.n) < 0.5) { o.n = [0, 0, 0]; o.n[ax] = s; } return o; };
      const A = corner(i, j), B = corner(i + 1, j), C = corner(i + 1, j + 1), D = corner(i, j + 1);
      tri(part, A.p, B.p, C.p, A.n, B.n, C.n, cls, color);
      tri(part, A.p, C.p, D.p, A.n, C.n, D.n, cls, color);
    }
  }
}

// Flat quad (a b c d in order), normal n.
export function quad(part, a, b, c, d, n, cls, color) {
  tri(part, a, b, c, n, n, n, cls, color); tri(part, a, c, d, n, n, n, cls, color);
}

// Surface of revolution round an axis ('x' | 'z') through c: profile [[radius, along]].
// Each profile segment is its own band (crisp edges between bands).
export function revolve(part, c, axis, profile, cls, color, n = 24, a0 = 0, a1 = Math.PI * 2) {
  const P = (r, t, ang) => axis === 'z' ? [c[0] + r * Math.cos(ang), c[1] + r * Math.sin(ang), c[2] + t]
    : [c[0] + t, c[1] + r * Math.sin(ang), c[2] + r * Math.cos(ang)];
  for (let k = 0; k < profile.length - 1; k++) {
    const [r0, t0] = profile[k], [r1, t1] = profile[k + 1];
    const dr = r1 - r0, dt = t1 - t0, L = Math.hypot(dr, dt) || 1;
    const nr = dt / L, nt = -dr / L; // outward when the profile runs with the axis
    for (let i = 0; i < n; i++) {
      const g0 = a0 + (a1 - a0) * (i / n), g1 = a0 + (a1 - a0) * ((i + 1) / n);
      const N = (g) => axis === 'z' ? [nr * Math.cos(g), nr * Math.sin(g), nt] : [nt, nr * Math.sin(g), nr * Math.cos(g)];
      const A = P(r0, t0, g0), B = P(r0, t0, g1), C = P(r1, t1, g1), D = P(r1, t1, g0);
      if (r0 > 1e-6) tri(part, A, B, C, N(g0), N(g1), N(g1), cls, color);
      if (r1 > 1e-6) tri(part, A, C, D, N(g0), N(g1), N(g0), cls, color);
    }
  }
}

// Closed cylinder (tube) along an axis.
export function cyl(part, c, axis, r, len, cls, color, n = 16) {
  revolve(part, c, axis, [[0, -len / 2], [r, -len / 2], [r, len / 2], [0, len / 2]], cls, color, n);
}

// Planar face from 4 corners (in order); the normal comes from the corners and
// is flipped to agree with the outward hint.
export function face(part, q, hint, cls, color) {
  let n = cross(sub(q[1], q[0]), sub(q[2], q[0]));
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  n = [n[0] / l, n[1] / l, n[2] / l];
  if (dot(n, hint) < 0) n = [-n[0], -n[1], -n[2]];
  quad(part, q[0], q[1], q[2], q[3], n, cls, color);
  return n;
}

// A patch of a planar face q (4 corners, bilinear u along q0->q1, v along
// q0->q3), lifted off it by `off` along the normal: window frames, pillars.
export function patch(part, q, hint, u0, u1, v0, v1, off, cls, color) {
  const at = (u, v) => [0, 1, 2].map((k) => (1 - u) * (1 - v) * q[0][k] + u * (1 - v) * q[1][k] + u * v * q[2][k] + (1 - u) * v * q[3][k]);
  let n = cross(sub(q[1], q[0]), sub(q[3], q[0]));
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  n = [n[0] / l, n[1] / l, n[2] / l];
  if (dot(n, hint) < 0) n = [-n[0], -n[1], -n[2]];
  const lift = (p) => [p[0] + n[0] * off, p[1] + n[1] * off, p[2] + n[2] * off];
  quad(part, lift(at(u0, v0)), lift(at(u1, v0)), lift(at(u1, v1)), lift(at(u0, v1)), n, cls, color);
}

// Wheel arch cut: the panel bottom follows the arch over a wheel at (ax, wr)
// with radius R, else stays at `rocker`.
export const archCut = (rocker, arches) => (x) => {
  let y = rocker;
  for (const [ax, cy, R] of arches) { const d = x - ax; if (Math.abs(d) < R) y = Math.max(y, cy + Math.sqrt(R * R - d * d)); }
  return y;
};

// Side-profile slab: a panel swept along x between bot(x) and top(x), across
// z0..z1, with rounded top edges (radius r). Bottom faces (wheel-arch tops,
// sills) take `under`. caps: [rear, front] end faces.
// open: x ranges where the flat top face is left out (a windshield opening, glass added by the caller).
export function slab(part, xs, bot, top, z0, z1, r, cls, color, under = color, caps = [true, true], open = []) {
  const sec = (x) => {
    const b = bot(x), t = top(x), rr = Math.min(r, (t - b) / 2, (z1 - z0) / 2), pts = [];
    pts.push([[z0, b], [-1, 0], [z0, t - rr], [-1, 0]]);
    const A = 3;
    for (let i = 0; i < A; i++) {
      const a0 = Math.PI - (i / A) * Math.PI / 2, a1 = Math.PI - ((i + 1) / A) * Math.PI / 2;
      pts.push([[z0 + rr + rr * Math.cos(a0), t - rr + rr * Math.sin(a0)], [Math.cos(a0), Math.sin(a0)], [z0 + rr + rr * Math.cos(a1), t - rr + rr * Math.sin(a1)], [Math.cos(a1), Math.sin(a1)]]);
    }
    pts.push([[z0 + rr, t], [0, 1], [z1 - rr, t], [0, 1]]);
    for (let i = 0; i < A; i++) {
      const a0 = Math.PI / 2 - (i / A) * Math.PI / 2, a1 = Math.PI / 2 - ((i + 1) / A) * Math.PI / 2;
      pts.push([[z1 - rr + rr * Math.cos(a0), t - rr + rr * Math.sin(a0)], [Math.cos(a0), Math.sin(a0)], [z1 - rr + rr * Math.cos(a1), t - rr + rr * Math.sin(a1)], [Math.cos(a1), Math.sin(a1)]]);
    }
    pts.push([[z1, t - rr], [1, 0], [z1, b], [1, 0]]);
    pts.push([[z1, b], [0, -1], [z0, b], [0, -1]]);
    return pts;
  };
  // Normals lean with the top's slope (hoods, windshields) on the upper faces.
  const P3 = (x, p) => [x, p[1], p[0]];
  const N3 = (n, x) => {
    if (n[1] <= 0) return [0, n[1], n[0]];
    const e = 0.01, sl = (top(x + e) - top(x - e)) / (2 * e), v = [-sl * n[1], n[1], n[0]], l = Math.hypot(v[0], v[1], v[2]);
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  let S0 = sec(xs[0]);
  for (let i = 0; i < xs.length - 1; i++) {
    const S1 = sec(xs[i + 1]);
    for (let k = 0; k < S0.length; k++) {
      const [a, na, b, nb] = S0[k], [c, nc, d, nd] = S1[k];
      if (k === 4 && open.some(([o0, o1]) => xs[i] >= o0 - 1e-6 && xs[i + 1] <= o1 + 1e-6)) continue;
      const col = k === S0.length - 1 ? under : color, cl = k === S0.length - 1 ? 2 : cls;
      const A = P3(xs[i], a), B = P3(xs[i], b), C = P3(xs[i + 1], d), D = P3(xs[i + 1], c);
      const x0 = xs[i], x1 = xs[i + 1];
      tri(part, A, B, C, N3(na, x0), N3(nb, x0), N3(nd, x1), cl, col);
      tri(part, A, C, D, N3(na, x0), N3(nd, x1), N3(nc, x1), cl, col);
    }
    S0 = S1;
  }
  for (const [j, x, s] of [[0, xs[0], -1], [1, xs[xs.length - 1], 1]]) {
    if (!caps[j]) continue;
    const S = sec(x), b = bot(x), t = top(x), c = [x, (b + t) / 2, (z0 + z1) / 2], n = [s, 0, 0];
    for (const [a, , bb] of S) tri(part, c, P3(x, a), P3(x, bb), n, n, n, cls, color);
  }
}

// Sample positions along x: evenly spaced, plus extra points over the arches.
export function samples(x0, x1, step, arches = []) {
  const set = new Set();
  for (let x = x0; x < x1; x += step) set.add(Math.round(x * 1e4) / 1e4);
  set.add(x1);
  for (const [ax, , R] of arches) for (let i = 0; i <= 12; i++) { const x = ax - R + (2 * R * i) / 12; if (x > x0 && x < x1) set.add(Math.round(x * 1e4) / 1e4); }
  return [...set].sort((a, b) => a - b);
}
