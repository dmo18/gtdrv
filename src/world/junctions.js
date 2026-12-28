// Junction geometry of a real-map road graph (docs/PLAN_V3.md 13, ROADS;
// docs/MAP.md "Junctions and strip ends"). Pure: runs in node tests, no
// three.js, no DOM. Built once per city (world/miami.js) after the cross
// sections and the divided pairs are known; the meshes (render/citymesh.js
// realRoads), the ground (world/ground.js) and traffic stop lines read it.
//
// - Junction clusters: nodes joined by an edge shorter than CLUSTER_LEN m
//   (both ends junctions), a bend node within STUB_LEN m of a junction, and
//   the two nodes where a street crosses both carriageways of a divided
//   road are one junction. Each junction is ONE asphalt polygon (`ring`),
//   built from the curb lines of the roads that meet there, with round curb
//   returns. Edges with both ends in one junction draw no strip (`inner`).
// - Every strip ends on its junction's boundary (`trim` m from the node),
//   far enough back that no two strips overlap (pairwise strip clipping)
//   and the curb return fits.
// - A bend (a node of two edges that is not a junction) joins its two strips
//   on the bisector (`miter`: the strip end lies at d = trim + miter * o for
//   the lateral offset o); where the two cross sections differ the curbs
//   taper over up to TAPER_LEN m each side (`taper`, to the mean curbs
//   `tcl`, `tcr` at the node) and lane lines that do not continue stop
//   before the taper.
// - Sidewalk corners are offsets of the curb lines: the curb return arc and
//   the back of sidewalk where the two back lines meet (`corners`).
// - (0.15, docs/ROADS.md WP2) Two arms of one street side by side are one
//   composite arm (no corner or gore between them, one mouth line); three
//   or more side by side are a bundle; two roads that fork are moved apart
//   to meet curb to curb with a gore between them; an offset crossing stays
//   two T junctions; one-way lane divides line up straight through a
//   junction (alignThrough).
//
// Lateral offsets are meters right of the node line seen a -> b (the edge
// frame of docs/MAP.md); along distances are meters from node a.

import { GUTTER, MEDIAN_MIN, paintLines, divideOf, PAIR_MAX, PAIR_END_MAX, endGap, profileLaneOffset } from './roadprofile.js';
import { lanePoint } from './citygen.js';

export const CLUSTER_LEN = 14;
export const STUB_LEN = 8;
export const DIVIDED_LINK = 45;
export const TAPER_LEN = 10;
// (0.13.8) A bend's taper runs at least this many m per m of change.
export const TAPER_SLOPE = 25;
export const CURB_R_MIN = 1.5;
export const CURB_R_MAX = 4.5;
export const ARC_SEGS = 3;
export const MITER_MAX = Math.PI / 3;
export const TRIM_MAX = 40;
// Paint at a controlled approach (signal or stop sign): a two-line
// crosswalk (0.3 m lines) and a stop bar, distances from the strip end.
export const CW_NEAR = 0.65, CW_FAR = 3.65, CW_HW = 0.15;
// Crosswalk bars (paint kind 2): bar width and spacing across the road (m).
export const CW_BAR = 0.6, CW_PITCH = 1.2;
export const STOP_BAR = 4.65, STOP_HW = 0.225;
// Paint lines stop this far short of an uncontrolled junction.
export const LINE_GAP = 0.4;
const PAR = (20 * Math.PI) / 180;
const STRAIGHT = (170 * Math.PI) / 180;
const REFLEX = Math.PI + (20 * Math.PI) / 180;
const TAU = Math.PI * 2;

// Sidewalk width beside an edge (0 on bridges, causeways and pedestrian
// streets, which render/citymesh.js pave curb to curb) and the median band
// an edge owns along its left curb (drawn up to 4 m).
export function walkOf(e) {
  return e.lanesF !== undefined && !e.bridge && !e.causeway && !e.ped ? e.sidewalk || 0 : 0;
}
export function medianBand(e) {
  return e.median > 0 && !e.bridge ? Math.min(e.median / 2, 4) : 0;
}
// The left curb of a divided one-way faces its partner (a median, or the
// partner's own strip where the two touch): no sidewalk there.
export function walkLeftOf(e) {
  return e.divided || medianBand(e) > 0 ? 0 : walkOf(e);
}
// The median band at d m along edge e whose left curb is at lateral lc:
// half the real distance to the partner's left curb there (the data gap
// varies along a pair; a fixed band left a sliver of ground down the
// middle or ran onto the partner), up to 4 m.
export const MEDIAN_GAP = 6;
// The least gap that holds a median beside edge e: MEDIAN_GAP where the gap
// is the lane count's guess, MEDIAN_MIN between measured curbs (e.curbs,
// world/realstreets.js realPlaces): there the gap is the real median.
export const medianFrom = (e) => (e.curbs ? MEDIAN_MIN : MEDIAN_GAP);
// The distance from edge e's left curb (lateral lc) at d m along it to
// the left curb line of its partner (the other half of a divided road);
// Infinity without a partner.
export function pairGap(city, e, d, lc) {
  if (!(e.pair >= 0)) return Infinity;
  const p = city.edges[e.pair], a = city.nodes[e.a], pa = city.nodes[p.a];
  const x = a.x + e.ux * d - e.uz * lc, z = a.z + e.uz * d + e.ux * lc;
  const lat = -(x - pa.x) * p.uz + (z - pa.z) * p.ux;
  return Math.abs(lat - ((p.off || 0) - p.width / 2));
}
export function medianAt(city, e, d, lc) {
  const m = medianBand(e);
  if (!(m > 0) || !(e.pair >= 0)) return m;
  // (No median against a partner drawn as part of a junction.)
  if (city.roadGeo && city.roadGeo.inner[e.pair]) return 0;
  // (0.13.7: a median over 8 m wide at the pair's middle is measured too:
  // where the two halves come together toward a junction a 4 m band ran
  // onto the partner's asphalt.)
  const dist = pairGap(city, e, d, lc);
  // (+0.3 m: the two halves overlap a little, so no ground shows between
  // them where the pair is not parallel.)
  // A median only where the two curbs are 6 m apart or more (medianFrom); nearer,
  // the gap is asphalt (world/ground.js gapAt).
  if (dist < medianFrom(e)) return 0;
  return Math.max(0, Math.min(4, dist / 2 + 0.3));
}
const walkR = (e) => walkOf(e);
const walkL = walkLeftOf;

function find(uf, v) {
  while (uf[v] !== v) {
    uf[v] = uf[uf[v]];
    v = uf[v];
  }
  return v;
}
// One merge pass of buildRoadGeo's clusters (a top-level loop, optimized
// on its own): two junctions that both want more than the edge between
// them has are one; so is a junction and a bend its arm runs past.
// hasArms[root]: that cluster is a junction. Returns the merges made.
function mergeClusters(nodes, edges, uf, hasArms, want) {
  let merged = 0;
  for (let k = 0; k < edges.length; k++) {
    const e = edges[k];
    const ra = find(uf, e.a), rb = find(uf, e.b);
    const ha = hasArms[ra] === 1, hb = hasArms[rb] === 1;
    if (ra === rb || e.causeway || RIDE[k] || (!ha && !hb)) continue;
    const ta = want[2 * e.id], tb = want[2 * e.id + 1];
    const both = ha && hb;
    const bend = !both && LV[ha ? e.b : e.a].length === 2;
    if (both && ta + tb > e.length - 1 && e.length < 30 && offsetTees(nodes, edges, e)) continue;
    if ((both && ta + tb > e.length - 1 && e.length < 30) || (bend && ta + tb > e.length - 1)) { union(uf, e.a, e.b); merged++; }
  }
  return merged;
}
// (R5, docs/STATUS.md "R5 Downtown junction") A slip chain cutting a
// junction's corner: a bend (a node of two live edges, in no junction)
// whose strip runs beside two arms of one junction at once, in the sector
// between them, its curbs within a sidewalk of both arms' curbs. OSM draws
// a turning roadway that leaves one street before the crossing and joins
// the other after it (SE 2nd Street into SE 2nd Avenue, Downtown); drawn
// as its own road it laid lane lines at odd angles across the corner and
// left the corner's sidewalk as a wedge of raised ground between it and
// the junction's asphalt. The bend joins the junction: its two edges
// become arms (the bend rule of mergeClusters then takes their short far
// ends in too, their own strips running beside the arms as one street),
// the corner is paved and its paint is the junction's.
const CUT_NEAR = [];
const CUT_SLACK = 3;
const TOUCH_GAP = 1;
const CUT_RAMP = /_link$|^motorway|^trunk/;
function cornerCuts(nodes, edges, edgesNear, uf, hasArms, arms) {
  let merged = 0;
  arms.forEach((list, r) => {
    if (list.length < 3) return;
    const n0 = nodes[list[0].node];
    edgesNear(n0.x, n0.z, 30, CUT_NEAR);
    for (let k = 0; k < CUT_NEAR.length; k++) {
      const e = edges[CUT_NEAR[k]];
      for (let end = 0; end < 2; end++) {
        const id = end ? e.b : e.a, ne = LV[id];
        if (ne.length !== 2) continue;
        const rn = find(uf, id);
        if (rn === find(uf, r) || hasArms[rn] === 1) continue;
        const f = edges[ne[0]], g = edges[ne[1]];
        if (f === g || f.causeway || g.causeway || f.ped || g.ped || f.bridge || g.bridge || f.lanesF === undefined || g.lanesF === undefined) continue;
        // (A ramp's link road keeps its own strip: islandsOf draws the
        // island a link closes.)
        if (CUT_RAMP.test(f.cls || '') || CUT_RAMP.test(g.cls || '')) continue;
        // (Not a bend on an arm itself, just past the mouth: the slip
        // chain meets the junction nowhere.)
        const rr = find(uf, r);
        if (find(uf, f.a === id ? f.b : f.a) === rr || find(uf, g.a === id ? g.b : g.a) === rr) continue;
        const hn = Math.max(f.width, g.width) / 2, n = nodes[id];
        let beside = 0, B = null;
        for (let m = 0; m < list.length && beside < 2; m++) {
          const A = list[m];
          if (A.e === f || A.e === g) continue;
          const dx = n.x - A.nx, dz = n.z - A.nz;
          const along = dx * A.ux + dz * A.uz, lat = dx * A.rx + dz * A.rz - A.o;
          const walk = lat > 0 ? A.wR : A.wL, gap = Math.abs(lat) - A.h;
          if (!(along > 0 && along <= A.trim + hn + walk + 4 && gap > 0 && gap <= hn + walk + CUT_SLACK)) continue;
          // (Two arms with a corner between them, not two halves of one
          // street side by side.)
          if (B && B.ux * A.ux + B.uz * A.uz > THRU_COS) continue;
          if (!B) B = A;
          beside++;
        }
        if (beside < 2) continue;
        union(uf, id, r);
        CUT[id] = 1;
        merged++;
      }
    }
  });
  return merged;
}
// (0.15 WP2) An offset crossing: edge e is a block of a street that runs
// straight on through both its nodes, each node a T whose side street
// leaves on the other side of it, the two side streets' node lines over
// OFFSET_MIN m apart. Two T junctions with a short curbed block of the
// street between them, not one skewed junction.
export const OFFSET_MIN = 6;
const OFF_COS = Math.cos((35 * Math.PI) / 180);
function offsetTees(nodes, edges, e) {
  if (!e.name) return false;
  let side0 = 0, sx = 0, sz = 0;
  for (let end = 0; end < 2; end++) {
    const n = nodes[end ? e.b : e.a], ne = LV[n.id];
    if (ne.length !== 3) return false;
    // Along e away from this node.
    const ux = end ? -e.ux : e.ux, uz = end ? -e.uz : e.uz;
    let through = false, side = null, sd = 0, dx = 0, dz = 0;
    for (let k = 0; k < 3; k++) {
      const f = edges[ne[k]];
      if (f === e) continue;
      const fx = f.a === n.id ? f.ux : -f.ux, fz = f.a === n.id ? f.uz : -f.uz;
      if (f.name === e.name && fx * ux + fz * uz < -OFF_COS) through = true;
      else if (side) return false;
      else { side = f; sd = ux * fz - uz * fx; dx = fx; dz = fz; }
    }
    if (!through || !side || Math.abs(sd) < 0.5) return false;
    // (Sides seen along e from node a.)
    const s = end ? -Math.sign(sd) : Math.sign(sd);
    if (end === 0) { side0 = s; sx = dx; sz = dz; } else if (s === side0) return false;
  }
  // The node lines: the second node's distance from the first side
  // street's line.
  const a = nodes[e.a], b = nodes[e.b];
  return Math.abs((b.x - a.x) * sz - (b.z - a.z) * sx) > OFFSET_MIN;
}
function union(uf, a, b) {
  const ra = find(uf, a), rb = find(uf, b);
  if (ra !== rb) uf[ra < rb ? rb : ra] = ra < rb ? ra : rb;
}

// Intersection of p + u s and q + v t: ISX.s, ISX.t; false when parallel.
const ISX = { s: 0, t: 0 };
function isect(px, pz, ux, uz, qx, qz, vx, vz) {
  const den = ux * vz - uz * vx;
  if (Math.abs(den) < 1e-6) return false;
  const wx = qx - px, wz = qz - pz;
  ISX.s = (wx * vz - wz * vx) / den;
  ISX.t = (wx * uz - wz * ux) / den;
  return true;
}

// An arm: one edge end at a junction, in its own frame: outward u, right r,
// strip middle o right of the node line, half width h, sidewalks on its
// right and left (seen outward).
let EOFF = null, PE = null, UF = null, RIDE = new Uint8Array(0), LV = null;
// (R5) Nodes cornerCuts took into a junction, and whether the cluster
// whose trims are being solved holds one (pairArms' `touch`).
let CUT = new Uint8Array(0), CUT_ON = false;
// (0.15) The cluster (junction) of the node at arm A's far end.
const LEG_MAX = 60; // m: a leg round a triangle island is shorter
const farOf = (A) => { const n = A.end ? A.e.a : A.e.b; return UF ? find(UF, n) : n; };
function makeArm(nodes, e, end) {
  const n = nodes[end ? e.b : e.a];
  const s = end ? -1 : 1;
  const q = 2 * e.id + end;
  // (0.15) The strip middle at the node as the strip draws it: a pair
  // half's end target (pairEnds) where it has one.
  const own = (e.off || 0) + (EOFF ? EOFF[e.id] : 0), tp = PE ? PE.taper[q] : 0;
  const c = tp > 0 ? (PE.tcl[q] + PE.tcr[q]) / 2 : own;
  const ux = e.ux * s, uz = e.uz * s;
  const A = {
    q, e, end, node: n.id, nx: n.x, nz: n.z, ux, uz, rx: -uz, rz: ux,
    o: c * s, h: e.width / 2, wR: end ? walkL(e) : walkR(e), wL: end ? walkR(e) : walkL(e),
    len: 0.5, ang: 0.5, trim: 0.5, want: 0.5, shift: 0.5, tl: 0.5, partner: -1, fork: -1, bund: -1, bnext: -1,
    // (The strip middle, arm frame: `own` untapered, `pe` at the node
    // before any shift, fading to own over `tp` m.)
    own: own * s, pe: c * s, tp, al: 0.5, alT: 0.5,
  };
  // (The fields that later hold fractions are made fractional fields
  // first, 0.5, then set: a whole first value made them small-integer
  // fields, and the first fraction moved every arm made so far to a new
  // shape, one by one, when next read: some 9,000 object migrations a
  // build, as addBuilding's h in world/miami.js.)
  A.len = e.length; A.ang = 0; A.trim = 0; A.want = 0; A.shift = 0; A.tl = 0; A.al = 0; A.alT = 0;
  return A;
}
// The strip middle of arm A at s m out (arm frame, as modeled while the
// trims are solved): the pair half's end target fading over tp, plus the
// side shift fading over tl.
function armMid(A, s) {
  let b = A.tp > s ? A.own + (A.pe - A.own) * (1 - s / A.tp) : A.own;
  if (A.alT > s) b += A.al * (1 - s / A.alT);
  return A.tl > s ? b + A.shift * (1 - s / A.tl) : b;
}

// The largest distance along arm i at which its strip still meets arm j's
// strip (both from their nodes outward, up to 60 m); 0 when they do not.
const CLIP_A = new Float64Array(32), CLIP_B = new Float64Array(32);
const CLIP_S = { min: 0 }; // the nearest s of the last clip's overlap
function clipReach(A, B) {
  const t = clipSpan(A, B, Math.min(A.len, 60), Math.min(B.len, 60));
  // (0.15) Two arms apart at their nodes that run to one far node (the
  // two legs round a triangle island): where they meet is the far
  // junction's (it trims them there), not a clip of this one.
  if (t > 0 && CLIP_S.min > 3 && (A.end ? A.e.a : A.e.b) === (B.end ? B.e.a : B.e.b)) return 0;
  return t;
}
function clipSpan(A, B, SA, SB) {
  // B's quad in A's frame (s along, l lateral).
  let n = 4;
  const P = CLIP_A;
  // (0.3 m in from B's curbs: two strips that only touch, the halves of a
  // paired one-way, do not count.)
  const lo = B.o - B.h + 0.3, hi = B.o + B.h - 0.3;
  // Corners (0, lo), (SB, lo), (SB, hi), (0, hi), no array made per call.
  for (let k = 0; k < 4; k++) {
    const ps = k === 1 || k === 2 ? SB : 0, pl = k < 2 ? lo : hi;
    const x = B.nx + B.ux * ps + B.rx * pl - A.nx, z = B.nz + B.uz * ps + B.rz * pl - A.nz;
    P[2 * k] = x * A.ux + z * A.uz;
    P[2 * k + 1] = x * A.rx + z * A.rz;
  }
  // Clip by A's strip: s >= 0, s <= SA, l >= o - h, l <= o + h.
  let src = P, dst = CLIP_B;
  for (let c = 0; c < 4 && n > 0; c++) {
    const axis = c < 2 ? 0 : 1, sign = c % 2 === 0 ? 1 : -1;
    const lim = c === 0 ? 0 : c === 1 ? SA : c === 2 ? A.o - A.h : A.o + A.h;
    let m = 0;
    for (let k = 0; k < n; k++) {
      const k2 = (k + 1) % n;
      const va = sign * (src[2 * k + axis] - lim), vb = sign * (src[2 * k2 + axis] - lim);
      if (va >= 0) { dst[2 * m] = src[2 * k]; dst[2 * m + 1] = src[2 * k + 1]; m++; }
      if ((va >= 0) !== (vb >= 0) && m < 15) {
        const t = va / (va - vb);
        dst[2 * m] = src[2 * k] + (src[2 * k2] - src[2 * k]) * t;
        dst[2 * m + 1] = src[2 * k + 1] + (src[2 * k2 + 1] - src[2 * k + 1]) * t;
        m++;
      }
    }
    n = m;
    const t = src; src = dst; dst = t;
  }
  let best = 0, min = Infinity;
  for (let k = 0; k < n; k++) { if (src[2 * k] > best) best = src[2 * k]; if (src[2 * k] < min) min = src[2 * k]; }
  CLIP_S.min = min;
  // A sliver of contact (touching curbs) is not an overlap.
  return n >= 3 ? best : 0;
}

