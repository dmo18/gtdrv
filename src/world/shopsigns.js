// The street sign and the lit door frame of a walk-in place (docs/DESIGN_SB.md
// D2): a board with the shop's name over its door, a frame of light round
// the door, a colored mat on the sidewalk and a small beacon above, so the
// three shops of Ocean Drive can be told from the fronts beside them.
// Pure: this writes colored quads through a callback; src/render/shopsigns.js
// makes one mesh of them. The letters are the stroke glyphs of the fronts.
import { glyph } from './sbfronts.js';

export const SIGN_COLORS = { showroom: 0xff6a4a, gear: 0x35d0c0, clothing: 0xc4f05a };
export const SIGN_INK = 0xfff3c4, SIGN_BOARD = 0x1c1512;
export const LETTER_MAX = 0.42; // m of letter height at most
export const BOARD_H = 0.86; // m
export const DOOR_HALF = 1.3, DOOR_TOP = 2.9; // m: the frame of light round the door
export const MAT_OUT = 1.7; // m the mat reaches out from the face
const SIDEWALK_Y = 0.19; // just over the sidewalk (0.16 m)

/** Sizes of a place's sign: { lh, textW, boardW, y0, y1, o } (o: m out from the face). */
export function signPlan(front, title) {
  const R = (front && front.recipe) || {};
  const w = front && front.w > 0 ? front.w : 8;
  const n = Math.max(1, title.length);
  const perLh = (n * 4 + (n - 1) * 1.6) / 6; // text width for a letter height of 1
  const lh = Math.min(LETTER_MAX, (w - 0.9) / perLh);
  const textW = perLh * lh;
  const gf = R.gf > 0 ? R.gf : 3.6;
  const y0 = gf + 0.15;
  return { lh, textW, boardW: textW + 0.5, y0, y1: y0 + BOARD_H, o: (R.porchD || 0) + 0.3 };
}

/**
 * Writes the sign of `place` (world/sbplaces.js planPlaces) as quads:
 * quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, color), corners in
 * order round the quad. Returns the number of quads.
 */
export function emitSign(place, front, title, quad) {
  const f = place.frame, color = SIGN_COLORS[place.id] || SIGN_INK;
  const P = signPlan(front, title);
  let count = 0;
  // A quad on the plane `o` m out from the face, between (a0, y0) and (a1, y1) across and up.
  const flat = (a0, y0, a1, y1, o, c) => {
    const x0 = f.ox + f.tx * a0 + f.nx * o, z0 = f.oz + f.tz * a0 + f.nz * o, x1 = f.ox + f.tx * a1 + f.nx * o, z1 = f.oz + f.tz * a1 + f.nz * o;
    quad(x0, y0, z0, x1, y0, z1, x1, y1, z1, x0, y1, z0, c);
    count++;
  };
  const stroke = (a0, y0, a1, y1, th, o, c) => {
    let dx = a1 - a0, dy = y1 - y0;
    const l = Math.hypot(dx, dy) || 1;
    dx /= l; dy /= l;
    const ex = dx * th * 0.5, ey = dy * th * 0.5, wx = -dy * th * 0.5, wy = dx * th * 0.5;
    const pt = (a, o2) => [f.ox + f.tx * a + f.nx * o2, f.oz + f.tz * a + f.nz * o2];
    const A = pt(a0 - ex - wx, o), B = pt(a1 + ex - wx, o), C = pt(a1 + ex + wx, o), D = pt(a0 - ex + wx, o);
    quad(A[0], y0 - ey - wy, A[1], B[0], y1 + ey - wy, B[1], C[0], y1 + ey + wy, C[1], D[0], y0 - ey + wy, D[1], c);
    count++;
  };
  // The board, its edge of light and the name.
  const hw = P.boardW / 2;
  flat(-hw, P.y0, hw, P.y1, P.o, SIGN_BOARD);
  stroke(-hw, P.y0, hw, P.y0, 0.07, P.o + 0.02, color);
  stroke(-hw, P.y1, hw, P.y1, 0.07, P.o + 0.02, color);
  stroke(-hw, P.y0, -hw, P.y1, 0.07, P.o + 0.02, color);
  stroke(hw, P.y0, hw, P.y1, 0.07, P.o + 0.02, color);
  const u = P.lh / 6, cw = u * 4, gapW = u * 1.6, th = Math.max(0.05, u * 1.05), base = (P.y0 + P.y1) / 2 - P.lh / 2;
  let a = -P.textW / 2;
  for (const ch of title) {
    for (const s of glyph(ch)) stroke(a + s[0] * u, base + s[1] * u, a + s[2] * u, base + s[3] * u, th, P.o + 0.03, SIGN_INK);
    a += cw + gapW;
  }
  // The frame of light round the door.
  stroke(-DOOR_HALF, 0.2, -DOOR_HALF, DOOR_TOP, 0.16, 0.13, color);
  stroke(DOOR_HALF, 0.2, DOOR_HALF, DOOR_TOP, 0.16, 0.13, color);
  stroke(-DOOR_HALF, DOOR_TOP, DOOR_HALF, DOOR_TOP, 0.16, 0.13, color);
  // The mat on the sidewalk in front of the door.
  {
    const o0 = 0.15, o1 = MAT_OUT, h = DOOR_HALF - 0.15;
    const x = (a2, o) => f.ox + f.tx * a2 + f.nx * o, z = (a2, o) => f.oz + f.tz * a2 + f.nz * o;
    quad(x(-h, o0), SIDEWALK_Y, z(-h, o0), x(h, o0), SIDEWALK_Y, z(h, o0), x(h, o1), SIDEWALK_Y, z(h, o1), x(-h, o1), SIDEWALK_Y, z(-h, o1), color);
    count++;
  }
  // The beacon: a diamond over the board, seen along the street.
  const by = P.y1 + 0.75, r = 0.42;
  flat(-r * 0.7, by - r * 0.7, r * 0.7, by + r * 0.7, P.o, color);
  {
    const x0 = f.ox + f.nx * (P.o - r * 0.7), z0 = f.oz + f.nz * (P.o - r * 0.7), x1 = f.ox + f.nx * (P.o + r * 0.7), z1 = f.oz + f.nz * (P.o + r * 0.7);
    quad(x0, by - r * 0.7, z0, x1, by - r * 0.7, z1, x1, by + r * 0.7, z1, x0, by + r * 0.7, z0, color);
    count++;
  }
  return count;
}
