// Panel kit: materials, cut builders and the loose parts (wheels, mirrors,
// seats, lamps) the category builders share. The body shapes are not shared.
import { rbox, revolve } from '../vehicle-lab-v6/commercial/kit.mjs';
import { tri, circle } from './solid.mjs';

export const CLS = { PAINT: 0, LIVERY: 1, TRIM: 2, CHROME: 3, GLASS: 4, RUBBER: 5, ALLOY: 6, PLATE: 7, GLOW: 8 };
const m = (cls, color, part = 'body') => ({ part, cls, color });
export const M = {
  paint: m(CLS.PAINT, [1, 1, 1]), groove: m(CLS.TRIM, [0.012, 0.012, 0.014]), black: m(CLS.TRIM, [0.016, 0.016, 0.018]),
  gloss: m(CLS.LIVERY, [0.008, 0.008, 0.01]), clad: m(CLS.TRIM, [0.032, 0.034, 0.038]), dark: m(CLS.TRIM, [0.02, 0.02, 0.022]),
  chrome: m(CLS.CHROME, [0.74, 0.75, 0.78]), satin: m(CLS.ALLOY, [0.42, 0.43, 0.45]), steel: m(CLS.TRIM, [0.16, 0.165, 0.17]),
  glass: m(CLS.GLASS, [0.04, 0.065, 0.08], 'glass'), lamp: m(CLS.GLOW, [1, 1, 1], 'lamps'), red: m(CLS.GLOW, [0.9, 0.05, 0.04], 'lamps'),
  amber: m(CLS.LIVERY, [0.9, 0.32, 0.02]), redtrim: m(CLS.LIVERY, [0.3, 0.012, 0.012]), seat: m(CLS.TRIM, [0.05, 0.047, 0.045]),
  plate: m(CLS.PLATE, [0.82, 0.82, 0.78]), rubber: m(CLS.RUBBER, [0.02, 0.02, 0.022]),
};

export function newParts() {
  const p = () => ({ position: [], normal: [], color: [], cls: [] });
  return { body: p(), glass: p(), lamps: p(), wheel: p() };
}

/** Rounded box in a material; pair: both sides of the car. */
export function box(parts, c, h, r, mat, seg = 2, xf = null) { rbox(parts[mat.part], c, h, r, mat.cls, mat.color, seg, xf); }
export function pair(fn) { fn(1); fn(-1); }

// ---- cuts -----------------------------------------------------------------------
const xy = (f) => (p) => f(p[0], p[1]);
const zy = (f) => (p) => f(p[2], p[1]);
const xz = (f) => (p) => f(p[0], p[2]);
export const planes = { xy, zy, xz };
/** Shut line round a panel: a dark line cut into the skin (flush: at 8 mm wide a depth would not show). */
export const seam = (on, f, gap = 0.008) => ({ on, f, gap, depth: 0, mat: M.groove });
/** A window: a black seal, then glass set in. */
export const pane = (on, f, seal = 0.018, mat = M.glass, fine = 1) => [
  { fine, on, f, gap: seal, depth: 0, mat: M.gloss },
  { on, f: (p) => f(p) + seal, depth: 0.007, mat, wall: M.gloss },
];
/** Panel in a material, set in or raised. */
export const inlay = (on, f, mat, depth = 0.006, wall = mat, fine = 0) => ({ on, f, mat, depth, wall, fine });
/** The same cut in a panel that is raised by h: its rim starts at the raised face. */
export const onRaised = (h, cut) => ({ ...cut, from: -h });
/** Wheel opening with a raised lip and a deep dark wheelhouse. */
export function arch(ax, ay, r, lip = null) {
  const on = ['side', 'sill'], cuts = [{ on, f: xy(circle(ax, ay, r)), mat: null, wall: M.dark, wallDepth: 0.36, from: lip ? -(lip.h || 0.012) : 0, straight: [0, 0, -1] }];
  if (lip) cuts.push({ on, f: xy(circle(ax, ay, r + lip.w)), mat: lip.mat || M.clad, depth: -(lip.h || 0.012), wall: lip.mat || M.clad });
  return cuts;
}

// ---- wheels ---------------------------------------------------------------------
/**
 * Tire with a rounded tread and sidewall, a rim lip and barrel, and solid
 * spokes with a flat face and chamfers. spokes: { n, split, w0, w1, dish }.
 */