// The corner between arm A (its right curb) and the next arm B (its left
// curb), going round the junction toward A's right: the sector angle and,
// for a curb return, the radius, the curb line crossing P (s along each)
// and the tangent length.
function cornerOf(A, B, C) {
  const cross = A.ux * B.uz - A.uz * B.ux, dot = A.ux * B.ux + A.uz * B.uz;
  let th = Math.atan2(cross, dot);
  if (th <= 0) th += TAU;
  C.th = th;
  C.kind = 0; // 0 chord, 1 curb return, 2 outside miter
  // (The curb lines through the mouths: an arm moved sideways at its
  // node has faded part of the way back there.)
  const oa = armMid(A, A.trim), ob = armMid(B, B.trim);
  const pax = A.nx + A.rx * (oa + A.h), paz = A.nz + A.rz * (oa + A.h);
  const pbx = B.nx + B.rx * (ob - B.h), pbz = B.nz + B.rz * (ob - B.h);
  C.pax = pax; C.paz = paz; C.pbx = pbx; C.pbz = pbz;
  // (A pedestrian street meets the junction with a straight edge.)
  if (A.e.ped || B.e.ped) return C;
  if (th > PAR && th < STRAIGHT) {
    if (!isect(pax, paz, A.ux, A.uz, pbx, pbz, B.ux, B.uz)) return C;
    // (0.15: arms from two nodes of one junction may meet behind their
    // nodes, inside it: their curbs run on to the corner.)
    const back = -3 - (A.node === B.node ? 0 : Math.min(CLUSTER_LEN, Math.hypot(A.nx - B.nx, A.nz - B.nz)));
    if (ISX.s < back || ISX.t < back || ISX.s > TRIM_MAX || ISX.t > TRIM_MAX) return C;
    const s = Math.sin(th / 2), tn = Math.tan(th / 2);
    const w = Math.min(A.wR, B.wL);
    let R = w > 0 ? (w - 0.3 * s) / (1 - s) : 3;
    R = Math.max(CURB_R_MIN, Math.min(CURB_R_MAX, R, 10 * tn));
    C.kind = 1;
    C.R = R;
    C.T = R / tn;
    C.sa = ISX.s;
    C.sb = ISX.t;
  } else if (th > REFLEX) {
    if (!isect(pax, paz, A.ux, A.uz, pbx, pbz, B.ux, B.uz)) return C;
    C.kind = 2;
    C.sa = ISX.s;
    C.sb = ISX.t;
  }
  return C;
}

// Simple polygon test (no two non-adjacent sides cross).
function segCross(ax, az, bx, bz, cx, cz, dx, dz) {
  const d1 = (dx - cx) * (az - cz) - (dz - cz) * (ax - cx);
  const d2 = (dx - cx) * (bz - cz) - (dz - cz) * (bx - cx);
  const d3 = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  const d4 = (bx - ax) * (dz - az) - (bz - az) * (dx - ax);
  return ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9));
}
export function isSimple(ring) {
  const n = ring.length / 2;
  for (let i = 0; i < n; i++) {
    const i2 = (i + 1) % n;
    for (let j = i + 2; j < n; j++) {
      const j2 = (j + 1) % n;
      if (j2 === i) continue;
      if (segCross(ring[2 * i], ring[2 * i + 1], ring[2 * i2], ring[2 * i2 + 1], ring[2 * j], ring[2 * j + 1], ring[2 * j2], ring[2 * j2 + 1])) return false;
    }
  }
  return true;
}
export function ringArea(ring) {
  let a = 0;
  const n = ring.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += ring[2 * i] * ring[2 * j + 1] - ring[2 * j] * ring[2 * i + 1];
  }
  return a / 2;
}

// The junctions' kept arrays (rings, triangles, curbs, islands, gores):
// views of shared slabs. A Float64Array over 64 bytes of its own is an
// off-heap allocation (about 1 us, and external memory the collector
// tracks); some 20,000 a build. A view of a slab is a small heap object.
// Each view holds its own range only: the values and lengths are those
// of new Float64Array(a), zeros where nothing is written.
const SLAB_LEN = 1 << 15;
let SLAB = new Float64Array(SLAB_LEN), SLAB_AT = 0;
function f64(n) {
  if (n <= 8 || n > SLAB_LEN >> 2) return new Float64Array(n);
  if (SLAB_AT + n > SLAB_LEN) { SLAB = new Float64Array(SLAB_LEN); SLAB_AT = 0; }
  const v = SLAB.subarray(SLAB_AT, SLAB_AT + n);
  SLAB_AT += n;
  return v;
}
// new Float64Array(a) of an array (or typed array) of numbers, as a slab view.
function f64of(a) {
  const n = a.length, v = f64(n);
  for (let i = 0; i < n; i++) v[i] = a[i];
  return v;
}

// Ear clipping: triangles (x, z, x, z, x, z) of a simple ring, any winding.
// (The live vertices in a typed scratch list, the cross products inline:
// the same tests in the same order as with an array and splice.)
// Each pass cuts the first ear in the list. A vertex found not to be an
// ear keeps why, with the neighbors it had (TRI_NA, TRI_NC): a reflex
// corner (TRI_BLK -2) stays one while its neighbors do; a corner with a
// live vertex inside (TRI_BLK that vertex) stays blocked while that
// vertex lives and its neighbors do. Those are passed over in the next
// passes without the tests, which give the same answer: the same ears,
// in the same order.
let TRI_IDX = new Int32Array(64), TRI_NA = new Int32Array(64), TRI_NC = new Int32Array(64), TRI_BLK = new Int32Array(64);
let TRI_LIVE = new Uint8Array(64);
const crossOf = (ring, a, b, c, sgn) => ((ring[2 * b] - ring[2 * a]) * (ring[2 * c + 1] - ring[2 * a + 1]) - (ring[2 * b + 1] - ring[2 * a + 1]) * (ring[2 * c] - ring[2 * a])) * sgn;
const same = (ring, p, q) => ring[2 * p] === ring[2 * q] && ring[2 * p + 1] === ring[2 * q + 1];
export function triangulate(ring) {
  const n = ring.length / 2;
  const out = [];
  if (n < 3) return out;
  if (TRI_IDX.length < n) {
    TRI_IDX = new Int32Array(2 * n); TRI_NA = new Int32Array(2 * n); TRI_NC = new Int32Array(2 * n);
    TRI_BLK = new Int32Array(2 * n); TRI_LIVE = new Uint8Array(2 * n);
  }
  const idx = TRI_IDX, NA = TRI_NA, NC = TRI_NC, BLK = TRI_BLK, LIVE = TRI_LIVE;
  let len = n;
  for (let i = 0; i < n; i++) { idx[i] = i; BLK[i] = -1; LIVE[i] = 1; }
  const sgn = ringArea(ring) >= 0 ? 1 : -1;
  let guard = 0;
  while (len > 3 && guard++ < 4 * n * n) {
    let cut = false;
    for (let k = 0; k < len; k++) {
      const a = idx[(k + len - 1) % len], b = idx[k], c = idx[(k + 1) % len];
      const kb = BLK[b];
      if (kb !== -1 && NA[b] === a && NC[b] === c && (kb === -2 || LIVE[kb] === 1)) continue;
      NA[b] = a; NC[b] = c;
      if (crossOf(ring, a, b, c, sgn) <= 1e-9) { BLK[b] = -2; continue; }
      let inside = -1;
      for (let m = 0; m < len; m++) {
        const p = idx[m];
        if (p === a || p === b || p === c) continue;
        // (A keyhole's bridge repeats two points: a copy of a corner of
        // the ear does not block it.)
        if (same(ring, p, a) || same(ring, p, b) || same(ring, p, c)) continue;
        if (crossOf(ring, a, b, p, sgn) >= -1e-9 && crossOf(ring, b, c, p, sgn) >= -1e-9 && crossOf(ring, c, a, p, sgn) >= -1e-9) { inside = p; break; }
      }
      if (inside >= 0) { BLK[b] = inside; continue; }
      out.push(ring[2 * a], ring[2 * a + 1], ring[2 * b], ring[2 * b + 1], ring[2 * c], ring[2 * c + 1]);
      idx.copyWithin(k, k + 1, len);
      len--;
      LIVE[b] = 0;
      cut = true;
      break;
    }
    if (!cut) {
      // Degenerate (collinear) remainder: drop the flattest vertex.
      let bk = 0, bv = Infinity;
      for (let k = 0; k < len; k++) {
        const v = Math.abs(crossOf(ring, idx[(k + len - 1) % len], idx[k], idx[(k + 1) % len], sgn));
        if (v < bv) { bv = v; bk = k; }
      }
      LIVE[idx[bk]] = 0;
      idx.copyWithin(bk, bk + 1, len);
      len--;
    }
  }
  if (len === 3 && Math.abs(crossOf(ring, idx[0], idx[1], idx[2], sgn)) > 1e-9) out.push(ring[2 * idx[0]], ring[2 * idx[0] + 1], ring[2 * idx[1]], ring[2 * idx[1] + 1], ring[2 * idx[2]], ring[2 * idx[2] + 1]);
  return out;
}

// Convex hull (x, z pairs), counterclockwise in x, z.
function hullOf(pts) {
  const P = [];
  for (let k = 0; k < pts.length; k += 2) P.push([pts[k], pts[k + 1]]);
  P.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of P) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let k = P.length - 1; k >= 0; k--) { const p = P[k]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  const out = [];
  for (const p of lo.slice(0, -1).concat(up.slice(0, -1))) out.push(p[0], p[1]);
  return out;
}
// An arm's curb (arm frame lateral) and its point at the arm's trim.
function mouthLat(PG, A, right, s = A.trim) {
  const c = curbsAt(PG, A.e, A.end ? A.e.length - s : s);
  return A.end ? (right ? -c.l : -c.r) : right ? c.r : c.l;
}
function mouth(PG, A, right, s = A.trim) {
  const o = mouthLat(PG, A, right, s);
  return [A.nx + A.ux * s + A.rx * o, A.nz + A.uz * s + A.rz * o];
}
// A fork or merge: arm B leaves just to the right of arm A (under
// GORE_TH apart). The gap between A's right curb and B's left curb is
// asphalt with a painted chevron gore out to where it is GORE_W wide;
// no sidewalk, median or fill on those two sides before that.
export const GORE_TH = (25 * Math.PI) / 180, GORE_W = 6;
function goreOf(PG, A, B) {
  const pa = [], pb = [];
  let k = 0;
  for (; k < 40; k++) {
    const sa = A.trim + 2 * k, sb = B.trim + 2 * k;
    if (sa > A.len * 0.9 || sb > B.len * 0.9) break;
    const a = mouth(PG, A, true, sa), b = mouth(PG, B, false, sb);
    // (Two strips still touching there: the gore's two sides meet.)
    if ((b[0] - a[0]) * A.rx + (b[1] - a[1]) * A.rz < 0) {
      a[0] = b[0] = (a[0] + b[0]) / 2;
      a[1] = b[1] = (a[1] + b[1]) / 2;
    }
    pa.push(a[0], a[1]);
    pb.push(b[0], b[1]);
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) >= GORE_W) break;
  }
  if (pa.length < 4) return null;
  if (Math.hypot(pa[0] - pb[0], pa[1] - pb[1]) >= GORE_W) return null;
  const m = pa.length / 2;
  const poly = pa.slice();
  for (let i = m - 1; i >= 0; i--) poly.push(pb[2 * i], pb[2 * i + 1]);
  if (!isSimple(poly)) return null;
  // White edge lines along both curbs, a chevron (apex toward the node)
  // every 4 m: [x0, z0, x1, z1, half width, ...].
  const paint = [];
  for (let i = 0; i + 1 < m; i++) {
    paint.push(pa[2 * i], pa[2 * i + 1], pa[2 * i + 2], pa[2 * i + 3], 0.1, pb[2 * i], pb[2 * i + 1], pb[2 * i + 2], pb[2 * i + 3], 0.1);
    if (i % 2 === 0) {
      const mx = (pa[2 * i] + pb[2 * i]) / 2, mz = (pa[2 * i + 1] + pb[2 * i + 1]) / 2;
      const f = 0.75;
      for (const q of [pa, pb]) {
        const ex = q[2 * i] + (q[2 * i + 2] - q[2 * i]) * f, ez = q[2 * i + 1] + (q[2 * i + 3] - q[2 * i + 1]) * f;
        paint.push(mx, mz, mx + (ex - mx) * 0.88, mz + (ez - mz) * 0.88, 0.15);
      }
    }
  }
  return {
    poly: f64of(poly), tris: f64of(triangulate(poly)), paint: f64of(paint),
    qa: A.q, sideA: A.end ? 1 : 0, la: A.trim + 2 * (m - 1), qb: B.q, sideB: B.end ? 0 : 1, lb: B.trim + 2 * (m - 1),
  };
}

function inTri(t, k, x, z) {
  const ax = t[k], az = t[k + 1], bx = t[k + 2], bz = t[k + 3], cx = t[k + 4], cz = t[k + 5];
  const d1 = (bx - ax) * (z - az) - (bz - az) * (x - ax);
  const d2 = (cx - bx) * (z - bz) - (cz - bz) * (x - bx);
  const d3 = (ax - cx) * (z - cz) - (az - cz) * (x - cx);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}
// A fan junction's mouth hull: the convex hull of its arm mouths (each
// arm's curbs where its strip ends), x, z pairs; made on first use, kept
// per junction. Inside it the crossing is asphalt: an arm's sidewalk does
// not run on past its mouth (world/ground.js), and the hull is paved
// under the arms (render/citymesh.js). `streetsOnly`: of the arms that are
// not pedestrian streets (where a mall meets a junction, render/citymesh.js
// paves the ring outside it as the mall).
const MOUTH_HULLS = new WeakMap(), STREET_HULLS = new WeakMap();
export function fanMouthHull(city, J, streetsOnly = false) {
  const M = streetsOnly ? STREET_HULLS : MOUTH_HULLS;
  let h = M.get(J);
  if (!h) {
    const geo = city.roadGeo, pts = [];
    for (let m = 0; m < J.arms.length; m++) {
      const q = J.arms[m], e = city.edges[q >> 1], a = city.nodes[e.a], b = city.nodes[e.b];
      if (streetsOnly && e.ped) continue;
      const L = e.length, ux = e.ux ?? (b.x - a.x) / L, uz = e.uz ?? (b.z - a.z) / L;
      const d = q & 1 ? L - geo.trim[q] : geo.trim[q];
      const C = curbsAt(geo, e, d), l = C.l, r = C.r;
      pts.push(a.x + ux * d - uz * l, a.z + uz * d + ux * l, a.x + ux * d - uz * r, a.z + uz * d + ux * r);
    }
    h = f64of(pts.length >= 6 ? hullOf(pts) : pts);
    M.set(J, h);
  }
  return h;
}
// Is (x, z) on junction J's asphalt (its ring; a fan junction: its
// triangles)?
export function inJunctionArea(J, x, z) {
  if (x < J.x0 || x > J.x1 || z < J.z0 || z > J.z1) return false;
  // (0.15 R1: a ring's islands are cut out of it, a keyhole; a fan's are
  // asked for.)
  if (!J.fan) {
    if (pointInRing(J.ring, x, z)) return true;
    if (!J.inner) return false;
  }
  if (J.islands && inIsland(J, x, z)) return false;
  if (J.fan) for (let k = 0; k < J.tris.length; k += 6) if (inTri(J.tris, k, x, z)) return true;
  // (Q2: the inner roads' strips, innerAsphalt.)
  const T = J.inner;
  if (!T) return false;
  let hit = false;
  for (let k = 0; k < T.length && !hit; k += 6) if (inTri(T, k, x, z)) hit = true;
  if (!hit) return false;
  // (Not on an arm's own strip past its mouth.)
  const C = J.innerCut;
  for (let k = 0; k < C.length; k += 6) {
    const ox = x - C[k], oz = z - C[k + 1];
    const s = ox * C[k + 2] + oz * C[k + 3];
    if (s <= 0 || s > 25) continue;
    const o = -ox * C[k + 3] + oz * C[k + 2];
    if (o >= C[k + 4] && o <= C[k + 5]) return false;
  }
  return true;
}

export function pointInRing(ring, x, z) {
  let inside = false;
  const n = ring.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const zi = ring[i + 1], zj = ring[j + 1];
    if ((zi > z) !== (zj > z) && x < ((ring[j] - ring[i]) * (z - zi)) / (zj - zi) + ring[i]) inside = !inside;
  }
  return inside;
}
// Distance from (x, z) to the ring's boundary.
export function ringDist(ring, x, z) {
  let best = Infinity;
  const n = ring.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const ax = ring[j], az = ring[j + 1], bx = ring[i], bz = ring[i + 1];
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
    let t = L2 > 0 ? ((x - ax) * dx + (z - az) * dz) / L2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
    if (d < best) best = d;
  }
  return best;
}

