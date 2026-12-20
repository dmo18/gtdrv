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
import { paintCode } from '../core/custom.js';
import { buildBike, buildBikeWheel, bikeAnchors } from './bikemesh.js';
import { buildCar, buildCarL1, buildCarL2, buildWheel, wheelLayout, wheelStyle, styleFor, isFleetModel, classOf } from './carbody.js';

// Draw order of the car glass among the see-through things (0.13.9): after
// the rain, the lamp glows and the wet-road streaks (daynight.js
// BEHIND_GLASS), so those seen through a window are tinted by it instead of
// drawn over it; the sky's clouds go first of all (SKY_ORDER).
export const GLASS_ORDER = 1;
import { seatsBehindDriver } from './carinterior.js';
import { decodeLevels } from './lodpack.js';
import { loadAuthored, hasAuthored, authoredParts, authoredVersion, withShadow, crumpleLamps } from './authored.js';
import { craftFor, graftCraft, craftFar } from './craftmodels.js';
import { LAB_FLEET } from '../entities/labfleet.js';
import { reduceFleet } from './lablod.js';
import { CLS, shellPaint, paintMaterial, ownPaintMaterial, releaseMaterial, farMaterial, wheelMaterial, lampMaterial, carGlassMaterial, LAMP, fadeMaterial, fadeBase, FADE_STEPS } from './vehiclemats.js';

// ---- per-spec geometry cache ------------------------------------------------------
const specCache = new Map();
const wheelCache = new Map();
const EMPTY = new THREE.BufferGeometry();
EMPTY.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));

function wheelGeo(spec, lite = false, trim = 0) {
  const { wr, tw } = wheelLayout(spec);
  const ws = wheelStyle(spec);
  // The fleet's near wheel is a little lighter (12 segments, docs/FLEET.md;
  // 10 at the last trim level).
  // Design pass (2026-12-07): the tire and the rim's lip, the round outline
  // that reads, keep 16 segments (14 at the last trim level); the spokes,
  // barrel and disc behind them stay at 12.
  const seg = isFleetModel(spec) ? 12 : 16;
  // Smooth pass: a fleet car's tire and lip at 20 segments (18 and 16 at
  // the last two trim levels); trucks and buses keep 16.
  const tireSeg = isFleetModel(spec) ? (classOf(spec) === 'heavy' ? (trim >= 5 ? 14 : 16) : trim >= 5 ? 16 : trim >= 4 ? 18 : 20) : 16;
  if (lite) trim = 0;
  const key = wr.toFixed(3) + ':' + tw.toFixed(3) + ':' + ws.spokes + ':' + ws.kind + ':' + ws.rim + (lite ? ':lite' : '') + ':' + seg + ':' + tireSeg + ':' + trim;
  let g = wheelCache.get(key);
  if (!g) {
    g = buildWheel(wr, tw, ws.spokes, ws.rim, ws.kind, lite, seg, trim, lite ? seg : tireSeg);
    wheelCache.set(key, g);
  }
  return g;
}

// Underbody light (spec.glow): a soft additive pool of color on the road
// under the car. One shared texture and material per color.
const glowMats = new Map();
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
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(spec.length * 1.15, spec.width * 1.3), m);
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

// Near triangle fit of a fleet car (cap 6,000, scripts/seen/b1b.mjs) and
// the last trim level. A fleet car whose full near level (body, glass,
// lamps, four wheels) is over the fit is rebuilt one trim level lighter at
// a time (carbody.js buildWheel and fascia) until it fits, so the lighter
// classes keep full detail. Trucks, buses and service vehicles are never
// trimmed. Pure function of the spec: the same counts every build.
export const FLEET_NEAR_FIT = 5990;
export const FLEET_TRIM = 5;
const triCount = (g) => (g && g.index ? g.index.count / 3 : 0);
function nearTris(car, wheel) {
  return triCount(car.body) + triCount(car.glass) + triCount(car.lamps) + 4 * triCount(wheel);
}