export function wheel(part, { r, width, rim = 0.68, n = 5, split = 0, w0 = 0.06, w1 = 0.05, dish = 0.03, face = [0.5, 0.51, 0.53], pocket = [0.05, 0.05, 0.055], steel = false }) {
  const h = width / 2, rr = r * rim, seg = 36, sh = 0.03, R = CLS.RUBBER, A = CLS.ALLOY, rub = [0.018, 0.018, 0.02];
  // revolve() normals point left of the travel direction: run the profile from the back to the front.
  revolve(part, [0, 0, 0], 'z', [[rr, -h + 0.01], [r - sh, -h], [r - 0.008, -h + 0.012], [r, -h + sh]], R, rub, seg);
  revolve(part, [0, 0, 0], 'z', [[r, -h + sh], [r, h - sh]], R, rub, seg);
  revolve(part, [0, 0, 0], 'z', [[r, h - sh], [r - 0.008, h - 0.012], [r - sh, h], [rr + 0.018, h - 0.002]], R, [0.024, 0.024, 0.026], seg);
  revolve(part, [0, 0, 0], 'z', [[rr + 0.018, h - 0.002], [rr + 0.004, h - 0.002], [rr - 0.012, h - 0.012]], A, face, seg);
  revolve(part, [0, 0, 0], 'z', [[rr - 0.012, h - 0.012], [rr - 0.03, h - 0.1]], A, pocket, seg);
  revolve(part, [0, 0, 0], 'z', [[rr - 0.03, h - 0.1], [0, h - 0.1]], CLS.TRIM, [0.02, 0.02, 0.022], seg);
  revolve(part, [0, 0, 0], 'z', [[0, -h + 0.02], [rr, -h + 0.01]], CLS.TRIM, [0.02, 0.02, 0.022], seg);
  if (steel) return;
  // brake disc behind the spokes
  revolve(part, [0, 0, 0], 'z', [[rr * 0.74, h - 0.098], [rr * 0.3, h - 0.095]], A, [0.2, 0.2, 0.21], 24);
  const zf = (q) => h - 0.012 - dish * (1 - (q / (rr - 0.012)) ** 2) , hub = rr * 0.24;
  const spoke = (ang, wa, wb, off0 = 0, off1 = 0) => {
    const c = Math.cos(ang), s = Math.sin(ang), P = (q, t, z) => [q * c - t * s, q * s + t * c, z];
    const N = (a, z) => { const l = Math.hypot(a, z); return [(-a * s) / l, (a * c) / l, z / l]; };
    const st = [hub * 0.7, rr * 0.5, rr * 0.78, rr - 0.012];
    for (let i = 0; i < st.length - 1; i++) {
      const q0 = st[i], q1 = st[i + 1], k = (q) => (q - st[0]) / (st[3] - st[0]);
      const W = (q) => (wa + (wb - wa) * k(q)) / 2, O = (q) => off0 + (off1 - off0) * k(q), ch = 0.006;
      const a0 = O(q0), a1 = O(q1), b0 = W(q0), b1 = W(q1), z0 = zf(q0), z1 = zf(q1);
      const quad = (p, nn, col) => { tri(part, [p[0], p[1], p[2]], [nn, nn, nn], A, col); tri(part, [p[0], p[2], p[3]], [nn, nn, nn], A, col); };
      quad([P(q0, a0 - b0 + ch, z0), P(q1, a1 - b1 + ch, z1), P(q1, a1 + b1 - ch, z1), P(q0, a0 + b0 - ch, z0)], N(0, 1), face);
      for (const e of [1, -1]) {
        quad([P(q0, a0 + e * (b0 - ch), z0), P(q1, a1 + e * (b1 - ch), z1), P(q1, a1 + e * b1, z1 - ch), P(q0, a0 + e * b0, z0 - ch)], N(e, 1), face);
        quad([P(q0, a0 + e * b0, z0 - ch), P(q1, a1 + e * b1, z1 - ch), P(q1, a1 + e * b1, z1 - 0.045), P(q0, a0 + e * b0, z0 - 0.045)], N(e, 0), pocket);
      }
    }
  };
  for (let i = 0; i < n; i++) {
    const a = Math.PI / 2 + (i * 2 * Math.PI) / n;
    if (split) { spoke(a, w0, w1, 0.012, split); spoke(a, w0, w1, -0.012, -split); } else spoke(a, w0, w1);
  }
  const zh = zf(0);
  revolve(part, [0, 0, 0], 'z', [[hub, zh - 0.03], [hub, zh], [hub * 0.86, zh + 0.006]], A, face, 20);
  revolve(part, [0, 0, 0], 'z', [[hub * 0.86, zh + 0.006], [hub * 0.6, zh + 0.002], [0, zh + 0.004]], A, face, 20);
  for (let i = 0; i < 5; i++) { const a = (i * 2 * Math.PI) / 5; revolve(part, [Math.cos(a) * hub * 0.6, Math.sin(a) * hub * 0.6, 0], 'z', [[0.011, zh], [0.011, zh + 0.012], [0, zh + 0.012]], CLS.TRIM, [0.03, 0.03, 0.03], 6); }
}

