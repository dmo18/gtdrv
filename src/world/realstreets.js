// The real width of Miami Beach's streets (docs/REAL_BUILDINGS.md "The
// ground"): curb to curb as Miami-Dade County's road edges have it, in
// place of the width the lane count would give. The lanes, turn lane and
// parking lanes are fitted into it. Pure: no three.js, no DOM.
import { STREETS } from './realstreets.gen.js';
import { PARK_W, GUTTER, MEDIAN_MIN } from './roadprofile.js';

const REC = 15, CELL = 64;
const LANE_MIN = 2.75; // m, the narrowest lane the game draws
const TURN_MIN = 2.8; // m, the narrowest turn lane
let R = null, GRID = null; // x0, z0, x1, z1, width, middle of each record; cell -> records

function read() {
  const digit = (c) => (c > 92 ? c - 36 : c - 35);
  const n = STREETS.length / REC;
  let at = 0;
  const take = (k) => { let v = 0; while (k-- > 0) v = v * 91 + digit(STREETS.charCodeAt(at++)); return v; };
  R = new Float64Array(n * 6);
  GRID = new Map();
  for (let i = 0; i < n; i++) {
    const o = i * 6;
    for (let k = 0; k < 4; k++) R[o + k] = take(3) - 1e4;
    R[o + 4] = take(2) / 10;
    R[o + 5] = (take(1) - 40) / 10;
    const i0 = Math.floor(Math.min(R[o], R[o + 2]) / CELL), i1 = Math.floor(Math.max(R[o], R[o + 2]) / CELL);
    const j0 = Math.floor(Math.min(R[o + 1], R[o + 3]) / CELL), j1 = Math.floor(Math.max(R[o + 1], R[o + 3]) / CELL);
    for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) {
      const key = a * 4096 + b, c = GRID.get(key);
      if (c) c.push(i); else GRID.set(key, [i]);
    }
  }
}

const OUT = { width: 0, mid: 0 };
/** The real roadway of a street from (ax, az) to (bx, bz): { width, mid } (mid: its middle, m right of that line), or null. The object is reused. */
export function realStreet(ax, az, bx, bz) {
  if (!R) read();
  const mx = (ax + bx) / 2, mz = (az + bz) / 2, L = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / L, uz = (bz - az) / L;
  const c = GRID.get(Math.floor(mx / CELL) * 4096 + Math.floor(mz / CELL));
  if (!c) return null;
  let best = -1, bd = 3, turn = 1;
  for (let k = 0; k < c.length; k++) {
    const o = c[k] * 6, dx = R[o + 2] - R[o], dz = R[o + 3] - R[o + 1], l = Math.hypot(dx, dz) || 1;
    const dot = (dx * ux + dz * uz) / l;
    if (dot < 0.97 && dot > -0.97) continue;
    const t = ((mx - R[o]) * dx + (mz - R[o + 1]) * dz) / l;
    if (t < 0 || t > l) continue;
    const s = Math.abs((mx - R[o]) * dz - (mz - R[o + 1]) * dx) / l;
    if (s < bd) { bd = s; best = o; turn = dot; }
  }
  if (best < 0) return null;
  OUT.width = R[best + 4];
  OUT.mid = turn > 0 ? R[best + 5] : -R[best + 5];
  return OUT;
}

// The cross section of edge e inside `width` m: its own lanes (fewer only
// when they do not fit), its turn lane and parking on the curbs that have
// room for it; what is left makes the lanes wider. half: one side of a
// divided road (nothing parks against the median).
function fit(e, width, half) {
  const room = width - 2 * GUTTER, two = !e.oneway;
  let n = e.lanesF + e.lanesB;
  while (n > (two ? 2 : 1) && n * LANE_MIN > room) n -= two ? 2 : 1;
  let left = room - n * LANE_MIN, center = 0, park = 0;
  if (e.center > 0 && left >= TURN_MIN) { center = Math.min(e.center, left); left -= center; }
  const most = half ? 1 : 2, can = !e.bridge && !e.ped;
  while (can && park < most && left >= PARK_W) { park++; left -= PARK_W; }
  e.lanesF = two ? n / 2 : n;
  e.lanesB = two ? n / 2 : 0;
  e.laneW = LANE_MIN + left / n;
  e.center = center;
  // One curb only: the one the street parked on before, else the right.
  const leftSide = park === 1 && !half && e.parkL > 0 && !(e.parkR > 0);
  e.parkR = park > 0 && !leftSide ? PARK_W : 0;
  e.parkL = park > 1 || leftSide ? PARK_W : 0;
  e.width = Math.round(width * 100) / 100;
}

/** Gives every edge with a measured roadway its real width. Returns how many. */
export function realWidths(nodes, edges) {
  let n = 0;
  for (let k = 0; k < edges.length; k++) {
    const e = edges[k], a = nodes[e.a], b = nodes[e.b];
    if (e.causeway || e.ped) continue;
    const q = realStreet(a.x, a.z, b.x, b.z);
    if (!q) continue;
    fit(e, q.width, false);
    e.real = true;
    n++;
  }
  return n;
}
/** After the divided roads are paired (world/roadprofile.js pairDivided): the halves without parking on the median, and every measured roadway where it really lies beside its line. */
export function realPlaces(nodes, edges) {
  const mid = new Float64Array(edges.length).fill(NaN); // the measured place of each roadway
  for (let k = 0; k < edges.length; k++) {
    const e = edges[k], a = nodes[e.a], b = nodes[e.b];
    if (e.causeway || e.ped) continue;
    const q = realStreet(a.x, a.z, b.x, b.z);
    if (!q) continue;
    if (e.pair >= 0) fit(e, q.width, true);
    mid[k] = Math.round(q.mid * 100) / 100;
    if (!(e.pair >= 0 && e.median === 0)) e.off = mid[k];
  }
  // m from e's left curb to its partner's, at e's middle, each where it was measured.
  const gap = (k) => {
    const e = edges[k], o = edges[e.pair], a = nodes[e.a], b = nodes[e.b], p = nodes[o.a];
    const left = (mid[k] === mid[k] ? mid[k] : e.off || 0) - e.width / 2;
    const x = (a.x + b.x) / 2 - e.uz * left, z = (a.z + b.z) / 2 + e.ux * left;
    return mid[o.id] - o.width / 2 - (-(x - p.x) * o.uz + (z - p.z) * o.ux);
  };
  // Two halves the map's guessed widths pushed together on one middle line,
  // whose measured curbs leave a median between them (Alton Road south of 5th
  // Street): each on its own curbs, with that median. Halves that are each
  // other's partner go by the mean of their two gaps.
  const wide = new Float64Array(edges.length);
  for (let k = 0; k < edges.length; k++) {
    const e = edges[k], o = edges[e.pair];
    if (!o || e.bridge || o.bridge || mid[o.id] !== mid[o.id]) continue;
    e.curbs = mid[k] === mid[k];
    if (e.median !== 0) continue;
    const g = gap(k), m = o.pair === k && e.curbs ? (g + gap(o.id)) / 2 : g;
    if (m >= MEDIAN_MIN && g > 0 && m < 12) wide[k] = m;
  }
  for (let k = 0; k < edges.length; k++) {
    if (!wide[k]) continue;
    edges[k].median = Math.round(wide[k] * 100) / 100;
    if (mid[k] === mid[k]) edges[k].off = mid[k];
  }
}
