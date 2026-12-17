// Causeway XL: a full-size three-row SUV. Tall upright body, short hood,
// long flat roof, blacked-out pillars, near-vertical tailgate glass.
import { makeCar, design } from '../car.mjs';

export const P = design({
  flare: 0.06, hipRise: 0.02,
  hw: 1.03, waist: 0.006, axle: 1.535, wr: 0.41, archR: 0.455, lip: 0.024, p: 3.6, archTrim: true, lampBar: true,
  xs: [-2.42, 2.05],
  front: [2.55, 2.6, 2.65, 2.68, 2.68, 2.67, 2.63, 2.6], rear: [-2.58, -2.62, -2.66, -2.675, -2.675, -2.67, -2.66, -2.65],
  ws: [1.22, 0.42], bl: [-2.28, -2.4], dlo: [-2.12, 1.22],
  belt: { cowl: 1.17, rise: 0.03, nose: 0.035, noseEnd: 2.6, tail: 0.02, tailLen: 0.2 },
  shoulderDrop: 0.12, bulgeDrop: 0.2, rocker: 0.17,
  floor: { y: 0.32, front: 0.08, frontAt: [2.1, 2.55], rear: 0.08, rearAt: [-2.2, -2.6] },
  roof: { top: 1.915, crown: 0.03, peak: -0.6, len: 1.6, z: 0.8, edgeDrop: 0.05 },
  deck: [0.03, 0.01],
  pillars: [[-0.08, 0.02], [-1.22, -1.12]], seams: [1.24, 0.0, -1.2], handles: [[0.3, 0.46], [-0.75, -0.59]],
  mirror: 1.08, seats: [[-0.1, -0.36, 1.0], [-1.1, -1.36, 0.98]], cabinFloor: 0.58,
  grille: { z: 0.62, bars: 4, top: 0.1 }, lamps: 'stack', lampH: 0.02, tailBar: false,
});
export function build() { return makeCar(P).parts; }
