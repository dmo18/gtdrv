// Marker roots skip the world matrices of hidden starts and slots
// (render/markers.js updateShownOnly); a marker shown again is in place.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createMarkers } from '../src/render/markers.js';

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
