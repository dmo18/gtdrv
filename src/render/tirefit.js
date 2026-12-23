// A proper tire on every wheel. The wheels come from three places (the
// procedural builder, the Blender models, the reduced levels made from
// them) and their tires were plain smooth bands, twelve-sided in traffic.
// This takes a wheel, finds its tire (the rubber ring outside the rim),
// and puts one made here in its place, in the same radius and width and
// in no more triangles than the one it replaces: a rounded shoulder, a
// tread with grooves and blocks that show the spin, a sidewall with a rim
// protector and a raised lettering band. Pure numbers (no three.js);
// test/tirefit.test.js. Wheel frame: the axle along z, the outer face +z.

// Linear shades (a wheel material floors its rubber at 0.014, vehiclemats.js TIRE_FLOOR): the sidewall, its raised
// lettering, the rim protector, the shoulder, the tread's blocks (two, turn about) and its grooves.
const g = (v) => [v, v, v * 1.06];
const fin = Number.isFinite;
const WALL = g(0.021), LETTER = g(0.06), GUARD = g(0.034), EDGE = g(0.027);
const BLOCK = [g(0.04), g(0.026)], GROOVE = g(0.008);
export const TIRE_MIN_TRIS = 60; // a lighter tire (the mid distance wheel) is left as it is

