// Merlin sport bike body for the game's sportbike (V6): full fairing with a
// pointed nose, belly pan, stubby tail, clip-on bars, monoshock, braced
// swingarm and a short slip-on silencer. Wheels, headlight and tail lamp
// glow, the screen glass, rider and shadow stay the game's own
// (render/bikemesh.js buildBike), so mount points follow that layout.
import { newModel, CLS, mat, lathe, blob, pipe, surface, mirrored, slab, loftX, smooth, lerp } from '../kit.mjs';
import { bikeWheel } from '../bikewheel.mjs';

const PAINT = mat(CLS.PAINT, [1, 1, 1]), BLACK = mat(CLS.TRIM, [0.04, 0.045, 0.05]), SEAT = mat(CLS.RUBBER, [0.05, 0.05, 0.055]);
const CHROME = mat(CLS.CHROME, [0.8, 0.82, 0.86]), ALLOY = mat(CLS.ALLOY, [0.62, 0.64, 0.68]), GOLD = mat(CLS.ALLOY, [0.85, 0.62, 0.2]);
const ENGINE = mat(CLS.TRIM, [0.14, 0.15, 0.17]), FRAME = mat(CLS.ALLOY, [0.5, 0.52, 0.55]), WHITE = mat(CLS.LIVERY, [0.95, 0.95, 0.93]);
const RUBBER = mat(CLS.RUBBER, [0.03, 0.03, 0.035]), SPRING = mat(CLS.LIVERY, [0.95, 0.75, 0.1]), AMBER = mat(CLS.GLOW, [1, 0.55, 0.1]);
const PLATE = mat(CLS.PLATE, [0.92, 0.92, 0.88]), DARK = mat(CLS.TRIM, [0.02, 0.02, 0.025]);

