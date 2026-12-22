// The far crowd (docs/DESIGN_SB.md B2): every person past the near ring is
// drawn from one InstancedMesh, so forty people cost one draw call. A figure
// is thirteen stretched low spheres (chest, head, hair or hat, two thighs that
// reach up into the hips, shins, feet, upper arms and forearms), 36 triangles each, posed from the same
// clip pose as the skinned body (core/pedanim.js). No allocation per frame:
// matrices and colors are written straight into the instance buffers.
import * as THREE from 'three';
import { HIP_Y, SHOULDER_Y, KNEE_DY, ELBOW_DY, LEG_Z, armZ } from './personbody.js';

export const CROWD_PARTS = 13;
export const CROWD_PART_TRIANGLES = 36;
// A page that starts on the Low setting (main.js) makes the far crowd from
// coarser spheres: 20 triangles a part (A2: 120k triangles).
export const CROWD_PART_TRIANGLES_LOW = 20;
let coarse = false;
export function setCrowdDetail(low) {
  coarse = !!low;
}

// Linear colors of a look, cached on the look object:
// shirt, legs upper, legs lower, skin, hair, shoes, arm upper, arm lower.
const TMP = new THREE.Color();
function colorsOf(L) {
  if (L.crowdCols) return L.crowdCols;
  const c = new Float32Array(24);
  const put = (i, hex) => {
    TMP.setHex(hex);
    c[i * 3] = TMP.r; c[i * 3 + 1] = TMP.g; c[i * 3 + 2] = TMP.b;
  };
  const o = L.outfit;
  const bare = o === 'tank' || o === 'sundress' || o === 'swim' || o === 'bikini';
  const longSleeve = o !== 'tee' && !bare;
  // Swimwear: the chest is skin (a two-piece reads as its top color, the
  // way it catches the eye from afar).
  put(0, o === 'swim' ? L.skin : L.shirt);
  put(1, L.legs === 'bare' ? L.skin : L.trousers);
  put(2, L.legs === 'long' ? L.trousers : L.skin);
  put(3, L.skin);
  put(4, L.hairStyle === 'cap' || L.hairStyle === 'beanie' || L.hairStyle === 'sunhat' ? L.hat : L.hairStyle === 'bald' ? L.skin : L.hair);
  put(5, L.shoeStyle === 'sandal' ? L.skin : L.shoes);
  put(6, bare ? L.skin : L.shirt);
  put(7, longSleeve ? L.shirt : L.skin);
  // Phone-scale readability (QA 0.48.4): a top and bottom of about the same
  // lightness read as one blob from afar, so the legs step away from the
  // shirt (darker under a light top, lighter under a dark one).
  const lum = (i) => c[i * 3] * 0.2126 + c[i * 3 + 1] * 0.7152 + c[i * 3 + 2] * 0.0722;
  const top = lum(0), legs = lum(1);
  if (Math.abs(top - legs) < 0.08 && L.legs !== 'bare' && o !== 'sundress' && o !== 'swim') {
    const k = top > 0.12 ? 0.45 : 2.4;
    for (let i = 1; i <= 2; i++) {
      if (i === 2 && L.legs !== 'long') continue;
      for (let j = 0; j < 3; j++) c[i * 3 + j] = Math.min(1, c[i * 3 + j] * k + (k > 1 ? 0.02 : 0));
    }
  }
  const hsT = L.hairStyle;
  L.crowdHair = hsT === 'long' ? HAIR_LONG : hsT === 'cap' ? HAIR_CAP : hsT === 'sunhat' ? HAIR_SUNHAT : hsT === 'bun' || hsT === 'pony' ? HAIR_BUN : hsT === 'afro' ? HAIR_AFRO : HAIR_SHORT;
  L.crowdTwo = o === 'bikini' ? 1 : o === 'sundress' ? 2 : 0;
  L.crowdCols = c;
  return c;
}

