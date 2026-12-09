// Weapon wheel maths. Pure: no DOM, no three.js. touch.js draws it.
// Hold SWAP about a quarter of a second, drag to a slice, lift to choose.
// Slice 0 is straight up; slices run clockwise. Screen y points down.

export const HOLD_MS = 250; // a press this long (or longer) is a hold, not a tap
export const DEAD_PX = 24; // inside this radius: no change
export const RING_PX = 108; // drawn outer radius of the ring
export const CANCEL_PX = 128; // dragged farther than this: lifting cancels
export const WHEEL_KEEP = -1; // dead zone
export const WHEEL_CANCEL = -2; // past the outer ring

// Tap or hold, from how long the finger has been down (ms).
export const isHold = (ms) => ms >= HOLD_MS;

// Slice for a drag offset (dx, dy) from the ring center, n slices.
// Returns 0..n-1, WHEEL_KEEP in the dead zone, WHEEL_CANCEL past the ring.
export function wheelIndex(dx, dy, n, dead = DEAD_PX, cancel = CANCEL_PX) {
  if (!(n > 0) || !Number.isFinite(dx) || !Number.isFinite(dy)) return WHEEL_KEEP;
  const d2 = dx * dx + dy * dy;
  if (d2 <= dead * dead) return WHEEL_KEEP;
  if (d2 > cancel * cancel) return WHEEL_CANCEL;
  const step = (Math.PI * 2) / n;
  let a = Math.atan2(dx, -dy); // 0 = up, clockwise positive
  if (a < 0) a += Math.PI * 2;
  return Math.floor((a + step / 2) / step) % n;
}

// Place the ring: wanted center (cx, cy), radius r, screen w x h, and
// rectangles to keep clear of (FIRE, pause): { l, t, r, b } each.
// Writes the result into out.x / out.y and returns out.
export function placeWheel(cx, cy, r, w, h, rects, out, margin = 6) {
  const lim = r + margin;
  const fit = () => {
    out.x = w > 2 * lim ? Math.min(w - lim, Math.max(lim, out.x)) : w / 2;
    out.y = h > 2 * lim ? Math.min(h - lim, Math.max(lim, out.y)) : h / 2;
  };
  out.x = cx;
  out.y = cy;
  fit();
  for (let i = 0; i < rects.length; i++) {
    const q = rects[i];
    const nx = Math.min(q.r, Math.max(q.l, out.x));
    const ny = Math.min(q.b, Math.max(q.t, out.y));
    const dx = out.x - nx, dy = out.y - ny;
    if (dx * dx + dy * dy >= lim * lim) continue;
    // Slide sideways, away from the rectangle, until the circle clears it.
    const hx = Math.sqrt(Math.max(0, lim * lim - dy * dy));
    out.x = out.x < (q.l + q.r) / 2 ? q.l - hx : q.r + hx;
  }
  fit();
  return out;
}

// ---------------------------------------------------------------------------
// Touch steering maths for the wheel style (0.10.1, docs/UI.md "Steering
// styles"). Pure: no DOM. The wheel is a RELATIVE control: the input is built
// from how the thumb moves after it touches down, never from where it is, so
// touching down anywhere gives no steer. Each move adds the larger of two
// measures of that move:
//   - horizontal travel: DRAG_FULL_PX of travel is full input at sensitivity 1
//     (80 px since task PLANTED: 55 px made the wheel loose, a thumb's own
//     tremor was a tenth of the travel);
//   - rotation about the drawn wheel's center (outside ROT_CORE_PX of it):
//     ROT_FULL_DEG of rotation is full input.
// Rotation only counts when it turns the same way as the horizontal travel,
// or when the move is mostly up or down (dragging down the right side of the
// wheel turns right). A thumb below the center that slides right therefore
// steers right, never left, and crossing the center never jumps. The sum is
// held within full input plus WHEEL_SLACK (task GRIP: travel past the stop
// is not stored, so turning back answers at once, and after a full-lock
// swerve the thumb's center is the wheel's center again within a tenth of
// the travel); the steer is that sum clamped to full input.
// ---------------------------------------------------------------------------
//
// Turning the wheel (owner, phone play: "you could turn all you want, but
// the vehicle keeps going forward"). The rule above made a real turn of the
// wheel in its lower half cancel itself: clockwise there the thumb moves
// left, so the horizontal travel won and steered left or not at all, and a
// thumb circling near the hub (inside ROT_CORE_PX) only had its small
// horizontal travel. A thumb that is going round the wheel is now read as a
// rotation wherever it is: its own path curls (over its last CURL_SAMPLES
// samples, CURL_STEP_PX apart, the second half's direction turns from the
// first's) the same way, and by at least CURL_SHARE of the rotation, as its
// angle about the center; a reading must hold CURL_CONFIRM samples. A
// straight slide has no curl, so it is read as horizontal travel as before
// (below the center a slide right still steers right). Near the hub, from
// ROT_HUB_PX out, a curling thumb counts its rotation too. Until the curl
// is read (about 40 px of path) a stroke steers by the plain rule, so the
// low half of a turn can start the wrong way; a turn read within REREAD_PX
// of the stroke's start then re-reads the stroke as the rotation it was.
export const DRAG_FULL_PX = 80;
export const WHEEL_SLACK = 0.1; // share of full travel held past the stop
export const ROT_FULL_DEG = 34;
export const ROT_CORE_PX = 40;
export const ROT_H_CAP = 2; // a sideways slide's rotation counts at most this many times its travel
export const ROT_HUB_PX = 12; // inside this no rotation is measured at all
export const CURL_STEP_PX = 6; // the thumb's path is sampled this far apart
export const CURL_SAMPLES = 7; // samples over which the curl is read (the first half's direction against the second's)
export const CURL_MIN_DEG = 9; // curl over those samples that marks a turn of the wheel
export const CURL_MAX_DEG = 100; // more is a reversal, not a turn
export const CURL_SHARE = 0.25; // curl over the rotation about the center (a circle about it is 0.5, a straight slide 0)
export const CURL_CONFIRM = 2; // samples in a row a reading must hold before it counts
export const REREAD_PX = 64; // a curl seen this early re-reads the stroke as a rotation
export const WHEEL_SHOW_DEG = 100; // the drawn wheel's angle at full input

