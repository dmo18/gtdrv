// On-road GPS guidance: where the route's dots and arrows go on the street
// (the line on the minimap, drawn on the road itself). Pure: no three.js,
// no DOM, no allocation per call.
//
// Marks sit every STEP m along the route polyline (src/core/route.js, lane 0
// of each edge: the lane the car drives in), anchored to the route itself
// (mark k is at k * STEP m from the route's start), so they stay put on the
// asphalt as the car drives over them instead of sliding along with it.
// Every CHEVRON_EVERY-th mark is an arrow (a chevron pointing along the
// route), the rest are dots. The marks run from START m ahead of the car to
// AHEAD m ahead, or the route's end, whichever is nearer; the far ones grow
// in over FADE_FAR m so a new one never pops in at full size.
//
// Before each turn in the window a big painted turn arrow lies in the lane,
// TURN_BACK m before the junction (a right, left, bear, sharp or U-turn
// shape, from the route's own turn list), so the turn is told on the street
// as the car heads toward it; the dots give way around it.
//
// layoutRoadRoute only does the work when the first mark or the route
// changes (about every STEP m driven), and returns whether it did.

export const STEP = 3; // m between marks
export const AHEAD = 120; // m of route shown ahead of the car
export const START = 4; // m ahead of the car where the marks begin (under the hood before that)
export const CHEVRON_EVERY = 4; // every 4th mark is an arrow, the rest dots
export const FADE_FAR = 30; // the last m of the window grow in from nothing
export const FADE_NEAR = 4; // the first m shrink out under the car
export const LIFT = 0.04; // m over the ground (with a polygon offset: no flicker on the asphalt)
export const MAX_MARKS = Math.ceil(AHEAD / STEP) + 2;

export const KIND_DOT = 0, KIND_ARROW = 1;

// Turn arrows: TURN_BACK m before the junction's center (clear of the crossing),
// the dots left out from TURN_CLEAR_BACK m behind it to TURN_CLEAR_AHEAD m past it.
export const TURN_BACK = 16;
export const TURN_CLEAR_BACK = 8, TURN_CLEAR_AHEAD = 3.5; // the arrow runs 6.25 m back from its center (render/routearrows.js)
export const MAX_TURN_MARKS = 3;
// Turn arrow shapes (render/routearrows.js builds one each).
export const TURN_SHAPES = ['right', 'left', 'slight-right', 'slight-left', 'sharp-right', 'sharp-left', 'uturn-right', 'uturn-left'];
// The shape for a route turn (core/route.js turns[]): -1 for none (depart, arrive).
export function turnShape(kind, angle) {
  const r = angle > 0; // positive: right
  switch (kind) {
    case 'right': return 0;
    case 'left': return 1;
    case 'slight-right': return 2;
    case 'slight-left': return 3;
    case 'sharp-right': return 4;
    case 'sharp-left': return 5;
    case 'uturn': return r ? 6 : 7;
    case 'merge': case 'exit': return r ? 2 : 3;
    default: return -1;
  }
}

export function createRoadRouteLayout(max = MAX_MARKS) {
  return {
    max, count: 0,
    x: new Float32Array(max), y: new Float32Array(max), z: new Float32Array(max),
    yaw: new Float32Array(max), // heading (0 faces +x, grows toward +z), the direction of travel
    scale: new Float32Array(max), // 0..1, the fade at both ends
    kind: new Uint8Array(max),
    // The turn arrows: same fields, shape an index in TURN_SHAPES.
    turnCount: 0,
    tx: new Float32Array(MAX_TURN_MARKS), ty: new Float32Array(MAX_TURN_MARKS), tz: new Float32Array(MAX_TURN_MARKS),
    tyaw: new Float32Array(MAX_TURN_MARKS), tscale: new Float32Array(MAX_TURN_MARKS), tshape: new Uint8Array(MAX_TURN_MARKS),
    ts: new Float32Array(MAX_TURN_MARKS), // where each sits along the route (m)
    // What the current layout was made for: a change of either lays it out again.
    k0: -1, rev: -1, n: -1,
    layouts: 0, // times laid out (tests, stats)
  };
}

// Empty the layout (route gone, setting off): the next call lays it out again.
export function clearRoadRoute(out) {
  out.count = 0; out.turnCount = 0; out.k0 = -1; out.rev = -1; out.n = -1;
}

// Size at distance d ahead of the car: grows in over the far FADE_FAR m, shrinks out near START.
function fadeAt(d) {
  let f = 1;
  if (d < START + FADE_NEAR) f = (d - START) / FADE_NEAR + 0.25;
  const far = AHEAD - d;
  if (far < FADE_FAR) f = Math.min(f, far / FADE_FAR);
  return f < 0.05 ? 0.05 : f > 1 ? 1 : f;
}

