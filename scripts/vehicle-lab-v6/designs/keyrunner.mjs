// Keyrunner: a low mid-size sports coupe. Long raked windshield, cabin set
// back, wide rounded haunches, fastback into a short tail with a full-width
// lamp bar and a lip spoiler, slim blade lamps, no B-pillar.
import { makeCar, design } from '../car.mjs';

export const CATEGORY = 'sports';
export const P = design({
  rear_: { lampH: 0.1, wrap: 0.12, bumper: true, diffuser: true }, sideVent: {}, skirt: true,
  fascia: { bumper: { width: 0.7 }, splitter: true }, liner: true,
  flare: 0.11, hipRise: 0.06,
  hw: 0.975, waist: 0.012, axle: 1.36, wr: 0.34, archR: 0.39, lip: 0.02, p: 2.5,
  xs: [-1.78, 1.75],
  front: [2.14, 2.19, 2.25, 2.285, 2.28, 2.26, 2.22, 2.2], rear: [-2.16, -2.2, -2.26, -2.29, -2.29, -2.28, -2.26, -2.25],
  ws: [0.72, -0.12], bl: [-0.7, -1.72],
  belt: { cowl: 0.85, rise: 0.05, nose: 0.12, noseEnd: 2.22, tail: 0.02, tailLen: 0.3 },
  shoulderDrop: 0.1, bulgeDrop: 0.15, rocker: 0.12,
  floor: { y: 0.15, front: 0.09, frontAt: [1.7, 2.2], rear: 0.12, rearAt: [-1.7, -2.2] },
  roof: { top: 1.225, crown: 0.05, peak: -0.4, len: 0.55, z: 0.58, zTaper: 0.04, edgeDrop: 0.05 },
  deck: [0.02, 0.035],
  pillars: [], seams: [0.7, -0.62], handles: [[-0.52, -0.4]],
  mirror: 0.58, seats: [[-0.5, -0.78, 0.7]], cabinFloor: 0.3,
  grille: { z: 0.4, bars: 0, chrome: false, top: 0.1 }, lamps: 'blade', lampH: 0.0, spoiler: 'lip', exhausts: 2, chromeWindow: false,
});
export function build() { return makeCar(P).parts; }
