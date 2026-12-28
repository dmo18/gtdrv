// Gameplay test lab page (scripts/vehicle-lab/gameplay.mjs): the real game
// (src/main.js) plus a small window.__lab API that clears the street, parks
// chosen cars by spec ID, forces their detail level, fixes the camera and
// reports what is drawn. Built only by the lab into its own folder; never
// part of the production bundle.
import '../../src/main.js';
import * as THREE from 'three';
import { createVehicle } from '../../src/entities/vehicle.js';
import { updateVehicleMesh, setVehicleNearLevel, setVehicleLod, labEntry, modelKey, LAB_STATS } from '../../src/render/vehiclemesh.js';
import { authoredParts, loadAuthored } from '../../src/render/authored.js';
import { isFleetModel } from '../../src/render/carbody.js';
import { createBoat } from '../../src/entities/boat.js';
import { createAircraft } from '../../src/entities/aircraft.js';
import { findRespawnSpot } from '../../src/core/respawn.js';
import { LAB_CRAFT } from '../../src/render/labcraft.js';
import { horizonLife } from '../../src/world/beachlife.js';
import { loadCrafts, setCraftsOff } from '../../src/render/craftmodels.js';

const G = () => window.__rw;
const cars = [];
let view = null, force = 'auto', heroAll = false;

function clearStreet() {
  const g = G();
  if (g.player.vehicle && !cars.includes(g.player.vehicle)) {
    const v = g.player.vehicle;
    v.vx = v.vz = 0; v.speed = 0; v.driver = null;
    g.player.vehicle = null;
    g.setPlayerMode('foot');
  }
  for (const v of [...g.vehicles]) if (!cars.includes(v)) g.removeVehicle(v);
  if (g.peds && g.peds.slots) for (const s of g.peds.slots) { s.ped.active = false; if (s.mesh) s.mesh.visible = false; }
  // People (skinned figures, the player's walker too) and the far crowd.
  for (const o of g.scene.children) {
    if (o.isGroup && o.children.some((c) => c.isBone)) o.visible = false;
    if (o.isInstancedMesh && o.geometry.type === 'SphereGeometry') o.visible = false;
  }
}

// Detail levels: near = the hero slot (full model), mid0 = the near level
// past the hero slot, medium = L1, distant = L2; auto = the game's choice.
function applyForce() {
  for (const v of cars) {
    const m = v.mesh, ud = m.userData;
    if (force === 'auto') continue;
    ud.fadeOk = false;
    ud.heroNear = force === 'near' || heroAll;
    // graphics.js keeps a parked reward car off the hero level unless it is the
    // featured one; at the hero level every lab car counts as featured.
    if (heroAll) v.parked = false;
    v.lodFar = force === 'distant';
    setVehicleLod(m, v.lodFar);
    setVehicleNearLevel(m, force === 'medium' ? 1 : 0);
    v.meshDirty = true;
    updateVehicleMesh(m, v, 1, G().time);
  }
  // The ground shadow follows the level drawn (in the game the level is chosen before it).
  const fx = G().effects;
  if (force !== 'auto' && fx && fx.refreshShadows) fx.refreshShadows();
}

function hookRender() {
  const g = G();
  const prev = g.renderFrame;
  g.renderFrame = (dt) => {
    clearStreet();
    if (view) {
      const c = g.camera;
      c.position.set(view.x, view.y, view.z);
      c.up.set(0, 1, 0);
      c.lookAt(view.tx, view.ty, view.tz);
      if (view.fov && c.fov !== view.fov) { c.fov = view.fov; c.updateProjectionMatrix(); }
      c.updateMatrixWorld(true);
    }
    applyForce();
    if (prev) prev(dt); else g.renderer.render(g.scene, g.camera);
  };
}

