// Static collision world: axis-aligned boxes (buildings) and circles
// (trees, posts) stored in a coarse grid so lookups stay cheap. A shape
// can be switched off and on again (setEnabled): an off shape stays in
// the grid but every query skips it.
//
// Lot solids come in a second, lazy layer (setLotLayer, made by
// attachLotCollision below): a cell of it is filled the first time a
// query touches it, from the lots overlapping the cell in lot id order.
// What a cell holds is a pure function of the city, so a query gives the
// same answer whenever and however often cells were touched before.
// More lazy layers work the same way (addLayer): the street props
// (world/propsolid.js) and the sea walls and rails (world/edgelines.js).
//
// Shapes: kind 0 axis-aligned box, kind 1 circle, kind 2 capsule segment
// (x0, z0)-(x1, z1) of radius r (sea walls, rails). A shape with `brk` (its
// PROP_SOLIDS entry) is breakable: breakShape switches it and its group
// (`grp`) off and queues a break record; stepBroken brings it back after
// BREAK_BACK_T s when the given point (the player) is BREAK_BACK_FAR away.
import { dressLot, clearWalkways, eachBay, lotDressCache, lotFill, FILL_MAX, blockedBays, bayScale, bayCount } from './lots.js';
import { LOT_MIX_IDX, bayPose, BAY_SIDE, BAY_REACH } from './baycars.js';
import { eachLandmarkSolid, landmarkShapesOf } from './landmarkshapes.js';
import { homesOf, eachHomeSolid } from './homes.js';
import { PROP_SOLIDS, PROP_KEEP_SHAPES, createPropLayer, setBreakGroup, SOFT_FENCE, SOFT_H, curbSolid } from './propsolid.js';
import { createEdgeLayer, EDGE_KEEP_SHAPES } from './edgelines.js';
import { attachGround, groundOf } from './ground.js';
import { deadEnds } from './deadends.js';
import { mkShape, shapeX, shapeZ, shapeGroup } from './shape.js';
import { ALLEY_PROPS, alleyPropBox } from './secrets.js';

export const BREAK_BACK_T = 120, BREAK_BACK_FAR = 150, BREAK_RING = 16;

const CELL = 32;
// The drawn shade of a walkable umbrella prop (render/beachmesh.js drawUmbrella:
// R 1.3, rim 2.02 less a 0.16 valance, top 2.5), for canopyAt.
export const UMBRELLA_CANOPY = { r: 1.3, y0: 1.86, y1: 2.5 };
// A cafe table's umbrella (world/sbfronts.js: half side 1.25 at 0.16 + 2.15,
// valance 0.2, peak 0.16 + 2.6); the circle reaches past the square's sides.
export const CAFE_CANOPY = { r: 1.5, y0: 2.11, y1: 2.76 };
const NO_ITEMS = [];
// Margin (m) of the quick box rejects in front of the exact capsule tests:
// far over the rounding of coordinates under 1e5 m (about 1e-11 m), so a
// shape the quick test skips is one the exact test misses too.
const SEG_EPS = 1e-3;

// A static parked car's shapes (a lot bay's box, a curb car's circles) carry
// this in `brk`: a vehicle that meets one faster than breakSpeed asks the
// parked cars (systems/parked.js, setCarBreak) to put a real car there, which
// the hit then throws like any other (the owner, 2026-12-25: "they're
// invincible and your car gets destroyed"; a drawn car was a wall). Without
// an answer (tests, a full street) it stays a wall.
export const CAR_SHOVE_V = 2; // m/s
export const CAR_BRK = Object.freeze({ breakSpeed: CAR_SHOVE_V, slow: 0, car: true });

