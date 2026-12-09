// Crash shards: the small bits a hard hit knocks off a car (flakes of
// body paint, glass crumbs, bits of bumper and trim). They fly out of the
// struck side, spin, bounce a few times losing most of their speed, slide
// to a stop lying flat, lie SHARD_LIE s and shrink away over SHARD_FADE s.
// Bits that come down on the sea are gone at the surface.
//
// Pure: no three.js, no DOM. Structure of arrays allocated once; adding
// and stepping allocate nothing. effects.js draws the pool as one
// instanced mesh (the wreck parts' program, so no new shader) and makes
// the glass glints.

export const SHARDS_MAX = 84;
export const SHARD_LIE = 6, SHARD_FADE = 0.8;
export const SHARD_KEEP = 0.38; // share of the falling speed kept on a bounce
export const SHARD = { paint: 0, glass: 1, trim: 2 };
const G = 9.8;
const AIR_DRAG = 0.35; // 1/s
const SLIDE = 7; // 1/s sliding to a stop
const LAY_K = 12; // 1/s easing to lie flat
const SETTLE_V = 1.3; // m/s: a slower landing stops bouncing

export function createShards(max = SHARDS_MAX) {
  const f = () => new Float32Array(max);
  return {
    max, head: 0, cap: max,
    kind: new Uint8Array(max), col: new Uint32Array(max),
    x: f(), y: f(), z: f(), vx: f(), vy: f(), vz: f(),
    rx: f(), ry: f(), rz: f(), wx: f(), wy: f(), wz: f(),
    sx: f(), sy: f(), sz: f(), floor: f(),
    age: new Float32Array(max).fill(-1), // < 0: free
    rest: new Uint8Array(max), // 0 flying, 1 lying
    sink: new Uint8Array(max), // 1: the floor is the sea (gone on touching it)
    gen: new Uint16Array(max), // bumped on each reuse (the drawer recolors)
  };
}

// A free slot among the first `cap`, else the oldest of them.
function slot(P) {
  const n = Math.min(P.cap, P.max);
  let best = 0, bestAge = -1;
  for (let k = 0; k < n; k++) {
    const i = (P.head + k) % n;
    if (P.age[i] < 0) {
      P.head = (i + 1) % n;
      return i;
    }
    if (P.age[i] > bestAge) {
      bestAge = P.age[i];
      best = i;
    }
  }
  P.head = (best + 1) % n;
  return best;
}

export function liveShards(P) {
  let n = 0;
  for (let i = 0; i < P.max; i++) if (P.age[i] >= 0) n++;
  return n;
}

// One shard at (x, y, z) moving (vx, vy, vz), box size (sx, sy, sz) with
// its thin axis on y, color hex, floor height (sink: the sea), rnd() in [0, 1).
export function addShard(P, kind, x, y, z, vx, vy, vz, sx, sy, sz, hex, floor, sink, rnd) {
  if (!(P.cap > 0)) return -1;
  const i = slot(P);
  P.kind[i] = kind;
  P.col[i] = hex >>> 0;
  P.x[i] = x; P.y[i] = y; P.z[i] = z;
  P.vx[i] = vx; P.vy[i] = vy; P.vz[i] = vz;
  P.rx[i] = rnd() * 6.283; P.ry[i] = rnd() * 6.283; P.rz[i] = rnd() * 6.283;
  const spin = kind === SHARD.trim ? 9 : 16;
  P.wx[i] = (rnd() * 2 - 1) * spin; P.wy[i] = (rnd() * 2 - 1) * spin; P.wz[i] = (rnd() * 2 - 1) * spin;
  P.sx[i] = sx; P.sy[i] = sy; P.sz[i] = sz;
  P.floor[i] = floor;
  P.sink[i] = sink ? 1 : 0;
  P.age[i] = 0;
  P.rest[i] = 0;
  P.gen[i] = (P.gen[i] + 1) & 0xffff;
  return i;
}

// Scale 1, shrinking to 0 over the last SHARD_FADE s.
export function shardScale(P, i) {
  const a = P.age[i];
  if (a < 0) return 0;
  const left = SHARD_LIE + SHARD_FADE - a;
  return left >= SHARD_FADE ? 1 : left > 0 ? left / SHARD_FADE : 0;
}

const wrap = (a) => {
  const t = a % 6.283185307179586;
  return t > Math.PI ? t - 6.283185307179586 : t < -Math.PI ? t + 6.283185307179586 : t;
};

// One fixed step. onBounce(i, speed) at each hard ground hit; a shard on
// the sea calls onBounce(i, -speed) as it goes under.
export function stepShards(P, dt, onBounce = null) {
  const air = Math.exp(-AIR_DRAG * dt);
  for (let i = 0; i < P.max; i++) {
    if (P.age[i] < 0) continue;
    P.age[i] += dt;
    if (P.age[i] >= SHARD_LIE + SHARD_FADE) {
      P.age[i] = -1;
      continue;
    }
    if (P.rest[i]) {
      const f = Math.exp(-SLIDE * dt);
      P.vx[i] *= f;
      P.vz[i] *= f;
      P.x[i] += P.vx[i] * dt;
      P.z[i] += P.vz[i] * dt;
      const e = 1 - Math.exp(-LAY_K * dt);
      P.rx[i] -= wrap(P.rx[i]) * e;
      P.rz[i] -= wrap(P.rz[i]) * e;
      P.y[i] += (P.floor[i] + P.sy[i] * 0.5 - P.y[i]) * e;
      continue;
    }
    P.vx[i] *= air;
    P.vz[i] *= air;
    P.vy[i] -= G * dt;
    P.x[i] += P.vx[i] * dt;
    P.y[i] += P.vy[i] * dt;
    P.z[i] += P.vz[i] * dt;
    P.rx[i] += P.wx[i] * dt;
    P.ry[i] += P.wy[i] * dt;
    P.rz[i] += P.wz[i] * dt;
    const lo = P.floor[i] + Math.max(P.sx[i], P.sy[i], P.sz[i]) * 0.25;
    if (P.y[i] < lo && P.vy[i] < 0) {
      const down = -P.vy[i];
      if (P.sink[i]) {
        if (onBounce) onBounce(i, -down);
        P.age[i] = -1;
        continue;
      }
      P.y[i] = lo;
      if (down > SETTLE_V) {
        P.vy[i] = down * SHARD_KEEP;
        P.vx[i] *= 0.55;
        P.vz[i] *= 0.55;
        P.wx[i] *= 0.6; P.wy[i] *= 0.6; P.wz[i] *= 0.6;
        if (onBounce && down > 2) onBounce(i, down);
      } else {
        P.rest[i] = 1;
        P.vy[i] = 0;
        P.wx[i] = P.wy[i] = P.wz[i] = 0;
      }
    }
  }
}
