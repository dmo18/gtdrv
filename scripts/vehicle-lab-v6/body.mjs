// Vehicle Lab V6 body engine (pure JS, no three.js, deterministic).
//
// Why a new engine (diagnosis 2026-12-17, docs/VEHICLE-V6.md): the V5
// generator (scripts/vehicle-lab/families.py) lofts one rounded section
// along the car and smooths every normal, so bodies read as melted soap
// bars: no shoulder or belt crease, the nose is a flat slab with a grille
// glued on, the greenhouse is a box on top, and wheel arches are boolean
// cuts that leave the tire floating in a rounded bulge. V6 builds the car
// from designer curves instead:
//   - levels: named section lines (rocker, door bulge, shoulder crease,
//     belt, glass, roof rail, roof center), each a function of x, so
//     shoulder, belt and roof lines are controlled directly;
//   - hard levels split the smoothing (crisp creases, flat ledges);
//   - ends: every level rounds into the nose and tail with its own
//     superellipse corner, so fascias are part of the body surface;
//   - arches: points below the arch circle ride up onto it, so the arch
//     is cut into the side with a lip, and the well is lined;
//   - two lofts share the belt line: the lower body is sampled densely,
//     the greenhouse sparsely across the windshield and back glass so each
//     glass panel is one straight row (no faceting, and no glass triangle
//     sits wholly in the roof band that authored.js opaqueRoof repaints);
//   - details are patches on the exact surface (lamps, grille, seams,
//     handles, plates) or small superellipsoids (mirrors, seats, tips).
// Output: parts of plain triangle arrays (body, glass, lamps) in the game
// frame (x forward, y up, z right), the input of scripts/pack-model.mjs.

const HALF_PI = Math.PI / 2;

export function smooth(e0, e1, x) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}
export const lerp = (a, b, t) => a + (b - a) * t;

