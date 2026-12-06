// Motorcycle meshes (entities/bikes.js). Code-built, rider-less: two
// wheels, a frame, an engine, a tank, a seat, a headlight and a tail lamp,
// and for the sport bike a half fairing and a screen. Same parts as a car
// mesh (body, glass with the contact shadow, lamps, wheels) so
// vehiclemesh.js treats a bike as one more spec: paint is the one painted
// class (tank, cowl, fenders, fairing), the rest is trim, chrome and rubber.
// Origin is the ground center of the bike; it points along local +x, the
// right side is +z. The wheels are two instances (vehiclemesh.js writes
// them, leaning with the body).
//
// Near budget: BIKE_NEAR_MAX triangles (body, glass, lamps, two wheels);
// test/bikes.test.js reads it back. Pure function of the spec: the same
// counts every build.
import * as THREE from 'three';
import { Acc, lin } from './loft.js';
import { CLS } from './vehiclemats.js';
import { buildWheel } from './carbody.js';

export const BIKE_NEAR_MAX = 2500;
const WHITE = 0xffffff;
const FRAME = 0x23252a, ENGINE = 0x3b3e44, SEAT = 0x16171a, STEEL = 0xaeb3ba, TIRE_W = 0.13;

const M = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion();
const P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), D = new THREE.Vector3();
function place(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  E.set(rx, ry, rz);
  Q.setFromEuler(E);
  P.set(x, y, z);
  S.set(sx, sy, sz);
  return M.compose(P, Q, S);
}
function box(acc, hex, cls, sx, sy, sz, x, y, z, rx = 0, ry = 0, rz = 0) {
  acc.geo(new THREE.BoxGeometry(sx, sy, sz), hex, cls, place(x, y, z, rx, ry, rz));
}
function blob(acc, hex, cls, sx, sy, sz, x, y, z, seg = 8, ry = 0, rz = 0) {
  acc.geo(new THREE.SphereGeometry(0.5, seg, Math.max(4, seg - 3)), hex, cls, place(x, y, z, 0, ry, rz, sx, sy, sz));
}
// A tube (round bar) from point a to point b.
function tube(acc, hex, cls, r, a, b, seg = 6) {
  D.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = D.length();
  if (!(len > 1e-6)) return;
  D.multiplyScalar(1 / len);
  Q.setFromUnitVectors(UP, D);
  P.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  S.set(1, 1, 1);
  M.compose(P, Q, S);
  acc.geo(new THREE.CylinderGeometry(r, r, len, seg, 1, false), hex, cls, M);
}
// A lamp block in the lamp mesh (cell 0..3 of the head half or the tail half).
function lampBlob(acc, cell, sx, sy, sz, x, y, z, seg = 8) {
  acc.geo(new THREE.SphereGeometry(0.5, seg, Math.max(4, seg - 3)), WHITE, 0, place(x, y, z, 0, 0, 0, sx, sy, sz), (cell + 0.5) / 8, 0.5);
}
function lampBox(acc, cell, sx, sy, sz, x, y, z) {
  acc.geo(new THREE.BoxGeometry(sx, sy, sz), WHITE, 0, place(x, y, z), (cell + 0.5) / 8, 0.5);
}

/** The two layouts the bike specs use: the street bike and the sport bike. */
export function bikeLook(spec) {
  const sport = spec.id === 'sportbike';
  return { sport, rim: sport ? 0x2c2e32 : 0xb4b8be, fairing: sport };
}

// The wheel: the car wheel builder with a narrow tire and fewer spokes.
const wheelCache = new Map();
export function buildBikeWheel(spec, lite = false) {
  const wr = spec.wheelRadius, look = bikeLook(spec);
  const key = spec.id + (lite ? ':lite' : '');
  let g = wheelCache.get(key);
  if (!g) {
    g = buildWheel(wr, TIRE_W, look.sport ? 5 : 6, look.rim, 'thin', lite, lite ? 8 : 12, 0);
    wheelCache.set(key, g);
  }
  return g;
}

// Where the parts sit, in the bike frame (x ahead, y up, z right).
export function bikeAnchors(spec) {
  const wb = spec.wheelBase, wr = spec.wheelRadius, H = spec.height, L = spec.length;
  return {
    wr, ax: wb / 2, az: 0,
    exhaust: [-L / 2 + 0.05, 0.36, 0.2],
    hood: [wb * 0.2, H * 0.72],
    head: [wb / 2 + 0.22, H * 0.78, 0],
    tail: [-wb / 2 - 0.3, H * 0.7, 0],
    roofY: H, roofX: -0.1,
    bike: true,
  };
}

