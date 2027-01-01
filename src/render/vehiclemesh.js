// Car meshes. Each spec's geometry is built once and shared by every car
// of that spec: a body (paint, trim, cabin and details merged into one
// geometry), the glass (tinted, see-through, with the contact shadow in
// the same draw), the lamps (head and tail in one mesh) and one wheel.
// Paint materials are shared by color. Near and mid model: 4 draw calls
// (body, glass, lamps, the four wheels instanced), +1 for a police light
// bar. Far model: one call.
// Origin is the ground center of the car; the car points along local +x.
//
// Hierarchy: group (position, yaw) -> rig (body pitch / roll) -> body,
// glass, lamps, far, bar; group -> wheels (one instanced mesh per LOD
// level, the four instance matrices carry steer, spin and travel). Wheels
// stay planted while the body leans over them.
import * as THREE from 'three';
import { angleDiff } from '../core/rng.js';
import { shownY } from '../core/camfollow.js';
import { spinCap, drawnSpinStep } from '../core/wheelspin.js';
const SPIN_TURN = Math.PI * 2;
import { paintCode } from '../core/custom.js';
import { buildCar, buildWheel, wheelLayout, wheelStyle, isFleetModel } from './carbody.js';

// Draw order of the car glass among the see-through things (0.13.9): after
// the rain, the lamp glows and the wet-road streaks (daynight.js
// BEHIND_GLASS), so those seen through a window are tinted by it instead of
// drawn over it; the sky's clouds go first of all (SKY_ORDER).
export const GLASS_ORDER = 1;
import { seatsBehindDriver } from './carinterior.js';
import { decodeLevels } from './lodpack.js';
import { loadAuthored, fetchAuthored, hasAuthored, authoredParts, authoredVersion, withShadow, crumpleLamps } from './authored.js';
import { craftFor, graftCraft, craftFar } from './craftmodels.js';
import { LAB_FLEET } from '../entities/labfleet.js';
import { reduceFleet } from './lablod.js';
import { CLS, shellPaint, paintMaterial, ownPaintMaterial, releaseMaterial, farMaterial, wheelMaterial, lampMaterial, carGlassMaterial, LAMP, fadeMaterial, fadeBase, FADE_STEPS } from './vehiclemats.js';
import { brakeLit } from '../core/brakelight.js';
import { splitCaliper } from './calipersplit.js';

import { specEntry, hasEntry, modelKey, fleetShell, FLEET_NEAR_FIT, FLEET_TRIM, entryPack, adoptEntry, withTire } from './carentry.js';
export { modelKey, fleetShell, FLEET_NEAR_FIT, FLEET_TRIM, entryPack, adoptEntry };

// Underbody light (spec.glow): a soft additive pool of color on the road
// under the car. One shared texture and material per color.
const glowMats = new Map(), glowGeos = new Map();
function underglow(spec) {
  let m = glowMats.get(spec.glow);
  if (!m) {
    const n = 32, d = new Uint8Array(n * n * 4);
    const c = new THREE.Color(spec.glow);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const r = Math.hypot((x + 0.5) / n - 0.5, (y + 0.5) / n - 0.5) * 2;
        const a = Math.max(0, 1 - r) ** 1.6;
        const o = (y * n + x) * 4;
        d[o] = c.r * 255 * a; d[o + 1] = c.g * 255 * a; d[o + 2] = c.b * 255 * a; d[o + 3] = 255;
      }
    }
    const tex = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
    tex.needsUpdate = true;
    // Double sided in one pass and tone mapped like the rotor disc (render/hullkit.js
    // discMaterial), so the pool shares that program instead of compiling one
    // more the first time a glowing car is in view (the street's 58).
    m = new THREE.MeshBasicMaterial({ map: tex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    glowMats.set(spec.glow, m);
  }
  // One plane a model, shared (a plane a car was never freed: one geometry more each time the car was made).
  let g = glowGeos.get(spec.id);
  if (!g) glowGeos.set(spec.id, g = new THREE.PlaneGeometry(spec.length * 1.15, spec.width * 1.3));
  const mesh = new THREE.Mesh(g, m);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.05;
  mesh.renderOrder = 2;
  return mesh;
}

let barGeo = null;
function lightBarGeometry() {
  if (barGeo) return barGeo;
  const parts = [];
  // Two lamp blocks (u picks red / blue cell) on a dark base.
  const mk = (sx, sy, sz, x, y, z, u) => {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    g.translate(x, y, z);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u, 0.5);
    parts.push(g);
  };
  // Strip cells (u = (cell + 0.5) / 8): 0 red, 1 blue, 2 white, 3 base.
  mk(0.24, 0.08, 0.52, 0, 0.075, 0.28, 0.5 / 8);
  mk(0.24, 0.08, 0.52, 0, 0.075, -0.28, 1.5 / 8);
  mk(0.28, 0.045, 1.16, 0, 0.022, 0, 3.5 / 8);
  mk(0.2, 0.06, 0.05, 0, 0.075, 0, 2.5 / 8);
  const pos = [], nor = [], uvs = [], idx = [];
  let base = 0;
  for (const g of parts) {
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    uvs.push(...g.attributes.uv.array);
    for (const i of g.index.array) idx.push(base + i);
    base += g.attributes.position.count;
    g.dispose();
  }
  barGeo = new THREE.BufferGeometry();
  barGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  barGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  barGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  barGeo.setIndex(idx);
  return barGeo;
}

// Build the given specs' bodies in a worker, one at a time, each adopted
// in its own task. Without a worker nothing is built ahead (each car is
// then built when first drawn, as before the title prebuild).
export function prebuildInWorker(specs) {
  if (typeof Worker === 'undefined') return;
  const list = specs.filter((s) => s && s.body !== 'bike' && !hasEntry(s));
  if (!list.length) return;
  let w;
  try {
    w = new Worker(new URL('./carworker.js', import.meta.url), { type: 'module' });
  } catch {
    return;
  }
  let cur = null;
  const next = () => {
    while (list.length && hasEntry(list[0])) list.shift();
    cur = list.shift();
    if (!cur) { w.terminate(); return; }
    w.postMessage({ carSpec: cur.id });
  };
  w.onmessage = ({ data }) => {
    try {
      if (data && cur) adoptEntry(cur, data);
    } catch {
      /* built when first drawn instead */
    }
    next();
  };
  w.onerror = w.onmessageerror = () => w.terminate();
  next();
}

