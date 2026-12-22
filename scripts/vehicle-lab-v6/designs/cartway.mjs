// Cartway (production spec van): a full-size cargo van on the commercial van
// builder. Tall shell with a flat roof, steep windshield into a short hood,
// glass in the front and rear doors only, a sliding side door with its track,
// twin rear doors, tall pillar lamps, rub strips and steel wheels.
import { makeVan } from '../commercial/van.mjs';
export const SPEC = 'van';
export const CATEGORY = 'van';
// 5.95 x 2.03 x 2.1, wheelbase 3.3, wheel 0.38 (wheelLayout az 0.895, tire 0.26)
export const V = {
  len: 5.95, off: -0.14, hw: 1.015, ax: 1.65, wr: 0.38, archR: 0.45, az: 0.895, tw: 0.26,
  rocker: 0.3, roof: 2.1, roofR: 0.16, belt: 1.24, glassTop: 1.96,
  ws: { x0: 1.95, y0: 1.3, x1: 1.12, y1: 2.06 }, hoodDrop: 0.2,
  bPillar: 0.95, slide: [-0.55, 0.9], rub: 0.62,
  rearGlass: [1.42, 1.86], rearBumper: 0.42, lampY: 1.05,
  grilleZ: 0.5, grille: [0.6, 0.98], lampY0: 0.98, frontBumper: 0.47,
};
const built = makeVan(V);
export const FEATURES = ['doors2', 'rearBumper'];
export const MEASURE = built.measure;
export function build() { return makeVan(V).parts; }
