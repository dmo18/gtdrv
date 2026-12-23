// Realistic clothed person, about 1.78 m tall, facing local +x. The body
// (render/personbody.js) is a sculpted, smooth-shaded figure: shoulders,
// chest, waist, hips, tapered limbs, fists, shoes, a face and hair, with
// clothes in volume. Near the camera it is about 2k triangles, past
// PERSON_LOD_M a coarse copy; a THREE.LOD shows one of the two, both
// skinned to one skeleton, so a person is a single draw call. The bones
// keep the old box-man names (body, torso, head, legL / legR, armL / armR)
// so the walk, aim and lying poses drive them the same way; knees and
// elbows are extra bones. Geometry is shared per look (palette + outfit),
// the material is shared by everybody until a hit flash or fade needs a
// private copy.
import * as THREE from 'three';
import { angleDiff } from '../core/rng.js';
import { makePose, makeAnim, stepAnim, poseOf } from '../core/pedanim.js';
import { generateLooks } from './personlooks.js';
import './persongear.js'; // registers the streetwear pieces with the body builder (setPersonGear)
import { buildPerson, PERSON_COLOR_GAIN, HIP_Y, SHOULDER_Y, NECK_Y, KNEE_DY, ELBOW_DY, LEG_Z, armZ } from './personbody.js';

