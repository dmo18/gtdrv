// Person body geometry for render/personmesh.js: a sculpted, clothed human
// figure built from lofted surfaces with smooth normals, colored per
// vertex (clothing, skin, hair, a little baked shading) and skinned to the
// person skeleton. Two detail levels: near (about 2k triangles, face
// details, thumbs, collars) and far (a few hundred triangles, same
// silhouette). Proportions follow a 1.78 m adult at about 7.5 heads.
// Pure geometry: three.js is used only for the BufferGeometry container.
import * as THREE from 'three';
import { HERO_HEAD } from './models/hero-head.gen.js';
import { peopleV2 } from '../core/peoplestyle.js';

// ---- skeleton (shared with personmesh.js) ---------------------------------------
export const HIP_Y = 0.9;
export const SHOULDER_Y = 1.42;
export const NECK_Y = 0.56; // head bone above the torso bone
export const KNEE_DY = -0.44; // knee bone below the hip joint
export const ELBOW_DY = -0.3; // elbow bone below the shoulder joint
export const LEG_Z = 0.092;
export const B = { body: 0, torso: 1, head: 2, legL: 3, kneeL: 4, legR: 5, kneeR: 6, armL: 7, elbowL: 8, armR: 9, elbowR: 10 };
// Half the shoulder width (arm joint from the center line) for a build.
/** How much larger than life the head is drawn (about the neck joint). */
export const HEAD_SCALE = 1.17;
/** The enlarged head sits this much lower (meters): a shorter neck. */
export const HEAD_DROP = 0.022;
export const armZ = (build) => 0.174 + build * 0.014;

// ---- color helpers ---------------------------------------------------------------
const cache = new Map();
export function lin(hex) {
  let c = cache.get(hex);
  if (!c) {
    const t = new THREE.Color().setHex(hex);
    c = [t.r, t.g, t.b];
    cache.set(hex, c);
  }
  return c;
}
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---- mesh builder -------------------------------------------------------------------
// Colors are stored at half value (some lit cloth goes a little past 1);
// the person material's color, PERSON_COLOR_GAIN, doubles them back.
const COLOR_SCALE = 0.5;
export const PERSON_COLOR_GAIN = 1 / COLOR_SCALE;
class Build {
  constructor(far, crowd = false) {
    this.far = far;
    this.crowd = crowd; // the far crowd's shared figure: the far body, coarser still (render/crowd.js)
    this.p = [];
    this.n = [];
    this.c = [];
    this.si = [];
    this.sw = [];
    this.i = [];
    this.count = 0;
  }
  // Compact attributes (2026-12-18): normals and colors in 16 bits, bone
  // indexes and weights in bytes, normalized where they are fractions:
  // 32 bytes a vertex instead of 60, the same look (every look's
  // two bodies are built at the start, so this is memory held all game).
  geometry() {
    const g = new THREE.BufferGeometry();
    const n = this.count;
    const nor = new Int16Array(n * 3), col = new Uint16Array(n * 3), si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4);
    for (let i = 0; i < n * 3; i++) {
      nor[i] = Math.round(Math.max(-1, Math.min(1, this.n[i])) * 32767);
      col[i] = Math.round(Math.max(0, Math.min(1, this.c[i] * COLOR_SCALE)) * 65535);
    }
    for (let v = 0; v < n; v++) {
      for (let j = 0; j < 4; j++) si[v * 4 + j] = this.si[v * 4 + j];
      // Weights in 1/255 steps that still add up to 1.
      const w1 = Math.round(this.sw[v * 4 + 1] * 255);
      sw[v * 4] = 255 - w1;
      sw[v * 4 + 1] = w1;
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    g.userData.triangles = this.i.length / 3;
    return g;
  }
}

// A closed grid surface: K rows of S points, wrapping around in s. Each
// point { x, y, z, col, b0, b1, w }; each row has a center { x, y, z }
// used to orient normals outward. Normals come from the grid itself
// (finite differences), so every surface is smooth shaded.
function surface(bd, rows, centers, ao = 0.16) {
  const K = rows.length, S = rows[0].length;
  const base = bd.count;
  for (let k = 0; k < K; k++) {
    const r = rows[k], rp = rows[Math.max(0, k - 1)], rn = rows[Math.min(K - 1, k + 1)];
    const C = centers[k];
    for (let s = 0; s < S; s++) {
      const P = r[s];
      const A = r[(s + 1) % S], Z = r[(s + S - 1) % S];
      const tsx = A.x - Z.x, tsy = A.y - Z.y, tsz = A.z - Z.z;
      const tkx = rn[s].x - rp[s].x, tky = rn[s].y - rp[s].y, tkz = rn[s].z - rp[s].z;
      let nx = tsy * tkz - tsz * tky, ny = tsz * tkx - tsx * tkz, nz = tsx * tky - tsy * tkx;
      let l = Math.hypot(nx, ny, nz);
      const ox = P.x - C.x, oy = P.y - C.y, oz = P.z - C.z;
      if (l < 1e-9) {
        // Degenerate (a pole): point away from the center.
        nx = ox;
        ny = oy;
        nz = oz;
        l = Math.hypot(nx, ny, nz) || 1;
      } else if (nx * ox + ny * oy + nz * oz < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      nx /= l;
      ny /= l;
      nz /= l;
      if (P.level) {
        // A level normal (where two parts run into each other: both shade alike, so their meeting line does not show).
        const h = Math.hypot(nx, nz);
        if (h > 1e-6) { nx /= h; nz /= h; ny = 0; }
      }
      // Baked occlusion: faces turned down get darker, plus the point's own
      // factor (creases, inner limbs).
      const occ = (1 - ao * Math.max(0, -ny)) * (P.occ ?? 1);
      bd.p.push(P.x, P.y, P.z);
      bd.n.push(nx, ny, nz);
      bd.c.push(P.col[0] * occ, P.col[1] * occ, P.col[2] * occ);
      bd.si.push(P.b0, P.b1 || 0, 0, 0);
      bd.sw.push(1 - (P.w || 0), P.w || 0, 0, 0);
      bd.count++;
    }
  }
  const N = bd.n;
  const at = (k, s) => base + k * S + (s % S);
  for (let k = 0; k < K - 1; k++) {
    for (let s = 0; s < S; s++) {
      const a = at(k, s), b = at(k, s + 1), c = at(k + 1, s + 1), d = at(k + 1, s);
      tri(bd, N, a, b, c);
      tri(bd, N, a, c, d);
    }
  }
}
function tri(bd, N, a, b, c) {
  const P = bd.p;
  const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
  const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
  const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
  if (fx * fx + fy * fy + fz * fz < 1e-14) return; // degenerate at a pole
  const sx = N[a * 3] + N[b * 3] + N[c * 3], sy = N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1], sz = N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2];
  if (fx * sx + fy * sy + fz * sz >= 0) bd.i.push(a, b, c);
  else bd.i.push(a, c, b);
}

// Superellipse coordinate.
const se = (t, p) => Math.sign(t) * Math.pow(Math.abs(t), 2 / p);
// Column angles, denser toward the front (a = 0, +x) where the detail is.
// `cuts` (angles from the front, mirrored to both sides) get a doubled
// column so a color edge there (a jacket opening, a vest side) is crisp
// instead of a sawtooth across the triangles.
function angles(S, q = 1.25, cuts = null) {
  let out = [];
  for (let s = 0; s < S; s++) {
    const x = (s / S) * 2 - 1;
    out.push(Math.PI * Math.sign(x) * Math.pow(Math.abs(x), q));
  }
  if (cuts) {
    const e = 0.002;
    out = out.filter((a) => cuts.every((c) => Math.abs(Math.abs(a) - c) > 0.09));
    for (const c of cuts) out.push(-c - e, -c + e, c - e, c + e);
    out.sort((a, b) => a - b);
  }
  return out;
}

// Loft along y: rings { y, f (radius toward +x), b (toward -x), w (half
// width along z), cx, p (superellipse power), col (array or fn(ca, sa, y)),
// occ, bones: fn(y) -> [b0, b1, w] }. `cz` is the loft's z center. Far
// LOD keeps every other ring (plus those marked keep) and half the columns.
function loftY(bd, rings, seg, cz, bones, opt = {}) {
  let list = rings;
  if (bd.far) list = rings.filter((r, k) => r.keep || k % 2 === 0 || k === rings.length - 1);
  const S = bd.crowd ? Math.max(4, Math.round(seg * 0.4)) : bd.far ? Math.max(opt.minFar || 5, Math.round(seg * 0.5)) : seg;
  const A = angles(S, opt.q ?? 1.25, bd.far ? null : opt.cuts);
  const rows = [], centers = [];
  for (const R of list) {
    const row = [];
    let [b0, b1, w] = bones(R.y);
    const p = R.p ?? opt.p ?? 2.2;
    for (let s = 0; s < A.length; s++) {
      const ca = Math.cos(A[s]), sa = Math.sin(A[s]);
      if (opt.boneAt) [b0, b1, w] = opt.boneAt(R.y, ca, sa);
      const u = se(ca, p), v = se(sa, p);
      const x = (R.cx || 0) + (ca > 0 ? R.f : R.b) * u;
      const z = cz + (R.dz || 0) + R.w * v;
      const col = typeof R.col === 'function' ? R.col(ca, sa, R.y) : R.col;
      let occ = (R.occ ?? 1) * (opt.grad ? opt.grad(R.y) : 1);
      if (opt.inner) occ *= 1 - opt.inner * Math.max(0, -sa * Math.sign(cz)); // limb side facing the body
      row.push({ x, y: R.y + (R.dy ? R.dy(ca, sa) : 0), z, col, occ, b0, b1, w, level: R.level });
    }
    rows.push(row);
    centers.push({ x: R.cx || 0, y: R.y, z: cz });
  }
  surface(bd, rows, centers, opt.ao);
}

// Ellipsoid-like blob around (cx, cy, cz) with radii rx, ry, rz. `opt`:
// p (superellipse power), seg, rows, v0 (start latitude 0..1), deform(pt,
// nx, ny, nz), col(nx, ny, nz) or color, bone, occ.
function blob(bd, cx, cy, cz, rx, ry, rz, col, bone, opt = {}) {
  const S = bd.crowd ? Math.max(4, Math.round((opt.seg || 8) * 0.4)) : bd.far ? Math.max(5, Math.round((opt.seg || 8) * 0.5)) : opt.seg || 8;
  const R = bd.crowd ? Math.max(2, Math.round((opt.rows || 6) * 0.4)) : bd.far ? Math.max(3, Math.round((opt.rows || 6) * 0.5)) : opt.rows || 6;
  const p = opt.p || 2;
  const C = { x: cx, y: cy, z: cz };
  const rows = [], centers = [];
  const pt = { x: 0, y: 0, z: 0 };
  for (let r = 0; r <= R; r++) {
    const th = -Math.PI / 2 + (r / R) * Math.PI;
    const cth = Math.cos(th), sth = Math.sin(th);
    const row = [];
    for (let s = 0; s < S; s++) {
      const a = (s / S) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const nx = cth * ca, ny = sth, nz = cth * sa;
      pt.x = se(cth, p) * se(ca, p) * rx;
      pt.y = se(sth, p) * ry;
      pt.z = se(cth, p) * se(sa, p) * rz;
      if (opt.deform) opt.deform(pt, nx, ny, nz);
      const c = typeof col === 'function' ? col(nx, ny, nz) : col;
      row.push({ x: cx + pt.x, y: cy + pt.y, z: cz + pt.z, col: c, occ: opt.occ ?? 1, b0: bone, b1: 0, w: 0 });
    }
    rows.push(row);
    centers.push(C);
  }
  // Every row uses the blob center, which keeps normals outward.
  surface(bd, rows, centers, opt.ao ?? 0.1);
}

// A deform that turns a blob about its z axis by `a` (x toward y), after an optional shape.
const turnZ = (a, shape) => {
  const c = Math.cos(a), s = Math.sin(a);
  return (pt, nx, ny, nz) => {
    if (shape) shape(pt, nx, ny, nz);
    const x = pt.x, y = pt.y;
    pt.x = x * c - y * s;
    pt.y = x * s + y * c;
  };
};

// A thin closed tube (a chain) through `path` points [x, y, z], `sides`
// points round, all on one bone.
function loop(bd, path, r, col, bone, sides = 4) {
  const N = path.length, rows = [], centers = [];
  for (let k = 0; k <= N; k++) {
    const P = path[k % N], A = path[(k + 1) % N], Z = path[(k + N - 1) % N];
    let tx = A[0] - Z[0], ty = A[1] - Z[1], tz = A[2] - Z[2];
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;
    // A frame round the tangent: one axis up-ish, one sideways.
    let ux = -ty * tx, uy = 1 - ty * ty, uz = -ty * tz;
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;
    const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
    const row = [];
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2, ca = Math.cos(a) * r, sa = Math.sin(a) * r;
      row.push({ x: P[0] + ux * ca + vx * sa, y: P[1] + uy * ca + vy * sa, z: P[2] + uz * ca + vz * sa, col: typeof col === 'function' ? col(Math.cos(a), k) : col, occ: 1, b0: bone, b1: 0, w: 0 });
    }
    rows.push(row);
    centers.push({ x: P[0], y: P[1], z: P[2] });
  }
  surface(bd, rows, centers, 0.05);
}

