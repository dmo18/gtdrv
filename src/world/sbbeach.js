// South Beach beach strip (docs/DESIGN_SB.md "Beach strip"): the land east
// of Ocean Drive and, north and south of it, east of the last buildings.
// Pure: no three.js, no DOM. The strip is laid out by rule, in two
// coordinates: z (world, the street runs close to north-south) and d, the
// distance east of a reference line (the east edge of Ocean Drive's
// sidewalk, or 6 m past the building line where the street is not there).
//   d < lawn(z) + PROM_BAND   Lummus Park: lawn, palm rows, the promenade
//   beyond                     open sand down to the water
// world/lots.js types the cells (park, beach) and dresses the lots from
// this table; world/propsolid.js keeps the scattered seawall palms out.
export const STRIP_STREET = 'Ocean Drive';
export const STRIP_REGION = 'south-beach';
// The strip is a rule of the place, not of the build: any city that holds
// Ocean Drive inside this box (the South Beach slice, the Beach region,
// the whole map) gets the same strip from the same numbers, so the slice
// and the whole box type the same lots there.
export const STRIP_BOX = { x0: 4317, z0: -1460, x1: 5500, z1: 690 };
export const inStripBox = (x, z) => x >= STRIP_BOX.x0 && x <= STRIP_BOX.x1 && z >= STRIP_BOX.z0 && z <= STRIP_BOX.z1;
export const LAWN = 40; // m of lawn east of the reference line beside Ocean Drive
export const LAWN_NARROW = 12; // m where the strip starts at a building line
export const PROM_BAND = 8; // m of paved band past the lawn (the promenade runs in it)
export const PROM_W = 6; // m, the promenade's width
export const ROW_STEP = 10; // m between two palms of a row
export const CROSS_EVERY = 40; // m between two cross walks of the lawn
export const CURB_ROW = 7; // m east of the reference line: the first palm row
export const TOWER_EVERY = 200; // m between lifeguard towers
export const TOWER_BACK = 22; // m from the water to a tower
export const SET_STEP = 20; // m between two candidate umbrella spots
export const LINE_OFF = 10.5; // m from Ocean Drive's center line to the reference line (curb 6, sidewalk 4.5)
const TALL = 12; // m: a building this tall or more moves the line anywhere
// Lummus Park (5th Street to 14th Place, world z): its low pavilions (the
// beach patrol house, the rest rooms) stand in the park and do not move
// the line; outside it any building of 100 m2 or more does.
export const LUMMUS_Z0 = -760, LUMMUS_Z1 = 590;
const BIG = 100;
const STEP = 10; // m between two samples of the table

/**
 * The strip of a city, or null when it holds no Ocean Drive in STRIP_BOX. { z0, z1, refX(z), slope(z), lawn(z), d(x, z),
 * zone(x, z), shoreX(z), backX(z, m) }: zone is 0 outside, 3 park (lawn and promenade),
 * 1 sand (the lot class codes of world/lots.js).
 */