export function createCollisionWorld() {
  const cells = new Map();
  const boxes = [];
  const circles = [];
  const segments = [];
  const key = (cx, cz) => cx * 73856093 ^ cz * 19349663;
  const cellOf = (v) => Math.floor(v / CELL);
  // Lazy layers: slot 0 the lots (setLotLayer), then the others in the
  // order added (addLayer). A null slot is skipped.
  const layers = [null];
  let NL = 1;
  // The lazy cells the simulation has asked for, by layer slot. Drawing
  // fills cells too (the chase camera's rays, the city stream's warm-up), at
  // times that depend on the machine's speed, so a layer's own "filled"
  // flag is not a game fact: lineClearTry and warmLine go by this record
  // instead, which only steps write (0.58 getaway chase: a traffic spawn's
  // look counted a cell the stream had filled during a draw, and two runs of
  // the same inputs parted). setDrawing(true) while drawing.
  const known = [];
  // Pieces of warmLine work spent on a cell not known yet (layer slot, cell).
  const warmSpent = [];
  let drawing = false;
  const lazyKey = (cx, cz) => cx * 100003 + cz;
  function layerCell(li, cx, cz) {
    const L = layers[li];
    if (!L) return NO_ITEMS;
    if (!drawing && L.has) (known[li] || (known[li] = new Set())).add(lazyKey(cx, cz));
    return L.cell(cx, cz);
  }
  const isKnown = (li, cx, cz) => known[li] !== undefined && known[li].has(lazyKey(cx, cz));
  function forget(li) {
    known[li] = undefined;
    warmSpent[li] = undefined;
  }

  function insert(item, x0, z0, x1, z1) {
    for (let cx = cellOf(x0); cx <= cellOf(x1); cx++) {
      for (let cz = cellOf(z0); cz <= cellOf(z1); cz++) {
        const k = key(cx, cz);
        let list = cells.get(k);
        if (!list) cells.set(k, (list = []));
        list.push(item);
      }
    }
  }

  let joined = null; // boxes and circles with the lot layer's, by lot id
  function addBox(x0, z0, x1, z1, h = 10, tag = null) {
    const b = mkShape(0, x0, z0, x1, z1, 0, 0, 0, h, tag);
    boxes.push(b);
    insert(b, x0, z0, x1, z1);
    joined = null;
    return b;
  }

  function addCircle(x, z, r, h = 5, tag = null) {
    const c = mkShape(1, 0, 0, 0, 0, x, z, r, h, tag);
    circles.push(c);
    insert(c, x - r, z - r, x + r, z + r);
    joined = null;
    return c;
  }

  // A capsule segment (sea walls, rails): every point within r of the
  // segment from (x0, z0) to (x1, z1).
  function addSegment(x0, z0, x1, z1, r = 0.25, h = 0.9, tag = null) {
    const g = mkShape(2, x0, z0, x1, z1, 0, 0, r, h, tag);
    segments.push(g);
    insert(g, Math.min(x0, x1) - r, Math.min(z0, z1) - r, Math.max(x0, x1) + r, Math.max(z0, z1) + r);
    return g;
  }

  // Switches a shape (from addBox or addCircle) off or back on.
  function setEnabled(shape, on) {
    shape.off = !on;
  }

  let stamp = 0;
  // brk: the breakable shape with the deepest contact (null: none), with
  // its contact normal and depth.
  const out = { x: 0, z: 0, nx: 0, nz: 0, hit: false, depth: 0, brk: null, bnx: 0, bnz: 0, bdepth: 0 };

  // Push a circle out of everything it overlaps. Returns a shared
  // result object: new position, last contact normal, deepest overlap.
  // `y` is the height of the thing being tested: obstacles that are
  // lower than that are ignored, so aircraft can fly over rooftops.
  // A cell's static shapes first, then its lot shapes.
  function resolveCircle(x, z, r, y = 0) {
    return resolveIn(x, z, r, y, -1);
  }
  // The same against one lazy layer only (by name; no such layer: no hit).
  // The tank rolls over what is 1 m tall but not over the sea walls and
  // rails (0.9 m): it resolves those on their own (entities/tank.js).
  function resolveLayer(name, x, z, r, y = 0) {
    for (let i = 1; i < layers.length; i++) if (layers[i] && layers[i].name === name) return resolveIn(x, z, r, y, i + 1);
    return resolveIn(x, z, r, y, -2);
  }
  // A car body's corner tip (R6, entities/vehicle.js) against the static
  // shapes: boxes, and circles of at least THICK / 2 m (a tip at most 0.5 m
  // in never passes their middle). A tip inside a box leaves it by the
  // nearest face that looks toward the car's middle (fx, fz), never by the
  // far face of a thin wall (test/collision-sweep.test.js).
  const THICK = 1.0;
  function resolveCorner(x, z, r, y = 0, fx = x, fz = z) {
    out.x = x; out.z = z; out.nx = 0; out.nz = 0; out.hit = false; out.depth = 0; out.brk = null; out.bdepth = 0;
    stamp++;
    for (let cx = cellOf(x - r); cx <= cellOf(x + r); cx++) {
      for (let cz = cellOf(z - r); cz <= cellOf(z + r); cz++) {
        const list = cells.get(key(cx, cz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const it = list[i];
          if (it.stamp === stamp) continue;
          it.stamp = stamp;
          let nx, nz, depth;
          if (it.kind === 0) {
            if (it.off || it.h <= y) continue;
            const px = out.x < it.x0 ? it.x0 : out.x > it.x1 ? it.x1 : out.x;
            const pz = out.z < it.z0 ? it.z0 : out.z > it.z1 ? it.z1 : out.z;
            const dx = out.x - px, dz = out.z - pz, d2 = dx * dx + dz * dz;
            if (d2 >= r * r) continue;
            if (d2 > 1e-9) {
              const d = Math.sqrt(d2);
              nx = dx / d; nz = dz / d; depth = r - d;
            } else {
              // Faces whose outward normal points toward the car's middle.
              const gx = fx - out.x, gz = fz - out.z;
              const l = gx < 0 ? out.x - it.x0 : Infinity, rr = gx > 0 ? it.x1 - out.x : Infinity;
              const t = gz < 0 ? out.z - it.z0 : Infinity, b = gz > 0 ? it.z1 - out.z : Infinity;
              const m = Math.min(l, rr, t, b);
              if (!(m < Infinity)) continue;
              nx = m === l ? -1 : m === rr ? 1 : 0;
              nz = nx ? 0 : m === t ? -1 : 1;
              depth = m + r;
            }
          } else if (it.kind === 1) {
            if (it.off || it.h <= y || it.r < THICK / 2) continue;
            const dx = out.x - it.x, dz = out.z - it.z, rr = r + it.r, d2 = dx * dx + dz * dz;
            if (d2 >= rr * rr) continue;
            const d = Math.sqrt(d2) || 1e-6;
            nx = dx / d; nz = dz / d; depth = rr - d;
          } else continue;
          out.x += nx * depth;
          out.z += nz * depth;
          out.nx = nx;
          out.nz = nz;
          out.hit = true;
          if (depth > out.depth) out.depth = depth;
        }
      }
    }
    return out;
  }
  // only: -1 every pass, -2 none, else the one pass (0 static, k layer k - 1).
  function resolveIn(x, z, r, y, only) {
    out.x = x;
    out.z = z;
    out.nx = 0;
    out.nz = 0;
    out.hit = false;
    out.depth = 0;
    out.brk = null;
    out.bdepth = 0;
    stamp++;
    const cx0 = cellOf(x - r), cx1 = cellOf(x + r);
    const cz0 = cellOf(z - r), cz1 = cellOf(z + r);
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        for (let pass = 0; pass <= NL; pass++) {
          if (only !== -1 && pass !== only) continue;
          const list = pass ? layerCell(pass - 1, cx, cz) : cells.get(key(cx, cz));
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const it = list[i];
            if (it.stamp === stamp) continue;
            it.stamp = stamp;
            // off and h are read in each kind's branch: one read site sees
            // only that kind's object shapes, so V8 keeps it inline instead
            // of a generic lookup that boxes the height (docs/PERF.md).
            let nx, nz, depth;
            const kind = it.kind;
            if (kind === 0) {
              if (it.off || it.h <= y) continue;
              const px = out.x < it.x0 ? it.x0 : out.x > it.x1 ? it.x1 : out.x;
              const pz = out.z < it.z0 ? it.z0 : out.z > it.z1 ? it.z1 : out.z;
              const dx = out.x - px, dz = out.z - pz;
              const d2 = dx * dx + dz * dz;
              if (d2 >= r * r) continue;
              if (d2 > 1e-9) {
                const d = Math.sqrt(d2);
                nx = dx / d;
                nz = dz / d;
                depth = r - d;
              } else {
                // Center is inside the box: leave by the nearest face.
                const l = out.x - it.x0, rr = it.x1 - out.x;
                const t = out.z - it.z0, b = it.z1 - out.z;
                const m = Math.min(l, rr, t, b);
                nx = 0;
                nz = 0;
                if (m === l) nx = -1;
                else if (m === rr) nx = 1;
                else if (m === t) nz = -1;
                else nz = 1;
                depth = m + r;
              }
            } else if (kind === 2) {
              if (it.off || it.h <= y) continue;
              // Clear of the segment's box by more than its reach (plus a
              // margin well over any rounding of the exact test below): the
              // exact test would miss too, so skip its division.
              const qx = out.x, qz = out.z, qr = r + it.r + SEG_EPS;
              if ((qx - it.x0 > qr && qx - it.x1 > qr) || (it.x0 - qx > qr && it.x1 - qx > qr) ||
                (qz - it.z0 > qr && qz - it.z1 > qr) || (it.z0 - qz > qr && it.z1 - qz > qr)) continue;
              const sx = it.x1 - it.x0, sz = it.z1 - it.z0;
              const L2 = sx * sx + sz * sz;
              let t = L2 > 1e-12 ? ((out.x - it.x0) * sx + (out.z - it.z0) * sz) / L2 : 0;
              if (t < 0) t = 0; else if (t > 1) t = 1;
              const dx = out.x - (it.x0 + sx * t), dz = out.z - (it.z0 + sz * t);
              const rr = r + it.r;
              const d2 = dx * dx + dz * dz;
              if (d2 >= rr * rr) continue;
              const d = Math.sqrt(d2);
              if (d > 1e-6) {
                nx = dx / d;
                nz = dz / d;
              } else {
                const l = Math.sqrt(L2) || 1;
                nx = -sz / l;
                nz = sx / l;
              }
              depth = rr - d;
            } else {
              if (it.off || it.h <= y) continue;
              const dx = out.x - it.x, dz = out.z - it.z;
              const rr = r + it.r;
              // |dx| or |dz| at least rr: d2 >= rr * rr below as well (squares
              // and sums round monotonically), so this skips the same shapes.
              if (dx >= rr || dx <= -rr || dz >= rr || dz <= -rr) continue;
              const d2 = dx * dx + dz * dz;
              if (d2 >= rr * rr) continue;
              const d = Math.sqrt(d2) || 1e-6;
              nx = dx / d;
              nz = dz / d;
              depth = rr - d;
            }
            out.x += nx * depth;
            out.z += nz * depth;
            out.nx = nx;
            out.nz = nz;
            out.hit = true;
            if (depth > out.depth) out.depth = depth;
            if (it.brk && depth > out.bdepth) {
              out.brk = it;
              out.bnx = nx;
              out.bnz = nz;
              out.bdepth = depth;
            }
          }
        }
      }
    }
    return out;
  }

  // The ray against one list of shapes: the nearest hit before best.
  // (The nearest hit over all shapes does not depend on their order.)
  function rayList(list, x, z, dx, dz, best) {
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (it.stamp === stamp) continue;
      it.stamp = stamp;
      if (it.off) continue;
      if (it.kind === 0) {
        let t0 = 0, t1 = best, ok = true;
        if (Math.abs(dx) < 1e-9) {
          if (x < it.x0 || x > it.x1) ok = false;
        } else {
          let a = (it.x0 - x) / dx, b = (it.x1 - x) / dx;
          if (a > b) { const t = a; a = b; b = t; }
          t0 = Math.max(t0, a);
          t1 = Math.min(t1, b);
        }
        if (ok) {
          if (Math.abs(dz) < 1e-9) {
            if (z < it.z0 || z > it.z1) ok = false;
          } else {
            let a = (it.z0 - z) / dz, b = (it.z1 - z) / dz;
            if (a > b) { const t = a; a = b; b = t; }
            t0 = Math.max(t0, a);
            t1 = Math.min(t1, b);
          }
        }
        if (ok && t0 <= t1 && t0 < best) best = t0;
      } else if (it.kind === 2) {
        // Ray against a capsule, as against its swept circle: sampled at the
        // closest approach of the ray to the segment's line, then refined.
        // A capsule whose box (plus its radius and SEG_EPS) lies clear of
        // the box of the ray up to best cannot give a hit before best.
        const ex = x + dx * best, ez = z + dz * best, qr = it.r + SEG_EPS;
        if ((it.x0 < it.x1 ? it.x0 : it.x1) - qr > (x > ex ? x : ex) || (it.x0 > it.x1 ? it.x0 : it.x1) + qr < (x < ex ? x : ex) ||
          (it.z0 < it.z1 ? it.z0 : it.z1) - qr > (z > ez ? z : ez) || (it.z0 > it.z1 ? it.z0 : it.z1) + qr < (z < ez ? z : ez)) continue;
        const t = rayCapsule(x, z, dx, dz, it);
        if (t >= 0 && t < best) best = t;
      } else {
        const ox = x - it.x, oz = z - it.z;
        const b = ox * dx + oz * dz;
        const c = ox * ox + oz * oz - it.r * it.r;
        const disc = b * b - c;
        if (disc < 0) continue;
        const t = -b - Math.sqrt(disc);
        if (t >= 0 && t < best) best = t;
      }
    }
    return best;
  }

  // Distance along a ray to the first static obstacle, or maxDist.
  function raycast(x, z, dx, dz, maxDist) {
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    const ex = x + dx * maxDist, ez = z + dz * maxDist;
    let best = maxDist;
    stamp++;
    const cx0 = cellOf(Math.min(x, ex)), cx1 = cellOf(Math.max(x, ex));
    const cz0 = cellOf(Math.min(z, ez)), cz1 = cellOf(Math.max(z, ez));
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const list = cells.get(key(cx, cz));
        if (list) best = rayList(list, x, z, dx, dz, best);
      }
    }
    for (let li = 0; li < NL; li++) {
      const L = layers[li];
      if (!L) continue;
      // Layer cells: only those the ray passes through (column by column,
      // the z span of the ray in the column, padded by a millimeter), so
      // a long ray fills few cells. A shape the ray hits is in the cell
      // of the hit point, which is one of them.
      for (let cx = cx0; cx <= cx1; cx++) {
        let za = z, zb = ez;
        if (Math.abs(dx) >= 1e-9) {
          let ta = (cx * CELL - 1e-3 - x) / dx, tb = ((cx + 1) * CELL + 1e-3 - x) / dx;
          if (ta > tb) { const t = ta; ta = tb; tb = t; }
          if (ta < 0) ta = 0;
          if (tb > maxDist) tb = maxDist;
          za = z + dz * ta;
          zb = z + dz * tb;
        }
        const c0 = cellOf(Math.min(za, zb) - 1e-3), c1 = cellOf(Math.max(za, zb) + 1e-3);
        for (let cz = Math.max(c0, cz0); cz <= Math.min(c1, cz1); cz++) {
          const list = layerCell(li, cx, cz);
          if (list.length) best = rayList(list, x, z, dx, dz, best);
        }
      }
    }
    return best;
  }

  // True when the straight line between two points is unobstructed.
  function lineClear(x0, z0, x1, z1) {
    const d = Math.hypot(x1 - x0, z1 - z0);
    if (d < 1e-6) return true;
    return raycast(x0, z0, x1 - x0, z1 - z0, d) >= d - 1e-6;
  }

  // lineClear without filling a lazy cell (0.19 fast drive: a traffic
  // spawn's look from the player to a spot 90 to 220 m off crossed cells
  // nobody had touched, and filling them, lots dressed on the way, cost
  // 10 to 30 ms in one step). 1 clear, 0 blocked, -1 not known yet: the
  // line is clear of everything made so far but crosses a lazy cell the
  // simulation has not used yet (`known`: a cell a draw filled still counts
  // as not known, so the answer does not depend on the machine's speed).
  // Wherever it answers 0 or 1, lineClear gives the same answer.
  // warmLine fills the cold cells of such a line, `budget` at most a call.
  function lineClearTry(x0, z0, x1, z1) {
    const d = Math.hypot(x1 - x0, z1 - z0);
    if (d < 1e-6) return 1;
    return rayCells(x0, z0, x1, z1, d, 0);
  }
  // Fills up to `budget` cold lazy cells along the line (in raycast's
  // order). Returns how many it filled: under `budget` means none is left.
  function warmLine(x0, z0, x1, z1, budget = 1) {
    const d = Math.hypot(x1 - x0, z1 - z0);
    if (d < 1e-6 || budget <= 0) return 0;
    warmLeft = budget;
    rayCells(x0, z0, x1, z1, d, 1);
    return budget - warmLeft;
  }
  let warmLeft = 0;
  // mode 0: the try (static cells, then the filled layer cells; -1 on a
  // cold cell when nothing made blocks); mode 1: fill cold cells while
  // warmLeft lasts.
  function rayCells(x, z, x1, z1, maxDist, mode) {
    const dx = (x1 - x) / maxDist, dz = (z1 - z) / maxDist;
    const ex = x + dx * maxDist, ez = z + dz * maxDist;
    let best = maxDist, cold = false;
    stamp++;
    const cx0 = cellOf(Math.min(x, ex)), cx1 = cellOf(Math.max(x, ex));
    const cz0 = cellOf(Math.min(z, ez)), cz1 = cellOf(Math.max(z, ez));
    if (mode === 0) {
      for (let cx = cx0; cx <= cx1; cx++) {
        for (let cz = cz0; cz <= cz1; cz++) {
          const list = cells.get(key(cx, cz));
          if (list) best = rayList(list, x, z, dx, dz, best);
        }
      }
      if (best < maxDist - 1e-6) return 0;
    }
    for (let li = 0; li < NL; li++) {
      const L = layers[li];
      if (!L) continue;
      // (the same layer cells raycast visits)
      for (let cx = cx0; cx <= cx1; cx++) {
        let za = z, zb = ez;
        if (Math.abs(dx) >= 1e-9) {
          let ta = (cx * CELL - 1e-3 - x) / dx, tb = ((cx + 1) * CELL + 1e-3 - x) / dx;
          if (ta > tb) { const t = ta; ta = tb; tb = t; }
          if (ta < 0) ta = 0;
          if (tb > maxDist) tb = maxDist;
          za = z + dz * ta;
          zb = z + dz * tb;
        }
        const c0 = cellOf(Math.min(za, zb) - 1e-3), c1 = cellOf(Math.max(za, zb) + 1e-3);
        for (let cz = Math.max(c0, cz0); cz <= Math.min(c1, cz1); cz++) {
          const ready = !L.has || isKnown(li, cx, cz);
          if (mode === 1) {
            if (ready) continue;
            // A piece at a time where the layer can (one lot's dressing),
            // else the whole cell. The pieces a cell costs are counted from
            // the layer's plan (L.pieces), not from what a draw did already,
            // so the same steps warm the same cells on any machine.
            const need = L.warm1 && L.pieces ? L.pieces(cx, cz) : 1;
            const spent = warmSpent[li] || (warmSpent[li] = new Map());
            const k = lazyKey(cx, cz);
            let done = spent.get(k) || 0;
            while (warmLeft > 0 && done < need) {
              if (L.warm1) L.warm1(cx, cz); else L.cell(cx, cz);
              done++;
              warmLeft--;
            }
            if (done >= need) {
              spent.delete(k);
              layerCell(li, cx, cz);
            } else spent.set(k, done);
            if (warmLeft <= 0) return 0;
            continue;
          }
          if (!ready) { cold = true; continue; }
          const list = layerCell(li, cx, cz);
          if (list.length) best = rayList(list, x, z, dx, dz, best);
          if (best < maxDist - 1e-6) return 0;
        }
      }
    }
    return cold ? -1 : 1;
  }

  // Height of the tallest obstacle covering a point (0 if none): the
  // roof an aircraft or a dropped object would land on. `thin` > 0 leaves
  // out round posts of a smaller radius (lamps, trunks, sign poles: the
  // chase camera does not pull in for those).
  function heightAt(x, z, thin = 0) {
    let h = 0;
    for (let pass = 0; pass <= NL; pass++) {
      const list = pass ? layerCell(pass - 1, cellOf(x), cellOf(z)) : cells.get(key(cellOf(x), cellOf(z)));
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        if (it.off) continue;
        if (it.kind === 0) {
          if (x >= it.x0 && x <= it.x1 && z >= it.z0 && z <= it.z1 && it.h > h) h = it.h;
        } else if (it.kind === 2) {
          if (segDist2(x, z, it) <= it.r * it.r && it.h > h) h = it.h;
        } else if (it.r >= thin && (x - it.x) * (x - it.x) + (z - it.z) * (z - it.z) <= it.r * it.r && it.h > h) h = it.h;
      }
    }
    return h;
  }

  // Overhangs the chase camera keeps out of (camera only: no car, walker
  // or aircraft meets them): cafe table and beach umbrella canopies, whose
  // drawn shade reaches far past the pole that collides. A canopy is a
  // circle of radius r over the band y0..y1; the walkable umbrella props
  // (ptype 'umbrella', drawn at UMBRELLA_CANOPY) count without being added.
  const canopyCells = new Map();
  function addCanopy(x, z, r, y0, y1) {
    const c = { x, z, r, y0, y1 };
    for (let cx = cellOf(x - r); cx <= cellOf(x + r); cx++) {
      for (let cz = cellOf(z - r); cz <= cellOf(z + r); cz++) {
        const k = key(cx, cz);
        let l = canopyCells.get(k);
        if (!l) canopyCells.set(k, (l = []));
        l.push(c);
      }
    }
    return c;
  }
  const UR = UMBRELLA_CANOPY.r, UR2 = UR * UR;
  const umbrellaIn = (list, x, z) => {
    if (!list) return false;
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (it.off || it.ptype !== 'umbrella' || it.kind !== 1) continue;
      const dx = x - it.x, dz = z - it.z;
      if (dx * dx + dz * dz <= UR2) return true;
    }
    return false;
  };
  // Is (x, y, z) inside a canopy, padded by `pad` m up and down? The
  // lowest bottom (y0) of the canopies it is in, or 0 if none.
  function canopyAt(x, z, y, pad = 0) {
    let low = Infinity;
    const list = canopyCells.get(key(cellOf(x), cellOf(z)));
    if (list) {
      for (let i = 0; i < list.length; i++) {
        const c = list[i], dx = x - c.x, dz = z - c.z;
        if (y >= c.y0 - pad && y <= c.y1 + pad && dx * dx + dz * dz <= c.r * c.r && c.y0 < low) low = c.y0;
      }
    }
    if (UMBRELLA_CANOPY.y0 < low && y >= UMBRELLA_CANOPY.y0 - pad && y <= UMBRELLA_CANOPY.y1 + pad) {
      // An umbrella's shape sits in its pole's cells: look in the cells its canopy reaches too.
      const x0 = cellOf(x - UR), x1 = cellOf(x + UR), z0 = cellOf(z - UR), z1 = cellOf(z + UR);
      for (let a = x0; a <= x1 && low > UMBRELLA_CANOPY.y0; a++) {
        for (let b = z0; b <= z1; b++) {
          let hit = umbrellaIn(cells.get(key(a, b)), x, z);
          for (let li = 0; li < NL && !hit; li++) hit = umbrellaIn(layerCell(li, a, b), x, z);
          if (hit) { low = UMBRELLA_CANOPY.y0; break; }
        }
      }
    }
    return low === Infinity ? 0 : low;
  }

  // While on, lazy cells filled are not counted as known (see `known`).
  function setDrawing(on) {
    drawing = !!on;
  }
  // The lazy lot layer (attachLotCollision), or null to drop it.
  function setLotLayer(layer) {
    layers[0] = layer;
    forget(0);
    joined = null;
  }
  // The game clock (h) for the lot layer's bay cars (createLotLayer setHour).
  function setLotHour(hour) {
    if (layers[0] && layers[0].setHour) layers[0].setHour(hour);
  }
  // Another lazy layer ({ name, cell(cx, cz) }), or a replacement for the
  // one of the same name. Its shapes are not in boxes / circles.
  function addLayer(layer) {
    for (let i = 1; i < layers.length; i++) {
      if (layers[i] && layers[i].name === layer.name) {
        layers[i] = layer;
        forget(i);
        return layer;
      }
    }
    layers.push(layer);
    NL = layers.length;
    return layer;
  }
  const layerNamed = (name) => {
    for (let i = 1; i < layers.length; i++) if (layers[i] && layers[i].name === name) return layers[i];
    return null;
  };
  // boxes and circles hold every static and lot shape: reading them makes
  // all of the lot layer's shapes (not its cells) and lists them after the
  // static ones, by lot id, whatever was touched before. (The street prop
  // and edge layers are read through their own layer objects.)
  function join() {
    const lotLayer = layers[0];
    if (joined && (!lotLayer || joined.layer === lotLayer)) return joined;
    if (!lotLayer) return { boxes, circles, segments };
    const lb = [], lc = [], ls = [];
    lotLayer.allShapes((s) => (s.kind === 0 ? lb : s.kind === 2 ? ls : lc).push(s));
    joined = { layer: lotLayer, boxes: boxes.concat(lb), circles: circles.concat(lc), segments: segments.concat(ls) };
    return joined;
  }

  // ---- Breakable props ----
  // Ring of the last BREAK_RING breaks (pooled records, read by combat.js
  // which turns them into 'propBreak' events): seq counts every break.
  const breaks = [];
  for (let i = 0; i < BREAK_RING; i++) breaks.push({ seq: 0, type: '', x: 0, z: 0, h: 0, vx: 0, vz: 0, speed: 0, spray: 0, fall: '', by: null, shape: null });
  let breakSeq = 0;
  let carBreak = null;
  const setCarBreak = (fn) => { carBreak = typeof fn === 'function' ? fn : null; };
  const broken = []; // shapes off by a break: [shape, seconds since]
  const brokenT = [];
  // Breaks a breakable shape (and its group): off now, back later.
  function breakShape(shape, vx = 0, vz = 0, by = null) {
    if (!shape || !shape.brk || shape.off) return null;
    // A static parked car: no break record (nothing falls); true when a real car took its place.
    if (shape.brk.car) return carBreak && by && carBreak(shape, vx, vz, by) ? shape : null;
    const grp = shapeGroup(shape);
    let cx = 0, cz = 0, n = 0;
    if (grp) {
      for (let i = 0; i < grp.length; i++) {
        const g = grp[i];
        g.off = true;
        cx += shapeX(g);
        cz += shapeZ(g);
        n++;
      }
    } else {
      shape.off = true;
      cx = shapeX(shape);
      cz = shapeZ(shape);
      n = 1;
    }
    broken.push(shape);
    brokenT.push(0);
    const rec = breaks[breakSeq % BREAK_RING];
    breakSeq++;
    rec.seq = breakSeq;
    rec.type = shape.ptype || shape.tag || '';
    rec.x = cx / n;
    rec.z = cz / n;
    rec.h = shape.brk.walk ? shape.brk.h : shape.h;
    rec.vx = vx;
    rec.vz = vz;
    rec.speed = Math.sqrt(vx * vx + vz * vz);
    rec.spray = shape.brk.spray || 0;
    rec.fall = shape.brk.fall || 'chunk';
    rec.by = by;
    rec.shape = shape;
    return rec;
  }
  // Ages the broken props; those BREAK_BACK_T s old with (px, pz) at least
  // BREAK_BACK_FAR away stand again.
  function stepBroken(dt, px = Infinity, pz = Infinity) {
    for (let i = broken.length - 1; i >= 0; i--) {
      brokenT[i] += dt;
      if (brokenT[i] < BREAK_BACK_T) continue;
      const s = broken[i];
      const sx = shapeX(s), sz = shapeZ(s);
      if ((sx - px) * (sx - px) + (sz - pz) * (sz - pz) < BREAK_BACK_FAR * BREAK_BACK_FAR) continue;
      const grp = shapeGroup(s);
      if (grp) for (let k = 0; k < grp.length; k++) grp[k].off = false;
      else s.off = false;
      broken.splice(i, 1);
      brokenT.splice(i, 1);
    }
  }
  // True when a broken prop of this type stands (stood) within r of (x, z):
  // the renderer leaves it out of a tile it rebuilds.
  function isBroken(x, z, r = 0.6) {
    for (let i = 0; i < broken.length; i++) {
      const s = broken[i];
      const sx = shapeX(s), sz = shapeZ(s);
      if ((sx - x) * (sx - x) + (sz - z) * (sz - z) <= r * r) return true;
    }
    return false;
  }

  return {
    addBox, addCircle, addSegment, setEnabled, resolveCircle, resolveCorner, resolveLayer, raycast, lineClear, lineClearTry, warmLine, setDrawing, heightAt, addCanopy, canopyAt, setLotLayer, setLotHour, addLayer, layerNamed,
    breakShape, stepBroken, isBroken, breaks, setCarBreak,
    get breakSeq() { return breakSeq; },
    get brokenCount() { return broken.length; },
    get broken() { return broken.length; },
    get boxes() { return layers[0] ? join().boxes : boxes; },
    get circles() { return layers[0] ? join().circles : circles; },
    get segments() { return layers[0] ? join().segments : segments; },
    get lotLayer() { return layers[0]; },
  };
}

