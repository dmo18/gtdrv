import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createExploreMeshes } from '../src/render/exploremesh.js';

test('stored cars stand inside their garage (car meshes keep no automatic matrix)', () => {
  const scene = new THREE.Scene();
  const makeCar = () => {
    const g = new THREE.Group();
    g.matrixAutoUpdate = false; // as vehiclemesh.js builds them
    return g;
  };
  const ex = createExploreMeshes(scene, { garages: [{ door: { x: 100, z: 50 }, heading: 0 }], makeCar });
  ex.setStored(0, [{ spec: 'sports', color: 0 }, { spec: 'suv', color: 0 }], 2);
  assert.equal(ex.bay.children.length, 2);
  scene.updateMatrixWorld(true);
  for (const m of ex.bay.children) {
    const p = new THREE.Vector3().setFromMatrixPosition(m.matrixWorld);
    assert.ok(p.x < 100 && p.x > 100 - 14, `inside the shed along the door axis (x ${p.x})`);
    assert.ok(Math.abs(p.z - 50) < 5, `inside the shed across (z ${p.z})`);
  }
});
