import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { aheadOf } from '../src/core/viewside.js';
import { createRng } from '../src/core/rng.js';

test('aheadOf: the distance along the camera\'s view direction, as three.js has it', () => {
  const rng = createRng(11).next;
  const cam = new THREE.PerspectiveCamera(60, 2, 0.1, 1000), dir = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i < 200; i++) {
    cam.position.set((rng() - 0.5) * 100, rng() * 30, (rng() - 0.5) * 100);
    cam.lookAt((rng() - 0.5) * 100, rng() * 10, (rng() - 0.5) * 100);
    cam.getWorldDirection(dir);
    p.set((rng() - 0.5) * 200, rng() * 5, (rng() - 0.5) * 200);
    const want = p.clone().sub(cam.position).dot(dir);
    assert.ok(Math.abs(aheadOf(cam.position, cam.quaternion, p.x, p.y, p.z) - want) < 1e-9);
  }
  // Straight ahead and straight behind.
  cam.position.set(0, 2, 0);
  cam.lookAt(10, 2, 0);
  assert.ok(Math.abs(aheadOf(cam.position, cam.quaternion, 7, 2, 0) - 7) < 1e-9);
  assert.ok(Math.abs(aheadOf(cam.position, cam.quaternion, -4, 2, 0) + 4) < 1e-9);
});

test('aheadOf: nothing the camera can see is ever more than a little behind it', () => {
  // Any point inside a view of up to 120 degrees is in front of the camera,
  // so hiding what is over 3 m behind can never hide something in the picture.
  const rng = createRng(12).next;
  const cam = new THREE.PerspectiveCamera(120, 2.4, 0.1, 2000), p = new THREE.Vector3();
  const f = new THREE.Frustum(), m = new THREE.Matrix4();
  let inside = 0;
  for (let i = 0; i < 4000; i++) {
    cam.position.set((rng() - 0.5) * 50, rng() * 20, (rng() - 0.5) * 50);
    cam.lookAt((rng() - 0.5) * 50, rng() * 10, (rng() - 0.5) * 50);
    cam.updateMatrixWorld(true);
    f.setFromProjectionMatrix(m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    p.set((rng() - 0.5) * 80, rng() * 4, (rng() - 0.5) * 80);
    // A person: a sphere of 2.5 m round the point (lying down included).
    if (!f.intersectsSphere(new THREE.Sphere(p, 2.5))) continue;
    inside++;
    assert.ok(aheadOf(cam.position, cam.quaternion, p.x, p.y, p.z) > -3);
  }
  assert.ok(inside > 500);
});
