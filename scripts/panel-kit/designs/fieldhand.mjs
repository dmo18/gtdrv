// Fieldhand: a full-size American work pickup, built as one: a tall front
// clip with a level hood and an upright face, a cab standing on it, and a
// separate box with its own walls, floor, tubs and tailgate.
import { makeShell, emitShell, curve, polyline, poly, both, smooth, mix, clamp } from '../solid.mjs';
import { M, newParts, box, pair, planes, seam, pane, inlay, arch, wheel, mirror, seat, steering, steps } from '../common.mjs';

export const SPEC = 'pickup';
export const SIZE = { ax: 1.56, az: 0.87, wr: 0.42, tw: 0.28, length: 5.3, width: 2.0, height: 1.85 };
const { xy, zy, xz } = planes;
const AX = SIZE.ax, WR = SIZE.wr, AR = 0.51;

// Half width: a flat door skin, a hard shoulder at 1.03 m, a waist press below
// it, a sill tucked under, and squared fender boxes round both wheels.
const section = curve([[0.4, 0.915], [0.6, 0.95], [0.8, 0.962], [0.98, 0.968], [1.03, 0.97], [1.06, 0.955], [1.24, 0.925]]);
function side(x, y) {
  let w = section(y);
  for (const a of [AX, -AX]) {
    const u = Math.hypot(Math.max(Math.abs(x - a) - 0.55, 0), Math.max(y - 0.95, 0));
    w += 0.03 * (1 - smooth(0.0, 0.11, u)) * smooth(0.35, 0.6, y);
  }
  return w - 0.012 * (1 - smooth(0.012, 0.05, Math.abs(y - 0.83))) * smooth(-1.05, -0.8, x) * (1 - smooth(0.85, 1.05, x));
}
const sill = () => 0.47;

