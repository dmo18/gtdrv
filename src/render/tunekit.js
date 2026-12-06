// The drawn side of tuning (core/tuning.js): the body kit (spoiler and
// bumpers) and the lowered ride height on a car mesh (render/vehiclemesh.js).
// The whole kit is one extra mesh on the car's rig in the car's own paint
// material: painted parts carry the paint class, the dark parts (struts,
// splitters, diffusers) the trim class of the material's `aCls` attribute,
// so the kit adds one draw call and no shader program. Its geometry is
// built once per car class and kit, fitted to the body's own shape (read
// from the body geometry once per class), and shared by every car.
import * as THREE from 'three';
import { CLS } from './vehiclemats.js';

const shapes = new Map();
const kits = new Map();
const DARK = new THREE.Color(0x17181b);
const WHITE = new THREE.Color(1, 1, 1);

// The body's outline where the kit goes (car frame: x ahead, y up, z right).
function shapeOf(ud) {
  const spec = ud.spec;
  let s = shapes.get(spec.id);
  if (s) return s;
  const pos = ud.body.geometry.attributes.position;
  let x0 = Infinity, x1 = -Infinity, hw = 0;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = Math.abs(pos.getZ(i));
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (z > hw) hw = z;
  }
  let deck = 0, rearLow = Infinity, frontLow = Infinity, sill = Infinity;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = Math.abs(pos.getZ(i));
    if (x < x0 + 0.35 && z < hw * 0.6 && y > deck) deck = y;
    if (x < x0 + 0.25 && y < rearLow) rearLow = y;
    if (x > x1 - 0.25 && y < frontLow) frontLow = y;
    if (Math.abs(x) < 0.3 && z > hw * 0.8 && y < sill) sill = y;
  }
  const a = ud.anchors || {};
  s = {
    x0, x1, hw, deck: deck || spec.height * 0.7,
    rearLow: Number.isFinite(rearLow) ? rearLow : 0.25, frontLow: Number.isFinite(frontLow) ? frontLow : 0.25,
    sill: Number.isFinite(sill) ? sill : 0.25, ax: a.ax || spec.wheelBase / 2, wr: a.wr || spec.wheelRadius || 0.33,
  };
  shapes.set(spec.id, s);
  return s;
}

