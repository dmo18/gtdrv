// Draws the real houses (world/homes.js) into a tile's shared builders: no
// new mesh, draw call or shader program. One recipe for every house, fed by
// its measured wings and roofs and its record's year: a Mediterranean or
// Deco era house has shutters and clay tile, a postwar one eyebrows over
// its windows, a new one big dark glass and flat white roofs.
import { homeFront, wingSides, openRuns, FLAT, HIP, GABLE_U } from '../world/homes.js';
import { lookOf } from './miamilook.js';
import { EDGE_Y } from './lotmesh.js';

const WHITE = 0xffffff;
const SHUTTER = [0x3f5a4a, 0x5a4638, 0x39525e, 0x6e6a60];
const RUNS = [], P4 = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];

function shade(hex, f) {
  const c = (k) => Math.min(255, Math.round(((hex >> k) & 255) * f));
  return (c(16) << 16) | (c(8) << 8) | c(0);
}

// A flat face through points given in the house's axes, its normal from
// the points; roofing takes uv in meters / 3 along and up the slope.
function face(B, H, v, n, color, tiled, sh = 1) {
  for (let k = 0; k < n; k++) { const q = v[k], p = P4[k]; p[0] = H.x + q[0] * H.ca - q[1] * H.sa; p[1] = q[2]; p[2] = H.z + q[0] * H.sa + q[1] * H.ca; }
  const [a, b, c, d] = P4;
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
  let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
  const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
  nx /= l; ny /= l; nz /= l;
  const L = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
  const S = (p) => tiled ? ((p[0] - a[0]) * ux + (p[1] - a[1]) * uy + (p[2] - a[2]) * uz) / L / 3 : 0;
  const T = (p) => { if (!tiled) return 0; const s = S(p) * 3, x = p[0] - a[0], y = p[1] - a[1], z = p[2] - a[2]; return Math.sqrt(Math.max(0, x * x + y * y + z * z - s * s)) / 3; };
  if (n === 3) B.tri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], color, nx, ny, nz, 0, 0, S(b), 0, S(c), T(c), sh);
  else B.quadUv(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2], color, nx, ny, nz, 0, 0, S(b), 0, S(c), T(c), S(d), T(d), sh);
}

// A wing's roof: eaves e m out. R the tiles' builder, P the plain one.
function roof(R, P, H, w, col, wall, trim, e, near) {
  const { u0, v0, u1, v1, eave, rise } = w;
  if (w.roof === FLAT || rise < 0.3) {
    if (!near) { face(P, H, [[u0, v1, eave], [u1, v1, eave], [u1, v0, eave], [u0, v0, eave]], 4, col); return; }
    // A flat roof behind a low parapet with a pale cap.
    const y = eave, i = 0.22;
    face(P, H, [[u0 + i, v1 - i, y - 0.25], [u1 - i, v1 - i, y - 0.25], [u1 - i, v0 + i, y - 0.25], [u0 + i, v0 + i, y - 0.25]], 4, shade(col, 0.96));
    const o = [[u0, v1], [u1, v1], [u1, v0], [u0, v0]], q = [[u0 + i, v1 - i], [u1 - i, v1 - i], [u1 - i, v0 + i], [u0 + i, v0 + i]];
    for (let k = 0; k < 4; k++) {
      const m = (k + 1) & 3;
      face(P, H, [[...o[k], y], [...o[m], y], [...q[m], y], [...q[k], y]], 4, trim);
    }
    return;
  }
  const y = eave, U0 = u0 - e, V0 = v0 - e, U1 = u1 + e, V1 = v1 + e, t = y + rise;
  const alongU = w.roof === HIP ? U1 - U0 >= V1 - V0 : w.roof === GABLE_U;
  const half = (alongU ? V1 - V0 : U1 - U0) / 2, run = w.roof === HIP ? half : 0;
  if (alongU) {
    const m = (V0 + V1) / 2, a = U0 + run, b = Math.max(a, U1 - run);
    face(R, H, [[U0, V1, y], [U1, V1, y], [b, m, t], [a, m, t]], 4, col, near);
    face(R, H, [[U1, V0, y], [U0, V0, y], [a, m, t], [b, m, t]], 4, col, near, 0.9);
    if (w.roof === HIP) {
      face(R, H, [[U1, V1, y], [U1, V0, y], [b, m, t]], 3, col, near, 0.95);
      face(R, H, [[U0, V0, y], [U0, V1, y], [a, m, t]], 3, col, near, 0.95);
    } else {
      face(P, H, [[u1, v1, y], [u1, v0, y], [u1, m, t]], 3, wall);
      face(P, H, [[u0, v0, y], [u0, v1, y], [u0, m, t]], 3, wall);
    }
  } else {
    const m = (U0 + U1) / 2, a = V0 + run, b = Math.max(a, V1 - run);
    face(R, H, [[U1, V1, y], [U1, V0, y], [m, a, t], [m, b, t]], 4, col, near);
    face(R, H, [[U0, V0, y], [U0, V1, y], [m, b, t], [m, a, t]], 4, col, near, 0.9);
    if (w.roof === HIP) {
      face(R, H, [[U0, V1, y], [U1, V1, y], [m, b, t]], 3, col, near, 0.95);
      face(R, H, [[U1, V0, y], [U0, V0, y], [m, a, t]], 3, col, near, 0.95);
    } else {
      face(P, H, [[u0, v1, y], [u1, v1, y], [m, v1, t]], 3, wall);
      face(P, H, [[u1, v0, y], [u0, v0, y], [m, v0, t]], 3, wall);
    }
  }
  if (!near) return;
  // The white edge board, and the dark underside the street sees.
  const c = [[U0, V1], [U1, V1], [U1, V0], [U0, V0]], i = [[u0, v1], [u1, v1], [u1, v0], [u0, v0]];
  for (let k = 0; k < 4; k++) {
    const m = (k + 1) & 3;
    face(P, H, [[...c[k], y - 0.18], [...c[m], y - 0.18], [...c[m], y + 0.02], [...c[k], y + 0.02]], 4, trim);
    face(P, H, [[...i[k], y - 0.16], [...i[m], y - 0.16], [...c[m], y - 0.16], [...c[k], y - 0.16]], 4, shade(trim, 0.6));
  }
}

