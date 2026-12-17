// Baywood Grand (the starter): an original full-size American luxury
// sedan. Long hood, wedge belt line rising rearward, a crisp shoulder
// crease, a fast back glass into a short deck, slim lamps, a wide
// chrome-framed grille and a full-width tail lamp bar. Game spec: length
// 5.1, width 1.85, height 1.47, wheelbase 2.95, wheel radius 0.35.
import { createBody, smooth, lerp } from '../body.mjs';

const WS0 = 0.97, WS1 = 0.13, BL1 = -1.05, BL0 = -1.85; // glass stations
const XS = [-1.95, 1.9];

const hw = (x) => 0.925 - 0.01 * Math.exp(-(((x + 0.1) / 0.8) ** 2));
function belt(x) {
  if (x > 0.98) return 0.985 - 0.105 * smooth(0.98, 2.48, x) ** 1.3;
  if (x < -1.9) return 1.02 - 0.05 * smooth(-1.9, -2.6, x);
  return 0.985 + 0.035 * (0.98 - x) / 2.88;
}
const shoulder = (x) => belt(x) - 0.108;
const floorY = (x) => 0.195 + 0.125 * smooth(1.8, 2.42, x) + 0.14 * smooth(-1.85, -2.45, x);
const roofC = (x) => 1.462 - 0.075 * ((x + 0.5) / 0.63) ** 2;
const yB = (x) => belt(x) + 0.006;
const zB = (x) => hw(x) - 0.09;
const deckTop = (x) => belt(x) + (x > 0 ? 0.032 : 0.022);
const roofZ = (x) => 0.655 - 0.02 * smooth(-0.3, -1.05, x);
function topC(x) {
  if (x >= WS0 || x <= BL0) return deckTop(x);
  if (x >= WS1) return lerp(roofC(WS1), deckTop(WS0), (x - WS1) / (WS0 - WS1));
  if (x >= BL1) return roofC(x);
  return lerp(deckTop(BL0), roofC(BL1), (x - BL0) / (BL1 - BL0));
}
const roofEdgeY = (x) => roofC(x) - 0.062;
function edge(x) { // roof edge height and half-width, and glass height h
  let y = yB(x), z = zB(x);
  if (x < WS0 && x > BL0) {
    if (x >= WS1) { const t = (x - WS1) / (WS0 - WS1); y = lerp(roofEdgeY(WS1), yB(WS0), t); z = lerp(roofZ(WS1), zB(WS0), t); }
    else if (x >= BL1) { y = roofEdgeY(x); z = roofZ(x); }
    else { const t = (x - BL0) / (BL1 - BL0); y = lerp(yB(BL0), roofEdgeY(BL1), t); z = lerp(zB(BL0), roofZ(BL1), t); }
  }
  return { y, z, h: Math.max(0, y - yB(x)) };
}
const crown = (t) => 1 - Math.pow(Math.min(1, Math.max(0, t)), 2.3);

function glassLevel(f, out) {
  return (x) => {
    const e = edge(x);
    if (e.h < 1e-4) return { y: yB(x), z: zB(x) };
    const s = f(e.h);
    return { y: yB(x) + s * e.h, z: lerp(zB(x), e.z, s) + (out ? 0.014 * Math.min(1, e.h / 0.2) : 0) };
  };
}
function topLevel(zf) { // across the roof / hood / trunk
  return (x) => {
    const e = edge(x);
    const z = zf(e, x);
    return { y: e.y + (topC(x) - e.y) * crown(z / e.z), z };
  };
}

