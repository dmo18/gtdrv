// The far crowd (docs/DESIGN_SB.md B2): every person past the near ring is
// drawn in one call. Each is the same smooth skinned figure as the near
// body: the near body's own builder at its coarsest level
// (render/personbody.js, `crowd`), copied once per place in the crowd into
// one skinned mesh that draws with the near bodies' own material, so the
// crowd costs no shader program of its own. One skeleton holds eleven bone
// matrices per person, posed with the near body's own code (personmesh.js
// poseBones) from the same clip pose, so a person who crosses the ring
// keeps their build, clothes and movement. A place's colors and hair piece
// are written only when another look moves into it (a copy of a table kept
// on the look). No allocation per frame: one scratch rig, numbers copied.
import * as THREE from 'three';
import { buildPerson, PERSON_COLOR_GAIN, HEAD_SCALE, HEAD_DROP, HIP_Y, SHOULDER_Y, NECK_Y, KNEE_DY, ELBOW_DY, LEG_Z, armZ } from './personbody.js';
import { poseBones, resolveLook, personMaterial } from './personmesh.js';

// A page that starts on the Low setting (main.js) asked for coarser parts
// when the crowd was made of spheres; the shared figure is one mesh for
// every setting (under the same 500 triangles a person), so this only records it.
let coarse = false;
export function setCrowdDetail(low) {
  coarse = !!low;
}
export const crowdDetailLow = () => coarse;

// ---- regions of the figure ---------------------------------------------------------
const BONES = 11;
// Regions of the figure, each one color of the look.
const R_CHEST = 0, R_BELLY = 1, R_PELVIS = 2, R_THIGH = 3, R_SHIN = 4, R_SHOE = 5, R_UPARM = 6, R_FOREARM = 7, R_HAND = 8, R_HEAD = 9, R_HAIR = 10, R_SHOULDERS = 11;
/** Region names to their number (the figure's `region` of a vertex). */
export const CROWD_REGION = { chest: R_CHEST, belly: R_BELLY, pelvis: R_PELVIS, thigh: R_THIGH, shin: R_SHIN, shoe: R_SHOE, upperArm: R_UPARM, forearm: R_FOREARM, hand: R_HAND, head: R_HEAD, hair: R_HAIR, shoulders: R_SHOULDERS };
const REGIONS = 12, R_HAIRPIECE = 12; // the hair piece takes R_HAIR's color
/** Bones a person takes in the crowd's skeleton. */
export const CROWD_BONES = BONES;

// The hair piece by kind, six numbers each: center forward and up of the
// head's center, tilt, radii forward, up and sideways (the head is about
// 0.098 x 0.12 x 0.082). One rounded shape stands for hair to the hairline,
// long hair, a bun, an afro, a cap with its peak or a sun hat's brim.
const HAIR_SHORT = 0, HAIR_LONG = 1, HAIR_CAP = 2, HAIR_SUNHAT = 3, HAIR_BUN = 4, HAIR_AFRO = 5, HAIR_KINDS = 6;
const HAIR = new Float64Array([
  -0.008, 0.062, -0.12, 0.104, 0.072, 0.09, // short, bald (skin colored), a beanie
  -0.03, 0.012, -0.1, 0.098, 0.135, 0.097, // long: down the back of the head to the shoulders
  0.03, 0.07, 0.06, 0.135, 0.06, 0.09, // cap: the crown and its peak forward
  0, 0.072, 0, 0.175, 0.04, 0.165, // sun hat: a wide brim
  -0.03, 0.07, -0.3, 0.115, 0.075, 0.09, // bun, ponytail: gathered behind the crown
  -0.012, 0.06, -0.1, 0.122, 0.1, 0.112, // afro: a full round of hair
]);
const HEAD_X = 0.012, HEAD_Y = HIP_Y + NECK_Y + 0.178; // the head's center in the rest pose (personbody.js HEAD)