// Clothing color sets for the player and pedestrians. `outfit`: tee, tank
// (bare arms), long (long sleeves), jacket (open jacket over a shirt), hoodie, dress
// shirt; `hairStyle`: short, long, bun, bald, cap; `build`: 0 slim .. 1
// broad; `belly` 0..1; `legs`: 'shorts' bares the lower leg; `height` and
// `girth` scale the whole figure.
export const PERSON_PALETTES = [
  { shirt: 0x3a6ea5, trousers: 0x2b2f3a, skin: 0xe0b48c, hair: 0x2a1c12, outfit: 'tee', hairStyle: 'short', build: 0.6 },
  { shirt: 0xf2ead6, trousers: 0x3a5a8a, skin: 0x8d5a3b, hair: 0x141010, outfit: 'jacket', inner: 0xff5e5b, glasses: 0x15161a, hairStyle: 'short', build: 0.8, height: 1.04 }, // a linen blazer over a bright tee
  { shirt: 0x19c3c0, trousers: 0xf3ead8, skin: 0xf1c9a5, hair: 0xb07a3a, outfit: 'tank', legs: 'shorts', shoes: 0xf4f2ec, hairStyle: 'long', build: 0.2, height: 0.93, girth: 0.95 },
  { shirt: 0xe8d36a, trousers: 0x29384d, skin: 0xc68e62, hair: 0x3b2516, outfit: 'tee', hairStyle: 'bun', build: 0.25, height: 0.95 },
  { shirt: 0x8a5fd0, trousers: 0x1d2530, skin: 0x5e3c28, hair: 0x0f0c0a, outfit: 'tank', legs: 'shorts', shoes: 0xf4f2ec, hairStyle: 'buzz', build: 0.7, height: 1.06 },
  { shirt: 0xcfeef5, trousers: 0xc9b48a, skin: 0xd9a87e, hair: 0x6d6d6d, outfit: 'dress', legs: 'shorts', hairStyle: 'short', build: 0.55, belly: 0.5 },
  { shirt: 0x2f8f8a, trousers: 0x8a7a5c, skin: 0xa86f4a, hair: 0x1a120c, outfit: 'tee', hairStyle: 'cap', hat: 0x24303c, build: 0.5, legs: 'shorts' },
  { shirt: 0xff8a2b, trousers: 0x2a7fb0, skin: 0xedc3a0, hair: 0xc9a25a, outfit: 'tee', legs: 'shorts', shoes: 0xf4f2ec, hairStyle: 'long', build: 0.15, height: 0.97 },
  { shirt: 0xffd23f, trousers: 0x1d2530, skin: 0x7a4b30, hair: 0x231710, outfit: 'tee', legs: 'shorts', shoes: 0xf4f2ec, hairStyle: 'short', build: 0.9, girth: 1.08 },
  { shirt: 0xff7aa2, trousers: 0x3a5a8a, skin: 0xe6bc96, hair: 0x5a2e1a, outfit: 'tee', legs: 'shorts', shoes: 0xf4f2ec, hairStyle: 'pony', build: 0.3, height: 0.91 },
  // Beach wear and more builds (B2): shorts, tank tops, a belly, tall and short.
  { shirt: 0xf2f0e8, trousers: 0x2a7fb0, skin: 0xb9794f, hair: 0x1b130d, outfit: 'tank', hairStyle: 'short', build: 0.85, legs: 'shorts', height: 1.05, girth: 1.06 },
  { shirt: 0xff6f91, trousers: 0xf3ead8, skin: 0xf0c6a4, hair: 0xd8b56a, outfit: 'tank', hairStyle: 'long', build: 0.1, legs: 'shorts', height: 0.92, girth: 0.93 },
  { shirt: 0x38b6a6, trousers: 0x1d2530, skin: 0x4a2f20, hair: 0x0c0a09, outfit: 'tee', hairStyle: 'short', build: 0.75, legs: 'shorts', height: 1.08 },
  { shirt: 0xe9b949, trousers: 0x7a5a3c, skin: 0xd2a077, hair: 0x8a8a8a, outfit: 'tee', hairStyle: 'bald', build: 0.7, belly: 1, legs: 'shorts', height: 0.96, girth: 1.16 },
  { shirt: 0x7ad3f0, trousers: 0xf3ead8, skin: 0x9a6442, hair: 0x20150e, outfit: 'tank', legs: 'shorts', shoes: 0xf4f2ec, hairStyle: 'curly', build: 0.2, height: 0.94, girth: 0.96 },
  { shirt: 0x1f2a44, trousers: 0xc9b48a, skin: 0xe8c09c, hair: 0x4a3020, outfit: 'tee', legs: 'shorts', pattern: 'floral', accent: 0x19c3c0, accent2: 0xfff6e8, hairStyle: 'cap', hat: 0xb03a2e, build: 0.6, belly: 0.7, girth: 1.12 },
  { shirt: 0xf08a4b, trousers: 0x2f6f4f, skin: 0x6a432c, hair: 0x100c0a, outfit: 'tank', hairStyle: 'bun', build: 0.3, legs: 'shorts', height: 0.98 },
  { shirt: 0xdcdcdc, trousers: 0x3b3b40, skin: 0xf3d2b4, hair: 0xa8482a, outfit: 'hoodie', hairStyle: 'long', build: 0.25, legs: 'shorts', height: 0.9, girth: 0.94 },
  { shirt: 0x7ac74f, trousers: 0x20242c, skin: 0xc99a6c, hair: 0x2c1d12, outfit: 'tee', hairStyle: 'cap', hat: 0xf2f0e8, build: 0.45, height: 1.1, girth: 0.95 },
  { shirt: 0x6a4fb0, trousers: 0xd9c7a8, skin: 0x83543a, hair: 0x181210, outfit: 'tee', hairStyle: 'long', build: 0.2, belly: 0.6, legs: 'shorts', height: 0.93, girth: 1.1 },
  // Seeded variety for a beach city (render/personlooks.js): swimwear,
  // sundresses, floral prints, business wear, joggers, seniors, students.
  ...generateLooks(),
];
// Palette indexes by zone ('beach', 'city', 'park'; the hand-made ones are 'any').
export const LOOKS_BY_ZONE = { beach: [], city: [], park: [] };
PERSON_PALETTES.forEach((p, i) => { if (p.zone && LOOKS_BY_ZONE[p.zone]) LOOKS_BY_ZONE[p.zone].push(i); });

