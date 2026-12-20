// Craft Lab V6 kit (pure JS, deterministic, no three.js): surfaces with
// controlled creases for boats, aircraft and bikes, in the spirit of the V6
// car engine (scripts/vehicle-lab-v6/body.mjs). Why: the V5 craft generator
// (scripts/craft-lab/craft.py) lofts one rounded section and smooths every
// normal, so hulls read as soap bars and bikes as stacked blobs. Here a
// shape is built from named lines (keel, chine, strake, sheer, gunwale ...),
// each a function of x, and every band between two lines is its own
// surface: the band edges are creases, the band interiors are smooth.
//
// Frame: x forward, y up, z right (starboard), metres. Output: parts body,
// glass, lamps of plain triangle arrays {position, normal, color, cls}, the
// input of scripts/pack-model.mjs. Material classes: src/render/vehiclemats.js CLS.

export const CLS = { PAINT: 0, LIVERY: 1, TRIM: 2, CHROME: 3, GLASS: 4, RUBBER: 5, ALLOY: 6, PLATE: 7, GLOW: 8 };
export const mat = (cls, rgb) => [cls, rgb];
export const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0]; };
export const V = { sub, add, mul, cross, dot, norm };

export function newModel() {
  const part = () => ({ position: [], normal: [], color: [], cls: [] });
  return { body: part(), glass: part(), lamps: part() };
}

function vert(part, p, n, m) {
  part.position.push(p[0], p[1], p[2]);
  part.normal.push(n[0], n[1], n[2]);
  part.color.push(m[1][0], m[1][1], m[1][2]);
  part.cls.push(m[0]);
}
// One triangle; the winding follows the given normals (outward).
export function tri(part, a, b, c, na, nb, nc, m) {
  const f = cross(sub(b, a), sub(c, a));
  const s = add(add(na, nb), nc);
  if (dot(f, s) >= 0) { vert(part, a, na, m); vert(part, b, nb, m); vert(part, c, nc, m); }
  else { vert(part, a, na, m); vert(part, c, nc, m); vert(part, b, nb, m); }
}

/**
 * A grid surface: rows[i][j] points. Normals are smooth inside the grid
 * (central differences), so a crease is simply the edge between two grids.
 * out: direction hint for the outside: [x,y,z] vector, or a function
 * (point) -> outward vector. flatShade: one normal per quad.
 */
export function surface(part, rows, m, out, { flatShade = false, closedV = false } = {}) {
  const R = rows.length, C = rows[0].length;
  if (R < 2 || C < 2) return;
  const N = rows.map((row, i) => row.map((p, j) => {
    const pi = rows[Math.min(R - 1, i + 1)][j], mi = rows[Math.max(0, i - 1)][j];
    let pj, mj;
    if (closedV) { pj = row[(j + 1) % (C - 1)]; mj = row[(j - 1 + C - 1) % (C - 1)]; }
    else { pj = row[Math.min(C - 1, j + 1)]; mj = row[Math.max(0, j - 1)]; }
    let n = cross(sub(pi, mi), sub(pj, mj));
    // Degenerate (a row collapsed to a point): use the neighbouring row's direction.
    if (Math.hypot(...n) < 1e-10) n = cross(sub(rows[Math.min(R - 1, i + 1)][Math.min(C - 1, j + 1)], rows[Math.max(0, i - 1)][j]), sub(pj, mj));
    return norm(n);
  }));
  // Orientation from the hint, by majority.
  let s = 0;
  for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
    const o = typeof out === 'function' ? out(rows[i][j]) : out;
    s += dot(N[i][j], o);
  }
  const sg = s < 0 ? -1 : 1;
  for (let i = 0; i < R - 1; i++) for (let j = 0; j < C - 1; j++) {
    const a = rows[i][j], b = rows[i + 1][j], c = rows[i + 1][j + 1], d = rows[i][j + 1];
    let na = mul(N[i][j], sg), nb = mul(N[i + 1][j], sg), nc = mul(N[i + 1][j + 1], sg), nd = mul(N[i][j + 1], sg);
    if (flatShade) {
      let f = norm(cross(sub(c, a), sub(d, b)));
      if (dot(f, add(na, nc)) < 0) f = mul(f, -1);
      na = nb = nc = nd = f;
    }
    const ab = Math.hypot(...sub(a, b)) < 1e-9, dc = Math.hypot(...sub(d, c)) < 1e-9;
    if (!ab) tri(part, a, b, c, na, nb, nc, m);
    if (!dc) tri(part, a, c, d, na, nc, nd, m);
  }
}

/** Both halves of a symmetric shape: fn(side) returns rows for side = +1 (starboard) or -1. */
export function mirrored(part, fn, m, out, opt) {
  for (const sd of [1, -1]) surface(part, fn(sd), m, typeof out === 'function' ? out : [out[0], out[1], out[2] * sd], opt);
}

