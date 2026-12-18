// Vehicle review page (scripts/vehicle-review/shoot.mjs): the gameplay lab
// page (real game plus window.__lab) and window.__review, which measures what
// is parked and switches a neutral studio on and off. The studio draws only
// the parked vehicles on a plain grey sweep with soft even light and a dim
// neutral room reflection, so modeling quality is judged apart from sky, fog
// and streets.
// Built only into the review folder; never part of the production bundle.
import '../vehicle-lab/gameplay-entry.js';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { setVehicleEnvMap } from '../../src/render/vehiclemats.js';

const G = () => window.__rw;
const LAYER = 7;
let studio = null, saved = null;

function makeStudio(g) {
  const group = new THREE.Group();
  const hemi = new THREE.HemisphereLight(0xffffff, 0x8d8f94, 1.25);
  const key = new THREE.DirectionalLight(0xffffff, 1.7);
  key.position.set(6, 10, 8);
  const fill = new THREE.DirectionalLight(0xdfe6ff, 0.6);
  fill.position.set(-8, 5, -6);
  group.add(hemi, key, key.target, fill, fill.target);
  // Ground: a large mid-grey disc and a soft contact shadow under the car.
  const floor = new THREE.Mesh(new THREE.CircleGeometry(900, 64), new THREE.MeshStandardMaterial({ color: 0x8a8d92, roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d'), grad = x.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = grad;
  x.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.renderOrder = 1;
  group.add(floor, shadow);
  group.traverse((o) => o.layers.set(LAYER));
  const pmrem = new THREE.PMREMGenerator(g.renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  return { group, floor, shadow, key, fill, env, bg: new THREE.Color(0x9a9da3) };
}

// Box of what is drawn for the subject (the first parked vehicle), in its own
// frame, and its world matrix: { min, max, m }.
const box = new THREE.Box3(), part = new THREE.Box3(), inv = new THREE.Matrix4(), rel = new THREE.Matrix4();
function localBox() {
  const v = G().vehicles[0];
  if (!v || !v.mesh) return null;
  const root = v.mesh;
  root.updateMatrixWorld(true);
  inv.copy(root.matrixWorld).invert();
  box.makeEmpty();
  root.traverseVisible((o) => {
    // Instanced parts (wheels, lamps) use local instance matrices; the body box covers them.
    if (!o.isMesh || !o.geometry || o.isInstancedMesh || !o.geometry.attributes.position) return;
    // Glows, decals and blob shadows (no depth write) do not count as the vehicle.
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    if (mat && mat.transparent && mat.depthWrite === false) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    part.copy(o.geometry.boundingBox).applyMatrix4(rel.multiplyMatrices(inv, o.matrixWorld));
    box.union(part);
  });
  return box.isEmpty() ? null : { min: box.min.toArray(), max: box.max.toArray(), m: Array.from(root.matrixWorld.elements) };
}
function drawnBox() {
  const b = localBox();
  if (!b) return new THREE.Box3(new THREE.Vector3(-2, 0, -1), new THREE.Vector3(2, 1.5, 1));
  const m = new THREE.Matrix4().fromArray(b.m);
  return new THREE.Box3(new THREE.Vector3().fromArray(b.min), new THREE.Vector3().fromArray(b.max)).applyMatrix4(m);
}

const corner = new THREE.Vector3();
window.__review = {
  // Screen extent (normalized device coordinates) of the subject's box with
  // the current camera: [minX, maxX, minY, maxY]; beyond +-1 means cropped.
  framing() {
    const b = localBox();
    if (!b) return null;
    const m = new THREE.Matrix4().fromArray(b.m), cam = G().camera, r = [Infinity, -Infinity, Infinity, -Infinity];
    cam.updateMatrixWorld(true);
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]).applyMatrix4(m).project(cam);
      r[0] = Math.min(r[0], corner.x); r[1] = Math.max(r[1], corner.x); r[2] = Math.min(r[2], corner.y); r[3] = Math.max(r[3], corner.y);
    }
    return r.map((v) => Math.round(v * 1000) / 1000);
  },
  // Subject box in its own frame after a draw, with its world matrix.
  box: localBox,
  studio(on) {
    const g = G(), scene = g.scene, cam = g.camera;
    if (on && !studio) studio = makeStudio(g);
    if (on) {
      if (!saved) saved = { bg: scene.background, fog: scene.fog, env: scene.environment, ei: scene.environmentIntensity, mask: cam.layers.mask };
      scene.add(studio.group);
      const b = drawnBox(), cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
      const len = Math.max(b.max.x - b.min.x, b.max.z - b.min.z, 2);
      studio.floor.position.set(cx, 0.002, cz);
      studio.shadow.position.set(cx, 0.004, cz);
      studio.shadow.scale.set(len * 1.25, len * 1.25, 1);
      studio.key.position.set(cx + 6, 10, cz + 8); studio.key.target.position.set(cx, 0, cz);
      studio.fill.position.set(cx - 8, 5, cz - 6); studio.fill.target.position.set(cx, 0, cz);
      cam.layers.set(LAYER);
      // Reflections: a soft neutral room at low strength. (The game's showroom
      // softbox mirrored as large white patches on every glossy panel, which
      // hid the modeling the studio is for.)
      scene.onBeforeRender = () => {
        scene.background = studio.bg; scene.fog = null;
        scene.environment = studio.env; scene.environmentIntensity = 0.3;
        // Vehicle paint also mirrors a cheap street skyline scaled by its own
        // reflection strength: dim both, or the skyline blocks read as white
        // patches on a plain grey stage.
        setVehicleEnvMap(studio.env, 0.3);
        // The game's own contact shadow draws as flat white patches without the
        // street around it: the studio floor has its own soft shadow instead.
        for (const v of g.vehicles) v.mesh.traverse((o) => { if (o.name === 'car-shadow') o.layers.disable(LAYER); else o.layers.enable(LAYER); });
      };
    } else if (saved) {
      if (studio) scene.remove(studio.group);
      scene.onBeforeRender = () => {};
      setVehicleEnvMap(null, 1); // the game's effects pass sets its own map back on its next update
      scene.background = saved.bg; scene.fog = saved.fog; scene.environment = saved.env; scene.environmentIntensity = saved.ei;
      cam.layers.mask = saved.mask;
      saved = null;
    }
    return true;
  },
};