// ---- the hero level: the player's own car ------------------------------------------
// On Normal and High the car the player drives swaps its near body for the
// hero build (carbody.js buildCar `hero`: about twice the stations, ten
// side sections, twenty-segment arches) and finer wheels (32-segment tire,
// 20 for the rim). One car on screen, under the chase camera all game:
// about 3,000 more body triangles and 1,500 more in the wheels (a Blender
// model: its full mesh, about 14,600 more than its reduced copy). The
// player's own car takes it on Low too (updateVehicleMesh); traffic on Low
// keeps the traffic model. Built once per spec, on first entry.
const heroCache = new Map();
let heroOk = false;
export function setHeroDetail(on) {
  heroOk = !!on;
}
export function heroEntry(spec) {
  const key = modelKey(spec);
  let h = heroCache.get(key);
  const model = authoredParts(key);
  if (h && (h.authored || !model)) return h;
  if (model) {
    const e = specEntry(spec);
    crumpleLamps(model.lamps, spec.length / 2);
    seatsBehindDriver(spec, model);
    h = { body: model.body, glass: withShadow(model.glass, e.glass), lamps: model.lamps, wheel: withTire(model.wheel), authored: true };
  } else {
    const { wr, tw } = wheelLayout(spec);
    const ws = wheelStyle(spec);
    const e = specEntry(spec);
    h = {
      body: buildCar(spec, true, false, 0, true).body,
      glass: e.glass, lamps: e.lamps,
      wheel: withTire(buildWheel(wr, tw, ws.spokes, ws.rim, ws.kind, false, 20, 0, 32)),
      authored: false,
    };
  }
  heroCache.set(key, h);
  return h;
}
// Generated (Asset Lab) cars: their own model at every level once it has
// loaded. The full model is the hero level (the same slots as any car); past
// the hero slot the near level is a reduced copy (lablod.js) with the model's
// lamps and wheels, and L1 / L2 are one-draw reductions, wheels included.
// Without these a lab car showed its donor's procedural body except in the
// one hero slot (graphics.js heroNear).
const labCache = new Map();
function labGeometry(m) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3));
  g.setAttribute('color', new THREE.BufferAttribute(m.color, 3));
  g.setAttribute('aCls', new THREE.BufferAttribute(m.cls, 1));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((m.position.length / 3) * 2), 2));
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}
// A reduced level without its glass triangles (class CLS_GLASS on all three
// corners); the vertices stay (unreferenced), the index shrinks.
const CLS_GLASS = CLS.GLASS;
export function withoutGlass(m) {
  const I = m.index, K = m.cls, keep = [];
  for (let t = 0; t < I.length; t += 3) {
    if (K[I[t]] === CLS_GLASS && K[I[t + 1]] === CLS_GLASS && K[I[t + 2]] === CLS_GLASS) continue;
    keep.push(I[t], I[t + 1], I[t + 2]);
  }
  return { ...m, index: I instanceof Uint32Array ? Uint32Array.from(keep) : Uint16Array.from(keep) };
}
// The reduction averages vertex colors across the window edges, so the
// one-draw levels' glass came out pale (light blue-gray windows that went
// dark as the car came near: glitch-lab levels). Their glass vertices take
// the model glass's own mean color again.
export function glassTint(m, glass) {
  const K = glass.attributes.aCls.array, C = glass.attributes.color.array;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < K.length; i++) if (K[i] === CLS_GLASS) { r += C[i * 3]; g += C[i * 3 + 1]; b += C[i * 3 + 2]; n++; }
  if (!n) return m;
  const col = Float32Array.from(m.color);
  for (let i = 0; i < m.cls.length; i++) if (m.cls[i] === CLS_GLASS) { col[i * 3] = r / n; col[i * 3 + 1] = g / n; col[i * 3 + 2] = b / n; }
  return { ...m, color: col };
}
function labPart(g, extra) {
  const a = g.attributes;
  return { position: a.position.array, normal: a.normal.array, color: a.color.array, cls: a.aCls.array, index: g.index.array, ...extra };
}
function reductionInput(spec, model) {
  seatsBehindDriver(spec, model); // before the levels copy the body
  const { ax, az, wr } = wheelLayout(spec);
  const at = [{ x: ax, y: wr, z: az }, { x: -ax, y: wr, z: az },
    { x: ax, y: wr, z: -az, flip: true }, { x: -ax, y: wr, z: -az, flip: true }];
  return { body: labPart(model.body), glass: labPart(model.glass),
    lamps: labPart(model.lamps, { lamps: true }), wheel: labPart(model.wheel), at };
}

// Load one requested model at a time. The worker builds all distance
// levels together so the animation thread never runs the reductions.
// A slow phone can take longer than one attempt allows (Play Lab, Android
// 13 compact: a sedan still on its fallback body after 20 s, and nothing
// asked again for the cars already on the road). So an attempt that times
// out or fails goes to the back of the queue after a pause with a longer
// limit, and the promise every car of that model holds settles only when
// the levels are in (or every attempt failed): then those cars upgrade.
// Times in ms (loading, not simulation; tests shorten them).
const STREAM = { limit: [20000, 45000, 90000], pause: [3000, 15000] };
export function setStreamTimings(t) { Object.assign(STREAM, t); }
let streaming = false, worker = null;
const requests = new Map();
// One model at a time (they share the worker). A model a car on the road
// needs goes to the front, before the models asked for ahead of need
// (preloadFleetModels).
const queue = [];
let busy = false;
function pump() {
  if (busy || !queue.length) return;
  busy = true;
  queue.shift().run().then(() => { busy = false; pump(); });
}
// Urgent jobs keep their own order, ahead of the others.
function slot() {
  let i = 0;
  while (i < queue.length && queue[i].urgent) i++;
  return i;
}
function enqueue(key, urgent, body) {
  return new Promise((resolve, reject) => {
    const job = { key, urgent, run: () => body().then(resolve, reject).then(() => {}) };
    queue.splice(urgent ? slot() : queue.length, 0, job);
    Promise.resolve().then(pump);
  });
}
function hurry(key) {
  for (let i = 0; i < queue.length; i++) {
    const job = queue[i];
    if (job.key !== key) continue;
    if (job.urgent) return;
    queue.splice(i, 1);
    job.urgent = true;
    queue.splice(slot(), 0, job);
    return;
  }
}
export function startFleetStreaming(starter) {
  streaming = true;
  return requestVehicleModel(starter);
}
function reduceAsync(input, ms) {
  return new Promise((resolve, reject) => {
    if (!worker) worker = new Worker(new URL('./fleetworker.js', import.meta.url), { type: 'module' });
    const stop = () => {
      clearTimeout(timer);
      worker.terminate();
      worker = null;
      reject(new Error('Vehicle reduction unavailable'));
    };
    const timer = setTimeout(stop, ms);
    worker.onerror = worker.onmessageerror = stop;
    worker.onmessage = ({ data }) => {
      clearTimeout(timer);
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      resolve(data);
    };
    try { worker.postMessage(input); } catch { stop(); }
  });
}
// lod/<key>.js next to game.js (scripts/bakelods.mjs: a module of one
// base64 string; the CSP allows no fetch); null in node, or when the file is
// missing or unreadable.
function bakedLevels(key) {
  if (typeof document === 'undefined' || typeof atob !== 'function') return Promise.resolve(null);
  const url = new URL(`./lod/${key}.js`, import.meta.url).href;
  // Reuse the serialized fleet worker. Keep the original decode path for
  // browsers where module imports inside workers are unavailable.
  return reduceAsync({ packUrl: url }, STREAM.limit[0])
    .catch(() => null)
    .then((levels) => levels || import(/* @vite-ignore */ url)
    .then((m) => {
      const s = atob(m.default), u = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
      return decodeLevels(u);
    }))
    .catch(() => null);
}
const nextTask = () => new Promise((r) => setTimeout(r, 0));
function attemptModel(spec, key, n, urgent = false) {
  const run = enqueue(key, urgent, async () => {
    if (isFleetModel(spec) && typeof Worker === 'undefined') return;
    await loadAuthored(key);
    const model = authoredParts(key);
    if (!model) throw new Error('Vehicle model unavailable');
    if (!isFleetModel(spec)) return;
    // Levels made at build time (render/lodpack.js) when the build has them:
    // no reduction on the phone. Otherwise the worker makes them.
    const baked = await bakedLevels(key);
    // Each step its own task (the cabin measure, then the level meshes): in
    // one they were a 150 ms task at 4x CPU behind the title (glitch-lab).
    await nextTask();
    if (baked) {
      seatsBehindDriver(spec, model); // as reductionInput does
      await nextTask();
      labEntry(spec, baked);
      return;
    }
    const input = reductionInput(spec, model);
    await nextTask();
    const levels = await reduceAsync(input, STREAM.limit[Math.min(n, STREAM.limit.length - 1)]);
    labEntry(spec, levels);
  });
  // A failed attempt leaves the complete fallback family in place meanwhile.
  return run.catch(() => {
    if (n >= STREAM.pause.length) { requests.delete(key); return; }
    return new Promise((r) => setTimeout(r, STREAM.pause[n])).then(() => attemptModel(spec, key, n + 1));
  });
}
// Model requests still in flight (tools: the visual regression capture
// waits for them, so whether a car shows its model does not depend on how
// fast the runner loaded it).
let inFlight = 0;
export function vehicleModelsPending() { return inFlight; }
export function vehicleModelsIdle() { return Promise.allSettled([...requests.values()]).then(() => inFlight); }
// Every traffic model, asked for once the game runs (main.js), behind the
// models of the cars already on the road (one queue, `tail`): a car met
// later is then drawn with its own model from its first frame, not with
// the stand-in while its model downloads.
export function preloadFleetModels(specs) {
  for (const id in specs) if (isFleetModel(specs[id])) requestVehicleModel(specs[id], false);
}
export function requestVehicleModel(spec, urgent = true) {
  if (!streaming || !spec) return null;
  const key = modelKey(spec);
  if (!hasAuthored(key)) return null;
  if (requests.has(key)) {
    if (urgent) hurry(key);
    return requests.get(key);
  }
  inFlight++;
  // The queue decodes one model at a time; the files of those needed now come side by side.
  if (urgent) fetchAuthored(key);
  const p = attemptModel(spec, key, 0, urgent).finally(() => { inFlight--; });
  requests.set(key, p);
  return p;
}

