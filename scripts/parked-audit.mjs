// Parked car and wall audit (R6): in every Miami region and the classic
// island, (a) every parked car the game can show, as the footprint of the
// model it may get, checked against the building boxes, the solid props
// (street props, lot features, barriers, landmarks, sea walls and rails),
// the other parked cars, and the surface (a curb car on the carriageway
// between its curbs, a lot car on its lot or the road); (b) scripted
// walkers (the player on foot and an NPC ped) and a driven car pushed into
// building walls at many sample points, and walkers into parked and moving
// cars, with the final and the worst positions checked against the solids.
//
//   node scripts/parked-audit.mjs [--region miami-beach] [--walls 120] [--json out.json]
//
// Pure logic: the modules the game steps, no three.js scene, no DOM.
// auditParked() and auditWalls() are also run by test/parked-audit.test.js.
import fs from 'node:fs';
import { REGION_IDS } from '../src/world/regions.js';
import { generateCity } from '../src/world/citygen.js';
import { VEHICLE_SPECS, createVehicle, stepVehicle, vehicleCorners } from '../src/entities/vehicle.js';
import { createWalker, stepWalker } from '../src/entities/onfoot.js';
import { createPed, stepPed } from '../src/systems/peds.js';
import { createRng } from '../src/core/rng.js';
import { LOT_CAR_SPECS } from '../src/render/lotmesh.js';
import { createParkedLotField, createParkedCurbField } from '../src/render/parkedfield.js';
import * as PK from '../src/systems/parked.js';
import * as FP from '../src/world/footprint.js';
import { lotDressCache, blockedBays, bayCount } from '../src/world/lots.js';
import { curbsAt, onJunction } from '../src/world/junctions.js';
import { buildWorld } from './collision-sweep.mjs';
import { makeFightGame } from '../test/fightgame.js';
const { createParkedCars } = PK;

const DT = 1 / 60;
const CELL = 32;
export const TOL = 0.05; // m two footprints may touch by
export const SURF_TOL = 0.25; // m a corner may stand past a curb (the gutter's rounding)

// ---- footprint geometry (an oriented rectangle: center, yaw, half sizes) ----
// How far rectangle A and an axis-aligned box overlap (<= 0: apart).
export function rectBoxDepth(x, z, yaw, hl, hw, x0, z0, x1, z1) {
  const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const bx = (x0 + x1) / 2, bz = (z0 + z1) / 2, ex = (x1 - x0) / 2, ez = (z1 - z0) / 2;
  const dx = bx - x, dz = bz - z;
  let d = Infinity;
  d = Math.min(d, hl * c + hw * s + ex - Math.abs(dx));
  d = Math.min(d, hl * s + hw * c + ez - Math.abs(dz));
  d = Math.min(d, hl + ex * c + ez * s - Math.abs(dx * cs + dz * sn));
  d = Math.min(d, hw + ex * s + ez * c - Math.abs(-dx * sn + dz * cs));
  return d;
}
// How far a circle is inside rectangle A (<= 0: apart).
export function rectCircleDepth(x, z, yaw, hl, hw, cx, cz, r) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const dx = cx - x, dz = cz - z;
  const lx = dx * cs + dz * sn, lz = -dx * sn + dz * cs;
  const qx = Math.max(-hl, Math.min(hl, lx)), qz = Math.max(-hw, Math.min(hw, lz));
  const ox = lx - qx, oz = lz - qz;
  if (ox === 0 && oz === 0) return r + Math.min(hl - Math.abs(lx), hw - Math.abs(lz));
  return r - Math.hypot(ox, oz);
}
// Two rectangles (separating axes).
export function rectRectDepth(a, b) {
  const ax = [Math.cos(a.yaw), Math.sin(a.yaw)], bx = [Math.cos(b.yaw), Math.sin(b.yaw)];
  const axes = [ax, [-ax[1], ax[0]], bx, [-bx[1], bx[0]]];
  const dx = b.x - a.x, dz = b.z - a.z;
  let d = Infinity;
  for (const [ux, uz] of axes) {
    const ra = a.hl * Math.abs(ax[0] * ux + ax[1] * uz) + a.hw * Math.abs(-ax[1] * ux + ax[0] * uz);
    const rb = b.hl * Math.abs(bx[0] * ux + bx[1] * uz) + b.hw * Math.abs(-bx[1] * ux + bx[0] * uz);
    d = Math.min(d, ra + rb - Math.abs(dx * ux + dz * uz));
  }
  return d;
}
function shapeDepth(car, s) {
  if (s.kind === 0) return rectBoxDepth(car.x, car.z, car.yaw, car.hl, car.hw, s.x0, s.z0, s.x1, s.z1);
  if (s.kind === 1) return rectCircleDepth(car.x, car.z, car.yaw, car.hl, car.hw, s.x, s.z, s.r);
  // A capsule: its centerline sampled every 0.2 m.
  const L = Math.hypot(s.x1 - s.x0, s.z1 - s.z0), n = Math.max(1, Math.ceil(L / 0.2));
  let d = -Infinity;
  for (let k = 0; k <= n; k++) d = Math.max(d, rectCircleDepth(car.x, car.z, car.yaw, car.hl, car.hw, s.x0 + ((s.x1 - s.x0) * k) / n, s.z0 + ((s.z1 - s.z0) * k) / n, s.r));
  return d;
}

