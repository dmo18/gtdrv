// The body kit's shapes (render/tunekit.js draws them): every part is cut
// to the body it goes on. The body's triangles are measured once into four
// outline maps (the top seen from above, the nose and the tail seen end on,
// the flank seen from the side), and each part reads its seat from them: a
// wing's struts stand on the deck or the roof under them, a lip follows the
// trunk's trailing edge, the splitter and the diffuser follow the bumpers'
// curve in plan and tuck up into their undersides, the skirts hang on the
// sills. Pure numbers (no three.js): test/kitfit.test.js fits every kit to
// every body and checks each part touches it.
//
// Car frame: x ahead, y up, z right, meters; the ground at y = 0.

const CELL = 0.04;
export const KIT_MIN_Y = 0.09; // nothing hangs lower (the suspension drop takes up to 5 cm more)
// (Linear, as the body's own vertex colors are: 0x17181b.)
const DARK = [0.0086, 0.0091, 0.0111];
const PAINT_CLS = 0, TRIM_CLS = 1; // vehiclemats.js CLS.PAINT, CLS.TRIM (tunekit.js passes its own)

function grid(u0, u1, v0, v1) {
  const nu = Math.max(1, Math.ceil((u1 - u0) / CELL) + 1), nv = Math.max(1, Math.ceil((v1 - v0) / CELL) + 1);
  return { u0, v0, nu, nv, hi: new Float32Array(nu * nv).fill(-Infinity), lo: new Float32Array(nu * nv).fill(Infinity) };
}
// One triangle into a grid: every cell whose middle it covers, and its corners (a sliver covers no middle).
function fill(g, u0, v0, w0, u1, v1, w1, u2, v2, w2) {
  const d = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
  const gu = g.u0, gv = g.v0, nv = g.nv, hi = g.hi, lo = g.lo;
  for (let c = 0; c < 3; c++) {
    const u = c === 0 ? u0 : c === 1 ? u1 : u2, v = c === 0 ? v0 : c === 1 ? v1 : v2, w = c === 0 ? w0 : c === 1 ? w1 : w2;
    const i = Math.round((u - gu) / CELL), j = Math.round((v - gv) / CELL);
    if (i < 0 || j < 0 || i >= g.nu || j >= nv) continue;
    const k = i * nv + j;
    if (w > hi[k]) hi[k] = w;
    if (w < lo[k]) lo[k] = w;
  }
  if (Math.abs(d) < 1e-9) return;
  const i0 = Math.max(0, Math.ceil((Math.min(u0, u1, u2) - gu) / CELL)), i1 = Math.min(g.nu - 1, Math.floor((Math.max(u0, u1, u2) - gu) / CELL));
  const j0 = Math.max(0, Math.ceil((Math.min(v0, v1, v2) - gv) / CELL)), j1 = Math.min(nv - 1, Math.floor((Math.max(v0, v1, v2) - gv) / CELL));
  for (let i = i0; i <= i1; i++) {
    const u = gu + i * CELL;
    for (let j = j0; j <= j1; j++) {
      const v = gv + j * CELL;
      const a = ((u1 - u) * (v2 - v) - (u2 - u) * (v1 - v)) / d, b = ((u2 - u) * (v0 - v) - (u0 - u) * (v2 - v)) / d, c = 1 - a - b;
      if (a < -1e-6 || b < -1e-6 || c < -1e-6) continue;
      const w = a * w0 + b * w1 + c * w2, k = i * nv + j;
      if (w > hi[k]) hi[k] = w;
      if (w < lo[k]) lo[k] = w;
    }
  }
}
// The value at a place: its cell, or the best of the cells around a hole.
// (`strict`: the cell only; a search for where a surface starts must not find it a cell early.)
function read(g, arr, u, v, best, strict) {
  const i = Math.round((u - g.u0) / CELL), j = Math.round((v - g.v0) / CELL);
  if (i >= 0 && j >= 0 && i < g.nu && j < g.nv) {
    const w = arr[i * g.nv + j];
    if (Number.isFinite(w)) return w;
  }
  if (strict) return NaN;
  let out = NaN;
  for (let a = i - 1; a <= i + 1; a++) {
    for (let b = j - 1; b <= j + 1; b++) {
      if (a < 0 || b < 0 || a >= g.nu || b >= g.nv) continue;
      const w = arr[a * g.nv + b];
      if (Number.isFinite(w) && (Number.isNaN(out) || (best > 0 ? w > out : w < out))) out = w;
    }
  }
  return out;
}