// How a picture of a car up close may be drawn now: 2 its own model is in (or it has none to load),
// 0 still loading, 1 loading for so long that the plainer stand-in body is better than no car.
// The stand-in has another shape, so a shop that drew it at once showed "a different car".
const STAND_IN_MS = 2500;
const waits = new Map();
export function vehicleModelState(spec) {
  const p = requestVehicleModel(spec);
  if (!p) return 2;
  const key = modelKey(spec);
  let w = waits.get(key);
  if (!w) {
    waits.set(key, w = { state: 0 });
    const own = w;
    p.then(() => { if (labCache.has(key)) own.state = 2; else { own.state = 1; waits.delete(key); } });
    setTimeout(() => { if (!own.state) own.state = 1; }, STAND_IN_MS);
  }
  return w.state;
}

export function labEntry(spec, levels = null) {
  if (!spec || !isFleetModel(spec)) return null;
  const key = modelKey(spec);
  const model = authoredParts(key);
  if (!model) return null;
  let l = labCache.get(key);
  if (l && l.model === model) return l;
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  if (!levels && streaming) return null;
  const e = specEntry(spec);
  crumpleLamps(model.lamps, spec.length / 2);
  if (!levels) levels = reduceFleet(reductionInput(spec, model));
  // The near level keeps the model's own see-through glass: its reduced
  // copy of the panes (baked into the body, opaque) is left out. Low draws
  // no hero car, so before 0.58.51 the starter car there had no windshield
  // to see through, only flat panels (owner 2026-12-20: "it has no
  // windshield and the window is just white"; scripts/glitch-lab.mjs glass).
  l = {
    model,
    near: labGeometry(withoutGlass(levels.near)),
    wheel: withTire(labGeometry(levels.wheel)),
    glass: withShadow(model.glass, e.glass),
    lamps: model.lamps,
    mid: labGeometry(glassTint(levels.mid, model.glass)),
    // Low tier's medium level (Low draws no hero cars and keeps a smaller triangle budget).
    low: labGeometry(glassTint(levels.low, model.glass)),
    far: labGeometry(glassTint(levels.far, model.glass)),
  };
  labCache.set(key, l);
  if (t0) LAB_STATS.ms += performance.now() - t0;
  LAB_STATS.built++;
  return l;
}
// The levels of a car's own model if they are in, else null; never builds any.
export const labLevels = (spec) => (spec && isFleetModel(spec) && labCache.get(modelKey(spec))) || null;
// Load-time cost of the reductions (tools: the gameplay lab reports it).
export const LAB_STATS = { built: 0, ms: 0 };

// Brake calipers stand still (render/calipersplit.js): the caliper's triangles leave the near wheel and are
// drawn by a second instanced mesh that steers with the wheel but does not spin. Approved by D 2026-12-31
// (card "Hold the red brake calipers still while the wheels turn?": "Hold the caliper still");
// setCaliperStill(false) draws the wheels as modeled, for a comparison.
let caliperStill = true;
export function setCaliperStill(on) { caliperStill = !!on; }
const caliperCache = new WeakMap(); // wheel geometry -> { wheel, caliper } | 0
function splitWheel(g) {
  if (!g || !g.index || !g.attributes.color) return null;
  const had = caliperCache.get(g);
  if (had !== undefined) return had || null;
  const sp = splitCaliper(g.attributes.color.array, g.index.array);
  if (!sp) { caliperCache.set(g, 0); return null; }
  const mk = (idx) => {
    const n = new THREE.BufferGeometry();
    for (const k in g.attributes) n.setAttribute(k, g.attributes[k]);
    n.setIndex(new THREE.BufferAttribute(idx, 1));
    n.boundingSphere = g.boundingSphere;
    n.boundingBox = g.boundingBox;
    return n;
  };
  const out = { wheel: mk(sp.wheel), caliper: mk(sp.caliper) };
  caliperCache.set(g, out);
  return out;
}
function fitWheel(ud, geo) {
  const sp = ud.caliperOk ? splitWheel(geo) : null;
  ud.wheelLevels[0].geometry = sp ? sp.wheel : geo;
  ud.hasCaliper = !!sp;
  // The caliper's mesh is made with the first caliper there is to draw, and keeps a real caliper as its
  // geometry from then on: a mesh without one was still compiled by the boot warm-up, flat shaded for want
  // of normals, which was one shader program more than the Low budget has (scripts/smoke.mjs).
  if (sp && !ud.caliper) {
    const w = ud.wheelLevels[0];
    const c = new THREE.InstancedMesh(sp.caliper, w.material, 4);
    c.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    c.boundingSphere = w.boundingSphere;
    c.castShadow = false; // inside the rim: its shadow is the wheel's, and a shadow pass draw is saved
    c.receiveShadow = w.receiveShadow;
    c.layers.mask = w.layers.mask;
    ud.caliperMesh.add(c);
    ud.caliper = c;
  }
  if (ud.caliper) {
    if (sp) ud.caliper.geometry = sp.caliper;
    ud.caliper.visible = false; // shown by writeWheels with the near wheels
  }
}
function addCaliper(mesh, ud) {
  const w = ud.wheelLevels && ud.wheelLevels[0];
  ud.caliperOk = !!(caliperStill && w && w.isInstancedMesh && !(ud.anchors && ud.anchors.bike));
  ud.caliper = null;
  ud.caliperMesh = mesh;
  if (ud.caliperOk) fitWheel(ud, w.geometry);
}

function applyHero(ud, on) {
  if (ud.labSpec && streaming && !labCache.has(modelKey(ud.spec))) return;
  if (on && (ud.bike || ud.spec.body === 'bike')) return;
  // A service vehicle takes only a Blender model of its own (the fire
  // engine), and goes back to its fitted service body (servicebody.js
  // keeps it in ud.svcNear), not to the bare kit body.
  if (on && ud.spec.service && !authoredParts(modelKey(ud.spec))) return;
  const e = specEntry(ud.spec);
  const h = on ? heroEntry(ud.spec) : null;
  const off = ud.svcNear || e;
  const lab = ud.labSpec && !ud.svcNear ? labEntry(ud.spec) : null;
  const l0 = on ? h : lab;
  ud.body.geometry = l0 ? (on ? h.body : lab.near) : off.body;
  fitWheel(ud, l0 ? l0.wheel : ud.craftWheel || e.wheel);
  ud.glassLevels[0].geometry = l0 ? l0.glass : e.glass;
  ud.lampLevels[0].geometry = l0 ? l0.lamps : off.lamps;
  if (ud.labSpec && ud.fleet) {
    ud.modelFamily = lab;
    if (lab) ud.fallbackShown = false;
    ud.bodyMid.geometry = lab ? (heroOk ? lab.mid : lab.low) : e.mid;
    ud.labLow = !heroOk;
    ud.far.geometry = lab ? lab.far : e.far;
  }
  ud.heroOn = on;
  ud.heroVer = authoredVersion();
}

