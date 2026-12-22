// Homestead: a contemporary American family minivan. A long cabin on a low
// sill, a short sloping hood that runs straight into the windshield, sliding
// doors with their track under the glass, a dark window band to the tail and a
// roof that floats over it.
import { makeShell, emitShell, curve, polyline, poly, smooth, mix, clamp } from '../solid.mjs';
import { M, newParts, box, pair, planes, seam, pane, inlay, arch, wheel, mirror, seat, steering, steps, crossbar } from '../common.mjs';

export const SPEC = 'minivan';
export const SIZE = { ax: 1.515, az: 0.875, wr: 0.36, tw: 0.26, length: 5.18, width: 1.99, height: 1.78 };
const { xy, zy, xz } = planes;
const AX = SIZE.ax, WR = SIZE.wr, AR = 0.425;
const FRONT = 2.58, BACK = -2.585;

const section = curve([[0.22, 0.93], [0.36, 0.965], [0.56, 0.972], [0.8, 0.975], [0.88, 0.978], [0.95, 0.965], [1.06, 0.95], [1.3, 0.89], [1.55, 0.82], [1.78, 0.75]]);
function side(x, y) {
  let w = section(y);
  w -= 0.075 * smooth(1.5, 2.6, x) ** 1.6 * smooth(0.6, 1.1, y) + 0.03 * smooth(1.9, 2.6, x);
  w -= 0.03 * smooth(-1.7, -2.6, x) + 0.02 * smooth(-1.4, -2.6, x) * smooth(1.0, 1.5, y);
  for (const a of [AX, -AX]) w += 0.018 * (1 - smooth(0.0, 0.13, Math.hypot(x - a, y - WR) - AR));
  // a soft waist in the lower doors, deepest above the sill
  return w - 0.018 * smooth(-1.1, -0.6, x) * (1 - smooth(0.6, 1.1, x)) * Math.exp(-(((y - 0.5) / 0.09) ** 2));
}

