// Surfline 24: a bowrider runabout for the game's speedboat (V6 hull lines).
import { newModel, CLS, mat, lathe, blob, pipe, surface, mirrored, quad, slab, smooth, lerp } from '../kit.mjs';
import { line, stations, hullBand, transom, plan } from '../hull.mjs';

const WHITE = mat(CLS.LIVERY, [0.93, 0.94, 0.95]), BOTTOM = mat(CLS.TRIM, [0.09, 0.12, 0.2]), BOOT = mat(CLS.TRIM, [0.05, 0.06, 0.08]);
const STRIPE = mat(CLS.LIVERY, [0.1, 0.72, 0.74]), PIN = mat(CLS.LIVERY, [1, 0.42, 0.36]), RUB = mat(CLS.TRIM, [0.12, 0.13, 0.15]), CHROME = mat(CLS.CHROME, [0.78, 0.8, 0.84]);
const DECK = mat(CLS.TRIM, [0.86, 0.85, 0.8]), FLOOR = mat(CLS.PLATE, [0.62, 0.6, 0.55]), CUSH = mat(CLS.TRIM, [0.9, 0.88, 0.82]);
const PIPING = mat(CLS.PAINT, [1, 1, 1]), DASH = mat(CLS.TRIM, [0.07, 0.08, 0.09]), GLASS = mat(CLS.GLASS, [0.1, 0.15, 0.17]);
const MOTOR = mat(CLS.TRIM, [0.1, 0.1, 0.11]), MOTOR2 = mat(CLS.ALLOY, [0.55, 0.57, 0.6]);
const RED = mat(CLS.GLOW, [0.9, 0.08, 0.05]), GREEN = mat(CLS.GLOW, [0.1, 0.85, 0.3]), LAMP = mat(CLS.GLOW, [1, 0.97, 0.9]);

