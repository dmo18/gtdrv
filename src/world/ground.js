// The one ground height function (docs/PLAN_V3.md 2.2 item 5): meshes and
// physics both stand on groundAt(x, z). Road 0, sidewalk and raised median
// +CURB_H, lots and open land 0, the sea floor slopes down from the water
// line (a beach is waded into, not floated over), a pier's deck PIER_TOP. Bridges are flat in
// 0.9.0; raised decks come through this same function in 0.11.0.
//
// Pure and deterministic. The edges and junctions that can reach a 32 m
// cell are listed the first time a point in it is asked for (lazy, by edge
// id), so a call costs a handful of segment distances and allocates nothing.
// The answer is a pure function of the city and the point.

import { divideOf, GUTTER } from './roadprofile.js';
import { inJunctionArea, inIsland, pointInRing, ringDist, supAt, curbsAt, fanMouthHull, walkOf, walkLeftOf, medianBand, medianAt, medianFrom } from './junctions.js';

export const CURB_H = 0.15; // m, curb step (docs/MAP.md edge contract)
export const SIDEWALK_W = 2.0; // m, sidewalk on an edge without `sidewalk`
export const SEA_LEVEL = -0.6; // m, the water surface (game.js SEA_Y)
export const SEA_SLOPE = 0.4; // m of drop per m out from the water line
export const SEA_FLOOR = -2.2; // m, deepest the shallows go
export const PIER_TOP = 0.1; // m, a pier's deck (drawn there by render/citymesh.js addSurfaces)
const PIER_ROOT = 12; // m from the water line a pier starts within on land
const CELL = 32;
export const FILL_STEP = 2; // m between sliver fill samples
export const FILL_MAX = 1.5; // m, gaps narrower than this are filled
export const GAP_MAX = 6; // m, a gap to a facing strip under this is asphalt
const GAP_COS = Math.cos((25 * Math.PI) / 180);
export const SLIVER_MAX = 2.0; // m, ground under this between a curb and more road is paved
const SLIVER_PROBES = [0.5, 1.0, 1.5, 2.0];
const NOFILL_ALL = new Float32Array(0);

// The sidewalk beside an edge: its own `sidewalk` (a real map's profile,
// the island's block ring), SIDEWALK_W on an edge without one; none on a
// bridge or causeway.
// (Q1) A bridge or causeway edge inside one junction (both ends in its
// cluster, not a rider): its deck is drawn and driven as a plain strip
// end to end, over and under the junction's own asphalt.
export function isInnerDeck(geo, e) {
  if (!(e.bridge || e.causeway) || e.ped || !geo.inner[e.id]) return false;
  const j = geo.nodeJ[e.a];
  return j >= 0 && j === geo.nodeJ[e.b];
}

function sidewalkOf(e) {
  if (e.bridge || e.causeway) return 0;
  return Number.isFinite(e.sidewalk) ? e.sidewalk : SIDEWALK_W;
}

// The raised median of a paired one-way (docs/MAP.md edge contract): it
// is not part of `width`; the edge owns the band along its left curb,
// `median / 2` wide, drawn up to 4 m (render/citymesh.js realRoads: a
// wider median is lot ground in its middle). The left curb is the divide
// of the one-way (roadprofile.js divideOf, the left lane edge) less the
// gutter and the left parking lane. Center offset to the right of the node
// line, NaN when there is none; medianHalf is half the band.
const MEDIAN_BAND = 4;
function medianHalf(e) {
  return e.median > 0 && !e.bridge ? Math.min(e.median / 2, MEDIAN_BAND) / 2 : 0;
}
function medianOffset(e) {
  const h = medianHalf(e);
  if (!(h > 0) || !(e.laneW > 0)) return NaN;
  const curb = divideOf(e) - GUTTER - (e.parkL || 0) - (e.lanesB || 0) * e.laneW - (e.center || 0) / 2;
  return curb - h;
}

