// Chain B, Pink Slips (docs/DESIGN_PLAY.md 2.4 chain B and 4, package 8):
// the content of B1 Shakedown Lap, B2 Hot Wire, B3 Midnight Mile and
// B4 Title Fight, with Pip Varga's lines. Plain data and pure helpers only,
// no three.js, no DOM: src/systems/storypinks.js registers it with
// game.story and runs the rivals, the marked cars and the roadblock.
//
// The courses are made from the map's own data (street names, junctions,
// lanes), never from raw coordinates: a node path of named streets, a lane
// line per rival (the race job's rival line of world/sbjobs.js made plural:
// a lane each, the corners rounded inside the lanes), the grid, the gates
// the player drives through, and for B4 the three checkpoints.
import { junction, drivePath } from './sbjobs.js';
import { resolvePlace } from './storyplaces.js';

export const LIFT = 'Varga\'s Lift';

// Pip's lines: one short line each (at most 30 characters, no dashes).
export const PIP = {
  hello: 'Pip here. Want to earn a car?',
  muscle: 'My muscle car. Bring it back.',
  grid: 'Three Anchors. Beat them all.',
  lap: 'Last lap. Lincoln Road ends.',
  mall: 'Mall finish. Mind the tables.',
  won: 'First! She is yours now.',
  lost: 'Again. They got lucky.',
  hot: 'Three cars, six minutes.',
  stole: 'Got one. To my lift, quick.',
  valet: 'Third one is driving. Jack it.',
  back: 'Wrecked? It is back. Again.',
  clock: 'Clock is out. Go again.',
  night: 'Ocean Drive. Midnight mile.',
  boost: 'Boost is full. Use it.',
  champ: 'Marla\'s champion. Supercar.',
  stars: 'Cops at 17th. Keep going.',
  block: 'Roadblock! Take the curb side.',
  level: 'Level with him. Go!',
};

// ---- the rivals ----
export const RIVALS = 3; // at most, on lane lines
export const PACE_STEP = 0.03; // each rematch the rivals are this much slower ...
export const PACE_FLOOR = 0.85; // ... to this share of their pace at most (2.4 B1)
export const COUNTDOWN = 3; // s on the grid before a race counts
export const GATE_R = 13; // m: a gate the player drives through
export const GATE_GAP = 80; // m between gates at most
export const GRID_ROW = 7.5; // m between two grid rows
export const LINE_STEP = 10; // m between two points of a lane line
export const CORNER_CUT = 9; // m before and after a junction where a lane line rounds the corner
export const CURB_LANE = 9; // a lane index past the last: the curb-most lane

/**
 * The rivals' share of their pace after `misses` rematches at a checkpoint,
 * with the runner's mercy `ease` (1, 0.9, 0.8): 3 percent slower per
 * rematch, never under PACE_FLOOR (B1: "to a floor of 85 percent").
 */
export function rivalPace(misses, ease = 1) {
  const m = misses > 0 ? Math.floor(misses) : 0;
  const p = (1 - PACE_STEP * m) * (ease > 0 && ease <= 1 ? ease : 1);
  return p < PACE_FLOOR ? PACE_FLOOR : p;
}

/** Seconds a rival takes for `meters` at `speed` m/s and pace share `pace`. */
export const rivalSeconds = (meters, speed, pace) => meters / (speed * (pace > 0 ? pace : 1));

// ---- lane lines ----
// The edge from node a to node b that may be driven that way (a walking
// street either way), or null.
function edgeOf(city, a, b) {
  for (const e of city.edges) {
    if (e.bridge) continue;
    if (e.a === a && e.b === b) return e;
    if (e.b === a && e.a === b && (!e.oneway || e.ped)) return e;
  }
  return null;
}

/**
 * Meters to the right of the node line (travel from `from`) of lane `lane`
 * (0 the lane nearest the middle of the road; past the last lane: the curb
 * lane). The lane math of world/sbjobs.js lanePoint. A walking street: its middle.
 */
export function laneOffset(e, from, lane) {
  if (!e || e.ped) return 0;
  const lw = e.laneW || 3.3, ctr = e.center || 0, fwd = e.a === from;
  const sdiv = (e.off || 0) - e.width / 2 + 0.3 + (e.parkL || 0) + (e.lanesB || 0) * lw + ctr / 2;
  const n = Math.max(1, fwd ? e.lanesF || 1 : e.lanesB || 1);
  const k = Math.max(0, Math.min(n - 1, lane | 0));
  return (fwd ? sdiv : -sdiv) + ctr / 2 + (0.5 + k) * lw;
}

