// Tallgrass (production spec suv): a full-size body-on-frame SUV. Upright
// chrome grille with heavy bars between slim lamps, flat roof, black arch
// cladding, a near-vertical tailgate. Same chassis as Causeway XL, its own face.
import { design } from '../car.mjs';
import { P as CAUSEWAY } from './causeway-xl.mjs';
import { makeCar } from '../car.mjs';

export const SPEC = 'suv';
export const P = design({
  belt: { cowl: 1.2, rise: 0.02, nose: 0.03 },
  roof: { top: 1.92, crown: 0.02, len: 1.8, edgeDrop: 0.04 },
  seats: [[-0.12, -0.42, 1.0], [-1.12, -1.38, 0.98]],
  grille: { z: 0.66, bars: 6, chrome: true, top: 0.04 }, lamps: 'blade', lampH: 0.03, lampBar: false, tailBar: false,
}, CAUSEWAY);
export function build() { return makeCar(P).parts; }
