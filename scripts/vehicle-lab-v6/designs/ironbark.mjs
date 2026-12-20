// Ironbark (production spec crewcab): a heavy-duty four-door pickup on the
// commercial pickup builder. Long cab with two doors a side, a chrome grille
// surround, a lined bed with tubs and a tailgate, step bumper and side steps.
import { makePickup } from '../commercial/pickup.mjs';
import { K as FIELDHAND } from './fieldhand.mjs';
export const SPEC = 'crewcab';
export const CATEGORY = 'crewcab';
// 5.9 x 2.03 x 1.95, wheelbase 3.68, wheel 0.41 (wheelLayout az 0.88)
export const K = {
  ...FIELDHAND,
  len: 5.9, hw: 1.015, ax: 1.84, wr: 0.41, archR: 0.49, az: 0.88,
  belt: 1.14, hood: [1.26, 1.22],
  cab: { x0: -0.85, x1: 1.3, roof: 1.95, roofZ: 0.81, wsTop: 0.5, cPillar: 0.07, bPillars: [0.55], seams: [1.26, 0.3, -0.75], handles: [0.55, -0.6], seats: [0.35, -0.62] },
  bed: { x0: -2.93, x1: -0.9, rail: 1.24, floor: 0.77, tailBottom: 0.62 },
  rearBumper: 0.53, bumperTop: 0.78, grilleZ: 0.92, lampW: 0.21, bars: 3, lampY: 1.06, grilleChrome: true,
};
const built = makePickup(K);
export const FEATURES = ['doors2', 'chassis', 'bed', 'rearBumper'];
export const MEASURE = built.measure;
export function build() { return makePickup(K).parts; }
