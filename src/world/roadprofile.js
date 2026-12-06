// Road cross sections (docs/PLAN_V3.md 2.1 items 3 to 7; the edge
// contract in docs/MAP.md "Edge contract"). One pure function decides the
// lanes, widths, parking, sidewalk and median of every Miami road; nothing
// else decides a width. Runs in node tests: no three.js, no DOM.
//
// US practice: 3.3 m (11 ft) lanes on streets, 3.6 m (12 ft) on trunk and
// motorway; 2.4 m (8 ft) parking lanes on residential and tertiary
// streets; a 0.3 m gutter on each curb; 1.8 m (6 ft) sidewalks on
// residential streets and 3 m (10 ft) downtown and on Lincoln Road; a
// 0.15 m (6 in) curb.

export const LANE_W = 3.3;
export const LANE_W_FAST = 3.6;
export const PARK_W = 2.4;
export const GUTTER = 0.3;
export const CURB_H = 0.15;
export const SIDEWALK_RES = 1.8;
export const SIDEWALK_WIDE = 3.0;
// Divided roads (2.1 item 4): one-way ways of one name running opposite
// within PAIR_MAX m pair up; a data gap under MEDIAN_MIN m between their
// curbs is one undivided road (a double yellow line), a wider one a
// raised median, planted from MEDIAN_PLANT m. (0.11.0, ROADS: MEDIAN_MIN
// was 1.0; a median under 1.5 m read as a sliver of curb between the two
// halves, so the two now meet as one surface below MEDIAN_PLANT.)
export const PAIR_MAX = 30;
export const MEDIAN_MIN = 1.5;
export const MEDIAN_PLANT = 1.5;
// No edge is wider than this unless the data tags 4 lanes or more (test).
export const MAX_UNTAGGED_W = 15;

const FAST = new Set(['trunk', 'trunk_link', 'motorway', 'motorway_link']);
const PARKING = new Set(['residential', 'tertiary']);
// (0.15 WP1) A named two-way living_street or unclassified road is a
// residential street for parking (Meridian Avenue was 7.2 m south of 16th
// Street and 12 m north of it: one street, two classes).
const PARK_AS_RESIDENTIAL = new Set(['living_street', 'unclassified']);
// Local street classes: a two-way local street parks on one curb.
const LOCAL_TIER = new Set(['residential', 'living_street', 'unclassified', 'service', 'road', 'pedestrian']);
export const isLocalClass = (cls) => LOCAL_TIER.has(cls);
const LINK = /_link$/;
// Sane lanes by class (0.13.7 road logic; the owner drove 5 to 8 lane
// residential and collector streets that no city builds). Per class:
// [lanes each way on a two-way road (untagged, most), lanes of a one-way
// (untagged, most), center turn lane allowed]. A tag is kept inside these
// bounds; a two-way road's lanes are always equal each way, an odd total
// (or a tag past the cap where a turn lane is allowed) is the center turn
// lane. Local streets: 1 + 1; collectors (tertiary) 1 + 1 and a turn lane;
// arterials (secondary, primary) up to 2 + 2 and a turn lane; only trunks
// and motorways more.
const LOCAL = [1, 1, 1, 2, false];
const CAPS = {
  residential: LOCAL, living_street: LOCAL, unclassified: LOCAL, service: LOCAL, pedestrian: LOCAL, road: LOCAL,
  tertiary: [1, 1, 1, 2, true], tertiary_link: [1, 1, 1, 2, false],
  secondary: [2, 2, 2, 3, true], primary: [2, 2, 2, 3, true],
  secondary_link: [1, 1, 1, 2, false], primary_link: [1, 1, 1, 2, false],
  trunk: [2, 3, 2, 4, true], trunk_link: [1, 2, 1, 2, false],
  motorway: [3, 4, 3, 5, false], motorway_link: [1, 2, 1, 2, false],
};
// [two-way untagged, two-way max, one-way untagged, one-way max, center].
// (Each class's answer kept: the same array every call, as before.)
const CAPS_OF = new Map();
export function laneCaps(cls) {
  let c = CAPS_OF.get(cls);
  if (c === undefined) {
    c = CAPS[cls] || (LINK.test(cls) ? CAPS.primary_link : LOCAL);
    CAPS_OF.set(cls, c);
  }
  return c;
}
const clampInt = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
// Local streets: no center line, no parking lane line (US residential
// streets are mostly unmarked).
const UNMARKED = new Set(['residential', 'living_street', 'unclassified', 'service', 'road']);
// The pedestrian streets drawn as paving (2.1 item 8).
export const PED_STREETS = new Set(['Lincoln Road', 'Espanola Way', 'Española Way']);

