// Visual regression capture page (scripts/visual-regress/capture.mjs): the
// vehicle review page (the real game, window.__lab and window.__review: parked
// vehicles, forced detail levels, fixed cameras, the neutral studio) plus
// window.__vr: a held world state for the street, cockpit, on-foot, HUD and
// menu scenes, screen zones (what each part of a picture is) and canary
// defects that prove the comparison catches them. Built only into the
// capture folder; never part of the production bundle.
import '../vehicle-review/review-entry.js';
import * as THREE from 'three';
import { vehicleModelsPending, vehicleModelsIdle, requestVehicleModel } from '../../src/render/vehiclemesh.js';
import { VEHICLE_SPECS } from '../../src/entities/vehicle.js';

const G = () => window.__rw;
const v3 = new THREE.Vector3();
let defect = null;

// Fixed steps with their draws (the camera, HUD and touch controls move in
// the draw). Only the last two draws reach the GPU: queued software-GL frames
// otherwise pile up behind the screenshot (a 2-core runner at Normal took
// over 120 s to work off 90 street frames).
let skipRender = false;
function tick(n) {
  const g = G();
  try {
    for (let i = 0; i < n; i++) {
      skipRender = i < n - 2;
      hold();
      if (g.touch && g.touch.update) g.touch.update(1 / 60);
      g.step(1 / 60);
      if (g.hud && g.hud.tick) g.hud.tick(1 / 60);
      g.draw(1, 1 / 60);
    }
  } finally {
    skipRender = false;
  }
  const s = g.cityMesh && g.cityMesh.userData.stream;
  if (s && s.flush) s.flush(g.camera);
}
// Every draw goes through here (installed by hold()): skipped while settling,
// and without the passers-by.
function wrapRender() {
  const r = G().renderer;
  if (r.__vrWrapped) return;
  const real = r.render;
  r.render = function (scene, camera) {
    if (skipRender) return undefined;
    hidePeople();
    return real.call(this, scene, camera);
  };
  r.__vrWrapped = true;
}
// Passers-by walk and animate on a schedule that a slow runner does not keep
// (two High captures on GitHub differed by one walking figure): the street
// scenes leave them out. The player's own character stays (on foot, cockpit).
// The sky reflection map is redrawn a slice a frame as the hour moves
// (render/envslice.js): how far it got depends on how many frames were drawn.
// Every picture redraws it whole first.
function envNow() {
  const gr = G().graphics;
  if (gr && gr.refreshEnvironment) gr.refreshEnvironment();
  // The cars take the map every 16th frame (effects.js updateEnv): now.
  // The review studio puts its room map on the scene only as a draw starts
  // (review-entry.js studio): put it there first, or the cars keep their
  // own sky map over it in one run and not the next (Low studio scenes).
  const sc = G().scene;
  if (sc && sc.onBeforeRender) sc.onBeforeRender();
  const fx = G().effects;
  if (fx && fx.refreshEnv) fx.refreshEnv();
}
function hidePeople() {
  const p = G().peds;
  if (p && p.slots) for (const s of p.slots) if (s.mesh) s.mesh.visible = false;
}
// Wait for the GPU to finish the frame before the screenshot is taken.
function finish() {
  const gl = G().renderer.getContext();
  if (gl && gl.finish) gl.finish();
}

// A car drawn before its model arrived keeps its stand-in body for good
// (vehiclemesh.js fallbackShown: no pop in play), so how fast a runner loaded
// the model decided which body a picture showed (two High captures of one
// build differed by a whole car). The capture loads every traffic model
// first (preload) and lifts that lock at the start of each scene, so the
// scene's own steps bring every car in on its model. (Lifted after the steps
// instead, a car took its model in the last draws, half dissolved in.)
// The hero level of the nearest traffic (graphics.js heroNear) keeps a
// little hysteresis from frame to frame, and the frames drawn while the game
// loaded depend on the runner: a traffic car 30 m ahead took the hero model
// in one High run and not in the other (street-day). Each scene starts from
// no hero traffic, so its own steps choose.
function unlock() {
  for (const v of G().vehicles) {
    const ud = v.mesh && v.mesh.userData;
    if (!ud || (!ud.fallbackShown && ud.heroNear !== true)) continue;
    ud.fallbackShown = false;
    ud.heroNear = false;
    v.meshDirty = true;
  }
  if (G().parkedCars && G().parkedCars.showOwnModels) G().parkedCars.showOwnModels(); // the drawn ones too
}