/**
 * The lane line of `lane` along a node path: { pts: [{ x, z }], ps: [path
 * meters of each point], total (path meters) }. Points every LINE_STEP m in
 * the lane; at each junction the corner is a curve inside the lanes (from
 * CORNER_CUT m before to CORNER_CUT m after, its control point where the two
 * lane lines meet). Only from path meters d0 to d1.
 */
export function laneLine(city, path, lane, d0 = 0, d1 = Infinity) {
  const legs = [];
  let s = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = city.nodes[path[i]], b = city.nodes[path[i + 1]];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const ux = (b.x - a.x) / len, uz = (b.z - a.z) / len;
    const o = laneOffset(edgeOf(city, path[i], path[i + 1]), path[i], lane);
    legs.push({ ax: a.x - uz * o, az: a.z + ux * o, ux, uz, len, s });
    s += len;
  }
  const total = s;
  const pts = [], ps = [];
  const put = (x, z, at) => { if (at >= d0 - 1e-6 && at <= d1 + 1e-6) { pts.push({ x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 }); ps.push(at); } };
  const at = (L, t) => [L.ax + L.ux * t, L.az + L.uz * t];
  for (let i = 0; i < legs.length; i++) {
    const L = legs[i];
    const cin = i > 0 ? Math.min(CORNER_CUT, L.len / 3) : 0;
    const cout = i + 1 < legs.length ? Math.min(CORNER_CUT, L.len / 3) : 0;
    const t1 = L.len - cout;
    for (let t = cin; t < t1 - 0.5; t += LINE_STEP) { const p = at(L, t); put(p[0], p[1], L.s + t); }
    const p1 = at(L, t1);
    put(p1[0], p1[1], L.s + t1);
    if (i + 1 < legs.length) {
      const N = legs[i + 1], cn = Math.min(CORNER_CUT, N.len / 3);
      const q = at(N, cn);
      // Where the two lane lines meet (the middle when they run on in line).
      const cross = L.ux * N.uz - L.uz * N.ux;
      let cx = (p1[0] + q[0]) / 2, cz = (p1[1] + q[1]) / 2;
      if (Math.abs(cross) > 0.15) {
        const k = ((N.ax - L.ax) * N.uz - (N.az - L.az) * N.ux) / cross;
        const ix = L.ax + L.ux * k, iz = L.az + L.uz * k;
        if (Math.hypot(ix - cx, iz - cz) < CORNER_CUT * 2) { cx = ix; cz = iz; }
      }
      for (let j = 1; j < 5; j++) {
        const u = j / 5, w0 = (1 - u) * (1 - u), w1 = 2 * u * (1 - u), w2 = u * u;
        put(w0 * p1[0] + w1 * cx + w2 * q[0], w0 * p1[1] + w1 * cz + w2 * q[1], L.s + t1 + (cout + cn) * u);
      }
    }
  }
  // The exact ends.
  if (pts.length && d1 < total && ps[ps.length - 1] < d1 - 0.5) {
    const p = pointAtPath(legs, d1);
    pts.push(p); ps.push(d1);
  }
  return { pts, ps, total };
}

function pointAtPath(legs, d) {
  for (const L of legs) {
    if (d <= L.s + L.len || L === legs[legs.length - 1]) {
      const t = Math.max(0, Math.min(L.len, d - L.s));
      return { x: Math.round((L.ax + L.ux * t) * 100) / 100, z: Math.round((L.az + L.uz * t) * 100) / 100 };
    }
  }
  return { x: 0, z: 0 };
}

/** The point and heading of a line at path meters `s`: { x, z, heading }. */
export function lineAt(line, s) {
  const { pts, ps } = line;
  let i = 1;
  while (i < pts.length - 1 && ps[i] < s) i++;
  const a = pts[i - 1], b = pts[i], span = ps[i] - ps[i - 1] || 1;
  const k = Math.max(0, Math.min(1, (s - ps[i - 1]) / span));
  return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, heading: Math.atan2(b.z - a.z, b.x - a.x) };
}

