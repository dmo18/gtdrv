// Combat effects: muzzle flashes with a ground-light flicker, tracers,
// bullet impacts (sparks, dust, holes), white hit stars, knock-down dust,
// explosions (fireball, smoke column, shock ring, debris, camera shake),
// flames and smoke on burning craft, rocket trails, shell eject and
// bullet-hole / scorch decals. Listens to the combat events in
// docs/COMBAT.md. Teen rating: no blood ever. A hit on a person throws
// sparks and a white star; a knocked-out person lies with yellow dizzy
// stars circling their head. Vehicle wrecks break into pooled debris chunks.
//
// Reuses the particle pools of effects.js (one alpha, one additive
// instanced billboard system, same atlas and shaders) plus two instanced
// decal meshes and one debris mesh: a few extra draw calls in all. Everything is pooled and
// counts scale with game.quality. Logic is guarded so it still runs when
// `scene` is missing (node tests).
import * as THREE from 'three';
import { createRng } from '../core/rng.js';
import { createEvents } from '../core/events.js';
import { makeAtlas, createPool, emitP, tintP, stepPool, writePool, nightAt, setSmokeLight, fxSeed, GROUND_VERT, GROUND_FRAG } from './effects.js';
import { PARTS_MAX, PART, PROP_PART, createParts, addPart, launchCarParts, launchPropPart, stepParts, partScale, liveParts, propPieceSize, createFragPlan, fracturePlan } from './carparts.js';
import { BLAST, ROLL_V, ROLL_S0, ROLL_S1, blastScale, fireRadius, shakeAt, dustTone, FIRE_BODY, fireBodyRate, smokeGlow } from './blastplan.js';
import { createEdgeLineView } from './props.js';
import { beachSmashColor } from './beachmesh.js';
import { mineBlast, mineFx } from '../core/mines.js';

// Props sheared by cars (docs/PLAN_V3.md 2.2 item 2): a falling piece from
// the wreck part pool, at most PROP_PIECES_MAX alive; a hydrant sprays.
export const PROP_PIECES_MAX = 8, PROP_PIECE_LIFE = 4, SPRAYS_MAX = 4;
const BREAK_HEX = { lamp: 0x4a4e52, meter: 0x55585c, stopsign: 0x8a9096, namesign: 0x6a7076, streetsign: 0x6a7076, umbrella: 0xf08a6e, lounger: 0xf2efe6, cooler: 0x3fb8b0, bench: 0x8a6a48, bin: 0x2f4a3a, hydrant: 0xc8382c, mailbox: 0x2c4f8a, bikes: 0x9aa0a6, fence: 0x8a8a84, gate: 0x7a7a74, pallet: 0x9a7a55, shrub: 0x4a8a3e };

// Beach umbrella canopies (the retro-tropical palette): coral, turquoise, yellow, sunset orange, purple.
const CANOPY_HEX = [0xf27a6a, 0x2ec4b6, 0xf6d55c, 0xf59a4a, 0x7a5ab8];

const MAX_ALPHA = 420;
const MAX_ADD = 300;
const SCORCH = 24; // matches CAPS.decals in combat.js
const HOLES = 40;
export const SCORCH_LIFE = 120, SCORCH_FADE = 5; // REVAMP 6.7 layer 8: the scorch stays
const DECALS = SCORCH + HOLES;
// Knockouts: a ring of KO_MAX people lying out cold, each with dizzy
// stars over the head for as long as they lie (combat BODY_LIE_T 30 s),
// a puff every KO_EVERY steps.
export const KO_MAX = 12, KO_LIFE = 31, KO_EVERY = 18;
// Wreck parts (carparts.js): a pool of 96, drawn as three instanced meshes
// (boxes for chunks, hoods, bumpers and panels; doors; wheels).
export const DEBRIS_MAX = PARTS_MAX;
const NEAR = 170; // meters from the camera where small effects are made

// Atlas cells: 0 puff, 1 ring, 2 streak, 3 glow. +4 flat on the ground, +8 stretched.
const PUFF = 0, RING = 1, STREAK = 2, GLOW = 3;

function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}

// Merge boxes and cylinders into one geometry with a vertex color per piece.
function mergeShaded(pieces) {
  let nv = 0, ni = 0;
  for (const [g] of pieces) {
    nv += g.attributes.position.count;
    ni += g.index.count;
  }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3);
  const idx = new Uint16Array(ni);
  let v = 0, k = 0;
  for (const [g, shade] of pieces) {
    const p = g.attributes.position.array, n = g.attributes.normal.array, ix = g.index.array;
    pos.set(p, v * 3);
    nor.set(n, v * 3);
    for (let i = 0; i < g.attributes.position.count; i++) col[(v + i) * 3] = col[(v + i) * 3 + 1] = col[(v + i) * 3 + 2] = shade;
    for (let i = 0; i < ix.length; i++) idx[k + i] = ix[i] + v;
    v += g.attributes.position.count;
    k += ix.length;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}
// A door lying flat (thin on y): the lower panel in the paint, the window
// frame dark, a handle.
function whiteColors(geo) {
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(1), 3));
  return geo;
}

function doorGeometry() {
  const lower = new THREE.BoxGeometry(1, 1, 0.58).translate(0, 0, 0.21);
  const pillarA = new THREE.BoxGeometry(0.1, 0.9, 0.42).translate(-0.45, 0, -0.29);
  const pillarB = new THREE.BoxGeometry(0.1, 0.9, 0.42).translate(0.45, 0, -0.29);
  const top = new THREE.BoxGeometry(1, 0.9, 0.08).translate(0, 0, -0.46);
  const glass = new THREE.BoxGeometry(0.8, 0.4, 0.34).translate(0, 0, -0.29);
  const handle = new THREE.BoxGeometry(0.16, 1.5, 0.05).translate(0.3, 0, 0.02);
  return mergeShaded([[lower, 1], [pillarA, 0.9], [pillarB, 0.9], [top, 0.9], [glass, 0.06], [handle, 0.25]]);
}
// Whole beach props knocked flying (0.39.1, carparts.js launchPropPart), in meters, the pose at
// rest being the one they lie in (render/carparts.js settles a part to y 0.5, flat about x and z).
// An umbrella on its side: the pole along x, the canopy round it, half folded by the hit.
function umbrellaGeometry() {
  const Y = 0.3; // the pole's line above the part's middle: the canopy's rim rests on the sand
  const pole = new THREE.CylinderGeometry(0.035, 0.035, 2.4, 6).rotateZ(Math.PI / 2).translate(-0.1, Y, 0);
  const pieces = [[pole, 2.4]];
  // Eight gores, every other one lighter: the stripes of the umbrellas on the sand.
  for (let g = 0; g < 8; g++) {
    const gore = new THREE.ConeGeometry(0.85, 0.5, 2, 1, true, (g / 8) * Math.PI * 2, Math.PI / 4).rotateZ(-Math.PI / 2).translate(0.85, Y, 0);
    pieces.push([gore, g & 1 ? 2.4 : 1]);
  }
  pieces.push([new THREE.CylinderGeometry(0.85, 0.85, 0.12, 16, 1, true).rotateZ(Math.PI / 2).translate(0.55, Y, 0), 0.85]);
  pieces.push([new THREE.SphereGeometry(0.06, 6, 4).translate(1.12, Y, 0), 2.4]);
  return mergeShaded(pieces);
}
// A lounge chair: the frame on four legs, the back raised.
function loungerGeometry() {
  const bed = new THREE.BoxGeometry(1.35, 0.06, 0.62).translate(-0.25, -0.22, 0);
  const back = new THREE.BoxGeometry(0.6, 0.06, 0.62).rotateZ(0.6).translate(0.66, -0.05, 0);
  const pieces = [[bed, 1], [back, 0.92]];
  for (const lx of [-0.85, 0.35]) for (const lz of [-0.27, 0.27]) pieces.push([new THREE.BoxGeometry(0.05, 0.28, 0.05).translate(lx, -0.36, lz), 0.6]);
  return mergeShaded(pieces);
}
// A cooler: the box, a white lid, a handle.
function coolerGeometry() {
  const box = new THREE.BoxGeometry(0.6, 0.36, 0.42).translate(0, -0.32, 0);
  const lid = new THREE.BoxGeometry(0.64, 0.07, 0.46).translate(0, -0.1, 0);
  const handle = new THREE.BoxGeometry(0.36, 0.04, 0.05).translate(0, -0.04, 0);
  return mergeShaded([[box, 1], [lid, 2.2], [handle, 0.4]]);
}
// A wheel (axis on y, so it lies on its side): tire, rim, hub.
function wheelGeometry() {
  const tire = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
  const rim = new THREE.CylinderGeometry(0.33, 0.33, 1.04, 12);
  const hub = new THREE.CylinderGeometry(0.1, 0.1, 1.08, 8);
  return mergeShaded([[tire, 0.08], [rim, 0.72], [hub, 0.35]]);
}

