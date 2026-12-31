// The city's meshes are cut in tiles and blocks 150 to 600 m wide: the round
// bound three.js tests against the view reaches far past their corners, so
// blocks beside and behind the camera were drawn with nothing of them in the
// picture. A mesh handed to boxCull() is also tested by its own box, for every
// camera (the view, the mirror, the sun). Its vertices are in world space.
import * as THREE from 'three';
import { cullWasm } from './cullwasm.js';

const bySphere = THREE.Frustum.prototype.intersectsObject;
THREE.Frustum.prototype.intersectsObject = function (o) {
  if (!bySphere.call(this, o)) return false;
  const box = o.userData.cullBox;
  if (box && !this.intersectsBox(box)) return false;
  if (o.isCellMesh) return o.seen(this);
  if (o.userData.picked) return pick(this, o);
  if (o.userData.write) return o.userData.write(this); // written for each camera (markers.js)
  if (box && !(o.geometry.drawRange.count > 0)) return false; // nothing at this quality
  const spots = o.userData.cullSpots;
  return spots ? anySpot(this, spots) : true;
};

// What stands outside the picture casts into it only when its shadow reaches
// it: while a shadow pass is `cast` for a camera, a sphere counts only if it, or
// its shadow on the ground, comes within MARGIN m of that camera's view.
const TOP = 16, MARGIN = 5; // m: the tallest tree; room for a map drawn every other frame
const light = new THREE.Vector3(), planes = new Float64Array(24);
const lens = new THREE.Frustum(), lensM = new THREE.Matrix4();
let casting = false, sunView = null;
const byBall = THREE.Frustum.prototype.intersectsSphere;
THREE.Frustum.prototype.intersectsSphere = function (s) {
  if (!byBall.call(this, s)) return false;
  return casting ? inRelaxed(s) : true;
};
function inRelaxed(s) {
  const c = s.center;
  for (let i = 0; i < 24; i += 4) if (planes[i] * c.x + planes[i + 1] * c.y + planes[i + 2] * c.z + planes[i + 3] < -s.radius) return false;
  return true;
}
// The planes of `frustum` moved out so that a caster outside it whose shadow falls inside passes.
function relax(frustum) {
  for (let i = 0; i < 6; i++) {
    const { normal: n, constant } = frustum.planes[i];
    // How far the way down to the ground can bring a point toward this plane's inside.
    const reach = light.y ? Math.max(0, -(n.x * light.x + n.y * light.y + n.z * light.z)) * TOP / light.y : 0;
    planes[i * 4] = n.x; planes[i * 4 + 1] = n.y; planes[i * 4 + 2] = n.z; planes[i * 4 + 3] = constant + reach + MARGIN;
  }
}
/** The light the shadow map is drawn from (toward it; null: every caster is drawn) and the map's own frustum. */
export function castFrom(dir, frustum = null) {
  sunView = frustum;
  if (dir && dir.y > 0.05) light.copy(dir);
  else light.set(0, 0, 0);
}
/** Runs draw() with the casters limited to those whose shadow `camera` can see. */
export function castFor(camera, draw) {
  if (!light.y || !camera) return draw();
  lensM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  lens.setFromProjectionMatrix(lensM, camera.coordinateSystem, camera.reversedDepth);
  relax(lens);
  casting = true;
  try { draw(); } finally { casting = false; }
}

const spot = new THREE.Sphere();
function anySpot(frustum, s) {
  for (let i = 0; i < s.length; i += 4) {
    if (!(s[i + 3] > 0)) continue;
    spot.center.set(s[i], s[i + 1], s[i + 2]);
    spot.radius = s[i + 3];
    if (frustum.intersectsSphere(spot)) return true;
  }
  return false;
}
/** Things of one instanced mesh all over the map: drawn while any of `spots` (x, y, z, radius each; 0 off) is in view. */
export function spotCull(m, spots) {
  m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  m.frustumCulled = true;
  m.userData.cullSpots = spots;
}

