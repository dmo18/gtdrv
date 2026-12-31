import { LAB_MODELS } from './labmodels.js';
// Car models built in Blender by script (scripts/blender/*.py, owner
// 2026-12-10: "build our own in Blender"), packed into src/render/models
// by scripts/pack-model.mjs. Each model replaces the near body, glass,
// lamps and wheel of one spec for the hero level (the player's own car on
// Normal and High, the special units such as the SWAT truck, and the
// showroom picture; vehiclemesh.js heroEntry).
// Fleet traffic, Low and the distant levels share reductions of this
// source once ready. The procedural family covers unavailable models.
//
// The geometry carries the same attributes as carbody.js (position,
// normal, color with the baked occlusion, aCls, uv), so it draws with the
// same shared materials: no new shader program.
//
// The data loads on its own (a dynamic import, one chunk per model, no
// network beyond the game's own files) once loadAuthored() is called;
// until then the hero level stays procedural.
import * as THREE from 'three';

const SOURCES = {
  ...LAB_MODELS,
  vesper: () => import('./models/vesper.gen.js'),
  outlaw: () => import('./models/outlaw.gen.js'),
  solstice: () => import('./models/solstice.gen.js'),
  sports: () => import('./models/kestrel.gen.js'),
  sedan: () => import('./models/brigham.gen.js'),
  suv: () => import('./models/tallgrass.gen.js'),
  muscle: () => import('./models/redtail.gen.js'),
  ghostwake: () => import('./models/ghostwake.gen.js'),
  compact: () => import('./models/marlow.gen.js'),
  sunchaser: () => import('./models/sunchaser.gen.js'),
  pickup: () => import('./models/fieldhand.gen.js'),
  tidewinder: () => import('./models/tidewinder.gen.js'),
  van: () => import('./models/cartway.gen.js'),
  convertible: () => import('./models/shoreline.gen.js'),
  crossover: () => import('./models/sandpiper.gen.js'),
  midsize: () => import('./models/avenel.gen.js'),
  minivan: () => import('./models/homestead.gen.js'),
  crewcab: () => import('./models/ironbark.gen.js'),
  nightheron: () => import('./models/nightheron.gen.js'),
  truck: () => import('./models/stockman.gen.js'),
  citybus: () => import('./models/crosstown.gen.js'),
  schoolbus: () => import('./models/larkfield.gen.js'),
  semi: () => import('./models/plainsman.gen.js'),
  taxi: () => import('./models/cab.gen.js'),
  police: () => import('./models/patrol.gen.js'),
  swat: () => import('./models/bulwark.gen.js'), // the SWAT unit's armored truck (spec.model)
  firetruck: () => import('./models/brandwell.gen.js'), // the fire engine (in place of the service kit's near body)
};
const cache = new Map(); // spec id -> { body, glass, lamps, wheel } | null while loading
let version = 0;

export function hasAuthored(specId) {
  return Object.prototype.hasOwnProperty.call(SOURCES, specId);
}

/** Version counter: goes up when a model finishes loading (vehiclemesh re-checks its hero cars). */
export function authoredVersion() {
  return version;
}

/** The decoded parts for a spec, or null (no model, or not loaded yet). */
export function authoredParts(specId) {
  return cache.get(specId) || null;
}

/** Start the download of a model's file only (its decoding comes with loadAuthored). */
export function fetchAuthored(id) {
  if (hasAuthored(id) && !cache.has(id)) SOURCES[id]().catch(() => {});
}

/** Start loading every model (or one). Resolves when done; never throws. */
export function loadAuthored(specId = null) {
  const ids = specId ? [specId] : Object.keys(SOURCES);
  return Promise.all(ids.map((id) => {
    if (!hasAuthored(id) || cache.has(id)) return null;
    cache.set(id, null);
    // Decode a part a task, then the roof pass in its own (together about
    // 100 ms in one task at 4x CPU behind the title: glitch-lab).
    return SOURCES[id]().then(async (m) => {
      const parts = decodeParts(m.HEAD, m.DATA);
      let s = parts.next();
      while (!s.done) {
        await nextTask();
        s = parts.next();
      }
      const roof = opaqueRoofParts(s.value);
      do await nextTask();
      while (!roof.next().done);
      const under = tintGlassOverShellParts(s.value);
      do await nextTask();
      while (!under.next().done);
      joinDoors(s.value, m.HEAD); // last: nothing after this may reorder the body or the glass
      cache.set(id, s.value);
      version++;
    }).catch(() => cache.delete(id));
  }));
}