export function createCombatFx(game, opts = null) {
  const scene = game && game.scene;
  const camera = game && game.camera;
  const rng = createRng(0xc0b47);
  const rnd = () => rng.next();
  const rs = () => rng.next() * 2 - 1;

  let S = null; // alpha pool
  let G = null; // additive pool
  let atlas = null;
  let decalMesh = null;
  let decalOp = null;
  let debrisMesh = null;
  let doorMesh = null;
  let wheelMesh = null;
  let umbrellaMesh = null, loungerMesh = null, coolerMesh = null;
  let offs = [];
  let time = 0;
  let tick = 0;

  // A rehearsal (warmCombatFx) lends the real atlas: it is made once.
  const ownAtlas = !(opts && opts.atlas);
  if (scene && (!ownAtlas || typeof document !== 'undefined')) {
    atlas = ownAtlas ? makeAtlas() : opts.atlas;
    S = createPool(MAX_ALPHA, false, atlas, scene);
    G = createPool(MAX_ADD, true, atlas, scene);
    S.mesh.name = 'cfx-smoke';
    G.mesh.name = 'cfx-add';
    const geo = new THREE.PlaneGeometry(1, 1);
    decalOp = new THREE.InstancedBufferAttribute(new Float32Array(DECALS), 1);
    decalOp.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iOp', decalOp);
    // The contact shadows' program (effects.js), its scorch part on.
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: null }, uDecal: { value: 1 } },
      vertexShader: GROUND_VERT,
      fragmentShader: GROUND_FRAG,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });
    decalMesh = new THREE.InstancedMesh(geo, mat, DECALS);
    decalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    decalMesh.frustumCulled = false;
    decalMesh.renderOrder = 3;
    decalMesh.name = 'cfx-decals';
    decalMesh.visible = false;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < DECALS; i++) decalMesh.setMatrixAt(i, zero);
    scene.add(decalMesh);

    const zero2 = new THREE.Matrix4().makeScale(0, 0, 0);

    // Parts: boxes (plain color), doors (a window band) and wheels (a dark
    // tire round a light hub), the last two shaded by vertex color.
    const mk = (geo, vc, name) => {
      // Plain boxes get white vertex colors: the same program as the
      // shaded parts (color times 1 is the color).
      if (!vc) whiteColors(geo);
      const m = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }), DEBRIS_MAX);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const c0 = new THREE.Color(0x333333);
      for (let i = 0; i < DEBRIS_MAX; i++) {
        m.setColorAt(i, c0);
        m.setMatrixAt(i, zero2);
      }
      m.instanceColor.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.name = name;
      m.visible = false;
      scene.add(m);
      return m;
    };
    debrisMesh = mk(new THREE.BoxGeometry(1, 1, 1), false, 'cfx-parts');
    doorMesh = mk(doorGeometry(), true, 'cfx-doors');
    wheelMesh = mk(wheelGeometry(), true, 'cfx-wheels');
    umbrellaMesh = mk(umbrellaGeometry(), true, 'cfx-umbrellas');
    loungerMesh = mk(loungerGeometry(), true, 'cfx-loungers');
    coolerMesh = mk(coolerGeometry(), true, 'cfx-coolers');
  }

  const q = () => clamp(game.quality == null ? 1 : +game.quality || 1, 0.25, 1);
  const seaY = () => (Number.isFinite(game.seaY) ? game.seaY : -0.6);
  const cam = () => (camera && camera.position ? camera.position : null);

  // Distance from the camera (or the player) to a point, squared.
  function dist2(x, z) {
    const c = cam();
    let cx = 0, cz = 0;
    if (c) {
      cx = c.x;
      cz = c.z;
    } else if (game.player) {
      cx = game.player.x || 0;
      cz = game.player.z || 0;
    }
    return (x - cx) * (x - cx) + (z - cz) * (z - cz);
  }
  const near = (x, z) => dist2(x, z) < NEAR * NEAR;

  // ---- emit helpers (return the particle index, or -1) ----
  function add(x, y, z, vx, vy, vz, life, s0, s1, a, r, g, b, cell, grav = 0, drag = 0) {
    if (!G) return -1;
    const i = emitP(G, x, y, z, vx, vy, vz, life, s0, s1, a, r, g, b, cell, grav, drag);
    if (i >= 0) G.fadeIn[i] = 0;
    return i;
  }
  function alpha(x, y, z, vx, vy, vz, life, s0, s1, a, r, g, b, cell, grav = 0, drag = 1.5, fade = 0.15) {
    if (!S) return -1;
    const i = emitP(S, x, y, z, vx, vy, vz, life, s0, s1, a, r, g, b, cell, grav, drag);
    if (i >= 0) S.fadeIn[i] = fade;
    return i;
  }
  const fixRot = (P, i, rot) => {
    if (i >= 0) {
      P.rot[i] = rot;
      P.rotV[i] = 0;
    }
  };
  // A star: two crossed streaks and a glow, white, no color cast.
  function star(x, y, z, size, life, r = 1, g = 1, b = 1) {
    add(x, y, z, 0, 0, 0, life * 0.8, size * 0.5, size * 0.9, 1.6, r, g, b, GLOW);
    const k = rnd() * 3.14;
    fixRot(G, add(x, y, z, 0, 0, 0, life, size * 0.6, size * 1.5, 1.4, r, g, b, STREAK), k);
    fixRot(G, add(x, y, z, 0, 0, 0, life, size * 0.5, size * 1.2, 1.1, r, g, b, STREAK), k + 1.57);
  }
  function dust(x, y, z, vx, vy, vz, life, s0, s1, a, tone = 0.7) {
    return alpha(x, y, z, vx, vy, vz, life, s0, s1, a, tone, tone * 0.95, tone * 0.85, PUFF, -0.2, 2.2);
  }

  // ---- decals ----
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();
  const seenT = new Float32Array(SCORCH).fill(-1e9);
  const sBirth = new Float32Array(SCORCH).fill(-1);
  const sSize = new Float32Array(SCORCH), sOp = new Float32Array(SCORCH), sYaw = new Float32Array(SCORCH);
  let holeHead = 0;
  let decalCount = 0;
  function putDecal(slot, x, y, z, yaw, pitch, size, op) {
    if (!decalMesh) return;
    _e.set(pitch, yaw, 0, 'YXZ');
    _q.setFromEuler(_e);
    _p.set(x, y, z);
    _s.set(size, size, 1);
    _m.compose(_p, _q, _s);
    decalMesh.setMatrixAt(slot, _m);
    decalOp.array[slot] = op;
    decalOp.needsUpdate = true;
    decalMesh.instanceMatrix.needsUpdate = true;
    decalMesh.visible = true;
    decalCount++;
  }
  function hole(x, y, z, nx, nz, flat) {
    if (!decalMesh) return;
    const slot = SCORCH + holeHead;
    holeHead = (holeHead + 1) % HOLES;
    const size = 0.16 + rnd() * 0.1;
    const op = 0.6 + rnd() * 0.4;
    if (flat) putDecal(slot, x, 0.035, z, rnd() * 6.28, -Math.PI / 2, size * 1.2, op);
    else putDecal(slot, x + nx * 0.02, y, z + nz * 0.02, Math.atan2(nx, nz), 0, size, op);
  }
  function syncScorch() {
    const d = game.combat && game.combat.decals;
    if (!d || !decalMesh) return;
    for (let i = 0; i < SCORCH; i++) {
      const t = d.t[i];
      if (t === seenT[i]) continue;
      seenT[i] = t;
      if (t < -1e8) continue;
      sBirth[i] = time;
      sSize[i] = Math.max(2, d.r[i] * 2.5);
      sOp[i] = 0.7 + rnd() * 0.5;
      sYaw[i] = rnd() * 6.28;
      putDecal(i, d.x[i], 0.03, d.z[i], sYaw[i], -Math.PI / 2, sSize[i], sOp[i]);
    }
    // Scorch stays SCORCH_LIFE s, then fades over SCORCH_FADE s (checked twice a second).
    if (tick % 30 !== 0) return;
    for (let i = 0; i < SCORCH; i++) {
      if (sBirth[i] < 0) continue;
      const age = time - sBirth[i];
      if (age < SCORCH_LIFE) continue;
      const k = 1 - (age - SCORCH_LIFE) / SCORCH_FADE;
      if (k <= 0) {
        sBirth[i] = -1;
        putDecal(i, 0, 0.03, 0, 0, -Math.PI / 2, 0.0001, 0);
      } else putDecal(i, d.x[i], 0.03, d.z[i], sYaw[i], -Math.PI / 2, sSize[i], sOp[i] * k);
    }
  }

  // ---- knockouts: dizzy stars over people lying out cold ----
  // A plain ring of targets (works without a scene); the stars are
  // particles from the additive pool, so no extra draw call.
  const koWho = new Array(KO_MAX).fill(null);
  const koT = new Float32Array(KO_MAX).fill(-1e9); // birth time
  let koHead = 0;
  const YEL = [1, 0.86, 0.3];
  const isPerson = (t) => !!t && !(t.spec && t.hp === undefined);
  function koAdd(t) {
    let slot = -1;
    for (let i = 0; i < KO_MAX; i++) {
      if (koWho[i] === t) {
        koT[i] = time; // knocked out again: stars from now
        return;
      }
      if (slot < 0 && !koWho[i]) slot = i;
    }
    // Full: the oldest-written slot goes.
    if (slot < 0) {
      slot = koHead;
      koHead = (koHead + 1) % KO_MAX;
    }
    koWho[slot] = t;
    koT[slot] = time;
  }
  // Someone helped up by an ambulance (src/systems/service.js) stops seeing stars.
  function onRevived(e) {
    if (!e) return;
    for (let i = 0; i < KO_MAX; i++) if (koWho[i] === e.target) koWho[i] = null;
  }
  function koCount() {
    let n = 0;
    for (let i = 0; i < KO_MAX; i++) if (koWho[i]) n++;
    return n;
  }
  function stepKo() {
    for (let i = 0; i < KO_MAX; i++) {
      const t = koWho[i];
      if (!t) continue;
      const age = time - koT[i];
      // Up again (woke, revived, respawned) or gone: no more stars.
      if (age >= KO_LIFE || t.removed || t.active === false || (t.fade || 0) > 0 || (t.life && t.life !== 'out' && t.life !== 'down')) {
        koWho[i] = null;
        continue;
      }
      if ((tick + i * 5) % KO_EVERY !== 0 || !G || !near(t.x, t.z)) continue;
      // Three small stars on a slow circle above the head.
      const y = (t.y || 0) + 0.55, ph = time * 3 + i;
      for (let k = 0; k < 3; k++) {
        const a = ph + k * 2.094;
        const ca = Math.cos(a), sa = Math.sin(a);
        add(t.x + ca * 0.35, y, t.z + sa * 0.35, -sa * 1.2, 0.05, ca * 1.2, 0.34, 0.16, 0.1, 1.5, YEL[0], YEL[1], YEL[2], GLOW);
      }
    }
  }
  // Sparks off a hit person: bright yellow streaks, no color on the ground.
  function sparks(x, y, z, n, speed) {
    for (let i = 0; i < n; i++) {
      add(x, y, z, rs() * speed, 0.8 + rnd() * speed * 0.8, rs() * speed, 0.22 + rnd() * 0.25, 0.13, 0.04, 2.1, 1, 0.82, 0.35, STREAK + 8, 9.8, 0.5);
    }
  }
  function hitSparks(e) {
    if (!isPerson(e.target) || !near(e.x, e.z)) return;
    const k = e.kind;
    sparks(e.x, e.y, e.z, Math.max(2, Math.round((k === 'melee' || k === 'ram' ? 6 : 4) * q())), 3.5);
  }
  function knockout(t, kind) {
    koAdd(t);
    if (!near(t.x, t.z)) return;
    const big = kind === 'blast';
    sparks(t.x, (t.y || 0) + 1.0, t.z, Math.max(3, Math.round((big ? 10 : 6) * q())), big ? 5 : 3.5);
    star(t.x, (t.y || 0) + 1.0, t.z, big ? 1.2 : 0.9, 0.18, YEL[0], YEL[1], YEL[2]);
  }

  // ---- wreck parts (carparts.js): doors, wheels, hood, bumper, chunks ----
  const parts = createParts(DEBRIS_MAX);
  const partShown = new Uint8Array(DEBRIS_MAX); // 0 none, 1 box, 2 door, 3 wheel: which mesh holds slot i
  const partSeen = new Int32Array(DEBRIS_MAX).fill(-1);
  const _col = THREE.Color ? new THREE.Color() : null;
  const PRNG = createRng(0x9a27);
  // A loose chunk (props hit by a blast).
  function chunk(x, y, z, vx, vy, vz, sx, sy, sz, hex) {
    const h = Math.sqrt(vx * vx + vz * vz);
    addPart(parts, PART.chunk, x, y, z, Math.sqrt(h * h + vy * vy), Math.atan2(vy, h), Math.atan2(vz, vx), sx, sy, sz, hex, PRNG);
  }
  // 14 to 18 parts per car (tanks, boats and aircraft throw the same mix).
  function wreckDebris(c, x, y, z) {
    landsPer[parts.seq & 63] = 0;
    launchCarParts(parts, c, x, y, z);
  }
  // First ground hit: sparks and dust; at most 4 clatters per blast for audio.
  const LAND = { x: 0, z: 0, part: 'chunk', speed: 0 };
  const PART_NAME = ['chunk', 'door', 'wheel', 'hood', 'bumper', 'panel'];
  const landsPer = new Uint8Array(64);
  function onPartLand(i, sp) {
    const x = parts.x[i], z = parts.z[i];
    const kind = parts.kind[i];
    if (kind === PART.umbrella || kind === PART.lounger || kind === PART.cooler) {
      // A beach prop lands in the sand: a puff, no sparks, no clatter of metal.
      if (sp > 2) sandPuff(x, z, 3, parts.vx[i], parts.vz[i]);
      return;
    }
    if (near(x, z) && sp > 3) {
      const n = Math.max(2, Math.round(5 * q()));
      for (let k = 0; k < n; k++) add(x, 0.1, z, rs() * 4, 1 + rnd() * 3, rs() * 4, 0.25 + rnd() * 0.3, 0.14, 0.05, 2.2, 1, 0.75, 0.3, STREAK + 8, 9.8, 0.5);
      dust(x, 0.2, z, rs() * 0.6, 0.5 + rnd() * 0.4, rs() * 0.6, 0.8, 0.3, 1.3, 0.4, 0.55);
    }
    const b = parts.blast[i];
    const slot = b < 0 ? -1 : b & 63;
    if (slot >= 0 && landsPer[slot] >= 4) return;
    if (slot >= 0) landsPer[slot]++;
    LAND.x = x;
    LAND.z = z;
    LAND.part = PART_NAME[parts.kind[i]] || 'chunk';
    LAND.speed = sp;
    if (game.events && game.events.emit) game.events.emit('partLand', LAND);
  }
  // Which mesh draws a part kind (0 none, 1 box, 2 door, 3 wheel, 4 umbrella, 5 lounge chair, 6 cooler).
  const partWant = (k) => (k === PART.door ? 2 : k === PART.wheel ? 3 : k === PART.umbrella ? 4 : k === PART.lounger ? 5 : k === PART.cooler ? 6 : 1);
  const partMesh = (w) => (w === 2 ? doorMesh : w === 3 ? wheelMesh : w === 4 ? umbrellaMesh : w === 5 ? loungerMesh : w === 6 ? coolerMesh : debrisMesh);
  function stepDebris(dt) {
    stepParts(parts, dt, onPartLand);
    if (!debrisMesh) return;
    let dirtyC = 0;
    for (let i = 0; i < DEBRIS_MAX; i++) {
      const live = parts.age[i] >= 0;
      const want = !live ? 0 : partWant(parts.kind[i]);
      const mesh = partMesh(want);
      if (partShown[i] !== want || (live && partSeen[i] !== parts.gen[i])) {
        // Moved to another mesh (or freed): hide it in the old one.
        if (partShown[i]) {
          const old = partMesh(partShown[i]);
          _m.makeScale(0, 0, 0);
          old.setMatrixAt(i, _m);
          old.instanceMatrix.needsUpdate = true;
        }
        partShown[i] = want;
        if (live) {
          partSeen[i] = parts.gen[i];
          _col.setHex(parts.col[i]);
          mesh.setColorAt(i, _col);
          mesh.instanceColor.needsUpdate = true;
          mesh.visible = true;
          dirtyC++;
        }
      }
      if (!live) continue;
      const sc = partScale(parts, i);
      _e.set(parts.rx[i], parts.ry[i], parts.rz[i]);
      _q.setFromEuler(_e);
      _p.set(parts.x[i], parts.y[i], parts.z[i]);
      _s.set(parts.sx[i] * sc, parts.sy[i] * sc, parts.sz[i] * sc);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);
      mesh.instanceMatrix.needsUpdate = true;
    }
    return dirtyC;
  }

  // ---- weapons ----
  const FLASH = {
    pistol: { s: 0.8, glow: 3.5, sparks: 2, smoke: 0, shell: true },
    smg: { s: 0.7, glow: 3.2, sparks: 2, smoke: 0, shell: true },
    scatter: { s: 1.5, glow: 6, sparks: 7, smoke: 1, shell: true },
    lobber: { s: 1.8, glow: 7, sparks: 5, smoke: 3, shell: false },
  };
  let lastFlashT = -1;
  let lastFlashW = '';
  function muzzle(w, x, y, z, dx, dy, dz) {
    const f = FLASH[w];
    if (!f) return;
    const qq = q();
    // Pellets of one shotgun blast share a single flash.
    if (lastFlashT === time && lastFlashW === w && w === 'scatter') return;
    lastFlashT = time;
    lastFlashW = w;
    const fx = x + dx * 0.35, fy = y + dy * 0.35, fz = z + dz * 0.35;
    add(fx, fy, fz, 0, 0, 0, 0.07, f.s * 0.7, f.s * 1.3, 1.6, 1, 0.82, 0.45, GLOW);
    const k = rnd() * 3.14;
    fixRot(G, add(fx + dx * 0.2, fy, fz + dz * 0.2, 0, 0, 0, 0.06, f.s * 0.6, f.s * 1.6, 1.4, 1, 0.9, 0.6, STREAK), k);
    fixRot(G, add(fx + dx * 0.2, fy, fz + dz * 0.2, 0, 0, 0, 0.06, f.s * 0.5, f.s * 1.3, 1.2, 1, 0.85, 0.5, STREAK), k + 1.57);
    // Light flicker: a wide, faint glow that lights the air and the ground around.
    add(fx, fy, fz, 0, 0, 0, 0.09, f.glow * (0.8 + rnd() * 0.4), f.glow * 1.4, 0.2 + rnd() * 0.12, 1, 0.7, 0.35, GLOW);
    const ns = Math.max(1, Math.round(f.sparks * qq));
    for (let i = 0; i < ns; i++) {
      const sp = 9 + rnd() * 12;
      add(fx, fy, fz, dx * sp + rs() * 2.5, dy * sp + rs() * 2.5, dz * sp + rs() * 2.5, 0.12 + rnd() * 0.08, 0.14, 0.05, 2, 1, 0.8, 0.35, STREAK + 8, 4, 1);
    }
    for (let i = 0; i < Math.round(f.smoke * qq); i++) {
      alpha(fx + dx * 0.4, fy, fz + dz * 0.4, dx * (2 + rnd() * 2) + rs() * 0.6, 0.4 + rnd() * 0.4, dz * (2 + rnd() * 2) + rs() * 0.6, 0.7 + rnd() * 0.4, 0.2, 0.9, 0.35, 0.85, 0.85, 0.85, PUFF, -0.3, 2.5);
    }
    if (f.shell && qq >= 0.5) {
      const sp = 1.5 + rnd();
      const j = alpha(x - dz * 0.1, y - 0.05, z + dx * 0.1, -dz * sp + rs() * 0.4, 1.8 + rnd(), dx * sp + rs() * 0.4, 0.7, 0.07, 0.06, 1, 0.95, 0.72, 0.28, GLOW, 9.8, 0.3, 0);
      if (j >= 0) S.floor[j] = 0.03;
    }
  }

  function tracer(w, x, y, z, dx, dy, dz, hx, hy, hz) {
    if (w === 'wrench' || w === 'lobber' || w === 'fizz') return;
    const qq = q();
    if (qq < 0.5 && (tick & 1)) return;
    const ex = hx - x, ey = hy - y, ez = hz - z;
    const dist = Math.sqrt(ex * ex + ey * ey + ez * ez);
    if (dist < 4 || !near(x, z)) return;
    const speed = 95;
    const j = add(x + dx * 1.2, y + dy * 1.2, z + dz * 1.2, dx * speed, dy * speed, dz * speed,
      Math.min(0.55, Math.max(0.04, (dist - 1.2) / speed)), 0.5, 0.5, 1.5, 1, 0.9, 0.55, STREAK + 8);
    if (j >= 0) G.rotV[j] = 0;
  }

  // Bullet strikes on walls and ground.
  function impact(kind, hx, hy, hz, dx, dy, dz) {
    if (!near(hx, hz)) return;
    const qq = q();
    const hl = Math.sqrt(dx * dx + dz * dz) || 1;
    const nx = -dx / hl, nz = -dz / hl; // faces back toward the shooter
    if (kind === 'wall') {
      star(hx + nx * 0.05, hy, hz + nz * 0.05, 0.4, 0.09, 1, 0.9, 0.6);
      const n = Math.max(1, Math.round(4 * qq));
      for (let i = 0; i < n; i++) {
        const sp = 3 + rnd() * 5;
        add(hx + nx * 0.05, hy, hz + nz * 0.05, nx * sp + rs() * 2.5, 1 + rnd() * 3, nz * sp + rs() * 2.5, 0.25 + rnd() * 0.3, 0.13, 0.05, 2.2, 1, 0.7 + rnd() * 0.2, 0.3, STREAK + 8, 9.8, 0.5);
      }
      dust(hx + nx * 0.1, hy, hz + nz * 0.1, nx * 0.8 + rs() * 0.4, 0.4 + rnd() * 0.4, nz * 0.8 + rs() * 0.4, 0.55 + rnd() * 0.3, 0.2, 0.9, 0.5, 0.72);
      if (qq > 0.6) dust(hx + nx * 0.1, hy, hz + nz * 0.1, nx * 0.4, 0.2, nz * 0.4, 0.8, 0.15, 0.7, 0.35, 0.6);
      hole(hx, hy, hz, nx, nz, false);
    } else if (hy < seaY() + 0.25 && hy < -0.1) {
      // water: a small white splash
      for (let i = 0; i < Math.max(2, Math.round(4 * qq)); i++) {
        alpha(hx, hy, hz, rs() * 0.8, 2 + rnd() * 1.5, rs() * 0.8, 0.5, 0.15, 0.4, 0.8, 0.93, 0.96, 0.98, PUFF, 9.8, 0.6, 0.05);
      }
    } else {
      add(hx, 0.05, hz, 0, 0, 0, 0.07, 0.3, 0.6, 1.2, 1, 0.85, 0.5, GLOW);
      dust(hx, 0.1, hz, rs() * 0.5, 0.9 + rnd() * 0.6, rs() * 0.5, 0.7 + rnd() * 0.3, 0.25, 1.1, 0.55, 0.62);
      const n = Math.max(1, Math.round(3 * qq));
      for (let i = 0; i < n; i++) {
        const j = alpha(hx, 0.05, hz, rs() * 2, 2 + rnd() * 2, rs() * 2, 0.6, 0.07, 0.06, 1, 0.38, 0.32, 0.26, GLOW, 9.8, 0.3, 0);
        if (j >= 0) S.floor[j] = 0.03;
      }
      if (qq > 0.5) {
        for (let i = 0; i < 2; i++) add(hx, 0.08, hz, rs() * 3, 1.5 + rnd() * 2, rs() * 3, 0.3, 0.12, 0.05, 2, 1, 0.75, 0.3, STREAK + 8, 9.8, 0.5);
      }
      hole(hx, 0, hz, 0, 0, true);
    }
  }

  // A hit on a person (sparks and a white star, never blood) or a craft (sparks).
  function onHit(e) {
    const t = e.target;
    const k = e.kind;
    if (!t || k === 'blast' || k === 'fire') return;
    hitSparks(e);
    if (!near(e.x, e.z)) return;
    const qq = q();
    const isCraft = !!(t.spec && t.hp === undefined);
    if (isCraft) {
      if (k === 'ram') return;
      const n = Math.max(2, Math.round(5 * qq));
      for (let i = 0; i < n; i++) {
        add(e.x, e.y, e.z, rs() * 5, 1 + rnd() * 4, rs() * 5, 0.25 + rnd() * 0.3, 0.14, 0.05, 2.2, 1, 0.75, 0.3, STREAK + 8, 9.8, 0.5);
      }
      star(e.x, e.y, e.z, 0.5, 0.09, 1, 0.9, 0.65);
      if (k === 'bullet') hole(e.x, e.y, e.z, 0, 0, true);
      return;
    }
    const big = k === 'melee' || k === 'ram';
    star(e.x, e.y, e.z, big ? 1.1 : 0.75, big ? 0.17 : 0.13);
    if (big) {
      add(e.x, e.y, e.z, 0, 0, 0, 0.2, 0.3, 1.5, 0.7, 1, 1, 1, RING);
    }
    const n = Math.max(1, Math.round((big ? 5 : 3) * qq));
    for (let i = 0; i < n; i++) {
      add(e.x, e.y, e.z, rs() * 3, 0.5 + rnd() * 2, rs() * 3, 0.14 + rnd() * 0.1, 0.18, 0.05, 1.6, 1, 1, 1, GLOW, 4, 1);
    }
    dust(e.x, e.y - 0.2, e.z, rs() * 0.4, 0.3, rs() * 0.4, 0.45, 0.2, 0.7, 0.35, 0.85);
  }

  function onDown(e) {
    const t = e.target;
    if (!t || (t.spec && t.hp === undefined)) return;
    if (t.hp <= 0 || t.hp === undefined) knockout(t, e.kind);
    if (!near(t.x, t.z)) return;
    const n = Math.max(2, Math.round(5 * q()));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28 + rnd();
      dust(t.x + Math.cos(a) * 0.2, 0.12, t.z + Math.sin(a) * 0.2, Math.cos(a) * (1.2 + rnd()), 0.25 + rnd() * 0.3, Math.sin(a) * (1.2 + rnd()), 0.7 + rnd() * 0.3, 0.3, 1.3, 0.5, 0.74);
    }
  }
  function onOut(e) {
    const t = e.target;
    if (!t || (t.spec && t.hp === undefined) || !near(t.x, t.z)) return;
    const n = Math.max(2, Math.round(4 * q()));
    for (let i = 0; i < n; i++) {
      dust(t.x + rs() * 0.4, 0.3, t.z + rs() * 0.4, rs() * 0.3, 0.8 + rnd() * 0.5, rs() * 0.3, 1.1, 0.35, 1.2, 0.35, 0.9);
    }
    add(t.x, 1.0, t.z, 0, 0.6, 0, 0.5, 0.3, 0.9, 0.7, 1, 1, 1, GLOW);
  }

  // ---- explosions ----
  // A cinematic blast from the two shared particle pools (no new draw
  // calls): a one-step flash, a layered fireball (hot core, orange body
  // and red-to-black billows that cool into smoke), a fast ground
  // shockwave and dust skirt, sparks and slow embers with gravity, a
  // rising smoke column that lingers 6 to 10 s and thins, scorch on the
  // ground, and camera shake scaled by distance (off with Reduce motion).
  const MAX_COLUMNS = 6;
  const cols = [];
  for (let i = 0; i < MAX_COLUMNS; i++) cols.push({ on: false, x: 0, y: 0, z: 0, t: 0, dur: 0, k: 1, acc: 0, n: 0 });
  let colHead = 0;
  let reduced = null;
  function reduceMotion() {
    if (reduced === null) {
      reduced = false;
      try {
        const st = game.progress && game.progress.settings;
        if (st && st.reduceMotion) reduced = true;
        else if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) reduced = true;
      } catch {
        reduced = false;
      }
    }
    return !!(game.progress && game.progress.settings && game.progress.settings.reduceMotion) || reduced;
  }
  // Shake kick for a blast at visual scale vs seen from d m: chasecam trauma
  // 1 at the center, a straight line to 0 at 60 m (REVAMP 6.7 layer 10).
  // kick(strength) adds (strength - 1.5) / 18 trauma.
  function shakeFor(vs, d) {
    const t = shakeAt(vs, d);
    return t > 0 ? 1.5 + 18 * t : 0;
  }
  // Small props near a blast (bins, benches, boxes) throw a few chunks.
  const PROP_HEX = { bin: 0x2f4a3a, bench: 0x8a6a48, hydrant: 0xb23a2c, mailbox: 0x2d4f8a, planter: 0x6a5a48, barrier: 0xd7a02b, meter: 0x555a60, bikes: 0x444444 };
  function scatterProps(x, z, r) {
    const list = game.city && game.city.furniture;
    if (!list || !debrisMesh) return;
    let n = 0;
    const lim = r * 1.2;
    for (let i = 0; i < list.length && n < 5; i++) {
      const f = list[i];
      const dx = f.x - x, dz = f.z - z;
      const d2 = dx * dx + dz * dz;
      if (d2 > lim * lim) continue;
      const d = Math.sqrt(d2) || 1;
      const k = 1 - d / lim;
      const hex = PROP_HEX[f.type] || 0x666666;
      chunk(f.x, 0.4, f.z, (dx / d) * (5 + 9 * k), 4 + 7 * k, (dz / d) * (5 + 9 * k), 0.28, 0.3, 0.28, hex);
      n++;
    }
  }
  // Live blasts: the smoke roll starts BLAST.roll.t0 after the flash.
  const MAX_BLASTS = 4;
  const blasts = [];
  for (let i = 0; i < MAX_BLASTS; i++) blasts.push({ on: false, x: 0, y: 0, z: 0, vs: 1, t: 0, rolled: false, air: false });
  let blastHead = 0;
  // Layer counts of the last blast (tests and the shot scripts read them).
  const last = { flash: 0, light: 0, fire: 0, roll: 0, ring: 0, dust: 0, sparks: 0, vs: 0, mines: 0, mAlpha: 0, mAdd: 0, mChunks: 0 };
  // Merged mine blasts (core/mines.js): the rising fireball, the stem and
  // the cap of the smoke column are fed over a few seconds from here. All
  // of it goes through the two particle pools and the part pool: no new
  // meshes, materials or draw calls.
  const MAX_MEGA = 2;
  const megas = [];
  for (let i = 0; i < MAX_MEGA; i++) megas.push({ on: false, x: 0, y: 0, z: 0, vs: 1, level: 0, R: 0, t: 0, capY: 0, stem: 0, cap: 0, stemN: 0, capN: 0, stemT: 1, shook: 0 });
  let megaHead = 0;
  const MFX = {}, MPLAN = {};
  function megaBlast(e, x, gy, z, vs, R, qq, calm, air) {
    const fx = mineFx(e.level, qq, MFX);
    const pl = mineBlast(e.count, MPLAN);
    const L = e.level;
    let nAdd = 0, nAlpha = 0;
    // White-out flash and the hot dome.
    nAdd += add(x, gy + 2 * vs, z, 0, 0, 0, 0.12 + 0.1 * L, R * 1.6, R * 2.6, 3 * calm, 1, 0.98, 0.92, GLOW) >= 0;
    nAdd += add(x, gy + 1.5 * vs, z, 0, 2 * vs, 0, 0.5 + 0.5 * L, R * 0.7, R * 1.3, 1.5 * calm, 1, 0.72, 0.34, GLOW) >= 0;
    // The same flash in the alpha pool: additive light alone washes out against a bright day sky.
    nAlpha += alpha(x, gy + 2 * vs, z, 0, 0, 0, 0.22 + 0.2 * L, R * 0.9, R * 2, 0.95 * calm, 1, 0.99, 0.93, GLOW, 0, 0, 0) >= 0;
    // Shockwave rings: a bright fast one out to the real blast radius, a
    // slower pale one past it, and at high levels a ring up at the cap.
    if (!air) {
      nAdd += add(x, 0.35, z, 0, 0, 0, 0.35 + 0.25 * L, 2, R * 2, 1.3, 1, 0.93, 0.78, RING + 4) >= 0;
      nAdd += add(x, 0.3, z, 0, 0, 0, 0.9 + 0.9 * L, R * 0.5, R * 3.2, 0.7, 0.9, 0.86, 0.8, RING + 4) >= 0;
    }
    if (fx.rings > 2) nAdd += add(x, gy + pl.capY * 0.55, z, 0, pl.capY * 0.1, 0, 1.6, R * 0.3, R * 1.9, 0.5, 0.95, 0.93, 0.9, RING + 4) >= 0;
    // Fire billows in the alpha pool (additive fire washes out in daylight):
    // orange, cooling to black as they roll up.
    for (let i = 0; i < fx.core; i++) {
      const a = (i / fx.core) * 6.28 + rnd(), rr = rnd() * 2.2 * vs;
      const j = alpha(x + Math.cos(a) * rr, gy + (0.8 + rnd() * 2.5) * vs, z + Math.sin(a) * rr, Math.cos(a) * 2.5 * vs, pl.capY * (0.25 + rnd() * 0.3), Math.sin(a) * 2.5 * vs,
        1.6 + rnd() * 0.6 + 1.4 * L, 3.5 * vs, (7 + rnd() * 2) * vs, 1, 1, 0.55, 0.12, PUFF, -0.3, 0.9, 0.03);
      tintP(S, j, 0.1, 0.08, 0.07);
      if (j >= 0) S.rotV[j] = rs() * 0.4;
      nAlpha += j >= 0;
    }
    // Rising fireball: hot puffs that climb the stem and cool to dark red.
    for (let i = 0; i < fx.fire; i++) {
      const a = rnd() * 6.28, rr = rnd() * 1.6 * vs;
      const j = add(x + Math.cos(a) * rr, gy + (0.5 + rnd() * 2) * vs, z + Math.sin(a) * rr, Math.cos(a) * 1.5 * vs, pl.capY * (0.45 + rnd() * 0.4), Math.sin(a) * 1.5 * vs,
        1.1 + rnd() * 0.5 + 1.2 * L, 3 * vs, (6 + rnd() * 3) * vs, 1.25, 1, 0.9, 0.62, PUFF, -0.4, 0.8);
      tintP(G, j, 0.5, 0.08, 0.02);
      nAdd += j >= 0;
    }
    // Burning bits thrown far and high.
    for (let i = 0; i < fx.embers; i++) {
      const a = rnd() * 6.28, sp = (8 + rnd() * 16) * (1 + L);
      const j = add(x, gy + 0.8, z, Math.cos(a) * sp, (8 + rnd() * 16) * (1 + 0.8 * L), Math.sin(a) * sp, 1.2 + rnd() * 1.6, 0.4, 0.1, 2.4, 1, 0.6 + rnd() * 0.25, 0.2, STREAK + 8, 9.8, 0.15);
      if (j >= 0) G.floor[j] = 0.05;
      nAdd += j >= 0;
    }
    // Dust wall racing out along the ground.
    if (!air) {
      const tone = dustTone(game.city && game.city.lotTypeAt ? game.city.lotTypeAt(x, z) : '');
      for (let i = 0; i < fx.skirt; i++) {
        const a = (i / fx.skirt) * 6.28 + rnd() * 0.3;
        const sp = R * (0.9 + rnd() * 0.5);
        const k = 0.8 + rnd() * 0.3;
        nAlpha += alpha(x + Math.cos(a) * 2 * vs, 0.8, z + Math.sin(a) * 2 * vs, Math.cos(a) * sp, 0.6 + rnd() * 1.5, Math.sin(a) * sp, 1.6 + rnd() * 0.8 + L, 2.5 * vs, 6.5 * vs, 0.5, tone[0] * k, tone[1] * k, tone[2] * k, PUFF, -0.15, 1.2, 0.06) >= 0;
      }
    }
    // Dark chunks from the part pool.
    for (let i = 0; i < fx.chunks; i++) {
      const a = rnd() * 6.28, sp = (6 + rnd() * 12) * (1 + L), sz = 0.25 + rnd() * 0.35;
      chunk(x + Math.cos(a) * vs, gy + 0.5, z + Math.sin(a) * vs, Math.cos(a) * sp, (7 + rnd() * 10) * (1 + 0.7 * L), Math.sin(a) * sp, sz, sz * 0.7, sz, rnd() < 0.5 ? 0x2a2826 : 0x4a4640);
    }
    const m = megas[megaHead];
    megaHead = (megaHead + 1) % MAX_MEGA;
    m.on = true;
    m.x = x;
    m.y = gy;
    m.z = z;
    m.vs = vs;
    m.level = L;
    m.R = R;
    m.t = 0;
    m.capY = pl.capY;
    m.stemN = fx.stem;
    m.capN = fx.cap;
    m.stem = 0;
    m.cap = 0;
    m.stemT = 1.2 + pl.columnT * 0.45;
    m.shook = 0;
    last.mines = e.count;
    last.mAlpha = nAlpha + fx.stem + fx.cap;
    last.mAdd = nAdd;
    last.mChunks = fx.chunks;
  }
  // Feed the stem (from the flash on) and the cap (once the fire has risen).
  function stepMegas(dt) {
    for (let i = 0; i < MAX_MEGA; i++) {
      const m = megas[i];
      if (!m.on) continue;
      m.t += dt;
      const vs = m.vs, L = m.level;
      // Aftershock rumble: two more shake kicks.
      if (m.shook < 2 && m.t > 0.18 + 0.22 * m.shook) {
        m.shook++;
        if (game.chase && game.chase.kick && !reduceMotion()) {
          const sh = shakeFor(vs * 0.7, Math.sqrt(dist2(m.x, m.z)));
          if (sh > 1.5) game.chase.kick(sh);
        }
      }
      const wantStem = Math.min(m.stemN, Math.floor(Math.sqrt(m.t / m.stemT) * m.stemN)); // most of it early
      while (m.stem < wantStem) {
        m.stem++;
        const g = 0.1 + rnd() * 0.1, hot = m.t < 0.8 ? 1 : 0;
        const w = (0.8 + 0.8 * L) * vs;
        const j = alpha(m.x + rs() * w, m.y + 0.5 + rnd() * 2, m.z + rs() * w, rs() * 0.6, m.capY * (0.4 + rnd() * 0.25), rs() * 0.6, 4 + rnd() * 2 + 3 * L, 2.2 * vs, (3.6 + rnd()) * vs, 0.95, hot ? 0.9 : g * 1.6, hot ? 0.4 : g * 1.3, hot ? 0.12 : g, PUFF, -0.25, 0.75, 0.05);
        tintP(S, j, g, g * 0.96, g * 0.92);
        if (j >= 0) S.rotV[j] = rs() * 0.3;
      }
      const capT0 = 0.55, capT1 = 1.5 + 0.8 * L;
      const wantCap = m.t < capT0 ? 0 : Math.min(m.capN, Math.floor(((m.t - capT0) / (capT1 - capT0)) * m.capN));
      while (m.cap < wantCap) {
        m.cap++;
        const a = (m.cap / m.capN) * 6.28 * 2.6 + rnd() * 0.5;
        const sp = (2.5 + rnd() * 3.5) * vs;
        const g = 0.12 + rnd() * 0.12, hot = m.cap < m.capN * 0.25 ? 1 : 0;
        const j = alpha(m.x + Math.cos(a) * vs, m.y + m.capY * (0.5 + rnd() * 0.25), m.z + Math.sin(a) * vs, Math.cos(a) * sp, m.capY * (0.12 + rnd() * 0.1), Math.sin(a) * sp,
          hot ? 2.2 + rnd() : 4 + rnd() * 2 + 4 * L, 3.5 * vs, (7 + rnd() * 3) * vs, 0.95, hot ? 0.85 : g * 1.8, hot ? 0.36 : g * 1.4, hot ? 0.1 : g, PUFF, -0.12, 0.55, 0.08);
        tintP(S, j, hot ? 0.03 : g, hot ? 0.03 : g * 0.97, hot ? 0.03 : g * 0.95);
        if (j >= 0) S.rotV[j] = rs() * 0.2;
      }
      if (m.t > m.stemT && m.t > capT1) m.on = false;
    }
  }
  function onExplosion(e) {
    const x = e.x, y = Math.max(0, e.y), z = e.z;
    const R = Math.max(3, e.radius || 6);
    const vs = e.vs > 0 ? e.vs : blastScale(R, e.scale, !!e.craft);
    const d2 = dist2(x, z);
    const dd = Math.sqrt(d2);
    if (!e.puff && game.chase && game.chase.kick && !reduceMotion()) {
      const sh = shakeFor(vs, dd);
      if (sh > 1.5) game.chase.kick(sh);
    }
    if (e.craft) wreckDebris(e.craft, x, y, z);
    if (e.puff) {
      if (e.paint > 0) {
        // A paint bomb's burst: a splash of its color, thrown up and out (the same puffs, tinted).
        const r = ((e.paint >> 16) & 255) / 255, g = ((e.paint >> 8) & 255) / 255, b = (e.paint & 255) / 255;
        for (let i = 0; i < 10; i++) alpha(x + rs(), y + 0.3, z + rs(), rs() * 6, 2 + rnd() * 4, rs() * 6, 1.4, 0.8, 3, 0.9, r, g, b, PUFF, 4, 2.2);
        return;
      }
      for (let i = 0; i < 4; i++) dust(x + rs(), y + 0.3, z + rs(), rs() * 2, 1 + rnd() * 2, rs() * 2, 0.8, 0.6, 2, 0.5, 0.45);
      return;
    }
    if (!e.puff) scatterProps(x, z, R);
    if (d2 > (e.vs > 0 ? 420 * 420 : 240 * 240)) return;
    const qq = q();
    const air = y > 3;
    const gy = air ? y : (y < 0.5 ? 0.4 : y);
    const calm = reduceMotion() ? 0.5 : 1; // softer flash with Reduce motion
    last.vs = vs;
    let n = 0;
    // 1. Flash (frame 0) and the warm light it throws on the street and the
    // walls round it for 0.35 s: a flat glow 60 m across on the ground and a
    // soft upright one in the air (pooled sprites; no real light).
    const L = BLAST.light;
    n += add(x, gy + 0.8, z, 0, 0, 0, BLAST.flash.life, BLAST.flash.d * vs, BLAST.flash.d * vs * 1.2, 3.2 * calm, 1, 0.97, 0.84, GLOW) >= 0;
    n += add(x, gy + 0.6, z, 0, 0, 0, BLAST.flash.life * 2, BLAST.flash.d * vs * 2.2, BLAST.flash.d * vs * 2.6, 1.4 * calm, 1, 0.9, 0.6, GLOW) >= 0;
    last.flash = n;
    n = 0;
    if (!air) n += add(x, 0.15, z, 0, 0, 0, L.life, L.r * 2 * vs, L.r * 2.1 * vs, 1.25 * calm, L.rgb[0], L.rgb[1], L.rgb[2], GLOW + 4) >= 0;
    n += add(x, gy + 3 * vs, z, 0, 0, 0, L.life * 0.85, L.r * 1.3 * vs, L.r * 1.4 * vs, 0.55 * calm, L.rgb[0], L.rgb[1] * 0.9, L.rgb[2] * 0.8, GLOW) >= 0;
    last.light = n;
    // 2. Fireball: three additive billboards, 2 m to 7 m radius by 0.25 s,
    // white to yellow to orange to dark red, gone by 0.7 s; a hot core inside.
    const F = BLAST.fire;
    const end = fireRadius(1, F.life) * 2;
    n = 0;
    for (let i = 0; i < F.n; i++) {
      const a = (i / F.n) * 6.28 + rnd() * 0.6, rr = 0.6 * vs;
      const j = add(x + Math.cos(a) * rr, gy + 0.6 * vs + i * 0.5 * vs, z + Math.sin(a) * rr, Math.cos(a) * 1.2 * vs, (1.5 + rnd() * 1.5) * vs, Math.sin(a) * 1.2 * vs,
        F.life * (0.9 + rnd() * 0.1), F.r0 * 2 * vs, end * vs * (0.85 + rnd() * 0.2), 1.3, 1, 0.84, 0.5, PUFF, -0.6, 2.2);
      tintP(G, j, 0.5, 0.07, 0.03);
      n += j >= 0;
    }
    last.fire = n;
    const core = Math.max(2, Math.round(3 * qq));
    for (let i = 0; i < core; i++) {
      const j = add(x + rs() * 0.8 * vs, gy + 0.6 + rnd() * vs, z + rs() * 0.8 * vs, rs() * 0.8, 2 + rnd() * 2, rs() * 0.8, 0.28 + rnd() * 0.12, 2.5 * vs, 7 * vs, 1.35, 1, 0.9, 0.55, PUFF, -0.5, 1.5);
      tintP(G, j, 1, 0.37, 0.12);
    }
    // Red billows that cool to black (alpha pool), rolling through the fire.
    const bill = Math.max(3, Math.round(5 * qq));
    for (let i = 0; i < bill; i++) {
      const a = (i / bill) * 6.28 + rnd() * 1.2, rr = rnd() * 2.5 * vs;
      const j = alpha(x + Math.cos(a) * rr, gy + 0.8 + rnd() * 2 * vs, z + Math.sin(a) * rr, Math.cos(a) * 3 * vs, (3 + rnd() * 3) * vs, Math.sin(a) * 3 * vs, 1.1 + rnd() * 0.5, 4 * vs, 11 * vs, 0.9, 0.95, 0.38, 0.1, PUFF, -0.3, 1.5, 0.05);
      tintP(S, j, 0.08, 0.07, 0.065);
      if (j >= 0) S.rotV[j] = rs() * 0.5;
    }
    // 4. Pressure ring (0 to 16 m in 0.3 s) and a slower dusty one; 5. the dust
    // skirt along the ground, colored by what lies under the blast.
    n = 0;
    if (!air) {
      n += add(x, 0.3, z, 0, 0, 0, BLAST.ring.life, 1, BLAST.ring.r * 2 * vs, 1.1, 1, 0.9, 0.66, RING + 4) >= 0;
      alpha(x, 0.22, z, 0, 0, 0, 0.8, 2 * vs, BLAST.ring.r * 2.2 * vs, 0.55, 0.8, 0.74, 0.66, RING + 4, 0, 0, 0.02);
      const tone = dustTone(game.city && game.city.lotTypeAt ? game.city.lotTypeAt(x, z) : '');
      const D = BLAST.dust;
      const nd = Math.max(5, Math.round(D.n * qq));
      let m = 0;
      for (let i = 0; i < nd; i++) {
        const a = (i / nd) * 6.28 + rnd() * 0.4;
        const sp = D.v * vs * (0.8 + rnd() * 0.4);
        const k = 0.85 + rnd() * 0.3;
        m += alpha(x + Math.cos(a) * vs, 0.5, z + Math.sin(a) * vs, Math.cos(a) * sp, 0.4 + rnd() * 0.8, Math.sin(a) * sp, D.life * (0.85 + rnd() * 0.3), 1.6 * vs, 5.5 * vs, 0.6, tone[0] * k, tone[1] * k, tone[2] * k, PUFF, -0.2, 1.1, 0.05) >= 0;
      }
      last.dust = m;
    } else {
      // In the air the ring stands up: a flat disc seen from the side.
      n += add(x, y, z, 0, 0, 0, BLAST.ring.life, 1, BLAST.ring.r * 1.6 * vs, 0.9, 1, 0.88, 0.6, RING) >= 0;
      last.dust = 0;
    }
    last.ring = n;
    // 6. Sparks (fast, gravity) and embers (slow, glowing, drifting).
    const SP = BLAST.sparks;
    const nsp = Math.max(8, Math.round(SP.n * qq * Math.min(1.5, vs)));
    n = 0;
    for (let i = 0; i < nsp; i++) {
      const a = rnd() * 6.28, sp = (6 + rnd() * 14) * (0.6 + 0.4 * vs);
      n += add(x, gy + 0.5, z, Math.cos(a) * sp, (5 + rnd() * 12) * (0.6 + 0.4 * vs), Math.sin(a) * sp, SP.life0 + rnd() * (SP.life1 - SP.life0), 0.26, 0.06, 2.4, 1, 0.62 + rnd() * 0.25, 0.22, STREAK + 8, 9.8, 0.2) >= 0;
    }
    last.sparks = n;
    // Glowing embers: thrown up, drifting down slowly and cooling from
    // yellow to coral while they twinkle out (more of them on High).
    const nem = Math.max(5, Math.round(20 * qq));
    for (let i = 0; i < nem; i++) {
      const a = rnd() * 6.28, sp = (1 + rnd() * 5) * vs;
      const j = add(x + rs() * 3 * vs, gy + rnd() * 2.4 * vs, z + rs() * 3 * vs, Math.cos(a) * sp, 3 + rnd() * 8 * vs, Math.sin(a) * sp, 2 + rnd() * 2, 0.24, 0.08, 2.1, 1, 0.78 + rnd() * 0.15, 0.25, GLOW, 1.6, 0.9);
      if (j >= 0) {
        G.floor[j] = 0.05;
        tintP(G, j, 1, 0.37, 0.36);
      }
    }
    // The shockwave: a fast camera-facing ring round the fireball and a
    // faint warm haze ring after it (the heat shimmer, as a sprite).
    add(x, gy + 1.2 * vs, z, 0, 0, 0, 0.28, 2 * vs, 30 * vs, 0.75 * calm, 1, 0.88, 0.68, RING);
    alpha(x, gy + 1.2 * vs, z, 0, 0.4, 0, 0.7, 4 * vs, 22 * vs, 0.16, 0.95, 0.88, 0.8, RING, 0, 0, 0.05);
    // 3. Smoke roll from 0.08 s (stepBlasts), then the column that keeps feeding.
    const bl = blasts[blastHead];
    blastHead = (blastHead + 1) % MAX_BLASTS;
    bl.on = true;
    bl.x = x;
    bl.y = gy;
    bl.z = z;
    bl.vs = vs;
    bl.t = 0;
    bl.rolled = false;
    bl.air = air;
    last.roll = 0;
    const c = cols[colHead];
    colHead = (colHead + 1) % MAX_COLUMNS;
    c.on = true;
    c.x = x;
    c.y = gy;
    c.z = z;
    c.t = 0;
    c.dur = e.vs > 0 ? 2.4 + 6.5 * e.level : 2.4 + R * 0.08;
    c.k = Math.min(3, vs * 1.25);
    c.acc = 0;
    if (e.vs > 0 && e.count > 1) megaBlast(e, x, gy, z, vs, R, qq, calm, air);
    // Big and huge blasts (bombs, missiles, shells, tanks, jets): a second
    // shockwave and thrown black billows.
    if (e.size === 'big' || e.size === 'huge') {
      const hk = e.size === 'huge' ? 1.35 : 1;
      if (!air && !(e.vs > 0)) alpha(x, 0.3, z, 0, 0, 0, 1.2 * hk, 3 * vs, 30 * vs * hk, 0.45, 0.62, 0.58, 0.52, RING + 4, 0, 0, 0.03);
      const nh = Math.max(4, Math.round(10 * qq * hk));
      for (let i = 0; i < nh; i++) {
        const a = rnd() * 6.28, sp = (6 + rnd() * 10) * vs;
        const j = alpha(x, gy + 0.6, z, Math.cos(a) * sp, (9 + rnd() * 12) * vs, Math.sin(a) * sp, 1.6 + rnd() * 0.8, 0.5, 0.4, 1, 0.14, 0.12, 0.1, PUFF, 9.8, 0.1, 0);
        if (j >= 0) S.floor[j] = 0.1;
      }
    }
  }
  // The smoke roll: 8 to 12 dark puffs from 0.08 s, rising 3 m/s and thrown
  // out so smoke is seen 12 m from the center by 0.5 s; each lives 2.5 s.
  function stepBlasts(dt, qq) {
    const RL = BLAST.roll;
    for (let i = 0; i < MAX_BLASTS; i++) {
      const b = blasts[i];
      if (!b.on) continue;
      b.t += dt;
      if (b.rolled) {
        if (b.t > 3) b.on = false;
        continue;
      }
      if (b.t < RL.t0) continue;
      b.rolled = true;
      const n = Math.round(RL.n0 + (RL.n1 - RL.n0) * qq);
      let m = 0;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * 6.28 + rnd() * 0.5;
        const v = ROLL_V[k % ROLL_V.length] * b.vs;
        const g = 0.07 + rnd() * 0.07;
        const j = alpha(b.x + Math.cos(a) * b.vs, b.y + 0.8 + rnd() * 1.5 * b.vs, b.z + Math.sin(a) * b.vs, Math.cos(a) * v, RL.rise * (0.8 + rnd() * 0.4) + (b.air ? Math.sin(a) * v * 0.3 : 0), Math.sin(a) * v,
          RL.life * (0.9 + rnd() * 0.2), ROLL_S0 * b.vs, ROLL_S1 * b.vs, 0.8, g * 2.4, g * 1.4, g, PUFF, -0.05, RL.drag, 0.04);
        tintP(S, j, g, g * 0.96, g * 0.92);
        if (j >= 0) S.rotV[j] = rs() * 0.4;
        m += j >= 0;
      }
      if (b === blasts[(blastHead + MAX_BLASTS - 1) % MAX_BLASTS]) last.roll = m;
    }
  }
  // Feed the lingering smoke columns.
  function stepColumns(dt, qq) {
    for (let i = 0; i < MAX_COLUMNS; i++) {
      const c = cols[i];
      if (!c.on) continue;
      c.t += dt;
      if (c.t > c.dur) {
        c.on = false;
        continue;
      }
      if (!S) continue;
      c.acc += dt * (9 * qq + 1);
      while (c.acc >= 1) {
        c.acc -= 1;
        const f = c.t / c.dur; // thins toward the end of the feed
        const g = 0.14 + rnd() * 0.14;
        const k = c.k;
        const j = alpha(c.x + rs() * 0.5 * k, c.y + 0.4, c.z + rs() * 0.5 * k, rs() * 0.5 + 0.3, (5 - f * 2) * (k * 0.5 + 0.6), rs() * 0.5, 6 + rnd() * 4, 1.6 * k + 0.8, (5 + 3 * k) * (1 - f * 0.3), 0.7 * (1 - f * 0.5), g, g, g * 1.05, PUFF, -0.05, 0.4, 0.08);
        if (j >= 0) S.rotV[j] = rs() * 0.25;
      }
    }
  }

  // ---- burning craft: flames, embers and smoke ----
  const MAX_BURN = 4;
  const burn = [];
  for (let i = 0; i < MAX_BURN; i++) burn.push({ c: null, a: 0, b: 0, s: 0, f: 0 });
  function onBurning(e) {
    const c = e.craft;
    if (!c) return;
    for (let i = 0; i < MAX_BURN; i++) {
      if (burn[i].c === c) {
        if (!e.on) burn[i].c = null;
        return;
      }
    }
    if (!e.on) return;
    for (let i = 0; i < MAX_BURN; i++) {
      if (!burn[i].c) {
        burn[i].c = c;
        burn[i].a = burn[i].b = burn[i].s = burn[i].f = 0;
        return;
      }
    }
  }
  // One opaque flame puff of the fire's body (blastplan.js FIRE_BODY).
  function fireBody(px, py, pz, vx, vz, k) {
    const F = FIRE_BODY;
    const j = alpha(px, py, pz, rs() * 0.35 + vx, F.rise * (0.7 + 0.6 * rnd()) * (0.6 + 0.4 * k), rs() * 0.35 + vz,
      F.life * (0.8 + 0.5 * rnd()), F.s0 * (0.6 + 0.4 * k), F.s1 * (0.6 + 0.4 * k), 0.95, 1.35, 0.5 + 0.22 * rnd(), 0.1, PUFF, -0.5, 1.1, 0.04);
    tintP(S, j, 0.16, 0.05, 0.03);
    if (j >= 0) S.rotV[j] = rs() * 1.2;
  }
  function stepBurn(dt, qq) {
    const gq = game.quality == null ? 1 : +game.quality || 1;
    for (let i = 0; i < MAX_BURN; i++) {
      const bn = burn[i];
      const c = bn.c;
      if (!c) continue;
      if (c.removed || !c.burning) {
        bn.c = null;
        continue;
      }
      if (!near(c.x, c.z)) continue;
      const sp = c.spec || {};
      const len = (sp.length || 4) * 0.5, wid = (sp.width || 1.8) * 0.5, h = (sp.height || 1.4);
      const ch = Math.cos(c.heading || 0), sh = Math.sin(c.heading || 0);
      const y0 = (c.y || 0);
      bn.a += dt * 30 * qq;
      while (bn.a >= 1) {
        bn.a -= 1;
        const lx = rs() * len * 0.8, lz = rs() * wid * 0.7;
        const px = c.x + ch * lx - sh * lz, pz = c.z + sh * lx + ch * lz;
        add(px, y0 + h * 0.5, pz, rs() * 0.4 + (c.vx || 0) * 0.3, 2 + rnd() * 2.5, rs() * 0.4 + (c.vz || 0) * 0.3, 0.5 + rnd() * 0.35, 2.6, 0.7, 1, 1, 0.5 + rnd() * 0.25, 0.1, PUFF, -0.6, 1.2);
      }
      bn.b += dt * 7 * qq;
      while (bn.b >= 1) {
        bn.b -= 1;
        const lx = rs() * len * 0.6, lz = rs() * wid * 0.5;
        const px = c.x + ch * lx - sh * lz, pz = c.z + sh * lx + ch * lz;
        add(px, y0 + h * 0.5, pz, 0, 0.6, 0, 0.22, 2.2, 3.4, 0.6, 1, 0.8, 0.45, GLOW);
        add(px, y0 + h * 0.7, pz, rs() * 2, 3 + rnd() * 3, rs() * 2, 0.5 + rnd() * 0.5, 0.12, 0.04, 2.2, 1, 0.7, 0.25, STREAK + 8, 4, 0.5);
      }
      const lit = smokeGlow(gq, 1);
      bn.s += dt * 9 * qq;
      while (bn.s >= 1) {
        bn.s -= 1;
        const g = 0.07 + rnd() * 0.08;
        const j = alpha(c.x + rs() * len * 0.5, y0 + h * 0.9, c.z + rs() * wid, rs() * 0.5, 2.5 + rnd() * 1.5, rs() * 0.5, 2 + rnd() * 1.2, 1, 3.4, 0.55,
          g + 0.5 * lit, g + 0.2 * lit, g + 0.05 * lit, PUFF, -0.1, 0.5, 0.1);
        if (lit > 0) tintP(S, j, g, g, g);
      }
      const fr = fireBodyRate(gq, 1);
      if (fr > 0) {
        bn.f += dt * fr;
        while (bn.f >= 1) {
          bn.f -= 1;
          const lx = rs() * len * 0.7, lz = rs() * wid * 0.6;
          fireBody(c.x + ch * lx - sh * lz, y0 + h * 0.55, c.z + sh * lx + ch * lz, (c.vx || 0) * 0.3, (c.vz || 0) * 0.3, 1);
        }
        // Firelight on the road under the car.
        if ((tick & 7) === 2) add(c.x, y0 + 0.12, c.z, 0, 0, 0, 0.3, 8, 9, 0.4, 1, 0.5, 0.18, GLOW + 4);
      }
    }
  }

  // ---- burnt hulls (combat.hulls): flames for the first 12 s, smoke the
  // whole 60 s, thinning as the hull cools and sinks away ----
  const HULL_FLAME_T = 12, STEAM_T = 4;
  function stepHulls(dt, qq) {
    const gq = game.quality == null ? 1 : +game.quality || 1;
    const list = game.combat && game.combat.hulls;
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!c || c.removed || !near(c.x, c.z)) continue;
      const t = c.wreckT || 0;
      const fade = c.wreckFade || 0;
      const sp = c.spec || {};
      const len = (sp.length || 4) * 0.5, wid = (sp.width || 1.8) * 0.5, h = sp.height || 1.4;
      const ch = Math.cos(c.heading || 0), sh = Math.sin(c.heading || 0);
      const top = (c.y || 0) + h * 0.75;
      const hot = t < HULL_FLAME_T && !c.doused ? 1 - t / HULL_FLAME_T : 0;
      // Put out by a fire truck (src/systems/service.js): white steam for
      // STEAM_T s, then the thin gray column.
      const steam = c.doused && t - (c.dousedWreck || 0) < STEAM_T ? 1 - (t - (c.dousedWreck || 0)) / STEAM_T : 0;
      if (hot > 0) {
        // Flames licking out of the cabin and engine bay, a warm glow under them.
        c.fxFlame = (c.fxFlame || 0) + dt * (6 + 22 * hot) * qq;
        while (c.fxFlame >= 1) {
          c.fxFlame -= 1;
          const lx = rs() * len * 0.75, lz = rs() * wid * 0.6;
          const px = c.x + ch * lx - sh * lz, pz = c.z + sh * lx + ch * lz;
          const j = add(px, top - h * 0.2, pz, rs() * 0.3, 1.6 + rnd() * 2.2 * (0.5 + hot), rs() * 0.3, 0.45 + rnd() * 0.35, 1.1 + hot * 1.2, 0.5, 1, 1, 0.55 + rnd() * 0.25, 0.12, PUFF, -0.6, 1.2);
          tintP(G, j, 0.6, 0.12, 0.03);
          if (rnd() < 0.12) add(px, top, pz, rs() * 1.5, 2.5 + rnd() * 3, rs() * 1.5, 0.6 + rnd() * 0.6, 0.1, 0.04, 2.2, 1, 0.7, 0.25, STREAK + 8, 4, 0.5);
        }
        const fr = fireBodyRate(gq, hot);
        if (fr > 0) {
          c.fxBody = (c.fxBody || 0) + dt * fr;
          while (c.fxBody >= 1) {
            c.fxBody -= 1;
            const lx = rs() * len * 0.7, lz = rs() * wid * 0.55;
            fireBody(c.x + ch * lx - sh * lz, top - h * 0.25, c.z + sh * lx + ch * lz, 0, 0, hot);
          }
        }
        if ((tick & 7) === 0) add(c.x, top, c.z, 0, 0, 0, 0.3, 3 + 3 * hot, 4 + 3 * hot, 0.35 * hot + 0.1, 1, 0.55, 0.2, GLOW);
        // Firelight on the road round the hull.
        if ((tick & 7) === 4) add(c.x, 0.12, c.z, 0, 0, 0, 0.3, 8 + 6 * hot, 9 + 6 * hot, 0.45 * hot + 0.12, 1, 0.5, 0.18, GLOW + 4);
      }
      // Smoke: thick and black while it burns, then a gray column that
      // thins as the hull cools and sinks away.
      const rate = (c.doused ? 1.2 + 7 * steam : 2.6 + 6 * hot) * (1 - fade * 0.8) * (0.4 + 0.6 * qq);
      c.fxSmoke = (c.fxSmoke || 0) + dt * rate;
      while (c.fxSmoke >= 1) {
        c.fxSmoke -= 1;
        const g = steam > 0 ? 0.85 + rnd() * 0.12 : hot > 0 ? 0.06 + rnd() * 0.06 : 0.16 + rnd() * 0.12;
        const life = hot > 0 ? 4.5 + rnd() * 2.5 : 5 + rnd() * 2.5;
        const lit = steam > 0 ? 0 : smokeGlow(gq, hot);
        const j = alpha(c.x + rs() * len * 0.5, top, c.z + rs() * wid * 0.6, rs() * 0.4 + 0.3, 1.5 + rnd() * 1.2 + hot * 1.6, rs() * 0.4, life, 1.4 + hot, 5.5 + hot * 3, 0.55 + 0.25 * hot,
          g + 0.5 * lit, g + 0.2 * lit, g * 1.05 + 0.05 * lit, PUFF, -0.06, 0.4, 0.1);
        if (lit > 0) tintP(S, j, g, g, g * 1.05);
        if (j >= 0) S.rotV[j] = rs() * 0.3;
      }
    }
  }

  // ---- projectiles in flight (rocket trail, fizz sparks) ----
  function stepProjectiles(qq) {
    const list = game.combat && game.combat.projectiles;
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (!p.active || !near(p.x, p.z)) continue;
      if (p.weapon === 'lobber') {
        add(p.x, p.y, p.z, 0, 0, 0, 0.07, 0.8, 0.5, 1.4, 1, 0.7, 0.3, GLOW);
        if ((tick & 1) === 0 || qq > 0.7) {
          const g = 0.75 + rnd() * 0.15;
          alpha(p.x - p.vx * 0.01, p.y, p.z - p.vz * 0.01, rs() * 0.3, 0.2, rs() * 0.3, 0.9, 0.25, 1.2, 0.5, g, g, g, PUFF, -0.1, 1.2, 0);
        }
      } else if (p.type === 'missile') {
        // Missile: hot nozzle and a long smoke trail (smoke pool).
        add(p.x, p.y, p.z, 0, 0, 0, 0.07, 2.2, 1.2, 2, 1, 0.8, 0.45, GLOW);
        add(p.x - p.vx * 0.006, p.y - p.vy * 0.006, p.z - p.vz * 0.006, 0, 0, 0, 0.12, 1.1, 0.4, 1.2, 1, 0.55, 0.2, PUFF);
        // Two puffs per step (one half a step back) so the trail is unbroken;
        // white at the nozzle, gray as it ages, lingering about 2.4 s.
        const g = 0.88 + rnd() * 0.1;
        let j = alpha(p.x - p.vx * 0.004, p.y - p.vy * 0.004, p.z - p.vz * 0.004, rs() * 0.5, 0.3, rs() * 0.5, 2.4, 0.8, 3.2, 0.6, g, g, g, PUFF, -0.1, 0.8, 0);
        tintP(S, j, 0.5, 0.5, 0.52);
        if (qq > 0.5) {
          j = alpha(p.x - p.vx * 0.0125, p.y - p.vy * 0.0125, p.z - p.vz * 0.0125, rs() * 0.5, 0.3, rs() * 0.5, 2.4, 0.8, 3.2, 0.6, g, g, g, PUFF, -0.1, 0.8, 0);
          tintP(S, j, 0.5, 0.5, 0.52);
        }
        if ((tick & 3) === 0) add(p.x, p.y, p.z, rs() * 3 - p.vx * 0.05, rs() * 3, rs() * 3 - p.vz * 0.05, 0.4, 0.16, 0.05, 2, 1, 0.7, 0.3, STREAK + 8, 4, 0.3);
      } else if (p.type === 'shell' && (tick & 1) === 0) {
        add(p.x, p.y, p.z, 0, 0, 0, 0.05, 0.5, 0.3, 1.3, 1, 0.85, 0.5, GLOW);
      } else if (p.type === 'bomb') {
        // The bomb itself (a dark body, or the paint bomb's color: chain F) and a faint wake.
        if (p.paint > 0) alpha(p.x, p.y, p.z, 0, 0, 0, 0.034, 1.1, 1.1, 1, ((p.paint >> 16) & 255) / 255, ((p.paint >> 8) & 255) / 255, (p.paint & 255) / 255, PUFF, 0, 0, 0);
        else alpha(p.x, p.y, p.z, 0, 0, 0, 0.034, 1.1, 1.1, 1, 0.12, 0.12, 0.14, PUFF, 0, 0, 0);
        if ((tick % 4) === 0) alpha(p.x, p.y + 0.5, p.z, 0, 0, 0, 0.6, 0.3, 0.8, 0.3, 0.7, 0.7, 0.7, PUFF, 0, 1, 0);
      } else if (p.type === 'sticky' && (tick % 4) === 0) {
        add(p.x, p.y, p.z, 0, 0, 0, 0.12, 0.25, 0.2, 1.4, 1, 0.25, 0.15, GLOW);
      } else if (p.weapon === 'fizz' && (tick % 3) === 0) {
        add(p.x, p.y + 0.1, p.z, rs() * 2, 1 + rnd() * 2, rs() * 2, 0.25, 0.16, 0.05, 2, 1, 0.9, 0.45, STREAK + 8, 9.8, 0.5);
      }
    }
  }

  // ---- arms (docs/ARMS.md): throw arc, bomb ring, charges, trails ----
  // All drawn with the two existing particle pools: no new draw calls.
  function stepArms() {
    const cb = game.combat;
    if (!cb || !G) return;
    const pv = cb.preview;
    if (pv && pv.on && pv.n > 1) {
      const pts = pv.pts;
      // Dashed arc: a dot at each sample and one between.
      for (let k = 0; k < pv.n; k++) {
        const x = pts[k * 3], y = pts[k * 3 + 1], z = pts[k * 3 + 2];
        add(x, y, z, 0, 0, 0, 0.05, 0.42, 0.42, 2.2, 1, 0.9, 0.62, GLOW);
        if (k + 1 < pv.n) {
          add(x * 0.67 + pts[k * 3 + 3] * 0.33, y * 0.67 + pts[k * 3 + 4] * 0.33, z * 0.67 + pts[k * 3 + 5] * 0.33, 0, 0, 0, 0.05, 0.3, 0.3, 1.6, 1, 0.9, 0.62, GLOW);
        }
      }
      const r = pv.weapon === 'sticky' ? 6 : 5;
      add(pv.hx, Math.max(0, pv.hy) + 0.08, pv.hz, 0, 0, 0, 0.05, r * 2, r * 2, 1.3, 1, 0.5, 0.2, RING + 4);
      add(pv.hx, Math.max(0, pv.hy) + 0.08, pv.hz, 0, 0, 0, 0.05, 1.6, 1.6, 1.6, 1, 0.75, 0.4, RING + 4);
      add(pv.hx, Math.max(0, pv.hy) + 0.25, pv.hz, 0, 0, 0, 0.05, 1.1, 1.1, 1.6, 1, 0.75, 0.4, GLOW);
    }
    const dp = cb.dropPreview;
    if (dp && dp.on && (tick & 1) === 0) {
      add(dp.hx, Math.max(0, dp.hy) + 0.15, dp.hz, 0, 0, 0, 0.07, 18, 18, 0.75, 1, 0.45, 0.2, RING + 4);
      add(dp.hx, Math.max(0, dp.hy) + 0.15, dp.hz, 0, 0, 0, 0.07, 5, 5, 0.6, 1, 0.8, 0.4, RING + 4);
    }
    const st = cb.stickies;
    if (st && (tick & 3) === 0) {
      for (let i = 0; i < st.length; i++) {
        const c = st[i];
        if (c.active && near(c.x, c.z)) add(c.x, c.y + 0.12, c.z, 0, 0, 0, 0.1, 0.3, 0.3, 1.3, 1, 0.2, 0.12, GLOW);
      }
      // Too close: the blast radius of each group the player stands near is
      // drawn on the ground in red (the DETONATE button says so as well).
      const w = game.player && game.player.walker;
      const pl = w && cb.minePlan ? cb.minePlan(w) : null;
      const px = game.player ? game.player.x : 0, pz = game.player ? game.player.z : 0;
      for (let g = 0; pl && g < pl.n; g++) {
        const dx = px - pl.x[g], dz = pz - pl.z[g];
        if (dx * dx + dz * dz > pl.safe[g] * pl.safe[g]) continue;
        add(pl.x[g], 0.12, pl.z[g], 0, 0, 0, 0.1, pl.r[g] * 2, pl.r[g] * 2, 1.2, 1, 0.16, 0.1, RING + 4);
      }
    }
  }
  function onSticky(e) {
    if (!e || !e.on || !near(e.x, e.z)) return;
    if (e.beep) {
      add(e.x, e.y + 0.15, e.z, 0, 0, 0, 0.18, 0.6, 1.1, 2.2, 1, 0.15, 0.1, GLOW);
    } else {
      // Thunk: a little dust where it stuck.
      for (let i = 0; i < 4; i++) dust(e.x, e.y + 0.1, e.z, rs() * 1.2, 0.6 + rnd(), rs() * 1.2, 0.5, 0.2, 0.6, 0.4, 0.6);
    }
  }
  function onSplash(x, z, strength) {
    if (!(strength >= 2) || !Number.isFinite(x) || !near(x, z)) return;
    // A bomb into the sea: a white water column and a ring.
    const sy = seaY();
    const n = Math.max(6, Math.round(16 * q()));
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.28, sp = 1 + rnd() * 3;
      alpha(x + Math.cos(a), sy + 0.3, z + Math.sin(a), Math.cos(a) * sp, 8 + rnd() * 10, Math.sin(a) * sp, 1.4 + rnd() * 0.8, 1.6, 4, 0.8, 0.92, 0.95, 1, PUFF, 9.8, 0.4, 0.02);
    }
    alpha(x, sy + 0.1, z, 0, 0, 0, 1.2, 2, 22, 0.7, 0.95, 0.97, 1, RING + 4, 0, 0, 0.02);
  }

  // ---- event handlers ----
  function onShot(e) {
    const w = e.weapon;
    if (w === 'wrench' || w === 'fizz' || w === 'sticky' || w === 'bomb') return;
    if (!near(e.x, e.z)) return;
    muzzle(w, e.x, e.y, e.z, e.dx, e.dy, e.dz);
    const k = e.hitKind;
    if (k === 'none') {
      tracer(w, e.x, e.y, e.z, e.dx, e.dy, e.dz, e.hx, e.hy, e.hz);
      return;
    }
    tracer(w, e.x, e.y, e.z, e.dx, e.dy, e.dz, e.hx, e.hy, e.hz);
    if (k === 'wall' || k === 'ground') impact(k, e.hx, e.hy, e.hz, e.dx, e.dy, e.dz);
  }

  // ---- props sheared by cars ----
  const pieceT = new Float32Array(PROP_PIECES_MAX).fill(-1);
  const sprays = [];
  for (let i = 0; i < SPRAYS_MAX; i++) sprays.push({ t: 0, x: 0, z: 0 });
  // Sand thrown up where a beach prop is hit or lands: warm puffs, a share of the car's push.
  function sandPuff(x, z, n, vx = 0, vz = 0) {
    if (!near(x, z)) return;
    const m = Math.max(2, Math.round(n * q()));
    for (let k = 0; k < m; k++) {
      alpha(x + rs() * 0.5, 0.2, z + rs() * 0.5, vx * 0.2 + rs() * 2, 1.5 + rnd() * 2.2, vz * 0.2 + rs() * 2,
        0.8 + rnd() * 0.6, 0.5, 1.8 + rnd() * 1, 0.7, 0.93, 0.85, 0.66, PUFF, 4, 1.2, 0.05);
    }
  }
  const PIECE = { sx: 0, sy: 0, sz: 0 };
  const FRAG = createFragPlan();
  function onPropBreak(e) {
    if (!e) return;
    let slot = -1;
    for (let i = 0; i < PROP_PIECES_MAX; i++) if (pieceT[i] < 0) { slot = i; break; }
    if (slot >= 0 && near(e.x, e.z)) {
      pieceT[slot] = PROP_PIECE_LIFE;
      const hex = BREAK_HEX[e.type] || 0x6a6e72;
      const k = Math.min(1, (e.speed || 0) / 25);
      const whole = PROP_PART[e.type];
      if (whole !== undefined) {
        // A beach prop flies off whole, tumbling, out of a puff of sand.
        const own = game.city ? beachSmashColor(game.city, e.type, e.x, e.z) : -1;
        const col = own >= 0 ? own : e.type === 'umbrella' ? CANOPY_HEX[(PRNG.next() * CANOPY_HEX.length) | 0] : hex;
        launchPropPart(parts, whole, e.x, e.z, e.vx || 0, e.vz || 0, col, PRNG);
        sandPuff(e.x, e.z, 6 + Math.round(6 * k), e.vx || 0, e.vz || 0);
        return;
      }
      const pole = e.fall === 'pole';
      const h = Math.max(0.5, Math.min(7, e.h || 1));
      propPieceSize(e.fall, h, PIECE); // a pole lies down when it lands
      if (pole) chunk(e.x, h * 0.5, e.z, (e.vx || 0) * (0.5 + 0.3 * k), 1 + 2 * k, (e.vz || 0) * (0.5 + 0.3 * k), PIECE.sx, PIECE.sy, PIECE.sz, hex);
      else {
        // Fracture: the prop comes apart into a few boards and panels.
        fracturePlan(PIECE, k, q(), PRNG, FRAG);
        const vx = e.vx || 0, vz = e.vz || 0;
        for (let i = 0; i < FRAG.n; i++) {
          const kv = FRAG.kv[i] * (0.6 + 0.4 * k);
          // Sideways scatter across the car's path.
          const side = rs() * (1.2 + 2.2 * k);
          const sp = Math.sqrt(vx * vx + vz * vz) || 1;
          chunk(e.x + rs() * 0.3, h * FRAG.oy[i], e.z + rs() * 0.3, vx * kv - (vz / sp) * side, 1.5 + (2 + 3 * k) * rnd(), vz * kv + (vx / sp) * side,
            FRAG.sx[i], FRAG.sy[i], FRAG.sz[i], hex);
        }
      }
      dust(e.x, 0.3, e.z, rs() * 0.5, 0.6, rs() * 0.5, 0.9, 0.4, 1.4, 0.35, 0.6);
    }
    if (e.spray > 0) {
      for (let i = 0; i < SPRAYS_MAX; i++) {
        const sp = sprays[i];
        if (sp.t > 0) continue;
        sp.t = e.spray;
        sp.x = e.x;
        sp.z = e.z;
        break;
      }
    }
  }
  function stepPropFx(dt, qq) {
    for (let i = 0; i < PROP_PIECES_MAX; i++) if (pieceT[i] >= 0) pieceT[i] = pieceT[i] - dt > 0 ? pieceT[i] - dt : -1;
    for (let i = 0; i < SPRAYS_MAX; i++) {
      const sp = sprays[i];
      if (!(sp.t > 0)) continue;
      sp.t -= dt;
      if (!S || !near(sp.x, sp.z) || (tick & 1)) continue;
      const n = Math.max(1, Math.round(3 * qq));
      for (let k = 0; k < n; k++) alpha(sp.x + rs() * 0.1, 0.6, sp.z + rs() * 0.1, rs() * 1.2, 6 + rnd() * 3, rs() * 1.2, 0.9 + rnd() * 0.4, 0.12, 0.5, 0.55, 0.82, 0.9, 0.98, PUFF, 9.8, 0.6, 0.05);
    }
  }
  // The sea walls and rails, drawn on their collision lines.
  const edgeView = scene && typeof document !== 'undefined' ? createEdgeLineView(game) : null;

  if (game && game.events && game.events.on) {
    const on = (n, f) => offs.push(game.events.on(n, f));
    on('propBreak', onPropBreak);
    on('shot', onShot);
    on('hit', onHit);
    on('down', onDown);
    on('out', onOut);
    on('explosion', onExplosion);
    on('burning', onBurning);
    on('sticky', onSticky);
    on('splash', onSplash);
    on('revived', onRevived);
  }

  // Thrown cars: tumble and lift the mesh (the sim keeps `tRoll`, `tPitch`
  // on the craft; vehiclemesh only knows the small suspension lean).
  function tossVisuals() {
    const vs = game.vehicles;
    if (!vs) return;
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i];
      const m = v.mesh;
      if (!m || !(v.tRoll || v.tPitch || v.tossing)) continue;
      const sp = v.spec || {};
      const roll = v.tRoll || 0, pitch = v.tPitch || 0;
      m.rotation.order = 'YXZ';
      m.rotation.x = roll;
      m.rotation.z = pitch;
      const h = sp.height || 1.5, w = sp.width || 1.8;
      m.position.y = (v.y || 0) + (1 - Math.cos(roll)) * 0.5 * h + Math.abs(Math.sin(roll)) * 0.5 * w + Math.abs(Math.sin(pitch)) * 0.5 * (sp.length || 4) * 0.4;
    }
  }

  const sys = {
    name: 'combatfx',
    game,
    atlas,
    lastBlast: last,
    parts,
    counts() {
      return { alpha: S ? S.n : 0, additive: G ? G.n : 0, decals: decalCount, dizzy: koCount(), debris: liveParts(parts) };
    },
    fixedUpdate(dt) {
      if (!(dt > 0) || game.paused) return;
      time += dt;
      tick++;
      const qq = q();
      if (S) {
        S.cap = Math.floor(MAX_ALPHA * qq);
        G.cap = Math.floor(MAX_ADD * qq);
      }
      stepBurn(dt, qq);
      stepHulls(dt, qq);
      stepBlasts(dt, qq);
      stepMegas(dt);
      stepColumns(dt, qq);
      stepProjectiles(qq);
      stepArms();
      syncScorch();
      stepKo();
      stepDebris(dt);
      stepPropFx(dt, qq);
      if (S) {
        stepPool(S, dt);
        stepPool(G, dt);
      }
    },
    edgeView,
    render() {
      if (edgeView && camera) edgeView.update(camera.position.x, camera.position.z);
      if (!S) return;
      tossVisuals();
      const h = Number.isFinite(game.clock) ? game.clock : 12;
      const night = nightAt(h);
      S.mesh.material.uniforms.uLight.value = 0.3 + 0.7 * (1 - night * 0.85);
      camera.updateMatrixWorld();
      setSmokeLight(S.mesh.material, camera, game.lights && game.lights.sun, night);
      writePool(S, camera, true, null);
      writePool(G, camera, false, null);
    },
    dispose() {
      for (const off of offs) off();
      offs = [];
      for (const m of [S && S.mesh, G && G.mesh, decalMesh, debrisMesh, doorMesh, wheelMesh, umbrellaMesh, loungerMesh, coolerMesh]) {
        if (!m) continue;
        scene.remove(m);
        m.geometry.dispose();
        m.material.dispose();
      }
      if (atlas && ownAtlas) atlas.dispose();
      if (edgeView) edgeView.dispose();
    },
  };
  return sys;
}