// Bone weights along y: rigid b0 above yj + band, rigid b1 below yj - band.
const joint = (b0, b1, yj, band) => (y) => {
  if (y >= yj + band) return [b0, 0, 0];
  if (y <= yj - band) return [b1, 0, 0];
  return [b0, b1, (yj + band - y) / (2 * band)];
};
const rigid = (b) => () => [b, 0, 0];

// ---- the head --------------------------------------------------------------------
const HEAD = { x: 0.012, y: HIP_Y + NECK_Y + 0.178, rx: 0.098, ry: 0.118, rz: 0.08 };
// Skull shape: narrower jaw, shallower back of the neck, fuller crown.
function headDeform(pt, nx, ny) {
  if (ny < 0) {
    const t = -ny;
    pt.z *= 1 - 0.3 * Math.pow(t, 1.4);
    pt.y *= 1 - 0.12 * t; // a shorter jaw: a long chin read as goofy up close
    if (nx < 0) pt.x *= 1 - 0.45 * t;
    else pt.x *= 1 - 0.08 * t;
  } else if (nx < 0) {
    pt.x *= 1 + 0.08 * ny;
  }
  if (nx > 0.55) pt.x *= 0.97;
}
// Front surface x of the head at height y and side offset z (ellipsoid).
function headFront(y, z) {
  const dy = (y - HEAD.y) / HEAD.ry, dz = z / HEAD.rz;
  return HEAD.x + HEAD.rx * 0.97 * Math.sqrt(Math.max(0, 1 - dy * dy - dz * dz));
}

// A hair or hat shell over the skull: from a hairline (latitude per side:
// front, side, back as ny on the unit sphere) up to the crown, `thick`
// beyond the skin. lift raises the crown (volume on top).
let shellPad = 0; // people v2: hair and hats stand a little further off the Blender skull
// A natural hairline for a short cut (added to the shell's edge latitude):
// uneven over the forehead, as the ends of a fringe are, and a sideburn.
const CURL_LINE = (ca, sa, s) => (ca >= 0.2 ? ((s & 1) ? 0.1 : -0.06) : 0);
const BUZZ_LINE = (ca, sa, s) => (ca > 0.1 && ca < 0.4 ? -0.22 : ca >= 0.4 ? ((s & 1) ? 0.05 : -0.02) : 0);
const HAIRLINE = (ca, sa, s) => (ca > 0.1 && ca < 0.4 ? -0.3 : ca >= 0.4 ? ((s & 1) ? 0.07 : -0.03) : 0);
function shell(bd, col, front, side, back, thick, opt = {}) {
  const S = bd.far ? 7 : opt.seg || 14;
  const R = bd.far ? 3 : opt.rows || 6;
  const rows = [], centers = [];
  const pt = { x: 0, y: 0, z: 0 };
  for (let r = 0; r <= R; r++) {
    const row = [];
    const v = r / R;
    for (let s = 0; s < S; s++) {
      const a = (s / S) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const hl = ca >= 0 ? side + (front - side) * Math.pow(ca, 1.3) : side + (back - side) * Math.pow(-ca, 1.1);
      const th0 = Math.asin(Math.max(-0.98, Math.min(0.98, hl + (opt.line ? opt.line(ca, sa, s) : 0))));
      const th = th0 + (Math.PI / 2 - th0) * v;
      const cth = Math.cos(th), sth = Math.sin(th);
      const nx = cth * ca, ny = sth, nz = cth * sa;
      pt.x = nx * HEAD.rx;
      pt.y = ny * HEAD.ry;
      pt.z = nz * HEAD.rz;
      headDeform(pt, nx, ny, nz);
      // The edge row sits on the skin; the rest stands off by `thick`.
      let k = 1 + thick * (r === 0 ? 0.12 : Math.min(1, 0.55 + v * 1.6)) + (opt.lift || 0) * Math.max(0, ny) * ny + shellPad * (r === 0 && ca >= 0 ? 0.4 : 1); // (the nape's edge stands clear too: the skull came through it in patches)
      // A raised front (a swept-up fringe): fuller toward the forehead, up the crown.
      if (opt.front && r > 0 && ca > 0) k += opt.front * Math.pow(ca, 1.5) * Math.sin(Math.min(1, v * 1.25) * Math.PI);
      // Curls: a lumpy outline (alternate columns and rows stand out).
      if (opt.bump && r > 0 && r < R) k += opt.bump * (((s + r) & 1) ? 1 : -0.6);
      let y = pt.y * (1 + (opt.lift || 0) * 0.5 * Math.max(0, ny));
      let x = pt.x * k, z = pt.z * k;
      if (opt.backX && ca < 0) x *= 1 + opt.backX * -ca * Math.max(0, 1 - Math.abs(ny));
      y = y * (r === 0 ? 1 : 1 + thick * 0.6);
      const c = typeof col === 'function' ? col(r, v, ca, sa) : col;
      row.push({ x: HEAD.x + x, y: HEAD.y + y, z, col: c, occ: 1, b0: B.head, b1: 0, w: 0 });
    }
    rows.push(row);
    centers.push({ x: HEAD.x, y: HEAD.y, z: 0 });
  }
  surface(bd, rows, centers, 0.12);
}

// ---- the Blender head (lab, not promoted) -----------------------------------------
// The hero's head modeled in Blender (scripts/blender/hero_head.py, packed by
// scripts/pack-head.mjs): a sculpted skull and face with baked occlusion,
// ears, eyes and brows. Only the hero's near mesh uses it. D approved it on
// 2026-12-18; HEAD_STYLE.sculpt = false brings back the old head.
export const HEAD_STYLE = { sculpt: true };

// The packed head is a coarse sculpt: flat planes on the cheeks and brow, and
// a bake whose shade changes from one vertex to the next. Once, at the first
// build, it is relaxed into a smooth surface: positions by a Taubin pass
// (rounds the planes, keeps the volume), the skin's baked shade averaged with
// its neighbors (eyes, brows and lips keep their own colors and edges), and
// normals worked out again from the relaxed surface in full precision. No
// triangle is added. Returns positions in meters, unit normals, linear colors.
const HEAD_PART = { skull: 0, ear: 1, brow: 2, white: 3, iris: 4, pupil: 5, glint: 6, lid: 7 };
function smoothHead(nv, nt, pos16, nor8, col8, idx) {
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3);
  for (let i = 0; i < nv * 3; i++) {
    pos[i] = pos16[i] / 8000;
    const q = col8[i] / 255;
    col[i] = q * q;
  }
  // Neighbors of every vertex (each edge once per side).
  const nb = [];
  for (let v = 0; v < nv; v++) nb.push([]);
  const link = (a, b) => { if (!nb[a].includes(b)) nb[a].push(b); };
  for (let t = 0; t < nt * 3; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    link(a, b); link(b, a); link(b, c); link(c, b); link(a, c); link(c, a);
  }
  // Features keep their color and most of their place: eye whites, pupils and brows, lips.
  const feature = new Uint8Array(nv), lum = new Float32Array(nv);
  for (let v = 0; v < nv; v++) {
    const r = col[v * 3], g = col[v * 3 + 1], b = col[v * 3 + 2];
    const l = r * 0.2126 + g * 0.7152 + b * 0.0722;
    lum[v] = l;
    const x = pos[v * 3], y = pos[v * 3 + 1];
    const eyeZone = y > -0.006 && y < 0.05 && x > 0.045;
    if ((eyeZone && ((l > 0.5 && b > 0.4) || l < 0.06)) || (r > 2.6 * g && y < -0.03 && x > 0.06)) feature[v] = 1;
  }
  // Only the skull itself is relaxed (the largest connected piece): eyes, lids, brows and ears keep their shape.
  const comp = new Int32Array(nv).fill(-1), size = [];
  for (let v = 0; v < nv; v++) {
    if (comp[v] >= 0) continue;
    const id = size.length, stack = [v];
    comp[v] = id;
    let n = 0;
    while (stack.length) {
      const q = stack.pop();
      n++;
      for (const w of nb[q]) if (comp[w] < 0) { comp[w] = id; stack.push(w); }
    }
    size.push(n);
  }
  const main = size.indexOf(Math.max(...size));
  for (let v = 0; v < nv; v++) if (comp[v] !== main) feature[v] = 2;
  // What each loose piece is (HEAD_PART), told by where it sits and its baked shade.
  const part = new Uint8Array(nv);
  {
    const n = size.length, sum = new Float32Array(n), lo = new Float32Array(n).fill(9), far = new Float32Array(n);
    for (let v = 0; v < nv; v++) {
      const id = comp[v];
      sum[id] += lum[v];
      lo[id] = Math.min(lo[id], pos[v * 3 + 1]);
      far[id] = Math.max(far[id], Math.abs(pos[v * 3 + 2]));
    }
    for (let v = 0; v < nv; v++) {
      const id = comp[v], l = sum[id] / size[id];
      part[v] = id === main ? HEAD_PART.skull : far[id] > 0.07 ? HEAD_PART.ear : lo[id] > 0.026 ? HEAD_PART.brow
        : l > 0.9 ? HEAD_PART.glint : l > 0.4 ? HEAD_PART.white : l < 0.01 ? HEAD_PART.pupil : l < 0.08 ? HEAD_PART.iris : HEAD_PART.lid;
    }
  }
  // Positions: three Taubin rounds.
  const tmp = new Float32Array(nv * 3);
  const relax = (f) => {
    for (let v = 0; v < nv; v++) {
      const n = nb[v];
      let x = 0, y = 0, z = 0;
      for (let i = 0; i < n.length; i++) { x += pos[n[i] * 3]; y += pos[n[i] * 3 + 1]; z += pos[n[i] * 3 + 2]; }
      const k = n.length && feature[v] < 2 ? f * (feature[v] ? 0.35 : 1) : 0, d = n.length || 1;
      tmp[v * 3] = pos[v * 3] + (x / d - pos[v * 3]) * k;
      tmp[v * 3 + 1] = pos[v * 3 + 1] + (y / d - pos[v * 3 + 1]) * k;
      tmp[v * 3 + 2] = pos[v * 3 + 2] + (z / d - pos[v * 3 + 2]) * k;
    }
    pos.set(tmp);
  };
  for (let i = 0; i < 3; i++) { relax(0.5); relax(-0.53); }
  // The skin's shade: averaged over skin neighbors, four rounds; the color itself is rescaled.
  const sh = lum.slice(), sh2 = new Float32Array(nv);
  for (let it = 0; it < 4; it++) {
    for (let v = 0; v < nv; v++) {
      if (feature[v]) { sh2[v] = sh[v]; continue; }
      const n = nb[v];
      let s = sh[v], c = 1;
      for (let i = 0; i < n.length; i++) if (!feature[n[i]]) { s += sh[n[i]]; c++; }
      sh2[v] = s / c;
    }
    sh.set(sh2);
  }
  for (let v = 0; v < nv; v++) {
    if (feature[v] || lum[v] < 1e-4) continue;
    const k = sh[v] / lum[v];
    col[v * 3] *= k; col[v * 3 + 1] *= k; col[v * 3 + 2] *= k;
  }
  // Normals from the relaxed surface, weighted by area.
  for (let t = 0; t < nt * 3; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const q of [a, b, c]) { nor[q] += nx; nor[q + 1] += ny; nor[q + 2] += nz; }
  }
  for (let v = 0; v < nv; v++) {
    let x = nor[v * 3], y = nor[v * 3 + 1], z = nor[v * 3 + 2];
    let l = Math.hypot(x, y, z);
    // (A vertex of no area, or a surface wound the other way: the packed normal.)
    const px = nor8[v * 3], py = nor8[v * 3 + 1], pz = nor8[v * 3 + 2], pl = Math.hypot(px, py, pz) || 1;
    if (l < 1e-12 || x * px + y * py + z * pz < 0) { x = px; y = py; z = pz; l = pl; }
    nor[v * 3] = x / l; nor[v * 3 + 1] = y / l; nor[v * 3 + 2] = z / l;
  }
  return { nv, nt, pos, nor, col, idx, part };
}
let heroHeadData = null;
function decodeHead() {
  if (heroHeadData) return heroHeadData;
  const bin = atob(HERO_HEAD);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const [nv, nt] = new Uint32Array(u8.buffer, 0, 2);
  let off = 8;
  const take = (Type, n) => {
    off += (4 - (off % 4)) % 4; // scripts/pack-head.mjs starts every array on 4 bytes
    const a = new Type(u8.buffer, off, n);
    off += n * Type.BYTES_PER_ELEMENT;
    return a;
  };
  heroHeadData = smoothHead(nv, nt, take(Int16Array, nv * 3), take(Int8Array, nv * 3), take(Uint8Array, nv * 3), take(Uint16Array, nt * 3));
  return heroHeadData;
}
// `re` (people v2): { shape(pt), color(rgb, pt) } reshapes and recolors the
// hero's head for a pedestrian (their skin, lips, beard, a narrower jaw).
const RE_PT = { x: 0, y: 0, z: 0, part: 0 }, RE_C = [0, 0, 0];
const FACE_LIFT = 0.3;
function heroHead(bd, re = null) {
  const h = decodeHead();
  const base = bd.count;
  for (let v = 0; v < h.nv; v++) {
    const k = v * 3;
    RE_PT.x = h.pos[k]; RE_PT.y = h.pos[k + 1]; RE_PT.z = h.pos[k + 2]; RE_PT.part = h.part[v];
    for (let c = 0; c < 3; c++) RE_C[c] = h.col[k + c];
    if (re) {
      re.color(RE_C, RE_PT);
      re.shape(RE_PT);
    }
    bd.p.push(HEAD.x + RE_PT.x, HEAD.y + RE_PT.y, RE_PT.z);
    // The lower face slopes in toward the chin, so its true normals look down and
    // take the dark ground light: the mouth and chin read as a dark muzzle. Its
    // normals are raised toward level (the underside of the jaw keeps its own).
    let nx = h.nor[k], ny = h.nor[k + 1], nz = h.nor[k + 2];
    if (ny < 0) {
      const under = Math.max(0, Math.min(1, (-0.082 - h.pos[k + 1]) / 0.02));
      ny *= FACE_LIFT + (1 - FACE_LIFT) * under;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
    }
    bd.n.push(nx, ny, nz);
    bd.c.push(RE_C[0], RE_C[1], RE_C[2]);
    bd.si.push(B.head, 0, 0, 0);
    bd.sw.push(1, 0, 0, 0);
    bd.count++;
  }
  for (let i = 0; i < h.idx.length; i++) bd.i.push(base + h.idx[i]);
}