const nextTask = () => new Promise((r) => (typeof setTimeout === 'function' ? setTimeout(r, 0) : r()));

// Base64 to bytes, a slice at a time (one atob of a whole model was a
// 100 ms task at 4x CPU). Slices are whole 4-character groups.
const B64_SLICE = 4 * 65536;
function* bytesOf(b64) {
  if (typeof atob !== 'function') return new Uint8Array(Buffer.from(b64, 'base64'));
  if (/[^A-Za-z0-9+/=]/.test(b64)) b64 = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  const u = new Uint8Array((b64.length / 4) * 3 - pad);
  let o = 0;
  for (let at = 0; at < b64.length; at += B64_SLICE) {
    if (at) yield;
    const s = atob(b64.slice(at, at + B64_SLICE));
    for (let i = 0; i < s.length; i++) u[o++] = s.charCodeAt(i);
  }
  return u;
}

// ---- real doors (D 2026-12-31: "Build real doors") ------------------------------------
// A model may carry each front door as its own parts (scripts/pack-model.mjs
// DOOR_PARTS). They are joined onto the end of the body and of the glass here, so
// a shut door is still part of the one body draw and the one glass draw: nothing is
// added to a picture. The body keeps where each door sits in its index
// (`body.userData.doors`), so that for the half second of getting in or out the
// player's car can draw the body without that range and the door on its hinge
// (render/realdoor.js).
const JOIN_ATTRS = ['position', 'normal', 'color', 'aCls', 'uv'];

/**
 * Append geometry `add` to `base` (both with JOIN_ATTRS and an index). `base` keeps
 * its identity and its own triangles first, in their order.
 * Returns { start, count }: where the added triangles sit in the index.
 */
export function appendGeometry(base, add) {
  const nb = base.attributes.position.count, na = add.attributes.position.count;
  for (const name of JOIN_ATTRS) {
    const a = base.attributes[name], b = add.attributes[name];
    const out = new Float32Array((nb + na) * a.itemSize);
    out.set(a.array, 0);
    if (b) out.set(b.array, nb * a.itemSize);
    base.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
  }
  const ib = base.index.array, ia = add.index.array, start = ib.length;
  const idx = nb + na > 65535 ? new Uint32Array(start + ia.length) : new Uint16Array(start + ia.length);
  idx.set(ib, 0);
  for (let i = 0; i < ia.length; i++) idx[start + i] = ia[i] + nb;
  base.setIndex(new THREE.BufferAttribute(idx, 1));
  base.computeBoundingSphere();
  base.computeBoundingBox();
  return { start, count: ia.length };
}

/**
 * Join a decoded model's door parts onto its body and glass. Writes
 * `parts.body.userData.doors`: [{ side (-1 the driver's, 1 the right), start, count
 * (the door in the body's index), glassStart, glassCount (its pane in the glass's
 * index, 0 when it has none), hx, hz (the hinge line, car frame) }]. The door parts
 * are removed from `parts`: the rest of the game sees body, glass, lamps and wheel
 * as before. A model without door parts is returned untouched.
 */
export function joinDoors(parts, head) {
  const H = (head && head.doors) || null;
  const doors = [];
  for (const [side, key, gkey, tag] of [[-1, 'doorL', 'doorGlassL', 'L'], [1, 'doorR', 'doorGlassR', 'R']]) {
    const d = parts[key], dg = parts[gkey];
    delete parts[key];
    delete parts[gkey];
    if (d && parts.body && H && H[tag]) {
      const r = appendGeometry(parts.body, d);
      const gr = dg && parts.glass ? appendGeometry(parts.glass, dg) : null;
      doors.push({ side, start: r.start, count: r.count, glassStart: gr ? gr.start : 0, glassCount: gr ? gr.count : 0, hx: H[tag][0], hz: H[tag][1] });
    }
    if (d) d.dispose();
    if (dg) dg.dispose();
  }
  if (doors.length) {
    parts.body.userData.doors = doors;
    if (parts.glass) parts.glass.userData.doors = doors; // the same list: the panes' ranges are in the glass's index
  }
  return parts;
}