// The cross section of a way (a road of the data file, docs/MAP.md
// "Contents": class, oneway, lanes, lf, lb, name, bridge, mall).
// opts: { district } (the district key at the way, for the sidewalk),
// curbParking (a hand table says the street parks on its curbs where the
// data has no parking tags: MIAMI_SPOTS.curbParking). (`turnLane`, the
// 0.12.6 Beach rule, is now the rule everywhere: see laneCaps.)
// Returns a new object with the edge contract's fields:
// { lanesF, lanesB, laneW, parkL, parkR, median, center, width, oneway,
//   sidewalk, ped, tagged }. `lanesF` is along the way's own direction
// (for `oneway: -1` the caller reverses the way first; this function
// treats any truthy oneway as "along the way"). `tagged`: the lane count
// came from the data. `center`: a painted two-way left-turn lane (odd
// tagged lane counts on a two-way road), part of the width.
export function roadProfile(way, opts = {}) {
  const cls = way.class || way.cls || 'residential';
  const name = way.name || '';
  const oneway = !!way.oneway;
  const ped = cls === 'pedestrian' || !!way.mall || PED_STREETS.has(name);
  const laneW = FAST.has(cls) ? LANE_W_FAST : LANE_W;
  let lanesF, lanesB, center = 0, tagged = false;
  const lanes = way.lanes > 0 ? way.lanes | 0 : 0;
  // (opts.capClass: a region's override, regions.js streets.capClass.)
  const cap = laneCaps(opts.capClass || cls);
  if (oneway) {
    lanesB = 0;
    if (lanes) tagged = true;
    lanesF = clampInt(lanes || cap[2], 1, cap[3]);
  } else {
    // The total of the tags: lanes:forward + lanes:backward (the missing
    // one from `lanes`), else `lanes`. OSM gives the shared middle lane of
    // a 2 + 1 or 3 + 2 road to either direction by way (Collins Avenue and
    // Alton Road swapped 2/1 and 1/2 every block), and turn bays add a lane
    // a block: the road is drawn with equal lanes each way, the odd lane
    // as the painted center turn lane, so a street keeps one count.
    let total = 0;
    if (way.lf > 0 || way.lb > 0) {
      let f = way.lf | 0, b = way.lb | 0;
      if (lanes) {
        if (!f) f = lanes - b;
        if (!b) b = lanes - f;
      }
      f = Math.max(1, f);
      b = Math.max(1, b);
      total = Math.max(f + b, lanes);
      tagged = true;
    } else if (lanes) {
      total = lanes === 1 ? 2 : lanes;
      tagged = true;
    }
    if (!total) lanesF = cap[0];
    else {
      lanesF = clampInt(total >> 1, 1, cap[1]);
      // An odd total, or a tag past the class's lanes, is the turn lane.
      if (cap[4] && ((total & 1) || total > 2 * cap[1])) center = laneW;
    }
    lanesB = lanesF;
  }
  // Parking lanes: residential and tertiary streets (and named two-way
  // living streets and unclassified roads), not on bridges, not on a
  // pedestrian street. A two-way street of one lane each way parks on its
  // curbs, a wider one (or one with a turn lane) on neither; a one-way of
  // one or two lanes on both curbs, of three on the right only.
  // (0.15 WP1) A two-way local street parks on one curb (9.6 m: the 12 m
  // street with two nearly empty parking lanes read as four lanes); a
  // collector, or a street the hand table names (opts.curbParking), on
  // both. The curb is the right one here; harmonizeStreets puts every edge
  // of one street on the same curb.
  const byClass = PARKING.has(cls) || (!oneway && !!name && PARK_AS_RESIDENTIAL.has(cls)) || AVENUE_PARK.has(name);
  const park = (byClass || opts.curbParking) && !way.bridge && !ped ? PARK_W : 0;
  let parkL = 0, parkR = 0;
  if (oneway) {
    parkR = lanesF <= 3 ? park : 0;
    parkL = lanesF <= 2 && !opts.parkRight ? park : 0;
  } else if (!center && (lanesF === 1 || (lanesF === 2 && AVENUE_PARK.has(name)))) {
    parkR = park;
    parkL = LOCAL_TIER.has(cls) && !opts.curbParking ? 0 : park;
  } else if (opts.parkCenter && lanesF === 1) {
    // (A1b: a region's both-curb street keeps its curbs beside a center
    // turn lane: Collins Avenue in South Beach.)
    parkR = parkL = park;
  }
  const width = (lanesF + lanesB) * laneW + center + parkL + parkR + 2 * GUTTER;
  const district = opts.district || '';
  const sidewalk = cls === 'motorway' || cls === 'motorway_link' || way.bridge ? 0
    : ped || district === 'downtown' || name === 'Lincoln Road' ? SIDEWALK_WIDE : SIDEWALK_RES;
  return { lanesF, lanesB, laneW, parkL, parkR, median: 0, center, width: round2(width), oneway, sidewalk, ped, tagged };
}

const round2 = (v) => Math.round(v * 100) / 100;

// Curb-to-curb width of a profile (the contract's formula; the median of a
// paired one-way lies outside its width).
export function profileWidth(p) {
  return round2((p.lanesF + p.lanesB) * p.laneW + (p.center || 0) + p.parkL + p.parkR + 2 * GUTTER);
}

// The divide of an edge: meters to the right of the node line seen a -> b
// (the center of a two-way road's center line or median; the left curb
// side of a one-way road's lanes). Includes `off`.
export function divideOf(e) {
  return (e.off || 0) - e.width / 2 + GUTTER + e.parkL + e.lanesB * e.laneW + (e.center || 0) / 2;
}

// Lane center offset, to the right of the node line seen in the direction
// of travel (docs/MAP.md laneOffset). lane 0 is next to the divide.
export function profileLaneOffset(e, lane, forward) {
  // Backward on a one-way (illegal): the forward lane's offset.
  if (!forward && !(e.lanesB > 0)) forward = true;
  const n = forward ? e.lanesF : e.lanesB;
  const k = lane < 0 ? 0 : lane >= n ? n - 1 : lane;
  const s = divideOf(e);
  return (forward ? s : -s) + (e.center || 0) / 2 + (k + 0.5) * e.laneW;
}

// Paint lines of an edge, as offsets to the right of the node line seen
// a -> b, into `out` (cleared): [offset, kind, ...] with kind
// 'yellow2' (double yellow), 'yellow' (solid yellow edge line), 'white'
// (solid white edge line), 'dash' (white dashed lane line), 'park'
// (parking lane line), 'turn' (yellow center turn lane edges, solid outer
// dashed inner as one 'turn' line). US style: crosswalks are two lines.
export function paintLines(e, out = []) {
  out.length = 0;
  const L = -e.width / 2 + GUTTER + (e.off || 0);
  const R = e.width / 2 - GUTTER + (e.off || 0);
  const s = divideOf(e);
  if (e.ped) return out;
  // A local street of one lane each way (or a one-lane one-way) is not
  // marked at all; a wider local street gets its lane lines only.
  const local = UNMARKED.has(e.cls);
  if (local && !e.divided && !e.center) {
    // (Only the lane lines of a one-way of two lanes.)
    if (e.oneway) for (let k = 1; k < e.lanesF; k++) out.push(s + k * e.laneW, 'dash');
    return out;
  }
  if (!local && e.parkL > 0) out.push(L + e.parkL, 'park');
  if (!local && e.parkR > 0) out.push(R - e.parkR, 'park');
  if (e.oneway) {
    // Yellow on the left edge, white on the right, dashes between lanes.
    out.push(L + e.parkL + 0.15, 'yellow');
    for (let k = 1; k < e.lanesF; k++) out.push(s + k * e.laneW, 'dash');
    if (!e.parkR) out.push(R - 0.15, 'white');
    return out;
  }
  const half = (e.center || 0) / 2;
  if (e.center) out.push(s - half + 0.1, 'turn', s + half - 0.1, 'turn');
  else out.push(s, 'yellow2');
  for (let k = 1; k < e.lanesF; k++) out.push(s + half + k * e.laneW, 'dash');
  for (let k = 1; k < e.lanesB; k++) out.push(s - half - k * e.laneW, 'dash');
  if (e.lanesF + e.lanesB >= 4 && !e.parkR) out.push(R - 0.15, 'white');
  if (e.lanesF + e.lanesB >= 4 && !e.parkL) out.push(L + 0.15, 'white');
  return out;
}