// Looks the systems pass without an outfit (police officers, the rival
// crew) are recognized by their colors.
const POLICE_SHIRT = 0x26406b;
const LEGS = new Set(['shorts', 'trunks', 'bare']);
const CREW_SHIRTS = new Set([0x6e1f4f, 0x7a2a5e, 0x5b1a45]);

// Resolve a palette into a full look description (pure).
export function resolveLook(p = {}) {
  const d = PERSON_PALETTES[0];
  const look = {
    shirt: p.shirt ?? d.shirt, trousers: p.trousers ?? d.trousers, skin: p.skin ?? d.skin, hair: p.hair ?? d.hair,
    outfit: p.outfit || 'tee', hairStyle: p.hairStyle || 'short', build: p.build ?? 0.6, inner: p.inner ?? 0xe6e2d8,
    shoes: p.shoes ?? 0x1c1a18, hat: p.hat ?? 0x1a1c20, vest: null,
    legs: LEGS.has(p.legs) ? p.legs : 'long', belly: p.belly ?? 0, height: p.height ?? 1, girth: p.girth ?? 1,
    // Variety (render/personlooks.js): prints, a tie, sunglasses, a bag, a
    // beard, sandals, long hair under a sun hat.
    pattern: p.pattern || null, accent: p.accent ?? null, accent2: p.accent2 ?? null, tie: p.tie ?? null,
    glasses: p.glasses ?? null, bag: p.bag || null, bagCol: p.bagCol ?? null, beard: p.beard || null,
    // A phone in the right hand (core/pedanim.js vibeLayer): two looks in five, by their colors, unless the look says.
    phone: p.phone ?? (!p.hero && ((p.skin ?? 0) ^ (p.shirt ?? 0) ^ (p.hair ?? 0)) % 5 < 2),
    shoeStyle: p.shoeStyle || null, hairLong: !!p.hairLong, zone: p.zone || 'any',
    // The player only (core/shopstock.js PLAYER_BASE): open hands, a fade, and
    // with the street clothes an open overshirt (camp), a chain, shades up.
    hero: !!p.hero, camp: !!p.camp, chain: p.chain ?? null, shades: p.shades ?? null,
    // A streetwear set drawn by render/persongear.js (the player's outfits, core/shopstock.js).
    gear: typeof p.gear === 'string' ? p.gear : null,
  };
  if (p.outfit === 'police' || (!p.outfit && look.shirt === POLICE_SHIRT)) {
    look.outfit = 'police';
    look.hairStyle = 'cap';
    look.hat = 0x182234;
    look.vest = 0x1c232e;
    look.build = 0.75;
  } else if (p.outfit === 'crew' || (!p.outfit && CREW_SHIRTS.has(look.shirt))) {
    look.outfit = 'crew';
    look.inner = 0x18161c;
    look.hairStyle = p.hairStyle || 'beanie';
    look.hat = 0x141218;
    look.build = 0.7;
  }
  return look;
}

// ---- skeleton and geometry ---------------------------------------------------------
// The body itself is built in render/personbody.js.
export const PERSON_LOD_M = 40; // past this the coarse body is drawn

const GEO = new Map();
function lookKey(L) {
  return [L.shirt, L.trousers, L.skin, L.hair, L.outfit, L.hairStyle, L.build, L.inner, L.hat, L.vest, L.shoes, L.legs, L.belly,
    L.pattern, L.accent, L.accent2, L.tie, L.glasses, L.bag, L.bagCol, L.beard, L.shoeStyle, L.hairLong, L.hero, L.camp, L.chain, L.shades, L.gear].join(':');
}
// Shared body geometry for a look; lod 0 near (about 2k triangles), 1 far.
export function personGeometry(look, lod = 0) {
  const L = resolveLook(look);
  const key = lookKey(L) + ':' + lod;
  let g = GEO.get(key);
  if (!g) {
    g = buildPerson(L, lod === 1);
    GEO.set(key, g);
  }
  return g;
}

