// The title camera (docs/REVAMP.md 6.8): while the title shows, the camera
// sits `back` m behind the start spawn along its street, `side` m toward the
// south curb and `height` m up, looking `lookAhead` m ahead at `lookHeight`.
// It dollies `dolly` m forward at `dollySpeed` m/s, eased, and back, for
// ever (not at all under reduced motion). When play begins it blends to the
// chase camera over BLEND_S seconds.
//
// A start view with `tour` (the Ocean Drive starts) flies a slow closed
// path instead: the neon strip, over the park palms, down onto the sand and
// the lifeguard towers, out over the sea looking back at the skyline, and
// round again (TOUR). Under reduced motion it holds the first key.
//
// No three.js import: it drives any object with `position.set`, `lookAt`,
// `fov` and `updateProjectionMatrix`, and reads the chase camera's `ray`.
export const BLEND_S = 1.2;

const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// The postcard tour for a start on Ocean Drive (core/introreel.js REEL_MAPS):
// keys written as the reel's shots, relative to the start pose (f: along
// the start heading, r: to its right, h: height in m). Facing south on
// Ocean Drive the right is the west (the fronts, the dusk sky behind them),
// the left the park, the sand (about 190 to 230 m) and the sea. `c` is the
// camera, `l` where it looks; `s` the seconds from this key to the next.
export const TOUR = [
  // The neon strip from the park edge, the fronts on the right.
  { c: [-34, -22, 10], l: [50, 10, 7], fov: 52, s: 10 },
  // Up over the palms of the park, the fronts and the sunset behind.
  { c: [-6, -78, 15], l: [34, 14, 10], fov: 54, s: 10 },
  // High over the beach, looking up the coast: the sea right, the sand and
  // the lifeguard towers, the park and the lit fronts left under the sunset.
  { c: [80, -236, 26], l: [-150, -228, 2], fov: 56, s: 10 },
  // Low over the surf, looking back across the sand at the lit skyline.
  { c: [-10, -280, 4], l: [0, -60, 9], fov: 50, s: 9 },
  // Rising over the park toward the strip (above the palm crowns), round again.
  { c: [-24, -120, 18], l: [30, 10, 8], fov: 54, s: 9 },
];
export const TOUR_S = TOUR.reduce((a, k) => a + k.s, 0);

// Closed Catmull-Rom through the keys: smooth at every key and at the seam.
function cr(p0, p1, p2, p3, u) {
  const u2 = u * u, u3 = u2 * u;
  return 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (3 * p1 - p0 - 3 * p2 + p3) * u3);
}

// The tour pose at time `t` (s) for start view `sv` into `out`. `still`: the first key.
export function tourPose(sv, t, still, out) {
  const sp = sv.spawn, n = TOUR.length;
  let tt = still ? 0 : ((t % TOUR_S) + TOUR_S) % TOUR_S;
  let i = 0;
  while (i < n - 1 && tt >= TOUR[i].s) tt -= TOUR[i++].s;
  const raw = tt / TOUR[i].s;
  // Half eased: the camera lingers a little at each key but never stops.
  const u = raw * 0.5 + smooth(raw) * 0.5;
  const k0 = TOUR[(i + n - 1) % n], k1 = TOUR[i], k2 = TOUR[(i + 1) % n], k3 = TOUR[(i + 2) % n];
  const fx = Math.cos(sp.heading), fz = Math.sin(sp.heading);
  const cf = cr(k0.c[0], k1.c[0], k2.c[0], k3.c[0], u), cR = cr(k0.c[1], k1.c[1], k2.c[1], k3.c[1], u);
  const lf = cr(k0.l[0], k1.l[0], k2.l[0], k3.l[0], u), lR = cr(k0.l[1], k1.l[1], k2.l[1], k3.l[1], u);
  out.x = sp.x + fx * cf - fz * cR;
  out.z = sp.z + fz * cf + fx * cR;
  out.y = Math.max(2, cr(k0.c[2], k1.c[2], k2.c[2], k3.c[2], u));
  out.lx = sp.x + fx * lf - fz * lR;
  out.lz = sp.z + fz * lf + fx * lR;
  out.ly = cr(k0.l[2], k1.l[2], k2.l[2], k3.l[2], u);
  out.fov = cr(k0.fov, k1.fov, k2.fov, k3.fov, u);
  return out;
}