// Pairs the one-way edges of a city graph into divided roads (2.1 item
// 4). For each one-way edge, the nearest one-way edge of the same name
// running the opposite way (dot < -0.85) whose line passes within
// PAIR_MAX m on its LEFT (traffic keeps right, so the other carriageway
// is on the driver's left), measured from this edge's midpoint. Then
// gap = distance - (w1 + w2) / 2 between the two curbs:
// - gap >= MEDIAN_MIN: a raised median; the edge gets `median = gap`,
//   `divided = true`, `pair = partner id` (it owns the half of the median
//   along its left curb; the median is not part of its width);
// - gap < MEDIAN_MIN (overlapping slabs included): one undivided road;
//   the edge gets `off` (its cross section moved so the two left curbs
//   meet on the middle line) and `median = 0`; the two yellow left edge
//   lines read as a double yellow.
// edgesNear(x, z, r, out) is the city's grid query. Mutates edges; returns
// the count of paired edges.
// medians (A1b, optional): street name -> a planted median (m) a region
// wants between the halves of a pair the data draws close together
// (South Beach's Washington Avenue): the halves move apart to make it.
export function pairDivided(nodes, edges, edgesNear, medians = null) {
  const near = [];
  let paired = 0;
  const found = new Array(edges.length).fill(null), dist = new Float64Array(edges.length);
  for (const e of edges) {
    if (!e.oneway || !e.name || e.causeway) continue;
    const a = nodes[e.a], b = nodes[e.b];
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    edgesNear(mx, mz, PAIR_MAX, near);
    let best = null, bd = Infinity;
    for (let i = 0; i < near.length; i++) {
      const o = edges[near[i]];
      if (o === e || !o.oneway || o.name !== e.name) continue;
      if (e.ux * o.ux + e.uz * o.uz > -0.85) continue;
      const oa = nodes[o.a];
      // Foot of the midpoint on o's line, inside o.
      const t = ((mx - oa.x) * o.ux + (mz - oa.z) * o.uz);
      if (t < -2 || t > o.length + 2) continue;
      const fx = oa.x + o.ux * t, fz = oa.z + o.uz * t;
      // Lateral position of the foot to the right of e (negative: left).
      const lat = (fx - mx) * -e.uz + (fz - mz) * e.ux;
      if (lat >= 0) continue;
      const d = -lat;
      if (d < bd && d <= PAIR_MAX) { bd = d; best = o; }
    }
    if (!best) continue;
    found[e.id] = best;
    dist[e.id] = bd;
  }
  // A carriageway of a divided road parks on its right curb only: no
  // parking lane against the median or the other carriageway (0.13.7: two
  // overlapping halves each with two parking lanes made 24 m of asphalt).
  for (const e of edges) {
    if (!found[e.id] || !(e.parkL > 0)) continue;
    e.parkL = 0;
    e.width = profileWidth(e);
  }
  // Raised median or one road: judged as if both halves parked on both
  // curbs where their class parks, so a half drawn narrower (no parking
  // against the partner, fewer lanes than a bad tag) does not turn the
  // space it gave up into a median.
  const tight = new Uint8Array(edges.length);
  const gapOf = (e) => dist[e.id] - (e.width + found[e.id].width) / 2;
  for (const e of edges) {
    const best = found[e.id];
    if (!best) continue;
    const bd = dist[e.id];
    const gapN = bd - (nominalW(e) + nominalW(best)) / 2;
    tight[e.id] = gapOf(e) >= MEDIAN_MIN && gapN >= MEDIAN_MIN ? 0 : 1;
  }
  // (0.15 R2) Two halves that are each other's partner agree: a median when
  // their mean gap is MEDIAN_MIN m or more and neither overlaps the other,
  // else one road. (Each measured at its own middle, a half where the two
  // converge called the pair one road and its partner a median: the one
  // drew its yellow line on the middle line, the other on its own curb.)
  for (const e of edges) {
    const p = found[e.id];
    if (!p || p.id < e.id || found[p.id] !== e || tight[e.id] === tight[p.id]) continue;
    const ge = gapOf(e), gp = gapOf(p);
    const v = (ge + gp) / 2 >= MEDIAN_MIN ? (Math.min(ge, gp) >= 0 ? 0 : -1) : 1;
    if (v >= 0) tight[e.id] = tight[p.id] = v;
  }
  // (And a one-road half whose partner has a median of its own, measured
  // against another edge: a median too while the two gaps say so.)
  for (const e of edges) {
    const p = found[e.id];
    if (!p || !tight[e.id] || tight[p.id] || !found[p.id] || found[p.id] === e) continue;
    const ge = gapOf(e);
    // (Or where the two meet at a node of both: the half that converges
    // on its partner's median end.)
    const meet = e.a === p.a || e.a === p.b || e.b === p.a || e.b === p.b;
    if ((ge >= 0 || meet) && (Math.max(ge, 0) + gapOf(p)) / 2 >= MEDIAN_MIN) tight[e.id] = 0;
  }
  // (A one-road half whose partner pairs with nothing keeps its own line:
  // its partner does not move to the middle line to meet it.)
  for (const e of edges) {
    const p = found[e.id];
    if (p && tight[e.id] && !found[p.id] && gapOf(e) >= 0) tight[e.id] = 0;
  }
  for (const e of edges) {
    const best = found[e.id];
    if (!best) continue;
    const bd = dist[e.id];
    const gap = gapOf(e);
    e.pair = best.id;
    e.divided = true;
    const want = medians && Object.prototype.hasOwnProperty.call(medians, e.name) ? medians[e.name] : 0;
    if (want && (tight[e.id] || gap < want)) {
      // Left curb half the wanted median off the middle line.
      e.median = want;
      e.off = round2((e.width - bd) / 2 + want / 2);
    } else if (!tight[e.id]) {
      e.median = round2(Math.max(gap, MEDIAN_MIN));
      e.off = 0;
    } else {
      e.median = 0;
      // Left curb (off - w/2) onto the middle line (-d/2).
      e.off = round2((e.width - bd) / 2);
      // (0.13.8) The drawn strip runs straight from the middle line at
      // node a to the middle line at node b (world/junctions.js
      // pairEnds): `off` is its middle, the mean of the two ends, so the
      // lanes lie in it (was: the gap at the edge's midpoint, a kink in
      // the curbs at the middle).
      // (Not on a bridge: the land under it was stamped along `off`.)
      const ga = e.bridge ? Infinity : endGap(nodes, edges, e, 0, edgesNear, near), gb = e.bridge ? Infinity : endGap(nodes, edges, e, 1, edgesNear, near);
      if (ga <= PAIR_MAX && gb <= PAIR_MAX) {
        const m = (e.width - (ga + gb) / 2) / 2;
        if (Math.abs(m - e.off) <= PAIR_END_MAX) e.off = round2(m);
      }
    }
    paired++;
  }
  return paired;
}
// Distance from edge e's node at `end` to the nearest one-way of its name
// running the other way on its left (any edge of the partner street;
// Infinity when none within PAIR_MAX m).
export const PAIR_END_MAX = 3;
export function endGap(nodes, edges, e, end, edgesNear, near) {
  const n = nodes[end ? e.b : e.a];
  edgesNear(n.x, n.z, PAIR_MAX, near);
  let bd = Infinity;
  for (let i = 0; i < near.length; i++) {
    const o = edges[near[i]];
    if (o === e || !o.oneway || o.name !== e.name || e.ux * o.ux + e.uz * o.uz > -0.85) continue;
    const oa = nodes[o.a];
    const t = (n.x - oa.x) * o.ux + (n.z - oa.z) * o.uz;
    if (t < -2 || t > o.length + 2) continue;
    const lat = (oa.x + o.ux * t - n.x) * -e.uz + (oa.z + o.uz * t - n.z) * e.ux;
    if (lat < 0 && -lat < bd) bd = -lat;
  }
  return bd;
}

