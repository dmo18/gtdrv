// Tern roadster: a naked street bike body for the game's streetbike (V6).
// Wheels, headlight and tail lamp glow, rider and contact shadow stay the
// game's own (render/bikemesh.js), so every mount point below follows
// bikemesh.js buildBike: axles at x = +-wb/2, bars, seat and tank positions.
import { newModel, CLS, mat, lathe, blob, pipe, surface, mirrored, slab, loftX, smooth, lerp } from '../kit.mjs';
import { bikeWheel } from '../bikewheel.mjs';

const PAINT = mat(CLS.PAINT, [1, 1, 1]), BLACK = mat(CLS.TRIM, [0.04, 0.045, 0.05]), SEAT = mat(CLS.RUBBER, [0.05, 0.05, 0.055]);
const STITCH = mat(CLS.TRIM, [0.2, 0.2, 0.22]), CHROME = mat(CLS.CHROME, [0.8, 0.82, 0.86]), ALLOY = mat(CLS.ALLOY, [0.62, 0.64, 0.68]);
const ENGINE = mat(CLS.TRIM, [0.16, 0.17, 0.19]), FIN = mat(CLS.ALLOY, [0.45, 0.47, 0.5]), FRAME = mat(CLS.TRIM, [0.1, 0.105, 0.115]);
const STRIPE = mat(CLS.LIVERY, [0.95, 0.94, 0.9]), PLATE = mat(CLS.PLATE, [0.92, 0.92, 0.88]), RUBBER = mat(CLS.RUBBER, [0.03, 0.03, 0.035]);
const SPRING = mat(CLS.LIVERY, [0.85, 0.2, 0.12]), AMBER = mat(CLS.GLOW, [1, 0.55, 0.1]);

