// Keyrunner: a low mid-size sports coupe. Long raked windshield, cabin set
// back, fastback into a short tail with a full-width lamp bar, no B-pillar.
import { makeCar, design } from '../car.mjs';

export const P = design({
  flare: 0.085, hipRise: 0.03,
  hw: 0.965, axle: 1.36, wr: 0.34, archR: 0.395, lip: 0.022,
  xs: [-1.78, 1.75],
  front: [2.12, 2.17, 2.23, 2.275, 2.27, 2.25, 2.21, 2.19], rear: [-2.16, -2.2, -2.26, -2.29, -2.29, -2.28, -2.26, -2.25],
  ws: [0.62, -0.15], bl: [-0.75, -1.75],
  belt: { cowl: 0.86, rise: 0.05, nose: 0.17, noseEnd: 2.2, tail: 0.03, tailLen: 0.3 },
  shoulderDrop: 0.1, bulgeDrop: 0.14, rocker: 0.13,
  floor: { y: 0.15, front: 0.1, frontAt: [1.7, 2.15], rear: 0.12, rearAt: [-1.7, -2.2] },
  roof: { top: 1.215, crown: 0.05, peak: -0.45, len: 0.5, z: 0.6, edgeDrop: 0.05 },
  deck: [0.02, 0.03],
  pillars: [], seams: [0.6, -0.65], handles: [[-0.55, -0.42]],
  mirror: 0.5, seats: [[-0.55, -0.8, 0.7]], cabinFloor: 0.3,
  grille: { z: 0.36, bars: 0, chrome: false }, lamps: 'projector', spoiler: 'wing', exhausts: 2, chromeWindow: false,
});
export function build() { return makeCar(P).parts; }