/** Line meters (arc length along its points) at path meters `s`. */
export function lineMeters(line, s) {
  const { pts, ps } = line;
  let arc = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    if (ps[i] >= s) {
      const span = ps[i] - ps[i - 1] || 1;
      return arc + seg * Math.max(0, Math.min(1, (s - ps[i - 1]) / span));
    }
    arc += seg;
  }
  return arc;
}

// Gates along the player's line from the grid to the finish: one at every
// turn (the middle of the corner), more so that no two are over GATE_GAP
// apart, the finish last. `must`: path meters that also get a gate (B4's
// checkpoints); their gate indexes are returned in `at`.
function makeGates(city, path, line, gridS, endS, must = []) {
  const want = [];
  let s = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = city.nodes[path[i]], b = city.nodes[path[i + 1]];
    s += Math.hypot(b.x - a.x, b.z - a.z);
    if (i + 2 >= path.length) break;
    const c = city.nodes[path[i + 2]];
    let turn = Math.atan2(c.z - b.z, c.x - b.x) - Math.atan2(b.z - a.z, b.x - a.x);
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    if (Math.abs(turn) > 0.5 && s > gridS + 20 && s < endS - 20) want.push(s);
  }
  for (const m of must) want.push(m);
  want.push(endS);
  want.sort((p, q) => p - q);
  const gates = [];
  let last = gridS;
  for (const w of want) {
    while (w - last > GATE_GAP) { last += Math.min(GATE_GAP, (w - last) / Math.ceil((w - last) / GATE_GAP)); gates.push(last); }
    if (w - last > 5 || w === endS) { gates.push(w); last = w; }
  }
  const at = must.map((m) => gates.reduce((bi, g, i) => (Math.abs(g - m) < Math.abs(gates[bi] - m) ? i : bi), 0));
  return { gates: gates.map((g) => { const p = lineAt(line, g); return { x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10, s: Math.round(g * 10) / 10 }; }), at };
}

// A path through `stops` (junction nodes), each leg the shortest legal drive
// on the streets named in `streets` (on the whole map when they do not join).
function joinPath(city, stops, streets) {
  const only = { nodes: city.nodes, edges: city.edges.filter((e) => streets.includes(e.name)) };
  const out = [];
  for (let i = 0; i + 1 < stops.length; i++) {
    let leg = drivePath(only, stops[i], stops[i + 1]);
    if (leg.length < 2) leg = drivePath(city, stops[i], stops[i + 1]);
    if (leg.length < 2) return null;
    for (let k = out.length ? 1 : 0; k < leg.length; k++) out.push(leg[k]);
  }
  return out;
}

function pathMeters(city, path) {
  let s = 0;
  for (let i = 1; i < path.length; i++) s += Math.hypot(city.nodes[path[i]].x - city.nodes[path[i - 1]].x, city.nodes[path[i]].z - city.nodes[path[i - 1]].z);
  return s;
}

/**
 * A race course: { path, grid: { x, z, heading, s }, gridS, endS, lines (one
 * per rival lane, and `player`), lanes, gates: [{ x, z, s }], at (checkpoint
 * gate indexes), meters (grid to finish) }. `lanes`: each rival's lane,
 * `playerLane`: the player's; `gridS`: path meters of the grid; `endS`: of
 * the finish (negative: from the path's end).
 */
function makeCourse(city, path, { lanes, playerLane = 0, gridS, endS, must = [] }) {
  const total = pathMeters(city, path);
  const end = endS < 0 ? total + endS : Math.min(total, endS);
  const player = laneLine(city, path, playerLane, 0, end);
  const lines = lanes.map((l) => laneLine(city, path, l, 0, end));
  const grid = lineAt(player, gridS);
  const g = makeGates(city, path, player, gridS, end, must);
  return {
    path, gridS, endS: end, lanes, playerLane, player, lines,
    grid: { x: Math.round(grid.x * 10) / 10, z: Math.round(grid.z * 10) / 10, heading: grid.heading, s: gridS },
    gates: g.gates, at: g.at, meters: Math.round(end - gridS),
  };
}