// Triangle counts per spec (near body, far body, one wheel, glass with
// the contact shadow, lamps), for tools and tests.
export function vehicleStats(spec) {
  const e = specEntry(spec);
  const t = (g) => (g && g.index ? g.index.count / 3 : 0);
  return {
    body: e.anchors.bodyTris, mid: e.anchors.midTris, far: e.anchors.farTris,
    wheel: t(e.wheel), wheelMid: t(e.wheelMid),
    glass: t(e.glass), glassMid: t(e.glassMid), lamps: t(e.lamps), lampsMid: t(e.lampsMid),
    // Whole near and mid car (four wheels; a fleet body's L1 holds its own).
    near: e.anchors.bodyTris + t(e.glass) + t(e.lamps) + (e.bike ? 2 : 4) * t(e.wheel),
    midAll: e.fleet ? e.anchors.midTris : e.anchors.midTris + t(e.glassMid) + t(e.lampsMid) + (e.bike ? 2 : 4) * t(e.wheelMid),
    fleet: e.fleet, trim: e.trim,
  };
}

// Camera distance (m) beyond which the lighter body is drawn.
export const MID_LOD_M = 24;

// ---- LOD ----------------------------------------------------------------------------
// game.js toggles `userData.head.visible` (with wheels and tail) for
// distance LOD; the head lamp mesh forwards that to the near / far bodies
// so sleeping cars switch too without any per-frame work.
function linkLod(ud) {
  const head = ud.head;
  let vis = true;
  Object.defineProperty(head, 'visible', {
    get() { return vis; },
    set(v) {
      vis = !!v || ud.own === true;
      ud.bodyLod.visible = vis;
      ud.glass.visible = vis;
      ud.far.visible = !vis;
      if (ud.bar) ud.bar.visible = vis;
      ud.lodFar = !vis;
    },
    configurable: true,
  });
}

// Switch a car mesh between the near model and the one-call far model.
// The player's own car is never far (ud.own, set by updateVehicleMesh):
// game.js checks the 75 m rule in slices of eight frames, so after a jump
// the car under the camera was drawn as the L2 shell for a few frames.
export function setVehicleLod(mesh, far) {
  const ud = mesh.userData;
  if (ud.own) far = false;
  if (ud.lodFar === !!far) return;
  ud.head.visible = !far;
  for (let i = 0; i < ud.wheels.length; i++) ud.wheels[i].visible = !far;
}

// Light bar geometry and its roof mount, for service vehicles (police,
// and the fire truck / ambulance kit that builds on this one).
export { lightBarGeometry };
export function roofMount(spec) {
  const a = specEntry(spec).anchors;
  return { x: a.roofX, y: a.roofY };
}

// ---- public API -------------------------------------------------------------------
function lodPair(a, b, mat) {
  const lod = new THREE.LOD();
  const m0 = new THREE.Mesh(a, mat), m1 = new THREE.Mesh(b, mat);
  lod.addLevel(m0, 0);
  lod.addLevel(m1, MID_LOD_M);
  return [lod, m0, m1];
}

// The body geometry of `spec` built now and kept (the same cache
// createVehicleMesh reads; a pure function of the spec), for idle load
// time (game.js builds bodies while it waits on the texture worker).
// Returns true when it built one, false when it was already there.
export function prebuildBody(spec) {
  if (!spec || hasEntry(spec)) return false;
  specEntry(spec);
  return true;
}

export function createVehicleMesh(spec, color) {
  const col = color == null ? spec.colors[0] : color;
  const e = specEntry(spec);
  if (e.fleet) {
    const factory = spec.factoryFinish && col === spec.colors[0];
    return createFleetMesh(spec, factory ? paintCode(col, spec.factoryFinish) : col, e);
  }
  const group = new THREE.Group();
  const rig = new THREE.Group();
  group.add(rig);

  const paint = paintMaterial(col, spec);
  // The renderer picks the full or the lighter level by camera distance;
  // the one-call far model (game.js, 75 m) hides them all.
  const [bodyLod, body, bodyMid] = lodPair(e.body, e.mid, paint);
  const [glass, glassNear, glassMid] = lodPair(e.glass, e.glassMid, carGlassMaterial('clean'));
  const [lamps, lampNear, lampMid] = lodPair(e.lamps, e.lampsMid, lampMaterial(false, 0));
  // On the meshes themselves: three.js ignores an LOD's own renderOrder
  // (only a Group's passes to its children), so the glass of every LOD car
  // drew at 0, under the rain and the clouds (0.13.9).
  glass.renderOrder = glassNear.renderOrder = glassMid.renderOrder = GLASS_ORDER;
  const far = new THREE.Mesh(e.far, e.bike ? shellPaint(paint) : farMaterial(col));
  far.visible = false;
  rig.add(bodyLod, glass, far, lamps);
  // A generated motorcycle body (craftmodels.js) at every level; wheels and rider stay the game's.
  const gm = e.bike ? craftFor(spec.id) : null;
  if (gm) {
    body.geometry = graftCraft(e.body, gm, false);
    bodyMid.geometry = craftFar(body.geometry, 300);
    far.geometry = craftFar(body.geometry, 150);
  }

  // Four wheels per LOD level in one instanced draw; both levels share
  // the instance matrices, written by updateVehicleMesh.
  const wmat = wheelMaterial();
  const wNear = new THREE.InstancedMesh(e.wheel, wmat, 4);
  const wMid = new THREE.InstancedMesh(e.wheelMid, wmat, 4);
  // A generated motorcycle can bring its own wheel (near level only; the mid level keeps the light game wheel).
  if (gm && gm.wheel) {
    if (!gm.wheel.attributes.uv) gm.wheel.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(gm.wheel.attributes.position.count * 2), 2));
    wNear.geometry = gm.wheel;
  }
  wMid.instanceMatrix = wNear.instanceMatrix;
  if (e.bike) wNear.count = wMid.count = 2;
  wNear.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  wNear.boundingSphere = wMid.boundingSphere = e.wheelSphere;
  const wheelLod = new THREE.LOD();
  wheelLod.addLevel(wNear, 0);
  wheelLod.addLevel(wMid, MID_LOD_M);
  group.add(wheelLod);

  let bar = null;
  if (spec.id === 'police' || spec.lightbar || LAB_FLEET[spec.id]?.base === 'police') { // (spec.lightbar: the SWAT truck, systems/police.js)
    bar = new THREE.Mesh(lightBarGeometry(), LAMP.bar0);
    bar.position.set(e.anchors.roofX, e.anchors.roofY - 0.01, 0);
    // The armored truck carries a full-width bar (its roof is 2.3 m wide).
    if (spec.model === 'swat') bar.scale.set(1.3, 1.5, 1.45);
    rig.add(bar);
  }

  const glow = spec.glow ? underglow(spec) : null;
  if (glow) group.add(glow);

  group.rotation.order = 'YXZ';
  const L = spec.length;
  group.userData = {
    spec, color: col, rig, body, bodyMid, bodyLod, far, glass, glassLevels: [glassNear, glassMid],
    // head and tail are the one lamp mesh (game.js toggles both for LOD).
    head: lamps, tail: lamps, lamps, lampLevels: [lampNear, lampMid],
    wheels: [wheelLod], wheelLevels: [wNear, wMid], craftWheel: gm && gm.wheel ? gm.wheel : null, wheelMatrix: wNear.instanceMatrix,
    bar, barRed: bar, barBlue: bar, glowMesh: glow,
    anchors: e.anchors,
    lodFar: false, own: false, bike: !!e.bike,
    hf: 1, wrecked: false, ownPaint: null, glassState: 'clean', lampMat: null,
    hits: [new THREE.Vector4(1, 0, 0, 0), new THREE.Vector4(-1, 0, 0, 0)], hitN: 0, hitDirty: false,
    crushF: 0, crushR: 0,
    ride: 0, kitMesh: null, kitKey: 0, // tuning (render/tunekit.js): m the body sits lower, the body kit
    box: new THREE.Vector4(L / 2, spec.width / 2, spec.height, 0),
    brakeOn: false, sirenOn: false, sirenPhase: -1, reverseOn: false, tailState: 0, headState: 'head',
    seed: (Math.abs(col * 0.618) % 97) + 1,
  };
  linkLod(group.userData);
  writeWheels(group.userData, 0, 0, 0, 0);
  // Only the body casts a sun shadow (wheels and lamps add draw calls to
  // the shadow pass and barely change the shadow). The flag tells the
  // graphics system the casters are already marked.
  body.castShadow = bodyMid.castShadow = far.castShadow = true;
  group.userData.rwShadow = true;
  // No matrix work per frame for the parts (docs/PLAN_V2.md 1.4, hitch
  // 7): only the group and the rig move, and updateVehicleMesh updates
  // their matrices itself, so a parked car costs nothing. Parts added
  // later (service bodies) keep their own automatic matrices.
  group.traverse((o) => {
    o.matrixAutoUpdate = false;
    o.updateMatrix();
  });
  return group;
}

