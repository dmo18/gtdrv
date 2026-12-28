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
// Touch steering maths for the wheel style. Pure: no DOM. The wheel is a
// RELATIVE control: the steer is built from how the thumb moves after it
// touches down, never from where it is, so touching down gives no steer.
//
// One rule, no guessing (owner 2026-12-28: "the car either turns really really
// fast so you can't really control it or it turns slow ... like the steering
// motor is broken"). Until then each move added the larger of its sideways
// travel and its rotation about the drawn wheel's center, with a learned guess
// of whether the player turns the wheel or slides across it. Measured: the same
// 30 px move gave 0.05 to 0.98 of full input by where the thumb landed and what
// had been guessed, and in the lower half it could steer the wrong way. Now a
// move counts in exactly one way, set by `mode`:
//   - WHEEL_TURN: the thumb's travel ALONG the circle about the wheel's center
//     (clockwise is right). Travel, not angle: DRAG_FULL_PX along the circle is
//     full input at any distance from the center, on the rim, near the hub or
//     outside the drawn wheel. Travel toward or away from the center is nothing.
//     Inside ROT_HUB_PX of the center the direction of "along the circle" is
//     not defined: a thumb on the hub counts its sideways travel (as on the top
//     of the wheel), blending into the travel round the center by ROT_CORE_PX.
//   - WHEEL_SLIDE: the thumb's sideways travel, wherever it is. DRAG_FULL_PX is
//     full input.
// There is no state beyond the steer itself: the same move from the same place
// always gives the same steer. The sum is held within full input plus
// WHEEL_SLACK (travel past the stop is not stored, so turning back answers at
// once); the steer is that sum clamped to full input.
// Owner 2026-12-27: "The steering ratio needs to be at least 50% harder meaning when I turn it should turn a
// lot more", then, 19:55 UTC, "Make it 30% more, not 50": 61 px of travel is full input (it was 80).
export const DRAG_FULL_PX = 61;
export const WHEEL_SLACK = 0.1; // share of full travel held past the stop
export const ROT_CORE_PX = 28; // from here out all of the travel along the circle counts
export const ROT_HUB_PX = 12; // inside this the sideways travel counts (the direction round the center is not defined)
export const WHEEL_SHOW_DEG = 100; // the drawn wheel's angle at full input
export const WHEEL_TURN = 'turn', WHEEL_SLIDE = 'slide';
export const WHEEL_MODES = [WHEEL_TURN, WHEEL_SLIDE];

const sens = (s) => (Number.isFinite(s) ? Math.max(0.5, Math.min(1.5, s)) : 1);
const clamp1 = (x) => (x > 1 ? 1 : x < -1 ? -1 : x);

/**
 * The steer one move adds. (ox, oy): the middle of the move from the wheel's
 * center; (mx, my): the move. Screen y grows down, so clockwise is positive.
 */
export function dragSteer(mode, ox, oy, mx, my, sensitivity = 1) {
  const k = sens(sensitivity) / DRAG_FULL_PX;
  if (mode === WHEEL_SLIDE) return mx * k;
  const r = Math.sqrt(ox * ox + oy * oy);
  if (r <= ROT_HUB_PX) return mx * k;
  const along = (my * ox - mx * oy) / r;
  if (r >= ROT_CORE_PX) return along * k;
  const w = (r - ROT_HUB_PX) / (ROT_CORE_PX - ROT_HUB_PX);
  return (w * along + (1 - w) * mx) * k;
}

/**
 * The stateful tracker over dragSteer for one steering finger: down(), move()
 * and up() return the raw steer -1..1 (0 at touch-down and after lift).
 * `mode` may be set at any time (the Settings choice); `stats` counts strokes
 * for the feedback report.
 */
export function createDragSteer(mode = WHEEL_TURN) {
  const lim = 1 + WHEEL_SLACK;
  const t = {
    mode, x: 0, y: 0, cx: 0, cy: 0, raw: 0, acc: 0, active: false,
    // For the feedback report: strokes, and how many began below the wheel's center.
    stats: { strokes: 0, low: 0 },
    // Finger down at (x, y); the drawn wheel's center is (cx, cy). No steer yet.
    down(x, y, cx, cy) {
      t.x = x; t.y = y; t.cx = cx; t.cy = cy;
      t.raw = 0; t.acc = 0; t.active = true;
      t.stats.strokes++;
      if (y > cy) t.stats.low++;
      return 0;
    },
    // The finger moved to (x, y): returns the raw steer -1..1.
    move(x, y, sensitivity = 1) {
      if (!t.active) return 0;
      const mx = x - t.x, my = y - t.y;
      const a = t.acc + dragSteer(t.mode, (x + t.x) / 2 - t.cx, (y + t.y) / 2 - t.cy, mx, my, sensitivity);
      t.acc = a > lim ? lim : a < -lim ? -lim : a;
      t.raw = clamp1(t.acc);
      t.x = x; t.y = y;
      return t.raw;
    },
    up() {
      t.active = false; t.raw = 0; t.acc = 0;
      return 0;
    },
    /** Forget the counts (tests). */
    reset() { t.stats.strokes = 0; t.stats.low = 0; },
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
