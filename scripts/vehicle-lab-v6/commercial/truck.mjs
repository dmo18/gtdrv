// Commercial box truck (V6 commercial construction). Assembled like the real
// thing: ladder chassis on two rails, a conventional steel cab with a short
// hood, a separate load box on cross members, steel wheels with an inner
// rear dual, an underride bumper, commercial mirrors and DOT-style lighting.
// Original design: no real make, badge or grille shape.
import { CLS, newParts, rbox, quad, revolve, cyl, mirrorZ } from './kit.mjs';

const PAINT = [1, 1, 1], BLACK = [0.012, 0.012, 0.014], DARK = [0.035, 0.036, 0.04], STEEL = [0.16, 0.165, 0.17];
const ALU = [0.72, 0.73, 0.75], CHROME = [0.78, 0.79, 0.82], GLASS = [0.04, 0.065, 0.08], RUBBER = [0.02, 0.02, 0.022];
const WHITE = [1, 1, 1], RED = [0.9, 0.06, 0.04], AMBER = [1, 0.5, 0.05], RIM = [0.86, 0.86, 0.84];
const SEAT = [0.02, 0.018, 0.017], LINING = [0.045, 0.04, 0.037];

export function makeTruck(T) {
  const P = newParts(), B = P.body, G = P.glass, L = P.lamps;
  const { len, hw, ax, wr, az, tw } = T;
  const xF = len / 2, xR = -len / 2;
  const cab = T.cab; // { x0, x1, floor, roof, hood: { x1, top } , glass: { y0, y1 } }
  const box = T.box; // { x0, x1, floor, top }
  // ---- chassis: two rails, cross members, axle housings ----
  mirrorZ((s) => rbox(B, [(xR + 0.15 + xF - 0.12) / 2, T.rail.y, s * T.rail.z], [(xF - 0.12 - xR - 0.15) / 2, 0.13, 0.04], 0.01, CLS.TRIM, DARK, 1)); // rails run to the bumper
  for (let x = box.x0 + 0.25; x < box.x1; x += 0.45) rbox(B, [x, box.floor - 0.06, 0], [0.035, 0.05, hw - 0.04], 0.01, CLS.TRIM, DARK, 1);
  cyl(B, [-ax, wr, 0], 'z', 0.09, 2 * az - 0.3, CLS.TRIM, STEEL, 12);
  rbox(B, [-ax, wr, 0], [0.2, 0.17, 0.2], 0.08, CLS.TRIM, STEEL, 2);
  cyl(B, [ax, wr, 0], 'z', 0.06, 2 * az - 0.3, CLS.TRIM, STEEL, 10);
  // Inner rear duals (the game spins only the outer wheel; the inner sits behind it).
  mirrorZ((s) => {
    const zc = s * (az - tw - 0.015);
    revolve(B, [-ax, wr, zc], 'z', [[0, -tw * 0.45], [wr * 0.66, -tw * 0.45], [wr * 0.98, -tw * 0.5], [wr, -tw * 0.36], [wr, tw * 0.36], [wr * 0.98, tw * 0.5], [wr * 0.66, tw * 0.45], [0, tw * 0.45]], CLS.RUBBER, RUBBER, 22);
  });
  // ---- load box ----
  const bw = hw, bh = (box.top - box.floor) / 2, by = (box.top + box.floor) / 2, bl = (box.x1 - box.x0) / 2, bx = (box.x1 + box.x0) / 2;
  rbox(B, [bx, by, 0], [bl, bh, bw - 0.01], 0.02, CLS.PAINT, PAINT, 1);
  // Corner posts, top and bottom rails (extruded aluminium), side posts.
  for (const x of [box.x0 + 0.04, box.x1 - 0.04]) mirrorZ((s) => rbox(B, [x, by, s * (bw - 0.03)], [0.045, bh + 0.005, 0.035], 0.012, CLS.CHROME, ALU, 1));
  mirrorZ((s) => {
    rbox(B, [bx, box.top - 0.04, s * (bw - 0.005)], [bl, 0.045, 0.018], 0.01, CLS.CHROME, ALU, 1);
    rbox(B, [bx, box.floor + 0.07, s * (bw + 0.005)], [bl, 0.08, 0.025], 0.012, CLS.CHROME, ALU, 1);
    for (let x = box.x0 + 0.55; x < box.x1 - 0.35; x += 0.55) rbox(B, [x, by, s * (bw - 0.004)], [0.018, bh - 0.12, 0.012], 0.005, CLS.CHROME, ALU, 1);
    // Conspicuity tape: alternating red and white on the bottom rail.
    for (let x = box.x0 + 0.15, k = 0; x < box.x1 - 0.2; x += 0.3, k++) rbox(B, [x, box.floor + 0.07, s * (bw + 0.031)], [0.15, 0.022, 0.003], 0.001, k % 2 ? CLS.PLATE : CLS.TRIM, k % 2 ? WHITE : RED, 1);
    // Clearance lamps: amber at the front top corners, red at the rear.
    rbox(L, [box.x1 - 0.05, box.top - 0.12, s * (bw + 0.012)], [0.035, 0.025, 0.012], 0.008, CLS.GLOW, AMBER, 1);
    rbox(L, [box.x0 + 0.05, box.top - 0.12, s * (bw + 0.012)], [0.035, 0.025, 0.012], 0.008, CLS.GLOW, RED, 1);
  });
  rbox(B, [box.x1 - 0.01, box.top - 0.04, 0], [0.03, 0.045, bw], 0.01, CLS.CHROME, ALU, 1);
  // Rear: header, sill, two swing doors with a centre seam, hinges, lock rods.
  const xr = box.x0 - 0.01;
  rbox(B, [xr, box.top - 0.1, 0], [0.03, 0.1, bw], 0.012, CLS.CHROME, ALU, 1);
  rbox(B, [xr, box.floor + 0.08, 0], [0.04, 0.09, bw], 0.012, CLS.CHROME, ALU, 1);
  rbox(B, [xr - 0.01, by, 0], [0.012, bh - 0.18, 0.012], 0.004, CLS.TRIM, BLACK, 1);
  const d0 = box.floor + 0.17, d1 = box.top - 0.2;
  mirrorZ((s) => {
    for (let k = 0; k < 4; k++) rbox(B, [xr - 0.02, d0 + 0.15 + k * (d1 - d0 - 0.3) / 3, s * (bw - 0.07)], [0.02, 0.05, 0.06], 0.008, CLS.TRIM, STEEL, 1);
    for (const z of [0.22, 0.78]) {
      rbox(B, [xr - 0.035, (d0 + d1) / 2, s * z], [0.014, (d1 - d0) / 2 + 0.06, 0.014], 0.012, CLS.CHROME, CHROME, 1);
      rbox(B, [xr - 0.06, d0 + 0.55, s * z], [0.03, 0.02, 0.06], 0.01, CLS.CHROME, CHROME, 1);
      for (const y of [d0 - 0.04, d1 + 0.04]) rbox(B, [xr - 0.02, y, s * z], [0.025, 0.03, 0.03], 0.008, CLS.TRIM, STEEL, 1);
    }
  });
  for (const z of [-0.18, 0, 0.18]) rbox(L, [xr - 0.035, box.top - 0.08, z], [0.012, 0.022, 0.04], 0.008, CLS.GLOW, RED, 1);
  // Underride bumper on two struts, tail lamps, plate.
  const ub = T.underride;
  rbox(B, [xR + 0.08, ub, 0], [0.06, 0.07, hw - 0.12], 0.02, CLS.TRIM, DARK, 1);
  mirrorZ((s) => {
    rbox(B, [xR + 0.2, (ub + box.floor) / 2, s * 0.6], [0.04, (box.floor - ub) / 2, 0.04], 0.01, CLS.TRIM, DARK, 1);
    rbox(L, [xr - 0.02, box.floor + 0.08, s * (bw - 0.18)], [0.02, 0.05, 0.1], 0.02, CLS.GLOW, RED, 1);
    rbox(L, [xr - 0.02, box.floor + 0.08, s * (bw - 0.36)], [0.02, 0.04, 0.05], 0.015, CLS.GLOW, AMBER, 1);
    rbox(L, [xR + 0.01, ub, s * (hw - 0.28)], [0.012, 0.035, 0.08], 0.01, CLS.GLOW, RED, 1);
    // Mud flaps behind the rear wheels.
    rbox(B, [-ax - wr - 0.18, 0.42, s * (az - 0.02)], [0.008, 0.26, tw * 0.75], 0.004, CLS.RUBBER, RUBBER, 1);
  });
  rbox(B, [xR + 0.015, ub, 0], [0.006, 0.07, 0.16], 0.004, CLS.PLATE, [0.82, 0.82, 0.78], 1);
  // ---- cab ----
  const rake = (p) => { if (p[0] > (cab.x0 + cab.x1) / 2 && p[1] > cab.glass.y0 - 0.05) p[0] -= (p[1] - cab.glass.y0 + 0.05) * T.rake; return p; };
  const ch = (cab.roof - cab.floor) / 2, cy = (cab.roof + cab.floor) / 2, cl = (cab.x1 - cab.x0) / 2, cx = (cab.x1 + cab.x0) / 2;
  rbox(B, [cx, cy, 0], [cl, ch, hw - 0.08], 0.09, CLS.PAINT, PAINT, 3, rake);
  // Hood and front fenders, grille, lamps, bumper.
  const H = cab.hood, hh = (H.top - H.bottom) / 2, hx0 = cab.x1 - 0.15;
  rbox(B, [(hx0 + H.x1) / 2, (H.top + H.bottom) / 2, 0], [(H.x1 - hx0) / 2, hh, hw - 0.16], 0.1, CLS.PAINT, PAINT, 3);
  mirrorZ((s) => {
    // Fender flares round the front wheel (black, under the cab and hood).
    revolve(B, [ax, wr, s * (az + 0.02)], 'z', [[wr + 0.1, -0.16 * s], [wr + 0.13, -0.14 * s], [wr + 0.13, 0.14 * s], [wr + 0.06, 0.16 * s]].map(([r, t]) => [r, t]), CLS.TRIM, DARK, 18, 0, Math.PI);
    revolve(B, [ax, wr, s * (az - 0.05)], 'z', [[wr + 0.12, -0.2], [wr + 0.12, 0.2]], CLS.TRIM, BLACK, 18, 0, Math.PI);
  });
  // Hood side louvers and the cab's belt strip.
  mirrorZ((s) => {
    for (let k = 0; k < 4; k++) rbox(B, [hx0 + 0.18 + k * 0.08, (H.top + H.bottom) / 2 + 0.12, s * (hw - 0.158)], [0.012, 0.11, 0.006], 0.004, CLS.TRIM, BLACK, 1);
    rbox(B, [cx, cab.glass.y0 - 0.07, s * (hw - 0.077)], [cl - 0.08, 0.012, 0.005], 0.004, CLS.TRIM, BLACK, 1);
  });
  const gx = H.x1 + 0.005, gy0 = H.bottom + 0.1, gy1 = H.top - 0.1, gz = T.grilleZ;
  rbox(B, [gx, (gy0 + gy1) / 2, 0], [0.025, (gy1 - gy0) / 2, gz], 0.04, CLS.CHROME, CHROME, 2);
  rbox(B, [gx + 0.012, (gy0 + gy1) / 2, 0], [0.02, (gy1 - gy0) / 2 - 0.04, gz - 0.04], 0.01, CLS.TRIM, BLACK, 1);
  for (let k = 1; k <= 4; k++) rbox(B, [gx + 0.03, gy0 + 0.04 + k * (gy1 - gy0 - 0.08) / 5, 0], [0.012, 0.016, gz - 0.06], 0.006, CLS.CHROME, CHROME, 1);
  mirrorZ((s) => {
    const lz = s * (gz + 0.2), ly = T.lampY;
    rbox(B, [gx, ly, lz], [0.025, 0.1, 0.16], 0.03, CLS.TRIM, BLACK, 2);
    rbox(L, [gx + 0.02, ly + 0.02, lz], [0.012, 0.065, 0.13], 0.025, CLS.GLOW, WHITE, 2);
    rbox(L, [gx + 0.02, ly - 0.075, lz], [0.012, 0.018, 0.13], 0.01, CLS.GLOW, AMBER, 1);
  });
  rbox(B, [xF - 0.07, T.bumperY, 0], [0.07, 0.13, hw - 0.04], 0.05, CLS.CHROME, [0.5, 0.51, 0.53], 2);
  rbox(B, [xF - 0.01, T.bumperY - 0.02, 0], [0.02, 0.03, 0.17], 0.01, CLS.PLATE, [0.82, 0.82, 0.78], 1);
  mirrorZ((s) => rbox(B, [xF - 0.02, T.bumperY - 0.08, s * 0.55], [0.03, 0.025, 0.05], 0.015, CLS.TRIM, BLACK, 1));
  // Windshield (flat glass in a black gasket) on the raked cab front.
  const wsx = (y) => cab.x1 - (y - cab.glass.y0 + 0.05) * T.rake + 0.004;
  const w0 = cab.glass.y0, w1 = cab.glass.y1, wz = hw - 0.2;
  quad(B, [wsx(w0 - 0.04), w0 - 0.04, -wz - 0.04], [wsx(w0 - 0.04), w0 - 0.04, wz + 0.04], [wsx(w1 + 0.04), w1 + 0.04, wz + 0.04], [wsx(w1 + 0.04), w1 + 0.04, -wz - 0.04], [1, T.rake, 0], CLS.TRIM, BLACK);
  quad(G, [wsx(w0) + 0.003, w0, -wz], [wsx(w0) + 0.003, w0, wz], [wsx(w1) + 0.003, w1, wz], [wsx(w1) + 0.003, w1, -wz], [1, T.rake, 0], CLS.GLASS, GLASS);
  rbox(B, [wsx((w0 + w1) / 2) + 0.006, (w0 + w1) / 2, 0], [0.006, (w1 - w0) / 2, 0.012], 0.004, CLS.TRIM, BLACK, 1);
  // Doors: side glass, frame, seams, handle; steps on the fuel tank side.
  mirrorZ((s) => {
    const z = s * (hw - 0.079), dx0 = cab.x0 + 0.22, dx1 = cab.x1 - 0.12;
    quad(B, [dx0 - 0.03, w0 - 0.04, z], [dx1 + 0.02, w0 - 0.04, z], [dx1 - (w1 - w0) * T.rake + 0.02, w1 + 0.03, z], [dx0 - 0.03, w1 + 0.03, z], [0, 0, s], CLS.TRIM, BLACK);
    quad(G, [dx0, w0, z + s * 0.004], [dx1, w0, z + s * 0.004], [dx1 - (w1 - w0) * T.rake, w1, z + s * 0.004], [dx0, w1, z + s * 0.004], [0, 0, s], CLS.GLASS, GLASS);
    for (const x of [dx0 - 0.06, dx1 + 0.05]) rbox(B, [x, (cab.floor + w0) / 2 + 0.03, z + s * 0.002], [0.005, (w0 - cab.floor) / 2 - 0.02, 0.004], 0.002, CLS.TRIM, BLACK, 1);
    rbox(B, [dx0 + 0.12, w0 - 0.14, z + s * 0.012], [0.07, 0.018, 0.01], 0.008, CLS.CHROME, CHROME, 1);
    // West-coast mirror on two arms, with a round spot mirror under it.
    const mx = cab.x1 - 0.1, mz = s * (hw + 0.1); // within spec width + 0.16
    for (const y of [w0 + 0.05, w1 - 0.05]) cyl(B, [mx, y, s * (hw + 0.04)], 'z', 0.014, 0.12, CLS.CHROME, CHROME, 8);
    rbox(B, [mx, (w0 + w1) / 2, mz], [0.035, (w1 - w0) / 2 + 0.06, 0.06], 0.025, CLS.TRIM, BLACK, 2);
    rbox(B, [mx - 0.03, (w0 + w1) / 2, mz], [0.008, (w1 - w0) / 2 + 0.04, 0.05], 0.006, CLS.CHROME, CHROME, 1);
    revolve(B, [mx - 0.02, w0 - 0.12, mz], 'x', [[0, -0.03], [0.055, -0.02], [0.055, 0.02], [0, 0.03]], CLS.TRIM, BLACK, 14);
    // Cab roof marker lamps (amber).
    for (const zz of s > 0 ? [0.12, hw - 0.25] : [-0.12, -(hw - 0.25)]) rbox(L, [cab.x1 - 0.18, cab.roof + 0.01, zz], [0.03, 0.02, 0.035], 0.01, CLS.GLOW, AMBER, 1);
  });
  rbox(L, [cab.x1 - 0.18, cab.roof + 0.01, 0], [0.03, 0.02, 0.035], 0.01, CLS.GLOW, AMBER, 1);
  // Fuel tank with two steps (left), battery box (right).
  const tx = cab.x0 - 0.45;
  cyl(B, [tx, 0.62, -(hw - 0.3)], 'x', 0.24, 0.95, CLS.CHROME, CHROME, 18);
  cyl(B, [(cab.x0 - ax) / 2, 0.52, 0], 'x', 0.05, cab.x0 + ax, CLS.TRIM, STEEL, 8); // driveshaft
  for (const y of [0.42, 0.78]) rbox(B, [cab.x0 + 0.08, y, -(hw - 0.12)], [0.14, 0.018, 0.12], 0.006, CLS.CHROME, ALU, 1);
  rbox(B, [tx + 0.1, 0.62, hw - 0.3], [0.32, 0.22, 0.22], 0.03, CLS.TRIM, DARK, 1);
  for (const y of [0.42, 0.78]) rbox(B, [cab.x0 + 0.08, y, hw - 0.12], [0.14, 0.018, 0.12], 0.006, CLS.CHROME, ALU, 1);
  // Exhaust behind the cab.
  rbox(B, [cab.x0 - 0.1, cab.roof - 0.35, hw - 0.22], [0.055, 0.55, 0.055], 0.05, CLS.CHROME, CHROME, 2);
  // Cab interior seen through the glass: dash, wheel, seats.
  rbox(B, [cab.x1 - 0.25, w0 - 0.15, 0], [0.18, 0.12, hw - 0.2], 0.04, CLS.TRIM, LINING, 1);
  revolve(B, [cab.x1 - 0.5, w0 + 0.05, -(hw - 0.55)], 'x', [[0.2, -0.015], [0.22, 0], [0.2, 0.015], [0.18, 0]], CLS.TRIM, BLACK, 18);
  mirrorZ((s) => {
    rbox(B, [cab.x0 + 0.32, w0 + 0.15, s * (hw - 0.55)], [0.07, 0.35, 0.24], 0.05, CLS.TRIM, SEAT, 1);
    rbox(B, [cab.x0 + 0.55, w0 - 0.25, s * (hw - 0.55)], [0.25, 0.07, 0.24], 0.05, CLS.TRIM, [0.03, 0.027, 0.025], 1);
  });
  // ---- steel wheel (one, instanced by the game at all four corners) ----
  const W = P.wheel, r = wr, hwT = tw / 2;
  revolve(W, [0, 0, 0], 'z', [[r * 0.64, -hwT * 0.9], [r * 0.9, -hwT], [r * 0.985, -hwT * 0.86], [r, -hwT * 0.6], [r, hwT * 0.6], [r * 0.985, hwT * 0.86], [r * 0.9, hwT], [r * 0.64, hwT * 0.9]], CLS.RUBBER, RUBBER, 28);
  revolve(W, [0, 0, 0], 'z', [[r * 0.64, hwT * 0.9], [r * 0.6, hwT * 0.86], [r * 0.56, hwT * 0.4], [r * 0.3, hwT * 0.3], [r * 0.26, hwT * 0.55], [r * 0.18, hwT * 0.62], [0, hwT * 0.66]], CLS.PLATE, RIM, 28);
  revolve(W, [0, 0, 0], 'z', [[r * 0.64, -hwT * 0.9], [r * 0.3, -hwT * 0.6], [0, -hwT * 0.6]], CLS.TRIM, DARK, 20);
  for (let k = 0; k < 10; k++) {
    const g = (k / 10) * Math.PI * 2;
    rbox(W, [Math.cos(g) * r * 0.22, Math.sin(g) * r * 0.22, hwT * 0.6], [0.014, 0.014, 0.02], 0.007, CLS.CHROME, CHROME, 1);
    if (k % 2 === 0) revolve(W, [Math.cos(g + 0.31) * r * 0.42, Math.sin(g + 0.31) * r * 0.42, hwT * 0.36], 'z', [[0.05, 0], [0, 0.002]], CLS.TRIM, BLACK, 12);
  }
  revolve(W, [0, 0, hwT * 0.66], 'z', [[r * 0.12, 0], [r * 0.1, 0.05], [0, 0.06]], CLS.CHROME, CHROME, 16);
  return { parts: P, measure: { boxLength: box.x1 - box.x0, boxFloor: box.floor, cabRoof: cab.roof } };
}