// ---- fleet bodies: three levels (docs/FLEET.md) -----------------------------------
// L0 (under FLEET_L0_M, at most FLEET_L0_MAX cars, graphics.js picks them):
// body, glass, lamps and the four wheels, 4 draws. L1 (to FLEET_L2_M): one
// merged mesh in the paint material. L2 (to FLEET_HIDE_M, then hidden by
// graphics.js): a reduced shell. Graphics selects both distance boundaries.
export const FLEET_L0_M = 20, FLEET_L2_M = 60, FLEET_HIDE_M = 170, FLEET_L0_MAX = 4;
// The full body by quality tier (Low, Normal, High): how far out it is drawn
// and for how many cars at once. Low keeps the tier table's one car inside
// FLEET_L0_M. Normal and High draw it further and for more cars (the owner
// asks for cars as real as the phone allows on those tiers, docs/FEEL.md):
// a car coming down the street has its see-through glass, lamps and spoked
// wheels from 92 ft or 112 ft instead of 66 ft. Cost on the Beach start
// street: about 5,000 triangles and 3 draws a car, inside the tier budgets
// (scripts/seen/cars.mjs reads them back).
export const FLEET_L0_TIER_M = Object.freeze([FLEET_L0_M, 28, 34]);
export const FLEET_L0_TIER_MAX = Object.freeze([1, 5, 6]);
// Medium-level (L1) car count by tier beyond the L0 ones (graphics.js adaptive far radius), and the nearest that radius goes.
export const FLEET_L1_TIER_MAX = Object.freeze([3, 10, 16]);
export const FLEET_L1_MIN_M = Object.freeze([18, 24, 24]);

// A car is never drawn in part (owner report: wheels first, then a car
// around them; in the game a car turned up whole at the hide distance and
// jumped from level to level). So:
// - a level change is a cross-fade over FADE_S: the level that stays is
//   drawn whole while the other dissolves over it (a screen-door pattern in
//   the one-mesh levels' own material, vehiclemats fadeMaterial: no blending,
//   no extra program). L2 and L1 are each one mesh with the wheels in it;
//   between L1 and L0 the four L0 parts stay whole while L1 dissolves;
// - a new car fades in over APPEAR_S, and the L2 shell dissolves over the
//   last EDGE_BAND_M before the hide distance instead of popping at it.
// graphics.js calls stepVehicleFade once a drawn frame; without it (node
// tests, tools) every change is instant, as before.
export const FADE_S = 0.4, APPEAR_S = 0.6, EDGE_BAND_M = 24;

function setFade(mesh, f) {
  const base = fadeBase(mesh.material);
  const k = f >= 1 ? FADE_STEPS : Math.ceil(f * FADE_STEPS);
  const want = k >= FADE_STEPS ? base : fadeMaterial(base, k);
  if (mesh.material !== want) mesh.material = want;
}

function showLevel(ud, lvl) {
  ud.l0On = lvl === 0;
  ud.body.visible = lvl === 0;
  ud.glass.visible = lvl === 0;
  ud.bodyMid.visible = lvl === 1;
  ud.far.visible = lvl === 2;
}

function finishFade(ud) {
  const m = ud.fx;
  if (!m) return;
  ud.fx = null;
  setFade(m, 1);
  if (ud.fxDir < 0) m.visible = false;
  else showLevel(ud, ud.level);
}

function startFade(ud, mesh, dir) {
  ud.fx = mesh;
  ud.fxDir = dir;
  ud.fxV = dir > 0 ? 0 : 1;
  mesh.visible = true;
  setFade(mesh, dir > 0 ? 1 / FADE_STEPS : 1);
}

function applyLevel(ud) {
  const from = ud.level, lvl = ud.lodFar ? 2 : ud.nearLevel;
  if (lvl === from && ud.levelSet) return;
  finishFade(ud);
  ud.level = lvl;
  if (!ud.levelSet || !ud.fadeOk || Math.abs(from - lvl) !== 1) {
    ud.levelSet = true;
    showLevel(ud, lvl);
    return;
  }
  // The level that stays is whole from this frame on.
  ud.appear = 1;
  if (lvl === 0) {
    // L1 to L0: the four L0 parts whole, L1 dissolves out over them.
    ud.l0On = true;
    ud.body.visible = ud.glass.visible = true;
    startFade(ud, ud.bodyMid, -1);
  } else if (from === 0) {
    // L0 to L1: L1 dissolves in over the L0 parts, which then go.
    startFade(ud, ud.bodyMid, 1);
  } else if (lvl === 1) {
    setFade(ud.bodyMid, 1);
    ud.bodyMid.visible = true;
    startFade(ud, ud.far, -1);
  } else {
    setFade(ud.far, 1);
    ud.far.visible = true;
    startFade(ud, ud.bodyMid, -1);
  }
}

// One drawn frame of a fleet car's fades. dt: the frame's time (s); edge:
// 1 inside the hide distance less EDGE_BAND_M, falling to 0 at it; when
// `shown` is false (the root is hidden) the next level change is instant.
// Returns the share of the car's pixels drawn now (tools read ud.fadeNow).
export function stepVehicleFade(mesh, dt, edge = 1, shown = true) {
  const ud = mesh.userData;
  if (!ud.fleet) return 1;
  ud.fadeOk = shown;
  if (ud.fx) {
    ud.fxV += (ud.fxDir * dt) / FADE_S;
    if (ud.fxV <= 0 || ud.fxV >= 1 || !shown) finishFade(ud);
    else setFade(ud.fx, ud.fxV);
  }
  if (ud.appear < 1) ud.appear = shown ? Math.min(1, ud.appear + dt / APPEAR_S) : 1;
  const cur = ud.level === 1 ? ud.bodyMid : ud.level === 2 ? ud.far : null;
  let now = 1;
  if (cur && cur !== ud.fx) {
    now = ud.own ? 1 : Math.min(ud.appear, edge);
    setFade(cur, now);
    now = Math.max(now, 1 / FADE_STEPS);
  }
  ud.fadeNow = now;
  return now;
}

// Near level of a fleet car (0 full body, 1 one-draw body); false when the
// mesh is not a fleet body.
export function setVehicleNearLevel(mesh, lvl) {
  const ud = mesh.userData;
  if (!ud.fleet) return false;
  if (ud.nearLevel !== lvl) {
    ud.nearLevel = lvl;
    applyLevel(ud);
  }
  return true;
}

