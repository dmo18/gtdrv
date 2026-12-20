// Ember 428: an American muscle coupe. Long flat hood with a scoop, upright
// nose with quad lamps in a wide black grille, a wedge belt kicking up over
// strong rear haunches, a long fastback C-pillar into a short ducktail deck.
import { makeCar, design } from '../car.mjs';

export const CATEGORY = 'muscle';
export const P = design({
  rear_: { lampH: 0.12, bumper: true, diffuser: true }, hoodBulge: { h: 0.04, w: 0.5, len: 1.1 }, skirt: true,
  fascia: { bumper: { width: 0.66 }, splitter: true }, liner: true,
  flare: 0.095, hipRise: 0.045,
  hw: 0.97, waist: 0.004, axle: 1.36, wr: 0.36, archR: 0.415, lip: 0.022, p: 3.4,
  xs: [-1.95, 1.9],
  front: [2.29, 2.33, 2.39, 2.43, 2.43, 2.42, 2.41, 2.4], rear: [-2.28, -2.32, -2.38, -2.41, -2.41, -2.4, -2.39, -2.38],
  ws: [0.72, -0.02], bl: [-0.92, -1.9],
  belt: { cowl: 0.9, rise: 0.045, nose: 0.02, noseEnd: 2.35, tail: 0.0, tailLen: 0.4 },
  shoulderDrop: 0.1, bulgeDrop: 0.17, rocker: 0.14,
  floor: { y: 0.16, front: 0.12, frontAt: [1.85, 2.35], rear: 0.1, rearAt: [-1.85, -2.3] },
  roof: { top: 1.36, crown: 0.045, peak: -0.45, len: 0.68, z: 0.62, edgeDrop: 0.055 },
  deck: [0.035, 0.03],
  pillars: [[-0.72, -0.62]], seams: [0.7, -0.66], handles: [[-0.56, -0.42]],
  dlo: [-1.35, 0.72],
  mirror: 0.6, seats: [[-0.45, -0.7, 0.78], [-1.25, -1.45, 0.76]], cabinFloor: 0.36,
  grille: { z: 0.84, bars: 1, chrome: false, top: 0.035 }, lamps: 'quad', scoop: 1.4, spoiler: 'lip', exhausts: 2, chromeWindow: false,
});
export function build() { return makeCar(P).parts; }
