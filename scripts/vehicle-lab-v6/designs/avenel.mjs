// Avenel (the midsize sedan, spec 'midsize'): a modern four-door with a
// fastback roof that flows into a short deck, slim lamps over a black
// grille, a full-width tail lamp bar, blacked-out window frames.
import { makeCar, design } from '../car.mjs';

export const SPEC = 'midsize';
export const COLOR = 0x2a9a8a;
export const CATEGORY = 'sedan';
export const P = design({
  rear_: { lampH: 0.12, wrap: 0.2, trunkLine: true, bumper: true },
  fascia: { bumper: { width: 0.58 }, fog: true }, liner: true,
  flare: 0.03, hipRise: 0.015,
  hw: 0.93, waist: 0.008, axle: 1.415, wr: 0.345, archR: 0.4, p: 3.1,
  xs: [-1.88, 1.85],
  front: [2.38, 2.41, 2.44, 2.46, 2.455, 2.445, 2.42, 2.4], rear: [-2.35, -2.39, -2.44, -2.465, -2.465, -2.455, -2.44, -2.43],
  ws: [0.98, 0.2], bl: [-1.08, -1.6],
  belt: { cowl: 0.87, rise: 0.03, nose: 0.065, noseEnd: 2.42, tail: 0.03, tailLen: 0.55 },
  shoulderDrop: 0.105, bulgeDrop: 0.16,
  floor: { y: 0.18, front: 0.12, frontAt: [1.75, 2.35], rear: 0.13, rearAt: [-1.8, -2.36] },
  roof: { top: 1.46, crown: 0.035, peak: -0.42, len: 0.9, z: 0.67, zTaper: 0.02, edgeDrop: 0.06 },
  deck: [0.03, 0.025],
  pillars: [[-0.2, -0.07]], seams: [0.95, -0.13, -1.05], handles: [[0.12, 0.28], [-0.74, -0.6]],
  mirror: 0.8, seats: [[-0.3, -0.56, 0.84], [-1.22, -1.48, 0.81]],
  grille: { z: 0.5, bars: 2, chrome: true, top: 0.12 }, lamps: 'blade', chromeWindow: false, tailBar: true,
});
export function build() { return makeCar(P).parts; }