// A look's region colors (linear) and hair kind, cached on the look object.
const TMP = new THREE.Color();
function paletteOf(L) {
  if (L.crowdPal) return L.crowdPal;
  const c = new Float32Array(REGIONS * 3);
  const put = (i, hex) => {
    TMP.setHex(hex);
    c[i * 3] = TMP.r; c[i * 3 + 1] = TMP.g; c[i * 3 + 2] = TMP.b;
  };
  const o = L.outfit;
  const bareTop = o === 'swim' || o === 'bikini';
  const bareArms = bareTop || o === 'tank' || o === 'sundress';
  const longSleeve = o !== 'tee' && !bareArms;
  put(R_SHOULDERS, bareTop ? L.skin : L.shirt);
  put(R_CHEST, o === 'swim' ? L.skin : L.shirt); // a two-piece: its top is the band of the chest
  put(R_BELLY, bareTop ? L.skin : L.shirt);
  put(R_PELVIS, o === 'sundress' ? L.shirt : L.trousers);
  put(R_THIGH, o === 'sundress' ? L.shirt : o === 'bikini' || L.legs === 'bare' ? L.skin : L.trousers);
  put(R_SHIN, L.legs === 'long' ? L.trousers : L.skin);
  put(R_SHOE, L.shoeStyle === 'sandal' ? L.skin : L.shoes);
  put(R_UPARM, bareArms ? L.skin : L.shirt);
  put(R_FOREARM, longSleeve ? L.shirt : L.skin);
  put(R_HAND, L.skin);
  put(R_HEAD, L.skin);
  const hs = L.hairStyle;
  put(R_HAIR, hs === 'cap' || hs === 'beanie' || hs === 'sunhat' ? L.hat : hs === 'bald' ? L.skin : L.hair);
  L.crowdHair = hs === 'long' ? HAIR_LONG : hs === 'cap' ? HAIR_CAP : hs === 'sunhat' ? HAIR_SUNHAT : hs === 'bun' || hs === 'pony' ? HAIR_BUN : hs === 'afro' ? HAIR_AFRO : HAIR_SHORT;
  L.crowdPal = c;
  return c;
}