// Squared distance from (x, z) to a capsule shape's segment.
function segDist2(x, z, it) {
  const sx = it.x1 - it.x0, sz = it.z1 - it.z0;
  const L2 = sx * sx + sz * sz;
  let t = L2 > 1e-12 ? ((x - it.x0) * sx + (z - it.z0) * sz) / L2 : 0;
  if (t < 0) t = 0; else if (t > 1) t = 1;
  const dx = x - (it.x0 + sx * t), dz = z - (it.z0 + sz * t);
  return dx * dx + dz * dz;
}

// Distance along the unit ray (x, z) + t (dx, dz) to a capsule, or -1.
// The capsule is the union of a slab (a rectangle about the segment) and
// two end circles; the smallest entry t of the three is the answer.
// (The end circles go through a plain function, not a closure made per
// call: the same arithmetic, nothing allocated.)
function rayCircleT(x, z, dx, dz, cx, cz, r) {
  const ox = x - cx, oz = z - cz;
  const b = ox * dx + oz * dz, c = ox * ox + oz * oz - r * r;
  const disc = b * b - c;
  if (disc < 0) return -1;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : c <= 0 ? 0 : -1;
}
function rayCapsule(x, z, dx, dz, it) {
  let best = -1;
  let tt = rayCircleT(x, z, dx, dz, it.x0, it.z0, it.r);
  if (tt >= 0 && (best < 0 || tt < best)) best = tt;
  tt = rayCircleT(x, z, dx, dz, it.x1, it.z1, it.r);
  if (tt >= 0 && (best < 0 || tt < best)) best = tt;
  const sx = it.x1 - it.x0, sz = it.z1 - it.z0, L = Math.hypot(sx, sz);
  if (L > 1e-9) {
    const ux = sx / L, uz = sz / L, nx = -uz, nz = ux;
    // Ray in the segment's frame: u along, v across.
    const u0 = (x - it.x0) * ux + (z - it.z0) * uz, v0 = (x - it.x0) * nx + (z - it.z0) * nz;
    const du = dx * ux + dz * uz, dv = dx * nx + dz * nz;
    let t0 = 0, t1 = Infinity;
    if (Math.abs(dv) < 1e-12) { if (Math.abs(v0) > it.r) t1 = -1; } else {
      let a = (-it.r - v0) / dv, b = (it.r - v0) / dv;
      if (a > b) { const t = a; a = b; b = t; }
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    }
    if (Math.abs(du) < 1e-12) { if (u0 < 0 || u0 > L) t1 = -1; } else {
      let a = (0 - u0) / du, b = (L - u0) / du;
      if (a > b) { const t = a; a = b; b = t; }
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    }
    if (t0 <= t1 && (best < 0 || t0 < best)) best = t0;
  }
  return best;
}

