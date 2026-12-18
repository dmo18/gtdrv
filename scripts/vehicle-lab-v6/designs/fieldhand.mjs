// Fieldhand (production spec pickup): a full-size regular-cab work pickup on
// the commercial pickup builder. Tall flat hood, dark grille with two body
// colour bars, C-shaped lamps, a deep lined bed with a tailgate, step bumper.
import { makePickup } from '../commercial/pickup.mjs';
export const SPEC = 'pickup';
export const CATEGORY = 'pickup';
// 5.3 x 2.0 x 1.85, wheelbase 3.12, wheel 0.42 (wheelLayout az 0.87)
export const K = {
  len: 5.3, off: -0.04, hw: 1.0, ax: 1.56, wr: 0.42, archR: 0.5, az: 0.87,
  rocker: 0.5, step: 0.37, frontSill: 0.55, bedSill: 0.58, belt: 1.12, hood: [1.23, 1.19],
  cab: { x0: -0.48, x1: 1.12, roof: 1.85, roofZ: 0.8, wsTop: 0.3, cPillar: 0.16, bPillars: [], seams: [1.08, -0.36], handles: [-0.22], seats: [-0.3] },
  bed: { x0: -2.67, x1: -0.53, rail: 1.21, floor: 0.75, tailBottom: 0.6 },
  rearBumper: 0.52, bumperTop: 0.76, grilleZ: 0.9, lampW: 0.2, bars: 2, lampY: 1.03, grilleChrome: false,
};
const built = makePickup(K);
export const FEATURES = ['doors1', 'chassis', 'bed', 'rearBumper'];
export const MEASURE = built.measure;
export function build() { return makePickup(K).parts; }