/**
 * The near or lighter body of a bike: { body, glass, lamps }.
 * lite: fewer segments, no fine parts (the mid distance and the far shell).
 */
export function buildBike(spec, lite = false) {
  const { sport } = bikeLook(spec);
  const wb = spec.wheelBase, wr = spec.wheelRadius, H = spec.height, hw = spec.width / 2;
  const fx = wb / 2, rx = -wb / 2; // axle x
  const sg = lite ? 6 : 10; // blob segments
  const tg = lite ? 5 : 6; // tube sides
  const acc = new Acc(), glass = new Acc(), head = new Acc(), tail = new Acc();

  // Steering head, fork and handlebar. The fork leans back from the axle.
  const hx = fx - 0.26, hy = sport ? H * 0.8 : H * 0.84;
  for (const s of [1, -1]) {
    tube(acc, STEEL, CLS.CHROME, 0.022, [hx, hy, s * 0.09], [fx, wr, s * 0.085], tg);
    tube(acc, FRAME, CLS.TRIM, 0.03, [hx - 0.01, hy + 0.08, s * 0.09], [hx + 0.07, hy - 0.2, s * 0.09], tg);
  }
  box(acc, FRAME, CLS.TRIM, 0.07, 0.06, 0.2, hx, hy + 0.04, 0);
  // Bars: upright and wide on the street bike, low clip-ons on the sport bike.
  const barY = hy + (sport ? 0.03 : 0.1), barZ = sport ? 0.2 : hw - 0.08;
  tube(acc, FRAME, CLS.TRIM, 0.016, [hx, barY, -barZ], [hx, barY, barZ], 5);
  if (!sport) for (const s of [1, -1]) tube(acc, FRAME, CLS.TRIM, 0.014, [hx, barY, s * barZ], [hx + 0.05, barY + 0.1, s * (barZ + 0.01)], 4);
  for (const s of [1, -1]) {
    box(acc, SEAT, CLS.RUBBER, 0.1, 0.03, 0.035, hx, barY, s * (barZ - 0.01));
    // Mirrors on short stalks.
    if (!lite) {
      tube(acc, FRAME, CLS.TRIM, 0.01, [hx - 0.02, barY, s * (barZ - 0.04)], [hx - 0.06, barY + 0.14, s * (barZ + 0.02)], 4);
      blob(acc, FRAME, CLS.TRIM, 0.04, 0.09, 0.12, hx - 0.06, barY + 0.16, s * (barZ + 0.03), 6);
    }
  }

  // Frame, engine, swingarm, shock.
  const pv = [rx + 0.44, wr + 0.06, 0]; // swingarm pivot
  const seatX = rx + 0.5, seatY = H * 0.7;
  tube(acc, FRAME, CLS.TRIM, 0.026, [hx - 0.03, hy - 0.04, 0.06], [seatX + 0.25, seatY - 0.04, 0.07], tg);
  tube(acc, FRAME, CLS.TRIM, 0.026, [hx - 0.03, hy - 0.04, -0.06], [seatX + 0.25, seatY - 0.04, -0.07], tg);
  tube(acc, FRAME, CLS.TRIM, 0.024, [hx - 0.05, hy - 0.12, 0.05], [pv[0] + 0.1, pv[1] + 0.05, 0.08], tg);
  tube(acc, FRAME, CLS.TRIM, 0.024, [hx - 0.05, hy - 0.12, -0.05], [pv[0] + 0.1, pv[1] + 0.05, -0.08], tg);
  tube(acc, FRAME, CLS.TRIM, 0.022, [pv[0] + 0.05, pv[1] + 0.05, 0.08], [seatX + 0.25, seatY - 0.06, 0.07], tg);
  tube(acc, FRAME, CLS.TRIM, 0.022, [pv[0] + 0.05, pv[1] + 0.05, -0.08], [seatX + 0.25, seatY - 0.06, -0.07], tg);
  for (const s of [1, -1]) tube(acc, FRAME, CLS.TRIM, 0.026, [pv[0], pv[1], s * 0.1], [rx, wr, s * 0.085], tg);
  // The engine block and its cylinder head, the sump under it.
  const ex = (hx + pv[0]) / 2 + 0.02, ey = wr + 0.17;
  box(acc, ENGINE, CLS.TRIM, 0.4, 0.26, 0.24, ex, ey, 0);
  box(acc, ENGINE, CLS.CHROME, 0.2, 0.16, 0.3, ex + 0.1, ey + 0.2, 0, 0, 0, sport ? -0.35 : -0.15);
  box(acc, FRAME, CLS.TRIM, 0.34, 0.07, 0.2, ex - 0.02, wr - 0.02, 0);
  if (!lite) {
    // Rear shock and chain guard.
    tube(acc, STEEL, CLS.CHROME, 0.018, [pv[0] + 0.12, pv[1] + 0.3, 0], [pv[0] - 0.05, pv[1] + 0.02, 0], 5);
    box(acc, FRAME, CLS.TRIM, 0.5, 0.025, 0.04, (pv[0] + rx) / 2, wr + 0.03, 0.14);
    // Footpegs.
    for (const s of [1, -1]) box(acc, STEEL, CLS.CHROME, 0.05, 0.03, 0.09, ex - 0.05, wr * 0.9, s * 0.2);
  }
  // Exhaust: one pipe down the right side, a chrome can at the back.
  tube(acc, STEEL, CLS.CHROME, 0.04, [ex + 0.14, wr + 0.04, 0.17], [ex - 0.1, wr + 0.04, 0.2], tg);
  tube(acc, STEEL, CLS.CHROME, 0.05, [ex - 0.1, wr + 0.04, 0.2], [rx - 0.1, wr + 0.2, 0.2], tg);
  box(acc, FRAME, CLS.TRIM, 0.04, 0.04, 0.06, rx - 0.12, wr + 0.2, 0.2);

  // Paint: tank, tail cowl, fenders, and the sport bike's fairing.
  const tankX = (hx + seatX) / 2 + 0.06, tankY = seatY + 0.06;
  blob(acc, WHITE, CLS.PAINT, sport ? 0.6 : 0.52, sport ? 0.2 : 0.26, sport ? 0.32 : 0.34, tankX, tankY + 0.04, 0, sg, 0, sport ? -0.08 : 0);
  // The tail cowl overlaps the seat's end; its tip carries the lamp and the plate.
  const cowlLen = sport ? 0.62 : 0.56, cowlX = rx + 0.1, cowlTip = cowlX - cowlLen / 2;
  blob(acc, WHITE, CLS.PAINT, cowlLen, sport ? 0.16 : 0.15, 0.2, cowlX, seatY + 0.05, 0, sg, 0, sport ? 0.14 : 0.06);
  for (const z of [0.07, -0.07]) tube(acc, FRAME, CLS.TRIM, 0.02, [seatX + 0.25, seatY - 0.05, z], [cowlX, seatY - 0.02, z * 0.8], tg);
  box(acc, SEAT, CLS.RUBBER, sport ? 0.34 : 0.58, 0.07, sport ? 0.2 : 0.28, seatX + (sport ? 0.1 : 0.0), seatY + (sport ? 0.01 : 0.04), 0);
  // Fenders: a half tube over each wheel (open below).
  const fen = (wx, r, w, lift) => acc.geo(new THREE.CylinderGeometry(r, r, w, lite ? 6 : 10, 1, true, -Math.PI / 2, Math.PI), WHITE, CLS.PAINT, place(wx, wr + lift, 0, -Math.PI / 2, 0, 0));
  fen(fx, wr + 0.045, 0.14, 0.005);
  fen(rx, wr + 0.05, 0.16, 0.01);
  if (sport) {
    // The nose and half fairing: a long blob over the front, side panels.
    blob(acc, WHITE, CLS.PAINT, 0.5, 0.34, 0.32, fx - 0.27, hy - 0.08, 0, sg, 0, -0.25);
    for (const s of [1, -1]) blob(acc, WHITE, CLS.PAINT, 0.52, 0.26, 0.07, ex + 0.05, ey + 0.1, s * 0.15, 6, 0, 0.05);
    // The belly pan.
    box(acc, WHITE, CLS.PAINT, 0.4, 0.04, 0.24, ex - 0.05, wr + 0.01, 0);
  } else {
    // A small headlight shell and a plain front mudguard stay; add side covers.
    for (const s of [1, -1]) box(acc, WHITE, CLS.PAINT, 0.28, 0.14, 0.03, seatX + 0.02, seatY - 0.1, s * 0.15);
  }
  if (!lite) {
    // Number plate on the tail.
    box(acc, 0xdedbd0, CLS.TRIM, 0.012, 0.11, 0.2, cowlTip + 0.02, seatY - 0.03, 0);
  }

  // Lamps: the headlight in front of the steering head, the tail lamp, two
  // amber indicators (head half cell 3).
  if (sport) lampBlob(head, 1, 0.12, 0.13, 0.22, fx - 0.04, hy - 0.06, 0, 8);
  else lampBlob(head, 1, 0.14, 0.2, 0.2, hx + 0.1, hy - 0.02, 0, 10);
  if (!lite) for (const s of [1, -1]) lampBlob(head, 3, 0.04, 0.05, 0.05, hx + 0.02, hy - 0.08, s * 0.16, 5);
  lampBox(tail, 0, 0.03, 0.06, 0.18, cowlTip + 0.03, seatY + 0.07, 0);
  lampBox(tail, 1, 0.03, 0.04, 0.05, cowlTip + 0.05, seatY + 0.03, 0.1);
  lampBox(tail, 1, 0.03, 0.04, 0.05, cowlTip + 0.05, seatY + 0.03, -0.1);

  // Glass: the sport bike's screen, and the contact shadow.
  if (sport) {
    glass.geo(new THREE.BoxGeometry(0.03, 0.16, 0.22), 0x9fb9c8, CLS.GLASS, place(fx - 0.2, hy + 0.14, 0, 0, 0, -0.9));
  }
  contactShadow(glass, spec, lite);
  return { body: acc.build(), glass: shadowLift(glass.build()), lamps: joinLamps(head, tail) };
}

