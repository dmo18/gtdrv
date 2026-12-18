// Pocket Coupe: a compact two-door hatch. Short overhangs, upright hatch
// glass, a small black grille between round-cornered lamps.
import { makeCar, design } from '../car.mjs';

export const P = design({
  flare: 0.05, hipRise: 0.015,
  hw: 0.88, waist: 0.008, axle: 1.35, wr: 0.32, archR: 0.37, p: 2.4,
  xs: [-2.02, 1.75],
  front: [2.15, 2.2, 2.26, 2.31, 2.305, 2.285, 2.25, 2.225], rear: [-2.2, -2.24, -2.29, -2.32, -2.32, -2.31, -2.3, -2.29],
  ws: [0.95, 0.15], bl: [-1.55, -2.0],
  belt: { cowl: 0.93, rise: 0.04, nose: 0.09, noseEnd: 2.22, tail: 0.03, tailLen: 0.25 },
  floor: { y: 0.18, front: 0.12, frontAt: [1.75, 2.2], rear: 0.12, rearAt: [-1.75, -2.25] },
  roof: { top: 1.42, crown: 0.06, peak: -0.55, len: 0.7, z: 0.62 },
  pillars: [[-0.6, -0.5]], seams: [0.96, -0.52], handles: [[-0.45, -0.3]],
  mirror: 0.82, seats: [[-0.35, -0.61, 0.84], [-1.25, -1.48, 0.8]],
  grille: { z: 0.42, bars: 2, chrome: false }, lamps: 'projector', chromeWindow: false, tailBar: false,
});
export function build() { return makeCar(P).parts; }