// ---- the shared figure ----------------------------------------------------------------
// Built once from a look in five marker colors, long sleeves and trousers:
// a vertex's marker and bone say which region of the body it belongs to,
// its brightness is the builder's own baked shade (creases, inner limbs).
/** Triangles of the shared figure (the body and its hair piece). */
export let CROWD_TRIANGLES = 0;
let FIGURE = null;
function figure() {
  if (FIGURE) return FIGURE;
  const g = buildPerson(resolveLook({ outfit: 'long', legs: 'long', hairStyle: 'short', build: 0.5, skin: 0xff0000, shirt: 0x00ff00, trousers: 0x0000ff, hair: 0xffff00, shoes: 0x00ffff }), true, true);
  const pos = g.attributes.position, nor = g.attributes.normal, col = g.attributes.color, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const n = pos.count;
  const region = new Float32Array(n), shade = new Float32Array(n), hairShell = new Uint8Array(n);
  for (let v = 0; v < n; v++) {
    const r = col.getX(v) * 2, gg = col.getY(v) * 2, b = col.getZ(v) * 2; // stored at half value
    const m = Math.max(r, gg, b), lo = m * 0.35;
    const skin = r > lo && gg <= lo && b <= lo, hair = r > lo && gg > lo && b <= lo, shoe = r <= lo && gg > lo && b > lo, shirt = gg > lo && r <= lo && b <= lo;
    const bone = sw.getY(v) > 0.5 ? si.getY(v) : si.getX(v), y = pos.getY(v); // the bone that carries it most
    let reg;
    if (bone === 2 || ((bone === 0 || bone === 1) && skin)) reg = R_HEAD; // the head and the neck
    else if (bone <= 1) reg = !shirt ? R_PELVIS : y >= 1.33 ? R_SHOULDERS : y >= 1.2 ? R_CHEST : R_BELLY;
    else if (bone === 3 || bone === 5) reg = R_THIGH;
    else if (bone === 4 || bone === 6) reg = shoe ? R_SHOE : R_SHIN;
    else if (bone === 7 || bone === 9) reg = y > SHOULDER_Y - 0.15 ? R_UPARM : R_FOREARM;
    else reg = skin ? R_HAND : R_FOREARM;
    if (bone === 2 && hair) hairShell[v] = 1; // the builder's own hair: the hair piece stands in for it
    region[v] = reg;
    shade[v] = Math.max(0.8, Math.min(1.15, m)); // (not the deep crease under a hem: at this size it would be a dark belt)
  }
  // One region per triangle (one corner's), so a hem or a sleeve end is a clean
  // line instead of a fade: the corners are not shared between triangles.
  const hp = new THREE.SphereGeometry(1, 6, 4);
  const src = g.index.array, hi = hp.index.array;
  let tris = hi.length / 3;
  for (let t = 0; t < src.length; t += 3) if (!(hairShell[src[t]] || hairShell[src[t + 1]] || hairShell[src[t + 2]])) tris++;
  const N = tris * 3;
  const P = new Float32Array(N * 3), Nn = new Float32Array(N * 3), A = new Float32Array(N * 4), C = new Float32Array(N);
  let k = 0;
  for (let t = 0; t < src.length; t += 3) {
    const a = src[t], b = src[t + 1], c = src[t + 2];
    if (hairShell[a] || hairShell[b] || hairShell[c]) continue;
    // (The trunk goes by its highest corner: a shirt reaches down to its hem.)
    const up = region[a] <= R_PELVIS || region[a] === R_SHOULDERS ? -1 : 1;
    let low = a;
    if (pos.getY(b) * up < pos.getY(low) * up) low = b;
    if (pos.getY(c) * up < pos.getY(low) * up) low = c;
    for (let e = 0; e < 3; e++, k++) {
      const v = src[t + e];
      P[k * 3] = pos.getX(v); P[k * 3 + 1] = pos.getY(v); P[k * 3 + 2] = pos.getZ(v);
      Nn[k * 3] = nor.getX(v); Nn[k * 3 + 1] = nor.getY(v); Nn[k * 3 + 2] = nor.getZ(v);
      A[k * 4] = si.getX(v); A[k * 4 + 1] = si.getY(v); A[k * 4 + 2] = sw.getY(v); A[k * 4 + 3] = region[low];
      C[k] = shade[v];
    }
  }
  // The hair piece: its corners come last, all on the head bone; one table of
  // places and normals per kind (the round shape stretched, tilted and set on
  // the head, then scaled with the head as the near body's is).
  const body = k, HV = hi.length;
  const hpos = hp.attributes.position, hnor = hp.attributes.normal;
  const hairP = [], hairN = [];
  for (let kind = 0; kind < HAIR_KINDS; kind++) {
    const h = kind * 6, cs = Math.cos(HAIR[h + 2]), sn = Math.sin(HAIR[h + 2]);
    const hp3 = new Float32Array(HV * 3), hn3 = new Int16Array(HV * 3);
    for (let t = 0; t < HV; t++) {
      const v = hi[t];
      const qx = hpos.getX(v) * HAIR[h + 3], qy = hpos.getY(v) * HAIR[h + 4], qz = hpos.getZ(v) * HAIR[h + 5];
      const y = HEAD_Y + HAIR[h + 1] + qx * sn + qy * cs;
      hp3[t * 3] = (HEAD_X + HAIR[h] + qx * cs - qy * sn) * HEAD_SCALE;
      hp3[t * 3 + 1] = (y - (HIP_Y + NECK_Y)) * HEAD_SCALE + (HIP_Y + NECK_Y - HEAD_DROP);
      hp3[t * 3 + 2] = qz * HEAD_SCALE;
      const nx = hnor.getX(v), ny = hnor.getY(v);
      hn3[t * 3] = Math.round((nx * cs - ny * sn) * 32767);
      hn3[t * 3 + 1] = Math.round((nx * sn + ny * cs) * 32767);
      hn3[t * 3 + 2] = Math.round(hnor.getZ(v) * 32767);
    }
    hairP.push(hp3);
    hairN.push(hn3);
  }
  for (let t = 0; t < HV; t++, k++) {
    P[k * 3] = hairP[0][t * 3]; P[k * 3 + 1] = hairP[0][t * 3 + 1]; P[k * 3 + 2] = hairP[0][t * 3 + 2];
    Nn[k * 3] = hairN[0][t * 3] / 32767; Nn[k * 3 + 1] = hairN[0][t * 3 + 1] / 32767; Nn[k * 3 + 2] = hairN[0][t * 3 + 2] / 32767;
    A[k * 4] = 2; A[k * 4 + 3] = R_HAIRPIECE;
    C[k] = 1;
  }
  hp.dispose();
  g.dispose();
  CROWD_TRIANGLES = tris;
  FIGURE = { P, Nn, A, C, V: N, body, hairP, hairN };
  return FIGURE;
}