const T = (front, rear, p = 2.6) => ({ front: { tip: front, p }, rear: { tip: rear, p } });
function lv(fn, ends, flags = {}) {
  return { y: (x) => fn(x).y, z: (x) => fn(x).z, ...ends, ...flags };
}
const LEVELS = [
  lv((x) => ({ y: floorY(x), z: 0 }), T(2.4, -2.44, 2.2), { arch: true }),
  lv((x) => ({ y: floorY(x), z: hw(x) - 0.16 }), T(2.4, -2.44, 2.2), { arch: true }),
  lv((x) => ({ y: floorY(x) + 0.03, z: hw(x) - 0.055 }), T(2.44, -2.48, 2.3), { arch: true }),
  lv((x) => ({ y: floorY(x) + 0.155, z: hw(x) - 0.018 }), T(2.5, -2.555), { arch: true, lip: true, hard: true }),
  lv((x) => ({ y: (floorY(x) + 0.155 + shoulder(x) - 0.16) / 2, z: hw(x) - 0.003 }), T(2.555, -2.585), { arch: true, lip: true }),
  lv((x) => ({ y: shoulder(x) - 0.16, z: hw(x) + 0.004 }), T(2.55, -2.585), { arch: true, lip: true }),
  lv((x) => ({ y: shoulder(x), z: hw(x) + 0.006 }), T(2.53, -2.57), { lip: true, hard: true }),
  lv((x) => ({ y: belt(x) - 0.004, z: hw(x) - 0.048 }), T(2.49, -2.55), { hard: true }),
  lv((x) => ({ y: yB(x), z: zB(x) }), T(2.465, -2.535), { hard: true }),
  lv(glassLevel((h) => Math.min(0.022, 0.12 * h) / h), T(2.465, -2.535), { hard: true }),
  lv(glassLevel(() => 0.5, true), T(2.465, -2.535)),
  lv(glassLevel((h) => 1 - Math.min(0.026, 0.12 * h) / h), T(2.465, -2.535), { hard: true }),
  lv((x) => { const e = edge(x); return { y: e.y, z: e.z }; }, T(2.465, -2.535), { hard: true }),
  lv(topLevel((e) => e.z - (0.085 - 0.015 * Math.min(1, e.h / 0.05))), T(2.465, -2.535), { hard: true }),
  lv(topLevel((e) => e.z * 0.5), T(2.465, -2.535)),
  lv((x) => ({ y: topC(x), z: 0 }), T(2.465, -2.535)),
];

export const SPEC = { id: 'baywood-grand', length: 5.1, width: 1.85, wheelBase: 2.95, wheelRadius: 0.35 };

const PAINT = [1, 1, 1], BLACK = [0.012, 0.012, 0.014], UNDER = [0.02, 0.02, 0.022], CLAD = [0.03, 0.032, 0.036];
const CHROME = [0.74, 0.75, 0.78], GLASS = [0.04, 0.065, 0.08], LINING = [0.045, 0.04, 0.037], HEADLINER = [0.28, 0.26, 0.24];
const WHITE = [1, 1, 1], RED = [0.85, 0.05, 0.04], PLATE = [0.8, 0.8, 0.76], SEAT = [0.02, 0.018, 0.017];
const C = { PAINT: 0, TRIM: 2, CHROME: 3, GLASS: 4, PLATE: 7, GLOW: 8 };

const dlo = (x) => x > BL1 && x < WS0;
const bPillar = (x) => x > -0.16 && x < -0.06;
function classify(f) {
  const x = f.c[0], b = f.band;
  const paint = { part: 'body', cls: C.PAINT, color: PAINT };
  if (b <= 1) return { part: 'body', cls: C.TRIM, color: UNDER };
  const lining = f.lifted > 0.99 || (f.lifted > 0 && f.n[1] < -0.2);
  if (b === 2) return { part: 'body', cls: C.TRIM, color: lining ? UNDER : CLAD };
  if (b <= 6) return lining ? { part: 'body', cls: C.TRIM, color: UNDER } : paint;
  if (b === 7 || b === 12) return paint;
  if (b === 8 || b === 11) return dlo(x) ? { part: 'body', cls: C.CHROME, color: CHROME } : paint;
  if (b === 9 || b === 10) {
    if (!dlo(x)) return paint;
    return bPillar(x) ? { part: 'body', cls: C.TRIM, color: BLACK } : { part: 'glass', cls: C.GLASS, color: GLASS };
  }
  if ((x > WS1 && x < WS0) || (x > BL0 && x < BL1)) return { part: 'glass', cls: C.GLASS, color: GLASS };
  return paint;
}
function inner(f) {
  const x = f.c[0];
  if (f.band < 3 || f.lifted > 0 || x < BL0 || x > WS0) return null;
  return { off: 0.018, cls: C.TRIM, color: f.band >= 12 ? HEADLINER : LINING };
}