function createFleetMesh(spec, col, e) {
  const group = new THREE.Group();
  const rig = new THREE.Group();
  group.add(rig);
  const paint = paintMaterial(col, spec);
  const body = new THREE.Mesh(e.body, paint);
  const bodyMid = new THREE.Mesh(e.mid, paint);
  const glass = new THREE.Mesh(e.glass, carGlassMaterial('clean'));
  glass.renderOrder = GLASS_ORDER;
  const lamps = new THREE.Mesh(e.lamps, lampMaterial(false, 0));
  // One finish at all three distances, including the cinematic camera
  // where even a car touching the player can cross the far threshold.
  const far = new THREE.Mesh(e.far, shellPaint(paint));
  rig.add(body, bodyMid, glass, far, lamps);
  const wNear = new THREE.InstancedMesh(e.wheel, wheelMaterial(), 4);
  wNear.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  wNear.boundingSphere = e.wheelSphere;
  group.add(wNear);
  // The police car's light bar (one more draw at every level; the service
  // look swaps in the lightbar.js geometry, servicebody fitServiceMesh).
  let bar = null;
  if (spec.id === 'police' || spec.lightbar || LAB_FLEET[spec.id]?.base === 'police') {
    bar = new THREE.Mesh(lightBarGeometry(), LAMP.bar0);
    bar.position.set(e.anchors.roofX, e.anchors.roofY - 0.01, 0);
    // The armored truck carries a full-width bar (its roof is 2.3 m wide).
    if (spec.model === 'swat') bar.scale.set(1.3, 1.5, 1.45);
    rig.add(bar);
  }
  group.rotation.order = 'YXZ';
  const L = spec.length;
  const ud = group.userData = {
    spec, color: col, rig, body, bodyMid, bodyLod: body, far, glass, glassLevels: [glass],
    head: lamps, tail: lamps, lamps, lampLevels: [lamps],
    wheels: [wNear], wheelLevels: [wNear], wheelMatrix: wNear.instanceMatrix,
    bar, barRed: bar, barBlue: bar, glowMesh: null,
    anchors: e.anchors,
    fleet: true, labSpec: hasAuthored(modelKey(spec)), level: 0, nearLevel: 0, lodFar: false, own: false,
    levelSet: false, l0On: true, fadeOk: false, fx: null, fxDir: 0, fxV: 1, appear: 0, fadeNow: 1,
    hf: 1, wrecked: false, ownPaint: null, glassState: 'clean', lampMat: null,
    hits: [new THREE.Vector4(1, 0, 0, 0), new THREE.Vector4(-1, 0, 0, 0)], hitN: 0, hitDirty: false,
    crushF: 0, crushR: 0,
    ride: 0, kitMesh: null, kitKey: 0, // tuning (render/tunekit.js): m the body sits lower, the body kit
    box: new THREE.Vector4(L / 2, spec.width / 2, spec.height, 0),
    brakeOn: false, sirenOn: false, sirenPhase: -1, reverseOn: false, tailState: 0, headState: 'head',
    seed: (Math.abs(col * 0.618) % 97) + 1,
  };
  // The lamps and the wheels draw with the L0 parts only (also while L1
  // dissolves over them): their `visible` reads that; writing the lamps' visible switches far / not far (game.js),
  // writing the wheels' is ignored (they follow the level).
  if (streaming && ud.labSpec) {
    // Drawn with the plainer stand-in body while its model downloads: it
    // never changes body in the picture (owner 2026-12-27, 0.58.99: "cars
    // still switch skins on the go"). It takes its own model as soon as it
    // is out of the picture or far off (standInRelease below; until 0.58.97
    // only past the hide distance, so the cars around the player stayed
    // stand-ins: "lower end version of themselves until you literally hit
    // them").
    const mark = () => { if (!ud.modelFamily) { ud.fallbackShown = true; ud.standInDrawn = true; } };
    body.onBeforeRender = bodyMid.onBeforeRender = far.onBeforeRender = mark;
  }
  Object.defineProperty(lamps, 'visible', {
    get() { return ud.l0On; },
    set(v) {
      const far = !v && !ud.own;
      if (far === ud.lodFar) return;
      ud.lodFar = far;
      applyLevel(ud);
    },
    configurable: true,
  });
  Object.defineProperty(wNear, 'visible', { get() { return ud.l0On; }, set() {}, configurable: true });
  applyLevel(ud);
  writeWheels(ud, 0, 0, 0, 0);
  body.castShadow = bodyMid.castShadow = far.castShadow = true;
  ud.rwShadow = true;
  group.traverse((o) => {
    o.matrixAutoUpdate = false;
    o.updateMatrix();
  });
  return group;
}

// A bike's two wheels (instances 0 front, 1 rear) lean with the body about
// the line where the tires meet the road: Rx(lean) * Ry(yaw) * Rz(spin).
// The front wheel turns a share of the sim's wheel angle (the bars are part
// of the body mesh). No allocation.
export const BIKE_WHEEL_TURN = 0.4;
function writeBikeWheels(ud, a, m, steer, spin, lean) {
  const cl = Math.cos(lean), sl = Math.sin(lean), cz = Math.cos(-spin), sz = Math.sin(-spin);
  for (let i = 0; i < 2; i++) {
    const front = i === 0;
    const px = front ? a.ax : -a.ax;
    const yaw = front ? -steer * BIKE_WHEEL_TURN : 0;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const o = i * 16;
    // Columns of Ry * Rz, then the lean about x.
    const c0x = cy * cz, c0y = sz, c0z = -sy * cz;
    const c1x = -cy * sz, c1y = cz, c1z = sy * sz;
    const c2x = sy, c2y = 0, c2z = cy;
    m[o] = c0x; m[o + 1] = c0y * cl - c0z * sl; m[o + 2] = c0y * sl + c0z * cl; m[o + 3] = 0;
    m[o + 4] = c1x; m[o + 5] = c1y * cl - c1z * sl; m[o + 6] = c1y * sl + c1z * cl; m[o + 7] = 0;
    m[o + 8] = c2x; m[o + 9] = c2y * cl - c2z * sl; m[o + 10] = c2y * sl + c2z * cl; m[o + 11] = 0;
    m[o + 12] = px; m[o + 13] = a.wr * cl; m[o + 14] = a.wr * sl; m[o + 15] = 1;
  }
  ud.wheelMatrix.needsUpdate = true;
}

// Write the four wheel instance matrices: rotation Ry(yaw) * Rz(spin) at
// the wheel center. Wheels 0, 1 front (right, left), 2, 3 rear.
// gDy: each wheel's ground offset from the body's ground plane (wheel i
// as in vehicle.js: 0 front-right, 1 front-left, 2 rear-right, 3 rear-left),
// within the spring travel.
function writeWheels(ud, steer, spin, roll, pitch, gDy = null) {
  const a = ud.anchors;
  const m = ud.wheelMatrix.array;
  if (a.bike) return writeBikeWheels(ud, a, m, steer, spin, roll);
  for (let i = 0; i < 4; i++) {
    const front = i < 2, right = i % 2 === 0;
    const px = front ? a.ax : -a.ax, pz = right ? a.az : -a.az;
    const dy = -roll * pz + pitch * px;
    const g = gDy ? Math.max(-0.12, Math.min(0.12, gDy[i] || 0)) : 0;
    const py = a.wr + Math.max(-0.03, Math.min(0.035, dy * 0.45)) + g;
    const yaw = (front ? -steer : 0) + (right ? 0 : Math.PI);
    const sp = right ? -spin : spin;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cz = Math.cos(sp), sz = Math.sin(sp);
    const o = i * 16;
    m[o] = cy * cz; m[o + 1] = sz; m[o + 2] = -sy * cz; m[o + 3] = 0;
    m[o + 4] = -cy * sz; m[o + 5] = cz; m[o + 6] = sy * sz; m[o + 7] = 0;
    m[o + 8] = sy; m[o + 9] = 0; m[o + 10] = cy; m[o + 11] = 0;
    m[o + 12] = px; m[o + 13] = py; m[o + 14] = pz; m[o + 15] = 1;
  }
  ud.wheelMatrix.needsUpdate = true;
  // The calipers: the same place and steer, no spin.
  const cal = ud.caliper;
  if (cal) {
    const near = ud.hasCaliper && ud.wheelLevels[0].visible && ud.wheels[0].visible;
    if (cal.visible !== near) cal.visible = near;
    if (near) {
      // The wheel's own material and shadow flag as they are now (the graphics module sets them after the
      // mesh is made): anything else is one more shader program, and Low has none to spare.
      const w = ud.wheelLevels[0];
      if (cal.material !== w.material) cal.material = w.material;
      if (cal.receiveShadow !== w.receiveShadow) cal.receiveShadow = w.receiveShadow;
      const c = cal.instanceMatrix.array;
      for (let i = 0; i < 4; i++) {
        const o = i * 16;
        const cy = m[o + 10], sy = m[o + 8];
        c[o] = cy; c[o + 1] = 0; c[o + 2] = -sy; c[o + 3] = 0;
        c[o + 4] = 0; c[o + 5] = 1; c[o + 6] = 0; c[o + 7] = 0;
        c[o + 8] = sy; c[o + 9] = 0; c[o + 10] = cy; c[o + 11] = 0;
        c[o + 12] = m[o + 12]; c[o + 13] = m[o + 13]; c[o + 14] = m[o + 14]; c[o + 15] = 1;
      }
      cal.instanceMatrix.needsUpdate = true;
    }
  }
}

