// Brigham (the everyday full-size sedan, spec 'sedan'; the taxi and police
// share its body in production): a conservative three-box sedan on the
// Baywood Grand chassis. More upright glass, a squared roof, a notched trunk,
// a tall chrome grille between wide wraparound lamps, corner tail lamps.
import { makeCar, design } from '../car.mjs';

export const SPEC = 'sedan';
export const COLOR = 0x4a8fd0;
export const CATEGORY = 'sedan';
export const P = design({
  rear_: { lampH: 0.13, wrap: 0.2, trunkLine: true, bumper: true },
  fascia: { bumper: { width: 0.62 }, fog: true }, liner: true,
  side: { tuck: 0.08, bulge: 0.025, under: { h: 0.06, depth: 0.022 }, line: { y: 0.5, depth: 0.013, rise: 0.07 } },
  p: 2.9, flare: 0.045, hipRise: 0.035, waist: 0.022, shoulderDrop: 0.11, bulgeDrop: 0.2,
  front: [2.42, 2.46, 2.52, 2.56, 2.555, 2.54, 2.51, 2.49], rear: [-2.46, -2.5, -2.56, -2.585, -2.585, -2.575, -2.565, -2.555],
  ws: [0.9, 0.18], bl: [-1.02, -1.55],
  belt: { cowl: 0.99, rise: 0.02, nose: 0.07, noseEnd: 2.5, tail: 0.02, tailLen: 0.5 },
  roof: { top: 1.47, crown: 0.06, peak: -0.42, len: 0.75, z: 0.66, zTaper: 0.015, edgeDrop: 0.055 },
  deck: [0.03, 0.035],
  pillars: [[-0.14, -0.04]], seams: [0.92, -0.09, -1.08], handles: [[0.14, 0.3], [-0.76, -0.6]],
  mirror: 0.78, seats: [[-0.28, -0.54, 0.85], [-1.2, -1.45, 0.82]],
  grille: { z: 0.5, bars: 3, chrome: true, top: 0.12 }, lamps: 'blade', lampH: 0.03, tailBar: false,
});
export function build() { return makeCar(P).parts; }