const THIGH = -KNEE_DY, SHIN = 0.4, UPPER = -ELBOW_DY, FORE = 0.32;
const TORSO_UP = SHOULDER_Y - HIP_Y;
// The chest's center above the hip joint and its half height: it spans the
// shirt's hem (0.06 over the hips) to the base of the neck. The thighs reach
// HIP_UP past the hip joint and stand in for the hips.
const CHEST_D = 0.33, CHEST_RY = 0.27, HIP_UP = 0.1;
// The hair part by kind, six numbers each: center forward and up of the
// head's center (along the head's own tilt), extra tilt, radii forward, up
// and sideways. The head is 0.098 x 0.12 x 0.082.
const HAIR_SHORT = 0, HAIR_LONG = 1, HAIR_CAP = 2, HAIR_SUNHAT = 3, HAIR_BUN = 4, HAIR_AFRO = 5;
const HAIR = new Float64Array([
  -0.008, 0.062, -0.12, 0.104, 0.072, 0.09, // short, bald (skin colored) and a beanie: a cap of hair to the hairline
  -0.03, 0.012, -0.1, 0.098, 0.135, 0.097, // long: down the back of the head to the shoulders
  0.03, 0.07, 0.06, 0.135, 0.06, 0.09, // cap: the crown and its peak forward
  0, 0.072, 0, 0.175, 0.04, 0.165, // sun hat: a wide brim
  -0.03, 0.07, -0.3, 0.115, 0.075, 0.09, // bun, ponytail: the hair gathered behind the crown
  -0.012, 0.06, -0.1, 0.122, 0.1, 0.112, // afro: a full round of hair
]);

// A sphere's rings pushed out toward a rounded cylinder (same triangles): a
// stretched sphere tapers to a point at both ends, so a chest had no
// shoulders and a limb no joint; this keeps most of its width to the ends.
const PART_R = 0.25, PART_Y = 0.8; // ring radius cos^PART_R, height sin^PART_Y
function roundPart(geo) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const c = Math.hypot(x, z), sn = Math.abs(y);
    if (c < 1e-6 || sn < 1e-6) continue; // a pole or the equator: already in place
    const r = Math.pow(c, PART_R), h = Math.pow(sn, PART_Y) * Math.sign(y);
    pos.setXYZ(i, (x / c) * r, h, (z / c) * r);
    // The profile's normal: (d height, -d radius) along the ring's direction.
    const nr = PART_Y * Math.pow(sn, PART_Y - 1) * c, ny = PART_R * Math.pow(c, PART_R - 1) * sn;
    const n = Math.hypot(nr, ny);
    nor.setXYZ(i, (x / c) * nr / n, Math.sign(y) * ny / n, (z / c) * nr / n);
  }
  return geo;
}

