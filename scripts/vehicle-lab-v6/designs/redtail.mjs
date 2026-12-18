// Redtail (the everyday muscle car, spec 'muscle'): a classic notchback
// muscle coupe. Long flat hood with a scoop, quad lamps in a chrome-framed
// grille, chrome window frames, a short upright back glass over a long deck
// with a ducktail and a full-width tail lamp bar.
import { makeCar, design } from '../car.mjs';

export const SPEC = 'muscle';
export const COLOR = 0xa31621;
export const CATEGORY = 'muscle';
export const P = design({
  rear_: { lampH: 0.12, trunkLine: true, bumper: true }, hoodBulge: { h: 0.04, w: 0.55, len: 1.0 },
  fascia: { bumper: { width: 0.6 } }, liner: true,
  flare: 0.065, hipRise: 0.04,
  hw: 0.96, waist: 0.004, axle: 1.36, wr: 0.36, archR: 0.415, lip: 0.022, p: 3.4,
  xs: [-1.95, 1.9],
  front: [2.3, 2.33, 2.37, 2.4, 2.4, 2.395, 2.39, 2.385], rear: [-2.3, -2.33, -2.37, -2.4, -2.4, -2.395, -2.39, -2.385],
  ws: [0.78, 0.0], bl: [-0.85, -1.68],
  belt: { cowl: 0.86, rise: 0.04, nose: 0.015, noseEnd: 2.35, tail: 0.0, tailLen: 0.4 },
  shoulderDrop: 0.1, bulgeDrop: 0.17, rocker: 0.14,
  floor: { y: 0.16, front: 0.12, frontAt: [1.85, 2.35], rear: 0.1, rearAt: [-1.85, -2.3] },
  roof: { top: 1.37, crown: 0.04, peak: -0.5, len: 0.6, z: 0.62, edgeDrop: 0.05 },
  deck: [0.035, 0.03],
  pillars: [[-0.72, -0.62]], seams: [0.78, -0.66], handles: [[-0.56, -0.42]],
  dlo: [-1.25, 0.78],
  mirror: 0.7, seats: [[-0.45, -0.7, 0.78], [-1.25, -1.45, 0.76]], cabinFloor: 0.36,
  grille: { z: 0.84, bars: 2, chrome: true, top: 0.035 }, lamps: 'quad', scoop: 1.4, spoiler: 'lip', exhausts: 2, chromeWindow: true, tailBar: true,
});
export function build() { return makeCar(P).parts; }