// The road geometry of a city graph: { junctions, nodeJ, trim, miter,
// taper, tcl, tcr, nbr, flip, inner, jEnd, ctrl, stats }. End q = 2 * edge
// id + (0 at node a, 1 at node b).
export function buildRoadGeo(nodes, edges, edgesNear = null) {
  const NN = nodes.length, NE = edges.length;
  // (0.15 R1) Riders: ways drawn inside another road's curbs along their
  // whole length (a link or a duplicated way on top of an avenue) are not
  // drawn and are no junction's arm; the nodes see only the live edges.
  const ride = riders(nodes, edges, edgesNear);
  RIDE = ride;
  LV = new Array(NN);
  for (let i = 0; i < NN; i++) {
    const ne = nodes[i].edges || [];
    let any = false;
    for (let k = 0; k < ne.length; k++) if (ride[ne[k]]) { any = true; break; }
    LV[i] = any ? ne.filter((k) => !ride[k]) : ne;
  }
  const eoff = sideShifts(nodes, edges, edgesNear);
  EOFF = eoff;
  const taper = new Float64Array(2 * NE), tcl = new Float64Array(2 * NE), tcr = new Float64Array(2 * NE), tlin = new Uint8Array(2 * NE);
  // (0.13.8) The halves of a one-way pair drawn as one road (no median,
  // `off`): `off` puts the left curb on the middle line at the edge's
  // midpoint only. Where the two node lines converge or part along the
  // street, each block's half sat on its own straight line, so the
  // curbs stepped at every joint and the two yellow edge lines crossed
  // and parted (NW 1st Avenue). Each end's curbs now sit on the middle
  // line at its node (measured against whichever half lies there), and
  // the strip runs straight from end to end (two linear tapers over
  // half the edge each, meeting at `off`). (0.15: before the junctions,
  // so their arms start where the strips do.)
  if (edgesNear) pairEnds(nodes, edges, edgesNear, eoff, taper, tcl, tcr, tlin);
  PE = { taper, tcl, tcr };
  const deg = (id) => LV[id].length;
  const uf = new Int32Array(NN);
  for (let i = 0; i < NN; i++) uf[i] = i;
  UF = uf;
  CUT = new Uint8Array(NN);
  for (let eIdx = 0; eIdx < edges.length; eIdx++) {
    const e = edges[eIdx];
    if (e.causeway || ride[eIdx]) continue;
    const da = deg(e.a), db = deg(e.b);
    if (e.length < CLUSTER_LEN && da >= 3 && db >= 3) union(uf, e.a, e.b);
    else if (e.length < STUB_LEN && ((da >= 3 && db === 2) || (db >= 3 && da === 2))) union(uf, e.a, e.b);
  }
  // A street across both carriageways of a divided road: one junction.
  const dividedAt = (id, skip, name, other) => {
    for (let kIdx = 0; kIdx < LV[id].length; kIdx++) {
      const k = LV[id][kIdx];
      const d = edges[k];
      if (d === skip || !d.divided || d.name === skip.name) continue;
      if (name === null) { if (dividedAt(other, skip, d.name, -1)) return true; } else if (d.name === name) return true;
    }
    return false;
  };
  for (let eIdx = 0; eIdx < edges.length; eIdx++) {
    const e = edges[eIdx];
    if (e.causeway || e.divided || e.length >= DIVIDED_LINK || ride[eIdx]) continue;
    if (deg(e.a) < 3 || deg(e.b) < 3) continue;
    if (dividedAt(e.a, e, null, e.b)) union(uf, e.a, e.b);
  }

  const trim = new Float64Array(2 * NE), miter = new Float64Array(2 * NE);
  const nbr = new Int32Array(2 * NE).fill(-1), flip = new Uint8Array(2 * NE), inner = new Uint8Array(NE);
  const jEnd = new Int32Array(2 * NE).fill(-1), ctrl = new Uint8Array(2 * NE);
  const nodeJ = new Int32Array(NN).fill(-1);
  for (let k = 0; k < NE; k++) if (ride[k]) inner[k] = 1;
  const stats = { junctions: 0, multi: 0, hull: 0, merged: 0, bends: 0, tapers: 0, capped: 0 };

  // Clusters, then trims; an edge between two junctions that both want more
  // than it has joins them (up to 3 passes).
  let groups, arms;
  const C = {};
  // (A cluster that no pass changed keeps its arms: same root, same size.)
  const want = new Float64Array(2 * NE);
  const hasArms = new Uint8Array(NN); // 1: the root's cluster is a junction (arms.has)
  // bendIsJunction depends on the graph alone: asked once per node, not per pass.
  const bendJ = new Int8Array(NN).fill(-1);
  const isBendJ = (id) => {
    if (bendJ[id] < 0) bendJ[id] = bendIsJunction(nodes, edges, id) ? 1 : 0;
    return bendJ[id] === 1;
  };
  let prev = new Map();
  for (let pass = 0; pass < 5; pass++) {
    groups = new Map();
    for (let i = 0; i < NN; i++) {
      const r = find(uf, i);
      let g = groups.get(r);
      if (!g) groups.set(r, (g = []));
      g.push(i);
    }
    arms = new Map();
    // (Map.forEach, not for-of: no entry array per group.)
    groups.forEach((g, r) => {
      const old = prev.get(r);
      if (old && old.size === g.length) { arms.set(r, old.list); return; }
      const isJ = g.length > 1 || deg(g[0]) >= 3 || (deg(g[0]) === 2 && isBendJ(g[0]));
      if (!isJ) return;
      const list = [];
      for (let m = 0; m < g.length; m++) {
        const id = g[m], ne = LV[id];
        for (let j = 0; j < ne.length; j++) {
          const e = edges[ne[j]];
          if (find(uf, e.a) === find(uf, e.b)) continue;
          list.push(makeArm(nodes, e, e.a === id ? 0 : 1));
        }
      }
      CUT_ON = false;
      for (let m = 0; m < g.length && !CUT_ON; m++) if (CUT[g[m]]) CUT_ON = true;
      solveTrims(list, C);
      arms.set(r, list);
    });
    prev = new Map();
    want.fill(0);
    hasArms.fill(0);
    arms.forEach((list, r) => {
      prev.set(r, { size: groups.get(r).length, list });
      hasArms[r] = 1;
      for (let m = 0; m < list.length; m++) want[list[m].q] = list[m].want;
    });
    const merged = mergeClusters(nodes, edges, uf, hasArms, want) + (edgesNear ? cornerCuts(nodes, edges, edgesNear, uf, hasArms, arms) : 0);
    stats.merged += merged;
    if (!merged) break;
  }

  // Ends capped by short edges between two junctions (before the rings, so
  // every strip end stays on its ring).
  const armAt = new Map();
  arms.forEach((list) => { for (let m = 0; m < list.length; m++) armAt.set(list[m].q, list[m]); });
  for (let eIdx = 0; eIdx < edges.length; eIdx++) {
    const e = edges[eIdx];
    const A = armAt.get(2 * e.id), B = armAt.get(2 * e.id + 1);
    if (!A || !B) continue;
    const room = e.length - 1;
    if (A.trim + B.trim > room) {
      const f = Math.max(0, room) / (A.trim + B.trim);
      A.trim *= f;
      B.trim *= f;
      stats.capped++;
    }
  }
  // Pair shifts as linear tapers of the curbs (edge frame), within the
  // room the other end leaves.
  // (On top of a pair half's end target, over the longer of the two runs.)
  // (One linear fade over the longer run, exact at the mouth: armMid
  // there.)
  arms.forEach((list) => alignThrough(list));
  // (Q2) Ends whose taper parts the two halves of a pair (a pair half's
  // end target, two arms moved side by side): `sep`.
  const sep = new Uint8Array(2 * NE);
  for (let q = 0; q < 2 * NE; q++) if (taper[q] > 0) sep[q] = 1;
  armAt.forEach((A) => {
    if (!((A.tl > 0 && A.shift) || (A.alT > 0 && A.al))) return;
    if (A.tl > 0 && A.shift) sep[A.q] = 1;
    const sg = A.end ? -1 : 1, e = A.e, own = A.own * sg, T = Math.max(A.tp, A.tl, A.alT);
    const c = T > A.trim + 0.5 ? own + (armMid(A, A.trim) * sg - own) * T / (T - A.trim) : armMid(A, 0) * sg;
    tcl[A.q] = c - e.width / 2;
    tcr[A.q] = c + e.width / 2;
    taper[A.q] = T;
    tlin[A.q] = 1;
  });
  // (Q2, docs/LONGDRIVE.md) A taper never takes a curb into the lanes.
  // Traffic drives the lanes of the cross section (roadprofile.js, moved
  // by `eoff` and stripShift alone), not the tapered strip: a shift
  // through a junction or a bend's mean curbs put the far curb 1 to 4 m
  // into the outer lane (a wheel on the sidewalk on Chase Avenue, a link's
  // whole lane on the curb). The curb on the side the strip moves away
  // from stays where the lanes need it (the outer lane's edge; a parking
  // lane or the gutter may go): the strip widens there instead. (Not where
  // the taper parts a pair's halves, `sep`: both curbs move, and the lanes
  // with them, stripShift.)
  for (let q = 0; q < 2 * NE; q++) {
    if (!(taper[q] > 0) || sep[q]) continue;
    const e = edges[q >> 1];
    const B = laneBand(e, eoff[e.id]);
    if (tcl[q] > B.l) tcl[q] = B.l;
    if (tcr[q] < B.r) tcr[q] = B.r;
  }
  // Bends: mitered joins and tapers.
  for (let i = 0; i < NN; i++) {
    if (arms.has(find(uf, i)) || deg(i) !== 2) continue;
    const e1 = edges[LV[i][0]], e2 = edges[LV[i][1]];
    if (e1 === e2) continue;
    const end1 = e1.b === i ? 1 : 0, end2 = e2.b === i ? 1 : 0;
    const q1 = 2 * e1.id + end1, q2 = 2 * e2.id + end2;
    // Travel through the node: into it along e1, out along e2.
    const t1x = end1 ? e1.ux : -e1.ux, t1z = end1 ? e1.uz : -e1.uz;
    const t2x = end2 ? -e2.ux : e2.ux, t2z = end2 ? -e2.uz : e2.uz;
    let cx = -t1z - t2z, cz = t1x + t2x;
    const cl = Math.hypot(cx, cz);
    if (cl < 1e-6) continue;
    cx /= cl; cz /= cl;
    const c1 = cx * -t1z + cz * t1x, c2 = cx * -t2z + cz * t2x;
    miter[q1] = (cx * t1x + cz * t1z) / c1;
    miter[q2] = (cx * t2x + cz * t2z) / c2;
    nbr[q1] = e2.id; nbr[q2] = e1.id;
    flip[q1] = flip[q2] = end1 === end2 ? 1 : 0;
    stats.bends++;
    // Curbs at the node in each edge's frame; a taper where they differ.
    // (The curbs at the node: an end target of pairEnds, else the
    // edge's own cross section.)
    const o1 = (e1.off || 0) + eoff[e1.id], o2 = (e2.off || 0) + eoff[e2.id];
    const lc1 = taper[q1] > 0 ? tcl[q1] : o1 - e1.width / 2, rc1 = taper[q1] > 0 ? tcr[q1] : o1 + e1.width / 2;
    const f = end1 === end2 ? -1 : 1;
    let lc2 = taper[q2] > 0 ? tcl[q2] : o2 - e2.width / 2, rc2 = taper[q2] > 0 ? tcr[q2] : o2 + e2.width / 2;
    if (f < 0) { const t = lc2; lc2 = -rc2; rc2 = -t; }
    if (Math.abs(lc1 - lc2) > 0.05 || Math.abs(rc1 - rc2) > 0.05) {
      // (Q2) The wider of the two on each side, not the mean: the mean
      // took the wider road's curb half its change into its outer lane at
      // the node (a lane drop, a jog), where traffic still drives it.
      const ml = Math.min(lc1, lc2), mr = Math.max(rc1, rc2);
      // (0.13.8) A linear taper as long as the change needs (1 in
      // TAPER_SLOPE, at least TAPER_LEN) up to half of each edge: a
      // 10 m smoothstep made a 3 m jog read as a kink in the street.
      const need = Math.max(TAPER_LEN, TAPER_SLOPE * Math.max(Math.abs(lc1 - lc2), Math.abs(rc1 - rc2)) / 2);
      const t1 = Math.min(need, 0.5 * e1.length), t2 = Math.min(need, 0.5 * e2.length);
      const fit = (q, e, t, l, r) => {
        // (An end already tapering to a target: the target moves to the
        // meeting point over the same or a longer run.)
        taper[q] = Math.max(t, taper[q] > 0 ? taper[q] : 0);
        tcl[q] = l; tcr[q] = r; tlin[q] = 1;
      };
      fit(q1, e1, t1, ml, mr);
      if (f < 0) fit(q2, e2, t2, -mr, -ml); else fit(q2, e2, t2, ml, mr);
      stats.tapers++;
    }
  }
  // The rings read the curbs as the strips draw them (tapers included).
  const PG = { taper, tcl, tcr, tlin, eoff };
  // Per end and side (q * 2 + 0 right, 1 left, edge frame): no sidewalk,
  // median or fill within this many m of that end's node (gores, noses).
  const sup = new Float64Array(4 * NE);
  const mthru = new Uint8Array(2 * NE);
  const junctions = [];
  // (Every junction's inner edges first: the islands look at the others'.)
  groups.forEach((g, r) => {
    if (!arms.get(r)) return;
    for (let m = 0; m < g.length; m++) {
      const ne = nodes[g[m]].edges;
      for (let j = 0; j < ne.length; j++) { const k = ne[j]; if (find(uf, edges[k].a) === find(uf, edges[k].b)) inner[k] = 1; }
    }
  });
  groups.forEach((g, r) => {
    const list = arms.get(r);
    if (!list) return;
    let J = buildJunction(junctions.length, nodes, g, list, C, PG);
    // A ring that crosses itself: the arms a little longer, a few times.
    for (let t = 0; t < 6 && J.hull; t++) {
      for (const A of list) {
        const O = armAt.get(A.q ^ 1);
        A.trim = Math.max(A.trim, Math.min(A.trim + 1.5, TRIM_MAX, A.len - 1 - (O ? O.trim : 0)));
      }
      J = buildJunction(junctions.length, nodes, g, list, C, PG);
    }
    if (J.hull) {
      // Still crossing itself: the ring is the convex hull of the arm
      // mouths, each arm drawn out until both its curbs reach the hull.
      const keep = list.map((A) => A.trim);
      for (let it = 0; it < 4; it++) {
        const pts = [];
        for (const A of list) pts.push(...mouth(PG, A, false), ...mouth(PG, A, true));
        const H = hullOf(pts), nh = H.length / 2;
        let moved = false;
        for (const A of list) {
          const O = armAt.get(A.q ^ 1), cap = Math.min(TRIM_MAX + 10, A.len - 1 - (O ? O.trim : 0));
          let need = A.trim;
          for (const right of [false, true]) {
            const p = mouth(PG, A, right);
            if (ringDist(H, p[0], p[1]) <= 0.2) continue;
            const o = mouthLat(PG, A, right);
            const px = A.nx + A.rx * o, pz = A.nz + A.rz * o;
            for (let h = 0; h < nh; h++) {
              const h2 = (h + 1) % nh;
              if (!isect(px, pz, A.ux, A.uz, H[2 * h], H[2 * h + 1], H[2 * h2] - H[2 * h], H[2 * h2 + 1] - H[2 * h + 1])) continue;
              if (ISX.t >= -1e-6 && ISX.t <= 1 + 1e-6 && ISX.s + 0.02 > need) need = ISX.s + 0.02;
            }
          }
          need = Math.min(need, cap);
          if (need > A.trim + 0.01) { A.trim = need; moved = true; }
        }
        if (!moved) break;
      }
      const H = buildJunction(junctions.length, nodes, g, list, C, PG, true);
      // (Kept only when every mouth reached the hull; else the fan stays.)
      let onHull = true;
      for (const A of list) for (const right of [false, true]) { const p = mouth(PG, A, right); if (ringDist(H.ring, p[0], p[1]) > 0.25) onHull = false; }
      if (onHull) J = H;
      else {
        list.forEach((A, i) => { A.trim = keep[i]; });
        stats.fanKept = (stats.fanKept || 0) + 1;
      }
    }
    for (let armIdx = 0; armIdx < list.length; armIdx++) list[armIdx].isleL = false;
    if (edgesNear && g.length > 1) islandsOf(J, list, g, nodes, edges, inner, PG, edgesNear);
    if (g.length > 1) innerAsphalt(J, g, nodes, edges, uf, PG);
    J = finishJunction(J);
    for (const G of J.gores) {
      sup[2 * G.qa + G.sideA] = Math.max(sup[2 * G.qa + G.sideA], G.la);
      sup[2 * G.qb + G.sideB] = Math.max(sup[2 * G.qb + G.sideB], G.lb);
    }
    // Median noses stop 2 m short of the junction.
    // (Not where nothing leaves the junction on the median's side: a
    // street that ends at one half of a divided road, a T. The median
    // runs on past it, `mthru`, and the meshes carry it through.)
    for (let armIdx = 0; armIdx < list.length; armIdx++) {
      const A = list[armIdx];
      // (0.15 R1: a median carried on into the junction as an island
      // runs to the mouth; the island ends in a round nose.)
      if (!(medianBand(A.e) > 0) || A.isleL) continue;
      const sg = A.end ? 1 : -1;
      let crossed = false;
      for (let m = 0; m < list.length; m++) { const B = list[m]; if (B !== A && (B.ux * A.rx + B.uz * A.rz) * sg > 0.35) { crossed = true; break; } }
      if (crossed || list.length < 2) sup[2 * A.q + 1] = Math.max(sup[2 * A.q + 1], A.trim + 2);
      else mthru[A.q] = 1;
    }
    for (let m = 0; m < g.length; m++) nodeJ[g[m]] = J.id;
    for (let armIdx = 0; armIdx < list.length; armIdx++) {
      const A = list[armIdx];
      trim[A.q] = A.trim;
      jEnd[A.q] = J.id;
    }
    junctions.push(J);
    if (g.length > 1) stats.multi++;
    if (J.hull) stats.hull++;
  });
  stats.junctions = junctions.length;
  // (0.15 R1) Crosswalks alone (`cw`, no stop bar, traffic does not stop):
  // on the street arms of a junction of 3+ arms without a signal or stop
  // sign where a street crosses a divided road (an arm with a median, or
  // an island the roads close). Not on links, ramps or motorways.
  const cw = new Uint8Array(2 * NE);
  for (let jIdx = 0; jIdx < junctions.length; jIdx++) {
    const J = junctions[jIdx];
    if (J.signal || J.stop || J.arms.length < 3) continue;
    let divided = !!J.islands;
    for (let k = 0; k < J.arms.length && !divided; k++) if (medianBand(edges[J.arms[k] >> 1]) > 0) divided = true;
    if (!divided) continue;
    for (let k = 0; k < J.arms.length; k++) {
      const q = J.arms[k], e = edges[q >> 1];
      if (e.causeway || e.ped || e.bridge || /_link$|^motorway|^trunk$/.test(e.cls || '') || e.lanesF === undefined) continue;
      cw[q] = 1;
    }
  }
  // Controlled approaches: a signal or stop sign at the junction, 3+ arms.
  for (let jIdx = 0; jIdx < junctions.length; jIdx++) {
    const J = junctions[jIdx];
    if (!(J.signal || J.stop) || J.arms.length < 3) continue;
    for (let qIdx = 0; qIdx < J.arms.length; qIdx++) {
      const q = J.arms[qIdx];
      const e = edges[q >> 1];
      if (!e.causeway && !e.ped && !e.bridge) ctrl[q] = 1;
    }
  }
  // Dead ends: the strip runs 1.5 m past its node, so a stub that stops
  // just short of another road's sidewalk meets it (no sliver between).
  for (let i = 0; i < NN; i++) {
    if (deg(i) !== 1 || nodeJ[i] >= 0) continue;
    const e = edges[LV[i][0]];
    trim[2 * e.id + (e.b === i ? 1 : 0)] = -1.5;
  }
  // The junctions by 32 m cell of their boxes (junctionsAt).
  const jGrid = new Map();
  for (let jIdx = 0; jIdx < junctions.length; jIdx++) {
    const J = junctions[jIdx];
    for (let i = Math.floor(J.x0 / JCELL); i <= Math.floor(J.x1 / JCELL); i++) {
      for (let j = Math.floor(J.z0 / JCELL); j <= Math.floor(J.z1 / JCELL); j++) {
        const k = i * 100003 + j;
        let l = jGrid.get(k);
        if (!l) jGrid.set(k, (l = []));
        l.push(J);
      }
    }
  }
  return { junctions, nodeJ, trim, miter, taper, tcl, tcr, tlin, nbr, flip, inner, jEnd, ctrl, cw, stats, jGrid, eoff, sup, mthru };
}

// The node-end curbs of every half of a one-way pair drawn as one road
// (pair, no median): its left curb on the middle line between its node
// and the nearest opposite half of the same name on its left there (any
// edge of the partner street, not only `pair`: roadprofile.js endGap),
// moved at most PAIR_END_MAX m from the edge's own `off`; linear tapers
// over half the edge.
function pairEnds(nodes, edges, edgesNear, eoff, taper, tcl, tcr, tlin) {
  const near = [];
  for (let k = 0; k < edges.length; k++) {
    const e = edges[k];
    if (!(e.pair >= 0) || e.median > 0 || !e.oneway || e.causeway || e.bridge || e.lanesF === undefined) continue;
    for (let end = 0; end < 2; end++) {
      const bd = endGap(nodes, edges, e, end, edgesNear, near);
      if (!(bd <= PAIR_MAX)) continue;
      let off = (e.width - bd) / 2;
      const o0 = e.off || 0;
      off = Math.max(o0 - PAIR_END_MAX, Math.min(o0 + PAIR_END_MAX, off));
      if (Math.abs(off - o0) <= 0.05) continue;
      const q = 2 * k + end, c = off + eoff[k];
      taper[q] = 0.5 * e.length;
      tcl[q] = c - e.width / 2;
      tcr[q] = c + e.width / 2;
      tlin[q] = 1;
    }
  }
}

