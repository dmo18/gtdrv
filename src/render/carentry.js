// Per-spec car geometry (split from vehiclemesh.js so the car worker,
// carworker.js, can build bodies without the rest of the renderer): the
// near, mid and far bodies, glass, lamps and wheels of each spec, built
// once and shared, and their transfer to and from the worker.
import * as THREE from 'three';
import { buildBike, buildBikeWheel, bikeAnchors } from './bikemesh.js';
import { CLS } from './vehiclemats.js';
import { retire } from './tirefit.js';
import { buildCar, buildCarL1, buildCarL2, buildWheel, wheelLayout, wheelStyle, styleFor, isFleetModel, classOf } from './carbody.js';

// ---- per-spec geometry cache ------------------------------------------------------
const specCache = new Map();
// A wheel geometry with a made tire in place of its own (render/tirefit.js); a wheel without one comes back as it is.
// The same wheel always gives the same answer.
const tired = new WeakMap();
export function withTire(g) {
  const A = g.attributes;
  if (!g.index || !A.aCls || !A.normal || !A.color) return g;
  const had = tired.get(g);
  if (had) return had;
  const o = retire({ pos: A.position.array, nor: A.normal.array, col: A.color.array, cls: A.aCls.array, idx: g.index.array, uv: A.uv ? A.uv.array : null }, CLS.RUBBER);
  if (!o) { tired.set(g, g); return g; }
  const n = new THREE.BufferGeometry();
  tired.set(g, n);
  tired.set(n, n);
  n.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
  n.setAttribute('normal', new THREE.Float32BufferAttribute(o.nor, 3));
  n.setAttribute('color', new THREE.Float32BufferAttribute(o.col, 3));
  n.setAttribute('aCls', new THREE.Float32BufferAttribute(o.cls, 1));
  if (o.uv) n.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2));
  n.setIndex(o.idx);
  n.boundingSphere = g.boundingSphere;
  n.boundingBox = g.boundingBox;
  return n;
}
const wheelCache = new Map();
export const EMPTY = new THREE.BufferGeometry();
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
    if (!lite) g = withTire(g);
    wheelCache.set(key, g);
  }
  return g;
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

export function specEntry(spec) {
  let e = specCache.get(modelKey(spec));
  if (e) return e;
  if (spec.body === 'bike') return bikeEntry(spec);
  const fleet = isFleetModel(spec);
  let near = buildCar(spec, true);
  let wheel = wheelGeo(spec);
  let trim = 0;
  if (fleet && classOf(spec) !== 'heavy') {
    while (trim < FLEET_TRIM && nearTris(near, wheel) > FLEET_NEAR_FIT) {
      trim++;
      // Levels 1, 2, 4 and 5 change only the wheel; 3 the body's rings.
      if (trim === 3) near = buildCar(spec, true, false, trim);
      wheel = wheelGeo(spec, false, trim);
    }
  }
  // Fleet bodies: L1 is one merged geometry (no glass or lamp mesh), L2
  // the 8-section shell.
  const mid = fleet ? { body: buildCarL1(spec), glass: EMPTY, lamps: null } : buildCar(spec, true, true);
  const far = fleet ? { body: fleetShell(spec) } : buildCar(spec, false);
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

// ---- car bodies built off the main thread ----------------------------------------
// The title used to loft every car body it had not built yet, one per idle
// slot, so none cost a frame in play. On GitHub's runner one body loft is
// 75 to 90 ms at 4x CPU and a whole car 150 to 335 ms: the title's longest
// tasks (glitch-lab title, profiled). The worker (carworker.js) now
// builds them; the main thread only wraps the arrays (adoptEntry). The
// wheels are built here from the trim level, so they stay shared.
function packGeo(g) {
  if (!g || g === EMPTY) return null;
  const mp = g.morphAttributes.position;
  return {
    a: Object.keys(g.attributes).map((n) => { const at = g.attributes[n]; return [n, at.array, at.itemSize, at.normalized]; }),
    i: g.index ? g.index.array : null,
    m: mp ? mp.map((at) => [at.array, at.itemSize]) : null,
    mr: g.morphTargetsRelative,
    gr: g.groups.map((x) => [x.start, x.count, x.materialIndex]),
  };
}
function unpackGeo(p) {
  if (!p) return EMPTY;
  const g = new THREE.BufferGeometry();
  for (const [n, arr, size, norm] of p.a) g.setAttribute(n, new THREE.BufferAttribute(arr, size, norm));
  if (p.i) g.setIndex(new THREE.BufferAttribute(p.i, 1));
  if (p.m) g.morphAttributes.position = p.m.map(([arr, size]) => new THREE.BufferAttribute(arr, size));
  g.morphTargetsRelative = p.mr;
  for (const [a, b, c] of p.gr) g.addGroup(a, b, c);
  return g;
}
// (In the worker.) A car's entry as plain arrays, and the buffers to move.
export function entryPack(spec) {
  const e = specEntry(spec);
  const pack = {
    fleet: e.fleet, trim: e.trim, anchors: e.anchors,
    body: packGeo(e.body), mid: packGeo(e.mid), far: packGeo(e.far),
    glass: packGeo(e.glass), glassMid: packGeo(e.glassMid), lamps: packGeo(e.lamps), lampsMid: packGeo(e.lampsMid),
  };
  const bufs = new Set();
  for (const k of ['body', 'mid', 'far', 'glass', 'glassMid', 'lamps', 'lampsMid']) {
    const p = pack[k];
    if (!p) continue;
    for (const a of p.a) bufs.add(a[1].buffer);
    if (p.i) bufs.add(p.i.buffer);
    if (p.m) for (const m of p.m) bufs.add(m[0].buffer);
  }
  return { pack, buffers: [...bufs] };
}
// The entry from the worker's arrays (the same geometry specEntry builds).
export function adoptEntry(spec, p) {
  const key = modelKey(spec);
  if (specCache.has(key)) return specCache.get(key);
  const { wr, tw, ax, az } = wheelLayout(spec);
  let far = unpackGeo(p.far);
  if (p.fleet) {
    if (shellCache.has(key)) far = shellCache.get(key);
    else shellCache.set(key, far);
  }
  const e = {
    fleet: p.fleet,
    body: unpackGeo(p.body), mid: unpackGeo(p.mid), far,
    glass: unpackGeo(p.glass), glassMid: unpackGeo(p.glassMid),
    lamps: unpackGeo(p.lamps), lampsMid: unpackGeo(p.lampsMid),
    wheel: wheelGeo(spec, false, p.trim), wheelMid: wheelGeo(spec, true), trim: p.trim,
    wheelSphere: new THREE.Sphere(new THREE.Vector3(0, wr, 0), Math.hypot(ax + wr, az + tw) + 0.05),
    anchors: p.anchors,
  };
  specCache.set(key, e);
  return e;
}

// Built already (by either thread).
export function hasEntry(spec) {
  return specCache.has(modelKey(spec));
}