// The static boxes every city adds: one per building, as citymesh used
// to add them while drawing. Pure, so node tests use the same boxes.
// Also the lazy street prop and edge line layers (docs/PLAN_V3.md 2.2), and
// city.groundAt.
export function fillCollision(city, collision) {
  // A landmark building's collision is its drawn mass, not the boxes of
  // its footprints: those are switched off (one box per building stays)
  // and the lazy 'landmarks' layer stands in for them.
  // (The real houses likewise: world/homes.js, their turned wings.)
  const lm = landmarkShapesOf(city).skip, hm = homesOf(city).skip;
  for (const b of city.buildings) {
    const box = collision.addBox(b.x0, b.z0, b.x1, b.z1, b.h, b.kind);
    if (box && (lm.has(b) || hm.has(b))) box.off = true;
  }
  if ((lm.size || hm.size) && collision.addLayer) {
    const layer = createLandmarkLayer(city);
    collision.addLayer(layer);
    collision.landmarkLayer = layer; // the loader fills it before play (render/realcity.js)
  }
  fillRoadEndCollision(city, collision);
  fillCropFence(city, collision);
  fillLandmarkCollision(city, collision);
  fillFrontCollision(city, collision);
  fillSecretCollision(city, collision);
  fillPropCollision(city, collision);
  fillEdgeCollision(city, collision);
  attachGround(city);
  if (collision.isBroken) city.propBroken = (x, z) => collision.broken > 0 && collision.isBroken(x, z);
  return collision;
}

// The Ocean Drive street fronts (world/sbfronts.js, city.fronts, planned
// before the tiles): each is a solid face laid up to a few meters in front
// of its building's boxes, with returns back to them. Only the boxes
// collided, so a car drove through the drawn face and its returns into the
// room behind (0.58 playtest: "the player can drive through buildings").
// The face's volume (t 0..w along it, n 0..-depth into it) is filled with
// capsules parallel to the face, at most FRONT_STEP m apart, so no car fits
// between them and none tunnels through at speed.
const FRONT_R = 0.5, FRONT_STEP = 0.9;
export function fillFrontCollision(city, collision) {
  const F = city && city.fronts;
  if (!F || !F.length || !collision.addSegment) return 0;
  let n = 0;
  for (const f of F) {
    if (!(f.w > 0) || !(f.depth > 0)) continue;
    const h = Math.max(3, f.h || 6);
    const d = Math.max(f.depth, 2 * FRONT_R);
    const k = Math.max(1, Math.ceil((d - 2 * FRONT_R) / FRONT_STEP) + 1);
    for (let i = 0; i < k; i++) {
      const o = -(FRONT_R + (k > 1 ? (i * (d - 2 * FRONT_R)) / (k - 1) : 0));
      const x0 = f.ox + f.nx * o + f.tx * FRONT_R, z0 = f.oz + f.nz * o + f.tz * FRONT_R;
      const x1 = f.ox + f.nx * o + f.tx * (f.w - FRONT_R), z1 = f.oz + f.nz * o + f.tz * (f.w - FRONT_R);
      collision.addSegment(x0, z0, x1, z1, FRONT_R, h, 'building');
      n++;
    }
    if (collision.addCanopy) for (const t of f.tables || []) collision.addCanopy(t.x, t.z, CAFE_CANOPY.r, CAFE_CANOPY.y0, CAFE_CANOPY.y1);
  }
  return n;
}

// The tag alley's dumpster and crate stack (world/secrets.js ALLEY_PROPS,
// drawn by render/secretsmesh.js): drawn but not solid, a car drove through
// them (world integrity audit, 2026-12-22).
const ALLEY_BOX = [0, 0, 0, 0];
export function fillSecretCollision(city, collision) {
  const S = city && city.secretSpots;
  let n = 0;
  if (!S) return n;
  for (const s of S) {
    if (s.kind !== 'alley' || !s.tag) continue;
    for (const p of ALLEY_PROPS) {
      const b = alleyPropBox(s.tag, p, ALLEY_BOX);
      collision.addBox(b[0], b[1], b[2], b[3], p.h, 'secret');
      n++;
    }
  }
  return n;
}

// The landmarks' solids (moved from render/props.js): four legs per dock
// crane, the lighthouse tower.
export function fillLandmarkCollision(city, collision) {
  const L = city.landmarks;
  if (!L) return collision;
  for (const c of L.cranes || []) for (const ox of [-7, 7]) for (const oz of [-6, 6]) collision.addCircle(c.x + ox, c.z + oz, 0.9, 27, 'crane');
  if (L.lighthouse) collision.addCircle(L.lighthouse.x, L.lighthouse.z, 3.7, 24 + 5, 'lighthouse');
  return collision;
}

