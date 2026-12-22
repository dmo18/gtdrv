// The far crowd (docs/DESIGN_SB.md B2): every person past the near ring is
// drawn in one call. Each is the same smooth skinned figure as the near
// body: one shared mesh, built by the near body's own builder at its
// coarsest level (render/personbody.js, `crowd`), skinned in the vertex
// shader from a small float texture that holds, per person, the eleven
// bone matrices of the pose, the look's colors by body region and the
// shape of the hair or hat. The bones are posed with the near body's own
// code (personmesh.js poseBones) from the same clip pose, so a person who
// crosses the ring keeps their build, clothes and movement.
// No allocation per frame: one scratch rig, numbers written into the texture.
import * as THREE from 'three';
import { buildPerson, HEAD_SCALE, HEAD_DROP, HIP_Y, SHOULDER_Y, NECK_Y, KNEE_DY, ELBOW_DY, LEG_Z, armZ } from './personbody.js';
import { poseBones, resolveLook } from './personmesh.js';

// A page that starts on the Low setting (main.js) asked for coarser parts
// when the crowd was made of spheres; the shared figure is one mesh for
// every setting (under the same 500 triangles a person), so this only records it.
let coarse = false;
export function setCrowdDetail(low) {
  coarse = !!low;
}
export const crowdDetailLow = () => coarse;

// ---- the texture row of one person -------------------------------------------------
const BONES = 11;
const PAL0 = BONES * 3; // texel of the first region color
// Regions of the figure, each one color of the look.
const R_CHEST = 0, R_BELLY = 1, R_PELVIS = 2, R_THIGH = 3, R_SHIN = 4, R_SHOE = 5, R_UPARM = 6, R_FOREARM = 7, R_HAND = 8, R_HEAD = 9, R_HAIR = 10, R_SHOULDERS = 11;
/** Region names to their place in a person's palette (texel CROWD_PALETTE + region). */
export const CROWD_REGION = { chest: R_CHEST, belly: R_BELLY, pelvis: R_PELVIS, thigh: R_THIGH, shin: R_SHIN, shoe: R_SHOE, upperArm: R_UPARM, forearm: R_FOREARM, hand: R_HAND, head: R_HEAD, hair: R_HAIR, shoulders: R_SHOULDERS };
export const CROWD_PALETTE = PAL0, CROWD_HAIR_SHAPE = PAL0 + 12;
const REGIONS = 12, R_HAIRPIECE = 12; // the hair piece takes R_HAIR's color
const HAIR0 = PAL0 + REGIONS; // two texels: the hair piece's shape
/** Texels a person takes in the crowd's texture (its width). */
export const CROWD_TEXELS = HAIR0 + 2;

// The hair piece by kind, six numbers each: center forward and up of the
// head's center, tilt, radii forward, up and sideways (the head is about
// 0.098 x 0.12 x 0.082). One rounded shape stands for hair to the hairline,
// long hair, a bun, an afro, a cap with its peak or a sun hat's brim.
const HAIR_SHORT = 0, HAIR_LONG = 1, HAIR_CAP = 2, HAIR_SUNHAT = 3, HAIR_BUN = 4, HAIR_AFRO = 5;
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
  const P = new Float32Array(N * 3), Nn = new Float32Array(N * 3), A = new Float32Array(N * 4), C = new Float32Array(N * 3);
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
      C[k * 3] = C[k * 3 + 1] = C[k * 3 + 2] = shade[v];
    }
  }
  const hpos = hp.attributes.position, hnor = hp.attributes.normal;
  for (let t = 0; t < hi.length; t++, k++) {
    const v = hi[t];
    P[k * 3] = hpos.getX(v); P[k * 3 + 1] = hpos.getY(v); P[k * 3 + 2] = hpos.getZ(v);
    Nn[k * 3] = hnor.getX(v); Nn[k * 3 + 1] = hnor.getY(v); Nn[k * 3 + 2] = hnor.getZ(v);
    A[k * 4] = 2; A[k * 4 + 3] = R_HAIRPIECE;
    C[k * 3] = C[k * 3 + 1] = C[k * 3 + 2] = 1;
  }
  hp.dispose();
  g.dispose();
  CROWD_TRIANGLES = tris;
  FIGURE = { P, Nn, A, C };
  return FIGURE;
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