const sens = (s) => (Number.isFinite(s) ? Math.max(0.5, Math.min(1.5, s)) : 1);
const clamp1 = (v) => (v > 1 ? 1 : v < -1 ? -1 : v);

// The steering change of one move: horizontal travel dx (px, right +), the
// rotation about the wheel center rotDeg (clockwise +), the vertical travel
// dy (px), at a sensitivity. In -2..2 (the caller clamps the sum).
// `turning` (-1, 0 or 1): the thumb is going round the wheel that way (its
// path curls with the rotation); then a rotation the same way leads.
export function dragSteer(dx, rotDeg, dy = 0, sensitivity = 1, turning = 0) {
  const s = sens(sensitivity);
  const h = (+dx || 0) * s / DRAG_FULL_PX;
  const r = (+rotDeg || 0) * s / ROT_FULL_DEG;
  if (turning !== 0 && r !== 0 && (r > 0) === (turning > 0)) return r;
  if (Math.abs(r) > Math.abs(h)) {
    const agree = h !== 0 && (r > 0) === (h > 0);
    const vertical = Math.abs(dx) * 2 <= Math.abs(dy);
    if (vertical) return r;
    // A mostly sideways slide close to the hub turns a lot of angle for a
    // little travel: it counts at most ROT_H_CAP times its travel (the
    // touch test, left-handed at 748x360: 0.37 of full lock per 10 px).
    if (agree) return Math.abs(r) > ROT_H_CAP * Math.abs(h) ? ROT_H_CAP * h : r;
  }
  return h;
}