/**
 * The shared figure's corners: `count` of them, three per triangle, the hair
 * piece's from `hair` on; `region(v)` is a corner's region (the hair piece's
 * is CROWD_REGION.hair), `bone(v)`, `bone2(v)` and `weight2(v)` its skinning.
 */
export function crowdFigure() {
  const F = figure();
  return {
    count: F.V,
    hair: F.body,
    region: (v) => (F.A[v * 4 + 3] > REGIONS - 0.5 ? R_HAIR : F.A[v * 4 + 3]),
    bone: (v) => F.A[v * 4],
    bone2: (v) => F.A[v * 4 + 1],
    weight2: (v) => F.A[v * 4 + 2],
  };
}

// A look's colors on every corner of the figure, as the color attribute
// stores them (the material's gain brings them back), cached on the look.
function colorsOf(L) {
  if (L.crowdCol) return L.crowdCol;
  const F = figure(), pal = paletteOf(L), c = new Uint16Array(F.V * 3), s = 65535 / PERSON_COLOR_GAIN;
  for (let v = 0; v < F.V; v++) {
    const r = F.A[v * 4 + 3], p = (r > REGIONS - 0.5 ? R_HAIR : r) * 3, sh = F.C[v] * s;
    c[v * 3] = Math.min(65535, Math.round(pal[p] * sh));
    c[v * 3 + 1] = Math.min(65535, Math.round(pal[p + 1] * sh));
    c[v * 3 + 2] = Math.min(65535, Math.round(pal[p + 2] * sh));
  }
  L.crowdCol = c;
  return c;
}

// The rig the poses are worked out on: the near body's bones (personmesh.js createPersonMesh).
function makeRig() {
  const root = new THREE.Group();
  const mk = (parent, x, y, z) => {
    const b = new THREE.Bone();
    b.position.set(x, y, z);
    if (parent) parent.add(b);
    return b;
  };
  const az = armZ(0.5);
  const body = mk(null, 0, 0, 0);
  const torso = mk(body, 0, HIP_Y, 0);
  const head = mk(torso, 0, NECK_Y, 0);
  const legL = mk(body, 0, HIP_Y, -LEG_Z);
  const kneeL = mk(legL, 0, KNEE_DY, 0);
  const legR = mk(body, 0, HIP_Y, LEG_Z);
  const kneeR = mk(legR, 0, KNEE_DY, 0);
  const armL = mk(body, 0, SHOULDER_Y, -az);
  const elbowL = mk(armL, 0, ELBOW_DY, 0);
  const armR = mk(body, 0, SHOULDER_Y, az);
  const elbowR = mk(armR, 0, ELBOW_DY, 0);
  root.add(body);
  root.rotation.order = 'YXZ';
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton([body, torso, head, legL, kneeL, legR, kneeR, armL, elbowL, armR, elbowR]);
  return { root, skeleton, P: { body, torso, head, legL, legR, armL, armR, kneeL, kneeR, elbowL, elbowR, az } };
}