// (0.15 R1) Riders: an edge whose whole strip lies inside the curbs of
// another road running the same line (under 14 degrees apart, both its
// node points within the host's curbs less half its own width, plus
// RIDE_SLACK): a link or an unnamed way on top of an avenue (North Miami
// Avenue at 31st Street: a 3.9 m link drawn 66 m inside the avenue), or a
// duplicated way of the same width (the unnamed one, else the higher id,
// rides). Each end must be a node of its host or a node whose other edges
// ride too, so no strip starts inside the host's asphalt. Pure: from the
// graph and the cross sections.
const RIDE_SLACK = 0.8, RIDE_COS = Math.cos((14 * Math.PI) / 180);
function riders(nodes, edges, edgesNear) {
  const NE = edges.length;
  const out = new Uint8Array(NE);
  if (!edgesNear) return out;
  const near = [], hosts = [];
  const linkish = (e) => !e.name || /_link$/.test(e.cls || '');
  // Is point (x, z) with half width hw inside host e's curbs?
  const inside = (e, x, z, hw) => {
    const a = nodes[e.a], t = (x - a.x) * e.ux + (z - a.z) * e.uz;
    if (t < -1 || t > e.length + 1) return false;
    const s = -(x - a.x) * e.uz + (z - a.z) * e.ux - (e.off || 0);
    return Math.abs(s) + hw <= e.width / 2 + RIDE_SLACK;
  };
  const hostOf = new Array(NE).fill(null);
  for (let k = 0; k < NE; k++) {
    const f = edges[k];
    if (f.lanesF === undefined || f.causeway || f.bridge || f.ped || f.pair >= 0 || !(f.length > 2) || !linkish(f)) continue;
    const a = nodes[f.a], b = nodes[f.b];
    edgesNear((a.x + b.x) / 2, (a.z + b.z) / 2, f.length / 2 + 2, near);
    hosts.length = 0;
    for (let i = 0; i < near.length; i++) {
      const e = edges[near[i]];
      if (e === f || e.lanesF === undefined || e.causeway || e.ped || !!e.bridge !== !!f.bridge) continue;
      if (Math.abs(e.ux * f.ux + e.uz * f.uz) < RIDE_COS || e.width < f.width - 0.01) continue;
      // (Same width: only a duplicate, and one of the two rides.)
      if (e.width < f.width + 0.01 && (linkish(e) ? !linkish(f) || e.id > f.id : false)) continue;
      // (A host at one of f's nodes runs on from it the way f does: the
      // next edge of f's own chain is no host.)
      let chain = false;
      for (const id of [f.a, f.b]) {
        if (e.a !== id && e.b !== id) continue;
        const fx = (f.a === id ? 1 : -1) * f.ux, fz = (f.a === id ? 1 : -1) * f.uz;
        const ex = (e.a === id ? 1 : -1) * e.ux, ez = (e.a === id ? 1 : -1) * e.uz;
        if (fx * ex + fz * ez < 0) chain = true;
      }
      if (!chain) hosts.push(e);
    }
    if (!hosts.length) continue;
    // Every 5 m along f (ends included) inside one of the hosts.
    const n = Math.max(1, Math.ceil(f.length / 5));
    let ok = true;
    for (let s = 0; s <= n && ok; s++) {
      const x = a.x + ((b.x - a.x) * s) / n, z = a.z + ((b.z - a.z) * s) / n;
      ok = false;
      for (let i = 0; i < hosts.length && !ok; i++) ok = inside(hosts[i], x, z, f.width / 2);
    }
    if (ok) hostOf[k] = hosts.slice();
  }
  // Ends: on a host, or at a node whose other edges ride as well.
  for (let k = 0; k < NE; k++) if (hostOf[k]) out[k] = 1;
  for (let pass = 0; pass < 8; pass++) {
    let changed = false;
    for (let k = 0; k < NE; k++) {
      if (!out[k]) continue;
      const f = edges[k], H = hostOf[k];
      for (const id of [f.a, f.b]) {
        let on = false;
        for (let i = 0; i < H.length && !on; i++) on = (H[i].a === id || H[i].b === id) && !out[H[i].id];
        if (on) continue;
        const ne = nodes[id].edges;
        let ok = true;
        for (let j = 0; j < ne.length; j++) if (ne[j] !== k && !out[ne[j]]) { ok = false; break; }
        if (!ok) { out[k] = 0; changed = true; break; }
      }
    }
    if (!changed) break;
  }
  // (Two duplicates riding each other: the lower id is drawn.)
  for (let k = 0; k < NE; k++) {
    if (!out[k]) continue;
    for (const h of hostOf[k]) if (out[h.id] && h.id > k && hostOf[h.id] && hostOf[h.id].includes(edges[k])) out[k] = 0;
  }
  return out;
}

// The curbs the lanes of edge e need (edge frame, right of a -> b, `sh`
// m moved): the outer edge of the outermost lane each side (Q2; the
// gutter may go, a sedan's wheel is then still 0.9 m in from the curb).
// The plain strip where the edge has no lane profile. (One shared object:
// read it before the next call.)
const BAND = { l: 0, r: 0 };
function laneBand(e, sh) {
  const o = (e.off || 0) + sh, h = e.width / 2;
  BAND.l = o - h; BAND.r = o + h;
  if (!(e.laneW > 0) || e.lanesF === undefined) return BAND;
  let lo = Infinity, hi = -Infinity;
  for (let k = 0; k < (e.lanesF || 0); k++) { const v = profileLaneOffset(e, k, true); if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let k = 0; k < (e.lanesB || 0); k++) { const v = -profileLaneOffset(e, k, false); if (v < lo) lo = v; if (v > hi) hi = v; }
  if (!(hi >= lo)) return BAND;
  const w = e.laneW / 2;
  BAND.l = Math.max(BAND.l, lo + sh - w);
  BAND.r = Math.min(BAND.r, hi + sh + w);
  return BAND;
}

// Two one-way ways in the same direction drawn over each other (a turn
// roadway beside its street, a duplicated way): each is drawn moved away
// from the other by half the overlap (per edge, m right of its node line;
// the edge's own `off` is the contract's and stays). Needs the city's
// edgesNear; none without it.
function sideShifts(nodes, edges, edgesNear) {
  const out = new Float64Array(edges.length);
  if (!edgesNear) return out;
  const near = [];
  for (let eIdx = 0; eIdx < edges.length; eIdx++) {
    const e = edges[eIdx];
    if (!e.oneway || e.causeway || e.pair >= 0 || e.bridge || RIDE[eIdx]) continue;
    const a = nodes[e.a], b = nodes[e.b];
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    edgesNear(mx, mz, 20, near);
    let shift = 0;
    for (let i = 0; i < near.length; i++) {
      const o = edges[near[i]];
      if (o === e || !o.oneway || o.pair >= 0 || o.bridge || RIDE[o.id] || e.ux * o.ux + e.uz * o.uz < 0.95) continue;
      if (o.a === e.a && o.b === e.b) continue;
      const oa = nodes[o.a];
      const t = (mx - oa.x) * o.ux + (mz - oa.z) * o.uz;
      if (t < 0 || t > o.length) continue;
      const lat = (oa.x + o.ux * t - mx) * -e.uz + (oa.z + o.uz * t - mz) * e.ux;
      const over = (e.width + o.width) / 2 - Math.abs(lat);
      if (over > 0.3 && over / 2 > Math.abs(shift)) shift = lat > 0 ? -over / 2 : over / 2;
    }
    out[e.id] = shift;
  }
  oppositeShifts(nodes, edges, edgesNear, out, near);
  return out;
}
// (Q2, docs/LONGDRIVE.md) Two one-ways the opposite way drawn over each
// other that no pair parts (pairmerge.js pairs each half with its partner
// and moves both; two unpaired links, or a half whose partner is paired
// with another edge, were left on top of each other: traffic met head on
// in one strip, SE 2nd Avenue at SE 4th Street, the links of the
// MacArthur Causeway ramps): each moves clear of the other, by half the
// overlap when the other moves for it as well, else by all of it. The
// overlap is measured at the edge's midpoint between the strips as drawn
// (`off` included).
function oppositeShifts(nodes, edges, edgesNear, out, near) {
  // (Not a short edge: one inside a junction's cluster is its asphalt.)
  const free = (x) => x.oneway && !x.causeway && !x.bridge && !RIDE[x.id] && !x.ped && x.length >= CLUSTER_LEN && (!(x.pair >= 0) || edges[x.pair].pair !== x.id);
  const who = new Int32Array(edges.length).fill(-1), amt = new Float64Array(edges.length);
  for (let eIdx = 0; eIdx < edges.length; eIdx++) {
    const e = edges[eIdx];
    if (!free(e) || out[eIdx]) continue;
    const a = nodes[e.a], b = nodes[e.b];
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    edgesNear(mx, mz, 20, near);
    for (let i = 0; i < near.length; i++) {
      const o = edges[near[i]];
      if (o === e || !o.oneway || o.bridge || o.causeway || RIDE[o.id] || o.ped || o.length < CLUSTER_LEN || e.ux * o.ux + e.uz * o.uz > -0.9) continue;
      if (o.pair === e.id && e.pair === o.id) continue;
      const oa = nodes[o.a];
      const t = (mx - oa.x) * o.ux + (mz - oa.z) * o.uz;
      if (t < 0 || t > o.length) continue;
      // o's node line, e's frame; the nearest lanes of the two (o's lanes
      // are to its own right: e's left). The lanes, not the strips, part:
      // two lane widths between their centers.
      const lat = (oa.x + o.ux * t - mx) * -e.uz + (oa.z + o.uz * t - mz) * e.ux;
      const eB = laneBand(e, 0), el = eB.l, er = eB.r;
      const oB = laneBand(o, 0), ol = lat - oB.r, or = lat - oB.l;
      const over = Math.min(er, or) - Math.max(el, ol);
      if (over > 0.3 && over > Math.abs(amt[eIdx])) { who[eIdx] = o.id; amt[eIdx] = (ol + or) / 2 > (el + er) / 2 ? -over : over; }
    }
  }
  for (let k = 0; k < edges.length; k++) if (who[k] >= 0) out[k] = who[who[k]] === k ? amt[k] / 2 : amt[k];
}

// A node of two edges is a junction when the road turns sharply there or
// the two edges are one pair of nodes twice.
function bendIsJunction(nodes, edges, id) {
  const e1 = edges[LV[id][0]], e2 = edges[LV[id][1]];
  if (e1 === e2) return false;
  const o1 = e1.a === id ? e1.b : e1.a, o2 = e2.a === id ? e2.b : e2.a;
  if (o1 === o2) return true;
  const t1x = e1.b === id ? e1.ux : -e1.ux, t1z = e1.b === id ? e1.uz : -e1.uz;
  const t2x = e2.a === id ? e2.ux : -e2.ux, t2z = e2.a === id ? e2.uz : -e2.uz;
  const dot = t1x * t2x + t1z * t2z;
  if (dot < Math.cos(MITER_MAX)) return true;
  // The mitered ends reach tan(half the turn) times the half width past
  // the node: not more than 0.4 of either edge.
  const k = Math.tan(Math.acos(Math.max(-1, Math.min(1, dot))) / 2);
  const reach = (e) => k * (e.width / 2 + Math.abs(e.off || 0) + Math.max(walkOf(e), medianBand(e)));
  return reach(e1) > 0.4 * e1.length || reach(e2) > 0.4 * e2.length;
}


// Arms in order round the junction, and their trims.
function solveTrims(list, C) {
  let cx = 0, cz = 0;
  for (let i = 0; i < list.length; i++) { cx += list[i].nx; cz += list[i].nz; }
  cx /= list.length || 1; cz /= list.length || 1;
  let rad = 0;
  for (let i = 0; i < list.length; i++) rad = Math.max(rad, Math.hypot(list[i].nx - cx, list[i].nz - cz));
  const D = rad + 15;
  for (let i = 0; i < list.length; i++) { const A = list[i]; A.ang = Math.atan2(A.nz + A.uz * D + A.rz * A.o - cz, A.nx + A.ux * D + A.rx * A.o - cx); }
  list.sort((a, b) => a.ang - b.ang || a.q - b.q);
  pairArms(list);
  // Two arms moved side by side keep that order round the junction (the
  // left one first: the order runs toward each arm's right).
  for (let i = 0; i < list.length; i++) {
    const A = list[i], j = (i + 1) % list.length, B = list[j];
    if (A.partner === B.q && A.shift > 0 && list.length > 2) { list[i] = B; list[j] = A; }
  }
  for (let i = 0; i < list.length; i++) list[i].trim = list.length > 1 ? 0.5 : 0;
  for (let i = 0; i < list.length; i++) {
    for (let j = 0; j < list.length; j++) {
      if (i === j || list[i].partner === list[j].q || list[i].fork === list[j].q || (list[i].bund >= 0 && list[i].bund === list[j].bund)) continue;
      const t = clipReach(list[i], list[j]);
      if (t + 0.3 > list[i].trim) list[i].trim = t + 0.3;
    }
  }
  if (list.length > 1) {
    for (let i = 0; i < list.length; i++) {
      const A = list[i], B = list[(i + 1) % list.length];
      // (No corner inside a composite arm: its two halves are one street;
      // nor between the two roads of a fork: a gore lies there.)
      if (A.partner === B.q || A.fork === B.q || (A.bund >= 0 && A.bnext === B.q)) continue;
      cornerOf(A, B, C);
      if (C.kind !== 1) continue;
      // (A corner behind the nodes is drawn only where it fits: it never
      // draws the arms out.)
      if (C.sa < -3 || C.sb < -3) continue;
      A.trim = Math.max(A.trim, C.sa + C.T + 0.2);
      B.trim = Math.max(B.trim, C.sb + C.T + 0.2);
    }
  }
  // (What the arms want before the composite mouths line up: a mouth
  // drawn out to its partner's does not join two junctions.)
  for (let armIdx = 0; armIdx < list.length; armIdx++) list[armIdx].want = list[armIdx].trim;
  compositeMouths(list);
  for (let armIdx = 0; armIdx < list.length; armIdx++) {
    const A = list[armIdx];
    A.trim = Math.min(A.trim, TRIM_MAX, Math.max(0.5, A.len - 1));
  }
}

// (0.15 WP2, docs/ROADS.md) Composite arms: two arms of one street that
// leave a junction side by side under 25 degrees apart (the halves of a
// divided street, with or without a median, the two one-way legs where a
// street splits, or two ways of one name drawn over each other) are one
// arm for the trims, the corners and the gores: they do not clip each
// other, get no curb return, sidewalk corner or chevron gore between
// them, and both end on one mouth line square to the street (the
// farther of the two mouths the other arms ask for). Where their strips
// overlap at the node (the node lines converge there), each is moved
// sideways (half the overlap each, back to its own line over `tl` m,
// linearly) so the two meet curb to curb (one surface).
const PAIR_COS = Math.cos((25 * Math.PI) / 180);
// Are edges e and f two carriageways of one street (one name, or the
// divided pair of each other)?
export function oneStreet(e, f) {
  return (!!e.name && e.name === f.name) || (e.pair >= 0 && e.pair === f.id) || (f.pair >= 0 && f.pair === e.id);
}
// (0.15) Three or more arms side by side (under 25 degrees from the next,
// their strips touching or overlapping at the node: the two halves of a
// street and a turn roadway between them, a street and two ramps): one
// bundle. Each is moved sideways at the node just enough that none
// overlaps the next (left to right, then centered on where they were),
// fading back to its own line; they do not clip each other, get no curb
// return or sidewalk between them, and end on one mouth line.
function bundleArms(list) {
  const n = list.length;
  if (n < 4) return;
  // A start: an arm not tied to the one before it.
  let s0 = -1;
  for (let i = 0; i < n && s0 < 0; i++) if (!tied(list[(i + n - 1) % n], list[i])) s0 = i;
  if (s0 < 0) return;
  for (let k = 0; k < n;) {
    let m = 1;
    while (m < n && tied(list[(s0 + k + m - 1) % n], list[(s0 + k + m) % n])) m++;
    if (m >= 3 && m < n) packBundle(list, s0 + k, m, (s0 + k) % n);
    k += m;
  }
}
function tied(A, B) {
  if (A.e.ped || B.e.ped || A.e.bridge || B.e.bridge) return false;
  const dot = A.ux * B.ux + A.uz * B.uz;
  if (dot < PAIR_COS) return false;
  const cB = (B.nx + B.rx * B.o - A.nx) * A.rx + (B.nz + B.rz * B.o - A.nz) * A.rz;
  // (B on A's right: the gap between A's right curb and B's left curb.)
  return cB - B.h - (A.o + A.h) < 1;
}
const BX = [];
function packBundle(list, i0, m, id) {
  const n = list.length;
  let ax = 0, az = 0;
  for (let k = 0; k < m; k++) { const A = list[(i0 + k) % n]; ax += A.ux; az += A.uz; }
  const al = Math.hypot(ax, az);
  ax /= al; az /= al;
  const rx = -az, rz = ax, R = list[i0 % n];
  // Strip middles at the node across the bundle; pushed right where one
  // overlaps the one before it.
  BX.length = 0;
  let prev = -Infinity, sum = 0;
  for (let k = 0; k < m; k++) {
    const A = list[(i0 + k) % n];
    const c = (A.nx + A.rx * A.o - R.nx) * rx + (A.nz + A.rz * A.o - R.nz) * rz;
    const d = Math.max(c, prev + A.h);
    BX.push(c, d);
    prev = d + A.h;
    sum += d - c;
  }
  const mean = sum / m;
  for (let k = 0; k < m; k++) {
    const A = list[(i0 + k) % n];
    A.bund = id;
    if (k + 1 < m) A.bnext = list[(i0 + k + 1) % n].q;
    const sh = (BX[2 * k + 1] - BX[2 * k] - mean) / Math.max(0.5, A.rx * rx + A.rz * rz);
    if (Math.abs(sh) < 0.05) continue;
    // The fade: until the arm has parted from its neighbors on its own.
    let tl = 3;
    for (const j of [k - 1, k + 1]) {
      if (j < 0 || j >= m) continue;
      const B = list[(i0 + j) % n], dot = A.ux * B.ux + A.uz * B.uz;
      const sin = Math.sqrt(Math.max(0, 1 - dot * dot));
      tl = Math.max(tl, (Math.abs(sh) + B.h + A.h) / Math.max(sin, 0.02) + 2);
    }
    A.shift = sh;
    A.tl = Math.min(TRIM_MAX, tl, 0.45 * A.len);
    A.o += sh;
  }
}
function pairArms(list) {
  bundleArms(list);
  for (let armIdx = 0; armIdx < list.length; armIdx++) {
    const A = list[armIdx];
    if (A.partner >= 0 || A.bund >= 0) continue;
    let best = null, bestDot = PAIR_COS, bestOv = 0, bestTl = 0, bestRight = false;
    for (let otherIdx = 0; otherIdx < list.length; otherIdx++) {
      const B = list[otherIdx];
      if (B === A || B.partner >= 0 || B.bund >= 0) continue;
      const dot = A.ux * B.ux + A.uz * B.uz;
      if (dot < bestDot) continue;
      // Halves: one street, both one-way, traffic in opposite directions
      // (one arm runs into the junction, the other out of it).
      const halves = oneStreet(A.e, B.e) && A.e.oneway && B.e.oneway && A.end !== B.end;
      // (Before 0.15: any two arms of one name without a median whose
      // strips overlap at the node. 0.15 integration: not two one-way legs
      // in one direction that run to one far junction, the legs round a
      // triangle island: they clip each other, so the junction paves where
      // they run over each other, no yellow lines crossing.)
      const legs = A.e.oneway && B.e.oneway && A.end === B.end && A.len < LEG_MAX && B.len < LEG_MAX && farOf(A) === farOf(B);
      const same = B.e.name === A.e.name && !(A.e.median > 0) && !(B.e.median > 0) && !legs;
      if (!halves && !same) continue;
      const cB = (B.nx + B.rx * B.o - A.nx) * A.rx + (B.nz + B.rz * B.o - A.nz) * A.rz;
      // (Halves: the arm out of the junction lies on the right, their left
      // curbs facing, as traffic keeps right.)
      const right = halves ? B.end === 0 : cB > A.o;
      const ov = right ? A.o + A.h - (cB - B.h) : cB + B.h - (A.o - A.h);
      const sin = Math.sqrt(Math.max(0, 1 - dot * dot));
      const tl = Math.min(TRIM_MAX, ov / Math.max(sin, 0.02) + 2, 0.45 * A.len, 0.45 * B.len);
      const shifts = ov > 0.3 && tl >= 3;
      // (R5) Two carriageways of one name already curb to curb at the
      // node, at a junction that took in a slip chain (cornerCuts: the
      // turning roadway the side shifts put beside its street): one arm
      // too, no shift.
      const touch = CUT_ON && same && ov > -TOUCH_GAP && ov <= 0.3;
      if (!halves && !shifts && !touch) continue;
      best = B; bestDot = dot; bestOv = shifts ? ov : 0; bestTl = tl; bestRight = right;
    }
    if (!best) continue;
    const B = best;
    if (bestOv > 0) {
      const half = bestOv / 2;
      A.shift = bestRight ? -half : half;
      B.shift = bestRight ? half : -half;
      A.tl = B.tl = bestTl;
      A.o += A.shift;
      B.o += B.shift;
    }
    A.partner = B.q;
    B.partner = A.q;
  }
  // (0.15) A fork or merge of two different roads (a ramp, a link) whose
  // strips overlap at the node: moved apart the same way, so the two
  // meet curb to curb at the mouth with the gore between them, not drawn
  // out until they part on their own (tens of meters at a few degrees).
  for (let armIdx = 0; armIdx < list.length; armIdx++) {
    const A = list[armIdx];
    if (A.partner >= 0 || A.fork >= 0 || A.bund >= 0 || A.e.ped || A.e.bridge) continue;
    for (let otherIdx = 0; otherIdx < list.length; otherIdx++) {
      const B = list[otherIdx];
      if (B === A || B.partner >= 0 || B.fork >= 0 || B.bund >= 0 || B.e.ped || B.e.bridge) continue;
      const dot = A.ux * B.ux + A.uz * B.uz;
      if (dot < PAIR_COS) continue;
      const cB = (B.nx + B.rx * B.o - A.nx) * A.rx + (B.nz + B.rz * B.o - A.nz) * A.rz;
      // (Which side B lies on: where the two run 15 m out, not at the
      // node they share.)
      const far = (B.nx + B.ux * 15 + B.rx * B.o - A.nx - A.ux * 15) * A.rx + (B.nz + B.uz * 15 + B.rz * B.o - A.nz - A.uz * 15) * A.rz;
      const right = far > A.o;
      const ov = right ? A.o + A.h - (cB - B.h) : cB + B.h - (A.o - A.h);
      const sin = Math.sqrt(Math.max(0, 1 - dot * dot));
      const tl = Math.min(TRIM_MAX, ov / Math.max(sin, 0.02) + 2, 0.45 * A.len, 0.45 * B.len);
      if (!(ov > 0.3) || tl < 3) continue;
      // (A street running straight on through the junction keeps its
      // line: the other road moves the whole way.)
      const ta = runsOn(A, list), tb = runsOn(B, list);
      if (ta && tb) continue;
      const fa = ta ? 0 : tb ? 1 : 0.5, fb = 1 - fa;
      // (Only where the two part within the fade, by at most FORK_MAX m
      // each: a long shallow merge keeps its trims.)
      if (ov / Math.max(sin, 0.02) + 2 > tl || ov * Math.max(fa, fb) > FORK_MAX) continue;
      A.shift = (right ? -ov : ov) * fa;
      B.shift = (right ? ov : -ov) * fb;
      A.tl = B.tl = tl;
      A.o += A.shift;
      B.o += B.shift;
      A.fork = B.q;
      B.fork = A.q;
      break;
    }
  }
}
// (0.15 WP2) Lanes straight through a junction: two one-way arms of one
// street, one into the junction and one out of it, running straight on
// (under 35 degrees off) with their node lines within 1 m: both mouths
// put the lane divide (the left lane edge) on one line, fading back to
// each edge's own line away from the junction (as pairEnds and the bend
// tapers do). Two halves that meet curb to curb at the mouth move as one
// (the mean of what they ask); an arm that moves as one with its partner,
// or has no room to fade, leaves the move to the other side; halves with
// a gap between them may close it, never cross.
const THRU_COS = Math.cos((35 * Math.PI) / 180);
function alignThrough(list) {
  const n = list.length;
  if (n < 2) return;
  let any = false;
  for (let i = 0; i < n; i++) {
    const A = list[i];
    A.req = 0; A.nreq = 0; A.mv = 0; A.mate = null;
    A.can = Math.min(TRIM_MAX + A.trim, 0.45 * A.len) > A.trim + 2;
  }
  // Halves curb to curb at the mouth: one rigid unit.
  for (let i = 0; i < n; i++) {
    const A = list[i], B = list[(i + 1) % n];
    if (A.partner !== B.q || n < 3) continue;
    if (Math.abs(mouthGap(A, B)) <= 1) { A.mate = B; B.mate = A; }
  }
  const stiff = (A) => (!A.can || (A.mate && !A.mate.can) ? Infinity : A.mate ? 2 : 1);
  for (let i = 0; i < n; i++) {
    const P = list[i];
    // (A one-way P runs into the junction; its best straight partner out
    // of it. 0.15 R1: a two-way street too, its center line (each pair of
    // arms once): a block parking on its left curb against one parking on
    // its right moved the center line 2.4 m across the junction.)
    const two = !P.e.oneway && !(P.e.pair >= 0);
    if ((!two && (!P.e.oneway || !P.end)) || !P.e.name || P.e.ped || P.e.bridge || P.e.causeway) continue;
    let Q = null, best = THRU_COS, nTwo = 0;
    for (let j = 0; j < n; j++) {
      const X = list[j];
      if (X === P || X.e.name !== P.e.name || X.e.ped || X.e.bridge || X.e.causeway) continue;
      if (two ? X.e.oneway || X.e.pair >= 0 : !X.e.oneway || X.end) continue;
      const d = -(P.ux * X.ux + P.uz * X.uz);
      if (two && d > THRU_COS) nTwo++;
      if (d > best) { best = d; Q = X; }
    }
    // (Two-way: one straight partner only, each pair once; a street that
    // forks in two of its own name is left as it is.)
    if (two && (nTwo !== 1 || list.indexOf(Q) < i)) continue;
    if (!Q || Q.mate === P) continue;
    // The data's node lines (raw offset): over 1 m apart, a real jog.
    if (Math.abs((Q.nx - P.nx) * P.rx + (Q.nz - P.nz) * P.rz) > 1) continue;
    // (Each mouth's divide carried back to its node along its arm: the
    // two divide lines meet the junction's middle at one point.)
    const dp = divAt(P), dq = divAt(Q);
    const dl = (Q.nx + Q.rx * dq - P.nx - P.rx * dp) * P.rx + (Q.nz + Q.rz * dq - P.nz - P.rz * dp) * P.rz;
    if (Math.abs(dl) < 0.1 || Math.abs(dl) > 8) continue;
    const sp = stiff(P), sq = stiff(Q);
    if (sp === Infinity && sq === Infinity) continue;
    const fp = sp === sq ? 0.5 : sp < sq ? 1 : 0;
    P.req += dl * fp; P.nreq++;
    Q.req += -dl * (1 - fp) * (P.rx * Q.rx + P.rz * Q.rz); Q.nreq++;
    any = true;
  }
  if (!any) return;
  for (let i = 0; i < n; i++) {
    const A = list[i], B = A.mate;
    // (A rigid pair: the mean of the halves that ask, in A's frame.)
    let r = A.nreq ? A.req / A.nreq : 0;
    const k = A.nreq ? 1 : 0;
    if (B && B.nreq) { r = (r * k + (B.req / B.nreq) * (B.rx * A.rx + B.rz * A.rz)) / (k + 1); }
    A.mv = A.can ? r : 0;
  }
  // Halves with a gap: closing it at most.
  for (let i = 0; i < n; i++) {
    const A = list[i], B = list[(i + 1) % n];
    if (A.partner !== B.q || A.mate || n < 3) continue;
    const g0 = mouthGap(A, B), close = A.mv - B.mv * (B.rx * A.rx + B.rz * A.rz);
    if (close > Math.max(0, g0) && close > 1e-6) { const f = Math.max(0, g0) / close; A.mv *= f; B.mv *= f; }
  }
  for (let i = 0; i < n; i++) {
    const A = list[i], d = A.mv;
    if (!(Math.abs(d) >= 0.05) || !A.can) continue;
    const T = Math.min(A.trim + Math.max(TAPER_LEN, TAPER_SLOPE * Math.abs(d)), 0.45 * A.len);
    if (!(T > A.trim + 2)) continue;
    A.alT = T;
    A.al = d / (1 - A.trim / T);
    A.o = armMid(A, 0);
  }
}
// The gap at the mouths between arm A's right curb and the next arm B's
// left curb, along A's right (negative: they overlap).
function mouthGap(A, B) {
  const oa = armMid(A, A.trim) + A.h, ob = armMid(B, B.trim) - B.h;
  return (B.nx + B.ux * B.trim + B.rx * ob - A.nx - A.ux * A.trim - A.rx * oa) * A.rx + (B.nz + B.uz * B.trim + B.rz * ob - A.nz - A.uz * A.trim - A.rz * oa) * A.rz;
}
// The lane divide of one-way arm A at its mouth (arm frame lateral).
function divAt(A) {
  const e = A.e;
  return armMid(A, A.trim) + (A.end ? -1 : 1) * (divideOf(e) - (e.off || 0));
}