// The cache key of a palette (resolved once per palette object).
const KEYS = new WeakMap();
function keyOf(palette) {
  let k = KEYS.get(palette);
  if (k === undefined) {
    k = lookKey(resolveLook(palette));
    KEYS.set(palette, k);
  }
  return k;
}
/** True when both bodies of a look are built already (dressing in it costs no build). */
export function lookReady(palette) {
  const k = keyOf(palette);
  return GEO.has(k + ':0') && GEO.has(k + ':1');
}

let MAT = null;
/** The one material of every person, near or in the far crowd (one shader program). */
export const personMaterial = () => sharedMaterial();
function sharedMaterial() {
  if (!MAT) {
    MAT = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.82, metalness: 0 });
    MAT.color.setScalar(PERSON_COLOR_GAIN); // the bodies store colors at half value (render/personbody.js)
  }
  return MAT;
}

// Each new figure gets its own idle phase (a fixed sequence, no random source).
let made = 0;
function nextSeed() {
  made++;
  return (made * 0.61803398875) % 1;
}

const BOUND = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.15);

export function createPersonMesh(palette = {}) {
  const root = new THREE.Group();
  const mk = (parent, x, y, z) => {
    const b = new THREE.Bone();
    b.position.set(x, y, z);
    if (parent) parent.add(b);
    return b;
  };
  const L = resolveLook(palette);
  const az = armZ(L.build);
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
  const bones = [body, torso, head, legL, kneeL, legR, kneeR, armL, elbowL, armR, elbowR];
  root.add(body);
  // Near and far bodies share one skeleton; the LOD shows exactly one of
  // them, so a person is a single draw call (plus a held weapon).
  const skeleton = new THREE.Skeleton(bones);
  const lod = new THREE.LOD();
  const mk2 = (lv) => {
    const m = new THREE.SkinnedMesh(personGeometry(palette, lv), sharedMaterial());
    m.boundingSphere = BOUND.clone();
    m.castShadow = false;
    return m;
  };
  const mesh = mk2(0), far = mk2(1);
  lod.addLevel(mesh, 0, 0.1);
  lod.addLevel(far, PERSON_LOD_M, 0.1);
  root.add(lod);
  // Height and girth of this look: a scale of the whole figure (geometry stays shared).
  root.scale.set(L.girth, L.height, L.girth);
  root.updateMatrixWorld(true);
  mesh.bind(skeleton);
  far.bind(skeleton);
  root.userData.person = { body, torso, head, legL, legR, armL, armR, kneeL, kneeR, elbowL, elbowR, skin: mesh, far, lod, look: L, palette, bodies: [mesh, far], az, anim: makeAnim(nextSeed()), cheap: false, amp: 0, gun: null, gunId: '', holster: false, drawT: 0, raise: 0, flash: 0, fade: 0, op: 1, own: null };
  root.userData.person.anim.phone = !!L.phone;
  return root;
}

// Put a figure made by createPersonMesh into another look (a pooled
// pedestrian that reappears somewhere else): its two bodies, its height
// and girth, and its shoulder width, bound again to the skeleton in the
// rest pose. Nothing is allocated; build the look's bodies ahead
// (lookReady) or this builds them now.
export function dressPerson(mesh, palette) {
  const P = mesh.userData.person;
  if (P.palette === palette) return false;
  const L = resolveLook(palette);
  P.palette = palette;
  P.skin.geometry = personGeometry(palette, 0);
  P.far.geometry = personGeometry(palette, 1);
  P.look = L;
  P.anim.phone = !!L.phone;
  P.az = armZ(L.build);
  // Rest pose at the origin, the new scale, then the bind matrices again.
  const x = mesh.position.x, y = mesh.position.y, z = mesh.position.z;
  const rx = mesh.rotation.x, ry = mesh.rotation.y, rz = mesh.rotation.z;
  mesh.position.set(0, 0, 0);
  mesh.rotation.set(0, 0, 0);
  mesh.scale.set(L.girth, L.height, L.girth);
  const bones = P.skin.skeleton.bones;
  for (let i = 0; i < bones.length; i++) bones[i].rotation.set(0, 0, 0);
  P.body.position.set(0, 0, 0);
  P.armL.position.set(0, SHOULDER_Y, -P.az);
  P.armR.position.set(0, SHOULDER_Y, P.az);
  mesh.updateMatrixWorld(true);
  const inv = P.skin.skeleton.boneInverses;
  for (let i = 0; i < bones.length; i++) inv[i].copy(bones[i].matrixWorld).invert();
  for (let i = 0; i < P.bodies.length; i++) {
    const m = P.bodies[i];
    m.bindMatrix.copy(m.matrixWorld);
    m.bindMatrixInverse.copy(m.matrixWorld).invert();
  }
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  return true;
}