/** A band between two lines, each (x) -> [y, z], sampled at xs, mirrored. */
export function band(part, xs, lineA, lineB, m, out, steps = 1, opt) {
  mirrored(part, (sd) => xs.map((x) => {
    const a = lineA(x), b = lineB(x), row = [];
    for (let k = 0; k <= steps; k++) { const t = k / steps; row.push([x, lerp(a[0], b[0], t), sd * lerp(a[1], b[1], t)]); }
    return row;
  }), m, out, opt);
}

// An orthonormal frame around a direction.
function frame(d) {
  const t = norm(d);
  const up = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm(cross(up, t)), v = cross(t, u);
  return [t, u, v];
}

/** A tube from a to b with a radius profile [[t, r], ...] (t 0..1), seg sides. ry/rz scale the section. */
export function lathe(part, a, b, prof, m, seg = 12, { sx = 1, sy = 1, caps = true, flatShade = false } = {}) {
  const d = sub(b, a), [, u, v] = frame(d);
  const pts = caps ? [[prof[0][0], 0], ...prof, [prof[prof.length - 1][0], 0]] : prof;
  const rows = pts.map(([t, r]) => {
    const c = add(a, mul(d, t)), row = [];
    for (let j = 0; j <= seg; j++) {
      const th = (j / seg) * Math.PI * 2;
      row.push(add(c, add(mul(u, Math.cos(th) * r * sx), mul(v, Math.sin(th) * r * sy))));
    }
    return row;
  });
  const axis = (p) => { const w = sub(p, a); const t = dot(w, d) / dot(d, d); return sub(p, add(a, mul(d, t))); };
  surface(part, rows, m, (p) => { const o = axis(p); return Math.hypot(...o) < 1e-9 ? norm(mul(d, dot(sub(p, a), d) > dot(d, d) / 2 ? 1 : -1)) : o; }, { closedV: true, flatShade });
}

/** A round bar along a polyline (handlebars, rails, frame tubes). */
export function pipe(part, path, r, m, seg = 8) {
  for (let i = 0; i < path.length - 1; i++) lathe(part, path[i], path[i + 1], [[0, r], [1, r]], m, seg, { caps: false });
  // Round joints at the bends only (ends are hidden in the parts they meet).
  for (let i = 1; i < path.length - 1; i++) blob(part, path[i], [r, r, r], m, Math.max(4, seg - 2), 2, 3);
}

/** A superellipsoid at c with radii r and squareness pw (2 round .. 6 boxy). */
export function blob(part, c, r, m, seg = 12, pw = 2, rings = 8, { ymin = -Infinity } = {}) {
  const e = 2 / pw, f = (w, p) => Math.sign(w) * Math.abs(w) ** p;
  const rows = [];
  for (let i = 0; i <= rings; i++) {
    const phi = -Math.PI / 2 + (i / rings) * Math.PI, row = [];
    for (let j = 0; j <= seg; j++) {
      const th = (j / seg) * Math.PI * 2;
      const y = Math.max(ymin, c[1] + r[1] * f(Math.sin(phi), e));
      row.push([c[0] + r[0] * f(Math.cos(phi), e) * f(Math.cos(th), e), y, c[2] + r[2] * f(Math.cos(phi), e) * f(Math.sin(th), e)]);
    }
    rows.push(row);
  }
  surface(part, rows, m, (p) => sub(p, c), { closedV: true });
}

/** A flat outline (points in a plane, convex or star-shaped from its centroid) extruded by thickness along normal n. */
export function slab(part, outline, n, th, m, { bevel = 0 } = {}) {
  const nn = norm(n), h = mul(nn, th / 2);
  const c = mul(outline.reduce((s, p) => add(s, p), [0, 0, 0]), 1 / outline.length);
  const top = outline.map((p) => add(p, h)), bot = outline.map((p) => sub(p, h));
  const inset = (p, k) => add(c, mul(sub(p, c), k));
  for (const [ring, sgn] of [[top, 1], [bot, -1]]) {
    const cc = add(c, mul(h, sgn)), nf = mul(nn, sgn);
    for (let i = 0; i < ring.length; i++) {
      const a = bevel ? inset(ring[i], 1 - bevel) : ring[i], b = bevel ? inset(ring[(i + 1) % ring.length], 1 - bevel) : ring[(i + 1) % ring.length];
      tri(part, cc, a, b, nf, nf, nf, m);
    }
  }
  const rows = [...outline, outline[0]].map((p) => [add(p, mul(h, -1)), add(p, h)]);
  surface(part, rows, m, (p) => sub(p, c), { flatShade: true });
}