const FORK_MAX = 4;
// Does arm A's street run straight on through the junction (an arm of
// its name leaving the other way, under 35 degrees off)?
function runsOn(A, list) {
  if (!A.e.name) return false;
  for (let k = 0; k < list.length; k++) {
    const X = list[k];
    if (X !== A && X.e.name === A.e.name && -(A.ux * X.ux + A.uz * X.uz) > THRU_COS) return true;
  }
  return false;
}

// The two arms of a composite arm next to each other round the junction
// end on one mouth line: square to their mean direction, through the
// mouth (strip middle at the trim) that lies farther out.
const COMPOSITE_STEP = 14;
function compositeMouths(list) {
  const n = list.length;
  if (n < 3) return;
  // Bundles: every member to the farthest mouth along the bundle's axis.
  for (let i = 0; i < n; i++) {
    const S = list[i];
    if (S.bund < 0 || list[(i + n - 1) % n].bnext === S.q) continue;
    let cx = 0, cz = 0, m = 0;
    for (let X = S; ; X = list[(i + ++m) % n]) { cx += X.ux; cz += X.uz; if (X.bnext < 0 || m > n) break; }
    m++;
    const cl = Math.hypot(cx, cz);
    cx /= cl; cz /= cl;
    let p = -Infinity, lo = Infinity, hi = -Infinity, ok = true;
    for (let k = 0; k < m; k++) {
      const X = list[(i + k) % n], x0 = (X.nx - S.nx + X.rx * X.o) * cx + (X.nz - S.nz + X.rz * X.o) * cz, xk = X.ux * cx + X.uz * cz;
      if (xk < 0.5) ok = false;
      lo = Math.min(lo, x0); hi = Math.max(hi, x0);
      p = Math.max(p, x0 + xk * X.trim);
    }
    if (!ok || hi - lo > COMPOSITE_STEP) continue;
    for (let k = 0; k < m; k++) {
      const X = list[(i + k) % n], x0 = (X.nx - S.nx + X.rx * X.o) * cx + (X.nz - S.nz + X.rz * X.o) * cz, xk = X.ux * cx + X.uz * cz;
      X.trim = Math.max(X.trim, (p - x0) / xk);
    }
  }
  for (let i = 0; i < n; i++) {
    const A = list[i], B = list[(i + 1) % n];
    if (A.partner !== B.q && !(A.bund >= 0 && A.bnext === B.q)) continue;
    let cx = A.ux + B.ux, cz = A.uz + B.uz;
    const cl = Math.hypot(cx, cz);
    if (cl < 1e-6) continue;
    cx /= cl; cz /= cl;
    // Along the composite axis from A's node: each arm's strip middle at
    // its node, and per m of trim.
    const a0 = A.rx * A.o * cx + A.rz * A.o * cz, ak = A.ux * cx + A.uz * cz;
    const b0 = (B.nx - A.nx + B.rx * B.o) * cx + (B.nz - A.nz + B.rz * B.o) * cz, bk = B.ux * cx + B.uz * cz;
    if (ak < 0.5 || bk < 0.5) continue;
    const pa = a0 + ak * A.trim, pb = b0 + bk * B.trim, p = Math.max(pa, pb);
    // (Nodes over COMPOSITE_STEP m apart along the street: the halves
    // meet the junction at different places, each keeps its own mouth.)
    if (Math.abs(a0 - b0) > COMPOSITE_STEP) continue;
    A.trim = Math.max(A.trim, (p - a0) / ak);
    B.trim = Math.max(B.trim, (p - b0) / bk);
    // Strips that still overlap at the mouth (their node lines converge
    // faster than the shift fades, or no shift): each moved apart by half
    // the overlap there, fading out past the mouth.
    const rx = -cz, rz = cx;
    // Lateral of A's right curb and B's left curb at the mouths.
    const oa = armMid(A, A.trim), ob = armMid(B, B.trim);
    const ar = (A.ux * A.trim + A.rx * (oa + A.h)) * rx + (A.uz * A.trim + A.rz * (oa + A.h)) * rz;
    const bl = (B.nx - A.nx + B.ux * B.trim + B.rx * (ob - B.h)) * rx + (B.nz - A.nz + B.uz * B.trim + B.rz * (ob - B.h)) * rz;
    const ov = ar - bl;
    if (!(ov > 0.05)) continue;
    // (A new fade runs from the node, past the mouth, as long as the room
    // allows; an arm with no room for one leaves the move to the other.)
    const fadeOf = (X) => (X.tl > X.trim + 2 ? X.tl : Math.min(TRIM_MAX, 0.45 * X.len));
    const ta = fadeOf(A), tb = fadeOf(B), okA = ta > A.trim + 2, okB = tb > B.trim + 2;
    if (!okA && !okB) continue;
    for (let k = 0; k < 2; k++) {
      const X = k ? B : A, sg = k ? 1 : -1, tl = k ? tb : ta;
      if (!(k ? okB : okA)) continue;
      // The shift at the node that moves the mouth by its part of the
      // overlap.
      const want = armMid(X, X.trim) + (sg * ov) / (okA && okB ? 2 : 1);
      X.shift = 0;
      X.tl = tl;
      X.shift = (want - armMid(X, X.trim)) / (1 - X.trim / tl);
      X.o = armMid(X, 0);
    }
  }
}
function buildJunction(id, nodes, g, list, C, PG, forceHull = false) {
  let x = 0, z = 0, signal = false, stop = false;
  for (let m = 0; m < g.length; m++) { const k = g[m]; x += nodes[k].x; z += nodes[k].z; signal = signal || !!nodes[k].signal; stop = stop || !!nodes[k].stop; }
  x /= g.length; z /= g.length;
  const ring = [], corners = [], gores = [];
  const n = list.length;
  // Arm curbs at its trim, as the strip draws them (arm frame).
  const lat = (A, right) => {
    const c = curbsAt(PG, A.e, A.end ? A.e.length - A.trim : A.trim);
    return A.end ? (right ? -c.l : -c.r) : right ? c.r : c.l;
  };
  const L = (A) => { const o = lat(A, false); return [A.nx + A.ux * A.trim + A.rx * o, A.nz + A.uz * A.trim + A.rz * o]; };
  const R = (A) => { const o = lat(A, true); return [A.nx + A.ux * A.trim + A.rx * o, A.nz + A.uz * A.trim + A.rz * o]; };
  let skipL = false;
  for (let i = 0; i < n; i++) {
    const A = list[i], B = list[(i + 1) % n];
    const la = L(A), ra = R(A), lb = L(B);
    if (!skipL) ring.push(la[0], la[1]);
    ring.push(ra[0], ra[1]);
    skipL = false;
    if (n < 2) break;
    // The two halves of a composite arm: the ring runs straight across
    // from one mouth to the other (no curb return, sidewalk or gore);
    // two mouths that touch (curb to curb) share one ring point.
    const comp = A.partner === B.q && n > 2, bun = A.bund >= 0 && A.bnext === B.q;
    if (comp || bun) {
      const t = (lb[0] - ra[0]) * A.rx + (lb[1] - ra[1]) * A.rz;
      if (t < 0.3 && Math.hypot(lb[0] - ra[0], lb[1] - ra[1]) < 0.6) {
        const mx = (ra[0] + lb[0]) / 2, mz = (ra[1] + lb[1]) / 2;
        if (i < n - 1) {
          ring[ring.length - 2] = mx; ring[ring.length - 1] = mz;
          skipL = true;
        } else {
          ring.length -= 2;
          ring[0] = mx; ring[1] = mz;
        }
      }
      if (comp) continue;
    }
    cornerOf(A, B, C);
    // (0.15) Chevrons only where two different roads part (a ramp, a
    // fork of two names, a link), never inside one street.
    if (C.th < GORE_TH && !A.e.ped && !B.e.ped && !A.e.bridge && !B.e.bridge && !oneStreet(A.e, B.e)) {
      const G = goreOf(PG, A, B);
      if (G) gores.push(G);
    }
    const curb = [ra[0], ra[1]];
    let fan = null;
    // (A fork's two roads: no curb return or sidewalk between them.)
    if ((A.fork === B.q && C.th < GORE_TH) || bun) continue;
    if (C.kind === 1 && (C.sa + C.T > A.trim + 0.01 || C.sb + C.T > B.trim + 0.01)) {
      // (0.15) No room for the full return (arms capped by a short block,
      // an offset crossing): the largest return that fits, not a chord
      // across the corner.
      const tn = Math.tan(C.th / 2), T = Math.min(A.trim - C.sa, B.trim - C.sb) - 0.01;
      if (T * tn >= 0.5) { C.R = T * tn; C.T = T; }
    }
    if (C.kind === 1 && C.sa + C.T <= A.trim + 0.01 && C.sb + C.T <= B.trim + 0.01) {
      // Curb return: tangent points, then the arc round its center.
      const tax = C.pax + A.ux * (C.sa + C.T), taz = C.paz + A.uz * (C.sa + C.T);
      const tbx = C.pbx + B.ux * (C.sb + C.T), tbz = C.pbz + B.uz * (C.sb + C.T);
      let bx = A.ux + B.ux, bz = A.uz + B.uz;
      const bl = Math.hypot(bx, bz) || 1;
      bx /= bl; bz /= bl;
      const px = C.pax + A.ux * C.sa, pz = C.paz + A.uz * C.sa;
      const d = C.R / Math.sin(C.th / 2);
      const ox = px + bx * d, oz = pz + bz * d;
      const a0 = Math.atan2(taz - oz, tax - ox);
      let sw = Math.atan2(tbz - oz, tbx - ox) - a0;
      while (sw > Math.PI) sw -= TAU;
      while (sw < -Math.PI) sw += TAU;
      ring.push(tax, taz);
      curb.push(tax, taz);
      for (let m = 1; m < ARC_SEGS; m++) {
        const a = a0 + (sw * m) / ARC_SEGS;
        const qx = ox + Math.cos(a) * C.R, qz = oz + Math.sin(a) * C.R;
        ring.push(qx, qz);
        curb.push(qx, qz);
      }
      ring.push(tbx, tbz);
      curb.push(tbx, tbz);
      fan = 'q';
    } else if (C.kind === 2 && C.sa <= A.trim && C.sb <= B.trim && A.trim - C.sa < 3 * A.h && B.trim - C.sb < 3 * B.h) {
      const mx = C.pax + A.ux * C.sa, mz = C.paz + A.uz * C.sa;
      ring.push(mx, mz);
      curb.push(mx, mz);
      fan = 'm';
    }
    curb.push(lb[0], lb[1]);
    // Sidewalk corner: back lines are the curb lines moved out by the walks.
    const wa = A.wR, wb = B.wL;
    let tris = null;
    if (wa > 0 && wb > 0 && C.th > PAR) {
      const bax = ra[0] + A.rx * wa, baz = ra[1] + A.rz * wa;
      const bbx = lb[0] - B.rx * wb, bbz = lb[1] - B.rz * wb;
      tris = [];
      const qOk = isect(C.pax + A.rx * wa, C.paz + A.rz * wa, A.ux, A.uz, C.pbx - B.rx * wb, C.pbz - B.rz * wb, B.ux, B.uz) &&
        ISX.s <= A.trim + 0.01 && ISX.t <= B.trim + 0.01 && ISX.s > -A.h - 10 && ISX.t > -B.h - 10;
      const qx = C.pax + A.rx * wa + A.ux * ISX.s, qz = C.paz + A.rz * wa + A.uz * ISX.s;
      if (fan === 'q' && qOk) {
        const v = [bax, baz, ...curb, bbx, bbz];
        for (let k = 0; k + 3 < v.length; k += 2) tris.push(qx, qz, v[k], v[k + 1], v[k + 2], v[k + 3]);
      } else if (fan === 'm' && qOk) {
        const mx = curb[2], mz = curb[3];
        tris.push(ra[0], ra[1], mx, mz, qx, qz, ra[0], ra[1], qx, qz, bax, baz);
        tris.push(mx, mz, lb[0], lb[1], bbx, bbz, mx, mz, bbx, bbz, qx, qz);
      } else if (qOk && C.th < STRAIGHT) {
        // A straight curb across the corner (no room for a return).
        tris.push(qx, qz, bax, baz, ra[0], ra[1], qx, qz, ra[0], ra[1], lb[0], lb[1], qx, qz, lb[0], lb[1], bbx, bbz);
      } else {
        tris.push(ra[0], ra[1], lb[0], lb[1], bbx, bbz, ra[0], ra[1], bbx, bbz, bax, baz);
      }
    }
    // (qa, sideA: the edge end and side (0 right, 1 left) of the arm before
    // the corner; qb, sideB: of the arm after it. The meshes leave the
    // sidewalk off a corner whose two sides are bare, world/ground.js.)
    if (wa > 0 || wb > 0) corners.push({ curb, tris, qa: A.q, sideA: A.end ? 1 : 0, qb: B.q, sideB: B.end ? 0 : 1 });
  }
  let hull = false;
  // (0.15) Two ring points under 0.1 m apart (two mouths that touch) are
  // one: a sliver of a side read as a crossing.
  for (let k = ring.length - 2; k >= 2 && ring.length > 6; k -= 2) {
    if (Math.abs(ring[k] - ring[k - 2]) < 0.1 && Math.abs(ring[k + 1] - ring[k - 1]) < 0.1) ring.splice(k, 2);
  }
  let poly = ring;
  if (n >= 2 && !isSimple(ring)) {
    // The arm ends alone (no curb returns); else the ring as it is, drawn
    // as a fan round the junction's middle (`fan`: its area is the union
    // of the fan's triangles).
    const plain = [];
    for (const A of list) plain.push(...L(A), ...R(A));
    if (isSimple(plain)) poly = plain;
    else hull = true;
  }
  if (forceHull) {
    // The convex hull of the arm mouths (the arms drawn out onto it).
    const plain = [];
    for (const A of list) plain.push(...L(A), ...R(A));
    poly = hullOf(plain);
    hull = false;
    corners.length = 0;
  }
  // A fan junction's asphalt (its ring crosses itself): each arm's
  // carriageway carried straight on from its mouth to its node, and the
  // convex hull of those ends in the middle. Straight edges along every
  // arm, no spikes from a fan round the middle across the crossing.
  let area = null;
  if (hull && n >= 2) {
    area = [];
    const mid = [];
    for (let armIdx = 0; armIdx < list.length; armIdx++) {
      const A = list[armIdx];
      const ol = lat(A, false), or = lat(A, true), la = L(A), ra = R(A);
      const lx = A.nx + A.rx * ol, lz = A.nz + A.rz * ol, rx = A.nx + A.rx * or, rz = A.nz + A.rz * or;
      area.push(la[0], la[1], ra[0], ra[1], rx, rz, la[0], la[1], rx, rz, lx, lz);
      mid.push(lx, lz, rx, rz);
    }
    const H = hullOf(mid), nh = H.length / 2;
    for (let i = 1; i + 1 < nh; i++) area.push(H[0], H[1], H[2 * i], H[2 * i + 1], H[2 * i + 2], H[2 * i + 3]);
  }
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const grow = (p) => {
    for (let k = 0; k < p.length; k += 2) {
      if (p[k] < x0) x0 = p[k]; if (p[k] > x1) x1 = p[k];
      if (p[k + 1] < z0) z0 = p[k + 1]; if (p[k + 1] > z1) z1 = p[k + 1];
    }
  };
  grow(poly);
  if (area) grow(area);
  for (let m = 0; m < corners.length; m++) if (corners[m].tris) grow(corners[m].tris);
  for (let m = 0; m < gores.length; m++) grow(gores[m].poly);
  const lead = Math.min(...g);
  // A draft: plain arrays, the ring not yet triangulated (a ring that
  // crosses itself is built again, so only the kept one is finished).
  return {
    id, lead, nodes: g, x, z, signal, stop, hull, fan: hull,
    ring: poly, tris: n < 2 ? null : area, corners, gores, arms: list, x0, z0, x1, z1, hullRing: forceHull,
  };
}
// (Q2, docs/LONGDRIVE.md) The roads inside a junction of two or more
// nodes are asphalt along their whole length. The ring runs from one arm's
// mouth to the next; where the cluster is long or bent (a two-way street
// that splits into a one-way pair over 50 m, a turning loop at a street's
// end) the inner roads ran outside it and traffic drove their lanes over
// lawn, curbs and sidewalk corners, with nothing drawn under the wheels.
// `inner`: triangles (x, z, x, z, x, z) of each inner road's strip from
// node to node, and at a node two or more of them meet, the convex hull of
// their strip ends there (the outside of the bend). inJunctionArea holds
// them; islands stay cut out (they keep ISLE_MARGIN off every inner road).
// Island I (islandsOf's) off the strip of an inner road from (ax, az)
// along (ux, uz) for L m, curbs l..r: where it reaches onto the strip it
// is cut along the curb on its own side (the new side curbed); false when
// nothing worth keeping is left (under ISLE_MIN m2). Left as it is where
// the cut would take ground off it beyond the strip's ends.
function clipIsle(I, ax, az, ux, uz, L, l, r) {
  const P = I.ring, n = P.length / 2;
  let cx = 0, cz = 0, inside = false;
  for (let i = 0; i < n; i++) {
    cx += P[2 * i]; cz += P[2 * i + 1];
    const t = (P[2 * i] - ax) * ux + (P[2 * i + 1] - az) * uz, s = -(P[2 * i] - ax) * uz + (P[2 * i + 1] - az) * ux;
    if (t > 0 && t < L && s > l + 0.05 && s < r - 0.05) inside = true;
  }
  if (!inside) return true;
  cx /= n; cz /= n;
  const sc = -(cx - ax) * uz + (cz - az) * ux, right = sc > (l + r) / 2, c = right ? r : l;
  // Signed distance into the kept side.
  const f = (i) => (right ? 1 : -1) * ((-(P[2 * i] - ax) * uz + (P[2 * i + 1] - az) * ux) - c);
  const out = [], fx = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, fi = f(i), fj = f(j);
    if (fi < 0) {
      const t = (P[2 * i] - ax) * ux + (P[2 * i + 1] - az) * uz;
      if (t < -1 || t > L + 1) return true;
    }
    const ix = () => { const k = fi / (fi - fj); out.push(P[2 * i] + (P[2 * j] - P[2 * i]) * k, P[2 * i + 1] + (P[2 * j + 1] - P[2 * i + 1]) * k); };
    // (Each point carries the flag of the side it starts: a cut side is
    // curbed.)
    if (fi >= 0) { out.push(P[2 * i], P[2 * i + 1]); fx.push(I.fix[i]); if (fj < 0) { ix(); fx.push(0); } } else if (fj >= 0) { ix(); fx.push(I.fix[i]); }
  }
  if (out.length < 6 || Math.abs(ringArea(out)) < ISLE_MIN || !isSimple(out)) return false;
  I.ring = f64of(out);
  I.fix = Uint8Array.from(fx);
  I.tris = f64of(triangulate(out));
  I.x0 = I.z0 = Infinity; I.x1 = I.z1 = -Infinity;
  for (let k = 0; k < out.length; k += 2) {
    if (out[k] < I.x0) I.x0 = out[k]; if (out[k] > I.x1) I.x1 = out[k];
    if (out[k + 1] < I.z0) I.z0 = out[k + 1]; if (out[k + 1] > I.z1) I.z1 = out[k + 1];
  }
  return true;
}
function innerAsphalt(D, g, nodes, edges, uf, PG) {
  const tris = [], ends = new Map();
  for (let m = 0; m < g.length; m++) {
    const ne = LV[g[m]];
    for (let j = 0; j < ne.length; j++) {
      const e = edges[ne[j]];
      // (Not a bridge: its deck is the bridge code's, render/citymesh.js.)
      if (e.a !== g[m] || find(uf, e.a) !== find(uf, e.b) || e.ped || e.bridge || !(e.length > 0.05)) continue;
      const a = nodes[e.a], b = nodes[e.b], ux = (b.x - a.x) / e.length, uz = (b.z - a.z) / e.length;
      // (Its lanes and gutters: a parking lane inside a junction is no
      // road, and lots stand on the cross section's outer parts there.)
      const B = laneBand(e, PG.eoff[e.id]), bl = B.l - GUTTER, br = B.r + GUTTER;
      const ca = curbsAt(PG, e, 0), sa = stripShift(PG, e, 0), la = Math.max(ca.l, bl + sa), ra = Math.min(ca.r, br + sa);
      const cb = curbsAt(PG, e, e.length), sb = stripShift(PG, e, e.length), lb = Math.max(cb.l, bl + sb), rb = Math.min(cb.r, br + sb);
      const p = [
        a.x - uz * la, a.z + ux * la, a.x - uz * ra, a.z + ux * ra,
        b.x - uz * rb, b.z + ux * rb, b.x - uz * lb, b.z + ux * lb,
      ];
      tris.push(p[0], p[1], p[2], p[3], p[4], p[5], p[0], p[1], p[4], p[5], p[6], p[7]);
      // (An island the faces left on the road's lanes, a pocket whose
      // sides did not see this road: cut back to its curb.)
      if (D.islands) for (let k = D.islands.length - 1; k >= 0; k--) if (!clipIsle(D.islands[k], a.x, a.z, ux, uz, e.length, Math.max(la, lb), Math.min(ra, rb))) D.islands.splice(k, 1);
      // (Per node: the two corners of this end and its direction out.)
      for (const [id, k, sg] of [[e.a, 0, 1], [e.b, 4, -1]]) {
        let l = ends.get(id);
        if (!l) ends.set(id, (l = []));
        l.push(p[k], p[k + 1], p[k + 2], p[k + 3], ux * sg, uz * sg);
      }
    }
  }
  // (Only two ends that run on through the node, over 120 degrees apart:
  // the hull of a sharper pair or of three filled the wedge between the
  // roads, where lots and their fences stand.)
  ends.forEach((P) => {
    for (let i = 0; i < P.length; i += 6) {
      for (let j = i + 6; j < P.length; j += 6) {
        if (P[i + 4] * P[j + 4] + P[i + 5] * P[j + 5] > -0.5) continue;
        const H = hullOf([P[i], P[i + 1], P[i + 2], P[i + 3], P[j], P[j + 1], P[j + 2], P[j + 3]]), nh = H.length / 2;
        for (let h = 1; h + 1 < nh; h++) tris.push(H[0], H[1], H[2 * h], H[2 * h + 1], H[2 * h + 2], H[2 * h + 3]);
      }
    }
  });
  if (D.islands && !D.islands.length) D.islands = null;
  if (!tris.length) return;
  D.inner = f64of(tris);
  // Past an arm's mouth its own strip takes over (its paint, its curbs):
  // per arm the mouth point, the arm's direction out and its curbs there
  // (arm frame, right positive), for inJunctionArea.
  const cut = [];
  for (const A of D.arms) {
    const l = mouthLat(PG, A, false), r = mouthLat(PG, A, true);
    cut.push(A.nx + A.ux * A.trim, A.nz + A.uz * A.trim, A.ux, A.uz, Math.min(l, r), Math.max(l, r));
  }
  D.innerCut = f64of(cut);
  for (let k = 0; k < tris.length; k += 2) {
    if (tris[k] < D.x0) D.x0 = tris[k]; if (tris[k] > D.x1) D.x1 = tris[k];
    if (tris[k + 1] < D.z0) D.z0 = tris[k + 1]; if (tris[k + 1] > D.z1) D.z1 = tris[k + 1];
  }
}

