// Ironbark (production spec crewcab): a heavy-duty four-door pickup. Long
// cab with two doors a side, chrome grille with heavy bars, stacked lamps,
// a long open bed with a lined tub and dark wheelhouse liners.
import { makeCar, design } from '../car.mjs';
import { P as FIELDHAND } from './fieldhand.mjs';
export const SPEC = 'crewcab';
// 5.9 x 2.03 x 1.95, wheelbase 3.68, wheel 0.41
export const P = design({
  hw: 1.015, axle: 1.84, wr: 0.41, archR: 0.46,
  xs: [-2.77, 2.3],
  front: [2.82, 2.87, 2.92, 2.95, 2.95, 2.94, 2.92, 2.9], rear: [-2.87, -2.9, -2.94, -2.95, -2.95, -2.95, -2.94, -2.93],
  ws: [1.25, 0.5], bl: [-0.54, -0.6], dlo: [-0.52, 1.25], bed: { cab: -0.62, depth: 0.5 },
  roof: { top: 1.945, crown: 0.02, peak: 0.3, len: 1.2, z: 0.79, edgeDrop: 0.05 },
  pillars: [[0.3, 0.4]], seams: [1.27, 0.35, -0.62], handles: [[0.72, 0.88], [-0.18, -0.03]],
  mirror: 1.1, seats: [[-0.2, -0.45, 1.08]], cabinFloor: 0.72,
  grille: { z: 0.66, bars: 4, top: 0.07, chrome: true }, lamps: 'stack',
}, FIELDHAND);
export function build() { return makeCar(P).parts; }