/** A quad patch (four corners) offset slightly along n: lamps, decals, vents. */
export function quad(part, a, b, c, d, m, n) {
  const nn = norm(n);
  tri(part, a, b, c, nn, nn, nn, m);
  tri(part, a, c, d, nn, nn, nn, m);
}

export function triangles(model) {
  return Object.values(model).reduce((s, p) => s + p.cls.length / 3, 0);
}

/** Basic QA: finite numbers, unit normals, size, symmetry. */
export function qa(model) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let bad = 0, zsum = 0, n = 0;
  // The wheel part sits at the axle origin (one instance per wheel): not part of the shell box.
  for (const [name, p] of Object.entries(model)) {
    if (name === 'wheel') continue;
    for (let i = 0; i < p.position.length; i += 3) {
      for (let k = 0; k < 3; k++) { const v = p.position[i + k]; if (!Number.isFinite(v)) bad++; lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }
      if (Math.abs(Math.hypot(p.normal[i], p.normal[i + 1], p.normal[i + 2]) - 1) > 0.02) bad++;
      zsum += p.position[i + 2]; n++;
    }
  }
  return { triangles: triangles(model), bad, size: hi.map((v, k) => +(v - lo[k]).toFixed(3)), lo, hi, zMean: +(zsum / Math.max(1, n)).toFixed(4) };
}

/**
 * A closed loft along x (tanks, seats, cowls, fuselages): sec(x) gives
 * { y, z, w, up, down, p } (centre, half width, height above and below the
 * centre, squareness). Ends close where w or the heights reach 0.
 */
export function loftX(part, xs, sec, m, seg = 16, opt = {}) {
  const f = (w, e) => Math.sign(w) * Math.abs(w) ** e;
  const rows = xs.map((x) => {
    const s = sec(x), e = 2 / (s.p || 2), row = [];
    for (let j = 0; j <= seg; j++) {
      const th = (j / seg) * Math.PI * 2, c = Math.cos(th), si = Math.sin(th);
      row.push([x, s.y + f(si, e) * (si >= 0 ? s.up : s.down), (s.z || 0) + f(c, e) * s.w]);
    }
    return row;
  });
  const centre = (p) => { const s = sec(p[0]); return [0, p[1] - s.y, p[2] - (s.z || 0)]; };
  surface(part, rows, m, (p) => { const o = centre(p); return Math.hypot(o[1], o[2]) < 1e-6 ? [p[0] > xs[(xs.length / 2) | 0] ? 1 : -1, 0, 0] : o; }, { closedV: true, ...opt });
}

/** Points along a quarter-ellipse end so a loft closes roundly: xs from x0 (open) to tip (closed). */
export const endStations = (x0, tip, n = 4) => Array.from({ length: n + 1 }, (_, i) => x0 + (tip - x0) * Math.sin((i / n) * Math.PI / 2));
/** Section scale for those stations: 1 at x0, 0 at tip (round end). */
export const endScale = (x, x0, tip) => Math.sqrt(Math.max(0, 1 - ((x - x0) / (tip - x0)) ** 2));

/** Part of a loftX surface between angles a0..a1 (radians, 0 = +z side, PI/2 = top), lifted by k: canopies, stripes, doors. */
export function loftPatch(part, xs, sec, a0, a1, m, seg = 10, k = 1.004, out = null) {
  const f = (w, e) => Math.sign(w) * Math.abs(w) ** e;
  const rows = xs.map((x) => {
    const s = sec(x), e = 2 / (s.p || 2), row = [];
    for (let j = 0; j <= seg; j++) {
      const th = lerp(a0, a1, j / seg), c = Math.cos(th), si = Math.sin(th);
      row.push([x, s.y + f(si, e) * (si >= 0 ? s.up : s.down) * k, (s.z || 0) + f(c, e) * s.w * k]);
    }
    return row;
  });
  surface(part, rows, m, out || ((p) => { const s = sec(p[0]); return [0, p[1] - s.y, p[2] - (s.z || 0)]; }));
}

/** A closed section [[r, z], ...] revolved about the z axis through c (wheels, tires, discs). */
export function revolve(part, c, section, m, seg = 24) {
  const ring = [...section, section[0]];
  const rows = [];
  for (let j = 0; j <= seg; j++) {
    const th = (j / seg) * Math.PI * 2, co = Math.cos(th), si = Math.sin(th);
    rows.push(ring.map(([r, z]) => [c[0] + r * co, c[1] + r * si, c[2] + z]));
  }
  const rc = section.reduce((a, p) => a + p[0], 0) / section.length, zc = section.reduce((a, p) => a + p[1], 0) / section.length;
  surface(part, rows, m, (p) => { const r = Math.hypot(p[0] - c[0], p[1] - c[1]) || 1; const k = (r - rc) / r; return [(p[0] - c[0]) * k, (p[1] - c[1]) * k, p[2] - c[2] - zc]; }, { closedV: true });
}