// ---- held weapon, hit flash and fade (combat) -----------------------------
// The weapon is one small box mesh on the right hand whose geometry is
// swapped per weapon id (shared, made once). Hits flash the whole person
// white (never red); a person who is out fades away. The material is
// cloned per person the first time it is needed, because the shared one
// is used by everybody.
const GUN_DIMS = {
  wrench: [0.05, 0.42, 0.05, 0x8a8f96],
  pistol: [0.06, 0.2, 0.09, 0x2a2c30],
  smg: [0.07, 0.34, 0.11, 0x2a2c30],
  scatter: [0.07, 0.72, 0.09, 0x4a3524],
  lobber: [0.14, 0.78, 0.14, 0x5d6b3a],
  fizz: [0.09, 0.14, 0.09, 0xd6a436],
};
const GUN_GEO = {};
function gunGeo(id) {
  let g = GUN_GEO[id];
  if (!g) {
    const d = GUN_DIMS[id];
    // Along the arm (local -y) from the palm, so a raised arm aims it.
    g = GUN_GEO[id] = new THREE.BoxGeometry(d[0], d[1], d[2]).translate(0, -0.64 - d[1] / 2 + 0.04, 0);
  }
  return g;
}
const GUN_MAT = {};
// (0.13.8 remaining hitches: a plain lit color, the program of the water
// and the buoys, compiled at the warm-up in every region. A standard
// material here was a program of its own, first compiled mid-play at the
// first shot: 60 to 61 programs and a hitch.)
function gunMat(id) {
  return GUN_MAT[id] || (GUN_MAT[id] = new THREE.MeshLambertMaterial({ color: GUN_DIMS[id][3] }));
}

// One private copy shared by the near and far bodies.
function ownMaterials(mesh, P) {
  if (P.own) return P.own;
  const m = P.skin.material.clone();
  P.skin.material = m;
  P.far.material = m;
  P.own = [m];
  return P.own;
}

// The player's figure (P.holster, set by game.js) carries its weapon out
// of sight: it shows only while in use (aiming, firing, a swing, a reload)
// and for HOLSTER_S seconds of drawn frames after (round 6 run shots: the
// pipe wrench, a gray box, swung from the hero's right hand on every run).
export const HOLSTER_S = 3;
function weaponInUse(arms, w) {
  return arms.cool > 0.04 || !!arms.reloading || !!w.aiming || !!w.firing || w.state === 'engage';
}
function applyArms(mesh, P, w) {
  const arms = w.arms;
  const alive = !w.life || w.life === 'ok' || w.life === 'getup';
  let id = arms && arms.weapon && GUN_DIMS[arms.weapon] ? arms.weapon : '';
  if (P.holster) {
    P.drawT = id && alive && weaponInUse(arms, w) ? HOLSTER_S : P.drawT > DRAW_DT ? P.drawT - DRAW_DT : 0;
    if (!(P.drawT > 0)) id = '';
  }
  if (id && alive) {
    if (!P.gun) {
      P.gun = new THREE.Mesh(gunGeo(id), gunMat(id));
      P.armR.add(P.gun);
    }
    if (P.gunId !== id) {
      P.gun.geometry = gunGeo(id);
      P.gun.material = gunMat(id);
      P.gunId = id;
    }
    P.gun.visible = true;
  } else if (P.gun) {
    P.gun.visible = false;
  }
  // Raise the arm to aim while a gun is out and fighting.
  const gun = id && id !== 'wrench' && id !== 'fizz';
  const aiming = gun && alive && (arms.cool > 0.04 || w.aiming || w.firing || w.state === 'engage');
  P.raise += ((aiming ? 1 : 0) - P.raise) * 0.3;
  if (P.raise > 0.01) {
    P.armR.rotation.z = P.armR.rotation.z * (1 - P.raise) + 1.5 * P.raise;
    P.armR.rotation.x *= 1 - P.raise;
    P.torso.rotation.z *= 1 - P.raise;
    P.elbowR.rotation.z *= 1 - P.raise;
  }
}

