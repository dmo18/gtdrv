// What the picture costs away from the start (D's phone report, 2026-12-28):
// a step down reaches the lower level's whole load, and blocks, trees and small
// buildings outside the picture are not drawn.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { drawnQuality } from '../src/core/tiers.js';
import { boxCull, hideFar, sortCells, CellMesh, spotCull, pickInstances, castFrom, castFor } from '../src/render/boxcull.js';
import { createWater } from '../src/render/water.js';
import { createMarkers } from '../src/render/markers.js';

test('people and traffic follow the level drawn, never above the setting', () => {
  const at = (quality, tier) => drawnQuality({ quality, cityMesh: { userData: { tier } } });
  assert.equal(at(1.25, 0), 0.75, 'High taken down to Low');
  assert.equal(at(1.25, 1), 1, 'High taken down to Normal');
  assert.equal(at(1.25, 2), 1.25);
  assert.equal(at(0.75, 2), 0.75, 'the setting is the ceiling');
  assert.equal(at(1, undefined), 1);
  assert.equal(drawnQuality({ quality: 1.25 }), 1.25, 'no city drawn');
  assert.equal(drawnQuality({}), undefined);
});

test('a city block is culled by its own box, not only its wide round bound', () => {
  const cam = new THREE.PerspectiveCamera(60, 2.2, 0.1, 1000);
  cam.updateMatrixWorld(); // at the origin, looking to -z
  const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  const block = (z) => new THREE.Mesh(new THREE.BoxGeometry(300, 10, 300).translate(0, 0, z));
  const behind = block(160), ahead = block(-160);
  assert.ok(view.intersectsObject(behind), 'its sphere reaches into the picture');
  assert.ok(!view.intersectsObject(boxCull(behind)));
  assert.ok(view.intersectsObject(boxCull(ahead)));
  assert.ok(view.intersectsObject(boxCull(block(160), 20)), 'a reach past the box counts');
  ahead.geometry.setDrawRange(0, 0);
  assert.ok(!view.intersectsObject(ahead), 'nothing to draw at this quality: no draw');
});

test('small buildings past the range are hidden, a tall landmark is not', () => {
  const root = new THREE.Group();
  const put = (x, h) => {
    const g = new THREE.Group();
    g.position.x = x;
    g.add(new THREE.Mesh(new THREE.BoxGeometry(4, h, 4).translate(0, h / 2, 0)));
    root.add(g);
    return g;
  };
  const shed = put(100, 4), far = put(300, 4), tower = put(300, 20);
  const near = hideFar(root);
  near({ position: new THREE.Vector3() }, 200);
  assert.deepEqual([shed.visible, far.visible, tower.visible], [true, false, true]);
  near({ position: new THREE.Vector3(250, 0, 0) }, 200);
  assert.ok(far.visible, 'back when the camera comes near');
});

test('an activity marker is one draw for its icon', () => {
  const scene = new THREE.Scene(), marks = createMarkers(scene);
  for (const type of ['street', 'boat', 'sky', 'stunt', 'story']) {
    marks.showStart(0, { type, start: { x: 0, z: 0 } });
    let n = 0;
    scene.traverseVisible((o) => { if (o.isMesh) n++; });
    assert.equal(n, 3, type);
  }
});

const viewOf = (cam) => new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
const lookFrom = (x, z, tx, tz) => {
  const cam = new THREE.PerspectiveCamera(60, 2, 0.1, 500);
  cam.position.set(x, 2, z);
  cam.lookAt(tx, 2, tz);
  cam.updateMatrixWorld();
  return cam;
};

test('a wide mesh draws from its first to its last cell in the picture, never less than what is seen', () => {
  // One small triangle in the middle of each of 8 by 8 squares, 200 m wide.
  const pos = [], idx = [];
  for (let k = 0; k < 64; k++) {
    const x = -87.5 + 25 * (k % 8), z = -87.5 + 25 * Math.floor(k / 8), v = k * 3;
    pos.push(x, 0, z, x + 1, 0, z, x, 0, z + 1);
    idx.push(v, v + 1, v + 2);
  }
  const out = new Uint16Array(idx.length), bb = [-100, 0, -100, 100, 0, 100];
  const job = sortCells(pos, idx, out, [0, 0, idx.length, 0], bb, () => false);
  let step = job.next();
  while (!step.done) step = job.next();
  assert.deepEqual([...out].sort((a, b) => a - b), idx, 'every triangle once');
  assert.equal(step.value.length, 16 * 8);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(out, 1));
  const m = new CellMesh(geo, new THREE.MeshBasicMaterial(), step.value);
  let least = Infinity;
  for (let a = 0; a < 16; a++) {
    const cam = lookFrom(0, 0, Math.cos(a * Math.PI / 8), Math.sin(a * Math.PI / 8)), view = viewOf(cam);
    m.onBeforeRender(null, null, cam);
    const { start, count } = geo.drawRange, drawn = new Set(out.subarray(start, start + count));
    for (let v = 0; v < pos.length / 3; v++) {
      if (view.containsPoint(new THREE.Vector3(pos[v * 3], 0, pos[v * 3 + 2]))) assert.ok(drawn.has(v), `heading ${a}: vertex ${v} is seen and not drawn`);
    }
    least = Math.min(least, count);
  }
  assert.ok(least <= idx.length / 2, `at best ${least} of ${idx.length}`);
  // A shadow pass sets its own range, not the last view's.
  const down = new THREE.OrthographicCamera(-150, 150, 150, -150, 1, 200);
  down.position.set(0, 100, 0);
  down.lookAt(0, 0, 0);
  down.updateMatrixWorld();
  m.onBeforeShadow(null, null, null, down);
  assert.equal(geo.drawRange.count, idx.length);
});