// ---- B1 Shakedown Lap: two laps of Washington and Collins, the last 300 m down Lincoln Road ----
// One lap: north on Washington from 16th to 17th, east on 17th, south on
// Collins to 16th, west on 16th. The second lap leaves Collins at Lincoln
// Road and finishes down the walking street to Washington.
export const B1_LAPS = 2;
export const B1_GRID_S = 60; // m after Washington at 15th (northbound), the grid
export const B1_LANES = [1, 0, 1]; // the rivals' lanes (the player's is 0): one beside, two behind
export const B1_SPEED = 13.6; // m/s the fastest rival averages
export const B1_SPREAD = [1, 0.97, 0.94]; // the three rivals' share of that
export const B1_MALL_END = 12; // m before Washington where the finish line crosses Lincoln Road
export function b1Course(city) {
  const W = 'Washington Avenue', C = 'Collins Avenue';
  const w15 = junction(city, W, '15th Street'), w16 = junction(city, W, '16th Street'), w17 = junction(city, W, '17th Street');
  const c17 = junction(city, C, '17th Street'), c16 = junction(city, C, '16th Street'), cl = mallNode(city, C);
  if ([w15, w16, w17, c17, c16, cl].some((n) => n < 0)) return null;
  // Lincoln Road from Collins to Washington: the walking street's own edges.
  const mall = mallPath(city, cl, w17, W);
  if (!mall) return null;
  const lap = [w16, w17, c17, c16, w16];
  const path = joinPath(city, [w15, ...lap, w17, c17, cl], [W, C, '16th Street', '17th Street']);
  if (!path) return null;
  for (let k = 1; k < mall.length; k++) path.push(mall[k]);
  const c = makeCourse(city, path, { lanes: B1_LANES, playerLane: 0, gridS: B1_GRID_S, endS: -B1_MALL_END });
  // The lap line: where the first lap ends (Washington at 16th the second time).
  let s = 0, seen = 0;
  for (let i = 1; i < path.length; i++) {
    s += Math.hypot(city.nodes[path[i]].x - city.nodes[path[i - 1]].x, city.nodes[path[i]].z - city.nodes[path[i - 1]].z);
    if (path[i] === w16 && ++seen === 2) break;
  }
  c.lapS = s;
  c.mallS = c.endS - pathMeters(city, mall) + B1_MALL_END;
  return c;
}
// The node where `street` meets Lincoln Road (a walking street: not a junction of sbjobs.js), or -1.
function mallNode(city, street) {
  for (const e of city.edges) {
    if (!e.ped || e.name !== 'Lincoln Road') continue;
    for (const n of [e.a, e.b]) if (city.edges.some((q) => !q.ped && q.name === street && (q.a === n || q.b === n))) return n;
  }
  return -1;
}
// The walking street from node `from` (on Collins) to the first node it shares with `street`.
function mallPath(city, from, near, street) {
  const out = [from];
  const seen = new Set([from]);
  let at = from;
  for (let k = 0; k < 12; k++) {
    let next = -1, bd = Infinity;
    for (const e of city.edges) {
      if (!e.ped || e.name !== 'Lincoln Road' || (e.a !== at && e.b !== at)) continue;
      const o = e.a === at ? e.b : e.a;
      if (seen.has(o)) continue;
      const d = Math.abs(city.nodes[o].x - city.nodes[near].x);
      if (d < bd) { bd = d; next = o; }
    }
    if (next < 0) return null;
    out.push(next); seen.add(next);
    at = next;
    if (city.edges.some((e) => !e.ped && e.name === street && (e.a === at || e.b === at))) return out;
  }
  return null;
}

