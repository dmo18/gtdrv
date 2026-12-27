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
//     (61 px since the owner's 2026-12-27 "Make it 30% more"; before: 80 px since task PLANTED: 55 px made the wheel loose, a thumb's own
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
// Owner 2026-12-27: "The steering ratio needs to be at least 50% harder meaning when I turn it should turn a
// lot more", then, 19:55 UTC, "Make it 30% more, not 50": 61 px of travel and 38 degrees are full input
// (they were 80 and 50; 1.31 and 1.32 times).
export const DRAG_FULL_PX = 61;
export const WHEEL_SLACK = 0.1; // share of full travel held past the stop
export const ROT_FULL_DEG = 38;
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

// Never the wrong way (owner 2026-12-26, "steering is still unusable"; the
// report of 0.58.92: five crashes in 20 s, the thumb on the wheel 3 of those
// 20 s in half-wheel jabs that swung from side to side). Measured on the
// rule above: a thumb turning the drawn wheel clockwise from its lower half
// (4 to 7 o'clock, where a left thumb rests) steered LEFT up to half lock
// for the first 40 px, then snapped to full lock RIGHT when the curl was
// read; and one natural thumb arc gave anything from -0.41 to 0.71 by where
// it began. In the lower half a turn of the wheel and a sideways slide move
// the thumb in opposite directions, so the first pixels cannot say which
// the player means. Now:
//   - a move whose travel and rotation disagree (CONFLICT_SHARE of each
//     other) is held, not guessed: nothing is added until the thumb's path
//     says which it is, over FAST_SAMPLES samples (24 px): it curls with the
//     rotation (a turn of the wheel) or runs straight (a slide). Then the
//     held part is added the right way at once.
//   - the answer is remembered as the player's style for the strokes that
//     follow (t.style: STYLE_SLIDE or STYLE_TURN), so only the first unclear
//     stroke waits. A slider's strokes are then travel alone and a turner's
//     rotation alone: the same thumb move gives the same steer wherever it
//     starts. A later stroke that clearly shows the other style switches it
//     and is re-read.
export const STYLE_NONE = 0, STYLE_SLIDE = 1, STYLE_TURN = 2;
export const FAST_SAMPLES = 5; // samples (4 steps of CURL_STEP_PX) that settle a held stroke
export const FAST_SHARE = 0.38, FAST_MIN_DEG = 8, FAST_STRAIGHT = 0.12, FAST_AGAINST_DEG = 4; // the short window's stricter turn and straight tests
export const CONFLICT_SHARE = 0.25; // travel and rotation oppose when each is at least this share of the other
export const STRAIGHT_SHARE = 0.2; // a path that curls less than this share of its rotation about the center is straight ...
export const STRAIGHT_ROT_DEG = 12; // ... when it made at least this much rotation over CURL_SAMPLES samples
export const HOLD_MAX_PX = 44; // a held stroke that has not shown a turn's curl twice after this much path is a slide
/** A held stroke, once read, catches up by this much of each move on top of the move (no jump). */
export const DEBT_PAY = 1.07;
/** The same for a turn of the wheel, which is read later in a shorter stroke: it catches up within a few moves. */
export const DEBT_PAY_TURN = 4;
export const HOLD_START = 0.09; // of full input: the opposing travel and rotation that start a hold

