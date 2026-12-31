// A car's real door, swung on its hinge while the player gets in or out
// (core/boarding.js; D 2026-12-31: "Build real doors").
//
// A model with real doors (scripts/blender-kit/coupe.py, design key 'door')
// carries each front door as its own triangles in the body's index, at its
// end, and the door's pane in the glass's index (render/authored.js
// joinDoors), so a shut door is part of the one body draw and the one glass
// draw and costs nothing. Only for the half second of the move, on the one
// car being boarded:
//   the body and the glass  are drawn through second geometries that share
//                           their buffers and leave the doors out,
//   each door and its pane  are drawn through geometries that cover only
//                           their ranges, the boarded door turned about its
//                           hinge line.
// No vertex is copied or uploaded again (the glass without its panes is one
// small index, made once per model), the materials are the car's own (no new
// program), and when the move ends the car has its own geometries back and
// nothing extra is in the scene. Reduced bodies (the distance levels, the
// Low picture's other cars) have no door range: there the door stays shut
// and the move is a cut, as it was.
import * as THREE from 'three';
import { BOARD } from '../core/boarding.js';
import { authoredParts } from './authored.js';
import { modelKey } from './carentry.js';

/**
 * Does car `v`'s own model, as loaded now, have real doors? Only such a car plays the seen
 * move for players (D approves each car's door; the door drawn over a closed shell was rejected).
 */
export function carHasRealDoor(v) {
  if (!v || v.kind !== 'car' || !v.spec || v.spec.body === 'bike' || v.wrecked) return false;
  const m = authoredParts(modelKey(v.spec));
  return !!(m && m.body && doorsOf(m.body));
}

const views = new WeakMap(); // geometry -> { shell, leaves: [geometry per door] }

function share(g, start, count, index = g.index) {
  const v = new THREE.BufferGeometry();
  for (const name in g.attributes) v.setAttribute(name, g.attributes[name]);
  // The same morph targets (the glass's shadow lift): the same program serves it.
  for (const name in g.morphAttributes) v.morphAttributes[name] = g.morphAttributes[name];
  v.morphTargetsRelative = g.morphTargetsRelative;
  v.setIndex(index);
  v.setDrawRange(start, count);
  v.boundingSphere = g.boundingSphere;
  v.boundingBox = g.boundingBox;
  return v; // never disposed: disposing it would free the car's own buffers
}

/** The doors of a geometry ([{ side, start, count, glassStart, glassCount, hx, hz }]) or null. */
export function doorsOf(geometry) {
  const d = geometry && geometry.userData && geometry.userData.doors;
  return d && d.length ? d : null;
}

/**
 * An index without the ranges [start, start + count) of `cuts` ([[start, count]]). Pure.
 */
export function indexWithout(index, cuts) {
  const list = cuts.filter((c) => c[1] > 0).sort((a, b) => a[0] - b[0]);
  let n = index.length;
  for (const c of list) n -= c[1];
  const out = new index.constructor(n);
  let at = 0, o = 0;
  for (const c of list) {
    out.set(index.subarray(at, c[0]), o);
    o += c[0] - at;
    at = c[0] + c[1];
  }
  out.set(index.subarray(at), o);
  return out;
}

function viewOf(g, doors, a, b) {
  let v = views.get(g);
  if (!v) {
    const cuts = doors.map((d) => [d[a], d[b]]);
    let first = Infinity, sum = 0;
    for (const c of cuts) if (c[1] > 0) { first = Math.min(first, c[0]); sum += c[1]; }
    // The doors at the end of the index (the body): a draw range leaves them out. Else (the
    // glass, whose shadow comes after the panes) a second index without them, made once.
    const tail = first + sum === g.index.count;
    v = {
      shell: tail ? share(g, 0, first) : share(g, 0, g.index.count - sum, new THREE.BufferAttribute(indexWithout(g.index.array, cuts), 1)),
      leaves: doors.map((d) => (d[b] > 0 ? share(g, d[a], d[b]) : null)),
    };
    views.set(g, v);
  }
  return v;
}

// One swung copy of a mesh's doors: a root that sits where the mesh sits, a pivot and a leaf per door.
function makeSet(name) {
  const root = new THREE.Group();
  root.name = name;
  const pivots = [], leaves = [];
  for (let i = 0; i < 2; i++) {
    const p = new THREE.Group(), m = new THREE.Mesh();
    m.frustumCulled = false;
    m.visible = false;
    p.add(m);
    root.add(p);
    pivots.push(p);
    leaves.push(m);
  }
  return { root, pivots, leaves, mesh: null, own: null, shell: null };
}

function release(set) {
  if (set.mesh && set.mesh.geometry === set.shell) set.mesh.geometry = set.own; // unless the car changed it meanwhile
  if (set.root.parent) set.root.parent.remove(set.root);
  set.mesh = set.own = set.shell = null;
}

function take(set, mesh, doors, a, b) {
  const view = viewOf(mesh.geometry, doors, a, b);
  set.mesh = mesh; set.own = mesh.geometry; set.shell = view.shell;
  mesh.geometry = view.shell;
  for (let i = 0; i < 2; i++) {
    const d = doors[i], m = set.leaves[i], g = d ? view.leaves[i] : null;
    m.visible = !!g;
    if (!g) continue;
    m.geometry = g;
    m.updateMorphTargets();
    m.userData.side = d.side;
    set.pivots[i].position.set(d.hx, 0, d.hz);
    m.position.set(-d.hx, 0, -d.hz);
  }
}

function pose(set, side, open) {
  const b = set.mesh;
  if (set.root.parent !== b.parent) b.parent.add(set.root);
  set.root.position.copy(b.position);
  set.root.quaternion.copy(b.quaternion);
  set.root.scale.copy(b.scale);
  for (let i = 0; i < 2; i++) {
    const m = set.leaves[i];
    if (!m.visible) continue;
    m.material = b.material;
    m.castShadow = b.castShadow;
    m.receiveShadow = b.receiveShadow;
    m.renderOrder = b.renderOrder;
    if (m.morphTargetInfluences && b.morphTargetInfluences) {
      for (let k = 0; k < m.morphTargetInfluences.length; k++) m.morphTargetInfluences[k] = b.morphTargetInfluences[k] || 0;
    }
    set.pivots[i].rotation.y = m.userData.side === side ? side * open * BOARD.DOOR_OPEN : 0;
  }
}

export function createRealDoor() {
  const body = makeSet('real-door'), glass = makeSet('real-door-glass');

  function hide() {
    release(body);
    release(glass);
  }

  return {
    root: body.root,
    /**
     * Swing car `v`'s door on `side` (-1 the driver's, 1 the right) `open` 0..1.
     * Returns false, and shows nothing, when the car drawn now has no real door.
     */
    show(v, side, open) {
      const ud = v && v.mesh && v.mesh.userData;
      const b = ud && ud.body;
      if (!b || !b.visible || !b.parent || v.wrecked || !(open > 0.002)) { hide(); return false; }
      if (b !== body.mesh || b.geometry !== body.shell) {
        hide();
        const doors = doorsOf(b.geometry);
        if (!doors) return false;
        take(body, b, doors, 'start', 'count');
        const gm = ud.glassLevels && ud.glassLevels[0];
        if (gm && gm.visible && gm.parent && doorsOf(gm.geometry) === doors) take(glass, gm, doors, 'glassStart', 'glassCount');
      }
      pose(body, side, open);
      if (glass.mesh) pose(glass, side, open);
      return true;
    },
    hide,
    get shown() { return !!body.root.parent; },
  };
}
