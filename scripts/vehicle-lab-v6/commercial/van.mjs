// Full-size panel van (V6 commercial construction). One tall shell swept
// along its side profile: flat roof with rounded edges, a steep raked
// windshield flowing into a short sloped hood, arches cut into the sides.
// Glass only in the front doors and the rear doors (a cargo van), a sliding
// side door with its track, twin rear doors on hinges, tall pillar tail
// lamps, rub strips, a step bumper and steel wheels. Original styling.
import { CLS, newParts, rbox, revolve, cyl, mirrorZ, quad, face, archCut, slab, samples } from './kit.mjs';
import { makeWheel } from '../parts.mjs';

const PAINT = [1, 1, 1], BLACK = [0.012, 0.012, 0.014], DARK = [0.035, 0.036, 0.04], STEEL = [0.16, 0.165, 0.17];
const LINER = [0.028, 0.028, 0.03], CHROME = [0.78, 0.79, 0.82], SILVER = [0.5, 0.51, 0.53], GLASS = [0.04, 0.065, 0.08];
const WHITE = [1, 1, 1], RED = [0.9, 0.06, 0.04], AMBER = [1, 0.5, 0.05], SEAT = [0.02, 0.018, 0.017], PLATE = [0.82, 0.82, 0.78];

const side = (s, prof) => (s > 0 ? prof : prof.map(([r, t]) => [r, -t]).reverse());
// Smooth min / max (polynomial), so roof, windshield and hood blend.
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; };
const smax = (a, b, k) => -smin(-a, -b, k);

