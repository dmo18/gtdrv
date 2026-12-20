// Planing hull from named lines (Craft Lab V6). Every line is s (0 transom
// .. 1 bow tip) -> [x, y, z] on the starboard side; bands between lines are
// separate surfaces, so each line is a crisp crease (chine, spray rail, rub
// rail, graphic stripe) while the band itself is smooth along the boat.
import { surface, mirrored, lerp } from './kit.mjs';

/** Plan shape: 1 over the aft body, falling to 0 at the bow tip. full: where the fall starts; fine: bow fineness. */
export function plan(s, full = 0.4, fine = 0.75, transomPinch = 0.05) {
  if (s <= full) return 1 - transomPinch * ((full - s) / full) ** 2;
  return Math.max(0, 1 - ((s - full) / (1 - full)) ** 2) ** fine;
}

/** A line: tip x, half breadth Z, y(s), plan options. */
export function line(xT, tip, Z, y, { full = 0.4, fine = 0.75, pinch = 0.05 } = {}) {
  return (s) => [lerp(xT, tip, s), y(s), Z * plan(s, full, fine, pinch)];
}

export const stations = (n, bowBias = 1.6) => Array.from({ length: n + 1 }, (_, i) => 1 - (1 - i / n) ** bowBias);

/** Band between two lines (mirrored), steps across. */
export function hullBand(part, S, a, b, m, out = [0, 0, 1], steps = 1, opt) {
  mirrored(part, (sd) => S.map((s) => {
    const p = a(s), q = b(s), row = [];
    for (let k = 0; k <= steps; k++) { const t = k / steps; row.push([lerp(p[0], q[0], t), lerp(p[1], q[1], t), sd * lerp(p[2], q[2], t)]); }
    return row;
  }), m, out, opt);
}

/** Flat transom at s = 0 closing the given lines (keel first, sheer last). */
export function transom(part, lines, m) {
  mirrored(part, (sd) => lines.map((l) => { const p = l(0); return [[p[0], p[1], 0], [p[0], p[1], sd * p[2]]]; }), m, [-1, 0, 0]);
}
export { surface };
