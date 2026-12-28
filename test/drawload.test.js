// What the picture costs away from the start (D's phone report, 2026-12-28):
// a step down reaches the lower level's whole load, and blocks, trees and small
// buildings outside the picture are not drawn.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { drawnQuality } from '../src/core/tiers.js';
import { boxCull, hideFar } from '../src/render/boxcull.js';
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
    assert.equal(n, 4, type);
  }
});