export function makeVan(V) {
  const P = newParts(), B = P.body, G = P.glass, L = P.lamps;
  const { len, hw, ax, wr, archR, rocker, roof, belt } = V;
  const off = V.off || 0, xF = len / 2 + off, xR = -len / 2 + off, xn = xF - 0.1;
  const W = V.ws, r = V.roofR;
  const arches = [[ax, wr, archR], [-ax, wr, archR]];
  const a0 = Math.asin(Math.min(1, (rocker - wr) / archR));
  // ---- the shell: roof, windshield line, hood, rounded rear roof edge ----
  const wline = (x) => W.y1 + (x - W.x1) * (W.y0 - W.y1) / (W.x0 - W.x1);
  const hood = (x) => (x < W.x0 ? W.y0 : W.y0 - V.hoodDrop * Math.pow((x - W.x0) / (xn - W.x0), 1.6));
  const top = (x) => {
    let t = smax(smin(roof, wline(x), 0.16), hood(x), 0.08);
    const d = xR + 0.1 - x;
    if (d > 0) t = Math.min(t, roof - 0.1 + Math.sqrt(Math.max(0, 0.01 - d * d)));
    return t;
  };
  const xs = samples(xR, xn, 0.3, arches);
  for (const x of [xR + 0.02, xR + 0.05, xR + 0.08]) xs.push(x);
  for (let x = W.x1 - 0.3; x < W.x0 + 0.25; x += 0.06) xs.push(x);
  for (let x = W.x0 + 0.25; x < xn; x += 0.12) xs.push(x);
  const XS = [...new Set(xs.map((x) => Math.round(x * 1e4) / 1e4))].filter((x) => x >= xR && x <= xn).sort((a, b) => a - b);
  const wsX = XS.filter((x) => top(x) < V.glassTop && top(x) > W.y0 + 0.05 && x < W.x0);
  // The windshield is an opening in the shell, so the cab interior shows through the glass.
  slab(B, XS, archCut(rocker, arches), top, -hw, hw, r, CLS.PAINT, PAINT, LINER, [true, true], [[wsX[0], wsX[wsX.length - 1]]]);
  // ---- windshield: glass strip following the shell, black gasket under it ----
  const wz = hw - r - 0.03, lift = (x, d) => {
    const e = 0.01, sl = (top(x + e) - top(x - e)) / (2 * e), l = Math.hypot(sl, 1);
    return [x - (sl / l) * d, top(x) + d / l, sl];
  };
  for (let i = 0; i < wsX.length - 1; i++) {
    const [xa, ya, sa] = lift(wsX[i], 0.006), [xb, yb] = lift(wsX[i + 1], 0.006), ln = Math.hypot(sa, 1), n = [-sa / ln, 1 / ln, 0];
    // Split across z so the centre line has glass vertices (the cockpit finds the windshield there).
    for (let c = 0; c < 4; c++) {
      const z0 = -wz + (2 * wz * c) / 4, z1 = -wz + (2 * wz * (c + 1)) / 4;
      quad(G, [xa, ya, z0], [xa, ya, z1], [xb, yb, z1], [xb, yb, z0], n, CLS.GLASS, GLASS);
    }
    const [xc, yc] = lift(wsX[i], 0.003), [xd, yd] = lift(wsX[i + 1], 0.003);
    for (const sz of [1, -1]) quad(B, [xc, yc, sz * (wz - 0.01)], [xc, yc, sz * (wz + 0.04)], [xd, yd, sz * (wz + 0.04)], [xd, yd, sz * (wz - 0.01)], n, CLS.TRIM, BLACK); // gasket edges
  }
  {
    const x0 = wsX[0] - 0.04, x1 = wsX[wsX.length - 1] + 0.05;
    for (const x of [x0, x1]) rbox(B, [x, top(x) + 0.004, 0], [0.025, 0.006, wz + 0.04], 0.004, CLS.TRIM, BLACK, 1);
    rbox(B, [x1 + 0.08, top(x1 + 0.08) + 0.006, 0], [0.06, 0.006, wz], 0.004, CLS.TRIM, DARK, 1); // cowl
  }
  // ---- front door windows (glass strips under the roof edge) ----
  mirrorZ((s) => {
    const z = s * (hw + 0.004), yb = belt + 0.02;
    const xsW = XS.filter((x) => x >= V.bPillar + 0.04 && top(x) - r - 0.05 > yb + 0.12);
    for (let i = 0; i < xsW.length - 1; i++) {
      const xa = xsW[i], xb = xsW[i + 1], ta = Math.min(V.glassTop - 0.06, top(xa) - r - 0.05), tb = Math.min(V.glassTop - 0.06, top(xb) - r - 0.05);
      quad(G, [xa, yb, z], [xb, yb, z], [xb, tb, z], [xa, ta, z], [0, 0, s], CLS.GLASS, GLASS);
      quad(B, [xa - 0.02, yb - 0.03, z - s * 0.002], [xb + 0.02, yb - 0.03, z - s * 0.002], [xb + 0.02, tb + 0.03, z - s * 0.002], [xa - 0.02, ta + 0.03, z - s * 0.002], [0, 0, s], CLS.TRIM, BLACK);
    }
    // Door seams: front door (B pillar to the A pillar), the sliding door on +z.
    const seam = (x, y0, y1) => rbox(B, [x, (y0 + y1) / 2, s * (hw + 0.002)], [0.004, (y1 - y0) / 2, 0.004], 0.002, CLS.TRIM, BLACK, 1);
    const hseam = (x0, x1, y) => rbox(B, [(x0 + x1) / 2, y, s * (hw + 0.002)], [(x1 - x0) / 2, 0.004, 0.004], 0.002, CLS.TRIM, BLACK, 1);
    seam(V.bPillar, rocker + 0.06, roof - r - 0.02);
    seam(W.x0 - 0.02, rocker + 0.1, belt);
    const handle = (x, y) => {
      rbox(B, [x, y, s * (hw + 0.004)], [0.07, 0.02, 0.006], 0.004, CLS.TRIM, BLACK, 1);
      rbox(B, [x, y, s * (hw + 0.014)], [0.06, 0.012, 0.006], 0.005, CLS.TRIM, DARK, 1);
    };
    handle(V.bPillar + 0.14, belt - 0.1);
    if (s > 0) {
      const [d0, d1] = V.slide;
      seam(d0, rocker + 0.06, roof - r - 0.04); seam(d1 - 0.01, rocker + 0.06, roof - r - 0.04);
      hseam(d0, d1, roof - r - 0.04);
      handle(d1 - 0.14, belt - 0.12);
      // Sliding door track along the rear quarter at the belt.
      rbox(B, [(xR + 0.35 + d0) / 2, belt + 0.12, s * (hw + 0.006)], [(d0 - xR - 0.35) / 2, 0.018, 0.008], 0.005, CLS.TRIM, BLACK, 1);
    } else {
      rbox(B, [V.slide[0] + 0.4, belt - 0.05, s * (hw + 0.003)], [0.08, 0.07, 0.004], 0.003, CLS.PAINT, PAINT, 1); // fuel door
    }
    // Rub strips (between and behind the arches) and the rocker trim.
    const rs = [[xR + 0.06, -ax - archR - 0.06], [-ax + archR + 0.06, ax - archR - 0.06], [ax + archR + 0.06, xn - 0.02]];
    for (const [x0, x1] of rs) rbox(B, [(x0 + x1) / 2, V.rub, s * (hw + 0.008)], [(x1 - x0) / 2, 0.045, 0.012], 0.01, CLS.TRIM, DARK, 1);
    // Tall van mirror at the door's front corner, kept within spec width + 0.1
    // (the collision box; test/authored.test.js): 5 cm proud of the side.
    const mx = W.x0 - 0.16, my = belt + 0.16, mz = s * (hw + 0.024);
    rbox(B, [mx, my - 0.1, s * (hw + 0.01)], [0.04, 0.025, 0.012], 0.006, CLS.TRIM, BLACK, 1);
    rbox(B, [mx, my, mz], [0.05, 0.15, 0.024], 0.012, CLS.TRIM, BLACK, 2);
    rbox(B, [mx - 0.045, my, mz], [0.008, 0.13, 0.02], 0.004, CLS.CHROME, CHROME, 1);
    // Arches: black flares and dark wheelhouse liners.
    for (const [wx] of arches) {
      revolve(B, [wx, wr, s * hw], 'z', side(s, [[archR + 0.06, -0.035], [archR + 0.06, 0.006], [archR + 0.03, 0.016], [archR - 0.005, 0.01]]), CLS.TRIM, DARK, 20, a0, Math.PI - a0);
      revolve(B, [wx, wr, 0], 'z', side(s, [[archR - 0.004, hw], [archR - 0.004, hw - 0.32]]), CLS.TRIM, LINER, 18, a0, Math.PI - a0);
    }
  });
  // ---- rear: twin doors with glass, hinges, handle, pillar lamps, bumper ----
  const xr = xR - 0.004, rt = roof - 0.14;
  for (const s of [1, -1]) {
    const z0 = s * 0.09, z1 = s * (hw - 0.24), y0 = V.rearGlass[0], y1 = V.rearGlass[1];
    face(G, [[xr - 0.002, y0, z0], [xr - 0.002, y0, z1], [xr - 0.002, y1, z1], [xr - 0.002, y1, z0]], [-1, 0, 0], CLS.GLASS, GLASS);
    rbox(B, [xr + 0.001, (y0 + y1) / 2, (z0 + z1) / 2], [0.003, (y1 - y0) / 2 + 0.03, Math.abs(z1 - z0) / 2 + 0.03], 0.002, CLS.TRIM, BLACK, 1);
    for (let k = 0; k < 3; k++) rbox(B, [xr - 0.012, rocker + 0.35 + k * (rt - rocker - 0.6) / 2, s * (hw - 0.16)], [0.014, 0.05, 0.05], 0.008, CLS.TRIM, DARK, 1);
    rbox(B, [xr, (rocker + rt) / 2 + 0.05, s * (hw - 0.2)], [0.004, (rt - rocker) / 2 - 0.02, 0.004], 0.002, CLS.TRIM, BLACK, 1);
    // Tall pillar lamps: red stop/tail, amber turn, white reverse.
    rbox(B, [xr, V.lampY + 0.18, s * (hw - 0.09)], [0.012, 0.42, 0.075], 0.01, CLS.TRIM, BLACK, 1);
    rbox(L, [xr - 0.012, V.lampY + 0.36, s * (hw - 0.09)], [0.008, 0.2, 0.06], 0.008, CLS.GLOW, RED, 1);
    rbox(L, [xr - 0.012, V.lampY + 0.06, s * (hw - 0.09)], [0.008, 0.08, 0.06], 0.008, CLS.GLOW, AMBER, 1);
    rbox(L, [xr - 0.012, V.lampY - 0.12, s * (hw - 0.09)], [0.008, 0.07, 0.06], 0.008, CLS.GLOW, WHITE, 1);
  }
  rbox(B, [xr, (rocker + rt) / 2 + 0.05, 0], [0.006, (rt - rocker) / 2 - 0.02, 0.006], 0.003, CLS.TRIM, BLACK, 1);
  rbox(B, [xr - 0.01, rt - 0.03, 0], [0.006, 0.006, hw - 0.2], 0.003, CLS.TRIM, BLACK, 1);
  rbox(B, [xr - 0.014, belt - 0.1, 0.13], [0.012, 0.022, 0.07], 0.006, CLS.TRIM, DARK, 1);
  rbox(L, [xr - 0.01, roof - 0.07, 0], [0.008, 0.018, 0.16], 0.006, CLS.GLOW, RED, 1); // third brake lamp
  rbox(B, [xR + 0.06, V.rearBumper, 0], [0.11, 0.1, hw - 0.02], 0.04, CLS.TRIM, DARK, 2);
  rbox(B, [xR - 0.004, V.rearBumper + 0.07, 0], [0.06, 0.006, 0.4], 0.003, CLS.TRIM, BLACK, 1);
  rbox(B, [xR - 0.054, V.rearBumper - 0.01, 0], [0.006, 0.06, 0.16], 0.004, CLS.PLATE, PLATE, 1);
  // ---- front: grille, lamps, bumper ----
  const gz = V.grilleZ;
  rbox(B, [xn + 0.01, V.grille[0] + (V.grille[1] - V.grille[0]) / 2, 0], [0.03, (V.grille[1] - V.grille[0]) / 2, gz], 0.03, CLS.TRIM, BLACK, 2);
  for (let k = 1; k <= 3; k++) rbox(B, [xn + 0.04, V.grille[0] + k * (V.grille[1] - V.grille[0]) / 4, 0], [0.01, 0.014, gz - 0.04], 0.006, CLS.CHROME, SILVER, 1);
  mirrorZ((s) => {
    const lz = s * (gz + (hw - 0.04 - gz) / 2), lw = (hw - 0.06 - gz) / 2, ly = V.lampY0;
    rbox(B, [xn - 0.005, ly, lz], [0.025, 0.09, lw], 0.025, CLS.TRIM, BLACK, 2);
    rbox(L, [xn + 0.022, ly + 0.02, lz], [0.008, 0.045, lw - 0.03], 0.006, CLS.GLOW, WHITE, 1);
    rbox(L, [xn + 0.02, ly - 0.06, lz], [0.008, 0.014, lw - 0.03], 0.006, CLS.GLOW, AMBER, 1);
    rbox(B, [xF - 0.02, V.frontBumper - 0.03, s * (hw - 0.22)], [0.02, 0.035, 0.07], 0.015, CLS.TRIM, BLACK, 1);
    rbox(L, [xF + 0.002, V.frontBumper - 0.03, s * (hw - 0.22)], [0.006, 0.022, 0.05], 0.01, CLS.GLOW, WHITE, 1);
  });
  rbox(B, [xF - 0.06, V.frontBumper, 0], [0.07, 0.15, hw - 0.01], 0.06, CLS.TRIM, DARK, 2);
  rbox(B, [xF - 0.004, V.frontBumper + 0.04, 0], [0.006, 0.06, 0.16], 0.004, CLS.PLATE, PLATE, 1);
  // ---- underside: rear axle, driveshaft, tank, exhaust ----
  cyl(B, [-ax, wr, 0], 'z', 0.055, 2 * V.az - 0.25, CLS.TRIM, STEEL, 10);
  rbox(B, [-ax, wr, 0], [0.13, 0.12, 0.13], 0.05, CLS.TRIM, STEEL, 2);
  cyl(B, [0, rocker - 0.04, 0], 'x', 0.04, 2 * ax - 0.5, CLS.TRIM, STEEL, 8);
  rbox(B, [-0.2, rocker - 0.02, -0.4], [0.4, 0.08, 0.25], 0.03, CLS.TRIM, DARK, 1);
  cyl(B, [(-ax - archR - 0.1 + ax - 0.6) / 2, rocker - 0.05, 0.45], 'x', 0.028, 2 * ax - 0.5 + archR, CLS.TRIM, STEEL, 8);
  rbox(B, [-ax - archR - 0.1, rocker - 0.05, 0.45], [0.05, 0.03, 0.03], 0.01, CLS.CHROME, CHROME, 1);
  // ---- interior through the front glass: dash, wheel, seats, bulkhead ----
  rbox(B, [W.x0 - 0.25, belt - 0.02, 0], [0.2, 0.1, hw - 0.12], 0.04, CLS.TRIM, LINER, 1);
  revolve(B, [W.x0 - 0.5, belt + 0.12, -(hw - 0.48)], 'x', [[0.17, -0.015], [0.19, 0], [0.17, 0.015], [0.15, 0]], CLS.TRIM, BLACK, 16);
  mirrorZ((s) => {
    rbox(B, [V.bPillar + 0.1, belt + 0.2, s * (hw - 0.48)], [0.07, 0.34, 0.22], 0.05, CLS.TRIM, SEAT, 1);
    rbox(B, [V.bPillar + 0.35, belt - 0.2, s * (hw - 0.48)], [0.23, 0.07, 0.22], 0.05, CLS.TRIM, SEAT, 1);
  });
  rbox(B, [V.bPillar - 0.05, (rocker + roof) / 2, 0], [0.02, (roof - rocker) / 2 - 0.12, hw - 0.06], 0.01, CLS.TRIM, LINER, 1);
  // ---- steel wheel with a centre cap (the game instances it at each corner) ----
  P.wheel = makeWheel({ r: wr, width: V.tw, kind: 'steel' });
  return { parts: P, measure: { roof, belt } };
}
