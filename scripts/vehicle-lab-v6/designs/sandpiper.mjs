// Sandpiper (production spec crossover): a mid-size crossover. Car-like
// nose with projector lamps joined by a light bar, a raked hatch, a
// tapering roof and black arch cladding.
import { makeCar, design } from '../car.mjs';
import { P as CAUSEWAY } from './causeway-xl.mjs';

export const SPEC = 'crossover';
export const P = design({
  flare: 0.05, hipRise: 0.02,
  hw: 0.94, waist: 0.008, axle: 1.375, wr: 0.37, archR: 0.415, lip: 0.022, p: 3.1,
  xs: [-2.15, 1.78],
  front: [2.24, 2.29, 2.34, 2.37, 2.37, 2.36, 2.32, 2.29], rear: [-2.29, -2.33, -2.36, -2.375, -2.375, -2.37, -2.36, -2.35],
  ws: [1.1, 0.44], bl: [-1.62, -2.12], dlo: null,
  belt: { cowl: 1.0, rise: 0.04, nose: 0.07, noseEnd: 2.3, tail: 0.03, tailLen: 0.3 },
  shoulderDrop: 0.11, bulgeDrop: 0.18, rocker: 0.16,
  floor: { y: 0.27, front: 0.08, frontAt: [1.75, 2.3], rear: 0.08, rearAt: [-1.95, -2.35] },
  roof: { top: 1.7, crown: 0.04, peak: -0.45, len: 1.25, z: 0.74, zTaper: 0.03, edgeDrop: 0.05 },
  deck: [0.03, 0.015],
  pillars: [[-0.14, -0.04], [-1.2, -1.08]], seams: [1.1, -0.06, -1.08], handles: [[0.18, 0.32], [-0.84, -0.7]],
  mirror: 0.95, seats: [[-0.2, -0.48, 0.86], [-1.12, -1.38, 0.84]], cabinFloor: 0.48,
  grille: { z: 0.5, bars: 2, chrome: false, top: 0.1 }, lamps: 'projector', lampBar: true, tailBar: true, archTrim: false,
}, CAUSEWAY);
export function build() { return makeCar(P).parts; }
