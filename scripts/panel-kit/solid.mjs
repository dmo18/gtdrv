// Panel kit: bodies made of real panels, for vehicles that are boxes with
// drawn surfaces (pickups, cargo vans, minivans).
//
// A shell is an implicit solid: the space under a top line, inside a side
// section, between a nose and a tail face and above a sill, with a true
// circular round of its own radius on each edge where two of those meet.
// Every category draws its own five functions, so nothing is stretched from
// another category's section, and every normal is the solid's own gradient:
// highlights run clean whatever the triangle count.
//
// The solid is meshed by casting rays from a skeleton box inside it (flat
// faces straight out, edges and corners as fans), then the mesh is cut along
// panel outlines (doors, windows, lamps, grille, arches). A cut piece gets
// its material and depth, and its rim gets walls, so a shut line is a real
// groove and a lamp sits in a real pocket.
//
// Pure JS, deterministic, no three.js. Frame: x forward, y up, z right.

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Curve through [x, y] points (x ascending), no overshoot, flat past the ends. */
export function curve(pts) {
  const n = pts.length, h = [], s = [], m = [];
  for (let i = 0; i < n - 1; i++) { h.push(pts[i + 1][0] - pts[i][0]); s.push((pts[i + 1][1] - pts[i][1]) / h[i]); }
  for (let i = 0; i < n; i++) {
    if (i === 0) m.push(s[0]);
    else if (i === n - 1) m.push(s[n - 2]);
    else m.push(s[i - 1] * s[i] <= 0 ? 0 : (2 * s[i - 1] * s[i]) / (s[i - 1] + s[i]));
  }
  return (x) => {
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0;
    while (x > pts[i + 1][0]) i++;
    const t = (x - pts[i][0]) / h[i], t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * pts[i][1] + (t3 - 2 * t2 + t) * h[i] * m[i] + (3 * t2 - 2 * t3) * pts[i + 1][1] + (t3 - t2) * h[i] * m[i + 1];
  };
}

/** Straight lines through [x, y] points with each corner rounded over +-r meters of x. */
export function polyline(pts, r = 0.05) {
  const raw = (x) => {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 0; i < pts.length - 1; i++) if (x <= pts[i + 1][0]) return mix(pts[i][1], pts[i + 1][1], (x - pts[i][0]) / (pts[i + 1][0] - pts[i][0]));
    return pts[pts.length - 1][1];
  };
  const knots = pts.map((p) => p[0]), radius = (i) => (pts[i][2] ?? r);
  return (x) => {
    for (let i = 0; i < knots.length; i++) {
      const R = radius(i), d = x - knots[i];
      if (R > 0 && Math.abs(d) < R) { // parabola tangent to both lines
        const a = raw(knots[i] - R), b = raw(knots[i] + R), c = pts[i][1], t = (d + R) / (2 * R);
        return (1 - t) * (1 - t) * a + 2 * t * (1 - t) * c + t * t * b;
      }
    }
    return raw(x);
  };
}