/** Decode a packed model (scripts/pack-model.mjs) into BufferGeometries. */
export function decodeModel(head, data) {
  const parts = decodeParts(head, data);
  for (;;) {
    const s = parts.next();
    if (s.done) return s.value;
  }
}
// The same, yielding after the bytes and after each part.
function* decodeParts(head, data) {
  const bytes = yield* bytesOf(data);
  const buf = bytes.buffer;
  const out = {};
  for (const name in head.parts) {
    yield;
    const p = head.parts[name];
    const n = p.n;
    if (!n) continue; // an empty part (a bike has no glass) has no bounds: leave it out
    const qp = new Int16Array(buf, bytes.byteOffset + p.p, n * 3);
    const qn = new Int8Array(buf, bytes.byteOffset + p.nr, n * 3);
    const qc = new Uint8Array(buf, bytes.byteOffset + p.c, n * 3);
    const qk = new Uint8Array(buf, bytes.byteOffset + p.k, n);
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const cls = new Float32Array(n);
    for (let i = 0; i < n * 3; i++) {
      pos[i] = qp[i] / head.q;
      const c = qc[i] / 255;
      col[i] = c * c;
    }
    for (let i = 0; i < n; i++) {
      const x = qn[i * 3], y = qn[i * 3 + 1], z = qn[i * 3 + 2];
      const l = Math.hypot(x, y, z) || 1;
      nor[i * 3] = x / l;
      nor[i * 3 + 1] = y / l;
      nor[i * 3 + 2] = z / l;
      cls[i] = qk[i];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aCls', new THREE.BufferAttribute(cls, 1));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    const idx = p.i32 ? new Uint32Array(buf.slice(bytes.byteOffset + p.x, bytes.byteOffset + p.x + p.i * 4))
      : new Uint16Array(buf.slice(bytes.byteOffset + p.x, bytes.byteOffset + p.x + p.i * 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    // Negative U encodes a clear screen's opacity. Zero keeps stock glass.
    // A door's pane (real doors, below) is the same glass as the rest.
    const op = name === 'glass' ? p.opacity : name === 'doorGlassL' || name === 'doorGlassR' ? head.parts.glass && head.parts.glass.opacity : 0;
    if (op > 0 && op <= 1) {
      for (let i = 0; i < n; i++) g.attributes.uv.setX(i, -op);
    }
    if (name === 'lamps') lampCells(g);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    out[name] = g;
  }
  return out;
}

// Lamp cells of the shared lamp atlas and strip (vehiclemats.js lampMaterial):
// the head lamps take the bright running-lamp cell (u 0.156, lit by day,
// white at night), the tail lamps the tail cell (u 0.531, dim, bright on
// the brake). Class 0 like carbody.js lamps, and the two crumple targets
// (zero: the model's lamps stay put).
export const HEAD_U = 0.156, TAIL_U = 0.531;
function lampCells(g) {
  const p = g.attributes.position, uv = g.attributes.uv, k = g.attributes.aCls;
  for (let i = 0; i < p.count; i++) {
    uv.setXY(i, p.getX(i) > 0 ? HEAD_U : TAIL_U, 0.5);
    k.setX(i, 0);
  }
  g.morphAttributes.position = [new THREE.BufferAttribute(new Float32Array(p.count * 3), 3), new THREE.BufferAttribute(new Float32Array(p.count * 3), 3)];
  g.morphTargetsRelative = true;
}

// Tinted glass over a closed shell (Glitch Lab 2026-12-27, the Keyrunner as
// the start car: "windows too pale", 0.54 against 0.5 from the chase view
// at 14 h). The Asset Lab cars (Keyrunner, Ember 428, Voltline GT, Pocket
// Coupe, Causeway XL, Tradewind, Harbor Patrol) are closed painted shells
// with the panes laid 2 to 30 cm over the paint, so a pane that faces the
// sun showed the lit paint through it: a flat pale panel where the
// fastback's back window is (the glass alone reads 0.15 to 0.2). A pane
// corner with painted body behind it, within UNDER_GLASS_M along the pane's
// own normal (a ray from the corner into the car), is drawn opaque (UNDER_GLASS_ALPHA in uv.x, which the
// glass shader reads as the pane's opacity): dark tinted glass, with the
// pane's own outline. Panes over an open cabin (the Baywood Grand, the kit
// cars, any opening in these shells) keep the see-through 0.78.
// Sets model.underGlass (pane corners changed) and returns it.
export const UNDER_GLASS_MIN_M = 0.015, UNDER_GLASS_M = 0.32, UNDER_SLICE_M = 0.12, UNDER_GLASS_ALPHA = 1, UNDER_FACING = 0.7, UNDER_PANE_SHARE = 0.5;
export function tintGlassOverShell(model) {
  const r = tintGlassOverShellParts(model);
  for (;;) {
    const s = r.next();
    if (s.done) return s.value;
  }
}
const UNDER_TASK_MS = 6;
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : 0);
function* tintGlassOverShellParts(model) {
  const body = model && model.body, glass = model && model.glass;
  if (!body || !glass || !glass.index || !body.index || !glass.attributes.uv || !glass.attributes.normal) return 0;
  const P = body.attributes.position.array, N = body.attributes.normal.array, K = body.attributes.aCls.array, bi = body.index.array;
  // The painted body triangles by where they lie along the car (slices of UNDER_SLICE_M, each
  // triangle in every slice it touches): a pane corner's ray is tried against the slices it
  // crosses only. Every pair in one loop was 70 ms on a kit sedan, a long task behind the title.
  let x0 = Infinity, x1 = -Infinity;
  for (let i = 0; i < P.length; i += 3) {
    if (P[i] < x0) x0 = P[i];
    if (P[i] > x1) x1 = P[i];
  }
  if (!(x0 < x1)) return 0;
  const ns = Math.max(1, Math.ceil((x1 - x0) / UNDER_SLICE_M)), slices = [];
  for (let i = 0; i < ns; i++) slices.push([]);
  const slot = (x) => Math.max(0, Math.min(ns - 1, Math.floor((x - x0) / UNDER_SLICE_M)));
  for (let t = 0; t < bi.length; t += 3) {
    const a = bi[t], b = bi[t + 1], c = bi[t + 2];
    if (K[a] > 0.5 || K[b] > 0.5 || K[c] > 0.5) continue;
    const ax = P[a * 3], bx = P[b * 3], cx = P[c * 3];
    const i0 = slot(Math.min(ax, bx, cx)), i1 = slot(Math.max(ax, bx, cx));
    for (let i = i0; i <= i1; i++) slices[i].push(t);
  }
  yield;
  // From each pane corner into the car along its normal: painted body within the limit.
  const gp = glass.attributes.position.array, gn = glass.attributes.normal.array, gk = glass.attributes.aCls.array;
  const uvA = glass.attributes.uv, U = uvA.array, sz = uvA.itemSize;
  const count = glass.attributes.position.count, over = new Uint8Array(count);
  let n = 0, t0 = nowMs();
  for (let v = 0; v < count; v++) {
    // A task per UNDER_TASK_MS of work, not per so many corners: the corners of one pane over a
    // dense shell cost far more than the rest, and the first car's pass runs before the engine
    // has compiled this loop, about 30 times slower (172 ms in one task at 4x CPU behind the
    // title, glitch-lab run 52132901252). The clock only cuts the work into tasks; the result
    // is the same however it is cut.
    if (nowMs() - t0 >= UNDER_TASK_MS) { yield; t0 = nowMs(); }
    if (gk[v] > 8.5 || !(U[v * sz] < 0 && U[v * sz] > -UNDER_GLASS_ALPHA)) continue; // the contact shadow; a pane already as opaque
    const ox = gp[v * 3], oy = gp[v * 3 + 1], oz = gp[v * 3 + 2];
    const dx = -gn[v * 3], dy = -gn[v * 3 + 1], dz = -gn[v * 3 + 2];
    const i0 = slot(Math.min(ox, ox + dx * UNDER_GLASS_M)), i1 = slot(Math.max(ox, ox + dx * UNDER_GLASS_M));
    let hit = false;
    for (let i = i0; i <= i1 && !hit; i++) {
      const sl = slices[i];
      for (let k = 0; k < sl.length; k++) {
        // Moller-Trumbore, both faces of the triangle.
        const t = sl[k], a = bi[t] * 3, b = bi[t + 1] * 3, c = bi[t + 2] * 3;
        const e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2];
        const e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2];
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (det > -1e-10 && det < 1e-10) continue;
        const inv = 1 / det, tx = ox - P[a], ty = oy - P[a + 1], tz = oz - P[a + 2];
        const u = (tx * px + ty * py + tz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
        const w = (dx * qx + dy * qy + dz * qz) * inv;
        if (w < 0 || u + w > 1) continue;
        const d = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (d < UNDER_GLASS_MIN_M || d > UNDER_GLASS_M) continue;
        // The shell's outer skin lies under the pane and faces the way the pane does; a sill, a
        // pillar's inner face or a door card seen through an open cabin's window does not.
        if (-(N[a] * dx + N[a + 1] * dy + N[a + 2] * dz) > UNDER_FACING) { hit = true; break; }
      }
    }
    if (hit) { over[v] = 1; n++; }
  }
  if (!n) { model.underGlass = 0; return 0; }
  yield;
  // Whole panes: corners joined by triangles (and corners at one place, 1 mm) are one pane; a pane
  // with at least UNDER_PANE_SHARE of its corners over the shell is opaque all over, any other
  // pane is left as built (no pane half tinted, each keeps its own outline).
  const gi = glass.index.array, root = new Uint32Array(count);
  for (let i = 0; i < count; i++) root[i] = i;
  const find = (i) => { while (root[i] !== i) { root[i] = root[root[i]]; i = root[i]; } return i; };
  const join = (a, b) => { a = find(a); b = find(b); if (a !== b) root[b] = a; };
  for (let t = 0; t < gi.length; t += 3) { join(gi[t], gi[t + 1]); join(gi[t], gi[t + 2]); }
  const place = new Map();
  for (let v = 0; v < count; v++) {
    if (gk[v] > 8.5) continue;
    const key = Math.round(gp[v * 3] * 1000) + ',' + Math.round(gp[v * 3 + 1] * 1000) + ',' + Math.round(gp[v * 3 + 2] * 1000);
    const w = place.get(key);
    if (w === undefined) place.set(key, v); else join(w, v);
  }
  const all = new Uint32Array(count), on = new Uint32Array(count);
  for (let v = 0; v < count; v++) {
    if (gk[v] > 8.5) continue;
    const r = find(v);
    all[r]++;
    if (over[v]) on[r]++;
  }
  n = 0;
  for (let v = 0; v < count; v++) {
    if (gk[v] > 8.5) continue;
    const r = find(v);
    if (on[r] >= all[r] * UNDER_PANE_SHARE && U[v * sz] < 0 && U[v * sz] > -UNDER_GLASS_ALPHA) { U[v * sz] = -UNDER_GLASS_ALPHA; n++; }
  }
  model.underGlass = n;
  if (n) uvA.needsUpdate = true;
  return n;
}

// A solid roof (owner playtest 0.58: "roofs appear to be transparent
// glass", "internal frames visible"). Most packed cars carry a flat glass
// panel on the roof (0.1 to 0.8 m2: every Asset Lab car, the starter
// Baywood Grand, the patrol car) with nothing but the cabin 0.2 to 1.2 m
// below it, so from any chase camera the roof read as a window onto the
// seats. The roof is cut in one straight strip across the car: along the
// middle of the car (|z| < ROOF_MID_M) the glass that lies within
// ROOF_BAND_M of the body's top gives the strip's front and back x (its
// farthest corners). Every glass triangle that faces up more than sideways
// (normal y over ROOF_NY) is split at the strip's two ends; the part inside
// moves into the body as paint: class 0 with the color of the nearest
// painted roof vertex (a two-tone roof or a livery stays). The windshield
// and back glass past the strip and the side windows stay glass. Cut by
// whole triangles (a triangle in or out by its middle) the long thin glass
// triangles of a fastback left the roof's back edge a row of paint teeth
// over the dark back glass (owner screenshot 0.58.61: a black jagged patch
// on the yellow sports car; QA 0.58.7: notched paint patches), so the cut
// splits them. Cars only (the craft canopies are glass on purpose;
// craftmodels.js decodes its own). Sets model.roofCut = [x0, x1] and
// returns the number of triangles moved.
export const ROOF_NY = 0.5, ROOF_BAND_M = 0.15, ROOF_MID_M = 0.25, ROOF_SNAP_M = 0.03;
export function opaqueRoof(model) {
  const r = opaqueRoofParts(model);
  for (;;) {
    const s = r.next();
    if (s.done) return s.value;
  }
}
const ROOF_ATTRS = ['position', 'normal', 'color', 'aCls', 'uv'];
// The same, yielding between its stages (loadAuthored: a task each).
function* opaqueRoofParts(model) {
  const body = model && model.body, glass = model && model.glass;
  if (!body || !glass || !glass.index || !body.index) return 0;
  const bp = body.attributes.position, bk = body.attributes.aCls, gp = glass.attributes.position;
  const P = bp.array; // plain float arrays from decodeModel: bp.getY(i) === P[i * 3 + 1]
  let top = -Infinity;
  for (let i = 0; i < bp.count; i++) if (P[i * 3 + 1] > top) top = P[i * 3 + 1];
  const gi = glass.index.array, nt = gi.length / 3;
  const up = new Float32Array(nt);
  let x0 = Infinity, x1 = -Infinity;
  for (let t = 0; t < nt; t++) {
    const a = gi[t * 3], b = gi[t * 3 + 1], c = gi[t * 3 + 2];
    const ax = gp.getX(a), ay = gp.getY(a), az = gp.getZ(a);
    const ux = gp.getX(b) - ax, uy = gp.getY(b) - ay, uz = gp.getZ(b) - az;
    const vx = gp.getX(c) - ax, vy = gp.getY(c) - ay, vz = gp.getZ(c) - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    up[t] = l > 0 ? ny / l : 0;
    const mz = (az + gp.getZ(b) + gp.getZ(c)) / 3, low = Math.min(ay, gp.getY(b), gp.getY(c));
    if (up[t] > ROOF_NY && Math.abs(mz) < ROOF_MID_M && low > top - ROOF_BAND_M) {
      x0 = Math.min(x0, ax, gp.getX(b), gp.getX(c));
      x1 = Math.max(x1, ax, gp.getX(b), gp.getX(c));
    }
  }
  if (!(x0 < x1)) return 0;
  yield;
  // Glass vertices made by the split: plain arrays of each attribute, one
  // per edge and cut (two triangles that share an edge share the vertex).
  const gn0 = gp.count, add = ROOF_ATTRS.map(() => []), cuts = new Map();
  const ga = ROOF_ATTRS.map((n) => glass.attributes[n]);
  const gx = (v) => (v < gn0 ? gp.getX(v) : add[0][(v - gn0) * 3]);
  const attr = (k, v, j) => (v < gn0 ? ga[k].array[v * ga[k].itemSize + j] : add[k][(v - gn0) * ga[k].itemSize + j]);
  const cutAt = (u, v, xc) => {
    const a = u < v ? u : v, b = u < v ? v : u, key = a * 4194304 + b + (xc === x0 ? 0 : 0.5);
    let w = cuts.get(key);
    if (w !== undefined) return w;
    const xa = gx(a), t = (xc - xa) / (gx(b) - xa);
    w = gn0 + add[0].length / 3;
    for (let k = 0; k < ROOF_ATTRS.length; k++) {
      const n = ga[k].itemSize;
      for (let j = 0; j < n; j++) add[k].push(attr(k, a, j) + (attr(k, b, j) - attr(k, a, j)) * t);
    }
    // The cut's own x, exactly (no float drift off the line).
    add[0][(w - gn0) * 3] = xc;
    const nb = (w - gn0) * 3, nl = Math.hypot(add[1][nb], add[1][nb + 1], add[1][nb + 2]) || 1;
    for (let j = 0; j < 3; j++) add[1][nb + j] /= nl;
    cuts.set(key, w);
    return w;
  };
  // The part of polygon `poly` (vertex ids, in order) on one side of x = xc
  // (side +1: x >= xc, -1: x <= xc), its winding kept.
  const clip = (poly, xc, side) => {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const u = poly[i], v = poly[(i + 1) % poly.length];
      const du = (gx(u) - xc) * side, dv = (gx(v) - xc) * side;
      if (du >= 0) out.push(u);
      if ((du > 0 && dv < 0) || (du < 0 && dv > 0)) out.push(cutAt(u, v, xc));
    }
    return out;
  };
  const fan = (poly, into) => {
    for (let i = 1; i + 1 < poly.length; i++) into.push(poly[0], poly[i], poly[i + 1]);
  };
  const move = [], keep = [];
  for (let t = 0; t < nt; t++) {
    const a = gi[t * 3], b = gi[t * 3 + 1], c = gi[t * 3 + 2];
    if (!(up[t] > ROOF_NY)) { keep.push(a, b, c); continue; }
    const lo = Math.min(gx(a), gx(b), gx(c)), hi = Math.max(gx(a), gx(b), gx(c));
    // Within ROOF_SNAP_M of a cut a triangle goes whole (a step that small
    // does not show from any camera; each split costs two triangles).
    if (hi <= x0 + ROOF_SNAP_M || lo >= x1 - ROOF_SNAP_M) { keep.push(a, b, c); continue; }
    if (lo >= x0 - ROOF_SNAP_M && hi <= x1 + ROOF_SNAP_M) { move.push(a, b, c); continue; }
    const tri = [a, b, c];
    const c0 = lo < x0 - ROOF_SNAP_M, c1 = hi > x1 + ROOF_SNAP_M;
    let inside = tri;
    if (c0) inside = clip(inside, x0, 1);
    if (c1) inside = clip(inside, x1, -1);
    fan(inside, move);
    if (c0) fan(clip(tri, x0, -1), keep);
    if (c1) fan(clip(tri, x1, 1), keep);
  }
  model.roofCut = [x0, x1];
  if (!move.length) return 0;
  yield;
  // Painted vertices near the top: the roof skin around the panel.
  const near = [];
  const K = bk.array;
  for (let i = 0; i < bp.count; i++) if (K[i] < 0.5 && P[i * 3 + 1] > top - 0.25) near.push(i);
  const byX = Uint32Array.from(near).sort((i, j) => P[i * 3] - P[j * 3]);
  const bc = body.attributes.color;
  yield;
  const n0 = bp.count, remap = new Map();
  for (const v of move) if (!remap.has(v)) remap.set(v, n0 + remap.size);
  const n = n0 + remap.size;
  const attrs = {};
  for (const name of ROOF_ATTRS) {
    const a = body.attributes[name], s = a.itemSize, arr = new Float32Array(n * s);
    arr.set(a.array.subarray(0, n0 * s));
    attrs[name] = arr;
  }
  let done = 0;
  for (const [v, at] of remap) {
    if (++done % 1024 === 0) yield;
    const x = attr(0, v, 0), y = attr(0, v, 1), z = attr(0, v, 2);
    attrs.position.set([x, y, z], at * 3);
    attrs.normal.set([attr(1, v, 0), attr(1, v, 1), attr(1, v, 2)], at * 3);
    // The nearest painted vertex (the lowest index on a tie, as a plain
    // scan in index order gives), searched outward along x from a sorted
    // list: a full scan per vertex was 70 ms in one task at 4x CPU.
    let best = -1, bd = Infinity;
    let lo = 0, hi = byX.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (P[byX[m] * 3] < x) lo = m + 1;
      else hi = m;
    }
    const test = (i) => {
      const d = (P[i * 3] - x) ** 2 + (P[i * 3 + 1] - y) ** 2 + (P[i * 3 + 2] - z) ** 2;
      if (d < bd || (d === bd && i < best)) { bd = d; best = i; }
    };
    for (let j = lo; j < byX.length && (P[byX[j] * 3] - x) ** 2 <= bd; j++) test(byX[j]);
    for (let j = lo - 1; j >= 0 && (P[byX[j] * 3] - x) ** 2 <= bd; j--) test(byX[j]);
    if (best >= 0) attrs.color.set([bc.getX(best), bc.getY(best), bc.getZ(best)], at * 3);
    else attrs.color.set([1, 1, 1], at * 3);
    attrs.aCls[at] = 0;
  }
  yield;
  for (const name in attrs) body.setAttribute(name, new THREE.BufferAttribute(attrs[name], body.attributes[name].itemSize));
  const bi = body.index.array, I = new Uint32Array(bi.length + move.length);
  I.set(bi);
  for (let i = 0; i < move.length; i++) I[bi.length + i] = remap.get(move[i]);
  body.setIndex(new THREE.BufferAttribute(n > 65535 ? I : new Uint16Array(I), 1));
  // The glass keeps the parts past the cut, with the vertices the split made.
  const gn = gn0 + add[0].length / 3;
  if (gn > gn0) {
    for (let k = 0; k < ROOF_ATTRS.length; k++) {
      const s = ga[k].itemSize, arr = new Float32Array(gn * s);
      arr.set(ga[k].array.subarray(0, gn0 * s));
      arr.set(add[k], gn0 * s);
      glass.setAttribute(ROOF_ATTRS[k], new THREE.BufferAttribute(arr, s));
    }
  }
  glass.setIndex(new THREE.BufferAttribute(gn > 65535 ? new Uint32Array(keep) : new Uint16Array(keep), 1));
  yield;
  body.computeBoundingSphere();
  body.computeBoundingBox();
  if (gn > gn0) glass.computeBoundingSphere();
  return move.length / 3;
}