// Shortest signed difference of two angles (radians).
function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// One tracker per steering finger. Allocation free after creation.
export function createDragSteer() {
  const lim = 1 + WHEEL_SLACK;
  const N = CURL_SAMPLES;
  // The thumb's path sampled every CURL_STEP_PX (a ring, oldest at `head`)
  // and the rotation about the center between each sample and the next.
  const px = new Float64Array(N), py = new Float64Array(N), rs = new Float64Array(N);
  const t = {
    x: 0, y: 0, cx: 0, cy: 0, last: 0, have: false, raw: 0, acc: 0, active: false,
    // Curl: samples held, the ring's head, the rotation since the newest
    // sample, the turn read (-1, 0, 1), the last candidate and how many
    // samples in a row it has been seen.
    n: 0, head: 0, rNow: 0, turning: 0, cand: 0, seen: 0,
    // The stroke since the turn reading last changed: the steer then, the
    // rotation since (steer units) and the path length since; whether the
    // last point was outside the core.
    segAcc: 0, segR: 0, segLen: 0, outer: false,
    // Finger down at (x, y); the drawn wheel's center is (cx, cy). No steer yet.
    down(x, y, cx, cy) {
      t.x = x; t.y = y; t.cx = cx; t.cy = cy;
      t.raw = 0; t.acc = 0; t.active = true;
      t.have = t.angle(x, y);
      t.n = 0; t.head = 0; t.rNow = 0; t.turning = 0; t.cand = 0; t.seen = 0;
      t.segAcc = 0; t.segR = 0; t.segLen = 0;
      t.outer = (x - cx) * (x - cx) + (y - cy) * (y - cy) >= ROT_CORE_PX * ROT_CORE_PX;
      t.sample(x, y);
      return 0;
    },
    // Angle of (x, y) about the center into t.last; false inside the hub.
    angle(x, y) {
      const dx = x - t.cx, dy = y - t.cy;
      if (dx * dx + dy * dy < ROT_HUB_PX * ROT_HUB_PX) return false;
      t.last = Math.atan2(dy, dx); // screen y grows down: clockwise is +
      return true;
    },
    // The finger moved to (x, y): returns the raw steer -1..1.
    move(x, y, sensitivity = 1) {
      if (!t.active) return 0;
      const prev = t.last, had = t.have;
      t.have = t.angle(x, y);
      const ox = x - t.cx, oy = y - t.cy;
      const wasOuter = t.outer;
      t.outer = ox * ox + oy * oy >= ROT_CORE_PX * ROT_CORE_PX;
      const rotAll = had && t.have ? angDiff(t.last, prev) * 180 / Math.PI : 0;
      t.rNow += rotAll;
      t.segR += rotAll * sens(sensitivity) / ROT_FULL_DEG;
      const mx = x - t.x, my = y - t.y;
      t.segLen += Math.sqrt(mx * mx + my * my);
      // The plain rule measures a rotation only between two points outside
      // the core; a thumb going round counts it from the hub out.
      const rot = (t.outer && wasOuter) || t.turning !== 0 ? rotAll : 0;
      const a = t.acc + dragSteer(mx, rot, my, sensitivity, t.turning);
      t.acc = a > lim ? lim : a < -lim ? -lim : a;
      // A sample every CURL_STEP_PX of path (0.9 of its square: a move of exactly the
      // step along an arc is a hair shorter as a chord).
      const n = t.newest(), sx = x - px[n], sy = y - py[n];
      if (sx * sx + sy * sy >= 0.9 * CURL_STEP_PX * CURL_STEP_PX) t.sample(x, y);
      t.raw = clamp1(t.acc);
      t.x = x; t.y = y;
      return t.raw;
    },
    newest: () => (t.head + t.n - 1) % N,
    // A new path sample: read the curl over the ring (the direction of its
    // second half against its first) against the rotation about the center
    // over the same stretch.
    sample(x, y) {
      let i;
      if (t.n < N) { i = (t.head + t.n) % N; t.n++; } else { i = t.head; t.head = (t.head + 1) % N; }
      px[i] = x; py[i] = y; rs[i] = t.rNow; t.rNow = 0;
      if (t.n < N) return;
      const i0 = t.head, im = (t.head + (N >> 1)) % N, i1 = (t.head + N - 1) % N;
      const ax = px[im] - px[i0], ay = py[im] - py[i0], bx = px[i1] - px[im], by = py[i1] - py[im];
      let cand = 0;
      const half = CURL_STEP_PX * (N >> 1) * 0.6; // each half must go somewhere (no back and forth)
      if (ax * ax + ay * ay >= half * half && bx * bx + by * by >= half * half) {
        const curl = angDiff(Math.atan2(by, bx), Math.atan2(ay, ax)) * 180 / Math.PI;
        let rw = 0;
        for (let k = 1; k < N; k++) rw += rs[(t.head + k) % N];
        const ac = curl < 0 ? -curl : curl, ar = rw < 0 ? -rw : rw;
        if (ac >= CURL_MIN_DEG && ac < CURL_MAX_DEG && ar > 0 && (curl > 0) === (rw > 0) && ac >= CURL_SHARE * ar) cand = curl > 0 ? 1 : -1;
      }
      t.seen = cand === t.cand ? t.seen + 1 : 1;
      t.cand = cand;
      if (t.seen < CURL_CONFIRM || cand === t.turning) return;
      // Seen early in the stroke: the stroke so far was this turn of the wheel.
      if (cand !== 0 && t.segLen <= REREAD_PX && t.segR !== 0 && (t.segR > 0) === (cand > 0)) {
        const b = t.segAcc + t.segR;
        t.acc = b > lim ? lim : b < -lim ? -lim : b;
      }
      t.turning = cand;
      t.segAcc = t.acc; t.segR = 0; t.segLen = 0;
    },
    up() { t.active = false; t.have = false; t.raw = 0; t.acc = 0; t.turning = 0; t.n = 0; return 0; },
  };
  return t;
}

// Weapons the drive-by can use (a car or boat): the ones marked driveBy.
export function driveWeapons(weapons, ids, out = []) {
  out.length = 0;
  for (let i = 0; i < ids.length; i++) if (weapons[ids[i]] && weapons[ids[i]].driveBy) out.push(ids[i]);
  return out;
}

// The next weapon in a list after `cur` (wraps; the first when cur is not in it).
export function nextInList(list, cur) {
  if (!list.length) return null;
  const i = list.indexOf(cur);
  return list[(i + 1) % list.length];
}