// ---- people v2 (lab, not promoted) -------------------------------------------------
// The hero head's baked colors: skin (with its occlusion), lips, dark
// brows and pupils, eye whites. A pedestrian's head keeps the shading and
// swaps the tones: skin scaled by the look's skin, lips toward it, brows
// toward the hair, a beard below the mouth.
// One look's own face: stable numbers from its colors (no random source), so
// the same look is the same person everywhere and no two looks share a face.
// An expression: how far the corners of the mouth lift (m), the brows rise
// and arch, and whether the lips part over the teeth.
const MOOD = { grin: 0, smile: 1, smirk: 2, cool: 3 };
const MOOD_UP = [0.0062, 0.0046, 0.004, 0.0012];
const MOOD_BROW = [0.0038, 0.002, 0.0008, -0.0012];
const MOOD_ARCH = [0.002, 0.0015, 0.0008, 0];
const EYE_Y = 0.0105, EYE_Z = 0.0325;
const step01 = (a, b, x) => Math.max(0, Math.min(1, (x - a) / (b - a)));
function faceOf(L, soft) {
  const h = (n) => hash2(L.skin * 0.00013 + n * 1.7, L.shirt * 0.00007 + L.hair * 0.00003 + (L.build ?? 0.5));
  const light = ((L.skin >> 16) & 255) > 200;
  const e = h(7);
  return {
    jaw: soft ? 0.84 + 0.08 * h(1) : 0.95 + 0.1 * h(1) - 0.04 * (0.6 - (L.build ?? 0.6)),
    len: (soft ? 0.95 : 0.99) + 0.07 * h(2), // the lower face, shorter or longer
    chin: (soft ? -0.003 : 0.001) + (h(3) - 0.5) * 0.007,
    noseW: (soft ? 0.82 : 0.95) + 0.3 * h(4),
    noseOut: (soft ? -0.004 : -0.001) + (h(5) - 0.5) * 0.006,
    cheek: (h(6) - 0.4) * 0.007,
    eye: (soft ? 1.12 : 1) * (0.94 + 0.14 * h(8)), // eye size
    iris: light && e > 0.55 ? (e > 0.8 ? 0x4a7a9a : 0x5f7a4a) : e > 0.85 ? 0x6a5a2a : e > 0.4 ? 0x4a2c16 : 0x2a1a10,
    gold: h(9) > 0.5,
    // The look on this face (MOOD): most people here are having a good day.
    mood: h(10) < 0.4 ? MOOD.grin : h(10) < 0.74 ? MOOD.smile : h(10) < 0.9 ? MOOD.smirk : MOOD.cool,
    bold: soft && h(11) > 0.55, // lipstick
  };
}
const HERO_SKIN_LUM = 0.36; // the baked skin's mean luminance (0xc68e62, squared)
function pedHead(L, skin, hair, beard, soft, mood = null) {
  const lum = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  const brow = mix(mul(hair, 0.8), skin, hair[0] + hair[1] > 0.6 ? 0.3 : 0.08);
  const F = faceOf(L, soft);
  const lips = F.bold ? mix(skin, lin(0xc22a48), 0.62) : mix(skin, lin(soft ? 0xc0485a : 0xa84a48), soft ? 0.6 : 0.42);
  const M = mood ?? F.mood, up = MOOD_UP[M], eyeS = Math.min(1.3, 1.16 * F.eye);
  const jaw = F.jaw, iris = lin(F.iris);
  const scalp = L.hairStyle === 'bald' ? null : L.hairStyle === 'buzz' ? mix(hair, skin, 0.25) : L.hairStyle === 'short' || L.hairStyle === 'quiff' ? mix(hair, skin, 0.36) : hair;
  return {
    color(c, pt) {
      const r = c[0], g = c[1], b = c[2];
      const l = lum(c);
      const white = l > 0.5 && b > 0.4;
      const dark = l < 0.06;
      // Eyes and brows: the front of the face from the eyes up. Elsewhere a
      // dark bake is deep shade on the skin (under the jaw), not a feature.
      const eyeZone = pt.y > -0.006 && pt.y < 0.05 && pt.x > 0.045;
      if (white && eyeZone) return;
      if (dark && eyeZone) {
        if (pt.y > 0.024 && l > 0.008) { c[0] = brow[0]; c[1] = brow[1]; c[2] = brow[2]; } // (the lash edge under it is darker and stays)
        else if (l > 0.02) { c[0] = iris[0]; c[1] = iris[1]; c[2] = iris[2]; } // this person's iris
        return;
      }
      const k = Math.min(1.25, l / HERO_SKIN_LUM);
      const lip = r > 2.6 * g && pt.y < -0.03 && pt.x > 0.06; // the baked lips: redder than the skin (r/g 1.9)
      // A beard: the chin and jaw below the lips, up the cheeks to the
      // sideburns, and a moustache over the lip.
      const az = Math.abs(pt.z);
      const chin = pt.y < -0.068 && pt.x > -0.035;
      const jaw = pt.y < -0.02 && az > 0.045 && pt.x > -0.02 && pt.x < 0.075;
      const tache = pt.y > -0.052 && pt.y < -0.038 && az < 0.026 && pt.x > 0.07;
      // Under the hair the skull is hair colored down to the nape: where it comes
      // through the hair's shell it does not show as patches of scalp.
      if (scalp && pt.x < -0.022 && pt.y > -0.04) {
        const ks = Math.max(0.8, Math.min(1.1, k));
        c[0] = scalp[0] * ks; c[1] = scalp[1] * ks; c[2] = scalp[2] * ks;
        return;
      }
      const base = lip ? lips : beard && (chin || jaw || tache) ? beard : skin;
      // The bake's deep shade (under the nose, the lip crease, the chin) is eased on a
      // pedestrian: at street distance it read as a beard on every face.
      const kk = lip ? Math.max(0.86, Math.min(1.1, k)) : base === skin ? Math.max(soft ? 0.88 : 0.84, 1 + (k - 1) * (soft ? 0.4 : 0.5)) : k;
      c[0] = base[0] * kk; c[1] = base[1] * kk; c[2] = base[2] * kk;
      // Warmth in the cheeks: blood under the skin, not one flat tone.
      if (base === skin && pt.part === HEAD_PART.skull && pt.x > 0.03) {
        const q = step01(0.024, 0.04, az) * step01(0.068, 0.054, az) * Math.max(0, 1 - Math.abs(pt.y + 0.026) / 0.024) * (soft ? 1.5 : 1);
        c[0] *= 1 + 0.1 * q; c[1] *= 1 - 0.07 * q; c[2] *= 1 - 0.06 * q;
      }
      void b;
    },
    shape(pt) {
      // A narrower jaw and chin on soft builds; a touch wider skull on broad ones.
      // Nobody shares a face: the jaw, the length of the lower face, the chin, the nose and the cheeks are this look's own.
      const az = Math.abs(pt.z), sz = pt.z < 0 ? -1 : 1, part = pt.part;
      if (part >= HEAD_PART.white) {
        // Eyes a size larger than life, as a drawn character's are; the glint larger still.
        if (part === HEAD_PART.glint) {
          const gz = sz < 0 ? -0.03 : 0.035;
          pt.y = 0.0125 + (pt.y - 0.0125) * 1.7; pt.z = gz + (pt.z - gz) * 1.7; pt.x += 0.0006;
        }
        pt.y = EYE_Y + (pt.y - EYE_Y) * eyeS; pt.z = sz * EYE_Z + (pt.z - sz * EYE_Z) * eyeS;
        // A smile reaches the eyes: the upper lid comes down a little.
        if (part === HEAD_PART.lid && M <= MOOD.smile) pt.y -= 0.0012;
      } else if (part === HEAD_PART.brow) {
        // Brows a little heavier, raised and arched by the mood; a smirk lifts one.
        const u = (az - 0.0295) / 0.0165;
        pt.y = 0.033 + (pt.y - 0.033) * 1.2 + (eyeS - 1) * 0.011;
        pt.y += MOOD_BROW[M] + MOOD_ARCH[M] * (1 - u * u) + (M === MOOD.smirk && sz > 0 ? 0.0045 : 0) - (M === MOOD.cool ? 0.002 * Math.max(0, -u) : 0);
      } else if (part === HEAD_PART.skull && pt.x > 0.03 && pt.y < 0 && pt.y > -0.08) {
        // The mouth: its corners drawn up, back and out; the cheeks lifted with them.
        const side = M === MOOD.smirk && sz < 0 ? 0.35 : 1;
        const corner = step01(0.006, 0.026, az) * step01(0.06, 0.036, az) * Math.max(0, 1 - Math.abs(pt.y + 0.053) / 0.022) * side;
        const cheek = step01(0.02, 0.04, az) * step01(0.07, 0.05, az) * Math.max(0, 1 - Math.abs(pt.y + 0.028) / 0.024) * side;
        // Parted lips: the lower one drops clear of the teeth.
        if (M === MOOD.grin && pt.x > 0.06 && pt.y < -0.0545 && pt.y > -0.07 && az < 0.026) pt.y -= 0.0042 * (1 - az / 0.026) * step01(-0.07, -0.062, pt.y);
        pt.y += up * corner + up * 0.3 * cheek;
        pt.x += up * 0.45 * cheek - up * 0.35 * corner;
        pt.z += sz * up * 0.45 * corner;
      }
      if (pt.x > 0.068 && pt.y < 0.014 && pt.y > -0.042 && az < 0.024) {
        // The nose: its width, and how far its tip stands out.
        pt.z *= F.noseW;
        pt.x += F.noseOut * Math.max(0, 1 - az / 0.024) * Math.max(0, Math.min(1, (0.014 - pt.y) / 0.04));
      }
      if (pt.y < 0 && pt.y > -0.06 && az > 0.03 && pt.x > 0.02) pt.z += Math.sign(pt.z) * F.cheek * Math.sin((-pt.y / 0.06) * Math.PI);
      if (pt.y < -0.062 && pt.x > 0.02) pt.x += F.chin * Math.min(1, (-0.062 - pt.y) / 0.03);
      if (pt.y < 0) {
        pt.z *= 1 - (1 - jaw) * Math.min(1, -pt.y / 0.1);
        pt.y *= F.len;
      } else pt.z *= 1 + (L.build - 0.5) * 0.03;
    },
  };
}

// Pedestrian detail, near body only (characters workstream, 2026-12-18):
// the Blender head in the look's own skin, open relaxed hands, a ribbed tee
// collar, hemmed sleeves and sock bands (the lofted head, if kept, gets
// almond eyes, a lash line, two-tone lips and arched brows on soft
// builds). Switched by core/peoplestyle.js, off until D approves.

