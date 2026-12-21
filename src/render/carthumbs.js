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
import { vehicleModelState, createVehicleMesh, updateVehicleMesh, releaseVehicleMesh } from './vehiclemesh.js';
import { createVehicle, VEHICLE_SPECS } from '../entities/vehicle.js';
import { createCarMirror } from './carmirror.js';

export const THUMB_LAYER = 6;
const DOWN = -600; // m: where the car stands for its picture
// A studio picture (owner 2026-12-10, reference shots of car-select screens: a dark showroom, a spotlight,
// a reflective floor): a near-black plum backdrop, the car mirrored in a black glass floor that fades away
// from it, a warm spotlight pool on the floor under it, a soft beam from
// above and a vignette. Lit by a strong key light high on the camera's left and a low fill (the room's own
// two lights turned for the picture and put back; the rim is the studio reflection map).
const BG = new THREE.Color().setHex(0x0e0818, THREE.SRGBColorSpace);
const KEY_DIR = new THREE.Vector3(0.55, 0.8, 0.45).normalize(), KEY_I = 4.4, FILL_I = 0.75;
const _box = new THREE.Box3(), _c = new THREE.Vector3(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const vp = new THREE.Vector4(), sci = new THREE.Vector4(), keepClear = new THREE.Color();
const keep = { pos: new THREE.Vector3(), tgt: new THREE.Vector3(), col: new THREE.Color(), i: 0, hi: 0, hc: new THREE.Color(), hg: new THREE.Color() };
// The 2D finish, made once (unit gradients drawn through a transform).
let beamG = null, poolG = null, floorG = null, vigG = null;
// gy: the floor under the car's middle; fy0: under its nearest wheel, where the reflection begins to fade
// (from the middle, the fade cut across the car's own doors).
function finish(ctx, W, H, gy, fy0) {
  if (!beamG) {
    beamG = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    beamG.addColorStop(0, 'rgba(255, 236, 214, 0.2)');
    beamG.addColorStop(0.6, 'rgba(255, 236, 214, 0.06)');
    beamG.addColorStop(1, 'rgba(255, 236, 214, 0)');
    poolG = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    poolG.addColorStop(0, 'rgba(255, 226, 196, 0.34)');
    poolG.addColorStop(0.5, 'rgba(255, 150, 140, 0.12)');
    poolG.addColorStop(1, 'rgba(91, 42, 134, 0)');
    floorG = ctx.createLinearGradient(0, 0, 0, 1);
    floorG.addColorStop(0, 'rgba(14, 8, 24, 0)');
    floorG.addColorStop(0.45, 'rgba(14, 8, 24, 0.78)');
    floorG.addColorStop(1, 'rgba(10, 5, 18, 0.97)');
    vigG = ctx.createRadialGradient(0, 0, 0.35, 0, 0, 1);
    vigG.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vigG.addColorStop(1, 'rgba(0, 0, 0, 0.55)');
  }
  ctx.save();
  // the glass floor: the reflection fades out downward
  const fy = Math.min(H - 2, Math.max(0, gy)), ff = Math.min(H - 2, Math.max(fy, fy0));
  ctx.setTransform(W, 0, 0, Math.max(1, H - ff), 0, ff);
  ctx.fillStyle = floorG;
  ctx.fillRect(0, 0, 1, 1);
  // the spotlight: a beam down from the top, a pool on the floor (screen: lights the floor and the
  // backdrop, the dark car body barely)
  ctx.globalCompositeOperation = 'screen';
  ctx.setTransform(W * 0.32, 0, 0, Math.max(1, gy * 1.15), W * 0.5, 0);
  ctx.fillStyle = beamG;
  ctx.fillRect(-1, 0, 2, 1);
  ctx.setTransform(W * 0.48, 0, 0, H * 0.16, W * 0.5, fy);
  ctx.fillStyle = poolG;
  ctx.fillRect(-1, -1, 2, 2);
  // the vignette
  ctx.globalCompositeOperation = 'source-over';
  ctx.setTransform(W * 0.75, 0, 0, H * 0.95, W * 0.5, H * 0.45);
  ctx.fillStyle = vigG;
  ctx.fillRect(-2, -2, 4, 4);
  ctx.restore();
}

/**
 * renderer, scene: the game's; lights: { hemi, sun }.
 * Returns { draw(specId, color, canvas, yaw), drawn, dispose() } or null without a renderer.
 */
export function createCarThumbs(renderer, scene, lights) {
  if (!renderer || !scene || !renderer.domElement) return null;
  const cam = new THREE.PerspectiveCamera(26, 2, 0.3, 80);
  cam.layers.set(THUMB_LAYER);
  if (lights) for (const k of ['hemi', 'sun']) if (lights[k]) lights[k].layers.enable(THUMB_LAYER);
  let car = null, mesh = null, key = '', drawn = 0, mid = 0, size = 4, low = DOWN;
  const onLayer = (o) => { o.layers.set(THUMB_LAYER); };
  const mirror = createCarMirror(THUMB_LAYER, true);
  scene.add(mirror.group);

  function build(specId, color, dress, dressKey) {
    const k = specId + ':' + color + ':' + dressKey + ':' + state(specId);
    if (k === key && mesh) return true;
    drop();
    car = createVehicle(specId, 0, 0, 0, null);
    car.driver = 'player'; // the hero level (vehiclemesh.js heroEntry): the finest model the tier allows
    if (!car) return false;
    car.color = color;
    car.y = car.py = DOWN;
    mesh = createVehicleMesh(car.spec, color);
    if (dress) dress(mesh);
    mesh.traverse(onLayer);
    scene.add(mesh);
    updateVehicleMesh(mesh, car, 1, 0);
    mesh.updateMatrixWorld(true);
    _box.setFromObject(mesh);
    _box.getCenter(_c);
    _box.getSize(_s);
    mid = _c.y;
    low = _box.min.y;
    size = Math.max(_s.x, _s.z, _s.y * 1.6, 1);
    key = k;
    return true;
  }
  /** 2: this car's own model can be drawn; 1: only its stand-in body so far; 0: wait (vehiclemesh.js). */
  function state(specId) { return VEHICLE_SPECS[specId] ? vehicleModelState(VEHICLE_SPECS[specId]) : 2; }
  function drop() {
    if (!mesh) return;
    mirror.hide();
    scene.remove(mesh);
    releaseVehicleMesh(mesh);
    mesh = null;
    key = '';
  }

  /**
   * Draw `specId` in `color` turned `yaw` (radians; about 0.6 is a three
   * quarter view from the front) into the 2D canvas. False when it cannot.
   * dress(mesh) puts the player's own look and kit on it; dressKey names them.
   */
  function draw(specId, color, canvas, yaw = 0.6, dress = null, dressKey = '') {
    const gl = renderer.domElement;
    const W = canvas && canvas.width | 0, H = canvas && canvas.height | 0;
    if (!W || !H || !gl.width || !gl.height) return false;
    // A picture bigger than the game's drawing buffer (a short phone at a low pixel ratio) is drawn smaller and scaled up.
    const k = Math.min(1, gl.width / W, gl.height / H);
    const RW = Math.max(1, Math.floor(W * k)), RH = Math.max(1, Math.floor(H * k));
    const ctx = canvas.getContext('2d');
    if (!ctx || !build(specId, color, dress, dressKey)) return false;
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
    // A little farther and aimed lower than a tight fit, so the car stands in the upper part of the
    // picture with its reflection under it.
    const tf = Math.tan((cam.fov * Math.PI) / 360);
    const d = Math.max(size * 0.5 / (tf * aspect), size * 0.22 / tf) * 1.1;
    cam.position.set(_c.x + d * 0.94, mid + d * 0.3, _c.z + d * 0.0);
    cam.lookAt(_c.x, mid - size * 0.1, _c.z);
    cam.near = Math.max(0.1, d - size * 1.5);
    cam.far = d + size * 1.5;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    mirror.sync(mesh, low);
    // where the floor meets the car's middle, in canvas pixels
    _p.set(_c.x, low, _c.z).project(cam);
    const gy = (1 - _p.y) * 0.5 * H;
    // and the nearest wheel: the car's wheels stand about 0.33 of its length and 0.45 of its width from the middle
    let fy0 = gy;
    const L = car.spec.length * 0.33, B = car.spec.width * 0.45, cy = Math.cos(yaw), sy = Math.sin(yaw);
    for (let k = 0; k < 4; k++) {
      const a = k & 1 ? L : -L, b = k & 2 ? B : -B;
      _p.set(_c.x + a * cy - b * sy, low, _c.z + a * sy + b * cy).project(cam);
      fy0 = Math.max(fy0, (1 - _p.y) * 0.5 * H);
    }
    const sun = lights && lights.sun, hemi = lights && lights.hemi;
    const pr = renderer.getPixelRatio() || 1;
    const auto = renderer.shadowMap.autoUpdate, sct = renderer.getScissorTest(), bg = scene.background, alpha = renderer.getClearAlpha();
    renderer.getViewport(vp);
    renderer.getScissor(sci);
    renderer.getClearColor(keepClear);
    if (sun) {
      keep.pos.copy(sun.position); keep.tgt.copy(sun.target.position); keep.col.copy(sun.color); keep.i = sun.intensity;
      sun.target.position.set(0, 0, 0);
      sun.target.updateMatrixWorld();
      sun.position.copy(KEY_DIR).multiplyScalar(100);
      sun.color.setRGB(1, 0.95, 0.9);
      sun.intensity = KEY_I;
    }
    if (hemi) {
      keep.hi = hemi.intensity; keep.hc.copy(hemi.color); keep.hg.copy(hemi.groundColor);
      hemi.intensity = FILL_I;
      hemi.color.setRGB(0.9, 0.92, 1);
      hemi.groundColor.setRGB(0.4, 0.3, 0.46);
    }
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
      finish(ctx, W, H, gy, fy0);
      drawn++;
    } finally {
      if (sun) {
        sun.position.copy(keep.pos); sun.target.position.copy(keep.tgt); sun.target.updateMatrixWorld();
        sun.color.copy(keep.col); sun.intensity = keep.i;
      }
      if (hemi) { hemi.intensity = keep.hi; hemi.color.copy(keep.hc); hemi.groundColor.copy(keep.hg); }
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
      mirror.dispose();
      if (lights) for (const k of ['hemi', 'sun']) if (lights[k]) lights[k].layers.disable(THUMB_LAYER);
    },
  };
}