// The player's car stands on its start spot (every step: nothing drifts).
function hold() {
  const c = window.__vrCar, at = window.__vrAt;
  if (!c || !at || c.removed) return;
  c.x = c.px = at.x; c.z = c.pz = at.z; c.heading = c.pheading = at.h; c.vx = c.vz = c.speed = 0;
  if (c.controls) { c.controls.throttle = 0; c.controls.brake = 1; }
}

// Screen box (CSS px) of a world-space box seen by the current camera, or null
// when it is behind the camera or off screen.
function screenBox(min, max, m) {
  const g = G(), cam = g.camera, c = g.renderer.domElement.getBoundingClientRect();
  cam.updateMatrixWorld(true);
  const r = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < 8; i++) {
    v3.set(i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]);
    if (m) v3.applyMatrix4(m);
    v3.project(cam);
    if (v3.z > 1) return null;
    r[0] = Math.min(r[0], v3.x); r[1] = Math.max(r[1], v3.x); r[2] = Math.min(r[2], v3.y); r[3] = Math.max(r[3], v3.y);
  }
  const x0 = Math.max(0, ((r[0] + 1) / 2) * c.width), x1 = Math.min(c.width, ((r[1] + 1) / 2) * c.width);
  const y0 = Math.max(0, ((1 - r[3]) / 2) * c.height), y1 = Math.min(c.height, ((1 - r[2]) / 2) * c.height);
  if (x1 - x0 < 1 || y1 - y0 < 1) return null;
  return { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0) };
}

const mtx = new THREE.Matrix4(), pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3();
// Zones of a vehicle: its whole box and each wheel (from the wheel instances).
function vehicleZones(v, name) {
  const out = [];
  if (!v || !v.mesh) return out;
  const root = v.mesh, ud = root.userData;
  root.updateMatrixWorld(true);
  const b = window.__review.box && G().vehicles[0] === v ? window.__review.box() : null;
  if (b) {
    const z = screenBox(b.min, b.max, mtx.fromArray(b.m));
    if (z) out.push({ name, part: 'body', ...z });
  }
  const w = ud.wheelLevels && ud.wheelLevels.find((x) => x.visible !== false) || (ud.wheelLevels || [])[0];
  if (w && w.isInstancedMesh) {
    w.updateMatrixWorld(true);
    const r = (v.spec && v.spec.wheelRadius) || 0.36;
    for (let i = 0; i < Math.min(w.count, 8); i++) {
      w.getMatrixAt(i, mtx);
      mtx.premultiply(w.matrixWorld).decompose(pos, quat, scl);
      const k = r * 1.25;
      const z = screenBox([pos.x - k, pos.y - k, pos.z - k], [pos.x + k, pos.y + k, pos.z + k], null);
      if (z) out.push({ name: `${name} wheel ${i + 1}`, part: 'wheel', ...z });
    }
  }
  return out;
}

// Zones of the interface: every visible control and panel with a name.
function uiZones() {
  const out = [];
  const name = (e) => (e.dataset.role || e.getAttribute('aria-label') || e.id || (e.textContent || '').trim() || e.className || e.tagName).replace(/\s+/g, ' ').trim().slice(0, 40);
  for (const e of document.querySelectorAll('button, [role=button], [data-role], canvas.rw-minimap, .rw-minimap, [class*="speed"], [class*="fuel"], [class*="points"]')) {
    if (e === G().renderer.domElement) continue;
    const cs = getComputedStyle(e);
    if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
    const r = e.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight) continue;
    out.push({ name: name(e), part: 'ui', x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) });
  }
  return out.slice(0, 80);
}