export function createCrowd(maxPeople = 48) {
  const F = figure();
  const V = F.V, HV = V - F.body, N = V * maxPeople;
  const pos = new Float32Array(N * 3), nor = new Int16Array(N * 3), col = new Uint16Array(N * 3), si = new Uint16Array(N * 4), sw = new Uint8Array(N * 4);
  for (let p = 0; p < maxPeople; p++) {
    pos.set(F.P, p * V * 3);
    for (let v = 0; v < V; v++) {
      const k = p * V + v, w = Math.round(F.A[v * 4 + 2] * 255);
      nor[k * 3] = Math.round(F.Nn[v * 3] * 32767); nor[k * 3 + 1] = Math.round(F.Nn[v * 3 + 1] * 32767); nor[k * 3 + 2] = Math.round(F.Nn[v * 3 + 2] * 32767);
      si[k * 4] = p * BONES + F.A[v * 4]; si[k * 4 + 1] = p * BONES + F.A[v * 4 + 1];
      si[k * 4 + 2] = si[k * 4 + 3] = p * BONES;
      sw[k * 4] = 255 - w; sw[k * 4 + 1] = w;
    }
  }
  const geo = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(pos, 3), aNor = new THREE.BufferAttribute(nor, 3, true), aCol = new THREE.BufferAttribute(col, 3, true);
  geo.setAttribute('position', aPos);
  geo.setAttribute('normal', aNor);
  geo.setAttribute('color', aCol);
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
  geo.setDrawRange(0, 0);
  // One skeleton for everybody: its matrices are written here, person by
  // person, from the scratch rig (there are no bones in the scene to read).
  const still = new THREE.Bone();
  const skeleton = new THREE.Skeleton(new Array(maxPeople * BONES).fill(still));
  skeleton.update = () => {};
  skeleton.computeBoneTexture(); // (it moves the matrices into the texture's own array)
  const bones = skeleton.boneMatrices;
  const mesh = new THREE.SkinnedMesh(geo, personMaterial());
  mesh.bind(skeleton, mesh.matrixWorld);
  mesh.frustumCulled = false; // the crowd is all around the camera
  mesh.castShadow = false;
  mesh.visible = false;
  const rig = makeRig();
  const lookAt = new Array(maxPeople).fill(null), hairAt = new Int8Array(maxPeople).fill(HAIR_SHORT);
  let people = 0, dirtyCol = false, dirtyHair = false;
  const mark = (attr, start, count) => {
    // (A page that is not drawing lets the list grow: then the whole attribute goes up.)
    if (attr.updateRanges.length > maxPeople) attr.clearUpdateRanges();
    else attr.addUpdateRange(start, count);
  };

  return {
    mesh,
    /** The skeleton's matrices: sixteen numbers a bone, CROWD_BONES bones a person. */
    bones,
    get people() { return people; },
    begin() {
      people = 0;
    },
    /** One person at (x, y, z) facing `heading`, in pose `o`, with resolved look `L`. */
    add(x, y, z, heading, o, L) {
      if (people >= maxPeople) return false;
      const R = rig.P, root = rig.root;
      root.position.set(x, y, z);
      root.rotation.y = -heading;
      root.scale.set(L.girth || 1, L.height || 1, L.girth || 1);
      // The look's own shoulder width (the figure's is a middle build's).
      R.az = armZ(L.build);
      R.armL.position.z = -R.az;
      R.armR.position.z = R.az;
      poseBones(R, o, false);
      root.updateMatrixWorld(true);
      rig.skeleton.update();
      bones.set(rig.skeleton.boneMatrices, people * BONES * 16);
      if (lookAt[people] !== L) {
        lookAt[people] = L;
        col.set(colorsOf(L), people * V * 3);
        mark(aCol, people * V * 3, V * 3);
        dirtyCol = true;
        const kind = L.crowdHair;
        if (hairAt[people] !== kind) {
          hairAt[people] = kind;
          const at = (people * V + F.body) * 3;
          pos.set(F.hairP[kind], at);
          nor.set(F.hairN[kind], at);
          mark(aPos, at, HV * 3);
          mark(aNor, at, HV * 3);
          dirtyHair = true;
        }
      }
      people++;
      return true;
    },
    end() {
      geo.setDrawRange(0, people * V);
      mesh.visible = people > 0;
      if (people > 0) skeleton.boneTexture.needsUpdate = true;
      if (dirtyCol) aCol.needsUpdate = true;
      if (dirtyHair) aPos.needsUpdate = aNor.needsUpdate = true;
      dirtyCol = dirtyHair = false;
    },
    dispose() {
      geo.dispose();
      skeleton.dispose();
    },
  };
}