export default {
  spec: 'streetbike', kind: 'bike', label: 'Tern Roadster',
  make() {
    const M = newModel(), B = M.body;
    const wb = 1.48, wr = 0.31, H = 1.12, fx = wb / 2, rx = -wb / 2;
    const hx = fx - 0.26, hy = H * 0.84, barY = hy + 0.1, barZ = 0.33;
    const seatY = H * 0.7, pv = [rx + 0.44, wr + 0.06];
    const ex = (hx + pv[0]) / 2 + 0.02, ey = wr + 0.17;

    // Fuel tank: a sculpted loft with knee recesses and a flat-topped crown.
    const t0 = -0.1, t1 = 0.47;
    const tank = (x) => {
      const u = (x - t0) / (t1 - t0);
      const end = Math.sqrt(Math.max(0, 1 - ((u - 0.5) / 0.5) ** 6));
      return { y: lerp(seatY + 0.04, hy - 0.02, u) , w: (0.15 + 0.05 * Math.sin(Math.PI * Math.min(1, u * 1.15)) - 0.03 * smooth(0.7, 0.15, u) * 0) * end, up: (0.1 + 0.06 * Math.sin(Math.PI * u * 0.9)) * end, down: 0.07 * end, p: 3 };
    };
    const txs = Array.from({ length: 11 }, (_, i) => lerp(t0, t1, i / 10));
    loftX(B, txs, tank, PAINT, 12);
    // Tank stripe: a thin band hugging the upper flank.
    for (const sd of [1, -1]) surface(B, txs.slice(1, 10).map((x) => { const s = tank(x); return [[x, s.y + s.up * 0.55, sd * (s.w * 0.86 + 0.004)], [x, s.y + s.up * 0.35, sd * (s.w * 0.95 + 0.004)]]; }), STRIPE, [0, 0.3, sd]);
    blob(B, [0.12, tank(0.12).y + tank(0.12).up + 0.003, 0], [0.05, 0.012, 0.05], CHROME, 12, 2, 4);

    // Seat: stepped two-up saddle with a stitched seam, then the tail cowl.
    const sxs = Array.from({ length: 9 }, (_, i) => lerp(-0.74, -0.06, i / 8));
    const seat = (x) => {
      const rider = smooth(-0.34, -0.42, x), end = Math.sqrt(Math.max(0, 1 - ((x + 0.4) / 0.34) ** 8));
      return { y: seatY + 0.03 + 0.05 * rider + 0.02 * smooth(-0.15, -0.06, x), w: (0.13 + 0.02 * smooth(-0.06, -0.3, x) - 0.03 * rider) * end, up: 0.05 * end, down: 0.04 * end, p: 3.2 };
    };
    loftX(B, sxs, seat, SEAT, 10);
    for (const sd of [1, -1]) surface(B, sxs.slice(1, 8).map((x) => { const s = seat(x); return [[x, s.y + 0.012, sd * (s.w + 0.002)], [x, s.y + 0.004, sd * (s.w + 0.003)]]; }), STITCH, [0, 0, sd]);
    const cxs = Array.from({ length: 6 }, (_, i) => lerp(-0.95, -0.55, i / 5));
    const cowl = (x) => { const u = (x + 0.95) / 0.4; return { y: seatY + 0.02 + 0.03 * u, w: 0.06 + 0.08 * u ** 0.8, up: 0.05 + 0.03 * u, down: 0.05 + 0.03 * u, p: 3.5 }; };
    loftX(B, cxs, cowl, PAINT, 10);
    // Side covers under the seat with a tucked bottom edge.
    for (const sd of [1, -1]) blob(B, [-0.25, seatY - 0.1, sd * 0.13], [0.17, 0.075, 0.03], PAINT, 10, 3.5, 4);

    // Frame: steering head, twin spars to the pivot, rear subframe.
    lathe(B, [hx - 0.04, hy - 0.14, 0], [hx + 0.02, hy + 0.08, 0], [[0, 0.04], [1, 0.04]], FRAME, 10);
    for (const sd of [1, -1]) {
      pipe(B, [[hx - 0.02, hy - 0.02, sd * 0.05], [0.18, seatY - 0.02, sd * 0.11], [-0.12, seatY - 0.04, sd * 0.11], [pv[0] + 0.06, pv[1] + 0.12, sd * 0.11]], 0.022, FRAME, 6);
      pipe(B, [[hx - 0.04, hy - 0.1, sd * 0.04], [0.32, ey + 0.02, sd * 0.1], [0.24, wr + 0.04, sd * 0.1]], 0.02, FRAME, 6);
      pipe(B, [[-0.12, seatY - 0.04, sd * 0.11], [-0.75, seatY + 0.0, sd * 0.07]], 0.016, FRAME, 6);
      pipe(B, [[pv[0] + 0.04, pv[1] + 0.1, sd * 0.11], [-0.6, seatY - 0.02, sd * 0.08]], 0.014, FRAME, 6);
    }
    // Engine: crankcase, finned cylinders tilted forward, cam cover, side covers.
    blob(B, [ex - 0.02, wr + 0.06, 0], [0.24, 0.13, 0.15], ENGINE, 10, 3.2, 6, { ymin: 0.255 });
    blob(B, [ex - 0.04, 0.255 + 0.03, 0], [0.16, 0.03, 0.1], ALLOY, 8, 3, 3);
    const tilt = 0.32, cyl = [ex + 0.03, wr + 0.17];
    // Finned cylinder block: one lathe whose radius alternates fin / gap.
    const top = [cyl[0] + Math.sin(tilt) * 0.25, cyl[1] + 0.25, 0], fins = [];
    for (let k = 0; k <= 12; k++) fins.push([k / 12, k % 2 ? 0.09 : 0.115 - 0.003 * k]);
    lathe(B, [cyl[0], cyl[1], 0], top, fins, FIN, 10, { sx: 0.95, sy: 1.4, flatShade: false });
    const head = [cyl[0] + Math.sin(tilt) * 0.27, cyl[1] + 0.27, 0];
    blob(B, head, [0.1, 0.045, 0.15], ALLOY, 10, 4, 4);
    for (const sd of [1, -1]) {
      lathe(B, [ex - 0.08, wr + 0.08, sd * 0.15], [ex - 0.08, wr + 0.08, sd * 0.19], [[0, 0.12], [0.6, 0.115], [1, 0.09]], sd > 0 ? ALLOY : ENGINE, 12);
      lathe(B, [ex + 0.08, wr + 0.12, sd * 0.15], [ex + 0.08, wr + 0.12, sd * 0.175], [[0, 0.06], [1, 0.05]], CHROME, 8);
    }
    // Exhaust: twin headers sweeping under the engine into one upswept silencer (right side).
    for (const z of [0.05, -0.05]) pipe(B, [[head[0] + 0.07, head[1] - 0.06, z], [hx - 0.02, wr + 0.12, z * 1.6], [ex + 0.12, 0.29, z * 2.2 + 0.06], [ex - 0.2, 0.3, 0.17]], 0.022, CHROME, 6);
    lathe(B, [ex - 0.2, 0.3, 0.18], [-0.55, 0.4, 0.2], [[0, 0.03], [0.2, 0.05], [1, 0.055]], CHROME, 10, { caps: false });
    lathe(B, [-0.55, 0.4, 0.2], [-1.03, 0.47, 0.2], [[0, 0.055], [0.05, 0.06], [0.9, 0.06], [1, 0.05]], CHROME, 10);
    lathe(B, [-1.0, 0.465, 0.2], [-1.035, 0.47, 0.2], [[0, 0.045], [1, 0.03]], BLACK, 12);
    // Swingarm, chain run, twin shocks with red springs.
    for (const sd of [1, -1]) {
      lathe(B, [pv[0], pv[1], sd * 0.1], [rx, wr, sd * 0.09], [[0, 0.03], [0.5, 0.035], [1, 0.025]], ALLOY, 8, { sx: 1, sy: 1.5 });
      const sTop = [-0.66, seatY - 0.04, sd * 0.11], sBot = [rx + 0.06, wr + 0.03, sd * 0.11];
      lathe(B, sBot, sTop, [[0, 0.02], [1, 0.02]], CHROME, 5);
      const ring = [];
      for (let k = 0; k <= 8; k++) ring.push([k / 8 * 0.7 + 0.15, k % 2 ? 0.026 : 0.036]);
      lathe(B, sBot, sTop, ring, SPRING, 5);
    }
    pipe(B, [[pv[0] + 0.05, wr + 0.02, 0.14], [rx, wr + 0.06, 0.13]], 0.012, BLACK, 5);
    blob(B, [(pv[0] + rx) / 2, wr + 0.08, 0.135], [0.26, 0.022, 0.012], BLACK, 10, 4, 3);

    // Front: forks with alloy lowers, clamps, round headlamp shell, gauge, bars, mirrors.
    for (const sd of [1, -1]) {
      const top = [hx, hy + 0.06, sd * 0.09], bot = [fx, wr, sd * 0.09];
      lathe(B, top, [lerp(top[0], bot[0], 0.55), lerp(top[1], bot[1], 0.55), sd * 0.09], [[0, 0.022], [1, 0.022]], CHROME, 8);
      lathe(B, [lerp(top[0], bot[0], 0.5), lerp(top[1], bot[1], 0.5), sd * 0.09], [fx + 0.01, wr - 0.04, sd * 0.09], [[0, 0.03], [0.1, 0.033], [1, 0.03]], ALLOY, 8);
      blob(B, [fx + 0.01, wr - 0.02, sd * 0.09], [0.035, 0.04, 0.03], ALLOY, 6, 3, 3);
    }
    slab(B, [[hx - 0.06, hy + 0.04, -0.13], [hx + 0.06, hy + 0.04, -0.13], [hx + 0.06, hy + 0.04, 0.13], [hx - 0.06, hy + 0.04, 0.13]], [0, 1, 0], 0.03, ALLOY);
    slab(B, [[hx - 0.03, hy - 0.08, -0.12], [hx + 0.07, hy - 0.08, -0.12], [hx + 0.07, hy - 0.08, 0.12], [hx - 0.03, hy - 0.08, 0.12]], [0, 1, 0], 0.025, ALLOY);
    lathe(B, [hx + 0.02, hy - 0.02, 0], [hx + 0.13, hy - 0.02, 0], [[0, 0.06], [0.5, 0.095], [1, 0.1]], CHROME, 18, { caps: false });
    lathe(B, [hx + 0.125, hy - 0.02, 0], [hx + 0.135, hy - 0.02, 0], [[0, 0.104], [1, 0.1]], CHROME, 18);
    lathe(B, [hx + 0.02, hy + 0.1, 0], [hx - 0.02, hy + 0.14, 0], [[0, 0.04], [1, 0.036]], BLACK, 12);
    for (const sd of [1, -1]) {
      blob(B, [hx + 0.1, hy - 0.1, sd * 0.15], [0.035, 0.022, 0.022], AMBER, 6, 2, 3);
      pipe(B, [[hx, barY - 0.02, sd * 0.06], [hx - 0.02, barY, sd * 0.18], [hx - 0.06, barY + 0.05, sd * (barZ - 0.06)]], 0.014, BLACK, 6);
      lathe(B, [hx - 0.06, barY + 0.05, sd * (barZ - 0.08)], [hx - 0.065, barY + 0.05, sd * (barZ + 0.02)], [[0, 0.02], [1, 0.02]], RUBBER, 8);
      pipe(B, [[hx - 0.04, barY + 0.05, sd * (barZ - 0.1)], [hx - 0.1, barY + 0.02, sd * (barZ - 0.02)]], 0.006, ALLOY, 4);
      pipe(B, [[hx - 0.04, barY + 0.05, sd * (barZ - 0.12)], [hx - 0.06, barY + 0.15, sd * (barZ - 0.03)]], 0.007, BLACK, 4);
      blob(B, [hx - 0.06, 1.2, sd * 0.352], [0.03, 0.046, 0.06], BLACK, 6, 2.5, 3);
    }
    // Front and rear fenders (painted arcs) and the plate hugger.
    const arc = (cx, cy, r, a0, a1, w, n, m) => mirrored(B, (sd) => Array.from({ length: n + 1 }, (_, i) => {
      const a = lerp(a0, a1, i / n), x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      return [[x, y, 0], [x, y, sd * w * 0.8], [x - Math.cos(a) * 0.02, y - Math.sin(a) * 0.02, sd * w]];
    }), m, (p) => [p[0] - cx, p[1] - cy, p[2]]);
    arc(fx, wr, 0.355, -0.08, 2.2, 0.08, 9, PAINT);
    arc(rx, wr, 0.36, 1.1, 3.3, 0.09, 8, BLACK);
    slab(B, [[-0.96, seatY - 0.1, -0.1], [-0.92, seatY - 0.1, 0.1], [-0.96, seatY - 0.24, 0.1], [-1.0, seatY - 0.24, -0.1]], [1, 0, 0], 0.01, PLATE);
    for (const sd of [1, -1]) blob(B, [-0.95, seatY - 0.04, sd * 0.11], [0.03, 0.02, 0.02], AMBER, 6, 2, 3);
    // Footpegs, gear lever, side stand.
    for (const sd of [1, -1]) {
      lathe(B, [pv[0] + 0.12, wr + 0.02, sd * 0.13], [pv[0] + 0.12, wr + 0.02, sd * 0.25], [[0, 0.016], [1, 0.016]], RUBBER, 6);
      lathe(B, [-0.5, wr + 0.08, sd * 0.12], [-0.5, wr + 0.08, sd * 0.22], [[0, 0.013], [1, 0.013]], ALLOY, 6);
    }
    pipe(B, [[pv[0] + 0.05, 0.28, -0.12], [pv[0] - 0.05, 0.26, -0.2]], 0.012, FRAME, 5);
    // Own wheels (front and rear share one geometry).
    M.wheel = { position: [], normal: [], color: [], cls: [] };
    bikeWheel(M.wheel, wr, 'wire');
    return M;
  },
};
