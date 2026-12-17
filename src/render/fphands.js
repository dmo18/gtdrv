// The driver's hands on the steering wheel (docs/DESIGN_SB.md 2.6, D1; owner
// playtest 0.58: "hands resemble boxes"). Each hand is a rounded fist lofted
// around the rim (back of the hand, knuckles, the grouped fingers wrapping
// the rim's far side), a thumb over the near side and a forearm with a
// sleeve cuff back toward the elbow. The hands ride the rim at 9 and 3
// o'clock and turn with the wheel; each forearm keeps its length and swings
// at the wrist to keep pointing back at the shoulder, so a turned wheel no
// longer swings a whole arm around the column. One mesh, one draw, about 320 triangles, unlit with the light
// baked into the vertex colors (no textures, no extra shader program).
// The vertices move only when the wheel angle changes.
import * as THREE from 'three';

const SKIN = 0xc68e62;
const DEG = Math.PI / 180;
const CABIN_SHADE = 0.55; // cabin light share, as the interior's SHADE

// The hands are unlit, and their material skips the renderer's tone curve
// (toneMapped: false), so they share the shader program of the game's other
// plain vertex colored things: with the curve on they were a program of their
// own, compiled on the first look through the Cockpit view (58 to 61 with
// the cabin's two; the budget is 60). The look stays: the curve is applied
// here, once, to the two colors (render/graphics.js CustomToneMapping: ACES
// filmic at the day's exposure, then the grade), in linear color.
const EXPOSURE = 1.1;
const fit = (v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
export function graded(col) {
  const k = EXPOSURE / 0.6, r0 = col.r * k, g0 = col.g * k, b0 = col.b * k;
  const r1 = fit(0.59719 * r0 + 0.35458 * g0 + 0.04823 * b0);
  const g1 = fit(0.076 * r0 + 0.90834 * g0 + 0.01566 * b0);
  const b1 = fit(0.0284 * r0 + 0.13383 * g0 + 0.83777 * b0);
  const sat = (v) => Math.min(1, Math.max(0, v));
  let r = sat(1.60475 * r1 - 0.53108 * g1 - 0.07367 * b1);
  let g = sat(-0.10208 * r1 + 1.10813 * g1 - 0.00605 * b1);
  let b = sat(-0.00327 * r1 - 0.07276 * g1 + 1.07602 * b1);
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  r = Math.max(0, mix(l, r, 1.15)); g = Math.max(0, mix(l, g, 1.15)); b = Math.max(0, mix(l, b, 1.15));
  const cool = smooth(0, 0.05, l), warm = smooth(0.04, 0.55, l);
  r *= mix(mix(0.95, 1, cool), 1.07, warm);
  g *= mix(mix(0.985, 1, cool), 1.01, warm);
  b *= mix(mix(1.07, 1, cool), 0.9, warm);
  return col.setRGB(sat(r), sat(g), sat(b));
}

// Light over the driver's shoulder in the wheel's frame (+y up, +z toward the driver).
const LX = 0.25, LY = 0.8, LZ = 0.55, LL = Math.hypot(LX, LY, LZ);
const lightK = (nx, ny, nz) => 0.5 + 0.7 * Math.max(0, (nx * LX + ny * LY + nz * LZ) / LL);
// Elbow from the grip in the car's frame, m: outward, down, back toward the
// driver; turned into the wheel's frame by the column tilt (a bus wheel lies
// nearly flat, so its forearms run along the wheel face, not up from it).
const ELBOW = { out: 0.07, down: 0.04, back: 0.3 };

/**
 * Builds the hands for a wheel of `radius` (rim tube `rimR`, column `tilt`
 * radians from upright), in the
 * wheel mount's frame (rim in the xy plane, +z toward the driver). Returns
 * { group, tris, setWheel(deg), left: [first, count] } (left: the left
 * hand's vertex range without the forearm, for the lab checks).
 */
export function buildHands(radius, rimR, sleeveHex = 0xff5e5b, tilt = 22 * DEG) {
  const group = new THREE.Group();
  group.name = 'rw-hands';
  const skinC = new THREE.Color(SKIN).multiplyScalar(CABIN_SHADE), sleeveC = new THREE.Color(sleeveHex).multiplyScalar(CABIN_SHADE);
  const tmp = new THREE.Color();
  const pos = [], col = [], idx = [], wgt = [], arms = [];
  const r = rimR;
  let left = [0, 0];
  const vert = (p, n, base, w, k = 1) => {
    pos.push(p[0], p[1], p[2]);
    tmp.copy(base).multiplyScalar(lightK(n[0], n[1], n[2]) * k);
    graded(tmp);
    col.push(tmp.r, tmp.g, tmp.b);
    wgt.push(w);
    return pos.length / 3 - 1;
  };
  for (const side of [-1, 1]) {
    const first = pos.length / 3;
    const flip = side > 0; // the right hand's frame is mirrored: flip the winding
    const ux = side; // outward along x at 9 / 3 o'clock
    const C = [ux * radius, 0, 0];
    // Grip frame -> wheel frame: X up the rim, Y outward, Z toward the driver.
    const at = (X, Y, Z) => [C[0] + Y * ux, C[1] + X, C[2] + Z];
    const dir = (X, Y, Z) => [Y * ux, X, Z];
    const face = (a, b, c) => { if (flip) idx.push(a, c, b); else idx.push(a, b, c); };
    const strip = (rings, n) => {
      for (let i = 0; i + 1 < rings.length; i++) {
        for (let j = 0; j < n; j++) {
          const a = rings[i] + j, b = rings[i] + ((j + 1) % n), c = rings[i + 1] + j, d = rings[i + 1] + ((j + 1) % n);
          face(a, c, b); face(b, c, d);
        }
      }
    };
    const cap = (ring, n, tip, last) => {
      for (let j = 0; j < n; j++) { const a = ring + j, b = ring + ((j + 1) % n); if (last) face(a, tip, b); else face(a, b, tip); }
    };
    // Fist: sections along the back of the hand, over the knuckles and
    // around the rim's far side. [Y, Z, half width along the rim, half thickness, shade].
    const rho = (deg, d) => [(r + d) * Math.cos(deg * DEG), (r + d) * Math.sin(deg * DEG)];
    const S = [
      [r + 0.046, 0.074, 0.024, 0.017, 1],
      [r + 0.034, 0.041, 0.038, 0.016, 1],
      [r + 0.021, 0.008, 0.042, 0.017, 1.08],
      [...rho(-42, 0.0115), 0.041, 0.0115, 0.96],
      [...rho(-100, 0.0105), 0.039, 0.0105, 0.85],
      [...rho(-150, 0.0095), 0.033, 0.009, 0.8],
    ];
    const NF = 8, rings = [];
    for (let i = 0; i < S.length; i++) {
      const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)];
      let ty = b[0] - a[0], tz = b[1] - a[1];
      const tl = Math.hypot(ty, tz); ty /= tl; tz /= tl;
      // Away from the rim's center: the tangent turned a quarter (outward side).
      const py = tz, pz = -ty;
      const [Y, Z, hx, ht, k] = S[i];
      rings.push(pos.length / 3);
      for (let j = 0; j < NF; j++) {
        const th = (j / NF) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
        const X = c * hx - 0.004;
        const p = at(X, Y + py * s * ht, Z + pz * s * ht);
        const nl = Math.hypot(c / hx, s / ht);
        const n = dir(c / hx / nl, (py * s) / ht / nl, (pz * s) / ht / nl);
        vert(p, n, skinC, 1, k);
      }
    }
    strip(rings, NF);
    const lastS = S[S.length - 1], tipD = 0.008, tl0 = Math.hypot(lastS[0], lastS[1]);
    const tipP = at(-0.004, lastS[0] - (lastS[1] / tl0) * tipD, lastS[1] + (lastS[0] / tl0) * tipD);
    cap(rings[rings.length - 1], NF, vert(tipP, dir(0, -lastS[1] / tl0, lastS[0] / tl0), skinC, 1, 0.8), true);
    // Thumb: from the base of the palm over the near side of the rim, up along it.
    const T = [[0.03, r + 0.03, 0.046, 0.014], [0.045, ...rho(72, 0.016), 0.0115], [0.058, ...rho(112, 0.011), 0.0088]];
    const NT = 6, tr = [];
    for (let i = 0; i < T.length; i++) {
      const a = T[Math.max(0, i - 1)], b = T[Math.min(T.length - 1, i + 1)];
      const D = norm3([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      const Q1 = norm3(cross3(D, [0, 0, 1])), Q2 = cross3(D, Q1);
      tr.push(pos.length / 3);
      for (let j = 0; j < NT; j++) {
        const th = (j / NT) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
        const nx = Q1[0] * c + Q2[0] * s, ny = Q1[1] * c + Q2[1] * s, nz = Q1[2] * c + Q2[2] * s;
        const rr = T[i][3];
        vert(at(T[i][0] + nx * rr, T[i][1] + ny * rr, T[i][2] + nz * rr), dir(nx, ny, nz), skinC, 1, 1.02);
      }
    }
    strip(tr, NT);
    const tE = T[T.length - 1], tD = norm3([tE[0] - T[1][0], tE[1] - T[1][1], tE[2] - T[1][2]]);
    cap(tr[tr.length - 1], NT, vert(at(tE[0] + tD[0] * 0.009, tE[1] + tD[1] * 0.009, tE[2] + tD[2] * 0.009), dir(...tD), skinC, 1), true);
    if (side < 0) left = [first, pos.length / 3 - first];
    // Forearm: wrist, cuff (skin, then a sleeve step), elbow. It keeps its
    // length and swings at the wrist to keep pointing at the shoulder, a
    // fixed point behind the elbow (vertex weight -1 left, -2 right).
    const W = at(-0.004, S[0][0] + 0.004, S[0][1] + 0.004);
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    const E = at(-ELBOW.back * st - ELBOW.down * ct, S[0][0] + ELBOW.out, S[0][1] + ELBOW.back * ct - ELBOW.down * st);
    const D = norm3([E[0] - W[0], E[1] - W[1], E[2] - W[2]]);
    const Q1 = norm3(sub3([0, 1, 0], D, D[1])), Q2 = cross3(D, Q1);
    const len = Math.hypot(E[0] - W[0], E[1] - W[1], E[2] - W[2]);
    const aw = side < 0 ? -1 : -2;
    arms.push(W[0], W[1], W[2], W[0] + D[0] * (len + 0.28), W[1] + D[1] * (len + 0.28), W[2] + D[2] * (len + 0.28));
    // The sleeve runs on past the elbow toward the shoulder and bends down
    // (car frame) at its end, so a raised arm at full lock leaves the frame
    // below the view instead of ending in mid-air; the end stays farther
    // than the near plane (test/firstview.test.js).
    const END = len + 0.25, DROP = 0.15, dX = -DROP * ct, dZ = -DROP * st;
    const F = [[0, 0.019, 0.023, skinC, aw], [0.06, 0.022, 0.026, skinC, aw], [0.06, 0.033, 0.037, sleeveC, aw], [END, 0.041, 0.046, sleeveC, aw]];
    const NA = 7, fr = [];
    for (const [d, a1, a2, base, w] of F) {
      fr.push(pos.length / 3);
      for (let j = 0; j < NA; j++) {
        const th = (j / NA) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
        const nl = Math.hypot(c / a1, s / a2);
        const n = [(Q1[0] * c) / a1 / nl + (Q2[0] * s) / a2 / nl, (Q1[1] * c) / a1 / nl + (Q2[1] * s) / a2 / nl, (Q1[2] * c) / a1 / nl + (Q2[2] * s) / a2 / nl];
        const dy = d === END ? dX : 0, dz = d === END ? dZ : 0; // wheel frame: grip X is +y
        vert([W[0] + D[0] * d + Q1[0] * c * a1 + Q2[0] * s * a2, W[1] + D[1] * d + Q1[1] * c * a1 + Q2[1] * s * a2 + dy, W[2] + D[2] * d + Q1[2] * c * a1 + Q2[2] * s * a2 + dz], n, base, w);
      }
    }
    // The arm's frame (D, Q1, Q2) has the same handedness on both sides.
    for (let i = 0; i + 1 < fr.length; i++) {
      for (let j = 0; j < NA; j++) {
        const a = fr[i] + j, b = fr[i] + ((j + 1) % NA), c = fr[i + 1] + j, d = fr[i + 1] + ((j + 1) % NA);
        idx.push(a, b, c, b, d, c);
      }
    }
    // Close the elbow end (it comes into view with the wheel turned).
    const eR = fr[fr.length - 1], eC = vert([W[0] + D[0] * END, W[1] + D[1] * END + dX, W[2] + D[2] * END + dZ], D, sleeveC, aw, 0.8);
    for (let j = 0; j < NA; j++) idx.push(eR + j, eR + ((j + 1) % NA), eC);
  }
  const rest = new Float32Array(pos);
  const weight = new Float32Array(wgt);
  const g = new THREE.BufferGeometry();
  const pa = new THREE.BufferAttribute(new Float32Array(pos), 3);
  pa.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', pa);
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  mesh.name = 'rw-hands-mesh';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  group.add(mesh);
  let shown = 0;
  // Turn the hands with the wheel (degrees, clockwise as the driver sees
  // it, like the spinner's -z rotation); the forearms bend toward the elbows.
  const arm = new Float32Array(arms), rot = new Float32Array(18), wrist = new Float32Array(6); // per arm: wrist after the turn, rotation matrix
  const setWheel = (deg) => {
    if (deg === shown) return;
    shown = deg;
    const arr = pa.array, base = -deg * DEG, c = Math.cos(base), s = Math.sin(base);
    for (let k = 0; k < 2; k++) {
      // The wrist turns with the hand; the forearm turns from its rest
      // direction (wrist to shoulder) to the new one (Rodrigues).
      const o = k * 6, wx = arm[o], wy = arm[o + 1], wz = arm[o + 2], sx = arm[o + 3], sy = arm[o + 4], sz = arm[o + 5];
      const nx = wx * c - wy * s, ny = wx * s + wy * c;
      let ax = sx - wx, ay = sy - wy, az = sz - wz;
      let l = Math.hypot(ax, ay, az); ax /= l; ay /= l; az /= l;
      let bx = sx - nx, by = sy - ny, bz = sz - wz;
      l = Math.hypot(bx, by, bz); bx /= l; by /= l; bz /= l;
      let kx = ay * bz - az * by, ky = az * bx - ax * bz, kz = ax * by - ay * bx;
      const sn = Math.hypot(kx, ky, kz), cs = ax * bx + ay * by + az * bz;
      if (sn > 1e-9) { kx /= sn; ky /= sn; kz /= sn; } else { kx = 0; ky = 0; kz = 1; }
      const t = 1 - cs, r = k * 9;
      rot[r] = cs + kx * kx * t; rot[r + 1] = kx * ky * t - kz * sn; rot[r + 2] = kx * kz * t + ky * sn;
      rot[r + 3] = ky * kx * t + kz * sn; rot[r + 4] = cs + ky * ky * t; rot[r + 5] = ky * kz * t - kx * sn;
      rot[r + 6] = kz * kx * t - ky * sn; rot[r + 7] = kz * ky * t + kx * sn; rot[r + 8] = cs + kz * kz * t;
      wrist[k * 3] = nx; wrist[k * 3 + 1] = ny; wrist[k * 3 + 2] = wz;
    }
    for (let i = 0, n = weight.length; i < n; i++) {
      const x = rest[i * 3], y = rest[i * 3 + 1];
      if (weight[i] > 0) {
        arr[i * 3] = x * c - y * s;
        arr[i * 3 + 1] = x * s + y * c;
        continue;
      }
      const k = weight[i] < -1.5 ? 1 : 0, o = k * 6, r = k * 9;
      const vx = x - arm[o], vy = y - arm[o + 1], vz = rest[i * 3 + 2] - arm[o + 2];
      arr[i * 3] = wrist[k * 3] + rot[r] * vx + rot[r + 1] * vy + rot[r + 2] * vz;
      arr[i * 3 + 1] = wrist[k * 3 + 1] + rot[r + 3] * vx + rot[r + 4] * vy + rot[r + 5] * vz;
      arr[i * 3 + 2] = wrist[k * 3 + 2] + rot[r + 6] * vx + rot[r + 7] * vy + rot[r + 8] * vz;
    }
    pa.needsUpdate = true;
  };
  return { group, mesh, tris: idx.length / 3, setWheel, left };
}

function norm3(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
function cross3(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function sub3(a, d, k) { return [a[0] - d[0] * k, a[1] - d[1] * k, a[2] - d[2] * k]; }