/**
 * Measure a body: `geoms` is a list of { pos (flat xyz), idx (or null),
 * cls (the class of each vertex, or null), skip (a class left out: the
 * contact shadow drawn on the road under the car is in the same geometry
 * and is no part of the body) }. The car is taken as mirrored about z = 0
 * (both sides fold onto one).
 */
export function bodyMaps(geoms) {
  let x0 = Infinity, x1 = -Infinity, hw = 0, roof = 0, floor = Infinity;
  for (const g of geoms) {
    const p = g.pos;
    for (let i = 0; i < p.length; i += 3) {
      if (g.cls && g.cls[i / 3] === g.skip) continue;
      if (p[i] < x0) x0 = p[i];
      if (p[i] > x1) x1 = p[i];
      if (p[i + 1] > roof) roof = p[i + 1];
      if (p[i + 1] < floor) floor = p[i + 1];
      const z = Math.abs(p[i + 2]);
      if (z > hw) hw = z;
    }
  }
  const top = grid(x0, x1, -hw, hw), end = grid(floor, roof, -hw, hw), flank = grid(x0, x1, floor, roof);
  for (const g of geoms) {
    const p = g.pos, ix = g.idx, n = ix ? ix.length : p.length / 3;
    for (let t = 0; t + 2 < n; t += 3) {
      const a = (ix ? ix[t] : t) * 3, b = (ix ? ix[t + 1] : t + 1) * 3, c = (ix ? ix[t + 2] : t + 2) * 3;
      if (g.cls && (g.cls[a / 3] === g.skip || g.cls[b / 3] === g.skip || g.cls[c / 3] === g.skip)) continue;
      const ax = p[a], ay = p[a + 1], az = p[a + 2], bx = p[b], by = p[b + 1], bz = p[b + 2], cx = p[c], cy = p[c + 1], cz = p[c + 2];
      fill(top, ax, az, ay, bx, bz, by, cx, cz, cy);
      fill(end, ay, az, ax, by, bz, bx, cy, cz, cx);
      fill(flank, ax, ay, Math.abs(az), bx, by, Math.abs(bz), cx, cy, Math.abs(cz));
    }
  }
  // Both sides as one (the car is mirrored): the better of the two.
  const both = (g, arr, u, z, best, strict) => {
    const p = read(g, arr, u, z, best, strict), q = read(g, arr, u, -z, best, strict);
    if (Number.isNaN(p)) return q;
    if (Number.isNaN(q)) return p;
    return best > 0 ? Math.max(p, q) : Math.min(p, q);
  };
  return {
    x0, x1, hw, roof, floor,
    /** The highest surface at (x, z). */
    top: (x, z) => both(top, top.hi, x, z, 1),
    /** The foremost surface at (y, z). */
    nose: (y, z, strict) => both(end, end.hi, y, z, 1, strict),
    /** The rearmost surface at (y, z). */
    tail: (y, z, strict) => both(end, end.lo, y, z, -1, strict),
    /** The half width at (x, y). */
    side: (x, y, strict) => read(flank, flank.hi, x, y, 1, strict),
  };
}