// Size of the body slot drawn at this level, in the car's own frame (x length,
// roof top above the ground, z width), for the detail-transition check in audit.mjs
// (the top, not the extent: some levels merge the wheels into the body).
const extent = new THREE.Box3(), inverse = new THREE.Matrix4(), local = new THREE.Matrix4();
function sizeOf(car, slot) {
  if (!slot || !slot.geometry) return null;
  car.updateMatrixWorld(true);
  if (!slot.geometry.boundingBox) slot.geometry.computeBoundingBox();
  extent.copy(slot.geometry.boundingBox).applyMatrix4(local.multiplyMatrices(inverse.copy(car.matrixWorld).invert(), slot.matrixWorld));
  return [extent.max.x - extent.min.x, extent.max.y, extent.max.z - extent.min.z].map((v) => Math.round(v * 1000) / 1000);
}

function report() {
  const out = [];
  for (const v of cars) {
    const ud = v.mesh.userData;
    const lvl = ud.lodFar ? 'distant' : ud.nearLevel === 1 ? 'medium' : ud.heroOn ? 'near-full' : 'near';
    const shown = [];
    v.mesh.traverseVisible((o) => {
      if (!o.isMesh || !o.geometry || !o.geometry.index) return;
      const n = o.isInstancedMesh ? o.count : 1;
      shown.push({ tris: (o.geometry.index.count / 3) * n, mat: o.material.type, cls: !!o.geometry.attributes.aCls });
    });
    const parts = authoredParts(modelKey(v.spec));
    const lab = labEntry(v.spec);
    // Which geometry the body slot holds: the generated model (or its reduction) or the procedural donor.
    const slot = lvl === 'distant' ? ud.far : lvl === 'medium' ? ud.bodyMid : ud.body, body = slot.geometry;
    const source = parts && body === parts.body ? 'generated-full' : lab && (body === lab.near || body === lab.mid || body === lab.low || body === lab.far) ? 'generated-lod' : 'procedural';
    out.push({ id: v.spec.id, level: lvl, source, heroOn: !!ud.heroOn, tris: shown.reduce((s, x) => s + x.tris, 0), draws: shown.length, size: sizeOf(v.mesh, slot), materials: [...new Set(shown.map((x) => x.mat))] });
  }
  return out;
}