const side = { x: 0, z: 0, tx: 0, tz: 0, nx: 0, nz: 0 };
function turn(H, s) {
  side.x = H.x + s.u * H.ca - s.v * H.sa; side.z = H.z + s.u * H.sa + s.v * H.ca;
  side.tx = s.tu * H.ca - s.tv * H.sa; side.tz = s.tu * H.sa + s.tv * H.ca;
  side.nx = s.nu * H.ca - s.nv * H.sa; side.nz = s.nu * H.sa + s.nv * H.ca;
}
// An upright rectangle on the turned side, o m out, with an atlas picture.
function put(B, a0, a1, y0, y1, o, color, r, s0 = 1, s1 = s0) {
  const S = side, x = S.x + S.nx * o, z = S.z + S.nz * o;
  B.wall(x + S.tx * a0, z + S.tz * a0, x + S.tx * a1, z + S.tz * a1, y0, y1, color, r ? r.u0 : 0, r ? r.v0 : 0, r ? r.u1 : 1, r ? r.v1 : 1, s0, s1);
}
// A shallow slab off the wall (an eyebrow, a porch roof): front, top, underside.
function ledge(P, a0, a1, y0, y1, o, color) {
  const S = side, X = (a, q) => S.x + S.tx * a + S.nx * q, Z = (a, q) => S.z + S.tz * a + S.nz * q;
  put(P, a0, a1, y0, y1, o, color);
  P.quad(X(a0, o), y1, Z(a0, o), X(a1, o), y1, Z(a1, o), X(a1, 0), y1, Z(a1, 0), X(a0, 0), y1, Z(a0, 0), color, 0, 1, 0);
  P.quad(X(a0, 0), y0, Z(a0, 0), X(a1, 0), y0, Z(a1, 0), X(a1, o), y0, Z(a1, o), X(a0, o), y0, Z(a0, o), shade(color, 0.6), 0, -1, 0);
}