function applyLook(mesh, P, w) {
  const hit = w.hitT > 0 ? Math.min(1, w.hitT / 0.15) : 0;
  const fade = w.fade > 0 ? Math.min(1, w.fade) : 0;
  const flash = hit > 0 ? hit : 0;
  if (flash === P.flash && (1 - fade) === P.op) return;
  const mats = ownMaterials(mesh, P);
  for (let i = 0; i < mats.length; i++) {
    const m = mats[i];
    m.emissive.setScalar(flash * 0.7);
    if (fade !== P.fade) {
      m.transparent = fade > 0;
      m.opacity = 1 - fade;
      m.depthWrite = fade < 0.5;
    }
  }
  P.fade = fade;
  P.flash = flash;
  P.op = 1 - fade;
}

// Walk cycle pose for a stride phase and swing amount (pure): leg and arm
// swings plus knee and elbow bends, written into `out`. Kept for callers
// that pose a figure by hand; the drawn people use core/pedanim.js.
export function walkPose(stride, amp, out) {
  const s = Math.sin(stride), c = Math.cos(stride);
  out.legL = s * amp;
  out.legR = -s * amp;
  out.kneeL = -(Math.max(0, c) * 1.15 + 0.06) * amp;
  out.kneeR = -(Math.max(0, -c) * 1.15 + 0.06) * amp;
  out.armL = -s * amp * 0.9;
  out.armR = s * amp * 0.9;
  out.elbow = 0.12 + amp * 0.55;
  out.bob = Math.abs(c) * 0.05 * amp;
  return out;
}
const POSE = makePose();
const DRAW_DT = 1 / 60; // one drawn frame of clip time (never wall-clock)
const TORSO_UP = SHOULDER_Y - HIP_Y;

// Advance a person's clip state for walker `w` and return the pose (shared
// object, valid until the next call). Used for the skinned body and for a
// person drawn in the far crowd, so a switch between the two does not jump.
export function personPose(mesh, w) {
  const P = mesh.userData.person;
  stepAnim(P.anim, w, DRAW_DT);
  return poseOf(P.anim, POSE);
}

// A figure that is dropped for good (not kept in a pool) must give back what the renderer
// made for it: its skeleton's bone texture (one 8x8 texture a figure). Left out, every shop
// visit and every staged scene left a few behind (the burn-in counted them).
export function releasePersonMesh(mesh) {
  const P = mesh && mesh.userData && mesh.userData.person;
  if (P && P.skin && P.skin.skeleton) P.skin.skeleton.dispose();
  if (mesh && mesh.parent) mesh.parent.remove(mesh);
}

// Show the coarse body at every distance (the Low tier) or only far away.
export function setPersonCheap(mesh, cheap) {
  const P = mesh.userData.person;
  if (P.cheap === cheap) return;
  P.cheap = cheap;
  P.lod.levels[1].distance = cheap ? 0 : PERSON_LOD_M;
}

