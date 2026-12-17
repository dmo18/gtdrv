// Parametric V6 car (sedan, coupe, hatch, SUV): every number of the
// reference Baywood Grand design as a parameter, so a family member is a
// short parameter object (designs/<id>.mjs). See docs/VEHICLE-V6.md.
import { createBody, smooth, lerp } from './body.mjs';

export const BAYWOOD = {
  length: 5.1, hw: 0.925, waist: 0.01, axle: 1.475, wr: 0.35, archR: 0.405, lip: 0.016,
  xs: [-1.95, 1.9],
  // tips per level group: floor, rocker, lower door, bulge, crease, belt outer, top
  front: [2.4, 2.44, 2.5, 2.555, 2.55, 2.53, 2.49, 2.465], rear: [-2.44, -2.48, -2.555, -2.585, -2.585, -2.57, -2.55, -2.535],
  ws: [0.97, 0.13], bl: [-1.05, -1.85], // windshield base/top, back glass top/base (x)
  belt: { cowl: 0.985, rise: 0.035, nose: 0.105, noseEnd: 2.48, tail: 0.05, tailLen: 0.7 },
  shoulderDrop: 0.108, bulgeDrop: 0.16, rocker: 0.155,
  floor: { y: 0.195, front: 0.125, frontAt: [1.8, 2.42], rear: 0.14, rearAt: [-1.85, -2.45] },
  roof: { top: 1.462, crown: 0.075, peak: -0.5, len: 0.63, z: 0.655, zTaper: 0.02, edgeDrop: 0.062 },
  deck: [0.032, 0.022],
  pillars: [[-0.16, -0.06]], // blacked-out pillars between side windows (x ranges)
  dlo: null, // side glass x range, default [back glass top, windshield base]
  p: 2.6, // plan corner squareness (2 round .. 4 square)
  seams: [0.985, -0.11, -1.12], handles: [[0.16, 0.32], [-0.78, -0.62]],
  mirror: 0.83, seats: [[-0.3, -0.56, 0.85], [-1.25, -1.52, 0.82]], cabinFloor: 0.4,
  grille: { z: 0.51, bars: 4, chrome: true }, lightbar: null, chromeWindow: true, tailBar: true,
};

export function design(over, base = BAYWOOD) {
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' ? { ...base[k], ...v } : v;
  return out;
}