// ---- building ---------------------------------------------------------------------
// A skin over a row of rings (each a list of [x, y, z], the same count,
// each flat and convex), closed at both ends; flat shaded, wound outward.
function loft(o, rings, dark) {
  const n = rings[0].length;
  for (let r = 0; r + 1 < rings.length; r++) {
    const A = rings[r], B = rings[r + 1];
    let mx = 0, my = 0, mz = 0;
    for (let i = 0; i < n; i++) { mx += A[i][0] + B[i][0]; my += A[i][1] + B[i][1]; mz += A[i][2] + B[i][2]; }
    mx /= 2 * n; my /= 2 * n; mz /= 2 * n;
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % n;
      face(o, [A[i], A[k], B[k], B[i]], mx, my, mz, dark);
    }
    if (r === 0) face(o, A, mx, my, mz, dark);
    if (r + 2 === rings.length) face(o, B, mx, my, mz, dark);
  }
}
function face(o, pts, mx, my, mz, dark) {
  const p0 = pts[0], p1 = pts[1], p2 = pts[pts.length - 1];
  let nx = (p1[1] - p0[1]) * (p2[2] - p0[2]) - (p1[2] - p0[2]) * (p2[1] - p0[1]);
  let ny = (p1[2] - p0[2]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[2] - p0[2]);
  let nz = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-12) return;
  nx /= l; ny /= l; nz /= l;
  let cx = 0, cy = 0, cz = 0;
  for (const p of pts) { cx += p[0]; cy += p[1]; cz += p[2]; }
  const flip = nx * (cx / pts.length - mx) + ny * (cy / pts.length - my) + nz * (cz / pts.length - mz) < 0;
  if (flip) { nx = -nx; ny = -ny; nz = -nz; }
  const base = o.pos.length / 3;
  for (const p of pts) {
    o.pos.push(p[0], p[1], p[2]);
    o.nor.push(nx, ny, nz);
    if (dark) o.col.push(DARK[0], DARK[1], DARK[2]); else o.col.push(1, 1, 1);
    o.cls.push(dark ? o.trim : o.paint);
  }
  for (let i = 1; i + 1 < pts.length; i++) {
    if (flip) o.idx.push(base, base + i + 1, base + i); else o.idx.push(base, base + i, base + i + 1);
  }
}
const lowY = (y) => (y < KIT_MIN_Y ? KIT_MIN_Y : y);
const fin = Number.isFinite;
// A middle-of-three pass: one stray cell does not kink a part.
function calm(a) {
  const out = a.slice();
  for (let i = 1; i + 1 < a.length; i++) {
    const p = a[i - 1], q = a[i], r = a[i + 1];
    out[i] = Math.max(Math.min(p, q), Math.min(Math.max(p, q), r));
  }
  return out;
}
// Calm, then eased: a part's edge runs as a clean line over the cells it was read from.
function ease(a) {
  const c = calm(a), out = c.slice();
  for (let i = 1; i + 1 < c.length; i++) out[i] = (c[i - 1] + 2 * c[i] + c[i + 1]) / 4;
  return out;
}
function part(o, name, seat, build) {
  const start = o.pos.length / 3;
  build();
  const count = o.pos.length / 3 - start;
  if (count) o.parts.push({ name, seat, start, count });
}

// Where the upper body ends at the back along the line z: the first place
// from the tail where the top is nearly as high as anything in the next
// step in (past the bumper's ledge: on the deck, the tailgate or the roof).
function rearEdge(m, z) {
  let best = m.x0, rise = Infinity;
  for (let x = m.x0; x <= m.x0 + 0.6; x += CELL) {
    const a = m.top(x, z);
    if (!fin(a)) continue;
    let b = a;
    for (let d = CELL; d <= 0.36; d += CELL) { const v = m.top(x + d, z); if (fin(v) && v > b) b = v; }
    if (a >= b - 0.16) return x;
    if (b - a < rise) { rise = b - a; best = x; }
  }
  return best;
}
// The lowest height the nose (dir 1) or the tail (-1) reaches within `deep` of its tip at z.
function underside(m, dir, z, deep) {
  const tip = dir > 0 ? m.x1 : m.x0;
  for (let y = m.floor; y < m.floor + 0.7; y += CELL) {
    const x = dir > 0 ? m.nose(y, z, true) : m.tail(y, z, true);
    if (fin(x) && (tip - x) * dir < deep) return y;
  }
  return NaN;
}
// The bumper's outline in plan at its underside: [{ z, x, y }] across the car, the widest first to last.
function bumperLine(m, dir, reach, n) {
  const tip = dir > 0 ? m.x1 : m.x0;
  let low = Infinity, cnt = 0;
  const ys = [];
  for (let z = 0; z <= m.hw * 0.5; z += CELL * 2) {
    const y = underside(m, dir, z, 0.3);
    if (fin(y)) ys.push(y);
  }
  ys.sort((a, b) => a - b);
  // The level most of the middle reaches (a tow hook or one stray cell is not the bumper).
  if (ys.length) { low = ys[Math.floor(ys.length * 0.3)]; cnt = ys.length; }
  if (!cnt) return null;
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const z = m.hw * reach * i / n;
    let y = underside(m, dir, z, 0.45);
    if (!fin(y)) break;
    y = Math.min(Math.max(y, low), low + 0.08);
    let x = NaN;
    for (let h = y; h <= y + 0.08; h += CELL) {
      const v = dir > 0 ? m.nose(h, z) : m.tail(h, z);
      if (fin(v) && (Number.isNaN(x) || (v - x) * dir > 0)) x = v;
    }
    if (!fin(x) || (tip - x) * dir > 0.5) break;
    pts.push({ z, x, y });
  }
  if (pts.length < 3) return null;
  const xs = calm(pts.map((p) => p.x)), yy = ease(pts.map((p) => p.y));
  pts.forEach((p, i) => { p.x = xs[i]; p.y = yy[i]; });
  return { low, pts };
}
// Both sides of a half line as one row from the left tip to the right tip.
const across = (half, ring) => {
  const out = [];
  for (let i = half.length - 1; i >= 1; i--) out.push(ring(half[i], -1));
  for (let i = 0; i < half.length; i++) out.push(ring(half[i], 1));
  return out;
};