// The landmark buildings (world/landmarkshapes.js) as the lazy
// 'landmarks' layer: boxes of each drawn height field, tier by tier, the
// outline walls of the parts on the ground and thin posts. Made at the
// first query, a pure function of the city.
function createLandmarkLayer(city) {
  let map = null;
  const none = [];
  const fill = () => {
    map = new Map();
    const put = (it, x0, z0, x1, z1) => {
      for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) {
        for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
          const k = (cx + 4096) * 8192 + cz + 4096;
          let l = map.get(k);
          if (!l) map.set(k, (l = []));
          l.push(it);
        }
      }
    };
    eachLandmarkSolid(city, (kind, a, b, c, d, h) => {
      if (kind === 2) put(mkShape(0, a, b, c, d, 0, 0, 0, h, 'building'), a, b, c, d);
      else if (kind) put(mkShape(1, 0, 0, 0, 0, a, b, c, h, 'building'), a - c, b - c, a + c, b + c);
      else put(mkShape(2, a, b, c, d, 0, 0, 0.3, h, 'building'), Math.min(a, c) - 0.3, Math.min(b, d) - 0.3, Math.max(a, c) + 0.3, Math.max(b, d) + 0.3);
    });
    eachHomeSolid(city, (a, b, c, d, r, h) => put(mkShape(2, a, b, c, d, 0, 0, r, h, 'building'), Math.min(a, c) - r, Math.min(b, d) - r, Math.max(a, c) + r, Math.max(b, d) + r));
  };
  return {
    name: 'landmarks',
    // Fill now (the loader calls this behind the loading screen: the first
    // fill is about 200 ms of work, a long hitch if it fell in play).
    warm() {
      if (!map) fill();
    },
    has() {
      return map !== null;
    },
    cell(cx, cz) {
      if (!map) fill();
      return map.get((cx + 4096) * 8192 + cz + 4096) || none;
    },
  };
}

// The street props (lamps, signs, signal masts, furniture, trees, palms)
// as the lazy 'props' layer (world/propsolid.js). Returns the layer.
export function fillPropCollision(city, collision) {
  const layer = createPropLayer(city, { keepShapes: PROP_KEEP_SHAPES });
  if (collision.addLayer) collision.addLayer(layer);
  return layer;
}

// The sea walls and rails as the lazy 'edges' layer (world/edgelines.js).
// Returns the layer (city.edgeLines points at it for the renderer).
export function fillEdgeCollision(city, collision) {
  const layer = createEdgeLayer(city, { keepShapes: EDGE_KEEP_SHAPES });
  if (collision.addLayer) collision.addLayer(layer);
  city.edgeLines = layer;
  return layer;
}

// The striped barriers of the generated road ends at a region's sea
// edges (city.roadEnds, docs/PLAN_V2.md 3.4): a row of posts across the
// road, 1 m apart, tag 'barrier'. Pure.
export const BARRIER_POST_R = PROP_SOLIDS.roadend.r, BARRIER_H = PROP_SOLIDS.roadend.h;
export function fillRoadEndCollision(city, collision) {
  for (const re of city.roadEnds || []) {
    const b = re.barrier;
    const px = -Math.sin(b.heading), pz = Math.cos(b.heading); // across the road
    const n = Math.max(2, Math.ceil(b.w));
    for (let k = 0; k <= n; k++) {
      const t = -b.w / 2 + (b.w * k) / n;
      collision.addCircle(b.x + px * t, b.z + pz * t, BARRIER_POST_R, BARRIER_H, 'barrier');
    }
  }
  // The barricades of the dead ends inside the region (world/deadends.js).
  for (const de of deadEnds(city)) {
    const px = -Math.sin(de.heading), pz = Math.cos(de.heading);
    const n = Math.max(2, Math.ceil(de.w));
    for (let k = 0; k <= n; k++) {
      const t = -de.w / 2 + (de.w * k) / n;
      collision.addCircle(de.x + px * t, de.z + pz * t, BARRIER_POST_R, BARRIER_H, 'barrier');
    }
  }
  return collision;
}

// The edge of a region on land (Play Lab round 2): a road-end barrier
// spans its own road and a little more, and a car steered round its end
// over the sidewalk or the verge (by a median 3.9 m, up to 17 m) drove on
// off the map: 309 of 1547 steered runs at the 221 road ends of the six
// maps. A low line of posts CROP_FENCE m outside the crop, on land only
// (sea and bay stay open to boats, swimmers and seaplanes, which have their
// own edge), stops a car or a walker there. It stands past every road-end
// barrier (at most 16.4 m past the crop in the six maps; every road node is inside it), so it never crosses a road that is
// in play. Pure.
export const CROP_FENCE = 22, CROP_FENCE_STEP = 6, CROP_FENCE_H = 3;
export function fillCropFence(city, collision) {
  const c = city && city.region ? city.crop : null;
  if (!c || !collision.addSegment || typeof city.shoreDist !== 'function') return 0;
  const F = CROP_FENCE, S = CROP_FENCE_STEP;
  const x0 = c.x0 - F, x1 = c.x1 + F, z0 = c.z0 - F, z1 = c.z1 + F;
  let n = 0;
  const run = (ax, az, bx, bz) => {
    const L = Math.hypot(bx - ax, bz - az), k = Math.max(1, Math.ceil(L / S));
    for (let i = 0; i < k; i++) {
      const t0 = i / k, t1 = (i + 1) / k;
      const sx = ax + (bx - ax) * t0, sz = az + (bz - az) * t0, ex = ax + (bx - ax) * t1, ez = az + (bz - az) * t1;
      if (Math.max(city.shoreDist(sx, sz), city.shoreDist(ex, ez), city.shoreDist((sx + ex) / 2, (sz + ez) / 2)) <= -3) continue;
      collision.addSegment(sx, sz, ex, ez, 0.3, CROP_FENCE_H, 'edge');
      n++;
    }
  };
  run(x0, z0, x1, z0);
  run(x1, z0, x1, z1);
  run(x1, z1, x0, z1);
  run(x0, z1, x0, z0);
  return n;
}

// ---- Lot solids (docs/REVAMP.md 6.2) ----
// Every solid feature that dressLot lists for a lot, and the static cars
// the renderer parks in parking lot bays, as collision shapes for the whole
// map at city build: the simulation never waits on a tile being drawn.