// ---- the world ----
const read = (id) => JSON.parse(fs.readFileSync(new URL(`../src/world/data/${id}.json`, import.meta.url), 'utf8'));
export function auditWorld(id) {
  if (id === 'island') return buildWorld(id, generateCity());
  return buildWorld(id);
}
export { read };

// Shapes (buildings apart) of every layer over a rectangle: fn(shape).
function eachSolidNear(W, x0, z0, x1, z1, fn) {
  const col = W.collision;
  const layers = [col.lotLayer, col.layerNamed('props'), col.layerNamed('edges')];
  for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) {
    for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
      for (const L of layers) {
        if (!L) continue;
        const list = L.cell(cx, cz);
        for (let i = 0; i < list.length; i++) fn(list[i]);
      }
    }
  }
  const st = staticGrid(W);
  for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) {
    for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
      const list = st.get(cx * 65536 + cz);
      if (list) for (const s of list) fn(s);
    }
  }
}
function staticGrid(W) {
  if (W._st) return W._st;
  const m = new Map();
  const put = (s, x0, z0, x1, z1) => {
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) {
      for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
        const k = cx * 65536 + cz;
        if (!m.has(k)) m.set(k, []);
        m.get(k).push(s);
      }
    }
  };
  // The static circles (barriers, landmarks); the boxes are the buildings.
  for (const s of W.statics.circles) put(s, s.x - s.r, s.z - s.r, s.x + s.r, s.z + s.r);
  W._st = m;
  return m;
}
function buildingGrid(W) {
  if (W._bg) return W._bg;
  const m = new Map();
  for (const b of W.city.buildings) {
    for (let cx = Math.floor(b.x0 / CELL); cx <= Math.floor(b.x1 / CELL); cx++) {
      for (let cz = Math.floor(b.z0 / CELL); cz <= Math.floor(b.z1 / CELL); cz++) {
        const k = cx * 65536 + cz;
        if (!m.has(k)) m.set(k, []);
        m.get(k).push(b);
      }
    }
  }
  W._bg = m;
  return m;
}
export function buildingsAt(W, x0, z0, x1, z1, fn) {
  const g = buildingGrid(W);
  const seen = new Set();
  for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) {
    for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
      const list = g.get(cx * 65536 + cz);
      if (list) for (const b of list) if (!seen.has(b)) { seen.add(b); fn(b); }
    }
  }
}

// ---- the parked cars ----
const specLen = (id) => VEHICLE_SPECS[id];
// The curb spots' street rule (systems/parked.js laneOk) for a curb spot.
function curbLaneOk(city, s, tmp) {
  if (s.start) return true;
  let best = null, bd = 1e9;
  const listed = typeof city.edgesNear === 'function';
  if (listed) city.edgesNear(s.x, s.z, 14, tmp);
  const n = listed ? tmp.length : city.edges.length;
  for (let k = 0; k < n; k++) {
    const e = city.edges[listed ? tmp[k] : k];
    const a = city.nodes[e.a], b = city.nodes[e.b];
    const l = e.length || Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const ux = e.ux ?? (b.x - a.x) / l, uz = e.uz ?? (b.z - a.z) / l;
    const t = Math.max(0, Math.min(l, (s.x - a.x) * ux + (s.z - a.z) * uz));
    const d = Math.hypot(s.x - (a.x + ux * t), s.z - (a.z + uz * t));
    if (d < bd) { bd = d; best = e; }
  }
  if (!best) return true;
  if (best.parkL !== undefined || best.parkR !== undefined) {
    const a = city.nodes[best.a];
    const right = (s.x - a.x) * -best.uz + (s.z - a.z) * best.ux > 0;
    return !!(right ? best.parkR : best.parkL);
  }
  return !best.avenue && !best.bridge && !best.causeway;
}
// Is a listed lot bay one of its lot's blocked bays (lots.js blockedBays)?
function lotSpotBlocked(city, s, lotField) {
  const lot = lotField ? lotField.lotAt(s.x, s.z) : null;
  if (!lot) return false;
  const feats = lotDressCache(city).get(lot);
  const blocked = blockedBays(feats);
  let k = 0;
  for (const f of feats) {
    if (f.kind !== 'bay') continue;
    const nb = bayCount(f), ca = Math.cos(f.heading), sa = Math.sin(f.heading), half = (nb * 2.5) / 2;
    for (let b = 0; b < nb; b++, k++) {
      const o = -half + (b + 0.5) * 2.5;
      if (Math.abs(f.x + ca * o - s.x) < 0.3 && Math.abs(f.z + sa * o - s.z) < 0.3) return blocked[k] === 1;
    }
  }
  return false;
}