// ---- the whole figure -------------------------------------------------------------
// A stable value 0..1 for a point on a garment (prints): a hash of its
// place on the surface, not a random source, so a look always builds the same.
const hash2 = (a, b) => {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

// The chest band of the 'band' print: line, stripe, line (heights in meters).
const BAND = [1.15, 1.168, 1.3, 1.318];

// ---- gear: garments and accessories from another module ------------------------------
// render/persongear.js registers itself here (no import cycle). `surface(L, far)`
// may return { torso(c, ca, sa, y), leg(c, ca, sa, y), sleeve, torsoLoose(y),
// legLoose(y) }: colors (linear [r, g, b]) and extra cloth radius in meters on
// the body's own surfaces (sa is toward the figure's own outer side on a leg;
// `sleeve` is a color or fn(ca, sa, y) for the sleeves). `add(bd, L, far, tools)`
// appends pieces with the builder's helpers. Neither runs for the crowd's shared figure.
const GEAR_TOOLS = { B, HEAD, lin, mul, mix, loftY, blob, loop, shell, surface, joint, rigid, headFront };
let GEAR = null;
export function setPersonGear(gear) {
  GEAR = gear || null;
}

// ---- the whole figure -------------------------------------------------------------
export function buildPerson(L, far = false, crowd = false) {
  if (crowd) far = true;
  const gear = !crowd && GEAR && GEAR.surface ? GEAR.surface(L, far) || null : null;
  const bd = new Build(far, crowd);
  const skin = lin(L.skin), shirt = lin(L.shirt), trousers = lin(L.trousers), shoes = lin(L.shoes), hair = lin(L.hair);
  const inner = lin(L.inner), hat = lin(L.hat), vest = L.vest != null ? lin(L.vest) : null;
  let accent = lin(L.accent ?? 0xffd23f), accent2 = lin(L.accent2 ?? 0xfff6e8);
  if (L.pattern === 'floral') {
    // Softer print colors: blended toward the cloth, so the flowers read as a print, not patches.
    const base = lin(L.shirt);
    accent = mix(base, accent, 0.8);
    accent2 = mix(base, accent2, 0.5);
  }
  const tie = L.tie != null ? lin(L.tie) : null;
  const belt = lin(0x1a191b);
  const o = L.outfit;
  // The player (resolveLook hero): an open short-sleeved overshirt over the
  // tee (camp), cargo shorts, sneakers, shades up on the hair, a chain,
  // open hands with the fingers grouped.
  const hero = !!L.hero && !far;
  const heroAny = !!L.hero;
  const v2 = !far && !heroAny && peopleV2(); // pedestrian detail (PEOPLE_STYLE)
  const camp = heroAny && !!L.camp && o === 'tee';
  const jacket = o === 'jacket' || o === 'crew';
  const police = o === 'police';
  const sundress = o === 'sundress';
  const bikini = o === 'bikini';
  const bareTop = o === 'swim' || bikini; // swim trunks or a two-piece: skin above the waist
  const tucked = o === 'dress' || o === 'long' || police;
  const tank = o === 'tank' || sundress || bareTop; // bare arms
  const longSleeve = o !== 'tee' && !tank;
  const legs = L.legs;
  const shorts = legs === 'shorts', trunks = legs === 'trunks', bare = legs === 'bare';
  const belly = L.belly || 0;
  const sandal = L.shoeStyle === 'sandal';
  const sneaker = tank || shorts || trunks || o === 'tee' || o === 'hoodie' || o === 'long';
  const sole = sandal ? mul(shoes, 0.8) : sneaker ? lin(0xdedad2) : lin(0x1f1c1a);
  const bw = 0.86 + L.build * 0.13; // shoulder and chest width
  const hipK = 1.05 - L.build * 0.07; // slimmer builds: relatively wider hips
  const waistK = 0.92 + L.build * 0.1;
  const soft = L.build < 0.35; // a softer, narrower-waisted figure
  const AZ = armZ(L.build);
  const cloth = jacket ? 0.01 : camp ? 0.007 : o === 'hoodie' ? 0.01 : bareTop ? 0 : 0.004; // garment volume over the body
  const lapel = camp ? mul(shirt, 0.8) : mul(shirt, 0.62);
  const pat = L.pattern;
  // The shirt's color at a point (front angle, side, height): plain, a
  // print of two accent colors (floral, dense near) or horizontal stripes.
  const top = (ang, sa, y) => {
    if (!pat) return shirt;
    if (pat === 'stripes') return (Math.floor(y * 15 + 0.5) & 1) ? accent : shirt;
    // A retro cabana band: one wide stripe round the chest, a thin line above and below.
    if (pat === 'band') return y > BAND[1] && y < BAND[2] ? accent : (y > BAND[0] && y <= BAND[1]) || (y >= BAND[2] && y < BAND[3]) ? accent2 : shirt;
    const h = hash2(ang * (sa < 0 ? -3.1 : 3.1), y * 9.7);
    return h < 0.2 ? accent : h < 0.27 ? accent2 : shirt;
  };

  // -- legs: trousers with volume over thigh, knee and calf ----------------------
  const legHem = shorts ? (heroAny ? 0.53 : 0.555) : trunks ? (bikini ? 0.885 : 0.76) : 0; // where the cloth ends on the leg
  const bareAt = (y) => bare || (legHem > 0 && y < legHem);
  const sk = soft ? 0.94 : 1; // a slighter build: slimmer limbs
  const th = (soft ? 1.04 : 1) * (0.97 + L.build * 0.06) + belly * 0.08; // thigh fullness
  const loose = (y) => (bareAt(y) ? 0 : gear && gear.legLoose ? gear.legLoose(y) : 0) + (bareAt(y) ? 0 : bikini ? 0.002 : y > 0.6 ? (trunks ? 0.004 : 0.007) : 0.007 + 0.011 * Math.min(1, (0.6 - y) / 0.3));
  // The thigh's top, shared with the pelvis over it (its rings at 0.925 and 0.83).
  const LEG_TOP = [0.925, 0.07, 0.09, 0.07, -0.002], LEG_FULL = [0.83, 0.096, 0.094, 0.091, 0.008];
  const thighAt = (y) => {
    const t = (LEG_TOP[0] - y) / (LEG_TOP[0] - LEG_FULL[0]), d = loose(y), at = (i) => LEG_TOP[i] + (LEG_FULL[i] - LEG_TOP[i]) * t;
    return { f: at(1) * th + d, b: at(2) * th + d, w: at(3) * th + d, cx: at(4) };
  };
  for (const side of [-1, 1]) {
    const leg = side < 0 ? B.legL : B.legR, knee = side < 0 ? B.kneeL : B.kneeR;
    const z = side * LEG_Z;
    const tr = trousers;
    const crease = heroAny && shorts
      ? (ca, sa, y) => (sa * side > 0.62 && y > 0.6 && y < 0.8 ? mul(tr, 0.86) : Math.abs(sa) < 0.25 && ca > 0 ? mul(tr, 1.06) : tr)
      : (ca, sa) => (Math.abs(sa) < 0.25 && ca > 0 ? mul(tr, 1.06) : tr);
    const sock = lin(0xf2efe8);
    const C = (y, c) => (bareAt(y) ? ((heroAny || (v2 && shorts && !sandal)) && y < 0.14 ? sock : skin) : c);
    // The leg itself (skin): a full thigh that meets its pair under the
    // hips, a narrow knee, the calf's bulge behind, a slim ankle. Cloth
    // stands off it: close on the thigh, hanging straighter below the knee.
    const gearLeg = (y, col) => (gear && gear.leg && !bareAt(y) ? (ca, sa, yy) => gear.leg(typeof col === 'function' ? col(ca, sa, yy) : col, ca, sa * side, yy) : C(y, col));
    const LR = (y, f, b, w, cx, col, extra) => {
      const k = y > 0.55 ? th : sk, d = loose(y);
      return { y, f: f * k + d, b: b * k + d, w: w * k + d, cx, col: gearLeg(y, col), ...extra };
    };
    const legRings = [
      // (The top two rings sit inside the hips: narrower than the pelvis over them.)
      LR(0.965, 0.03, 0.034, 0.03, -0.004, tr, { keep: true, level: true }),
      LR(...LEG_TOP, tr, { level: true }),
      LR(...LEG_FULL, crease),
      LR(0.71, 0.086, 0.08, 0.079, 0.011, crease),
      LR(0.59, 0.072, 0.066, 0.066, 0.013, shorts ? tr : crease),
      LR(0.49, 0.061, 0.055, 0.057, 0.015, crease, { occ: 0.97 }),
      LR(0.41, 0.053, 0.066, 0.057, 0.004, crease),
      LR(0.33, 0.05, 0.068, 0.056, 0, crease),
      LR(0.24, 0.045, 0.056, 0.047, 0, crease),
      LR(0.15, 0.038, 0.042, 0.038, 0, crease),
      { y: 0.075, f: 0.04 + loose(0.075), b: 0.044 + loose(0.075), w: 0.04 + loose(0.075), cx: 0.002, col: C(0.075, mul(tr, 0.92)), keep: true },
      { y: 0.074, f: 0.03, b: 0.03, w: 0.028, cx: 0.0, col: mul(C(0.074, tr), 0.3) },
    ];
    const slim = 0.003;
    if ((heroAny || (v2 && shorts && !sandal)) && legHem > 0) {
      // A sock band above the sneaker, crisp at its top.
      const k = legRings.findIndex((R) => R.y < 0.16);
      legRings.splice(k + 1, 0, { y: 0.145, f: 0.038, b: 0.042, w: 0.038, cx: 0.001, col: skin }, { y: 0.14, f: 0.043, b: 0.047, w: 0.043, cx: 0.001, col: sock });
    }
    if (legHem > 0) {
      // A wide hem, the bare leg slimmer under it.
      const k = legRings.findIndex((R) => R.y < legHem);
      const a = legRings[k - 1], b = legRings[k];
      const t = (legHem - b.y) / (a.y - b.y);
      const at = (p, q) => q + (p - q) * t;
      const lip = bikini ? 0.001 : trunks ? 0.007 : heroAny ? 0.016 : 0.008;
      legRings.splice(k, 0,
        { y: legHem, f: at(a.f, b.f) + lip, b: at(a.b, b.b) + lip, w: at(a.w, b.w) + lip, cx: at(a.cx, b.cx), col: tr, keep: true },
        { y: legHem - 0.003, f: at(a.f, b.f) - slim, b: at(a.b, b.b) - slim, w: at(a.w, b.w) - slim, cx: at(a.cx, b.cx), col: mul(skin, 0.7) });
    }
    loftY(bd, legRings, 10, z, joint(leg, knee, HIP_Y + KNEE_DY, 0.06), { p: 2.05, inner: 0.12, ao: 0.1, grad: (y) => 0.84 + 0.16 * Math.min(1, y / 0.9) });
    if (heroAny && shorts) {
      // Cargo pocket on the outer thigh, its flap a shade darker.
      blob(bd, 0.012, 0.7, side * (LEG_Z + 0.084), 0.05, 0.062, 0.017, (nx, ny) => (ny > 0.55 ? mul(tr, 0.78) : mul(tr, 0.92)), leg, { seg: 6, rows: 3, p: 3.2 });
    }

    // Shoe: lofted along x, flat sole, rounded toe and heel. A sandal is a
    // bare foot on a colored sole with one strap over the instep.
    const st = sandal ? [
      [-0.092, 0.03, 0.012, 0.03, 0.022],
      [-0.08, 0.04, 0.03, 0.04, 0.036],
      [-0.04, 0.042, 0.04, 0.042, 0.042],
      [0.02, 0.036, 0.034, 0.036, 0.046],
      [0.08, 0.028, 0.026, 0.028, 0.046],
      [0.14, 0.022, 0.016, 0.022, 0.04],
      [0.172, 0.018, 0.008, 0.018, 0.024],
      [0.178, 0.014, 0.002, 0.014, 0.006],
    ] : [
      [-0.098, 0.035, 0.012, 0.035, 0.02],
      [-0.09, 0.048, 0.035, 0.048, 0.036],
      [-0.06, 0.05, 0.05, 0.05, 0.045],
      [-0.015, 0.05, 0.058, 0.05, 0.048],
      [0.04, 0.04, 0.042, 0.04, 0.051],
      [0.1, 0.032, 0.032, 0.032, 0.049],
      [0.172, 0.022, 0.012, 0.022, 0.028],
      [0.18, 0.018, 0.002, 0.018, 0.006],
    ];
    const S = bd.crowd ? 5 : far ? 6 : 8;
    const list = far ? st.filter((_, k) => k % 2 === 0) : st;
    const rows = [], centers = [];
    const sz = side * (LEG_Z + 0.008);
    for (const [x, yc, up, down, w] of list) {
      const row = [];
      for (let s = 0; s < S; s++) {
        const a = (s / S) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        const u = se(ca, 2.8), v = se(sa, 2.6);
        const y = Math.max(0, yc + (ca > 0 ? up : down) * u);
        const bottom = ca < -0.45;
        let col;
        if (sandal) col = bottom || y < 0.012 ? sole : x > -0.01 && x < 0.07 ? shoes : skin;
        else if (heroAny) {
          // White sneakers: thick off-white sole, a colored side stripe, a heel tab, dark laces.
          const side2 = Math.abs(sa) > 0.55;
          col = bottom || y < 0.022 ? lin(0xe6e1d6)
            : side2 && y < 0.07 && x > -0.06 && x < 0.1 && Math.abs(x - 0.02 - (0.07 - y) * 0.6) < 0.035 ? accent
            : x < -0.07 && y > 0.05 ? shirt
            : ca > 0.6 && x > -0.03 && x < 0.07 && !far ? lin(0x2b1550)
            : shoes;
        } else col = bottom ? sole : (ca > 0.2 && x > -0.04 && x < 0.08 && !far ? mul(shoes, 1.25) : shoes);
        row.push({ x, y, z: sz + w * v, col, occ: 1, b0: knee, b1: 0, w: 0 });
      }
      rows.push(row);
      centers.push({ x, y: yc, z: sz });
    }
    surface(bd, rows, centers, 0.2);
  }

  // -- torso: pelvis, waist, chest, shoulders --------------------------------------
  // Color by height and angle for each outfit.
  const hemY = police || tucked ? 1.0 : jacket ? 0.875 : camp ? 0.95 : o === 'hoodie' ? 0.945 : 0.965;
  const scoop = v2 && o === 'tee' && !camp && !heroAny;
  const torsoBase = (ca, sa, y) => {
    const ang = Math.atan2(Math.abs(sa), ca); // 0 front .. PI back
    if (police) {
      if (y < 1.0) return trousers;
      if (y < 1.065) return belt;
      if (y > 1.07 && y < 1.43 && (ang < 1.0 || ang > Math.PI - 1.0)) return vest;
      return shirt;
    }
    if (bareTop) {
      if (y < 0.985) return trousers; // trunks or the two-piece's lower half
      if (bikini && y > 1.2 && y < 1.33 && (ang < 1.3 || (y > 1.25 && y < 1.3))) return shirt;
      return skin;
    }
    if (sundress) {
      if (y > 1.385 && ang < 0.8) return skin; // scoop neck
      if (y > 1.45 && (Math.abs(sa) < 0.42 || Math.abs(sa) > 0.8)) return skin; // thin straps over the shoulders
      return top(ang, sa, y);
    }
    if (camp) {
      // An open camp shirt: the tee between its fronts, the collar's revers folded back.
      if (y < hemY) return trousers;
      if (ang < 0.26) return inner;
      if (ang < 0.56 && y > 1.3) return lapel;
      return top(ang, sa, y);
    }
    if (jacket) {
      // Open front: a straight band of the inner shirt, lapels beside it
      // on the chest, wider at the collar.
      if (y < hemY) return trousers;
      if (ang < (y > 1.4 ? 0.62 : 0.3)) return inner;
      if (ang < 0.62 && y > 1.15) return lapel;
      return shirt;
    }
    if (o === 'hoodie') {
      if (y < hemY) return trousers;
      if (y < hemY + 0.035) return mul(shirt, 0.82); // ribbed hem
      if (y < 1.13 && ang < 0.75 && y > 0.98) return mul(shirt, 0.88); // front pocket
      return shirt;
    }
    if (tucked) {
      if (y < 1.025) return trousers;
      if (y < 1.055) return belt;
      if (o === 'dress' && ca > 0.94 && y < 1.44) return mul(shirt, 0.9); // button line
      return top(ang, sa, y);
    }
    // tee or tank, untucked
    if (y < hemY) return trousers;
    if (y < hemY + 0.015) return mul(shirt, 0.9);
    if (tank && y > 1.41 && ang < 0.7) return skin; // a tank's low neckline
    // A tee's neckline is a shallow scoop below the neck (a rib right up under the chin read as a high collar).
    if (scoop && y > 1.466 && ang < 0.6) return skin;
    return top(ang, sa, y);
  };
  const torsoCol = gear && gear.torso ? (ca, sa, y) => gear.torso(torsoBase(ca, sa, y), ca, sa, y) : torsoBase;
  const tb = (y) => (y < 1.0 ? [B.body, 0, 0] : y > 1.1 ? [B.torso, 0, 0] : [B.body, B.torso, (y - 1.0) / 0.1]);
  // A camp shirt hangs straight and boxy: it stands off the hips toward its hem.
  const outer = (y) => (gear && gear.torsoLoose ? gear.torsoLoose(y) : 0) + (y >= hemY ? cloth + (camp ? 0.012 * Math.max(0, 1 - (y - hemY) / 0.2) : 0) : 0) + (police && y > 1.07 && y < 1.43 ? 0.012 : 0) + (police && y > 1.0 && y < 1.065 ? 0.014 : 0);
  const chest = soft ? (bikini || sundress ? 0.018 : 0.012) : 0;
  const T = (y, f, b, w, cx = 0, extra = {}) => {
    const d = outer(y);
    return { y, f: f + d, b: b + d, w: w + d, cx, col: torsoCol, ...extra };
  };
  // The trunk from the side is an S: the seat behind the hips, the small of
  // the back drawn in, the chest forward and the shoulder blades behind it.
  // From the front the ribs narrow to a waist over the hips.
  const waistW = (soft ? 0.122 : 0.131) * waistK;
  // Where the thighs leave the hips (y 0.89) the pelvis lies just under their
  // surface at the sides and in front, so the two meet flush (surfaces that
  // cross square to each other show a ragged line); the seat stays behind.
  const t89 = thighAt(0.89);
  const hipW = LEG_Z + t89.w - 0.003;
  const hipAt = 1 / Math.pow(1 - Math.pow(LEG_Z / hipW, 2.2), 1 / 2.2); // the trunk's depth over a thigh's middle, against its depth at the center
  const hipF = (t89.cx + t89.f - 0.003 + 0.004) * hipAt, hipB = Math.max(0.112, (t89.b - t89.cx - 0.004 + 0.008) * hipAt);
  const rings = [
    hemY < 0.9 ? T(0.8, 0.025, 0.03, 0.04, 0, { keep: true }) : T(0.79, 0.03, 0.036, 0.016, 0, { keep: true }),
    hemY < 0.9 ? T(0.825, 0.06, 0.075, 0.1, -0.004) : T(0.825, 0.066, 0.078, 0.036, -0.004),
    // Under the hips the trunk draws in between the legs, which carry the outline from
    // there; a garment that hangs lower (a jacket) keeps its width down to its hem.
    hemY < 0.9 ? T(0.86, 0.118, 0.118, 0.188 * hipK, -0.004) : T(0.86, hipF * 0.86, hipB * 0.86, 0.062, -0.005),
    hemY < 0.9 ? T(0.89, 0.108, 0.124, 0.186 * hipK, -0.004) : T(0.89, hipF, hipB, hipW, -0.004, { level: true }),
    T(0.93, 0.104, 0.126, 0.18 * hipK, -0.006),
    T(0.99, 0.097 + belly * 0.02, 0.116, 0.174 * hipK + belly * 0.008, -0.006),
    T(1.045, 0.094 + belly * 0.05, 0.096, 0.152 * waistK + belly * 0.02, -0.002),
    T(1.1, 0.094 + belly * 0.062, 0.084, waistW + belly * 0.028, 0.002),
    T(1.17, 0.102 + belly * 0.045, 0.088, waistW * 0.5 + 0.073 * bw + belly * 0.018, 0.005),
    T(1.25, 0.114 + chest + belly * 0.016, 0.1, 0.156 * bw + belly * 0.006, 0.007),
    T(1.32, 0.122 + chest, 0.112, 0.166 * bw, 0.007),
    T(1.38, 0.114, 0.118, 0.177 * bw, 0.003),
    T(1.42, 0.102, 0.106, 0.186 * bw, -0.004),
    T(1.45, 0.084, 0.094, 0.168 * bw, -0.008),
    T(1.475, 0.07, 0.082, 0.132 * bw, -0.01),
    T(1.5, 0.068, 0.076, 0.094 * bw, -0.008),
    // The neckline: a ring clear of the neck, then straight in under it (a clean circle, no ragged crossing).
    // (The head is larger than life, its neck with it: the ring stands well clear of that neck.)
    T(1.513, 0.071, 0.079, 0.08, -0.006, { keep: true }),
    // (Bare shoulders run up into the neck instead of ending in a ledge round it.)
    ...(bareTop ? [T(1.535, 0.064, 0.072, 0.069, -0.005, { keep: true, level: true }), T(1.552, 0.057, 0.064, 0.06, -0.004, { keep: true, level: true }), T(1.553, 0.03, 0.03, 0.03, -0.004, { keep: true })] : [T(1.514, 0.03, 0.03, 0.03, -0.004, { keep: true })]),
  ];
  // Crisp color edges where a garment ends on bare skin (swimwear, a
  // neckline): two close rings at the edge, so the color does not smear
  // across a whole ring gap. Near body only.
  const edges = far ? [] : pat === 'band' ? BAND : bareTop ? (bikini ? [0.985, 1.2, 1.33] : [0.985]) : sundress ? [1.385] : o === 'tank' ? [1.41] : scoop ? [1.466] : [];
  for (const yE of edges) {
    const k = rings.findIndex((r) => r.y > yE);
    const lo = rings[k - 1], hi = rings[k];
    const ring = (y) => {
      const t = (y - lo.y) / (hi.y - lo.y);
      const at = (a, b) => a + (b - a) * t;
      return { y, f: at(lo.f, hi.f), b: at(lo.b, hi.b), w: at(lo.w, hi.w), cx: at(lo.cx, hi.cx), col: torsoCol };
    };
    rings.splice(k, 0, ring(yE - 0.003), ring(yE + 0.003));
  }
  // Untucked hems and jackets: a lip where the garment ends.
  if (!tucked && !police && !bareTop && !sundress) {
    const k = rings.findIndex((r) => r.y > hemY + 0.004);
    const yH = hemY + 0.002;
    const lo = rings[k - 1], hi = rings[k];
    const t = (yH - lo.y) / (hi.y - lo.y);
    const at = (a, b) => a + (b - a) * t;
    rings.splice(k, 0,
      { y: hemY - 0.004, f: at(lo.f, hi.f) - cloth, b: at(lo.b, hi.b) - cloth, w: at(lo.w, hi.w) - cloth, cx: 0, col: trousers, occ: 0.7 },
      { y: yH, f: at(lo.f, hi.f) + 0.004, b: at(lo.b, hi.b) + 0.004, w: at(lo.w, hi.w) + 0.004, cx: 0, col: torsoCol });
  }
  const cuts = jacket ? [0.3, 0.62] : camp ? [0.26, 0.56] : police ? [1.0, Math.PI - 1.0] : tank ? [0.7] : scoop ? [0.6] : null; // (a tank: the straps' inner edges)
  loftY(bd, rings, cuts ? 12 : 16, 0, tb, { p: 2.2, q: 1.2, minFar: 8, ao: 0.1, cuts });

  // -- a sundress skirt: an A-line from the waist to above the knee. Each
  // side follows its own thigh a little, so a stride swings the hem.
  if (sundress) {
    const sc = (ca, sa, y) => top(Math.atan2(Math.abs(sa), ca), sa, y);
    loftY(bd, [
      { y: 1.04, f: 0.104, b: 0.108, w: 0.156 * waistK + 0.004, col: sc, keep: true },
      { y: 0.95, f: 0.12, b: 0.134, w: 0.178 * hipK, col: sc },
      { y: 0.83, f: 0.148, b: 0.158, w: 0.198 * hipK, col: sc },
      { y: 0.71, f: 0.172, b: 0.178, w: 0.214 * hipK, col: sc },
      { y: 0.62, f: 0.188, b: 0.192, w: 0.226 * hipK, col: sc, keep: true },
      { y: 0.616, f: 0.17, b: 0.172, w: 0.206 * hipK, col: mul(shirt, 0.45), keep: true },
    ], 14, 0, rigid(B.body), {
      p: 2.2, q: 1.1, ao: 0.08,
      boneAt: (y, ca, sa) => [B.body, sa < 0 ? B.legL : B.legR, Math.min(0.55, Math.max(0, (0.98 - y) / 0.5)) * Math.min(1, Math.abs(sa) * 1.6)],
    });
  }

  // -- neck and collar -------------------------------------------------------------
  const nb = joint(B.head, B.torso, 1.5, 0.03);
  loftY(bd, [
    { y: 1.6, f: 0.047, b: 0.054, w: 0.052, cx: 0.004, col: skin },
    { y: 1.53, f: 0.051, b: 0.059, w: 0.057, cx: 0, col: skin },
    { y: 1.46, f: 0.056, b: 0.066, w: 0.07, cx: -0.006, col: mul(skin, 0.92) },
  ], 8, 0, nb, { minFar: 5 });
  if (!far && (o === 'dress' || police || jacket || o === 'long' || camp)) {
    loftY(bd, [
      // (Clear of the neck all the way round, the head's neck being larger than life.)
      { y: 1.548, f: 0.069, b: 0.073, w: 0.073, cx: -0.008, col: shirt, dy: (ca) => (ca > 0.35 ? -0.045 * (ca - 0.35) / 0.65 : 0) },
      { y: 1.5, f: 0.073, b: 0.078, w: 0.08, cx: -0.01, col: shirt, dy: (ca) => (ca > 0.35 ? -0.03 * (ca - 0.35) / 0.65 : 0) },
      { y: 1.47, f: 0.078, b: 0.082, w: 0.086, cx: -0.01, col: shirt },
    ], 10, 0, rigid(B.torso), { q: 1, ao: 0.1 });
  }
  if (v2 && (o === 'hoodie' || (o === 'tee' && !scoop)) && !camp) {
    // A ribbed crew neck: a narrow band round the neckline hides the seam
    // where the tee meets the neck.
    const rib = mul(shirt, 0.84);
    loftY(bd, [
      { y: 1.529, f: 0.04, b: 0.04, w: 0.04, cx: -0.002, col: mul(rib, 0.7) },
      { y: 1.528, f: 0.071, b: 0.076, w: 0.075, cx: -0.004, col: rib },
      { y: 1.512, f: 0.076, b: 0.08, w: 0.081, cx: -0.006, col: rib },
      { y: 1.496, f: 0.08, b: 0.084, w: 0.087, cx: -0.008, col: rib },
    ], 12, 0, rigid(B.torso), { q: 1, ao: 0.1 });
  }
  if (o === 'hoodie') {
    // Hood resting on the shoulders behind the neck.
    blob(bd, -0.075, 1.505, 0, 0.06, 0.06, 0.13, mul(shirt, 0.92), B.torso, { seg: 10, rows: 5, deform: (pt, nx) => { if (nx > 0.3) pt.x *= 0.4; } });
  }
  if (police) {
    // Badge, shoulder radio, holster.
    blob(bd, 0.128, 1.355, -0.075, 0.01, 0.022, 0.018, lin(0xcdb25a), B.torso, { seg: 5, rows: 2 });
    if (!far) blob(bd, 0.06, 1.44, -0.12 * bw, 0.022, 0.035, 0.022, lin(0x111214), B.torso, { seg: 5, rows: 3, p: 3 });
    blob(bd, 0.0, 0.97, 0.175 * hipK + 0.012, 0.05, 0.075, 0.025, lin(0x121214), B.body, { seg: 5, rows: 3, p: 3 });
  }
  if (tie) {
    // A tie down the shirt front: a flat blade that lies on the chest's own
    // surface from the knot under the collar to its point over the belt.
    const frontX = (y) => {
      let k = 1;
      while (k < rings.length - 1 && rings[k].y < y) k++;
      const lo = rings[k - 1], hi = rings[k], t = Math.max(0, Math.min(1, (y - lo.y) / (hi.y - lo.y)));
      return lo.cx + lo.f + (hi.cx + hi.f - lo.cx - lo.f) * t;
    };
    // [height, half width]: the knot, the neck of the blade, its widest, the point.
    const blade = far ? [[1.485, 0.012], [1.44, 0.011], [1.2, 0.024], [1.13, 0.002]] : [[1.488, 0.008], [1.478, 0.015], [1.455, 0.009], [1.36, 0.016], [1.24, 0.025], [1.19, 0.026], [1.13, 0.002]];
    // (A row at every ring of the chest between them, so the chest's curve never comes through the blade.)
    const at = [];
    for (let k = 0; k < blade.length - 1; k++) {
      const [y0, w0] = blade[k], [y1, w1] = blade[k + 1];
      at.push(blade[k]);
      if (!far) for (let r = rings.length - 1; r >= 0; r--) if (rings[r].y < y0 - 0.012 && rings[r].y > y1 + 0.012) at.push([rings[r].y, w0 + (w1 - w0) * (y0 - rings[r].y) / (y0 - y1)]);
    }
    at.push(blade[blade.length - 1]);
    const rows = [], centers = [];
    for (const [y, hw] of at) {
      const x = frontX(y), c = y > 1.45 ? mul(tie, 0.85) : tie;
      const P = (dx, z) => ({ x: x + dx, y, z, col: c, occ: 1, b0: y < 1.0 ? B.body : B.torso, b1: 0, w: 0 });
      rows.push([P(0.009, 0), P(0.003, hw), P(-0.004, 0), P(0.003, -hw)]);
      centers.push({ x, y, z: 0 });
    }
    surface(bd, rows, centers, 0.05);
  }
  const bagCol = L.bagCol != null ? lin(L.bagCol) : accent;
  if (L.bag === 'back') {
    // A small backpack on the shoulders.
    // (A soft box that sits against the back, a front pocket a shade darker.)
    const bx = -0.1 - cloth - 0.05, bc = (ca, sa, y) => (ca < -0.75 && y < 1.26 && y > 1.14 ? mul(bagCol, 0.8) : bagCol);
    loftY(bd, [
      { y: 1.445, f: 0.02, b: 0.02, w: 0.04, cx: bx + 0.02, col: mul(bagCol, 0.9), keep: true },
      { y: 1.43, f: 0.05, b: 0.05, w: 0.1 * bw, cx: bx + 0.012, col: bagCol },
      { y: 1.36, f: 0.058, b: 0.06, w: 0.122 * bw, cx: bx, col: bagCol },
      { y: 1.2, f: 0.058, b: 0.07, w: 0.126 * bw, cx: bx - 0.004, col: bc },
      { y: 1.125, f: 0.054, b: 0.06, w: 0.116 * bw, cx: bx, col: bc },
      { y: 1.105, f: 0.02, b: 0.022, w: 0.05, cx: bx, col: mul(bagCol, 0.7), keep: true },
    ], 8, 0, rigid(B.torso), { p: 3, q: 1, ao: 0.14 });
  }

  if (hero && L.chain) {
    // A thin gold chain lying on the tee: up over the shoulders beside the
    // neck, down to a point on the chest. Each point sits on the torso's
    // own surface (its rings), a little proud of it.
    const gold = lin(L.chain);
    const onTorso = (y, z, front) => {
      let k = 1;
      while (k < rings.length - 1 && rings[k].y < y) k++;
      const lo = rings[k - 1], hi = rings[k];
      const t = Math.max(0, Math.min(1, (y - lo.y) / (hi.y - lo.y)));
      const f = (front ? lo.f + (hi.f - lo.f) * t : lo.b + (hi.b - lo.b) * t);
      const w = lo.w + (hi.w - lo.w) * t, cx = lo.cx + (hi.cx - lo.cx) * t;
      const v = Math.min(1, Math.abs(z) / w);
      return cx + (front ? 1 : -1) * (f * Math.pow(1 - Math.pow(v, 2.4), 1 / 2.4) + 0.007);
    };
    const path = [];
    const N = 22;
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const y = 1.513 - 0.135 * Math.pow(Math.max(0, ca), 1.4) - 0.012 * Math.max(0, -ca);
      const z = Math.sign(sa) * Math.pow(Math.abs(sa), 0.8) * 0.084;
      let x = onTorso(y, z, ca >= 0);
      if (Math.abs(ca) < 0.35) x = Math.max(-0.02, Math.min(0.02, x)) * (Math.abs(ca) / 0.35) + ca * 0.06;
      path.push([x, y, z]);
    }
    loop(bd, path, 0.0045, (c, k) => (k & 1 ? mul(gold, 1.15) : mul(gold, 0.8)), B.torso, 4);
  }

  // -- head, face, hair ---------------------------------------------------------------
  const H = HEAD;
  const sock = mul(skin, 0.84);
  const glassCol = L.glasses != null ? lin(L.glasses) : null;
  const beard = L.beard ? mix(mul(hair, 0.9), skin, L.beard === 'stubble' ? 0.55 : 0.12) : null;
  const faceCol = (nx, ny, nz) => {
    // Eye sockets (sunglasses from afar), a beard, warmth on the cheeks.
    const eyes = nx > 0.62 && ny > 0.02 && ny < 0.3 && Math.abs(nz) > 0.12 && Math.abs(nz) < 0.6;
    if (eyes && glassCol && far) return glassCol;
    if (!far && eyes) return sock;
    if (beard && ny < -0.1 && nx > -0.2 && (ny < -0.32 || nx > 0.35)) return beard;
    if (nx > 0.55 && ny < -0.05 && ny > -0.45 && Math.abs(nz) > 0.3) return mix(skin, lin(0xc86a5a), 0.08);
    return skin;
  };
  const sculpt = hero && (HEAD_STYLE.sculpt || globalThis.__pjSculptHead === true);
  // People v2: the Blender head for pedestrians too, in their own skin, with
  // a softer jaw on soft builds, their lips and beard (globalThis.__pjPeopleHead = 'blob' keeps the lofted one).
  const pedSculpt = v2 && globalThis.__pjPeopleHead !== 'blob';
  if (sculpt) heroHead(bd, pedHead(L, skin, hair, beard, false, MOOD.smile));
  else if (pedSculpt) heroHead(bd, pedHead(L, skin, hair, beard, soft));
  else blob(bd, H.x, H.y, 0, H.rx, H.ry, H.rz, faceCol, B.head, { seg: v2 ? 18 : 13, rows: v2 ? 12 : 9, deform: headDeform, ao: 0.12 });
  const hs = L.hairStyle;
  shellPad = pedSculpt && hs !== 'cap' && hs !== 'sunhat' && hs !== 'beanie' ? 0.03 : 0;
  const longHair = hs === 'long' || (hs === 'sunhat' && L.hairLong);
  if (pedSculpt || sculpt) {
    const F = faceOf(L, soft);
    for (const s of [-1, 1]) {
      const ez = s * 0.032, ey = H.y + 0.0135;
      const at = headFront(ey, ez);
      if (glassCol) {
        // Sunglasses: a thin rounded lens over each eye, lighter toward its lower edge, in a frame.
        const frame = F.gold ? lin(0xc9a13c) : lin(0x18181c);
        // (Each is a flat disc facing forward, its rim a clean rounded outline: the blob's poles lie front and back.)
        const flat = turnZ(Math.PI / 2);
        blob(bd, at + 0.0072, ey + 0.001, s * 0.0335, 0.0185, 0.003, 0.0265, frame, B.head, { seg: 12, rows: 2, p: 2.7, deform: flat });
        blob(bd, at + 0.009, ey + 0.001, s * 0.0335, 0.0158, 0.003, 0.0238, (nx) => mix(glassCol, lin(0x8fb6c8), Math.max(0, -nx) * 0.3), B.head, { seg: 12, rows: 2, p: 2.7, deform: flat });
        // The arm back to the ear.
        loop(bd, [[at + 0.006, ey + 0.008, s * 0.058], [H.x + 0.03, ey + 0.009, s * 0.079], [H.x - 0.02, ey + 0.006, s * 0.083]], 0.0028, frame, B.head, 4);
      }
    }
    // The mouth. A grin shows the teeth: a pale crescent between the parted
    // lips, dark at its rim. Otherwise a thin dark line between the lips. Either
    // way its corners turn up as far as the mood lifts them, round the face.
    {
      const M = sculpt ? MOOD.smile : F.mood, up = MOOD_UP[M];
      const jz = 1 - (1 - F.jaw) * 0.55, lipTone = mix(skin, lin(soft ? 0xc0485a : 0xa84a48), soft ? 0.6 : 0.42);
      const grin = M === MOOD.grin, hw = (grin ? 0.0205 : 0.0205) * jz;
      const curve = (pt) => {
        const t = pt.z / hw, q = t * t;
        // (Before the quarter turn: x here is up on the face, y is back into it.)
        pt.x += q * (0.0014 + up * 0.95) * (M === MOOD.smirk && pt.z < 0 ? 0.4 : 1) - (grin ? 0.0022 : 0);
        pt.y += q * 0.0065;
      };
      if (grin) {
        const teeth = lin(0xe9e4da), rim = mul(lipTone, 0.42);
        blob(bd, H.x + 0.0798, H.y - 0.0553 * F.len, 0, 0.0048, 0.0024, hw, (nx, ny) => (ny < 0 ? teeth : rim), B.head, { seg: 8, rows: 3, p: 2.4, deform: turnZ(Math.PI / 2, curve) });
      } else {
        blob(bd, H.x + 0.0815, H.y - 0.0553 * F.len, 0, 0.0026, 0.002, hw, mul(lipTone, 0.5), B.head, { seg: 6, rows: 2, p: 2, deform: turnZ(Math.PI / 2, curve) });
      }
    }
    if (glassCol) blob(bd, headFront(H.y + 0.021, 0) + 0.0085, H.y + 0.021, 0, 0.0025, 0.003, 0.011, F.gold ? lin(0xc9a13c) : lin(0x18181c), B.head, { seg: 4, rows: 2 });
  }
  if (!sculpt && !pedSculpt && !far) {
    // Nose, brows, eyes (or sunglasses), mouth, ears.
    const fx = (y, z) => headFront(y, z);
    // A smaller, flatter tip than before (campaign 2: a beak in profile).
    blob(bd, fx(H.y - 0.01, 0) - 0.003, H.y - 0.012, 0, 0.014, 0.025, 0.012, mul(skin, 1.02), B.head, { seg: 6, rows: 4, deform: (pt, nx, ny) => { if (ny < 0) pt.x *= 1 + 0.22 * -ny; } });
    for (const s of [-1, 1]) {
      const ez = s * 0.032;
      if (glassCol) {
        // A dark lens over each eye.
        blob(bd, fx(H.y + 0.014, ez) + 0.003, H.y + 0.013, ez * 1.04, 0.007, 0.018, 0.026, glassCol, B.head, { seg: 6, rows: 3, p: 2.6 });
      } else if (v2) {
        // An almond eye: the white tipped toward the temple, a brown iris
        // with a dark pupil, a lash line along the upper lid.
        const eyeAt = fx(H.y + 0.012, ez);
        blob(bd, eyeAt - 0.006, H.y + 0.012, ez, 0.008, 0.0078, 0.0165, lin(0xd6ccc0), B.head, { seg: 8, rows: 4, deform: (pt) => { pt.y += pt.z * s * 0.12; } });
        blob(bd, eyeAt + 0.0012, H.y + 0.0115, ez * 0.97, 0.0048, 0.0072, 0.0072, lin(0x3a2416), B.head, { seg: 6, rows: 3 });
        blob(bd, eyeAt + 0.0042, H.y + 0.0112, ez * 0.97, 0.002, 0.0036, 0.0036, lin(0x0c0908), B.head, { seg: 5, rows: 2 });
        blob(bd, eyeAt - 0.0035, H.y + 0.0185, ez, 0.0072, 0.0026, 0.0185, mix(lin(0x140e0b), skin, 0.25), B.head, { seg: 8, rows: 3, deform: (pt) => { const u = pt.z / 0.0185; pt.y += pt.z * s * 0.12 - u * u * 0.003; } });
      } else {
        // Eye white with a dark iris in front of it.
        blob(bd, fx(H.y + 0.012, ez) - 0.006, H.y + 0.012, ez, 0.008, 0.0085, 0.014, lin(0xc9beb2), B.head, { seg: 6, rows: 3 });
        blob(bd, fx(H.y + 0.012, ez) + 0.0015, H.y + 0.011, ez * 0.97, 0.005, 0.0075, 0.0075, lin(0x221a15), B.head, { seg: 5, rows: 2 });
      }
      if (hero) blob(bd, fx(H.y + 0.038, ez) - 0.001, H.y + 0.038, ez * 1.05, 0.007, 0.0055, 0.024, mul(hair, 0.8), B.head, { seg: 6, rows: 3, deform: (pt) => { pt.y += pt.z * s * 0.22; } });
      else if (v2) {
        // Brows that follow the brow ridge: thinner and arched on a soft build.
        const thin = soft ? 0.0042 : 0.0062;
        const browCol = hs === 'bald' ? mul(skin, 0.7) : mix(mul(hair, 0.75), skin, hair[0] + hair[1] > 0.6 ? 0.35 : 0.1);
        blob(bd, fx(H.y + 0.037, ez) - 0.002, H.y + 0.037, ez * 1.06, 0.0075, thin, 0.025, browCol, B.head, {
          seg: 8, rows: 3, deform: (pt) => { const u = (pt.z * s) / 0.025; pt.y += (soft ? 0.006 : 0.002) * (1 - u * u) - u * 0.002 - 0.002; },
        });
      } else blob(bd, fx(H.y + 0.036, ez) - 0.002, H.y + 0.036, ez * 1.05, 0.008, 0.007, 0.025, mul(hs === 'bald' ? skin : hair, 0.75), B.head, { seg: 6, rows: 3 });
      if (!longHair && hs !== 'afro') blob(bd, H.x - 0.012, H.y - 0.002, s * 0.079, 0.018, 0.03, 0.012, mul(skin, 0.95), B.head, { seg: 5, rows: 3 });
    }
    if (glassCol) blob(bd, fx(H.y + 0.02, 0) + 0.004, H.y + 0.02, 0, 0.004, 0.004, 0.012, glassCol, B.head, { seg: 4, rows: 2 });
    if (hero) blob(bd, fx(H.y - 0.056, 0) - 0.005, H.y - 0.056, 0.002, 0.008, 0.0055, 0.025, mix(skin, lin(0x7a2e2a), 0.45), B.head, { seg: 6, rows: 3, deform: (pt) => { const u = pt.z / 0.025; pt.y += (u * u * 0.004 + Math.max(0, u) * 0.004); } });
    else if (v2) {
      // Two lips: the upper a shade darker with a soft bow, the lower fuller and lighter; a crease between.
      const lipCol = mix(skin, lin(0xa84a48), soft ? 0.5 : 0.32);
      blob(bd, fx(H.y - 0.053, 0) - 0.005, H.y - 0.053, 0, 0.0075, 0.0045, 0.022, mul(lipCol, 0.86), B.head, { seg: 8, rows: 3, deform: (pt) => { const u = pt.z / 0.022; pt.y += -u * u * 0.0025 + (Math.abs(u) < 0.25 ? 0.0012 : 0); } });
      blob(bd, fx(H.y - 0.061, 0) - 0.0055, H.y - 0.061, 0, 0.0085, 0.0055, 0.019, lipCol, B.head, { seg: 8, rows: 3, deform: (pt) => { const u = pt.z / 0.019; pt.y += u * u * 0.0018; } });
      blob(bd, fx(H.y - 0.057, 0) - 0.0035, H.y - 0.057, 0, 0.004, 0.0012, 0.023, mul(lipCol, 0.45), B.head, { seg: 6, rows: 2 });
    } else blob(bd, fx(H.y - 0.058, 0) - 0.006, H.y - 0.058, 0, 0.008, 0.007, 0.022, mix(skin, lin(0x8a3a34), 0.35), B.head, { seg: 6, rows: 3 });
  }
  // Long hair down the back (long, or under a sun hat).
  // (A full, rounded fall that narrows to its ends, locks of it a shade apart: not a flat board.)
  const lock = (ca, sa) => mul(hair, 0.9 + 0.16 * hash2(Math.round(Math.atan2(sa, ca) * 1.6) * 0.37, 0.71));
  // Hair reads as hair, not as a cap: strands a shade apart round the head, a
  // parting on top, a hairline that is lighter where it thins, volume off the skull.
  const hv = hash2(L.hair * 0.00011 + 0.3, L.skin * 0.00009 + (L.build ?? 0.5)); // this look's own cut
  const partSide = hv > 0.5 ? 1 : -1;
  const strand = (r, v, ca, sa) => {
    const t = 0.9 + 0.2 * hash2(Math.round(Math.atan2(sa, ca) * 2.3) * 0.37, 0.71 + (r & 1) * 0.13);
    // The parting: a darker line from the forehead back over the crown, off center.
    const part = v > 0.45 && ca > -0.3 && Math.abs(sa * partSide - 0.32) < 0.14 ? 0.72 : 1;
    return mul(hair, t * part);
  };
  const hairFall = () => loftY(bd, [
    { y: H.y + 0.075, f: 0.02, b: 0.045, w: 0.045, cx: H.x - 0.045, col: hair }, // (its top starts inside the hair of the crown)
    { y: H.y + 0.01, f: 0.034, b: 0.074, w: 0.09, cx: H.x - 0.052, col: hair },
    { y: H.y - 0.07, f: 0.04, b: 0.078, w: 0.099, cx: H.x - 0.06, col: lock },
    { y: H.y - 0.15, f: 0.042, b: 0.062, w: 0.097, cx: H.x - 0.07, col: lock },
    { y: H.y - 0.275, f: 0.024, b: 0.036, w: 0.058, cx: H.x - 0.088, col: (ca, sa) => mul(lock(ca, sa), 0.9) },
    { y: H.y - 0.295, f: 0.006, b: 0.01, w: 0.022, cx: H.x - 0.09, col: mul(hair, 0.8) },
  ], 8, 0, rigid(B.head), { q: 1, p: 2 });
  if (hs === 'quiff') {
    // Faded sides, a textured top swept up and back from the forehead.
    const hi = mix(hair, lin(0x8a5a36), 0.55);
    shell(bd, (r, v, ca) => (r === 0 && ca < 0.55 ? mix(hair, skin, 0.3) : v > 0.55 && ca > 0.2 && (r & 1) ? hi : hair), 0.5, 0.14, -0.44, 0.06, { lift: 0.08, front: 0.09, rows: 6, bump: 0.01 });
    blob(bd, H.x + 0.03, H.y + 0.088, 0, 0.068, 0.026, 0.066, (nx, ny) => (ny > 0.35 ? hi : hair), B.head, {
      seg: 10, rows: 5, deform: turnZ(0.28, (pt, nx) => { if (nx < 0) pt.y *= 0.6; }),
    });
  } else if (hs === 'short') {
    // A short cut: the sides and nape tapered close (lighter, the skin showing
    // through), a fuller top brushed up off the forehead to one side.
    // (A real hairline is not a level band: full color over the forehead, back
    // at the temples, down in front of the ear as a sideburn.)
    shell(bd, (r, v, ca, sa) => (ca > 0.5 ? strand(r, v, ca, sa) : r === 0 ? mix(hair, skin, 0.45) : r === 1 ? mix(hair, skin, 0.2) : strand(r, v, ca, sa)), 0.54, 0.2, -0.4, 0.05, {
      lift: 0.14 + hv * 0.08, front: 0.025 + hv * 0.04, bump: 0.012, line: HAIRLINE, seg: 16,
    });
  } else if (hs === 'buzz') {
    // (Cropped close: its own color at the crown, thinning to the skin at its uneven edge.)
    shell(bd, (r) => mix(hair, skin, r === 0 ? 0.5 : r === 1 ? 0.22 : 0.1), 0.56, 0.22, -0.4, 0.018, { lift: 0.04, rows: 4, line: BUZZ_LINE });
  } else if (hs === 'curly') {
    // (Curls catch the light one by one, and their edge over the forehead is uneven: a level, even dome read as a swim cap.)
    const curl = mix(mul(hair, 1.25), lin(0x8a6a50), 0.16);
    shell(bd, (r, v, ca, sa) => (((r + Math.round(Math.atan2(sa, ca) * 2.23)) & 1) ? curl : hair), 0.56, 0.16, -0.42, 0.13, { lift: 0.22, bump: 0.075, line: CURL_LINE });
  } else if (hs === 'afro') {
    shell(bd, (r, v) => (v > 0.5 ? mul(hair, 1.08) : hair), 0.5, 0.0, -0.5, 0.34, { lift: 0.3, bump: 0.07, seg: 16, rows: 7 });
  } else if (hs === 'long') {
    // Long loose hair: parted, full over the crown, the ears covered, a lock
    // down in front of each shoulder and the rest down the back.
    shell(bd, strand, 0.6, -0.2, -0.5, 0.13, { lift: 0.16, backX: 0.15, rows: 5, bump: 0.014 });
    hairFall();
    for (const s2 of [-1, 1]) {
      loftY(bd, [
        { y: H.y + 0.04, f: 0.02, b: 0.04, w: 0.02, cx: H.x + 0.006, col: hair, keep: true, dz: -s2 * 0.012 },
        { y: H.y - 0.06, f: 0.03, b: 0.045, w: 0.024, cx: H.x + 0.012, col: mul(hair, 1.06) },
        { y: H.y - 0.17, f: 0.03, b: 0.036, w: 0.024, cx: H.x + 0.03, col: hair, dz: -s2 * 0.008 },
        { y: H.y - 0.27 - hv * 0.05, f: 0.008, b: 0.01, w: 0.008, cx: H.x + 0.044, col: mul(hair, 0.85), keep: true, dz: -s2 * 0.016 },
      ], 4, s2 * 0.076, rigid(B.head), { q: 1, p: 2, minFar: 3 });
    }
  } else if (hs === 'bun' || hs === 'pony') {
    // (Pulled back: a higher hairline, the strands drawn toward the tie.)
    shell(bd, (r, v, ca, sa) => (r === 0 ? mix(hair, skin, 0.3) : strand(r, v, ca, sa)), 0.6, 0.12, -0.4, 0.06, { lift: 0.08 });
    if (hs === 'bun') blob(bd, H.x - 0.085, H.y + 0.085, 0, 0.045, 0.045, 0.048, mul(hair, 0.95), B.head, { seg: 7, rows: 4 });
    else {
      // A ponytail from the back of the crown.
      loftY(bd, [
        { y: H.y + 0.05, f: 0.03, b: 0.03, w: 0.03, cx: H.x - 0.1, col: mul(hair, 0.9), keep: true },
        { y: H.y - 0.02, f: 0.032, b: 0.04, w: 0.036, cx: H.x - 0.125, col: hair },
        { y: H.y - 0.12, f: 0.026, b: 0.032, w: 0.03, cx: H.x - 0.14, col: hair },
        { y: H.y - 0.2, f: 0.004, b: 0.006, w: 0.006, cx: H.x - 0.15, col: mul(hair, 0.85), keep: true },
      ], 7, 0, rigid(B.head), { q: 1, minFar: 4 });
    }
  } else if (hs === 'sunhat') {
    // A straw sun hat: crown with a colored band, a wide brim that dips
    // a little at the edge; hair edge under it, long hair down the back.
    shell(bd, hair, 0.35, -0.1, -0.45, 0.05, { rows: 2 });
    if (longHair) hairFall();
    shell(bd, (r) => (r === 0 ? accent : hat), 0.4, 0.3, 0.22, 0.2, { lift: 0.06, rows: 3, seg: 12 });
    blob(bd, H.x - 0.004, H.y + 0.062, 0, 0.215, 0.012, 0.205, (nx, ny) => (ny > 0 ? hat : mul(hat, 0.78)), B.head, {
      seg: 14, rows: 3, deform: (pt) => { const r2 = (pt.x * pt.x + pt.z * pt.z) / 0.04; pt.y -= Math.max(0, r2 - 0.45) * 0.03; },
    });
  } else if (hs === 'cap' || hs === 'beanie') {
    // Only the hair's edge shows under the hat: at the sides and the nape. Over the brow it stays
    // up inside the hat (on the sculpted skull it cut through the forehead as a dark mark).
    shell(bd, hair, sculpt || pedSculpt ? 0.64 : 0.35, 0.05, -0.42, sculpt || pedSculpt ? 0.03 : 0.05, { rows: 2 });
    if (hs === 'cap') {
      const band = police ? lin(0x0c0d10) : mul(hat, 0.85);
      shell(bd, (r) => (r === 0 && police ? band : hat), 0.42, 0.24, 0.18, 0.11, { lift: police ? 0.0 : 0.04, rows: 4 });
      // Peak over the brow.
      blob(bd, headFront(H.y + 0.06, 0) + 0.035, H.y + 0.06, 0, 0.06, 0.012, 0.082, police ? lin(0x0c0d10) : hat, B.head, { seg: 10, rows: 3, deform: (pt) => { pt.y -= Math.max(0, pt.x) * 0.25; } });
      if (police) blob(bd, headFront(H.y + 0.1, 0) + 0.012, H.y + 0.098, 0, 0.008, 0.016, 0.014, lin(0xcdb25a), B.head, { seg: 5, rows: 3 });
    } else {
      shell(bd, (r) => (r <= 1 ? mul(hat, 1.12) : hat), 0.5, 0.16, 0.0, 0.14, { lift: 0.14, rows: 5 });
    }
  }

  shellPad = 0;
  if (heroAny && L.shades != null) {
    // Sunglasses pushed up on the hair: two lenses lying on the quiff (the
    // frame arms and bridge stuck out of the hair like antennae).
    const lens = lin(L.shades);
    const lensCol = (nx, ny) => (ny > 0.5 ? mix(lens, lin(0xffd23f), 0.2) : nx > 0 ? mul(lens, 0.85) : mul(lens, 0.6));
    for (const s2 of [-1, 1]) {
      blob(bd, H.x + 0.08, H.y + 0.114, s2 * 0.034, 0.006, 0.015, 0.022, lensCol, B.head, { seg: hero ? 8 : 5, rows: 3, p: 2.6, deform: turnZ(0.85) });
    }
  }

  // -- arms: deltoid, sleeve, forearm, wrist, a closed hand ------------------------
  for (const side of [-1, 1]) {
    const arm = side < 0 ? B.armL : B.armR, elbow = side < 0 ? B.elbowL : B.elbowR;
    const z = side * AZ;
    const sy = SHOULDER_Y;
    const sl = gear && gear.sleeve && !tank ? gear.sleeve : tank ? skin : pat === 'band' ? shirt : pat ? (ca, sa, y) => top(Math.atan2(Math.abs(sa), ca) + 0.7, sa * side, y * 1.3) : shirt;
    const cuff = jacket ? mul(shirt, 0.85) : o === 'hoodie' ? mul(shirt, 0.82) : mul(shirt, 0.92);
    const d = longSleeve ? cloth + 0.006 : 0;
    const vestTop = police ? vest : tank ? skin : shirt; // (bare arms: the shoulder's cap is skin, not a stub of sleeve)
    const r = (dy, f, b, w, col, cx = 0, extra = {}) => ({ y: sy + dy, f, b, w, cx, col, ...extra });
    const ring = [
      // The deltoid: a round cap that starts under the shoulder line (the
      // chest's own slope from the neck runs over it), fullest a hand below.
      // (Its closed top lies inside the shoulder: a tip that came through showed as a dark speck.)
      r(0.03, 0.008, 0.009, 0.008, vestTop, -0.006, { keep: true, dz: -0.05 * side }),
      r(0.025, 0.032, 0.034, 0.028, vestTop, -0.005, { dz: -0.024 * side }),
      r(0.008, 0.048 + d, 0.05 + d, 0.044 + d, sl, -0.003, { dz: -0.01 * side }),
      r(-0.03, 0.056 + d, 0.058 + d, 0.054 + d, sl, 0, { dz: -0.003 * side }),
      r(-0.085, 0.055 + d, 0.056 + d, 0.055 + d, sl),
    ];
    if (longSleeve) {
      ring.push(
        r(-0.15, 0.054 + d, 0.052 + d, 0.053 + d, sl),
        r(-0.24, 0.05 + d, 0.05 + d, 0.05 + d, sl, 0.002),
        r(-0.3, 0.048 + d, 0.052 + d, 0.049 + d, sl, -0.002),
        r(-0.37, 0.05 + d, 0.048 + d, 0.05 + d, sl, 0.004),
        r(-0.47, 0.044 + d, 0.042 + d, 0.045 + d, sl, 0.006),
        r(-0.52, 0.042 + d, 0.04 + d, 0.043 + d, cuff, 0.006, { keep: true }),
        r(-0.545, 0.04 + d, 0.038 + d, 0.041 + d, cuff, 0.006),
        r(-0.547, 0.03, 0.03, 0.033, mul(skin, 0.7), 0.006),
        r(-0.565, 0.028, 0.027, 0.032, skin, 0.008, { keep: true }),
      );
    } else if (camp) {
      // A boxy short sleeve, rolled once: a wide cuff of the shirt's darker underside.
      ring[3] = r(-0.03, 0.059, 0.061, 0.058, sl, 0, { dz: -0.002 * side });
      ring[4] = r(-0.085, 0.059, 0.059, 0.059, sl);
      ring.push(
        r(-0.118, 0.059, 0.058, 0.059, sl),
        r(-0.122, 0.062, 0.061, 0.062, accent2),
        r(-0.132, 0.062, 0.061, 0.062, accent2),
        r(-0.136, 0.062, 0.061, 0.062, accent),
        r(-0.165, 0.061, 0.06, 0.061, accent, 0, { keep: true }),
        r(-0.169, 0.05, 0.049, 0.05, mul(skin, 0.72)),
        r(-0.2, 0.049, 0.048, 0.049, skin, 0.002),
        r(-0.27, 0.045, 0.046, 0.045, skin, 0.002),
        r(-0.3, 0.044, 0.048, 0.044, skin, -0.002),
        r(-0.36, 0.047, 0.045, 0.047, skin, 0.004),
        r(-0.46, 0.04, 0.037, 0.04, skin, 0.006),
        r(-0.535, 0.03, 0.028, 0.033, skin, 0.006, { keep: true }),
        r(-0.565, 0.028, 0.027, 0.032, skin, 0.008, { keep: true }),
      );
    } else {
      const thin = soft ? 0.004 : 0;
      // v2: a hemmed sleeve end, a shade darker and a little proud.
      const hem = v2 && !tank;
      if (hem) ring.push(r(-0.128, 0.057, 0.055, 0.057, sl), r(-0.132, 0.06, 0.058, 0.06, mul(shirt, 0.86)));
      // A bare arm runs on from the deltoid; a sleeve ends in a step down to the skin.
      if (tank) ring.push(r(-0.155, 0.052 - thin, 0.051 - thin, 0.05 - thin, skin, 0.002, { keep: true }));
      else ring.push(
        r(-0.155, hem ? 0.06 : 0.058, hem ? 0.058 : 0.056, hem ? 0.06 : 0.058, hem ? mul(shirt, 0.86) : sl, 0, { keep: true }),
        r(-0.158, 0.049 - thin, 0.048 - thin, 0.049 - thin, mul(skin, 0.75)),
      );
      ring.push(
        r(-0.2, 0.05 - thin, 0.048 - thin, 0.047 - thin, skin, 0.003),
        r(-0.27, 0.043 - thin, 0.044 - thin, 0.042 - thin, skin, 0.002),
        r(-0.3, 0.04 - thin, 0.045 - thin, 0.041 - thin, skin, -0.002),
        r(-0.36, 0.046 - thin, 0.043 - thin, 0.046 - thin, skin, 0.004),
        r(-0.45, 0.038 - thin, 0.035 - thin, 0.04 - thin, skin, 0.006),
        r(-0.535, 0.027, 0.025, 0.032, skin, 0.006, { keep: true }),
        r(-0.565, 0.028, 0.027, 0.032, skin, 0.008, { keep: true }),
      );
    }
    loftY(bd, ring, 8, z, joint(arm, elbow, sy + ELBOW_DY, 0.05), { p: 2.0, inner: 0.14, ao: 0.12 });
    // Fist: a rounded box with knuckles forward, a thumb over the front.
    const hy = sy - 0.64;
    if (heroAny || (v2 && !(L.bag === 'hand' && side < 0))) {
      // An open, relaxed hand: a flat palm, the fingers in two groups curling
      // toward the thigh, the thumb forward. The far body keeps one block.
      const inw = -side; // toward the body
      blob(bd, 0.01, hy + 0.018, z + inw * 0.002, 0.043, 0.042, 0.024, skin, elbow, { seg: 8, rows: 4, p: 2.6 });
      if (hero || v2) {
        const knuck = mul(skin, 0.9);
        for (const [fx, fw] of [[0.022, 0.019], [-0.016, 0.018]]) {
          blob(bd, fx, hy - 0.034, z + inw * 0.006, fw, 0.034, 0.017, (nx, ny) => (ny > 0.55 ? knuck : skin), elbow, {
            seg: 6, rows: 4, p: 2.3, deform: (pt) => { const t = Math.max(0, -pt.y) / 0.034; pt.z += inw * t * t * 0.026; pt.x += t * t * 0.004; },
          });
        }
        blob(bd, 0.05, hy + 0.0, z + inw * 0.012, 0.013, 0.03, 0.014, mul(skin, 0.97), elbow, { seg: 6, rows: 3, deform: turnZ(0.35) });
        if (hero && side < 0) {
          // A woven band on the left wrist.
          loftY(bd, [
            { y: hy + 0.082, f: 0.033, b: 0.031, w: 0.037, cx: 0.008, col: accent2 },
            { y: hy + 0.072, f: 0.035, b: 0.033, w: 0.039, cx: 0.008, col: accent2 },
            { y: hy + 0.062, f: 0.033, b: 0.031, w: 0.037, cx: 0.008, col: mul(accent2, 0.8) },
          ], 8, z, rigid(elbow), { q: 1, ao: 0.05 });
        }
      } else {
        blob(bd, 0.012, hy - 0.035, z, 0.04, 0.04, 0.02, skin, elbow, { seg: 6, rows: 3, p: 2.6 });
      }
    } else {
      blob(bd, 0.012, hy, z, 0.044, 0.05, 0.031, skin, elbow, { seg: 8, rows: 4, p: 2.8 });
      if (!far) blob(bd, 0.045, hy + 0.012, z - side * 0.016, 0.014, 0.028, 0.015, mul(skin, 0.97), elbow, { seg: 6, rows: 3 });
    }
    if (L.phone && side > 0 && !far) {
      // A phone in the right hand: a dark slab, its screen toward the body.
      blob(bd, 0.034, hy + 0.004, z - 0.012, 0.0055, 0.04, 0.02, (nx) => (nx < -0.5 ? lin(0x9fd8ff) : lin(0x15161a)), elbow, { seg: 6, rows: 2, p: 3.4 });
    }
    if (L.bag === 'hand' && side < 0) {
      // A tote carried in the left hand: two handles, a soft box under the fist.
      if (!far) blob(bd, 0.012, hy - 0.06, z - 0.004, 0.012, 0.05, 0.01, mul(bagCol, 0.7), elbow, { seg: 4, rows: 2 });
      blob(bd, 0.012, hy - 0.21, z - 0.018, 0.15, 0.13, 0.05, (nx, ny) => (ny > 0.7 ? mul(bagCol, 0.75) : Math.abs(ny) < 0.3 ? accent2 : bagCol), elbow, { seg: 6, rows: 4, p: 3.2 });
    }
  }

  if (!crowd && GEAR && GEAR.add) GEAR.add(bd, L, far, GEAR_TOOLS);
  // The head a little larger than life (as game figures are read at a distance): everything
  // on the head bone grows about the neck joint, by its weight on that bone.
  const py = HIP_Y + NECK_Y;
  for (let v = 0; v < bd.count; v++) {
    const w = (bd.si[v * 4] === B.head ? bd.sw[v * 4] : 0) + (bd.si[v * 4 + 1] === B.head ? bd.sw[v * 4 + 1] : 0);
    if (w <= 0) continue;
    const k = 1 + (HEAD_SCALE - 1) * w;
    bd.p[v * 3] *= k;
    bd.p[v * 3 + 1] = py + (bd.p[v * 3 + 1] - py) * k - HEAD_DROP * w;
    bd.p[v * 3 + 2] *= k;
  }
  return bd.geometry();
}