export function makeCar(P) {
  const [WS0, WS1] = P.ws, [BL1, BL0] = P.bl, XS = P.xs;
  const hw = (x) => P.hw - P.waist * Math.exp(-(((x + 0.1) / 0.8) ** 2));
  // Stance (P.flare): the flanks between and beyond the wheels step in by
  // flare while a flat-topped fender blister over each wheel keeps the full
  // width, and the belt and greenhouse sit on the narrower body.
  const FL = P.flare || 0;
  const blister = (x) => Math.max(...[P.axle, -P.axle].map((ax) => Math.exp(-(((x - ax) / (P.archR * 1.5)) ** 2))));
  const hwL = (x, k = 1) => hw(x) - FL * (1 - k * blister(x));
  const hwU = (x) => hw(x) - FL;
  const xc = WS0 + 0.01, xt = BL0 - 0.05;
  function belt(x) {
    const b = P.belt;
    if (x > xc) return b.cowl - b.nose * smooth(xc, b.noseEnd, x) ** 1.3;
    if (x < xt) return b.cowl + b.rise - b.tail * smooth(xt, xt - b.tailLen, x);
    return b.cowl + b.rise * (xc - x) / (xc - xt);
  }
  const shoulder = (x) => belt(x) - P.shoulderDrop + (P.hipRise || 0) * blister(x);
  const F = P.floor;
  const floorY = (x) => F.y + F.front * smooth(F.frontAt[0], F.frontAt[1], x) + F.rear * smooth(F.rearAt[0], F.rearAt[1], x);
  const R = P.roof;
  const roofC = (x) => R.top - R.crown * ((x - R.peak) / R.len) ** 2;
  const yB = (x) => belt(x) + 0.006;
  const zB = (x) => hwU(x) - 0.09;
  const deckTop = (x) => belt(x) + (x > 0 ? P.deck[0] : P.deck[1]);
  const roofZ = (x) => R.z - R.zTaper * smooth(BL1 + 0.75, BL1, x);
  function topC(x) {
    if (x >= WS0 || x <= BL0) return deckTop(x);
    if (x >= WS1) return lerp(roofC(WS1), deckTop(WS0), (x - WS1) / (WS0 - WS1));
    if (x >= BL1) return roofC(x);
    return lerp(deckTop(BL0), roofC(BL1), (x - BL0) / (BL1 - BL0));
  }
  const roofEdgeY = (x) => roofC(x) - R.edgeDrop;
  function edge(x) {
    let y = yB(x), z = zB(x);
    if (x < WS0 && x > BL0) {
      if (x >= WS1) { const t = (x - WS1) / (WS0 - WS1); y = lerp(roofEdgeY(WS1), yB(WS0), t); z = lerp(roofZ(WS1), zB(WS0), t); }
      else if (x >= BL1) { y = roofEdgeY(x); z = roofZ(x); }
      else { const t = (x - BL0) / (BL1 - BL0); y = lerp(yB(BL0), roofEdgeY(BL1), t); z = lerp(zB(BL0), roofZ(BL1), t); }
    }
    return { y, z, h: Math.max(0, y - yB(x)) };
  }
  const crown = (t) => 1 - Math.pow(Math.min(1, Math.max(0, t)), 2.3);
  const glassLevel = (f, out) => (x) => {
    const e = edge(x);
    if (e.h < 1e-4) return { y: yB(x), z: zB(x) };
    const s = f(e.h);
    return { y: yB(x) + s * e.h, z: lerp(zB(x), e.z, s) + (out ? 0.014 * Math.min(1, e.h / 0.2) : 0) };
  };
  const topLevel = (zf) => (x) => {
    const e = edge(x);
    const z = zf(e);
    return { y: e.y + (topC(x) - e.y) * crown(z / e.z), z };
  };
  const T = (g, p = P.p) => ({ front: { tip: P.front[g], p }, rear: { tip: P.rear[g], p } });
  const lv = (fn, ends, flags = {}) => ({ y: (x) => fn(x).y, z: (x) => fn(x).z, ...ends, ...flags });
  const LEVELS = [
    lv((x) => ({ y: floorY(x), z: 0 }), T(0, 2.2), { arch: true }),
    lv((x) => ({ y: floorY(x), z: hwL(x, 0.6) - 0.16 }), T(0, 2.2), { arch: true }),
    lv((x) => ({ y: floorY(x) + 0.03, z: hwL(x, 0.8) - 0.055 }), T(1, 2.3), { arch: true }),
    lv((x) => ({ y: floorY(x) + P.rocker, z: hwL(x) - 0.018 }), T(2), { arch: true, lip: true, hard: true }),
    lv((x) => ({ y: (floorY(x) + P.rocker + shoulder(x) - P.bulgeDrop) / 2, z: hwL(x) - 0.003 }), T(3), { arch: true, lip: true }),
    lv((x) => ({ y: shoulder(x) - P.bulgeDrop, z: hwL(x) + 0.004 }), T(4), { arch: true, lip: true }),
    lv((x) => ({ y: shoulder(x), z: hwL(x, 0.75) + 0.006 }), T(5), { lip: true, hard: true }),
    lv((x) => ({ y: belt(x) - 0.004, z: hwU(x) - 0.048 }), T(6), { hard: true }),
    lv((x) => ({ y: yB(x), z: zB(x) }), T(7), { hard: true }),
    lv(glassLevel((h) => Math.min(0.022, 0.12 * h) / h), T(7), { hard: true }),
    lv(glassLevel(() => 0.5, true), T(7)),
    lv(glassLevel((h) => 1 - Math.min(0.026, 0.12 * h) / h), T(7), { hard: true }),
    lv((x) => { const e = edge(x); return { y: e.y, z: e.z }; }, T(7), { hard: true }),
    lv(topLevel((e) => e.z - (0.085 - 0.015 * Math.min(1, e.h / 0.05))), T(7), { hard: true }),
    lv(topLevel((e) => e.z * 0.5), T(7)),
    lv((x) => ({ y: topC(x), z: 0 }), T(7)),
  ];

  const PAINT = [1, 1, 1], BLACK = [0.012, 0.012, 0.014], UNDER = [0.02, 0.02, 0.022], CLAD = [0.03, 0.032, 0.036];
  const CHROME = [0.74, 0.75, 0.78], GLASS = [0.04, 0.065, 0.08], LINING = [0.045, 0.04, 0.037], HEADLINER = [0.28, 0.26, 0.24];
  const WHITE = [1, 1, 1], RED = [0.85, 0.05, 0.04], PLATE = [0.8, 0.8, 0.76];
  // Seat backs and headrests in carinterior.js SEAT_RGB (seatsBehindDriver finds them); cushions a shade lighter.
  const SEAT = [0.02, 0.018, 0.017], CUSHION = [0.03, 0.027, 0.025];
  const C = { PAINT: 0, TRIM: 2, CHROME: 3, GLASS: 4, PLATE: 7, GLOW: 8 };
  const frame = P.chromeWindow ? { cls: C.CHROME, color: CHROME } : { cls: C.TRIM, color: BLACK };

  P = { ...P, axles: [P.axle, -P.axle] };
  const DLO = P.dlo || [BL1, WS0];
  const dlo = (x) => x > DLO[0] && x < DLO[1];
  const bPillar = (x) => P.pillars.some(([a, b]) => x > a && x < b);
  function classify(f) {
    const x = f.c[0], b = f.band;
    let paint = { part: 'body', cls: C.PAINT, color: PAINT };
    // Patrol livery: black nose, hood, tail and lower flanks; white doors and roof.
    if (P.livery === 'patrol' && b >= 2 && b <= 14 && !(b >= 8 && x > WS0 - 0.2 && x < BL0 + 0.2) && !(x < P.seams[0] && x > P.seams[P.seams.length - 1] && b >= 3)) paint = { part: 'body', cls: 1, color: [0.03, 0.03, 0.035] };
    const lining = f.lifted > 0.99 || (f.lifted > 0 && f.n[1] < -0.2);
    if (b <= 1) return { part: 'body', cls: C.TRIM, color: UNDER };
    // Rugged arch cladding (SUVs): a black band round each arch on the flank.
    if (P.archTrim && b >= 2 && b <= 6 && !lining && f.c[1] > P.wr * 0.45 && P.axles.some((ax) => { const d = Math.hypot(x - ax, f.c[1] - P.wr); return d < P.archR + 0.075; })) return { part: 'body', cls: C.TRIM, color: CLAD };
    if (b === 2) return { part: 'body', cls: C.TRIM, color: lining ? UNDER : CLAD };
    if (b <= 6) return lining ? { part: 'body', cls: C.TRIM, color: UNDER } : paint;
    if (b === 7 || b === 12) return paint;
    if (b === 8 || b === 11) return dlo(x) ? { part: 'body', ...frame } : paint;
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
    // The headliner sits 3 cm under the roof skin (the roof's top 2 cm stays paint only).
    return { off: f.band >= 12 ? 0.03 : 0.018, cls: C.TRIM, color: f.band >= 12 ? HEADLINER : LINING };
  }
  const range = (a, b, step) => { const n = Math.max(1, Math.round((b - a) / step)); return Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n); };
  function stations(upper) {
    const xs = new Set();
    const add = (arr) => arr.forEach((x) => xs.add(Math.round(x * 1e4) / 1e4));
    if (upper) {
      add([XS[0], BL0]); add(range(BL1, WS1, 0.09)); add(P.pillars.flat()); add(DLO); add(range(WS0, XS[1], 0.07));
    } else {
      add(range(XS[0], XS[1], 0.07));
      for (const ax of [-P.axle, P.axle]) add(range(ax - P.archR - 0.065, ax + P.archR + 0.065, 0.025));
      add([...P.pillars.flat(), ...DLO, BL1, WS0, WS1, BL0]);
    }
    const main = [...xs].filter((x) => x >= XS[0] && x <= XS[1]).sort((a, b) => a - b).map((x) => 1 + (x - XS[0]) / (XS[1] - XS[0]));
    const N = 16;
    return [...Array.from({ length: N }, (_, i) => i / N), ...main, ...Array.from({ length: N }, (_, i) => 2 + (i + 1) / N)];
  }

  const D = { levels: LEVELS, xs: XS, p: P.p, axles: [P.axle, -P.axle], wr: P.wr, archR: P.archR, lip: P.lip, classify };
  const B = createBody(D);
  B.loft(stations(false), 0, 8, inner);
  B.loft(stations(true), 8, 15, inner);

  const band = [2, 8];
  const fs = (z, l = 5) => B.sAtZ(z, l, true), rs = (z, l = 6) => B.sAtZ(z, l, false);
  const yfs = shoulder(P.front[5]), yff = floorY(P.front[3] - 0.05);
  const yrs = shoulder(P.rear[5]), yrf = floorY(P.rear[3] + 0.035);
  const W = P.hw - FL;
  // Front lamps by family: 'blade' (slim lamp over a light blade), 'quad'
  // (two round lamps a side in black bezels), 'projector' (one oval lamp a
  // side over a blade), 'stack' (a tall upright unit). P.lampH stretches blades.
  const lampOn = (z, y) => { const s = fs(z); const l = B.levelAtY(s, y, band); return { p: B.at(l, s), n: B.normalAt(l, s) }; };
  const round = (z, y, r, rx) => {
    const { p, n } = lampOn(z, y);
    B.blob([p[0] - n[0] * 0.004, p[1], p[2]], [0.022, r + 0.012, r + 0.012], 0.7, C.TRIM, BLACK);
    B.blob([p[0] + 0.004, p[1], p[2]], [0.02, r, rx || r], 0.75, C.GLOW, WHITE, 'lamps', true, 14, 6);
  };
  const lh = P.lampH || 0;
  if (P.lampBar) B.patch({ s: [fs(W - 0.05), 3], y: [yfs - 0.05, yfs - 0.036], band, off: 0.007, cls: C.GLOW, color: WHITE, part: 'lamps', nu: 20, nv: 1 });
  if (P.lamps === 'quad') {
    const y = yfs - 0.09;
    round(W * 0.76, y, 0.052); round(W * 0.56, y, 0.046);
  } else {
    B.patch({ s: [fs(W - 0.025), fs(W * 0.53)], y: [yfs - 0.134 - lh, yfs - 0.042], band, off: 0.003, cls: C.TRIM, color: BLACK, nu: 14, nv: 2 });
    if (P.lamps === 'projector') round(W * 0.7, yfs - 0.088 - lh / 2, 0.046, 0.12);
    else B.patch({ s: [fs(W - 0.04), fs(W * 0.546)], y: [yfs - 0.108 - lh, yfs - 0.062], band, off: 0.006, cls: C.GLOW, color: WHITE, part: 'lamps', nu: 14, nv: 2 });
    B.patch({ s: [fs(W - 0.045), fs(W * 0.54)], y: [yfs - 0.126 - lh, yfs - 0.119 - lh], band, off: 0.006, cls: C.GLOW, color: WHITE, part: 'lamps', nu: 14, nv: 1 });
  }
  const g0 = yff + 0.065, g1 = yfs - (P.grille.top ?? 0.132 + lh), gz = W * P.grille.z;
  if (g1 - g0 > 0.08) {
    const gm = P.grille.chrome ? { cls: C.CHROME, color: CHROME } : { cls: C.TRIM, color: CLAD };
    B.patch({ s: [fs(gz, 4), 3], y: [g0, g1], band, off: 0.004, ...gm, nu: 10, nv: 4 });
    B.patch({ s: [fs(gz - 0.02, 4), 3], y: [g0 + 0.015, g1 - 0.015], band, off: 0.007, cls: C.TRIM, color: BLACK, nu: 10, nv: 4 });
    for (let i = 0; i < P.grille.bars; i++) {
      const yc = lerp(g0 + 0.015, g1 - 0.015, (i + 1) / (P.grille.bars + 1));
      B.patch({ s: [fs(gz - 0.025, 4), 3], y: [yc - 0.005, yc + 0.005], band, off: 0.01, ...gm, nu: 10, nv: 1 });
    }
  }
  B.patch({ s: [fs(W * 0.39, 3), 3], y: [yff + 0.04, yff + 0.072], band: [0, 6], off: 0.004, cls: C.TRIM, color: UNDER, nu: 6, nv: 1 });
  // Rear: lamp housing, full-width bar (or corner units only), plate.
  B.patch({ s: [P.tailBar ? 0 : rs(W * 0.6), 1.03], y: [yrs, yrs + 0.083], band, off: 0.003, cls: C.TRIM, color: BLACK, nu: 22, nv: 2 });
  if (P.tailBar) B.patch({ s: [0, rs(W * 0.627)], y: [yrs + 0.04, yrs + 0.067], band, off: 0.006, cls: C.GLOW, color: RED, part: 'lamps', nu: 12, nv: 1 });
  B.patch({ s: [rs(W * 0.627), 1.025], y: [yrs + 0.01, yrs + 0.075], band, off: 0.006, cls: C.GLOW, color: RED, part: 'lamps', nu: 12, nv: 2 });
  B.patch({ s: [0, rs(0.185, 4)], y: [yrf + 0.255, yrf + 0.39], band, off: 0.003, cls: C.TRIM, color: BLACK, nu: 4, nv: 2 });
  B.patch({ s: [0, rs(0.165, 4)], y: [yrf + 0.268, yrf + 0.377], band, off: 0.007, cls: C.PLATE, color: PLATE, nu: 4, nv: 2 });
  {
    const s = B.sAtZ(W * 0.595, 2, false);
    const yx = yrf - 0.045;
    const p = B.at(B.levelAtY(s, yx + 0.01, [0, 4]), s);
    for (let k = 0; k < (P.exhausts || 1); k++) { // twin tips step inward
      const z = W * 0.595 - k * 0.15;
      B.blob([p[0] + 0.02, yx, z], [0.05, 0.03, 0.06], 0.35, C.CHROME, CHROME);
      B.blob([p[0] + 0.014, yx, z], [0.05, 0.02, 0.045], 0.4, C.TRIM, BLACK);
    }
  }
  // Seams (doors stop at an arch), hood and deck shut lines, handles.
  for (const x of P.seams) {
    let y0 = floorY(x) + P.rocker + 0.003;
    for (const ax of [P.axle, -P.axle]) {
      const d = x - ax;
      if (Math.abs(d) < P.archR) y0 = Math.max(y0, P.wr + Math.sqrt(P.archR ** 2 - d * d) + 0.02);
    }
    B.patch({ s: [B.sAtX(x - 0.003), B.sAtX(x + 0.003)], y: [y0, belt(x) - 0.006], band, off: 0.0015, cls: C.TRIM, color: BLACK, nu: 1, nv: 10 });
  }
  B.patch({ s: [B.sAtX(WS0 + 0.02), 3], l: [12.9, 13], off: 0.0015, cls: C.TRIM, color: BLACK, nu: 30, nv: 1 });
  B.patch({ s: [0, B.sAtX(BL0 - 0.01)], l: [12.9, 13], off: 0.0015, cls: C.TRIM, color: BLACK, nu: 24, nv: 1 });
  for (const [x0, x1] of P.handles) {
    const ys = shoulder((x0 + x1) / 2);
    B.patch({ s: [B.sAtX(x0), B.sAtX(x1)], y: [ys - 0.05, ys - 0.024], band, off: 0.005, cls: C.CHROME, color: CHROME, nu: 3, nv: 2 });
  }
  // Mirrors, cabin.
  const mx = P.mirror;
  B.blob([mx, belt(mx) + 0.09, W + 0.03], [0.075, 0.055, 0.075], 0.45, C.PAINT, PAINT);
  B.blob([mx + 0.03, belt(mx + 0.03) + 0.035, W - 0.055], [0.05, 0.02, 0.04], 0.4, C.TRIM, BLACK);
  const cf = P.cabinFloor, dy = cf - 0.4;
  B.quad([BL0 + 0.1, cf, -0.8], [BL0 + 0.1, cf, 0.8], [WS0 - 0.02, cf, 0.8], [WS0 - 0.02, cf, -0.8], C.TRIM, UNDER, 'body', false);
  B.blob([WS0 - 0.17, belt(WS0) - 0.055, 0], [0.2, 0.09, W - 0.135], 0.35, C.TRIM, LINING, 'body', false, 16, 8);
  B.blob([(WS0 + P.seats[0][1]) / 2 - 0.1, cf + 0.12, 0], [0.62, 0.08, 0.1], 0.35, C.TRIM, LINING, 'body', false);
  P.seats.forEach(([cx, bx, by], i) => {
    B.blob([cx, 0.53 + dy, 0.38], [0.25, 0.065, 0.24], 0.4, C.TRIM, CUSHION);
    B.blob([bx, by + dy, 0.38], [0.075, 0.3, 0.23], 0.4, C.TRIM, SEAT);
    if (i === 0) B.blob([bx - 0.02, by + dy + 0.35, 0.38], [0.055, 0.08, 0.13], 0.5, C.TRIM, SEAT);
  });
  const sy = (x) => belt(x) - 0.02;
  if (BL1 - BL0 > 0.3) B.quad([BL0, sy(BL0), -0.8], [BL0, sy(BL0), 0.8], [BL0 + 0.35, sy(BL0 + 0.35), 0.8], [BL0 + 0.35, sy(BL0 + 0.35), -0.8], C.TRIM, LINING, 'body', false);
  if (P.spoiler) { // 'lip': a ducktail on the deck edge; 'wing': a black wing on two stalks
    const xe = P.rear[7], x = xe + (P.spoiler === 'wing' ? 0.28 : 0.1), y = belt(x) + P.deck[1];
    if (P.spoiler === 'lip') B.blob([x, y + 0.012, 0], [0.09, 0.022, W * 0.82], 0.3, C.PAINT, PAINT, 'body', false);
    else {
      B.blob([x, y + 0.06, W * 0.55], [0.035, 0.06, 0.012], 0.4, C.TRIM, BLACK);
      B.blob([x - 0.02, y + 0.125, 0], [0.13, 0.016, W * 0.88], 0.3, C.TRIM, BLACK, 'body', false);
    }
  }
  if (P.scoop) { // hood scoop with a black intake
    const x = P.scoop, y = belt(x) + P.deck[0];
    B.blob([x, y, 0], [0.34, 0.045, 0.24], 0.35, C.PAINT, PAINT, 'body', false);
    B.blob([x + 0.3, y + 0.012, 0], [0.04, 0.025, 0.18], 0.3, C.TRIM, BLACK, 'body', false);
  }
  if (P.pushBar) { // patrol push bar ahead of the grille
    const x = P.front[3] + 0.05, y0 = yff + 0.03;
    B.blob([x, y0 + 0.17, 0.27], [0.03, 0.17, 0.03], 0.3, C.TRIM, BLACK);
    B.blob([x + 0.012, y0 + 0.3, 0], [0.028, 0.022, 0.33], 0.3, C.TRIM, BLACK, 'body', false);
    B.blob([x + 0.012, y0 + 0.08, 0], [0.028, 0.022, 0.33], 0.3, C.TRIM, BLACK, 'body', false);
  }
  if (P.lightbar) { // patrol roof bar: black base, red left, blue right (lit at night)
    const x = P.lightbar, y = roofC(x) + 0.035;
    B.blob([x, y - 0.012, 0], [0.13, 0.03, 0.56], 0.3, C.TRIM, BLACK, 'body', false);
    B.blob([x, y + 0.012, -0.28], [0.11, 0.032, 0.25], 0.35, C.GLOW, [0.9, 0.05, 0.04], 'body', false);
    B.blob([x, y + 0.012, 0.28], [0.11, 0.032, 0.25], 0.35, C.GLOW, [0.06, 0.2, 0.95], 'body', false);
  }
  return { parts: B.parts, B, belt, shoulder, floorY, roofC, C };
}