// A soft ellipse under the bike and a patch under each tire, drawn by the
// glass material (class SHADOW, u = opacity), as the cars' (carbody.js).
function contactShadow(acc, spec, lite) {
  const hl = spec.length / 2 + 0.02, hw = spec.width / 2 * 0.62;
  const N = lite ? 8 : 12;
  const rings = [[0.55, 0.55], [0.93, 0.7], [1.0, 0.45], [1.0, 0]];
  const pad = [0, 0, 0, 0.18];
  const col = lin(0);
  const P2 = [];
  for (let k = 0; k <= N; k++) {
    const a = (k / N) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    P2.push(rings.map(([s, o], r) => [ca * (hl * s + pad[r]), sa * (hw * s + pad[r]), o]));
  }
  const ids = P2.map((row) => row.map(([x, z, a]) => acc.vert(x, 0.02, z, 0, 1, 0, col, CLS.SHADOW, a, 0)));
  const c = acc.vert(0, 0.02, 0, 0, 1, 0, col, CLS.SHADOW, 0.55, 0);
  for (let k = 0; k < N; k++) {
    acc.tri(c, ids[k + 1][0], ids[k][0]);
    for (let r = 0; r < rings.length - 1; r++) {
      acc.tri(ids[k][r], ids[k + 1][r], ids[k + 1][r + 1]);
      acc.tri(ids[k][r], ids[k + 1][r + 1], ids[k][r + 1]);
    }
  }
}
// The shadow's clearance channel (carbody.js shadowLift): one relative morph
// target lifting every SHADOW vertex 1 m, so the glass keeps the car shader.
function shadowLift(g) {
  const K = g.attributes.aCls, n = K.count;
  const d = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) if (K.getX(i) === CLS.SHADOW) d[i * 3 + 1] = 1;
  g.morphAttributes.position = [new THREE.Float32BufferAttribute(d, 3)];
  g.morphTargetsRelative = true;
  return g;
}
// Head and tail lamps in one geometry: the front half of the lamp atlas and
// the rear half (u halved / offset), the crumple targets as the cars'.
function joinLamps(head, tail) {
  const acc = new Acc();
  const add = (src, off) => {
    const base = acc.count;
    for (let i = 0; i < src.count; i++) {
      acc.vert(src.p[i * 3], src.p[i * 3 + 1], src.p[i * 3 + 2], src.n[i * 3], src.n[i * 3 + 1], src.n[i * 3 + 2],
        [src.c[i * 3], src.c[i * 3 + 1], src.c[i * 3 + 2]], src.k[i], off + src.uv[i * 2] * 0.5, src.uv[i * 2 + 1]);
    }
    for (const j of src.i) acc.i.push(base + j);
    return acc.count - base;
  };
  const nh = add(head, 0), nt = add(tail, 0.5);
  const g = acc.build();
  const n = acc.count;
  const dF = new Float32Array(n * 3), dR = new Float32Array(n * 3);
  for (let i = 0; i < nh; i++) if (acc.p[i * 3] > 0) dF[i * 3] = -0.5;
  for (let i = nh; i < nh + nt; i++) if (acc.p[i * 3] < 0) dR[i * 3] = 0.5;
  g.morphAttributes.position = [new THREE.Float32BufferAttribute(dF, 3), new THREE.Float32BufferAttribute(dR, 3)];
  g.morphTargetsRelative = true;
  return g;
}