export function build() {
  const P = newParts();
  // ---- front clip and cab lower body ----
  const hood = polyline([[-0.7, 1.2], [1.0, 1.205], [1.25, 1.235], [2.4, 1.185]], 0.14);
  const bulge = (x, z) => 0.028 * (1 - smooth(0.42, 0.52, z)) * smooth(1.2, 1.5, x);
  const front = makeShell({
    top: (x, z) => hood(x) - 0.02 * (z / 0.95) ** 2 * smooth(0.9, 1.4, x) + bulge(x, z),
    side, sill,
    nose: (y, z) => 2.515 - 0.05 * (z / 0.95) ** 3 - 0.05 * clamp((y - 0.75) / 0.5) ** 2,
    tail: () => -0.6,
    r: { top: 0.05, nose: 0.055, tail: 0.012, sill: 0.03 }, R: 0.09, endBlend: 0.4, fan: 4,
    xs: steps(-0.51, 2.42, 0.085, [1.02, 1.05, AX - AR, AX + AR]), rows: [0.56, 0.64, 0.72, 0.8, 0.86, 0.93, 1.0, 1.04].map((y) => () => y).concat([(x) => Math.max(1.08, hood(x) - 0.09)]),
    ks: [0, 0.12, 0.24, 0.36, 0.46, 0.54, 0.64, 0.76, 0.88, 1],
  });
  const N = ['nose', 'nosecorner', 'nosetop', 'nosesill'];
  const door = poly([[-0.42, 0.52], [1.0, 0.52], [1.0, 1.4], [-0.42, 1.4]], 0.04);
  // One dark frame across the face: grille in the middle, lamps in its ends.
  const face = poly([[-1.2, 0.8], [1.2, 0.8], [1.2, 1.125], [-1.2, 1.125]], 0.0);
  const grille = poly([[-0.66, 0.815], [0.66, 0.815], [0.7, 1.105], [-0.7, 1.105]], 0.03);
  const lampBox = poly([[0.735, 0.86], [1.1, 0.86], [1.1, 1.105], [0.725, 1.105]], 0.02);
  const wrap = (p) => 2.3 - p[0];
  const on3 = (f) => (p) => Math.max(zy(f)(p), wrap(p));
  emitShell(front, P, [
    ...arch(AX, WR, AR, { w: 0.055, h: 0.014, mat: M.clad }),
    seam(['side', 'sill'], xy(door), 0.009),
    seam(['side', 'edge', 'sill'], (p) => Math.abs(p[0] - 1.03) - 0.004, 0.02),
    inlay(['side', 'sill'], (p) => p[1] - 0.545, M.clad, -0.006),
    seam(['top', 'nosetop'], (p) => both((x) => -x + 1.16, (_, z) => z - 0.8)(p[0], p[2])),
    inlay(['top'], xz(poly([[1.03, -1.2], [1.14, -1.2], [1.14, 1.2], [1.03, 1.2]])), M.black, 0.01),
    // lamps: upright pair of lit cells between two light blades
    inlay(N, on3(poly([[0.75, 1.075], [1.1, 1.075], [1.1, 1.095], [0.75, 1.095]], 0.004)), M.lamp, 0.004, M.gloss, 2),
    inlay(N, on3(poly([[0.75, 0.87], [0.772, 0.87], [0.772, 1.08], [0.75, 1.08]], 0.004)), M.lamp, 0.004, M.gloss, 2),
    inlay(N, zy(poly([[0.795, 0.98], [0.885, 0.98], [0.885, 1.055], [0.795, 1.055]], 0.01)), M.lamp, 0.02, M.gloss, 2),
    inlay(N, zy(poly([[0.795, 0.88], [0.885, 0.88], [0.885, 0.955], [0.795, 0.955]], 0.01)), M.lamp, 0.02, M.gloss, 2),
    inlay(N, on3(lampBox), M.gloss, 0.012, M.gloss, 1),
    inlay(N, zy(grille), M.black, 0.055, M.black, 1),
    inlay(N, on3(face), M.gloss, 0.004),
    inlay(N, (p) => p[1] - 0.77, M.black, 0.01),
  ], M.paint);
  // grille: three thick body-colour-free bars and a light strip
  for (const y of [0.875, 0.955, 1.035]) box(P, [2.485 - (y - 0.875) * 0.12, y, 0], [0.022, 0.022, 0.665], 0.012, M.satin, 2);
  for (let i = -6; i <= 6; i++) box(P, [2.462, 0.96, i * 0.1], [0.012, 0.135, 0.006], 0.003, M.clad, 0);
  // ---- bumper ----
  const bumper = makeShell({
    top: () => 0.785, side: () => 0.985, sill: () => 0.5,
    nose: (y, z) => 2.62 - 0.05 * (z / 0.985) ** 4 - 0.35 * smooth(0.75, 1.05, z) * 0.25 - 0.03 * (1 - smooth(0.5, 0.6, y)),
    tail: () => 2.2, r: { top: 0.03, nose: 0.045, tail: 0.02, sill: 0.03 }, R: 0.07, endBlend: 0.3, fan: 3,
    xs: steps(2.27, 2.55, 0.09), rows: [0.57, 0.61, 0.65, 0.69, 0.715].map((y) => () => y), ks: steps(0, 1, 0.1),
  });
  emitShell(bumper, P, [
    inlay(N, zy(poly([[-0.55, 0.545], [0.55, 0.545], [0.6, 0.66], [-0.6, 0.66]], 0.025)), M.black, 0.03, M.black, 1),
    inlay(N, zy(poly([[0.7, 0.575], [0.84, 0.575], [0.84, 0.645], [0.7, 0.645]], 0.02)), M.black, 0.02, M.black, 1),
  ], M.satin, { skip: ['tail', 'tailtop', 'tailsill', 'tailcorner'] });
  pair((s) => {
    box(P, [2.575, 0.61, s * 0.77], [0.008, 0.018, 0.05], 0.007, M.lamp, 1);
    box(P, [2.56, 0.5, s * 0.42], [0.05, 0.025, 0.022], 0.012, M.redtrim, 1);
  });
  box(P, [2.45, 0.46, 0], [0.12, 0.05, 0.78], 0.03, M.clad, 2);
  // ---- cab ----
  const roof = polyline([[-0.66, 1.815], [-0.2, 1.85], [0.18, 1.838], [0.42, 1.79], [1.2, 1.2], [1.3, 1.14]], 0.12);
  const cabSide = (x, y) => mix(0.93, 0.775, clamp((y - 1.17) / 0.68)) - 0.02 * clamp((x - 0.3) / 0.9) ** 2 - 0.012 * clamp((-x - 0.2) / 0.5) ** 2;
  const cab = {
    top: (x, z) => roof(x) - 0.03 * (z / 0.8) ** 2 - 0.05 * (z / 0.9) ** 4 * smooth(0.3, 0.9, x),
    side: cabSide, sill: () => 1.1, nose: () => 1.3, tail: (y) => -0.655 + 0.075 * clamp((y - 1.2) / 0.6),
    r: { top: 0.055, nose: 0.01, tail: 0.05, sill: 0.01 }, R: 0.1, endBlend: 0.3, fan: 4,
    xs: steps(-0.52, 1.2, 0.09), rows: [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => (x) => mix(1.15, Math.max(1.16, roof(x) - 0.1), t)), ks: steps(0, 1, 0.14),
  };
  // side glass: one window with a kick-up at the back, a small quarter light
  const glass1 = poly([[-0.1, 1.235], [0.98, 1.235], [0.44, 1.735], [-0.1, 1.765]], 0.03);
  const glass2 = poly([[-0.48, 1.3], [-0.165, 1.235], [-0.165, 1.765], [-0.44, 1.745]], 0.03);
  const shield = poly([[0.47, -0.665], [1.16, -0.775], [1.16, 0.775], [0.47, 0.665]], 0.04);
  const back = poly([[-0.66, 1.3], [0.66, 1.3], [0.6, 1.735], [-0.6, 1.735]], 0.04);
  const cuts = [
    ...pane(['side'], xy(glass1)), ...pane(['side'], xy(glass2)),
    ...pane(['top'], xz(shield), 0.025), ...pane(['tail'], zy(back), 0.022),
  ];
  const doorTop = poly([[-0.135, 1.0], [1.09, 1.0], [1.09, 1.215], [0.45, 1.79], [-0.135, 1.8]], 0.05);
  emitShell(makeShell(cab), P, [
    ...cuts, seam(['side'], xy(doorTop), 0.007),
  ], M.paint, { skip: ['sill', 'nose', 'nosesill', 'nosetop', 'nosecorner', 'tailsill'] });
  const lining = { ...cab, xs: steps(-0.52, 1.2, 0.22), rows: [cab.rows[0], cab.rows[2], cab.rows[5]], ks: steps(0, 1, 0.34), fan: 2 };
  emitShell(makeShell(lining), P, cuts.filter((c) => !c.gap).map((c) => ({ ...c, mat: null, wall: null })), M.dark, { inset: 0.03, flip: true, skip: ['sill', 'nose', 'nosesill', 'nosetop', 'nosecorner', 'tailsill'] });
  // clearance lamps, antenna fin, high brake lamp
  for (const z of [-0.45, -0.15, 0.15, 0.45]) box(P, [0.3, 1.842 - z * z * 0.05, z], [0.03, 0.012, 0.028], 0.01, M.amber, 1);
  box(P, [-0.61, 1.785, 0], [0.012, 0.012, 0.14], 0.006, M.redtrim, 1);
  // ---- box ----
  const rail = 1.2, xb = -2.575;
  const bed = makeShell({
    top: () => rail, side, sill: () => 0.52, nose: () => -0.625,
    tail: (y, z) => xb + 0.02 * (z / 0.95) ** 4 + 0.02 * smooth(1.0, 1.2, y),
    r: { top: 0.03, nose: 0.012, tail: 0.04, sill: 0.03 }, R: 0.07, endBlend: 0.3, fan: 3,
    xs: steps(-2.5, -0.7, 0.085, [-AX - AR, -AX + AR]), rows: [0.6, 0.66, 0.72, 0.8, 0.86, 0.93, 1.0, 1.04, 1.08, 1.13].map((y) => () => y), ks: steps(0, 1, 0.1, [0.94]),
  });
  const T = ['tail', 'tailcorner', 'tailtop'];
  const tl = poly([[0.8, 0.8], [1.2, 0.8], [1.2, 1.155], [0.8, 1.155]], 0.02);
  const nearTail = (f) => (p) => Math.max(zy(f)(p), p[0] + 2.44);
  const well = poly([[-2.47, -0.85], [-0.73, -0.85], [-0.73, 0.85], [-2.47, 0.85]], 0.03);
  emitShell(bed, P, [
    ...arch(-AX, WR, AR, { w: 0.055, h: 0.014, mat: M.clad }),
    { on: ['top'], f: xz(well), mat: null, wall: M.clad, wallDepth: 0.5, straight: [0, -1, 0] },
    inlay(['top', 'edge'], (p) => p[1] * -1 + rail - 0.012, M.clad, -0.006),
    inlay(['side', 'sill'], (p) => p[1] - 0.575, M.clad, -0.006),
    // tail lamps: tall, with a dark insert for the reverse lamp
    inlay(T, nearTail(poly([[0.835, 0.92], [0.905, 0.92], [0.905, 1.03], [0.835, 1.03]], 0.012)), M.gloss, 0.012, M.gloss, 1),
    inlay(T, nearTail(tl), M.red, 0.002, M.gloss, 1),
    seam(['tail', 'tailtop'], zy(poly([[-0.775, 0.68], [0.775, 0.68], [0.775, 1.4], [-0.775, 1.4]], 0.02)), 0.01),
    inlay(['tail'], zy(poly([[-0.62, 0.84], [0.62, 0.84], [0.62, 0.99], [-0.62, 0.99]], 0.03)), M.paint, 0.012, M.paint, 1),
    inlay(['tail'], zy(poly([[-0.12, 1.05], [0.12, 1.05], [0.12, 1.12], [-0.12, 1.12]], 0.02)), M.black, 0.015, M.black, 2),
  ], M.paint);
  const fy = 0.72;
  box(P, [-1.6, fy - 0.02, 0], [0.95, 0.02, 0.88], 0.005, M.clad, 0);
  for (let z = -0.78; z < 0.8; z += 0.13) box(P, [-1.6, fy + 0.004, z], [0.86, 0.008, 0.03], 0.006, M.steel, 0);
  pair((s) => box(P, [-AX, 0.86, s * 0.74], [0.5, 0.15, 0.15], 0.06, M.clad, 2));
  // rear step bumper, plate, hitch
  box(P, [-2.6, 0.56, 0], [0.075, 0.085, 0.95], 0.035, M.satin, 3);
  box(P, [-2.6, 0.644, 0], [0.06, 0.006, 0.4], 0.004, M.black, 0);
  box(P, [-2.677, 0.565, 0], [0.004, 0.055, 0.16], 0.003, M.plate, 0);
  box(P, [-2.58, 0.43, 0], [0.09, 0.04, 0.04], 0.01, M.black, 1);
  // ---- underbody ----
  box(P, [AX, 0.8, 0], [0.5, 0.18, 0.6], 0.02, M.dark, 0); // engine bay: no daylight through the front arches
  box(P, [0, 0.6, 0], [2.3, 0.12, 0.56], 0.02, M.dark, 0);
  box(P, [-0.612, 0.86, 0], [0.03, 0.3, 0.87], 0.01, M.dark, 0); // no daylight between cab and box
  box(P, [-1.55, 0.42, 0], [0.12, 0.12, 0.13], 0.08, M.steel, 2);
  for (const x of [AX, -AX]) box(P, [x, 0.42, 0], [0.05, 0.05, 0.76], 0.03, M.steel, 1);
  box(P, [0.25, 0.55, 0], [0.72, 0.06, 0.88], 0.02, M.dark, 0);
  // running boards
  pair((s) => {
    box(P, [0.28, 0.4, s * 0.9], [0.68, 0.022, 0.075], 0.018, M.clad, 2);
    for (const x of [-0.2, 0.75]) box(P, [x, 0.46, s * 0.84], [0.03, 0.06, 0.03], 0.01, M.dark, 0);
    // handles
    box(P, [-0.22, 1.095, s * 0.962], [0.085, 0.018, 0.014], 0.012, M.black, 2);
  });
  mirror(P, { x: 0.86, y: 1.35, z: 0.93, w: 0.12, h: 0.1, d: 0.055, cap: M.black });
  // ---- interior ----
  box(P, [0.98, 1.17, 0], [0.24, 0.07, 0.82], 0.05, M.dark, 2);
  box(P, [0.2, 0.8, 0], [0.8, 0.02, 0.86], 0.01, M.dark, 0);
  box(P, [-0.45, 1.05, 0], [0.12, 0.2, 0.8], 0.06, M.seat, 2);
  pair((s) => seat(P, -0.2, 0.98, s * 0.4, 0.25));
  box(P, [0.15, 1.0, 0], [0.3, 0.1, 0.11], 0.04, M.dark, 1);
  steering(P, 0.62, 1.24, -0.4);
  wheel(P.wheel, { r: WR, width: SIZE.tw, rim: 0.62, n: 6, w0: 0.085, w1: 0.075, dish: 0.03 });
  return P;
}