// The kept draft as a junction: typed arrays, its asphalt triangulated.
// (0.15) A sidewalk corner triangle whose middle lies on the junction's
// own asphalt (a corner cut by a chord, a skewed ring) is left out: no
// sidewalk piece on the crossing.
const DROP = new Uint8Array(4096);
function finishJunction(D) {
  const corners = D.corners;
  // (The arms in ring order from the first gore's arm before it: gore k
  // lies between arms k and k + 1 where the gores follow one another.)
  const qs = D.arms.map((A) => A.q);
  if (D.gores.length) { const k0 = qs.indexOf(D.gores[0].qa); if (k0 > 0) qs.push(...qs.splice(0, k0)); }
  const J = {
    id: D.id, lead: D.lead, nodes: new Int32Array(D.nodes), x: D.x, z: D.z, signal: D.signal, stop: D.stop, hull: D.hull, fan: D.fan,
    ring: f64of(D.ring), tris: D.arms.length < 2 ? new Float64Array(0) : f64of(D.tris || triangulate(D.ring)),
    corners, gores: D.gores, arms: new Int32Array(qs), x0: D.x0, z0: D.z0, x1: D.x1, z1: D.z1, hullRing: D.hullRing,
    islands: D.islands || null, inner: D.inner || null, innerCut: D.innerCut || null,
  };
  for (let k = 0; k < corners.length; k++) {
    const c = corners[k];
    let tris = null;
    if (c.tris) {
      const T = c.tris;
      let drop = 0;
      for (let m = 0; m + 5 < T.length; m += 6) {
        const cx = (T[m] + T[m + 2] + T[m + 4]) / 3, cz = (T[m + 1] + T[m + 3] + T[m + 5]) / 3;
        const out = !inJunctionArea(J, cx, cz);
        DROP[m / 6] = out ? 0 : 1;
        if (!out) drop++;
      }
      if (!drop) tris = f64of(T);
      else if (drop * 6 < T.length) {
        tris = f64(T.length - drop * 6);
        for (let m = 0, w = 0; m + 5 < T.length; m += 6) if (!DROP[m / 6]) for (let t = 0; t < 6; t++) tris[w++] = T[m + t];
      }
    }
    corners[k] = { curb: f64of(c.curb), tris, qa: c.qa, sideA: c.sideA, qb: c.qb, sideB: c.sideB };
  }
  return J;
}

