// Stockman (production spec truck): a medium-duty box truck on the commercial
// construction (commercial/truck.mjs): conventional cab with a short hood,
// ladder chassis, 5.2 m aluminium-framed box with swing doors, steel wheels.
import { makeTruck } from '../commercial/truck.mjs';
export const SPEC = 'truck';
export const CATEGORY = 'truck';
export const COLOR = 0xeeeeec;
// Production spec: 7.6 x 2.4 x 3.3, wheelbase 4.5, wheel 0.5 (wheelLayout az 1.01, tire 0.32).
export const T = {
  len: 7.6, hw: 1.2, ax: 2.25, wr: 0.5, az: 1.01, tw: 0.32,
  rail: { y: 0.8, z: 0.45 }, rake: 0.12, underride: 0.5, bumperY: 0.58, lampY: 1.15, grilleZ: 0.5,
  cab: { x0: 1.62, x1: 3.12, floor: 1.02, roof: 2.62, glass: { y0: 1.72, y1: 2.45 }, hood: { x1: 3.68, top: 1.58, bottom: 0.62 } },
  box: { x0: -3.79, x1: 1.45, floor: 1.12, top: 3.3 },
};
const built = makeTruck(T);
export const FEATURES = ['doors1', 'chassis', 'box', 'rearBumper', 'markers', 'commercialWheel'];
export const MEASURE = built.measure;
export function build() { return makeTruck(T).parts; }