/** The tire of a wheel: { tris (its triangle count), keep (index list without it), ri, ro, z0, z1, bz (the least z of the outer bead) }, or null. */
export function findTire(w, rubber) {
  const p = w.pos, c = w.cls, ix = w.idx, k = w.col, nv = c.length;
  // (Each corner's radius and whether it is dark rubber, once: a wheel is made while the game runs.)
  const R = new Float32Array(nv), D = new Uint8Array(nv);
  let ro = 0;
  for (let i = 0; i < nv; i++) {
    const r = Math.sqrt(p[i * 3] * p[i * 3] + p[i * 3 + 1] * p[i * 3 + 1]);
    R[i] = r;
    if (c[i] === rubber) {
      if (r > ro) ro = r;
      if (k[i * 3] + k[i * 3 + 1] + k[i * 3 + 2] < 0.3) D[i] = 1;
    }
  }
  if (!(ro > 0)) return null;
  // The tire is the dark rubber outside the rim: the rim is as far out as anything bright or not
  // rubber reaches (one model's bright rim lip carries the rubber class; a hub cap, a barrel or an
  // arch liner in dark rubber nearer the axle is no tire and stays).
  let rim = 0;
  for (let i = 0; i < nv; i++) if (!D[i] && R[i] > rim && R[i] < ro * 0.97) rim = R[i];
  if (rim < ro * 0.4) rim = ro * 0.62;
  const lim = rim - 0.004;
  const keep = new Uint32Array(ix.length);
  let nk = 0, tris = 0, ri = ro, z0 = Infinity, z1 = -Infinity;
  for (let t = 0; t + 2 < ix.length; t += 3) {
    const a = ix[t], b = ix[t + 1], d = ix[t + 2], ra = R[a], rb = R[b], rd = R[d];
    // (By its middle: a sidewall strip may start in under the rim's lip. A reduced wheel's sidewall
    // ends on corners it shares with the rim, grayed by the mix: rubber that reaches out past the
    // rim from one dark corner is tire all the same, or its inner half stays behind as a ring of teeth.)
    const all = D[a] && D[b] && D[d];
    const out = !all && c[a] === rubber && c[b] === rubber && c[d] === rubber && (D[a] || D[b] || D[d]) && Math.max(ra, rb, rd) > rim + 0.01;
    // (A reduced sidewall is one strip of long triangles from well inside the rim's edge to the tread: all of it goes.)
    if ((all || out) && ((ra + rb + rd) / 3 >= lim || (Math.max(ra, rb, rd) > rim + 0.01 && Math.min(ra, rb, rd) >= rim * 0.7))) {
      tris++;
      for (let j = 0; j < 3; j++) {
        const i = ix[t + j], r = R[i], z = p[i * 3 + 2];
        if (r < ri) ri = r;
        if (r < lim) continue; // the part under the lip is not the tire's width
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
    } else { keep[nk++] = a; keep[nk++] = b; keep[nk++] = d; }
  }
  if (tris < TIRE_MIN_TRIS || ro - ri < 0.02 || z1 - z0 < 0.04) return null;
  ri = Math.min(rim, ro - 0.02);
  // The rim's edge, as what is left shows it: how far out its face stands, its color and its class.
  // A rim is a polygon (16 to 20 sides drawn, 30 to 48 modeled, an uneven ring once reduced) inside a
  // round tire, and the eye reads the wheel by that edge: retire() lays a round lip over it.
  let edge = 0, lip = -Infinity;
  for (let t = 0; t < nk; t++) { const r = R[keep[t]]; if (r > edge && r <= ro) edge = r; }
  let s0 = 0, s1 = 0, s2 = 0, n = 0, lipCls = -1, most = 0;
  const votes = new Uint32Array(16);
  for (let t = 0; t < nk; t++) {
    const i = keep[t];
    if (R[i] < edge - 0.012) continue;
    if (p[i * 3 + 2] > lip) lip = p[i * 3 + 2];
    if (D[i]) continue;
    s0 += k[i * 3]; s1 += k[i * 3 + 1]; s2 += k[i * 3 + 2]; n++;
    const cl = c[i] & 15;
    if (++votes[cl] > most) { most = votes[cl]; lipCls = cl; }
  }
  const rimLip = n && edge > ro * 0.4 && fin(lip) ? { r: Math.min(edge, ri), z: Math.min(lip + 0.003, z1), col: [s0 / n, s1 / n, s2 / n], cls: lipCls } : null;
  const bz = rimLip ? rimLip.z : -Infinity;
  return { tris, keep: keep.subarray(0, nk), ri, ro, z0, z1, bz, lip: rimLip };
}

/**
 * The tire's cross section for a budget of rows: [[r, z, band], ...] from
 * the outer bead over the tread to the inner bead; `band` names the strip
 * that starts at that point. r and z as shares: r 0 the bead, 1 the tread;
 * z -1 the inner face, 1 the outer face.
 */
export function tireSection(rows) {
  const outer = rows >= 10 ? [[0, 0.8, 'guard'], [0.3, 1, 'letter'], [0.55, 1, 'wall'], [0.9, 0.88, 'edge']]
    : rows >= 7 ? [[0, 0.82, 'guard'], [0.3, 1, 'letter'], [0.72, 0.98, 'edge']]
      : rows >= 4 ? [[0, 0.84, 'letter'], [0.62, 1, 'edge']] : [[0, 0.86, 'wall']];
  const tread = rows >= 10 ? [[0.74, 'block'], [0.4, 'groove'], [0.29, 'block'], [-0.29, 'groove'], [-0.4, 'block']]
    : rows >= 6 ? [[0.76, 'block'], [0.09, 'groove'], [-0.09, 'block']]
      : rows === 5 ? [[0.76, 'block'], [0, 'block2']] : rows === 4 ? [[0.76, 'block']] : [[0.94, 'block']];
  // The plainest cut has no bulge to its wall, so its shoulders stand square: as wide, seen from ahead, as the round ones.
  const back = rows >= 4 ? 0.76 : 0.94;
  const out = rows >= 4 ? outer.slice() : [[0, 1, 'wall']];
  for (const [z, band] of tread) out.push([1, z, band]);
  // (Two rows: the wall that shows and the tread; the wall under the car is left open, as the reduced wheels had it.)
  if (rows === 2) out.push([1, -back, '']);
  else out.push([1, -back, 'wall'], [0, -0.86, '']);
  return out;
}

/** The fewest sides a tire is made with: under this its outline reads as a polygon on a phone held close. */
export const TIRE_MIN_SIDES = 32;

/**
 * Segments and rows for a triangle budget: round first, then detail (the
 * owner, 0.58.72: "still hexagons, not circles"). Forty sides or more when
 * the budget has them, never fewer than TIRE_MIN_SIDES: the lightest tire
 * (two rows, 128 triangles) is made even where the one it replaces was
 * lighter, down to TIRE_MIN_TRIS. `more` strips of the same sides come out of
 * the budget too (the rim's lip).
 */
export function tireCut(budget, more = 0) {
  if (budget < TIRE_MIN_TRIS) return null;
  // (Rows here are strips of quads: two triangles a segment each.) Forty sides or more if that
  // spends nearly all of the budget; else the most triangles (a wheel keeps the detail it was given).
  for (const [least, share] of [[40, 0.88], [TIRE_MIN_SIDES, 0]]) {
    let best = null, most = 0;
    for (const rows of [10, 7, 5, 4, 3, 2]) {
      const seg = Math.min(56, Math.floor(budget / (2 * (rows + more)) / 2) * 2), n = 2 * seg * (rows + more);
      if (seg >= least && n > most) { most = n; best = { seg, rows }; }
    }
    if (best && most >= budget * share) return best;
  }
  return { seg: TIRE_MIN_SIDES, rows: 2 };
}

/**
 * The wheel with a made tire in place of its own: w is { pos, nor, col,
 * cls, idx } (flat arrays); returns new arrays of the same kind (and `uv`
 * zeros when w has one), or null when the wheel has no tire to replace.
 * No more triangles than before, but for a tire lighter than the roundest plain one (tireCut).
 */
export function retire(w, rubber) {
  const t = findTire(w, rubber);
  if (!t) return null;
  // (The rim's lip is one more strip, out of the same budget.)
  const cut = tireCut(t.tris, t.lip ? 1 : 0);
  if (!cut) return null;
  const { seg } = cut, sec = tireSection(cut.rows);
  const zc = (t.z0 + t.z1) / 2, h = (t.z1 - t.z0) / 2, sw = t.ro - t.ri;
  const P = sec.map(([r, z]) => [t.ri + sw * r, zc + h * z]);
  if (t.bz > P[0][1]) P[0][1] = t.bz;
  // A smooth normal at each point of the section (in the r, z plane), away from the tire's core.
  const N = P.map((q, i) => {
    let nr = 0, nz = 0;
    for (const [a, b] of [[i - 1, i], [i, i + 1]]) {
      if (a < 0 || b >= P.length) continue;
      let er = P[b][1] - P[a][1], ez = -(P[b][0] - P[a][0]);
      const mr = (P[a][0] + P[b][0]) / 2 - (t.ri + sw * 0.45), mz = (P[a][1] + P[b][1]) / 2 - zc;
      if (er * mr + ez * mz < 0) { er = -er; ez = -ez; }
      const l = Math.hypot(er, ez) || 1;
      nr += er / l; nz += ez / l;
    }
    const l = Math.hypot(nr, nz) || 1;
    return [nr / l, nz / l];
  });
  // Typed arrays of the final size, filled in place (a wheel is made while the game runs: an
  // authored one took 5 ms as plain arrays, a frame and more on a phone).
  const strips = cut.rows + (t.lip ? 1 : 0), n0 = w.pos.length / 3, nv = n0 + strips * seg * 4, k0 = t.keep.length;
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), cls = new Float32Array(nv);
  pos.set(w.pos); nor.set(w.nor); col.set(w.col); cls.set(w.cls);
  const idx = new Uint32Array(k0 + strips * seg * 6);
  idx.set(t.keep);
  const cs = new Float64Array(seg + 1), sn = new Float64Array(seg + 1);
  for (let i = 0; i <= seg; i++) { const a = ((i % seg) / seg) * Math.PI * 2; cs[i] = Math.cos(a); sn[i] = Math.sin(a); }
  let v = n0, q = k0;
  // One corner of a quad: radius r, height z, turn i; normal (nr, nz) in the section's plane.
  const put = (r, z, i, nr, nz, c, cl) => {
    pos[v * 3] = r * cs[i]; pos[v * 3 + 1] = r * sn[i]; pos[v * 3 + 2] = z;
    nor[v * 3] = nr * cs[i]; nor[v * 3 + 1] = nr * sn[i]; nor[v * 3 + 2] = nz;
    col[v * 3] = c[0]; col[v * 3 + 1] = c[1]; col[v * 3 + 2] = c[2];
    cls[v++] = cl;
  };
  const quad = (base, flip) => {
    if (flip) { idx[q++] = base; idx[q++] = base + 2; idx[q++] = base + 1; idx[q++] = base; idx[q++] = base + 3; idx[q++] = base + 2; }
    else { idx[q++] = base; idx[q++] = base + 1; idx[q++] = base + 2; idx[q++] = base; idx[q++] = base + 2; idx[q++] = base + 3; }
  };
  // The maker's name, twice round the wall: two short raised arcs opposite each other.
  const half = seg >> 1, arc = Math.max(1, Math.round(seg / 7));
  for (let k = 0; k + 1 < P.length; k++) {
    const band = sec[k][2];
    // Wound outward: the strip's own face against its normal.
    const da = (Math.PI * 2) / seg, e1 = [P[k][0] * (Math.cos(da) - 1), P[k][0] * Math.sin(da), 0], e2 = [P[k + 1][0] * Math.cos(da) - P[k][0], P[k + 1][0] * Math.sin(da), P[k + 1][1] - P[k][1]];
    const gx = e1[1] * e2[2] - e1[2] * e2[1], gz = e1[0] * e2[1] - e1[1] * e2[0];
    const flip = gx * (N[k][0] + N[k + 1][0]) + gz * (N[k][1] + N[k + 1][1]) < 0;
    for (let i = 0; i < seg; i++) {
      const c = band === 'groove' ? GROOVE : band === 'block' ? BLOCK[i % 2] : band === 'block2' ? BLOCK[(i + 1) % 2]
        : band === 'letter' ? (i % half < arc ? LETTER : WALL) : band === 'guard' ? GUARD : band === 'edge' ? EDGE : WALL;
      const base = v;
      put(P[k][0], P[k][1], i, N[k][0], N[k][1], c, rubber);
      put(P[k][0], P[k][1], i + 1, N[k][0], N[k][1], c, rubber);
      put(P[k + 1][0], P[k + 1][1], i + 1, N[k + 1][0], N[k + 1][1], c, rubber);
      put(P[k + 1][0], P[k + 1][1], i, N[k + 1][0], N[k + 1][1], c, rubber);
      quad(base, flip);
    }
  }
  if (t.lip) {
    // The rim's lip: a round band from just inside the rim's edge out to the bead, proud of the rim's face.
    const r0 = t.lip.r * 0.93, r1 = P[0][0], z = t.lip.z, zb = P[0][1];
    for (let i = 0; i < seg; i++) {
      const base = v;
      put(r0, z, i, 0, 1, t.lip.col, t.lip.cls);
      put(r0, z, i + 1, 0, 1, t.lip.col, t.lip.cls);
      put(r1, zb, i + 1, 0, 1, t.lip.col, t.lip.cls);
      put(r1, zb, i, 0, 1, t.lip.col, t.lip.cls);
      quad(base, true);
    }
  }
  const out = { pos, nor, col, cls, idx, tris: idx.length / 3, was: w.idx.length / 3, seg, rows: cut.rows };
  if (w.uv) { out.uv = new Float32Array(nv * 2); out.uv.set(w.uv); }
  return out;
}
