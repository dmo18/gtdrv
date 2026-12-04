// Map pins of one kind that would lie on top of each other at the map's
// scale are drawn as one pin (the three shop doors of Ocean Drive at the
// full map's opening zoom). Zoomed in, each is its own pin again.
// No objects are made: the caller keeps the result arrays.

export const PIN_CAP = 256; // marks looked at (the rest stay single pins)

/** Result arrays for mergePins: { lead, count, x, z }. */
export function createPinMerge(cap = PIN_CAP) {
  return { lead: new Int16Array(cap), count: new Uint8Array(cap), x: new Float64Array(cap), z: new Float64Array(cap), cap };
}

/**
 * Groups the marks of `type` that are closer than `minPx` on a map drawn at
 * `ppm` px per meter. out.lead[i] is the index of the mark that draws for
 * mark i (itself when it is alone or the first of its group), out.count[i]
 * how many marks a leader stands for, out.x / out.z the middle of its group.
 * Returns the number of marks that were merged away.
 */
export function mergePins(marks, type, ppm, minPx, out) {
  const n = Math.min(marks ? marks.length : 0, out.cap);
  const min2 = ppm > 0 ? (minPx / ppm) * (minPx / ppm) : 0;
  let merged = 0;
  for (let i = 0; i < n; i++) {
    const m = marks[i];
    let to = i;
    if (m.type === type) {
      for (let j = 0; j < i; j++) {
        if (out.lead[j] !== j || marks[j].type !== type) continue;
        const dx = out.x[j] - m.x, dz = out.z[j] - m.z;
        if (dx * dx + dz * dz < min2) { to = j; break; }
      }
    }
    out.lead[i] = to;
    if (to === i) { out.count[i] = 1; out.x[i] = m.x; out.z[i] = m.z; } else {
      const c = out.count[to];
      out.x[to] = (out.x[to] * c + m.x) / (c + 1);
      out.z[to] = (out.z[to] * c + m.z) / (c + 1);
      out.count[to] = c + 1;
      out.count[i] = 0;
      merged++;
    }
  }
  return merged;
}

/** The index of the mark of `type` nearest (x, z) within `r` meters, or -1. */
export function nearestPin(marks, type, x, z, r) {
  let best = -1, bd = r * r;
  for (let i = 0; marks && i < marks.length; i++) {
    const m = marks[i];
    if (m.type !== type) continue;
    const d = (m.x - x) * (m.x - x) + (m.z - z) * (m.z - z);
    if (d <= bd) { bd = d; best = i; }
  }
  return best;
}