// Every parked car the game can show: { src, x, z, yaw, hl, hw, lot, spec }.
// src: 'spot' (a curb spot's live car), 'lotspot' (a listed lot bay's live
// car), 'bay' (a static lot car), 'curb' (a static curb car). A live spot
// gets the longest model it may be given.
export function parkedCars(W) {
  const city = W.city;
  const cars = [];
  const b = city.bounds || { x0: -city.size, z0: -city.size, x1: city.size, z1: city.size };
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, range = Math.hypot(b.x1 - b.x0, b.z1 - b.z0) / 2 + 50;
  const lotField = city.lots && city.lots.length ? createParkedLotField(city, { range }) : null;
  const tmp = [];
  // The spots' grid (systems/parked.js index: every spot).
  const spotGrid = new Map();
  for (const s of city.parkingSpots) {
    const k = Math.floor(s.x / 16) * 65536 + Math.floor(s.z / 16);
    if (!spotGrid.has(k)) spotGrid.set(k, []);
    spotGrid.get(k).push(s);
  }
  const spotNear = (x, z, r) => {
    for (let i = Math.floor((x - r) / 16); i <= Math.floor((x + r) / 16); i++) {
      for (let j = Math.floor((z - r) / 16); j <= Math.floor((z + r) / 16); j++) {
        const l = spotGrid.get(i * 65536 + j);
        if (l) for (const s of l) if (Math.hypot(s.x - x, s.z - z) <= r) return true;
      }
    }
    return false;
  };
  for (const s of city.parkingSpots) {
    if (s.lot ? lotSpotBlocked(city, s, lotField) : !curbLaneOk(city, s, tmp)) continue;
    const lot = s.lot && lotField ? lotField.lotAt(s.x, s.z) : null;
    // The models the game may park there (R6: systems/parked.js spotKinds).
    const kinds = PK.spotKinds ? PK.spotKinds(city, s, W.collision, lot) : (PK.PARKED_MIX[city.districtOf(s.x, s.z)] || PK.PARKED_MIX.midtown);
    if (!kinds.length) continue;
    let hl = 0, hw = 0, id = '';
    for (const k of kinds) { if (specLen(k).length / 2 > hl) { hl = specLen(k).length / 2; id = k; } hw = Math.max(hw, specLen(k).width / 2); }
    cars.push({ src: s.lot ? 'lotspot' : 'spot', x: s.x, z: s.z, yaw: s.heading, hl, hw, lot, spec: id });
  }
  if (lotField) {
    lotField.loadAll(cx, cz);
    lotField.eachCar((x, z, yaw, si, u, lot) => {
      if (!(u < 0.55)) return;
      const sp = VEHICLE_SPECS[LOT_CAR_SPECS[si]];
      cars.push({ src: 'bay', x, z, yaw, hl: sp.length / 2, hw: sp.width / 2, lot, spec: LOT_CAR_SPECS[si] });
    });
  }
  if (lotField && city.roadGeo && city.edges && city.edges.length) {
    // The game's station rules (systems/parked.js): clear of the curb spots'
    // cars and of the solid props and sea walls.
    const spotCars = cars.filter((c) => c.src === 'spot');
    const spotBlock = PK.spotKinds ? (x, z, yaw, hl, hw) => spotCars.some((o) => Math.abs(o.x - x) < 9 && Math.abs(o.z - z) < 9 && FP.rectRectDepth(x, z, yaw, hl, hw, o.x, o.z, o.yaw, o.hl, o.hw) > 0) : null;
    const solidAt = (x, z, yaw, hl, hw) => (PK.staticSolidAt && PK.staticSolidAt(city, x, z, yaw, hl, hw)) || FP.footprintInLayer(W.collision.layerNamed('props'), x, z, yaw, hl, hw) || FP.footprintInLayer(W.collision.layerNamed('edges'), x, z, yaw, hl, hw);
    const curb = createParkedCurbField(city, { range, spotNear, spotBlock, solidAt });
    curb.loadAll(cx, cz);
    curb.eachCar((x, z, yaw, si, eid) => {
      const sp = VEHICLE_SPECS[LOT_CAR_SPECS[si]];
      cars.push({ src: 'curb', x, z, yaw, hl: sp.length / 2, hw: sp.width / 2, lot: null, edge: eid, spec: LOT_CAR_SPECS[si] });
    });
  }
  return cars;
}

