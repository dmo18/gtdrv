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

export function createRoadRouteLayout(max = MAX_MARKS) {
  return {
    max, count: 0,
    x: new Float32Array(max), y: new Float32Array(max), z: new Float32Array(max),
    yaw: new Float32Array(max), // heading (0 faces +x, grows toward +z), the direction of travel
    scale: new Float32Array(max), // 0..1, the fade at both ends
    kind: new Uint8Array(max),
    // What the current layout was made for: a change of either lays it out again.
    k0: -1, rev: -1, n: -1,
    layouts: 0, // times laid out (tests, stats)
  };
}

// Empty the layout (route gone, setting off): the next call lays it out again.
export function clearRoadRoute(out) {
  out.count = 0; out.k0 = -1; out.rev = -1; out.n = -1;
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
// hint for the walk. Returns true when the marks changed.
export function layoutRoadRoute(route, along, seg, out, groundAt) {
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
  for (let k = k0; c < out.max; k++) {
    const s = k * STEP;
    if (s > end) break;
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
    const d = s - a; // ahead of the car
    let f = 1;
    if (d < START + FADE_NEAR) f = (d - START) / FADE_NEAR + 0.25;
    const far = AHEAD - d;
    if (far < FADE_FAR) f = Math.min(f, far / FADE_FAR);
    out.scale[c] = f < 0.05 ? 0.05 : f > 1 ? 1 : f;
    out.kind[c] = k % CHEVRON_EVERY === 0 ? KIND_ARROW : KIND_DOT;
    c++;
  }
  out.count = c;
  return true;
}