function cellHash(i, j) {
  let h = Math.imul(i * 73856093 ^ j * 19349663, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

// Bays the parked-car system fills (city.parkingSpots entries with
// lot: true), keyed by the bay center on a 0.5 m grid.
const listedCache = new WeakMap();
function listedBays(city) {
  let s = listedCache.get(city);
  if (s) return s;
  s = new Set();
  for (const p of city.parkingSpots || []) if (p.lot) s.add(Math.round(p.x * 2) * 65536 + Math.round(p.z * 2));
  listedCache.set(city, s);
  return s;
}

// The static car of one bay (center bx, bz of a row feature with variant
// v) when the lot is `fill` full (lots.js lotFill; FILL_MAX, the most a
// lot ever holds, by default): -1 when the bay stays empty (a listed spot,
// or a hash at or over the fill), else the hash u in 0..fill that picks
// its color and facing. One rule for both: the renderer (render/lotmesh.js
// lotCarAt) draws a car where this says there is one at the hour's fill,
// and the lot layer switches a bay car's shapes off at an hour whose fill
// leaves that bay empty (setHour).
export function bayCar(city, bx, bz, v, fill = FILL_MAX) {
  const key = Math.round(bx * 2) * 65536 + Math.round(bz * 2);
  const u = cellHash(Math.round(bx * 3), Math.round(bz * 3) + v);
  return listedBays(city).has(key) || u >= fill ? -1 : u;
}
// The occupancy hash of a bay of lot `lot` (0.13.8): bayCar's hash scaled by
// where the bay lies in its lot (lots.js bayScale: a lot fills from its
// front back). -1 when the bay is a listed one, else a value that may pass
// 1; the bay holds a car when it is under the lot's fill. The lot layer's
// bay cars and the drawn ones (render/parkedfield.js) both use it.
export function bayLotU(city, lot, bx, bz, v) {
  const u = bayCar(city, bx, bz, v, 2);
  return u < 0 ? -1 : u * bayScale(lot, bx, bz);
}

// Collision shapes for the features of one lot (pushed to `list` when
// given), by their PROP_SOLIDS entry (world/propsolid.js): 'solid' and
// 'break' kinds get a shape, 'flat' ones none. A circle for round ones
// (r), a box for boxes along the world axes, else a row of circles. A
// kind missing from the table falls back to the feature's own `solid`
// flag (test/prop-collision.test.js fails on such a kind).
export function addLotSolids(collision, feats, n, list = null) {
  let made = 0;
  const put = (s) => { made++; if (list) list.push(s); return s; };
  for (let q = 0; q < n; q++) {
    const f = feats[q];
    const e = PROP_SOLIDS[f.kind];
    // (A planter box, a bed in its curb, is solid as tall as the curb: propsolid.js curbSolid.)
    const curb = curbSolid(e, f);
    if (e ? e.mode === 'flat' || (e.mode === 'soft' && !curb) : !f.solid) continue;
    // A soft fence (South Beach, world/lots.js): a shape SOFT_H tall that
    // any car knocks flat without stopping (SOFT_FENCE) and a walker
    // passes (entities/onfoot.js resolves from SOFT_Y up).
    const softF = !!f.soft && !!e;
    const hgt = curb ? curb : softF || (e && e.walk) ? SOFT_H : e && Number.isFinite(e.h) ? e.h : f.h || 1.5;
    const first = made;
    const round = e ? !!e.r : f.r > 0;
    if (round) {
      const r = e ? (e.r === 'feat' ? f.r || 0.5 : e.lotR || e.r) : f.r;
      put(collision.addCircle(f.x, f.z, r, hgt, 'lot'));
    } else {
      const fixed = e && Array.isArray(e.box);
      const h = f.heading || 0, c = Math.cos(h), s = Math.sin(h);
      const hl = (fixed ? e.box[0] : f.l || 0) / 2, hw = Math.max(0.15, (fixed ? e.box[1] : f.w || 0) / 2);
      if (Math.abs(s) < 0.02 || Math.abs(c) < 0.02) {
        const ex = Math.abs(c) * hl + Math.abs(s) * hw, ez = Math.abs(s) * hl + Math.abs(c) * hw;
        put(collision.addBox(f.x - ex, f.z - ez, f.x + ex, f.z + ez, hgt, 'lot'));
      } else {
        // A slanted one: one capsule end to end (a row of circles hw
        // apart before 0.31.3: a 20 m fence was 68 shapes, most of a long
        // drive's memory and of a query's list near a fenced lot).
        put(collision.addSegment(f.x - c * hl, f.z - s * hl, f.x + c * hl, f.z + s * hl, hw, hgt, 'lot'));
      }
      // The prop's further boxes (propsolid.js `more`: the lifeguard tower's ramp), in its facing.
      if (e && e.more) {
        for (const m of e.more) {
          const mx = f.x + c * m[0] - s * m[1], mz = f.z + s * m[0] + c * m[1], ml = m[2] / 2, mw = Math.max(0.15, m[3] / 2);
          if (Math.abs(s) < 0.02 || Math.abs(c) < 0.02) {
            const ex = Math.abs(c) * ml + Math.abs(s) * mw, ez = Math.abs(s) * ml + Math.abs(c) * mw;
            put(collision.addBox(mx - ex, mz - ez, mx + ex, mz + ez, m[4], 'lot'));
          } else put(collision.addSegment(mx - c * ml, mz - s * ml, mx + c * ml, mz + s * ml, mw, m[4], 'lot'));
        }
      }
    }
    if (list && e) {
      const grp = e.mode === 'break' || softF ? list.slice(list.length - (made - first)) : null;
      for (let i = list.length - (made - first); i < list.length; i++) {
        const sh = list[i];
        sh.ptype = f.kind;
        if (grp) setBreakGroup(sh, softF ? SOFT_FENCE : e, grp);
      }
    }
  }
  return made;
}

// A bay car circle's hash (the lot layer turns the car off at a lower
// fill), kept beside the shape rather than on it: one more property on
// some circles gave them a second object shape, and the circle reads in
// resolveIn then boxed every number (docs/PERF.md, 0.12.6).
const BAY_U = new WeakMap();
// One box per static bay car, tag 'car' (two circles before R6): the car of
// the bay's pose (world/baycars.js bayPose: its model, center and facing, as
// drawn).
const BAY_POSE = { x: 0, z: 0, yaw: 0, spec: 0, color: 0, hl: 0, hw: 0 };
export function addBayCars(city, collision, feats, n, list = null, lot = null) {
  let made = 0;
  // A bay whose car would stand on a lot feature never holds one (lots.js
  // blockedBays); one with no room for any model of the mix neither (bayRooms).
  const blocked = blockedBays(feats);
  const rooms = bayRooms(city, feats, lot);
  const mix = (lot && LOT_MIX_IDX[lot.district]) || LOT_MIX_IDX.midtown;
  let k = 0;
  for (let q = 0; q < n; q++) {
    const f = feats[q];
    if (f.kind !== 'bay') continue;
    eachBay(f, (bx, bz) => {
      const kk = k++;
      const u = blocked[kk] ? -1 : bayLotU(city, lot, bx, bz, f.v);
      if (u < 0 || u >= FILL_MAX) return;
      if (!bayPose(bx, bz, f.heading, rooms.fwd[kk], rooms.back[kk], mix, BAY_POSE)) return;
      // The rows run along the world axes and a car stands within a few
      // degrees of square to its row: its box along the axes is the car's
      // rectangle and at most 15 cm more at the ends (corners and all: two
      // circles left the corners open, a walker got 0.3 m into them).
      const c = Math.abs(Math.cos(BAY_POSE.yaw)), sn = Math.abs(Math.sin(BAY_POSE.yaw));
      const ex = BAY_POSE.hl * c + BAY_POSE.hw * sn, ez = BAY_POSE.hl * sn + BAY_POSE.hw * c;
      const a = collision.addBox(BAY_POSE.x - ex, BAY_POSE.z - ez, BAY_POSE.x + ex, BAY_POSE.z + ez, 1.4, 'car');
      // The bay's hash: the lot layer turns the car off at a lower fill.
      if (a) { BAY_U.set(a, u); a.brk = CAR_BRK; }
      made++;
      if (list) list.push(a);
    });
  }
  return made;
}

// The static posts of a city (road end and dead end barriers, crane legs,
// the lighthouse) as fillCollision adds them, on a 32 m grid: cell key
// i * 65536 + j -> [x, z, r, ...]. For the parked cars' room (R6).
const POSTS = new WeakMap();
export function staticPosts(city) {
  let posts = POSTS.get(city);
  if (posts) return posts;
  posts = new Map();
  const sink = {
    addCircle(x, z, r) {
      for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) {
        for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
          const k = i * 65536 + j;
          let l = posts.get(k);
          if (!l) posts.set(k, (l = []));
          l.push(x, z, r);
        }
      }
      return null;
    },
  };
  fillRoadEndCollision(city, sink);
  fillLandmarkCollision(city, sink);
  POSTS.set(city, posts);
  return posts;
}