// Is (x, z) on the carriageway of some street (between its curbs) or on a
// junction's asphalt? (The island city, with no street geometry: onRoad.)
function onCarriageway(city, x, z, tmp) {
  const geo = city.roadGeo;
  if (!geo || typeof city.edgesNear !== 'function') return !!(city.onRoad && city.onRoad(x, z));
  if (onJunction(geo, x, z)) return true;
  city.edgesNear(x, z, 20, tmp);
  for (let k = 0; k < tmp.length; k++) {
    const e = city.edges[tmp[k]];
    if (!e || e.bridge) continue;
    const a = city.nodes[e.a];
    const t = (x - a.x) * e.ux + (z - a.z) * e.uz;
    if (t < -1 || t > e.length + 1) continue;
    const lat = (x - a.x) * -e.uz + (z - a.z) * e.ux;
    const C = curbsAt(geo, e, Math.max(0, Math.min(e.length, t)));
    if (lat >= C.l - SURF_TOL && lat <= C.r + SURF_TOL) return true;
  }
  return false;
}

// The counts: cars, and those overlapping a building, a solid prop, another
// parked car, or off their surface; by source. bad: up to 12 examples.
export function auditParked(W, { cars = parkedCars(W) } = {}) {
  const city = W.city;
  const by = {};
  const row = (src) => by[src] || (by[src] = { cars: 0, building: 0, prop: 0, car: 0, surface: 0 });
  const bad = [];
  const what = {};
  const note = (car, why, w) => { const k = car.src + '>' + why + ':' + w; what[k] = (what[k] || 0) + 1; if (bad.length < 12) bad.push({ src: car.src, why, x: +car.x.toFixed(1), z: +car.z.toFixed(1), spec: car.spec, what: w }); };
  // Car grid.
  const grid = new Map();
  cars.forEach((c, i) => {
    const k = Math.floor(c.x / 16) * 65536 + Math.floor(c.z / 16);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(i);
  });
  const tmp = [];
  const S = [0, 0];
  let pairs = 0;
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    const R = row(c.src);
    R.cars++;
    const hl = c.hl - TOL, hw = c.hw - TOL;
    const ext = hl + hw;
    // Buildings.
    let hitB = null;
    buildingsAt(W, c.x - ext, c.z - ext, c.x + ext, c.z + ext, (b) => {
      if (!hitB && rectBoxDepth(c.x, c.z, c.yaw, hl, hw, b.x0, b.z0, b.x1, b.z1) > 0) hitB = b;
    });
    if (hitB) { R.building++; note(c, 'building', hitB.kind); }
    // Solid props, lot features, sea walls (not the bay cars' own shapes).
    let hitP = null;
    const probe = { x: c.x, z: c.z, yaw: c.yaw, hl, hw };
    eachSolidNear(W, c.x - ext - 3, c.z - ext - 3, c.x + ext + 3, c.z + ext + 3, (s) => {
      if (hitP || s.tag === 'car' || s.tag === 'beach' || s.tag === 'gap') return;
      if (s.h <= 0.3) return;
      if (shapeDepth(probe, s) > 0) hitP = s;
    });
    if (hitP) { R.prop++; note(c, 'prop', hitP.ptype || hitP.tag); }
    // Other parked cars.
    let hitC = null;
    for (let gi = Math.floor((c.x - 8) / 16); gi <= Math.floor((c.x + 8) / 16) && !hitC; gi++) {
      for (let gj = Math.floor((c.z - 8) / 16); gj <= Math.floor((c.z + 8) / 16) && !hitC; gj++) {
        const l = grid.get(gi * 65536 + gj);
        if (!l) continue;
        for (const j of l) {
          if (j === i) continue;
          const o = cars[j];
          if (Math.abs(o.x - c.x) > 8 || Math.abs(o.z - c.z) > 8) continue;
          if (rectRectDepth(probe, { x: o.x, z: o.z, yaw: o.yaw, hl: o.hl - TOL, hw: o.hw - TOL }) > 0) { hitC = o; if (j > i) pairs++; break; }
        }
      }
    }
    if (hitC) { R.car++; note(c, 'car', hitC.src); }
    // Surface: the corners (and the middle) on the carriageway, or on a lot.
    let off = false;
    const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
    for (let q = 0; q < 5 && !off; q++) {
      const a = q === 4 ? 0 : q & 1 ? hl - 0.2 : -(hl - 0.2), bb = q === 4 ? 0 : q & 2 ? hw - 0.2 : -(hw - 0.2);
      S[0] = c.x + cs * a - sn * bb; S[1] = c.z + sn * a + cs * bb;
      // (A lot spot of a city with no lot data, the island's: not checked.)
      const lotOk = (c.lot !== null && typeof city.lotTypeAt === 'function' && city.lotTypeAt(S[0], S[1]) === 'carpark') || (c.src === 'lotspot' && !(city.lots && city.lots.length));
      if (!lotOk && !onCarriageway(city, S[0], S[1], tmp)) off = true;
    }
    if (off) { R.surface++; note(c, 'surface', ''); }
  }
  const total = { cars: 0, building: 0, prop: 0, car: 0, surface: 0 };
  for (const r of Object.values(by)) for (const k of Object.keys(total)) total[k] += r[k];
  total.pairs = pairs;
  return { by, total, bad, what };
}