// ---- B3 Midnight Mile: Ocean Drive, 14th to 5th, a sprint against three ----
export const B3_GRID_S = 40; // m after Ocean Drive at 14th: the grid (the rivals stand behind)
export const B3_LANES = [0, 0, 0]; // one lane: single file behind the player
export const B3_SPEED = 16.2;
export const B3_SPREAD = [1, 0.97, 0.94];
export const B3_LINE_BACK = 10; // m before Ocean Drive's last long block ends (at 5th Street): the speed line
export function b3Course(city) {
  const O = 'Ocean Drive';
  const o15 = junction(city, O, '15th Street'), o14 = junction(city, O, '14th Street'), o5 = junction(city, O, '5th Street');
  if (o14 < 0 || o5 < 0) return null;
  // Down Ocean Drive's own edges to its last node before 5th Street.
  const path = [o14];
  let at = o14;
  for (let k = 0; k < 40; k++) {
    const e = city.edges.find((q) => q.name === O && !q.ped && q.a === at && q.oneway);
    if (!e) break;
    path.push(e.b);
    at = e.b;
  }
  if (path.length < 4) return null;
  // The grid needs room behind it for three rows: start the path one node north when there is one.
  if (o15 >= 0) {
    const back = city.edges.find((q) => q.name === O && !q.ped && q.b === o14 && q.a !== path[1]);
    if (back) path.unshift(back.a);
  }
  const first = pathMeters(city, path.slice(0, path.indexOf(o14) + 1));
  // The speed line: before the short bends into 5th Street (the end of the last block over 30 m).
  let endS = 0, run = 0;
  for (let i = 1; i < path.length; i++) {
    const len = Math.hypot(city.nodes[path[i]].x - city.nodes[path[i - 1]].x, city.nodes[path[i]].z - city.nodes[path[i - 1]].z);
    run += len;
    if (len > 30) endS = run;
  }
  const c = makeCourse(city, path, { lanes: B3_LANES, playerLane: 0, gridS: first + B3_GRID_S, endS: endS - B3_LINE_BACK });
  // Every cross street on the way refills BOOST: path meters of each.
  c.crosses = [];
  let s = 0;
  for (let i = 1; i < path.length; i++) {
    s += Math.hypot(city.nodes[path[i]].x - city.nodes[path[i - 1]].x, city.nodes[path[i]].z - city.nodes[path[i - 1]].z);
    if (s <= c.gridS + 5 || s >= c.endS) continue;
    const n = path[i];
    if (city.edges.some((e) => (e.a === n || e.b === n) && e.name && e.name !== O && !e.ped)) c.crosses.push(Math.round(s * 10) / 10);
  }
  return c;
}

// ---- B4 Title Fight: 5th Street up Collins to the Grand Crescent against the champion ----
export const B4_GRID_S = 30; // m north of Collins at 5th
export const B4_LANES = [CURB_LANE]; // the champion keeps to the curb lane (open past the roadblock)
export const B4_SPEED = 19.5;
export const B4_SPREAD = [1];
export const B4_STARS = 2; // join at 17th
export const B4_CHECKS = ['5th Street', '17th Street', '30th Street']; // the three checkpoints
export const B4_BLOCK_BACK = 45; // m before 30th Street: the roadblock
export const B4_END_FRONT = 'Grand Crescent Hotel';
export function b4Course(city) {
  const C = 'Collins Avenue';
  const c5 = junction(city, C, '5th Street'), c17 = junction(city, C, '17th Street'), c30 = junction(city, C, '30th Street');
  const end = resolvePlace(city, { street: C, front: B4_END_FRONT });
  if (c5 < 0 || c17 < 0 || c30 < 0 || !end) return null;
  let fin = -1, bd = Infinity;
  for (const e of city.edges) {
    if (e.name !== C || e.ped) continue;
    for (const k of [e.a, e.b]) {
      const n = city.nodes[k], d = Math.hypot(n.x - end.x, n.z - end.z);
      if (d < bd && n.z < end.z) { bd = d; fin = k; }
    }
  }
  if (fin < 0) return null;
  const path = joinPath(city, [c5, c17, c30, fin], [C]);
  if (!path) return null;
  const cut = (n) => { let s = 0; for (let i = 1; i < path.length; i++) { s += Math.hypot(city.nodes[path[i]].x - city.nodes[path[i - 1]].x, city.nodes[path[i]].z - city.nodes[path[i - 1]].z); if (path[i] === n) return s; } return -1; };
  const s17 = cut(c17), s30 = cut(c30);
  // The finish: across the lane at the hotel (its lane point's path meters).
  const total = pathMeters(city, path);
  let endS = total - 1, ed = Infinity, s = 0;
  for (let i = 1; i < path.length; i++) {
    const a = city.nodes[path[i - 1]], b = city.nodes[path[i]], len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const t = Math.max(0, Math.min(len, ((end.x - a.x) * (b.x - a.x) + (end.z - a.z) * (b.z - a.z)) / len));
    const d = Math.hypot(a.x + (b.x - a.x) * t / len - end.x, a.z + (b.z - a.z) * t / len - end.z);
    if (d < ed) { ed = d; endS = s + t; }
    s += len;
  }
  const c = makeCourse(city, path, { lanes: B4_LANES, playerLane: 0, gridS: B4_GRID_S, endS: Math.min(endS, total - 1), must: [s17, s30] });
  c.checks = [c.gridS, s17, s30];
  // The roadblock: across the lanes left of the curb lane, B4_BLOCK_BACK m before 30th.
  const bs = s30 - B4_BLOCK_BACK;
  let acc = 0, bi = 0;
  for (let i = 1; i < path.length; i++) {
    const a = city.nodes[path[i - 1]], b = city.nodes[path[i]], len = Math.hypot(b.x - a.x, b.z - a.z);
    if (acc + len >= bs) { bi = i; break; }
    acc += len;
  }
  const e = edgeOf(city, path[bi - 1], path[bi]);
  const n = e ? Math.max(1, e.a === path[bi - 1] ? e.lanesF || 1 : e.lanesB || 1) : 1;
  const block = [];
  const a = city.nodes[path[bi - 1]], b = city.nodes[path[bi]], len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const ux = (b.x - a.x) / len, uz = (b.z - a.z) / len, t = bs - acc;
  for (let k = 0; k < n - 1; k++) {
    const o = laneOffset(e, path[bi - 1], k);
    block.push({ x: Math.round((a.x + ux * t - uz * o) * 10) / 10, z: Math.round((a.z + uz * t + ux * o) * 10) / 10, heading: Math.atan2(uz, ux) });
  }
  c.block = block;
  c.blockS = bs;
  return c;
}