// The point s m along the route, from segment hint i (it walks either way):
// writes P[0] (x) and P[1] (z), returns the segment index. A typed scratch:
// doubles in an object's fields are boxed, a write could allocate.
const P = new Float64Array(2);
function pointAt(route, s, i) {
  const C = route.cum, n = route.n;
  if (i < 0) i = 0;
  if (i > n - 2) i = n - 2;
  while (i < n - 2 && C[i + 1] < s) i++;
  while (i > 0 && C[i] > s) i--;
  const L = C[i + 1] - C[i];
  let t = L > 1e-6 ? (s - C[i]) / L : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  P[0] = route.x[i] + (route.x[i + 1] - route.x[i]) * t;
  P[1] = route.z[i] + (route.z[i + 1] - route.z[i]) * t;
  return i;
}

// Lay out the marks for a route and the car's distance along it (the
// tracker's `along`, m from the route's start). groundAt(x, z) gives the
// surface height (null: flat ground at 0). seg: the tracker's segment, a
// hint for the walk; turn0: the tracker's next turn (a hint, 0 searches from
// the start). Returns true when the marks changed.
export function layoutRoadRoute(route, along, seg, out, groundAt, turn0 = 0) {
  if (!route || !route.ok || route.n < 2) {
    if (out.count === 0 && out.k0 === -1) return false;
    clearRoadRoute(out);
    return true;
  }
  const total = route.cum[route.n - 1];
  const a = along > 0 ? along : 0;
  const k0 = Math.ceil((a + START) / STEP);
  if (k0 === out.k0 && route.rev === out.rev && route.n === out.n) return false;
  out.k0 = k0; out.rev = route.rev; out.n = route.n;
  out.layouts++;
  const end = Math.min(a + AHEAD, total - 1); // the last meter or so is the arrival spot itself
  let i = seg | 0, c = 0;
  // Turn arrows first: the dots give way around them.
  let tc = 0;
  const T = route.turns, nT = route.turnCount | 0;
  let j = (turn0 | 0) - 1;
  if (j < 0) j = 0;
  for (; j < nT && tc < MAX_TURN_MARKS; j++) {
    const t = T[j];
    if (t.at - TURN_BACK > end) break;
    const shape = turnShape(t.kind, t.angle);
    if (shape < 0) continue;
    // TURN_BACK m before the junction, but never back past the turn before it (a
    // quick right then left: each arrow on its own stretch) or the route's start.
    let s = t.at - TURN_BACK;
    const prevAt = j > 0 ? T[j - 1].at : 0;
    if (s < prevAt + TURN_CLEAR_BACK + 2) s = (prevAt + t.at) / 2;
    if (s < a + 1 || s > end) continue; // under or behind the car, or past the window
    i = pointAt(route, s - 1.5, i);
    const bx = P[0], bz = P[1];
    i = pointAt(route, s + 1.5, i);
    const fx = P[0], fz = P[1];
    i = pointAt(route, s, i);
    const x = P[0], z = P[1];
    out.tx[tc] = x; out.tz[tc] = z;
    out.ty[tc] = (groundAt ? groundAt(x, z) || 0 : 0) + LIFT;
    out.tyaw[tc] = Math.atan2(fz - bz, fx - bx);
    const far = (AHEAD - (s - a)) / FADE_FAR; // grows in far off; stays full size up to the car
    out.tscale[tc] = far < 0.05 ? 0.05 : far > 1 ? 1 : far;
    out.tshape[tc] = shape;
    out.ts[tc] = s;
    tc++;
  }
  out.turnCount = tc;
  i = seg | 0;
  let tk = 0; // the next turn arrow to keep the dots clear of
  for (let k = k0; c < out.max; k++) {
    const s = k * STEP;
    if (s > end) break;
    while (tk < tc && s > out.ts[tk] + TURN_CLEAR_AHEAD) tk++;
    if (tk < tc && s >= out.ts[tk] - TURN_CLEAR_BACK) continue;
    // Direction: across the mark (1.5 m either side), smooth through a bend.
    i = pointAt(route, s - 1.5, i);
    const bx = P[0], bz = P[1];
    i = pointAt(route, s + 1.5, i);
    const fx = P[0], fz = P[1];
    i = pointAt(route, s, i);
    const x = P[0], z = P[1];
    out.x[c] = x; out.z[c] = z;
    out.y[c] = (groundAt ? groundAt(x, z) || 0 : 0) + LIFT;
    out.yaw[c] = Math.atan2(fz - bz, fx - bx);
    out.scale[c] = fadeAt(s - a);
    out.kind[c] = k % CHEVRON_EVERY === 0 ? KIND_ARROW : KIND_DOT;
    c++;
  }
  out.count = c;
  return true;
}