// ---- walls: walkers, peds and a car pushed into buildings and cars ----
// Building wall sample points: the face midpoints and quarter points of
// buildings in a seeded pick, each approached from outside along the
// face normal (and 30 degrees off it).
function wallSamples(W, n, rng) {
  const out = [];
  const B = W.city.buildings;
  if (!B.length) return out;
  for (let t = 0; out.length < n && t < n * 30; t++) {
    const b = B[Math.floor(rng.next() * B.length)];
    if (b.h < 2) continue;
    const face = Math.floor(rng.next() * 4), f = 0.2 + 0.6 * rng.next();
    let x, z, nx = 0, nz = 0;
    if (face === 0) { x = b.x0; z = b.z0 + (b.z1 - b.z0) * f; nx = -1; } else if (face === 1) { x = b.x1; z = b.z0 + (b.z1 - b.z0) * f; nx = 1; } else if (face === 2) { z = b.z0; x = b.x0 + (b.x1 - b.x0) * f; nz = -1; } else { z = b.z1; x = b.x0 + (b.x1 - b.x0) * f; nz = 1; }
    // Start 4 m out, on ground, not inside another solid.
    const sx = x + nx * 4, sz = z + nz * 4;
    if (W.city.isGround && !W.city.isGround(sx, sz)) continue;
    if (W.collision.resolveCircle(sx, sz, 0.5, 0).hit) continue;
    let inB = false;
    buildingsAt(W, sx - 1, sz - 1, sx + 1, sz + 1, (o) => { if (sx > o.x0 - 0.5 && sx < o.x1 + 0.5 && sz > o.z0 - 0.5 && sz < o.z1 + 0.5) inB = true; });
    if (inB) continue;
    const off = (rng.next() < 0.5 ? -1 : 1) * (rng.next() < 0.5 ? 0 : Math.PI / 6);
    const hd = Math.atan2(-nz, -nx) + off;
    out.push({ x: sx, z: sz, hd, b });
  }
  return out;
}
// Depth of a circle inside any building box near it.
function circleInBuildings(W, x, z, r) {
  let worst = 0;
  buildingsAt(W, x - r, z - r, x + r, z + r, (b) => {
    const px = Math.max(b.x0, Math.min(b.x1, x)), pz = Math.max(b.z0, Math.min(b.z1, z));
    const inside = x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1;
    const d = inside ? r + Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z) : r - Math.hypot(x - px, z - pz);
    if (d > worst) worst = d;
  });
  return worst;
}
const CORN = new Array(8);
function carInBuildings(W, v) {
  let worst = 0;
  vehicleCorners(v, CORN);
  for (let q = 0; q < 8; q += 2) worst = Math.max(worst, circleInBuildings(W, CORN[q], CORN[q + 1], 0));
  // The rectangle against the boxes too (a corner of a box inside the car).
  const hl = v.spec.length / 2, hw = v.spec.width / 2;
  buildingsAt(W, v.x - hl - 1, v.z - hl - 1, v.x + hl + 1, v.z + hl + 1, (b) => { worst = Math.max(worst, rectBoxDepth(v.x, v.z, v.heading, hl, hw, b.x0, b.z0, b.x1, b.z1)); });
  return worst;
}