test('parked cars out of the picture are not drawn, and come back when the camera turns', () => {
  const cars = (casts) => {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(4, 2, 2), new THREE.MeshBasicMaterial(), 6);
    m.castShadow = casts;
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(18), 3);
    [-40, 40, -60, 60].forEach((z, i) => { m.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, 1, z)); m.setColorAt(i, new THREE.Color(i / 10, 0, 0)); });
    m.count = 4;
    pickInstances(m);
    return m;
  };
  const zs = (m) => Array.from({ length: m.count }, (_, i) => m.instanceMatrix.array[i * 16 + 14]);
  const north = viewOf(lookFrom(0, 0, 0, -100)), south = viewOf(lookFrom(0, 0, 0, 100)), east = viewOf(lookFrom(200, 0, 300, 0));
  const plain = cars(false);
  assert.ok(north.intersectsObject(plain));
  assert.deepEqual(zs(plain), [-40, -60]);
  assert.ok(!east.intersectsObject(plain), 'none in view: no draw');
  assert.ok(south.intersectsObject(plain));
  assert.deepEqual(zs(plain), [40, 60]);
  // One that casts keeps its paint, and the cars whose shadows fall into the picture.
  const sun = new THREE.Frustum(), hull = cars(true);
  castFrom(new THREE.Vector3(0, 0.6, 0.8), sun); // the sun low in the south: shadows go north
  assert.ok(north.intersectsObject(hull));
  assert.deepEqual(zs(hull), [-40, -60]);
  assert.deepEqual([0, 1].map((i) => +hull.instanceColor.array[i * 3].toFixed(2)), [0, 0.2]);
  assert.ok(sun.intersectsObject(hull), 'the shadow pass takes the choice of the view');
  assert.equal(hull.count, 2);
  const near = cars(true), back = viewOf(lookFrom(0, 32, 0, -100)); // the car at 40 is 8 m behind the lens
  assert.ok(back.intersectsObject(near));
  assert.deepEqual(zs(near), [-40, 40, -60], 'its shadow reaches the picture, the one of the car at 60 does not');
  castFrom(null);
});

test('a tree outside the picture casts only when its shadow falls into it', () => {
  const sun = new THREE.Frustum(...[[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((n) => new THREE.Plane(new THREE.Vector3(...n), 500)));
  const cam = lookFrom(0, 0, 0, -100), tree = (z) => new THREE.Sphere(new THREE.Vector3(0, 6, z), 5);
  const casts = (z) => { let on; castFor(cam, () => { on = sun.intersectsSphere(tree(z)); }); return on; };
  castFrom(new THREE.Vector3(0, 0.6, 0.8), sun);
  assert.deepEqual([casts(-30), casts(15), casts(80)], [true, true, false], 'ahead, just behind, far behind');
  castFrom(new THREE.Vector3(0, 0.6, -0.8), sun);
  assert.equal(casts(15), false, 'its shadow goes away from the picture');
  assert.ok(sun.intersectsSphere(tree(80)), 'only while casting');
  castFrom(null);
  assert.ok(casts(80), 'no light known: every tree');
});

test('gates all over the map are drawn only while one of them is in view', () => {
  const m = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 2);
  const spots = new Float32Array([0, 0, 50, 5, 0, 0, -50, 0]);
  spotCull(m, spots);
  const cam = new THREE.PerspectiveCamera(60, 2, 0.1, 500);
  cam.updateMatrixWorld(); // looking to -z
  const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  assert.ok(!view.intersectsObject(m), 'one behind, one switched off');
  spots[7] = 5;
  assert.ok(view.intersectsObject(m));
});

test('the near sea is drawn only where the camera looks, wherever the patch stands', () => {
  const w = createWater({}), all = w.near.geometry.index.count;
  assert.equal(new Set(w.near.geometry.index.array).size, w.near.geometry.attributes.position.count, 'every point of the patch is used');
  for (const coarse of [false, true]) {
    w.near.userData.setCoarse(coarse);
    w.near.position.set(5000, 0, -300);
    w.mesh.updateMatrixWorld(true);
    const full = coarse ? all / 4 : all;
    const out = lookFrom(5000, -300, 5100, -300);
    assert.ok(viewOf(out).intersectsObject(w.near));
    w.near.onBeforeRender(null, null, out);
    const n = w.near.geometry.drawRange.count;
    assert.ok(n > full / 8 && n <= full * 0.8, `${n} of ${full}`);
    assert.ok(!viewOf(lookFrom(5300, -300, 5400, -300)).intersectsObject(w.near), 'none of it ahead: no draw');
  }
});