// One tracker per steering finger. Allocation free after creation.
export function createDragSteer() {
  const lim = 1 + WHEEL_SLACK;
  const N = CURL_SAMPLES;
  // The thumb's path sampled every CURL_STEP_PX (a ring, oldest at `head`)
  // and the rotation about the center between each sample and the next.
  const px = new Float64Array(N), py = new Float64Array(N), rs = new Float64Array(N);
  const cap = (a) => (a > lim ? lim : a < -lim ? -lim : a);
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
    // The player's style, kept from stroke to stroke; the stroke so far as
    // travel alone and as rotation alone, and its path length; a held part
    // (hold: its path length so far, -1 when nothing is held).
    style: STYLE_NONE, sumH: 0, sumR: 0, len: 0, hold: -1, holdN: 0, wasHeld: false, rim: 0, fLast: 2, fSeen: 0, unclear: 0,
    // What the opposing moves of this stroke would add as travel and as rotation, and what they did add.
    cH: 0, cR: 0, cUsed: 0,
    // What a held stroke still owes once it is read: paid as the thumb moves on (DEBT_PAY times the move on top of it), never as a jump.
    debt: 0,
    // Votes of the reads while a stroke is held: turns (signed) and straights.
    vT: 0, vS: 0,
    // Counts for the feedback report: strokes, strokes read as a turn and as a slide, strokes that were held, style switches.
    stats: { strokes: 0, turns: 0, slides: 0, held: 0, switches: 0, low: 0 },
    // Finger down at (x, y); the drawn wheel's center is (cx, cy). No steer yet.
    down(x, y, cx, cy) {
      t.x = x; t.y = y; t.cx = cx; t.cy = cy;
      t.raw = 0; t.acc = 0; t.active = true;
      t.have = t.angle(x, y);
      t.n = 0; t.head = 0; t.rNow = 0; t.turning = 0; t.cand = 0; t.seen = 0;
      t.segAcc = 0; t.segR = 0; t.segLen = 0;
      t.sumH = 0; t.sumR = 0; t.len = 0; t.hold = -1; t.holdN = 0; t.wasHeld = false; t.rim = 0; t.fLast = 2; t.fSeen = 0; t.cH = 0; t.cR = 0; t.cUsed = 0; t.debt = 0; t.vT = 0; t.vS = 0;
      t.outer = (x - cx) * (x - cx) + (y - cy) * (y - cy) >= ROT_CORE_PX * ROT_CORE_PX;
      t.stats.strokes++;
      if (y > cy) t.stats.low++;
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
      const sn = sens(sensitivity);
      const rotAll = had && t.have ? angDiff(t.last, prev) * 180 / Math.PI : 0;
      const rAll = rotAll * sn / ROT_FULL_DEG;
      t.rNow += rotAll;
      t.segR += rAll;
      const mx = x - t.x, my = y - t.y, mlen = Math.sqrt(mx * mx + my * my);
      t.segLen += mlen;
      t.len += mlen;
      const h = mx * sn / DRAG_FULL_PX;
      t.sumH += h;
      t.sumR += rAll;
      // The plain rule measures a rotation only between two points outside
      // the core; a thumb going round counts it from the hub out.
      const rot = (t.outer && wasOuter) || t.turning !== 0 ? rotAll : 0;
      let add;
      if (t.turning !== 0) add = dragSteer(mx, rot, my, sensitivity, t.turning);
      else if (t.style === STYLE_SLIDE) add = (mx < 0 ? -mx : mx) * 2 <= (my < 0 ? -my : my) ? dragSteer(mx, rot, my, sensitivity, 0) : h; // straight up or down the rim still turns it
      else if (t.style === STYLE_TURN) add = rAll !== 0 ? rAll : h;
      else add = dragSteer(mx, rot, my, sensitivity, 0);
      // Travel and rotation that oppose each other: held until the path says which (no style yet).
      const ah = h < 0 ? -h : h, ar = rAll < 0 ? -rAll : rAll;
      // (Only on the rim, outside the core: near the hub a straight slide sweeps a lot of angle.)
      const oppose = t.turning === 0 && t.outer && wasOuter && h * rAll < 0 && ah >= CONFLICT_SHARE * ar && ar >= CONFLICT_SHARE * ah;
      if (oppose) {
        t.cH += h; t.cR += rAll;
        // (A hold starts once the opposing moves add up to HOLD_START each way: one jittery sample does not start it.)
        if (t.style === STYLE_NONE && t.hold < 0 && !t.wasHeld && t.cH * t.cR < 0 && (t.cH < 0 ? -t.cH : t.cH) >= HOLD_START && (t.cR < 0 ? -t.cR : t.cR) >= HOLD_START) { t.hold = 0; t.holdN = 0; t.wasHeld = true; t.stats.held++; }
      }
      if (t.hold >= 0) {
        if (!oppose) { t.cH += h; t.cR += rAll; }
        t.hold += mlen;
        add = 0;
        if (t.hold > HOLD_MAX_PX + CURL_STEP_PX) t.settle(STYLE_SLIDE);
      } else {
        if (oppose) t.cUsed += add;
        if (t.debt !== 0) {
          const ad = add < 0 ? -add : add, db = t.debt < 0 ? -t.debt : t.debt;
          if (add * t.debt > 0) { const pay = t.style === STYLE_TURN ? DEBT_PAY_TURN : DEBT_PAY, ex = ad * pay < db ? add * pay : t.debt; add += ex; t.debt -= ex; } // moving on: catch up
          else if (ad <= db) { t.debt += add; add = 0; } // coming back: the steer waits for the thumb
          else { add += t.debt; t.debt = 0; }
        }
      }
      t.acc = cap(t.acc + add);
      if (t.debt !== 0) t.debt = cap(t.acc + t.debt) - t.acc; // nothing is owed past the stop
      // A sample every CURL_STEP_PX of path (0.9 of its square: a move of exactly the
      // step along an arc is a hair shorter as a chord).
      const n = t.newest(), sx = x - px[n], sy = y - py[n];
      if (sx * sx + sy * sy >= 0.9 * CURL_STEP_PX * CURL_STEP_PX) t.sample(x, y);
      t.raw = clamp1(t.acc);
      t.x = x; t.y = y;
      return t.raw;
    },
    newest: () => (t.head + t.n - 1) % N,
    // The path over the newest m samples: 1 or -1 a turn of the wheel that way (it curls with its
    // rotation about the center), 0 clearly straight, 2 unclear.
    read(m, strict = false) {
      const first = (t.head + t.n - m) % N, mid = (first + (m >> 1)) % N, end = (first + m - 1) % N;
      const ax = px[mid] - px[first], ay = py[mid] - py[first], bx = px[end] - px[mid], by = py[end] - py[mid];
      const half = CURL_STEP_PX * (m >> 1) * 0.6; // each half must go somewhere (no back and forth)
      if (ax * ax + ay * ay < half * half || bx * bx + by * by < half * half) return 2;
      const curl = angDiff(Math.atan2(by, bx), Math.atan2(ay, ax)) * 180 / Math.PI;
      let rw = 0;
      for (let k = 1; k < m; k++) rw += rs[(first + k) % N];
      const ac = curl < 0 ? -curl : curl, ar = rw < 0 ? -rw : rw;
      // A short window is noisier: there a turn must curl FAST_SHARE of its rotation (a circle about the center curls half).
      if (ac >= (strict ? FAST_MIN_DEG : CURL_MIN_DEG) && ac < CURL_MAX_DEG && ar > 0 && (curl > 0) === (rw > 0) && ac >= (strict ? FAST_SHARE : CURL_SHARE) * ar) return curl > 0 ? 1 : -1;
      // Straight: next to no curl for the rotation it made about the center (a circle about it curls half of it), or a curl against it.
      if (ar >= STRAIGHT_ROT_DEG * (m - 1) / (N - 1) && (ac <= (strict ? FAST_STRAIGHT : STRAIGHT_SHARE) * ar || (ac > (strict ? FAST_AGAINST_DEG : 0) && (curl > 0) !== (rw > 0)))) return 0;
      return 2;
    },
    // The stroke is a slide or a turn of the wheel: remember it, and add what the opposing moves owe.
    settle(style) {
      const held = t.hold >= 0;
      if (t.style !== STYLE_NONE && t.style !== style) t.stats.switches++;
      if (t.style !== style || held) { if (style === STYLE_TURN) t.stats.turns++; else t.stats.slides++; }
      t.style = style;
      const owe = (style === STYLE_TURN ? t.cR : t.cH) - t.cUsed;
      t.cUsed += owe;
      t.hold = -1;
      // Early in the stroke the whole of it is re-read in the style; later only the opposing moves are put right.
      if (held) t.debt = cap(style === STYLE_TURN ? t.sumR : t.sumH) - t.acc;
      else if (t.len <= REREAD_PX) { t.acc = cap(style === STYLE_TURN ? t.sumR : t.sumH); t.debt = 0; }
      else { t.acc = cap(t.acc + owe + t.debt); t.debt = 0; }
    },
    // A new path sample: read the curl over the ring (the direction of its
    // second half against its first) against the rotation about the center
    // over the same stretch.
    sample(x, y) {
      let i;
      if (t.n < N) { i = (t.head + t.n) % N; t.n++; } else { i = t.head; t.head = (t.head + 1) % N; }
      px[i] = x; py[i] = y; rs[i] = t.rNow; t.rNow = 0;
      t.rim = t.outer ? t.rim + 1 : 0; // samples in a row on the rim (outside the core): only there is a short window trusted
      // A held stroke is settled as soon as FAST_SAMPLES of it say which it is, twice in a row (a jittery
      // thumb fools one short window); at the end of the hold the long window decides: a turn's curl seen
      // twice, or else a slide.
      if (t.hold >= 0 && ++t.holdN >= FAST_SAMPLES - 1 && t.n >= FAST_SAMPLES) {
        let f = t.rim >= FAST_SAMPLES ? t.read(FAST_SAMPLES, true) : 2;
        if (f === 2 && t.n >= N && t.rim >= N) { f = t.read(N, false); if (f === 0) { f = 2; t.vS++; } }
        if (f === 0) t.vS++; else if (f !== 2) t.vT += f;
        t.fSeen = f !== 2 && f === t.fLast ? t.fSeen + 1 : 1;
        t.fLast = f;
        if (f !== 2 && t.fSeen >= CURL_CONFIRM) {
          if (f === 0) t.settle(STYLE_SLIDE);
          else { t.settle(STYLE_TURN); t.turning = f; t.cand = f; t.seen = CURL_CONFIRM; t.segAcc = t.acc; t.segR = 0; t.segLen = 0; return; }
        } else if (t.hold > HOLD_MAX_PX) {
          // Out of patience: a turn if the reads said so twice (not in a row) and more often than straight, else a slide.
          const v = t.vT >= 2 && t.vT > t.vS ? 1 : t.vT <= -2 && -t.vT > t.vS ? -1 : 0;
          t.fLast = 2; t.fSeen = 0;
          if (v === 0) t.settle(STYLE_SLIDE);
          else { t.settle(STYLE_TURN); t.turning = v; t.cand = v; t.seen = CURL_CONFIRM; t.segAcc = t.acc; t.segR = 0; t.segLen = 0; }
          return;
        }
        if (t.hold >= 0) return; // still unclear: nothing else is asked while a stroke is held
      }
      // A known style that this stroke clearly contradicts, twice in a row (its opposing moves were added the other way): switch and re-read.
      if (t.hold < 0 && t.turning === 0 && t.style !== STYLE_NONE && t.cH !== 0 && t.n >= FAST_SAMPLES && t.rim >= FAST_SAMPLES) {
        const f = t.read(FAST_SAMPLES, true);
        const other = f === 2 ? 2 : f === 0 ? (t.style === STYLE_TURN ? 0 : 2) : t.style === STYLE_SLIDE ? f : 2;
        t.fSeen = other !== 2 && other === t.fLast ? t.fSeen + 1 : 1;
        t.fLast = other;
        if (other !== 2 && t.fSeen >= CURL_CONFIRM) {
          if (other === 0) t.settle(STYLE_SLIDE);
          else { t.settle(STYLE_TURN); t.turning = other; t.cand = other; t.seen = CURL_CONFIRM; t.segAcc = t.acc; t.segR = 0; t.segLen = 0; return; }
        }
      }
      // A player known to slide is only re-read as turning by the strict check above (a shaky slide fools the long window).
      if (t.n < N || t.style === STYLE_SLIDE) return;
      const got = t.read(N);
      const cand = got === 2 ? 0 : got;
      t.seen = cand === t.cand ? t.seen + 1 : 1;
      t.cand = cand;
      if (t.seen < CURL_CONFIRM) return;
      if (cand === t.turning) return;
      if (cand !== 0) {
        if (t.segLen <= REREAD_PX && t.segR !== 0 && (t.segR > 0) === (cand > 0)) {
          // Seen early in the stroke: the stroke so far was this turn of the wheel.
          t.acc = cap(t.segAcc + t.segR);
          t.cUsed = t.cR;
        }
        // A turn read on a stroke whose moves opposed their travel: the player turns the wheel.
        if (t.cH !== 0 && t.style !== STYLE_TURN) { if (t.style !== STYLE_NONE) t.stats.switches++; t.stats.turns++; t.style = STYLE_TURN; }
      }
      t.turning = cand;
      t.segAcc = t.acc; t.segR = 0; t.segLen = 0;
    },
    up() {
      // A second held stroke too short to tell: the plain rule (a slide) from the next stroke on, until a stroke shows a turn.
      if (t.hold >= 0 && t.style === STYLE_NONE && ++t.unclear >= 2) { t.style = STYLE_SLIDE; t.stats.slides++; }
      t.active = false; t.have = false; t.raw = 0; t.acc = 0; t.turning = 0; t.n = 0; t.hold = -1; t.debt = 0;
      return 0;
    },
    /** Forget the learned style (a new player, tests). */
    reset() { t.style = STYLE_NONE; t.unclear = 0; const st = t.stats; st.strokes = st.turns = st.slides = st.held = st.switches = st.low = 0; },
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
