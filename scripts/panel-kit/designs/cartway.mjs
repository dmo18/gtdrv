// Cartway: a full-size American cargo van. One tall flat-sided shell with a
// short sloping hood, a big raked windshield, cab doors, pressed panels where
// a passenger van has windows, a sliding side door and twin rear doors.
import { makeShell, emitShell, curve, polyline, poly, smooth, mix, clamp } from '../solid.mjs';
import { M, newParts, box, pair, planes, seam, pane, inlay, onRaised, arch, wheel, mirror, seat, steering, steps } from '../common.mjs';

export const SPEC = 'van';
export const SIZE = { ax: 1.65, az: 0.895, wr: 0.38, tw: 0.26, length: 5.95, width: 2.03, height: 2.1 };
const { xy, zy, xz } = planes;
const AX = SIZE.ax, WR = SIZE.wr, AR = 0.46;
const FRONT = 2.93, BACK = -2.94;

// Pressed panels in the load side where a passenger van has windows.
const PRESS = [poly([[-2.66, 1.3], [-0.68, 1.3], [-0.68, 1.83], [-2.6, 1.83]], 0.07), poly([[-0.45, 1.3], [0.71, 1.3], [0.71, 1.83], [-0.45, 1.83]], 0.07)];
const section = curve([[0.3, 0.955], [0.5, 0.985], [0.8, 0.997], [1.0, 0.999], [1.2, 0.987], [1.4, 0.967], [1.6, 0.945], [1.9, 0.9], [2.1, 0.86]]);
function side(x, y) {
  let w = section(y);
  w -= 0.075 * smooth(1.6, 2.9, x) ** 1.5 * smooth(0.95, 1.2, y) + 0.02 * smooth(1.9, 2.9, x);
  return w;
}

