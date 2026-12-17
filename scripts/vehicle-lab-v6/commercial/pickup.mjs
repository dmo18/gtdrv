// Full-size pickup (V6 commercial construction). Built the way the real thing
// reads: a separate front clip (tall flat hood over boxed fenders), a cab with
// its own greenhouse, and a separate bed with real depth, inner walls, wheel
// tubs, rail caps and a tailgate, all on a visible ladder frame. Wheel arches
// are cut into the panels and trimmed with flares. Original styling: no real
// make, badge or grille shape. One builder for regular and crew cabs.
import { CLS, newParts, rbox, revolve, cyl, mirrorZ, face, patch, archCut, slab, samples } from './kit.mjs';

const PAINT = [1, 1, 1], BLACK = [0.012, 0.012, 0.014], DARK = [0.035, 0.036, 0.04], STEEL = [0.16, 0.165, 0.17];
const LINER = [0.028, 0.028, 0.03], CHROME = [0.78, 0.79, 0.82], SILVER = [0.5, 0.51, 0.53], GLASS = [0.04, 0.065, 0.08];
const WHITE = [1, 1, 1], RED = [0.9, 0.06, 0.04], AMBER = [1, 0.5, 0.05], SEAT = [0.02, 0.018, 0.017], PLATE = [0.82, 0.82, 0.78];

// A ring profile authored for the +z side, mirrored for -z (normals stay outward).
const side = (s, prof) => (s > 0 ? prof : prof.map(([r, t]) => [r, -t]).reverse());