export default {
  spec: 'sportbike', kind: 'bike', label: 'Merlin RS',
  make() {
    const M = newModel(), B = M.body;
    const wb = 1.42, wr = 0.3, H = 1.15, fx = wb / 2, rx = -wb / 2;
    const hx = fx - 0.26, hy = H * 0.8, barY = hy + 0.03, barZ = 0.2;
    const seatY = H * 0.7, pv = [rx + 0.44, wr + 0.06];
    const ex = (hx + pv[0]) / 2 + 0.02, ey = wr + 0.17;

    // Upper fairing: a pointed nose around the headlamp, flaring into side panels.
    const nxs = Array.from({ length: 18 }, (_, i) => lerp(-0.02, fx + 0.03, i / 17));
    const nose = (x) => {
      const u = (x + 0.02) / (fx + 0.05), tip = Math.sqrt(Math.max(0, 1 - Math.max(0, (u - 0.55) / 0.45) ** 2.2));
      return { y: lerp(ey + 0.08, hy - 0.07, smooth(0, 0.85, u)), w: (0.2 - 0.05 * u) * tip, up: lerp(0.26, 0.11, u) * tip, down: lerp(0.3, 0.07, smooth(0.3, 1, u)) * tip, p: 3.6 };
    };
    loftX(B, nxs, nose, PAINT, 20);
    // Livery: a white flash along the fairing side and a dark vent cut.
    for (const sd of [1, -1]) {
      // Swept livery flash rising toward the nose, and a dark side vent behind the front wheel.
      surface(B, nxs.slice(2, 14).map((x, i) => { const s = nose(x), k = i / 11; return [[x, s.y - s.down * lerp(0.55, 0.05, k) + 0.035, sd * (s.w + 0.004)], [x, s.y - s.down * lerp(0.55, 0.05, k) - 0.01, sd * (s.w + 0.004)]]; }), WHITE, [0, 0, sd]);
      surface(B, nxs.slice(5, 10).map((x, i) => { const s = nose(x), k = i / 4; return [[x, s.y - s.down * 0.15 - 0.05 * k, sd * (s.w + 0.005)], [x, s.y - s.down * 0.5 - 0.03 * k, sd * (s.w + 0.005)]]; }), DARK, [0, 0, sd]);
    }
    // Belly pan under the engine.
    const pxs = Array.from({ length: 9 }, (_, i) => lerp(-0.12, 0.42, i / 8));
    loftX(B, pxs, (x) => { const u = (x + 0.12) / 0.54, e = Math.sqrt(Math.max(0, 1 - ((u - 0.5) / 0.5) ** 4)); return { y: wr - 0.0, w: 0.14 * e, up: 0.05 * e, down: 0.055 * e, p: 3 }; }, PAINT, 14);
    // Tank and seat unit sloping up into the stubby tail.
    const t0 = -0.12, t1 = 0.4;
    const txs = Array.from({ length: 15 }, (_, i) => lerp(t0, t1, i / 14));
    loftX(B, txs, (x) => { const u = (x - t0) / (t1 - t0), e = Math.sqrt(Math.max(0, 1 - ((u - 0.5) / 0.5) ** 6)); return { y: lerp(seatY + 0.03, hy - 0.04, u), w: (0.13 + 0.05 * Math.sin(Math.PI * u)) * e, up: (0.08 + 0.05 * Math.sin(Math.PI * u)) * e, down: 0.07 * e, p: 3 }; }, PAINT, 18);
    // Seat unit: one continuous body from the tank's rear to the tail tip,
    // deep at the front (it hides the subframe and meets the tank) and
    // rising to a slim pointed tail; the rider's pad sits on top of it.
    const T0 = -0.98, T1 = -0.06;
    const unit = (x) => {
      const u = (x - T0) / (T1 - T0), tip = Math.sqrt(Math.max(0, 1 - Math.max(0, (0.12 - u) / 0.12) ** 2));
      return { y: lerp(seatY + 0.1, seatY - 0.03, u ** 0.8), w: lerp(0.07, 0.16, u ** 0.6) * tip, up: lerp(0.05, 0.06, u) * tip, down: lerp(0.06, 0.15, u ** 1.2) * tip, p: 3.4 };
    };
    const uxs = Array.from({ length: 19 }, (_, i) => lerp(T0, T1, (i / 18) ** 0.85));
    loftX(B, uxs, unit, PAINT, 18);
    for (const sd of [1, -1]) {
      surface(B, uxs.slice(2, 17).map((x) => { const t = unit(x); return [[x, t.y - t.down * 0.25, sd * (t.w + 0.004)], [x, t.y - t.down * 0.45, sd * (t.w * 0.985 + 0.004)]]; }), WHITE, [0, 0, sd]);
      surface(B, uxs.slice(1, 6).map((x) => { const t = unit(x); return [[x, t.y + t.up * 0.2, sd * (t.w + 0.005)], [x, t.y - t.down * 0.1, sd * (t.w + 0.005)]]; }), DARK, [0, 0, sd]);
    }
    const sxs = Array.from({ length: 11 }, (_, i) => lerp(-0.56, -0.06, i / 10));
    loftX(B, sxs, (x) => { const t = unit(x), e = Math.sqrt(Math.max(0, 1 - ((x + 0.31) / 0.25) ** 8)); return { y: t.y + t.up * 0.75, w: t.w * 0.82 * e, up: 0.04 * e, down: 0.02 * e, p: 3.2 }; }, SEAT, 14);
    // Hugger and plate bracket.
    pipe(B, [[-0.8, seatY - 0.02, 0], [-0.96, seatY - 0.12, 0]], 0.018, BLACK, 6);
    slab(B, [[-0.94, seatY - 0.12, -0.09], [-0.92, seatY - 0.12, 0.09], [-0.97, seatY - 0.24, 0.09], [-0.99, seatY - 0.24, -0.09]], [1, 0, -0.3], 0.01, PLATE);
    for (const sd of [1, -1]) blob(B, [-0.95, seatY - 0.1, sd * 0.1], [0.03, 0.018, 0.018], AMBER, 8, 2, 4);

    // Twin-spar alloy frame and swingarm, monoshock.
    for (const sd of [1, -1]) {
      lathe(B, [hx - 0.03, hy - 0.06, sd * 0.06], [pv[0] + 0.04, pv[1] + 0.12, sd * 0.13], [[0, 0.03], [0.5, 0.036], [1, 0.03]], FRAME, 8, { sx: 1, sy: 1.8 });
      lathe(B, [pv[0], pv[1], sd * 0.1], [rx, wr, sd * 0.09], [[0, 0.03], [0.5, 0.036], [1, 0.024]], FRAME, 8, { sx: 1, sy: 1.7 });
      pipe(B, [[pv[0] - 0.05, pv[1] + 0.04, sd * 0.1], [-0.5, wr + 0.12, sd * 0.09], [rx + 0.1, wr + 0.02, sd * 0.09]], 0.012, FRAME, 5);
      lathe(B, [-0.12, seatY - 0.02, sd * 0.1], [-0.82, seatY + 0.12, sd * 0.06], [[0, 0.016], [1, 0.012]], BLACK, 6);
    }
    lathe(B, [pv[0] + 0.02, wr + 0.08, 0], [pv[0] + 0.12, seatY - 0.06, 0], [[0, 0.02], [1, 0.02]], CHROME, 8);
    const ring = [];
    for (let k = 0; k <= 12; k++) ring.push([0.15 + k / 12 * 0.6, k % 2 ? 0.024 : 0.034]);
    lathe(B, [pv[0] + 0.02, wr + 0.08, 0], [pv[0] + 0.12, seatY - 0.06, 0], ring, SPRING, 10);
    // Engine visible below the fairing: sump, sprocket cover, side covers.
    blob(B, [ex, wr + 0.08, 0], [0.22, 0.12, 0.13], ENGINE, 14, 3.2, 8, { ymin: 0.245 });
    for (const sd of [1, -1]) lathe(B, [ex - 0.08, wr + 0.08, sd * 0.13], [ex - 0.08, wr + 0.08, sd * 0.165], [[0, 0.1], [1, 0.085]], sd > 0 ? ALLOY : ENGINE, 16);
    pipe(B, [[pv[0] + 0.05, wr + 0.02, 0.13], [rx, wr + 0.05, 0.12]], 0.011, BLACK, 5);
    // Exhaust: collector under the engine into a short angled slip-on.
    pipe(B, [[ex + 0.2, wr + 0.1, 0.06], [ex + 0.16, 0.27, 0.06], [ex - 0.1, 0.27, 0.12], [-0.42, 0.33, 0.18]], 0.025, CHROME, 8);
    lathe(B, [-0.42, 0.33, 0.18], [-0.98, 0.5, 0.2], [[0, 0.03], [0.1, 0.06], [0.9, 0.065], [1, 0.055]], ALLOY, 14);
    lathe(B, [-0.96, 0.495, 0.2], [-1.0, 0.505, 0.2], [[0, 0.05], [1, 0.03]], DARK, 12);
    // Front end: upside-down forks (gold lowers), clamps, clip-ons, mirrors, front fender.
    for (const sd of [1, -1]) {
      const top = [hx, hy + 0.08, sd * 0.085], bot = [fx, wr, sd * 0.085], mid = [lerp(top[0], bot[0], 0.5), lerp(top[1], bot[1], 0.5), sd * 0.085];
      lathe(B, top, mid, [[0, 0.03], [1, 0.03]], GOLD, 10);
      lathe(B, mid, [fx + 0.005, wr - 0.03, sd * 0.085], [[0, 0.022], [1, 0.022]], CHROME, 10);
      blob(B, [fx + 0.005, wr - 0.02, sd * 0.085], [0.035, 0.04, 0.025], BLACK, 8, 3, 4);
      pipe(B, [[hx - 0.01, barY, sd * 0.09], [hx - 0.08, barY - 0.02, sd * (barZ - 0.03)]], 0.014, BLACK, 6);
      lathe(B, [hx - 0.07, barY - 0.02, sd * (barZ - 0.06)], [hx - 0.09, barY - 0.025, sd * (barZ + 0.04)], [[0, 0.019], [1, 0.019]], RUBBER, 8);
      pipe(B, [[0.5, hy + 0.06, sd * 0.15], [0.45, 1.1, sd * 0.24]], 0.008, BLACK, 4);
      blob(B, [0.44, 1.125, sd * 0.25], [0.03, 0.03, 0.032], BLACK, 10, 2.5, 5);
      blob(B, [0.56, hy - 0.02, sd * 0.15], [0.035, 0.015, 0.012], AMBER, 6, 2, 3);
    }
    slab(B, [[hx - 0.06, hy + 0.06, -0.12], [hx + 0.05, hy + 0.06, -0.12], [hx + 0.05, hy + 0.06, 0.12], [hx - 0.06, hy + 0.06, 0.12]], [0, 1, 0], 0.025, ALLOY);
    mirrored(B, (sd) => Array.from({ length: 13 }, (_, i) => {
      const a = lerp(-0.1, 2.0, i / 12), r = wr + 0.05, x = fx + Math.cos(a) * r, y = wr + Math.sin(a) * r;
      return [[x, y, 0], [x, y, sd * 0.06], [x - Math.cos(a) * 0.02, y - Math.sin(a) * 0.02, sd * 0.075]];
    }), PAINT, (p) => [p[0] - fx, p[1] - wr, p[2]]);
    // Rearsets.
    for (const sd of [1, -1]) lathe(B, [pv[0] + 0.02, wr + 0.12, sd * 0.13], [pv[0] + 0.02, wr + 0.12, sd * 0.24], [[0, 0.014], [1, 0.014]], ALLOY, 6);
    // Own wheels (front and rear share one geometry).
    M.wheel = { position: [], normal: [], color: [], cls: [] };
    bikeWheel(M.wheel, wr, 'cast');
    return M;
  },
};
