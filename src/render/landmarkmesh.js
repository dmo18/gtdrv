// Draws the landmark buildings (world/landmarkshapes.js) into a tile's
// shared builders, with the existing materials: no new mesh, draw call
// or shader program of their own. Two levels: the near tile (facade
// textures, trim, thin columns) and the far copy (the parts that carry
// the silhouette, in the far level's plain and window builders).
import { capTris, isWindowed } from '../world/landmarkshapes.js';

// A quad or triangle from points, its normal from the points.
function flatFace(B, v, color, flip) {
  const a = v[0], b = flip ? v[v.length - 1] : v[1], c = flip ? v[v.length - 2] : v[2];
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
  let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
  const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
  nx /= l; ny /= l; nz /= l;
  if (v.length === 3) B.tri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], color, nx, ny, nz);
  else {
    const d = flip ? v[1] : v[3];
    B.quad(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2], color, nx, ny, nz);
  }
}

// A whole-number key per wall, so the night shader lights each wall and
// floor its own way (buildings.js facadeKey).
function wallKey(x, z, k) {
  let h = (Math.round(x * 4) * 73856093) ^ (Math.round(z * 4) * 19349663) ^ (k * 83492791);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  return (h ^ (h >>> 15)) >>> 0;
}

function prism(W, R, part, y0, windows) {
  const p = part.p, n = p.length, s1 = part.s1, cx = part.cx, cz = part.cz, y1 = part.y1;
  const floors = Math.max(1, Math.round((y1 - y0) / part.fh));
  const vo = windows ? 64 * (wallKey(p[0], p[1], Math.round(y0)) & 15) : 0;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n;
    const ax = p[i], az = p[i + 1], bx = p[j], bz = p[j + 1];
    const dx = bx - ax, dz = bz - az, len = Math.sqrt(dx * dx + dz * dz);
    if (len < 0.05) continue;
    let u0 = 0, u1 = 1, v1 = 1;
    if (windows) {
      u0 = 16 * (wallKey(ax, az, i) & 63);
      u1 = u0 + (len < part.bay * 0.7 ? len / part.bay : Math.max(1, Math.round(len / part.bay))) / 4;
      v1 = floors / 4;
    }
    if (s1 === 1) W.wall(ax, az, bx, bz, y0, y1, part.color, u0, vo, u1, vo + v1, part.sh0, part.sh1);
    else {
      const tx0 = cx + (ax - cx) * s1, tz0 = cz + (az - cz) * s1, tx1 = cx + (bx - cx) * s1, tz1 = cz + (bz - cz) * s1;
      // Normal: along the wall crossed with the slope up it.
      const ex = tx0 - ax, ey = y1 - y0, ez = tz0 - az;
      let nx = -dz * ey, ny = dz * ex - dx * ez, nz = dx * ey;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      nx /= l; ny /= l; nz /= l;
      W.quad(ax, y0, az, bx, y0, bz, tx1, y1, tz1, tx0, y1, tz0, part.color, nx, ny, nz, u0, vo, u1, vo + v1, part.sh0, part.sh0, part.sh1, part.sh1);
    }
  }
  if (part.top >= 0 || part.under >= 0) {
    const t = capTris(part);
    for (let k = 0; k < t.length; k += 3) {
      const a = 2 * t[k], b = 2 * t[k + 1], c = 2 * t[k + 2];
      if (part.top >= 0) {
        R.tri(cx + (p[a] - cx) * s1, y1, cz + (p[a + 1] - cz) * s1, cx + (p[b] - cx) * s1, y1, cz + (p[b + 1] - cz) * s1, cx + (p[c] - cx) * s1, y1, cz + (p[c + 1] - cz) * s1, part.top, 0, 1, 0);
      }
      if (part.under >= 0) R.tri(p[a], y0, p[a + 1], p[c], y0, p[c + 1], p[b], y0, p[b + 1], part.under, 0, -1, 0);
    }
  }
}