// Rival times: the seconds rival k takes from path meters `fromS` of its line to the finish.
export function rivalTimeOf(course, k, speed, spread, pace, fromS) {
  const line = course.lines[k];
  const meters = lineMeters(line, line.ps[line.ps.length - 1]) - lineMeters(line, fromS);
  return rivalSeconds(meters, speed * spread[k], pace);
}

// ---- B2 Hot Wire: three marked cars to the lift in 6 minutes (4 before the package 14 balance pass) ----
export const B2_CLOCK = 360; // s for the three (a clock out keeps the cars already delivered). Package 14 balance: 240 left no room (the scripted run needs about 115 s a car, docs/seen/play-hour.json)
export const B2_DAMAGE = 0.5; // a car must reach the lift under half damage
export const B2_STARS = 2; // one star per theft, held at two
export const B2_LIFT_R = 9; // m: the lift's ring
export const B2_CARS = [
  { key: 'c1', spec: 'compact', color: 0x2f8f6a, at: { street: 'Washington Avenue', cross: '7th Street' } },
  { key: 'c2', spec: 'sedan', color: 0xd9c63a, at: { street: 'Washington Avenue', cross: '14th Street' } },
  // The third is driven round the block by an Anchors valet: jack it at a light.
  { key: 'c3', spec: 'sports', color: 0x8f2bd6, at: { street: 'Collins Avenue', cross: '12th Street' }, moving: true },
];
export const B2_WRECK_LINE = 'Car wrecked. It is back';
export const B2_DAMAGE_LINE = 'Too damaged. Pip says no';

/**
 * B2's places: { lift: { x, z }, cars: [{ key, spec, color, x, z, heading,
 * moving, edge, from, d }] }: a parked car stands in the curb spot nearest
 * its place (else in the lane); the moving one starts in the lane.
 */