// Boxes into flat arrays: [x0, x1, y0, y1, z0, z1], painted or dark.
function addBox(o, b, dark) {
  const [ax, bx, ay, by, az, bz] = b;
  const c = dark ? DARK : WHITE, k = dark ? CLS.TRIM : CLS.PAINT;
  const faces = [
    [[bx, ay, az], [bx, by, az], [bx, by, bz], [bx, ay, bz], [1, 0, 0]],
    [[ax, ay, bz], [ax, by, bz], [ax, by, az], [ax, ay, az], [-1, 0, 0]],
    [[ax, by, az], [ax, by, bz], [bx, by, bz], [bx, by, az], [0, 1, 0]],
    [[ax, ay, bz], [ax, ay, az], [bx, ay, az], [bx, ay, bz], [0, -1, 0]],
    [[ax, ay, bz], [bx, ay, bz], [bx, by, bz], [ax, by, bz], [0, 0, 1]],
    [[bx, ay, az], [ax, ay, az], [ax, by, az], [bx, by, az], [0, 0, -1]],
  ];
  for (const f of faces) {
    const base = o.pos.length / 3;
    for (let i = 0; i < 4; i++) {
      o.pos.push(f[i][0], f[i][1], f[i][2]);
      o.nor.push(f[4][0], f[4][1], f[4][2]);
      o.col.push(c.r, c.g, c.b);
      o.cls.push(k);
    }
    o.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

/** The kit's boxes for a body outline (pure numbers; tests read them). */
export function kitBoxes(s, spoiler, bumper) {
  const out = [];
  const { x0, x1, hw, deck } = s;
  if (spoiler === 1) out.push([[x0 + 0.02, x0 + 0.2, deck, deck + 0.04, -hw * 0.8, hw * 0.8], false]);
  if (spoiler >= 2) {
    const tall = spoiler === 3, h = tall ? 0.28 : 0.13, w = hw * (tall ? 0.95 : 0.85), d = tall ? 0.3 : 0.24;
    for (const sz of [-1, 1]) out.push([[x0 + 0.12, x0 + 0.16, deck - 0.02, deck + h, sz * hw * 0.55 - 0.015, sz * hw * 0.55 + 0.015], true]);
    out.push([[x0 + 0.02, x0 + 0.02 + d, deck + h, deck + h + 0.035, -w, w], false]);
    for (const sz of [-1, 1]) out.push([[x0 + 0.0, x0 + 0.06 + d, deck + h - (tall ? 0.1 : 0.06), deck + h + 0.07, sz * w - 0.012, sz * w + 0.012], true]);
  }
  if (bumper >= 1) {
    const track = bumper === 2;
    // Front splitter, rear diffuser, side skirts.
    out.push([[x1 - 0.22, x1 + (track ? 0.1 : 0.05), s.frontLow - (track ? 0.03 : 0.015), s.frontLow + 0.02, -hw * 0.88, hw * 0.88], true]);
    out.push([[x0 - (track ? 0.06 : 0.03), x0 + 0.28, s.rearLow - 0.02, s.rearLow + 0.025, -hw * 0.72, hw * 0.72], true]);
    const sx0 = -s.ax + s.wr + 0.06, sx1 = s.ax - s.wr - 0.06;
    if (sx1 > sx0) for (const sz of [-1, 1]) out.push([[sx0, sx1, s.sill - (track ? 0.05 : 0.03), s.sill + 0.05, sz > 0 ? hw - 0.04 : -hw - 0.015, sz > 0 ? hw + 0.015 : -hw + 0.04], false]);
    if (track) {
      // Canards at the front corners and fins under the diffuser.
      for (const sz of [-1, 1]) out.push([[x1 - 0.12, x1 + 0.03, s.frontLow + 0.12, s.frontLow + 0.14, sz * (hw - 0.02) - 0.16, sz * (hw - 0.02) + 0.16], true]);
      for (const fz of [-0.45, -0.15, 0.15, 0.45]) out.push([[x0 - 0.05, x0 + 0.26, s.rearLow + 0.02, s.rearLow + 0.11, fz * hw - 0.01, fz * hw + 0.01], true]);
    }
  }
  return out;
}

function kitGeometry(ud, spoiler, bumper) {
  const key = ud.spec.id + ':' + spoiler + ':' + bumper;
  let g = kits.get(key);
  if (g) return g;
  const o = { pos: [], nor: [], col: [], cls: [], idx: [] };
  for (const [b, dark] of kitBoxes(shapeOf(ud), spoiler, bumper)) addBox(o, b, dark);
  g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(o.nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(o.col, 3));
  g.setAttribute('aCls', new THREE.Float32BufferAttribute(o.cls, 1));
  g.setIndex(o.idx);
  g.computeBoundingSphere();
  kits.set(key, g);
  return g;
}

/**
 * Put a kit on a car mesh: spoiler and bumper option indexes (0 = stock)
 * and the ride drop (m). Returns false for a mesh that takes no kit (a
 * bike, a mesh without a body). Called on a change only, never per frame.
 */
export function applyKit(mesh, spoiler, bumper, ride) {
  const ud = mesh && mesh.userData;
  if (!ud || !ud.rig || !ud.body || !ud.spec || ud.bike) return false;
  const drop = ride > 0 ? ride : 0;
  if (drop !== (ud.ride || 0)) {
    // updateVehicleMesh lowers the rig by ud.ride every frame; move it now too (a paused screen draws it at once).
    ud.rig.position.y += (ud.ride || 0) - drop;
    ud.rig.updateMatrix();
    ud.ride = drop;
  }
  const key = (spoiler | 0) * 4 + (bumper | 0);
  if (key === (ud.kitKey || 0)) return true;
  if (ud.kitMesh) {
    ud.rig.remove(ud.kitMesh);
    ud.kitMesh = null;
  }
  ud.kitKey = key;
  if (key === 0) return true;
  const m = new THREE.Mesh(kitGeometry(ud, spoiler | 0, bumper | 0), ud.body.material);
  m.castShadow = true;
  m.layers.mask = ud.body.layers.mask; // a showroom draws its own layer only
  m.matrixAutoUpdate = false;
  m.updateMatrix();
  ud.rig.add(m);
  ud.kitMesh = m;
  return true;
}

/** Keep the kit in the body's paint (damage swaps the body's material) and hidden on the far level. Allocation free. */
export function keepKit(mesh) {
  const ud = mesh && mesh.userData;
  const k = ud && ud.kitMesh;
  if (!k) return;
  const m = ud.body.visible ? ud.body.material : ud.bodyMid.material;
  if (k.material !== m) k.material = m;
  const show = !ud.lodFar && !ud.wrecked;
  if (k.visible !== show) k.visible = show;
}