// ---- loose parts ----------------------------------------------------------------
/** Door mirror: a folded stalk and a wedge housing with a glass and an indicator. */
export function mirror(parts, { x, y, z, w = 0.1, h = 0.075, d = 0.05, cap = M.paint }) {
  pair((s) => {
    const lean = (p) => [p[0] - Math.abs(p[2]) * 0.25 + z * 0.25, p[1], p[2]];
    box(parts, [x + 0.01, y - h * 0.75, s * (z - 0.02)], [0.035, 0.018, w * 0.7], 0.014, M.black, 2, lean);
    box(parts, [x, y, s * (z + w * 0.35)], [d, h, w * 0.65], 0.032, cap, 3, lean);
    box(parts, [x - d - 0.001, y, s * (z + w * 0.35)], [0.004, h * 0.84, w * 0.54], 0.003, M.chrome, 0, lean);
    box(parts, [x - d + 0.006, y, s * (z + w * 0.35)], [0.008, h * 0.95, w * 0.62], 0.007, M.black, 0, lean);
  });
}

/** Bucket seat (base, back, headrest) at x, seat height y. */
export function seat(parts, x, y, z, w = 0.24, lean = 0.2) {
  const tilt = (p) => [p[0] - (p[1] - y) * lean, p[1], p[2]];
  box(parts, [x + 0.2, y, z], [0.25, 0.07, w], 0.05, M.seat, 2);
  box(parts, [x, y + 0.32, z], [0.06, 0.3, w * 0.95], 0.05, M.seat, 2, tilt);
  box(parts, [x, y + 0.7, z], [0.045, 0.09, w * 0.5], 0.04, M.seat, 2, tilt);
}
export function steering(parts, x, y, z, r = 0.18) {
  const n = 20, B = parts.body, t = 0.016;
  const P = (a, b) => { const q = r + t * Math.cos(b), u = q * Math.cos(a), v = q * Math.sin(a), w = t * Math.sin(b); return [x + w * 0.9 - v * 0.35, y + v * 0.92 + w * 0.35, z + u]; };
  for (let i = 0; i < n; i++) for (let j = 0; j < 5; j++) {
    const a0 = (i / n) * 2 * Math.PI, a1 = ((i + 1) / n) * 2 * Math.PI, b0 = (j / 5) * 2 * Math.PI, b1 = ((j + 1) / 5) * 2 * Math.PI;
    const N = (a, b) => { const q = Math.cos(b), w = Math.sin(b); return [w * 0.9 - q * Math.sin(a) * 0.35, q * Math.sin(a) * 0.92 + w * 0.35, q * Math.cos(a)]; };
    tri(B, [P(a0, b0), P(a1, b0), P(a1, b1)], [N(a0, b0), N(a1, b0), N(a1, b1)], CLS.TRIM, M.black.color);
    tri(B, [P(a0, b0), P(a1, b1), P(a0, b1)], [N(a0, b0), N(a1, b1), N(a0, b1)], CLS.TRIM, M.black.color);
  }
  box(parts, [x, y, z], [0.02, 0.03, r * 0.95], 0.012, M.black, 1);
  box(parts, [x, y - r * 0.4, z], [0.02, r * 0.45, 0.025], 0.012, M.black, 1);
}

/** Evenly spaced numbers from a to b with steps of about d, plus extra stations. */
export function steps(a, b, d, extra = []) {
  const n = Math.max(1, Math.round((b - a) / d)), v = Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
  for (const e of extra) {
    if (e <= a + 1e-3 || e >= b - 1e-3) continue;
    let k = 1;
    for (let i = 1; i < v.length - 1; i++) if (Math.abs(v[i] - e) < Math.abs(v[k] - e)) k = i;
    if (Math.abs(v[k] - e) < d * 0.35 && k > 0 && k < v.length - 1 && !extra.includes(v[k])) v[k] = e; else v.push(e);
  }
  return [...new Set(v)].sort((p, q) => p - q);
}

/** A bar across a curved face: half width w at height y, following x = at(z). */
export function crossbar(parts, y, w, at, h, mat, d = 0.016, n = 8) {
  for (let i = 0; i < n; i++) {
    const z0 = -w + (2 * w * i) / n, z1 = -w + (2 * w * (i + 1)) / n, x0 = at(z0), x1 = at(z1), zm = (z0 + z1) / 2;
    box(parts, [0, y, zm], [d, h, (z1 - z0) / 2 + 0.001], 0.011, mat, 0, (p) => [p[0] + x0 + ((x1 - x0) * (p[2] - z0)) / (z1 - z0), p[1], p[2]]);
  }
}