// The player's own body at eye level (the Eye view on foot): the head, its
// hair and glasses shrink away inside the neck so nothing blocks the view,
// the body turns with the look and stands EYE_BACK behind the eye (the chest
// stays clear of the near plane, and the arms, legs and a raised weapon are
// seen below). Call after updatePersonMesh, every drawn frame; `on` false
// puts the head back. The pose gets its eye-level layer (core/pedanim.js).
export const EYE_BACK = 0.1;
export function eyeBody(mesh, on, yaw) {
  const P = mesh.userData.person;
  if (P.eye !== on) {
    P.eye = on;
    P.anim.eye = on;
    P.head.scale.setScalar(on ? 0.001 : 1);
  }
  if (!on) return;
  mesh.rotation.y = -yaw;
  mesh.position.x -= Math.cos(yaw) * EYE_BACK;
  mesh.position.z -= Math.sin(yaw) * EYE_BACK;
}

// A clip pose `o` (core/pedanim.js) onto a figure's bones: `P` holds the
// bones by name and `az`, half the shoulder width. The skinned body and the
// far crowd's rig (render/crowd.js) both use it, so the two move alike.
export function poseBones(P, o, lying = false) {
  P.legL.rotation.z = o.legL;
  P.legR.rotation.z = o.legR;
  P.kneeL.rotation.z = o.kneeL;
  P.kneeR.rotation.z = o.kneeR;
  P.armL.rotation.z = o.armL;
  P.armR.rotation.z = o.armR;
  P.elbowL.rotation.z = o.elbowL;
  P.elbowR.rotation.z = o.elbowR;
  // Arms hang slightly away from the body.
  P.armL.rotation.x = o.armOut;
  P.armR.rotation.x = -o.armOut + o.reachR;
  const lean = lying ? 0 : o.lean, twist = lying ? 0 : o.twist;
  P.body.position.y = lying ? 0 : o.bob;
  P.body.position.x = lying ? 0 : o.shift;
  P.body.rotation.x = lying ? 0 : o.roll + o.bank;
  P.body.rotation.y = lying ? 0 : o.hipYaw;
  P.torso.rotation.z = lean;
  P.torso.rotation.y = twist;
  P.head.rotation.z = lying ? 0 : o.head;
  P.head.rotation.y = lying ? 0 : o.headYaw;
  // The shoulders ride on the chest: move the arm roots with the lean and the twist.
  const sx = -Math.sin(lean) * TORSO_UP, sy = HIP_Y + Math.cos(lean) * TORSO_UP;
  const tz = Math.sin(twist) * P.az;
  P.armL.position.x = sx - tz;
  P.armR.position.x = sx + tz;
  P.armL.position.y = P.armR.position.y = sy + (lying ? 0 : o.breath * 0.006);
}

// Place and animate. `w` is a walker (see entities/onfoot.js) or a
// pedestrian; `w.act` (core/pedpose.js) picks the clip when it is set.
export function updatePersonMesh(mesh, w, alpha = 1) {
  const P = mesh.userData.person;
  const x = w.px + (w.x - w.px) * alpha;
  const z = w.pz + (w.z - w.pz) * alpha;
  const h = w.pheading + angleDiff(w.heading, w.pheading) * alpha;
  mesh.position.set(x, w.y || 0, z);
  mesh.rotation.y = -h;

  const o = personPose(mesh, w);
  const lying = w.life && w.life !== 'ok' && w.life !== 'getup';
  P.amp = P.anim.move;
  poseBones(P, o, lying);
  if (w.arms) applyArms(mesh, P, w);
  if (w.life === 'down' || w.life === 'out') {
    // limbs flung out while lying down
    P.armL.rotation.x = 0.9;
    P.armR.rotation.x = -0.9;
    P.legL.rotation.x = 0.15;
    P.legR.rotation.x = -0.15;
    P.kneeL.rotation.z = -0.35;
    P.kneeR.rotation.z = -0.1;
    P.elbowL.rotation.z = 0.5;
    P.elbowR.rotation.z = 0.2;
  } else if (P.legL.rotation.x !== 0) {
    P.legL.rotation.x = P.legR.rotation.x = 0;
  }
  if (w.hitT > 0 || P.flash > 0 || w.fade > 0 || P.op < 1) applyLook(mesh, P, w);
}