// ---- 2D outlines (signed distance, negative inside) -----------------------------
/** Rounded polygon outline: pts [[u, v]...], corners rounded by r. */
export function poly(pts, r = 0) {
  // Shrink by r (offset every edge inward), then grow back: rounds convex corners.
  let area = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; }
  const P = area > 0 ? pts : [...pts].reverse(), n = P.length, Q = [];
  for (let i = 0; i < n; i++) {
    const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n];
    const e0 = unit([b[0] - a[0], b[1] - a[1], 0]), e1 = unit([c[0] - b[0], c[1] - b[1], 0]);
    const n0 = [-e0[1], e0[0]], n1 = [-e1[1], e1[0]], k = r / Math.max(0.2, 1 + n0[0] * n1[0] + n0[1] * n1[1]);
    Q.push([b[0] + (n0[0] + n1[0]) * k, b[1] + (n0[1] + n1[1]) * k]);
  }
  return (u, v) => {
    let d = Infinity, inside = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const a = Q[j], b = Q[i], ex = b[0] - a[0], ey = b[1] - a[1], wx = u - a[0], wy = v - a[1];
      const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey || 1));
      d = Math.min(d, Math.hypot(wx - ex * t, wy - ey * t));
      if ((a[1] > v) !== (b[1] > v) && u < ((b[0] - a[0]) * (v - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return (inside ? -d : d) - r;
  };
}
export const circle = (cu, cv, r) => (u, v) => Math.hypot(u - cu, v - cv) - r;
export const either = (...f) => (u, v) => Math.min(...f.map((g) => g(u, v)));
export const both = (...f) => (u, v) => Math.max(...f.map((g) => g(u, v)));
export const outside = (f) => (u, v) => -f(u, v);

/** One triangle; the winding follows the normals. */
export function tri(part, P, N, cls, color) {
  const f = cross(sub(P[1], P[0]), sub(P[2], P[0]));
  if (Math.hypot(f[0], f[1], f[2]) < 2e-7) return;
  const s = N[0].map((v, k) => v + N[1][k] + N[2][k]);
  for (const j of dot(f, s) < 0 ? [0, 2, 1] : [0, 1, 2]) {
    part.position.push(P[j][0], P[j][1], P[j][2]); part.normal.push(N[j][0], N[j][1], N[j][2]);
    part.color.push(color[0], color[1], color[2]); part.cls.push(cls);
  }
}

const rmax = (a, b, r) => Math.min(Math.max(a, b), -r) + Math.hypot(Math.max(a + r, 0), Math.max(b + r, 0));

/**
 * S: { top(x, z), side(x, y), nose(y, z), tail(y, z), sill(x),
 *      r: { top, nose, tail, sill } edge rounds (numbers, or functions of the
 *      point for top), R skeleton depth,
 *      xs: stations, rows: [fn(x) -> y] between sill and top, ks: 0..1 across,
 *      fan: steps per round }
 */
export function makeShell(S) {
  const R = S.R || 0.12, fan = S.fan || 4;
  const rt = typeof S.r.top === 'function' ? S.r.top : () => S.r.top;
  const slope = (x) => { const e = 0.01, d = (S.top(x + e, 0) - S.top(x - e, 0)) / (2 * e); return 1 / Math.sqrt(1 + d * d); };
  const F = (p) => {
    const z = Math.abs(p[2]);
    let f = rmax((p[1] - S.top(p[0], z)) * slope(p[0]), z - S.side(p[0], p[1]), rt(p));
    f = rmax(f, p[0] - S.nose(p[1], z), S.r.nose);
    f = rmax(f, S.tail(p[1], z) - p[0], S.r.tail);
    return rmax(f, S.sill(p[0]) - p[1], S.r.sill);
  };
  const normal = (p) => {
    const e = 5e-4, g = [0, 1, 2].map((k) => { const a = [...p], b = [...p]; a[k] += e; b[k] -= e; return F(a) - F(b); });
    return unit(g);
  };
  const cast = (o, d) => {
    let b = 0, a;
    const at = (t) => [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
    if (F(o) >= 0) return o; // the skeleton pokes out (thin spot): stay put
    do { a = b; b += 0.03; } while (b < 1.2 && F(at(b)) < 0);
    for (let i = 0; i < 26; i++) { const m = (a + b) / 2; if (F(at(m)) < 0) a = m; else b = m; }
    return at(b);
  };
  const { xs, rows, ks } = S, X0 = xs[0], X1 = xs[xs.length - 1], nx = xs.length - 1, nj = rows.length - 1, nk = ks.length - 1;
  // Skeleton point at station i, row j, share k across (all may be fractional).
  const lerpAt = (arr, t) => { const i = Math.min(arr.length - 2, Math.floor(t)), f = t - i; return f === 0 ? arr[i] : mix(arr[i], arr[i + 1], f); };
  const rowAt = (j, x) => { const i = Math.min(nj - 1, Math.floor(j)), f = j - i; return f === 0 ? rows[i](x) : mix(rows[i](x), rows[i + 1](x), f); };
  const EB = S.endBlend || 0.5;
  const skel = (i, j, k) => {
    const X = lerpAt(xs, i), y0 = rowAt(j, X), z0 = Math.max(0.02, S.side(X, y0) - R) * k;
    const f = clamp((X - (X1 - EB)) / EB), b = clamp((X0 + EB - X) / EB);
    const x = X + f * f * (S.nose(y0, z0) - R - X1) + b * b * (S.tail(y0, z0) + R - X0);
    return [x, y0, Math.max(0.02, S.side(X, y0) - R) * k];
  };
  const c90 = (t) => [Math.cos((t * Math.PI) / 2), Math.sin((t * Math.PI) / 2)];
  const range = (n) => Array.from({ length: n + 1 }, (_, i) => i);
  const fr = range(fan).map((i) => i / fan), half = fr.slice(0, Math.ceil(fan / 2) + 1);
  const patches = [
    { face: 'side', a: range(nx), b: range(nj), at: (a, b) => [skel(a, b, 1), [0, 0, 1]] },
    { face: 'top', a: range(nx), b: range(nk), at: (a, b) => [skel(a, nj, lerpAt(ks, b)), [0, 1, 0]] },
    { face: 'edge', a: range(nx), b: fr, at: (a, b) => { const [c, s] = c90(b); return [skel(a, nj, 1), [0, s, c]]; } },
    { face: 'sill', a: range(nx), b: half, at: (a, b) => { const [c, s] = c90(b); return [skel(a, 0, 1), [0, -s, c]]; } },
  ];
  for (const [end, i, sx] of [['nose', nx, 1], ['tail', 0, -1]]) patches.push(
    { face: end, a: range(nk), b: range(nj), at: (a, b) => [skel(i, b, lerpAt(ks, a)), [sx, 0, 0]] },
    { face: end + 'corner', a: range(nj), b: fr, at: (a, b) => { const [c, s] = c90(b); return [skel(i, a, 1), [sx * s, 0, c]]; } },
    { face: end + 'top', a: range(nk), b: fr, at: (a, b) => { const [c, s] = c90(b); return [skel(i, nj, lerpAt(ks, a)), [sx * s, c, 0]]; } },
    { face: end + 'top', a: fr, b: fr, at: (a, b) => { const [c, s] = c90(a), [ct, st] = c90(b); return [skel(i, nj, 1), [sx * st, s * ct, c * ct]]; } },
    { face: end + 'sill', a: range(nk), b: half, at: (a, b) => { const [c, s] = c90(b); return [skel(i, 0, lerpAt(ks, a)), [sx * c, -s, 0]]; } },
    { face: end + 'sill', a: fr, b: half, at: (a, b) => { const [c, s] = c90(a), [cb, sb] = c90(b); return [skel(i, 0, 1), [sx * s * cb, -sb, c * cb]]; } },
  );
  return { S, F, normal, cast, patches };
}

/**
 * Mesh a shell into `parts` with cut panels.
 * cuts, in order; the first cut that claims a piece decides it:
 *   { on: 'side' | ['nose', 'nosecorner'] | undefined (everywhere),
 *     f(p): signed distance, negative inside (p = [x, y, z], z >= 0),
 *     gap: width of a dark groove inside the outline (then the rest goes on
 *          to later cuts), depth, mat, wall }
 *   mat: { part, cls, color } or null (a hole); depth in meters below the skin
 *   (negative: raised); wall: material of the rim; a hole's rim runs wallDepth
 *   deep, along `straight` (a direction) or against the skin.
 *   from: the depth the rim starts at, when the panel round it is raised;
 *   fine: how often the cells along this outline are quartered (small features).
 * base: the material of what is left. mirror: also emit the -z half.
 */
export function emitShell(shell, parts, cuts, base, opt = {}) {
  const { normal, cast, patches } = shell;
  const inset = opt.inset || 0, flip = !!opt.flip, sides = opt.sides || [1, -1];
  const out = (mat, P, N) => {
    if (!mat) return;
    for (const s of sides) {
      const Q = P.map((p) => [p[0], p[1], p[2] * s]), M = N.map((n) => (flip ? [-n[0], -n[1], -n[2] * s] : [n[0], n[1], n[2] * s]));
      if (Q.length > 4) { // round the middle, so points along a straight edge stay corners
        const c = [0, 1, 2].map((k) => Q.reduce((q, v) => q + v[k], 0) / Q.length), n = [0, 1, 2].map((k) => M.reduce((q, v) => q + v[k], 0) / Q.length);
        for (let i = 0; i < Q.length; i++) { const j = (i + 1) % Q.length; tri(parts[mat.part || 'body'], [c, Q[i], Q[j]], [n, M[i], M[j]], mat.cls, mat.color); }
        continue;
      }
      for (let i = 1; i + 1 < Q.length; i++) tri(parts[mat.part || 'body'], [Q[0], Q[i], Q[i + 1]], [M[0], M[i], M[i + 1]], mat.cls, mat.color);
    }
  };
  const jobs = [];
  for (const patch of patches) {
    if (opt.skip && opt.skip.includes(patch.face)) continue;
    const list = cuts.filter((c) => !c.on || (Array.isArray(c.on) ? c.on.includes(patch.face) : c.on === patch.face));
    const maxFine = Math.max(0, ...list.map((c) => c.fine || 0));
    const memo = new Map();
    const V = (a, b) => {
      const key = Math.round(a * 1e6) + ':' + Math.round(b * 1e6);
      let v = memo.get(key);
      if (!v) { const [o, d] = patch.at(a, b), p = cast(o, d); v = { a, b, p, n: normal(p), key }; memo.set(key, v); }
      return v;
    };
    // Cells crossed by a small feature's outline (cut.fine levels) are quartered first.
    const leaves = [];
    const cell = (a0, a1, b0, b1, level) => {
      const A = V(a0, b0), B = V(a1, b0), C = V(a1, b1), D = V(a0, b1);
      if (level < maxFine) {
        const am = (a0 + a1) / 2, bm = (b0 + b1) / 2, m = V(am, bm).p;
        const rad = Math.max(...[A, B, C, D].map((v) => Math.hypot(...sub(v.p, m))));
        if (rad > 0.008 && list.some((c) => (c.fine || 0) > level && Math.abs(c.f(m)) < rad * 1.1)) {
          for (const [p, q] of [[a0, am], [am, a1]]) for (const [g, h] of [[b0, bm], [bm, b1]]) cell(p, q, g, h, level + 1);
          return;
        }
      }
      if (Math.hypot(...cross(sub(C.p, A.p), sub(D.p, B.p))) < 1e-6) return;
      leaves.push([a0, a1, b0, b1]);
    };
    for (let i = 0; i < patch.a.length - 1; i++) for (let j = 0; j < patch.b.length - 1; j++) cell(patch.a[i], patch.a[i + 1], patch.b[j], patch.b[j + 1], 0);
    jobs.push({ list, V, leaves });
  }
  // Where a quartered cell meets a whole one (also across patches), the extra
  // points on the shared edge move onto its straight line and the whole cell
  // takes them as corners too: no pinholes.
  const spot = (p) => Math.round(p[0] * 5e3) + ':' + Math.round(p[1] * 5e3) + ':' + Math.round(p[2] * 5e3);
  const used = new Map();
  for (const { V, leaves } of jobs) for (const [a0, a1, b0, b1] of leaves) for (const v of [V(a0, b0), V(a1, b0), V(a1, b1), V(a0, b1)]) {
    const k = spot(v.p);
    if (!used.has(k)) used.set(k, new Set());
    used.get(k).add(v);
  }
  const snap = (V, a0, b0, a1, b1, A, B, NA, NB, depth) => {
    if (depth > 3) return;
    const am = (a0 + a1) / 2, bm = (b0 + b1) / 2, m = V(am, bm), hit = used.get(spot(m.p0 || m.p));
    if (!hit) return;
    const p = [0, 1, 2].map((k) => (A[k] + B[k]) / 2), n = [0, 1, 2].map((k) => (NA[k] + NB[k]) / 2);
    for (const v of new Set([...hit, m])) { v.p0 = v.p0 || v.p; v.p = p; v.n = n; }
    snap(V, a0, b0, am, bm, A, p, NA, n, depth + 1); snap(V, am, bm, a1, b1, p, B, n, NB, depth + 1);
  };
  for (const { V, leaves } of jobs) for (const [a0, a1, b0, b1] of leaves) {
    for (const [p, q, r, t] of [[a0, b0, a1, b0], [a1, b0, a1, b1], [a0, b1, a1, b1], [a0, b0, a0, b1]]) snap(V, p, q, r, t, V(p, q).p, V(r, t).p, V(p, q).n, V(r, t).n, 0);
  }
  for (const { list, V, leaves } of jobs) {
    // Split a polygon by f: [inside, outside]; new edge vertices are tagged with the cut id.
    const split = (pg, f, id) => {
      const s = pg.map((v) => { const x = f(v.v.p); return Math.abs(x) < 4e-4 ? 0 : x; });
      // An outline that runs along a grid line still has a rim there.
      const rim = () => pg.map((v, i) => (s[i] === 0 ? { v: v.v, on: [...v.on, id] } : v));
      if (s.every((x) => x >= 0)) return [null, rim()];
      if (s.every((x) => x <= 0)) return [rim(), null];
      const I = [], O = [];
      for (let i = 0; i < pg.length; i++) {
        const u = pg[i], w = pg[(i + 1) % pg.length], su = s[i], sw = s[(i + 1) % pg.length];
        const tag = su === 0 ? { v: u.v, on: [...u.on, id] } : u;
        if (su <= 0) I.push(tag);
        if (su >= 0) O.push(tag);
        if (su * sw < 0) {
          // Same crossing from both cells that share the edge: always walk it the same way.
          const fwd = u.v.key < w.v.key, A = fwd ? u.v : w.v, B = fwd ? w.v : u.v, sA = fwd ? su : sw;
          let lo = 0, hi = 1, m = V(A.a, A.b), t;
          for (let k = 0; k < 9; k++) { t = (lo + hi) / 2; m = V(mix(A.a, B.a, t), mix(A.b, B.b, t)); const x = f(m.p); if (Math.abs(x) < 3e-4) break; if (x * sA > 0) lo = t; else hi = t; }
          const c = { v: m, on: [...u.on.filter((o) => w.on.includes(o)), id] };
          I.push(c); O.push(c);
        }
      }
      return [I.length > 2 ? I : null, O.length > 2 ? O : null];
    };
    const move = (v, d) => (d + inset ? [v.p[0] - v.n[0] * (d + inset), v.p[1] - v.n[1] * (d + inset), v.p[2] - v.n[2] * (d + inset)] : v.p);
    const put = (pg, mat, depth, id, wall, wallDepth, from = 0, straight = null) => {
      if (mat) out(mat, pg.map((v) => move(v.v, depth)), pg.map((v) => v.v.n));
      if (!wall) return;
      const to = mat ? depth : wallDepth;
      if (Math.abs(to - from) < 1e-5) return;
      const c = [0, 1, 2].map((k) => pg.reduce((q, v) => q + v.v.p[k], 0) / pg.length);
      for (let i = 0; i < pg.length; i++) {
        const u = pg[i], w = pg[(i + 1) % pg.length];
        if (!u.on.includes(id) || !w.on.includes(id)) continue;
        const e = sub(w.v.p, u.v.p);
        if (Math.hypot(...e) < 1e-4) continue;
        let q = unit(cross(e, u.v.n));
        if ((dot(q, sub(c, u.v.p)) < 0) === (to > from ? to > 0 : from > 0)) q = [-q[0], -q[1], -q[2]];
        const deep = (v) => (straight ? [v.p[0] + straight[0] * to, v.p[1] + straight[1] * to, v.p[2] + straight[2] * to] : move(v, to));
        const W = [move(u.v, from), move(w.v, from), deep(w.v), deep(u.v)];
        out(wall, W, [q, q, q, q]);
      }
    };
    for (const [a0, a1, b0, b1] of leaves) {
      const A = V(a0, b0), B = V(a1, b0), C = V(a1, b1), D = V(a0, b1);
      const ring = [];
      const walk = (p, q, r, t, depth) => {
        const m = depth < 4 ? V((p + r) / 2, (q + t) / 2) : null;
        if (!m || !used.has(spot(m.p0 || m.p))) return;
        walk(p, q, (p + r) / 2, (q + t) / 2, depth + 1); ring.push(m); walk((p + r) / 2, (q + t) / 2, r, t, depth + 1);
      };
      for (const [v, p, q, r, t] of [[A, a0, b0, a1, b0], [B, a1, b0, a1, b1], [C, a1, b1, a0, b1], [D, a0, b1, a0, b0]]) { ring.push(v); walk(p, q, r, t, 0); }
      let left = [ring.map((v) => ({ v, on: [] }))];
      list.forEach((cut, id) => {
        const next = [];
        for (const pg of left) {
          const [I, O] = split(pg, cut.f, id);
          if (O) next.push(O);
          if (!I) continue;
          if (cut.gap) {
            const gid = 'g' + id, [ring, core] = split(I, (p) => -(cut.f(p) + cut.gap), gid);
            if (ring) { put(ring, cut.mat, cut.depth || 0, id, cut.wall, 0); put(ring, null, 0, gid, cut.wall, cut.depth || 0); }
            if (core) next.push(core);
          } else put(I, cut.mat, cut.depth || 0, id, cut.wall, cut.wallDepth || 0, cut.from || 0, cut.straight);
        }
        left = next;
      });
      for (const pg of left) put(pg, base, 0);
    }
  }
}