export function createCrowd(maxPeople = 48) {
  const max = maxPeople * CROWD_PARTS;
  const geo = roundPart(coarse ? new THREE.SphereGeometry(1, 5, 3) : new THREE.SphereGeometry(1, 6, 4));
  // White vertex colors and a plain lit material with vertex colors: the same
  // shader program as the parked cars' instanced hulls (systems/parked.js), so
  // the crowd adds no program to the count.
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(1), 3));
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.InstancedMesh(geo, mat, max);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false; // the crowd is all around the camera
  mesh.castShadow = false;
  mesh.count = 0;
  const M = mesh.instanceMatrix.array, C = mesh.instanceColor.array;
  let n = 0, people = 0;
  // Per-person frame, set by add(): origin, heading terms, scales. Kept in
  // one typed array (and the limb's end beside it): a number written to a
  // closure variable is boxed, 1,000 small objects a frame for a full
  // crowd (0.17.1 glitch hunt: 14 KB of garbage a drawn frame).
  const F = new Float64Array(10);
  const OX = 0, OY = 1, OZ = 2, CH = 3, SH = 4, SY = 5, SG = 6, LX = 7, LY = 8, LA = 9;
  F[CH] = F[SY] = F[SG] = 1;
  let cols = null;

  // One stretched sphere: center (x, y, z) in the person's frame (x forward,
  // y up, z right), turned by `a` about z, radii rx (forward), ry (along the
  // limb), rz (sideways); color index `ci`.
  // (A part's numbers arrive in P, not as arguments: a call the compiler does
  // not inline boxes every number argument, and a person is 17 parts.)
  const P = new Float64Array(7);
  function part(ci) {
    if (n >= max) return;
    let x = P[0], y = P[1], z = P[2], rx = P[4], rz = P[6];
    const a = P[3], ry = P[5];
    const ca = Math.cos(a), sa = Math.sin(a);
    const ox = F[OX], oy = F[OY], oz = F[OZ], ch = F[CH], sh = F[SH], sy = F[SY], sg = F[SG];
    const o = n * 16;
    x *= sg; z *= sg; y *= sy;
    rx *= sg; rz *= sg;
    // Columns in the person's frame, then the yaw.
    const xx = ca * rx, xy = sa * rx * sy / sg;
    const yx = -sa * ry * sg, yy = ca * ry * sy;
    M[o] = xx * ch; M[o + 1] = xy; M[o + 2] = xx * sh; M[o + 3] = 0;
    M[o + 4] = yx * ch; M[o + 5] = yy; M[o + 6] = yx * sh; M[o + 7] = 0;
    M[o + 8] = -rz * sh; M[o + 9] = 0; M[o + 10] = rz * ch; M[o + 11] = 0;
    M[o + 12] = ox + x * ch - z * sh; M[o + 13] = oy + y; M[o + 14] = oz + x * sh + z * ch; M[o + 15] = 1;
    const k = n * 3, c = ci * 3;
    C[k] = cols[c]; C[k + 1] = cols[c + 1]; C[k + 2] = cols[c + 2];
    n++;
  }

  // A limb of two segments hanging from (jx, jy, jz): angle a1 at the root, a2 more at the joint.
  // (Its numbers arrive in Q, as part's do in P: root x, y, z, the two angles,
  // the two lengths and the two radii.)
  const Q = new Float64Array(10);
  function limb(c1, c2) {
    const jx = Q[0], jy = Q[1], jz = Q[2], a1 = Q[3], a2 = Q[4], l1 = Q[5], l2 = Q[6], r1 = Q[7], r2 = Q[8];
    const s1 = Math.sin(a1), c1a = Math.cos(a1);
    // `up` (Q[9]): the first segment reaches this far past its root (a thigh up into the hips).
    const up = Q[9], m1 = (l1 - up) * 0.5;
    P[0] = jx + s1 * m1; P[1] = jy - c1a * m1; P[2] = jz; P[3] = a1; P[4] = r1; P[5] = l1 * 0.56 + up * 0.5; P[6] = r1;
    part(c1);
    const kx = jx + s1 * l1, ky = jy - c1a * l1;
    const a = a1 + a2, s2 = Math.sin(a), c2a = Math.cos(a);
    P[0] = kx + s2 * l2 * 0.5; P[1] = ky - c2a * l2 * 0.5; P[2] = jz; P[3] = a; P[4] = r2; P[5] = l2 * 0.58; P[6] = r2;
    part(c2);
    F[LX] = kx + s2 * l2;
    F[LY] = ky - c2a * l2;
    F[LA] = a;
  }

  return {
    mesh,
    get people() { return people; },
    begin() {
      n = 0;
      people = 0;
    },
    /** One person at (x, y, z) facing `heading`, in pose `o`, with resolved look `L`. */
    add(x, y, z, heading, o, L) {
      if (n + CROWD_PARTS > max) return false;
      F[OX] = x; F[OY] = y; F[OZ] = z;
      F[CH] = Math.cos(heading); F[SH] = Math.sin(heading);
      // A little fuller than the near body: thin far figures broke up at phone scale.
      F[SY] = L.height || 1; F[SG] = (L.girth || 1) * 1.08;
      cols = colorsOf(L);
      const wide = 0.93 + L.build * 0.15, belly = L.belly || 0;
      const hx = o.shift, hy = HIP_Y + o.bob;
      // The chest: from the shirt's hem at the waist to the base of the neck,
      // widest under the shoulders so the arms hang from it. The hips are the
      // tops of the thighs (limb below), in the trousers' color, as up close.
      const ls = -Math.sin(o.lean), lc = Math.cos(o.lean);
      P[0] = hx + ls * CHEST_D + belly * 0.02; P[1] = hy + lc * CHEST_D; P[2] = 0; P[3] = o.lean; P[4] = 0.1 + belly * 0.05; P[5] = CHEST_RY; P[6] = 0.158 * wide + belly * 0.02;
      part(L.crowdTwo === 1 ? 3 : 0);
      const nx = hx + ls * 0.62, ny = hy + lc * 0.62;
      P[0] = nx + 0.012; P[1] = ny + 0.12; P[2] = 0; P[3] = o.lean + o.head; P[4] = 0.098; P[5] = 0.12; P[6] = 0.082;
      part(3);
      // Hair down to the hairline (or the hat that hides it): the look's
      // own shape from HAIR, so a sun hat, a cap or long hair still reads.
      const hk = L.crowdHair * 6, ha = o.lean + o.head;
      const hs = Math.sin(ha), hc = Math.cos(ha), hu = HAIR[hk + 1], hf = HAIR[hk];
      P[0] = nx + 0.012 + hc * hf - hs * hu; P[1] = ny + 0.12 + hs * hf + hc * hu; P[2] = 0; P[3] = ha + HAIR[hk + 2]; P[4] = HAIR[hk + 3]; P[5] = HAIR[hk + 4]; P[6] = HAIR[hk + 5];
      part(4);
      // Legs, then a foot on the end of each shin. A two-piece (bare feet or
      // sandals in skin color, nothing to see from afar) spends the two feet
      // on its top and bottom instead, over a chest and thighs of skin.
      const two = L.crowdTwo, lc1 = two ? 3 : 1; // 1 a two-piece, 2 a dress
      Q[0] = hx; Q[1] = hy; Q[2] = -LEG_Z; Q[3] = o.legL; Q[4] = o.kneeL; Q[5] = THIGH; Q[6] = SHIN; Q[7] = 0.086; Q[8] = 0.062; Q[9] = HIP_UP;
      limb(lc1, 2);
      if (!two) {
        P[0] = F[LX] + 0.05 * Math.cos(F[LA]); P[1] = F[LY] - 0.02; P[2] = -LEG_Z; P[3] = F[LA]; P[4] = 0.12; P[5] = 0.045; P[6] = 0.05;
        part(5);
      }
      Q[0] = hx; Q[1] = hy; Q[2] = LEG_Z; Q[3] = o.legR; Q[4] = o.kneeR; Q[5] = THIGH; Q[6] = SHIN; Q[7] = 0.086; Q[8] = 0.062; Q[9] = HIP_UP;
      limb(lc1, 2);
      if (!two) {
        P[0] = F[LX] + 0.05 * Math.cos(F[LA]); P[1] = F[LY] - 0.02; P[2] = LEG_Z; P[3] = F[LA]; P[4] = 0.12; P[5] = 0.045; P[6] = 0.05;
        part(5);
      } else if (two === 2) {
        // The skirt: from the waist to over the knee, swinging with the thighs.
        const sa = (o.legL + o.legR) * 0.5, sl = 0.13 + 0.05 * Math.abs(Math.sin(sa));
        P[0] = hx + Math.sin(sa) * sl; P[1] = hy - Math.cos(sa) * sl; P[2] = 0; P[3] = sa; P[4] = 0.125; P[5] = 0.25; P[6] = 0.185;
        part(0);
      } else {
        P[0] = hx + ls * 0.375; P[1] = hy + lc * 0.375; P[2] = 0; P[3] = o.lean; P[4] = 0.108; P[5] = 0.07; P[6] = 0.166 * wide;
        part(0);
        P[0] = hx + ls * 0.02; P[1] = hy + lc * 0.02; P[2] = 0; P[3] = o.lean * 0.5; P[4] = 0.106; P[5] = 0.075; P[6] = 0.172;
        part(1);
      }
      // Arms from the shoulders, which ride on the leaning chest.
      const az = armZ(L.build) - 0.012, sx = hx + ls * TORSO_UP, sY = hy + lc * TORSO_UP;
      Q[0] = sx; Q[1] = sY; Q[2] = -az; Q[3] = o.armL; Q[4] = o.elbowL; Q[5] = UPPER; Q[6] = FORE; Q[7] = 0.052; Q[8] = 0.042; Q[9] = 0;
      limb(6, 7);
      Q[0] = sx; Q[1] = sY; Q[2] = az; Q[3] = o.armR; Q[4] = o.elbowR; Q[5] = UPPER; Q[6] = FORE; Q[7] = 0.052; Q[8] = 0.042; Q[9] = 0;
      limb(6, 7);
      people++;
      return true;
    },
    end() {
      mesh.count = n;
      mesh.visible = n > 0;
      if (n > 0) {
        // Only the parts drawn go to the GPU (the buffer holds the whole
        // crowd's room: 1,014 parts, 78 KB a frame sent for about 300 drawn).
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, n * 16);
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.clearUpdateRanges();
        mesh.instanceColor.addUpdateRange(0, n * 3);
        mesh.instanceColor.needsUpdate = true;
      }
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