// Dolly offset (m, 0..dolly) at time `t` seconds.
export function dollyAt(shot, t) {
  if (!(shot.dolly > 0) || !(shot.dollySpeed > 0)) return 0;
  const period = (2 * shot.dolly) / shot.dollySpeed;
  const p = (((t % period) + period) % period) / period;
  return shot.dolly * smooth(p < 0.5 ? p * 2 : 2 - p * 2);
}

// The shot pose at time `t` for a start view `sv` ({ spawn, camera }) into
// `out` ({ x, y, z, lx, ly, lz, fov }). `still` holds the dolly at 0.
export function titlePose(sv, t, still, out) {
  const c = sv.camera, sp = sv.spawn;
  const fx = Math.cos(sp.heading), fz = Math.sin(sp.heading);
  const d = still ? 0 : dollyAt(c, t);
  // Right of the heading is (-fz, fx): toward the south curb for an east heading.
  out.x = sp.x + fx * (d - c.back) - fz * c.side;
  out.z = sp.z + fz * (d - c.back) + fx * c.side;
  out.y = c.height;
  out.lx = sp.x + fx * (d + c.lookAhead);
  out.lz = sp.z + fz * (d + c.lookAhead);
  out.ly = c.lookHeight;
  out.fov = c.fov;
  return out;
}

export function createTitleCam(camera, chase) {
  let sv = null;
  let state = 'off'; // 'title' | 'blend' | 'off'
  let still = false;
  let blendT = 0;
  let done = null;
  let t0 = -1; // simulation time of the first title frame (the tour starts at its first key)
  const from = { x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 0, fov: 55 };
  const pose = { x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 0, fov: 55 };

  function put(p) {
    camera.position.set(p.x, p.y, p.z);
    camera.lookAt(p.lx, p.ly, p.lz);
    if (Math.abs(camera.fov - p.fov) > 0.01) {
      camera.fov = p.fov;
      camera.updateProjectionMatrix();
    }
  }

  return {
    get state() {
      return state;
    },
    get active() {
      return state !== 'off';
    },
    // The pose of the last title frame (the quick start blends from it).
    get pose() {
      return pose;
    },
    // Begin the title shot for a start view; `reduced` holds the dolly still.
    start(view, reduced) {
      if (!view || !view.camera || !view.spawn) return false;
      sv = view;
      still = !!reduced;
      state = 'title';
      t0 = -1;
      return true;
    },
    setReduced(on) {
      still = !!on;
    },
    // Blend to the chase camera over BLEND_S seconds; `onDone` runs at the end.
    blend(onDone) {
      if (state !== 'title') {
        if (onDone) onDone();
        return false;
      }
      Object.assign(from, pose);
      state = 'blend';
      blendT = 0;
      done = onDone || null;
      return true;
    },
    // Leave at once (Continue, or no title).
    stop() {
      state = 'off';
      done = null;
    },
    // After the chase camera has placed itself for the frame: `t` is the
    // simulation time (s), `dt` the frame time (s).
    apply(t, dt) {
      if (state === 'title') {
        if (t0 < 0) t0 = t;
        if (sv.tour) tourPose(sv, t - t0, still, pose);
        else titlePose(sv, t, still, pose);
        put(pose);
        return;
      }
      if (state !== 'blend') return;
      blendT += dt > 0 ? dt : 0;
      const k = smooth(blendT / BLEND_S);
      // The chase pose is where the chase camera just put the camera.
      const r = chase.ray;
      const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
      const cl = 30; // distance of the chase look point
      const lx = r.x + r.dx * cl, ly = r.y + r.dy * cl, lz = r.z + r.dz * cl;
      const chaseFov = camera.fov; // the chase camera has just set it
      pose.x = from.x + (cx - from.x) * k;
      pose.y = from.y + (cy - from.y) * k;
      pose.z = from.z + (cz - from.z) * k;
      pose.lx = from.lx + (lx - from.lx) * k;
      pose.ly = from.ly + (ly - from.ly) * k;
      pose.lz = from.lz + (lz - from.lz) * k;
      pose.fov = from.fov + (chaseFov - from.fov) * k;
      if (k >= 1) {
        state = 'off';
        const f = done;
        done = null;
        // Hand the camera to the chase camera exactly as it placed it.
        if (f) f();
        return;
      }
      put(pose);
    },
  };
}
