// Marlow (the compact sedan, spec 'compact'): a small four-door three-box.
// Short hood, tall glass, a rounded roof, a short notched trunk, slim lamps
// over a black grille, corner tail lamps, black window frames.
import { makeCar, design } from '../car.mjs';

export const SPEC = 'compact';
export const COLOR = 0xe0645a;
export const CATEGORY = 'compact';
export const P = design({
  rear_: { lampH: 0.12, wrap: 0.16, trunkLine: true, bumper: true },
  fascia: { bumper: { width: 0.56 }, fog: true }, liner: true,
  flare: 0.025, hipRise: 0.01,
  hw: 0.88, waist: 0.008, axle: 1.35, wr: 0.32, archR: 0.37, p: 2.6,
  xs: [-1.8, 1.75],
  front: [2.2, 2.24, 2.28, 2.31, 2.305, 2.29, 2.26, 2.24], rear: [-2.22, -2.26, -2.3, -2.315, -2.315, -2.305, -2.29, -2.28],
  ws: [0.93, 0.12], bl: [-1.02, -1.62],
  belt: { cowl: 0.86, rise: 0.035, nose: 0.08, noseEnd: 2.27, tail: 0.02, tailLen: 0.4 },
  shoulderDrop: 0.1, bulgeDrop: 0.15, rocker: 0.14,
  floor: { y: 0.18, front: 0.11, frontAt: [1.7, 2.25], rear: 0.12, rearAt: [-1.7, -2.25] },
  roof: { top: 1.43, crown: 0.06, peak: -0.45, len: 0.72, z: 0.6, zTaper: 0.02, edgeDrop: 0.055 },
  deck: [0.03, 0.03],
  pillars: [[-0.2, -0.1]], seams: [0.93, -0.15, -1.08], handles: [[0.1, 0.24], [-0.78, -0.64]],
  mirror: 0.8, seats: [[-0.32, -0.58, 0.82], [-1.18, -1.42, 0.8]], cabinFloor: 0.38,
  grille: { z: 0.44, bars: 2, chrome: false, top: 0.12 }, lamps: 'blade', chromeWindow: false, tailBar: false,
});
export function build() { return makeCar(P).parts; }
