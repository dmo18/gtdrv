// Ember 428: an American muscle coupe. Long flat hood, blunt nose with a
// wide black grille, short greenhouse, fastback into a short deck.
import { makeCar, design } from '../car.mjs';

export const P = design({
  flare: 0.085, hipRise: 0.03,
  hw: 0.96, waist: 0.004, axle: 1.36, wr: 0.36, archR: 0.415, lip: 0.02, p: 3.2,
  xs: [-1.95, 1.9],
  front: [2.27, 2.31, 2.37, 2.42, 2.42, 2.41, 2.4, 2.39], rear: [-2.28, -2.32, -2.38, -2.41, -2.41, -2.4, -2.39, -2.38],
  ws: [0.62, -0.08], bl: [-0.85, -1.75],
  belt: { cowl: 0.95, rise: 0.02, nose: 0.03, noseEnd: 2.35, tail: 0.02, tailLen: 0.4 },
  shoulderDrop: 0.12, bulgeDrop: 0.15,
  floor: { y: 0.19, front: 0.1, frontAt: [1.85, 2.3], rear: 0.1, rearAt: [-1.85, -2.3] },
  roof: { top: 1.37, crown: 0.05, peak: -0.45, len: 0.55, z: 0.63 },
  pillars: [[-0.66, -0.56]], seams: [0.6, -0.6], handles: [[-0.5, -0.36]],
  mirror: 0.5, seats: [[-0.45, -0.7, 0.8], [-1.25, -1.45, 0.78]],
  grille: { z: 0.74, bars: 2, chrome: false, top: 0.03 }, lamps: 'quad', scoop: 1.45, spoiler: 'lip', exhausts: 2, chromeWindow: false,
});
export function build() { return makeCar(P).parts; }
