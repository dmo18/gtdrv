// Turf on the map and in the street (docs/DESIGN_PLAY.md 3.2 and 4,
// package 5): game.turf. The six district meters live in the story state
// (core/story.js, game.progress.story); this system feeds them and shows them:
//   - a banked flow run adds to the district it was banked in (1 turf per
//     5,000, at most 15), a gate medal to the gate's district (1 per medal
//     won, bronze, silver and gold, at most 10), an Anchor prop knocked down
//     to its district (at most 5);
//   - the big map and the minimap tint each district from the Anchors'
//     violet at 0 to its own pastel at 100, the big map shows one number per
//     district and the line "South Beach 41 percent yours" (systems/mapui.js);
//   - one toast when a district crosses 25, 50, 75 and 100;
//   - the Anchors' flags and cabanas (world/turfmap.js, render/turfprops.js):
//     half leave at 50, the rest at 100;
//   - ambient crew gather only in the district the player is in, and only
//     while it is under 50 (systems/crew.js asks placeOk).
// Without a document or a scene the tint and the props are left out and
// the rules still run (test/turf.test.js drives it with a fake game).
// Only the South Beach map has turf; elsewhere game.turf is inert.
import {
  createStory, defaultStory, refreshTurf, turfTint, turfMarkCrossed, turfToast, turfLabel, turfLine,
  propStands, CREW_HOLD, MEDAL_RANK,
} from '../core/story.js';
import { TURF_DISTRICTS } from '../world/sbstory.js';
import { turfDistrictFn, STORY_MAP } from '../world/storyplaces.js';
import { buildTurfGrid, gridDistrict, placeAnchorProps } from '../world/turfmap.js';
import { loopOf } from '../core/records.js';
import { createTurfProps } from '../render/turfprops.js';
import { drawnQuality } from '../core/tiers.js';

export const TINT_ALPHA = 0.5; // the map tint over the drawn map
export const CHECK_EVERY = 15; // steps between looks at the six meters (missions change them too)
export const SHOW_NEAR = 420; // m: the props' mesh is drawn only with one standing this near
export const KNOCK_R = { flag: 1.5, cabana: 2.6 }; // m from a prop's foot that knocks it down
export const KNOCK_SPEED = 3; // m/s
export const KNOCK_FLOW = 60; // flow points for an Anchor prop (3.1)
const SHOW_EVERY = 30; // steps between looks at what is near
const FILL_MOVE = 60, FILL_LOW = 240; // m: driven before the mesh is filled again, and how far it reaches on Low
const ND = TURF_DISTRICTS.length;