// ---- Bay rooms (R6) ----
// How far a car in each bay of a lot's dressing may reach from the bay
// center along its axis (across the row) before it meets something: fwd
// toward heading + 90 degrees, back the other way, in eachBay order. What
// ends the room: another row's bays, a solid feature of the lot (its
// collision shapes: hedges, walls, signs, lamps, trees), a building box,
// and the end of the lot's paving (the cells of lot `lot`, city.lotAt; or,
// with no lot given, city.lotTypeAt 'carpark': the next lot's hedge stands
// on its own cells).
// Each counts when it reaches within BAY_SIDE of the bay's center line.
// 0 for a blocked bay. Kept per dressing array (as blockedBays); a pure
// function of the city and the dressing.
const roomCache = new WeakMap();
const ROOM_SOL = [], ROOM_IDS = [], ROOM_POST = [];
export function bayRooms(city, feats, lot = null) {
  const kept = roomCache.get(feats);
  if (kept && kept.first === feats[0] && kept.len === feats.length && kept.city === city && kept.lot === lot) return kept.out;
  let n = 0;
  for (let q = 0; q < feats.length; q++) if (feats[q].kind === 'bay') n += bayCount(feats[q]);
  const out = { fwd: new Float32Array(n), back: new Float32Array(n) };
  bayRoomsInto(city, feats, blockedBays(feats), out.fwd, out.back, lot);
  roomCache.set(feats, { first: feats[0], len: feats.length, city, lot, out });
  return out;
}
// The same into fwd and back (long enough), with the blocked flags given.
export function bayRoomsInto(city, feats, blocked, fwd, back, lot = null) {
  // The bays' bounds, the lot's solids and the buildings round them.
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, nBays = 0;
  for (let q = 0; q < feats.length; q++) {
    const f = feats[q];
    if (f.kind !== 'bay') continue;
    const e = f.l / 2 + 2.5 + BAY_REACH;
    if (f.x - e < x0) x0 = f.x - e;
    if (f.x + e > x1) x1 = f.x + e;
    if (f.z - e < z0) z0 = f.z - e;
    if (f.z + e > z1) z1 = f.z + e;
    nBays += bayCount(f);
  }
  if (!nBays) return;
  ROOM_SOL.length = 0;
  addLotSolids(SHAPE_SINK, feats, feats.length, ROOM_SOL);
  let nb = 0;
  if (city && typeof city.buildingsNear === 'function') {
    city.buildingsNear(x0, z0, x1, z1, ROOM_IDS);
    nb = ROOM_IDS.length;
  }
  const B = city && city.buildings;
  // The static posts round the bays (a dead end's barrier by a lot).
  let nPost = 0;
  if (city && city.nodes) {
    const P = staticPosts(city);
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) {
      for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
        const l = P.get(i * 65536 + j);
        if (!l) continue;
        for (let q = 0; q < l.length; q += 3) {
          if (l[q] < x0 || l[q] > x1 || l[q + 1] < z0 || l[q + 1] > z1) continue;
          ROOM_POST[nPost++] = l[q]; ROOM_POST[nPost++] = l[q + 1]; ROOM_POST[nPost++] = l[q + 2];
        }
      }
    }
  }
  const lotAt = lot && city && typeof city.lotAt === 'function' ? city.lotAt : null;
  const typeAt = lotAt ? null : city && typeof city.lotTypeAt === 'function' ? city.lotTypeAt : null;
  // The street ground by the per-edge rules (ground.js baseAt: road, sidewalk, median; the
  // same answer as surfaceAt at 908 of 909 lot edge points in South Beach, at a seventeenth of
  // its cost on cold cells). Taken from the city's one ground (made here when nothing made it
  // yet), so the bays' answer does not depend on which ran first: the drawn lot cars and the
  // collision world's must agree.
  const surfAt = city && city.edges && city.nodes ? groundOf(city).baseAt : null;
  const edgesNear = city && typeof city.edgesNear === 'function' ? city.edgesNear : null;
  let k = 0;
  for (let q = 0; q < feats.length; q++) {
    const f = feats[q];
    if (f.kind !== 'bay') continue;
    const nbf = bayCount(f);
    const ca = Math.cos(f.heading), sa = Math.sin(f.heading);
    // u along the car's axis (-sa, ca), v along the row (ca, sa).
    const ax = -sa, az = ca;
    const half = (nbf * 2.5) / 2;
    for (let s = 0; s < nbf; s++, k++) {
      if (blocked[k]) { fwd[k] = back[k] = 0; continue; }
      const o = -half + (s + 0.5) * 2.5;
      const bx = f.x + ca * o, bz = f.z + sa * o;
      ROOM.f = BAY_REACH;
      ROOM.b = BAY_REACH;
      // A bay whose own strip lies on a street's sidewalk, median or road (a lot box that
      // reaches over a slip road's island, South Beach (3969.7, 646.8)): no car. The ends
      // below only look along the car's axis, so a car beside such a strip stood on it.
      // Only the bays by the lot's box edge are asked (the street is outside the lot).
      // (And only where a street's strip comes within STREET_NEAR, a grid query; a cold
      // ground cell costs milliseconds.)
      if (surfAt && lot && Math.min(bx - lot.x0, lot.x1 - bx, bz - lot.z0, lot.z1 - bz) < BAY_EDGE
        && (!edgesNear || edgesNear(bx, bz, STREET_NEAR, NEAR_EDGES).length > 0) && bayOnStreet(surfAt, bx, bz, ax, az, ca, sa)) { fwd[k] = back[k] = 0; continue; }
      for (let m = 0; m < ROOM_SOL.length && ROOM.f > 0; m++) {
        const sh = ROOM_SOL[m];
        if (sh.kind === 0) roomBox(bx, bz, ax, az, ca, sa, (sh.x0 + sh.x1) / 2, (sh.z0 + sh.z1) / 2, (sh.x1 - sh.x0) / 2, (sh.z1 - sh.z0) / 2, 0, 1, BAY_SIDE);
        else if (sh.kind === 2) {
          // A capsule as the row of circles it stands for (the bays' room as before).
          const hl = Math.hypot(sh.x1 - sh.x0, sh.z1 - sh.z0) / 2, k = Math.max(1, Math.ceil(hl / sh.r));
          for (let i = 0; i <= k && ROOM.f > 0; i++) roomBox(bx, bz, ax, az, ca, sa, sh.x0 + ((sh.x1 - sh.x0) * i) / k, sh.z0 + ((sh.z1 - sh.z0) * i) / k, sh.r, sh.r, 0, 1, BAY_SIDE);
        } else roomBox(bx, bz, ax, az, ca, sa, sh.x, sh.z, sh.r, sh.r, 0, 1, BAY_SIDE);
      }
      for (let m = 0; m < nPost && ROOM.f > 0; m += 3) roomBox(bx, bz, ax, az, ca, sa, ROOM_POST[m], ROOM_POST[m + 1], ROOM_POST[m + 2], ROOM_POST[m + 2], 0, 1, BAY_SIDE);
      for (let m = 0; m < nb && ROOM.f > 0; m++) {
        const b = B[ROOM_IDS[m]];
        roomBox(bx, bz, ax, az, ca, sa, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, (b.x1 - b.x0) / 2, (b.z1 - b.z0) / 2, 0, 1, BAY_SIDE);
      }
      // The other rows' bays (2.5 m wide, 5 m deep; their own cars keep
      // within them).
      for (let m = 0; m < feats.length && ROOM.f > 0; m++) {
        const g = feats[m];
        if (g === f || g.kind !== 'bay') continue;
        // The row's box: half extents along its own axes (cos, sin) and (-sin, cos).
        roomBox(bx, bz, ax, az, ca, sa, g.x, g.z, (bayCount(g) * 2.5) / 2, 2.5, Math.sin(g.heading), Math.cos(g.heading), BAY_SIDE - 0.2);
      }
      // The paving: the corners and the middle of the car's ends on the lot.
      if ((lotAt || typeAt) && ROOM.f > 0) {
        for (let dir = 0; dir < 2; dir++) {
          const sg = dir ? -1 : 1, lim = dir ? ROOM.b : ROOM.f;
          for (let e = 2.2; e <= lim + 1e-6; e += 0.1) {
            let ok = true;
            for (let t = -1; t <= 1 && ok; t++) {
              const px = bx + ax * sg * e + ca * t * BAY_SIDE, pz = bz + az * sg * e + sa * t * BAY_SIDE;
              if (lotAt ? lotAt(px, pz) !== lot : typeAt(px, pz) !== 'carpark') ok = false;
              // Nor within PAVE_PAD of another lot (its border hedge stands
              // on its own cells, up to its half thickness from the edge).
              if (ok && lotAt) {
                const o = lotAt(px + ax * sg * PAVE_PAD, pz + az * sg * PAVE_PAD);
                if (o && o !== lot) ok = false;
              }
            }
            if (!ok) {
              if (dir) ROOM.b = e - 0.1; else ROOM.f = e - 0.1;
              break;
            }
          }
        }
      }
      fwd[k] = ROOM.f > 0 ? ROOM.f : 0;
      back[k] = ROOM.b > 0 ? ROOM.b : 0;
    }
  }
  ROOM_SOL.length = 0;
}
const ROOM = { f: 0, b: 0 };
// The bay's car strip (its middle, and 0 and 2.2 m each way along the car's axis at
// BAY_SIDE - 0.1 each side of its center line) touches street ground (ground.js baseAt: 1 road, 2 sidewalk, 3 median).
const BAY_EDGE = 4; // m: a bay center this near the lot box's edge is checked
// m from the bay center to a street's strip (edgesNear adds the half width): the car strip
// (2.2 m), a sidewalk (1.8 m) and half of a wide median.
const STREET_NEAR = 9;
const NEAR_EDGES = [];
function bayOnStreet(surfAt, bx, bz, ax, az, rx, rz) {
  const sw = BAY_SIDE - 0.1;
  for (let e = -2.2; e <= 2.2 + 1e-6; e += 2.2) {
    for (let t = -1; t <= 1; t += 2) {
      if (surfAt(bx + ax * e + rx * t * sw, bz + az * e + rz * t * sw) !== 0) return true;
    }
  }
  return surfAt(bx, bz) !== 0;
}
const PAVE_PAD = 0.4;
// A box (center cx, cz; half extents ex, ez along its axes (c, s) and
// (-s, c): s = 0, c = 1 for a box along the world axes) against the bay at
// (bx, bz) with car axis (ax, az) and row axis (rx, rz): reaching within
// band of the car's center line, it ends the room on its side (both, when
// it covers the bay center).
function roomBox(bx, bz, ax, az, rx, rz, cx, cz, ex, ez, s, c, band) {
  const dx = cx - bx, dz = cz - bz;
  const u = dx * ax + dz * az, v = dx * rx + dz * rz;
  const a1u = c * ax + s * az, a1v = c * rx + s * rz;
  const a2u = -s * ax + c * az, a2v = -s * rx + c * rz;
  const eu = ex * Math.abs(a1u) + ez * Math.abs(a2u), ev = ex * Math.abs(a1v) + ez * Math.abs(a2v);
  if (Math.abs(v) >= band + ev) return;
  const u0 = u - eu, u1 = u + eu;
  if (u0 >= 0) { if (u0 < ROOM.f) ROOM.f = u0; } else if (u1 <= 0) { if (-u1 < ROOM.b) ROOM.b = -u1; } else { ROOM.f = 0; ROOM.b = 0; }
}

// Every lot of the city, in lot order (deterministic: dressLot depends on
// the lot alone). dress: dressLot or another with the same contract.
// Returns the shapes made (list) so they can be switched off together.
export function fillLotCollision(city, collision, dress = dressLot, list = []) {
  if (!city.lots || !dress) return list;
  const feats = [];
  for (const lot of city.lots) {
    if (!lot || lot.type === 'verge' || lot.type === 'airfield') continue;
    feats.length = 0;
    dress(city, lot, feats);
    clearWalkways(city, lot, feats);
    addLotSolids(collision, feats, feats.length, list);
    addBayCars(city, collision, feats, feats.length, list, lot);
  }
  return list;
}

// ---- Lazy lot layer ----
// How far a lot's solid shapes may reach past its box (m): features stand
// on the lot's cells, round ones keep their disc in the lot, a bay car
// stays in its bay. test/collision-lazy.test.js checks every shape of the
// whole map against it.
export const LOT_SHAPE_REACH = 6;
// A long drive across the map made every lot's shapes it passed and kept
// them all (about 300 bytes a shape; fences and walls are most of them:
// some 100k shapes, 30 MB, after a tour of the city). The game's layer
// (opts.keepShapes = LOT_KEEP_SHAPES, render/realcity.js): past that many
// made shapes, the lots farther than LOT_KEEP_R m from the lot being made
// are let go (made again, the same, when a query comes back). A lot with
// a broken prop is kept (the break and its return belong to that shape).
// Tools and tests that hold shapes across a whole sweep keep every lot
// (the default).
// 10000 (campaign 3, Agent 9), with 1536 dressed lots (world/lots.js
// DRESS_CACHE_MAX): the lowest two-hour growth of the cache soak's rows
// (low-mid, at Low graphics: +12.67%, run 50196725050). Heap snapshots from
// 300 to 6000 s show the caches filling for the first 20 minutes, then flat.
export const LOT_KEEP_SHAPES = 10000;
export const LOT_KEEP_R = 900;

// The shape objects of the collision world, made without a grid: the
// lazy layer lists them in its own cells.
const SHAPE_SINK = {
  addBox: (x0, z0, x1, z1, h = 10, tag = null) => mkShape(0, x0, z0, x1, z1, 0, 0, 0, h, tag),
  addCircle: (x, z, r, h = 5, tag = null) => mkShape(1, 0, 0, 0, 0, x, z, r, h, tag),
  addSegment: (x0, z0, x1, z1, r = 0.25, h = 0.9, tag = null) => mkShape(2, x0, z0, x1, z1, 0, 0, r, h, tag),
};

// The lots' solids as a lazy layer of `collision` (replacing any layer it
// had): no shape is made now. The first query that touches a collision
// cell fills that cell: for each lot whose box (plus LOT_SHAPE_REACH) overlaps
// it, in lot id order, the lot's shapes (made once per lot, from the
// shared dressing cache, lots.js lotDressCache) that overlap the cell, in
// the order addLotSolids and addBayCars make them. Nothing in a cell
// depends on when, or in what order, cells are touched; a full sweep has
// exactly the shapes fillLotCollision adds. Returns the layer: count()
// (every shape, all made), stats.
export function attachLotCollision(city, collision, dress = dressLot, opts = {}) {
  const layer = createLotLayer(city, dress, opts);
  collision.setLotLayer(layer);
  return layer;
}

