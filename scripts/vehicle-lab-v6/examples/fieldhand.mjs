// Starter (engine demo): production pickup model fieldhand with the open bed (P.bed).
// Copy to designs/ to trial it: node scripts/vehicle-lab-v6/trial.mjs fieldhand
import { makeCar, design } from '../car.mjs';
import { P as SUV } from '../designs/causeway-xl.mjs';
export const SPEC = 'pickup';
// 5.3 x 2.0 x 1.85, wheelbase 3.12, wheel 0.42
export const P = design({
  hw: 1.0, axle: 1.56, wr: 0.42, archR: 0.47, flare: 0.05, liner: true,
  xs: [-2.45, 2.0],
  front: [2.5, 2.55, 2.6, 2.63, 2.63, 2.62, 2.6, 2.58], rear: [-2.55, -2.58, -2.62, -2.64, -2.64, -2.64, -2.63, -2.62],
  ws: [1.25, 0.5], bl: [-0.42, -0.48], dlo: [-0.4, 1.25], bed: { cab: -0.5, depth: 0.48 },
  belt: { cowl: 1.22, rise: 0.0, nose: 0.03, noseEnd: 2.6, tail: 0.0, tailLen: 0.2 },
  floor: { y: 0.4, front: 0.08, frontAt: [2.1, 2.55], rear: 0.04, rearAt: [-2.3, -2.6] },
  roof: { top: 1.845, crown: 0.02, peak: 0.3, len: 1.2, z: 0.78, edgeDrop: 0.05 },
  pillars: [[0.32, 0.42]], seams: [1.27, 0.37, -0.5], handles: [[0.7, 0.86], [-0.2, -0.05]],
  mirror: 1.1, seats: [[0.0, -0.25, 1.05]], cabinFloor: 0.7,
  grille: { z: 0.62, bars: 3, top: 0.1, chrome: false }, fascia: { bumper: { width: 0.62 }, fog: true },
}, SUV);
export function build() { return makeCar(P).parts; }