// Remember a hit for damage decals. (lx, ly, lz) is the direction from
// the car center to the struck point in the car's local frame; strength
// the closing speed in m/s.
export function noteVehicleHit(mesh, lx, ly, lz, strength) {
  const ud = mesh && mesh.userData;
  if (!ud || !ud.hits) return;
  const l = Math.hypot(lx, ly, lz) || 1;
  // Merge with the last hit if it is on the same side.
  const last = ud.hits[(ud.hitN + 1) % 2];
  const amt = Math.min(1, strength / 16);
  if (last.w > 0 && (last.x * lx + last.y * ly + last.z * lz) / l > 0.8) {
    last.w = Math.min(1, last.w + amt * 0.6);
  } else {
    const h = ud.hits[ud.hitN];
    h.set(lx / l, ly / l, lz / l, Math.max(h.w * 0.5, amt));
    ud.hitN = (ud.hitN + 1) % 2;
  }
  // Big frontal / rear hits crumple the body a little.
  if (strength > 13) {
    const c = Math.min(0.3, (strength - 13) * 0.018);
    if (lx / l > 0.6) ud.crushF = Math.min(0.32, ud.crushF + c);
    else if (lx / l < -0.6) ud.crushR = Math.min(0.32, ud.crushR + c);
  }
  ud.hitDirty = true;
}

// A repaired car (systems/repair.js): the dents and the crumple go.
export function clearVehicleHits(mesh) {
  const ud = mesh && mesh.userData;
  if (!ud || !ud.hits) return;
  ud.hits[0].w = 0;
  ud.hits[1].w = 0;
  ud.crushF = 0;
  ud.crushR = 0;
  ud.hitDirty = true;
}

// A car that arrives already damaged (systems/repair.js: damage `d` 0..1 kept
// from earlier crashes): dents front and rear and a crumpled nose by that
// damage, never less than the hits it already shows.
export function showVehicleWear(mesh, d) {
  const ud = mesh && mesh.userData;
  if (!ud || !ud.hits || !(d > 0)) return;
  const k = Math.min(1, d);
  if (ud.hits[0].w < k) ud.hits[0].set(1, 0, 0, k);
  if (ud.hits[1].w < k) ud.hits[1].set(-1, 0, 0, k); // the tail is what the driver sees
  ud.crushF = Math.max(ud.crushF, Math.min(0.32, k * 0.3));
  ud.crushR = Math.max(ud.crushR, Math.min(0.32, k * 0.25));
  ud.hitDirty = true;
}

// Drop the car's private damage material (call when the car is removed).
export function releaseVehicleMesh(mesh) {
  const ud = mesh && mesh.userData;
  if (!ud) return;
  // The wheels' own instance matrix (one GPU buffer a car, shared by both
  // wheel levels) was never freed when a car went (0.58 heap): dispose
  // the instanced meshes (not their shared geometry or material).
  const wl = ud.wheelLevels;
  // (Drawn again later, three.js uploads it again.)
  if (wl) for (let i = 0; i < wl.length; i++) if (wl[i] && wl[i].dispose) wl[i].dispose();
  if (!ud.ownPaint) return;
  releaseMaterial(ud.ownPaint);
  ud.ownPaint = null;
}

function setLevels(list, mat) {
  for (let i = 0; i < list.length; i++) list[i].material = mat;
}

function applyDamage(ud, v) {
  const hf = ud.hf;
  const wear = 1 - hf;
  const needOwn = wear > 0.02 || ud.wrecked || ud.hits[0].w > 0 || ud.hits[1].w > 0;
  if (needOwn && !ud.ownPaint) {
    ud.ownPaint = ownPaintMaterial(ud.color, ud.box, ud.spec);
    ud.body.material = ud.ownPaint;
    ud.bodyMid.material = ud.ownPaint;
  }
  if (ud.ownPaint) {
    const u = ud.ownPaint.userData.rw;
    u.uDmg.value.set(Math.min(1, wear * 1.1), ud.wrecked ? 1 : 0, Math.min(1, wear * 0.85), ud.seed);
    u.uHit0.value.copy(ud.hits[0]);
    u.uHit1.value.copy(ud.hits[1]);
    u.uCrush.value.set(ud.crushF, ud.crushR, ud.box.x, -ud.box.x);
  }
  // Lamps follow the crumple (morph targets: head back, tail forward).
  for (let i = 0; i < ud.lampLevels.length; i++) {
    const inf = ud.lampLevels[i].morphTargetInfluences;
    if (inf) {
      inf[0] = ud.crushF;
      inf[1] = ud.crushR;
    }
  }
  // Glass: crazed once badly hurt or hit hard, blown out when wrecked.
  const hit = Math.max(ud.hits[0].w, ud.hits[1].w);
  const gst = ud.wrecked ? 'gone' : hf < 0.45 || hit > 0.85 ? 'crack' : 'clean';
  if (gst !== ud.glassState) {
    ud.glassState = gst;
    setLevels(ud.glassLevels, carGlassMaterial(gst));
  }
  // Keep scuffs and paint through a distance fade. A hit used to
  // replace the far level with a clean, differently shaded finish.
  if (ud.fleet || ud.bike) {
    if (ud.ownPaint) {
      const shell = shellPaint(ud.ownPaint);
      if (fadeBase(ud.far.material) !== shell) ud.far.material = shell;
    }
  } else ud.far.material = farMaterial(ud.color, ud.wrecked);
  setLevels(ud.wheelLevels, wheelMaterial(ud.wrecked));
  if (ud.glowMesh) ud.glowMesh.visible = !ud.wrecked;
  void v;
}

function hash(n) {
  const s = Math.sin(n * 12.9898) * 43758.5453;
  return s - Math.floor(s);
}

function applyLamps(ud, time) {
  let m;
  if (ud.wrecked) {
    m = lampMaterial(false, 0, true);
  } else {
    // A damaged car's left headlight flickers; a badly damaged one runs
    // its hazards.
    let out = false;
    if (ud.hf < 0.5) {
      const k = Math.floor(time * 14);
      out = hash(k + ud.seed * 7) < 0.25 + (0.5 - ud.hf) * 1.2;
    }
    const haz = ud.hf < 0.25 && Math.floor(time * 2.6) % 2 === 0;
    m = lampMaterial(out, (ud.brakeOn ? 1 : 0) | (ud.reverseOn ? 2 : 0) | (haz ? 4 : 0));
  }
  if (m !== ud.lampMat) {
    ud.lampMat = m;
    setLevels(ud.lampLevels, m);
  }
  if (ud.bar) ud.bar.material = ud.wrecked ? LAMP.off : ud.sirenPhase === 0 ? LAMP.bar1 : ud.sirenPhase === 1 ? LAMP.bar2 : LAMP.bar0;
}

const MAX_ROLL = 0.075, MAX_PITCH = 0.055;
// A bike's lean: the sim's roll (up to 0.16 rad at the limit) times this, to this many rad (35 degrees).
export const BIKE_LEAN = 3.8, BIKE_LEAN_MAX = 0.61;