// Canary defects (--defect): what the comparison must catch.
const mats = (m) => (Array.isArray(m) ? m : m ? [m] : []);
function applyDefect() {
  const g = G();
  if (!defect) return;
  for (const v of g.vehicles) {
    const ud = v.mesh && v.mesh.userData;
    if (!ud) continue;
    if (defect === 'paint' && !v.__vrPainted && g.kinds && g.kinds.car && g.kinds.car.createMesh && v.kind === 'car') {
      // As a garage repaint does: a new body in a wrong color.
      v.__vrPainted = true;
      v.color = 0x2fbf3a;
      g.scene.remove(v.mesh);
      if (g.kinds.car.releaseMesh) g.kinds.car.releaseMesh(v.mesh);
      v.mesh = g.kinds.car.createMesh(v.spec, v.color);
      g.scene.add(v.mesh);
      v.meshDirty = true;
    }
    if (defect === 'wheels') for (const w of ud.wheelLevels || []) for (const m of mats(w.material)) m.visible = false;
    if (defect === 'geometry') {
      // A body part goes missing: the first non-instanced part after the body.
      let n = 0;
      v.mesh.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o !== ud.body && n++ === 1) o.visible = false; });
    }
  }
  if (defect === 'hud') {
    // A control knocked out of place (the first visible one of a fair size).
    const b = [...document.querySelectorAll('#ui button, #ui [role=button]')].find((e) => { const r = e.getBoundingClientRect(); return r.width > 30 && r.height > 30 && getComputedStyle(e).visibility !== 'hidden'; });
    if (b) b.style.transform = 'translate(36px, -24px)';
  }
}

let poseAt = null;
function setPose() {
  const v = G().vehicles[0], at = poseAt;
  if (!v || !at) return;
  v.x = v.px = at.x; v.z = v.pz = at.z; v.heading = v.pheading = at.heading;
  v.y = v.py = v.vy = 0; v.vx = v.vz = v.speed = 0;
  v.roll = v.pitch = v.rollV = v.pitchV = v.suspension = 0;
  v.meshDirty = true;
}

