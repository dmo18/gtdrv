// Homestead (production spec minivan): a family minivan. Short sloping
// nose, long raked windshield, tall flat roof, sliding rear door, upright
// tailgate and a chrome grille between blade lamps.
import { makeCar, design } from '../car.mjs';
import { P as CAUSEWAY } from './causeway-xl.mjs';

export const SPEC = 'minivan';
export const P = design({
  flare: 0.04, hipRise: 0.015,
  hw: 0.995, waist: 0.006, axle: 1.515, wr: 0.36, archR: 0.405, lip: 0.018, p: 3.3, archTrim: false,
  xs: [-2.44, 1.95],
  front: [2.45, 2.5, 2.55, 2.585, 2.585, 2.57, 2.53, 2.5], rear: [-2.5, -2.54, -2.575, -2.59, -2.59, -2.585, -2.575, -2.565],
  ws: [1.45, 0.66], bl: [-2.2, -2.42], dlo: [-2.12, 1.45],
  belt: { cowl: 1.03, rise: 0.02, nose: 0.08, noseEnd: 2.5, tail: 0.02, tailLen: 0.2 },
  shoulderDrop: 0.11, bulgeDrop: 0.2, rocker: 0.15,
  floor: { y: 0.26, front: 0.08, frontAt: [2.0, 2.5], rear: 0.07, rearAt: [-2.2, -2.55] },
  roof: { top: 1.78, crown: 0.025, peak: -0.7, len: 1.9, z: 0.82, zTaper: 0.02, edgeDrop: 0.05 },
  deck: [0.03, 0.01],
  pillars: [[-0.06, 0.04], [-1.38, -1.28]], seams: [1.45, -0.01, -1.3], handles: [[0.26, 0.4], [-0.2, -0.06]],
  mirror: 1.3, seats: [[0.1, -0.2, 0.92], [-0.9, -1.15, 0.9]], cabinFloor: 0.5,
  grille: { z: 0.5, bars: 2, chrome: true, top: 0.1 }, lamps: 'blade', lampH: 0.02, lampBar: false, tailBar: true,
}, CAUSEWAY);
export function build() { return makeCar(P).parts; }