// Contact shadow clearance (0.13.7, carbody.js shadowLift): the car's
// height over the surface under it while a ramp jump or a blast owns its
// height (v.air.on, v.tossing); 0 otherwise (on the road, a bridge or a
// ramp deck the car sits on that surface). `fn(x, z, v)` gives the surface
// height (the ground with the ramp decks, graphics.js); without one the
// last ground the wheels touched (vehicle.js v.wg) stands in.
let contactGround = null;
export function setContactGround(fn) {
  contactGround = typeof fn === 'function' ? fn : null;
}
export function contactClearance(v, y) {
  if (!((v.air && v.air.on) || v.tossing)) return 0;
  let g = 0;
  if (contactGround) g = contactGround(v.x, v.z, v);
  else if (v.wg) g = (v.wg[0] + v.wg[1] + v.wg[2] + v.wg[3]) / 4;
  const c = y - (Number.isFinite(g) ? g : 0);
  return c > 0 ? c : 0;
}
function setShadowLift(ud, c) {
  const ls = ud.glassLevels;
  for (let i = 0; i < ls.length; i++) {
    const inf = ls[i] && ls[i].morphTargetInfluences;
    if (inf && inf[0] !== c) inf[0] = c;
  }
}

// A car drawn on its stand-in body (ud.fallbackShown) may take its own model
// when nobody sees the change: call once a frame after the picture is drawn
// (graphics.js); true when the lock was lifted (the caller marks the mesh
// dirty). Out of the picture for STAND_IN_UNSEEN frames in a row (behind the
// camera, off the side, hidden), or at the far level, where the body is a
// 500-triangle shell a few pixels high and the levels cross-fade.
export const STAND_IN_UNSEEN = 12;
export function standInRelease(ud, far) {
  if (!ud.fallbackShown) return false;
  if (ud.standInDrawn && !far) {
    ud.standInDrawn = false;
    ud.standInUnseen = 0;
    return false;
  }
  ud.standInDrawn = false;
  ud.standInUnseen = (ud.standInUnseen || 0) + 1;
  if (!far && ud.standInUnseen < STAND_IN_UNSEEN) return false;
  ud.fallbackShown = false;
  ud.standInUnseen = 0;
  return true;
}

// Place the mesh between the previous and current simulation state.
export function updateVehicleMesh(mesh, v, alpha = 1, time = 0) {
  const x = v.px + (v.x - v.px) * alpha;
  const z = v.pz + (v.z - v.pz) * alpha;
  const h = v.pheading + angleDiff(v.heading, v.pheading) * alpha;
  const ud = mesh.userData;
  // The height between the two steps like the place (core/camfollow.js shownY: the camera follows the same height).
  const y = shownY(v, alpha);
  mesh.position.set(x, y, z);
  setShadowLift(ud, contactClearance(v, y));
  // The ground plane under the four wheels (vehicle.js followGround):
  // pitch about the car's side axis, roll about its length.
  const gp = Number.isFinite(v.gPitch) ? (Number.isFinite(v.pgPitch) ? v.pgPitch + (v.gPitch - v.pgPitch) * alpha : v.gPitch) : 0;
  const gr = Number.isFinite(v.gRoll) ? (Number.isFinite(v.pgRoll) ? v.pgRoll + (v.gRoll - v.pgRoll) * alpha : v.gRoll) : 0;
  mesh.rotation.set(gr, -h, gp, 'YXZ');

  // Body lean about a roll / pitch center a little above the ground. A bike
  // leans INTO the turn (the sim's body roll leans out: the opposite sign,
  // BIKE_LEAN times it) about the line of its tires.
  const bike = ud.bike === true;
  const roll = bike ? Math.max(-BIKE_LEAN_MAX, Math.min(BIKE_LEAN_MAX, -(v.roll || 0) * BIKE_LEAN)) : Math.max(-MAX_ROLL, Math.min(MAX_ROLL, v.roll || 0));
  const pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, v.pitch || 0));
  const p = bike ? 0 : 0.45;
  const rig = ud.rig;
  rig.rotation.set(roll, 0, pitch, 'XZY');
  rig.position.set(p * Math.sin(pitch), p * (2 - Math.cos(roll) - Math.cos(pitch)) - (ud.ride || 0), -p * Math.sin(roll));
  // Rolled over by a tank (docs/ARMS.md): squashed flat; wrecked tint.
  rig.scale.y = v.crushed ? 0.45 : 1;
  mesh.updateMatrix();
  rig.updateMatrix();

  // Wheels: spin, steer, and follow part of the body's travel.
  // The drawn spin never passes a share of a spoke gap per picture, or the rim
  // stands still or runs backward under its turning tire (core/wheelspin.js).
  const steer = v.steerAngle != null ? v.steerAngle : (v.steer || 0) * (v.spec.steerMax || 0.6);
  const spinNow = v.wheelSpin || 0;
  if (ud.caliperOk === undefined) addCaliper(mesh, ud);
  if (ud.spinCap === undefined) {
    const ws = ud.fleet || ud.bike || hasAuthored(modelKey(v.spec)) ? null : wheelStyle(v.spec);
    ud.spinCap = spinCap(ws ? (ws.kind === 'twin' ? ws.spokes * 2 : ws.spokes) : 0);
    ud.spinSim = spinNow;
    ud.spinDrawn = spinNow;
  }
  ud.spinDrawn = (ud.spinDrawn + drawnSpinStep(angleDiff(spinNow, ud.spinSim), v.speed || 0, ud.anchors.wr || 0.33, ud.spinCap)) % SPIN_TURN;
  ud.spinSim = spinNow;
  writeWheels(ud, steer, ud.spinDrawn, roll, pitch, v.wheelDy || null);

  // Distance LOD (also driven by game.js through head.visible, and by
  // graphics.js through lodDist: the quality tier's own, nearer limit).
  ud.own = v.driver === 'player' || v.doorHeld === true; // doorHeld: the player is still getting out of it (game.js)
  // The hero level: the player's own car, and the special units (the SWAT
  // truck) once their Blender model is in, so the chase shows the real thing.
  // On High the nearest traffic cars too (graphics.js sets heroNear).
  // A unit with its own body (spec.model, the SWAT armored truck) takes its
  // model on every tier: the procedural chassis under it is a family SUV.
  // The fire engine too (its service kit body is the boxy fallback).
  const always = !!ud.spec.model || ud.spec.service === 'fire';
  // The car the player drives takes it on every tier, Low and stepped-down
  // included (D 2026-12-30: "cars look like they have panels all over"):
  // its reduced copy shows flat patches and a jagged glass line from the
  // chase camera, the one car that fills the screen all game. One car's
  // triangles, no draw call more.
  const hero = (heroOk || always || ud.own) && (ud.own || ((!!ud.spec.unit || always || ud.heroNear === true) && authoredParts(modelKey(ud.spec)) !== null));
  if (!ud.fallbackShown && (hero !== !!ud.heroOn || (hero && !ud.labSpec && ud.heroVer !== authoredVersion()) ||
      (ud.labSpec && (!ud.modelFamily || ud.labLow !== !heroOk)))) applyHero(ud, hero);
  if (v.lodFar != null || ud.own) {
    const far = !ud.own && (!!v.lodFar || ud.lodDist === true);
    if (far !== ud.lodFar) setVehicleLod(mesh, far);
  }

  // Damage state.
  const max = (v.spec && v.spec.health) || 1000;
  const hf = Math.max(0, Math.min(1, (Number.isFinite(v.health) ? v.health : max) / max));
  const wrecked = !!v.wrecked;
  if (Math.abs(hf - ud.hf) > 0.004 || wrecked !== ud.wrecked || ud.hitDirty) {
    ud.hf = hf;
    ud.wrecked = wrecked;
    ud.hitDirty = false;
    applyDamage(ud, v);
  }
  ud.brakeOn = brakeLit(v);
  ud.reverseOn = (v.speed || 0) < -0.4 && !!(v.driver || v.controls);
  applyLamps(ud, time);
}

// Brake lights and police light bar.
export function setVehicleLights(mesh, opts) {
  const ud = mesh.userData;
  ud.brakeOn = !!(opts && opts.brake);
  const on = !!(opts && opts.siren);
  ud.sirenOn = on;
  ud.sirenPhase = on ? Math.floor((opts.time || 0) * 6) % 2 : -1;
  applyLamps(ud, (opts && opts.time) || 0);
}