export function createGround(city) {
  const nodes = city.nodes || [], edges = city.edges || [];
  // Grid extent: the city bounds, else the road graph plus a margin.
  let x0, z0, x1, z1;
  if (city.bounds) ({ x0, z0, x1, z1 } = city.bounds);
  else {
    x0 = z0 = Infinity; x1 = z1 = -Infinity;
    for (const n of nodes) { x0 = Math.min(x0, n.x); x1 = Math.max(x1, n.x); z0 = Math.min(z0, n.z); z1 = Math.max(z1, n.z); }
    if (!(x1 >= x0)) { x0 = z0 = -1; x1 = z1 = 1; }
    x0 -= 200; z0 -= 200; x1 += 200; z1 += 200;
  }
  const gx0 = Math.floor(x0 / CELL), gz0 = Math.floor(z0 / CELL);
  const W = Math.floor(x1 / CELL) - gx0 + 1, H = Math.floor(z1 / CELL) - gz0 + 1;
  const cellE = new Array(W * H).fill(null); // Int32Array of edge ids, per cell
  const cellN = new Array(W * H).fill(null); // Int32Array of node ids
  const EMPTY = new Int32Array(0);
  // Per edge, precomputed: node a, unit direction, length, half width,
  // outer reach (half width + sidewalk), median offset and half width.
  const NE = edges.length;
  // The junction polygons and trimmed strips of a real map (world/
  // junctions.js); null on the island (node boxes and capsules).
  const geo = city.roadGeo || null;
  const cellJ = geo ? new Array(W * H).fill(null) : null;
  const ax = new Float64Array(NE), az = new Float64Array(NE), ux = new Float64Array(NE), uz = new Float64Array(NE);
  const len = new Float64Array(NE), hw = new Float64Array(NE), reach = new Float64Array(NE);
  const mo = new Float64Array(NE), mh = new Float64Array(NE);
  let maxReach = 0;
  for (let k = 0; k < NE; k++) {
    const e = edges[k], a = nodes[e.a], b = nodes[e.b];
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1e-6;
    ax[k] = a.x; az[k] = a.z; ux[k] = dx / L; uz[k] = dz / L; len[k] = L;
    hw[k] = e.width / 2;
    mo[k] = medianOffset(e);
    mh[k] = medianHalf(e);
    reach[k] = hw[k] + Math.max(sidewalkOf(e), 2 * mh[k]);
    // A taper or a mitered end reaches a little past the plain strip.
    if (geo) reach[k] = reach[k] * 1.6 + 1;
    if (reach[k] > maxReach) maxReach = reach[k];
  }
  // The same per edge numbers side by side (a, unit direction, length,
  // reach: one cache line an edge) for the reject that geoSurface runs on
  // every edge near a point.
  const ER = new Float64Array(6 * NE);
  for (let k = 0; k < NE; k++) {
    const o = 6 * k;
    ER[o] = ax[k]; ER[o + 1] = az[k]; ER[o + 2] = ux[k]; ER[o + 3] = uz[k]; ER[o + 4] = len[k]; ER[o + 5] = reach[k];
  }
  // Per edge numbers geoSurface reads on every edge near a point, as typed
  // arrays (campaign 3, Agent 8: each call of walkOf, medianBand, curbsAt or
  // supAt that the optimizer leaves out of line boxes its numbers, about 600
  // bytes of garbage a surface ask, 15 KB a drawn frame on South Beach).
  // The same values as those helpers: curb lateral offsets without a taper
  // (COFF +- CHW, as curbsAt adds them), sidewalk and median widths.
  const COFF = new Float64Array(NE), CHW = new Float64Array(NE), ELEN = new Float64Array(NE);
  const WALK = new Float64Array(NE), WALKL = new Float64Array(NE), MEDB = new Float64Array(NE);
  if (geo) {
    for (let k = 0; k < NE; k++) {
      const e = edges[k];
      COFF[k] = (e.off || 0) + (geo.eoff ? geo.eoff[e.id] : 0);
      CHW[k] = e.width / 2;
      ELEN[k] = e.length;
      WALK[k] = walkOf(e);
      WALKL[k] = walkLeftOf(e);
      MEDB[k] = medianBand(e);
    }
  }
  const scratch = [];
  const segD2 = (px, pz, k) => {
    let t = (px - ax[k]) * ux[k] + (pz - az[k]) * uz[k];
    if (t < 0) t = 0; else if (t > len[k]) t = len[k];
    const qx = ax[k] + ux[k] * t - px, qz = az[k] + uz[k] * t - pz;
    return qx * qx + qz * qz;
  };
  function build(c, cx, cz) {
    const mx = (cx + 0.5) * CELL, mz = (cz + 0.5) * CELL;
    scratch.length = 0;
    if (city.edgesNear && NE > 400) city.edgesNear(mx, mz, CELL * 0.7072 + 0.5 + maxReach, scratch);
    else for (let k = 0; k < NE; k++) scratch.push(k);
    const keep = [];
    for (let q = 0; q < scratch.length; q++) {
      const k = scratch[q];
      const r = CELL * 0.7072 + reach[k] + 0.5;
      if (segD2(mx, mz, k) <= r * r) keep.push(k);
    }
    keep.sort((a, b) => a - b);
    cellE[c] = keep.length ? new Int32Array(keep) : EMPTY;
    // Junction boxes: the ends of those edges that reach the cell.
    const nk = [];
    const h = CELL / 2 + 0.5;
    for (let q = 0; q < keep.length; q++) {
      const e = edges[keep[q]];
      for (const id of [e.a, e.b]) {
        const n = nodes[id];
        if (!(n.hx > 0) && !(n.hz > 0)) continue;
        if (Math.abs(n.x - mx) <= h + (n.hx || 0) && Math.abs(n.z - mz) <= h + (n.hz || 0) && !nk.includes(id)) nk.push(id);
      }
    }
    nk.sort((a, b) => a - b);
    cellN[c] = nk.length ? new Int32Array(nk) : EMPTY;
    if (geo) {
      const jl = [];
      for (let q = 0; q < 2 * keep.length; q++) {
        const e = edges[keep[q >> 1]];
        const J = geo.junctions[geo.nodeJ[q & 1 ? e.b : e.a]];
        if (J && !jl.includes(J.id) && J.x0 <= mx + h && J.x1 >= mx - h && J.z0 <= mz + h && J.z1 >= mz - h) jl.push(J.id);
      }
      jl.sort((a, b) => a - b);
      cellJ[c] = jl.length ? new Int32Array(jl) : EMPTY;
    }
    return cellE[c];
  }
  const shore = typeof city.shoreDist === 'function' ? city.shoreDist : null;
  const piers = city.piers || [];
  // (Inner decks by edge id, worked out once; 1 m past each end, so the
  // decks of a bend inside the cluster close over its outer corner.)
  const innerDeck = geo ? new Uint8Array(NE) : null;
  if (geo) for (let k = 0; k < NE; k++) if (isInnerDeck(geo, edges[k])) innerDeck[k] = 1;
  const onInnerDeck = (k, d, s) => {
    if (!innerDeck[k] || d < -1 || d > len[k] + 1) return false;
    const C = curbsAt(geo, edges[k], d < 0 ? 0 : d > len[k] ? len[k] : d);
    return s >= C.l && s <= C.r;
  };

  // Real map: inside a junction polygon is road; else within a strip's
  // curbs between its ends (exact taper and miter), else its sidewalk or
  // median band beside the curbs (from the node at a junction end, where
  // the polygon and the sidewalk corners take over).
  // Edges whose reach covered the last geoSurface point (read at once by
  // surfaceAt for the narrow-gap net below).
  let nearEdges = 0;
  function geoSurface(x, z, c, fills = true) {
    const js = cellJ[c];
    let isle = false;
    for (let q = 0; q < js.length; q++) {
      const J = geo.junctions[js[q]];
      // (The junction's box holds its ring and its gores: off it, neither
      // holds the point.)
      if (x < J.x0 || x > J.x1 || z < J.z0 || z > J.z1) continue;
      // (0.15 R1: a junction's islands are raised, curbed like a median,
      // unless a strip or its paved gap runs there.)
      if (J.islands && inIsland(J, x, z)) { isle = true; continue; }
      if (inJunctionArea(J, x, z)) return 1;
      for (let gq = 0; gq < J.gores.length; gq++) if (pointInRing(J.gores[gq].poly, x, z)) return 1;
    }
    const es = cellE[c];
    let side = false, median = isle;
    nearEdges = 0;
    for (let q = 0; q < es.length; q++) {
      const k = es[q], o = 6 * k;
      // (Out of reach first, then inner: either skips the edge.)
      const rk = ER[o + 5], ox = x - ER[o], oz = z - ER[o + 1];
      const d = ox * ER[o + 2] + oz * ER[o + 3];
      if (d < -rk || d > ER[o + 4] + rk) continue;
      const s = -ox * ER[o + 3] + oz * ER[o + 2];
      if (Math.abs(s) > rk) continue;
      if (geo.inner[k]) {
        // (Q1) A bridge deck inside a junction whose ring does not cover
        // it (a long fork cluster on a causeway, MacArthur at Alton Road:
        // the ring joins the arm mouths in straight lines and the decks
        // between bow out past them over the water): its plain strip is
        // road, as render/citymesh.js innerDeck draws it.
        if (onInnerDeck(k, d, s)) return 1;
        continue;
      }
      const e = edges[k];
      nearEdges++;
      const qa = 2 * k, qb = qa + 1;
      const qf = d < geo.trim[qa] ? qa : d > len[k] - geo.trim[qb] ? qb : -1;
      if (qf >= 0 && geo.jEnd[qf] >= 0) {
        const J = geo.junctions[geo.jEnd[qf]];
        // (Inside a fan junction's mouth hull an arm's sidewalk or median
        // band stops at its mouth, not at its node: on toward the node it
        // ran across the other arms' asphalt, docs/STREETSCAPE.md 3.)
        if (J.fan && pointInRing(fanMouthHull(city, J), x, z)) continue;
      }
      const d0 = geo.jEnd[qa] >= 0 ? 0 : geo.trim[qa] + geo.miter[qa] * s;
      const d1 = geo.jEnd[qb] >= 0 ? len[k] : len[k] - geo.trim[qb] + geo.miter[qb] * s;
      if (d < d0 || d > d1) continue;
      // (curbsAt, in line where no taper applies: same sums, same values.)
      let cl = COFF[k] - CHW[k], cr = COFF[k] + CHW[k];
      if ((geo.taper[qa] > 0 && d < geo.taper[qa]) || (geo.taper[qb] > 0 && d > ELEN[k] - geo.taper[qb])) {
        const C = curbsAt(geo, e, d);
        cl = C.l; cr = C.r;
      }
      if (s >= cl && s <= cr) return 1;
      // At a crop turnaround without corner pads, the raised sidewalk
      // stops at the strip mouth. Keep the road through the turnaround.
      if (qf >= 0 && geo.jEnd[qf] >= 0 && nodes[qf === qa ? e.a : e.b].cropEnd &&
          !geo.junctions[geo.jEnd[qf]].corners.length) continue;
      if (s > cr) {
        // A gap to a facing strip under GAP_MAX: asphalt (gapAt).
        const g = gapAt(k, 0, d);
        if (g > 0) { if (s <= cr + g) return 1; continue; }
        const wr = WALK[k], back = cr + wr;
        // (supAt in line.)
        if (d < geo.sup[4 * k] || d > ELEN[k] - geo.sup[4 * k + 2]) continue;
        // (A side with no sidewalk gets no raised fill either: a narrow
        // gap beside a bare curb is the net's, flat asphalt.)
        if (s <= back || (fills && wr > 0 && (s <= back + fillAt(k, 0, d) || (fills !== 1 && closes(k, x, z, s - back, 1, fills === true ? 2 : 1))))) side = true;
        continue;
      }
      const gl = gapAt(k, 1, d);
      if (gl > 0) { if (s >= cl - gl) return 1; continue; }
      if (d < geo.sup[4 * k + 1] || d > ELEN[k] - geo.sup[4 * k + 3]) continue;
      const m = MEDB[k] > 0;
      const wl = m ? medianAt(city, e, d, cl) : WALKL[k], back = cl - wl;
      if (s >= back) { if (m) median = true; else side = true; } else if (fills && wl > 0 && (s >= back - fillAt(k, 1, d) || (fills !== 1 && closes(k, x, z, back - s, -1, fills === true ? 2 : 1)))) side = true;
    }
    return median ? 3 : side ? 2 : 0;
  }

  // Sliver fills (docs/PLAN_V3.md 13 item 6): where more road space lies
  // within FILL_MAX m beyond the back of an edge's sidewalk or median, the
  // ground between is raised concrete too (drawn by render/citymesh.js
  // from fillOf), so no strip of ground under 1.5 m is left between two
  // roads. Per edge, sampled every FILL_STEP m from strip end to strip end,
  // right side then left; computed the first time it is asked for.
  // (Per edge id, null until asked: a plain array, not a Map, for the
  // lookups geoSurface makes for every edge near a point.)
  const fillCache = new Array(NE).fill(null);
  const NOFILL = new Float32Array(0);
  // (Samples are worked out one at a time when first needed, so no call
  // costs more than a couple of samples; fillOf, for the meshes, works
  // out all of an edge's in its tile's build slice.)
  // Facing strips (docs/PLAN_V3.md 13, ROADS pass 3): along each curb, in
  // FILL_STEP stations, the gap to the nearest curb of another strip that
  // faces it (within 25 degrees of parallel either way) when under GAP_MAX
  // m. That gap is asphalt: no sidewalk, median or fill on that side, so
  // two strips that fork or run close read as one widening surface.
  // Per edge, right then left; a station is worked out when first asked.
  const gapCache = new Array(NE).fill(null);
  // How far from a station point a strip that can face it may be: its
  // node line within hw + |off| + |eoff| + GAP_MAX + 1 (the test below),
  // its strip (city.edgesNear: the node line moved off, plus half its
  // width) within that plus |off| again.
  const GAP_NEAR = [];
  let gapReach = 0;
  if (geo) {
    let mOff = 0, mE = 0;
    for (let k = 0; k < NE; k++) { mOff = Math.max(mOff, Math.abs(edges[k].off || 0)); mE = Math.max(mE, Math.abs(geo.eoff[k] || 0)); }
    gapReach = 2 * mOff + mE + GAP_MAX + 1.5;
  }
  function gapArr(k) {
    let f = gapCache[k];
    if (f) return f;
    const e = edges[k];
    if (geo.inner[k] || e.ped) { gapCache[k] = NOFILL; return NOFILL; }
    const n = Math.max(1, Math.ceil((len[k] - geo.trim[2 * k + 1] - geo.trim[2 * k]) / FILL_STEP)) + 1;
    f = new Float32Array(2 * n).fill(NaN);
    gapCache[k] = f;
    return f;
  }
  function gapStation(k, f, i) {
    f[2 * i] = f[2 * i + 1] = 0;
    const e = edges[k];
    const d0 = geo.trim[2 * k], d1 = len[k] - geo.trim[2 * k + 1];
    const d = Math.min(d1, d0 + i * FILL_STEP);
    const C = curbsAt(geo, e, d);
    const cl = C.l, cr = C.r;
    for (let side = 0; side < 2; side++) {
      const o = side ? cl : cr, dir = side ? -1 : 1;
      const x = ax[k] + ux[k] * d - uz[k] * o, z = az[k] + uz[k] * d + ux[k] * o;
      const nx = -uz[k] * dir, nz = ux[k] * dir;
      const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), ci = cx - gx0, cj = cz - gz0;
      if (ci < 0 || cj < 0 || ci >= W || cj >= H) continue;
      const c = cj * W + ci;
      // (The strips within reach of the station point: the cell's list
      // when it is built; else the city's edge index, asked for no more
      // than a facing curb can be away (a station need not build its 32 m
      // cell, which lists every strip whose sidewalk reaches it).)
      let es = cellE[c], ns;
      if (es) ns = es.length;
      else if (city.edgesNear && NE > 400) { es = GAP_NEAR; ns = city.edgesNear(x, z, gapReach, GAP_NEAR).length; }
      else { es = build(c, cx, cz); ns = es.length; }
      let best = Infinity;
      for (let q = 0; q < ns; q++) {
        const k2 = es[q];
        if (k2 === k || geo.inner[k2] || edges[k2].ped || !!edges[k2].bridge !== !!e.bridge) continue;
        if (Math.abs(ux[k] * ux[k2] + uz[k] * uz[k2]) < GAP_COS) continue;
        const out = hw[k2] + Math.abs(edges[k2].off || 0) + Math.abs(geo.eoff[k2]) + GAP_MAX + 1;
        if (segD2(x, z, k2) > out * out) continue;
        const d2 = (x - ax[k2]) * ux[k2] + (z - az[k2]) * uz[k2];
        if (d2 < geo.trim[2 * k2] - 1 || d2 > len[k2] - geo.trim[2 * k2 + 1] + 1) continue;
        const s2 = -(x - ax[k2]) * uz[k2] + (z - az[k2]) * ux[k2];
        const C2 = curbsAt(geo, edges[k2], Math.max(0, Math.min(len[k2], d2)));
        const facing = nx * -uz[k2] + nz * ux[k2];
        let g;
        if (s2 > C2.r && facing < 0) g = s2 - C2.r;
        else if (s2 < C2.l && facing > 0) g = C2.l - s2;
        else continue;
        // (Its own partner across a real median: a median, not a gap.)
        if (side && e.curbs && edges[k2].curbs && facing > 0 && edges[k2].name === e.name && g >= medianFrom(e)) continue;
        if (g < best) best = g;
      }
      if (best <= GAP_MAX && best > 0.02) f[2 * i + side] = best + 0.05;
      else if (!(best <= GAP_MAX)) {
        // (WP3, no slivers: no facing strip, but a strip at another angle
        // or a junction's asphalt within SLIVER_MAX m of the curb: the
        // ground between is a sliver, paved like a facing gap.)
        const sn = e.ped ? 0 : sliverGap(k, x, z, nx, nz);
        if (sn > 0) f[2 * i + side] = sn;
      }
    }
  }
  // Carriageway beyond (x, z) along (nx, nz) within SLIVER_MAX m: junction
  // areas, gores and strips between their curbs, no gaps (so no chain, no
  // recursion). Returns the paved width (m from the curb), 0 for none.
  function sliverGap(k, x, z, nx, nz) {
    const br = !!edges[k].bridge;
    for (let q = 0; q < SLIVER_PROBES.length; q++) {
      const t = SLIVER_PROBES[q];
      if (hardRoadAt(x + nx * t, z + nz * t, k, br)) return t + 0.05;
    }
    return 0;
  }
  function hardRoadAt(x, z, kSkip, br) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const i = cx - gx0, j = cz - gz0;
    if (i < 0 || j < 0 || i >= W || j >= H) return false;
    const c = j * W + i;
    if (!cellE[c]) build(c, cx, cz);
    const js = cellJ[c];
    if (!br) {
      for (let q = 0; q < js.length; q++) {
        const J = geo.junctions[js[q]];
        if (x < J.x0 || x > J.x1 || z < J.z0 || z > J.z1) continue;
        if (inJunctionArea(J, x, z)) return true;
        for (let gq = 0; gq < J.gores.length; gq++) if (pointInRing(J.gores[gq].poly, x, z)) return true;
      }
    }
    const es = cellE[c];
    for (let q = 0; q < es.length; q++) {
      const k = es[q];
      if (k === kSkip || geo.inner[k]) continue;
      const o = 6 * k, rk = ER[o + 5], ox = x - ER[o], oz = z - ER[o + 1];
      const d = ox * ER[o + 2] + oz * ER[o + 3];
      if (d < -rk || d > ER[o + 4] + rk) continue;
      const s = -ox * ER[o + 3] + oz * ER[o + 2];
      if (Math.abs(s) > rk) continue;
      const e2 = edges[k];
      if (e2.ped || !!e2.bridge !== br) continue;
      const qa = 2 * k, qb = qa + 1;
      const d0 = geo.jEnd[qa] >= 0 ? 0 : geo.trim[qa] + geo.miter[qa] * s;
      const d1 = geo.jEnd[qb] >= 0 ? len[k] : len[k] - geo.trim[qb] + geo.miter[qb] * s;
      if (d < d0 || d > d1) continue;
      const C = curbsAt(geo, e2, d);
      if (s >= C.l && s <= C.r) return true;
    }
    return false;
  }
  function gapAt(k, side, d) {
    const f = gapArr(k);
    if (!f.length) return 0;
    const d0 = geo.trim[2 * k], d1 = len[k] - geo.trim[2 * k + 1];
    if (d < d0 - 0.01 || d > d1 + 0.01) return 0;
    const n = f.length / 2;
    const i = Math.min(n - 1, Math.max(0, Math.floor((d - d0) / FILL_STEP))), j = Math.min(n - 1, i + 1);
    if (Number.isNaN(f[2 * i])) gapStation(k, f, i);
    if (Number.isNaN(f[2 * j])) gapStation(k, f, j);
    return Math.max(f[2 * i + side], f[2 * j + side]);
  }
  function gapOf(k) {
    const f = gapArr(k);
    for (let i = 0; i < f.length / 2; i++) if (Number.isNaN(f[2 * i])) gapStation(k, f, i);
    return f;
  }

  function fillArr(k) {
    let f = fillCache[k];
    if (f) return f;
    const e = edges[k];
    if (geo.inner[k] || e.bridge || e.causeway || e.ped) { fillCache[k] = NOFILL; return NOFILL; }
    const n = Math.max(1, Math.ceil((len[k] - geo.trim[2 * k + 1] - geo.trim[2 * k]) / FILL_STEP)) + 1;
    f = new Float32Array(2 * n).fill(NaN);
    fillCache[k] = f;
    return f;
  }
  function fillOf(k) {
    const f = fillArr(k);
    for (let i = 0; i < f.length / 2; i++) if (Number.isNaN(f[2 * i])) station(k, f, i);
    return f;
  }
  function station(k, f, i) {
    const e = edges[k];
    const qa = 2 * k, qb = qa + 1;
    const d0 = geo.trim[qa], d1 = len[k] - geo.trim[qb];
    f[2 * i] = f[2 * i + 1] = 0;
    {
      const d = Math.min(d1, d0 + i * FILL_STEP);
      const C = curbsAt(geo, e, d);
      const cl = C.l, cr = C.r;
      const backR = cr + walkOf(e), backL = cl - (medianBand(e) > 0 ? medianAt(city, e, d, cl) : walkLeftOf(e));
      for (let side = 0; side < 2; side++) {
        if (supAt(geo, e, side, d) || gapAt(k, side, d) > 0) continue;
        const b = side ? backL : backR, dir = side ? -1 : 1;
        // (No fill beside a bare curb: see geoSurface.)
        if (side ? !(cl - backL > 0) : !(backR - cr > 0)) continue;
        const bx = ax[k] + ux[k] * d - uz[k] * b, bz = az[k] + uz[k] * d + ux[k] * b;
        // (None where the back of sidewalk is already on road space.)
        if (baseSurface(bx + -uz[k] * dir * 0.05, bz + ux[k] * dir * 0.05) !== 0) continue;
        let gap = gapFrom(k, bx, bz, -uz[k] * dir, ux[k] * dir);
        if (!(gap > 0) && GAP.near) {
          // Other road space in reach that the outer edges did not explain
          // (a sidewalk corner, a strip end): probe out along the normal.
          let open = false;
          for (let t = 0.05; t < FILL_MAX + 0.2; t += 0.2) {
            const o = b + dir * t;
            const x = ax[k] + ux[k] * d - uz[k] * o, z = az[k] + uz[k] * d + ux[k] * o;
            if (baseSurface(x, z) === 0) open = true;
            else if (open) { gap = t; break; }
          }
        }
        if (gap > 0) f[2 * i + side] = gap + 0.1;
      }
    }
  }
  // Fill width at d m along edge k on side 0 (right) or 1 (left), linear
  // between samples.
  function fillAt(k, side, d) {
    const f = fillArr(k);
    if (!f.length) return 0;
    const d0 = geo.trim[2 * k];
    const u = (d - d0) / FILL_STEP;
    if (u < 0 || u > f.length / 2 - 1 + 1e-9) {
      const d1 = len[k] - geo.trim[2 * k + 1];
      if (u < 0 || d > d1) return 0;
    }
    const n = f.length / 2;
    const i = Math.min(n - 1, Math.max(0, Math.floor(u)));
    const j = Math.min(n - 1, i + 1);
    // The last sample sits at the strip end, less than a step after the one before.
    const di = d0 + i * FILL_STEP, dj = j === n - 1 ? len[k] - geo.trim[2 * k + 1] : d0 + j * FILL_STEP;
    const w = dj > di ? Math.max(0, Math.min(1, (d - di) / (dj - di))) : 0;
    if (Number.isNaN(f[2 * i])) station(k, f, i);
    if (Number.isNaN(f[2 * j])) station(k, f, j);
    // (The wider of the two samples, over the whole step: a gap that
    // opens between two samples is still covered.)
    return w > 0 || i === j ? Math.max(f[2 * i + side], f[2 * j + side]) : f[2 * i + side];
  }
  // The open gap (m, along the outward normal nx, nz) from (x, z) to the
  // nearest other road space, when under FILL_MAX; else 0. Analytic: the
  // outer edges (back of sidewalk or median) of the edges near, and the
  // junction rings.
  const GAP = { near: false };
  function gapFrom(k, x, z, nx, nz) {
    GAP.near = false;
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const i = cx - gx0, j = cz - gz0;
    if (i < 0 || j < 0 || i >= W || j >= H) return 0;
    const c = j * W + i;
    const es = cellE[c] || build(c, cx, cz);
    let best = Infinity;
    for (let q = 0; q < es.length; q++) {
      const k2 = es[q];
      if (k2 === k || geo.inner[k2]) continue;
      const e2 = edges[k2];
      const out = reach[k2] / 1.6 + FILL_MAX;
      if (segD2(x, z, k2) > out * out) continue;
      GAP.near = true;
      const d2 = (x - ax[k2]) * ux[k2] + (z - az[k2]) * uz[k2];
      const qa = 2 * k2, qb = qa + 1;
      const s2 = -(x - ax[k2]) * uz[k2] + (z - az[k2]) * ux[k2];
      // Within that edge's span (a junction end: from its node, as the
      // ground's bands run).
      const lo = geo.jEnd[qa] >= 0 ? 0 : geo.trim[qa] + geo.miter[qa] * s2, hi = geo.jEnd[qb] >= 0 ? len[k2] : len[k2] - geo.trim[qb] + geo.miter[qb] * s2;
      if (d2 < lo - 1 || d2 > hi + 1) continue;
      const C = curbsAt(geo, e2, d2);
      const cl = C.l, cr = C.r;
      const oR = cr + walkOf(e2), oL = cl - (medianBand(e2) > 0 ? medianAt(city, e2, d2, cl) : walkLeftOf(e2));
      if (s2 <= oR && s2 >= oL) continue;
      const right = s2 > oR;
      let g = right ? s2 - oR : oL - s2;
      const cos = (right ? -1 : 1) * (nx * -uz[k2] + nz * ux[k2]);
      // Along our own normal (facing it: cos > 0).
      if (cos < 0.2) continue;
      g /= cos;
      if (g < best) best = g;
    }
    const js = cellJ[c];
    for (let q = 0; q < js.length; q++) {
      const J = geo.junctions[js[q]];
      if (x < J.x0 - FILL_MAX || x > J.x1 + FILL_MAX || z < J.z0 - FILL_MAX || z > J.z1 + FILL_MAX) continue;
      // March out along the normal to the ring (0.2 m steps).
      for (let t = 0.1; t < Math.min(best, FILL_MAX + 0.2); t += 0.2) {
        if (inJunctionArea(J, x + nx * t, z + nz * t)) { best = t; break; }
      }
    }
    return best < FILL_MAX + 0.15 && best > 0.15 ? best : 0;
  }
  // Exact close, per query: a point `t` m beyond the back of edge k's
  // sidewalk or median (dir 1 right, -1 left) is filled when more road
  // space lies within CLOSE_MAX m of that back along the edge's normal. The
  // sampled fills above cover almost all of it; this makes it certain, so
  // no strip of ground under 1.5 m is left between two roads (test (d)).
  // Only points in that narrow band pay for the few extra probes.
  const CLOSE_MAX = 1.8, CLOSE_STEP = 0.25;
  function closes(k, x, z, t, dir, level) {
    if (!(t > 0) || t > CLOSE_MAX) return false;
    const nx = -uz[k] * dir, nz = ux[k] * dir;
    for (let g = CLOSE_STEP; t + g <= CLOSE_MAX + 1e-9; g += CLOSE_STEP) {
      if (probeSurface(x + nx * g, z + nz * g, level) !== 0) return true;
    }
    return false;
  }
  // Road space as the close sees it: strips, sidewalks, medians and the
  // sampled fills; level 2 also sees other edges' closes (whose own probes
  // then run at level 1: one step of chaining, no deeper).
  function probeSurface(x, z, level) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const i = cx - gx0, j = cz - gz0;
    if (i < 0 || j < 0 || i >= W || j >= H) return 0;
    const c = j * W + i;
    if (!cellE[c]) build(c, cx, cz);
    return geoSurface(x, z, c, level);
  }
  function baseSurface(x, z) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const i = cx - gx0, j = cz - gz0;
    if (i < 0 || j < 0 || i >= W || j >= H) return 0;
    const c = j * W + i;
    if (!cellE[c]) build(c, cx, cz);
    return geoSurface(x, z, c, false);
  }

  // The narrow-gap net: ground that is off every road but has road space
  // on two opposite sides within NET_MAX m (2.75) of each other (in one of four
  // directions) is road space too, flat like asphalt. It catches what the per-edge rules above leave at strip
  // ends and suppressed sides, so no strip of ground under 1.5 m survives
  // between two roads. Only points within reach of an edge get here;
  // results are kept in a small cache on a 0.25 m lattice.
  const NET_MAX = 2.0, NET_STEP = 0.25;
  const NET_DIRS = [1, 0, 0, 1, Math.SQRT1_2, Math.SQRT1_2, Math.SQRT1_2, -Math.SQRT1_2];
  // The caches: direct-mapped tables of lattice points (2^NET_BITS slots,
  // a newer point takes the slot over). The answer is a pure function of
  // the point, so what is kept only changes the cost, never the answer;
  // integer keys in typed arrays, so a lookup allocates nothing (a Map
  // boxed the large keys of far points).
  const NET_BITS = 15;
  const netTable = () => ({ qx: new Int32Array(1 << NET_BITS), qz: new Int32Array(1 << NET_BITS), v: new Int8Array(1 << NET_BITS).fill(-1) });
  const netCache = netTable(), netCache1 = netTable();
  // baseSurface at the net's probe points. The probes of a lattice point
  // along x and z land on the 1/8 m lattice, and its neighbors' probes
  // land on the same points (up to 16 times over), so those answers are
  // kept: exact points only (x and z whole eighths), the same answer.
  const BL_BITS = 16;
  const blX = new Int32Array(1 << BL_BITS), blZ = new Int32Array(1 << BL_BITS), blV = new Int8Array(1 << BL_BITS).fill(-1);
  function baseLat(x, z) {
    const kx = x * 8, kz = z * 8;
    if ((kx | 0) !== kx || (kz | 0) !== kz) return baseSurface(x, z);
    const slot = (Math.imul(kx, 0x9e3779b1) ^ Math.imul(kz, 0x7feb352d)) >>> (32 - BL_BITS);
    if (blV[slot] >= 0 && blX[slot] === kx && blZ[slot] === kz) return blV[slot];
    const v = baseSurface(x, z);
    blX[slot] = kx; blZ[slot] = kz; blV[slot] = v;
    return v;
  }
  // The net worked out ahead (scripts/bakenet.mjs, world/net/<map>.js):
  // every lattice point off the roads whose answer is not 0, for the whole
  // map, in boxes of PACK_BOX points a side. With it a point's answer is
  // one look in a short sorted list and nothing is ever "not worked out
  // yet": the flood for the drawn net, the cars' ground and the people's
  // road sense (surfaceTry) all have it at once, whatever was asked before
  // (without it the people's answers came sooner where the street stream
  // had flooded already: the play turned on the stream's timing). The
  // answers are the same ones (test/netpack.test.js; `bakenet --check`
  // over the whole map), so a map without a pack has the same ground,
  // only slower.
  // Bytes: 1 (version), PACK_BOX, the first box's first point (x, z,
  // signed), boxes across and down, then each box's byte length, then the
  // boxes: runs in reading order, each a varint
  //   (points skipped since the last run) * 4 + (answer - 1) * 2 + more
  // and, when more, a varint of the run's length - 2.
  const PACK_BOX = 240;
  let pack = null;
  function usePack(bytes) {
    pack = null;
    if (!bytes || !geo) return false;
    let p = 0;
    const varint = () => { let v = 0, m = 1, b; do { b = bytes[p++]; v += (b & 127) * m; m *= 128; } while (b > 127); return v; };
    const signed = () => { const v = varint(); return v % 2 ? -(v + 1) / 2 : v / 2; };
    if (varint() !== 1 || varint() !== PACK_BOX) throw new Error('net pack: not this version');
    const qx0 = signed(), qz0 = signed(), nx = varint(), nz = varint();
    const at = new Uint32Array(nx * nz + 1);
    let sum = 0;
    for (let b = 0; b < nx * nz; b++) { at[b] = sum; sum += varint(); }
    at[nx * nz] = sum;
    if (p + sum !== bytes.length) throw new Error('net pack: cut short');
    for (let b = 0; b <= nx * nz; b++) at[b] += p;
    pack = { bytes, qx0, qz0, nx, nz, at, runs: new Array(nx * nz).fill(null) };
    return true;
  }
  const NO_RUNS = new Uint32Array(0);
  // A box's runs, each first point << 10 | (length - 1) << 2 | answer.
  function packRuns(b) {
    const bytes = pack.bytes, end = pack.at[b + 1];
    if (pack.at[b] === end) return (pack.runs[b] = NO_RUNS);
    let n = 0;
    for (let p = pack.at[b]; p < end; p++) if (bytes[p] < 128) n++;
    const out = new Uint32Array(n); // (an upper count: a length varint is one too)
    let p = pack.at[b], at = 0, k = 0;
    while (p < end) {
      let t = 0, m = 1, c;
      do { c = bytes[p++]; t += (c & 127) * m; m *= 128; } while (c > 127);
      let l = 1;
      if (t & 1) { l = 0; m = 1; do { c = bytes[p++]; l += (c & 127) * m; m *= 128; } while (c > 127); l += 2; }
      at += Math.floor(t / 4);
      out[k++] = at * 1024 + (l - 1) * 4 + ((t >> 1) & 1) + 1;
      at += l;
    }
    return (pack.runs[b] = out.subarray(0, k));
  }
  // The pack's answer at a lattice point off the roads: 0, 1 or 2; -1
  // outside the pack (worked out as ever).
  function packAt(qx, qz) {
    const i = qx - pack.qx0, j = qz - pack.qz0;
    if (i < 0 || j < 0) return -1;
    const bi = Math.floor(i / PACK_BOX), bj = Math.floor(j / PACK_BOX);
    if (bi >= pack.nx || bj >= pack.nz) return -1;
    const b = bj * pack.nx + bi;
    const runs = pack.runs[b] || packRuns(b);
    const at = (j - bj * PACK_BOX) * PACK_BOX + (i - bi * PACK_BOX);
    let lo = 0, hi = runs.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1, r = runs[mid], s0 = Math.floor(r / 1024);
      if (at < s0) hi = mid - 1;
      else if (at > s0 + ((r >> 2) & 255)) lo = mid + 1;
      else return r & 3;
    }
    return 0;
  }
  // For the pack's maker: the answers of one box of the lattice, first
  // point (qx0, qz0), as the bytes above. Every point that can have one
  // is asked: an answer needs road ground within 2 * NET_MAX m (a pair of
  // round one's fills NET_MAX apart, each with road NET_MAX from it), so
  // only 4 m squares farther than that from every strip's reach and every
  // junction's box are left out.
  function netScan(qx0, qz0) {
    const out = [];
    const varint = (v) => { while (v > 127) { out.push((v % 128) | 128); v = Math.floor(v / 128); } out.push(v); };
    const SQ = 16, R = 2 * NET_MAX + SQ * NET_STEP * 0.7072 + 0.01, live = new Uint8Array((PACK_BOX / SQ) ** 2);
    const bx0 = qx0 * NET_STEP, bz0 = qz0 * NET_STEP, side = PACK_BOX * NET_STEP;
    scratch.length = 0;
    const far = side * 0.7072 + R + maxReach * 1.4143;
    if (city.edgesNear && NE > 400) city.edgesNear(bx0 + side / 2, bz0 + side / 2, far + 100, scratch); // (and the edges of any junction that near)
    else for (let k = 0; k < NE; k++) scratch.push(k);
    const near = Array.from(scratch);
    const js = new Set();
    for (const k of near) for (const id of [edges[k].a, edges[k].b]) if (geo.nodeJ[id] >= 0) js.add(geo.nodeJ[id]);
    for (let a = 0; a < live.length; a++) {
      const mx = bx0 + ((a % (PACK_BOX / SQ)) + 0.5) * SQ * NET_STEP, mz = bz0 + (Math.floor(a / (PACK_BOX / SQ)) + 0.5) * SQ * NET_STEP;
      for (const k of near) {
        // (The reach box of a strip, ends and all, is within reach * sqrt 2 of its line.)
        const ox = mx - ax[k], oz = mz - az[k], d = Math.max(0, Math.min(len[k], ox * ux[k] + oz * uz[k]));
        const r = reach[k] * 1.4143 + R;
        if ((ox - ux[k] * d) ** 2 + (oz - uz[k] * d) ** 2 <= r * r) { live[a] = 1; break; }
      }
      if (!live[a]) for (const id of js) {
        const J = geo.junctions[id];
        if (J && mx >= J.x0 - R && mx <= J.x1 + R && mz >= J.z0 - R && mz <= J.z1 + R) { live[a] = 1; break; }
      }
    }
    let end = 0;
    for (let r = 0; r < PACK_BOX; r++) {
      for (let c = 0; c < PACK_BOX; c++) {
        if (!live[Math.floor(r / SQ) * (PACK_BOX / SQ) + Math.floor(c / SQ)]) continue;
        const z = (qz0 + r) * NET_STEP;
        const v = baseLat((qx0 + c) * NET_STEP, z) ? 0 : netWork((qx0 + c) * NET_STEP, z);
        if (!v) continue;
        let e = c + 1;
        while (e < PACK_BOX && !baseLat((qx0 + e) * NET_STEP, z) && netWork((qx0 + e) * NET_STEP, z) === v) e++;
        varint((r * PACK_BOX + c - end) * 4 + (v - 1) * 2 + (e - c > 1 ? 1 : 0));
        if (e - c > 1) varint(e - c - 2);
        end = r * PACK_BOX + e;
        c = e - 1;
      }
    }
    return out;
  }
  // Two rounds: the second sees what the first filled, so a fill never
  // leaves a new narrow strip beside itself.
  function net1(x, z) {
    return baseLat(x, z) || netRound(x, z, netCache1, 0);
  }
  // The net's answer at a lattice point from the pack (road ground at the
  // point itself is the answer, as netRound has it), -1 without one.
  function packNet(qx, qz) {
    if (!pack) return -1;
    return baseLat(qx * NET_STEP, qz * NET_STEP) || packAt(qx, qz);
  }
  function netAt(x, z) {
    if (pack) {
      const k = packNet(Math.round(x / NET_STEP), Math.round(z / NET_STEP));
      if (k >= 0) return k;
    }
    return netRound(x, z, netCache, 1);
  }
  // (The answer worked out, pack or none: the pack's maker and its check.)
  function netWork(x, z) {
    return netRound(x, z, netCache, 1);
  }
  // (Round `second` probes with net1, the first with baseSurface; the
  // point goes in through NQ, as GQ above.)
  const NQ = new Float64Array(2);
  function netRound(x, z, cache, second) {
    NQ[0] = x; NQ[1] = z;
    return netRoundQ(cache, second);
  }
  function netRoundQ(cache, second) {
    let x = NQ[0], z = NQ[1];
    const qx = Math.round(x / NET_STEP), qz = Math.round(z / NET_STEP);
    // (A point off the int32 range is worked out every time.)
    const keyed = (qx | 0) === qx && (qz | 0) === qz;
    const slot = keyed ? (Math.imul(qx, 0x9e3779b1) ^ Math.imul(qz, 0x7feb352d)) >>> (32 - NET_BITS) : 0;
    if (keyed && cache.v[slot] >= 0 && cache.qx[slot] === qx && cache.qz[slot] === qz) return cache.v[slot];
    // Worked out at the lattice point, so the answer is one value per cell
    // whatever point of the cell asked first.
    x = qx * NET_STEP;
    z = qz * NET_STEP;
    let out = second ? net1(x, z) : 0;
    // (A pair with road on one side settles it; a raised pair is kept
    // unless another direction finds road.)
    for (let q = 0, raised = !out; q < 8 && (!out || (raised && out !== 1)); q += 2) {
      const ux2 = NET_DIRS[q], uz2 = NET_DIRS[q + 1];
      let a = 0, sa = 0;
      for (let g = NET_STEP / 2; g <= NET_MAX; g += NET_STEP / 2) {
        sa = second ? net1(x + ux2 * g, z + uz2 * g) : baseLat(x + ux2 * g, z + uz2 * g);
        if (sa) { a = g; break; }
      }
      if (!a) continue;
      for (let g = NET_STEP / 2; a + g <= NET_MAX + 1e-9; g += NET_STEP / 2) {
        const sb = second ? net1(x - ux2 * g, z - uz2 * g) : baseLat(x - ux2 * g, z - uz2 * g);
        // Flat road ground where road lies on either side; between two
        // raised sides (sidewalk or median each way) raised sidewalk, one
        // island, not a slot 15 cm deep (render/citymesh.js netRoads
        // draws both, so neither is an unseen step).
        if (sb) { out = sa === 1 || sb === 1 ? 1 : 2; break; }
      }
    }
    if (keyed) { cache.qx[slot] = qx; cache.qz[slot] = qz; cache.v[slot] = out; }
    return out;
  }

  // The net as rectangles, for the meshes (render/citymesh.js netRoads):
  // the lattice cells of the box x0..x1, z0..z1 (cell centers; x1, z1
  // exclusive) that the per-edge rules leave off the road but netAt
  // fills with `kind`, merged along x and then down z into [xa, za, xb, zb] quads
  // pushed on `out` (not cleared). The same lattice and the same netAt as
  // the physics, so what is drawn as asphalt is what drives as road.
  // Found from seeds on a 1 m lattice (every fourth point each way, the
  // same points whatever the box) and grown over their neighbors, so a
  // patch is drawn whole; one that holds no seed point (under 1 m2 or so)
  // is not drawn. A seed is only tried where two roads (or a road and a
  // junction) come within reach: a net cell has road space on two sides.
  const NQ_SEED = 4, NQ_SLACK = 0.3;
  const nqSeen = new Set(), nqCells = [], nqStack = [], nqOpen = [];
  // Could (x, z) be net ground? Road space of two roads (strips with their
  // sidewalk, median and fill, or a junction's box) within NET_MAX, one
  // of them within half of it.
  function twoRoads(x, z, slack) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const i = cx - gx0, j = cz - gz0;
    if (i < 0 || j < 0 || i >= W || j >= H) return false;
    const c = j * W + i;
    const es = cellE[c] || build(c, cx, cz);
    const far = NET_MAX + NQ_SLACK + slack, close = NET_MAX / 2 + NQ_SLACK + slack;
    let n = 0, best = Infinity;
    const js = cellJ[c];
    for (let q = 0; q < js.length; q++) {
      const J = geo.junctions[js[q]];
      if (x < J.x0 - far || x > J.x1 + far || z < J.z0 - far || z > J.z1 + far) continue;
      const dd = inJunctionArea(J, x, z) ? 0 : ringDist(J.ring, x, z);
      if (dd > far) continue;
      n++;
      if (dd < best) best = dd;
    }
    for (let q = 0; q < es.length; q++) {
      const k = es[q];
      if (geo.inner[k]) continue;
      const d = (x - ax[k]) * ux[k] + (z - az[k]) * uz[k];
      if (d < -far || d > len[k] + far) continue;
      const s = -(x - ax[k]) * uz[k] + (z - az[k]) * ux[k];
      if (s > reach[k] + far || s < -reach[k] - far) continue;
      const e = edges[k];
      const C = curbsAt(geo, e, d < 0 ? 0 : d > len[k] ? len[k] : d);
      // (Past the side's sidewalk or median band.)
      const over = s > C.r ? s - C.r - walkOf(e) : C.l - s - Math.max(walkLeftOf(e), medianBand(e));
      const along = d < 0 ? -d : d > len[k] ? d - len[k] : 0;
      const dd = over > along ? over : along;
      if (dd > far) continue;
      n++;
      if (dd < best) best = dd;
    }
    return n >= 2 && best <= close;
  }
  const nqIs = (qx, qz, kind) => {
    const x = qx * NET_STEP, z = qz * NET_STEP;
    return baseSurface(x, z) === 0 && baseAt(x, z) === 0 && netAt(x, z) === kind;
  };
  // nqIs in slices: one cell's net answer can take thousands of ground
  // probes where nothing near is known yet (5 to 10 ms at 1x), so the
  // second round's probes are made one at a time, with a stop wherever
  // over() says so. The same answer (and the same cache) as netAt.
  // nqIs when it is cheap (off the net's ground, or the cell already
  // worked out): 1 or 0, else -1 (ask nqIsJob). The flood asks this first,
  // so a known cell costs no generator (they were the larger part of the
  // street stream's garbage: stream-drive --alloc).
  function nqIsTry(qx, qz, kind) {
    const x = qx * NET_STEP, z = qz * NET_STEP;
    if (baseSurface(x, z) !== 0 || baseAt(x, z) !== 0) return 0;
    if (pack) { const k = packNet(qx, qz); if (k >= 0) return k === kind ? 1 : 0; }
    if ((qx | 0) !== qx || (qz | 0) !== qz) return -1;
    const c = netCache;
    const slot = (Math.imul(qx, 0x9e3779b1) ^ Math.imul(qz, 0x7feb352d)) >>> (32 - NET_BITS);
    return c.v[slot] >= 0 && c.qx[slot] === qx && c.qz[slot] === qz ? (c.v[slot] === kind ? 1 : 0) : -1;
  }
  function* nqIsJob(qx, qz, kind, over) {
    const x = qx * NET_STEP, z = qz * NET_STEP;
    if (baseSurface(x, z) !== 0 || baseAt(x, z) !== 0) return false;
    if (pack) { const k = packNet(qx, qz); if (k >= 0) return k === kind; }
    const c = netCache;
    const keyed = (qx | 0) === qx && (qz | 0) === qz;
    const slot = keyed ? (Math.imul(qx, 0x9e3779b1) ^ Math.imul(qz, 0x7feb352d)) >>> (32 - NET_BITS) : 0;
    if (keyed && c.v[slot] >= 0 && c.qx[slot] === qx && c.qz[slot] === qz) return c.v[slot] === kind;
    // netRound(x, z, netCache, net1) with a stop between probes.
    let out = net1Try(x, z);
    if (out < 0) out = yield* net1Job(x, z, over);
    for (let q = 0, raised = !out; q < 8 && (!out || (raised && out !== 1)); q += 2) {
      const ux2 = NET_DIRS[q], uz2 = NET_DIRS[q + 1];
      let a = 0, sa = 0;
      for (let g = NET_STEP / 2; g <= NET_MAX; g += NET_STEP / 2) {
        if (over()) yield 'net';
        sa = net1Try(x + ux2 * g, z + uz2 * g);
        if (sa < 0) sa = yield* net1Job(x + ux2 * g, z + uz2 * g, over);
        if (sa) { a = g; break; }
      }
      if (!a) continue;
      for (let g = NET_STEP / 2; a + g <= NET_MAX + 1e-9; g += NET_STEP / 2) {
        if (over()) yield 'net';
        let sb = net1Try(x - ux2 * g, z - uz2 * g);
        if (sb < 0) sb = yield* net1Job(x - ux2 * g, z - uz2 * g, over);
        if (sb) { out = sa === 1 || sb === 1 ? 1 : 2; break; }
      }
    }
    if (keyed) { c.qx[slot] = qx; c.qz[slot] = qz; c.v[slot] = out; }
    return out === kind;
  }
  // net1 in slices: netRound(x, z, netCache1, baseSurface) with a stop
  // between its probes (over() is asked every NQ_PROBE probes: a clock
  // read per probe cost more than the probes near known ground); the
  // same answer and cache.
  const NQ_PROBE = 24;
  let probes = 0;
  const stop = (over) => ++probes >= NQ_PROBE && ((probes = 0), over());
  // net1 when it is cheap (road space there, or the point already worked
  // out), else -1: spares a generator for most probes.
  function net1Try(x, z) {
    const b = baseLat(x, z);
    if (b) return b;
    const c = netCache1;
    const qx = Math.round(x / NET_STEP), qz = Math.round(z / NET_STEP);
    if ((qx | 0) !== qx || (qz | 0) !== qz) return -1;
    const slot = (Math.imul(qx, 0x9e3779b1) ^ Math.imul(qz, 0x7feb352d)) >>> (32 - NET_BITS);
    return c.v[slot] >= 0 && c.qx[slot] === qx && c.qz[slot] === qz ? c.v[slot] : -1;
  }
  function* net1Job(x, z, over) {
    const b = baseLat(x, z);
    if (b) return b;
    const c = netCache1;
    const qx = Math.round(x / NET_STEP), qz = Math.round(z / NET_STEP);
    const keyed = (qx | 0) === qx && (qz | 0) === qz;
    const slot = keyed ? (Math.imul(qx, 0x9e3779b1) ^ Math.imul(qz, 0x7feb352d)) >>> (32 - NET_BITS) : 0;
    if (keyed && c.v[slot] >= 0 && c.qx[slot] === qx && c.qz[slot] === qz) return c.v[slot];
    x = qx * NET_STEP;
    z = qz * NET_STEP;
    let out = 0;
    for (let q = 0, raised = true; q < 8 && (!out || (raised && out !== 1)); q += 2) {
      const ux2 = NET_DIRS[q], uz2 = NET_DIRS[q + 1];
      let a = 0, sa = 0;
      for (let g = NET_STEP / 2; g <= NET_MAX; g += NET_STEP / 2) {
        if (stop(over)) yield 'net';
        sa = baseLat(x + ux2 * g, z + uz2 * g);
        if (sa) { a = g; break; }
      }
      if (!a) continue;
      for (let g = NET_STEP / 2; a + g <= NET_MAX + 1e-9; g += NET_STEP / 2) {
        if (stop(over)) yield 'net';
        const sb = baseLat(x - ux2 * g, z - uz2 * g);
        if (sb) { out = sa === 1 || sb === 1 ? 1 : 2; break; }
      }
    }
    if (keyed) { c.qx[slot] = qx; c.qz[slot] = qz; c.v[slot] = out; }
    return out;
  }
  // netAt in slices (netRound(x, z, netCache, net1) with a stop between
  // probes and inside each cold net1): the same answer and the same cache.
  function* netAtJob(x, z, over) {
    const c = netCache;
    const qx = Math.round(x / NET_STEP), qz = Math.round(z / NET_STEP);
    if (pack) { const k = packNet(qx, qz); if (k >= 0) return k; }
    const keyed = (qx | 0) === qx && (qz | 0) === qz;
    const slot = keyed ? (Math.imul(qx, 0x9e3779b1) ^ Math.imul(qz, 0x7feb352d)) >>> (32 - NET_BITS) : 0;
    if (keyed && c.v[slot] >= 0 && c.qx[slot] === qx && c.qz[slot] === qz) return c.v[slot];
    x = qx * NET_STEP;
    z = qz * NET_STEP;
    if (stop(over)) yield 'net';
    let out = net1Try(x, z);
    if (out < 0) out = yield* net1Job(x, z, over);
    for (let q = 0, raised = !out; q < 8 && (!out || (raised && out !== 1)); q += 2) {
      const ux2 = NET_DIRS[q], uz2 = NET_DIRS[q + 1];
      let a = 0, sa = 0;
      for (let g = NET_STEP / 2; g <= NET_MAX; g += NET_STEP / 2) {
        if (stop(over)) yield 'net';
        sa = net1Try(x + ux2 * g, z + uz2 * g);
        if (sa < 0) sa = yield* net1Job(x + ux2 * g, z + uz2 * g, over);
        if (sa) { a = g; break; }
      }
      if (!a) continue;
      for (let g = NET_STEP / 2; a + g <= NET_MAX + 1e-9; g += NET_STEP / 2) {
        if (stop(over)) yield 'net';
        let sb = net1Try(x - ux2 * g, z - uz2 * g);
        if (sb < 0) sb = yield* net1Job(x - ux2 * g, z - uz2 * g, over);
        if (sb) { out = sa === 1 || sb === 1 ? 1 : 2; break; }
      }
    }
    if (keyed) { c.qx[slot] = qx; c.qz[slot] = qz; c.v[slot] = out; }
    return out;
  }
  // surfaceAt without the net's cost: the answer when it is known cheaply
  // (off the net's ground, or the net's lattice point already worked
  // out), else -1 (ask surfaceAtJob). Allocates nothing.
  function surfaceTry(x, z) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const i = cx - gx0, j = cz - gz0;
    if (i < 0 || j < 0 || i >= W || j >= H) return 0;
    const c = j * W + i;
    if (!cellE[c]) build(c, cx, cz);
    if (!geo) return surfaceAt(x, z);
    const r = geoSurface(x, z, c);
    if (r !== 0 || nearEdges < 1) return r;
    const qx = Math.round(x / NET_STEP), qz = Math.round(z / NET_STEP);
    if (pack) { const k = packNet(qx, qz); if (k >= 0) return k; }
    if ((qx | 0) !== qx || (qz | 0) !== qz) return -1;
    const slot = (Math.imul(qx, 0x9e3779b1) ^ Math.imul(qz, 0x7feb352d)) >>> (32 - NET_BITS);
    return netCache.v[slot] >= 0 && netCache.qx[slot] === qx && netCache.qz[slot] === qz ? netCache.v[slot] : -1;
  }
  // surfaceAt in slices: a generator that yields whenever over() says the
  // slice's time is up while it works out the narrow-gap net of a point
  // where nothing near is known yet (0.13.9: a single cold ask from a
  // junction corner was up to 100 ms at a 4x throttle). Returns exactly
  // surfaceAt(x, z) and fills the same caches.
  function* surfaceAtJob(x, z, over) {
    const s = surfaceTry(x, z);
    if (s >= 0) return s;
    return yield* netAtJob(x, z, over);
  }
  // kind: 1 the flat net (road beside it), 2 the raised net (between two
  // sidewalks or medians).
  function netQuads(x0, z0, x1, z1, out, kind = 1) {
    if (!geo) return out;
    const it = netFlood(x0, z0, x1, z1, kind, nqSeen, nqCells, nqStack, null);
    while (!it.next().done);
    return netMerge(x0, z0, x1, z1, out, nqCells);
  }
  // The same quads in slices (0.13.8 remaining hitches: a dense 60 m box
  // of the flood was 30 to 50 ms at a 4x throttle in one go): a generator
  // that yields whenever over() says the slice's time is up (asked every
  // NQ_ASK cell tests) and returns `out` with exactly what netQuads
  // pushes. Its own seen set and cell lists, so another box flooded
  // between its slices (netQuads, another job) changes nothing; the
  // ground's answers are pure, so the order of the slices does not matter.
  const NQ_ASK = 4;
  function* netQuadsJob(x0, z0, x1, z1, out, kind = 1, over = null) {
    if (!geo) return out;
    const cells = [];
    yield* netFlood(x0, z0, x1, z1, kind, new Set(), cells, [], over);
    return netMerge(x0, z0, x1, z1, out, cells);
  }
  // (nqIsTry's answer, kept for the generator fallback: -1 unknown.)
  let nqT = 0;
  const nqIsSliced = (qx, qz, kind) => (nqT = nqIsTry(qx, qz, kind)) === 1;
  function* netFlood(x0, z0, x1, z1, kind, seen, cells, stack, over) {
    const S = NET_STEP;
    const qx0 = Math.ceil(x0 / S - 1e-9), qx1 = Math.ceil(x1 / S - 1e-9), qz0 = Math.ceil(z0 / S - 1e-9), qz1 = Math.ceil(z1 / S - 1e-9);
    seen.clear();
    cells.length = 0;
    if (qx1 <= qx0 || qz1 <= qz0) return;
    const nx = qx1 - qx0;
    let asks = 0;
    // Seeds on a 1 m lattice (the same points whatever the box), tried
    // only in the 4 m squares two roads can reach.
    const SQ = 4 * NQ_SEED;
    for (let sz = Math.floor(qz0 / SQ) * SQ; sz < qz1; sz += SQ) {
      for (let sx = Math.floor(qx0 / SQ) * SQ; sx < qx1; sx += SQ) {
        if (over && ++asks >= NQ_ASK) { asks = 0; if (over()) yield 'net'; }
        if (!twoRoads((sx + SQ / 2) * S, (sz + SQ / 2) * S, SQ * S * 0.71)) continue;
        for (let qz = Math.max(sz, Math.ceil(qz0 / NQ_SEED) * NQ_SEED); qz < sz + SQ && qz < qz1; qz += NQ_SEED) {
          for (let qx = Math.max(sx, Math.ceil(qx0 / NQ_SEED) * NQ_SEED); qx < sx + SQ && qx < qx1; qx += NQ_SEED) {
            const key = (qz - qz0) * nx + (qx - qx0);
            if (seen.has(key)) continue;
            seen.add(key);
            if (over && ++asks >= NQ_ASK) { asks = 0; if (over()) yield 'net'; }
            if (!twoRoads(qx * S, qz * S, 0)) continue;
            if (!(over ? nqIsSliced(qx, qz, kind) || (nqT < 0 && (yield* nqIsJob(qx, qz, kind, over))) : nqIs(qx, qz, kind))) continue;
            stack.length = 0;
            stack.push(qx, qz);
            while (stack.length) {
              const pz = stack.pop(), px = stack.pop();
              cells.push((pz - qz0) * nx + (px - qx0));
              for (let n = 0; n < 4; n++) {
                const ex = px + (n === 0 ? 1 : n === 1 ? -1 : 0), ez = pz + (n === 2 ? 1 : n === 3 ? -1 : 0);
                if (ex < qx0 || ex >= qx1 || ez < qz0 || ez >= qz1) continue;
                const k2 = (ez - qz0) * nx + (ex - qx0);
                if (seen.has(k2)) continue;
                seen.add(k2); // (tried: a miss is not tried again)
                if (over && ++asks >= NQ_ASK) { asks = 0; if (over()) yield 'net'; }
                if (over ? nqIsSliced(ex, ez, kind) || (nqT < 0 && (yield* nqIsJob(ex, ez, kind, over))) : nqIs(ex, ez, kind)) stack.push(ex, ez);
              }
            }
          }
        }
      }
    }
  }
  // The flooded cells of a box as merged quads pushed on `out`.
  function netMerge(x0, z0, x1, z1, out, nqCells) {
    const S = NET_STEP;
    const qx0 = Math.ceil(x0 / S - 1e-9), qx1 = Math.ceil(x1 / S - 1e-9), qz0 = Math.ceil(z0 / S - 1e-9);
    const nx = qx1 - qx0;
    if (!nqCells.length) return out;
    // Runs along x, then runs of one extent merged down z.
    nqCells.sort((a, b) => a - b);
    nqOpen.length = 0; // open quads: first column, end column, first row
    const emit = (a, end) => out.push((qx0 + nqOpen[a] - 0.5) * S, (qz0 + nqOpen[a + 2] - 0.5) * S, (qx0 + nqOpen[a + 1] - 0.5) * S, (qz0 + end - 0.5) * S);
    let prev = -2;
    for (let i = 0; i < nqCells.length;) {
      const r = Math.floor(nqCells[i] / nx);
      const from = nqOpen.length;
      while (i < nqCells.length && Math.floor(nqCells[i] / nx) === r) {
        const c0 = nqCells[i] - r * nx;
        let c1 = c0 + 1;
        i++;
        while (i < nqCells.length && nqCells[i] === r * nx + c1) { c1++; i++; }
        nqOpen.push(c0, c1, r);
      }
      // An open quad goes on with a run of the same extent in the next
      // row; else it ends under its last row.
      for (let a = 0; a < from; a += 3) {
        let hit = false;
        if (r === prev + 1) {
          for (let q = from; q < nqOpen.length; q += 3) {
            if (nqOpen[q] === nqOpen[a] && nqOpen[q + 1] === nqOpen[a + 1]) { nqOpen[q + 2] = nqOpen[a + 2]; hit = true; break; }
          }
        }
        if (!hit) emit(a, prev + 1);
      }
      nqOpen.copyWithin(0, from);
      nqOpen.length -= from;
      prev = r;
    }
    for (let a = 0; a < nqOpen.length; a += 3) emit(a, prev + 1);
    nqOpen.length = 0;
    return out;
  }

  // Kind of ground at (x, z): 0 off any road, 1 road, 2 sidewalk, 3 median.
  function surfaceAt(x, z) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const i = cx - gx0, j = cz - gz0;
    if (i < 0 || j < 0 || i >= W || j >= H) return 0;
    const c = j * W + i;
    const es = cellE[c] || build(c, cx, cz);
    if (geo) {
      const r = geoSurface(x, z, c);
      return r === 0 && nearEdges >= 1 ? netAt(x, z) : r;
    }
    const ns = cellN[c];
    let side = false;
    for (let q = 0; q < ns.length; q++) {
      const n = nodes[ns[q]];
      const ex = Math.abs(x - n.x) - (n.hx || 0), ez = Math.abs(z - n.z) - (n.hz || 0);
      if (ex <= 0 && ez <= 0) return 1;
    }
    let road = false, median = false;
    for (let q = 0; q < es.length; q++) {
      const k = es[q];
      const d2 = segD2(x, z, k);
      const r = reach[k];
      if (d2 > r * r) continue;
      const h = hw[k];
      if (d2 <= h * h) { road = true; continue; }
      if (mh[k] > 0) {
        // Signed offset to the right of the node line: the left side of a
        // divided one-way is its median band (no sidewalk), the right side
        // its sidewalk.
        const s = -(x - ax[k]) * uz[k] + (z - az[k]) * ux[k];
        if (s < mo[k] + mh[k]) {
          if (Math.abs(s - mo[k]) <= mh[k]) median = true;
          continue;
        }
        if (d2 > (h + sidewalkOf(edges[k])) ** 2) continue;
      }
      side = true;
    }
    return road ? 1 : median ? 3 : side ? 2 : 0;
  }

  // The surface without the narrow-gap net (what the per-edge rules alone
  // give): surfaceAt differs from it exactly on net ground.
  function baseAt(x, z) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const i = cx - gx0, j = cz - gz0;
    if (i < 0 || j < 0 || i >= W || j >= H) return 0;
    const c = j * W + i;
    if (!cellE[c]) build(c, cx, cz);
    return geo ? geoSurface(x, z, c) : surfaceAt(x, z);
  }

  // 1 where baseAt is 1 (the strips, paved gaps, junctions and gores),
  // else 0: baseAt without its sliver fills, which only tell sidewalk from
  // land.
  function roadAt(x, z) {
    if (!geo) return baseAt(x, z) === 1 ? 1 : 0;
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const i = cx - gx0, j = cz - gz0;
    if (i < 0 || j < 0 || i >= W || j >= H) return 0;
    const c = j * W + i;
    if (!cellE[c]) build(c, cx, cz);
    return geoRoad(x, z, c);
  }
  // geoSurface's road answer alone (1 where it returns 1, else 0): the
  // junction areas and gores, the strips between their ends, the paved
  // gaps beside them. (A small function of its own: it runs where the
  // build asks the ground, and compiles small.)
  function geoRoad(x, z, c) {
    const js = cellJ[c];
    for (let q = 0; q < js.length; q++) {
      const J = geo.junctions[js[q]];
      if (x < J.x0 || x > J.x1 || z < J.z0 || z > J.z1) continue;
      if (inJunctionArea(J, x, z)) return 1;
      for (let gq = 0; gq < J.gores.length; gq++) if (pointInRing(J.gores[gq].poly, x, z)) return 1;
    }
    const es = cellE[c];
    for (let q = 0; q < es.length; q++) {
      const k = es[q], o = 6 * k;
      const rk = ER[o + 5], ox = x - ER[o], oz = z - ER[o + 1];
      const d = ox * ER[o + 2] + oz * ER[o + 3];
      if (d < -rk || d > ER[o + 4] + rk) continue;
      const s = -ox * ER[o + 3] + oz * ER[o + 2];
      if (Math.abs(s) > rk) continue;
      if (geo.inner[k]) { if (onInnerDeck(k, d, s)) return 1; continue; }
      const qa = 2 * k, qb = qa + 1;
      const qf = d < geo.trim[qa] ? qa : d > len[k] - geo.trim[qb] ? qb : -1;
      if (qf >= 0 && geo.jEnd[qf] >= 0) {
        const J = geo.junctions[geo.jEnd[qf]];
        if (J.fan && pointInRing(fanMouthHull(city, J), x, z)) continue;
      }
      const d0 = geo.jEnd[qa] >= 0 ? 0 : geo.trim[qa] + geo.miter[qa] * s;
      const d1 = geo.jEnd[qb] >= 0 ? len[k] : len[k] - geo.trim[qb] + geo.miter[qb] * s;
      if (d < d0 || d > d1) continue;
      const C = curbsAt(geo, edges[k], d);
      const cl = C.l, cr = C.r;
      if (s >= cl && s <= cr) return 1;
      if (s > cr) {
        const g = gapAt(k, 0, d);
        if (g > 0 && s <= cr + g) return 1;
        continue;
      }
      const gl = gapAt(k, 1, d);
      if (gl > 0 && s >= cl - gl) return 1;
    }
    return 0;
  }

  function groundAt(x, z) {
    return heightOf(surfaceAt(x, z), x, z);
  }
  // groundAt without the narrow-gap net (baseAt for surfaceAt): the same
  // height except on the few net-filled slivers, at a sliver of the cost
  // on ground not read before (0.54.3: the net's first look round a point
  // is about 0.2 ms, and every rail joint of a causeway was one).
  function baseGroundAt(x, z) {
    return heightOf(baseAt(x, z), x, z);
  }
  function heightOf(s, x, z) {
    if (s === 2 || s === 3) return CURB_H;
    if (s === 1) return 0;
    if (shore) {
      const d = shore(x, z);
      // A pier's deck: without it a car or a person on one stood on the sea floor under it.
      if (d < PIER_ROOT) {
        for (let i = 0; i < piers.length; i++) {
          const p = piers[i];
          if (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1) return PIER_TOP;
        }
      }
      if (d < 0) {
        const g = d * SEA_SLOPE;
        return g < SEA_FLOOR ? SEA_FLOOR : g;
      }
    }
    return 0;
  }
  // Everything kept from earlier asks forgotten (the net and base lattice
  // tables, the fill and gap samples, the count to the sliced net's next stop): the answers stay the same, the next
  // asks cost what first asks cost. For a test that measures from a defined
  // cold start (render/realcity.js stream.cold). The cell lists stay: an
  // index, made outside any counted slice.
  function forget() {
    netCache.v.fill(-1);
    netCache1.v.fill(-1);
    blV.fill(-1);
    fillCache.fill(null);
    gapCache.fill(null);
    if (pack) pack.runs.fill(null); // (a pack's boxes are read again)
    probes = 0; // (the sliced net's count to its next stop)
  }
  return { forget, groundAt, baseGroundAt, surfaceAt, surfaceTry, surfaceAtJob, baseAt, roadAt, netQuads, netQuadsJob, usePack, netScan, PACK_BOX, fillOf: geo ? fillOf : () => NOFILL_ALL, gapOf: geo ? gapOf : () => NOFILL_ALL, gapAt: geo ? gapAt : () => 0, stats: () => ({ cells: cellE.filter(Boolean).length, W, H }) };
}

// The ground of a city, made once and kept (city.groundAt when the city
// already has one).
const cache = new WeakMap();
export function groundOf(city) {
  if (!city) return null;
  let g = cache.get(city);
  if (!g) {
    g = createGround(city);
    cache.set(city, g);
  }
  return g;
}

// city.groundAt(x, z) and city.surfaceAt(x, z), attached once (no-op when
// the city has them).
export function attachGround(city) {
  if (!city || typeof city.groundAt === 'function') return city;
  const g = groundOf(city);
  city.groundAt = g.groundAt;
  city.surfaceAt = g.surfaceAt;
  city.baseGroundAt = g.baseGroundAt;
  return city;
}

// The ground height function for a city (city.groundAt or the made one).
export function groundFn(city) {
  if (!city) return null;
  if (typeof city.groundAt === 'function') return city.groundAt;
  return groundOf(city).groundAt;
}