export const WALK_PEN = 0.1; // m a walker's circle may be inside a solid
export const CAR_PEN = 0.3; // m a car may be inside a building (collision-sweep PEN_MAX)

// Walker (player on foot), NPC ped and driven car into walls, and walkers
// into parked and moving cars. Counts of runs ending (or at any step) over
// the limits.
export function auditWalls(W, { n = 120, seed = 6 } = {}) {
  const rng = createRng(seed);
  const samples = wallSamples(W, n, rng);
  const world = { ...W.world, crafts: [] };
  const res = { samples: samples.length, walker: 0, walkerWorst: 0, ped: 0, pedWorst: 0, car: 0, carWorst: 0, carFast: 0 };
  const ctl = { moveX: 0, moveY: 1, sprint: true };
  for (const S of samples) {
    // The player on foot, sprinting at the wall for 3 s.
    const w = createWalker(S.x, S.z, S.hd);
    let worst = 0;
    for (let i = 0; i < 180; i++) {
      stepWalker(w, ctl, DT, world, S.hd);
      worst = Math.max(worst, circleInBuildings(W, w.x, w.z, w.radius));
    }
    if (worst > WALK_PEN) res.walker++;
    res.walkerWorst = Math.max(res.walkerWorst, worst);
    // An NPC ped running from a scare straight at the wall.
    const p = createPed(createRng(seed + 1));
    p.active = true; p.x = p.px = S.x; p.z = p.pz = S.z; p.state = 'fleeing'; p.panicT = 3; p.fleeT = 0;
    p.fdx = Math.cos(S.hd); p.fdz = Math.sin(S.hd); p.fleeSpeed = 7; p.dir = 1;
    worst = 0;
    const pctx = { city: W.city, collision: W.collision, vehicles: [], player: null, sirens: [] };
    for (let i = 0; i < 150; i++) {
      stepPed(p, DT, pctx);
      worst = Math.max(worst, circleInBuildings(W, p.x, p.z, 0.35));
    }
    if (worst > WALK_PEN) res.ped++;
    res.pedWorst = Math.max(res.pedWorst, worst);
    // A sedan driven at the wall from 4 m out (slow) and from 30 m (fast).
    for (const back of [0, 26]) {
      const sx = S.x - Math.cos(S.hd) * back, sz = S.z - Math.sin(S.hd) * back;
      if (W.collision.resolveCircle(sx, sz, 2.5, 0).hit) continue;
      const v = createVehicle('sedan', sx, sz, S.hd);
      const u = back ? 30 : 8;
      v.vx = Math.cos(S.hd) * u; v.vz = Math.sin(S.hd) * u; v.speed = u;
      worst = 0;
      for (let i = 0; i < 150; i++) {
        stepVehicle(v, { steer: 0, throttle: 1, brake: 0 }, DT, world);
        worst = Math.max(worst, carInBuildings(W, v));
      }
      if (worst > CAR_PEN) { res.car++; if (back) res.carFast++; }
      res.carWorst = Math.max(res.carWorst, worst);
    }
  }
  res.walkerWorst = +res.walkerWorst.toFixed(3);
  res.pedWorst = +res.pedWorst.toFixed(3);
  res.carWorst = +res.carWorst.toFixed(3);
  return res;
}