export function createLotLayer(city, dress = dressLot, opts = {}) {
  let keepShapes = opts.keepShapes > 0 ? opts.keepShapes : Infinity;
  let keepR = opts.keepR > 0 ? opts.keepR : LOT_KEEP_R;
  const lots = city.lots || [];
  const cache = lotDressCache(city, dress);
  const cellOf = (v) => Math.floor(v / CELL);
  // Cell range over every lot's box plus the reach.
  let gx0 = Infinity, gz0 = Infinity, gx1 = -Infinity, gz1 = -Infinity;
  const usable = (lot) => lot && lot.type !== 'verge' && lot.type !== 'airfield';
  for (let k = 0; k < lots.length; k++) {
    const lot = lots[k];
    if (!usable(lot)) continue;
    gx0 = Math.min(gx0, cellOf(lot.x0 - LOT_SHAPE_REACH));
    gz0 = Math.min(gz0, cellOf(lot.z0 - LOT_SHAPE_REACH));
    gx1 = Math.max(gx1, cellOf(lot.x1 + LOT_SHAPE_REACH));
    gz1 = Math.max(gz1, cellOf(lot.z1 + LOT_SHAPE_REACH));
  }
  const W = gx1 >= gx0 ? gx1 - gx0 + 1 : 0, H = gz1 >= gz0 ? gz1 - gz0 + 1 : 0;
  const NC = W * H;
  // Lots by cell (lot indices ascending), as start offsets and items.
  const start = new Int32Array(NC + 1);
  const each = (lot, fn) => {
    const i0 = cellOf(lot.x0 - LOT_SHAPE_REACH) - gx0, i1 = cellOf(lot.x1 + LOT_SHAPE_REACH) - gx0;
    const j0 = cellOf(lot.z0 - LOT_SHAPE_REACH) - gz0, j1 = cellOf(lot.z1 + LOT_SHAPE_REACH) - gz0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * W + i);
  };
  for (let k = 0; k < lots.length; k++) if (usable(lots[k])) each(lots[k], (c) => start[c + 1]++);
  for (let c = 0; c < NC; c++) start[c + 1] += start[c];
  const items = new Int32Array(NC ? start[NC] : 0);
  const fillAt = start.slice(0, NC);
  for (let k = 0; k < lots.length; k++) if (usable(lots[k])) each(lots[k], (c) => { items[fillAt[c]++] = k; });

  const cellLists = new Array(NC).fill(null);
  const lotShapes = new Array(lots.length).fill(null);
  // The bay cars by the hour (setHour): NaN until a game sets the clock,
  // when every bay car up to FILL_MAX stands (tests, tools).
  let fillHour = NaN;
  const carShapes = [], carLots = [], carU = [], carLotK = [];
  // The shapes still to switch for the last hour set (from hourAt on).
  let hourAt = 0;
  const HOUR_SLICE = 2500;
  function setHour(hour, slice = HOUR_SLICE) {
    const h = Math.floor((((hour % 24) + 24) % 24) * 2) / 2;
    if (!(h >= 0)) return;
    if (h !== fillHour) {
      fillHour = h;
      hourAt = 0;
    }
    if (hourAt >= carShapes.length) return;
    // At most `slice` shapes a call (the parked system calls it every
    // step: a half hour's switch is spread over a few steps); the shapes
    // of one lot stand together, so its fill is worked out once per run
    // (0.13.8: a fill and a WeakMap read per shape, all in one step, cost a
    // phone a few ms at each half hour).
    const end = Math.min(carShapes.length, hourAt + slice);
    let lot = null, fill = 0;
    for (let i = hourAt; i < end; i++) {
      if (carLots[i] !== lot) { lot = carLots[i]; fill = lotFill(lot, h); }
      carShapes[i].off = carU[i] >= fill;
    }
    hourAt = end;
  }
  const stats = { cells: 0, lots: 0, shapes: 0, kept: 0, dropped: 0 };
  const F_EMPTY = [];
  // Lots whose shapes are made now (indices), and when to look again.
  const made = [];
  let dropAt = keepShapes;
  function holdsBreak(list) {
    for (let i = 0; i < list.length; i++) if (list[i].brk && !list[i].brk.car && list[i].off) return true;
    return false;
  }
  // Lets go of the lots far from lot `near` (see LOT_KEEP_SHAPES).
  function dropFar(near) {
    // (Box to box: a lot sharing a cell with it, however big, stays.)
    const A = lots[near], R2 = keepR * keepR;
    let w = 0, gone = 0;
    for (let r = 0; r < made.length; r++) {
      const k = made[r], lot = lots[k], list = lotShapes[k];
      const dx = Math.max(0, lot.x0 - A.x1, A.x0 - lot.x1), dz = Math.max(0, lot.z0 - A.z1, A.z0 - lot.z1);
      if (dx * dx + dz * dz <= R2 || holdsBreak(list)) { made[w++] = k; continue; }
      lotShapes[k] = null;
      stats.kept -= list.length;
      gone++;
      each(lot, (c) => { cellLists[c] = null; });
    }
    made.length = w;
    if (!gone) return;
    stats.dropped += gone;
    // The hour's bay cars: only those of lots still made.
    let n = 0;
    for (let i = 0; i < carShapes.length; i++) {
      if (lotShapes[carLotK[i]] === null) continue;
      carShapes[n] = carShapes[i]; carLots[n] = carLots[i]; carU[n] = carU[i]; carLotK[n] = carLotK[i];
      n++;
    }
    carShapes.length = carLots.length = carU.length = carLotK.length = n;
    hourAt = 0; // (the hour applied again to those kept: the same answer)
  }

  // The shapes of lot k, made the first time.
  function shapesOf(k) {
    let list = lotShapes[k];
    if (list) return list;
    const lot = lots[k];
    const feats = cache.get(lot) || F_EMPTY;
    list = [];
    addLotSolids(SHAPE_SINK, feats, feats.length, list);
    const n0 = list.length;
    addBayCars(city, SHAPE_SINK, feats, feats.length, list, lot);
    for (let i = n0; i < list.length; i++) {
      carShapes.push(list[i]);
      carLots.push(lot);
      carU.push(BAY_U.get(list[i]));
      carLotK.push(k);
      if (fillHour === fillHour) list[i].off = BAY_U.get(list[i]) >= lotFill(lot, fillHour);
    }
    lotShapes[k] = list;
    made.push(k);
    stats.lots++;
    stats.shapes += list.length;
    stats.kept += list.length;
    if (stats.kept > dropAt) {
      dropFar(k);
      // Not again before another quarter of the limit is made.
      dropAt = Math.max(keepShapes, stats.kept + keepShapes / 4);
    }
    return list;
  }
  function fill(c, cx, cz) {
    let list = null;
    for (let q = start[c]; q < start[c + 1]; q++) {
      const shapes = shapesOf(items[q]);
      for (let s = 0; s < shapes.length; s++) {
        const it = shapes[s];
        const k2 = it.kind;
        const x0 = k2 === 0 ? it.x0 : k2 === 2 ? Math.min(it.x0, it.x1) - it.r : it.x - it.r;
        const x1 = k2 === 0 ? it.x1 : k2 === 2 ? Math.max(it.x0, it.x1) + it.r : it.x + it.r;
        const z0 = k2 === 0 ? it.z0 : k2 === 2 ? Math.min(it.z0, it.z1) - it.r : it.z - it.r;
        const z1 = k2 === 0 ? it.z1 : k2 === 2 ? Math.max(it.z0, it.z1) + it.r : it.z + it.r;
        if (cx < cellOf(x0) || cx > cellOf(x1) || cz < cellOf(z0) || cz > cellOf(z1)) continue;
        (list || (list = [])).push(it);
      }
    }
    stats.cells++;
    cellLists[c] = list || NO_ITEMS;
    return cellLists[c];
  }
  // The lot shapes of collision cell (cx, cz), filled on first use.
  function cell(cx, cz) {
    const i = cx - gx0, j = cz - gz0;
    if (i < 0 || j < 0 || i >= W || j >= H) return NO_ITEMS;
    const c = j * W + i;
    return cellLists[c] || fill(c, cx, cz);
  }
  // Every lot's shapes (all made), by lot id, to fn.
  function allShapes(fn) {
    for (let k = 0; k < lots.length; k++) {
      if (!usable(lots[k])) continue;
      const list = shapesOf(k);
      for (let s = 0; s < list.length; s++) fn(list[s]);
    }
  }
  // Fills every cell overlapping the rectangle now (a warm-up; the
  // answers are the same with or without it).
  function prepare(x0, z0, x1, z1) {
    for (let cx = cellOf(x0); cx <= cellOf(x1); cx++) for (let cz = cellOf(z0); cz <= cellOf(z1); cz++) cell(cx, cz);
  }
  // The same in pieces (warm1: one lot's shapes, or one cell's list), a
  // stop whenever over() says the slice is used up (the city stream's
  // warm-up: a whole lot at once was up to 6 ms here, 25 ms at a 4x
  // throttle, campaign 3 Agent 8). The same cells filled, the same lists.
  function* prepareJob(x0, z0, x1, z1, over) {
    for (let cx = cellOf(x0); cx <= cellOf(x1); cx++) {
      for (let cz = cellOf(z0); cz <= cellOf(z1); cz++) {
        while (warm1(cx, cz)) if (over()) yield 'lots';
      }
    }
  }
  function count() {
    let n = 0;
    allShapes(() => n++);
    return n;
  }
  // Is cell (cx, cz) filled already (a query there costs no fill)?
  function has(cx, cz) {
    const i = cx - gx0, j = cz - gz0;
    return i < 0 || j < 0 || i >= W || j >= H || cellLists[j * W + i] !== null;
  }
  // One piece of the work of filling cell (cx, cz): one lot's shapes (its
  // dressing), or the list itself. 0 when the cell is filled already.
  function warm1(cx, cz) {
    const i = cx - gx0, j = cz - gz0;
    if (i < 0 || j < 0 || i >= W || j >= H) return 0;
    const c = j * W + i;
    if (cellLists[c] !== null) return 0;
    for (let q = start[c]; q < start[c + 1]; q++) {
      if (!lotShapes[items[q]]) { shapesOf(items[q]); return 1; }
    }
    fill(c, cx, cz);
    return 1;
  }
  // The most warm1 pieces cell (cx, cz) can take (each lot's dressing, then
  // the list): fixed by the map, whatever is made already (collision.js
  // warmLine counts by it, so a draw's warm-up does not change the count).
  function pieces(cx, cz) {
    const i = cx - gx0, j = cz - gz0;
    if (i < 0 || j < 0 || i >= W || j >= H) return 1;
    const c = j * W + i;
    return start[c + 1] - start[c] + 1;
  }
  // New limits (render/realcity.js setCacheLimits, the Low tier): applied
  // when the next lot is made.
  function setKeep(shapes, r) {
    keepShapes = shapes > 0 ? shapes : Infinity;
    keepR = r > 0 ? r : LOT_KEEP_R;
    dropAt = Math.min(dropAt, keepShapes);
  }
  return { cell, has, warm1, pieces, allShapes, prepare, prepareJob, count, shapesOf, stats, cache, setHour, setKeep };
}