// The crumple of a packed car's lamps (owner playtest 0.58: "headlights
// float about two feet in front of cars"). The body's damage shader moves
// the nose back by uCrush.x * smoothstep(h - 1.2, h, x) and the tail
// forward by uCrush.y * smoothstep(-h + 1.2, -h, x) (vehiclemats.js
// VERT_BODY, h half the spec's length); vehiclemesh applyDamage drives the
// lamps' two morph targets with the same two weights. lampCells left the
// targets zero, so after a front hit the lamps stayed where the nose had
// been. This writes the same shift into them. Idempotent for one h.
export function crumpleLamps(lamps, h) {
  if (!lamps || !lamps.morphAttributes.position || !(h > 0)) return false;
  if (lamps.userData.crumpleH === h) return false;
  const p = lamps.attributes.position, [f, r] = lamps.morphAttributes.position;
  const ss = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    f.setX(i, -ss(h - 1.2, h, x));
    r.setX(i, ss(-h + 1.2, -h, x));
  }
  f.needsUpdate = r.needsUpdate = true;
  lamps.userData.crumpleH = h;
  return true;
}

/** The model's glass with the procedural glass's contact shadow (class 9 triangles, their lift morph). */
export function withShadow(glass, procGlass) {
  const K = procGlass.attributes.aCls, idx = procGlass.index.array;
  const keep = [];
  for (let t = 0; t < idx.length; t += 3) if (K.getX(idx[t]) > 8.5) keep.push(idx[t], idx[t + 1], idx[t + 2]);
  const n0 = glass.attributes.position.count;
  const remap = new Map();
  for (const v of keep) if (!remap.has(v)) remap.set(v, n0 + remap.size);
  const n = n0 + remap.size;
  const g = new THREE.BufferGeometry();
  const lift = new Float32Array(n * 3);
  for (const name of ['position', 'normal', 'color', 'aCls', 'uv']) {
    const a = glass.attributes[name], b = procGlass.attributes[name], s = a.itemSize;
    const arr = new Float32Array(n * s);
    arr.set(a.array.subarray(0, n0 * s));
    for (const [v, at] of remap) for (let j = 0; j < s; j++) arr[at * s + j] = b.array[v * s + j];
    g.setAttribute(name, new THREE.BufferAttribute(arr, s));
  }
  for (const [, at] of remap) lift[at * 3 + 1] = 1;
  g.morphAttributes.position = [new THREE.BufferAttribute(lift, 3)];
  g.morphTargetsRelative = true;
  const gi = glass.index.array;
  const I = new Uint32Array(gi.length + keep.length);
  I.set(gi);
  for (let i = 0; i < keep.length; i++) I[gi.length + i] = remap.get(keep[i]);
  g.setIndex(new THREE.BufferAttribute(n > 65535 ? I : new Uint16Array(I), 1));
  g.computeBoundingSphere();
  if (glass.userData.doors) g.userData.doors = glass.userData.doors; // the glass's own triangles come first, so the panes' ranges hold
  return g;
}
