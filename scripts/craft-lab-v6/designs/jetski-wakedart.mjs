// Wake Dart: a sit-down personal watercraft for the game's jet ski (V6
// hull lines). Painted topsides and hood, dark hull, rubber rub rail,
// footwells, stepped two-up seat, bar pod, jet nozzle and boarding step.
import { newModel, CLS, mat, lathe, blob, pipe, surface, mirrored, slab, loftX, smooth, lerp } from '../kit.mjs';
import { line, stations, hullBand, transom, plan } from '../hull.mjs';

const PAINT = mat(CLS.PAINT, [1, 1, 1]), HULL = mat(CLS.TRIM, [0.08, 0.09, 0.11]), RUB = mat(CLS.RUBBER, [0.04, 0.04, 0.045]);
const ACCENT = mat(CLS.LIVERY, [0.1, 0.72, 0.74]), SEAT = mat(CLS.RUBBER, [0.06, 0.06, 0.07]);
const MAT = mat(CLS.RUBBER, [0.07, 0.075, 0.08]), ALLOY = mat(CLS.ALLOY, [0.6, 0.62, 0.66]), BLACK = mat(CLS.TRIM, [0.04, 0.045, 0.05]);
const GRIP = mat(CLS.RUBBER, [0.03, 0.03, 0.035]), LAMP = mat(CLS.GLOW, [1, 0.97, 0.9]);

