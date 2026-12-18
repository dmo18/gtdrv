// The procedural box truck's layout (FLEET_STYLES.truck in src/render/carbody.js)
// moved to the construction-kit truck's cab (scripts/blender-kit/boxtruck.py):
// the cab 0.3 m further back, behind the front wheel, with a longer hood and a
// box that starts at x = 0.94 m. The procedural body only stands in until the
// packed model (and its reductions) load; matching it keeps that stand-in from
// visibly jumping when the model arrives. Heights are unchanged.
//
// Applied only by scripts/blender-kit/promote.mjs (with D's approval image)
// and inside trial copies of the tree (scripts/blender-kit/trial.mjs). The
// repository's carbody.js is never changed by a trial.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Kit positions (m) over the spec length 7.6 m: cab back 1.02, back glass
// 1.05, roof 1.1 to 1.72 (the loft ends it at 1.66 so the bend into the
// windshield stays within the carmesh smooth-loft limit), windshield base 2.0, hood seam 2.07, door seams
// 1.12 and 1.89, box front 0.94.
const L = 7.6, n = (x) => Math.round((x / L) * 1000) / 1000;
export const KIT = {
  range: n(1.02), xC: n(1.05), xR0: n(1.1), xR1: n(1.66), xA: n(2.0), hood: n(2.07), seams: [n(1.89), n(1.12)], box: n(0.94),
};

const ORIGINAL = `FLEET_STYLES.truck = {
  fleet: true, heavy: true, range: [0.095, 0.5], pF: 10, pR: 14, flare: 0.02, q: 5, lean: [0.08, 0.07, 0, 0],
  top: [[0.095, 0.48], [0.29, 0.48], [0.36, 0.476], [0.43, 0.466], [0.47, 0.454], [0.49, 0.436], [0.5, 0.41]],
  belt: [[0.095, 0.46], [0.29, 0.46], [0.36, 0.456], [0.43, 0.446], [0.47, 0.434], [0.49, 0.416], [0.5, 0.39]],
  bottom: [[0.095, 0.2], [0.5, 0.19]],
  gh: { xC: 0.1, xR0: 0.106, xR1: 0.248, xA: 0.305, roof: 0.78, base: 0.95, tumble: 0.05, crown: 0.012, rail: 0.2, hdr: 0.16, side: [0.13, 0.25], b: null, rear: true },
  seams: [0.24, 0.1], hood: 0.31, boot: null, exhaust: null, box: { x0: -0.5, x1: 0.088, y0: 1.02, y1: 1 }, eyeDrop: 0.45, bumper: 'chrome',
};`;

const K = KIT;
export const PATCHED = `FLEET_STYLES.truck = {
  // Cab layout of the construction-kit Stockman (scripts/blender-kit/truck-style.mjs).
  fleet: true, heavy: true, range: [${K.range}, 0.5], pF: 10, pR: 14, flare: 0.02, q: 5, lean: [0.08, 0.07, 0, 0],
  top: [[${K.range}, 0.48], [0.29, 0.48], [0.36, 0.476], [0.43, 0.466], [0.47, 0.454], [0.49, 0.436], [0.5, 0.41]],
  belt: [[${K.range}, 0.46], [0.29, 0.46], [0.36, 0.456], [0.43, 0.446], [0.47, 0.434], [0.49, 0.416], [0.5, 0.39]],
  bottom: [[${K.range}, 0.2], [0.5, 0.19]],
  gh: { xC: ${K.xC}, xR0: ${K.xR0}, xR1: ${K.xR1}, xA: ${K.xA}, roof: 0.78, base: 0.95, tumble: 0.05, crown: 0.012, rail: 0.2, hdr: 0.16, side: [${n(1.2)}, ${n(1.86)}], b: null, rear: true },
  seams: [${K.seams[0]}, ${K.seams[1]}], hood: ${K.hood}, boot: null, exhaust: null, box: { x0: -0.5, x1: ${K.box}, y0: 1.02, y1: 1 }, eyeDrop: 0.45, bumper: 'chrome',
};`;

/** Rewrite FLEET_STYLES.truck in <root>/src/render/carbody.js. Throws if the original block changed. */
export function applyTruckStyle(root) {
  const file = join(root, 'src/render/carbody.js');
  const src = readFileSync(file, 'utf8');
  if (src.includes(PATCHED)) return false;
  if (!src.includes(ORIGINAL)) throw new Error('FLEET_STYLES.truck changed since the kit patch was written: update scripts/blender-kit/truck-style.mjs');
  writeFileSync(file, src.replace(ORIGINAL, PATCHED));
  return true;
}