export function createBody(D) {
  const parts = { body: newPart(), glass: newPart(), lamps: newPart() };
  const L = D.levels;
  const NL = L.length;

  // ---- exact surface: level i at station parameter s ----
  // s in [0,1]: rear corner (tip at 0), [1,2]: main zone, [2,3]: front corner (tip at 3).
  function point(i, s) {
    const lv = L[i];
    let x, zs;
    const xr = D.xs[0], xf = D.xs[1];
    if (s < 1) {
      const th = (1 - s) * HALF_PI;
      const p = lv.rear.p || D.p;
      const len = xr - lv.rear.tip;
      x = xr - len * Math.pow(Math.sin(th), 2 / p);
      zs = Math.pow(Math.cos(th), 2 / p);
      const z0 = lv.z(xr);
      return finish(i, x, lv.y(x, zs), z0 * zs);
    }
    if (s > 2) {
      const th = (s - 2) * HALF_PI;
      const p = lv.front.p || D.p;
      const len = lv.front.tip - xf;
      x = xf + len * Math.pow(Math.sin(th), 2 / p);
      zs = Math.pow(Math.cos(th), 2 / p);
      const z0 = lv.z(xf);
      return finish(i, x, lv.y(x, zs), z0 * zs);
    }
    x = lerp(xr, xf, s - 1);
    return finish(i, x, lv.y(x, 1), lv.z(x));
  }
  // Wheel arches and lips.
  function finish(i, x, y, z) {
    const lv = L[i];
    let lifted = 0;
    for (const ax of D.axles) {
      const d = x - ax;
      if (lv.arch && Math.abs(d) < D.archR) {
        const ya = D.wr + Math.sqrt(D.archR * D.archR - d * d);
        if (y < ya) { y = ya; lifted = 1; }
      }
      if (lv.lip && z > 0.3) {
        const r = Math.hypot(d, y - D.wr);
        z += D.lip * Math.exp(-(((r - D.archR - 0.03) / 0.045) ** 2)) * smooth(D.wr * 0.4, D.wr * 1.2, y);
      }
    }
    return [x, y, z, lifted];
  }
  // Fractional level: straight between neighbors (as the mesh is).
  function at(l, s) {
    const i = Math.min(NL - 2, Math.max(0, Math.floor(l)));
    const t = l - i;
    const a = point(i, s), b = point(i + 1, s);
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  }
  function normalAt(l, s) {
    const h = 1e-3;
    const a = at(l, Math.max(0, s - h)), b = at(l, Math.min(3, s + h));
    const c = at(Math.max(0, l - h), s), d = at(Math.min(NL - 1, l + h), s);
    return norm(cross(sub(b, a), sub(d, c)));
  }

  // ---- lofts ----
  // stations: array of s values; levels from lo to hi; classify(face) -> {part, cls, color} | null
  function loft(stations, lo, hi, inner) {
    const grid = stations.map((s) => { const row = []; for (let i = lo; i <= hi; i++) row.push(point(i, s)); return row; });
    // smoothing strips split at hard levels
    const strips = [];
    let start = lo;
    for (let i = lo + 1; i <= hi; i++) if (L[i].hard || i === hi) { strips.push([start, i]); start = i; }
    for (const [a, b] of strips) {
      const ns = stations.length, nl = b - a + 1;
      const acc = new Float64Array(ns * nl * 3);
      const faces = [];
      for (let k = 0; k < ns - 1; k++) for (let i = a; i < b; i++) {
        const p00 = grid[k][i - lo], p10 = grid[k + 1][i - lo], p11 = grid[k + 1][i + 1 - lo], p01 = grid[k][i + 1 - lo];
        for (const tri of [[[k, i], [k + 1, i], [k + 1, i + 1]], [[k, i], [k + 1, i + 1], [k, i + 1]]]) {
          const P = tri.map(([kk, ii]) => grid[kk][ii - lo]);
          const n = cross(sub(P[1], P[0]), sub(P[2], P[0]));
          const area = Math.hypot(n[0], n[1], n[2]);
          if (area < 2e-6) continue;
          for (const [kk, ii] of tri) {
            const o = (kk * nl + (ii - a)) * 3;
            acc[o] += n[0]; acc[o + 1] += n[1]; acc[o + 2] += n[2];
          }
          const c = [(p00[0] + p10[0] + p11[0] + p01[0]) / 4, (p00[1] + p10[1] + p11[1] + p01[1]) / 4, (p00[2] + p10[2] + p11[2] + p01[2]) / 4];
          const lifted = (p00[3] + p10[3] + p11[3] + p01[3]) / 4;
          faces.push({ tri, band: i, c, lifted, s: (stations[k] + stations[k + 1]) / 2, n: norm(n) });
        }
      }
      for (const f of faces) {
        const m = D.classify(f);
        if (!m) continue;
        const pos = [], nor = [];
        for (const [kk, ii] of f.tri) {
          const p = grid[kk][ii - lo];
          const o = (kk * nl + (ii - a)) * 3;
          let n = norm([acc[o], acc[o + 1], acc[o + 2]]);
          if (Math.abs(p[2]) < 1e-6) n = norm([n[0], n[1], 0]);
          // Flat where the smoothed normal turns away from the face (folds at arch tops).
          if (m.flat || n[0] * f.n[0] + n[1] * f.n[1] + n[2] * f.n[2] < 0) n = f.n;
          pos.push([p[0], p[1], p[2]]); nor.push(n);
        }
        addTri(parts[m.part], pos, nor, m.cls, m.color, true);
        if (inner && m.part === 'body') {
          const lin = inner(f);
          if (lin) {
            const ip = pos.map((p, j) => [p[0] - nor[j][0] * lin.off, p[1] - nor[j][1] * lin.off, p[2] - nor[j][2] * lin.off]);
            const g = cross(sub(ip[2], ip[0]), sub(ip[1], ip[0]));
            const avg = [nor[0][0] + nor[1][0] + nor[2][0], nor[0][1] + nor[1][1] + nor[2][1], nor[0][2] + nor[1][2] + nor[2][2]];
            // Skip slivers the inward offset folds over (at the arch edges).
            if (g[0] * avg[0] + g[1] * avg[1] + g[2] * avg[2] < 0) addTri(parts.body, [ip[0], ip[2], ip[1]], [neg(nor[0]), neg(nor[2]), neg(nor[1])], lin.cls, lin.color, true);
          }
        }
      }
    }
  }

  // ---- patches on the exact surface ----
  // Grid over s in [s0,s1] and level-or-height; o.y = [y0,y1] picks levels by height (between o.band levels).
  function patch(o) {
    const nu = o.nu || 8, nv = o.nv || 2;
    const P = [], N = [];
    for (let a = 0; a <= nu; a++) {
      const s = lerp(o.s[0], o.s[1], a / nu);
      const row = [], nrow = [];
      for (let b = 0; b <= nv; b++) {
        const l = o.y ? levelAtY(s, lerp(o.y[0], o.y[1], b / nv), o.band || [2, 8]) : lerp(o.l[0], o.l[1], b / nv);
        const p = at(l, s), n = normalAt(l, s);
        row.push([p[0] + n[0] * o.off, p[1] + n[1] * o.off, p[2] + n[2] * o.off]);
        nrow.push(n);
      }
      P.push(row); N.push(nrow);
    }
    for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) {
      // keep the surface's outward winding (s grows with x; levels go up/inward)
      addTri(parts[o.part || 'body'], [P[a][b], P[a + 1][b], P[a + 1][b + 1]], [N[a][b], N[a + 1][b], N[a + 1][b + 1]], o.cls, o.color, o.mirror !== false);
      addTri(parts[o.part || 'body'], [P[a][b], P[a + 1][b + 1], P[a][b + 1]], [N[a][b], N[a + 1][b + 1], N[a][b + 1]], o.cls, o.color, o.mirror !== false);
    }
  }
  function levelAtY(s, y, band) {
    let prev = point(band[0], s);
    if (y <= prev[1]) return band[0];
    for (let i = band[0] + 1; i <= band[1]; i++) {
      const p = point(i, s);
      if (y <= p[1]) return i - 1 + (y - prev[1]) / Math.max(1e-6, p[1] - prev[1]);
      prev = p;
    }
    return band[1];
  }
  // s for a world x in the main zone (or a corner when x lies past xs).
  function sAtX(x, level) {
    if (x >= D.xs[0] && x <= D.xs[1]) return 1 + (x - D.xs[0]) / (D.xs[1] - D.xs[0]);
    const front = x > D.xs[1];
    let lo = front ? 2 : 0, hi = front ? 3 : 1;
    for (let k = 0; k < 40; k++) {
      const m = (lo + hi) / 2;
      const px = point(level, m)[0];
      if (px < x) lo = m; else hi = m;
    }
    return (lo + hi) / 2;
  }
  // s on a corner where level `level` reaches half-width z.
  function sAtZ(z, level, front) {
    let lo = front ? 2 : 0, hi = front ? 3 : 1;
    for (let k = 0; k < 40; k++) {
      const m = (lo + hi) / 2;
      const pz = point(level, m)[2];
      if (front ? pz > z : pz < z) lo = m; else hi = m;
    }
    return (lo + hi) / 2;
  }

  // ---- small solids ----
  // Superellipsoid at c with radii r; e: squareness (0.2 boxy .. 1 round).
  function blob(c, r, e, cls, color, part = 'body', mirror = true, nu = 12, nv = 8) {
    const fn = (w, m) => Math.sign(w) * Math.pow(Math.abs(w), m);
    const P = (u, v) => {
      const cu = Math.cos(u), su = Math.sin(u), cv = Math.cos(v), sv = Math.sin(v);
      return [c[0] + r[0] * fn(cv, e) * fn(cu, e), c[1] + r[1] * fn(sv, e), c[2] + r[2] * fn(cv, e) * fn(su, e)];
    };
    const Nn = (u, v) => {
      const cu = Math.cos(u), su = Math.sin(u), cv = Math.cos(v), sv = Math.sin(v);
      return norm([fn(cv, 2 - e) * fn(cu, 2 - e) / r[0], fn(sv, 2 - e) / r[1], fn(cv, 2 - e) * fn(su, 2 - e) / r[2]]);
    };
    for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) {
      const u0 = (a / nu) * 2 * Math.PI, u1 = ((a + 1) / nu) * 2 * Math.PI;
      const v0 = -HALF_PI + (b / nv) * Math.PI, v1 = -HALF_PI + ((b + 1) / nv) * Math.PI;
      const q = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
      const p = q.map(([u, v]) => P(u, v)), n = q.map(([u, v]) => Nn(u, v));
      // outward: (u1-u0) x (v1-v0) on a sphere with u around y from +x toward +z points inward; flip.
      addTri(parts[part], [p[0], p[2], p[1]], [n[0], n[2], n[1]], cls, color, mirror);
      addTri(parts[part], [p[0], p[3], p[2]], [n[0], n[3], n[2]], cls, color, mirror);
    }
  }
  function quad(a, b, c, d, cls, color, part = 'body', mirror = true) {
    const n = norm(cross(sub(b, a), sub(c, a)));
    addTri(parts[part], [a, b, c], [n, n, n], cls, color, mirror);
    addTri(parts[part], [a, c, d], [n, n, n], cls, color, mirror);
  }

  return { parts, point, at, normalAt, loft, patch, levelAtY, sAtX, sAtZ, blob, quad };
}

function newPart() { return { position: [], normal: [], color: [], cls: [] }; }
function addTri(part, P, N, cls, color, mirror) {
  const push = (p, n) => {
    part.position.push(p[0], p[1], p[2]); part.normal.push(n[0], n[1], n[2]);
    part.color.push(color[0], color[1], color[2]); part.cls.push(cls);
  };
  for (let j = 0; j < 3; j++) push(P[j], N[j]);
  if (mirror) for (const j of [0, 2, 1]) push([P[j][0], P[j][1], -P[j][2]], [N[j][0], N[j][1], -N[j][2]]);
}
export function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
export function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
export function norm(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
const neg = (a) => [-a[0], -a[1], -a[2]];
