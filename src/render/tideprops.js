// Chain E's own props (docs/DESIGN_PLAY.md 2.4 chain E, package 12): the
// floating crates of E1 and its wave ramp. Plain unlit boxes and one
// extruded wedge with the material settings of render/smashprops.js and the
// markers' icons, so no new shader program. The sand bar is
// render/smashprops.js makeSandBar; the boats are the game's own bodies.
import * as THREE from 'three';

const WOOD = 0x9a6b3c, BAND = 0x6a3fa6, FOAM = 0xe9f4f2, SWELL = 0x3fb59a, RAIL = 0x2a2d31;
const basic = (c) => new THREE.MeshBasicMaterial({ color: c, fog: true });

/** n crates (1.1 m, a violet Anchors band), each its own mesh at the origin; hidden until placed. */
export function makeCrates(scene, n) {
  const box = new THREE.BoxGeometry(1.1, 0.8, 1.1);
  const wood = basic(WOOD);
  const out = [];
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(box, wood);
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.16, 1.14), basic(BAND));
    m.add(band);
    m.visible = false;
    m.matrixAutoUpdate = true;
    m.name = 'story-crate';
    scene.add(m);
    out.push(m);
  }
  return out;
}

/** The wave ramp of a world/stunts.js water spot: a green swell with a foam crest, at the sea level. */
export function makeWaveRamp(spot, seaY = -0.6) {
  const t2 = spot.top / 2, half = spot.half, base = -0.8;
  const sh = new THREE.Shape();
  sh.moveTo(-half, base);
  sh.lineTo(-half, 0);
  sh.lineTo(-t2, spot.height);
  sh.lineTo(t2, spot.height);
  sh.lineTo(half, 0);
  sh.lineTo(half, base);
  sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: spot.width, bevelEnabled: false });
  geo.translate(0, 0, -spot.width / 2);
  const grp = new THREE.Group();
  grp.add(new THREE.Mesh(geo, basic(SWELL)));
  grp.add(new THREE.Mesh(new THREE.BoxGeometry(spot.top, 0.06, spot.width).translate(0, spot.height + 0.03, 0), basic(FOAM)));
  for (const side of [-1, 1]) grp.add(new THREE.Mesh(new THREE.BoxGeometry(half * 2, 0.25, 0.2).translate(0, -0.1, side * (spot.width / 2 + 0.05)), basic(RAIL)));
  grp.position.set(spot.x, seaY, spot.z);
  grp.rotation.y = -spot.heading;
  grp.name = 'story-wave-ramp';
  return grp;
}