/**
 * The kit of a body: maps from bodyMaps, `info` { ax (half wheelbase),
 * wr (wheel radius), paint, trim (material classes) }, the spoiler and
 * bumper options (core/tuning.js). Returns flat arrays { pos, nor, col,
 * cls, idx } and `parts`: [{ name, seat ('top' | 'nose' | 'tail' |
 * 'side'), start, count }] (vertex ranges; the tests check each seat).
 */
export function kitShapes(m, info, spoiler, bumper) {
  const o = { pos: [], nor: [], col: [], cls: [], idx: [], parts: [], paint: info.paint ?? PAINT_CLS, trim: info.trim ?? TRIM_CLS };
  const { x0, x1, hw } = m;
  if (spoiler > 0) {
    const xe = Math.min(rearEdge(m, 0), rearEdge(m, hw * 0.2), rearEdge(m, hw * 0.4));
    const deck = m.top(xe + 0.1, 0);
    // A body whose back end is its roof (an SUV, a van, a bus) wears a low roof spoiler; a trunk or a bed a wing.
    const tall = fin(deck) && deck >= m.roof - 0.15;
    if (spoiler === 1) {
      part(o, 'lip', 'top', () => {
        const half = [];
        // As wide as the body is up there.
        let w = m.side(xe + 0.12, (fin(deck) ? deck : m.roof) - 0.04);
        w = (fin(w) ? Math.min(w, hw) : hw) * 0.86;
        // The seat a little in from the edge (the highest of three places: a tailgate is thin).
        const seat = (e, z) => {
          let y = NaN;
          for (const d of [0.02, 0.05, 0.08]) { const v = m.top(e + d, z); if (fin(v) && (Number.isNaN(y) || v > y)) y = v; }
          return y;
        };
        const e0 = rearEdge(m, 0);
        for (let i = 0; i <= 5; i++) {
          const z = w * i / 5;
          // One edge across the car: it may sweep forward toward the corners, not jump.
          const e = Math.min(Math.max(rearEdge(m, z), e0 - 0.02), e0 + 0.14), y = seat(e, z);
          if (!fin(y) || (half.length && Math.abs(y - half[half.length - 1].y) > 0.08)) break;
          const yf = m.top(e + 0.16, z);
          half.push({ z, e, y, yf: fin(yf) ? Math.min(Math.max(yf, y - 0.04), y + 0.06) : y });
        }
        if (half.length < 2) return;
        const es = ease(half.map((p) => p.e)), ys = ease(half.map((p) => p.y));
        half.forEach((p, i) => { p.e = es[i]; p.y = ys[i]; });
        loft(o, across(half, (p, s) => [[p.e + 0.005, p.y - 0.02, s * p.z], [p.e + 0.16, p.yf - 0.02, s * p.z], [p.e - 0.02, p.y + 0.05, s * p.z]]), false);
      });
    } else {
      const big = spoiler === 3;
      const c = big ? 0.3 : 0.24, h = tall ? (big ? 0.12 : 0.06) : (big ? 0.22 : 0.11);
      // The trailing edge: a roof spoiler reaches a little past the roof, a wing stays over the car.
      let xt = tall ? xe - 0.05 : Math.max(xe + 0.03, x0 + 0.14);
      let xs = 0, zs = 0, ty = NaN;
      // (A bare frame at the back, a tractor's: the wing moves in to the first place the struts can stand.)
      for (let k = 0; k < 16 && !fin(ty); k++, xt += 0.12) {
        xs = Math.max(xt + c * 0.5, xe + 0.09); // the struts
        // They stand where the body is highest under the wing (a pickup's bed rails, else the deck).
        zs = hw * 0.5;
        ty = m.top(xs, zs);
        for (const f of [0.62, 0.74, 0.86, 0.92]) {
          const y = m.top(xs, hw * f);
          if (fin(y) && (!fin(ty) || y > ty + 0.08)) { zs = hw * f; ty = y; }
        }
        if (fin(ty)) break;
      }
      if (fin(ty)) {
        const mid = m.top(xs, 0);
        const wy = Math.max(ty, fin(mid) ? mid : ty) + h;
        const w = Math.max(hw * (big ? 0.92 : 0.82), zs + 0.06);
        const foot = (x, z) => { const y = m.top(x, z); return (fin(y) ? Math.min(y, ty + 0.03) : ty) - 0.025; };
        part(o, 'struts', 'top', () => {
          for (const s of [-1, 1]) {
            const z = s * zs;
            loft(o, [
              [[xs - 0.07, foot(xs - 0.07, z), z - 0.014], [xs + 0.08, foot(xs + 0.08, z), z - 0.014], [xs + 0.08, foot(xs + 0.08, z), z + 0.014], [xs - 0.07, foot(xs - 0.07, z), z + 0.014]],
              [[xs - 0.05, wy + 0.008, z - 0.012], [xs + 0.05, wy + 0.008, z - 0.012], [xs + 0.05, wy + 0.008, z + 0.012], [xs - 0.05, wy + 0.008, z + 0.012]],
            ], true);
          }
        });
        part(o, 'wing', 'none', () => {
          // A cambered blade, its trailing edge kicked up.
          const sec = (z) => [[xt + c, wy, z], [xt + c, wy + 0.012, z], [xt + c * 0.45, wy + 0.034, z], [xt, wy + 0.05, z], [xt, wy + 0.03, z], [xt + c * 0.5, wy + 0.004, z]];
          loft(o, [sec(-w), sec(w)], false);
          const k = big ? 1.25 : 1;
          for (const s of [-1, 1]) {
            const plate = (z) => [[xt - 0.03, wy - 0.05 * k, z], [xt + c + 0.03, wy - 0.02 * k, z], [xt + c + 0.03, wy + 0.035, z], [xt + 0.03, wy + 0.1 * k, z], [xt - 0.03, wy + 0.1 * k, z]];
            loft(o, [plate(s * w - 0.011), plate(s * w + 0.011)], true);
          }
        });
      }
    }
  }
  if (bumper > 0) {
    const track = bumper === 2;
    const front = bumperLine(m, 1, 0.9, 6), rear = bumperLine(m, -1, 0.78, 5);
    if (front) {
      part(o, 'splitter', 'nose', () => {
        const p = track ? 0.085 : 0.04;
        // A blade ahead of the bumper, its top ramping up into the bumper's underside.
        loft(o, across(front.pts, (q, s) => {
          const b = lowY(q.y - 0.022), z = s * q.z;
          return [[q.x + p, b, z], [q.x + p, b + 0.016, z], [q.x - 0.015, q.y + 0.055, z], [q.x - 0.2, q.y + 0.055, z], [q.x - 0.2, b, z]];
        }), true);
      });
      if (track) {
        part(o, 'canards', 'nose', () => {
          const yc = front.low + 0.2, half = [];
          let zw = 0;
          for (let z = 0; z <= hw; z += CELL) {
            const x = m.nose(yc, z);
            if (fin(x) && x > x1 - 0.55) zw = z;
          }
          for (const f of [0.7, 0.82, 0.93]) {
            const z = zw * f;
            let x = NaN;
            for (let y = yc; y <= yc + 0.06; y += CELL) { const v = m.nose(y, z); if (fin(v) && (Number.isNaN(x) || v > x)) x = v; }
            if (fin(x) && x > x1 - 0.55) half.push({ z, x });
          }
          if (half.length < 3) return;
          for (const s of [-1, 1]) {
            // A dive plane: rooted in the bumper's corner, wider and higher toward the wheel.
            loft(o, half.map((q, i) => {
              const out = [0.035, 0.06, 0.075][i], up = [0, 0.02, 0.05][i], y = yc + up, z = s * q.z;
              return [[q.x - 0.03, y, z], [q.x - 0.03, y + 0.012, z], [q.x + out, y + 0.012, z + s * out * 0.5], [q.x + out, y, z + s * out * 0.5]];
            }), true);
          }
        });
      }
    }
    if (rear) {
      part(o, 'diffuser', 'tail', () => {
        const p = track ? 0.05 : 0.02;
        loft(o, across(rear.pts, (q, s) => {
          const b = lowY(q.y - 0.022), z = s * q.z;
          return [[q.x - p, b, z], [q.x - p, b + 0.016, z], [q.x + 0.015, q.y + 0.055, z], [q.x + 0.22, q.y + 0.055, z], [q.x + 0.22, b, z]];
        }), true);
        if (track) {
          const last = rear.pts[rear.pts.length - 1].z;
          for (const f of [-0.6, -0.2, 0.2, 0.6]) {
            const z = f * last;
            // The line's point nearest this fin.
            let q = rear.pts[0];
            for (const r of rear.pts) if (Math.abs(r.z - Math.abs(z)) < Math.abs(q.z - Math.abs(z))) q = r;
            const b = lowY(q.y - 0.06), t = q.y + 0.05;
            loft(o, [
              [[q.x - p - 0.02, b + 0.03, z - 0.01], [q.x + 0.2, b, z - 0.01], [q.x + 0.2, t, z - 0.01], [q.x - p - 0.02, t, z - 0.01]],
              [[q.x - p - 0.02, b + 0.03, z + 0.01], [q.x + 0.2, b, z + 0.01], [q.x + 0.2, t, z + 0.01], [q.x - p - 0.02, t, z + 0.01]],
            ], true);
          }
        }
      });
    }
    // Skirts on the sills between the wheels.
    const sx0 = -info.ax + info.wr + 0.16, sx1 = info.ax - info.wr - 0.16;
    if (sx1 - sx0 > 0.4) {
      part(o, 'skirts', 'side', () => {
        const n = Math.min(8, Math.max(2, Math.ceil((sx1 - sx0) / 0.3)));
        let line = [];
        for (let i = 0; i <= n; i++) {
          const x = sx0 + (sx1 - sx0) * i / n;
          // The sill: where the flank, coming up from under the car, is nearly as wide as it gets down there.
          let wide = 0;
          for (let h = m.floor; h < m.floor + 0.55; h += CELL) { const z = m.side(x, h); if (fin(z) && z > wide) wide = z; }
          let y = NaN;
          for (let h = m.floor; h < m.floor + 0.55; h += CELL) {
            const z = m.side(x, h, true), up = m.side(x, h + CELL, true), up2 = m.side(x, h + 2 * CELL, true);
            // (The flank goes on up from there: a floor pan's edge is no sill.)
            if (fin(z) && z > wide - 0.1 && fin(up) && up > wide - 0.12 && fin(up2) && up2 > wide - 0.12) { y = h; break; }
          }
          if (!fin(y)) continue;
          let z = 0;
          for (let h = y; h <= y + 0.07; h += CELL) { const v = m.side(x, h); if (fin(v) && v > z) z = v; }
          line.push({ x, y, z });
        }
        if (line.length < 2) return;
        // One straight run: a place whose sill is somewhere else (an arch, a step) ends it.
        const sorted = line.map((q) => q.y).sort((a, b) => a - b), med = sorted[sorted.length >> 1];
        let i0 = line.length >> 1, i1 = i0;
        const ok = (q) => Math.abs(q.y - med) <= 0.07;
        if (!ok(line[i0])) return;
        while (i0 > 0 && ok(line[i0 - 1])) i0--;
        while (i1 + 1 < line.length && ok(line[i1 + 1])) i1++;
        line = line.slice(i0, i1 + 1);
        if (line.length < 2) return;
        const ys = ease(line.map((q) => q.y)), zs = ease(line.map((q) => q.z));
        line.forEach((q, i) => { q.y = ys[i]; q.z = zs[i]; });
        const d = track ? 0.035 : 0.02;
        for (const s of [-1, 1]) {
          loft(o, line.map((q) => {
            const b = lowY(q.y - d);
            return [[q.x, b, s * (q.z + 0.022)], [q.x, b + 0.014, s * (q.z + 0.026)], [q.x, q.y + 0.06, s * (q.z - 0.004)], [q.x, q.y + 0.06, s * (q.z - 0.07)], [q.x, b, s * (q.z - 0.07)]];
          }), true);
        }
      });
    }
  }
  return o;
}
