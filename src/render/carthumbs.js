// Pictures of the cars on sale (owner feedback 2026-12-08: "you can't see
// the pictures of the cars you're buying"). The real car mesh
// (render/vehiclemesh.js, its shared materials) is drawn by the game's own
// renderer into a corner of the game canvas, copied into a small 2D canvas
// in the same task, and the game's next draw paints over the corner.
//
// No new shader program: the same renderer state as the street (tone
// mapping, color space, fog, shadow map on; no render target, which would
// change the tone mapping and the color space and so the program), the same
// materials as the showroom's display car, and the same two lights (the sky
// and the sun, enabled on THUMB_LAYER the way the room enables them on its
// own layer). Only the car is on THUMB_LAYER, so nothing else is drawn.
// The car stands far under the ground, out of the sun's shadow box (its
// shadow lookup reads as lit), and the shadow map is not redrawn.
//
// draw() is called on a tap or once a frame at most (systems/interiors.js),
// never in a step; a mesh is kept for the car on show and rebuilt only when
// the car or the paint changes.
import * as THREE from 'three';
import { createVehicleMesh, updateVehicleMesh, releaseVehicleMesh } from './vehiclemesh.js';
import { createVehicle } from '../entities/vehicle.js';

export const THUMB_LAYER = 6;
const DOWN = -600; // m: where the car stands for its picture
const BG = new THREE.Color(0x232833);
const _box = new THREE.Box3(), _c = new THREE.Vector3(), _s = new THREE.Vector3();
const vp = new THREE.Vector4(), sci = new THREE.Vector4(), keepClear = new THREE.Color();

/**
 * renderer, scene: the game's; lights: { hemi, sun }.
 * Returns { draw(specId, color, canvas, yaw), drawn, dispose() } or null without a renderer.
 */
export function createCarThumbs(renderer, scene, lights) {
  if (!renderer || !scene || !renderer.domElement) return null;
  const cam = new THREE.PerspectiveCamera(26, 2, 0.3, 80);
  cam.layers.set(THUMB_LAYER);
  if (lights) for (const k of ['hemi', 'sun']) if (lights[k]) lights[k].layers.enable(THUMB_LAYER);
  let car = null, mesh = null, key = '', drawn = 0, mid = 0, size = 4;
  const onLayer = (o) => { o.layers.set(THUMB_LAYER); };

  function build(specId, color) {
    const k = specId + ':' + color;
    if (k === key && mesh) return true;
    drop();
    car = createVehicle(specId, 0, 0, 0, null);
    if (!car) return false;
    car.color = color;
    car.y = car.py = DOWN;
    mesh = createVehicleMesh(car.spec, color);
    mesh.traverse(onLayer);
    scene.add(mesh);
    updateVehicleMesh(mesh, car, 1, 0);
    mesh.updateMatrixWorld(true);
    _box.setFromObject(mesh);
    _box.getCenter(_c);
    _box.getSize(_s);
    mid = _c.y;
    size = Math.max(_s.x, _s.z, _s.y * 1.6, 1);
    key = k;
    return true;
  }
  function drop() {
    if (!mesh) return;
    scene.remove(mesh);
    releaseVehicleMesh(mesh);
    mesh = null;
    key = '';
  }

  /**
   * Draw `specId` in `color` turned `yaw` (radians; about 0.6 is a three
   * quarter view from the front) into the 2D canvas. False when it cannot.
   */
  function draw(specId, color, canvas, yaw = 0.6) {
    const gl = renderer.domElement;
    const W = canvas && canvas.width | 0, H = canvas && canvas.height | 0;
    if (!W || !H || !gl.width || !gl.height) return false;
    // A picture bigger than the game's drawing buffer (a short phone at a low pixel ratio) is drawn smaller and scaled up.
    const k = Math.min(1, gl.width / W, gl.height / H);
    const RW = Math.max(1, Math.floor(W * k)), RH = Math.max(1, Math.floor(H * k));
    const ctx = canvas.getContext('2d');
    if (!ctx || !build(specId, color)) return false;
    // The car turns about its own middle; the camera stays on the far side of +x, a little above.
    car.heading = car.pheading = yaw;
    car.x = car.px = 0;
    car.z = car.pz = 0;
    updateVehicleMesh(mesh, car, 1, 0);
    mesh.updateMatrixWorld(true);
    _box.setFromObject(mesh);
    _box.getCenter(_c);
    const aspect = W / H;
    cam.aspect = aspect;
    // Near enough that the car fills the frame: its length across (a three quarter view shows about
    // half of it each side of the middle), its height and roof up and down.
    const tf = Math.tan((cam.fov * Math.PI) / 360);
    const d = Math.max(size * 0.5 / (tf * aspect), size * 0.27 / tf);
    cam.position.set(_c.x + d * 0.94, mid + d * 0.34, _c.z + d * 0.0);
    cam.lookAt(_c.x, mid - size * 0.03, _c.z);
    cam.near = Math.max(0.1, d - size * 1.5);
    cam.far = d + size * 1.5;
    cam.updateProjectionMatrix();
    const pr = renderer.getPixelRatio() || 1;
    const auto = renderer.shadowMap.autoUpdate, sct = renderer.getScissorTest(), bg = scene.background, alpha = renderer.getClearAlpha();
    renderer.getViewport(vp);
    renderer.getScissor(sci);
    renderer.getClearColor(keepClear);
    try {
      renderer.shadowMap.autoUpdate = false;
      scene.background = null;
      renderer.setClearColor(BG, 1);
      renderer.setViewport(0, 0, RW / pr, RH / pr);
      renderer.setScissor(0, 0, RW / pr, RH / pr);
      renderer.setScissorTest(true);
      renderer.render(scene, cam);
      // The bottom left corner of the drawing buffer, read in the same task as the draw.
      ctx.drawImage(gl, 0, gl.height - RH, RW, RH, 0, 0, W, H);
      drawn++;
    } finally {
      scene.background = bg;
      renderer.setClearColor(keepClear, alpha);
      renderer.setScissorTest(sct);
      renderer.setScissor(sci);
      renderer.setViewport(vp);
      renderer.shadowMap.autoUpdate = auto;
    }
    return true;
  }

  return {
    draw,
    get drawn() { return drawn; },
    get mesh() { return mesh; },
    /** Let go of the car on show (the panel closed). */
    release: drop,
    dispose() {
      drop();
      if (lights) for (const k of ['hemi', 'sun']) if (lights[k]) lights[k].layers.disable(THUMB_LAYER);
    },
  };
}