const VERT_HEAD = `
attribute vec4 pjA; // bone, second bone, the second's weight, region
uniform highp sampler2D pjTex;
mat4 pjBone(float i, int row) {
  int c = int(i + 0.5) * 3;
  vec4 r0 = texelFetch(pjTex, ivec2(c, row), 0), r1 = texelFetch(pjTex, ivec2(c + 1, row), 0), r2 = texelFetch(pjTex, ivec2(c + 2, row), 0);
  return mat4(r0.x, r1.x, r2.x, 0.0, r0.y, r1.y, r2.y, 0.0, r0.z, r1.z, r2.z, 0.0, r0.w, r1.w, r2.w, 1.0);
}
`;
const VERT_COLOR = `
vColor.rgb *= texelFetch(pjTex, ivec2(${PAL0} + (pjA.w > ${REGIONS - 0.5} ? ${R_HAIR} : int(pjA.w + 0.5)), gl_InstanceID), 0).rgb;
`;
const VERT_NORMAL = `
int pjRow = gl_InstanceID;
vec3 pjP = position, pjN = normal;
if (pjA.w > ${REGIONS - 0.5}) {
  vec4 h0 = texelFetch(pjTex, ivec2(${HAIR0}, pjRow), 0), h1 = texelFetch(pjTex, ivec2(${HAIR0 + 1}, pjRow), 0);
  float cs = cos(h0.z), sn = sin(h0.z);
  vec3 q = position * vec3(h0.w, h1.x, h1.y);
  pjP = vec3(${HEAD_X.toFixed(4)} + h0.x + q.x * cs - q.y * sn, ${HEAD_Y.toFixed(4)} + h0.y + q.x * sn + q.y * cs, q.z);
  pjP = vec3(pjP.x, pjP.y - ${(HIP_Y + NECK_Y).toFixed(4)}, pjP.z) * ${HEAD_SCALE.toFixed(3)} + vec3(0.0, ${(HIP_Y + NECK_Y - HEAD_DROP).toFixed(4)}, 0.0);
  pjN = vec3(normal.x * cs - normal.y * sn, normal.x * sn + normal.y * cs, normal.z);
}
mat4 pjM0 = pjBone(pjA.x, pjRow), pjM1 = pjBone(pjA.y, pjRow);
vec3 objectNormal = normalize(mix(mat3(pjM0) * pjN, mat3(pjM1) * pjN, pjA.z));
`;
const VERT_BEGIN = `
vec3 transformed = mix((pjM0 * vec4(pjP, 1.0)).xyz, (pjM1 * vec4(pjP, 1.0)).xyz, pjA.z);
`;

export function createCrowd(maxPeople = 48) {
  const F = figure();
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(F.P, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(F.Nn, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(F.C, 3));
  geo.setAttribute('pjA', new THREE.BufferAttribute(F.A, 4));
  geo.instanceCount = 0;
  const data = new Float32Array(maxPeople * CROWD_TEXELS * 4);
  const tex = new THREE.DataTexture(data, CROWD_TEXELS, maxPeople, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.pjTex = { value: tex };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_HEAD)
      .replace('#include <color_vertex>', '#include <color_vertex>\n' + VERT_COLOR)
      .replace('#include <beginnormal_vertex>', VERT_NORMAL)
      .replace('#include <begin_vertex>', VERT_BEGIN);
  };
  mat.customProgramCacheKey = () => 'pj-crowd';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; // the crowd is all around the camera
  mesh.castShadow = false;
  mesh.visible = false;
  const rig = makeRig();
  let people = 0;

  return {
    mesh,
    texture: tex,
    get people() { return people; },
    begin() {
      people = 0;
    },
    /** One person at (x, y, z) facing `heading`, in pose `o`, with resolved look `L`. */
    add(x, y, z, heading, o, L) {
      if (people >= maxPeople) return false;
      const pal = paletteOf(L);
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
      const M = rig.skeleton.boneMatrices;
      let k = people * CROWD_TEXELS * 4;
      for (let b = 0; b < BONES; b++) {
        const m = b * 16;
        data[k] = M[m]; data[k + 1] = M[m + 4]; data[k + 2] = M[m + 8]; data[k + 3] = M[m + 12];
        data[k + 4] = M[m + 1]; data[k + 5] = M[m + 5]; data[k + 6] = M[m + 9]; data[k + 7] = M[m + 13];
        data[k + 8] = M[m + 2]; data[k + 9] = M[m + 6]; data[k + 10] = M[m + 10]; data[k + 11] = M[m + 14];
        k += 12;
      }
      for (let i = 0; i < REGIONS; i++) {
        data[k] = pal[i * 3]; data[k + 1] = pal[i * 3 + 1]; data[k + 2] = pal[i * 3 + 2]; data[k + 3] = 1;
        k += 4;
      }
      const h = L.crowdHair * 6;
      data[k] = HAIR[h]; data[k + 1] = HAIR[h + 1]; data[k + 2] = HAIR[h + 2]; data[k + 3] = HAIR[h + 3];
      data[k + 4] = HAIR[h + 4]; data[k + 5] = HAIR[h + 5]; data[k + 6] = 0; data[k + 7] = 0;
      people++;
      return true;
    },
    end() {
      geo.instanceCount = people;
      mesh.visible = people > 0;
      if (people > 0) tex.needsUpdate = true;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      tex.dispose();
    },
  };
}
