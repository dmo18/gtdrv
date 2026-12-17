// Starter (engine demo): production sedan model brigham with the new fascia options and wheel liners.
// Copy to designs/ to trial it: node scripts/vehicle-lab-v6/trial.mjs brigham
import { makeCar, design } from '../car.mjs';
export const SPEC = 'sedan';
export const COLOR = 0x4a8fd0; // sheet paint (production sedans default dark)
export const P = design({ fascia: { bumper: { width: 0.6 }, fog: true, splitter: true }, liner: true, lamps: 'projector', grille: { chrome: true, bars: 3 } });
export function build() { return makeCar(P).parts; }