function xsRange(a, b, step) { const n = Math.max(1, Math.round((b - a) / step)); return Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n); }
function stations(upper) {
  const xs = new Set();
  const add = (arr) => arr.forEach((x) => xs.add(Math.round(x * 1e4) / 1e4));
  if (upper) {
    add([XS[0], BL0]);
    add(xsRange(BL1, WS1, 0.09)); add([-0.16, -0.06]);
    add(xsRange(WS0, XS[1], 0.07));
  } else {
    add(xsRange(XS[0], XS[1], 0.07));
    for (const ax of [-1.475, 1.475]) add(xsRange(ax - 0.47, ax + 0.47, 0.025));
    add([-0.16, -0.06, BL1, WS0, WS1, BL0]);
  }
  const main = [...xs].sort((a, b) => a - b).map((x) => 1 + (x - XS[0]) / (XS[1] - XS[0]));
  const N = 16;
  const rear = Array.from({ length: N }, (_, i) => i / N);
  const front = Array.from({ length: N }, (_, i) => 2 + (i + 1) / N);
  return [...rear, ...main, ...front];
}

export function build() {
  const D = { levels: LEVELS, xs: XS, p: 2.6, axles: [1.475, -1.475], wr: 0.35, archR: 0.405, lip: 0.016, classify };
  const B = createBody(D);
  B.loft(stations(false), 0, 8, inner);
  B.loft(stations(true), 8, 15, inner);

  const band = [2, 8];
  // Front: slim lamps with a light blade, a wide chrome-framed grille.
  const fs = (z, l = 5) => B.sAtZ(z, l, true);
  B.patch({ s: [fs(0.9), fs(0.49)], y: [0.638, 0.73], band, off: 0.003, cls: C.TRIM, color: BLACK, nu: 14, nv: 2 });
  B.patch({ s: [fs(0.885), fs(0.505)], y: [0.664, 0.71], band, off: 0.006, cls: C.GLOW, color: WHITE, part: 'lamps', nu: 14, nv: 2 });
  B.patch({ s: [fs(0.88), fs(0.5)], y: [0.646, 0.653], band, off: 0.006, cls: C.GLOW, color: WHITE, part: 'lamps', nu: 14, nv: 1 });
  B.patch({ s: [fs(0.475, 4), 3], y: [0.385, 0.64], band, off: 0.004, cls: C.CHROME, color: CHROME, nu: 10, nv: 4 });
  B.patch({ s: [fs(0.455, 4), 3], y: [0.4, 0.625], band, off: 0.007, cls: C.TRIM, color: BLACK, nu: 10, nv: 4 });
  for (const yc of [0.445, 0.495, 0.545, 0.595]) B.patch({ s: [fs(0.45, 4), 3], y: [yc - 0.005, yc + 0.005], band, off: 0.01, cls: C.CHROME, color: CHROME, nu: 10, nv: 1 });
  B.patch({ s: [fs(0.36, 3), 3], y: [0.36, 0.392], band: [0, 6], off: 0.004, cls: C.TRIM, color: UNDER, nu: 6, nv: 1 });
  // Rear: full-width lamp bar, corner units wrapping onto the flank, plate.
  const rs = (z, l = 6) => B.sAtZ(z, l, false);
  B.patch({ s: [0, 1.03], y: [0.865, 0.948], band, off: 0.003, cls: C.TRIM, color: BLACK, nu: 22, nv: 2 });
  B.patch({ s: [0, rs(0.58)], y: [0.905, 0.932], band, off: 0.006, cls: C.GLOW, color: RED, part: 'lamps', nu: 12, nv: 1 });
  B.patch({ s: [rs(0.58), 1.025], y: [0.875, 0.94], band, off: 0.006, cls: C.GLOW, color: RED, part: 'lamps', nu: 12, nv: 2 });
  B.patch({ s: [0, rs(0.185, 4)], y: [0.59, 0.725], band, off: 0.003, cls: C.TRIM, color: BLACK, nu: 4, nv: 2 });
  B.patch({ s: [0, rs(0.165, 4)], y: [0.603, 0.712], band, off: 0.007, cls: C.PLATE, color: PLATE, nu: 4, nv: 2 });
  // Exhaust tips under the bumper.
  {
    const s = B.sAtZ(0.55, 2, false);
    const p = B.at(B.levelAtY(s, 0.3, [0, 4]), s);
    B.blob([p[0] + 0.02, 0.29, 0.55], [0.05, 0.03, 0.075], 0.35, C.CHROME, CHROME);
    B.blob([p[0] + 0.014, 0.29, 0.55], [0.05, 0.02, 0.06], 0.4, C.TRIM, BLACK);
  }
  // Panel seams and door handles.
  const seam = (x, y0, y1) => B.patch({ s: [B.sAtX(x - 0.003), B.sAtX(x + 0.003)], y: [y0, y1], band, off: 0.0015, cls: C.TRIM, color: BLACK, nu: 1, nv: 10 });
  seam(0.985, floorY(0.985) + 0.158, belt(0.985) - 0.006);
  seam(-0.11, floorY(-0.11) + 0.158, belt(-0.11) - 0.006);
  seam(-1.12, 0.565, belt(-1.12) - 0.006);
  B.patch({ s: [B.sAtX(0.99), 3], l: [12.9, 13], off: 0.0015, cls: C.TRIM, color: BLACK, nu: 30, nv: 1 });
  B.patch({ s: [0, B.sAtX(-1.86)], l: [12.9, 13], off: 0.0015, cls: C.TRIM, color: BLACK, nu: 24, nv: 1 });
  for (const [x0, x1] of [[0.16, 0.32], [-0.78, -0.62]]) {
    const ys = shoulder((x0 + x1) / 2);
    B.patch({ s: [B.sAtX(x0), B.sAtX(x1)], y: [ys - 0.05, ys - 0.024], band, off: 0.005, cls: C.CHROME, color: CHROME, nu: 3, nv: 2 });
  }
  // Mirrors on the door at the A-pillar base.
  B.blob([0.83, belt(0.83) + 0.09, 0.955], [0.075, 0.055, 0.075], 0.45, C.PAINT, PAINT);
  B.blob([0.86, belt(0.86) + 0.035, 0.87], [0.05, 0.02, 0.04], 0.4, C.TRIM, BLACK);
  // Cabin: floor, dash, console, seats, parcel shelf.
  B.quad([-1.75, 0.4, -0.8], [-1.75, 0.4, 0.8], [0.95, 0.4, 0.8], [0.95, 0.4, -0.8], C.TRIM, UNDER, 'body', false);
  B.blob([0.8, 0.93, 0], [0.2, 0.09, 0.79], 0.35, C.TRIM, LINING, 'body', false, 16, 8);
  B.blob([0.05, 0.52, 0], [0.62, 0.08, 0.1], 0.35, C.TRIM, LINING, 'body', false);
  for (const [cx, bx, by] of [[-0.3, -0.56, 0.85], [-1.25, -1.52, 0.82]]) {
    B.blob([cx, 0.53, 0.38], [0.25, 0.065, 0.24], 0.4, C.TRIM, SEAT);
    B.blob([bx, by, 0.38], [0.075, 0.3, 0.23], 0.4, C.TRIM, SEAT);
    if (cx > -1) B.blob([bx - 0.02, 1.2, 0.38], [0.055, 0.08, 0.13], 0.5, C.TRIM, SEAT);
  }
  B.quad([-1.85, belt(-1.85) - 0.02, -0.8], [-1.85, belt(-1.85) - 0.02, 0.8], [-1.5, belt(-1.5) - 0.02, 0.8], [-1.5, belt(-1.5) - 0.02, -0.8], C.TRIM, LINING, 'body', false);
  return B.parts;
}