export function makeBeachStrip(city) {
  if (!city || !city.edges || !city.nodes || !city.buildings) return null;
  const od = [];
  const z0 = STRIP_BOX.z0, z1 = STRIP_BOX.z1;
  for (const e of city.edges) {
    if (e.name !== STRIP_STREET || e.bridge) continue;
    const a = city.nodes[e.a], b = city.nodes[e.b];
    if (!inStripBox(a.x, a.z) && !inStripBox(b.x, b.z)) continue;
    od.push(e);
  }
  if (!od.length) return null;
  const n = Math.max(2, Math.ceil((z1 - z0) / STEP) + 1);
  const street = new Float64Array(n).fill(NaN), built = new Float64Array(n).fill(-Infinity);
  // The street's east curb at each sample (the edge whose span holds z).
  for (const e of od) {
    const a = city.nodes[e.a], b = city.nodes[e.b];
    const za = Math.min(a.z, b.z), zb = Math.max(a.z, b.z);
    if (zb - za < 0.01) continue;
    for (let k = Math.max(0, Math.ceil((za - z0) / STEP)); k < n && z0 + k * STEP <= zb; k++) {
      const z = z0 + k * STEP, t = (z - a.z) / (b.z - a.z);
      const x = a.x + (b.x - a.x) * t + LINE_OFF;
      if (!(street[k] >= x)) street[k] = x;
    }
  }
  // The building line: the east face of the tall buildings within 30 m of z.
  for (const b of city.buildings) {
    const zc = (b.z0 + b.z1) / 2;
    if (b.h < TALL && ((zc > LUMMUS_Z0 && zc < LUMMUS_Z1) || (b.x1 - b.x0) * (b.z1 - b.z0) < BIG)) continue;
    const k0 = Math.max(0, Math.ceil((b.z0 - 30 - z0) / STEP)), k1 = Math.min(n - 1, Math.floor((b.z1 + 30 - z0) / STEP));
    for (let k = k0; k <= k1; k++) if (b.x1 + 6 > built[k]) built[k] = b.x1 + 6;
  }
  const raw = new Float64Array(n), narrow = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    const s = street[k];
    if (s === s && s >= built[k]) raw[k] = s;
    else { raw[k] = Math.max(built[k], s === s ? s : -Infinity); narrow[k] = 1; }
  }
  // Smoothed where the buildings set it (their steps are not a street line).
  const ref = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    if (!narrow[k] && !narrow[Math.max(0, k - 3)] && !narrow[Math.min(n - 1, k + 3)]) { ref[k] = raw[k]; continue; }
    let s = 0, c = 0;
    for (let q = Math.max(0, k - 3); q <= Math.min(n - 1, k + 3); q++) { s += raw[q]; c++; }
    ref[k] = Math.max(raw[k], s / c);
  }
  const lawnT = new Float64Array(n);
  for (let k = 0; k < n; k++) lawnT[k] = narrow[k] ? LAWN_NARROW : LAWN;
  // (The lawn narrows over 60 m, not in one step.)
  for (let pass = 0; pass < 6; pass++) {
    for (let k = 0; k < n; k++) {
      const a = lawnT[Math.max(0, k - 1)], b = lawnT[Math.min(n - 1, k + 1)];
      lawnT[k] = Math.min(lawnT[k], Math.min(a, b) + (LAWN - LAWN_NARROW) / 6);
    }
  }
  const lerp = (T, z) => {
    const f = Math.max(0, Math.min(n - 1.000001, (z - z0) / STEP)), k = Math.floor(f);
    return T[k] + (T[k + 1] - T[k]) * (f - k);
  };
  const refX = (z) => lerp(ref, z);
  const lawn = (z) => lerp(lawnT, z);
  const slope = (z) => {
    const k = Math.max(0, Math.min(n - 2, Math.floor((z - z0) / STEP)));
    return (ref[k + 1] - ref[k]) / STEP;
  };
  const d = (x, z) => (z < z0 || z > z1 ? -1 : x - refX(z));
  const zone = (x, z) => {
    const v = d(x, z);
    return v < 0 ? 0 : v < lawn(z) + PROM_BAND ? 3 : 1;
  };
  // The water line east of the strip (made on first use, 2 m steps).
  const shore = new Float64Array(n).fill(NaN);
  const shoreAt = (k) => {
    let v = shore[k];
    if (v === v) return v;
    const z = z0 + k * STEP, f = city.mainShore;
    let x = ref[k] + 400;
    if (f) while (x > ref[k] && f(x, z) < 0) x -= 2;
    return (shore[k] = x);
  };
  const shoreX = (z) => {
    const f = Math.max(0, Math.min(n - 1.000001, (z - z0) / STEP)), k = Math.floor(f);
    const a = shoreAt(k), b = shoreAt(k + 1);
    return a + (b - a) * (f - k);
  };
  // x of the point `m` meters from any water, west of the water line at z
  // (the coast is not straight: a cove north or south counts too).
  const backX = (z, m) => {
    const f = city.mainShore, lim = refX(z);
    let x = shoreX(z) - m;
    if (f) while (x > lim && f(x, z) < m) x -= 2;
    return x;
  };
  return { z0, z1, refX, slope, lawn, d, zone, shoreX, backX };
}

// Counts the solid and breakable lot features and street props whose
// point lies in the strip, by kind (the proof number of the beach work).
const SMASH_KINDS = new Set(['umbrella', 'lounger', 'cooler']);
export function stripCensus(city, strip, dress, eachStreetProp, solids) {
  const out = { blocking: 0, trees: 0, soft: 0, smash: 0, byKind: {} };
  const add = (kind, soft, curb = false) => {
    const e = solids[kind];
    if (!e || e.mode === 'flat') return;
    // (A bed in its concrete curb, a planter box, blocks: propsolid.js curbSolid.)
    if (soft || (e.mode === 'soft' && !curb)) { out.soft++; return; }
    // Umbrellas, lounge chairs and coolers knock flying at any speed (0.38.2): in the way, never blocking.
    if (SMASH_KINDS.has(kind)) { out.smash++; return; }
    out.blocking++;
    if (kind === 'tree' || kind === 'palm' || kind === 'streettree' || kind === 'palmtree') out.trees++;
    out.byKind[kind] = (out.byKind[kind] || 0) + 1;
  };
  const feats = [];
  for (const lot of city.lots || []) {
    if (!lot || lot.type === 'verge' || lot.type === 'airfield') continue;
    if (strip.d(lot.x1, (lot.z0 + lot.z1) / 2) < 0) continue;
    feats.length = 0;
    dress(city, lot, feats);
    for (const f of feats) if (strip.d(f.x, f.z) >= 0) add(f.kind, f.soft, !!(solids[f.kind] && solids[f.kind].curb && f.h > 0.05));
  }
  eachStreetProp(city, (type, x, z) => { if (strip.d(x, z) >= 0) add(type, false); });
  return out;
}