/** The near level: C is a tile's builder set (render/realcity.js). */
export function drawHome(C, H) {
  const { city, R } = C, L = lookOf(city, H.b), F = homeFront(city, H);
  const { cx, cz, year } = H, seed = H.b.vseed >>> 0;
  const P = C.plain.at(cx, cz), D = C.detail.at(cx, cz), T = C.roofing.at(cx, cz);
  const old = year > 0 && year <= 1945, fresh = year >= 1990;
  const wall = L ? L.wall : H.b.color, trim = fresh ? 0xf4f3ef : 0xfaf8f2, rf = L ? L.roof : 0xb4583c;
  const shut = SHUTTER[(seed >> 7) & 3], win = R[fresh ? 'hwin2' : 'hwin' + ((seed >> 9) & 1)];
  for (const w of H.wings) {
    roof(T, P, H, w, rf, wall, trim, fresh ? 0.35 : 0.55, true);
    const floors = w.eave > 5.2 ? Math.round(w.eave / 3.2) : 1, fh = w.eave / floors;
    for (const s of wingSides(w)) {
      const front = s.nu === F.nu && s.nv === F.nv;
      turn(H, s);
      for (const [a0, a1, y0] of openRuns(H, w, s, RUNS)) {
        put(P, a0, a1, y0, w.eave, 0, wall, null, y0 ? 0.92 : 0.74, 1);
        const len = a1 - a0, ww = fresh ? 2.2 : front ? 1.5 : 1.1, step = fresh ? 3.8 : 3.1;
        const n = len < 2.2 ? 0 : Math.max(1, Math.floor(len / step));
        for (let f = 0; f < floors; f++) {
          const yb = f * fh, sill = yb + (fresh ? 0.35 : 0.95), head = Math.min(yb + fh - 0.35, yb + 2.4);
          if (yb < y0 - 0.2 || head - sill < 0.7) continue;
          for (let i = 0; i < n; i++) {
            const m = a0 + ((i + 0.5) / n) * len, hw = Math.min(ww, len / n - 0.7) / 2;
            if (front && f === 0) {
              if (w === F.wing && Math.abs(m - F.door) < hw + 0.9) continue;
              const g = F.garage;
              if (g && g.wing === w && Math.abs(m - g.at) < hw + g.w / 2 + 0.2) continue;
            }
            put(D, m - hw, m + hw, sill, head, 0.04, WHITE, win);
            if (front && old) {
              put(P, m - hw - 0.42, m - hw - 0.04, sill, head, 0.05, shut);
              put(P, m + hw + 0.04, m + hw + 0.42, sill, head, 0.05, shut);
            }
          }
          // Postwar: one concrete eyebrow over the row.
          if (front && !old && !fresh && n) ledge(P, a0 + 0.3, a1 - 0.3, head + 0.08, head + 0.2, 0.55, trim);
        }
      }
    }
  }
  if (!F.wing) return;
  // The door under its small porch roof, and the walk to it.
  turn(H, F.side);
  put(D, F.door - 0.55, F.door + 0.55, 0.12, 2.3, 0.06, fresh ? 0x6a4a34 : WHITE, R.door);
  if (old || fresh) ledge(P, F.door - 1.3, F.door + 1.3, 2.55, 2.75, 1.1, fresh ? trim : rf);
  const G = F.garage;
  if (!G) return;
  turn(H, G.side);
  put(D, G.at - G.w / 2, G.at + G.w / 2, 0.08, Math.min(2.35, G.wing.eave - 0.3), 0.05, fresh ? 0x9a948a : WHITE, R.garage);
  // The driveway, out to the sidewalk.
  const S = side, r = F.reach - 2.2, q = G.w / 2 + 0.25, X = (a, o) => S.x + S.tx * a + S.nx * o, Z = (a, o) => S.z + S.tz * a + S.nz * o, y = EDGE_Y + 0.035;
  if (r > 1) P.quad(X(G.at - q, r), y, Z(G.at - q, r), X(G.at + q, r), y, Z(G.at + q, r), X(G.at + q, 0), y, Z(G.at + q, 0), X(G.at - q, 0), y, Z(G.at - q, 0), old ? 0xc9b79c : 0xc4c0b8, 0, 1, 0);
}

/** The far level: walls and roofs, on the far ground y0. */
export function drawHomeFar(walls, plain, city, H, y0) {
  const L = lookOf(city, H.b), wall = L ? L.wall : H.b.color, rf = L ? L.roof : 0xb4583c;
  for (const w of H.wings) {
    roof(plain, plain, H, w, rf, wall, wall, 0.35, false);
    for (const s of wingSides(w)) {
      turn(H, s);
      for (const [a0, a1, b] of openRuns(H, w, s, RUNS)) if (a1 - a0 > 0.8) put(walls, a0, a1, b || y0, w.eave, 0, wall, null, 0.75, 1);
    }
  }
}
