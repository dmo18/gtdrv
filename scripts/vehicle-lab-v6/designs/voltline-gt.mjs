// Voltline GT: a modern muscle grand tourer. Long hood with a power dome,
// projector lamps over a black grille, a long fastback greenhouse that runs
// to the ducktail, wide haunches, no B-pillar, twin exhausts.
import { makeCar, design } from '../car.mjs';

export const CATEGORY = 'muscle';
export const P = design({
  rear_: { lampH: 0.11, wrap: 0.1, bumper: true, diffuser: true }, hoodBulge: { h: 0.035, w: 0.55, len: 1.0 }, sideVent: {},
  fascia: { bumper: { width: 0.66 }, fog: true, splitter: true }, liner: true,
  flare: 0.09, hipRise: 0.04,
  hw: 0.97, waist: 0.008, axle: 1.36, wr: 0.36, archR: 0.41, lip: 0.022, p: 3.0,
  xs: [-1.95, 1.95],
  front: [2.3, 2.34, 2.4, 2.44, 2.44, 2.43, 2.41, 2.39], rear: [-2.3, -2.34, -2.4, -2.43, -2.43, -2.42, -2.41, -2.4],
  ws: [0.74, -0.08], bl: [-0.8, -1.9],
  belt: { cowl: 0.88, rise: 0.04, nose: 0.06, noseEnd: 2.38, tail: 0.01, tailLen: 0.3 },
  shoulderDrop: 0.105, bulgeDrop: 0.16, rocker: 0.13,
  floor: { y: 0.17, front: 0.1, frontAt: [1.85, 2.35], rear: 0.1, rearAt: [-1.9, -2.35] },
  roof: { top: 1.31, crown: 0.045, peak: -0.4, len: 0.62, z: 0.6, zTaper: 0.03, edgeDrop: 0.055 },
  deck: [0.03, 0.035],
  pillars: [], seams: [0.74, -0.6], handles: [[-0.5, -0.38]],
  dlo: [-1.3, 0.74],
  mirror: 0.62, seats: [[-0.45, -0.7, 0.76], [-1.25, -1.45, 0.74]], cabinFloor: 0.34,
  grille: { z: 0.62, bars: 2, chrome: false, top: 0.12 }, lamps: 'projector', scoop: 1.35, spoiler: 'lip', exhausts: 2, chromeWindow: false,
});
export function build() { return makeCar(P).parts; }