function round(P, part) {
  if (part.t === 'cyl') P.cyl(part.x, part.z, part.y0, part.y1, part.r0, part.r1, part.n, part.color, part.cap, 0.9, 1, part.top);
  else P.blob(part.x, part.y, part.z, part.r, part.r, part.r, part.color, part.segs, part.rings, 0.72, 1.02);
}

function faces(P, part) {
  flatFace(P, part.v, part.color, false);
  if (part.two) flatFace(P, part.v, part.color, true);
}

// Lit faces (a name's letters, a lit window) go in the street signs' atlas
// builder ('detail', lit by the night as the shop signs are), every corner
// on one texel of a cell: 'glow' is white with a white glow, 'hwin2' is a
// house window pane (blue gray by day, warm at night).
const LIT_CELL = { sign: ['glow', 0.5, 0.5], warm: ['hwin2', 0.3, 0.66] };
function litFace(D, R, part) {
  const [name, fx, fy] = LIT_CELL[part.lit], r = R[name];
  const u = r.u0 + (r.u1 - r.u0) * fx, w = r.v0 + (r.v1 - r.v0) * fy, v = part.v;
  const a = v[0], b = v[1], c = v[2];
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
  let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
  const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
  nx /= l; ny /= l; nz /= l;
  if (v.length === 3) D.tri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], part.color, nx, ny, nz, u, w, u, w, u, w);
  else D.quad(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], v[3][0], v[3][1], v[3][2], part.color, nx, ny, nz, u, w, u, w);
}

// The near level: C is a tile's builder set (render/realcity.js).
export function drawLandmark(C, L) {
  for (const part of L.parts) {
    if (part.t === 'walk' || part.near === false) continue;
    if (part.t === 'prism') {
      const x = part.cx, z = part.cz;
      prism(C[part.mat].at(x, z), C.plain.at(x, z), part, part.y0, isWindowed(part.mat));
    } else if (part.t === 'face') {
      const x = part.v[0][0], z = part.v[0][2];
      if (part.lit && C.detail && C.R && C.R[LIT_CELL[part.lit][0]]) litFace(C.detail.at(x, z), C.R, part);
      else faces(C[part.mat].at(x, z), part);
    }
    else if (part.t === 'light') C.glow.at(part.x, part.z).box(part.x - 0.15, part.z - 0.15, part.x + 0.15, part.z + 0.15, part.y - 0.3, part.y, 0xff3020);
    else round((part.mat ? C[part.mat] : C.plain).at(part.x, part.z), part);
  }
}

// The far level: plain and win are the far copy's builders (the window
// pattern is the far material's own), y0 the far ground height.
export function drawLandmarkFar(plain, win, L, y0) {
  for (const part of L.parts) {
    if (!part.far) continue;
    if (part.t === 'prism') prism(isWindowed(part.mat) ? win : plain, plain, part, part.y0 <= 0 ? y0 : part.y0, false);
    else if (part.t === 'face') faces(plain, part);
    else round(plain, part);
  }
}

// Triangles of a landmark's two levels (docs and tests): [near, far].
export function landmarkTriangles(L) {
  let near = 0, far = 0;
  for (const part of L.parts) {
    let n;
    if (part.t === 'prism') {
      n = part.p.length;
      if (part.top >= 0) n += capTris(part).length / 3;
      if (part.under >= 0) n += capTris(part).length / 3;
    } else if (part.t === 'cyl') n = part.n * 2 + (part.cap ? part.n - 2 : 0);
    else if (part.t === 'ball') n = part.segs * 2 * (part.rings - 1);
    else if (part.t === 'light') n = 10;
    else if (part.t === 'walk') n = 0;
    else n = (part.v.length - 2) * (part.two ? 2 : 1);
    if (part.near !== false) near += n;
    if (part.far) far += n;
  }
  return [near, far];
}