// A motorcycle's geometry: the near body and a lighter one for the mid
// distance and the far shell, two wheels (bikemesh.js). Drawn through the
// ordinary non-fleet path; `anchors.bike` makes the wheels two.
function bikeEntry(spec) {
  const near = buildBike(spec, false), mid = buildBike(spec, true);
  const wheel = buildBikeWheel(spec), wheelMid = buildBikeWheel(spec, true);
  const a = bikeAnchors(spec);
  const tris = (g) => (g && g.index ? g.index.count / 3 : 0);
  a.bodyTris = tris(near.body);
  a.midTris = tris(mid.body);
  a.farTris = tris(mid.body);
  const e = {
    fleet: false, bike: true,
    body: near.body, mid: mid.body, far: mid.body,
    glass: near.glass, glassMid: mid.glass,
    lamps: near.lamps, lampsMid: mid.lamps,
    wheel, wheelMid, trim: 0,
    wheelSphere: new THREE.Sphere(new THREE.Vector3(0, a.wr, 0), Math.hypot(a.ax + a.wr, a.wr) + 0.05),
    anchors: a,
  };
  specCache.set(modelKey(spec), e);
  return e;
}

// The model a spec draws with: its own id, or `spec.model` for a unit that
// keeps a chassis id for handling but has its own body (the SWAT truck).
export function modelKey(spec) {
  return spec.model || spec.id;
}

// A parked instance and a traffic car of the same type can share the
// fallback shell. The lot renderer needs it before any full car exists.
const shellCache = new Map();
export function fleetShell(spec) {
  const key = modelKey(spec);
  if (!shellCache.has(key)) shellCache.set(key, buildCarL2(spec));
  return shellCache.get(key);
}

function specEntry(spec) {
  const e = specCache.get(modelKey(spec));
  if (e) return e;
  const parts = specEntryParts(spec);
  for (;;) {
    const s = parts.next();
    if (s.done) return s.value;
  }
}
// The same build, yielding between its meshes: the title's prebuild
// (graphics.js) runs one step an idle slot. A whole car in one was a
// 150 to 260 ms task at 4x CPU on GitHub's runner (glitch-lab title).
export function* specEntryParts(spec) {
  let e = specCache.get(modelKey(spec));
  if (e) return e;
  if (spec.body === 'bike') return bikeEntry(spec);
  const fleet = isFleetModel(spec);
  let near = buildCar(spec, true);
  yield;
  let wheel = wheelGeo(spec);
  let trim = 0;
  if (fleet && classOf(spec) !== 'heavy') {
    while (trim < FLEET_TRIM && nearTris(near, wheel) > FLEET_NEAR_FIT) {
      trim++;
      // Levels 1, 2, 4 and 5 change only the wheel; 3 the body's rings.
      if (trim === 3) {
        yield;
        near = buildCar(spec, true, false, trim);
        yield;
      }
      wheel = wheelGeo(spec, false, trim);
    }
  }
  yield;
  // Fleet bodies: L1 is one merged geometry (no glass or lamp mesh), L2
  // the 8-section shell.
  const mid = fleet ? { body: buildCarL1(spec), glass: EMPTY, lamps: null } : buildCar(spec, true, true);
  yield;
  const far = fleet ? { body: fleetShell(spec) } : buildCar(spec, false);
  yield;
  // (Built meanwhile by a synchronous caller: keep that one.)
  e = specCache.get(modelKey(spec));
  if (e) return e;
  const sh = near.shape, gs = near.gh;
  const S = styleFor(spec);
  const { wr, tw, ax, az } = wheelLayout(spec);
  // Anchor points the effects system uses (car local frame).
  const exY = sh.bottom(sh.x0 + 0.3) + 0.04;
  const exZ = S.exhaust ? S.exhaust.z * sh.hw * 2 * (S.exhaust.n === 2 ? 1 : -1) : -0.4;
  const tris = (g) => (g && g.index ? g.index.count / 3 : 0);
  const anchors = {
    exhaust: [spec.body === 'truck' ? sh.x0 - 0.2 : sh.x0 - 0.05, spec.body === 'truck' ? spec.height + 0.2 : exY, exZ],
    exhaust2: S.exhaust && S.exhaust.n === 2 ? [sh.x0 - 0.05, exY, -exZ] : null,
    hood: [spec.body === 'van' || spec.body === 'truck' ? sh.x1 - 0.5 : (gs.xA + sh.x1) / 2, sh.top((gs.xA + sh.x1) / 2) + 0.05],
    head: [sh.x1 + 0.05, sh.yc(sh.x1 - 0.1) - 0.06, sh.hw * 0.68],
    tail: spec.body === 'truck' ? [-spec.length / 2 - 0.05, 0.55, spec.width / 2 - 0.22] : [sh.x0 - 0.05, sh.yc(sh.x0 + 0.1) - 0.06, sh.hw * 0.7],
    roofY: gs.roofY + gs.crown,
    // Roof mount for a light bar or sign: center x and height (local).
    roofX: (gs.xR0 + gs.xR1) / 2,
    wr, ax, az,
    bodyTris: tris(near.body), midTris: tris(mid.body), farTris: tris(far.body),
  };
  e = {
    fleet,
    body: near.body, mid: mid.body, far: far.body,
    glass: near.glass, glassMid: mid.glass,
    lamps: near.lamps || EMPTY, lampsMid: mid.lamps || EMPTY,
    wheel, wheelMid: wheelGeo(spec, true), trim,
    wheelSphere: new THREE.Sphere(new THREE.Vector3(0, wr, 0), Math.hypot(ax + wr, az + tw) + 0.05),
    anchors,
  };
  specCache.set(modelKey(spec), e);
  return e;
}

