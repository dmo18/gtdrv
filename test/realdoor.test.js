// The real door's hinge runtime (render/realdoor.js): what is drawn while a door swings.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { indexWithout, doorsOf, createRealDoor } from '../src/render/realdoor.js';

test('real door: an index without the door ranges keeps every other triangle in order', () => {
  const idx = Uint16Array.from({ length: 30 }, (_, i) => i);
  const out = indexWithout(idx, [[18, 6], [6, 6], [0, 0]]);
  assert.deepEqual([...out], [0, 1, 2, 3, 4, 5, 12, 13, 14, 15, 16, 17, 24, 25, 26, 27, 28, 29]);
  assert.ok(out instanceof Uint16Array);
  assert.equal(indexWithout(idx, []).length, 30);
});

function car(withDoors) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(36 * 3), 3));
  g.setIndex(new THREE.BufferAttribute(Uint16Array.from({ length: 36 }, (_, i) => i), 1));
  if (withDoors) {
    g.userData.doors = [
      { side: -1, start: 24, count: 6, glassStart: 0, glassCount: 0, hx: 0.9, hz: -0.9 },
      { side: 1, start: 30, count: 6, glassStart: 0, glassCount: 0, hx: 0.9, hz: 0.9 },
    ];
  }
  const body = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
  const rig = new THREE.Group();
  rig.add(body);
  return { v: { mesh: { userData: { body } } }, body, g, rig };
}

test('real door: while open the body is drawn without its doors and gets its own geometry back', () => {
  const { v, body, g, rig } = car(true);
  const door = createRealDoor();
  assert.equal(door.show(v, -1, 0.5), true);
  assert.notEqual(body.geometry, g);
  assert.equal(body.geometry.attributes.position, g.attributes.position, 'the same buffers, nothing copied');
  assert.equal(body.geometry.index, g.index);
  assert.deepEqual([body.geometry.drawRange.start, body.geometry.drawRange.count], [0, 24]);
  const leaves = [];
  door.root.traverse((o) => { if (o.isMesh && o.visible) leaves.push(o); });
  assert.equal(leaves.length, 2);
  assert.deepEqual(leaves.map((m) => [m.geometry.drawRange.start, m.geometry.drawRange.count]), [[24, 6], [30, 6]]);
  assert.ok(leaves.every((m) => m.material === body.material), 'the body\'s own material: no new program');
  assert.ok(Math.abs(leaves[0].parent.rotation.y) > 0.1, 'the asked door is turned');
  assert.equal(leaves[1].parent.rotation.y, 0, 'the other stays shut');
  assert.equal(door.root.parent, rig);
  door.hide();
  assert.equal(body.geometry, g);
  assert.equal(door.root.parent, null);
  assert.equal(door.shown, false);
});

test('real door: a car without door ranges shows nothing and is left alone', () => {
  const { v, body, g } = car(false);
  const door = createRealDoor();
  assert.equal(doorsOf(g), null);
  assert.equal(door.show(v, -1, 0.5), false);
  assert.equal(body.geometry, g);
  assert.equal(door.shown, false);
});

test('real door: a body swapped by the car meanwhile is not overwritten on hide', () => {
  const { v, body } = car(true);
  const door = createRealDoor();
  door.show(v, -1, 1);
  const other = new THREE.BufferGeometry();
  body.geometry = other; // the car went to a distance level
  door.hide();
  assert.equal(body.geometry, other);
});