// (0.15 R1, docs/ROADS.md) Islands: the faces a junction's roads close
// inside its ring, as raised curbed islands, not asphalt. The planar graph
// of a junction of two or more nodes: its inner edges (both ways), each arm
// from its node to its mouth and back, and the ring from one arm's mouth to
// the next (`chains`). Each face, walked with its inside on the right of
// every side (the ring's own turn), is shrunk to the curbs of the roads
// round it (an inner road ISLE_MARGIN m more, an arm flush with its curb,
// the ring as it is), its convex corners rounded. Kept when simple, at
// least ISLE_MIN m2 and ISLE_W m wide on average, inside the ring and off
// every other strip:
// - a face that reaches the ring (a pocket: between two arms) always: the
//   median of a divided road carried on to the crossing street (two halves
//   with a median, MEDIAN_GAP apart or more at their mouths), the ground
//   between a slip lane and the corner;
// - a face of inner roads alone where one of them is a link, unnamed or not
//   a divided half: the triangle a slip lane cuts off, a traffic circle's
//   middle, the islands between ramps. The box where two divided roads
//   cross stays asphalt.
// The ring loses each island: a pocket is cut off along its inner sides, a
// face inside is joined to the ring by a two-way bridge (a keyhole), so the
// ring's area is the asphalt's and inJunctionArea is false on an island.
export const ISLE_STRAIGHT = 0.25, ISLE_MIN = 8, ISLE_W = 1.2, ISLE_MARGIN = 0.6, ISLE_ROUND = 2;
const ISLE_PLANT = 25, ISLE_RING_MIN = 300; // m2: a larger island is planted
function islandsOf(D, list, g, nodes, edges, inner, PG, edgesNear) {
  const n = list.length, ng = g.length;
  if (n < 2) return;
  const ring = D.ring, nr = ring.length / 2;
  // (A junction too small to hold an island past its roads' curbs.)
  if (!D.hull && Math.abs(ringArea(ring)) < ISLE_RING_MIN) return;
  const vOf = new Map();
  for (let m = 0; m < ng; m++) vOf.set(g[m], m);
  // Half-edges: from, to (vertices: nodes 0..ng-1, mouths ng + arm index),
  // kind (0 inner, 1 arm out, 2 arm in, 3 chain), a line (px, pz, dx, dz)
  // or a chain of ring indices i0..i1, and the edge or arm.
  const H = [];
  const addLine = (from, to, kind, px, pz, dx, dz, ref, tx, tz) => { H.push({ from, to, kind, px, pz, dx, dz, ref, i0: -1, i1: -1, ang: Math.atan2(dz, dx), tx, tz }); };
  const seenE = new Set();
  for (let m = 0; m < ng; m++) {
    const ne = LV[g[m]];
    for (let j = 0; j < ne.length; j++) {
      const k = ne[j], e = edges[k];
      if (seenE.has(k) || !inner[k] || e.lanesF === undefined || e.causeway) continue;
      seenE.add(k);
      const va = vOf.get(e.a), vb = vOf.get(e.b);
      if (va === undefined || vb === undefined || va === vb) continue;
      const a = nodes[e.a], b = nodes[e.b], o = (e.off || 0) + (EOFF ? EOFF[k] : 0), h = e.width / 2;
      const cr = o + h + ISLE_MARGIN, cl = o - h - ISLE_MARGIN;
      addLine(va, vb, 0, a.x - e.uz * cr, a.z + e.ux * cr, e.ux, e.uz, k, b.x, b.z);
      addLine(vb, va, 0, a.x - e.uz * cl, a.z + e.ux * cl, -e.ux, -e.uz, k, a.x, a.z);
    }
  }
  // Ring index nearest to a point (within 0.3 m), else -1.
  const ringAt = (p) => {
    let best = -1, bd = 0.09;
    for (let i = 0; i < nr; i++) {
      const dx = ring[2 * i] - p[0], dz = ring[2 * i + 1] - p[1], d2 = dx * dx + dz * dz;
      if (d2 < bd) { bd = d2; best = i; }
    }
    return best;
  };
  const rIdx = new Int32Array(n), lIdx = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const A = list[i], va = vOf.get(A.node);
    if (va === undefined) return;
    const oR = mouthLat(PG, A, true), oL = mouthLat(PG, A, false);
    addLine(va, ng + i, 1, A.nx + A.rx * oR, A.nz + A.rz * oR, A.ux, A.uz, i, 0, 0);
    addLine(ng + i, va, 2, A.nx + A.rx * oL, A.nz + A.rz * oL, -A.ux, -A.uz, i, A.nx, A.nz);
    rIdx[i] = D.hull ? -1 : ringAt(mouth(PG, A, true));
    lIdx[i] = D.hull ? -1 : ringAt(mouth(PG, A, false));
  }
  // (A chain holds no other mouth: else the ring does not run round the
  // arms in their order, and the chain is none.)
  const okRing = ringArea(ring) > 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    let i0 = rIdx[i], i1 = lIdx[j];
    if (i0 >= 0 && i1 >= 0) {
      const len = (i1 - i0 + nr) % nr;
      for (let k = 0; k < n && okRing; k++) {
        for (const x of [lIdx[k], rIdx[k]]) {
          if (x < 0 || (k === i && x === i0) || (k === j && x === i1)) continue;
          const t = (x - i0 + nr) % nr;
          if (t > 0 && t < len) { i0 = i1 = -1; }
        }
      }
    }
    if (!okRing) i0 = i1 = -1;
    H.push({ from: ng + i, to: ng + j, kind: 3, i0, i1, ref: i, ang: 0 });
  }
  // Out of each vertex, and the next half-edge of a face.
  const outOf = [];
  for (let v = 0; v < ng + n; v++) outOf.push([]);
  for (let h = 0; h < H.length; h++) outOf[H[h].from].push(h);
  const next = (h) => {
    const E = H[h];
    if (E.to >= ng) {
      // At a mouth: out along the arm, on along the ring; in by the ring,
      // back down the arm.
      const L = outOf[E.to];
      for (let k = 0; k < L.length; k++) if (H[L[k]].kind === (E.kind === 1 ? 3 : 2)) return L[k];
      return -1;
    }
    // At a node: the first side clockwise from the way back.
    const back = E.kind === 2 ? Math.atan2(list[E.ref].uz, list[E.ref].ux) : E.ang + Math.PI;
    const L = outOf[E.to];
    let best = -1, br = Infinity;
    for (let k = 0; k < L.length; k++) {
      const G = H[L[k]];
      let r = (back - G.ang) % TAU;
      if (r < 0) r += TAU;
      if (r < 1e-9) r = TAU;
      if (r < br) { br = r; best = L[k]; }
    }
    return best;
  };
  const used = new Uint8Array(H.length);
  const isles = [];
  const face = [];
  for (let h0 = 0; h0 < H.length; h0++) {
    if (used[h0]) continue;
    face.length = 0;
    let h = h0, ok = true;
    while (h >= 0 && !used[h]) { used[h] = 1; face.push(h); h = next(h); if (face.length > 48) { ok = false; break; } }
    if (!ok || h !== h0 || face.length < 3) continue;
    const I = isleOf(D, face, H, list, edges, nodes, edgesNear, inner);
    if (I) isles.push(I);
  }
  if (!isles.length) return;
  // Pockets first (cut off the ring along their inner sides), then the
  // faces inside (keyholes).
  const keep = [];
  if (!D.hull) {
    const pockets = isles.filter((I) => I.i0 >= 0);
    if (pockets.length) {
      // A start index inside no pocket's chain.
      const inChain = (i) => pockets.some((I) => { const len = (I.i1 - I.i0 + nr) % nr; const t = (i - I.i0 + nr) % nr; return t > 0 && t <= len; });
      let st = -1;
      for (let i = 0; i < nr && st < 0; i++) if (!inChain(i)) st = i;
      if (st >= 0) {
        const out = [];
        for (let t = 0; t < nr;) {
          const i = (st + t) % nr;
          out.push(ring[2 * i], ring[2 * i + 1]);
          const P = pockets.find((I) => I.i0 === i);
          if (P) {
            for (let k = P.inner.length - 2; k >= 0; k -= 2) out.push(P.inner[k], P.inner[k + 1]);
            const len = (P.i1 - P.i0 + nr) % nr;
            t += len;
            if (len === 0) t++;
          } else t++;
        }
        if (isSimple(out)) { D.ring = out; for (const I of pockets) keep.push(I); }
      }
    }
    for (const I of isles) {
      if (I.i0 >= 0) continue;
      const r2 = keyhole(D.ring, I.ring, isles);
      if (r2) { D.ring = r2; keep.push(I); }
    }
  } else {
    for (const I of isles) if (I.i0 < 0) keep.push(I);
  }
  if (!keep.length) { D.ring = ring; return; }
  // (The cut ring's triangles must cover its area: else no islands.)
  if (!D.hull && keep.length) {
    const T = triangulate(D.ring);
    let ta = 0;
    for (let k = 0; k < T.length; k += 6) ta += Math.abs(ringArea(T.slice(k, k + 6)));
    const ra = Math.abs(ringArea(D.ring));
    if (Math.abs(ta - ra) > 0.005 * ra + 0.5) { D.ring = ring; return; }
    D.tris = T;
  }
  D.islands = keep.map((I) => ({ ring: f64of(I.ring), fix: I.fix, tris: f64of(triangulate(I.ring)), lawn: I.area >= ISLE_PLANT, x0: I.x0, z0: I.z0, x1: I.x1, z1: I.z1 }));
  for (const I of keep) for (const X of I.isleArms) X.isleL = true;
}
// One face as an island (or null): the shrunk polygon, its ring chain
// (i0, i1: -1 inside), the points that are not on the ring (`inner`, for
// the cut), which sides lie on the ring (`fix`: no curb drawn there).
const ISLE_PT = [];
function isleOf(D, face, H, list, edges, nodes, edgesNear, inner) {
  const ring = D.ring, nr = ring.length / 2;
  let chain = null, allHalves = true;
  const isleArms = [];
  const m = face.length;
  // The sides in order (a chain at most once); a side whose shrunk line
  // runs backward between its two neighbors (shorter than the curbs are
  // moved in) is dropped and the corners worked out again.
  const seq = [];
  for (let k = 0; k < m; k++) {
    const E = H[face[k]];
    if (E.kind === 3) {
      if (E.i0 < 0 || E.i1 < 0 || E.i0 === E.i1 || chain) return null;
      chain = E;
      const A = list[E.ref], B = list[(E.ref + 1) % list.length];
      // (Two halves of one road: an island only with a median between
      // them, as the strips have.)
      if (A.partner === B.q && !(medianBand(A.e) > 0 && medianBand(B.e) > 0 && mouthGap(A, B) >= medianFrom(A.e))) return null;
      if (A.end === 1 && medianBand(A.e) > 0) isleArms.push(A);
      if (B.end === 0 && medianBand(B.e) > 0) isleArms.push(B);
    } else if (E.kind === 0) {
      const e = edges[E.ref];
      if (!(e.pair >= 0 || e.divided || e.median > 0)) allHalves = false;
    }
    seq.push(E);
  }
  if (!chain && allHalves) return null;
  const pts = ISLE_PT, fixed = [];
  for (let round = 0; ; round++) {
    if (seq.length < (chain ? 3 : 3) || round > 12) return null;
    pts.length = 0;
    fixed.length = 0;
    const ns = seq.length;
    // Per side: its first and last point (corners with its neighbors).
    const S = new Array(ns), T = new Array(ns);
    for (let k = 0; k < ns; k++) {
      const E = seq[k], F = seq[(k + 1) % ns];
      if (E.kind === 3 || F.kind === 3) continue;
      const cr = E.dx * F.dz - E.dz * F.dx;
      // The corner where the two lines meet, when it lies near the joint's
      // node; else, straight on (a road running on through the node), the
      // node on each side's line, a short step where their curbs differ.
      if (Math.abs(cr) >= 0.02 && isect(E.px, E.pz, E.dx, E.dz, F.px, F.pz, F.dx, F.dz)) {
        const x = E.px + E.dx * ISX.s, z = E.pz + E.dz * ISX.s;
        if (Math.abs(cr) >= ISLE_STRAIGHT || Math.hypot(x - E.tx, z - E.tz) < 8) {
          T[k] = S[(k + 1) % ns] = [x, z];
          continue;
        }
      }
      if (E.dx * F.dx + E.dz * F.dz <= 0) return null;
      const t = (E.tx - E.px) * E.dx + (E.tz - E.pz) * E.dz, u = (E.tx - F.px) * F.dx + (E.tz - F.pz) * F.dz;
      T[k] = [E.px + E.dx * t, E.pz + E.dz * t];
      S[(k + 1) % ns] = [F.px + F.dx * u, F.pz + F.dz * u];
      if (Math.hypot(T[k][0] - S[(k + 1) % ns][0], T[k][1] - S[(k + 1) % ns][1]) > 4) return null;
    }
    for (let k = 0; k < ns; k++) {
      const E = seq[k];
      if (E.kind === 3) continue;
      const P = seq[(k + ns - 1) % ns], N = seq[(k + 1) % ns];
      if (P.kind === 3) S[k] = [ring[2 * P.i1], ring[2 * P.i1 + 1]];
      if (N.kind === 3) T[k] = [ring[2 * N.i0], ring[2 * N.i0 + 1]];
    }
    // The side that runs backward most.
    let worst = -1, wv = -0.05;
    for (let k = 0; k < ns; k++) {
      const E = seq[k];
      if (E.kind === 3) continue;
      const v = (T[k][0] - S[k][0]) * E.dx + (T[k][1] - S[k][1]) * E.dz;
      if (v < wv) { wv = v; worst = k; }
    }
    if (worst >= 0) {
      // (Not an arm next to the chain: the island would leave its curb.)
      seq.splice(worst, 1);
      continue;
    }
    for (let k = 0; k < ns; k++) {
      const E = seq[k];
      if (E.kind === 3) {
        const len = (E.i1 - E.i0 + nr) % nr;
        for (let t = 0; t <= len; t++) { const i = (E.i0 + t) % nr; pts.push(ring[2 * i], ring[2 * i + 1]); fixed.push(1); }
        continue;
      }
      const P = seq[(k + ns - 1) % ns];
      if (P.kind !== 3) { pts.push(S[k][0], S[k][1]); fixed.push(0); }
      const N = seq[(k + 1) % ns];
      if (N.kind !== 3 && Math.hypot(T[k][0] - S[(k + 1) % ns][0], T[k][1] - S[(k + 1) % ns][1]) > 0.05) { pts.push(T[k][0], T[k][1]); fixed.push(0); }
    }
    break;
  }
  // (Two points under 5 cm apart are one.)
  for (let k = pts.length / 2 - 1; k >= 1; k--) {
    if (Math.abs(pts[2 * k] - pts[2 * k - 2]) < 0.05 && Math.abs(pts[2 * k + 1] - pts[2 * k - 1]) < 0.05) { pts.splice(2 * k, 2); fixed[k - 1] = fixed[k - 1] || fixed[k]; fixed.splice(k, 1); }
  }
  const np = pts.length / 2;
  if (np < 3) return null;
  // Rotate so a chain starts the list.
  let a0 = 0;
  if (chain) { for (let i = 0; i < np; i++) if (fixed[i] && !fixed[(i + np - 1) % np]) { a0 = i; break; } }
  let P = [], fx = [];
  for (let t = 0; t < np; t++) { const i = (a0 + t) % np; P.push(pts[2 * i], pts[2 * i + 1]); fx.push(fixed[i]); }
  if (!isSimple(P)) return null;
  const area0 = ringArea(P);
  if (!(area0 >= ISLE_MIN)) return null;
  // Every point within reach of the junction's nodes (a far intersection
  // of two nearly parallel sides is no island).
  let cx = 0, cz = 0;
  for (let i = 0; i < np; i++) { cx += P[2 * i]; cz += P[2 * i + 1]; }
  cx /= np; cz /= np;
  let rad = 0;
  for (const A of list) rad = Math.max(rad, Math.hypot(A.nx - D.x, A.nz - D.z) + A.trim + 10);
  for (let i = 0; i < np; i++) if (Math.hypot(P[2 * i] - D.x, P[2 * i + 1] - D.z) > rad) return null;
  // Round the convex corners that are not on the ring.
  const R = [], RF = [];
  for (let i = 0; i < np; i++) {
    const px = P[2 * i], pz = P[2 * i + 1];
    if (fx[i]) { R.push(px, pz); RF.push(1); continue; }
    const j = (i + np - 1) % np, k = (i + 1) % np;
    const ax = P[2 * j] - px, az = P[2 * j + 1] - pz, bx = P[2 * k] - px, bz = P[2 * k + 1] - pz;
    const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
    const turn = ax * bz - az * bx; // < 0: convex in a ring with positive area
    if (la < 0.2 || lb < 0.2 || !(turn < 0)) { R.push(px, pz); RF.push(0); continue; }
    const th = Math.acos(Math.max(-1, Math.min(1, (ax * bx + az * bz) / (la * lb))));
    const tn = Math.tan(th / 2);
    let T = Math.min(0.45 * la, 0.45 * lb, ISLE_ROUND / tn);
    const r = T * tn;
    if (!(r > 0.1)) { R.push(px, pz); RF.push(0); continue; }
    const tax = px + (ax / la) * T, taz = pz + (az / la) * T, tbx = px + (bx / lb) * T, tbz = pz + (bz / lb) * T;
    let bxx = ax / la + bx / lb, bzz = az / la + bz / lb;
    const bl = Math.hypot(bxx, bzz) || 1;
    bxx /= bl; bzz /= bl;
    const d = r / Math.sin(th / 2), ox = px + bxx * d, oz = pz + bzz * d;
    const a0r = Math.atan2(taz - oz, tax - ox);
    let sw = Math.atan2(tbz - oz, tbx - ox) - a0r;
    while (sw > Math.PI) sw -= TAU;
    while (sw < -Math.PI) sw += TAU;
    const segs = th < Math.PI / 2 ? 4 : 3;
    for (let s = 0; s <= segs; s++) { const an = a0r + (sw * s) / segs; R.push(ox + Math.cos(an) * r, oz + Math.sin(an) * r); RF.push(0); }
  }
  if (!isSimple(R)) return null;
  const area = ringArea(R);
  let per = 0;
  const nR = R.length / 2;
  for (let i = 0; i < nR; i++) { const j = (i + 1) % nR; per += Math.hypot(R[2 * j] - R[2 * i], R[2 * j + 1] - R[2 * i + 1]); }
  if (!(area >= ISLE_MIN) || 2 * area / per < ISLE_W) return null;
  // Inside the junction's asphalt: every point (the ring's own points
  // excepted) and no side across the ring.
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < nR; i++) {
    const x = R[2 * i], z = R[2 * i + 1];
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    if (RF[i]) continue;
    if (D.hull) { if (!inDraftArea(D, x, z)) return null; } else if (!pointInRing(ring, x, z)) return null;
  }
  if (!D.hull) {
    for (let i = 0; i < nR; i++) {
      const j = (i + 1) % nR;
      if (RF[i] && RF[j]) continue;
      for (let a = 0; a < nr; a++) {
        const b = (a + 1) % nr;
        if (segCross(R[2 * i], R[2 * i + 1], R[2 * j], R[2 * j + 1], ring[2 * a], ring[2 * a + 1], ring[2 * b], ring[2 * b + 1])) return null;
      }
    }
  }
  // Off every road that is not this junction's: no point inside another
  // strip.
  const near = ISLE_NEAR;
  edgesNear((x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2 + 2, near);
  for (let q = 0; q < near.length; q++) {
    const e = edges[near[q]];
    if (inner[e.id] || RIDE[e.id] || e.lanesF === undefined || e.bridge || e.causeway) continue;
    let arm = false;
    for (const A of list) if (A.e === e) { arm = true; break; }
    if (arm) continue;
    const a = nodes[e.a], o = (e.off || 0) + (EOFF ? EOFF[e.id] : 0), h = e.width / 2 - 0.2;
    for (let i = 0; i <= nR; i++) {
      const x = i < nR ? R[2 * i] : cx, z = i < nR ? R[2 * i + 1] : cz;
      const t = (x - a.x) * e.ux + (z - a.z) * e.uz;
      if (t < 0 || t > e.length) continue;
      const s = -(x - a.x) * e.uz + (z - a.z) * e.ux - o;
      if (Math.abs(s) < h) return null;
    }
  }
  // The points off the ring, in order after the chain (for the cut).
  const innerPts = [];
  if (chain) for (let i = 0; i < nR; i++) if (!RF[i]) innerPts.push(R[2 * i], R[2 * i + 1]);
  const fix = new Uint8Array(nR);
  for (let i = 0; i < nR; i++) fix[i] = RF[i] && RF[(i + 1) % nR] ? 1 : 0;
  return { ring: R, fix, area, i0: chain ? chain.i0 : -1, i1: chain ? chain.i1 : -1, inner: innerPts, isleArms, x0, z0, x1, z1 };
}
const ISLE_NEAR = [];
// Is (x, z) on a draft fan junction's asphalt (its triangles)?
function inDraftArea(D, x, z) {
  const t = D.tris;
  if (!t) return pointInRing(D.ring, x, z);
  for (let k = 0; k + 5 < t.length; k += 6) if (inTri(t, k, x, z)) return true;
  return false;
}
// The ring with island I cut out through a two-way bridge from its
// nearest ring point that sees it (no side of the ring or of any island
// crossed); null when none does.
const KEY_C = [];
function keyhole(ring, isle, all) {
  const nr = ring.length / 2, ni = isle.length / 2;
  // (The pairs nearest first; the first that sees is the bridge.)
  const C = KEY_C;
  C.length = 0;
  for (let v = 0; v < ni; v++) for (let w = 0; w < nr; w++) C.push(Math.floor(Math.hypot(ring[2 * w] - isle[2 * v], ring[2 * w + 1] - isle[2 * v + 1]) * 100) * 1048576 + v * 1024 + w);
  if (ni >= 1024 || nr >= 1024) return null;
  C.sort((a, b) => a - b);
  let bw = -1, bv = -1;
  for (let c = 0; c < C.length && c < 64 && bw < 0; c++) {
    const k = C[c] % 1048576, v = k >> 10, w = k & 1023;
    const vx = isle[2 * v], vz = isle[2 * v + 1], wx = ring[2 * w], wz = ring[2 * w + 1];
    let blocked = false;
    for (let a = 0; a < nr && !blocked; a++) {
      const b = (a + 1) % nr;
      if (segCross(vx, vz, wx, wz, ring[2 * a], ring[2 * a + 1], ring[2 * b], ring[2 * b + 1])) blocked = true;
    }
    for (let q = 0; q < all.length && !blocked; q++) {
      const P = all[q].ring, np = P.length / 2;
      for (let a = 0; a < np && !blocked; a++) {
        const b = (a + 1) % np;
        if (segCross(vx, vz, wx, wz, P[2 * a], P[2 * a + 1], P[2 * b], P[2 * b + 1])) blocked = true;
      }
    }
    // (Not through the island itself: the bridge leaves it outward.)
    if (!blocked && pointInRing(isle, (vx * 0.98 + wx * 0.02), (vz * 0.98 + wz * 0.02))) blocked = true;
    if (!blocked) { bw = w; bv = v; }
  }
  if (bw < 0) return null;
  const out = [];
  for (let i = 0; i <= bw; i++) out.push(ring[2 * i], ring[2 * i + 1]);
  // The island against the ring's turn (a hole), from bv round to bv.
  for (let t = 0; t <= ni; t++) { const i = (bv - t + ni) % ni; out.push(isle[2 * i], isle[2 * i + 1]); }
  for (let i = bw; i < nr; i++) out.push(ring[2 * i], ring[2 * i + 1]);
  return out;
}
// Is (x, z) on one of junction J's islands?
export function inIsland(J, x, z) {
  const L = J.islands;
  for (let k = 0; k < L.length; k++) {
    const I = L[k];
    if (x < I.x0 || x > I.x1 || z < I.z0 || z > I.z1) continue;
    if (pointInRing(I.ring, x, z)) return true;
  }
  return false;
}

const JCELL = 32;
const NONE = [];
// The junctions whose box may hold (x, z) (a list owned by the grid).
export function junctionsAt(geo, x, z) {
  return geo.jGrid.get(Math.floor(x / JCELL) * 100003 + Math.floor(z / JCELL)) || NONE;
}
// Does any junction's grid cell list meet the box x0..x1, z0..z1? (When
// none does, onJunction is false at every point of the box.)
export function junctionsInBox(geo, x0, z0, x1, z1) {
  const i0 = Math.floor(x0 / JCELL), i1 = Math.floor(x1 / JCELL), j0 = Math.floor(z0 / JCELL), j1 = Math.floor(z1 / JCELL);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      const l = geo.jGrid.get(i * 100003 + j);
      if (l && l.length) return true;
    }
  }
  return false;
}
// Is (x, z) on some junction's asphalt?
export function onJunction(geo, x, z) {
  const l = junctionsAt(geo, x, z);
  for (let k = 0; k < l.length; k++) if (inJunctionArea(l[k], x, z)) return true;
  return false;
}

// ---- Per edge: strip outline, curbs and paint. ----

const smooth = (t) => t * t * (3 - 2 * t);
// Left and right curb offsets of edge k at d m from node a: CURBS.l, .r.
export const CURBS = { l: 0, r: 0 };
export function curbsAt(geo, e, d) {
  const off = (e.off || 0) + (geo.eoff ? geo.eoff[e.id] : 0), h = e.width / 2;
  let l = off - h, r = off + h;
  const qa = 2 * e.id, qb = qa + 1;
  const ta = geo.taper[qa], tb = geo.taper[qb];
  if (ta > 0 && d < ta) {
    const f = geo.tlin[qa] ? Math.max(0, d) / ta : smooth(Math.max(0, d) / ta);
    l = geo.tcl[qa] + (l - geo.tcl[qa]) * f;
    r = geo.tcr[qa] + (r - geo.tcr[qa]) * f;
  }
  if (tb > 0 && d > e.length - tb) {
    const f = geo.tlin[qb] ? Math.max(0, e.length - d) / tb : smooth(Math.max(0, e.length - d) / tb);
    l = geo.tcl[qb] + (l - geo.tcl[qb]) * f;
    r = geo.tcr[qb] + (r - geo.tcr[qb]) * f;
  }
  CURBS.l = l;
  CURBS.r = r;
  return CURBS;
}
// Is side (0 right, 1 left, edge frame) of edge e bare at d (a gore, a
// median nose)?
export function supAt(geo, e, side, d) {
  const q = 4 * e.id + side;
  return d < geo.sup[q] || d > e.length - geo.sup[q + 2];
}
// Along distance of the strip start and end at lateral o.
export const startAt = (geo, e, o) => geo.trim[2 * e.id] + geo.miter[2 * e.id] * o;
export const endAt = (geo, e, o) => e.length - geo.trim[2 * e.id + 1] + geo.miter[2 * e.id + 1] * o;

