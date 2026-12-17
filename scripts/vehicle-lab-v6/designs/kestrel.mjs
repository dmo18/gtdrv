// Kestrel (the everyday sports car, spec 'sports'): a low wide coupe. Long
// raked windshield, cabin set back, wide haunches, a fastback into a short
// tail with a full-width lamp bar and a lip spoiler, oval projector lamps.
import { makeCar, design } from '../car.mjs';

export const SPEC = 'sports';
export const COLOR = 0xe8b60f;
export const CATEGORY = 'sports';
export const P = design({
  rear_: { lampH: 0.1, wrap: 0.1, bumper: true, diffuser: true }, hoodBulge: { h: 0.025, w: 0.5, len: 0.9 }, sideVent: {}, skirt: true,
  fascia: { bumper: { width: 0.7 }, splitter: true }, liner: true,
  flare: 0.07, hipRise: 0.055,
  hw: 0.965, waist: 0.012, axle: 1.36, wr: 0.34, archR: 0.39, lip: 0.02, p: 2.3,
  xs: [-1.76, 1.72],
  front: [2.13, 2.18, 2.24, 2.275, 2.27, 2.25, 2.21, 2.19], rear: [-2.17, -2.21, -2.26, -2.28, -2.28, -2.27, -2.255, -2.245],
  ws: [1.08, 0.22], bl: [-0.5, -1.6],
  belt: { cowl: 0.78, rise: 0.06, nose: 0.16, noseEnd: 2.22, tail: 0.02, tailLen: 0.3 },
  shoulderDrop: 0.09, bulgeDrop: 0.17, rocker: 0.12,
  floor: { y: 0.14, front: 0.09, frontAt: [1.7, 2.2], rear: 0.12, rearAt: [-1.7, -2.2] },
  roof: { top: 1.21, crown: 0.06, peak: -0.1, len: 0.55, z: 0.58, zTaper: 0.04, edgeDrop: 0.05 },
  deck: [0.02, 0.03],
  pillars: [], seams: [1.06, -0.3], handles: [[-0.2, -0.08]],
  mirror: 1.0, seats: [[-0.1, -0.38, 0.66]], cabinFloor: 0.3,
  grille: { z: 0.42, bars: 0, chrome: false, top: 0.1 }, lamps: 'projector', spoiler: 'lip', exhausts: 2, chromeWindow: false, tailBar: true,
});
export function build() { return makeCar(P).parts; }