export default {
  spec: 'jetski', kind: 'boat', label: 'Wake Dart',
  make() {
    const M = newModel(), B = M.body;
    const xT = -1.5, tip = 1.5, S = stations(24);
    const o = { full: 0.35, fine: 0.7, pinch: 0.08 };
    const railY = (s) => 0.3 + 0.1 * s ** 2;
    const deck = line(xT, tip, 0.6, (s) => railY(s) + 0.04, o);
    const rT = line(xT, tip, 0.635, (s) => railY(s) + 0.015, o);
    const rB = line(xT, tip - 0.01, 0.635, (s) => railY(s) - 0.05, o);
    const top = line(xT, tip - 0.02, 0.6, (s) => railY(s) - 0.07, o);
    const stT = line(xT, tip - 0.05, 0.585, (s) => 0.14 + 0.2 * s ** 1.5, o);
    const stB = line(xT, tip - 0.06, 0.575, (s) => 0.07 + 0.2 * s ** 1.5, o);
    const chine = line(xT, tip - 0.12, 0.55, (s) => -0.06 + 0.26 * s ** 2, { ...o, fine: 0.8 });
    const keel = line(xT, tip - 0.16, 0, (s) => -0.25 + 0.4 * smooth(0.4, 1, s) ** 1.5, { ...o, fine: 0.8 });
    hullBand(B, S, deck, rT, PAINT, [0, 1, 1]);
    hullBand(B, S, rT, rB, RUB, [0, 0, 1]);
    hullBand(B, S, rB, top, RUB, [0, -1, 1]);
    hullBand(B, S, top, stT, PAINT, [0, 0, 1]);
    hullBand(B, S, stT, stB, ACCENT, [0, 0, 1]);
    hullBand(B, S, stB, chine, HULL, [0, 0, 1]);
    hullBand(B, S, chine, keel, HULL, [0, -1, 0.4]);
    transom(B, [keel, chine, stB, stT, top, rB, rT, deck], HULL);

    // Deck: crowned hood rising from the bow to the bar pod; footwells aft.
    const sOf = (x) => (x - xT) / (tip - xT), zD = (x) => 0.6 * plan(sOf(x), o.full, o.fine, o.pinch), yD = (x) => railY(sOf(x)) + 0.04;
    const xH = 0.22, hood = (x) => 0.44 * smooth(tip, 0.3, x);
    const hx = Array.from({ length: 19 }, (_, i) => lerp(xH, tip, i / 18));
    mirrored(B, (sd) => hx.map((x) => Array.from({ length: 7 }, (_, k) => { const t = k / 6; return [x, yD(x) + hood(x) * (1 - t ** 2.2), sd * zD(x) * t]; })), PAINT, [0, 1, 0]);
    // Hood face toward the rider (closes the hood at xH).
    mirrored(B, (sd) => [Array.from({ length: 7 }, (_, k) => { const t = k / 6; return [xH, yD(xH) + hood(xH) * (1 - t ** 2.2), sd * zD(xH) * t]; }), Array.from({ length: 7 }, (_, k) => [xH, 0.34, sd * zD(xH) * k / 6])], PAINT, [-1, 0, 0]);
    const ax = Array.from({ length: 13 }, (_, i) => lerp(xT, xH, i / 12));
    mirrored(B, (sd) => ax.map((x) => [[x, yD(x), sd * zD(x)], [x, yD(x) + 0.02, sd * (zD(x) - 0.06)], [x, 0.34, sd * (zD(x) - 0.08)]]), PAINT, [0, 1, 0.2]);
    mirrored(B, (sd) => ax.map((x) => [[x, 0.34, sd * (zD(x) - 0.08)], [x, 0.34, sd * 0.2]]), MAT, [0, 1, 0]);
    // Seat pedestal and stepped saddle.
    const pxs = Array.from({ length: 15 }, (_, i) => lerp(xT + 0.04, xH + 0.02, i / 14));
    loftX(B, pxs, () => ({ y: 0.42, w: 0.24, up: 0.12, down: 0.1, p: 4 }), PAINT, 16);
    const sxs = Array.from({ length: 15 }, (_, i) => lerp(-1.3, 0.12, i / 14));
    const seat = (x) => { const e = Math.sqrt(Math.max(0, 1 - ((x + 0.59) / 0.71) ** 8)); return { y: 0.6 + 0.03 * smooth(-0.6, -0.85, x), w: 0.21 * e, up: 0.07 * e, down: 0.04 * e, p: 3 }; };
    loftX(B, sxs, seat, SEAT, 16);
    for (const sd of [1, -1]) surface(B, sxs.slice(1, 14).map((x) => { const s = seat(x); return [[x, s.y + 0.01, sd * (s.w + 0.003)], [x, s.y - 0.015, sd * (s.w + 0.003)]]; }), ACCENT, [0, 0, sd]);
    // Bar pod, bars, grips, mirrors, small screen.
    blob(B, [0.36, 0.78, 0], [0.2, 0.1, 0.2], PAINT, 14, 3, 8);
    lathe(B, [0.28, 0.82, 0], [0.24, 0.92, 0], [[0, 0.04], [1, 0.035]], BLACK, 10);
    for (const sd of [1, -1]) {
      pipe(B, [[0.24, 0.92, 0], [0.2, 0.94, sd * 0.2], [0.16, 0.96, sd * 0.3]], 0.016, BLACK, 6);
      lathe(B, [0.16, 0.96, sd * 0.28], [0.16, 0.96, sd * 0.4], [[0, 0.022], [1, 0.022]], GRIP, 8);
      pipe(B, [[0.42, 0.82, sd * 0.16], [0.4, 0.9, sd * 0.28]], 0.008, BLACK, 4);
      blob(B, [0.4, 0.91, sd * 0.3], [0.025, 0.035, 0.05], BLACK, 8, 2.5, 4);
    }
    slab(B, [[0.47, 0.83, -0.16], [0.47, 0.83, 0.16], [0.37, 0.92, 0.12], [0.37, 0.92, -0.12]], [0.7, 0.8, 0], 0.012, BLACK);
    blob(M.lamps, [1.25, yD(1.25) + hood(1.25) * 0.9 + 0.01, 0], [0.09, 0.012, 0.05], LAMP, 10, 3, 3);
    // Stern: boarding step, jet nozzle, tow hook.
    slab(B, [[xT, 0.12, -0.35], [xT, 0.12, 0.35], [-1.62, 0.12, 0.3], [-1.62, 0.12, -0.3]], [0, 1, 0], 0.04, MAT);
    lathe(B, [-1.42, -0.06, 0], [-1.62, -0.03, 0], [[0, 0.1], [1, 0.08]], ALLOY, 12);
    lathe(B, [-1.6, -0.03, 0], [-1.62, -0.03, 0], [[0, 0.07], [1, 0.05]], BLACK, 12, { caps: true });
    blob(B, [-1.48, 0.42, 0], [0.04, 0.03, 0.03], ALLOY, 8, 2, 4);
    return M;
  },
};
