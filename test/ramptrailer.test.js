// The ramp trailer prop (render/jobprops.js makeRampTrailer): one mesh a
// color, the same shape as the 16 separate parts it was built from.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { makeRampTrailer } from '../src/render/jobprops.js';

test('ramp trailer: four meshes (one a color), spanning both ramps, the bed and the wheels', () => {
  const spot = { x: 100, z: -50, heading: 0.7, width: 4, top: 6, height: 1.5, slope: 5, angle: Math.atan2(1.5, 5) };
  const g = makeRampTrailer(spot);
  assert.equal(g.name, 'story-ramp-trailer');
  assert.equal(g.children.length, 4);
  const colors = g.children.map((m) => m.material.color.getHex()).sort();
  assert.deepEqual(colors, [0x16181b, 0x2a2d31, 0xff6b3d, 0xffd23f].sort());
  for (const m of g.children) {
    assert.ok(m.isMesh && m.material.isMeshBasicMaterial && m.material.fog === true);
    assert.ok(m.position.lengthSq() === 0 && m.rotation.x === 0 && m.rotation.z === 0, 'parts are baked into the geometry');
  }
  // Local bounds (before the group's own placement).
  const box = new THREE.Box3();
  for (const m of g.children) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox); }
  const half = spot.top / 2 + spot.slope;
  assert.ok(Math.abs(box.max.x - half) < 0.2 && Math.abs(box.min.x + half) < 0.2, `x ${box.min.x.toFixed(2)} to ${box.max.x.toFixed(2)}`);
  assert.ok(box.min.y > -0.15 && box.min.y < 0.05, `stands on the ground (${box.min.y.toFixed(2)})`);
  assert.ok(box.max.y > spot.height && box.max.y < spot.height + 0.3, `top ${box.max.y.toFixed(2)}`);
  assert.ok(Math.abs(box.max.z - (spot.width / 2 + 0.1)) < 0.05, `rails at ${box.max.z.toFixed(2)}`);
  // The deck: the bed and two sloped plates, 3 boxes of 24 corners each.
  const deck = g.children.find((m) => m.material.color.getHex() === 0xff6b3d);
  assert.equal(deck.geometry.attributes.position.count, 72);
  // Placed at the spot.
  assert.equal(g.position.x, 100);
  assert.equal(g.position.z, -50);
  assert.equal(g.rotation.y, -0.7);
});