// ---- the hero level: the player's own car ------------------------------------------
// On Normal and High the car the player drives swaps its near body for the
// hero build (carbody.js buildCar `hero`: about twice the stations, ten
// side sections, twenty-segment arches) and finer wheels (32-segment tire,
// 20 for the rim). One car on screen, under the chase camera all game:
// about 3,000 more body triangles and 1,500 more in the wheels. Low keeps
// the traffic model. Built once per spec, on first entry.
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
    h = { body: model.body, glass: withShadow(model.glass, e.glass), lamps: model.lamps, wheel: model.wheel, authored: true };
  } else {
    const { wr, tw } = wheelLayout(spec);
    const ws = wheelStyle(spec);
    const e = specEntry(spec);
    h = {
      body: buildCar(spec, true, false, 0, true).body,
      glass: e.glass, lamps: e.lamps,
      wheel: buildWheel(wr, tw, ws.spokes, ws.rim, ws.kind, false, 20, 0, 32),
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
let streaming = false, worker = null, tail = Promise.resolve();
const requests = new Map();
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
function attemptModel(spec, key, n) {
  const run = tail.then(async () => {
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
  tail = run.catch(() => {});
  // A failed attempt leaves the complete fallback family in place meanwhile.
  return run.catch(() => {
    if (n >= STREAM.pause.length) { requests.delete(key); return; }
    return new Promise((r) => setTimeout(r, STREAM.pause[n])).then(() => attemptModel(spec, key, n + 1));
  });
}
export function requestVehicleModel(spec) {
  if (!streaming || !spec) return null;
  const key = modelKey(spec);
  if (!hasAuthored(key)) return null;
  if (requests.has(key)) return requests.get(key);
  const p = attemptModel(spec, key, 0);
  requests.set(key, p);
  return p;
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
    wheel: labGeometry(levels.wheel),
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
// Load-time cost of the reductions (tools: the gameplay lab reports it).
export const LAB_STATS = { built: 0, ms: 0 };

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
  ud.wheelLevels[0].geometry = l0 ? l0.wheel : ud.craftWheel || e.wheel;
  ud.glassLevels[0].geometry = l0 ? l0.glass : e.glass;
  ud.lampLevels[0].geometry = l0 ? l0.lamps : off.lamps;
  if (ud.labSpec && ud.fleet) {
    ud.modelFamily = lab;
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
  if (!spec || specCache.has(modelKey(spec))) return false;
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
export const FLEET_L1_TIER_MAX = Object.freeze([4, 10, 16]);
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
    // A late download can upgrade a car before first draw or while hidden,
    // never halfway through a visible approach.
    const mark = () => { if (!ud.modelFamily) ud.fallbackShown = true; };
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
  const steer = v.steerAngle != null ? v.steerAngle : (v.steer || 0) * (v.spec.steerMax || 0.6);
  writeWheels(ud, steer, v.wheelSpin || 0, roll, pitch, v.wheelDy || null);

  // Distance LOD (also driven by game.js through head.visible, and by
  // graphics.js through lodDist: the quality tier's own, nearer limit).
  ud.own = v.driver === 'player';
  // The hero level: the player's own car, and the special units (the SWAT
  // truck) once their Blender model is in, so the chase shows the real thing.
  // On High the nearest traffic cars too (graphics.js sets heroNear).
  // A unit with its own body (spec.model, the SWAT armored truck) takes its
  // model on every tier: the procedural chassis under it is a family SUV.
  // The fire engine too (its service kit body is the boxy fallback).
  const always = !!ud.spec.model || ud.spec.service === 'fire';
  const hero = (heroOk || always) && (ud.own || ((!!ud.spec.unit || always || ud.heroNear === true) && authoredParts(modelKey(ud.spec)) !== null));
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
  ud.brakeOn = (v.brake || 0) > 0.1 || !!v.handbrake;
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
