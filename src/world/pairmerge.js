// One street, one cross section (0.15 roads, docs/ROADS.md WP1 item 1).
// OpenStreetMap splits a street into two one-way ways for a refuge
// island, a turn bay or a narrow median, often for 25 to 80 m; drawn as
// it is, each split is two one-way roads with chevrons, stop bars and
// crosswalks mid-street. collapsePairs turns such a pair back into one
// two-way street before anything else reads the graph (harmonizeStreets,
// signals, pairDivided, the junctions):
// - a run of two halves (same name, opposite ways, the other on the left
//   within PAIR_MAX m, as pairDivided pairs them) with its split legs,
//   whose curb gap is under COLLAPSE_GAP m along COLLAPSE_SHARE of it
//   and nowhere MEDIAN_KEEP m or more, or a bubble (both ends on the
//   two-way street of its name) under BUBBLE_LEN m with no stretch of
//   median BUBBLE_GAP m or wider;
// - a leg pair: a two-way street that ends in two short one-way legs of
//   its name round a triangle island at a cross street.
// A true divided road (a wider median over most of a longer run) is kept,
// and so is a run whose collapse would leave a dead end (a street that
// ends in a one-way loop round an island: no U-turn at a dead end) or that
// the graph does not let cut cleanly. Pure logic: runs in node tests.
import { roadProfile, PAIR_MAX } from './roadprofile.js';

// A run whose curb gap is under COLLAPSE_GAP m along COLLAPSE_SHARE of its
// length is one street (today's `off` pairs and sliver medians).
export const COLLAPSE_GAP = 4;
export const COLLAPSE_SHARE = 0.4;
// A run whose curb gap is under COLLAPSE_GAP m along this share of it is
// one road even where its collapse leaves the street a dead end.
export const ONE_ROAD_SHARE = 0.85;
// A run under COLLAPSE_GAP along SPOT_NEAR of it whose curb gap reaches
// MEDIAN_KEEP m (but not SPOT_GAP) along at most SPOT_SHARE of it.
const SPOT_NEAR = 0.6, SPOT_SHARE = 0.08, SPOT_GAP = 20;
// A bubble (both ends meet the two-way street of its name) shorter than
// BUBBLE_LEN m is one street while its curb gap stays under BUBBLE_GAP m;
// a run of tight halves while its gap stays under MEDIAN_KEEP m (a real
// median, a block-sized island, an interchange).
export const BUBBLE_LEN = 120;
export const BUBBLE_GAP = 8;
export const MEDIAN_KEEP = 11;
// Split legs: unpaired one-way pieces of the same name between a paired
// run and the two-way street (or the other half's leg), this long at most.
export const LEG_MAX = 40;
// Nodes of the two halves this close along the street become one node
// (the two ends of a cross street crossing the median).
export const STATION_TOL = 4;
const PAIR_DOT = -0.85;
const RUN_DOT = Math.cos((50 * Math.PI) / 180);
const LEG_DOT = Math.cos((65 * Math.PI) / 180);
// An outside node this close to the street's new node joins it (up to
// three a run; else the run is kept).
const MIN_EXT = 3;
// A cross street linking two nodes of a run further apart than this along
// it is not a median crossing: the run is kept.
// (An unnamed road or a link across the median, a turn-around, goes with
// the median instead.)
const LINK_SPAN = 15;
const LINKCLS = /_link$/;
const GRID_M = 64;
// A dead end shorter than this left where two one-ways became one road.
const STUB_MAX = 20;
// A bend of a half joins a node this close along the street.
const SHAPE_TOL = 10;
// The far ends of a leg pair at most this far apart.
export const LEG_SPREAD = 25;

const RANK = ['service', 'road', 'living_street', 'unclassified', 'residential', 'tertiary_link', 'tertiary', 'secondary_link', 'secondary', 'primary_link', 'primary', 'trunk_link', 'trunk', 'motorway_link', 'motorway'];
const rankOf = (c) => RANK.indexOf(c);
const isAvenue = (p) => (p.oneway ? p.lanesF >= 3 : Math.min(p.lanesF, p.lanesB) >= 2);
const cand = (e) => !!(e.oneway && e.name && !e.causeway && !e.ped && e.lanesF !== undefined);

// Foot of (x, z) on the polyline of node ids H (cumulative arc S): the
// station, the distance, the foot point and the segment, into FOOT.
const FOOT = { s: 0, d: 0, x: 0, z: 0, k: 0 };
// (collapseRun's neighbor list: partner, next, prev, leg mate, each with its half.)
const NB = new Int32Array(8);
function footOn(nodes, H, S, x, z) {
  let bd = Infinity;
  for (let k = 0; k + 1 < H.length; k++) {
    const a = nodes[H[k]], b = nodes[H[k + 1]];
    const dx = b.x - a.x, dz = b.z - a.z, L = S[k + 1] - S[k];
    let t = L > 0 ? ((x - a.x) * dx + (z - a.z) * dz) / (L * L) : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const fx = a.x + dx * t, fz = a.z + dz * t, d = Math.hypot(x - fx, z - fz);
    if (d < bd) { bd = d; FOOT.s = S[k] + t * L; FOOT.d = d; FOOT.x = fx; FOOT.z = fz; FOOT.k = k; }
  }
  return FOOT;
}

