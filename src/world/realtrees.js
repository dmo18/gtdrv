// The real trees of Miami Beach (docs/REAL_BUILDINGS.md "The ground"): where
// the public laser scan has a crown, how high it is and whether it is a palm.
// Pure: no three.js, no DOM.
import { TREES, TREES_X0, TREES_Z0, TREES_TILE, TREES_W } from './realtrees.gen.js';

const digit = (k) => { const c = TREES.charCodeAt(k); return c > 92 ? c - 36 : c - 35; };

/** fn(x, z, height, palm) for every tree. */
export function eachRealTree(fn) {
  for (let at = 0, t = 0; at < TREES.length; t++) {
    const x0 = TREES_X0 + (t % TREES_W) * TREES_TILE, z0 = TREES_Z0 + Math.floor(t / TREES_W) * TREES_TILE;
    for (let n = digit(at++); n > 0; n--, at += 3) {
      const s = digit(at + 2);
      fn(x0 + ((digit(at) + 0.5) * TREES_TILE) / 91, z0 + ((digit(at + 1) + 0.5) * TREES_TILE) / 91, 2.25 + (s >> 1) / 2, (s & 1) === 1);
    }
  }
}
