// The city's meshes are cut in tiles and blocks 150 to 600 m wide: the round
// bound three.js tests against the view reaches far past their corners, so
// blocks beside and behind the camera were drawn with nothing of them in the
// picture. A mesh handed to boxCull() is also tested by its own box, for every
// camera (the view, the mirror, the sun). Its vertices are in world space.
import * as THREE from 'three';

const bySphere = THREE.Frustum.prototype.intersectsObject;
THREE.Frustum.prototype.intersectsObject = function (o) {
  if (!bySphere.call(this, o)) return false;
  const box = o.userData.cullBox;
  if (box && !this.intersectsBox(box)) return false;
  if (o.isCellMesh) return o.seen(this);
  if (box && !(o.geometry.drawRange.count > 0)) return false; // nothing at this quality
  const spots = o.userData.cullSpots;
  return spots ? anySpot(this, spots) : true;
};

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

/** Culls mesh `m` by its geometry's box too, `grow` m wider on the ground. */
export function boxCull(m, grow = 0) {
  const g = m.geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  const b = (m.userData.cullBox = g.boundingBox.clone());
  if (grow) { b.min.x -= grow; b.min.z -= grow; b.max.x += grow; b.max.z += grow; }
  return m;
}

const SORT_STEP = 2048; // triangles between two looks at the clock
// The quarters of a wide mesh in a ring, so two beside each other are one run.
const RING = [0, 1, 3, 2]; // quarter (east + 2 * south) -> place in the ring
/**
 * The triangles of `idx` (pos: x, y, z a vertex) written to `out` by quarter of
 * the box `bb` (x0, y0, z0, x1, y1, z1), each part of the index (`parts`: index
 * counts) on its own. Returns the runs: eight numbers each, start, count, box.
 */
export function* sortCells(pos, idx, out, parts, bb, over) {
  const cx = (bb[0] + bb[3]) / 2, cz = (bb[2] + bb[5]) / 2, runs = [], of = new Uint8Array(idx.length / 3);
  const quarter = (i) => {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    return RING[(pos[a] + pos[b] + pos[c] > 3 * cx ? 1 : 0) + (pos[a + 2] + pos[b + 2] + pos[c + 2] > 3 * cz ? 2 : 0)];
  };
  let from = 0, done = 0;
  for (const n of parts) {
    if (!n) continue;
    const count = [0, 0, 0, 0], to = from + n;
    for (let i = from; i < to; i += 3) {
      count[(of[i / 3] = quarter(i))] += 3;
      if (++done % SORT_STEP === 0 && over()) yield 'mesh';
    }
    const at = [0, 0, 0, 0], box = [];
    for (let q = 0, k = from; q < 4; q++) {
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

const view = new THREE.Frustum(), viewM = new THREE.Matrix4(), BOX = new THREE.Box3();
/** A mesh drawn from the first to the last of its runs (sortCells) in the picture: one draw as before. */
export class CellMesh extends THREE.Mesh {
  constructor(geometry, material, runs) {
    super(geometry, material);
    this.isCellMesh = true;
    this.runs = runs;
    this.share(0, geometry.index.count);
  }

  /** The part of the index drawn at this quality (meshbuilder.js setTierRange). */
  share(start, count) {
    this.from = start;
    this.to = start + count;
  }

  /** The runs' boxes `d` m wider on the ground (a shader moves the vertices out). */
  grow(d) {
    const r = this.runs;
    for (let i = 0; i < r.length; i += 8) { r[i + 2] -= d; r[i + 4] -= d; r[i + 5] += d; r[i + 7] += d; }
  }

  /** Whether any drawn run is in `frustum`; the index range of those that are goes in this.a, this.b. */
  seen(frustum) {
    const r = this.runs;
    this.a = this.b = -1;
    for (let i = 0; i < r.length; i += 8) {
      if (r[i] < this.from || r[i] >= this.to) continue;
      BOX.min.set(r[i + 2], r[i + 3], r[i + 4]);
      BOX.max.set(r[i + 5], r[i + 6], r[i + 7]);
      if (!frustum.intersectsBox(BOX)) continue;
      if (this.a < 0) this.a = r[i];
      this.b = r[i] + r[i + 1];
    }
    return this.a >= 0;
  }

  onBeforeRender(renderer, scene, camera) {
    viewM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    view.setFromProjectionMatrix(viewM, camera.coordinateSystem, camera.reversedDepth);
    if (this.seen(view)) this.geometry.setDrawRange(this.a, this.b - this.a);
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
