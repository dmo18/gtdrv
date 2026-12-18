// Baywood Grand (the starter, the V6 reference): an original full-size
// American luxury sedan. Long hood, wedge belt line rising rearward, a crisp
// shoulder crease, a fast back glass into a short deck, slim lamps, a wide
// chrome-framed grille and a full-width tail lamp bar.
import { makeCar, BAYWOOD } from '../car.mjs';

export const CATEGORY = 'sedan';
export const P = BAYWOOD;
export function build() { return makeCar(P).parts; }
