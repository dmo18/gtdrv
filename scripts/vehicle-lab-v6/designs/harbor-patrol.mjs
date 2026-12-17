// Harbor Patrol: the Baywood Grand body as a police interceptor. Wider
// track, black window trim and grille, roof light bar, corner tail lamps.
import { makeCar, design } from '../car.mjs';

export const P = design({
  flare: 0.06, hipRise: 0.015,
  hw: 0.95, wr: 0.34, archR: 0.395,
  roof: { top: 1.44 },
  grille: { bars: 2, chrome: false }, chromeWindow: false, tailBar: false, lightbar: -0.35, livery: 'patrol', pushBar: true, lamps: 'quad',
});
export function build() { return makeCar(P).parts; }