export function build() {
  const P = newParts();
  const topLine = polyline([[-2.7, 1.66], [-2.45, 1.725], [-1.0, 1.78], [0.15, 1.765], [0.5, 1.69], [1.48, 1.165], [2.15, 1.055], [2.6, 0.93]], 0.16);
  const top = (x, z) => topLine(x) - 0.03 * (z / 0.8) ** 2 - 0.09 * (z / 0.93) ** 3 * smooth(0.3, 1.2, x) - 0.02 * (z / 0.9) ** 4 * smooth(1.6, 2.4, x);
  const car = {
    top, side, sill: (x) => 0.24 + 0.03 * smooth(1.9, 2.5, x) + 0.05 * smooth(-1.9, -2.5, x),
    nose: (y, z) => FRONT - 0.2 * (Math.abs(z) / 0.95) ** 2.6 - 0.1 * clamp((y - 0.66) / 0.42) ** 1.7 - 0.03 * (1 - smooth(0.26, 0.42, y)),
    tail: (y, z) => BACK + 0.07 * (z / 0.95) ** 3 + 0.05 * clamp((y - 0.7) / 0.3) ** 2 + 0.2 * clamp((y - 1.0) / 0.7) ** 1.3 + 0.03 * (1 - smooth(0.3, 0.5, y)),
    r: { top: (p) => mix(0.1, 0.07, smooth(0.4, 1.4, p[0])), nose: 0.1, tail: 0.07, sill: 0.04 }, R: 0.15, endBlend: 0.55, fan: 4,
    xs: steps(-2.42, 2.42, 0.105, [-AX - AR, -AX + AR, AX - AR, AX + AR]),
    rows: [0.38, 0.46, 0.54, 0.62, 0.7].map((y) => () => y).concat([0, 0.14, 0.28, 0.44, 0.6, 0.8, 1].map((t) => (x) => mix(0.705, Math.max(0.71, topLine(x) - 0.16), t))),
    ks: steps(0, 1, 0.1),
  };
  const N = ['nose', 'nosecorner', 'nosetop', 'nosesill'], T = ['tail', 'tailcorner', 'tailtop'];
  const wrap = (f, x) => (p) => Math.max(zy(f)(p), x - p[0]);
  const rear = (f, x = -2.3) => (p) => Math.max(zy(f)(p), p[0] - x);
  // Dark window band: front door, sliding door and rear side glass in one line.
  const band = poly([[-2.8, 1.1], [-2.8, 1.6], [0.3, 1.66], [0.62, 1.7], [1.5, 1.2], [1.42, 1.045], [-0.6, 1.035], [-2.0, 1.055]], 0.03);
  const g1 = poly([[0.0, 1.055], [1.3, 1.07], [0.6, 1.56], [0.3, 1.615], [0.0, 1.61]], 0.03);
  const g2 = poly([[-1.23, 1.07], [-0.09, 1.057], [-0.09, 1.61], [-1.23, 1.59]], 0.03);
  const g3 = poly([[-2.35, 1.13], [-1.32, 1.075], [-1.32, 1.585], [-2.28, 1.56]], 0.04);
  const shield = poly([[0.58, -0.64], [1.43, -0.8], [1.43, 0.8], [0.58, 0.64]], 0.07);
  const back = poly([[-0.76, 1.1], [0.76, 1.1], [0.68, 1.55], [-0.68, 1.55]], 0.06);
  const glass = (on, f) => ({ on, f, mat: M.glass, depth: 0.007, wall: M.gloss, fine: 1 });
  const windows = [glass(['side'], xy(g1)), glass(['side'], xy(g2)), glass(['side'], xy(g3)), ...pane(['top', 'edge'], xz(shield), 0.03), ...pane(['tail'], zy(back), 0.025)];
  const cuts = [
    ...arch(AX, WR, AR), ...arch(-AX, WR, AR),
    ...windows,
    inlay(['side', 'edge'], xy(band), M.gloss, 0.003, M.gloss, 1),
    // the dark band runs on round both ends: windshield posts and tail posts
    inlay(['top', 'edge'], (p) => Math.max(0.53 - p[0], p[0] - 1.45), M.gloss, 0.003),
    inlay(['tail', 'tailcorner'], (p) => Math.max(1.085 - p[1], p[1] - 1.575), M.gloss, 0.003),
    inlay(['top', 'edge'], xz(poly([[1.45, -0.84], [1.54, -0.83], [1.54, 0.83], [1.45, 0.84]], 0.01)), M.black, 0.008),
    // doors: front door, sliding door, its track below the glass; fuel flap
    seam(['side', 'edge', 'sill'], xy(poly([[-0.045, 0.3], [1.08, 0.3], [1.16, 0.62], [1.5, 1.0], [1.42, 1.115], [0.62, 1.62], [0.3, 1.7], [-0.045, 1.69]], 0.05)), 0.008),
    seam(['side', 'edge', 'sill'], xy(poly([[-1.275, 0.86], [-1.275, 1.67], [-0.055, 1.69], [-0.055, 0.3], [-1.02, 0.3], [-1.09, 0.62]], 0.05)), 0.008),
    inlay(['side'], xy(poly([[-2.33, 0.972], [-1.29, 0.96], [-1.29, 0.985], [-2.33, 0.997]], 0.008)), M.groove, 0.018, M.groove, 1),
    inlay(['side', 'sill'], (p) => p[1] - 0.335, M.black, -0.004),
    inlay(['side'], xy(poly([[-0.93, 0.36], [0.95, 0.36], [0.95, 0.375], [-0.93, 0.375]], 0.004)), M.chrome, -0.006, M.chrome, 1),
    // face: a thin light line joining two lamp blades over a wide dark mouth
    inlay(N, wrap(poly([[-0.1, 0.944], [1.1, 0.974], [1.1, 0.992], [-0.1, 0.96]], 0.003), 2.05), M.lamp, 0.004, M.gloss, 2),
    inlay(N, wrap(poly([[0.53, 0.86], [0.64, 0.862], [0.64, 0.928], [0.53, 0.926]], 0.01), 2.1), M.lamp, 0.016, M.gloss, 2),
    inlay(N, wrap(poly([[0.665, 0.862], [0.775, 0.866], [0.775, 0.933], [0.665, 0.929]], 0.01), 2.05), M.lamp, 0.016, M.gloss, 2),
    inlay(N, wrap(poly([[-0.1, 0.915], [0.45, 0.915], [0.49, 0.835], [1.1, 0.86], [1.1, 1.01], [-0.1, 0.978]], 0.008), 1.96), M.gloss, 0.008, M.gloss, 1),
    seam(['top', 'edge', 'nosetop'], xz(poly([[1.555, -0.77], [2.41, -0.66], [2.41, 0.66], [1.555, 0.77]], 0.05)), 0.008),
    inlay(N, zy(poly([[-0.5, 0.42], [0.5, 0.42], [0.68, 0.76], [-0.68, 0.76]], 0.04)), M.black, 0.045, M.black, 1),
    inlay(N, zy(poly([[0.74, 0.4], [0.8, 0.4], [0.86, 0.62], [0.8, 0.62]], 0.015)), M.gloss, 0.02, M.gloss, 2),
    inlay(N, (p) => p[1] - 0.335, M.black, -0.004),
    // tail: full-width lamp, plate recess, dark lower valance
    inlay(T, rear(poly([[-0.1, 0.99], [1.2, 0.99], [1.2, 1.025], [-0.1, 1.025]], 0.004)), M.red, 0.004, M.gloss, 1),
    inlay(T, rear(poly([[0.6, 0.88], [1.2, 0.88], [1.2, 0.965], [0.63, 0.965]], 0.008)), M.red, 0.008, M.gloss, 1),
    inlay(T, rear(poly([[-0.1, 0.97], [0.56, 0.97], [0.58, 0.86], [1.2, 0.86], [1.2, 1.045], [-0.1, 1.045]], 0.008), -2.24), M.gloss, 0.004, M.gloss, 1),
    seam(['tail', 'tailtop'], zy(poly([[-0.74, 0.56], [0.74, 0.56], [0.86, 0.84], [0.8, 1.2], [0.72, 1.62], [-0.72, 1.62], [-0.8, 1.2], [-0.86, 0.84]], 0.05)), 0.009),
    inlay(['tail'], zy(poly([[-0.27, 0.66], [0.27, 0.66], [0.3, 0.83], [-0.3, 0.83]], 0.03)), M.paint, 0.02, M.paint, 1),
    inlay([...T, 'tailsill'], (p) => p[1] - 0.44, M.black, -0.004),
    inlay(['side', 'sill'], (p) => Math.max(p[1] - 0.44, p[0] + 2.36), M.black, -0.004),
  ];
  emitShell(makeShell(car), P, cuts, M.paint);
  const lining = { ...car, xs: steps(-2.42, 2.42, 0.3), rows: [car.rows[0], car.rows[5], car.rows[8], car.rows[11]], ks: steps(0, 1, 0.34), fan: 2 };
  emitShell(makeShell(lining), P, windows.filter((c) => !c.gap).map((c) => ({ ...c, mat: null, wall: null, fine: 0 })), M.dark, { inset: 0.035, flip: true, skip: ['sill', 'nose', 'nosesill', 'nosetop', 'nosecorner', 'tailsill'] });
  // grille blades
  for (let i = 0; i < 4; i++) crossbar(P, 0.48 + i * 0.07, 0.48 + i * 0.04, (z) => 2.558 - 0.005 * i - 0.2 * (Math.abs(z) / 0.95) ** 2.6, 0.01, i === 3 ? M.satin : M.clad);
  box(P, [2.575, 0.38, 0], [0.008, 0.05, 0.16], 0.005, M.plate, 0);
  box(P, [-2.572, 0.745, 0], [0.006, 0.055, 0.16], 0.004, M.plate, 0);
  // roof rails, spoiler lip, high brake lamp, wipers
  pair((s) => {
    box(P, [-0.95, 1.775, s * 0.66], [1.05, 0.012, 0.016], 0.011, M.satin, 2);
    for (const x of [-1.95, 0.05]) box(P, [x, 1.757, s * 0.66], [0.05, 0.016, 0.018], 0.01, M.black, 1);
    box(P, [0.1, 0.9, s * 0.973], [0.085, 0.014, 0.012], 0.011, M.paint, 2);
    box(P, [-0.2, 0.9, s * 0.973], [0.085, 0.014, 0.012], 0.011, M.paint, 2);
    box(P, [1.45, 1.19, s * 0.3 - 0.1], [0.008, 0.008, 0.28], 0.005, M.black, 0);
  });
  box(P, [-2.44, 1.7, 0], [0.12, 0.018, 0.66], 0.016, M.gloss, 2, (p) => [p[0] + 0.08 * (Math.abs(p[2]) / 0.66) ** 3, p[1] - 0.03 * (p[2] / 0.8) ** 2 + (p[0] + 2.44) * 0.18, p[2]]);
  box(P, [-2.56, 1.68, 0], [0.006, 0.008, 0.13], 0.005, M.redtrim, 0);
  // underbody and wheelhouse walls
  for (const x of [AX, -AX]) box(P, [x, 0.6, 0], [0.45, 0.22, 0.6], 0.02, M.dark, 0);
  box(P, [0, 0.36, 0], [2.3, 0.1, 0.6], 0.02, M.dark, 0);
  box(P, [0, 0.3, 0], [1.02, 0.05, 0.9], 0.02, M.dark, 0);
  mirror(P, { x: 1.16, y: 1.16, z: 0.9, w: 0.12, h: 0.065, d: 0.06, cap: M.paint });
  // interior: three rows
  box(P, [-0.3, 0.52, 0], [1.9, 0.02, 0.86], 0.01, M.dark, 0);
  box(P, [1.24, 0.96, 0], [0.26, 0.08, 0.8], 0.05, M.dark, 2);
  for (const x of [-0.12, -1.02]) pair((s) => seat(P, x, 0.76, s * 0.4, 0.23));
  box(P, [-1.9, 0.98, 0], [0.07, 0.28, 0.68], 0.05, M.seat, 2);
  box(P, [-1.68, 0.74, 0], [0.24, 0.08, 0.68], 0.05, M.seat, 2);
  steering(P, 0.62, 1.08, -0.4, 0.18);
  wheel(P.wheel, { r: WR, width: SIZE.tw, rim: 0.7, n: 5, split: 0.045, w0: 0.035, w1: 0.032, dish: 0.025 });
  return P;
}
