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
  if (!(P.bl[1] > P.xs[0] && P.ws[0] < P.xs[1])) throw new Error(`V6 design: back glass base bl[1] (${P.bl[1]}) must lie inside xs[0] (${P.xs[0]}) and windshield base ws[0] (${P.ws[0]}) inside xs[1] (${P.xs[1]})`);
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
  // Hood bulge (P.hoodBulge { h, w, len }): a raised center panel on the
  // hood surfaced into the top levels (height h, half-width w, length len
  // forward of the cowl), blended out at both ends.
  const HB = P.hoodBulge;
  const bulge = HB ? (x, z) => (x <= WS0 ? 0 : HB.h * smooth(WS0, WS0 + 0.18, x) * (1 - smooth(WS0 + HB.len - 0.25, WS0 + HB.len, x)) * Math.exp(-((z / HB.w) ** 4))) : () => 0;
  const topLevel = (zf) => (x) => {
    const e = edge(x);
    const z = zf(e);
    const y = e.y + (topC(x) - e.y) * crown(z / e.z);
    return { y: HB ? y + bulge(x, z) : y, z };
  };
  // Door sculpting (P.side), off by default. tuck pulls the rocker in (the
  // lower door by half); bulge pushes the door's fullest level out; under
  // { h, depth } turns the level below the shoulder crease into a concave
  // undercut h below it (the bulge then moves down to the lower door);
  // line { y, depth, rise } makes the lower door level a hard character
  // line at height y over the front axle, rising by rise to the rear axle,
  // standing depth proud.
  const S = P.side;
  function sideLevels() {
    const tuck = S.tuck || 0, bulge = S.bulge || 0, U = S.under, Ln = S.line;
    const lineY = (x) => Ln.y + (Ln.rise || 0) * Math.min(1, Math.max(0, (P.axle - x) / (2 * P.axle)));
    return [
      lv((x) => ({ y: floorY(x) + P.rocker, z: hwL(x) - 0.018 - tuck }), T(2), { arch: true, lip: true, hard: true }),
      lv((x) => ({
        y: Ln ? lineY(x) : (floorY(x) + P.rocker + shoulder(x) - (U ? U.h : P.bulgeDrop)) / 2,
        z: hwL(x) - 0.003 - tuck / 2 + (U ? bulge : 0) + (Ln ? Ln.depth || 0 : 0),
      }), T(3), { arch: true, lip: true, hard: !!Ln }),
      U ? lv((x) => ({ y: shoulder(x) - U.h, z: hwL(x) - U.depth }), T(4), { arch: true, lip: true })
        : lv((x) => ({ y: shoulder(x) - P.bulgeDrop, z: hwL(x) + 0.004 + bulge }), T(4), { arch: true, lip: true }),
    ];
  }
  const T = (g, p = P.p) => ({ front: { tip: P.front[g], p }, rear: { tip: P.rear[g], p } });
  const lv = (fn, ends, flags = {}) => ({ y: (x) => fn(x).y, z: (x) => fn(x).z, ...ends, ...flags });
  const LEVELS = [
    lv((x) => ({ y: floorY(x), z: 0 }), T(0, 2.2), { arch: true }),
    lv((x) => ({ y: floorY(x), z: hwL(x, 0.6) - 0.16 }), T(0, 2.2), { arch: true }),
    lv((x) => ({ y: floorY(x) + 0.03, z: hwL(x, 0.8) - 0.055 }), T(1, 2.3), { arch: true }),
    ...(S ? sideLevels() : [
      lv((x) => ({ y: floorY(x) + P.rocker, z: hwL(x) - 0.018 }), T(2), { arch: true, lip: true, hard: true }),
      lv((x) => ({ y: (floorY(x) + P.rocker + shoulder(x) - P.bulgeDrop) / 2, z: hwL(x) - 0.003 }), T(3), { arch: true, lip: true }),
      lv((x) => ({ y: shoulder(x) - P.bulgeDrop, z: hwL(x) + 0.004 }), T(4), { arch: true, lip: true }),
    ]),
    lv((x) => ({ y: shoulder(x), z: hwL(x, 0.75) + 0.006 }), T(5), { lip: true, hard: true }),
    lv((x) => ({ y: belt(x) - 0.004, z: hwU(x) - 0.048 }), T(6), { hard: true }),
    lv((x) => ({ y: yB(x), z: zB(x) }), T(7), { hard: true }),
    lv(glassLevel((h) => Math.min(0.022, 0.12 * h) / h), T(7), { hard: true }),
    lv(glassLevel(() => 0.5, true), T(7)),
    lv(glassLevel((h) => 1 - Math.min(0.026, 0.12 * h) / h), T(7), { hard: true }),
    lv((x) => { const e = edge(x); return { y: e.y, z: e.z }; }, T(7), { hard: true }),
    lv(topLevel((e) => e.z - (0.085 - 0.015 * Math.min(1, e.h / 0.05))), T(7), { hard: true }),
    lv(topLevel((e) => e.z * 0.5), T(7)),
    lv((x) => ({ y: HB ? topC(x) + bulge(x, 0) : topC(x), z: 0 }), T(7)),
  ];

  const PAINT = [1, 1, 1], BLACK = [0.012, 0.012, 0.014], UNDER = [0.02, 0.02, 0.022], CLAD = [0.03, 0.032, 0.036];
  const LINER = [0.05, 0.05, 0.052], CHROME = [0.74, 0.75, 0.78], GLASS = [0.04, 0.065, 0.08], LINING = [0.045, 0.04, 0.037], HEADLINER = [0.28, 0.26, 0.24];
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
    // Open bed (P.bed): no top surface behind the cab; the bed tub is built below.
    if (P.bed && b >= 8 && x < P.bed.cab) return null;
    if (P.box && b >= 8 && x < P.box.x) return null; // the load box covers it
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
    // P.backGlass = { bottom, top } (y): only that band of the back glass is glass (panel vans).
    if (x > BL0 && x < BL1 && P.backGlass && (f.c[1] < P.backGlass.bottom || f.c[1] > P.backGlass.top)) return paint;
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
      add([XS[0], BL0]); if (P.bed) add([P.bed.cab]); if (P.box) add([P.box.x]);
      if (P.backGlass) { // rows across the back glass where it crosses bottom and top, so the band can be split by height
        const y0 = yB(BL0), y1 = roofC(BL1);
        for (const y of [P.backGlass.bottom, P.backGlass.top]) if (y > y0 && y < y1) add([BL0 + (BL1 - BL0) * (y - y0) / (y1 - y0)]);
      } add(range(BL1, WS1, 0.09)); add(P.pillars.flat()); add(DLO); add(range(WS0, XS[1], 0.07));
    } else {
      add(range(XS[0], XS[1], 0.07));
      for (const ax of [-P.axle, P.axle]) add(range(ax - P.archR - 0.065, ax + P.archR + 0.065, 0.025));
      add([...P.pillars.flat(), ...DLO, BL1, WS0, WS1, BL0]);
      if (P.bed) add([P.bed.cab]);
      if (P.box) add([P.box.x]);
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
  const FA = P.fascia || {};
  const g0 = yff + (FA.bumper ? 0.215 : 0.065), g1 = yfs - (P.grille.top ?? 0.132 + lh), gz = W * P.grille.z;
  if (g1 - g0 > 0.08) {
    const gm = P.grille.chrome ? { cls: C.CHROME, color: CHROME } : { cls: C.TRIM, color: CLAD };
    B.patch({ s: [fs(gz, 4), 3], y: [g0, g1], band, off: 0.004, ...gm, nu: 10, nv: 4 });
    // frame: width of the surround (default 0.015 m); barH: half-height of each bar
    const fr = P.grille.frame ?? 0.015, bh = P.grille.barH ?? 0.005;
    B.patch({ s: [fs(gz - fr - 0.005, 4), 3], y: [g0 + fr, g1 - fr], band, off: 0.007, cls: C.TRIM, color: BLACK, nu: 10, nv: 4 });
    for (let i = 0; i < P.grille.bars; i++) {
      const yc = lerp(g0 + fr, g1 - fr, (i + 1) / (P.grille.bars + 1));
      B.patch({ s: [fs(gz - fr - 0.01, 4), 3], y: [yc - bh, yc + bh], band, off: 0.01, ...gm, nu: 10, nv: 1 });
    }
  }
  B.patch({ s: [fs(W * 0.39, 3), 3], y: [yff + 0.04, yff + 0.072], band: [0, 6], off: 0.004, cls: C.TRIM, color: UNDER, nu: 6, nv: 1 });
  // Fascia options (P.fascia), all off by default:
  //   bumper: a wide lower intake under a painted bumper bar (black recess,
  //           a mesh of thin bars and a gloss-black frame), so the nose has depth;
  //   fog:    round fog lamps in black pockets at the bumper corners;
  //   splitter: a black chin lip under the nose.
  if (FA.bumper) {
    const i0 = yff + 0.075, i1 = yff + 0.185, iz = W * (FA.bumper.width || 0.6);
    B.patch({ s: [fs(iz, 3), 3], y: [i0 - 0.012, i1 + 0.012], band: [0, 6], off: 0.004, cls: C.TRIM, color: CLAD, nu: 10, nv: 3 });
    B.patch({ s: [fs(iz - 0.015, 3), 3], y: [i0, i1], band: [0, 6], off: 0.007, cls: C.TRIM, color: BLACK, nu: 10, nv: 3 });
    for (let k = 1; k < 4; k++) {
      const yc = lerp(i0, i1, k / 4);
      B.patch({ s: [fs(iz - 0.02, 3), 3], y: [yc - 0.004, yc + 0.004], band: [0, 6], off: 0.009, cls: C.TRIM, color: CLAD, nu: 10, nv: 1 });
    }
  }
  if (FA.fog) {
    const yf = yff + 0.13, zf = W * 0.78;
    const s = fs(zf, 3), l = B.levelAtY(s, yf, [0, 6]), p = B.at(l, s), n = B.normalAt(l, s);
    B.blob([p[0] - n[0] * 0.006, yf, p[2]], [0.02, 0.05, 0.07], 0.6, C.TRIM, BLACK);
    B.blob([p[0] + 0.002, yf, p[2] - n[2] * 0.004], [0.018, 0.03, 0.04], 0.75, C.GLOW, WHITE, 'lamps', true, 12, 6);
  }
  if (FA.splitter) B.blob([P.front[1] - 0.02, yff + 0.02, 0], [0.07, 0.012, W * 0.8], 0.3, C.TRIM, BLACK, 'body', false);
  // Rear: lamp housing, full-width bar (or corner units only), plate.
  // Rear options (P.rear_), all off by default: lampH scales the lamp band
  // height (0.083 m), wrap carries the corner lamps onto the flank (m),
  // trunkLine adds a lid shut line under the lamps, bumper a dark lower
  // valance with a bright strip, diffuser a black undertray with fins.
  const RO = P.rear_ || {};
  const lk = RO.lampH ? RO.lampH / 0.083 : 1;
  const sw = RO.wrap ? B.sAtX(XS[0] + RO.wrap) : null;
  B.patch({ s: [P.tailBar ? 0 : rs(W * 0.6), sw ?? 1.03], y: [yrs, yrs + 0.083 * lk], band, off: 0.003, cls: C.TRIM, color: BLACK, nu: sw ? 30 : 22, nv: 2 });
  if (P.tailBar) B.patch({ s: [0, rs(W * 0.627)], y: [yrs + 0.04 * lk, yrs + 0.067 * lk], band, off: 0.006, cls: C.GLOW, color: RED, part: 'lamps', nu: 12, nv: 1 });
  B.patch({ s: [rs(W * 0.627), sw ? sw - 0.005 : 1.025], y: [yrs + 0.01 * lk, yrs + 0.075 * lk], band, off: 0.006, cls: C.GLOW, color: RED, part: 'lamps', nu: sw ? 20 : 12, nv: 2 });
  if (RO.trunkLine) B.patch({ s: [0, rs(W * 0.66)], y: [yrs - 0.03, yrs - 0.024], band, off: 0.0015, cls: C.TRIM, color: BLACK, nu: 12, nv: 1 });
  if (RO.bumper) {
    B.patch({ s: [0, rs(W * 0.86, 3)], y: [yrf + 0.03, yrf + 0.17], band: [0, 6], off: 0.004, cls: C.TRIM, color: CLAD, nu: 12, nv: 3 });
    B.patch({ s: [0, rs(W * 0.7, 3)], y: [yrf + 0.175, yrf + 0.186], band: [0, 6], off: 0.004, cls: C.CHROME, color: CHROME, nu: 10, nv: 1 });
  }
  if (RO.diffuser) {
    B.blob([P.rear[1] + 0.06, yrf + 0.025, 0], [0.09, 0.014, W * 0.55], 0.3, C.TRIM, BLACK, 'body', false);
    for (const z of [-0.36, -0.12, 0.12, 0.36]) B.blob([P.rear[1] + 0.07, yrf + 0.045, z * W], [0.08, 0.03, 0.006], 0.5, C.TRIM, BLACK, 'body', false);
  }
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
  // Side options: sideVent { x, len } a black fender vent with a bright
  // slat behind the front arch; skirt a dark rocker panel between the arches.
  if (P.sideVent) {
    const x = P.sideVent.x ?? P.axle - P.archR - 0.14, l = P.sideVent.len ?? 0.22, y = shoulder(x) - P.bulgeDrop;
    B.patch({ s: [B.sAtX(x - l / 2), B.sAtX(x + l / 2)], y: [y - 0.09, y - 0.03], band, off: 0.003, cls: C.TRIM, color: BLACK, nu: 4, nv: 2 });
    B.patch({ s: [B.sAtX(x - l / 2 + 0.02), B.sAtX(x + l / 2 - 0.02)], y: [y - 0.063, y - 0.057], band, off: 0.006, cls: C.CHROME, color: CHROME, nu: 4, nv: 1 });
  }
  if (P.skirt) {
    const x0 = -P.axle + P.archR + 0.04, x1 = P.axle - P.archR - 0.04;
    B.patch({ s: [B.sAtX(x0), B.sAtX(x1)], y: [floorY(0) + 0.035, floorY(0) + P.rocker - 0.01], band: [0, 6], off: 0.005, cls: C.TRIM, color: CLAD, nu: 16, nv: 2 });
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
  // Wheelhouse liners (P.liner): a dark textured half shell over each tire,
  // so the arch shows a lined well instead of a see-through gap to the road.
  if (P.liner) {
    const R = P.archR + 0.012, z0 = W - 0.33, z1 = W - 0.035, N = 14;
    for (const ax of [P.axle, -P.axle]) for (let k = 0; k < N; k++) {
      const a0 = Math.PI * k / N, a1 = Math.PI * (k + 1) / N;
      const q = (a, z) => [ax + R * Math.cos(a), P.wr + R * Math.sin(a), z];
      B.quad(q(a1, z0), q(a1, z1), q(a0, z1), q(a0, z0), C.TRIM, LINER);
    }
  }
  // Pickup bed (P.bed = { cab: x of the cab's back wall, depth: m below the
  // rails }): a lined tub (floor, side walls, front wall, tailgate inner face),
  // a tailgate cap and black rail caps. The flanks below the belt stay the
  // body's own surface, so the bed sides are continuous with the cab.
  if (P.bed) {
    const xc = P.bed.cab, xt = P.rear[7] + 0.09, zw = zB(xc) - 0.012;
    const yr = (x) => yB(x) - 0.004, yf = yB(xc) - (P.bed.depth || 0.5);
    const BED = [0.035, 0.035, 0.038], N = 8;
    for (let k = 0; k < N; k++) { // side walls follow the rail line
      const x0 = lerp(xt, xc, k / N), x1 = lerp(xt, xc, (k + 1) / N);
      B.quad([x0, yf, zw], [x0, yr(x0), zw], [x1, yr(x1), zw], [x1, yf, zw], C.TRIM, BED);
    }
    B.quad([xc, yf, zw], [xc, yr(xc), zw], [xc, yr(xc), -zw], [xc, yf, -zw], C.TRIM, BED, 'body', false);
    B.quad([xt, yf, -zw], [xt, yr(xt), -zw], [xt, yr(xt), zw], [xt, yf, zw], C.TRIM, LINER, 'body', false);
    B.quad([xt, yf, zw], [xc, yf, zw], [xc, yf, -zw], [xt, yf, -zw], C.TRIM, BED, 'body', false);
    // tailgate top, from the tail's tip to the inner face
    const xe = P.rear[7] - 0.005, ye = yr(xt);
    B.quad([xe, ye, zw], [xt, ye, zw], [xt, ye, -zw], [xe, ye, -zw], C.PAINT, PAINT, 'body', false);
    // floor ribs
    for (let k = 1; k < 6; k++) {
      const z = lerp(-zw, zw, k / 6);
      B.quad([xt, yf + 0.012, z - 0.03], [xc, yf + 0.012, z - 0.03], [xc, yf + 0.012, z + 0.03], [xt, yf + 0.012, z + 0.03], C.TRIM, CLAD, 'body', false);
    }
  }
  // Load box (P.box = { x: front face, top: roof y, gap: m behind the cab,
  // color: optional rgb, else body paint }): a near-square superellipsoid on
  // the chassis behind the cab, blind sides, rear doors with a center seam,
  // hinge lines and a black bumper step.
  if (P.box) {
    const xf = P.box.x - (P.box.gap ?? 0.06), xr = P.rear[7] - 0.02, y0 = yB(xf) - 0.03, y1 = P.box.top;
    const bw = (P.box.width || P.hw) + 0.01, col = P.box.color || PAINT, cls = P.box.color ? C.TRIM : C.PAINT;
    B.blob([(xf + xr) / 2, (y0 + y1) / 2, 0], [(xf - xr) / 2, (y1 - y0) / 2, bw], 0.08, cls, col, 'body', false, 24, 12);
    const xb = xr - 0.004;
    B.quad([xb, y0 + 0.08, 0.008], [xb, y1 - 0.08, 0.008], [xb, y1 - 0.08, -0.008], [xb, y0 + 0.08, -0.008], C.TRIM, BLACK, 'body', false);
    for (const y of [y0 + 0.25, y1 - 0.25]) B.quad([xb, y - 0.012, bw - 0.04], [xb, y + 0.012, bw - 0.04], [xb, y + 0.012, bw - 0.12], [xb, y - 0.012, bw - 0.12], C.CHROME, CHROME);
    B.blob([xr + 0.02, floorY(xr) + 0.05, 0], [0.06, 0.04, bw * 0.9], 0.2, C.TRIM, BLACK, 'body', false);
  }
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
