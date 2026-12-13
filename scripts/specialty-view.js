import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadAuthored, authoredParts } from '../src/render/authored.js';
import { SPECIALTY } from '../src/entities/specialty.js';
import { createVehicle } from '../src/entities/vehicle.js';
import { setCarGloss, setVehicleEnvMap, setLampNight, setLampUniform, setPaintQuality } from '../src/render/vehiclemats.js';
import { createVehicleMesh, updateVehicleMesh, setHeroDetail, setVehicleLights } from '../src/render/vehiclemesh.js';

const canvas = document.querySelector('canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(31, 1, 0.1, 65);
const orbit = new OrbitControls(camera, canvas);
orbit.enablePan = false;
orbit.target.set(0, 0.73, 0);
orbit.maxPolarAngle = Math.PI / 2 - 0.03;
orbit.minDistance = 3.2;
orbit.maxDistance = 25;
const room = new RoomEnvironment();
const generator = new THREE.PMREMGenerator(renderer);
const env = generator.fromScene(room, 0.035).texture;
room.dispose();
generator.dispose();
setPaintQuality(true);
setCarGloss(2);
setHeroDetail(true);
scene.background = new THREE.Color(0x211836);
scene.fog = new THREE.FogExp2(0x211836, 0.025);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(110, 110), new THREE.MeshStandardMaterial({ color: 0x635d80 }));
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.004;
const key = new THREE.DirectionalLight(0xffede4);
key.position.set(4, 6, 4);
const edge = new THREE.DirectionalLight(0x83ddff);
edge.position.set(-3, 2, -3);
const sky = new THREE.HemisphereLight(0xfff5fe, 0xaeb9da);
scene.add(key, edge, sky, ground);
const cars = Object.keys(SPECIALTY).map((id) => {
  const v = createVehicle(id, 0, 0);
  v.driver = 'player';
  const mesh = createVehicleMesh(v.spec);
  updateVehicleMesh(mesh, v);
  if (id === 'vesper') {
    loadAuthored(id).then(() => {
      if (!authoredParts(id)) throw Error('Vesper GT model missing');
      updateVehicleMesh(mesh, v);
      draw();
    });
  }
  scene.add(mesh);
  const button = document.createElement('button');
  button.textContent = v.spec.label;
  button.onclick = () => select(id);
  document.querySelector('nav').append(button);
  return { id, mesh, button };
});
const draw = () => renderer.render(scene, camera);
let rear = false, night = false;
function select(id) {
  for (const car of cars) {
    car.mesh.visible = car.id === id;
    car.button.setAttribute('aria-pressed', car.mesh.visible);
    if (car.mesh.visible) document.querySelector('h1').textContent = car.button.textContent;
  }
  draw();
}
function frame() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  const d = Math.max(6.9, 10.8 / camera.aspect);
  camera.position.set(rear ? -0.65 : 0.65, 0.245, 0.8).multiplyScalar(d).add(orbit.target);
  scene.fog.density = 0.08 / d;
  orbit.update();
  draw();
}
function lighting() {
  key.intensity = night ? 0.32 : 2.1;
  edge.intensity = night ? 2 : 1.35;
  sky.intensity = night ? 0.26 : 0.88;
  setVehicleEnvMap(env, night ? 0.25 : 0.5);
  setLampNight(night);
  setLampUniform(night ? 1 : 0);
  for (const { mesh } of cars) setVehicleLights(mesh, { brake: night });
  document.querySelector('#light').setAttribute('aria-pressed', night);
  draw();
}
document.querySelector('#view').onclick = (e) => {
  rear = !rear;
  e.target.textContent = rear ? 'Front view' : 'Rear view';
  frame();
};
document.querySelector('#light').onclick = () => { night = !night; lighting(); };
orbit.addEventListener('change', draw);
window.addEventListener('resize', frame);
frame();
lighting();
select(cars[0].id);