// The first shot, kill and blast, rehearsed off the books (0.14.1 phone
// check: the first shot cost 4.8 ms at 4x inside combat's step, the first
// blast 7.2 ms and the first kill 3.3 ms, all of it these handlers running
// for the first time: lazy compile and cold inline caches). A second fx on a
// stand-in game (its own events, its own pools on a scene nothing draws,
// the real city only read, the real atlas lent) takes one of each event;
// the closures share their code and feedback with the real fx, so the real
// first one is warm. Returns the jobs, small steps for game.later (one a
// drawn frame); `jobs.stats` counts what they went through. Nothing of the
// game changes, the visual dice are put back after each job.
export function warmCombatFx(city, x = 0, z = 0, atlas = null) {
  const events = createEvents();
  const scene = { add() {}, remove() {} };
  const camera = new THREE.PerspectiveCamera(60, 2, 0.5, 400);
  camera.position.set(x, 12, z);
  camera.updateMatrixWorld();
  const g = {
    events, scene, camera, quality: 1, paused: false, seaY: -0.6, clock: 12,
    city: city ? Object.assign(Object.create(city), { edgeLines: null }) : null, // no sea wall view
    player: { x, z }, vehicles: [], chase: { kick() {} }, progress: { settings: {} },
    combat: { decals: { x: new Float32Array(SCORCH), z: new Float32Array(SCORCH), r: new Float32Array(SCORCH), t: new Float32Array(SCORCH).fill(-1e9) }, projectiles: [] },
  };
  const stats = { jobs: 0, events: 0, steps: 0, renders: 0, particles: 0 };
  let fx = null;
  const person = { x: x + 6, z: z + 1, y: 0, hp: 0, team: 'civ' };
  const living = { x: x + 5, z: z - 1, y: 0, hp: 40, team: 'crew' };
  const craft = { id: 1, kind: 'car', spec: { length: 4.4, width: 1.8, height: 1.4 }, color: 0x884433, x: x + 9, z: z, y: 0, heading: 0, health: 0, burning: true, removed: false };
  const emit = (name, p) => { stats.events++; events.emit(name, p); };
  const run = (n) => {
    for (let i = 0; i < n; i++) { fx.fixedUpdate(1 / 60); stats.steps++; }
    fx.render();
    stats.renders++;
    const c = fx.counts();
    stats.particles = Math.max(stats.particles, c.alpha + c.additive);
  };
  const shot = (hitKind, hx, hz) => ({ shooter: person, weapon: 'pistol', x, y: 1.4, z, dx: 1, dy: 0, dz: 0, hx, hy: hitKind === 'ground' ? 0 : 1.2, hz, hitKind });
  const steps = [
    () => { fx = createCombatFx(g, { atlas }); },
    () => {
      emit('shot', shot('none', x + 30, z));
      emit('shot', shot('wall', x + 20, z));
      emit('shot', shot('ground', x + 15, z));
      emit('hit', { target: living, source: person, amount: 10, kind: 'bullet', x: x + 5, y: 1.1, z: z - 1 });
      emit('hit', { target: craft, source: person, amount: 10, kind: 'bullet', x: x + 9, y: 1, z });
      run(8);
    },
    () => {
      emit('down', { target: person, source: null, kind: 'bullet' });
      emit('out', { target: living, source: null });
      emit('burning', { craft, on: true });
      run(20);
    },
    () => {
      emit('explosion', { x: x + 9, y: 0.7, z, radius: 9, source: null, depth: 0, size: 'big', scale: 1, puff: false, craft });
      run(30);
    },
    () => {
      emit('explosion', { x: x + 12, y: 0.5, z: z + 3, radius: 6, source: null, depth: 1, size: 'mid', scale: 1, puff: false, craft: null });
      emit('burning', { craft, on: false });
      run(70);
      fx.dispose();
    },
  ];
  const jobs = steps.map((f) => () => {
    const keep = fxSeed();
    try { f(); } finally { fxSeed(keep); }
    stats.jobs++;
  });
  jobs.stats = stats;
  return jobs;
}