/**
 * The instances of `m` (just written, all of them) are drawn one by one: a
 * camera gets only those it sees or, for a mesh that casts, whose shadow it
 * sees. The shadow pass takes the view's choice (castFrom names its frustum).
 */
export function pickInstances(m) {
  let p = m.userData.picked;
  const cap = m.instanceMatrix.count, tint = m.castShadow && m.instanceColor;
  if (!p) {
    const g = m.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    p = m.userData.picked = {
      all: new Float32Array(cap * 16), tint: tint ? new Float32Array(cap * 3) : null, on: new Uint8Array(cap),
      n: 0, k: 0, r: g.boundingSphere.center.length() + g.boundingSphere.radius,
    };
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    m.frustumCulled = true;
  }
  p.n = p.k = m.count;
  const from = m.instanceMatrix.array;
  for (let i = 0; i < p.n * 16; i++) p.all[i] = from[i];
  if (p.tint) for (let i = 0; i < p.n * 3; i++) p.tint[i] = m.instanceColor.array[i];
  p.on.fill(1, 0, p.n);
}
function pick(frustum, m) {
  const p = m.userData.picked, all = p.all;
  if (frustum === sunView) return p.k > 0;
  const tint = p.tint;
  if (tint) relax(frustum);
  let k = 0, changed = false;
  for (let i = 0; i < p.n; i++) {
    spot.center.set(all[i * 16 + 12], all[i * 16 + 13], all[i * 16 + 14]);
    spot.radius = p.r;
    const on = (tint ? inRelaxed(spot) : frustum.intersectsSphere(spot)) ? 1 : 0;
    if (on !== p.on[i]) { p.on[i] = on; changed = true; }
    k += on;
  }
  p.k = k;
  if (!k) return false; // (the list is written again when something is seen)
  if (changed) {
    const out = m.instanceMatrix.array, paint = tint && m.instanceColor.array;
    for (let i = 0, at = 0; i < p.n; i++) {
      if (!p.on[i]) continue;
      for (let j = 0; j < 16; j++) out[at * 16 + j] = all[i * 16 + j];
      if (tint) for (let j = 0; j < 3; j++) paint[at * 3 + j] = tint[i * 3 + j];
      at++;
    }
    m.instanceMatrix.needsUpdate = true;
    if (tint) m.instanceColor.needsUpdate = true;
  }
  m.count = k;
  return true;
}

/** Culls mesh `m` by its geometry's box too, `grow` m wider on the ground. */
export function boxCull(m, grow = 0) {
  const g = m.geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  const b = (m.userData.cullBox = g.boundingBox.clone());
  if (grow) { b.min.x -= grow; b.min.z -= grow; b.max.x += grow; b.max.z += grow; }
  return m;
}

const SORT_STEP = 2048; // triangles between two looks at the clock
// The cells of a wide mesh, 4 by 4, along a Hilbert curve: cells beside each
// other are mostly near each other in the index, so what a camera sees is a short run.
const SIDE = 4, CELLS = SIDE * SIDE;
const ORDER = [0, 3, 4, 5, 1, 2, 7, 6, 14, 13, 8, 9, 15, 12, 11, 10]; // cell (east + 4 * south) -> place on the curve
/**
 * The triangles of `idx` (pos: x, y, z a vertex) written to `out` by cell of
 * the box `bb` (x0, y0, z0, x1, y1, z1), each part of the index (`parts`: index
 * counts) on its own. Returns the runs: eight numbers each, start, count, box.
 */
