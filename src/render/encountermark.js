// The street encounter's marker (docs/DESIGN_PLAY.md 3.5): one colored
// arrow over the target and a faint beam under it. Built once; showing it
// only moves and recolors it. Drawn with the activity markers' see-through
// vertex color material settings (render/markers.js: whiteColors and the
// same MeshBasicMaterial options), so it adds no shader program.
import * as THREE from 'three';
import { whiteColors } from './markers.js';

const ARROW_Y = 3.2; // m over the target's roof
const BEAM_H = 26;

export function createEncounterMark(scene) {
  const mat = (opacity) => new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, vertexColors: true, fog: true, forceSinglePass: true,
  });
  const arrowMat = mat(0.95), beamMat = mat(0.22);
  const group = new THREE.Group();
  group.name = 'encounter-mark';
  const arrow = new THREE.Mesh(whiteColors(new THREE.ConeGeometry(1.1, 1.8, 4).rotateX(Math.PI)), arrowMat);
  const beam = new THREE.Mesh(whiteColors(new THREE.CylinderGeometry(0.18, 0.18, BEAM_H, 6, 1, true).translate(0, BEAM_H / 2, 0)), beamMat);
  arrow.renderOrder = beam.renderOrder = 4;
  group.add(arrow, beam);
  group.visible = false;
  scene.add(group);
  let blink = false;
  return {
    group,
    /** Show over (x, y, z) at `height` (the target's top) in `color`; `flash`: blink (the hot car). */
    show(x, y, z, height, color, time, flash = false) {
      if (arrowMat.color.getHex() !== color) { arrowMat.color.setHex(color); beamMat.color.setHex(color); }
      blink = flash;
      group.position.set(x, y, z);
      arrow.position.y = height + ARROW_Y + Math.sin(time * 3) * 0.35;
      arrow.rotation.y = time * 1.6;
      beam.scale.y = (height + ARROW_Y) / BEAM_H;
      arrowMat.opacity = blink ? (Math.sin(time * 9) > 0 ? 0.95 : 0.35) : 0.95;
      group.visible = true;
    },
    hide() { group.visible = false; },
    dispose() { scene.remove(group); arrow.geometry.dispose(); beam.geometry.dispose(); arrowMat.dispose(); beamMat.dispose(); },
  };
}

// The Dune Rat on the sprint bike (bikes are drawn rider-less): a torso,
// a head and arms out to the bars, plain unlit boxes in the material
// settings of the start markers' icons (render/markers.js), so no new
// shader program. show(bike, alpha, visible) puts it on the seat.
const RIDER = { shirt: 0xd9b26a, skin: 0xb07a55, dark: 0x2a2620 };
export function createRider(scene) {
  const group = new THREE.Group();
  group.name = 'encounter-rider';
  const box = (w, h, d, color, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color, fog: true }));
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };
  box(0.3, 0.6, 0.46, RIDER.shirt, -0.12, 1.25, 0).rotation.z = -0.35; // torso, leaning on
  box(0.24, 0.26, 0.22, RIDER.skin, 0.06, 1.68, 0); // head
  box(0.27, 0.12, 0.27, RIDER.dark, 0.06, 1.83, 0); // cap
  box(0.5, 0.1, 0.1, RIDER.shirt, 0.18, 1.32, 0.24).rotation.z = -0.4; // arms to the bars
  box(0.5, 0.1, 0.1, RIDER.shirt, 0.18, 1.32, -0.24).rotation.z = -0.4;
  box(0.5, 0.16, 0.16, RIDER.dark, -0.05, 0.92, 0.2); // legs
  box(0.5, 0.16, 0.16, RIDER.dark, -0.05, 0.92, -0.2);
  group.visible = false;
  scene.add(group);
  return {
    group,
    show(v, alpha, visible) {
      group.visible = !!(visible && v);
      if (!group.visible) return;
      const x = v.px !== undefined ? v.px + (v.x - v.px) * alpha : v.x, z = v.pz !== undefined ? v.pz + (v.z - v.pz) * alpha : v.z;
      group.position.set(x, v.y || 0, z);
      group.rotation.y = -v.heading;
    },
    dispose() {
      scene.remove(group);
      group.traverse((m) => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); });
    },
  };
}