export default {
  spec: 'speedboat', kind: 'boat', label: 'Surfline 24',
  make() {
    const M = newModel(), B = M.body;
    const xT = -3.42, S = stations(30);
    const sheerY = (s) => 0.9 + 0.2 * s ** 1.8;
    const sheer = line(xT, 3.2, 1.15, sheerY, { fine: 0.72 });
    const railT = line(xT, 3.2, 1.21, (s) => sheerY(s) - 0.025, { fine: 0.72 });
    const railB = line(xT, 3.19, 1.21, (s) => sheerY(s) - 0.095, { fine: 0.72 });
    const top = line(xT, 3.17, 1.16, (s) => sheerY(s) - 0.12, { fine: 0.72 });
    const stT = line(xT, 3.12, 1.15, (s) => 0.62 + 0.4 * s ** 1.6, { fine: 0.74 });
    const stB = line(xT, 3.1, 1.14, (s) => 0.62 + 0.4 * s ** 1.6 - 0.24 * (1 - 0.6 * s), { fine: 0.76 });
    const pinT = line(xT, 3.09, 1.135, (s) => 0.62 + 0.4 * s ** 1.6 - 0.24 * (1 - 0.6 * s) - 0.035, { fine: 0.76 });
    const pinB = line(xT, 3.08, 1.13, (s) => 0.62 + 0.4 * s ** 1.6 - 0.24 * (1 - 0.6 * s) - 0.07, { fine: 0.76 });
    const boot = line(xT, 2.98, 1.1, (s) => 0.16 + 0.36 * s ** 2.2, { fine: 0.8 });
    const chine = line(xT, 2.86, 1.06, (s) => -0.1 + 0.48 * s ** 2.2, { fine: 0.85 });
    const chineIn = line(xT, 2.84, 0.97, (s) => -0.12 + 0.48 * s ** 2.2, { fine: 0.85 });
    const strake = line(xT, 2.78, 0.5, (s) => -0.3 + 0.62 * s ** 2.3, { fine: 0.9 });
    const keel = line(xT, 2.72, 0.0, (s) => -0.45 + 0.85 * smooth(0.45, 1, s) ** 1.5);
    const out = [0, 0, 1];
    hullBand(B, S, sheer, railT, WHITE, [0, 1, 1]);
    hullBand(B, S, railT, railB, RUB, out);
    hullBand(B, S, railB, top, RUB, [0, -1, 1]);
    hullBand(B, S, top, stT, WHITE, out);
    hullBand(B, S, stT, stB, STRIPE, out);
    hullBand(B, S, stB, pinT, WHITE, out);
    hullBand(B, S, pinT, pinB, PIN, out);
    hullBand(B, S, pinB, boot, WHITE, out);
    hullBand(B, S, boot, chine, BOOT, out);
    hullBand(B, S, chine, chineIn, BOTTOM, [0, -1, 0.3]);
    hullBand(B, S, chineIn, strake, BOTTOM, [0, -1, 0.5]);
    hullBand(B, S, strake, keel, BOTTOM, [0, -1, 0.3]);
    transom(B, [keel, strake, chineIn, chine, boot], BOTTOM);
    transom(B, [boot, pinB, pinT, stB, stT, top, railB, railT, sheer], WHITE);

    // Deck: gunwale cap, crowned foredeck, cockpit with liner and floor.
    const sOf = (x) => (x - xT) / (3.2 - xT), zS = (x) => 1.15 * plan(sOf(x), 0.4, 0.72), yS = (x) => sheerY(sOf(x));
    const xF = 1.55, xA = xT + 0.08, floorY = 0.42, capW = 0.17;
    const xsDeck = Array.from({ length: 25 }, (_, i) => lerp(xF, 3.2, i / 24));
    mirrored(B, (sd) => xsDeck.map((x) => Array.from({ length: 6 }, (_, k) => {
      const t = k / 5, z = zS(x) * (1 - t);
      return [x, yS(x) + 0.09 * (1 - (1 - t) ** 2) * (1 - 0.5 * sOf(x)), sd * z];
    })), DECK, [0, 1, 0]);
    const xsCock = Array.from({ length: 21 }, (_, i) => lerp(xT, xF, i / 20));
    const zIn = (x) => zS(x) - capW;
    mirrored(B, (sd) => xsCock.map((x) => [[x, yS(x), sd * zS(x)], [x, yS(x) + 0.015, sd * zIn(x)]]), DECK, [0, 1, 0]);
    mirrored(B, (sd) => xsCock.filter((x) => x >= xA).map((x) => [[x, yS(x) + 0.015, sd * zIn(x)], [x, yS(x) - 0.08, sd * (zIn(x) - 0.03)], [x, floorY, sd * (zIn(x) - 0.12)]]), WHITE, [0, 0.3, -1]);
    mirrored(B, (sd) => xsCock.filter((x) => x >= xA).map((x) => [[x, floorY, sd * (zIn(x) - 0.12)], [x, floorY, 0]]), FLOOR, [0, 1, 0]);
    // Cockpit ends: transom bulkhead and foredeck face.
    for (const [x, o] of [[xA, 1], [xF, -1]]) mirrored(B, (sd) => [[[x, floorY, 0], [x, floorY, sd * (zIn(x) - 0.12)]], [[x, yS(x) + (o < 0 ? 0.09 : 0.015), 0], [x, yS(x) + 0.015, sd * zIn(x)]]], WHITE, [o, 0, 0]);

    // Wraparound windshield on a low dash, chrome top rail.
    const wsZ = 1.0, nW = 14, ws = (k) => { const z = -wsZ + (2 * wsZ * k) / nW; return [lerp(1.5, 1.05, (z / wsZ) ** 2), z]; };
    const base = [], topRow = [];
    for (let k = 0; k <= nW; k++) { const [x, z] = ws(k); base.push([x, 1.04, z]); topRow.push([x - 0.24, 1.33, z * 0.96]); }
    surface(M.glass, [base, topRow], GLASS, [1, 0.6, 0]);
    pipe(B, topRow, 0.022, CHROME, 6);
    // Consoles (helm starboard, passenger port) under the windshield.
    for (const sd of [1, -1]) {
      blob(B, [1.24, 0.76, sd * 0.5], [0.3, 0.29, 0.22], WHITE, 14, 5, 8, { ymin: floorY });
      blob(B, [1.28, 1.05, sd * 0.5], [0.24, 0.035, 0.2], DASH, 12, 4, 4);
    }
    lathe(B, [1.0, 1.12, 0.5], [0.94, 1.19, 0.5], [[0, 0.17], [0.3, 0.17], [0.31, 0.03], [1, 0.03]], DASH, 16);
    // Bucket seats and the aft bench (cushions with coloured piping).
    for (const sd of [1, -1]) {
      blob(B, [0.45, 0.62, sd * 0.58], [0.27, 0.13, 0.25], CUSH, 12, 4, 6);
      blob(B, [0.2, 0.92, sd * 0.58], [0.08, 0.28, 0.24], CUSH, 12, 4, 6);
      blob(B, [0.45, 0.5, sd * 0.58], [0.25, 0.05, 0.23], PIPING, 10, 4, 4);
    }
    blob(B, [-2.95, 0.6, 0], [0.32, 0.16, 0.88], CUSH, 18, 4, 6);
    blob(B, [-3.2, 0.92, 0], [0.09, 0.26, 0.88], CUSH, 18, 4, 6);
    blob(B, [-2.95, 0.46, 0], [0.33, 0.06, 0.86], PIPING, 14, 4, 4);
    // Bow seating cushions on the foredeck sides.
    for (const sd of [1, -1]) blob(B, [2.15, 1.13, sd * 0.42], [0.42, 0.06, 0.2], CUSH, 12, 4, 4);

    // Outboard motor behind the transom: cowl, midsection, lower unit, skeg.
    blob(B, [-3.56, 1.0, 0], [0.225, 0.3, 0.25], MOTOR, 14, 3, 8);
    blob(B, [-3.56, 1.06, 0], [0.228, 0.05, 0.253], STRIPE, 14, 3, 4);
    blob(B, [-3.56, 0.79, 0], [0.2, 0.07, 0.23], MOTOR2, 12, 3, 4);
    lathe(B, [-3.6, 0.72, 0], [-3.64, -0.42, 0], [[0, 0.11], [0.5, 0.085], [1, 0.07]], MOTOR, 10, { sx: 1, sy: 0.6 });
    blob(B, [-3.66, -0.42, 0], [0.16, 0.08, 0.07], MOTOR, 10, 3, 5);
    slab(B, [[-3.6, -0.45, 0], [-3.76, -0.45, 0], [-3.7, -0.62, 0], [-3.62, -0.6, 0]], [0, 0, 1], 0.03, MOTOR);
    // Teak swim platform either side of the motor.
    const TEAK = mat(CLS.TRIM, [0.5, 0.32, 0.17]);
    for (const sd of [1, -1]) slab(B, [[xT, 0.24, sd * 0.2], [xT, 0.24, sd * 0.98], [-3.74, 0.24, sd * 0.9], [-3.74, 0.24, sd * 0.24]], [0, 1, 0], 0.05, TEAK);
    // Stern rails, bow rails, cleats, stern light pole.
    for (const sd of [1, -1]) {
      const bow = [1.75, 2.1, 2.45, 2.8, 3.02].map((x) => [x, yS(x) + 0.3 - 0.06 * sOf(x), sd * Math.max(0.12, zS(x) - 0.08)]);
      pipe(B, bow, 0.018, CHROME, 6);
      for (const p of bow.slice(0, 4)) pipe(B, [[p[0], yS(p[0]) + 0.02, p[2]], p], 0.014, CHROME, 5);
      blob(B, [-3.0, yS(-3.0) + 0.03, sd * 1.02], [0.08, 0.025, 0.025], CHROME, 8, 3, 4);
      blob(B, [2.65, yS(2.65) + 0.03, sd * (zS(2.65) - 0.05)], [0.025, 0.025, 0.025], sd > 0 ? GREEN : RED, 8, 2, 4);
    }
    pipe(B, [[-3.25, yS(-3.25), 0.65], [-3.25, 1.62, 0.65]], 0.016, CHROME, 6);
    blob(M.lamps, [-3.25, 1.655, 0.65], [0.03, 0.03, 0.03], LAMP, 8, 2, 4);
    blob(M.lamps, [-3.25, 1.655, -0.65], [0.03, 0.03, 0.03], LAMP, 8, 2, 4);
    pipe(B, [[-3.25, yS(-3.25), -0.65], [-3.25, 1.62, -0.65]], 0.016, CHROME, 6);
    quad(M.lamps, [3.0, yS(3) + 0.1, 0.03], [3.0, yS(3) + 0.1, -0.03], [3.05, yS(3.05) + 0.1, -0.03], [3.05, yS(3.05) + 0.1, 0.03], LAMP, [0, 1, 0]);
    return M;
  },
};