window.__lab = {
  // Horizon ships with the shore point in front of each (gameplay.mjs --horizon).
  horizon: () => { const c = G().city, S = c && c.beachStrip; return S ? horizonLife(c).filter((it) => it.k === 'ship').map((it) => ({ ...it, shore: S.shoreX(Math.max(S.z0, Math.min(S.z1, it.z))) })) : []; },
  ready: () => !!(G() && G().loop && G().loop.running),
  start() {
    const g = G();
    g.loop.stop();
    // The start car stands on the street: the lab parks its cars there.
    const v = g.player.vehicle;
    const at = v ? { x: v.x, z: v.z, heading: v.heading } : { x: g.player.x, z: g.player.z, heading: 0 };
    hookRender();
    clearStreet();
    const canvas = g.renderer.domElement;
    for (const el of document.body.children) if (el !== canvas && !el.contains(canvas)) el.style.visibility = 'hidden';
    return at;
  },
  // Run the clock to an hour (the sky and lamps apply in the frame steps).
  hour(h) {
    const g = G();
    g.daynight.setHour(h);
    for (let i = 0; i < 4; i++) { g.step(1 / 60); clearStreet(); }
  },
  // True once a parked car's model and its reductions are ready (no drawing).
  // A car outside the fleet kit (the reward cars) has no reductions: its hero model is enough.
  modelReady(i = 0) { const v = cars[i]; return !!(v && (labEntry(v.spec) || (!isFleetModel(v.spec) && authoredParts(modelKey(v.spec))))); },
  // Park cars: [{ id, x, z, heading, color }]. Replaces the current set.
  place(list) {
    const g = G();
    for (const v of cars.splice(0)) g.removeVehicle(v);
    for (const it of list) {
      const v = createVehicle(it.id, it.x, it.z, it.heading || 0);
      // Reward cars outside the fleet kit draw their hero model only once it is loaded.
      if (!isFleetModel(v.spec)) loadAuthored(modelKey(v.spec));
      if (it.color != null) v.color = it.color;
      v.parked = true;
      cars.push(g.addVehicle(v));
    }
    return cars.length;
  },
  // Get in the first car, (keys held by the caller) step `n` frames, get out.
  enter() {
    const g = G(), v = cars[0];
    v.parked = false;
    g.enterVehicle(v);
    return g.player.vehicle === v;
  },
  drive(n) {
    const g = G(), v = cars[0], ud = v.mesh.userData;
    const x0 = v.x, z0 = v.z, w0 = Array.from(ud.wheelMatrix.array.slice(0, 16));
    for (let i = 0; i < n; i++) g.step(1 / 60);
    g.draw(1, 1 / 60);
    const w1 = Array.from(ud.wheelMatrix.array.slice(0, 16));
    return {
      moved: Math.hypot(v.x - x0, v.z - z0), speed: v.speed, hero: !!ud.heroOn, own: !!ud.own,
      wheelsTurned: w0.some((a, i) => Math.abs(a - w1[i]) > 1e-3), bar: !!ud.bar, siren: !!v.spec.siren,
      head: ud.headState, finite: Number.isFinite(v.x) && Number.isFinite(v.heading),
    };
  },
  // State after n more frames with the keys the caller holds.
  steps(n, siren = false) {
    const g = G(), v = cars[0], ud = v.mesh.userData, o = cars[1];
    if (siren) v.siren = true;
    for (let i = 0; i < n; i++) g.step(1 / 60);
    g.draw(1, 1 / 60);
    return { x: v.x, z: v.z, heading: v.heading, speed: v.speed, health: v.health, brake: !!ud.brakeOn, reverse: !!ud.reverseOn,
      head: ud.headState, siren: !!ud.sirenOn, hero: !!ud.heroOn, otherMoved: o ? Math.hypot(o.x - o.px0, o.z - o.pz0) : 0, otherHealth: o ? o.health : null };
  },
  markOthers() { for (const v of cars) { v.px0 = v.x; v.pz0 = v.z; } },
  exit() {
    const g = G();
    g.exitVehicle();
    for (let i = 0; i < 60; i++) g.step(1 / 60);
    return !g.player.vehicle;
  },
  // Generated crafts (boats, aircraft, bikes): place one by spec on water or a
  // road near the start, generated or (off) the game's own; returns where.
  crafts: () => Object.values(LAB_CRAFT).map((c) => ({ spec: c.spec, kind: c.kind, label: c.label })),
  async placeCraft(c, generated, near, keep = false) {
    const g = G();
    await loadCrafts();
    setCraftsOff(!generated);
    if (!keep) for (const v of cars.splice(0)) g.removeVehicle(v);
    const out = { ok: false, x: 0, z: 0, heading: 0 };
    findRespawnSpot(g.city, g.world.collision, near.x, near.z, c.kind === 'boat' ? 'boat' : 'car', out, 900);
    const x = out.ok ? out.x : near.x, z = out.ok ? out.z : near.z, h = out.heading || 0;
    const v = c.kind === 'boat' ? createBoat(c.spec, x, z, h) : c.kind === 'plane' || c.kind === 'heli' ? createAircraft(c.spec, x, z, h) : createVehicle(c.spec, x, z, h);
    v.parked = true;
    cars.push(g.addVehicle(v));
    setCraftsOff(false);
    const ud = v.mesh.userData;
    let len = 4;
    if (ud.body && ud.body.geometry) { ud.body.geometry.computeBoundingSphere(); len = ud.body.geometry.boundingSphere.radius * 2; }
    return { x, z, heading: h, len, generated: !!(ud.body && ud.body.geometry.userData.generated) };
  },
  level(f, all = false) { force = f; heroAll = all; },
  camera(v) { view = v; },
  // A few frames with time passing so level cross-fades finish (render only; no simulation step).
  draw() { for (let i = 0; i < 3; i++) G().draw(1, 0.25); return report(); },
  stats() {
    const i = G().renderer.info.render;
    const m = performance.memory;
    return { calls: i.calls, tris: i.triangles, lodBuilt: LAB_STATS.built, lodMs: Math.round(LAB_STATS.ms), heapMB: m ? Math.round(m.usedJSHeapSize / 1048576) : null, bootMs: window.__rwStartMs || null };
  },
};
