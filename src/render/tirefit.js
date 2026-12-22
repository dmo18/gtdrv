// A proper tire on every wheel. The wheels come from three places (the
// procedural builder, the Blender models, the reduced levels made from
// them) and their tires were plain smooth bands, twelve-sided in traffic.
// This takes a wheel, finds its tire (the rubber ring outside the rim),
// and puts one made here in its place, in the same radius and width and
// in no more triangles than the one it replaces: a rounded shoulder, a
// tread with grooves and blocks that show the spin, a sidewall with a rim
// protector and a raised lettering band. Pure numbers (no three.js);
// test/tirefit.test.js. Wheel frame: the axle along z, the outer face +z.

// Linear shades (the rubber class of vehiclemats.js floors them at 0.014): the sidewall, its raised
// lettering, the rim protector, the shoulder, the tread's blocks (two, turn about) and its grooves.
const g = (v) => [v, v, v * 1.06];
const WALL = g(0.021), LETTER = g(0.06), GUARD = g(0.034), EDGE = g(0.027);
const BLOCK = [g(0.04), g(0.026)], GROOVE = g(0.008);
export const TIRE_MIN_TRIS = 60; // a lighter tire (the mid distance wheel) is left as it is

/** The tire of a wheel: { tris (its triangle count), keep (index list without it), ri, ro, z0, z1 }, or null. */
export function findTire(w, rubber) {
  const p = w.pos, c = w.cls, ix = w.idx;
  let ro = 0;
  for (let i = 0; i < c.length; i++) if (c[i] === rubber) { const r = Math.hypot(p[i * 3], p[i * 3 + 1]); if (r > ro) ro = r; }
  if (!(ro > 0)) return null;
  // The tire is the dark rubber outside the rim: the rim is as far out as anything bright or not
  // rubber reaches (one model's bright rim lip carries the rubber class; a hub cap, a barrel or an
  // arch liner in dark rubber nearer the axle is no tire and stays).
  const k = w.col;
  const dark = (i) => c[i] === rubber && k[i * 3] + k[i * 3 + 1] + k[i * 3 + 2] < 0.3;
  let rim = 0;
  for (let i = 0; i < c.length; i++) if (!dark(i)) { const r = Math.hypot(p[i * 3], p[i * 3 + 1]); if (r > rim && r < ro * 0.97) rim = r; }
  if (rim < ro * 0.4) rim = ro * 0.62;
  const lim = rim - 0.004;
  const rad = (i) => Math.hypot(p[i * 3], p[i * 3 + 1]);
  const keep = [];
  let tris = 0, ri = ro, z0 = Infinity, z1 = -Infinity;
  for (let t = 0; t + 2 < ix.length; t += 3) {
    const a = ix[t], b = ix[t + 1], d = ix[t + 2];
    // (By its middle: a sidewall strip may start in under the rim's lip. A reduced wheel's sidewall
    // ends on corners it shares with the rim, grayed by the mix: rubber that reaches out past the
    // rim from one dark corner is tire all the same, or its inner half stays behind as a ring of teeth.)
    const all = dark(a) && dark(b) && dark(d);
    const out = c[a] === rubber && c[b] === rubber && c[d] === rubber && (dark(a) || dark(b) || dark(d)) && Math.max(rad(a), rad(b), rad(d)) > rim + 0.01;
    // (A reduced sidewall is one strip of long triangles from well inside the rim's edge to the tread: all of it goes.)
    const far = Math.max(rad(a), rad(b), rad(d)) > rim + 0.01 && Math.min(rad(a), rad(b), rad(d)) >= rim * 0.7;
    if ((all || out) && ((rad(a) + rad(b) + rad(d)) / 3 >= lim || far)) {
      tris++;
      for (const i of [a, b, d]) {
        const r = rad(i), z = p[i * 3 + 2];
        if (r < ri) ri = r;
        if (r < lim) continue; // the part under the lip is not the tire's width
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
    } else keep.push(a, b, d);
  }
  if (tris < TIRE_MIN_TRIS || ro - ri < 0.02 || z1 - z0 < 0.04) return null;
  ri = Math.min(rim, ro - 0.02);
  return { tris, keep, ri, ro, z0, z1 };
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
  out.push([1, -back, 'wall'], [0, -0.86, '']);
  return out;
}

/** Segments and rows for a triangle budget: round first, then detail. */
export function tireCut(budget) {
  // (Rows here are strips of quads: two triangles a segment each.)
  for (const [seg, rows] of [[32, 10], [28, 10], [24, 10], [28, 7], [24, 7], [20, 7], [20, 5], [20, 4], [18, 4], [16, 4], [16, 3], [14, 3], [12, 3], [10, 3]]) {
    if (2 * seg * rows > budget) continue;
    // Spend what is left on roundness, so a wheel keeps the detail it was given.
    let n = seg;
    while (n < 40 && 2 * (n + 2) * rows <= budget) n += 2;
    return { seg: n, rows };
  }
  return null;
}

/**
 * The wheel with a made tire in place of its own: w is { pos, nor, col,
 * cls, idx } (flat arrays); returns new arrays of the same kind (and `uv`
 * zeros when w has one), or null when the wheel has no tire to replace.
 * Never more triangles than before.
 */
export function retire(w, rubber) {
  const t = findTire(w, rubber);
  if (!t) return null;
  const cut = tireCut(t.tris);
  if (!cut) return null;
  const { seg } = cut, sec = tireSection(cut.rows);
  const pos = Array.from(w.pos), nor = Array.from(w.nor), col = Array.from(w.col), cls = Array.from(w.cls), idx = t.keep;
  const zc = (t.z0 + t.z1) / 2, h = (t.z1 - t.z0) / 2, sw = t.ro - t.ri;
  const P = sec.map(([r, z]) => [t.ri + sw * r, zc + h * z]);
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
  // The maker's name, twice round the wall: two short raised arcs opposite each other.
  const half = seg >> 1, arc = Math.max(1, Math.round(seg / 7));
  for (let k = 0; k + 1 < P.length; k++) {
    const band = sec[k][2];
    // Wound outward: the strip's own face against its normal.
    const da = (Math.PI * 2) / seg, e1 = [P[k][0] * (Math.cos(da) - 1), P[k][0] * Math.sin(da), 0], e2 = [P[k + 1][0] * Math.cos(da) - P[k][0], P[k + 1][0] * Math.sin(da), P[k + 1][1] - P[k][1]];
    const gx = e1[1] * e2[2] - e1[2] * e2[1], gz = e1[0] * e2[1] - e1[1] * e2[0];
    const flip = gx * (N[k][0] + N[k + 1][0]) + gz * (N[k][1] + N[k + 1][1]) < 0;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const c = band === 'groove' ? GROOVE : band === 'block' ? BLOCK[i % 2] : band === 'block2' ? BLOCK[(i + 1) % 2]
        : band === 'letter' ? (i % half < arc ? LETTER : WALL) : band === 'guard' ? GUARD : band === 'edge' ? EDGE : WALL;
      const base = pos.length / 3;
      for (const [a, j] of [[a0, k], [a1, k], [a1, k + 1], [a0, k + 1]]) {
        const ca = Math.cos(a), sa = Math.sin(a);
        pos.push(P[j][0] * ca, P[j][0] * sa, P[j][1]);
        nor.push(N[j][0] * ca, N[j][0] * sa, N[j][1]);
        col.push(c[0], c[1], c[2]);
        cls.push(rubber);
      }
      if (flip) idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
      else idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const out = { pos, nor, col, cls, idx, tris: idx.length / 3, was: w.idx.length / 3, seg, rows: cut.rows };
  if (w.uv) out.uv = Array.from(w.uv).concat(new Array((pos.length / 3 - w.uv.length / 2) * 2).fill(0));
  return out;
}
