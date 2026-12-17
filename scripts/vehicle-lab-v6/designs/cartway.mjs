// Cartway (production spec van): a full-size panel van. Cab-forward nose,
// raked windshield, windows only in the front doors, tall flat roof,
// sliding side door and an upright rear with corner lamps.
import { makeCar, design } from '../car.mjs';
import { P as CAUSEWAY } from './causeway-xl.mjs';
export const SPEC = 'van';
// 5.95 x 2.03 x 2.1, wheelbase 3.3, wheel 0.38
export const P = design({
  flare: 0.03, hipRise: 0.01, archTrim: false,
  hw: 1.015, waist: 0.004, axle: 1.65, wr: 0.38, archR: 0.43, lip: 0.018, p: 3.6,
  xs: [-2.9, 2.3],
  front: [2.8, 2.85, 2.9, 2.94, 2.94, 2.93, 2.9, 2.86], rear: [-2.93, -2.95, -2.96, -2.975, -2.975, -2.97, -2.965, -2.96],
  ws: [1.94, 1.3], bl: [-2.82, -2.88], dlo: [0.98, 1.94], backGlass: { bottom: 1.55, top: 1.95 },
  belt: { cowl: 1.27, rise: 0.0, nose: 0.05, noseEnd: 2.9, tail: 0.0, tailLen: 0.2 },
  shoulderDrop: 0.12, bulgeDrop: 0.22, rocker: 0.16,
  floor: { y: 0.28, front: 0.08, frontAt: [2.4, 2.9], rear: 0.06, rearAt: [-2.6, -2.95] },
  roof: { top: 2.1, crown: 0.02, peak: -0.5, len: 2.6, z: 0.88, zTaper: 0.01, edgeDrop: 0.05 },
  deck: [0.03, 0.01],
  pillars: [], seams: [1.94, 0.98, -0.25], handles: [[1.3, 1.42], [-0.12, 0.0]],
  mirror: 1.78, seats: [[0.45, 0.19, 1.1]], cabinFloor: 0.6,
  grille: { z: 0.55, bars: 3, chrome: false, top: 0.1 }, lamps: 'blade', lampH: 0.03, lampBar: false, tailBar: false,
}, CAUSEWAY);
export function build() { return makeCar(P).parts; }