export function b2Places(city) {
  const lift = resolvePlace(city, { street: 'Washington Avenue', front: LIFT });
  if (!lift) return null;
  const cars = [];
  for (const c of B2_CARS) {
    const p = resolvePlace(city, c.at);
    if (!p) return null;
    const car = { key: c.key, spec: c.spec, color: c.color, x: p.x, z: p.z, heading: p.heading, moving: !!c.moving, edge: -1, from: -1, d: 0 };
    if (!c.moving) {
      let best = null, bd = 60 * 60;
      for (const s of city.parkingSpots || []) {
        if (!s || s.lot) continue;
        const d = (s.x - p.x) * (s.x - p.x) + (s.z - p.z) * (s.z - p.z);
        if (d < bd && Math.hypot(s.x - lift.x, s.z - lift.z) > 40) { bd = d; best = s; }
      }
      if (best) { car.x = best.x; car.z = best.z; car.heading = Number.isFinite(best.heading) ? best.heading : p.heading; }
    } else {
      // The lane the valet drives in (for the crew driver).
      let be = null, bd = Infinity, bt = 0;
      for (const e of city.edges) {
        if (e.name !== c.at.street || e.ped) continue;
        const a = city.nodes[e.a], b = city.nodes[e.b], len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const t = Math.max(0, Math.min(len, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / len));
        const d = Math.hypot(a.x + (b.x - a.x) * t / len - p.x, a.z + (b.z - a.z) * t / len - p.z);
        if (d < bd) { bd = d; be = e; bt = t; }
      }
      if (be) {
        const a = city.nodes[be.a], b = city.nodes[be.b];
        const fwd = Math.cos(p.heading) * (b.x - a.x) + Math.sin(p.heading) * (b.z - a.z) >= 0;
        car.edge = be.id; car.from = fwd ? be.a : be.b; car.d = fwd ? bt : be.length - bt;
      }
    }
    car.x = Math.round(car.x * 10) / 10; car.z = Math.round(car.z * 10) / 10;
    cars.push(car);
  }
  return { lift: { x: lift.x, z: lift.z, heading: lift.heading }, cars };
}

// ---- the stages each mission runs (runner kinds of core/mission.js) ----
const raceStage = (key, text, course, gates, extra) => ({ key, kind: 'race', text, countdown: COUNTDOWN, craft: true, checkpoint: true, gates, ...extra });

export function b1Stages(course) {
  if (!course) return null;
  const g = course.grid;
  return [
    { key: 'board', kind: 'board', text: 'Get in Pip\'s muscle car', vehicle: 'muscle', checkpoint: true },
    raceStage('race', 'Two laps. Finish first', course, [0, course.gates.length], { vehicle: 'muscle', pose: { x: g.x, z: g.z, heading: g.heading } }),
  ];
}
export function b2Stages(places) {
  if (!places) return null;
  const out = [];
  const names = ['Steal the green compact', 'Steal the yellow sedan', 'Jack the valet\'s car'];
  places.cars.forEach((c, i) => {
    out.push({ key: 'take' + i, kind: 'board', text: names[i], checkpoint: true });
    out.push({ key: 'drop' + i, kind: 'deliver', text: 'Bring it to Pip\'s lift', x: places.lift.x, z: places.lift.z, r: B2_LIFT_R, stop: true, maxDamage: B2_DAMAGE, craft: true });
  });
  return out;
}
export function b3Stages(course) {
  if (!course) return null;
  const g = course.grid;
  return [
    { key: 'board', kind: 'board', text: 'Get in a car', vehicle: 'car', checkpoint: true },
    raceStage('race', 'Through the speed line first', course, [0, course.gates.length], { vehicle: 'car', pose: { x: g.x, z: g.z, heading: g.heading } }),
  ];
}
export function b4Stages(course) {
  if (!course) return null;
  const out = [{ key: 'board', kind: 'board', text: 'Get in a car', vehicle: 'car', checkpoint: true }];
  const texts = ['Beat him to 17th Street', 'Beat him to 30th Street', 'Beat him to the Grand Crescent'];
  for (let k = 0; k < 3; k++) {
    const from = k === 0 ? 0 : course.at[k - 1] + 1, to = k < 2 ? course.at[k] + 1 : course.gates.length;
    const p = k === 0 ? course.grid : course.gates[course.at[k - 1]];
    const h = k === 0 ? course.grid.heading : lineAt(course.player, course.checks[k]).heading;
    out.push(raceStage('leg' + k, texts[k], course, [from, to], { vehicle: 'car', countdown: k === 0 ? COUNTDOWN : 0, pose: { x: p.x, z: p.z, heading: h }, leg: k }));
  }
  return out;
}

/** Every line of the chain (for the length test). */
export function pinksLines() {
  const out = Object.values(PIP);
  out.push(B2_WRECK_LINE, B2_DAMAGE_LINE, 'Get in Pip\'s muscle car', 'Two laps. Finish first', 'Steal the green compact', 'Steal the yellow sedan', 'Jack the valet\'s car', 'Bring it to Pip\'s lift',
    'Get in a car', 'Through the speed line first', 'Beat him to 17th Street', 'Beat him to 30th Street', 'Beat him to the Grand Crescent', 'Rival won', 'The champion won', 'Out of time');
  return out;
}