export function* sortCells(pos, idx, out, parts, bb, over) {
  const x0 = bb[0], z0 = bb[2], kx = SIDE / (3 * (bb[3] - x0 || 1)), kz = SIDE / (3 * (bb[5] - z0 || 1)), runs = [], of = new Uint8Array(idx.length / 3);
  const cellAt = (i) => {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const u = ((pos[a] + pos[b] + pos[c] - 3 * x0) * kx) | 0, v = ((pos[a + 2] + pos[b + 2] + pos[c + 2] - 3 * z0) * kz) | 0;
    return ORDER[(u < SIDE ? u : SIDE - 1) + SIDE * (v < SIDE ? v : SIDE - 1)];
  };
  let from = 0, done = 0;
  for (const n of parts) {
    if (!n) continue;
    const count = new Array(CELLS).fill(0), to = from + n;
    for (let i = from; i < to; i += 3) {
      count[(of[i / 3] = cellAt(i))] += 3;
      if (++done % SORT_STEP === 0 && over()) yield 'mesh';
    }
    const at = new Array(CELLS).fill(0), box = [];
    for (let q = 0, k = from; q < CELLS; q++) {
      at[q] = k;
      box.push([k, count[q], Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
      k += count[q];
    }
    for (let i = from; i < to; i += 3) {
      const q = of[i / 3], b = box[q];
      for (let j = 0; j < 3; j++) {
        const v = (out[at[q]++] = idx[i + j]) * 3, x = pos[v], y = pos[v + 1], z = pos[v + 2];
        if (x < b[2]) b[2] = x;
        if (y < b[3]) b[3] = y;
        if (z < b[4]) b[4] = z;
        if (x > b[5]) b[5] = x;
        if (y > b[6]) b[6] = y;
        if (z > b[7]) b[7] = z;
      }
      if (++done % SORT_STEP === 0 && over()) yield 'mesh';
    }
    for (const b of box) if (b[1]) runs.push(...b);
    from = to;
  }
  return runs;
}

const view = new THREE.Frustum(), viewM = new THREE.Matrix4(), BOX = new THREE.Box3(), AT = new THREE.Vector3();
// The view of the picture being drawn: worked out once a camera and picture
// (renderer.info.render.frame), not once a mesh. vFrame -1: not kept.
let vCam = null, vFrame = -1;
// Which frustum's planes the WebAssembly test holds (cullwasm.js), and the test it was given to.
let wView = null, wApi = null;
function onCellGeoDispose() {
  const m = this.rwCell;
  if (m) m.dropW();
}
/** A mesh drawn from the first to the last of its runs (sortCells) in the picture: one draw as before. */
export class CellMesh extends THREE.Mesh {
  constructor(geometry, material, runs) {
    super(geometry, material);
    this.isCellMesh = true;
    this.runs = runs;
    this.moves = false; // its vertices are in world space; true: at its own place
    // The runs as the WebAssembly test holds them (cullwasm.js): where, how
    // many, which array they were copied from; wOld: copy them again.
    this.wAt = -1;
    this.wN = 0;
    this.wRuns = null;
    this.wOld = true;
    this.wApi = null;
    geometry.rwCell = this;
    geometry.addEventListener('dispose', onCellGeoDispose);
    this.share(0, geometry.index.count);
  }

  /** The part of the index drawn at this quality (meshbuilder.js setTierRange). Call it after changing the runs in place too. */
  share(start, count) {
    this.from = start;
    this.to = start + count;
    this.wOld = true;
  }

  /** The runs' boxes `d` m wider on the ground, `up` m higher and lower (a shader moves the vertices out). */
  grow(d, up = 0) {
    const r = this.runs;
    for (let i = 0; i < r.length; i += 8) { r[i + 2] -= d; r[i + 3] -= up; r[i + 4] -= d; r[i + 5] += d; r[i + 6] += up; r[i + 7] += d; }
    this.wOld = true;
  }

  /** Gives the WebAssembly copy of the runs back. */
  dropW() {
    if (this.wAt >= 0 && this.wApi) this.wApi.release(this.wAt, this.wN * 8);
    this.wAt = -1;
    this.wN = 0;
    this.wRuns = null;
    this.wOld = true;
  }

  /**
   * Whether any drawn run is in `frustum`; the index range of those that are goes in this.a, this.b.
   * held: the WebAssembly test already holds this frustum's planes (range, below).
   */
  seen(frustum, held = false) {
    const r = this.runs, W = cullWasm();
    if (W !== null && r.length >= 8) {
      const n = (r.length / 8) | 0;
      if (this.wOld || this.wRuns !== r || this.wN !== n || this.wApi !== W) {
        if (this.wN !== n || this.wApi !== W) {
          this.dropW();
          this.wAt = W.alloc(n * 8);
          this.wN = n;
          this.wApi = W;
        }
        W.f64().set(r.length === n * 8 ? r : r.slice(0, n * 8), this.wAt);
        this.wRuns = r;
        this.wOld = false;
      }
      if (!held || wView !== frustum || wApi !== W) {
        W.view(frustum);
        wView = held ? frustum : null;
        wApi = W;
      }
      const e = this.moves ? this.matrixWorld.elements : null;
      if (W.seen(this.wAt, n, this.from, this.to, e ? e[12] : 0, e ? e[13] : 0, e ? e[14] : 0)) {
        this.a = W.a();
        this.b = W.b();
        return true;
      }
      this.a = this.b = -1;
      return false;
    }
    this.a = this.b = -1;
    for (let i = 0; i < r.length; i += 8) {
      if (r[i] < this.from || r[i] >= this.to) continue;
      BOX.min.set(r[i + 2], r[i + 3], r[i + 4]);
      BOX.max.set(r[i + 5], r[i + 6], r[i + 7]);
      if (this.moves) BOX.translate(AT.setFromMatrixPosition(this.matrixWorld));
      if (!frustum.intersectsBox(BOX)) continue;
      if (this.a < 0) this.a = r[i];
      this.b = r[i] + r[i + 1];
    }
    return this.a >= 0;
  }

  onBeforeShadow(renderer, object, camera, shadowCamera) {
    this.range(shadowCamera, -1);
  }

  onBeforeRender(renderer, scene, camera) {
    this.range(camera, renderer && renderer.info ? renderer.info.render.frame : -1);
  }

  /** frame: the picture's number when the view may be kept for the meshes that follow, else -1. */
  range(camera, frame = -1) {
    if (frame < 0 || camera !== vCam || frame !== vFrame) {
      viewM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      view.setFromProjectionMatrix(viewM, camera.coordinateSystem, camera.reversedDepth);
      vCam = frame < 0 ? null : camera;
      vFrame = frame;
      wView = null; // (the same Frustum object, other planes)
    }
    if (this.seen(view, true)) this.geometry.setDrawRange(this.a, this.b - this.a);
    else this.geometry.setDrawRange(this.from, this.to - this.from);
  }
}

const TALL = 12; // m: a landmark stays in sight
/**
 * Small buildings of their own (the sheds, the secret places) stand all over
 * the map, a few draws each: returns near(camera, r), which hides the ones past
 * r meters. Only the groups in `root` now, and none taller than TALL.
 */
export function hideFar(root) {
  const list = [], c = new THREE.Vector3(), box = new THREE.Box3();
  for (const o of root.children) {
    if (!o.isGroup) continue;
    o.updateMatrixWorld(true);
    box.setFromObject(o);
    if (box.isEmpty() || box.max.y > TALL) continue;
    box.getCenter(c);
    list.push({ o, x: c.x, z: c.z, r: Math.hypot(box.max.x - c.x, box.max.z - c.z) });
  }
  return (camera, r) => {
    const p = camera.position;
    for (let i = 0; i < list.length; i++) {
      const e = list[i], lim = r + e.r + (e.o.visible ? 10 : 0), dx = e.x - p.x, dz = e.z - p.z;
      e.o.visible = dx * dx + dz * dz < lim * lim;
    }
  };
}
/** How far they are drawn (m), by the quality drawn now. */
export const farOut = (quality) => (quality < 1 ? 180 : 400);