export function createTurfSystem(game, opts = {}) {
  const city = game.city;
  const on = opts.force === true || !!(city && city.mapId === STORY_MAP);
  const events = game.events || null;
  const emit = (name, payload) => { if (events && events.emit) events.emit(name, payload); };
  const toast = (text) => { if (text && game.hud && game.hud.toast) game.hud.toast(text, 3.5, 'objective'); };
  const save = () => { if (game.loopSave) game.loopSave(); else emit('progress'); };

  const districtOf = on ? turfDistrictFn(city) : () => '';
  const grid = on ? buildTurfGrid(city, districtOf) : null;
  const props = on ? placeAnchorProps(city, grid) : [];
  const knocked = new Uint8Array(props.length);
  const propDistrict = new Int8Array(props.length);
  // Each prop's foot and knock reach in typed arrays (the per-step look reads only these).
  const PX = new Float64Array(props.length), PZ = new Float64Array(props.length), PR2 = new Float64Array(props.length);
  for (let i = 0; i < props.length; i++) {
    const p = props[i];
    propDistrict[i] = TURF_DISTRICTS.indexOf(p.district);
    PX[i] = p.x; PZ[i] = p.z; PR2[i] = KNOCK_R[p.kind] * KNOCK_R[p.kind];
  }

  // ---- the meters (over game.progress.story, the object the story host holds too) ----
  let core = null, state = null;
  const last = new Float64Array(ND); // the turf of each district as last shown
  function bind() {
    if (!game.progress) game.progress = {};
    if (!game.progress.story || typeof game.progress.story !== 'object') game.progress.story = defaultStory();
    state = game.progress.story;
    core = createStory(state, emit);
    for (let k = 0; k < ND; k++) last[k] = core.turf(TURF_DISTRICTS[k]);
    knocked.fill(0);
    shownDirty = true;
    paint();
  }
  const turfOf = (d) => (core ? core.turf(d) : 0);
  const standsAt = (i) => !knocked[i] && propStands(props[i].tier, last[propDistrict[i]]);

  // ---- the maps: a tint texel per grid cell, a number per district, the line ----
  const doc = typeof document !== 'undefined' && on && grid && grid.cols > 0;
  const canvas = doc ? document.createElement('canvas') : null;
  let g2 = null, img = null;
  if (canvas) {
    canvas.width = grid.cols;
    canvas.height = grid.rows;
    g2 = canvas.getContext('2d');
    img = g2 ? g2.createImageData(grid.cols, grid.rows) : null;
  }
  const labels = [];
  for (let k = 0; k < ND; k++) {
    const at = grid && grid.label[k];
    if (at) labels.push({ x: at.x, z: at.z, district: TURF_DISTRICTS[k], text: '', color: '' });
  }
  const view = {
    canvas, x0: grid ? grid.x0 : 0, z0: grid ? grid.z0 : 0, x1: grid ? grid.x1 : 0, z1: grid ? grid.z1 : 0,
    rev: 0, labels, line: '',
  };
  const rgb = new Int32Array(ND);
  function paint() {
    if (!on) return;
    for (let k = 0; k < ND; k++) rgb[k] = turfTint(TURF_DISTRICTS[k], last[k]);
    for (let i = 0; i < labels.length; i++) {
      const L = labels[i], k = TURF_DISTRICTS.indexOf(L.district);
      L.text = turfLabel(L.district, last[k]);
      L.color = '#' + rgb[k].toString(16).padStart(6, '0');
    }
    view.line = turfLine(state);
    view.rev++;
    if (img && g2) {
      const px = img.data, ids = grid.ids, a = Math.round(TINT_ALPHA * 255);
      for (let i = 0; i < ids.length; i++) {
        const o = i * 4, k = ids[i] - 1;
        if (k < 0) { px[o + 3] = 0; continue; }
        const c = rgb[k];
        px[o] = (c >> 16) & 255; px[o + 1] = (c >> 8) & 255; px[o + 2] = c & 255; px[o + 3] = a;
      }
      g2.putImageData(img, 0, 0);
    }
    if (game.map && game.map.setTurf) game.map.setTurf(view);
  }

  // A look at the six meters: a toast for each mark crossed, then the maps and the props.
  function check() {
    if (!core) return false;
    let changed = false;
    for (let k = 0; k < ND; k++) {
      const v = core.turf(TURF_DISTRICTS[k]);
      if (v === last[k]) continue;
      const mark = turfMarkCrossed(last[k], v);
      if (mark) {
        toast(turfToast(TURF_DISTRICTS[k], mark));
        emit('turfMark', { district: TURF_DISTRICTS[k], mark });
      }
      last[k] = v;
      changed = true;
    }
    if (changed) { paint(); shownDirty = true; }
    return changed;
  }

  /** Side turf into a district (core/story.js addTurf: 'flow' points, 'gate', 'enc', 'prop'). Returns the turf gained. */
  function add(district, source, amount) {
    if (!on || !core) return 0;
    const gain = core.addTurf(district, source, amount);
    check();
    save();
    return gain;
  }

  // ---- the props ----
  const mesh = on && game.scene && typeof document !== 'undefined' && props.length ? createTurfProps(game.scene, props) : null;
  let shownDirty = true, showT = 0, standing = 0, fillX = Infinity, fillZ = 0;
  function rebuildProps() {
    shownDirty = false;
    standing = 0;
    for (let i = 0; i < props.length; i++) if (standsAt(i)) standing++;
    if (mesh) fillX = Infinity;
    nearLook();
  }
  // The mesh is drawn only while a standing prop is near the player (one draw call then, none otherwise).
  function nearLook() {
    if (!mesh) return;
    const p = game.player;
    let near = false;
    if (p && standing > 0) {
      for (let i = 0; i < props.length && !near; i++) {
        if (!standsAt(i)) continue;
        const dx = PX[i] - p.x, dz = PZ[i] - p.z;
        near = dx * dx + dz * dz < SHOW_NEAR * SHOW_NEAR;
      }
    }
    mesh.mesh.visible = near;
    // Only the props around the player are in the mesh, filled again every FILL_MOVE m.
    if (near && !(Math.hypot(p.x - fillX, p.z - fillZ) < FILL_MOVE)) {
      fillX = p.x;
      fillZ = p.z;
      mesh.rebuild(standsAt, fillX, fillZ, (drawnQuality(game) < 1 ? FILL_LOW : SHOW_NEAR) + FILL_MOVE);
    }
  }
  // A car or boat into a standing prop: it goes down (flow and a turf point, at most 5 per district).
  function knockLook() {
    const p = game.player, v = p && p.vehicle;
    if (!v || Math.abs(v.speed || 0) < KNOCK_SPEED) return;
    const vx = v.x, vz = v.z;
    for (let i = 0; i < PX.length; i++) {
      const dx = PX[i] - vx, dz = PZ[i] - vz;
      if (dx * dx + dz * dz > PR2[i] || !standsAt(i)) continue;
      const q = props[i];
      knocked[i] = 1;
      shownDirty = true;
      if (game.flow && game.flow.feed) game.flow.feed('other', KNOCK_FLOW, q.kind === 'flag' ? 'Anchor flag' : 'Anchor cabana');
      emit('anchorProp', { district: q.district, kind: q.kind });
      add(q.district, 'prop', 1);
    }
  }

  // ---- crew placement (systems/crew.js ambientSpawn asks) ----
  function placeOk(x, z) {
    if (!on || !core) return true;
    const dc = gridDistrict(grid, x, z);
    if (dc && turfOf(dc) >= CREW_HOLD) return false;
    const p = game.player;
    const dp = p ? gridDistrict(grid, p.x, p.z) : '';
    return !dp || dc === dp;
  }

  // ---- events: banked flow, gate medals ----
  let gateId = '', gateX = 0, gateZ = 0, gateRank = 0;
  if (on && events && events.on) {
    events.on('flowBanked', (amount) => {
      const p = game.player;
      if (!p || !(amount > 0)) return;
      const d = districtOf(p.x, p.z);
      if (d) add(d, 'flow', amount);
    });
    events.on('streetEventStart', (ev) => {
      if (!ev || typeof ev.id !== 'string') return;
      gateId = ev.id; gateX = ev.x; gateZ = ev.z;
      const rec = game.progress ? loopOf(game.progress).events[ev.id] : null;
      gateRank = rec && Object.hasOwn(MEDAL_RANK, rec.m) ? MEDAL_RANK[rec.m] : 0;
    });
    events.on('streetEventEnd', (r) => {
      if (!r || r.id !== gateId) return;
      gateId = '';
      if (r.result !== 'done' || !r.medal || !Object.hasOwn(MEDAL_RANK, r.medal)) return;
      const gain = MEDAL_RANK[r.medal] - gateRank;
      const d = gain > 0 ? districtOf(gateX, gateZ) : '';
      if (d) add(d, 'gate', gain);
    });
  }

  if (on) bind();
  if (on && game.crew) game.crew.placeOk = placeOk;

  let step = 0;
  const sys = {
    name: 'turf',
    get on() { return on; },
    grid,
    props,
    view,
    /** The turf of a district, 0 to 100. */
    turf: (d) => turfOf(d),
    /** The district of a point ('' outside the six). */
    districtOf: (x, z) => districtOf(x, z),
    add,
    /** Recompute every meter from its parts (after a hand edit of the story state; seen scripts). */
    refresh() { if (on && core) { refreshTurf(state); check(); } },
    /** Is prop i (of props) standing? */
    standsAt: (i) => standsAt(i),
    /** Standing props (of `kind`, or all). */
    standing(kind = '') {
      let n = 0;
      for (let i = 0; i < props.length; i++) if (standsAt(i) && (!kind || props[i].kind === kind)) n++;
      return n;
    },
    /** Standing props of `kind` (of one district, or any) in the camera's view (seen scripts). */
    inView(camera, kind = 'flag', reach = 250, district = '') {
      return mesh && camera ? mesh.countInView(camera, district ? (i) => props[i].district === district && standsAt(i) : standsAt, kind, reach) : 0;
    },
    get mesh() { return mesh ? mesh.mesh : null; },
    placeOk,
    fixedUpdate() {
      if (!on) return;
      if (game.progress && game.progress.story !== state) bind();
      if (++step % CHECK_EVERY === 0) check();
      knockLook();
      if (++showT >= SHOW_EVERY) { showT = 0; nearLook(); }
    },
    render() {
      if (on && shownDirty) rebuildProps();
    },
    dispose() {
      if (mesh) mesh.dispose();
      if (game.crew && game.crew.placeOk === placeOk) game.crew.placeOk = null;
    },
  };
  game.turf = sys;
  return sys;
}
