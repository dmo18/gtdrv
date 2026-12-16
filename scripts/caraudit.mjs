// Cars where they do not belong (docs/RECOVERY.md step 2): what the game
// DRAWS and SIMULATES, not the data that places the cars. In headless
// Chromium on the built game, for each region the player car is moved
// along a seeded drive (the long-drive planner's way, scripts/longdrive.mjs,
// about --km km) at a steady speed while the game steps and draws. Every
// --every m, every car within 120 m is taken: the drawn static cars (lot
// bays and parking lanes, the instanced field of systems/parked.js) and
// every live vehicle (live parked cars, traffic, police, the rest). Each
// footprint's middle and its four corners, 0.3 m inside the body, are
// tested against the triangles of the ground meshes the scene draws there
// (vertical rays onto the asphalt, sidewalk, ground, grass, sand and wood
// meshes of the near tiles; no hit is the sea), the drawn building roofs
// above, and the other cars. Classes:
//   sidewalk   the middle on a raised paved strip (curb, sidewalk)
//   median     the same where the ground model says median
//   curb       a corner 0.3 m in on a raised strip, the middle on the road
//   grass/sand/wood  the middle on a lawn, sand or a boardwalk mesh
//   building   under a drawn roof or inside a building box
//   water      no ground drawn under the middle
//   overlap    another car's footprint 0.3 m into this one
//   against    a car in a lane (or a parking lane) facing the wrong way
// Counts are of distinct cars. With --shots a,b (prefix) the three worst
// examples are framed and saved; --spots file reuses the spots of an
// earlier run (the same places after a fix).
//
//   node scripts/caraudit.mjs [--regions miami-beach,miami-downtown] [--km 10]
//        [--every 150] [--json out.json] [--shots docs/preview/s2-before]
//        [--spots spots.json] [--no-build] [--collide]
// --collide: the separate collision stress (0.58 second campaign). The audit
// car is solid (no ghost), so its steady, never-braking drive rams the
// traffic ahead, the way a careless player does. The normal audit keeps the
// ghost car, so its counts stay the game's own placement; under --collide
// sidewalk and curb cars are expected from the rams, and the result to read
// is building, water and overlap (cars pushed through solid things), the
// stars, a stalled clock and the step times.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildGame, serve } from './build.mjs';
import { buildWorld } from './collision-sweep.mjs';
import { runLongDrive } from './longdrive.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const COLLIDE = process.argv.includes('--collide');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const REGIONS = arg('--regions', 'miami-beach,miami-downtown').split(',');
const KM = +arg('--km', 10);
const EVERY = +arg('--every', 150);
const SPEED = 18; // m/s the player car is moved along the way
const JSON_OUT = arg('--json', '');
const SHOTS = arg('--shots', '');
const SPOTS_IN = arg('--spots', '');
const t0 = Date.now();
const log = (s) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)} s] ${s}`);

export const CLASSES = ['unbuilt', 'sidewalk', 'median', 'curb', 'grass', 'sand', 'wood', 'building', 'water', 'overlap', 'against'];

function wayOf(region) {
  const W = buildWorld(region);
  const path = [];
  let lx = NaN, lz = NaN;
  runLongDrive(W, {
    region, seed: +arg('--seed', 1), spec: 'sedan', km: KM + 1, maxSteps: Math.round(KM * 1000 / 3 * 60),
    onStep(step, car) {
      const d = Math.hypot(car.x - lx, car.z - lz);
      if (!(d < 2)) { path.push(+car.x.toFixed(2), +car.z.toFixed(2)); lx = car.x; lz = car.z; }
    },
  });
  // Cut at KM.
  let acc = 0;
  for (let i = 2; i < path.length; i += 2) {
    acc += Math.hypot(path[i] - path[i - 2], path[i + 1] - path[i - 1]);
    if (acc > KM * 1000) { path.length = i; break; }
  }
  return { path, km: acc / 1000 };
}

// ---- in the page ----
function pageSetup() {
  const g = window.__rw;
  g.loop.stop();
  for (const k of ['car', 'foot', 'boat', 'plane', 'heli', 'first']) g.progress.medals['hint_' + k] = 'bronze';
  if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
  if (g.daynight && g.daynight.setHour) g.daynight.setHour(13);
  const city = g.city, M = g.cityMesh.userData.materials;
  // The near tiles hand their arrays back once on the GPU (realcity.js
  // releaseArray): keep a copy of each, and build the tiles again.
  let anyAttr = null;
  g.cityMesh.traverse((o) => { if (!anyAttr && o.isMesh && o.geometry && o.geometry.attributes.position) anyAttr = o.geometry.attributes.position; });
  const BA = Object.getPrototypeOf(anyAttr);
  let proto = BA;
  while (proto && !Object.prototype.hasOwnProperty.call(proto, 'onUpload')) proto = Object.getPrototypeOf(proto);
  const onUpload0 = proto.onUpload;
  proto.onUpload = function (cb) {
    return onUpload0.call(this, function () {
      if (this.array && (this.itemSize === 3 || this.itemSize === 1)) this.__arr = this.array.slice();
      return cb.call(this);
    });
  };
  g.cityMesh.userData.stream.reset();
  const KIND = new Map([
    [M.asphaltMat, 'asphalt'], [M.groundMat, 'ground'], [M.landMat, 'grass'], [M.sidewalkMat, 'paved'],
    [M.grassMat, 'grass'], [M.woodMat, 'wood'], [M.sandMat, 'sand'], [M.lotSandMat, 'sand'], [M.farMat, 'far'],
  ]);
  const ROOF = new Set([M.glass, M.brick, M.office, M.stucco, M.siding, M.corrugated, M.roofing, M.shopfront, M.havana]);
  // Triangles of the ground meshes in 4 m cells, per mesh (static: built once).
  const CELL = 4;
  const meshTris = new WeakMap();
  const trisOf = (m) => {
    let T = meshTris.get(m);
    if (T) return T;
    const pos = m.geometry.attributes.position, idx = m.geometry.index;
    const PA = pos.array || pos.__arr, IA = idx ? idx.array || idx.__arr : null;
    if (!PA || (idx && !IA)) return (meshTris.set(m, { P: null, grid: new Map() }), meshTris.get(m));
    m.updateMatrixWorld(true);
    const e = m.matrixWorld.elements;
    const n = idx ? idx.count : pos.count;
    const P = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const k = idx ? IA[i] : i;
      const x = PA[k * 3], y = PA[k * 3 + 1], z = PA[k * 3 + 2];
      P[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
      P[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      P[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
    const grid = new Map();
    for (let t = 0; t < n / 3; t++) {
      const o = t * 9;
      const ax = P[o], az = P[o + 2], bx = P[o + 3], bz = P[o + 5], cx = P[o + 6], cz = P[o + 8];
      if (Math.abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az)) < 1e-4) continue; // a wall
      const i0 = Math.floor(Math.min(ax, bx, cx) / CELL), i1 = Math.floor(Math.max(ax, bx, cx) / CELL);
      const j0 = Math.floor(Math.min(az, bz, cz) / CELL), j1 = Math.floor(Math.max(az, bz, cz) / CELL);
      if ((i1 - i0 + 1) * (j1 - j0 + 1) > 4000) continue; // the sea-wide land rim
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const key = i * 100003 + j;
        let l = grid.get(key);
        if (!l) grid.set(key, (l = []));
        l.push(o);
      }
    }
    T = { P, grid };
    meshTris.set(m, T);
    return T;
  };
  const yIn = (P, o, x, z) => {
    const ax = P[o], ay = P[o + 1], az = P[o + 2], bx = P[o + 3], by = P[o + 4], bz = P[o + 5], cx = P[o + 6], cy = P[o + 7], cz = P[o + 8];
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
    const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
    const l3 = 1 - l1 - l2;
    if (l1 < -1e-5 || l2 < -1e-5 || l3 < -1e-5) return NaN;
    return l1 * ay + l2 * by + l3 * cy;
  };
  let ground = [], roofs = [];
  const gatherMeshes = (px, pz) => {
    ground = []; roofs = [];
    g.cityMesh.updateMatrixWorld(true);
    g.cityMesh.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || !o.geometry || !o.geometry.attributes.position) return;
      let vis = true;
      for (let p = o; p; p = p.parent) if (!p.visible) { vis = false; break; }
      if (!vis) return;
      const kind = KIND.get(o.material), roof = ROOF.has(o.material);
      if (!kind && !roof) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      const s = o.geometry.boundingSphere, e = o.matrixWorld.elements;
      if (Math.hypot(s.center.x + e[12] - px, s.center.z + e[14] - pz) > s.radius + 140) return;
      (kind ? ground : roofs).push([o, kind]);
    });
  };
  // What is drawn under (x, z): the top ground surface below 2 m.
  const HIT = { kind: '', y: 0 };
  const under = (x, z) => {
    HIT.kind = ''; HIT.y = -Infinity;
    const key = Math.floor(x / CELL) * 100003 + Math.floor(z / CELL);
    for (const [m, kind] of ground) {
      const T = trisOf(m), l = T.grid.get(key);
      if (!l) continue;
      for (let q = 0; q < l.length; q++) {
        const y = yIn(T.P, l[q], x, z);
        if (y === y && y < 2 && y > HIT.y) { HIT.y = y; HIT.kind = kind; }
      }
    }
    return HIT;
  };
  const roofAbove = (x, z) => {
    const key = Math.floor(x / CELL) * 100003 + Math.floor(z / CELL);
    for (const [m] of roofs) {
      const T = trisOf(m), l = T.grid.get(key);
      if (!l) continue;
      for (let q = 0; q < l.length; q++) {
        const y = yIn(T.P, l[q], x, z);
        if (y === y && y > 2.5) return true;
      }
    }
    return false;
  };
  const inBox = (x, z) => {
    if (typeof city.buildingsNear !== 'function') return false;
    const ids = [];
    city.buildingsNear(x - 1, z - 1, x + 1, z + 1, ids);
    for (const i of ids) { const b = city.buildings[i]; if (x > b.x0 + 0.2 && x < b.x1 - 0.2 && z > b.z0 + 0.2 && z < b.z1 - 0.2) return true; }
    return false;
  };
  // Edges near a point (a 32 m grid over the node lines).
  const EG = new Map();
  for (const e of city.edges) {
    const a = city.nodes[e.a], b = city.nodes[e.b];
    const n = Math.max(1, Math.ceil(e.length / 16));
    const seen = new Set();
    for (let s = 0; s <= n; s++) {
      const x = a.x + ((b.x - a.x) * s) / n, z = a.z + ((b.z - a.z) * s) / n;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        const k = (Math.floor(x / 32) + di) * 100003 + Math.floor(z / 32) + dj;
        if (seen.has(k)) continue;
        seen.add(k);
        let l = EG.get(k);
        if (!l) EG.set(k, (l = []));
        l.push(e);
      }
    }
  }
  const geo = city.roadGeo;
  // Is a car at (x, z) facing h against the lane (or parking lane) it is in?
  // null where it is in no edge's strip or near a node (junction, turn).
  const against = (x, z, h) => {
    const l = EG.get(Math.floor(x / 32) * 100003 + Math.floor(z / 32));
    if (!l) return null;
    let best = null, bd = Infinity;
    for (const e of l) {
      if (e.ped) continue;
      const a = city.nodes[e.a];
      const d = (x - a.x) * e.ux + (z - a.z) * e.uz;
      if (d < 0 || d > e.length) continue;
      const s = -(x - a.x) * e.uz + (z - a.z) * e.ux;
      const mid = (e.off || 0) + (geo && geo.eoff ? geo.eoff[e.id] : 0);
      const o = Math.abs(s - mid) - e.width / 2;
      if (o < bd) { bd = o; best = { e, d, s, mid }; }
    }
    if (!best || bd > 0.3) return null;
    const { e, d, s, mid } = best;
    const jr = Math.max(e.width, 12);
    if (d < jr || d > e.length - jr) return null;
    const dot = Math.cos(h) * e.ux + Math.sin(h) * e.uz;
    if (Math.abs(dot) < 0.7) return null; // across (a lot bay, a turn)
    let want = 1;
    if (e.lanesB > 0) {
      const divide = mid - e.width / 2 + 0.3 + (e.parkL || 0) + e.lanesB * e.laneW + (e.center || 0) / 2;
      want = s > divide ? 1 : -1;
    }
    return { bad: dot * want < 0, edge: e.id, street: e.name || '' };
  };
  // ---- the cars in view ----
  const parked = g.systems.find((s) => s.name === 'parked');
  const vehId = new WeakMap();
  let nextId = 1;
  const SPECS = window.__rwLotSpecs;
  const srcOf = (v) => (v.parked ? 'liveParked' : v.spec && v.spec.id === 'police' ? 'police' : v.traffic ? 'traffic' : v.siren || v.onCall ? 'service' : 'other');
  const cars = (px, pz) => {
    const out = [];
    const f = parked && parked.carField, nLot = parked && parked.lotField ? parked.lotField.n : 0;
    if (f) for (let i = 0; i < f.n; i++) {
      if (Math.hypot(f.x[i] - px, f.z[i] - pz) > 120) continue;
      const sp = SPECS[f.spec[i]];
      out.push({ src: i < nLot ? 'lot' : 'curb', id: (i < nLot ? 'L' : 'C') + Math.round(f.x[i] * 2) + ',' + Math.round(f.z[i] * 2), x: f.x[i], z: f.z[i], h: f.yaw[i], hl: sp.length / 2, hw: sp.width / 2, spec: sp.id });
    }
    for (const v of g.vehicles) {
      if (v === g.player.vehicle || v.removed || v.kind !== 'car' || !v.spec) continue;
      if (Math.hypot(v.x - px, v.z - pz) > 120) continue;
      if (!vehId.has(v)) vehId.set(v, nextId++);
      out.push({ src: srcOf(v), id: 'V' + vehId.get(v), x: v.x, z: v.z, h: v.heading, hl: v.spec.length / 2, hw: v.spec.width / 2, spec: v.spec.id, v });
    }
    return out;
  };
  const rectDepth = (A, B) => {
    // Separating axes of two oriented rectangles: the least overlap.
    let d = Infinity;
    for (const R of [A, B]) for (let k = 0; k < 2; k++) {
      const ax = k ? -Math.sin(R.h) : Math.cos(R.h), az = k ? Math.cos(R.h) : Math.sin(R.h);
      const proj = (Q) => Math.abs(Math.cos(Q.h) * ax + Math.sin(Q.h) * az) * Q.hl + Math.abs(-Math.sin(Q.h) * ax + Math.cos(Q.h) * az) * Q.hw;
      const c = Math.abs((B.x - A.x) * ax + (B.z - A.z) * az);
      d = Math.min(d, proj(A) + proj(B) - c);
    }
    return d;
  };
  const IN = 0.3;
  const classify = (c, list) => {
    const cs = Math.cos(c.h), sn = Math.sin(c.h);
    const pt = (a, b) => [c.x + cs * a - sn * b, c.z + sn * a + cs * b];
    const hl = Math.max(0.2, c.hl - IN), hw = Math.max(0.2, c.hw - IN);
    const P = [pt(0, 0), pt(hl, hw), pt(hl, -hw), pt(-hl, hw), pt(-hl, -hw)];
    const res = [];
    const hits = P.map(([x, z]) => { const h = under(x, z); return { kind: h.kind, y: h.y }; });
    const raised = (h) => h.kind && h.kind !== 'asphalt' && h.kind !== 'far' && h.y > 0.08;
    const m = hits[0];
    const surf = typeof city.surfaceAt === 'function' ? city.surfaceAt(c.x, c.z) : -1;
    if (m.kind === 'far') res.push('unbuilt');
    else if (!m.kind) res.push('water');
    else if (m.kind === 'paved' || m.kind === 'ground') { if (raised(m)) res.push(surf === 3 ? 'median' : 'sidewalk'); }
    else if (m.kind === 'grass') res.push(surf === 3 ? 'median' : 'grass');
    else if (m.kind === 'sand') res.push('sand');
    else if (m.kind === 'wood') res.push('wood');
    if (!res.length && hits.slice(1).some(raised)) res.push('curb');
    if (P.some(([x, z]) => roofAbove(x, z)) || inBox(c.x, c.z)) res.push('building');
    for (const o of list) if (o !== c && rectDepth(c, o) > 0.3) { res.push('overlap'); break; }
    if (c.src === 'curb' || c.src === 'liveParked' || c.src === 'traffic') {
      const a = against(c.x, c.z, c.h);
      if (a && a.bad && !(c.v && c.v.ai && c.v.ai.reverse)) res.push('against');
    }
    return { res, hits };
  };
  // ---- drive and sample ----
  const R = (window.__ca = { seen: {}, bad: {}, examples: {}, samples: 0, worst: [], hist: {} });
  window.__caSample = () => {
    const v = g.player.vehicle, px = v.x, pz = v.z;
    gatherMeshes(px, pz);
    const list = cars(px, pz);
    if (R.samples === 0 && window.__caProbe) {
      const H = {};
      for (let i = -40; i <= 40; i++) for (let j = -40; j <= 40; j++) { const h = under(px + i, pz + j); const k = (h.kind || 'none') + (h.y > 0.08 ? '^' : ''); H[k] = (H[k] || 0) + 1; }
      R.probe = { H, ground: ground.map(([m, k]) => k + ':' + (m.geometry.attributes.position.array ? 'a' : m.geometry.attributes.position.__arr ? 'c' : '-')).join(' '), roofs: roofs.length, mats: [...new Set([])] };
    }
    R.samples++;
    for (const c of list) {
      R.seen[c.src] = R.seen[c.src] || new Set();
      R.seen[c.src].add(c.id);
      const { res, hits } = classify(c, list);
      const hk = c.src + ':' + hits.map((h) => (h.kind || 'none') + (h.y > 0.08 ? '^' : '')).join(',');
      R.hist[hk] = (R.hist[hk] || 0) + 1;
      for (const k of res) {
        const key = k + '|' + c.src;
        R.bad[key] = R.bad[key] || new Set();
        if (R.bad[key].has(c.id)) continue;
        R.bad[key].add(c.id);
        const ex = (R.examples[key] = R.examples[key] || []);
        const rec = { x: +c.x.toFixed(1), z: +c.z.toFixed(1), h: +c.h.toFixed(2), spec: c.spec, mid: hits[0].kind + '@' + (hits[0].y === -Infinity ? '-' : hits[0].y.toFixed(2)) };
        if (ex.length < 10) ex.push(rec);
        if (k === 'sidewalk' || k === 'median' || k === 'building' || k === 'water') R.worst.push({ cls: k, src: c.src, ...rec });
      }
    }
    return list.length;
  };
  window.__caSummary = () => {
    const seen = {}, bad = {};
    for (const k in R.seen) seen[k] = R.seen[k].size;
    for (const k in R.bad) bad[k] = R.bad[k].size;
    return { samples: R.samples, seen, bad, examples: R.examples, worst: R.worst, hist: R.hist, probe: R.probe };
  };
  window.__caRegister = () => 0;
}

async function runRegion(page, base, region, spotsIn) {
  const { path, km } = wayOf(region);
  log(`${region}: way ${km.toFixed(1)} km, ${path.length / 2} points`);
  await page.goto(`${base}/?autostart&map=${region}`);
  await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 180000 });
  await page.addStyleTag({ content: 'body > :not(canvas) { visibility: hidden !important; }' });
  await page.evaluate(() => {
    // The lot car models by spec index (the field's spec numbers).
    const g = window.__rw, p = g.systems.find((s) => s.name === 'parked');
    window.__rwLotSpecs = p && p.carSpecs ? p.carSpecs.map((id) => { const v = g.debug.spawnCar(id, 0, -5000, 0); const r = { id, length: v.spec.length, width: v.spec.width }; g.removeVehicle(v); return r; }) : null;
  });
  const specs = await page.evaluate(() => !!window.__rwLotSpecs);
  if (!specs) throw new Error('parked.carSpecs missing: the audit needs the lot car models by index');
  await page.evaluate(pageSetup);
  if (process.argv.includes('--probe')) await page.evaluate(() => { window.__caProbe = 1; });
  if (process.argv.includes('--collide')) await page.evaluate(() => { window.__caCollide = 1; });
  await page.evaluate((path) => {
    const g = window.__rw, p = g.player;
    let v = p.vehicle;
    if (!v || v.kind !== 'car') { if (v) { v.driver = null; p.vehicle = null; g.setPlayerMode('foot'); } v = g.debug.spawnCar('sedan', path[0], path[1], 0); g.enterVehicle(v); }
    // The audit car passes through the other cars (game.js pair loop): moved at a steady speed
    // it never brakes, and its rams put traffic on the curb and set off police chases that the
    // audit then counted as the game's own placement (Ocean Drive (4953,-117), (4943,-66)).
    v.ghost = !window.__caCollide;
    window.__caPath = path;
    window.__caAt = { i: 0, f: 0 };
  }, path);
  const drive = (metres) => page.evaluate(([m, sp]) => {
    const g = window.__rw, v = g.player.vehicle, P = window.__caPath, A = window.__caAt, N = P.length / 2;
    let left = m, k = 0;
    const W = (window.__caSteps = window.__caSteps || { n: 0, sum: 0, worst: 0, over16: 0, stalls: 0 });
    while (left > 0 && A.i < N - 1) {
      let step = sp / 60;
      left -= step;
      while (step > 0 && A.i < N - 1) {
        const dx = P[2 * A.i + 2] - P[2 * A.i], dz = P[2 * A.i + 3] - P[2 * A.i + 1], L = Math.hypot(dx, dz) || 1e-6;
        const r = (1 - A.f) * L;
        if (step < r) { A.f += step / L; step = 0; } else { step -= r; A.i++; A.f = 0; }
      }
      const i = Math.min(A.i, N - 2);
      const dx = P[2 * i + 2] - P[2 * i], dz = P[2 * i + 3] - P[2 * i + 1], h = Math.atan2(dz, dx);
      v.x = v.px = P[2 * i] + dx * A.f; v.z = v.pz = P[2 * i + 1] + dz * A.f;
      v.heading = v.pheading = h; v.vx = Math.cos(h) * sp; v.vz = Math.sin(h) * sp; v.speed = sp;
      const t0 = performance.now(), gt = g.time;
      g.step(1 / 60);
      const ms = performance.now() - t0;
      W.n++; W.sum += ms; if (ms > W.worst) W.worst = ms; if (ms > 16) W.over16++;
      if (!(g.time > gt)) W.stalls++;
      const pol = g.police;
      if (pol && pol.stars > (window.__caStars || 0)) window.__caStars = pol.stars;
      if (++k % 15 === 0) g.draw(1, 15 / 60);
    }
    return A.i >= N - 2;
  }, [metres, SPEED]);
  const T = { drive: 0, settle: 0, sample: 0 };
  const settle = () => page.evaluate(() => {
    const g = window.__rw, v = g.player.vehicle;
    v.vx = v.vz = v.speed = 0;
    // The near tiles round the player built (as the phone has them by the
    // time it gets there), then a second for the fields.
    g.cityMesh.userData.stream.flush({ position: { x: v.x, y: 2, z: v.z } }, 150);
    for (let k = 0; k < 60; k++) { const x = v.x, z = v.z, h = v.heading; g.step(1 / 60); v.x = v.px = x; v.z = v.pz = z; v.heading = v.pheading = h; v.vx = v.vz = 0; if (k % 15 === 0) g.draw(1, 0.25); }
    g.draw(1, 1 / 60);
  });
  let done = false, n = 0;
  while (!done) {
    let t = Date.now();
    done = await drive(EVERY);
    T.drive += Date.now() - t; t = Date.now();
    await settle();
    T.settle += Date.now() - t; t = Date.now();
    await page.evaluate(() => window.__caSample());
    T.sample += Date.now() - t;
    if (++n % 10 === 0) log(`${region}: ${n} samples (s: drive ${T.drive / 1000 | 0}, settle ${T.settle / 1000 | 0}, sample ${T.sample / 1000 | 0})`);
  }
  const sum = await page.evaluate(() => window.__caSummary());
  sum.maxStars = await page.evaluate(() => window.__caStars || 0);
  sum.collide = process.argv.includes('--collide');
  sum.steps = await page.evaluate(() => { const W = window.__caSteps || { n: 0, sum: 0, worst: 0, over16: 0, stalls: 0 }; return { n: W.n, meanMs: +(W.sum / Math.max(1, W.n)).toFixed(2), worstMs: +W.worst.toFixed(1), over16: W.over16, stalls: W.stalls, vehicles: window.__rw.vehicles.length }; });
  log(`${region}: steps ${JSON.stringify(sum.steps)}`);
  log(`${region}: most wanted stars during the drive: ${sum.maxStars}`);
  sum.km = +km.toFixed(2);
  // ---- pictures of the worst spots ----
  const shots = [];
  if (SHOTS) {
    let spots = spotsIn ? spotsIn.filter((s) => s.region === region) : null;
    if (!spots) {
      // Three apart from each other, the curb and median cars first.
      const order = { sidewalk: 0, median: 1, building: 2, water: 3 };
      const w = sum.worst.slice().sort((a, b) => order[a.cls] - order[b.cls]);
      spots = [];
      for (const c of w) {
        if (spots.length >= 2) break;
        if (spots.every((s) => Math.hypot(s.x - c.x, s.z - c.z) > 150)) spots.push({ region, ...c });
      }
    }
    for (const s of spots) {
      const k = shots.length + (spotsIn ? 0 : 0);
      const file = `${SHOTS}-${region.replace('miami-', '')}-${k + 1}.png`;
      await page.evaluate((s) => {
        const g = window.__rw, v = g.player.vehicle;
        // 14 m back along the car's heading, 6 m to the side, facing it.
        const bx = s.x - Math.cos(s.h) * 14 - Math.sin(s.h) * 5, bz = s.z - Math.sin(s.h) * 14 + Math.cos(s.h) * 5;
        const h = Math.atan2(s.z - bz, s.x - bx);
        g.cityMesh.userData.stream.flush({ position: { x: bx, y: 2, z: bz } }, 160);
        for (let k = 0; k < 150; k++) { v.x = v.px = bx; v.z = v.pz = bz; v.heading = v.pheading = h; v.vx = v.vz = v.speed = 0; g.step(1 / 60); if (k % 15 === 0) g.draw(1, 0.25); }
        v.x = v.px = bx; v.z = v.pz = bz; v.heading = v.pheading = h;
        g.snapCam();
        for (let k = 0; k < 4; k++) g.draw(1, 1 / 60);
      }, s);
      await page.screenshot({ path: file });
      shots.push({ file, ...s });
    }
  }
  return { region, ...sum, shots };
}

const priv = process.env.DRIVE_BUILD || join(tmpdir(), 'rustwater-caraudit-build');
if (!process.argv.includes('--no-build')) await buildGame({ minify: false, outDir: priv });
const server = await serve(0, priv);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
page.setDefaultTimeout(900000);
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + (e.stack || String(e)).slice(0, 400)));
const base = `http://127.0.0.1:${server.address().port}`;
const spotsIn = SPOTS_IN ? JSON.parse(fs.readFileSync(SPOTS_IN, 'utf8')).flatMap((r) => r.shots || []) : null;
const out = [];
let fail = 0;
for (const region of REGIONS) {
  const r = await runRegion(page, base, region, spotsIn);
  out.push(r);
  console.log(`\n${region}: ${r.km} km, ${r.samples} samples; cars seen: ${Object.entries(r.seen).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  const keys = Object.keys(r.bad).sort();
  if (!keys.length) console.log('  no car out of place');
  for (const k of keys) console.log(`  ${k.padEnd(22)} ${String(r.bad[k]).padStart(4)}  e.g. ${r.examples[k].slice(0, 3).map((e) => `(${e.x}, ${e.z}) ${e.spec} ${e.mid}`).join('; ')}`);
  // Under --collide the rams put cars on curbs and sidewalks by design: only
  // cars pushed into buildings or the water, or a stalled clock, fail it.
  const failCls = COLLIDE ? /^(building|water)\|/ : /^(sidewalk|median|building|water)\|/;
  for (const k of keys) if (failCls.test(k)) fail += r.bad[k];
  if (COLLIDE && r.steps && r.steps.stalls) fail += r.steps.stalls;
  for (const s of r.shots) console.log(`  shot ${s.file}: ${s.cls} ${s.src} (${s.x}, ${s.z})`);
}
if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify(out.map((r) => ({ ...r, worst: r.worst.slice(0, 40) })), null, 1));
console.log(errors.length ? 'page errors:\n' + errors.join('\n') : 'no page errors');
console.log(COLLIDE ? `cars in buildings or water, stalled steps (solid audit car): ${fail}` : `cars on sidewalks, medians, in buildings or water: ${fail}`);
await browser.close();
server.close();
process.exit(errors.length || fail ? 1 : 0);