export function build() {
  const P = newParts();
  // One line from the bumper to the rear doors: hood, windshield, roof.
  const topLine = polyline([[-3, 2.085], [-1.2, 2.1], [0.85, 2.09], [1.18, 2.03], [2.02, 1.33], [2.72, 1.2], [2.95, 1.12]], 0.12);
  const top = (x, z) => topLine(x) - 0.03 * (z / 0.9) ** 2 - 0.075 * (z / 0.95) ** 3 * smooth(0.9, 1.6, x) - 0.02 * (z / 0.9) ** 4 * smooth(2, 2.8, x);
  const van = {
    top, side, sill: (x) => 0.3 + 0.03 * smooth(2.1, 2.8, x),
    nose: (y, z) => FRONT - 0.12 * (z / 0.95) ** 2.6 - 0.075 * clamp((y - 0.72) / 0.5) ** 1.6 - 0.02 * (1 - smooth(0.3, 0.45, y)),
    tail: (y, z) => BACK + 0.025 * (z / 0.95) ** 4 + 0.05 * clamp((y - 1.1) / 1) ** 1.5,
    r: { top: (p) => mix(0.13, 0.06, smooth(1.0, 1.9, p[0])), nose: 0.07, tail: 0.055, sill: 0.04 }, R: 0.15, endBlend: 0.6, fan: 4,
    xs: steps(-2.79, 2.78, 0.14, [-AX - AR, -AX + AR, AX - AR, AX + AR, 0.93]),
    rows: [0.45, 0.56, 0.68, 0.8, 0.92].map((y) => () => y).concat([0, 0.18, 0.36, 0.52, 0.68, 0.84, 1].map((t) => (x) => mix(0.925, Math.max(0.93, topLine(x) - 0.17), t))),
    ks: steps(0, 1, 0.125),
  };
  const N = ['nose', 'nosecorner', 'nosetop', 'nosesill'], T = ['tail', 'tailcorner', 'tailtop'];
  const wrap = (f, x) => (p) => Math.max(zy(f)(p), x - p[0]);
  const sideGlass = poly([[0.98, 1.25], [1.9, 1.25], [1.87, 1.35], [1.2, 1.885], [0.98, 1.885]], 0.035);
  const shield = poly([[1.17, -0.72], [1.97, -0.785], [1.97, 0.785], [1.17, 0.72]], 0.06);
  const windows = [...pane(['side'], xy(sideGlass), 0.022), ...pane(['top', 'edge'], xz(shield), 0.03)];
  const rearGlass = poly([[0.09, 1.36], [0.7, 1.36], [0.66, 1.82], [0.09, 1.82]], 0.05);
  windows.push(...pane(['tail'], zy(rearGlass), 0.02));
  // Face: a dark band with the grille in the middle and stacked lamps at the ends.
  const cuts = [
    ...arch(AX, WR, AR, { w: 0.045, h: 0.01, mat: M.clad }), ...arch(-AX, WR, AR, { w: 0.045, h: 0.01, mat: M.clad }),
    ...windows,
    // black scuttle panel between hood and glass
    inlay(['top', 'edge'], xz(poly([[2.0, -0.85], [2.1, -0.84], [2.1, 0.84], [2.0, 0.85]], 0.01)), M.black, 0.008),
    // doors: cab door, sliding door and its track, twin rear doors
    seam(['side', 'edge', 'sill'], xy(poly([[0.92, 0.36], [1.98, 0.36], [1.98, 1.27], [1.24, 1.945], [0.92, 1.945]], 0.05)), 0.009),
    seam(['side', 'edge', 'sill'], xy(poly([[-0.56, 0.36], [0.82, 0.36], [0.82, 1.965], [-0.56, 1.965]], 0.05)), 0.009),
    inlay(['side'], xy(poly([[-2.5, 1.135], [-0.58, 1.135], [-0.58, 1.17], [-2.5, 1.17]], 0.012)), M.groove, 0.02, M.groove, 1),
    ...PRESS.map((f) => inlay(['side'], xy(f), M.paint, 0.013, M.paint, 1)),
    // rub strip and dark sill
    inlay(['side'], xy(poly([[-2.72, 0.6], [2.62, 0.6], [2.62, 0.69], [-2.72, 0.69]], 0.02)), M.clad, -0.012),
    inlay(['side', 'sill'], (p) => p[1] - 0.4, M.clad, -0.006),
    // lamps: a light blade over two square lit cells in a dark housing
    inlay(N, wrap(poly([[0.6, 1.075], [1.1, 1.085], [1.1, 1.108], [0.6, 1.1]], 0.005), 2.5), M.lamp, 0.004, M.gloss, 2),
    inlay(N, wrap(poly([[0.615, 0.93], [0.715, 0.93], [0.715, 1.045], [0.615, 1.045]], 0.012), 2.5), M.lamp, 0.02, M.gloss, 2),
    inlay(N, wrap(poly([[0.74, 0.93], [0.84, 0.93], [0.84, 1.048], [0.74, 1.046]], 0.012), 2.5), M.lamp, 0.02, M.gloss, 2),
    inlay(N, wrap(poly([[0.565, 0.88], [1.2, 0.9], [1.2, 1.125], [0.565, 1.12]], 0.02), 2.44), M.gloss, 0.012, M.gloss, 1),
    inlay(N, zy(poly([[-0.57, 0.77], [0.57, 0.77], [0.57, 1.12], [-0.57, 1.12]], 0.02)), M.black, 0.05, M.black, 1),
    seam(['top', 'edge', 'nosetop'], xz(poly([[2.115, -0.8], [3.2, -0.76], [3.2, 0.76], [2.115, 0.8]], 0.03)), 0.009),
    // moulded dark bumper with an intake
    onRaised(0.012, inlay(N, zy(poly([[-0.5, 0.42], [0.5, 0.42], [0.56, 0.54], [-0.56, 0.54]], 0.03)), M.black, 0.04, M.black, 1)),
    onRaised(0.012, inlay(N, zy(poly([[0.66, 0.46], [0.8, 0.46], [0.8, 0.54], [0.66, 0.54]], 0.02)), M.lamp, 0.006, M.black, 2)),
    inlay(N, (p) => p[1] - 0.68, M.clad, -0.012),
    inlay(['side', 'sill'], (p) => Math.max(p[1] - 0.68, 2.62 - p[0]), M.clad, -0.012),
    // tail: tall lamps up the corner posts, dark bumper and step
    inlay(T, (p) => Math.max(zy(poly([[0.85, 1.0], [1.2, 1.0], [1.2, 1.09], [0.86, 1.09]], 0.008))(p), p[0] + 2.85), M.gloss, 0.008, M.gloss, 1),
    inlay(T, (p) => Math.max(zy(poly([[0.855, 0.82], [1.2, 0.82], [1.2, 1.46], [0.855, 1.46]], 0.02))(p), p[0] + 2.85), M.red, 0.004, M.gloss, 1),
    seam(['tail', 'tailtop'], zy(poly([[-0.81, 0.58], [0.81, 0.58], [0.76, 1.99], [-0.76, 1.99]], 0.05)), 0.01),
    seam(['tail', 'tailtop'], (p) => p[2] - 0.006, 0.012),
    inlay(['tail'], zy(poly([[0.14, 0.72], [0.74, 0.72], [0.72, 1.22], [0.14, 1.22]], 0.05)), M.paint, 0.012, M.paint, 1),
    inlay([...T, 'tailsill'], (p) => p[1] - 0.47, M.clad, -0.004),
  ];
  emitShell(makeShell(van), P, cuts, M.paint);
  const lining = { ...van, xs: steps(-2.79, 2.78, 0.35, [0.93, 2.0]), rows: [van.rows[0], van.rows[5], van.rows[8], van.rows[11]], ks: steps(0, 1, 0.34), fan: 2 };
  emitShell(makeShell(lining), P, windows.filter((c) => !c.gap).map((c) => ({ ...c, mat: null, wall: null, fine: 0 })), M.dark, { inset: 0.035, flip: true, skip: ['sill', 'nose', 'nosesill', 'nosetop', 'nosecorner', 'tailsill'] });
  // grille bars
  for (const [y, h] of [[1.05, 0.024], [0.965, 0.014], [0.9, 0.014], [0.835, 0.014]]) box(P, [2.885 - Math.max(0, y - 0.72) * 0.11, y, 0], [0.018, h, 0.56], 0.012, y > 1 ? M.satin : M.clad, 2);
  box(P, [2.93, 0.48, 0], [0.01, 0.055, 0.17], 0.006, M.plate, 0);
  // wipers
  for (const z of [-0.55, 0.12]) box(P, [1.99, 1.365, z + 0.2], [0.008, 0.008, 0.32], 0.005, M.black, 0);
  // rear bumper step, plate, hinges, handle
  box(P, [-2.93, 0.44, 0], [0.06, 0.085, 0.96], 0.03, M.clad, 3);
  box(P, [-2.94, 0.528, 0], [0.045, 0.005, 0.5], 0.003, M.steel, 0);
  box(P, [-2.945, 0.94, -0.42], [0.006, 0.06, 0.16], 0.004, M.plate, 0);
  box(P, [-2.952, 1.12, -0.09], [0.016, 0.085, 0.02], 0.01, M.black, 1);
  box(P, [-2.86, 2.03, 0], [0.012, 0.014, 0.17], 0.006, M.redtrim, 1);
  pair((s) => {
    for (const y of [0.75, 1.27, 1.86]) box(P, [-2.925, y, s * (0.865 - Math.max(0, y - 1.3) * 0.08)], [0.02, 0.035, 0.022], 0.012, M.black, 1);
    box(P, [1.06, 1.08, s * 1.0], [0.09, 0.02, 0.014], 0.012, M.black, 2);
    box(P, [0.66, 1.08, s * 1.0], [0.025, 0.08, 0.014], 0.012, M.black, 2);
    box(P, [2.3, 0.8, s * 0.985], [0.045, 0.014, 0.008], 0.006, M.amber, 1);
  });
  // underbody and wheelhouse walls
  for (const x of [AX, -AX]) box(P, [x, 0.66, 0], [0.48, 0.22, 0.6], 0.02, M.dark, 0);
  box(P, [-0.1, 0.42, 0], [2.6, 0.12, 0.56], 0.02, M.dark, 0);
  box(P, [0, 0.36, 0], [1.1, 0.05, 0.92], 0.02, M.dark, 0);
  box(P, [-AX, 0.36, 0], [0.05, 0.05, 0.76], 0.03, M.steel, 1);
  mirror(P, { x: 1.68, y: 1.42, z: 0.95, w: 0.11, h: 0.13, d: 0.055, cap: M.black });
  // interior: cab floor, dash, two seats, bulkhead
  box(P, [1.0, 0.8, 0], [0.9, 0.02, 0.9], 0.01, M.dark, 0);
  box(P, [1.72, 1.17, 0], [0.24, 0.09, 0.84], 0.05, M.dark, 2);
  box(P, [0.02, 1.32, 0], [0.02, 0.52, 0.8], 0.01, M.dark, 0);
  pair((s) => seat(P, 0.2, 1.02, s * 0.44, 0.25));
  steering(P, 1.26, 1.3, -0.44, 0.19);
  wheel(P.wheel, { r: WR, width: SIZE.tw, rim: 0.62, n: 8, w0: 0.05, w1: 0.07, dish: 0.035 });
  return P;
}