// Walkers and peds into a parked car and a moving car on a flat yard spot:
// how far the walker's circle gets inside the car's rectangle, and whether
// it ends on the far side (walked through). From 16 directions, 5 offsets.
export function auditCarBodies(W, { specs = ['compact', 'sedan', 'suv', 'crewcab', 'van', 'truck'] } = {}) {
  const res = { runs: 0, walker: 0, walkerThrough: 0, walkerWorst: 0, ped: 0, pedWorst: 0, moving: 0, movingWorst: 0 };
  const flat = { collision: null, city: null, crafts: [] };
  const ctl = { moveX: 0, moveY: 1, sprint: true };
  for (const id of specs) {
    for (let a = 0; a < 16; a++) {
      for (const off of [-0.8, -0.4, 0, 0.4, 0.8]) {
        const v = createVehicle(id, 0, 0, 0.3);
        v.parked = true; v.asleep = true;
        flat.crafts.length = 0;
        flat.crafts.push(v);
        const hd = (a / 16) * Math.PI * 2;
        const hl = v.spec.length / 2, hw = v.spec.width / 2;
        // Start 6 m out, aimed past the center by `off` of the half width.
        const px = -Math.sin(hd) * off * hw, pz = Math.cos(hd) * off * hw;
        const sx = px - Math.cos(hd) * (hl + 3), sz = pz - Math.sin(hd) * (hl + 3);
        const w = createWalker(sx, sz, hd);
        let worst = 0;
        for (let i = 0; i < 240; i++) {
          stepWalker(w, ctl, DT, flat, hd);
          worst = Math.max(worst, rectCircleDepth(v.x, v.z, v.heading, hl, hw, w.x, w.z, w.radius));
        }
        res.runs++;
        if (worst > WALK_PEN) res.walker++;
        // Through: the walker crossed the car's middle line along hd.
        const along = (w.x - v.x) * Math.cos(hd) + (w.z - v.z) * Math.sin(hd);
        const lat = -(w.x - v.x) * Math.sin(hd) + (w.z - v.z) * Math.cos(hd);
        if (along > 0 && Math.abs(lat) < 0.3 && worst > WALK_PEN) res.walkerThrough++;
        res.walkerWorst = Math.max(res.walkerWorst, worst);
        // An NPC ped walking (state fleeing, slow) at the same car.
        const p = createPed(createRng(3));
        p.active = true; p.x = p.px = sx; p.z = p.pz = sz; p.state = 'fleeing'; p.panicT = 4; p.fleeT = 0;
        p.fdx = Math.cos(hd); p.fdz = Math.sin(hd); p.fleeSpeed = 4; p.dir = 1;
        worst = 0;
        const pctx = { city: null, collision: null, vehicles: flat.crafts, player: null, sirens: [] };
        for (let i = 0; i < 200; i++) {
          stepPed(p, DT, pctx);
          worst = Math.max(worst, rectCircleDepth(v.x, v.z, v.heading, hl, hw, p.x, p.z, 0.35));
        }
        if (worst > WALK_PEN) res.ped++;
        res.pedWorst = Math.max(res.pedWorst, worst);
      }
    }
    // A car moving at 4 m/s through a standing walker, from 8 offsets.
    for (let k = 0; k < 8; k++) {
      const v = createVehicle(id, -10, (k - 3.5) * 0.3, 0);
      v.vx = 4; v.speed = 4;
      flat.crafts.length = 0;
      flat.crafts.push(v);
      const w = createWalker(0, 0, 0);
      let worst = 0;
      for (let i = 0; i < 300; i++) {
        v.x += 4 * DT; v.px = v.x - 4 * DT;
        stepWalker(w, null, DT, flat, 0);
        worst = Math.max(worst, rectCircleDepth(v.x, v.z, v.heading, v.spec.length / 2, v.spec.width / 2, w.x, w.z, w.radius));
      }
      if (worst > WALK_PEN) res.moving++;
      res.movingWorst = Math.max(res.movingWorst, worst);
    }
  }
  res.walkerWorst = +res.walkerWorst.toFixed(3);
  res.pedWorst = +res.pedWorst.toFixed(3);
  res.movingWorst = +res.movingWorst.toFixed(3);
  return res;
}

// The player on foot at the static lot cars (the lot layer's shapes, at the
// hour the layer stands for, every car up to the most a lot holds): from 8
// directions at each of `n` drawn bay cars (a seeded pick), how far the
// walker gets into the drawn car's rectangle.
export function auditStaticCars(W, cars, { n = 150, seed = 9 } = {}) {
  const res = { runs: 0, walker: 0, walkerWorst: 0 };
  const bays = cars.filter((c) => c.src === 'bay');
  if (!bays.length) return res;
  const rng = createRng(seed);
  const world = { ...W.world, crafts: [] };
  const ctl = { moveX: 0, moveY: 1, sprint: true };
  for (let t = 0; t < n; t++) {
    const c = bays[Math.floor(rng.next() * bays.length)];
    for (let a = 0; a < 8; a++) {
      const hd = (a / 8) * Math.PI * 2;
      const sx = c.x - Math.cos(hd) * (c.hl + 2.5), sz = c.z - Math.sin(hd) * (c.hl + 2.5);
      if (W.collision.resolveCircle(sx, sz, 0.4, 0).hit) continue;
      const w = createWalker(sx, sz, hd);
      let worst = 0;
      for (let i = 0; i < 120; i++) {
        stepWalker(w, ctl, DT, world, hd);
        worst = Math.max(worst, rectCircleDepth(c.x, c.z, c.yaw, c.hl, c.hw, w.x, w.z, w.radius));
      }
      res.runs++;
      if (worst > WALK_PEN) res.walker++;
      res.walkerWorst = Math.max(res.walkerWorst, worst);
    }
  }
  res.walkerWorst = +res.walkerWorst.toFixed(3);
  return res;
}