// The first NE edges by GRID_M m cell of their node boxes (box: i0, j0,
// i1, j1 per edge), and as CSR arrays over the cells their boxes cover,
// cell c listing items[start[c]] to items[start[c + 1] - 1] in edge order:
// { box, i0, j0, w, h, start, items }. (0.15 build time: GRID_M m cells; the
// 0.15 integration 2 grid had 4 times larger ones, read with a box test,
// so a query read hundreds of edges. The same edges answer.)
function edgeCells(nodes, edges, NE) {
  const box = new Int32Array(4 * NE);
  // (Each node's cell once: the floor of the lower of two coordinates is
  // the lower of their floors.)
  const NN = nodes.length, ci = new Int32Array(NN), cj = new Int32Array(NN);
  for (let k = 0; k < NN; k++) { const n = nodes[k]; ci[k] = Math.floor(n.x / GRID_M); cj[k] = Math.floor(n.z / GRID_M); }
  let i0 = 0x7fffffff, j0 = 0x7fffffff, i1 = -0x7fffffff, j1 = -0x7fffffff;
  for (let k = 0; k < NE; k++) {
    const e = edges[k], a = e.a, b = e.b;
    const pa = ci[a], pb = ci[b], qa = cj[a], qb = cj[b];
    const ia = pa < pb ? pa : pb, ib = pa < pb ? pb : pa, ja = qa < qb ? qa : qb, jb = qa < qb ? qb : qa;
    box[4 * k] = ia; box[4 * k + 1] = ja; box[4 * k + 2] = ib; box[4 * k + 3] = jb;
    if (ia < i0) i0 = ia;
    if (ja < j0) j0 = ja;
    if (ib > i1) i1 = ib;
    if (jb > j1) j1 = jb;
  }
  if (!NE) { i0 = j0 = 0; i1 = j1 = 0; }
  const w = i1 - i0 + 1, h = j1 - j0 + 1;
  const start = new Int32Array(w * h + 1);
  cellCount(box, NE, i0, j0, w, start);
  for (let c = 0; c < w * h; c++) start[c + 1] += start[c];
  const items = new Int32Array(start[w * h]);
  cellFill(box, NE, i0, j0, w, start.slice(0, w * h), items);
  // (seen, mark, near, n: nearCells's scratch.)
  return { box, i0, j0, w, h, start, items, seen: new Int32Array(NE), mark: 0, near: new Int32Array(NE), n: 0 };
}
function cellCount(box, NE, i0, j0, w, start) {
  for (let k = 0; k < NE; k++) {
    const ia = box[4 * k], ib = box[4 * k + 2], ja = box[4 * k + 1], jb = box[4 * k + 3];
    for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) start[(j - j0) * w + (i - i0) + 1]++;
  }
}
function cellFill(box, NE, i0, j0, w, fill, items) {
  for (let k = 0; k < NE; k++) {
    const ia = box[4 * k], ib = box[4 * k + 2], ja = box[4 * k + 1], jb = box[4 * k + 3];
    for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) items[fill[(j - j0) * w + (i - i0)]++] = k;
  }
}
// The edge ids in the GRID_M m cells within r m of (x, z), each once, into
// Q.near[0, Q.n) (in no set order: the answers read from it do not depend
// on it). Q: edgeCells's grid.
function nearCells(Q, x, z, r) {
  const seen = Q.seen, start = Q.start, items = Q.items, near = Q.near;
  const gi0 = Q.i0, gj0 = Q.j0, gw = Q.w, gh = Q.h;
  const mark = ++Q.mark;
  let n = 0;
  const ia = Math.max(Math.floor((x - r) / GRID_M), gi0), ib = Math.min(Math.floor((x + r) / GRID_M), gi0 + gw - 1);
  const ja = Math.max(Math.floor((z - r) / GRID_M), gj0), jb = Math.min(Math.floor((z + r) / GRID_M), gj0 + gh - 1);
  for (let j = ja; j <= jb; j++) {
    for (let i = ia; i <= ib; i++) {
      const c = (j - gj0) * gw + (i - gi0);
      for (let q = start[c], qe = start[c + 1]; q < qe; q++) {
        const id = items[q];
        if (seen[id] === mark) continue;
        seen[id] = mark;
        near[n++] = id;
      }
    }
  }
  Q.n = n;
}
// Whether a road lies under the street through the nc points cx, cz (a
// ramp or a link running along it within its width, w0 the run's first
// edge's): at a quarter, a half and three quarters of each piece, an edge
// of the grid near it that is not dead (dead), not of the run (runMark rn),
// not an outside edge (extMark es) nor a dropped link (dropMark ds).
function roadUnder(Q, nodes, edges, cx, cz, nc, w0, dead, runMark, rn, extMark, es, dropMark, ds) {
  const near = Q.near;
  for (let c = 0; c + 1 < nc; c++) {
    const dx = cx[c + 1] - cx[c], dz = cz[c + 1] - cz[c], L = Math.hypot(dx, dz);
    for (let t = 0.25; t < 1; t += 0.25) {
      const px = cx[c] + dx * t, pz = cz[c] + dz * t;
      nearCells(Q, px, pz, 30);
      for (let q = 0, nq = Q.n; q < nq; q++) {
        const k = near[q];
        if (dead[k] || runMark[k] === rn || extMark[k] === es || dropMark[k] === ds) continue;
        const g = edges[k], a = nodes[g.a], b = nodes[g.b];
        if ((px < a.x - 30 && px < b.x - 30) || (px > a.x + 30 && px > b.x + 30) || (pz < a.z - 30 && pz < b.z - 30) || (pz > a.z + 30 && pz > b.z + 30)) continue;
        const u = (px - a.x) * g.ux + (pz - a.z) * g.uz;
        if (u < 0 || u > g.length) continue;
        const lat = Math.abs(-(px - a.x) * g.uz + (pz - a.z) * g.ux);
        if (lat < (g.width + w0) / 2 && Math.abs(g.ux * dx + g.uz * dz) > 0.9 * L) return true;
      }
    }
  }
  return false;
}
// The curb gap along a run (pairDivided's, the inner parking lane left
// out): for each edge of each half (EH), the gap at its middle to the
// other half (P its nodes, S their stations). Into out: the length near
// (gap under COLLAPSE_GAP), all, the widest gap and the length MEDIAN_KEEP
// or wider (both on paired edges only, inRun 1).
function runGaps(nodes, edges, EH, P, S, inRun, out) {
  let near = 0, all = 0, maxGap = 0, wideLen = 0;
  for (let h = 0; h < 2; h++) {
    const own = EH[h], O = P[1 - h], OS = S[1 - h], OE = EH[1 - h];
    for (let t = 0; t < own.length; t++) {
      const k = own[t], e = edges[k], a = nodes[e.a], b = nodes[e.b];
      const f = footOn(nodes, O, OS, (a.x + b.x) / 2, (a.z + b.z) / 2);
      const o = edges[OE[f.k]];
      const gap = f.d - (e.width - e.parkL + (o.width - o.parkL)) / 2;
      all += e.length;
      if (gap < COLLAPSE_GAP) near += e.length;
      if (inRun[k] === 1 && gap > maxGap) maxGap = gap;
      if (inRun[k] === 1 && gap >= MEDIAN_KEEP) wideLen += e.length;
    }
  }
  out[0] = near; out[1] = all; out[2] = maxGap; out[3] = wideLen;
}
const GAPS = new Float64Array(4);
// Each candidate's partner (pairDivided's rule): the nearest candidate of
// its name running the other way whose line passes within PAIR_MAX m on
// its left, measured from its middle, among the candidates of the name in
// the GRID_M m cells within PAIR_MAX m (lowest id of equals), into partner,
// and the curb gap there into gapK. (0.15 build time: the candidates read
// once, in edge order, into typed arrays, and found through G, the edge
// grid of edgeCells; was a second grid, a map of (name, cell) to lists.
// The same candidates, the same answer.)
function findPartners(nodes, edges, lists, nameOf, G, partner, gapK) {
  const NE = nameOf.length;
  const fi0 = G.i0, fj0 = G.j0, fw = G.w, fh = G.h, start = G.start, items = G.items;
  // (Names of two candidates or more.)
  const two = new Uint8Array(lists.length);
  for (let li = 0; li < lists.length; li++) two[li] = lists[li].length >= 2 ? 1 : 0;
  // Per candidate: its middle, direction, length, node a, width and left
  // parking lane.
  const mx = new Float64Array(NE), mz = new Float64Array(NE), ux = new Float64Array(NE), uz = new Float64Array(NE);
  const ax = new Float64Array(NE), az = new Float64Array(NE), len = new Float64Array(NE), wd = new Float64Array(NE), pl = new Float64Array(NE);
  // (The candidates' names, -1 for the other edges and for names of one.)
  const nm = new Int32Array(NE).fill(-1);
  for (let k = 0; k < NE; k++) {
    const li = nameOf[k];
    if (li < 0 || !two[li]) continue;
    nm[k] = li;
    const e = edges[k], a = nodes[e.a], b = nodes[e.b];
    mx[k] = (a.x + b.x) / 2; mz[k] = (a.z + b.z) / 2;
    ux[k] = e.ux; uz[k] = e.uz; ax[k] = a.x; az[k] = a.z; len[k] = e.length; wd[k] = e.width; pl[k] = e.parkL;
  }
  const seen = new Int32Array(NE).fill(-1);
  for (let self = 0; self < NE; self++) {
    const li = nm[self];
    if (li < 0) continue;
    const x = mx[self], z = mz[self], eux = ux[self], euz = uz[self];
    let best = -1, bd = Infinity;
    const ja = Math.max(Math.floor((z - PAIR_MAX) / GRID_M), fj0), jb = Math.min(Math.floor((z + PAIR_MAX) / GRID_M), fj0 + fh - 1);
    const ia = Math.max(Math.floor((x - PAIR_MAX) / GRID_M), fi0), ib = Math.min(Math.floor((x + PAIR_MAX) / GRID_M), fi0 + fw - 1);
    seen[self] = self;
    for (let j = ja; j <= jb; j++) {
      for (let i = ia; i <= ib; i++) {
        const c = (j - fj0) * fw + (i - fi0);
        for (let q = start[c], qe = start[c + 1]; q < qe; q++) {
          const o = items[q];
          if (nm[o] !== li || seen[o] === self) continue;
          seen[o] = self;
          const oux = ux[o], ouz = uz[o];
          if (eux * oux + euz * ouz > PAIR_DOT) continue;
          const oax = ax[o], oaz = az[o];
          const tt = (x - oax) * oux + (z - oaz) * ouz;
          if (tt < -2 || tt > len[o] + 2) continue;
          const lat = (oax + oux * tt - x) * -euz + (oaz + ouz * tt - z) * eux;
          if (lat >= 0 || -lat > PAIR_MAX) continue;
          if (-lat < bd || (-lat === bd && o < best)) { bd = -lat; best = o; }
        }
      }
    }
    partner[self] = best;
    if (best >= 0) gapK[self] = bd - (wd[self] - pl[self] + wd[best] - pl[best]) / 2;
  }
}
// nodes, edges: the road graph as walkChains made it (miami.js), before
// harmonizeStreets. opts.curb: street names that park on both curbs
// (miami.js bothCurbs); opts.log: (optional, 0.15 R2) an array that gets
// { why, name, x, z, ... } for every run kept as it is (a developer aid).
// Mutates the graph: the edges of every
// collapsed run are replaced by one two-way chain along the mean of the two
// halves; the nodes of both halves are merged into the chain's nodes by
// station (the cross streets that met either half end on the chain); the
// edge and node arrays are compacted (ids renumbered, node lists
// rewritten; the nodes a collapse left with no edge go).
// Returns { runs, collapsed, kept, legs, made } (made: 1 per edge id on
// the edges a collapse made, after a collapse).
export function collapsePairs(nodes, edges, opts = {}) {
  const curb = opts.curb || [];
  // opts.keep: street names never merged (a region's keepPairs, A1b).
  const keep = opts.keep && opts.keep.length ? new Set(opts.keep) : null;
  const NE = edges.length;
  const stats = { runs: 0, collapsed: 0, kept: 0, legs: 0 };
  // (Edges a collapse adds get ids from NE on, in newEdges.)
  const newEdges = [];
  const edgeAt = (id) => (id < NE ? edges[id] : newEdges[id - NE]);
  // ---- Edge partners (as pairDivided: same name, opposite, on the left).
  const byName = new Map();
  // (The lists also in order, for the loop below; nameOf: each candidate's
  // list index, -1 for the other edges: two edges are candidates of one
  // name when their nameOf agree and is not -1.)
  const lists = [], nameOf = new Int32Array(NE).fill(-1);
  for (let k = 0; k < NE; k++) {
    const e = edges[k];
    // (cand(e), inline.)
    if (!(e.oneway && e.name && !e.causeway && !e.ped && e.lanesF !== undefined)) continue;
    if (keep && keep.has(e.name)) continue;
    let l = byName.get(e.name);
    if (!l) { byName.set(e.name, (l = [])); l.id = lists.length; lists.push(l); }
    nameOf[k] = l.id;
    l.push(k);
  }
  // A grid of the edges (GRID_M m cells, by their boxes), for the near
  // queries below.
  // (0.15 integration 2: flat CSR arrays, cell c listing items[start[c]]
  // to items[start[c + 1] - 1] in edge order; was a Map of arrays. The
  // same ids in the same order.)
  const G = edgeCells(nodes, edges, NE);
  const partner = new Int32Array(NE).fill(-1);
  // The curb gap at each paired edge's middle (as collapseRun measures it).
  const gapK = new Float64Array(NE);
  // (The candidates of the name within PAIR_MAX m as nearIds finds them:
  // the edges of the name in the GRID_M m cells within PAIR_MAX m, each
  // once. The best is the nearest, the lowest id of equals: the same in
  // any order.)
  findPartners(nodes, edges, lists, nameOf, G, partner, gapK);
  // ---- Chain continuity: the straightest one-way of the name leaving
  // where an edge arrives (mutual).
  const nextOf = new Int32Array(NE).fill(-1), prevOf = new Int32Array(NE).fill(-1);
  const turnDot = new Float64Array(NE);
  for (let k = 0; k < NE; k++) {
    const nk = nameOf[k];
    if (nk < 0) continue;
    const e = edges[k];
    const l = nodes[e.b].edges;
    let best = -1, bc = LEG_DOT;
    for (let q = 0; q < l.length; q++) {
      const fk = l[q];
      if (fk === k || nameOf[fk] !== nk) continue;
      const f = edges[fk];
      if (f.a !== e.b) continue;
      const c = e.ux * f.ux + e.uz * f.uz;
      if (c >= bc) { bc = c; best = f.id; }
    }
    if (best >= 0) { nextOf[k] = best; turnDot[k] = bc; }
  }
  for (let k = 0; k < NE; k++) {
    const f = nextOf[k];
    if (f < 0) continue;
    if (prevOf[f] < 0) prevOf[f] = k;
    else nextOf[k] = -1; // two edges run into one: neither continues (a merge, not a street)
  }
  for (let k = 0; k < NE; k++) if (nextOf[k] >= 0 && prevOf[nextOf[k]] !== k) nextOf[k] = -1;
  // ---- Runs: paired edges joined to their partners and along their chain.
  const uf = new Int32Array(NE);
  for (let k = 0; k < NE; k++) uf[k] = k;
  const find = (v) => { while (uf[v] !== v) { uf[v] = uf[uf[v]]; v = uf[v]; } return v; };
  const join = (p, q) => { const a = find(p), b = find(q); if (a !== b) uf[a] = b; };
  const inRun = new Uint8Array(NE);
  // (0.15 R2) A run is cut where its halves go from one road (a curb gap
  // under COLLAPSE_GAP m) to a real median (BUBBLE_GAP m or more) or back:
  // Alton Road, MacArthur Causeway and Pine Tree Drive are one road for
  // long stretches and divided for others, and were kept divided all along
  // for one wide stretch.
  const regimeBreak = (k, f) => (gapK[k] < COLLAPSE_GAP && gapK[f] >= BUBBLE_GAP) || (gapK[f] < COLLAPSE_GAP && gapK[k] >= BUBBLE_GAP);
  for (let k = 0; k < NE; k++) {
    if (partner[k] < 0) continue;
    inRun[k] = 1;
    join(k, partner[k]);
    const f = nextOf[k];
    if (f >= 0 && partner[f] >= 0 && turnDot[k] >= RUN_DOT && !regimeBreak(k, f)) join(k, f);
  }
  // Split legs: from a paired edge back (or on) through unpaired one-ways
  // of the name, under LEG_MAX m in all, to a node with the two-way street
  // of the name or the other half's leg.
  const sameTwoWay = (nid, name) => {
    const l = nodes[nid].edges;
    for (let q = 0; q < l.length; q++) { const f = edgeAt(l[q]); if (!f.oneway && f.name === name && !f.causeway) return true; }
    return false;
  };
  // Another one-way of the name at node nid running the other sense (into
  // it when out is true: the other half's leg arriving where this one leaves).
  const otherLeg = (nid, e, out) => {
    const l = nodes[nid].edges;
    for (let q = 0; q < l.length; q++) {
      const f = edgeAt(l[q]);
      if (f === e || !cand(f) || f.name !== e.name) continue;
      if (out ? f.b === nid : f.a === nid) return true;
    }
    return false;
  };
  const legBuf = [];
  for (let k = 0; k < NE; k++) {
    if (partner[k] < 0) continue;
    for (let dir = 0; dir < 2; dir++) {
      legBuf.length = 0;
      let len = 0, cur = dir ? nextOf[k] : prevOf[k], ok = false;
      while (cur >= 0 && partner[cur] < 0 && !inRun[cur]) {
        const c = edges[cur];
        len += c.length;
        if (len >= LEG_MAX) break;
        legBuf.push(cur);
        const T = dir ? c.b : c.a;
        if (sameTwoWay(T, c.name) || otherLeg(T, c, !dir)) { ok = true; break; }
        cur = dir ? nextOf[cur] : prevOf[cur];
      }
      if (!ok) continue;
      for (let t = 0; t < legBuf.length; t++) { const q = legBuf[t]; inRun[q] = 2; join(q, k); stats.legs++; }
    }
  }
  // Leg pairs: a two-way street that ends in two short one-way legs of its
  // name, one out and one back, whose far ends lie close (a triangle island
  // where it meets a cross street).
  const legMate = new Int32Array(NE).fill(-1);
  // (A free leg: a candidate (nameOf, as cand: no edge has changed yet) in
  // no run, with no partner, under LEG_MAX m; the index tests first.)
  const freeAt = (k) => nameOf[k] >= 0 && !inRun[k] && partner[k] < 0;
  for (let ni = 0; ni < nodes.length; ni++) {
    const n = nodes[ni];
    const l = n.edges;
    for (let q = 0; q < l.length; q++) {
      const k = l[q];
      if (!freeAt(k) || nextOf[k] >= 0 || legMate[k] >= 0) continue;
      const e = edges[k];
      if (!(e.length < LEG_MAX) || e.a !== n.id || !sameTwoWay(n.id, e.name)) continue;
      let best = -1, bc = LEG_DOT;
      for (let r = 0; r < l.length; r++) {
        const fk = l[r];
        if (fk === k || !freeAt(fk) || prevOf[fk] >= 0 || legMate[fk] >= 0) continue;
        const f = edges[fk];
        if (f === e || !(f.length < LEG_MAX) || f.b !== n.id || f.name !== e.name) continue;
        const P = nodes[e.b], Q = nodes[f.a];
        if (P === Q || Math.hypot(P.x - Q.x, P.z - Q.z) > LEG_SPREAD) continue;
        const c = -(e.ux * f.ux + e.uz * f.uz);
        if (c > bc) { bc = c; best = f.id; }
      }
      if (best < 0) continue;
      legMate[e.id] = best;
      legMate[best] = e.id;
      inRun[e.id] = inRun[best] = 2;
      join(e.id, best);
      stats.legs += 2;
    }
  }
  // Two runs meeting at a node are one run (the halves of one street that
  // cross or touch), unless the node is on the two-way street of the name
  // (two bubbles in a row meet at the two-way node between them).
  for (let ni = 0; ni < nodes.length; ni++) {
    const n = nodes[ni];
    const l = n.edges;
    let first = -1;
    for (let q = 0; q < l.length; q++) {
      const k = l[q];
      if (!inRun[k]) continue;
      if (first < 0) { first = k; continue; }
      if (find(k) !== find(first) && edges[k].name === edges[first].name && !sameTwoWay(n.id, edges[k].name) && !(partner[k] >= 0 && partner[first] >= 0 && regimeBreak(k, first))) join(k, first);
    }
  }
  // ---- Each run: two halves (parity along partners), each one path.
  const members = new Map();
  for (let k = 0; k < NE; k++) {
    if (!inRun[k]) continue;
    const r = find(k);
    let l = members.get(r);
    if (!l) members.set(r, (l = []));
    l.push(k);
  }
  const dead = new Uint8Array(2 * NE + 16);
  const half = new Int8Array(NE).fill(-1);
  const itemOf = new Int32Array(nodes.length).fill(-1);
  const moved = new Uint8Array(nodes.length);
  const deg0 = new Int32Array(nodes.length);
  for (let k = 0; k < nodes.length; k++) deg0[k] = nodes[k].edges.length;
  const log = opts.log || null;
  let runInfo = null;
  // (Stamps: runMark[k] is the run's number on its own edges, extMark and
  // dropMark the stamp of the run's current ext and drop lists on theirs;
  // a stamp read is a list membership test.)
  const runMark = new Int32Array(NE), extMark = new Int32Array(2 * NE + 16), dropMark = new Int32Array(2 * NE + 16);
  let runNo = 0, extStamp = 0, dropStamp = 0;
  members.forEach((list) => {
    stats.runs++;
    if (collapseRun(list)) stats.collapsed++;
    else stats.kept++;
  });
  function no(why) {
    if (log) log.push({ why, ...runInfo, name: edges[runInfo.k].name });
    return false;
  }
  function collapseRun(list) {
    runNo++;
    for (let t = 0; t < list.length; t++) runMark[list[t]] = runNo;
    runInfo = log ? { k: list[0], n: list.length, x: Math.round(nodes[edges[list[0]].a].x), z: Math.round(nodes[edges[list[0]].a].z) } : null;
    // Halves by parity: partners opposite, chain neighbors alike.
    half[list[0]] = 0;
    const queue = [list[0]];
    let odd = false;
    const nb = NB;
    for (let qi = 0; qi < queue.length && !odd; qi++) {
      const k = queue[qi], h = half[k];
      nb[0] = partner[k]; nb[1] = 1 - h; nb[2] = nextOf[k]; nb[3] = h; nb[4] = prevOf[k]; nb[5] = h; nb[6] = legMate[k]; nb[7] = 1 - h;
      for (let t = 0; t < 8; t += 2) {
        const o = nb[t];
        if (o < 0 || !inRun[o] || find(o) !== find(k)) continue;
        if (half[o] < 0) { half[o] = nb[t + 1]; queue.push(o); } else if (half[o] !== nb[t + 1]) { odd = true; break; }
      }
    }
    if (odd || queue.length !== list.length) {
      // (0.15 R2) A short run whose partners do not agree (a small island
      // with a crossing, three short legs): the halves by direction.
      let len = 0;
      for (let t = 0; t < list.length; t++) len += edges[list[t]].length;
      if (len >= 2 * BUBBLE_LEN) return no(odd ? 'parity' : 'parity2');
      const e0 = edges[list[0]];
      for (let t = 0; t < list.length; t++) { const k = list[t]; half[k] = edges[k].ux * e0.ux + edges[k].uz * e0.uz >= 0 ? 0 : 1; }
    }
    const H = [[], []];
    for (let t = 0; t < list.length; t++) H[half[list[t]]].push(list[t]);
    if (!H[0].length || !H[1].length) return no('onehalf');
    // Each half one path, in its own direction (edges, then nodes).
    const P = [null, null], S = [null, null], EH = [null, null];
    for (let h = 0; h < 2; h++) {
      let start = -1;
      for (let t = 0; t < H[h].length; t++) {
        const k = H[h][t], p = prevOf[k];
        if (p < 0 || !inRun[p] || find(p) !== find(k)) { if (start >= 0) return no('path'); start = k; }
      }
      if (start < 0) return no('path');
      const path = [start];
      for (let k = nextOf[start]; k >= 0 && inRun[k] && find(k) === find(start) && path.length <= H[h].length; k = nextOf[k]) path.push(k);
      if (path.length !== H[h].length) return no('path');
      const ns = [edges[path[0]].a], arc = [0];
      for (let t = 0; t < path.length; t++) { const k = path[t]; ns.push(edges[k].b); arc.push(arc[arc.length - 1] + edges[k].length); }
      P[h] = ns; S[h] = arc; EH[h] = path;
    }
    // Half 0 is the forward half (A), half 1 runs the other way (B).
    const A = P[0], B = P[1], SA = S[0], SB = S[1];
    // A run whose inner nodes an earlier collapse moved is kept as it is
    // (its ends may have moved: two streets' splits meeting at one place).
    for (let h = 0; h < 2; h++) for (let i = 1; i + 1 < P[h].length; i++) if (moved[P[h][i]]) return no('moved');
    const lenA = SA[SA.length - 1], lenB = SB[SB.length - 1];
    // ---- Gap along the run (curb to curb, the inner parking lane left out
    // as pairDivided leaves it out).
    runGaps(nodes, edges, EH, P, S, inRun, GAPS);
    const near = GAPS[0], all = GAPS[1], maxGap = GAPS[2], wideLen = GAPS[3];
    const closed = (p, q) => p === q || (sameTwoWay(p, edges[list[0]].name) && sameTwoWay(q, edges[list[0]].name));
    const bubble = closed(A[0], B[B.length - 1]) && closed(A[A.length - 1], B[0]) && (lenA + lenB) / 2 < BUBBLE_LEN;
    let legsOnly = true;
    for (let t = 0; t < list.length; t++) if (partner[list[t]] >= 0) legsOnly = false;
    // (A bubble with no stretch of median BUBBLE_GAP m or wider; a run of
    // mostly tight halves with none MEDIAN_KEEP m or wider: a real median.)
    // (0.15 R2) Halves that are one road along nearly all of the run (the
    // two ways of a street drawn on top of each other, or a refuge in a
    // street that ends): one road even where the street then ends.
    const oneRoad = near >= ONE_ROAD_SHARE * all && maxGap < COLLAPSE_GAP;
    if (runInfo) { runInfo.len = Math.round((lenA + lenB) / 2); runInfo.maxGap = Math.round(maxGap * 10) / 10; runInfo.near = Math.round((100 * near) / all); runInfo.bubble = bubble; }
    // (0.15 R2) A long run that is one road but for a short wide spot (an
    // island at one junction it meets): one road; the island goes.
    const spot = near >= SPOT_NEAR * all && wideLen <= SPOT_SHARE * all && maxGap < SPOT_GAP;
    if (!(legsOnly || (bubble && maxGap < BUBBLE_GAP) || (near >= COLLAPSE_SHARE * all && maxGap < MEDIAN_KEEP) || spot)) return no('gap');
    // ---- Stations: every node of both halves on half A's line, at the
    // middle between it and its foot on the other half.
    const inA = new Set(A), itN = [], itS = [], itX = [], itZ = [], itShared = [];
    for (let i = 0; i < A.length; i++) {
      const n = nodes[A[i]];
      const shared = B.includes(A[i]);
      const f = footOn(nodes, B, SB, n.x, n.z);
      itN.push(A[i]); itS.push(SA[i]); itShared.push(shared);
      itX.push(shared ? n.x : (n.x + f.x) / 2); itZ.push(shared ? n.z : (n.z + f.z) / 2);
    }
    for (let i = 0; i < B.length; i++) {
      if (inA.has(B[i])) continue;
      const n = nodes[B[i]];
      const f = footOn(nodes, A, SA, n.x, n.z);
      itN.push(B[i]); itS.push(f.s); itShared.push(false);
      itX.push((n.x + f.x) / 2); itZ.push((n.z + f.z) / 2);
    }
    const m = itN.length;
    // (A node twice: a loop; kept as it is.)
    if (new Set(itN).size !== m) return no('loop');
    for (let i = 0; i < m; i++) itemOf[itN[i]] = i;
    const clear = () => { for (let i = 0; i < itN.length; i++) itemOf[itN[i]] = -1; };
    const order = Array.from({ length: m }, (_, i) => i).sort((p, q) => itS[p] - itS[q] || itN[p] - itN[q]);
    const pos = new Int32Array(m);
    for (let p = 0; p < m; p++) pos[order[p]] = p;
    const cu = new Int32Array(m);
    for (let i = 0; i < m; i++) cu[i] = i;
    const cf = (v) => { while (cu[v] !== v) { cu[v] = cu[cu[v]]; v = cu[v]; } return v; };
    const cj = (p, q) => { const a = cf(p), b = cf(q); if (a !== b) cu[a] = b; };
    // (An edge of this run: inRun and of the run's group, the list.)
    const rn = runNo;
    const runEdge = (g) => g < NE && runMark[g] === rn;
    const drop = [];
    // A shape node (a bend of a half: no edge but the run's) joins a node
    // within SHAPE_TOL m of it along the street.
    const shape = new Uint8Array(m);
    for (let i = 0; i < m; i++) {
      let only = 1;
      const l = nodes[itN[i]].edges;
      for (let t = 0; t < l.length; t++) if (!runEdge(l[t])) only = 0;
      shape[i] = only;
    }
    for (let p = 1; p < m; p++) {
      const i = order[p], j = order[p - 1];
      if (itS[i] - itS[j] < (shape[i] || shape[j] ? SHAPE_TOL : STATION_TOL)) cj(i, j);
    }
    // The two ends of the halves are one end of the street.
    const endA0 = itemOf[A[0]], endA1 = itemOf[A[A.length - 1]], endB0 = itemOf[B[0]], endB1 = itemOf[B[B.length - 1]];
    if (legsOnly || Math.abs(itS[endA0] - itS[endB1]) < 2 * STATION_TOL) cj(endA0, endB1);
    if (legsOnly || Math.abs(itS[endA1] - itS[endB0]) < 2 * STATION_TOL) cj(endA1, endB0);
    for (let i = 0; i < m; i++) {
      const l = nodes[itN[i]].edges;
      for (let q = 0; q < l.length; q++) {
        const g = edgeAt(l[q]);
        if (runEdge(g.id)) continue;
        const o = itemOf[g.a === itN[i] ? g.b : g.a];
        if (o < 0) continue;
        if (Math.abs(itS[o] - itS[i]) > LINK_SPAN) {
          // An unnamed link or ramp across the median from one half to the
          // other (a turn-around): it goes with the median.
          const crosses = inA.has(itN[i]) !== inA.has(itN[o]) && !itShared[i] && !itShared[o];
          if (crosses && (!g.name || LINKCLS.test(g.cls))) { if (!drop.includes(g.id)) drop.push(g.id); continue; }
          clear();
          return no('link');
        }
        cj(i, o);
      }
    }
    // Clusters contiguous along the street.
    const maxPos = new Int32Array(m).fill(-1);
    for (let i = 0; i < m; i++) { const r = cf(i); if (pos[i] > maxPos[r]) maxPos[r] = pos[i]; }
    const clusterOf = new Array(m).fill(0);
    let nc = -1, reach = -1;
    for (let p = 0; p < m; p++) {
      if (p > reach) nc++;
      clusterOf[order[p]] = nc;
      const r = maxPos[cf(order[p])];
      if (r > reach) reach = r;
    }
    nc++;
    // Each cluster: its node (a node both halves share, else the lowest id)
    // and its point (that node's, else the mean of the middles).
    // (Rank of a member: 2 shared by both halves, 1 a node with outside
    // edges, 0 a shape node; the cluster takes its highest-ranked members.)
    const rep = new Int32Array(nc).fill(-1), cx = new Float64Array(nc), cz = new Float64Array(nc), cnt = new Int32Array(nc), top = new Int8Array(nc).fill(-1);
    for (let i = 0; i < m; i++) {
      const c = clusterOf[i], r = itShared[i] ? 2 : shape[i] ? 0 : 1;
      if (r > top[c]) { top[c] = r; rep[c] = itN[i]; cx[c] = 0; cz[c] = 0; cnt[c] = 0; }
      if (r < top[c]) continue;
      if (r < 2 && itN[i] < rep[c]) rep[c] = itN[i];
      cx[c] += itX[i]; cz[c] += itZ[i]; cnt[c]++;
    }
    for (let c = 0; c < nc; c++) { cx[c] /= cnt[c]; cz[c] /= cnt[c]; }
    // An end where the two halves meet a cross street at two nodes: the
    // node between them, on the cross street.
    for (let t = 0; t < 2; t++) {
      const i = t ? endA1 : endA0, j = t ? endB0 : endB1, c = clusterOf[i];
      if (i === j || c !== clusterOf[j] || top[c] === 2) continue;
      const a = nodes[itN[i]], b = nodes[itN[j]];
      cx[c] = (a.x + b.x) / 2;
      cz[c] = (a.z + b.z) / 2;
    }
    // ---- Check the outside edges before changing anything: none left
    // under MIN_EXT m, no two between the same nodes.
    const ext = [], seenPair = new Map(), twin = [];
    const ds = ++dropStamp;
    for (let t = 0; t < drop.length; t++) dropMark[drop[t]] = ds;
    let es = ++extStamp;
    const endOf = (nid) => { const i = itemOf[nid]; return i < 0 ? nid : rep[clusterOf[i]]; };
    const xOf = (nid) => { const i = itemOf[nid]; return i < 0 ? nodes[nid].x : cx[clusterOf[i]]; };
    const zOf = (nid) => { const i = itemOf[nid]; return i < 0 ? nodes[nid].z : cz[clusterOf[i]]; };
    let absorbed = 0;
    for (let i = 0; i < itN.length; i++) {
      const l = nodes[itN[i]].edges;
      for (let q = 0; q < l.length; q++) {
        const g = edgeAt(l[q]);
        if (runEdge(g.id) || dead[g.id] || extMark[g.id] === es || dropMark[g.id] === ds) continue;
        const na = endOf(g.a), nb = endOf(g.b);
        if (na === nb) { ext.push(g.id); extMark[g.id] = es; continue; } // a median crossing: dropped
        const L = Math.hypot(xOf(g.b) - xOf(g.a), zOf(g.b) - zOf(g.a));
        const key = na < nb ? na * 1e7 + nb : nb * 1e7 + na;
        if (L < MIN_EXT) {
          // A node just off the street ends up on its node: it joins the
          // node (its edges with it), and the check starts again.
          const out = itemOf[g.a] < 0 ? g.a : itemOf[g.b] < 0 ? g.b : -1;
          if (out < 0 || ++absorbed > 3 || nodes[out].edges.some((k) => k < NE && inRun[k])) { clear(); return no('absorb'); }
          itemOf[out] = itN.length;
          clusterOf.push(clusterOf[itemOf[g.a === out ? g.b : g.a]]);
          itN.push(out);
          ext.length = 0;
          es = ++extStamp;
          seenPair.clear();
          twin.length = 0;
          i = -1;
          break;
        }
        if (seenPair.has(key)) {
          // The two one-ways of a cross street (its own split) now between
          // the same two nodes, opposite: one two-way road (as addEdge).
          const h = edgeAt(seenPair.get(key));
          if (!g.oneway || !h.oneway || g.name !== h.name || endOf(g.a) !== endOf(h.b) || twin.includes(h.id)) { clear(); return no('twin'); }
          twin.push(h.id, g.id);
        } else seenPair.set(key, g.id);
        ext.push(g.id);
        extMark[g.id] = es;
      }
    }
    for (let c = 0; c + 1 < nc; c++) {
      const key = rep[c] < rep[c + 1] ? rep[c] * 1e7 + rep[c + 1] : rep[c + 1] * 1e7 + rep[c];
      if (seenPair.has(key) || Math.hypot(cx[c + 1] - cx[c], cz[c + 1] - cz[c]) < 0.5) { clear(); return no('cluster'); }
    }
    // No dead end made: a street that ends in a one-way loop round an
    // island (a turnaround) keeps its loop (no U-turn at a dead end).
    const deg = new Int32Array(nc);
    for (let c = 0; c + 1 < nc; c++) { deg[c]++; deg[c + 1]++; }
    for (let t = 0; t < ext.length; t++) {
      const id = ext[t], g = edgeAt(id), na = endOf(g.a), nb = endOf(g.b);
      if (na === nb || twin.indexOf(id) % 2 === 1) continue;
      if (itemOf[g.a] >= 0) deg[clusterOf[itemOf[g.a]]]++;
      if (itemOf[g.b] >= 0) deg[clusterOf[itemOf[g.b]]]++;
    }
    // (Where the halves ended in dead ends already, at the edge of the
    // crop, one road end is fine.)
    const wasEnd = new Uint8Array(nc).fill(1);
    for (let i = 0; i < m; i++) if (deg0[itN[i]] !== 1) wasEnd[clusterOf[i]] = 0;
    for (let c = 0; c < nc; c++) if (deg[c] < 2 && !wasEnd[c] && !oneRoad) { clear(); return no('deadend'); }
    // No other road under the new one: a road (a ramp, a link) running
    // along the street within its width keeps the pair as it is.
    if (roadUnder(G, nodes, edges, cx, cz, nc, edges[list[0]].width, dead, runMark, rn, extMark, es, dropMark, ds)) { clear(); return no('under'); }
    // ---- The street's one cross section: each half's lanes (most of its
    // length), the higher class of the two, two-way.
    const lanesOf = (path) => {
      const L = new Map();
      for (let t = 0; t < path.length; t++) { const k = path[t]; L.set(edges[k].lanesF, (L.get(edges[k].lanesF) || 0) + edges[k].length); }
      let best = 1, bl = -1;
      L.forEach((len, v) => { if (len > bl || (len === bl && v > best)) { best = v; bl = len; } });
      return best;
    };
    const clsOf = (path) => {
      const L = new Map();
      for (let t = 0; t < path.length; t++) { const k = path[t]; L.set(edges[k].cls, (L.get(edges[k].cls) || 0) + edges[k].length); }
      let best = '', bl = -1;
      L.forEach((len, v) => { if (len > bl) { best = v; bl = len; } });
      return best;
    };
    const c0 = clsOf(EH[0]), c1 = clsOf(EH[1]);
    const cls = rankOf(c1) > rankOf(c0) ? c1 : c0;
    const name = edges[list[0]].name;
    let sidewalk = 0, mph = 0, lanesTag = 0;
    for (let t = 0; t < list.length; t++) {
      const e = edges[list[t]];
      if (e.sidewalk > sidewalk) sidewalk = e.sidewalk;
      if (e.mph > mph) mph = e.mph;
      if ((e.lanesTag || 0) > lanesTag) lanesTag = e.lanesTag;
    }
    const way = { class: cls, name, lanes: lanesOf(EH[0]) + lanesOf(EH[1]), bridge: 0 };
    const prof = roadProfile(way, { curbParking: curb.includes(name) });
    way.bridge = 1;
    const profBridge = roadProfile(way, { curbParking: curb.includes(name) });
    // ---- Apply.
    for (let t = 0; t < list.length; t++) dead[list[t]] = 1;
    for (let t = 0; t < drop.length; t++) dead[drop[t]] = 1;
    for (let t = 0; t < ext.length; t++) {
      const id = ext[t], g = edgeAt(id);
      const na = endOf(g.a), nb = endOf(g.b);
      if (na === nb) { dead[id] = 1; continue; }
      g.a = na;
      g.b = nb;
    }
    for (let t = 0; t < twin.length; t += 2) {
      const h = edgeAt(twin[t]), g = edgeAt(twin[t + 1]);
      h.oneway = false;
      h.lanesB = g.lanesF;
      h.parkL = g.parkR;
      h.width = Math.round(((h.lanesF + h.lanesB) * h.laneW + h.center + h.parkL + h.parkR + 0.6) * 100) / 100;
      h.avenue = isAvenue(h);
      h.merged = true;
      dead[g.id] = 1;
      // (A short dead end left by it, the far corner of a triangle island:
      // dropped.)
      const far = nodes[itemOf[h.a] >= 0 ? h.b : h.a];
      let alive = 0;
      for (let t = 0; t < far.edges.length; t++) if (!dead[far.edges[t]]) alive++;
      if (alive === 1 && h.length < STUB_MAX) dead[h.id] = 1;
    }
    for (let i = 0; i < itN.length; i++) {
      nodes[itN[i]].edges.length = 0;
      const c = clusterOf[i];
      if (rep[c] !== itN[i] || top[c] < 2) moved[itN[i]] = 1;
    }
    for (let c = 0; c < nc; c++) { const n = nodes[rep[c]]; n.x = cx[c]; n.z = cz[c]; }
    for (let t = 0; t < ext.length; t++) {
      const id = ext[t];
      if (dead[id]) continue;
      const g = edgeAt(id), a = nodes[g.a], b = nodes[g.b];
      const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
      g.length = L;
      g.ux = dx / L;
      g.uz = dz / L;
      g.horizontal = Math.abs(dx) >= Math.abs(dz);
      if (itemOf[g.a] >= 0 && !a.edges.includes(id)) a.edges.push(id);
      if (itemOf[g.b] >= 0 && !b.edges.includes(id)) b.edges.push(id);
    }
    // (Mean station of each cluster: a new edge is a bridge where half A's
    // edge at its middle is one.)
    const cs = new Float64Array(nc), cn = new Int32Array(nc);
    for (let i = 0; i < m; i++) { cs[clusterOf[i]] += itS[i]; cn[clusterOf[i]]++; }
    for (let c = 0; c + 1 < nc; c++) {
      const mid = (cs[c] / cn[c] + cs[c + 1] / cn[c + 1]) / 2;
      let k = 0;
      while (k + 1 < EH[0].length && SA[k + 1] <= mid) k++;
      const br = !!edges[EH[0][k]].bridge;
      const e = makeEdge(NE + newEdges.length, rep[c], rep[c + 1], nodes, br ? profBridge : prof, cls, name, br ? 0 : sidewalk, mph, lanesTag, br);
      newEdges.push(e);
      nodes[rep[c]].edges.push(e.id);
      nodes[rep[c + 1]].edges.push(e.id);
    }
    clear();
    return true;
  }
  if (!stats.collapsed) return stats;
  // ---- Compact: the dead edges out, ids renumbered, node lists rewritten.
  const remap = new Int32Array(NE + newEdges.length).fill(-1);
  let w = 0;
  for (let k = 0; k < NE; k++) {
    if (dead[k]) continue;
    remap[k] = w;
    edges[w] = edges[k];
    edges[w].id = w;
    w++;
  }
  for (let k = 0; k < newEdges.length; k++) {
    remap[NE + k] = w;
    newEdges[k].id = w;
    edges[w++] = newEdges[k];
  }
  edges.length = w;
  for (let ni = 0; ni < nodes.length; ni++) {
    const l = nodes[ni].edges;
    let j = 0;
    for (let q = 0; q < l.length; q++) { const v = remap[l[q]]; if (v >= 0) l[j++] = v; }
    l.length = j;
  }
  // The nodes a collapse left with no edge out too (ids renumbered).
  const nmap = new Int32Array(nodes.length);
  let nw = 0;
  for (let k = 0; k < nodes.length; k++) {
    const n = nodes[k];
    if (!n.edges.length && (moved[k] || deg0[k] > 0)) { nmap[k] = -1; continue; }
    nmap[k] = nw;
    n.id = nw;
    nodes[nw++] = n;
  }
  nodes.length = nw;
  for (let k = 0; k < edges.length; k++) {
    edges[k].a = nmap[edges[k].a];
    edges[k].b = nmap[edges[k].b];
  }
  stats.made = new Uint8Array(edges.length);
  for (let k = 0; k < newEdges.length; k++) if (remap[NE + k] >= 0) stats.made[remap[NE + k]] = 1;
  return stats;
}

// A two-way edge from node a to b with profile P (the field order of
// miami.js addEdge, so every edge object has one shape).
function makeEdge(id, na, nb, nodes, P, cls, name, sidewalk, mph, lanesTag, bridge) {
  const A = nodes[na], B = nodes[nb];
  const dx = B.x - A.x, dz = B.z - A.z, length = Math.hypot(dx, dz);
  const ed = {
    id, a: na, b: nb, horizontal: Math.abs(dx) >= Math.abs(dz), width: P.width, avenue: isAvenue(P), length,
    ux: dx / length, uz: dz / length, bridge, oneway: false, cls, name,
    lanesF: P.lanesF, lanesB: P.lanesB, laneW: P.laneW, parkL: P.parkL, parkR: P.parkR, median: 0.5, center: P.center,
    off: 0.5, sidewalk, ped: false, divided: false, pair: -1, mph, lanesTag,
  };
  ed.median = 0;
  ed.off = 0;
  ed.merged = true;
  return ed;
}
