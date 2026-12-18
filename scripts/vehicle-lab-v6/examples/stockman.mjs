// Starter (engine demo): production box truck model stockman with P.box.
// Copy to designs/ to trial it: node scripts/vehicle-lab-v6/trial.mjs stockman
import { makeCar, design } from '../car.mjs';
import { P as SUV } from '../designs/causeway-xl.mjs';
export const SPEC = 'truck';
export const COLOR = 0xeeeeec;
// 7.6 x 2.4 x 3.3, wheelbase 4.5, wheel 0.5
export const P = design({
  hw: 1.2, axle: 2.25, wr: 0.5, archR: 0.56, flare: 0.02, liner: true, archTrim: true, p: 3.8,
  xs: [-3.55, 3.05],
  front: [3.65, 3.7, 3.75, 3.78, 3.78, 3.77, 3.75, 3.73], rear: [-3.7, -3.72, -3.76, -3.78, -3.78, -3.78, -3.78, -3.78],
  ws: [2.8, 2.4], bl: [1.62, 1.56], dlo: [1.75, 2.8], box: { x: 1.5, top: 3.28 },
  belt: { cowl: 1.55, rise: 0.0, nose: 0.12, noseEnd: 3.7, tail: 0.0, tailLen: 0.2 },
  shoulderDrop: 0.14, bulgeDrop: 0.25, rocker: 0.2,
  floor: { y: 0.55, front: 0.1, frontAt: [3.2, 3.7], rear: 0.0, rearAt: [-3.5, -3.7] },
  roof: { top: 2.55, crown: 0.03, peak: 2.1, len: 1.2, z: 1.0, edgeDrop: 0.05 },
  pillars: [], seams: [2.82, 1.62], handles: [[1.9, 2.05]],
  mirror: 2.75, seats: [[2.05, 1.8, 1.45]], cabinFloor: 1.0,
  grille: { z: 0.6, bars: 4, top: 0.12, chrome: true }, fascia: { bumper: { width: 0.7 } },
}, SUV);
export function build() { return makeCar(P).parts; }