window.__vr = {
  // The world held still: loop stopped, fixed clock, weather and hour, the
  // automatic quality governor off, the streets streamed in around the camera.
  hold() {
    const g = G();
    g.loop.stop();
    window.__vrFrozen = false; // capture.mjs: the world paused until now
    wrapRender();
    if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; if (g.resize) g.resize(); }
    for (const k of ['car', 'foot', 'boat', 'plane', 'heli', 'first']) g.progress.medals['hint_' + k] = 'bronze';
    g.__vrGas = g.__vrGas || (g.input.addSource ? g.input.addSource({ steer: 0, throttle: 0, brake: 1 }) : null);
    return { quality: g.quality, tier: g.quality < 1 ? 'low' : g.quality > 1 ? 'high' : 'normal' };
  },
  // A world scene: hour, weather, camera view, on foot or in the car.
  world(sc) {
    const g = G();
    unlock();
    if (g.menu && g.menu.isOpen && g.menu.isOpen()) g.menu.close();
    g.paused = false;
    const v = g.player.vehicle || window.__vrCar;
    if (v) window.__vrCar = v;
    if (sc.foot && g.player.vehicle) g.exitVehicle();
    if (!sc.foot && !g.player.vehicle && window.__vrCar) g.enterVehicle(window.__vrCar);
    // The car back on its start spot, standing, every scene.
    const c = window.__vrCar;
    const sp = g.city && g.city.spawn;
    window.__vrAt = window.__vrAt || (sp ? { x: sp.x, z: sp.z, h: sp.heading } : { x: c.x, z: c.z, h: c.heading });
    hold();
    if (sc.foot) { const w = g.player.walker; w.heading = w.pheading = window.__vrAt.h + Math.PI; w.vx = w.vz = 0; }
    g.daynight.setWeather(sc.weather || 'clear', true);
    g.daynight.setHour(sc.hour - 0.02);
    g.daynight.setHour(sc.hour);
    g.time = 600;
    applyDefect();
    // The view after the mode change (on foot has its own views).
    tick(10);
    if (g.chase && g.chase.setView) g.chase.setView(sc.view || 'Chase');
    // A camera cut: no history from the scene before (subsets match full runs).
    if (g.snapCam) g.snapCam();
    tick(sc.steps || 80);
    applyDefect();
    envNow();
    g.draw(1, 0);
    if (sc.menu) {
      g.menu.open(sc.menu === 'hub' ? undefined : sc.menu);
      g.paused = true;
      for (let i = 0; i < 20; i++) if (g.hud && g.hud.tick) g.hud.tick(1 / 60);
      g.draw(1, 0);
    }
    finish();
    const zones = sc.hud || sc.menu ? uiZones() : [];
    if (!sc.foot) zones.push(...vehicleZones(c, 'player car'));
    return { zones, view: g.chase && g.chase.getView ? g.chase.getView() : null, hour: g.daynight.hour !== undefined ? g.daynight.hour : sc.hour };
  },
  // The HUD and menus on or off over the picture.
  ui(on) {
    const canvas = G().renderer.domElement;
    for (const el of document.body.children) if (el !== canvas && !el.contains(canvas)) el.style.visibility = on ? '' : 'hidden';
  },
  // Vehicle scenes show their subject alone: the bay and curb cars (drawn
  // scenery, not vehicles) go too; which of them draws a full body changed
  // between two runs of the same build.
  isolate() {
    const o = G().scene.getObjectByName('lotcars');
    if (o) o.visible = false;
  },
  // Background work done: the scene's objects and the geometries and
  // materials they hold, compared between two polls. Worker-built traffic
  // models, generated vehicle models and their reductions arrive on their
  // own time. Read without drawing: the number of draws must not depend on
  // how long loading took (state that advances per draw would follow it).
  footprint() {
    let n = 0, geo = 0, mat = 0;
    G().scene.traverse((o) => {
      n++;
      if (o.geometry) geo = (geo * 31 + o.geometry.id) % 1000000007;
      if (o.material && !Array.isArray(o.material)) mat = (mat * 31 + o.material.id) % 1000000007;
    });
    return `${n}/${geo}/${mat}`;
  },
  // The parked subject's pose fixed before every draw: no settling bounce
  // or suspension left from the steps before (the camera is fitted to it).
  pose(at) {
    const g = G();
    poseAt = at;
    if (!g.__vrPoseHook) {
      g.__vrPoseHook = true;
      const prev = g.renderFrame;
      g.renderFrame = (dt) => { setPose(); prev(dt); };
    }
    setPose();
  },
  modelsPending: () => vehicleModelsPending(),
  // Every traffic model asked for, resolved when all are in.
  preload() {
    for (const id of Object.keys(VEHICLE_SPECS)) requestVehicleModel(VEHICLE_SPECS[id]);
    return vehicleModelsIdle();
  },
  modelsIdle: () => vehicleModelsIdle(),
  zones: () => vehicleZones(G().vehicles[0], 'vehicle'),
  finish,
  envNow,
  defect(k) { defect = k || null; },
  applyDefect,
  // The subject's paint: its spec's first color (placed with it), not the
  // draw of a random generator whose state depends on the scenes before.
  paintOf: () => { const v = G().vehicles[0]; return v && v.spec && Array.isArray(v.spec.colors) && v.spec.colors.length ? v.spec.colors[0] : null; },
};