export function makePickup(K) {
  const P = newParts(), B = P.body, G = P.glass, L = P.lamps;
  const { len, hw, ax, wr, archR, rocker, belt } = K;
  const off = K.off || 0, xF = len / 2 + off, xR = -len / 2 + off, cab = K.cab, bed = K.bed;
  const front = [[ax, wr, archR]], rear = [[-ax, wr, archR]];
  const a0 = Math.asin(Math.min(1, (rocker - wr) / archR));
  // ---- frame: rails, axles, springs, tank ----
  mirrorZ((s) => {
    rbox(B, [(xF - 0.45 + bed.x0 + 0.1) / 2, rocker - 0.04, s * 0.48], [(xF - 0.45 - bed.x0 - 0.1) / 2, 0.08, 0.035], 0.01, CLS.TRIM, DARK, 1);
    rbox(B, [-ax, wr + 0.1, s * 0.52], [0.65, 0.025, 0.035], 0.01, CLS.TRIM, STEEL, 1);
  });
  cyl(B, [-ax, wr, 0], 'z', 0.06, 2 * K.az - 0.25, CLS.TRIM, STEEL, 10);
  rbox(B, [-ax, wr, 0], [0.14, 0.13, 0.14], 0.06, CLS.TRIM, STEEL, 2);
  cyl(B, [ax, wr, 0], 'z', 0.05, 2 * K.az - 0.25, CLS.TRIM, STEEL, 10);
  // Fuel tank between the rails, transfer case and driveshaft to the rear axle.
  rbox(B, [bed.x1 - 0.15, 0.42, -0.2], [0.35, 0.11, 0.22], 0.04, CLS.TRIM, DARK, 1);
  rbox(B, [cab.x1 - 0.2, 0.4, 0.05], [0.2, 0.09, 0.12], 0.04, CLS.TRIM, STEEL, 1);
  cyl(B, [(cab.x1 - 0.4 - ax) / 2, 0.43, 0.05], 'x', 0.04, cab.x1 - 0.4 + ax, CLS.TRIM, STEEL, 8);
  // ---- front clip: fenders and a tall flat hood ----
  const xg = xF - 0.11, cowl = cab.x1 - 0.05, hood = (x) => K.hood[0] + (K.hood[1] - K.hood[0]) * (x - cowl) / (xg - cowl);
  slab(B, samples(cowl, xg, 0.25, front), archCut(K.frontSill, front), hood, -hw, hw, 0.14, CLS.PAINT, PAINT, LINER);
  rbox(B, [(cowl + xg) / 2 + 0.05, hood((cowl + xg) / 2) + 0.012, 0], [(xg - cowl) / 2 - 0.12, 0.02, hw * 0.42], 0.018, CLS.PAINT, PAINT, 2);
  mirrorZ((s) => {
    rbox(B, [(cowl + xg) / 2, hood((cowl + xg) / 2) + 0.004, s * (hw - 0.09)], [(xg - cowl) / 2 - 0.02, 0.004, 0.004], 0.002, CLS.TRIM, BLACK, 1);
    rbox(B, [cowl + 0.18, hood(cowl) + 0.004, s * 0.5], [0.04, 0.006, 0.35], 0.004, CLS.TRIM, BLACK, 1); // cowl vent
    // Fender vent behind the front wheel.
    rbox(B, [ax - archR - 0.14, belt - 0.12, s * (hw + 0.003)], [0.11, 0.035, 0.006], 0.004, CLS.TRIM, BLACK, 1);
  });
  // ---- cab lower body (doors) ----
  const cx0 = cab.x0, cx1 = cab.x1;
  slab(B, samples(cx0, cx1, 0.4), () => rocker, () => belt, -hw, hw, 0.1, CLS.PAINT, PAINT, LINER);
  // Shoulder: a raised band along the front clip, doors and bed that catches the light.
  mirrorZ((s) => {
    const z0 = s > 0 ? hw - 0.02 : -hw - 0.016, z1 = s > 0 ? hw + 0.016 : -hw + 0.02;
    slab(B, [cx0 + 0.01, (cx0 + xg) / 2, xg - 0.06], () => belt - 0.19, () => belt - 0.06, z0, z1, 0.014, CLS.PAINT, PAINT);
    slab(B, [bed.x0 + 0.02, bed.x1 - 0.03], () => bed.rail - 0.27, () => bed.rail - 0.14, z0, z1, 0.014, CLS.PAINT, PAINT);
  });
  // ---- greenhouse: glass on four sloped faces, painted roof and pillars ----
  const gz0 = hw - 0.05, gz1 = cab.roofZ, gy1 = cab.roof - 0.05;
  const gb = [cx0 + 0.03, cx1], gt = [cx0 + 0.08, cab.wsTop];
  const sideQ = (s) => [[gb[0], belt, s * gz0], [gb[1], belt, s * gz0], [gt[1], gy1, s * gz1], [gt[0], gy1, s * gz1]];
  const ws = [[gb[1], belt, -gz0], [gb[1], belt, gz0], [gt[1], gy1, gz1], [gt[1], gy1, -gz1]];
  const bk = [[gb[0], belt, -gz0], [gb[0], belt, gz0], [gt[0], gy1, gz1], [gt[0], gy1, -gz1]];
  mirrorZ((s) => face(G, sideQ(s), [0, 0.3, s], CLS.GLASS, GLASS));
  // Split across z so the centre line has glass vertices (the cockpit finds the windshield there).
  for (let c = 0; c < 4; c++) {
    patch(G, ws, [1, 1, 0], c / 4, (c + 1) / 4, 0, 1, 0, CLS.GLASS, GLASS);
    patch(G, bk, [-1, 0.2, 0], c / 4, (c + 1) / 4, 0, 1, 0, CLS.GLASS, GLASS);
  }
  rbox(B, [(gt[0] + gt[1]) / 2, cab.roof - 0.035, 0], [(gt[1] - gt[0]) / 2 + 0.015, 0.035, gz1 + 0.02], 0.03, CLS.PAINT, PAINT, 2);
  mirrorZ((s) => {
    const q = sideQ(s), h = [0, 0.3, s];
    patch(B, q, h, 0.9, 1, 0, 1, 0.006, CLS.PAINT, PAINT); // A pillar
    patch(B, q, h, 0, cab.cPillar, 0, 1, 0.006, CLS.PAINT, PAINT); // C pillar
    for (const u of cab.bPillars) patch(B, q, h, u - 0.025, u + 0.025, 0, 1, 0.005, CLS.TRIM, BLACK);
    patch(B, q, h, 0, 1, 0, 0.045, 0.007, CLS.TRIM, BLACK); // belt seal
    patch(B, q, h, 0, 1, 0.95, 1, 0.006, CLS.TRIM, BLACK); // drip rail
  });
  patch(B, ws, [1, 1, 0], 0, 0.05, 0, 1, 0.006, CLS.PAINT, PAINT);
  patch(B, ws, [1, 1, 0], 0.95, 1, 0, 1, 0.006, CLS.PAINT, PAINT);
  patch(B, ws, [1, 1, 0], 0, 1, 0.93, 1, 0.006, CLS.TRIM, BLACK);
  patch(B, bk, [-1, 0.2, 0], 0, 0.12, 0, 1, 0.006, CLS.PAINT, PAINT);
  patch(B, bk, [-1, 0.2, 0], 0.88, 1, 0, 1, 0.006, CLS.PAINT, PAINT);
  patch(B, bk, [-1, 0.2, 0], 0, 1, 0, 0.14, 0.006, CLS.PAINT, PAINT);
  patch(B, bk, [-1, 0.2, 0], 0, 1, 0.86, 1, 0.006, CLS.PAINT, PAINT);
  for (const u of [0.36, 0.64]) patch(B, bk, [-1, 0.2, 0], u - 0.008, u + 0.008, 0.14, 0.86, 0.008, CLS.TRIM, BLACK); // sliding rear window
  // Doors: seams, handles, mirrors; side steps under the cab.
  mirrorZ((s) => {
    const z = s * (hw + 0.002);
    for (const x of cab.seams) rbox(B, [x, (rocker + belt) / 2 + 0.02, z], [0.004, (belt - rocker) / 2 - 0.03, 0.004], 0.002, CLS.TRIM, BLACK, 1);
    for (const x of cab.handles) {
      rbox(B, [x, belt - 0.1, z], [0.075, 0.022, 0.006], 0.004, CLS.TRIM, BLACK, 1);
      rbox(B, [x, belt - 0.1, z + s * 0.012], [0.065, 0.013, 0.008], 0.006, CLS.CHROME, CHROME, 1);
    }
    rbox(B, [(cx0 + cx1) / 2, belt - 0.21, z], [(xg - xR) / 2 - 0.4, 0.006, 0.003], 0.002, CLS.TRIM, BLACK, 1);
    rbox(B, [(cx0 + cx1) / 2, K.step, s * (hw - 0.07)], [(cx1 - cx0) / 2 - 0.08, 0.025, 0.1], 0.012, CLS.TRIM, BLACK, 1);
    for (const x of [cx0 + 0.25, cx1 - 0.25]) rbox(B, [x, (K.step + rocker) / 2, s * (hw - 0.14)], [0.025, (rocker - K.step) / 2, 0.025], 0.008, CLS.TRIM, BLACK, 1);
    rbox(B, [(cx0 + cx1) / 2, K.step + 0.026, s * (hw - 0.04)], [(cx1 - cx0) / 2 - 0.1, 0.004, 0.05], 0.003, CLS.CHROME, SILVER, 1);
    // Large truck mirror on a stalk at the door's front corner (within spec width + 0.16).
    const mx = cx1 - 0.12, my = belt + 0.13, mz = s * (hw + 0.09);
    rbox(B, [mx, my - 0.07, s * (hw + 0.02)], [0.04, 0.025, 0.04], 0.012, CLS.TRIM, BLACK, 1);
    rbox(B, [mx, my, mz], [0.06, 0.12, 0.07], 0.035, CLS.TRIM, BLACK, 2);
    rbox(B, [mx - 0.05, my, mz], [0.008, 0.1, 0.055], 0.006, CLS.CHROME, CHROME, 1);
    rbox(L, [mx + 0.02, my - 0.115, mz], [0.035, 0.006, 0.05], 0.005, CLS.GLOW, AMBER, 1);
  });
  // ---- bed: walls, liner, tubs, rail caps, tailgate ----
  const bx0 = bed.x0, bx1 = bed.x1, wt = 0.07, bs = archCut(K.bedSill, rear);
  mirrorZ((s) => {
    const z0 = s > 0 ? hw - wt : -hw, z1 = s > 0 ? hw : -hw + wt;
    slab(B, samples(bx0, bx1, 0.3, rear), bs, () => bed.rail, z0, z1, 0.045, CLS.PAINT, PAINT, LINER);
    rbox(B, [(bx0 + bx1) / 2, bed.floor + (bed.rail - bed.floor) / 2 - 0.01, s * (hw - wt - 0.004)], [(bx1 - bx0) / 2 - 0.02, (bed.rail - bed.floor) / 2 - 0.02, 0.004], 0.003, CLS.TRIM, LINER, 1);
    rbox(B, [(bx0 + bx1) / 2, bed.rail + 0.012, s * (hw - wt / 2)], [(bx1 - bx0) / 2, 0.014, wt / 2 + 0.012], 0.01, CLS.TRIM, BLACK, 1);
    rbox(B, [-ax, bed.floor + 0.12, s * (hw - wt - 0.12)], [archR * 0.92, 0.14, 0.12], 0.05, CLS.TRIM, LINER, 2);
    for (const x of [bx0 + 0.15, (bx0 + bx1) / 2, bx1 - 0.15]) rbox(B, [x, bed.rail + 0.027, s * (hw - wt / 2)], [0.03, 0.002, 0.018], 0.001, CLS.TRIM, DARK, 1); // stake pockets
    // Tail lamps: tall red lenses on the bed's rear corners, reverse lamp under.
    rbox(B, [bx0 - 0.004, bed.rail - 0.2, s * (hw - 0.04)], [0.01, 0.18, 0.045], 0.008, CLS.TRIM, BLACK, 1);
    rbox(L, [bx0 - 0.012, bed.rail - 0.16, s * (hw - 0.04)], [0.008, 0.12, 0.035], 0.008, CLS.GLOW, RED, 1);
    rbox(L, [bx0 - 0.012, bed.rail - 0.33, s * (hw - 0.04)], [0.008, 0.035, 0.035], 0.008, CLS.GLOW, WHITE, 1);
  });
  rbox(B, [(bx0 + bx1) / 2, bed.floor - 0.02, 0], [(bx1 - bx0) / 2, 0.02, hw - wt], 0.005, CLS.TRIM, LINER, 1);
  for (let z = -hw + 0.25; z < hw - 0.2; z += 0.16) rbox(B, [(bx0 + bx1) / 2 + 0.02, bed.floor + 0.004, z], [(bx1 - bx0) / 2 - 0.05, 0.006, 0.025], 0.004, CLS.TRIM, DARK, 1);
  rbox(B, [bx1 - 0.035, (bed.floor + bed.rail) / 2, 0], [0.035, (bed.rail - bed.floor) / 2, hw - 0.01], 0.012, CLS.PAINT, PAINT, 1);
  rbox(B, [bx1 - 0.075, (bed.floor + bed.rail) / 2, 0], [0.004, (bed.rail - bed.floor) / 2 - 0.02, hw - wt - 0.01], 0.002, CLS.TRIM, LINER, 1);
  const tg0 = bed.tailBottom, tgy = (tg0 + bed.rail) / 2, tgh = (bed.rail - tg0) / 2;
  rbox(B, [bx0 + 0.035, tgy, 0], [0.04, tgh, hw - wt - 0.005], 0.02, CLS.PAINT, PAINT, 2);
  rbox(B, [bx0 + 0.035, bed.rail + 0.012, 0], [0.045, 0.012, hw - wt - 0.005], 0.008, CLS.TRIM, BLACK, 1);
  rbox(B, [bx0 + 0.075, tgy, 0], [0.004, tgh - 0.02, hw - wt - 0.03], 0.002, CLS.TRIM, LINER, 1);
  rbox(B, [bx0 - 0.007, tgy - 0.02, 0], [0.006, 0.012, hw - wt - 0.06], 0.004, CLS.PAINT, PAINT, 1); // stamped crease
  rbox(B, [bx0 - 0.004, bed.rail - 0.09, 0], [0.008, 0.045, 0.14], 0.012, CLS.TRIM, BLACK, 1);
  rbox(B, [bx0 - 0.012, bed.rail - 0.09, 0], [0.008, 0.016, 0.1], 0.006, CLS.CHROME, CHROME, 1);
  // Rear bumper: steel step bumper, black step pad, plate, hitch receiver.
  const rb = K.rearBumper;
  rbox(B, [xR + 0.07, rb, 0], [0.08, 0.09, hw - 0.03], 0.04, CLS.CHROME, SILVER, 2);
  rbox(B, [xR + 0.1, rb + 0.091, 0], [0.06, 0.004, 0.25], 0.003, CLS.TRIM, BLACK, 1);
  rbox(B, [xR - 0.007, rb - 0.005, 0], [0.006, 0.06, 0.16], 0.004, CLS.PLATE, PLATE, 1);
  rbox(B, [xR + 0.05, rb - 0.15, 0], [0.12, 0.035, 0.035], 0.008, CLS.TRIM, BLACK, 1);
  cyl(B, [(xR + 0.4 + bed.x1) / 2, rocker - 0.04, 0.55], 'x', 0.028, bed.x1 - xR - 0.4, CLS.TRIM, STEEL, 8); // exhaust pipe
  rbox(B, [xR + 0.4, rocker - 0.04, 0.55], [0.04, 0.03, 0.03], 0.01, CLS.CHROME, CHROME, 1); // exhaust tip
  // ---- front: grille, lamps, bumper ----
  const gz = K.grilleZ, gy0 = K.bumperTop + 0.03, gyT = K.hood[1] - 0.04;
  rbox(B, [xg + 0.02, (gy0 + gyT) / 2, 0], [0.03, (gyT - gy0) / 2, gz], 0.04, CLS.TRIM, K.grilleChrome ? CHROME : DARK, 2);
  rbox(B, [xg + 0.035, (gy0 + gyT) / 2 - 0.01, 0], [0.025, (gyT - gy0) / 2 - 0.04, gz - 0.04], 0.01, CLS.TRIM, BLACK, 1);
  for (let k = 1; k <= K.bars; k++) rbox(B, [xg + 0.055, gy0 + 0.02 + k * (gyT - gy0 - 0.04) / (K.bars + 1), 0], [0.012, 0.022, gz - 0.05], 0.008, CLS.PAINT, PAINT, 1);
  rbox(L, [xg + 0.06, gyT - 0.035, 0], [0.006, 0.006, gz - 0.06], 0.004, CLS.GLOW, WHITE, 1); // DRL bar across the grille
  // Slim LED headlamps set into the grille's upper corners (contemporary full-width face).
  mirrorZ((s) => {
    const lw = K.lampW, lz = s * (gz - lw - 0.03), ly = gyT - 0.075;
    rbox(B, [xg + 0.05, ly, lz], [0.025, 0.055, lw + 0.02], 0.02, CLS.TRIM, BLACK, 2);
    rbox(L, [xg + 0.072, ly + 0.012, lz], [0.008, 0.026, lw - 0.01], 0.006, CLS.GLOW, WHITE, 1);
    rbox(L, [xg + 0.07, ly - 0.032, lz], [0.008, 0.008, lw - 0.01], 0.004, CLS.GLOW, AMBER, 1);
    rbox(L, [xg + 0.078, ly - 0.06, lz + s * (lw - 0.01)], [0.006, 0.07, 0.008], 0.004, CLS.GLOW, WHITE, 1); // DRL drops down the grille edge
  });
  const bt = K.bumperTop, by = bt - 0.12;
  rbox(B, [xF - 0.08, by, 0], [0.08, 0.12, hw - 0.02], 0.05, CLS.CHROME, SILVER, 2);
  rbox(B, [xF - 0.1, by - 0.16, 0], [0.08, 0.05, hw - 0.2], 0.03, CLS.TRIM, DARK, 1);
  rbox(B, [xF - 0.005, by + 0.02, 0], [0.006, 0.06, 0.16], 0.004, CLS.PLATE, PLATE, 1);
  mirrorZ((s) => {
    rbox(B, [xF - 0.01, by - 0.02, s * (hw - 0.25)], [0.02, 0.04, 0.08], 0.02, CLS.TRIM, BLACK, 1);
    rbox(L, [xF + 0.004, by - 0.02, s * (hw - 0.25)], [0.006, 0.025, 0.06], 0.01, CLS.GLOW, WHITE, 1);
    rbox(B, [xF - 0.05, by - 0.2, s * 0.42], [0.05, 0.025, 0.03], 0.012, CLS.TRIM, BLACK, 1); // tow hooks
  });
  // ---- arches: black flares and dark wheelhouse liners ----
  mirrorZ((s) => {
    for (const [wx] of [front[0], rear[0]]) {
      revolve(B, [wx, wr, s * hw], 'z', side(s, [[archR + 0.07, -0.04], [archR + 0.07, 0.006], [archR + 0.035, 0.018], [archR - 0.005, 0.012]]), CLS.TRIM, DARK, 20, a0, Math.PI - a0);
      revolve(B, [wx, wr, 0], 'z', side(s, [[archR - 0.004, hw], [archR - 0.004, hw - 0.34]]), CLS.TRIM, LINER, 18, a0, Math.PI - a0);
    }
  });
  // ---- interior seen through the glass ----
  rbox(B, [cx1 - 0.25, belt - 0.05, 0], [0.18, 0.1, hw - 0.18], 0.04, CLS.TRIM, LINER, 1);
  revolve(B, [cx1 - 0.48, belt + 0.12, -(hw - 0.5)], 'x', [[0.17, -0.015], [0.19, 0], [0.17, 0.015], [0.15, 0]], CLS.TRIM, BLACK, 16);
  for (const sx of cab.seats) mirrorZ((s) => {
    rbox(B, [sx, belt + 0.2, s * (hw - 0.5)], [0.07, 0.33, 0.22], 0.05, CLS.TRIM, SEAT, 1);
    rbox(B, [sx + 0.25, belt - 0.2, s * (hw - 0.5)], [0.23, 0.07, 0.22], 0.05, CLS.TRIM, SEAT, 1);
  });
  return { parts: P, measure: { bedDepth: bed.rail - bed.floor, bedLength: bx1 - bx0, cabRoof: cab.roof, hood: K.hood[0] } };
}
