// Gator Copter: a light utility helicopter airframe for the game's heli
// (V6). Main and tail rotors, mast head and strobe stay the game's own rig
// parts (render/aircraftmesh.js), so the mast top, tail rotor side and
// boom end follow the donor's positions.
import { newModel, CLS, mat, lathe, blob, pipe, slab, loftX, loftPatch, smooth, lerp } from '../kit.mjs';

const PAINT = mat(CLS.PAINT, [1, 1, 1]), DARK = mat(CLS.TRIM, [0.07, 0.075, 0.085]), STRIPE = mat(CLS.LIVERY, [0.08, 0.08, 0.09]);
const GLASS = mat(CLS.GLASS, [0.1, 0.15, 0.18]), ALLOY = mat(CLS.ALLOY, [0.6, 0.62, 0.66]);
const SKID = mat(CLS.ALLOY, [0.35, 0.37, 0.4]), RED = mat(CLS.GLOW, [0.95, 0.1, 0.05]), GREEN = mat(CLS.GLOW, [0.1, 0.9, 0.3]), WHITE = mat(CLS.GLOW, [1, 0.97, 0.9]);
const VENT = mat(CLS.TRIM, [0.03, 0.03, 0.035]);

export default {
  spec: 'heli', kind: 'heli', label: 'Gator Copter',
  make() {
    const M = newModel(), B = M.body;
    const nose = 2.32, aft = -2.1;
    // Cabin pod: rounded nose, deep cabin, tapering into the boom root.
    const pod = (x) => {
      const u = (x - aft) / (nose - aft);
      const front = Math.sqrt(Math.max(0, 1 - Math.max(0, (u - 0.62) / 0.38) ** 2.4));
      const back = 0.35 + 0.65 * smooth(0, 0.42, u);
      return { y: lerp(1.62, 1.42, smooth(0.2, 0.7, u)) - 0.18 * smooth(0.75, 1, u), w: 0.84 * front * back, up: lerp(0.32, 0.78, smooth(0.05, 0.4, u)) * (0.4 + 0.6 * front), down: lerp(0.3, 0.68, smooth(0.05, 0.4, u)) * front, p: 2.4 };
    };
    const xs = Array.from({ length: 29 }, (_, i) => lerp(aft, nose, (i / 28) ** 0.9));
    // Solid aft cabin; forward of the door pillar only the lower shell is
    // solid and the upper half is a see-through bubble over a real cockpit.
    const xg = 0.38;
    loftX(B, [...xs.filter((x) => x < xg), xg], pod, PAINT, 24, {});
    const gx = [xg, ...xs.filter((x) => x > xg)];
    loftPatch(B, gx, pod, Math.PI + 0.25, 2 * Math.PI - 0.25, PAINT, 14, 1);
    loftPatch(M.glass, gx, pod, -0.25, Math.PI + 0.25, GLASS, 20, 1.0);
    // Cockpit: floor, instrument panel, two seats with headrests, sticks.
    const fl = (x) => pod(x).y - pod(x).down * 0.55;
    slab(B, [[xg, fl(xg), -0.72], [2.0, fl(2.0), -0.45], [2.0, fl(2.0), 0.45], [xg, fl(xg), 0.72]], [0, 1, 0], 0.03, DARK);
    blob(B, [1.62, fl(1.62) + 0.42, 0], [0.18, 0.1, 0.55], DARK, 12, 3, 5);
    for (const sd of [1, -1]) {
      blob(B, [0.75, fl(0.75) + 0.2, sd * 0.38], [0.25, 0.08, 0.24], DARK, 10, 3.5, 5);
      blob(B, [0.55, fl(0.55) + 0.55, sd * 0.38], [0.07, 0.32, 0.22], DARK, 10, 3.5, 5);
      blob(B, [0.55, fl(0.55) + 0.95, sd * 0.38], [0.06, 0.09, 0.13], DARK, 8, 3, 4);
      pipe(B, [[1.15, fl(1.15), sd * 0.38], [1.05, fl(1.15) + 0.45, sd * 0.38]], 0.018, DARK, 5);
    }
    // Frame bar down the canopy centre and door pillars.
    loftPatch(B, gx, pod, Math.PI / 2 - 0.04, Math.PI / 2 + 0.04, DARK, 2, 1.012);
    for (const x of [0.38, 1.35]) for (const sd of [1, -1]) {
      const s = pod(x);
      pipe(B, [[x, s.y - s.down * 0.15, sd * s.w * 1.01], [x - 0.08, s.y + s.up * 0.8, sd * s.w * 0.62]], 0.035, DARK, 6);
    }
    // Belly stripe and a cheat line along the cabin.
    loftPatch(B, xs.filter((x) => x > -1.6 && x < 2.1), pod, -0.55, -0.4, STRIPE, 2, 1.006, null);
    loftPatch(B, xs.filter((x) => x > -1.6 && x < 2.1), pod, Math.PI + 0.4, Math.PI + 0.55, STRIPE, 2, 1.006, null);
    // Rear cabin side windows and door seams.
    for (const sd of [1, -1]) {
      const s = pod(-0.55);
      const z = sd * (s.w * 0.985 + 0.012);
      slab(M.glass, [[-0.05, s.y + 0.42, z], [-0.95, s.y + 0.36, z], [-0.95, s.y - 0.02, z], [-0.05, s.y - 0.02, z]], [0, 0, 1], 0.01, GLASS);
      lathe(B, [-0.5, pod(-0.5).y + 0.1, sd * pod(-0.5).w * 1.0], [-0.36, pod(-0.5).y + 0.1, sd * pod(-0.5).w * 1.0], [[0, 0.018], [1, 0.018]], ALLOY, 6);
    }
    // Engine deck, intakes, exhaust and the mast fairing up to the rotor head.
    loftX(B, Array.from({ length: 13 }, (_, i) => lerp(-2.0, 0.55, i / 12)), (x) => { const u = (x + 2.0) / 2.55, e = Math.sqrt(Math.max(0, 1 - ((u - 0.5) / 0.5) ** 4)); return { y: 2.18, w: 0.46 * e, up: 0.3 * e, down: 0.12 * e, p: 3 }; }, PAINT, 16);
    for (const sd of [1, -1]) {
      blob(B, [0.1, 2.28, sd * 0.4], [0.18, 0.12, 0.08], VENT, 10, 3, 5);
      lathe(B, [-1.55, 2.25, sd * 0.3], [-2.05, 2.2, sd * 0.42], [[0, 0.1], [1, 0.11]], DARK, 10, { caps: false });
    }
    lathe(B, [-0.12, 2.4, 0], [-0.1, 2.82, 0], [[0, 0.2], [0.6, 0.12], [1, 0.09]], ALLOY, 12);
    blob(B, [-0.6, 2.53, 0], [0.4, 0.06, 0.22], DARK, 10, 3, 4);
    // Tail boom, stabiliser with end plates, fin and tail rotor gearbox.
    lathe(B, [aft + 0.15, 1.72, 0], [-6.0, 1.86, 0], [[0, 0.38], [0.15, 0.3], [1, 0.11]], PAINT, 16, { sy: 1.15 });
    for (const sd of [1, -1]) {
      slab(B, [[-4.7, 1.8, sd * 0.1], [-5.1, 1.8, sd * 0.1], [-5.15, 1.8, sd * 0.78], [-4.85, 1.8, sd * 0.78]], [0, 1, 0], 0.035, PAINT);
      slab(B, [[-4.82, 1.62, sd * 0.79], [-5.18, 1.62, sd * 0.79], [-5.2, 2.02, sd * 0.79], [-4.95, 2.0, sd * 0.79]], [0, 0, 1], 0.03, DARK);
    }
    slab(B, [[-5.55, 1.78, 0], [-6.05, 1.8, 0], [-6.4, 2.72, 0], [-6.12, 2.74, 0]], [0, 0, 1], 0.07, PAINT);
    slab(B, [[-5.6, 1.74, 0], [-6.05, 1.76, 0], [-6.25, 1.3, 0], [-6.0, 1.3, 0]], [0, 0, 1], 0.05, DARK);
    blob(B, [-5.72, 1.86, 0.08], [0.12, 0.1, 0.07], ALLOY, 10, 2.5, 5);
    lathe(B, [-5.72, 1.86, 0.08], [-5.72, 1.86, 0.15], [[0, 0.05], [1, 0.04]], ALLOY, 8);
    // Skids: tubes with upturned toes on two curved cross tubes.
    for (const sd of [1, -1]) {
      const z = sd * 0.995;
      pipe(B, [[-1.7, 0.03, z], [1.2, 0.03, z], [1.45, 0.1, z], [1.58, 0.24, z]], 0.028, SKID, 8);
      for (const x of [-1.05, 0.75]) pipe(B, [[x, 0.03, z], [x, 0.4, sd * 0.85], [x + 0.02, 0.78, sd * 0.55]], 0.035, SKID, 8);
      slab(B, [[-0.3, 0.42, sd * 0.86], [0.2, 0.42, sd * 0.86], [0.2, 0.42, sd * 0.98], [-0.3, 0.42, sd * 0.98]], [0, 1, 0], 0.03, DARK);
    }
    // Lights: nav lights, landing lamp, tail light, belly beacon.
    blob(M.lamps, [0.2, 1.58, pod(0.2).w + 0.02], [0.05, 0.04, 0.03], GREEN, 8, 2, 4);
    blob(M.lamps, [0.2, 1.58, -pod(0.2).w - 0.02], [0.05, 0.04, 0.03], RED, 8, 2, 4);
    blob(M.lamps, [2.05, 0.86, 0], [0.06, 0.05, 0.08], WHITE, 8, 2, 4);
    blob(M.lamps, [-6.38, 2.0, 0], [0.04, 0.05, 0.04], WHITE, 8, 2, 4);
    blob(M.lamps, [-0.4, 0.78, 0], [0.07, 0.05, 0.07], RED, 8, 2, 4);
    // Antenna and pitot.
    pipe(B, [[1.6, 2.0, 0.0], [1.9, 2.12, 0]], 0.012, DARK, 4);
    return M;
  },
};