// The curb cars' collision layer while the player drives down parking lanes
// at `speed` (the parked system stepped as the game steps it): each step,
// every drawn curb car within 6 m of the player must have its two circles
// in the collision world (systems/parked.js curbLayer). misses: steps x
// cars drawn there with no shape. Starts each run with 1 s of standing.
export function auditCurbLayer(W, { runs = 6, speed = 40, seed = 3 } = {}) {
  const city = W.city;
  const res = { runs: 0, steps: 0, near: 0, misses: 0 };
  if (!city.roadGeo || !city.lots || !city.lots.length) return res;
  const rng = createRng(seed);
  const edges = city.edges.filter((e) => e.length > 150 && (e.parkL > 0 || e.parkR > 0) && !e.bridge);
  for (let r = 0; r < runs && edges.length; r++) {
    const e = edges[Math.floor(rng.next() * edges.length)];
    const a = city.nodes[e.a];
    const side = e.parkR > 0 ? 1 : -1;
    const off = side * (e.width / 2 - 1.5);
    const at = (d) => [a.x + e.ux * d - e.uz * off, a.z + e.uz * d + e.ux * off];
    const [x0, z0] = at(10);
    const g = makeFightGame({ city, collision: W.collision, px: x0, pz: z0 });
    g.clock = 13;
    g.kinds = { car: {}, boat: {}, plane: {}, heli: {}, tank: {} };
    const p = createParkedCars(g);
    const L = p.curbLayer;
    if (!L) continue;
    res.runs++;
    const n = Math.floor(((e.length - 20) / speed) * 60) + 60;
    for (let i = 0; i < n; i++) {
      const d = 10 + Math.max(0, i - 60) * (speed / 60);
      const [x, z] = at(Math.min(e.length - 10, d));
      g.player.x = x; g.player.z = z;
      p.fixedUpdate(DT);
      res.steps++;
      const f = p.curbField;
      for (let k = 0; k < f.n; k++) {
        const cx = f.x[k], cz = f.z[k];
        if (Math.hypot(cx - x, cz - z) > 6) continue;
        res.near++;
        let found = false;
        for (let q = 0; q < L.count && !found; q++) {
          const s = L.shapes[q];
          if (!s.off && Math.hypot(s.x - cx, s.z - cz) < 3.2) found = true;
        }
        if (!found) res.misses++;
      }
    }
  }
  return res;
}

// ---- command line ----
if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
  const only = opt('--region', null);
  const n = +opt('--walls', 120);
  const ids = only ? [only] : [...REGION_IDS, 'island'];
  const out = {};
  for (const id of ids) {
    const t0 = Date.now();
    const W = auditWorld(id);
    const cars = parkedCars(W);
    const P = auditParked(W, { cars });
    // (The static cars first: the parked systems of the curb layer runs set
    // the lot layer's hour, and some bay cars stand down.)
    const SC = auditStaticCars(W, cars);
    const Wl = auditWalls(W, { n });
    const CL = auditCurbLayer(W);
    out[id] = { parked: P.total, by: P.by, walls: Wl, curbLayer: CL, staticCars: SC, bad: P.bad };
    console.log(id, JSON.stringify(P.total), JSON.stringify(P.by), JSON.stringify(Wl), 'curb layer', JSON.stringify(CL), 'static cars', JSON.stringify(SC), `${Date.now() - t0} ms`);
    for (const b of P.bad.slice(0, 6)) console.log('   ', JSON.stringify(b));
  }
  const B = auditCarBodies(null);
  out.bodies = B;
  console.log('bodies', JSON.stringify(B));
  const j = opt('--json', null);
  if (j) fs.writeFileSync(j, JSON.stringify(out, null, 1));
}
