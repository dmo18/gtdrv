// Motorcycle wheel for Craft Lab V6 bikes: the model's `wheel` part, one
// geometry drawn for both wheels (render/vehiclemesh.js instances it), axle
// along z, centred on the origin like bikemesh.js buildBikeWheel.
//   style 'wire': chrome rim, laced spokes, drum hub (street bike)
//   style 'cast': five split-spoke alloy, wide tyre, brake disc (sport bike)
import { CLS, mat, revolve, lathe, slab } from './kit.mjs';

const TYRE = mat(CLS.RUBBER, [0.035, 0.035, 0.04]), WALL = mat(CLS.RUBBER, [0.06, 0.06, 0.065]);
const CHROME = mat(CLS.CHROME, [0.82, 0.84, 0.88]), ALLOY = mat(CLS.ALLOY, [0.6, 0.62, 0.66]);
const BLACK = mat(CLS.TRIM, [0.06, 0.065, 0.07]), DISC = mat(CLS.ALLOY, [0.7, 0.71, 0.73]), GOLD = mat(CLS.ALLOY, [0.85, 0.62, 0.2]);

export function bikeWheel(part, wr, style = 'wire') {
  const tw = style === 'cast' ? 0.16 : 0.12, h = tw / 2, rr = wr * 0.7;
  // Tyre: rounded crown, bulged sidewalls, bead seated on the rim.
  revolve(part, [0, 0, 0], [[rr + 0.01, -h * 0.75], [wr - 0.035, -h], [wr - 0.008, -h * 0.75], [wr, -h * 0.3], [wr, h * 0.3], [wr - 0.008, h * 0.75], [wr - 0.035, h], [rr + 0.01, h * 0.75]], TYRE, 28);
  revolve(part, [0, 0, 0], [[wr - 0.05, -h - 0.002], [wr - 0.03, -h - 0.002], [wr - 0.03, -h + 0.004], [wr - 0.05, -h + 0.004]], WALL, 28);
  if (style === 'cast') {
    revolve(part, [0, 0, 0], [[rr - 0.025, -h * 0.8], [rr + 0.012, -h * 0.85], [rr + 0.012, h * 0.85], [rr - 0.025, h * 0.8]], BLACK, 28);
    revolve(part, [0, 0, 0], [[rr + 0.004, -h * 0.86], [rr + 0.013, -h * 0.86], [rr + 0.013, -h * 0.8], [rr + 0.004, -h * 0.8]], GOLD, 28);
    lathe(part, [0, 0, -0.06], [0, 0, 0.06], [[0, 0.05], [1, 0.05]], BLACK, 12);
    for (let k = 0; k < 5; k++) for (const o of [-0.09, 0.09]) {
      const a = (k / 5) * Math.PI * 2 + o, b = a + o * 0.6, c = Math.cos, s = Math.sin;
      slab(part, [[c(a) * 0.045, s(a) * 0.045, 0], [c(a + 0.25) * 0.045, s(a + 0.25) * 0.045, 0], [c(b + 0.05) * (rr - 0.02), s(b + 0.05) * (rr - 0.02), 0], [c(b - 0.05) * (rr - 0.02), s(b - 0.05) * (rr - 0.02), 0]], [0, 0, 1], 0.03, BLACK);
    }
    revolve(part, [0, 0, 0], [[0.07, -h - 0.004], [0.16, -h - 0.004], [0.16, -h + 0.002], [0.07, -h + 0.002]], DISC, 24);
  } else {
    revolve(part, [0, 0, 0], [[rr - 0.02, -h * 0.7], [rr + 0.012, -h * 0.85], [rr + 0.016, 0], [rr + 0.012, h * 0.85], [rr - 0.02, h * 0.7], [rr - 0.012, 0]], CHROME, 28);
    lathe(part, [0, 0, -0.07], [0, 0, 0.07], [[0, 0.04], [0.15, 0.075], [0.85, 0.075], [1, 0.04]], ALLOY, 16);
    for (let k = 0; k < 28; k++) {
      const side = k % 2 ? 1 : -1, a = (k / 28) * Math.PI * 2, t = a + side * 0.28;
      lathe(part, [Math.cos(a) * 0.06, Math.sin(a) * 0.06, side * 0.05], [Math.cos(t) * (rr - 0.018), Math.sin(t) * (rr - 0.018), side * 0.012], [[0, 0.0035], [1, 0.0035]], CHROME, 3, { caps: false });
    }
  }
}