// Stations of an edge's strip into out (cleared): [d, k, l, r, ...]: at
// lateral o the station lies at d + k * o; l, r the curbs there. Pieces are
// at most `piece` m; tapers get 3 steps. Empty for an inner edge or one
// with no room left.
export function edgeStations(geo, e, piece, out) {
  out.length = 0;
  if (geo.inner[e.id]) return out;
  const qa = 2 * e.id, qb = qa + 1;
  const d0 = geo.trim[qa], d1 = e.length - geo.trim[qb];
  if (d1 - d0 < 0.05) return out;
  const push = (d, k) => {
    curbsAt(geo, e, d);
    out.push(d, k, CURBS.l, CURBS.r);
  };
  push(d0, geo.miter[qa]);
  const ta = Math.min(geo.taper[qa], d1), tb = Math.max(d0, e.length - geo.taper[qb]);
  const cuts = [];
  if (geo.taper[qa] > 0) for (let m = 1; m <= 2; m++) cuts.push(d0 + ((ta - d0) * m) / 2);
  if (geo.taper[qb] > 0) for (let m = 0; m < 2; m++) cuts.push(tb + ((d1 - tb) * m) / 2);
  for (let side = 0; side < 2; side++) {
    const sa = geo.sup[4 * e.id + side], sb = geo.sup[4 * e.id + 2 + side];
    if (sa > d0 && sa < d1) cuts.push(sa);
    if (sb > 0 && e.length - sb > d0 && e.length - sb < d1) cuts.push(e.length - sb);
  }
  cuts.push(d1);
  cuts.sort((a, b) => a - b);
  let last = d0;
  for (const c of cuts) {
    if (c <= last + 0.05) continue;
    const n = Math.max(1, Math.ceil((c - last) / piece - 1e-9));
    for (let m = 1; m <= n; m++) {
      const d = last + ((c - last) * m) / n;
      if (d >= d1 - 0.05) break;
      push(d, 0);
    }
    last = c;
  }
  push(d1, geo.miter[qb]);
  return out;
}

const PL = [], PN = [];
const familyOf = (kind) => (kind === 'yellow2' || kind === 'yellow' || kind === 'turn' ? 1 : 0);
const DS = [];
// Where a paint line at lateral o (the untapered strip) lies at d. (Q2)
// A line on the lanes stays where traffic drives them (roadprofile.js
// lanes, moved by `eoff` alone: the tapers do not move them); a line
// beside them (an edge line, a parking line) moves with its curb, never
// onto the lanes. (It was the same fraction of the way across the tapered
// strip: lane lines 1 to 2 m off the lanes cars drive where a strip
// tapered.)
function mapAt(geo, e, d, o) {
  const sh = geo.eoff[e.id];
  const ol = (e.off || 0) + sh - e.width / 2, or = ol + e.width;
  const C = curbsAt(geo, e, d), dl = C.l - ol, dr = C.r - or;
  const s = dl > 0 && dr > 0 ? Math.min(dl, dr) : dl < 0 && dr < 0 ? Math.max(dl, dr) : 0;
  const B = laneBand(e, sh), lo = B.l + s, hi = B.r + s;
  if (o + s < lo - 0.01) return Math.min(o + dl, Math.max(o + s, lo - 0.1));
  if (o + s > hi + 0.01) return Math.max(o + dr, Math.min(o + s, hi + 0.1));
  return o + s;
}
// (Q2) How far the lanes of edge e move at d m from node a (m right of a
// -> b): the part of its curbs' taper both curbs share (a pair half drawn
// toward the middle line at its node, two halves moved side by side at a
// mouth), 0 where only one curb moves (a widening). Lane paint sits there
// (mapAt); traffic's lanes should too (systems/traffic.js lanePoint adds
// `eoff` only, docs/STATUS.md Q2).
export function stripShift(geo, e, d) {
  const ol = (e.off || 0) + geo.eoff[e.id] - e.width / 2;
  const C = curbsAt(geo, e, d), dl = C.l - ol, dr = C.r - ol - e.width;
  return dl > 0 && dr > 0 ? Math.min(dl, dr) : dl < 0 && dr < 0 ? Math.max(dl, dr) : 0;
}
// A lane point on the drawn lane (citygen lanePoint, into out): on a real
// map moved with its edge's drawn strip (a one-way drawn over another is
// drawn aside, `eoff`, and a pair half's tapered end, `stripShift`), so
// the lanes sit where the paint does. Traffic drives these; the police and
// crew spawns and the GPS line take them too (0.15 integration 2: they
// took the plain cross section, up to 2.5 m off the drawn lane at shifted
// pair ends). Without roadGeo (generated maps), the plain lane point.
export function drawnLanePoint(city, e, from, d, lane, out) {
  lanePoint(city, e, from, d, lane, out);
  const geo = city.roadGeo;
  const sh = geo ? geo.eoff[e.id] + stripShift(geo, e, from === e.a ? d : e.length - d) : 0;
  if (sh) { out.x -= e.uz * sh; out.z += e.ux * sh; }
  return out;
}
// Does the next edge at the bend of end q have a line of this family at
// the node within 0.3 m of p (this edge's frame)?
function continues(city, geo, q, p, fam) {
  const k = geo.nbr[q];
  if (k < 0) return false;
  const e = city.edges[q >> 1], nb = city.edges[k], node = q & 1 ? e.b : e.a;
  const dn = nb.b === node ? nb.length : 0, f = geo.flip[q] ? -1 : 1;
  paintLines(nb, PN);
  for (let i = 0; i < PN.length; i += 2) {
    if (familyOf(PN[i + 1]) !== fam) continue;
    if (Math.abs(mapAt(geo, nb, dn, PN[i] + geo.eoff[k]) * f - p) < 0.3) return true;
  }
  return false;
}

// Paint of edge e into out (cleared): [d0, o0, d1, o1, hw, color, ...]: a
// line from (d0, o0) to (d1, o1) (along, lateral), hw m either side of
// it; color 0 white, 1 yellow. Lines stop at the strip ends (junction
// boundary, before a taper where they do not continue); crosswalk and
// stop bar on controlled approaches only.
export function edgePaint(city, e, out) {
  out.length = 0;
  const geo = city.roadGeo;
  if (!geo || e.ped || geo.inner[e.id] || e.lanesF === undefined) return out;
  const qa = 2 * e.id, qb = qa + 1;
  const sA = geo.trim[qa], sB = e.length - geo.trim[qb];
  if (sB - sA < 1) return out;
  const sh = geo.eoff[e.id];
  const div = divideOf(e) + sh;
  paintLines(e, PL);
  if (sh) for (let i = 0; i < PL.length; i += 2) PL[i] += sh;
  const span = sB - sA;
  const room = span >= 12;
  for (let i = 0; i < PL.length; i += 2) {
    const o = PL[i], kind = PL[i + 1], fam = familyOf(kind);
    // A line keeps its place across the road while the curbs taper (it
    // moves with them, never across a lane). Start and end: the junction
    // boundary (stop bar, crosswalk); at a bend the node when the next
    // edge has the same line there, else before the taper; a dead end.
    let dA, dB;
    if (geo.jEnd[qa] >= 0) {
      const inc = e.oneway ? false : o <= div + 0.01;
      dA = sA + (geo.ctrl[qa] && room ? (inc ? STOP_BAR + STOP_HW : CW_FAR + CW_HW + 0.25) : geo.cw && geo.cw[qa] && room ? CW_FAR + CW_HW + 0.25 : LINE_GAP);
    } else if (geo.nbr[qa] >= 0) {
      const p = mapAt(geo, e, 0, o);
      dA = continues(city, geo, qa, p, fam) ? geo.miter[qa] * p : Math.max(geo.taper[qa], 2);
    } else dA = 0.5;
    if (geo.jEnd[qb] >= 0) {
      const inc = e.oneway ? true : o >= div - 0.01;
      dB = sB - (geo.ctrl[qb] && room ? (inc ? STOP_BAR + STOP_HW : CW_FAR + CW_HW + 0.25) : geo.cw && geo.cw[qb] && room ? CW_FAR + CW_HW + 0.25 : LINE_GAP);
    } else if (geo.nbr[qb] >= 0) {
      const p = mapAt(geo, e, e.length, o);
      dB = continues(city, geo, qb, p, fam) ? e.length + geo.miter[qb] * p : e.length - Math.max(geo.taper[qb], 2);
    } else dB = e.length - 0.5;
    if (dB <= dA + 0.3) continue;
    // Samples: the ends and the taper steps between them.
    DS.length = 0;
    DS.push(dA);
    const ta = geo.taper[qa], tb = geo.taper[qb];
    if (ta > 0) for (const d of [ta / 3, (2 * ta) / 3, ta]) if (d > dA + 0.2 && d < dB - 0.2) DS.push(d);
    if (tb > 0) for (const d of [e.length - tb, e.length - (2 * tb) / 3, e.length - tb / 3]) if (d > DS[DS.length - 1] + 0.2 && d < dB - 0.2) DS.push(d);
    DS.push(dB);
    if (kind === 'yellow' && e.pair >= 0 && !(e.median > 0)) {
      // (0.13.8) The halves of a pair drawn as one road: each half's
      // yellow edge line on the middle between the two left curbs
      // (midYellow), 0.12 m on its own side, every 4 m: the two lines
      // read as one double yellow where the data's halves do not run
      // exactly side by side (they parted and crossed: Water Avenue).
      for (let k = 0; k + 1 < DS.length; k++) {
        const n = Math.max(1, Math.ceil((DS[k + 1] - DS[k]) / 4));
        for (let m = 0; m < n; m++) {
          const d0 = DS[k] + ((DS[k + 1] - DS[k]) * m) / n, d1 = DS[k] + ((DS[k + 1] - DS[k]) * (m + 1)) / n;
          emitLine(out, kind, o, d0, midYellow(city, e, d0, o), d1, midYellow(city, e, d1, o), div);
        }
      }
      continue;
    }
    for (let k = 0; k + 1 < DS.length; k++) {
      const d0 = DS[k], d1 = DS[k + 1];
      emitLine(out, kind, o, d0, mapAt(geo, e, Math.max(0, Math.min(e.length, d0)), o), d1, mapAt(geo, e, Math.max(0, Math.min(e.length, d1)), o), div);
    }
  }
  // Crosswalks and stop bars.
  for (let end = 0; end < 2; end++) {
    const q = qa + end;
    const cwOnly = !geo.ctrl[q] && geo.cw && geo.cw[q];
    if ((!geo.ctrl[q] && !cwOnly) || !room) continue;
    const dir = end ? -1 : 1, d = end ? sB : sA;
    // Continental (ladder) crosswalk, one strip along the travel
    // direction between the old two-line positions: kind 2, the paint
    // shader cuts it into CW_BAR bars every CW_PITCH across the road
    // (citymesh.js puts the across distance in its uv). One quad where
    // the two lines were two (2026-12-20, D's reference videos: bold
    // crossings that read from the driver's seat).
    const d0 = d + dir * CW_NEAR, d1 = d + dir * CW_FAR;
    curbsAt(geo, e, (d0 + d1) / 2);
    const l = CURBS.l + GUTTER, r = CURBS.r - GUTTER;
    const nb = Math.max(1, Math.floor((r - l + CW_PITCH - CW_BAR) / CW_PITCH));
    const span = nb * CW_PITCH - (CW_PITCH - CW_BAR), oc = (l + r) / 2;
    out.push(d0, oc, d1, oc, span / 2, 2);
    // (0.15 R1: a crosswalk alone where a street crosses a divided road
    // with no signal or stop sign: no stop bar.)
    if (cwOnly) continue;
    const dd = d + dir * STOP_BAR;
    curbsAt(geo, e, dd);
    let lo, hi;
    if (end) { lo = e.oneway ? CURBS.l + GUTTER + e.parkL : div + 0.3; hi = CURBS.r - GUTTER - e.parkR; } else {
      if (e.oneway) continue;
      lo = CURBS.l + GUTTER + e.parkL; hi = div - 0.3;
    }
    if (hi - lo > 1) out.push(dd, lo, dd, hi, STOP_HW, 0);
  }
  return clipPaint(city, e, out);
}

// The yellow edge line of a half of a pair drawn as one road, at d
// (lateral, e's frame): halfway between its left curb and its partner's
// left curb there, 0.12 m toward its own lanes; where the partner does
// not reach, or lies over 6 m off, the line's own place (mapAt).
function midYellow(city, e, d, o) {
  const geo = city.roadGeo, dd = Math.max(0, Math.min(e.length, d));
  const own = mapAt(geo, e, dd, o);
  const p = city.edges[e.pair], a = city.nodes[e.a], pa = city.nodes[p.a];
  const lc = curbsAt(geo, e, dd).l;
  const x = a.x + e.ux * dd - e.uz * lc, z = a.z + e.uz * dd + e.ux * lc;
  const t = (x - pa.x) * p.ux + (z - pa.z) * p.uz;
  if (t < 0 || t > p.length) return own;
  const lat = -(x - pa.x) * p.uz + (z - pa.z) * p.ux;
  const g = lat - curbsAt(geo, p, t).l;
  if (Math.abs(g) > 6) return own;
  return lc + g / 2 + 0.12;
}
// Is (x, z) on edge f's strip (its asphalt between its ends), at least
// `m` m in from both curbs?
function onStrip(city, f, x, z, m) {
  const geo = city.roadGeo, a = city.nodes[f.a];
  const d = (x - a.x) * f.ux + (z - a.z) * f.uz;
  if (d < geo.trim[2 * f.id] || d > f.length - geo.trim[2 * f.id + 1]) return false;
  const s = -(x - a.x) * f.uz + (z - a.z) * f.ux;
  curbsAt(geo, f, d);
  return s > CURBS.l + m && s < CURBS.r - m;
}
// The strips whose asphalt overlaps edge e's away from any junction (two
// carriageways of the data drawn over each other: S Miami Ave at SW 6th
// St) and that keep their paint there: the wider, or of two as wide the
// lower id. Not e's divided partner, nor an edge sharing a node with it.
// Made once per edge (city build time), kept per road geometry.
const NEAR = [], RIVALS = new WeakMap();
function paintRivals(city, e) {
  const geo = city.roadGeo;
  let M = RIVALS.get(geo);
  if (!M) { M = new Map(); RIVALS.set(geo, M); }
  let R = M.get(e.id);
  if (R) return R;
  R = [];
  const a = city.nodes[e.a], sA = geo.trim[2 * e.id], sB = e.length - geo.trim[2 * e.id + 1];
  NEAR.length = 0;
  if (city.edgesNear && sB - sA > 1) city.edgesNear(a.x + e.ux * e.length / 2, a.z + e.uz * e.length / 2, e.length / 2 + e.width + 30, NEAR);
  for (let q = 0; q < NEAR.length; q++) {
    const f = city.edges[NEAR[q]];
    if (!f || f === e || f.id === e.pair || f.ped || geo.inner[f.id] || f.lanesF === undefined) continue;
    if (f.a === e.a || f.a === e.b || f.b === e.a || f.b === e.b) continue;
    if (!(f.width > e.width || (f.width === e.width && f.id < e.id))) continue;
    let hit = false;
    for (let d = Math.min(sA, 0) - 2.75; d < Math.max(sB, e.length + 3) && !hit; d += 1) {
      curbsAt(geo, e, d);
      const l = CURBS.l, r = CURBS.r;
      for (let t = 0; t <= 6 && !hit; t++) {
        const o = l + ((r - l) * t) / 6;
        if (onStrip(city, f, a.x + e.ux * d - e.uz * o, a.z + e.uz * d + e.ux * o, 0.3)) hit = true;
      }
    }
    if (hit) R.push(f);
  }
  M.set(e.id, R);
  return R;
}

// Paint never lies on a junction's asphalt, nor on the asphalt of a strip
// that overlaps this one and keeps its own paint there (paintRivals: two
// sets of lane lines crossed): a line with a point on one keeps only its
// pieces off them, found in 0.5 m steps.
const CLIP = [];
const PAINT_CRUMB = 1;
function clipPaint(city, e, out) {
  const geo = city.roadGeo, a = city.nodes[e.a];
  const R = paintRivals(city, e);
  const on = (d, o) => {
    const x = a.x + e.ux * d - e.uz * o, z = a.z + e.uz * d + e.ux * o;
    if (onJunction(geo, x, z)) return true;
    for (let r = 0; r < R.length; r++) if (onStrip(city, R[r], x, z, 0)) return true;
    return false;
  };
  let dirty = R.length > 0;
  for (let k = 0; k < out.length && !dirty; k += 6) {
    if (on(out[k], out[k + 1]) || on(out[k + 2], out[k + 3]) || on((out[k] + out[k + 2]) / 2, (out[k + 1] + out[k + 3]) / 2)) dirty = true;
  }
  if (!dirty) return out;
  CLIP.length = 0;
  for (let k = 0; k < out.length; k += 6) {
    const d0 = out[k], o0 = out[k + 1], d1 = out[k + 2], o1 = out[k + 3];
    const L = Math.hypot(d1 - d0, o1 - o0), n = Math.max(1, Math.ceil(L / 0.5));
    let run = -1;
    for (let m = 0; m <= n; m++) {
      const f = m / n, free = !on(d0 + (d1 - d0) * f, o0 + (o1 - o0) * f);
      if (free && run < 0) run = m;
      if ((!free || m === n) && run >= 0) {
        const end = free ? m : m - 1;
        // (R5) A crumb the clip leaves (under PAINT_CRUMB m of a line it
        // cut) is not drawn: a tick of paint alone in a crossing.
        if (end > run && !((run > 0 || end < n) && ((end - run) / n) * L < PAINT_CRUMB)) {
          const f0 = run / n, f1 = end / n;
          CLIP.push(d0 + (d1 - d0) * f0, o0 + (o1 - o0) * f0, d0 + (d1 - d0) * f1, o0 + (o1 - o0) * f1, out[k + 4], out[k + 5]);
        }
        run = -1;
      }
    }
  }
  out.length = 0;
  for (let k = 0; k < CLIP.length; k++) out.push(CLIP[k]);
  return out;
}

// One painted line of a kind from (d0, o0) to (d1, o1) (o: the line's own
// offset on the strip, for the turn lane's inner side).
function emitLine(out, kind, o, d0, o0, d1, o1, div) {
  if (kind === 'yellow2') {
    out.push(d0, o0 - 0.195, d1, o1 - 0.195, 0.075, 1, d0, o0 + 0.195, d1, o1 + 0.195, 0.075, 1);
  } else if (kind === 'yellow') {
    out.push(d0, o0, d1, o1, 0.07, 1);
  } else if (kind === 'turn') {
    out.push(d0, o0, d1, o1, 0.07, 1);
    const s = o < div ? 0.3 : -0.3;
    dashes(out, d0, o0 + s, d1, o1 + s, 1);
  } else if (kind === 'white') {
    out.push(d0, o0, d1, o1, 0.07, 0);
  } else if (kind === 'park') {
    out.push(d0, o0, d1, o1, 0.05, 0);
  } else dashes(out, d0, o0, d1, o1, 0);
}
// 3 m dashes every 12 m (10 ft dash, 30 ft gap), phase from node a.
function dashes(out, d0, o0, d1, o1, col) {
  const L = d1 - d0;
  if (L <= 0) return;
  for (let s = Math.ceil((d0 - 7) / 12) * 12 + 4; s < d1; s += 12) {
    const a = Math.max(d0, s), b = Math.min(d1, s + 3);
    if (b - a < 0.5) continue;
    out.push(a, o0 + ((o1 - o0) * (a - d0)) / L, b, o0 + ((o1 - o0) * (b - d0)) / L, 0.07, col);
  }
}

// Distance from the node of end q (2 * edge + end) back to the far side of
// its stop bar, or -1 when the approach has none.
export function stopDistance(city, edgeId, nodeId) {
  const geo = city.roadGeo;
  if (!geo) return -1;
  const e = city.edges[edgeId];
  const q = 2 * edgeId + (e.b === nodeId ? 1 : 0);
  if (!geo.ctrl[q]) return -1;
  const span = e.length - geo.trim[2 * edgeId] - geo.trim[2 * edgeId + 1];
  if (span < 12) return -1;
  return geo.trim[q] + STOP_BAR + STOP_HW;
}

// World point of (d, o) on edge e into P ({ x, z }).
export function edgePoint(city, e, d, o, P) {
  const a = city.nodes[e.a];
  P.x = a.x + e.ux * d - e.uz * o;
  P.z = a.z + e.uz * d + e.ux * o;
  return P;
}
