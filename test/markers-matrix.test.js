// Marker roots skip the world matrices of hidden starts and slots
// (render/markers.js updateShownOnly); a marker shown again is in place.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createMarkers, updateShownOnly } from '../src/render/markers.js';

const pos = (o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);

test('a hidden marker is skipped, and in place again the frame it shows', () => {
  const scene = new THREE.Scene();
  const m = createMarkers(scene, { maxStarts: 2, slots: 1 });
  const course = { type: 'street', start: { x: 10, y: 0, z: 20 } };
  m.showStart(0, course);
  scene.updateMatrixWorld();
  const g0 = m.root.children[0];
  assert.deepEqual(pos(g0).toArray(), [10, 0, 20]);
  // A hidden one is not updated: its matrix stays where it was.
  m.hideStart(0);
  m.root.position.set(100, 0, 0);
  m.root.updateMatrix();
  scene.updateMatrixWorld();
  assert.deepEqual(pos(g0).toArray(), [10, 0, 20]);
  // Shown again: its world matrix (and its icon's) follow the moved root.
  m.showStart(0, { type: 'street', start: { x: 5, y: 0, z: 5 } });
  scene.updateMatrixWorld();
  assert.deepEqual(pos(g0).toArray(), [105, 0, 5]);
  const icon = g0.children[g0.children.length - 1];
  assert.ok(Math.abs(pos(icon).x - 105) < 1e-9 && Math.abs(pos(icon).y - 9) < 1e-9);
});

test('hidden parts deep inside a shown thing are skipped, and in place the frame they show', () => {
  const scene = new THREE.Scene();
  scene.updateMatrixWorld = updateShownOnly;
  const car = new THREE.Group(), body = new THREE.Group(), far = new THREE.Group(), lamp = new THREE.Object3D();
  scene.add(car);
  car.add(body, far);
  far.add(lamp);
  lamp.position.y = 1;
  scene.updateMatrixWorld();
  far.visible = false;
  car.position.x = 50;
  scene.updateMatrixWorld();
  assert.equal(pos(body).x, 50);
  assert.equal(pos(lamp).x, 0, 'hidden: left where it was');
  // Shown while the car stands still.
  far.visible = true;
  scene.updateMatrixWorld();
  assert.deepEqual(pos(lamp).toArray(), [50, 1, 0]);
  // A part with its own update keeps it, and a direct call updates all.
  let own = 0;
  body.updateMatrixWorld = function (force) { own++; THREE.Object3D.prototype.updateMatrixWorld.call(this, force); };
  scene.updateMatrixWorld();
  assert.equal(own, 1);
  far.visible = false;
  car.position.x = 80;
  car.updateMatrixWorld(true);
  assert.equal(pos(lamp).x, 80);
});

test('a thing that stands still keeps its matrices, and follows the frame it or its parent moves', () => {
  const scene = new THREE.Scene();
  scene.updateMatrixWorld = updateShownOnly;
  const car = new THREE.Group(), wheel = new THREE.Object3D();
  scene.add(car);
  car.add(wheel);
  car.position.set(3, 0, 4);
  wheel.position.set(1, 0.3, 0);
  scene.updateMatrixWorld();
  assert.deepEqual(pos(wheel).toArray(), [4, 0.3, 4]);
  // Standing still: nothing is composed again and the world matrix is not marked stale.
  let composed = 0;
  const um = car.updateMatrix;
  car.updateMatrix = function () { composed++; um.call(this); };
  for (let i = 0; i < 5; i++) scene.updateMatrixWorld();
  assert.equal(composed, 0);
  assert.equal(car.matrixWorldNeedsUpdate, false);
  // Every kind of move is seen: position, turn, scale.
  car.position.x = 10;
  scene.updateMatrixWorld();
  assert.equal(composed, 1);
  assert.deepEqual(pos(wheel).toArray(), [11, 0.3, 4]);
  car.rotation.y = Math.PI / 2;
  scene.updateMatrixWorld();
  assert.equal(composed, 2);
  assert.ok(Math.abs(pos(wheel).z - 3) < 1e-9, 'the wheel swings round with the car');
  car.scale.setScalar(2);
  scene.updateMatrixWorld();
  assert.equal(composed, 3);
  // The child alone moves.
  wheel.position.y = 1;
  scene.updateMatrixWorld();
  assert.equal(composed, 3);
  assert.ok(Math.abs(pos(wheel).y - 2) < 1e-9);
  // The same matrices as three.js's own walk, bit for bit.
  const twin = new THREE.Scene(), car2 = new THREE.Group(), wheel2 = new THREE.Object3D();
  twin.add(car2);
  car2.add(wheel2);
  car2.position.copy(car.position); car2.quaternion.copy(car.quaternion); car2.scale.copy(car.scale);
  wheel2.position.copy(wheel.position);
  twin.updateMatrixWorld();
  assert.deepEqual(wheel.matrixWorld.elements, wheel2.matrixWorld.elements);
  // A world matrix marked stale by other code is still recomputed.
  car.matrixWorld.identity();
  car.matrixWorldNeedsUpdate = true;
  scene.updateMatrixWorld();
  assert.deepEqual(car.matrixWorld.elements, car2.matrixWorld.elements);
});

test('a part composed by other code and then put back is composed again (the driver through the roof, 0.58.117)', () => {
  const scene = new THREE.Scene();
  scene.updateMatrixWorld = updateShownOnly;
  const figure = new THREE.Group(), hips = new THREE.Bone(), head = new THREE.Bone();
  scene.add(figure);
  figure.add(hips);
  hips.add(head);
  head.position.y = 0.6;
  // Seated: the hips dropped.
  hips.position.y = -0.45;
  scene.updateMatrixWorld();
  assert.ok(Math.abs(pos(head).y - 0.15) < 1e-9);
  // Bound again in the rest pose (dressPerson): three.js's own walk composes the bones standing.
  hips.position.y = 0;
  figure.updateMatrixWorld(true);
  assert.ok(Math.abs(pos(head).y - 0.6) < 1e-9);
  // Seated again, the very values of the last scene walk: the head must come down.
  hips.position.y = -0.45;
  scene.updateMatrixWorld();
  assert.ok(Math.abs(pos(head).y - 0.15) < 1e-9, 'the bones follow the pose, not the rest matrix');
});