const nominalW = (e) => (PARKING.has(e.cls) && !e.bridge && !e.ped ? e.width + 2 * PARK_W - e.parkL - e.parkR : e.width);

// One cross section along a street (0.13.7 road logic). OSM splits a
// street into many ways and tags them unevenly (a turn bay's extra lane, a
// block with parking tags, a lane count missing on one block), so the
// road went from big to small and back along one street. Edges of one
// street, joined where they run on through a node (same name, both
// one-way or both two-way, a one-way entering where the other leaves,
// within 35 degrees of straight; an unnamed road only at a bend), take the
// lanes, turn lane and parking of the cross section that covers most of
// that street's length. (0.15 WP1) Across a class change too, at a junction as
// at a bend: OSM changes the class of one street mid-way (Meridian Avenue
// living_street and residential, Northwest 3rd Avenue residential and
// tertiary), and the road doubled in width there; each edge keeps its
// class and its class's lane caps (0.15 R2: no longer; see below). Bridges
// keep no parking (0.15 R2: a short bridge of a two-way street keeps the
// width as a shoulder). Pedestrian streets and causeways are left alone.
// (0.15 WP1) Lanes across a split: a one-way half of a divided street that
// runs on straight from a two-way block of its name takes the lanes per
// direction of that street's one cross section (a 2 + 2 avenue splits into
// halves of 2, not of 1 or 3). Parking stays per kind.
// (0.15 WP1) One curb: a street that parks on one curb parks on the same
// side along all its edges (the side by a position hash of the street).
// (0.15 R2) One class along a street (within one tier), sections chosen
// along the street (sectionsOf: tags kept where they hold for blocks, few
// changes, at junctions), a local street's one-way stretch one lane with
// both curbs against 1 + 1 on one curb, halves of a local or collector
// street the lanes of its two-way blocks. opts.curb: the both-curb street
// names (miami.js bothCurbs), whose data and curbs stay as mapped.
// Mutates edges (cls, lanesF, lanesB, center, parkL, parkR, width, avenue);
// returns the count of edges changed.
const RUN_COS = Math.cos((35 * Math.PI) / 180), FORK = (15 * Math.PI) / 180;
// Class tiers a street may be made one class across (links, service roads
// and pedestrian ways are left alone).
const TAG_VOTE = 1000;
// (0.15 R2) Two classes a split joins for lanes: within one tier (5th
// Street's primary halves are not the residential tail it ends in).
const mainCls = (m) => {
  let best = '', bl = -1;
  if (m) m.forEach((len, c) => { if (len > bl) { best = c; bl = len; } });
  return best;
};
const nearTier = (a, b) => a === b || (TIER[a] !== undefined && TIER[b] !== undefined && Math.abs(TIER[a] - TIER[b]) <= 1);
const SECTION_JUNCTION = 3.5, SECTION_BEND = 8;
// (0.15 R2) A short bridge of a two-way street (a canal or a bayou
// crossing) keeps its street's width: what is the parking lane off the
// bridge is a paved shoulder on it (nothing parks on a bridge: the curb
// spots and curb cars skip bridges). A long bridge, or a carriageway of a
// divided road, has none.
const SHOULDER_BRIDGE_MAX = 250;
const noShoulder = (e) => !!e.bridge && (e.oneway || e.length > SHOULDER_BRIDGE_MAX);
const TIER = { living_street: 0, unclassified: 0, residential: 0, road: 0, tertiary: 1, secondary: 2, primary: 3, trunk: 4, motorway: 5 };
// Parking key with left and right swapped (an edge running against its
// street's frame).
const swapLR = (k) => ((k & 1) << 1) | ((k & 2) >> 1);
// A small integer hash (the curb side of a one-curb street; no rng).
function sideHash(name, x, z) {
  let h = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (Math.round(x / 10) | 0), 0x27d4eb2d);
  h = Math.imul(h ^ (Math.round(z / 10) | 0), 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) & 1;
}
// made: (optional) a mark per edge id, 1 on the two-way edges collapsePairs
// made of a pair (world/pairmerge.js).
// A region's street overrides while harmonizeStreets runs (A1b, regions.js
// `streets`: capClass by name, parkCenter names); null for the previews.
let RULES = null;
// (Mid-Beach) A street on the region's both-curb list (RULES.parkCenter)
// parks on both curbs on its two-way blocks of one lane each way, whatever
// the rest of its street group votes: South Beach grown north to 46th
// Street carried Collins Avenue's 2 + 2 blocks without parking on to 2.4
// km, which outvoted the 1 + 1 blocks south of 15th Street (their curbs
// went, a turn lane came, 12 -> 10.5 m). Else pk.
const rulePark = (e, L, pk) => (RULES && RULES.parkCenter && !e.oneway && (L >> 1) === 1 && RULES.parkCenter.includes(e.name) ? 3 : pk);
const capOf = (e) => (RULES && RULES.capClass && Object.prototype.hasOwnProperty.call(RULES.capClass, e.name) ? RULES.capClass[e.name] : e.cls);
export function harmonizeStreets(nodes, edges, made = null, opts = {}) {
  RULES = opts.rules || null;
  try {
    return harmonizeRun(nodes, edges, made, opts);
  } finally {
    RULES = null;
  }
}
function harmonizeRun(nodes, edges, made, opts) {
  const curb = opts.curb || [];
  const n = edges.length;
  const isMade = (e) => !!made && made[e.id] === 1;
  // Street groups: a union-find with each edge's direction against its
  // root (par 1: runs the other way), so a one-curb street keeps its side.
  const uf = new Int32Array(n), par = new Uint8Array(n);
  for (let i = 0; i < n; i++) uf[i] = i;
  let fp = 0;
  // The edge each edge runs on into at its a and b ends (-1: none).
  const linkA = new Int32Array(n).fill(-1), linkB = new Int32Array(n).fill(-1);
  const find = (v) => {
    let r = v, p = 0;
    while (uf[r] !== r) { p ^= par[r]; r = uf[r]; }
    for (let c = v, cp = p; c !== r;) {
      const nx = uf[c], old = par[c];
      uf[c] = r;
      par[c] = cp;
      cp ^= old;
      c = nx;
    }
    fp = p;
    return r;
  };
  // (Whether each edge is left alone, by id: a pedestrian street, a
  // causeway, no lanes. Nothing below changes what it reads.)
  const SK = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const e = edges[i]; SK[i] = e.ped || e.causeway || e.lanesF === undefined ? 1 : 0; }
  // Each edge end runs on into its straightest partner; two edges join
  // where each is the other's (a fork, two carriageways or a slip lane
  // leaving one street, joins neither branch: widened to the street's
  // lanes, the two branches ran over each other).
  // (Two partners within 15 degrees of each other: a fork, neither.)
  // How straight e runs on into each f through node: the cosine of the
  // turn, where f is the same street running on (else f is passed over).
  // (No name and no bend: no edge runs on.)
  // (Returns its place in node.edges, -1 for none.)
  const bestOf = (node, e, bend) => {
    if (!bend && !e.name) return -1;
    let best = -1, bc = -2, second = -2;
    const l = node.edges, nid = node.id, eow = e.oneway, enm = e.name || '';
    // Directions leaving the node: straight on when they are opposite.
    const se = e.a === nid ? 1 : -1, eux = e.ux * se, euz = e.uz * se;
    for (let j = 0; j < l.length; j++) {
      const fk = l[j], f = edges[fk];
      if (f === e || SK[fk] || eow !== f.oneway || enm !== (f.name || '')) continue;
      const sf = f.a === nid ? 1 : -1;
      const c = -(eux * f.ux * sf + euz * f.uz * sf);
      if (c < RUN_COS || (eow && se === sf)) continue;
      if (c > bc) { second = bc; bc = c; best = j; } else if (c > second) second = c;
    }
    if (bc <= -2 || (second > -2 && Math.acos(Math.min(1, second)) - Math.acos(Math.min(1, bc)) < FORK)) return -1;
    return best;
  };
  // (Each edge's partner at a node once, BJ: its place in the node's list.)
  let BJ = new Int32Array(16);
  for (let ni = 0; ni < nodes.length; ni++) {
    const node = nodes[ni];
    const list = node.edges;
    if (!list || list.length < 2) continue;
    const bend = list.length === 2;
    if (list.length > BJ.length) BJ = new Int32Array(2 * list.length);
    for (let i = 0; i < list.length; i++) BJ[i] = SK[list[i]] ? -1 : bestOf(node, edges[list[i]], bend);
    for (let i = 0; i < list.length; i++) {
      if (SK[list[i]] || BJ[i] < 0) continue;
      const e = edges[list[i]];
      const f = list[BJ[i]];
      if (f < e.id || BJ[BJ[i]] < 0 || list[BJ[BJ[i]]] !== e.id) continue;
      // The same direction along the street when one arrives where the
      // other leaves.
      const rel = (e.a === node.id) === (edges[f].a === node.id) ? 1 : 0;
      const ra = find(e.id), pa = fp, rb = find(f), pb = fp;
      if (ra !== rb) { uf[ra] = rb; par[ra] = pa ^ pb ^ rel; }
      // (The street's order, for its sections below.)
      if (e.a === node.id) linkA[e.id] = f; else linkB[e.id] = f;
      if (edges[f].a === node.id) linkA[f] = e.id; else linkB[f] = e.id;
    }
  }
  // (0.15 R2) One class along a street: OSM changes the class of one
  // street from block to block (residential and tertiary, living_street and
  // residential, secondary and primary), and with it the width, the paint
  // and the parking. Each edge of a street group within one tier of the
  // class that covers most of the group's length (and on the same side of
  // the fast-road line, whose lanes are wider) takes that class.
  // (Per group the first class seen and whether another is there; the
  // class lengths only for the groups of two classes or more.)
  // (The street groups are made: each edge's root and its parity, as
  // find gives them, read from here on.)
  const G = new Int32Array(n), PR = new Uint8Array(n);
  for (let i = 0; i < n; i++) { G[i] = find(i); PR[i] = fp; }
  const cls0 = new Array(n).fill(''), mixedCls = new Uint8Array(n);
  for (let ei = 0; ei < edges.length; ei++) {
    const e = edges[ei];
    if (SK[ei] || !e.name || TIER[e.cls] === undefined) continue;
    const g = G[ei];
    if (!cls0[g]) cls0[g] = e.cls;
    else if (cls0[g] !== e.cls) mixedCls[g] = 1;
  }
  const clsLen = new Map();
  for (let ei = 0; ei < edges.length; ei++) {
    const e = edges[ei];
    if (SK[ei] || !e.name || TIER[e.cls] === undefined) continue;
    const g = G[ei];
    if (!mixedCls[g]) continue;
    let m = clsLen.get(g);
    if (!m) clsLen.set(g, (m = new Map()));
    m.set(e.cls, (m.get(e.cls) || 0) + e.length);
  }
  const domOf = new Map();
  clsLen.forEach((m, g) => {
    let dom = '', dl = -1;
    m.forEach((len, c) => { if (len > dl + 1e-9 || (Math.abs(len - dl) <= 1e-9 && TIER[c] > TIER[dom])) { dom = c; dl = len; } });
    domOf.set(g, dom);
  });
  for (let ei = 0; ei < edges.length; ei++) {
    const e = edges[ei];
    if (SK[ei] || !e.name || TIER[e.cls] === undefined) continue;
    const dom = domOf.get(G[ei]);
    if (dom === undefined || dom === e.cls || Math.abs(TIER[dom] - TIER[e.cls]) > 1 || FAST.has(dom) !== FAST.has(e.cls)) continue;
    e.cls = dom;
  }
  // Lane groups: the street groups, and a one-way half joined to the
  // two-way block of its name it runs on from (either way).
  const ul = new Int32Array(n);
  // (Street groups of one-way halves where their street splits.)
  const halfG = new Set();
  ul.set(G);
  const findL = (v) => {
    while (ul[v] !== v) { ul[v] = ul[ul[v]]; v = ul[v]; }
    return v;
  };
  // (Where the street splits: a one-way of the name leaves the node and
  // another arrives, the two halves; and a local one-way street that
  // becomes two-way. A one-way collector or arterial that becomes two-way
  // keeps its own lanes: downtown's one-way grid.)
  const halvesAt = (node, name) => {
    let out = false, inn = false;
    for (let j = 0; j < node.edges.length; j++) {
      const f = edges[node.edges[j]];
      if (SK[f.id] || !f.oneway || f.name !== name) continue;
      if (f.a === node.id) out = true; else inn = true;
    }
    return out && inn;
  };
  for (let ni = 0; ni < nodes.length; ni++) {
    const node = nodes[ni];
    const list = node.edges;
    if (!list || list.length < 2) continue;
    for (let i = 0; i < list.length; i++) {
      if (SK[list[i]]) continue;
      const e = edges[list[i]];
      if (!e.oneway || !e.name) continue;
      // (halvesAt reads only the node's edges: once per edge.)
      const hv = halvesAt(node, e.name);
      if (!(hv || LOCAL_TIER.has(e.cls))) continue;
      const se = e.a === node.id ? 1 : -1;
      for (let j = 0; j < list.length; j++) {
        if (SK[list[j]]) continue;
        const f = edges[list[j]];
        if (f.oneway || f.name !== e.name || !nearTier(e.cls, f.cls)) continue;
        const sf = f.a === node.id ? 1 : -1;
        if (-(e.ux * se * f.ux * sf + e.uz * se * f.uz * sf) < RUN_COS) continue;
        const ra = findL(e.id), rb = findL(f.id);
        if (ra !== rb) ul[ra] = rb;
        if (hv) halfG.add(G[e.id]);
      }
    }
  }
  const mixed = new Uint8Array(n);

  // (The lane groups are made: each edge's root, read from here on.)
  const GL = new Int32Array(n);
  for (let i = 0; i < n; i++) GL[i] = findL(i);
  for (let ei = 0; ei < edges.length; ei++) if (!SK[ei]) mixed[GL[ei]] |= edges[ei].oneway ? 1 : 2;
  // Length per (group, cross section): lanes as lanesF and the turn lane
  // (a two-way road has equal lanes each way; a half in a mixed group
  // counts its lanes inside the two-way lanes of its class), parking as
  // left and right in the street group's frame. The longest edge of each
  // street group places a one-curb street's side.
  // (0.15 build time: per group lists in typed arrays, voteTable; were maps
  // keyed by group and section. Each group's entries in the same order.)
  const lanesLen = voteTable(n), parkLen = voteTable(n), longest = new Int32Array(n).fill(-1), twoCls = new Map(), oneLen = new Float64Array(n), twoLen = new Float64Array(n);
  // (And per street group alone, with the tagged length of each: a half
  // street the data tags keeps its own one section.)
  const lanesLenS = voteTable(n), tagLen = new Uint8Array(n);
  laneVotes(edges, SK, G, PR, GL, mixed, made, lanesLen, lanesLenS, parkLen, twoCls, oneLen, twoLen, tagLen, longest);
  // The section of each group that covers most of it (the higher of equal
  // ones), -1 where the group has none.
  const bestLanes = voteBest(lanesLen, n), bestLanesS = voteBest(lanesLenS, n), bestPark = voteBest(parkLen, n);
  // Each lane group's sections, longest first: [key, length, ...] (made
  // when asked).
  const rankL = (g) => {
    const l = [];
    for (let q = lanesLen.head[g]; q >= 0; q = lanesLen.next[q]) {
      const key = lanesLen.key[q], len = lanesLen.len[q];
      let i = 0;
      while (i < l.length && (l[i + 1] > len + 1e-9 || (Math.abs(l[i + 1] - len) <= 1e-9 && l[i] > key))) i += 2;
      l.splice(i, 0, key, len);
    }
    return l;
  };
  // A two-way street on one curb: the side by its longest edge's place.
  for (let g = 0; g < n; g++) {
    const b = bestPark[g];
    if (b !== 1 && b !== 2) continue;
    const L = edges[longest[g]];
    if (L.oneway) continue;
    const a = nodes[L.a], bn = nodes[L.b];
    const own = sideHash(L.name || '', (a.x + bn.x) / 2, (a.z + bn.z) / 2) ? 2 : 1;
    bestPark[g] = PR[L.id] ? swapLR(own) : own;
  }
  // (0.15 R2) Sections along a street: a street group that is all one-way
  // or all two-way is a path of edges (each end runs on into at most one
  // other); its lanes are chosen per edge so that the data's lane tags are
  // kept where they hold over several blocks and the section changes
  // seldom: each tag not kept costs 1, a change of section SECTION_JUNCTION
  // at a junction and SECTION_BEND at a bend (mid-block), an untagged or
  // collapsed block almost nothing (it takes its neighbors' section). A
  // street of 2 + 2 blocks with a turn bay every few blocks is one section;
  // a street that is 2 + 2 for a mile and 1 + 1 for the next changes once,
  // at a junction. (Was: the one section covering most of the street.)
  const secKey = new Int32Array(n).fill(-1);
  // (Each street group's members in edge order: a list per group in typed
  // arrays, mHead / mNext, and its own key of each, own.)
  const mHead = new Int32Array(n).fill(-1), mTail = new Int32Array(n), mNext = new Int32Array(n).fill(-1), mCount = new Int32Array(n), own = new Int32Array(n);
  for (let ei = 0; ei < edges.length; ei++) {
    const e = edges[ei];
    if (SK[ei] || !e.name || e.oneway || mixed[GL[ei]] === 3) continue;
    const g = G[ei];
    if (mHead[g] < 0) mHead[g] = ei; else mNext[mTail[g]] = ei;
    mTail[g] = ei;
    mCount[g]++;
    own[ei] = ownKey(e);
  }
  // (Only a street whose edges' own sections differ: else its one section
  // is the street's, as before.)
  const seen = new Uint8Array(n);
  const list = [];
  for (let g = 0; g < n; g++) {
    if (mCount[g] < 2) continue;
    const k0 = own[mHead[g]];
    let same = true;
    for (let q = mNext[mHead[g]]; q >= 0 && same; q = mNext[q]) same = own[q] === k0;
    if (same) continue;
    list.length = 0;
    for (let q = mHead[g]; q >= 0; q = mNext[q]) list.push(q);
    sectionsOf(g, list);
  }
  function sectionsOf(g, list) {
    // The path: from an end (a cycle is cut at its lowest id).
    let start = list[0];
    for (let i = 0; i < list.length; i++) { const k = list[i]; if (linkA[k] < 0 || linkB[k] < 0) { start = k; break; } }
    const order = [start], at = [];
    seen[start] = 1;
    for (let cur = start; ;) {
      const A = linkA[cur], B = linkB[cur];
      const nx = A >= 0 && !seen[A] ? A : B >= 0 && !seen[B] ? B : -1;
      if (nx < 0) break;
      at.push(nodes[A === nx ? edges[cur].a : edges[cur].b].edges.length);
      seen[nx] = 1;
      order.push(nx);
      cur = nx;
    }
    for (let i = 0; i < order.length; i++) seen[order[i]] = 0;
    if (order.length !== list.length) return;
    // Candidate sections: every member's own and the street's.
    const K = [bestLanes[GL[start]]];
    for (let i = 0; i < list.length; i++) { const o = ownKey(edges[list[i]]); if (!K.includes(o)) K.push(o); }
    const m = order.length, nk = K.length;
    const cost = new Float64Array(m * nk), from = new Int32Array(m * nk);
    const pk = bestPark[g] >= 0 ? bestPark[g] : 0;
    for (let i = 0; i < m; i++) {
      const e = edges[order[i]], own = ownKey(e), tagged = !!e.lanesTag && !e.merged && !isMade(e);
      const wide = (e.lanesTag || 0) * (e.merged ? 2 : 1) >= 4;
      for (let j = 0; j < nk; j++) {
        let c = K[j] === own ? 0 : tagged ? 1 : 1e-4 * e.length;
        if (K[j] !== own && !wide && fitSection(e, K[j], noShoulder(e) ? 0 : rulePark(e, K[j], pk), FIT).width > MAX_UNTAGGED_W) c = 1e9;
        if (i === 0) { cost[j] = c; continue; }
        const lam = at[i - 1] >= 3 ? SECTION_JUNCTION : SECTION_BEND;
        let best = Infinity, bj = 0;
        for (let q = 0; q < nk; q++) {
          const v = cost[(i - 1) * nk + q] + (q === j ? 0 : lam);
          if (v < best) { best = v; bj = q; }
        }
        cost[i * nk + j] = best + c;
        from[i * nk + j] = bj;
      }
    }
    let bj = 0;
    for (let j = 1; j < nk; j++) if (cost[(m - 1) * nk + j] < cost[(m - 1) * nk + bj]) bj = j;
    for (let i = m - 1; i >= 0; i--) {
      secKey[order[i]] = cost[i * nk + bj] >= 1e9 ? -1 : K[bj];
      bj = from[i * nk + bj];
    }
  }
  // The lanes key of a (not pedestrian) edge.
  const laneKeyOf = (e) => {
    const gl = GL[e.id];
    // (A half in a mixed group: no more lanes than a two-way street of its
    // class carries each way. A half street the data tags keeps its own
    // one section: the tags say the carriageways are wider or narrower
    // than the street's two-way blocks. 0.15 R2: not a local street: a
    // one-way stretch of a local street carries the one lane it has each
    // way where it is two-way, plus its parking, so it does not read as a
    // two-lane road between 1 + 1 blocks.)
    if (e.oneway && mixed[gl] === 3) {
      const g = G[e.id];
      // (0.15 R2: nor a half of a street that splits: a 2 + 2 avenue
      // splits into halves of 2 lanes whatever the halves' own tags say,
      // which count a turn bay as a lane; was 89 joints a half and its
      // two-way block disagreed.)
      // (Only where the two-way blocks are a good part of the street, at
      // least half as long as its halves: a divided highway with a short
      // two-way block keeps its halves' lanes.)
      const half = halfG.has(g) && TIER[e.cls] <= 1 && nearTier(e.cls, mainCls(twoCls.get(gl))) && 2 * twoLen[gl] >= oneLen[gl];
      // (A street on the both-curb list keeps its data: the service homes' curb
      // bays and the start streets stand on its lanes as mapped.)
      return tagLen[g] && (!LOCAL_TIER.has(e.cls) || curb.includes(e.name)) && !half ? bestLanesS[g] & ~1 : Math.min(bestLanes[gl] >> 1, laneCaps(capOf(e))[1]) * 2;
    }
    return secKey[e.id] >= 0 ? secKey[e.id] : bestLanes[gl];
  };
  // (0.15 R2) One width where a street turns from one-way to two-way: its
  // one-lane one-way stretch parks on both curbs and its 1 + 1 two-way
  // stretch on one (8.7 and 9.6 m), as on most such streets; was 8.7
  // against 12 m (a collector) or 3.9 against 9.6 m (a one-way
  // unclassified street, which parked on neither). Per mixed lane group:
  // the length of its one-way edges of one lane and of more.
  const oneLane = new Float64Array(n);
  for (let ei = 0; ei < edges.length; ei++) {
    const e = edges[ei];
    if (SK[ei] || !e.oneway || e.bridge) continue;
    const gl = GL[ei];
    if (mixed[gl] !== 3) continue;
    oneLane[gl] += (laneKeyOf(e) >> 1) === 1 ? e.length : -e.length;
  }
  const PARKS = (e) => PARKING.has(e.cls) || PARK_AS_RESIDENTIAL.has(e.cls);
  let changed = 0;
  for (let ei = 0; ei < edges.length; ei++) {
    const e = edges[ei];
    if (e.causeway || e.lanesF === undefined) continue;
    // (A pedestrian street keeps its own lanes, inside the class's.)
    if (e.ped) fitSection(e, e.lanesF * 2 + (e.center ? 1 : 0), (e.parkL > 0 ? 2 : 0) + (e.parkR > 0 ? 1 : 0), FIT);
    else {
      const g = G[ei], p = PR[ei], gl = GL[ei];
      const bp = bestPark[g];
      let pk = bp < 0 || noShoulder(e) ? 0 : bp;
      const lk = laneKeyOf(e);
      if (mixed[gl] === 3 && oneLane[gl] > 0 && !noShoulder(e)) {
        if (e.oneway && (lk >> 1) === 1 && (pk || PARKS(e))) pk = 3;
        else if (!e.oneway && lk === 2 && pk === 3 && !curb.includes(e.name)) pk = 1;
      }
      if (!noShoulder(e)) pk = rulePark(e, lk, pk);
      fitSection(e, lk, p ? swapLR(pk) : pk, FIT);
    }
    // A block the data tags under 4 lanes is not widened past
    // MAX_UNTAGGED_W by the rest of its street: it takes the street's
    // longest section that fits (0.15 R2: was its own lanes, so a street
    // of 2 + 2 blocks with turn bays alternated 1 + 1 and 1 + 1 + turn
    // lane block by block), else its own lanes.
    if (FIT.width > MAX_UNTAGGED_W && (e.lanesTag || 0) * (e.merged ? 2 : 1) < 4) {
      const own = ownKey(e);
      let done = false;
      if (!e.ped && !(e.oneway && mixed[GL[ei]] === 3)) {
        const g = G[ei], p = PR[ei], R = rankL(GL[ei]);
        const pk = bestPark[g] < 0 || noShoulder(e) ? 0 : bestPark[g];
        for (let i = 0; i < R.length && !done; i += 2) {
          const pr = noShoulder(e) ? pk : rulePark(e, R[i], pk);
          fitSection(e, R[i], p ? swapLR(pr) : pr, FIT);
          done = FIT.width <= MAX_UNTAGGED_W;
        }
      }
      if (!done) fitSection(e, own, (e.parkL > 0 ? 2 : 0) + (e.parkR > 0 ? 1 : 0), FIT);
    }
    if (e.lanesF === FIT.lanesF && e.lanesB === FIT.lanesB && (e.center || 0) === FIT.center && e.parkL === FIT.parkL && e.parkR === FIT.parkR) continue;
    e.lanesF = FIT.lanesF;
    e.lanesB = FIT.lanesB;
    e.center = FIT.center;
    e.parkL = FIT.parkL;
    e.parkR = FIT.parkR;
    e.width = FIT.width;
    e.avenue = e.oneway ? e.lanesF >= 3 : e.lanesF >= 2;
    changed++;
  }
  return changed;
}
// harmonizeStreets's lengths per (group, cross section), its lane and park
// votes (a module function: one loop of its own).
function laneVotes(edges, SK, G, PR, GL, mixed, made, lanesLen, lanesLenS, parkLen, twoCls, oneLen, twoLen, tagLen, longest) {
  const hasMade = !!made;
  for (let ei = 0; ei < edges.length; ei++) {
    const e = edges[ei];
    if (SK[ei]) continue;
    const gl = GL[ei];
    const ok = ownKey(e);
    const lk = e.oneway && mixed[gl] === 3 ? Math.min(ok >> 1, laneCaps(capOf(e))[1]) * 2 : ok;
    // (A split street's two-way blocks decide its lanes: a half takes
    // their lanes per direction, and so does a pair collapsed into one
    // road, unless the collapsed pieces are all there is.)
    // (0.15 R2) A block the data tags votes as much as 200 m more of
    // street: the lanes the data gives win over the class's guess.
    const mk = hasMade && made[ei] === 1;
    const weak = mk || (e.oneway && mixed[gl] === 3);
    const vote = e.length + (e.lanesTag && !e.merged && e.name && !e.oneway ? TAG_VOTE : 0);
    voteAdd(lanesLen, gl, lk, weak ? vote * 1e-3 : vote);
    // (The class of the two-way blocks of a split street, by length.)
    if (mixed[gl] === 3) { if (e.oneway) oneLen[gl] += e.length / 2; else twoLen[gl] += e.length; }
    if (!e.oneway && mixed[gl] === 3 && !mk) {
      let m = twoCls.get(gl);
      if (!m) twoCls.set(gl, (m = new Map()));
      m.set(e.cls, (m.get(e.cls) || 0) + e.length);
    }
    const g = G[ei], p = PR[ei];
    voteAdd(lanesLenS, g, ok, e.length);
    if (e.lanesTag) tagLen[g] = 1;
    // (A two-way edge on one curb votes "one curb", either side: the side
    // is the street's, below.)
    let k = (e.parkL > 0 ? 2 : 0) + (e.parkR > 0 ? 1 : 0);
    if (!e.oneway && (k === 1 || k === 2)) k = 1;
    else if (p) k = swapLR(k);
    if (!e.bridge) voteAdd(parkLen, g, k, e.length);
    const L = longest[g];
    if (L < 0 || e.length > edges[L].length) longest[g] = e.id;
  }
}
// Lengths per (group, key) as one list per group, in the order the keys
// first come (a key per vote: lanes or parking): head and tail per group,
// key, len and next per entry (at most one entry per vote, so n entries).
function voteTable(n) {
  return { head: new Int32Array(n).fill(-1), tail: new Int32Array(n), key: new Int32Array(n), len: new Float64Array(n), next: new Int32Array(n), m: 0 };
}
function voteAdd(T, g, key, v) {
  const K = T.key, nx = T.next;
  for (let q = T.head[g]; q >= 0; q = nx[q]) if (K[q] === key) { T.len[q] += v; return; }
  const q = T.m++;
  K[q] = key;
  T.len[q] = 0 + v;
  nx[q] = -1;
  if (T.head[g] < 0) T.head[g] = q; else nx[T.tail[g]] = q;
  T.tail[g] = q;
}
// Each group's longest key (of lengths within 1e-9 the higher key, as they
// come), -1 for a group with none.
function voteBest(T, n) {
  const out = new Int32Array(n).fill(-1), K = T.key, Ln = T.len, nx = T.next, head = T.head;
  for (let g = 0; g < n; g++) {
    let bv = -1, bl = 0;
    for (let q = head[g]; q >= 0; q = nx[q]) {
      const v = K[q], len = Ln[q];
      if (bv < 0 || len > bl + 1e-9 || (Math.abs(len - bl) <= 1e-9 && v > bv)) { bv = v; bl = len; }
    }
    out[g] = bv;
  }
  return out;
}
const FIT = { lanesF: 0, lanesB: 0, center: 0, parkL: 0, parkR: 0, width: 0 };
// (0.15 R2) Avenues of two lanes each way that park on both curbs (a
// two-way street of 2 + 2 lanes otherwise parks on neither): none yet.
// Washington Avenue is one (2 + 2 with parallel parking both sides, 18.6 m,
// 61 ft), but scripts/beach-checklist.mjs bounds its typical width at 50 ft
// and test/beach-checklist.test.js at 60 ft (set when it was drawn as two
// one-way halves of 31 ft each): adding it needs those bounds moved first.
export const AVENUE_PARK = new Set();
// The lanes key (lanesF * 2 + turn lane) of an edge's own data: its lane
// tag read under its class as roadProfile reads it (0.15 R2: the class may
// have changed to the street's), else its lanes as they are.
function ownKey(e) {
  const t = e.lanesTag | 0;
  if (!t || e.merged) return e.lanesF * 2 + (e.center ? 1 : 0);
  const cap = laneCaps(capOf(e));
  if (e.oneway) return clampInt(t, 1, cap[3]) * 2;
  const total = t === 1 ? 2 : t;
  return clampInt(total >> 1, 1, cap[1]) * 2 + (cap[4] && ((total & 1) || total > 2 * cap[1]) ? 1 : 0);
}
// The cross section of edge e for lanes key L (lanesF * 2 + turn lane) and
// parking key P (2 left, 1 right), inside the class's lanes (a pair of
// one-ways merged into one road carries both halves' lanes) and the
// parking rule of roadProfile, into out.
function fitSection(e, L, P, out) {
  const cap = laneCaps(capOf(e));
  let lanesF = L >> 1, center = L & 1 ? e.laneW : 0;
  if (lanesF > cap[e.oneway ? 3 : 1]) {
    lanesF = cap[e.oneway ? 3 : 1];
    if (!e.oneway && cap[4]) center = e.laneW;
  }
  if (center && (e.oneway || !cap[4])) center = 0;
  out.lanesF = lanesF;
  out.lanesB = e.oneway ? 0 : lanesF;
  out.center = center;
  const two = (!center && (lanesF === 1 || (lanesF === 2 && AVENUE_PARK.has(e.name)))) || (!!RULES && !!RULES.parkCenter && lanesF === 1 && RULES.parkCenter.includes(e.name));
  out.parkL = P & 2 && (e.oneway ? lanesF <= 2 && !(RULES && RULES.parkRight && RULES.parkRight.includes(e.name)) : two) ? PARK_W : 0;
  out.parkR = P & 1 && (e.oneway ? lanesF <= 3 : two) ? PARK_W : 0;
  out.width = round2((out.lanesF + out.lanesB) * e.laneW + center + out.parkL + out.parkR + 2 * GUTTER);
  return out;
}
