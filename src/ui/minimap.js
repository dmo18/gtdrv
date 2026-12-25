// Minimap (round HUD canvas) and full-screen map. The island is drawn once
// into an offscreen canvas; both views just blit it with a transform.
//
// Coordinates: x east, z south, meters. Heading 0 faces +x and grows toward +z.
import { fillMapPicker } from './mappicker.js';
import { shortStreet, formatEta } from '../core/route.js';
import { formatDistance } from '../core/units.js';
import { createPinMerge, mergePins } from '../core/pinmerge.js';
import { edgePointer, pinAt, storeRows, destinationText, STORE_SELLS } from '../core/uikit.js';
import { ensureUiTokens, uiIcon, STORE_ICON } from './tokens.js';

const MAP_PX = 2048;
// Map raster items drawn between two checks of the clock (a power of two).
const YIELD_EVERY = 256;
const COL = {
  sea: '#17323f',
  sand: '#d9c391',
  land: '#6f7b5c',
  block: '#7d8869',
  paved: '#8a8a86', // placeholder ground for a real map until city.lots exists
  park: '#4f8a4a',
  road: '#3b3a3c',
  avenue: '#4a484a',
  avenueLine: '#c9a35a',
  building: 'rgba(40, 36, 32, 0.28)',
  pier: '#8a6a4a',
  accent: '#FF8A2B',
  text: '#f6efe6',
  panel: 'rgba(24, 18, 15, 0.82)',
};
// Minimap color of each lot type (docs/REVAMP.md 6.2 table).
export const LOT_COLORS = {
  yard: '#7d8f62', carpark: '#6a6d72', plaza: '#b8b0a2', grass: '#86965f', works: '#8a8378',
  beach: '#d9c9a0', park: '#6f8f55', wateredge: '#9a9a94', site: '#a08a66', verge: '#8f8f8a',
};
export const PLAYER_COLOR = '#5fe0ff';

const POI_STYLE = {
  airfield: { color: '#8ec5e8', name: 'Airfield' },
  marina: { color: '#6fd0c4', name: 'Marina' },
  garage: { color: '#f2b84b', name: 'Garage' },
  shop: { color: '#e88aa8', name: 'Shop' },
  race: { color: '#f6efe6', name: 'Race' },
  helipad: { color: '#b9a6ee', name: 'Helipad' },
  depot: { color: '#c9b98a', name: 'Military depot' },
  seaplane: { color: '#ffd166', name: 'Seaplane' },
  backlot: { color: '#ff8a5c', name: 'Film backlot' },
  service: { color: '#ff5a4f', name: 'Service base' },
  landmark: { color: '#ffd24a', name: 'Landmark' },
};
// Craft blips drawn as icons on the minimap (the rest are dots).
const CRAFT_ICON = { boat: 'boat', plane: 'plane', heli: 'helipad' };
const LANDMARK_NAME_ZOOM = 330; // minimap zoom (meters) at which landmark names show
// Activity markers passed in `state.markers` (races, sky courses, deliveries).
const ACT_STYLE = {
  street: { color: '#FF8A2B', name: 'Street race' },
  boat: { color: '#45c7dc', name: 'Boat race' },
  sky: { color: '#ffcf5a', name: 'Sky course' },
  delivery: { color: '#8bd66f', name: 'Delivery' },
  stunt: { color: '#b48cff', name: 'Stunt jump' },
  shop: { color: '#ff6a4a', name: 'Store' }, // the walk-in places (systems/interiors.js)
  // The story (systems/story.js): the gold Next pin and the contacts' faces (initials in a circle).
  'story-next': { color: '#ffc83d', name: 'Next mission' },
  'story-face': { color: '#f6efe6', name: 'Contact' },
};
export const DIM_PIN_ALPHA = 0.35; // a gate or job pin the story has not opened yet (owner decision 5: dimmed, never locked)
const isStory = (t) => t === 'story-next' || t === 'story-face';
// A story pin centered at (0, 0): a circle in the contact's color with the initials; the gold
// Next pin is bigger, with a white rim. No allocation (the font string is a constant per size).
function drawFace(g, m, s) {
  const gold = m.type === 'story-next';
  const r = gold ? s * 1.15 : s * 0.9;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.fillStyle = m.color || '#ffc83d';
  g.fill();
  g.lineWidth = gold ? 3 : 2;
  g.strokeStyle = gold ? '#ffffff' : '#1a120d';
  g.stroke();
  if (gold) {
    g.lineWidth = 1.5;
    g.strokeStyle = '#1a120d';
    g.beginPath();
    g.arc(0, 0, r + 2.2, 0, Math.PI * 2);
    g.stroke();
  }
  if (m.text) {
    const px = r >= 12 ? 12 : r >= 8 ? 9 : 7;
    if (drawTextSprite(g, textSprite(m.text, px, 900, 'system-ui, sans-serif', '#1a120d'), 0, 0.5)) return;
    g.fillStyle = '#1a120d';
    g.font = `900 ${px}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(m.text, 0, 0.5);
  }
}
// Map text (a pin's letter or number, the N, a landmark name) drawn once on
// a small detached canvas and reused. Setting font on the on-screen map
// canvas made Chrome recompute the page's style mid-frame (after the HUD's
// DOM writes): the hottest line of the minimap in the 0.58.25 profile at 4x
// CPU. Drawn at 2x for sharp text; null without a DOM (node tests).
const FACE_TEXT_SCALE = 2;
const textSprites = new Map();
function textSprite(text, px, weight, family, fill, edge) {
  const key = text + '|' + px + '|' + weight + '|' + family + '|' + fill + '|' + (edge || '');
  let c = textSprites.get(key);
  if (c !== undefined) return c;
  c = null;
  if (typeof document !== 'undefined' && document.createElement) {
    const k = document.createElement('canvas');
    const g = k && k.getContext ? k.getContext('2d') : null;
    if (g && g.measureText) {
      const S = FACE_TEXT_SCALE, pad = (edge ? 3 : 1) * S;
      const font = `${weight} ${px * S}px ${family}`;
      g.font = font;
      k.width = Math.ceil(g.measureText(text).width) + 2 * pad;
      k.height = Math.ceil(px * 1.5 * S) + 2 * pad;
      g.font = font; // a resize resets the state
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      if (edge) {
        g.lineJoin = 'round';
        g.lineWidth = 3 * S;
        g.strokeStyle = edge;
        g.strokeText(text, k.width / 2, k.height / 2);
      }
      g.fillStyle = fill;
      g.fillText(text, k.width / 2, k.height / 2);
      c = k;
    }
  }
  if (textSprites.size >= 256) textSprites.clear();
  textSprites.set(key, c);
  return c;
}
// Draws a text sprite centered on (x, y) in the context's current transform; false without one.
function drawTextSprite(g, c, x, y) {
  if (!c) return false;
  const S = FACE_TEXT_SCALE;
  g.drawImage(c, x - c.width / (2 * S), y - c.height / (2 * S), c.width / S, c.height / S);
  return true;
}
const LABEL_ZOOM = 2; // full-map zoom at which marker labels appear
export const SHOP_MERGE_PX = 30; // shop pins nearer than this on the full map are drawn as one
export const MAP_HINT = 'Tap a pin or the map to set your GPS';
const COP_BLUE = '#3a7bff'; // a police blip's second color (systems/mapui.js): a color change redraws the minimap
const STORE_TAP_PX = 30; // a tap this close to a store pin opens its card
const PIN_TAP_PX = 18; // a race start, a job, a landmark: a tap on or just beside its icon
const PLACE_TAP_PX = 13; // a fixed place (garage, marina, airfield): a tap on its icon
const GROUP_NAMES = ['Stores', '', '2 stores', '3 stores', '4 stores', '5 stores', '6 stores'];
// GPS route line (src/core/route.js): a bright blue line with a dark edge, white chevrons on the full map.
export const ROUTE_COLOR = '#3d8bff';
const ROUTE_EDGE = 'rgba(6, 16, 34, 0.9)';
const LONG_PRESS_MS = 600; // full map: a long press clears the destination
const MAX_LABELS = 160; // street names drawn at once on the full map
const STREET_PX_PER_M = 0.35; // a real map opens at this scale round the player (about a mile across)
// Road class rank for street name priority (bigger first).
const SLOT_TRY = [0, -0.2, 0.2, -0.35, 0.35]; // where along its slot a name may sit
const EVENT_LABELS = 256; // landmark and event names placed at once on the full map
const NEAR_PX = 170; // street names within this of the player are placed first
const CLASS_RANK = { motorway: 6, trunk: 5, primary: 4, secondary: 3, tertiary: 2, causeway: 3 };

// Adventure and garage markers (src/systems/adventures.js, through mapui.addLayer): an adventure is
// a ring with a question mark, a check mark once done; a garage is the garage glyph; the tracked
// adventure's step is a dashed ring of its fuzzy radius. Landmarks keep their pin.
export const EXPLORE_TYPES = { 'explore-rumour': 'Adventure', 'explore-garage': 'Garage', 'explore-ring': 'Search area' };
const EXPLORE_ADV_COLOR = '#ffd34d';
const isExplore = (t) => typeof t === 'string' && t.charCodeAt(0) === 101 && Object.hasOwn(EXPLORE_TYPES, t);
// '?' is the rumour label until the adventure is done (then its name).
const isDone = (m) => m.type === 'explore-rumour' && !!m.label && m.label !== '?';
function drawQuest(g, color, s, done) {
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.beginPath();
  g.arc(0, 0, s, 0, Math.PI * 2);
  g.fillStyle = 'rgba(26, 18, 13, 0.9)';
  g.fill();
  g.lineWidth = Math.max(2, s * 0.24);
  g.strokeStyle = color;
  g.stroke();
  g.lineWidth = Math.max(1.8, s * 0.26);
  g.beginPath();
  if (done) { // check mark
    g.moveTo(-s * 0.45, s * 0.02); g.lineTo(-s * 0.1, s * 0.4); g.lineTo(s * 0.5, -s * 0.38);
    g.stroke();
  } else { // question mark: hook, stem and dot
    g.arc(0, -s * 0.22, s * 0.34, Math.PI, Math.PI * 2.5);
    g.lineTo(0, s * 0.2);
    g.stroke();
    g.beginPath();
    g.arc(0, s * 0.52, Math.max(1.1, s * 0.1), 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
  }
}
// One explore marker centered at (0, 0) of the current transform; ringPx is the ring's radius in px.
function drawExplore(g, m, s, ringPx) {
  if (m.type === 'explore-rumour') drawQuest(g, m.color || EXPLORE_ADV_COLOR, s, isDone(m));
  else if (m.type === 'explore-garage') drawIcon(g, 'garage', m.color || '#9aa0a6', s);
  else if (ringPx > 0) { // the tracked step: a dashed ring, off center by design
    g.lineWidth = 3;
    g.strokeStyle = m.color || '#ff8a3d';
    g.setLineDash([7, 5]);
    g.beginPath();
    g.arc(0, 0, ringPx, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
  }
}

// ---------------------------------------------------------------------------
// Pre-rendered map
// ---------------------------------------------------------------------------
export function createMapRenderer(city) {
  const canvas = document.createElement('canvas');
  canvas.width = MAP_PX;
  canvas.height = MAP_PX;
  const half = city.mapHalf || city.size * 1.6;
  const scale = MAP_PX / (half * 2); // map pixels per meter

  function worldToMap(x, z, out) {
    out.x = (x + half) * scale;
    out.y = (z + half) * scale;
    return out;
  }

  // The raster as a job in pieces (prepare): about YIELD_EVERY items between
  // yields. Nothing reads the canvas until the job is done (ensure).
  function* redrawJob() {
    const g = canvas.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, MAP_PX, MAP_PX);
    g.fillStyle = COL.sea;
    g.fillRect(0, 0, MAP_PX, MAP_PX);
    g.setTransform(scale, 0, 0, scale, half * scale, half * scale);
    g.lineJoin = 'round';

    const outline = () => {
      g.beginPath();
      const steps = 240;
      for (let k = 0; k <= steps; k++) {
        const t = (k / steps) * Math.PI * 2;
        const r = city.radiusAt(t);
        const px = Math.cos(t) * r, pz = Math.sin(t) * r;
        if (k === 0) g.moveTo(px, pz); else g.lineTo(px, pz);
      }
      g.closePath();
    };
    const extra = city.extraLand || [];
    const rect = (r, grow) => g.rect(r.x0 - grow, r.z0 - grow, r.x1 - r.x0 + grow * 2, r.z1 - r.z0 + grow * 2);

    if (city.landRuns) {
      // A real map: land as runs from its land raster (islet included).
      const runs = city.landRuns(6);
      g.fillStyle = COL.land;
      for (let k = 0; k < runs.length; k += 4) {
        g.fillRect(runs[k], runs[k + 1], runs[k + 2] - runs[k], runs[k + 3] - runs[k + 1] + 0.5);
        if ((k & (YIELD_EVERY * 4 - 1)) === 0) yield;
      }
    } else {
      // Sand rim, then land.
      g.fillStyle = COL.sand;
      g.strokeStyle = COL.sand;
      g.lineWidth = 16;
      outline();
      g.fill();
      g.stroke();
      for (const r of extra) { g.beginPath(); rect(r, 8); g.fill(); }
      g.fillStyle = COL.land;
      outline();
      g.fill();
      for (const r of extra) { g.beginPath(); rect(r, 0); g.fill(); }
    }

    // Blocks. On the real map the ground is mostly paving, not grass, so the
    // block color is a neutral gray until the lots (below) paint over it.
    let n = 0;
    for (const b of city.blocks) {
      if ((++n & (YIELD_EVERY - 1)) === 0) yield;
      g.fillStyle = b.district === 'park' ? COL.park : (city.map ? COL.paved : COL.block);
      g.fillRect(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0);
    }
    // Lots (docs/REVAMP.md 6.2, W1): each lot in the color of its type. With
    // no lots (the island, or W1 not landed) the block colors above stay.
    if (Array.isArray(city.lots)) {
      for (const lot of city.lots) {
        if ((++n & (YIELD_EVERY - 1)) === 0) yield;
        const c = LOT_COLORS[lot.type];
        if (!c) continue;
        g.fillStyle = c;
        g.fillRect(lot.x0, lot.z0, lot.x1 - lot.x0, lot.z1 - lot.z0);
      }
    }

    // Roads: avenues on top of streets, with intersection squares.
    g.lineCap = city.map ? 'round' : 'butt';
    for (const pass of [false, true]) {
      g.strokeStyle = pass ? COL.avenue : COL.road;
      for (const e of city.edges) {
        if (e.avenue !== pass) continue;
        if ((++n & (YIELD_EVERY - 1)) === 0) yield;
        const a = city.nodes[e.a], b = city.nodes[e.b];
        g.lineWidth = e.width;
        g.beginPath();
        g.moveTo(a.x, a.z);
        g.lineTo(b.x, b.z);
        g.stroke();
      }
    }
    let k = 0;
    for (const n of city.nodes) {
      if ((++k & (YIELD_EVERY - 1)) === 0) yield;
      // Junction squares: grid widths on the island, box sizes elsewhere.
      const wX = city.map ? n.hx * 2 : city.wx[n.i], wZ = city.map ? n.hz * 2 : city.wz[n.j];
      const w = Math.max(wX, wZ);
      g.fillStyle = w > 12 ? COL.avenue : COL.road;
      g.fillRect(n.x - wX / 2, n.z - wZ / 2, wX, wZ);
    }
    // Avenue center lines.
    g.strokeStyle = COL.avenueLine;
    g.globalAlpha = 0.55;
    g.lineWidth = 1.2;
    for (const e of city.edges) {
      if (!e.avenue) continue;
      const a = city.nodes[e.a], b = city.nodes[e.b];
      g.beginPath();
      g.moveTo(a.x, a.z);
      g.lineTo(b.x, b.z);
      g.stroke();
    }
    g.globalAlpha = 1;

    // Building footprints (subtle).
    g.fillStyle = COL.building;
    for (const b of city.buildings) {
      g.fillRect(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0);
      if ((++n & (YIELD_EVERY - 1)) === 0) yield;
    }

    // Piers.
    g.fillStyle = COL.pier;
    for (const p of city.piers || []) g.fillRect(p.x0, p.z0, p.x1 - p.x0, p.z1 - p.z0);

    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  // Drawn on first use (the first minimap frame of play or the first open of the
  // full map), not when the game is built: it cost 0.4 s at start on a slow phone.
  // Behind the title it is drawn a few ms a frame instead (prepare, main.js):
  // in one piece it froze the title for that 0.4 s (owner 2026-12-20,
  // "the opening screen is very very choppy").
  let built = false, job = null;
  function finish() {
    if (!job) job = redrawJob();
    while (!job.next().done);
    job = null;
    built = true;
  }
  function ensure() {
    if (!built) finish();
    return canvas;
  }
  // Up to about `ms` of the raster now; true while there is more.
  function prepare(ms = 3) {
    if (built) return false;
    if (!job) job = redrawJob();
    const t = performance.now();
    do {
      if (job.next().done) {
        job = null;
        built = true;
        return false;
      }
    } while (performance.now() - t < ms);
    return true;
  }
  function redraw() {
    job = null;
    finish();
  }
  return {
    get canvas() { return ensure(); },
    get built() { return built; },
    ensure,
    prepare,
    scale, half, size: MAP_PX, worldToMap,
    redraw,
    city,
  };
}

// ---------------------------------------------------------------------------
// Round minimap
// ---------------------------------------------------------------------------
export function createMinimap(canvas, mapRenderer) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const cx = W / 2, cy = H / 2;
  const R = Math.min(W, H) / 2 - 4;
  const tmp = { x: 0, y: 0 };
  const last = { x: 1e9, z: 1e9, heading: 1e9, zoom: 0, sig: 1e9, count: -1 };
  const mapScale = mapRenderer.scale;

  function signature(s) {
    let sum = 0;
    const blips = s.blips;
    if (blips) for (let i = 0; i < blips.length; i++) sum += blips[i].x * 1.37 + blips[i].z * 0.73 + (blips[i].label ? blips[i].label.length * 0.011 : 0) + (blips[i].type === 'police' && blips[i].color === COP_BLUE ? 0.173 : 0);
    if (s.waypoint) sum += s.waypoint.x * 3.1 + s.waypoint.z * 2.3;
    if (s.goal) sum += s.goal.x * 1.9 + s.goal.z * 4.7;
    if (s.route && s.route.ok) sum += s.route.rev * 7.7 + (s.routeSeg | 0) * 0.37;
    if (s.northUp) sum += 0.5;
    if (s.turf) sum += s.turf.rev * 0.917;
    return sum;
  }

  function draw(s) {
    const sig = signature(s);
    const dh = Math.abs(Math.atan2(Math.sin(s.heading - last.heading), Math.cos(s.heading - last.heading)));
    const thr = s.zoomMeters * 0.004; // ~0.35 px on screen
    if (
      Math.abs(s.x - last.x) < thr && Math.abs(s.z - last.z) < thr && dh < 0.004 &&
      s.zoomMeters === last.zoom && sig === last.sig && s.blipCount === last.count
    ) return;
    last.x = s.x; last.z = s.z; last.heading = s.heading; last.zoom = s.zoomMeters;
    last.sig = sig; last.count = s.blipCount;

    const pxPerM = R / s.zoomMeters; // screen px per meter
    const k = pxPerM / mapScale; // map px -> screen px
    // Heading-up (default) turns the map with the craft; north-up keeps north at the top.
    const rot = s.northUp ? 0 : -Math.PI / 2 - s.heading;
    const cos = Math.cos(rot) * k, sin = Math.sin(rot) * k;
    mapRenderer.worldToMap(s.x, s.z, tmp);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = COL.sea;
    ctx.fillRect(0, 0, W, H);
    // screen = C + Rot * k * (map - P)
    ctx.setTransform(cos, sin, -sin, cos, cx - (cos * tmp.x - sin * tmp.y), cy - (sin * tmp.x + cos * tmp.y));
    ctx.drawImage(mapRenderer.canvas, 0, 0);
    // The story's district tint (systems/turf.js): one texel per grid cell, smoothed, over the map.
    const tf = s.turf;
    if (tf && tf.canvas) {
      const ms = mapRenderer.scale, mh = mapRenderer.half;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(tf.canvas, (tf.x0 + mh) * ms, (tf.z0 + mh) * ms, (tf.x1 - tf.x0) * ms, (tf.z1 - tf.z0) * ms);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    // The route ahead: a thick line under everything else (screen space, clipped by the rim).
    const c = Math.cos(rot), sn = Math.sin(rot);
    const rt = s.route;
    if (rt && rt.ok && rt.n > 1) {
      const reach = s.zoomMeters * 2.5;
      const i0 = Math.max(0, Math.min(rt.n - 2, s.routeSeg | 0));
      const a0 = rt.cum[i0];
      ctx.beginPath();
      ctx.moveTo(cx + (c * (rt.x[i0] - s.x) - sn * (rt.z[i0] - s.z)) * pxPerM, cy + (sn * (rt.x[i0] - s.x) + c * (rt.z[i0] - s.z)) * pxPerM);
      for (let i = i0 + 1; i < rt.n; i++) {
        const dx = rt.x[i] - s.x, dz = rt.z[i] - s.z;
        ctx.lineTo(cx + (c * dx - sn * dz) * pxPerM, cy + (sn * dx + c * dz) * pxPerM);
        if (rt.cum[i] - a0 > reach) break;
      }
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = ROUTE_EDGE;
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.strokeStyle = ROUTE_COLOR;
      ctx.lineWidth = 5;
      ctx.stroke();
    }

    // Waypoint and blips (screen space).
    const gl = s.goal;
    const pinIsGoal = !!(gl && s.waypoint && Math.abs(gl.x - s.waypoint.x) < 1 && Math.abs(gl.z - s.waypoint.z) < 1);
    if (s.waypoint && !pinIsGoal) {
      project(s.waypoint.x - s.x, s.waypoint.z - s.z);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = COL.accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // Where the GPS leads: a GPS-blue dot ringed white, held on the rim with a
    // pointer outward when it is off the map (D 0.58.46: "the map doesn't
    // always show where you're going").
    if (gl) {
      project(gl.x - s.x, gl.z - s.z);
      if (clamped) {
        // the dot a little in from the rim, the pointer's tip on it (inside the clip)
        const ox = px - cx, oy = py - cy, ol = Math.hypot(ox, oy) || 1, ux = ox / ol, uy = oy / ol;
        px -= ux * 7; py -= uy * 7;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(px + ux * 12, py + uy * 12);
        ctx.lineTo(px + ux * 5 - uy * 6, py + uy * 5 + ux * 6);
        ctx.lineTo(px + ux * 5 + uy * 6, py + uy * 5 - ux * 6);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = ROUTE_COLOR;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    const lms = mapRenderer.city.mapLandmarks;
    if (lms) {
      // Dots for every landmark in view; the name of the one nearest the
      // center (inside 60% of the radius) when zoomed in enough to read.
      let best = -1, bestD = (R * 0.6) ** 2;
      for (let i = 0; i < lms.length; i++) {
        const lm = lms[i];
        project(lm.x - s.x, lm.z - s.z);
        if (clamped) continue;
        ctx.fillStyle = '#ffd24a';
        ctx.strokeStyle = 'rgba(0,0,0,0.8)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(px, py, 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        const d = (px - cx) ** 2 + (py - cy) ** 2;
        if (d < bestD) { bestD = d; best = i; }
      }
      if (best >= 0 && s.zoomMeters <= LANDMARK_NAME_ZOOM) {
        project(lms[best].x - s.x, lms[best].z - s.z);
        // Centered 5 px below the dot, as the 'top' baseline text was (9 px text: its middle 4.5 px lower).
        if (!drawTextSprite(ctx, textSprite(lms[best].name, 9, 700, 'system-ui, sans-serif', '#fff6d6', 'rgba(14, 26, 32, 0.9)'), px, py + 5 + 5.5)) {
        ctx.font = '700 9px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(14, 26, 32, 0.9)';
        ctx.fillStyle = '#fff6d6';
        ctx.strokeText(lms[best].name, px, py + 5);
        ctx.fillText(lms[best].name, px, py + 5);
        }
      }
    }
    const blips = s.blips;
    const n = Math.min(s.blipCount | 0, blips ? blips.length : 0);
    for (let i = 0; i < n; i++) {
      const b = blips[i];
      project(b.x - s.x, b.z - s.z);
      if (isStory(b.type)) {
        ctx.save();
        ctx.translate(px, py);
        drawFace(ctx, b, clamped ? 6 : 8);
        ctx.restore();
        continue;
      }
      ctx.globalAlpha = b.dim ? DIM_PIN_ALPHA : 1;
      if (isExplore(b.type)) {
        ctx.save();
        ctx.translate(px, py);
        drawExplore(ctx, b, clamped ? 5 : 6.5, b.r > 0 && !clamped ? Math.min(b.r * curK, R) : 0);
        ctx.restore();
        continue;
      }
      ctx.fillStyle = b.color || '#ffffff';
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (b.type === 'tank') {
        // Tank: a square with a barrel tick toward the gun's heading.
        const q = clamped ? 3 : 4, bx = px, by = py;
        ctx.rect(bx - q, by - q, q * 2, q * 2);
        ctx.fill();
        ctx.stroke();
        project(b.x - s.x + Math.cos(b.h || 0) * 30, b.z - s.z + Math.sin(b.h || 0) * 30);
        const tx = px - bx, ty = py - by, tl = Math.sqrt(tx * tx + ty * ty) || 1;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + (tx / tl) * (q + 5), by + (ty / tl) * (q + 5));
        ctx.lineWidth = 2;
        ctx.strokeStyle = b.color || '#ffffff';
        ctx.stroke();
        continue;
      }
      // A boat, plane or helicopter waiting to be taken (systems/mapui.js):
      // its own small icon, so they stand out from the dots.
      if (b.craft === true && CRAFT_ICON[b.type]) {
        ctx.save();
        ctx.translate(px, py);
        drawIcon(ctx, CRAFT_ICON[b.type], b.color || '#ffffff', clamped ? 4.8 : 6.2);
        ctx.restore();
        continue;
      }
      // A police unit on the chase (systems/mapui.js copBlips): a larger dot with a white rim, also at the rim when far.
      const cop = b.type === 'police';
      if (cop) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; }
      ctx.arc(px, py, cop ? (clamped ? 4.6 : 5.6) : clamped ? 3.2 : 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // Rim and north marker.
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.stroke();
    // North is world -z: direction (0,-1) rotated by rot.
    const nx = cx + sn * (R - 1);
    const ny = cy - c * (R - 1);
    ctx.fillStyle = COL.accent;
    ctx.strokeStyle = '#1a120d';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(nx, ny, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (!drawTextSprite(ctx, textSprite('N', 11, 'bold', 'sans-serif', '#fff'), nx, ny + 0.5)) {
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('N', nx, ny + 0.5);
    }

    // Player arrow (pointing up heading-up; along the heading north-up).
    if (s.northUp) {
      ctx.translate(cx, cy);
      ctx.rotate(s.heading + Math.PI / 2);
      ctx.translate(-cx, -cy);
    }
    ctx.fillStyle = PLAYER_COLOR;
    ctx.strokeStyle = '#1a120d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 11);
    ctx.lineTo(cx + 8, cy + 8);
    ctx.lineTo(cx, cy + 3);
    ctx.lineTo(cx - 8, cy + 8);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  // project() writes into px/py/clamped (module-level scratch via closure).
  let px = 0, py = 0, clamped = false;
  let curRot = 0, curK = 0;
  function project(dx, dz) {
    // curRot/curK are set lazily from the last draw's values.
    const rot = curRot;
    const sx = (Math.cos(rot) * dx - Math.sin(rot) * dz) * curK;
    const sy = (Math.sin(rot) * dx + Math.cos(rot) * dz) * curK;
    const d = Math.hypot(sx, sy);
    const lim = R - 5;
    clamped = d > lim;
    const f = clamped ? lim / d : 1;
    px = cx + sx * f;
    py = cy + sy * f;
  }

  return {
    draw(s) {
      curRot = s.northUp ? 0 : -Math.PI / 2 - s.heading;
      curK = R / s.zoomMeters;
      draw(s);
    },
    invalidate() { last.sig = 1e9; },
  };
}

// ---------------------------------------------------------------------------
// Full-screen map
// ---------------------------------------------------------------------------
const MAP_CSS = `
.rw-map-root {
  position: absolute; inset: 0; z-index: 40; display: none; touch-action: none;
  background: #0e1a20; color: var(--ui-text); font: 500 var(--ui-t-body)/1.25 var(--ui-font); -webkit-font-smoothing: antialiased;
  --rw-map-sl: var(--ui-sl); --rw-map-sr: var(--ui-sr); --rw-map-st: var(--ui-st); --rw-map-sb: var(--ui-sb);
}
.rw-map-root.rw-map-open { display: block; }
/* 0.19 polish: the map fades in and its panels rise (opacity and transform only) */
@media (prefers-reduced-motion: no-preference) {
  html:not([data-rw-calm="on"]) .rw-map-root.rw-map-open { animation: rw-ui-fade-in var(--ui-open) ease-out; }
  html:not([data-rw-calm="on"]) .rw-map-root.rw-map-open .rw-map-tools, html:not([data-rw-calm="on"]) .rw-map-root.rw-map-open .rw-map-dock { animation: rw-ui-pop-in var(--ui-open) var(--ui-ease); }
}
.rw-map-root *, .rw-map-root *::before, .rw-map-root *::after { box-sizing: border-box; }
.rw-map-canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; }
.rw-map-root .rw-ui-btn { background: var(--ui-bg); box-shadow: inset 0 0 0 1px var(--ui-edge), 0 6px 18px rgba(0, 0, 0, 0.4); }
.rw-map-root .rw-ui-btn:active { background: #2a323f; }
.rw-map-root .rw-ui-btn.rw-ui-primary { background: linear-gradient(180deg, var(--ui-accent-hi), var(--ui-accent)); }
.rw-map-root .rw-ui-btn[aria-pressed="true"] { box-shadow: inset 0 0 0 2px var(--ui-teal), 0 0 12px rgba(25, 195, 192, 0.3), 0 6px 18px rgba(0, 0, 0, 0.4); color: var(--ui-teal); }
/* the right column: close, zoom, find me, the key */
.rw-map-tools {
  position: absolute; right: calc(var(--rw-map-sr) + 10px); top: calc(var(--rw-map-st) + 8px);
  display: flex; flex-direction: column; align-items: center; gap: 8px;
}
.rw-map-close { width: 56px; height: 56px; min-width: 56px; padding: 0; border-radius: 50%; }
.rw-map-close svg { width: 26px; height: 26px; stroke-width: 2.4; }
.rw-map-zoom { display: flex; flex-direction: column; gap: 8px; }
.rw-map-zoom button, .rw-map-tool { width: 48px; height: 48px; padding: 0; }
/* top center: where the GPS leads, or how to set it */
.rw-map-top {
  position: absolute; left: 50%; top: calc(var(--rw-map-st) + 8px); transform: translateX(-50%);
  max-width: calc(100% - var(--rw-map-sl) - var(--rw-map-sr) - 164px); pointer-events: none;
}
.rw-map-route {
  min-height: 40px; display: flex; align-items: center; gap: 8px; padding: 6px 16px; border-radius: 999px;
  font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.4);
}
.rw-map-route { display: block; line-height: 28px; background: rgba(8, 22, 44, 0.94); border: 2px solid ${ROUTE_COLOR}; }
.rw-map-route::before { content: "GPS"; margin-right: 8px; padding: 2px 8px; border-radius: 6px; background: ${ROUTE_COLOR}; color: #04101f; font-weight: 800; letter-spacing: 0.04em; }
.rw-map-route[hidden] { display: none; }
.rw-map-turfline {
  width: max-content; max-width: 100%; margin: 0 auto 6px; padding: 3px 14px; border-radius: 999px; background: rgba(20, 12, 30, 0.86);
  box-shadow: inset 0 0 0 2px #b48cff; font-weight: 750; line-height: 22px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.rw-map-turfline[hidden] { display: none; }
.rw-map-hasturf .rw-map-toast { top: calc(var(--rw-map-st) + 90px); }
/* bottom left: the actions, or the card of the pin that was tapped */
.rw-map-dock {
  position: absolute; left: calc(var(--rw-map-sl) + 10px); bottom: calc(var(--rw-map-sb) + 8px);
  display: flex; gap: 8px; max-width: calc(100% - var(--rw-map-sl) - var(--rw-map-sr) - 20px);
}
.rw-map-dock[hidden], .rw-map-card[hidden], .rw-map-legend[hidden] { display: none; }
.rw-map-card {
  position: absolute; left: calc(var(--rw-map-sl) + 10px); bottom: calc(var(--rw-map-sb) + 64px);
  width: min(440px, calc(100% - var(--rw-map-sl) - var(--rw-map-sr) - 20px));
  display: flex; align-items: center; gap: var(--ui-s2); padding: var(--ui-s2) var(--ui-s2) var(--ui-s2) var(--ui-s3);
}
.rw-map-card > div { flex: 1 1 auto; min-width: 0; }
.rw-map-card b, .rw-map-card small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-map-card b { font-size: var(--ui-t-lead); font-weight: 750; }
.rw-map-card small { font-size: var(--ui-t-body); color: var(--ui-dim); }
.rw-map-card .rw-ui-btn { box-shadow: inset 0 0 0 1px var(--ui-line); background: var(--ui-raise-2); }
.rw-map-card .rw-ui-btn.rw-ui-primary { background: linear-gradient(180deg, var(--ui-accent-hi), var(--ui-accent)); min-width: 112px; }
.rw-map-cardx { width: 48px; padding: 0; }
.rw-map-card .rw-ui-btn.rw-map-tp { background: linear-gradient(180deg, #ff8a5c, #e8553a); color: #fff; }
.rw-map-card .rw-map-tp[hidden] { display: none; }
.rw-map-card.rw-map-card-dev { flex-wrap: wrap; }
.rw-map-card.rw-map-card-dev > div { flex: 1 1 calc(100% - 120px); }
.rw-map-card.rw-map-card-dev > .rw-ui-btn:not(.rw-map-cardx) { flex: 1 1 0; order: 2; }
.rw-map-legend {
  position: absolute; right: calc(var(--rw-map-sr) + 74px); bottom: calc(var(--rw-map-sb) + 80px);
  display: grid; grid-template-columns: auto auto; gap: 4px 16px; padding: 10px 14px; pointer-events: none;
}
/* phones in landscape: at the foot of the map, clear of the GPS line and the hint at the top */
@media (max-height: 430px) {
  .rw-map-legend { gap: 2px 12px; bottom: calc(var(--rw-map-sb) + 8px); }
}
@media (min-width: 620px) and (max-height: 430px) {
  .rw-map-legend { grid-template-columns: auto auto auto; }
}
.rw-map-legend span { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; font-weight: 600; }
.rw-map-legend canvas { width: 20px; height: 20px; }
.rw-map-toast {
  position: absolute; left: 50%; top: calc(var(--rw-map-st) + 56px); transform: translateX(-50%);
  padding: 8px 16px; border-radius: 999px; background: var(--ui-bg); box-shadow: inset 0 0 0 2px var(--ui-accent);
  font-weight: 700; white-space: nowrap; pointer-events: none; opacity: 0; transition: opacity 0.25s;
}
/* a list over the map: the stores, the places to travel to */
.rw-map-travel {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
  width: min(560px, calc(100% - var(--rw-map-sl) - var(--rw-map-sr) - 24px)); max-height: calc(100% - var(--rw-map-st) - var(--rw-map-sb) - 16px); overflow-y: auto;
  padding: var(--ui-s3); touch-action: pan-y; background: #0e1219; z-index: 3;
}
.rw-map-travel { animation: rw-ui-fade-in var(--ui-open) ease-out; }
@media (prefers-reduced-motion: reduce) { .rw-map-travel { animation: none; } }
.rw-map-travelh { display: flex; align-items: center; gap: var(--ui-s2); margin: 0 0 var(--ui-s2) var(--ui-s1); }
.rw-map-travelh .rw-ui-btn { width: 48px; padding: 0; background: var(--ui-raise-2); box-shadow: inset 0 0 0 1px var(--ui-line); }
.rw-map-travel .rw-ui-row .rw-ui-btn { min-width: 104px; }
.rw-map-travel .rw-ui-note { margin: 0 var(--ui-s1) var(--ui-s2); }
/* short screens (748x285, 690x280): the six tools in two columns, the key and the compass left of zoom out and center */
@media (max-height: 300px) {
  .rw-map-tools { display: grid; grid-template-columns: 48px 56px; justify-items: center; }
  .rw-map-zoom { display: contents; }
  .rw-map-close { grid-column: 2; grid-row: 1; }
  .rw-map-zoom button:first-child { grid-column: 2; grid-row: 2; }
  .rw-map-zoom button:last-child { grid-column: 2; grid-row: 3; }
  .rw-map-tool { grid-column: 2; grid-row: 4; }
  .rw-map-tool[data-role="map-key"] { grid-column: 1; grid-row: 3; }
  .rw-map-tool.rw-map-north { grid-column: 1; grid-row: 4; }
  .rw-map-legend { right: calc(var(--rw-map-sr) + 130px); bottom: calc(var(--rw-map-sb) + 64px); }
}
`;

function injectCss() {
  ensureUiTokens(document);
  if (document.getElementById('rw-map-style')) return;
  const st = document.createElement('style');
  st.id = 'rw-map-style';
  st.textContent = MAP_CSS;
  document.head.appendChild(st);
}

// Icon drawn centered at (0,0) in a box of roughly +-s.
function drawIcon(g, type, color, s) {
  g.fillStyle = color;
  g.strokeStyle = '#1a120d';
  g.lineWidth = Math.max(1.5, s * 0.14);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.beginPath();
  if (type === 'airfield' || type === 'seaplane' || type === 'plane') { // plane
    g.moveTo(0, -s); g.lineTo(s * 0.18, -s * 0.3); g.lineTo(s, s * 0.2); g.lineTo(s, s * 0.4);
    g.lineTo(s * 0.18, s * 0.15); g.lineTo(s * 0.12, s * 0.7); g.lineTo(s * 0.45, s * 0.95);
    g.lineTo(s * 0.45, s); g.lineTo(0, s * 0.85); g.lineTo(-s * 0.45, s); g.lineTo(-s * 0.45, s * 0.95);
    g.lineTo(-s * 0.12, s * 0.7); g.lineTo(-s * 0.18, s * 0.15); g.lineTo(-s, s * 0.4);
    g.lineTo(-s, s * 0.2); g.lineTo(-s * 0.18, -s * 0.3); g.closePath();
    g.stroke(); g.fill();
  } else if (type === 'marina') { // anchor-like: ring, shank, crossbar, flukes
    g.arc(0, -s * 0.7, s * 0.22, 0, Math.PI * 2);
    g.moveTo(0, -s * 0.48); g.lineTo(0, s * 0.8);
    g.moveTo(-s * 0.4, -s * 0.2); g.lineTo(s * 0.4, -s * 0.2);
    g.moveTo(-s * 0.8, s * 0.1); g.quadraticCurveTo(-s * 0.7, s * 0.85, 0, s * 0.85);
    g.quadraticCurveTo(s * 0.7, s * 0.85, s * 0.8, s * 0.1);
    g.lineWidth = Math.max(3, s * 0.34);
    g.strokeStyle = '#1a120d'; g.stroke();
    g.lineWidth = Math.max(1.6, s * 0.18);
    g.strokeStyle = color; g.stroke();
  } else if (type === 'garage') { // house with a door
    g.moveTo(-s, -s * 0.1); g.lineTo(0, -s * 0.95); g.lineTo(s, -s * 0.1); g.lineTo(s, s * 0.85);
    g.lineTo(-s, s * 0.85); g.closePath();
    g.stroke(); g.fill();
    g.fillStyle = '#1a120d';
    g.fillRect(-s * 0.45, s * 0.15, s * 0.9, s * 0.7);
  } else if (type === 'shop') { // bag
    g.rect(-s * 0.8, -s * 0.4, s * 1.6, s * 1.25);
    g.stroke(); g.fill();
    g.beginPath();
    g.arc(0, -s * 0.4, s * 0.4, Math.PI, 0);
    g.strokeStyle = color; g.lineWidth = Math.max(1.6, s * 0.16);
    g.stroke();
  } else if (type === 'street') { // flag on a pole
    g.moveTo(-s * 0.55, s * 0.95); g.lineTo(-s * 0.55, -s * 0.95);
    g.lineTo(s * 0.9, -s * 0.45); g.lineTo(-s * 0.55, s * 0.1);
    g.stroke(); g.fill();
  } else if (type === 'boat') { // sail and hull
    g.moveTo(0, -s); g.lineTo(s * 0.75, s * 0.35); g.lineTo(0, s * 0.35); g.closePath();
    g.stroke(); g.fill();
    g.beginPath();
    g.moveTo(-s * 0.9, s * 0.55); g.lineTo(s * 0.9, s * 0.55); g.lineTo(s * 0.55, s * 0.95); g.lineTo(-s * 0.55, s * 0.95);
    g.closePath();
    g.stroke(); g.fill();
  } else if (type === 'sky') { // hoop
    g.ellipse(0, 0, s * 0.7, s * 0.95, 0, 0, Math.PI * 2);
    g.lineWidth = Math.max(3, s * 0.42);
    g.strokeStyle = '#1a120d'; g.stroke();
    g.lineWidth = Math.max(1.8, s * 0.24);
    g.strokeStyle = color; g.stroke();
  } else if (type === 'delivery') { // parcel with a ribbon
    g.rect(-s * 0.85, -s * 0.7, s * 1.7, s * 1.4);
    g.stroke(); g.fill();
    g.beginPath();
    g.moveTo(0, -s * 0.7); g.lineTo(0, s * 0.7);
    g.moveTo(-s * 0.85, 0); g.lineTo(s * 0.85, 0);
    g.strokeStyle = '#1a120d'; g.lineWidth = Math.max(1.6, s * 0.2);
    g.stroke();
  } else if (type === 'stunt') { // ramp wedge with a jump arc
    g.moveTo(-s, s * 0.8); g.lineTo(s * 0.35, s * 0.8); g.lineTo(s * 0.35, s * 0.05); g.closePath();
    g.stroke(); g.fill();
    g.beginPath();
    g.moveTo(s * 0.1, -s * 0.15); g.quadraticCurveTo(s * 0.55, -s * 1.05, s * 0.95, -s * 0.2);
    g.lineWidth = Math.max(3, s * 0.34);
    g.strokeStyle = '#1a120d'; g.stroke();
    g.lineWidth = Math.max(1.6, s * 0.18);
    g.strokeStyle = color; g.stroke();
  } else if (type === 'race') { // chequered flag tile
    g.rect(-s * 0.85, -s * 0.85, s * 1.7, s * 1.7);
    g.stroke(); g.fill();
    g.fillStyle = '#1a120d';
    const q = s * 0.567;
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
      if ((a + b) % 2 === 0) g.fillRect(-s * 0.85 + a * q, -s * 0.85 + b * q, q, q);
    }
  } else if (type === 'landmark') { // teardrop pin with a star
    g.moveTo(0, s * 1.1);
    g.bezierCurveTo(-s * 1.25, -s * 0.2, -s * 0.9, -s * 1.05, 0, -s * 1.05);
    g.bezierCurveTo(s * 0.9, -s * 1.05, s * 1.25, -s * 0.2, 0, s * 1.1);
    g.closePath();
    g.stroke(); g.fill();
    g.fillStyle = '#1a120d';
    g.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 5, r = k % 2 ? s * 0.2 : s * 0.48;
      if (k) g.lineTo(Math.cos(a) * r, Math.sin(a) * r - s * 0.25);
      else g.moveTo(Math.cos(a) * r, Math.sin(a) * r - s * 0.25);
    }
    g.closePath();
    g.fill();
  } else if (type === 'depot') { // shield with a star
    g.moveTo(-s * 0.85, -s * 0.8); g.lineTo(s * 0.85, -s * 0.8); g.lineTo(s * 0.85, s * 0.05);
    g.quadraticCurveTo(s * 0.7, s * 0.7, 0, s); g.quadraticCurveTo(-s * 0.7, s * 0.7, -s * 0.85, s * 0.05);
    g.closePath();
    g.stroke(); g.fill();
    g.fillStyle = '#1a120d';
    g.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 5, r = k % 2 ? s * 0.22 : s * 0.5;
      if (k) g.lineTo(Math.cos(a) * r, Math.sin(a) * r - s * 0.02);
      else g.moveTo(Math.cos(a) * r, Math.sin(a) * r - s * 0.02);
    }
    g.closePath();
    g.fill();
  } else if (type === 'backlot') { // clapperboard: striped clapper over a slate
    g.rect(-s * 0.9, -s * 0.2, s * 1.8, s * 1.1);
    g.stroke(); g.fill();
    g.beginPath();
    g.moveTo(-s * 0.9, -s * 0.35); g.lineTo(s * 0.8, -s * 0.85); g.lineTo(s * 0.9, -s * 0.55); g.lineTo(-s * 0.8, -s * 0.05);
    g.closePath();
    g.stroke(); g.fill();
    g.strokeStyle = '#1a120d'; g.lineWidth = Math.max(1.4, s * 0.16);
    g.beginPath();
    g.moveTo(-s * 0.35, -s * 0.5); g.lineTo(-s * 0.15, -s * 0.2);
    g.moveTo(s * 0.2, -s * 0.66); g.lineTo(s * 0.4, -s * 0.36);
    g.stroke();
  } else if (type === 'service') { // a fire house, tow lot or works yard: diamond with a bar
    g.moveTo(0, -s); g.lineTo(s, 0); g.lineTo(0, s); g.lineTo(-s, 0); g.closePath();
    g.stroke(); g.fill();
    g.beginPath(); g.moveTo(-s * 0.45, 0); g.lineTo(s * 0.45, 0);
    g.lineWidth = Math.max(1.6, s * 0.22); g.strokeStyle = '#1a120d'; g.stroke();
  } else { // helipad (and a helicopter blip): circle with an H
    g.arc(0, 0, s * 0.95, 0, Math.PI * 2);
    g.stroke(); g.fill();
    g.strokeStyle = '#1a120d'; g.lineWidth = Math.max(2, s * 0.22);
    g.beginPath();
    g.moveTo(-s * 0.4, -s * 0.5); g.lineTo(-s * 0.4, s * 0.5);
    g.moveTo(s * 0.4, -s * 0.5); g.lineTo(s * 0.4, s * 0.5);
    g.moveTo(-s * 0.4, 0); g.lineTo(s * 0.4, 0);
    g.stroke();
  }
}

// Street name runs for the full map: straight stretches of one name (edges
// joined through junctions while the road goes on straight), biggest roads
// first. Built once per renderer, on the first open.
function buildStreetRuns(city) {
  const nodes = city.nodes || [], edges = city.edges || [];
  const used = new Uint8Array(edges.length);
  const runs = [];
  const next = (e, at) => { // the straight same-name continuation of e at node `at`
    const n = nodes[at];
    if (!n || !n.edges) return null;
    const tx = e.b === at ? e.ux : -e.ux, tz = e.b === at ? e.uz : -e.uz;
    let best = null, bd = 0.95;
    for (const id of n.edges) {
      const o = edges[id];
      if (o === e || used[id] || o.name !== e.name) continue;
      const ox = o.a === at ? o.ux : -o.ux, oz = o.a === at ? o.uz : -o.uz;
      const d = ox * tx + oz * tz;
      if (d > bd) { bd = d; best = o; }
    }
    return best;
  };
  for (const e0 of edges) {
    if (!e0.name || used[e0.id]) continue;
    used[e0.id] = 1;
    let len = e0.length || 0;
    let endB = e0.b, endA = e0.a;
    for (let e = e0, at = e0.b, g = 0; g < 200; g++) {
      const o = next(e, at);
      if (!o) break;
      used[o.id] = 1; len += o.length || 0;
      at = o.a === at ? o.b : o.a; e = o; endB = at;
    }
    for (let e = e0, at = e0.a, g = 0; g < 200; g++) {
      const o = next(e, at);
      if (!o) break;
      used[o.id] = 1; len += o.length || 0;
      at = o.a === at ? o.b : o.a; e = o; endA = at;
    }
    const A = nodes[endA], B = nodes[endB];
    if (!A || !B || len < 40) continue;
    runs.push({ name: e0.name, short: shortStreet(e0.name), x0: A.x, z0: A.z, x1: B.x, z1: B.z, len, rank: (CLASS_RANK[e0.cls] || (e0.avenue ? 2 : 1)) - (e0.ped ? 1 : 0) });
  }
  runs.sort((a, b) => b.rank - a.rank || b.len - a.len || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return runs;
}

export function createFullMap(root, mapRenderer, { onWaypoint, onClose, travel = null, routeInfo = null, onNorthUp = null, northUp = false, teleport = null, share = null } = {}) {
  injectCss();
  const city = mapRenderer.city;
  const el = document.createElement('div');
  el.className = 'rw-map-root';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Map');
  const canvas = document.createElement('canvas');
  canvas.className = 'rw-map-canvas';
  el.appendChild(canvas);
  const mk = (tag, cls, parent, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  };
  const mkBtn = (cls, parent, iconName, text, role, label, fn) => {
    const b = mk('button', 'rw-ui-btn ' + cls, parent);
    b.type = 'button';
    if (iconName) b.innerHTML = uiIcon(iconName);
    if (text) mk('span', '', b, text);
    b.dataset.role = role;
    b.setAttribute('aria-label', label);
    b.addEventListener('click', fn);
    return b;
  };
  // Top center: the destination ("Coral Motors: 0.3 mi, 2 min"). Without one, a line says how to set it as the map opens.
  const top = mk('div', 'rw-map-top', el);
  // The story's turf line ("South Beach 41 percent yours", systems/turf.js), over the GPS line.
  const turfEl = mk('div', 'rw-map-turfline', top);
  turfEl.dataset.role = 'map-turf';
  turfEl.hidden = true;
  const routeEl = mk('div', 'rw-map-route', top);
  routeEl.dataset.role = 'map-route';
  routeEl.hidden = true;
  const toast = mk('div', 'rw-map-toast', el);
  // The right column: close, zoom (next to pinch), find me, the key, the minimap's north-up switch.
  const tools = mk('div', 'rw-map-tools', el);
  mkBtn('rw-map-close', tools, 'close', '', 'map-close', 'Close map', () => close());
  const zoomBox = mk('div', 'rw-map-zoom', tools);
  mkBtn('', zoomBox, 'plus', '', 'map-zoom-in', 'Zoom in', () => { setZoom(view.zoom * 1.8, cw / 2, ch / 2); schedule(); });
  mkBtn('', zoomBox, 'minus', '', 'map-zoom-out', 'Zoom out', () => { setZoom(view.zoom / 1.8, cw / 2, ch / 2); schedule(); });
  mkBtn('rw-map-tool', tools, 'target', '', 'map-center', 'Center the map on you', () => { view.cx = st.x; view.cz = st.z; clampView(); schedule(); });
  let legendOn = false, legendSet = false;
  const legendBtn = mkBtn('rw-map-tool', tools, 'key', '', 'map-key', 'Show or hide the map key', () => { legendOn = !legendOn; legendSet = true; paintLegend(); schedule(); });
  let north = !!northUp;
  const northBtn = mkBtn('rw-map-tool rw-map-north', tools, 'compass', '', 'map-northup', 'Minimap north up', () => {
    north = !north;
    paintNorth();
    showToast(north ? 'Minimap: north up' : 'Minimap: turns with you');
    if (onNorthUp) onNorthUp(north);
  });
  const paintNorth = () => {
    northBtn.setAttribute('aria-pressed', String(north));
    northBtn.setAttribute('aria-label', north ? 'Minimap: north up. Tap to make it turn with you' : 'Minimap: turns with you. Tap for north up');
  };
  paintNorth();
  const legend = mk('div', 'rw-map-legend rw-ui-sheet', el);
  // The key steps aside while a pin's card is up (they share the bottom of a narrow screen).
  const paintLegend = () => { legend.hidden = !legendOn || !!sel; legendBtn.setAttribute('aria-pressed', String(legendOn)); };
  // Bottom left: Stores and Travel.
  const dock = mk('div', 'rw-map-dock', el);
  mkBtn('rw-ui-primary rw-map-stores', dock, 'store', 'Stores', 'map-stores', 'Stores: the list, with a route to each', () => toggleSheet('stores'));
  // The Travel list (PLAN_V2 3.4): every region, tap to go. travel = { current, go(id) -> message or '' }.
  if (travel) mkBtn('rw-map-travelbtn', dock, 'travel', 'Travel', 'map-travel', 'Travel to another part of Miami', () => toggleSheet('travel'));
  // Share spot (systems/spots.js): the link and code of the pin whose card is up, or of where the player is.
  // share = { go(x, z) -> the line to show }; x and z undefined for the player's own place.
  if (share) mkBtn('rw-map-sharebtn', dock, 'share', 'Share spot', 'map-share', 'Share this spot with a friend: a link and a code', () => showToast(sel ? share.go(sel.x, sel.z) : share.go(), 5000));
  // The card of the pin that was tapped: its name, what it is, how far, and SET GPS.
  let sel = null; // { x, z, name, kind, icon, color, dest }; dest: it is the GPS destination
  const card = mk('div', 'rw-map-card rw-ui-sheet', el);
  card.dataset.role = 'map-card';
  card.hidden = true;
  const cardDot = mk('i', 'rw-ui-dot', card);
  const cardText = mk('div', '', card);
  const cardName = mk('b', '', cardText);
  const cardSub = mk('small', '', cardText);
  const cardGo = mkBtn('rw-ui-primary', card, 'route', 'SET GPS', 'map-setgps', 'Set the GPS to this place', () => setGps());
  const cardGoText = cardGo.lastChild;
  // Developer teleport (hidden unlock in About): teleport = { on() -> bool, go(x, z) -> '' or why not }.
  const cardTp = mkBtn('rw-map-tp', card, 'teleport', 'TELEPORT', 'map-teleport', 'Teleport here', () => goTeleport());
  cardTp.hidden = true;
  const devOn = () => !!(teleport && teleport.on());
  mkBtn('rw-map-cardx', card, 'close', '', 'map-card-close', 'Close this card', () => select(null));
  // One list at a time over the map: the stores or the travel list.
  let travelPanel = null, sheetKind = '';
  function closeSheet() {
    if (travelPanel) travelPanel.remove();
    travelPanel = null;
    sheetKind = '';
  }
  function toggleSheet(kind) {
    const same = sheetKind === kind;
    closeSheet();
    if (same) return;
    sheetKind = kind;
    travelPanel = mk('div', 'rw-map-travel rw-ui-sheet', el);
    travelPanel.dataset.role = kind === 'stores' ? 'stores-list' : 'travel-list';
    const head = mk('div', 'rw-map-travelh', travelPanel);
    mk('h2', 'rw-ui-title', head, kind === 'stores' ? 'Stores' : 'Travel to');
    mkBtn('', head, 'close', '', 'map-sheet-close', 'Close the list', closeSheet);
    if (kind === 'travel') {
      fillMapPicker(document, travelPanel, {
        current: travel.current, regionsOnly: true, hint: 'Tap to travel',
        onPick: (id) => {
          const msg = travel.go(id);
          if (msg) showToast(msg);
        },
      });
      return;
    }
    const pins = [];
    for (const m of st.markers || []) if (m.type === 'shop') pins.push(m);
    const rows = storeRows(pins, st.x, st.z);
    mk('p', 'rw-ui-note', travelPanel, rows.length ? 'ROUTE draws a blue GPS line to the door. Walk in and tap ENTER at the counter.' : 'No walk-in stores on this map. They are on Ocean Drive in Miami Beach.');
    for (const row of rows) {
      const line = mk('div', 'rw-ui-row', travelPanel);
      line.dataset.store = row.id;
      const dot = mk('i', 'rw-ui-dot', line);
      dot.innerHTML = uiIcon(STORE_ICON[row.id] || 'store');
      dot.style.color = row.color;
      const d = mk('div', '', line);
      mk('b', '', d, row.name);
      mk('small', '', d, row.sells + ' · ' + row.distance);
      mkBtn('rw-ui-primary', line, 'route', 'Route', 'store-route', 'Route to ' + row.name + ', ' + row.distance, () => {
        closeSheet();
        select({ x: row.x, z: row.z, name: row.name, kind: row.sells, icon: STORE_ICON[row.id] || 'store', color: row.color });
        setGps();
        frame(row.x, row.z);
      });
    }
  }
  root.appendChild(el);

  const g = canvas.getContext('2d');
  // The map's own buttons and panels: no label under them.
  const UI_PANELS = [tools, top, dock, card, legend];
  const view = { cx: 0, cz: 0, ppm: 1, zoom: 1 }; // ppm: css px per meter
  let fitPpm = 1;
  let cw = 1, ch = 1, dpr = 1;
  let opened = false;
  let st = { x: 0, z: 0, heading: 0, waypoint: null, markers: null };
  let waypoint = null;
  let dirty = false;
  const pointers = new Map(); // id -> {x, y}
  let gesture = null;
  // A real map's region box: the view fits it, and the rest is dimmed.
  const crop = city.crop && Number.isFinite(city.crop.x0) ? city.crop : null;
  let runs = null; // street name runs, on first open
  // (R5) Every label on the full map in one list of screen boxes, placed
  // greedily, a label that would overlap one already placed is left out
  // (its icon still drawn): the map's own panels and the player's marker
  // first, then street names near the player, the other street names,
  // landmark names, and event names last. Grown only when the landmark
  // list needs it (no allocation per frame).
  let runBoxes = new Float32Array((MAX_LABELS + 8 + 2 + EVENT_LABELS) * 4);
  let nBox = 0;
  const placedRun = new Array(MAX_LABELS).fill('');
  const textW = new Map(); // label -> width at the label font
  const stats = { labels: 0, routePts: 0, roads: 0, events: 0, eventsHidden: 0, shopsMerged: 0, turfLabels: 0 };
  const pinMerge = createPinMerge();
  // Does the box x0..x1, y0..y1 overlap a box placed so far?
  function boxHit(x0, y0, x1, y1) {
    for (let q = 0; q < nBox; q++) {
      const o = q * 4;
      if (x0 < runBoxes[o + 2] && x1 > runBoxes[o] && y0 < runBoxes[o + 3] && y1 > runBoxes[o + 1]) return true;
    }
    return false;
  }
  function boxPut(x0, y0, x1, y1) {
    if ((nBox + 1) * 4 > runBoxes.length) return false;
    const o = nBox * 4;
    runBoxes[o] = x0; runBoxes[o + 1] = y0; runBoxes[o + 2] = x1; runBoxes[o + 3] = y1;
    nBox++;
    return true;
  }
  // A label of half width hw drawn from (x, y) down 15 px: placed unless it
  // overlaps another (then false: not drawn).
  function labelFits(x, y, hw) {
    if (boxHit(x - hw, y, x + hw, y + 17)) return false;
    return boxPut(x - hw, y, x + hw, y + 17);
  }

  function buildLegend() {
    legend.textContent = '';
    const types = new Set((city.pois || []).map((p) => p.type));
    if (city.mapLandmarks && city.mapLandmarks.length) types.add('landmark');
    const entries = [['player', 'You', COL.accent]];
    for (const t of Object.keys(POI_STYLE)) if (types.has(t)) entries.push([t, POI_STYLE[t].name, POI_STYLE[t].color]);
    const acts = new Set((st.markers || []).map((m) => m.type));
    for (const t of Object.keys(ACT_STYLE)) if (acts.has(t)) entries.push([t, ACT_STYLE[t].name, ACT_STYLE[t].color]);
    if (acts.has('explore-rumour')) entries.push(['explore-rumour', EXPLORE_TYPES['explore-rumour'], EXPLORE_ADV_COLOR]);
    if (acts.has('explore-garage') && !types.has('garage')) entries.push(['explore-garage', EXPLORE_TYPES['explore-garage'], '#f2b84b']);
    entries.push(['waypoint', 'GPS pin', '#ffffff']);
    for (const [t, name, color] of entries) {
      const span = document.createElement('span');
      const c = document.createElement('canvas');
      c.width = 36; c.height = 36;
      const lg = c.getContext('2d');
      lg.translate(18, 18);
      if (t === 'player') drawArrow(lg, 0, 0, 1, 12);
      else if (t === 'waypoint') drawPin(lg, 0, 6, 11);
      else if (t === 'explore-rumour') drawQuest(lg, color, 10, false);
      else if (t === 'explore-garage') drawIcon(lg, 'garage', color, 11);
      else drawIcon(lg, t, color, 11);
      span.appendChild(c);
      span.appendChild(document.createTextNode(name));
      legend.appendChild(span);
    }
  }

  function drawArrow(c, x, y, rot, s) {
    c.save();
    c.translate(x, y);
    c.rotate(rot);
    c.fillStyle = PLAYER_COLOR;
    c.strokeStyle = '#1a120d';
    c.lineWidth = 2.5;
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(0, -s); c.lineTo(s * 0.72, s * 0.8); c.lineTo(0, s * 0.3); c.lineTo(-s * 0.72, s * 0.8);
    c.closePath();
    c.stroke(); c.fill();
    c.restore();
  }
  function drawPin(c, x, y, s) {
    c.fillStyle = '#ffffff';
    c.strokeStyle = COL.accent;
    c.lineWidth = 3;
    c.beginPath();
    c.arc(x, y - s, s * 0.6, Math.PI * 0.8, Math.PI * 2.2);
    c.lineTo(x, y);
    c.closePath();
    c.stroke(); c.fill();
    c.fillStyle = COL.accent;
    c.beginPath();
    c.arc(x, y - s, s * 0.22, 0, Math.PI * 2);
    c.fill();
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cw = el.clientWidth || window.innerWidth;
    ch = el.clientHeight || window.innerHeight;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    fitPpm = crop
      ? Math.min(cw / ((crop.x1 - crop.x0) * 1.04), ch / ((crop.z1 - crop.z0) * 1.04))
      : Math.min(cw, ch) / ((city.mapHalf || city.size) * 0.95 * 2);
    view.ppm = fitPpm * view.zoom;
  }
  // Highest zoom: street level (about 5 px per meter) on a real map.
  const maxZoom = () => Math.max(8, 5 / fitPpm);

  const toWorld = (sx, sy, out) => {
    out.x = view.cx + (sx - cw / 2) / view.ppm;
    out.z = view.cz + (sy - ch / 2) / view.ppm;
    return out;
  };
  const toScreen = (x, z, out) => {
    out.x = cw / 2 + (x - view.cx) * view.ppm;
    out.y = ch / 2 + (z - view.cz) * view.ppm;
    return out;
  };
  const tmpW = { x: 0, z: 0 }, tmpS = { x: 0, y: 0 };

  function clampView() {
    if (crop) {
      view.cx = Math.max(crop.x0, Math.min(crop.x1, view.cx));
      view.cz = Math.max(crop.z0, Math.min(crop.z1, view.cz));
      return;
    }
    const lim = (city.mapHalf || city.size * 1.6) * 0.95;
    view.cx = Math.max(-lim, Math.min(lim, view.cx));
    view.cz = Math.max(-lim, Math.min(lim, view.cz));
  }

  function setZoom(z, ax, ay) {
    // Zoom keeping the world point under screen (ax, ay) fixed.
    toWorld(ax, ay, tmpW);
    const wx = tmpW.x, wz = tmpW.z;
    view.zoom = Math.max(0.6, Math.min(maxZoom(), z));
    view.ppm = fitPpm * view.zoom;
    view.cx = wx - (ax - cw / 2) / view.ppm;
    view.cz = wz - (ay - ch / 2) / view.ppm;
    clampView();
  }

  // Road strips as vector lines (only the ones in view).
  function drawRoads() {
    const nodes = city.nodes, edges = city.edges;
    if (!nodes || !edges) return;
    const mx = 40 / view.ppm;
    toWorld(0, 0, tmpW);
    const wx0 = tmpW.x - mx, wz0 = tmpW.z - mx;
    toWorld(cw, ch, tmpW);
    const wx1 = tmpW.x + mx, wz1 = tmpW.z + mx;
    g.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) {
      g.strokeStyle = pass ? COL.avenue : COL.road;
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        if (!!e.avenue !== (pass === 1)) continue;
        const a = nodes[e.a], b = nodes[e.b];
        if ((a.x < wx0 && b.x < wx0) || (a.x > wx1 && b.x > wx1) || (a.z < wz0 && b.z < wz0) || (a.z > wz1 && b.z > wz1)) continue;
        g.lineWidth = Math.max(1.5, (e.width || 8) * view.ppm);
        g.beginPath();
        toScreen(a.x, a.z, tmpS); g.moveTo(tmpS.x, tmpS.y);
        toScreen(b.x, b.z, tmpS); g.lineTo(tmpS.x, tmpS.y);
        g.stroke();
        stats.roads++;
      }
    }
  }

  // The route still ahead: a blue line with white chevrons every 64 px.
  function drawRoute() {
    stats.routePts = 0;
    const info = routeInfo ? routeInfo() : null;
    const r = info && info.route;
    if (!r || !r.ok || r.n < 2) return;
    const i0 = Math.max(0, Math.min(r.n - 2, info.seg | 0));
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.beginPath();
    for (let i = i0; i < r.n; i++) {
      toScreen(r.x[i], r.z[i], tmpS);
      if (i === i0) g.moveTo(tmpS.x, tmpS.y); else g.lineTo(tmpS.x, tmpS.y);
    }
    const w = Math.max(5, Math.min(12, 4 * view.ppm));
    g.strokeStyle = ROUTE_EDGE;
    g.lineWidth = w + 4;
    g.stroke();
    g.strokeStyle = ROUTE_COLOR;
    g.lineWidth = w;
    g.stroke();
    stats.routePts = r.n - i0;
    // Chevrons along the line, pointing the way.
    const gap = 64, cs = Math.max(3.5, w * 0.55);
    let carry = gap / 2;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 2.2;
    toScreen(r.x[i0], r.z[i0], tmpS);
    let px = tmpS.x, py = tmpS.y;
    g.beginPath();
    for (let i = i0 + 1; i < r.n; i++) {
      toScreen(r.x[i], r.z[i], tmpS);
      const dx = tmpS.x - px, dy = tmpS.y - py, L = Math.hypot(dx, dy);
      if (L > 0.01) {
        const ux = dx / L, uy = dy / L;
        let t = carry;
        while (t < L) {
          const x = px + ux * t, y = py + uy * t;
          if (x > -20 && y > -20 && x < cw + 20 && y < ch + 20) {
            g.moveTo(x - ux * cs - uy * cs, y - uy * cs + ux * cs);
            g.lineTo(x, y);
            g.lineTo(x - ux * cs + uy * cs, y - uy * cs - ux * cs);
          }
          t += gap;
        }
        carry = t - L;
      }
      px = tmpS.x; py = tmpS.y;
    }
    g.stroke();
    // The end of the line: where the GPS leads (a mission step has no pin of its own here).
    toScreen(r.x[r.n - 1], r.z[r.n - 1], tmpS);
    g.fillStyle = ROUTE_COLOR;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(tmpS.x, tmpS.y, Math.max(7, w * 0.9), 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }

  // Street names along their roads, biggest roads first, never overlapping;
  // a name shows once its stretch is long enough on screen to hold it.
  function drawStreetNames(px, py) {
    stats.labels = 0;
    nBox = 0;
    // The player's marker (halo, arrow and the YOU label under it) and
    // the map's own buttons and panels are taken first.
    boxPut(px - 28, py - 28, px + 28, py + 46);
    if (!city.nodes || !city.edges) return;
    if (!runs) runs = buildStreetRuns(city);
    if (!runs.length || view.ppm < 0.035) return;
    g.font = '700 14px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    // The map's own buttons and panels are taken first: no name under them.
    let reserved = 1;
    const cr = canvas.getBoundingClientRect();
    for (const b of UI_PANELS) {
      if (!b || b.hidden || reserved >= 9) continue;
      const r = b.getBoundingClientRect();
      if (!(r.width > 0)) continue;
      boxPut(r.left - cr.left - 4, r.top - cr.top - 4, r.right - cr.left + 4, r.bottom - cr.top + 4);
      reserved++;
    }
    // The story's district numbers ("Ocean Drive 64") go before the street names.
    reserved += turfLabels();
    g.font = '700 14px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let placed = 0;
    // Two passes: names whose slot lies near the player first (the
    // streets the player is on and about to cross), then the rest.
    for (let pass = 0; pass < 2; pass++) for (let k = 0; k < runs.length && placed < MAX_LABELS; k++) {
      const rn = runs[k];
      const L = rn.len * view.ppm;
      let w = textW.get(rn.short);
      if (w === undefined) { w = g.measureText(rn.short).width; textW.set(rn.short, w); }
      if (L < w + 24) continue;
      toScreen(rn.x0, rn.z0, tmpS);
      const sx0 = tmpS.x, sy0 = tmpS.y;
      toScreen(rn.x1, rn.z1, tmpS);
      const sx1 = tmpS.x, sy1 = tmpS.y;
      if ((sx0 < 0 && sx1 < 0) || (sx0 > cw && sx1 > cw) || (sy0 < 0 && sy1 < 0) || (sy0 > ch && sy1 > ch)) continue;
      let ang = Math.atan2(sy1 - sy0, sx1 - sx0);
      if (ang > Math.PI / 2) ang -= Math.PI; else if (ang < -Math.PI / 2) ang += Math.PI;
      const ca = Math.abs(Math.cos(ang)), sa = Math.abs(Math.sin(ang));
      const hw = w / 2 + 3, hh = 8;
      const ex = ca * hw + sa * hh, ey = sa * hw + ca * hh;
      const count = Math.max(1, Math.min(4, Math.floor(L / (w * 5 + 200))));
      for (let j = 0; j < count && placed < MAX_LABELS; j++) {
        // The slot's middle first, then a little either side, until one is free.
        let x = 0, y = 0, free = false;
        for (let c = 0; c < SLOT_TRY.length && !free; c++) {
          const t = (j + 0.5 + SLOT_TRY[c]) / count;
          x = sx0 + (sx1 - sx0) * t; y = sy0 + (sy1 - sy0) * t;
          if (x < ex || y < ey || x > cw - ex || y > ch - ey) continue; // inside the screen
          // (Pass 0: near the player only; pass 1: the others.)
          const near = Math.abs(x - px) < NEAR_PX && Math.abs(y - py) < NEAR_PX;
          if (near !== (pass === 0)) continue;
          free = !boxHit(x - ex, y - ey, x + ex, y + ey);
        }
        if (!free) continue;
        // The same name close by already (a divided road's other half): once is enough.
        let twin = false;
        for (let q = 0; q < placed && !twin; q++) {
          if (placedRun[q] !== rn.short) continue;
          const o = (q + reserved) * 4;
          twin = Math.abs((runBoxes[o] + runBoxes[o + 2]) / 2 - x) < 170 && Math.abs((runBoxes[o + 1] + runBoxes[o + 3]) / 2 - y) < 170;
        }
        if (twin) continue;
        placedRun[placed] = rn.short;
        boxPut(x - ex, y - ey, x + ex, y + ey);
        placed++;
        g.save();
        g.translate(x, y);
        g.rotate(ang);
        g.lineWidth = 3.5;
        g.strokeStyle = 'rgba(14, 22, 28, 0.92)';
        g.strokeText(rn.short, 0, 0);
        g.fillStyle = rn.rank >= 3 ? '#fff3c4' : '#f2f2ee';
        g.fillText(rn.short, 0, 0);
        g.restore();
      }
    }
    stats.labels = placed;
  }

  // One number per turf district at its label point, in a plate of its tint. Returns the boxes placed.
  function turfLabels() {
    stats.turfLabels = 0;
    const tf = st.turf;
    if (!tf || !tf.labels) return 0;
    g.font = '800 15px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    let n = 0;
    for (let i = 0; i < tf.labels.length; i++) {
      const L = tf.labels[i];
      if (!L.text) continue;
      toScreen(L.x, L.z, tmpS);
      const x = tmpS.x, y = tmpS.y;
      if (x < 0 || y < 0 || x > cw || y > ch) continue;
      let w = textW.get(L.text);
      if (w === undefined) { w = g.measureText(L.text).width; textW.set(L.text, w); }
      const hw = w / 2 + 10;
      if (boxHit(x - hw, y - 13, x + hw, y + 13) || !boxPut(x - hw, y - 13, x + hw, y + 13)) continue;
      n++;
      g.fillStyle = 'rgba(20, 12, 30, 0.82)';
      g.beginPath();
      if (g.roundRect) g.roundRect(x - hw, y - 12, hw * 2, 24, 12); else g.rect(x - hw, y - 12, hw * 2, 24);
      g.fill();
      g.lineWidth = 2.5;
      g.strokeStyle = L.color || '#ffffff';
      g.stroke();
      g.fillStyle = '#ffffff';
      g.fillText(L.text, x, y + 1);
    }
    stats.turfLabels = n;
    return n;
  }
  function paintTurf() {
    const line = st && st.turf ? st.turf.line : '';
    if (turfEl.textContent !== line) turfEl.textContent = line;
    turfEl.hidden = !line;
    el.classList.toggle('rw-map-hasturf', !!line);
  }

  // An event or place name under its icon (the 600 12px font is set):
  // placed unless it overlaps a label already placed or the player.
  const textW6 = new Map(); // label -> width at the event font
  function placeEvent(label, x, y) {
    let w = textW6.get(label);
    if (w === undefined) { w = g.measureText(label).width; textW6.set(label, w); }
    if (labelFits(x, y, w / 2 + 2)) { stats.events++; return true; }
    stats.eventsHidden++;
    return false;
  }

  // The destination line: "Coral Motors: 1.2 mi, 4 min". Without a destination the hint shows in its place.
  function paintRouteInfo() {
    const info = routeInfo ? routeInfo() : null;
    const r = info && info.route;
    if (!r || !r.ok) {
      // No road route (off the map's roads, or no router): the straight distance to the pin.
      if (waypoint && !routeInfo) {
        routeEl.textContent = destinationText(sel && sel.dest ? sel.name : '', Math.hypot(waypoint.x - st.x, waypoint.z - st.z), '');
        routeEl.hidden = false;
        return;
      }
      routeEl.hidden = true;
      return;
    }
    const left = Math.max(0, info.remaining !== undefined ? info.remaining : r.length);
    const eta = info.eta !== undefined ? info.eta : r.time;
    routeEl.textContent = destinationText(info.label, left, formatEta(eta), r.partial);
    routeEl.hidden = false;
  }

  // A store's name under its pin: bold white on a dark rounded plate (the label box list keeps other names off it).
  function storePlate(name, x, y) {
    g.font = '700 15px system-ui, sans-serif';
    let w = textW6.get('\u0001' + name);
    if (w === undefined) { w = g.measureText(name).width; textW6.set('\u0001' + name, w); }
    const hw = w / 2 + 7;
    // Under the player's marker (box 0: the ring, arrow and YOU): the plate goes above its pin instead.
    if (nBox > 0 && x - hw < runBoxes[2] && x + hw > runBoxes[0] && y < runBoxes[3] && y + 22 > runBoxes[1]) y -= 2 * 13 + 30;
    boxPut(x - hw, y, x + hw, y + 22);
    stats.events++;
    g.fillStyle = 'rgba(13, 17, 24, 0.88)';
    g.beginPath();
    if (g.roundRect) g.roundRect(x - hw, y, hw * 2, 22, 8); else g.rect(x - hw, y, hw * 2, 22);
    g.fill();
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'top';
    g.fillText(name, x, y + 3);
    g.font = '600 14px system-ui, sans-serif';
  }

  // ---- the pin card ----
  const pinHit = { list: -1, index: -1 };
  const pinLists = [null, null, null];
  const storeOk = (m, l) => l === 0 && m.type === 'shop';
  const pinOk = (m, l) => l === 2 || (l === 0 && m.type !== 'explore-ring' && m.type !== 'checkpoint' && (!!ACT_STYLE[m.type] || isExplore(m.type)));
  const placeOk = (m, l) => l === 1;
  function paintCard() {
    card.hidden = !sel;
    paintLegend();
    if (!sel) return;
    cardDot.innerHTML = uiIcon(sel.icon || 'target');
    cardDot.style.color = sel.color || '';
    cardName.textContent = sel.name;
    const far = formatDistance(Math.hypot(sel.x - st.x, sel.z - st.z));
    cardSub.textContent = sel.dest ? far + ' \u00b7 GPS on' : (sel.kind ? sel.kind + ' \u00b7 ' : '') + far;
    cardGoText.textContent = sel.dest ? 'CLEAR GPS' : 'SET GPS';
    cardGo.classList.toggle('rw-ui-primary', !sel.dest);
    cardGo.setAttribute('aria-label', sel.dest ? 'Clear the GPS destination' : 'Set the GPS to ' + sel.name + ', ' + far);
    cardGo.dataset.role = sel.dest ? 'map-cleargps' : 'map-setgps';
    cardTp.hidden = !devOn();
    card.classList.toggle('rw-map-card-dev', !cardTp.hidden);
  }
  function goTeleport() {
    if (!sel || !devOn()) return;
    const x = sel.x, z = sel.z;
    const msg = teleport.go(x, z);
    if (msg) { showToast(msg); return; }
    // Landed on the bare GPS pin: the trip is over.
    if (waypoint && waypoint.x === x && waypoint.z === z) clearWaypoint(false);
    sel = null;
    close();
  }
  function select(pin) {
    sel = pin;
    paintCard();
    schedule();
  }
  // SET GPS on the card (or CLEAR GPS when the card shows the destination).
  function setGps() {
    if (!sel) return;
    if (sel.dest) { clearWaypoint(true); return; }
    waypoint = { x: sel.x, z: sel.z };
    sel.dest = true;
    if (onWaypoint) onWaypoint({ x: sel.x, z: sel.z, label: sel.name });
    showToast('GPS set: ' + sel.name);
    paintRouteInfo();
    paintCard();
    schedule();
  }
  // Both the player and (x, z) in view, zoomed out as far as that needs.
  function frame(x, z) {
    const dx = Math.abs(x - st.x) + 160, dz = Math.abs(z - st.z) + 160;
    const ppm = Math.min((cw - 160) / dx, (ch - 190) / dz);
    view.zoom = Math.max(crop ? 1 : 0.6, Math.min(view.zoom, ppm / fitPpm));
    view.ppm = fitPpm * view.zoom;
    view.cx = (x + st.x) / 2;
    view.cz = (z + st.z) / 2;
    clampView();
    schedule();
  }
  const edge = { off: false, x: 0, y: 0, angle: 0 };

  function render() {
    dirty = false;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = COL.sea;
    g.fillRect(0, 0, cw, ch);
    const k = view.ppm / mapRenderer.scale;
    toScreen(-mapRenderer.half, -mapRenderer.half, tmpS);
    g.imageSmoothingQuality = 'high';
    g.drawImage(mapRenderer.canvas, tmpS.x, tmpS.y, mapRenderer.size * k, mapRenderer.size * k);
    // The story's district tint (systems/turf.js), smoothed over the map.
    const tf = st.turf;
    if (tf && tf.canvas) {
      toScreen(tf.x0, tf.z0, tmpS);
      const tx = tmpS.x, ty = tmpS.y;
      toScreen(tf.x1, tf.z1, tmpS);
      g.imageSmoothingEnabled = true;
      g.drawImage(tf.canvas, tx, ty, tmpS.x - tx, tmpS.y - ty);
    }
    // Zoomed past the raster: the roads again as sharp lines.
    stats.roads = 0;
    if (view.ppm > mapRenderer.scale * 1.3) drawRoads();
    // Other regions dimmed: only this region's box is in full color.
    if (crop) {
      toScreen(crop.x0, crop.z0, tmpS);
      const x0 = tmpS.x, y0 = tmpS.y;
      toScreen(crop.x1, crop.z1, tmpS);
      const x1 = tmpS.x, y1 = tmpS.y;
      g.fillStyle = 'rgba(6, 12, 16, 0.55)';
      if (y0 > 0) g.fillRect(0, 0, cw, y0);
      if (y1 < ch) g.fillRect(0, y1, cw, ch - y1);
      if (x0 > 0) g.fillRect(0, Math.max(0, y0), x0, Math.min(ch, y1) - Math.max(0, y0));
      if (x1 < cw) g.fillRect(x1, Math.max(0, y0), cw - x1, Math.min(ch, y1) - Math.max(0, y0));
    }
    toScreen(st.x, st.z, tmpS);
    drawStreetNames(tmpS.x, tmpS.y);
    drawRoute();
    stats.events = 0;
    stats.eventsHidden = 0;

    // POIs.
    const iconS = 13;
    g.font = '600 14px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'top';
    // Real places: icons always, names in list order unless one would
    // overlap a name already placed (zoom in to see the rest).
    const lms = city.mapLandmarks;
    if (lms) {
      // (Room for every landmark and event name after the streets'.)
      const need = (MAX_LABELS + 10 + lms.length + EVENT_LABELS) * 4;
      if (runBoxes.length < need) { const nb = new Float32Array(need); nb.set(runBoxes); runBoxes = nb; }
      g.font = '700 14px system-ui, sans-serif';
      for (let i = 0; i < lms.length; i++) {
        const lm = lms[i];
        toScreen(lm.x, lm.z, tmpS);
        if (tmpS.x < -80 || tmpS.y < -40 || tmpS.x > cw + 80 || tmpS.y > ch + 40) continue;
        g.save();
        g.translate(tmpS.x, tmpS.y - iconS * 0.9);
        drawIcon(g, 'landmark', POI_STYLE.landmark.color, iconS * 0.8);
        g.restore();
        let w = textW.get(lm.name);
        if (w === undefined) { w = g.measureText(lm.name).width; textW.set(lm.name, w); }
        if (!labelFits(tmpS.x, tmpS.y + 1, w / 2 + 2)) continue;
        g.lineWidth = 3.5;
        g.strokeStyle = 'rgba(14, 26, 32, 0.9)';
        g.fillStyle = '#fff6d6';
        g.lineJoin = 'round';
        g.strokeText(lm.name, tmpS.x, tmpS.y + 2);
        g.fillText(lm.name, tmpS.x, tmpS.y + 2);
      }
      g.font = '600 14px system-ui, sans-serif';
    }
    // Fixed places (garages, marinas, races): names after the landmarks'.
    g.font = '600 14px system-ui, sans-serif';
    for (const p of city.pois || []) {
      toScreen(p.x, p.z, tmpS);
      if (tmpS.x < -40 || tmpS.y < -40 || tmpS.x > cw + 40 || tmpS.y > ch + 40) continue;
      g.save();
      g.translate(tmpS.x, tmpS.y);
      drawIcon(g, p.type, (POI_STYLE[p.type] || POI_STYLE.race).color, iconS);
      g.restore();
      if (p.label && placeEvent(p.label, tmpS.x, tmpS.y + iconS + 3)) {
        g.lineWidth = 3.5;
        g.strokeStyle = 'rgba(14, 26, 32, 0.9)';
        g.fillStyle = COL.text;
        g.lineJoin = 'round';
        g.strokeText(p.label, tmpS.x, tmpS.y + iconS + 3);
        g.fillText(p.label, tmpS.x, tmpS.y + iconS + 3);
      }
    }
    // Activity markers (live list owned by the game).
    const marks = st.markers;
    if (marks) {
      // Shop pins that would overlap are one pin until zoomed in (core/pinmerge.js).
      stats.shopsMerged = mergePins(marks, 'shop', view.ppm, SHOP_MERGE_PX, pinMerge);
      for (let i = 0; i < marks.length; i++) {
        const m = marks[i];
        const group = i < pinMerge.cap ? pinMerge.count[i] : 1;
        if (group === 0) continue; // drawn by the first pin of its group
        if (group > 1) toScreen(pinMerge.x[i], pinMerge.z[i], tmpS);
        else toScreen(m.x, m.z, tmpS);
        if (tmpS.x < -40 || tmpS.y < -40 || tmpS.x > cw + 40 || tmpS.y > ch + 40) continue;
        const style = ACT_STYLE[m.type];
        const ex = isExplore(m.type);
        g.save();
        g.translate(tmpS.x, tmpS.y);
        if (m.dim === true) g.globalAlpha = DIM_PIN_ALPHA;
        if (isStory(m.type)) drawFace(g, m, iconS);
        else if (ex) drawExplore(g, m, iconS, m.r > 0 ? m.r * view.ppm : 0);
        else if (style) drawIcon(g, m.type, m.color || style.color, iconS);
        else { // checkpoints and anything else: a small dot
          g.fillStyle = m.color || '#ffffff';
          g.strokeStyle = '#1a120d';
          g.lineWidth = 2;
          g.beginPath();
          g.arc(0, 0, 5, 0, Math.PI * 2);
          g.stroke(); g.fill();
        }
        g.restore();
        if (group > 1) {
          storePlate(GROUP_NAMES[group] || GROUP_NAMES[0], tmpS.x, tmpS.y + iconS + 4);
          continue;
        }
        // A store is always named, on a dark plate, so it reads at any zoom.
        if (m.type === 'shop') {
          if (m.label) storePlate(m.label, tmpS.x, tmpS.y + iconS + 4);
          continue;
        }
        if ((style || (ex && m.type !== 'explore-ring')) && m.label && m.label !== '?' && (view.zoom >= LABEL_ZOOM || m.type === 'story-next') && placeEvent(m.label, tmpS.x, tmpS.y + iconS + 3)) {
          g.lineWidth = 3.5;
          g.strokeStyle = 'rgba(14, 26, 32, 0.9)';
          g.fillStyle = COL.text;
          g.lineJoin = 'round';
          g.strokeText(m.label, tmpS.x, tmpS.y + iconS + 3);
          g.fillText(m.label, tmpS.x, tmpS.y + iconS + 3);
        }
      }
    }
    if (waypoint) {
      toScreen(waypoint.x, waypoint.z, tmpS);
      drawPin(g, tmpS.x, tmpS.y, 18);
    }
    toScreen(st.x, st.z, tmpS);
    const px = tmpS.x, py = tmpS.y;
    // The current objective (race checkpoint) or the waypoint: a bold ring,
    // a "GO" label and a dashed line from the player, so the way is obvious.
    let goal = null;
    if (marks) for (let i = 0; i < marks.length; i++) if (marks[i].type === 'checkpoint') goal = marks[i];
    if (!goal && waypoint) goal = waypoint;
    if (goal) {
      toScreen(goal.x, goal.z, tmpS);
      g.save();
      if (!stats.routePts) { // no road route: the straight line
        g.setLineDash([8, 7]);
        g.strokeStyle = '#ffd34d';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(tmpS.x, tmpS.y);
        g.stroke();
        g.setLineDash([]);
      }
      g.fillStyle = 'rgba(255, 211, 77, 0.28)';
      g.strokeStyle = '#ffd34d';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(tmpS.x, tmpS.y, 17, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.font = '800 14px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'bottom';
      g.lineWidth = 4;
      g.strokeStyle = 'rgba(14, 26, 32, 0.95)';
      g.fillStyle = '#ffd34d';
      g.strokeText('GO HERE', tmpS.x, tmpS.y - 22);
      g.fillText('GO HERE', tmpS.x, tmpS.y - 22);
      g.restore();
    }
    // The pin whose card is open: a white ring round it.
    if (sel && !sel.dest) {
      toScreen(sel.x, sel.z, tmpS);
      g.save();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(tmpS.x, tmpS.y, 20, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
    // Scrolled away from the player: a pointer on the edge of the view says where they are.
    edgePointer(px, py, cw, ch, 44, edge);
    if (edge.off) {
      g.save();
      g.fillStyle = 'rgba(13, 17, 24, 0.92)';
      g.strokeStyle = PLAYER_COLOR;
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(edge.x, edge.y, 22, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.restore();
      drawArrow(g, edge.x, edge.y, edge.angle + Math.PI / 2, 12);
    }
    // Which way you face: a soft beam ahead of the arrow.
    g.save();
    g.translate(px, py);
    g.rotate(st.heading);
    g.fillStyle = 'rgba(95, 224, 255, 0.3)';
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, 58, -0.42, 0.42);
    g.closePath();
    g.fill();
    g.restore();
    // You: a big cyan halo, the arrow and a label, unlike every other icon.
    g.save();
    g.fillStyle = 'rgba(80, 220, 255, 0.28)';
    g.strokeStyle = '#ffffff';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(px, py, 24, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.restore();
    drawArrow(g, px, py, st.heading + Math.PI / 2, 18);
    g.save();
    g.font = '800 14px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'top';
    g.lineWidth = 4;
    g.strokeStyle = 'rgba(14, 26, 32, 0.95)';
    g.fillStyle = '#7fe8ff';
    g.strokeText('YOU', px, py + 28);
    g.fillText('YOU', px, py + 28);
    g.restore();
  }

  function schedule() {
    if (dirty || !opened) return;
    dirty = true;
    requestAnimationFrame(() => { if (opened) render(); else dirty = false; });
  }

  function tap(sx, sy) {
    if (travelPanel) { closeSheet(); return; }
    if (waypoint) {
      toScreen(waypoint.x, waypoint.z, tmpS);
      if (Math.hypot(sx - tmpS.x, sy - (tmpS.y - 14)) < 30 || Math.hypot(sx - tmpS.x, sy - tmpS.y) < 30) {
        clearWaypoint(false);
        return;
      }
    }
    toWorld(sx, sy, tmpW);
    // A tap on a pin (a store, a place, a landmark, a race start): its card, with SET GPS.
    pinLists[0] = st.markers;
    pinLists[1] = city.pois;
    pinLists[2] = city.mapLandmarks;
    // Stores take a wide tap; any other pin a tap on its icon (a tap beside a pin still drops the GPS pin there).
    const m = pinAt(pinLists, tmpW.x, tmpW.z, STORE_TAP_PX / view.ppm, storeOk, pinHit)
      || pinAt(pinLists, tmpW.x, tmpW.z, PIN_TAP_PX / view.ppm, pinOk, pinHit)
      || pinAt(pinLists, tmpW.x, tmpW.z, PLACE_TAP_PX / view.ppm, placeOk, pinHit);
    if (m) {
      const l = pinHit.list;
      const style = l === 0 ? ACT_STYLE[m.type] : l === 1 ? (POI_STYLE[m.type] || POI_STYLE.race) : POI_STYLE.landmark;
      const kind = l === 0 && m.type === 'shop' ? (STORE_SELLS[m.shop] || 'Store') : l === 0 && isExplore(m.type) ? EXPLORE_TYPES[m.type] : style ? style.name : '';
      const label = l === 2 ? m.name : m.label && m.label !== '?' ? m.label : '';
      select({ x: m.x, z: m.z, name: label || kind || 'Place', kind: label ? kind : '', icon: l === 0 && m.type === 'shop' ? (STORE_ICON[m.shop] || 'store') : 'target', color: m.color || (style ? style.color : ''), dest: false });
      return;
    }
    // Anywhere else: the GPS pin drops right there.
    waypoint = { x: tmpW.x, z: tmpW.z };
    if (onWaypoint) onWaypoint({ x: waypoint.x, z: waypoint.z, label: '' });
    // No card for a bare pin: it would cover map the next tap may want. The top line names the trip.
    // With the developer teleport on, the pin's card is up for its TELEPORT button.
    sel = devOn() ? { x: waypoint.x, z: waypoint.z, name: 'Your GPS pin', kind: '', icon: 'target', color: '', dest: true } : null;
    showToast(sel ? 'GPS pin set. TELEPORT to go there' : 'GPS pin set. Tap the pin to clear it');
    paintRouteInfo();
    paintCard();
    schedule();
  }
  function clearWaypoint(say) {
    const had = !!waypoint;
    waypoint = null;
    if (onWaypoint) onWaypoint(null);
    if (say && had) showToast('GPS cleared');
    if (sel && sel.dest) sel = null;
    paintRouteInfo();
    paintCard();
    schedule();
  }
  let pressTimer = 0;
  const stopPress = () => { if (pressTimer) { clearTimeout(pressTimer); pressTimer = 0; } };
  let toastTimer = 0;
  function showToast(text, ms = 2200) {
    toast.textContent = text;
    toast.style.opacity = text ? '1' : '0';
    clearTimeout(toastTimer);
    if (text) toastTimer = setTimeout(() => { toast.style.opacity = '0'; }, ms);
  }

  const localPos = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  function startGesture() {
    const pts = [...pointers.values()];
    if (pts.length === 2) {
      gesture = {
        dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1,
        zoom: view.zoom, moved: true,
      };
    } else if (pts.length === 1) {
      gesture = { sx: pts[0].x, sy: pts[0].y, cx: view.cx, cz: view.cz, t: performance.now(), moved: false };
    } else gesture = null;
  }
  // Hold one finger still: the destination is cleared (and the lift is no tap).
  function armPress() {
    stopPress();
    if (pointers.size !== 1 || !gesture || gesture.moved) return;
    const gs = gesture;
    pressTimer = setTimeout(() => {
      pressTimer = 0;
      if (gesture !== gs || gs.moved || pointers.size !== 1) return;
      gs.moved = true;
      clearWaypoint(true);
    }, LONG_PRESS_MS);
  }
  canvas.addEventListener('pointerdown', (e) => {
    try { canvas.setPointerCapture(e.pointerId); } catch { /* a synthetic or ended pointer */ }
    pointers.set(e.pointerId, localPos(e));
    startGesture();
    armPress();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId) || !gesture) return;
    const p = localPos(e);
    pointers.set(e.pointerId, p);
    const pts = [...pointers.values()];
    if (pts.length >= 2 && gesture.dist) {
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      setZoom(gesture.zoom * (d / gesture.dist), (pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
      schedule();
    } else if (pts.length === 1 && gesture.sx !== undefined) {
      const dx = p.x - gesture.sx, dy = p.y - gesture.sy;
      if (!gesture.moved && Math.hypot(dx, dy) > 10) { gesture.moved = true; stopPress(); }
      if (gesture.moved) {
        view.cx = gesture.cx - dx / view.ppm;
        view.cz = gesture.cz - dy / view.ppm;
        clampView();
        schedule();
      }
    }
  });
  function endPointer(e, canceled) {
    if (!pointers.has(e.pointerId)) return;
    const p = pointers.get(e.pointerId);
    const still = !canceled && pointers.size === 1 && gesture && !gesture.moved;
    const held = still ? performance.now() - gesture.t : 0;
    const wasTap = still && held < LONG_PRESS_MS;
    // A busy frame can hold the timer back: a still finger lifted late is the long press too.
    if (still && !wasTap && pressTimer) { gesture.moved = true; clearWaypoint(true); }
    stopPress();
    pointers.delete(e.pointerId);
    if (wasTap) tap(p.x, p.y);
    startGesture();
    if (gesture) gesture.moved = true; // remaining finger after pinch must not tap
  }
  canvas.addEventListener('pointerup', (e) => endPointer(e, false));
  canvas.addEventListener('pointercancel', (e) => endPointer(e, true));
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = localPos(e);
    setZoom(view.zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2), p.x, p.y);
    schedule();
  }, { passive: false });

  function close() {
    if (!opened) return;
    opened = false;
    closeSheet();
    el.classList.remove('rw-map-open');
    pointers.clear();
    gesture = null;
    toast.style.opacity = '0';
    stopPress();
    if (onClose) onClose();
  }
  window.addEventListener('resize', () => { if (opened) { resize(); schedule(); } });

  return {
    open(state) {
      st = { x: state.x, z: state.z, heading: state.heading, markers: state.markers || null, turf: state.turf || null };
      paintTurf();
      waypoint = state.waypoint ? { x: state.waypoint.x, z: state.waypoint.z } : null;
      if (state.northUp !== undefined) { north = !!state.northUp; paintNorth(); }
      buildLegend();
      sel = null;
      el.classList.add('rw-map-open');
      opened = true;
      view.zoom = 1;
      resize();
      // The key is up the first time the map is opened (state.legend, systems/mapui.js), then only when asked for.
      if (!legendSet) legendOn = state.legend === true;
      paintLegend();
      if (crop) {
        // A real map opens round the player at street-name scale (zoom out for the whole region).
        view.zoom = Math.max(1, Math.min(maxZoom(), STREET_PX_PER_M / fitPpm));
        view.cx = st.x;
        view.cz = st.z;
        // With a destination: both the player and it in view (zoomed out as needed).
        const info = routeInfo ? routeInfo() : null;
        const dest = waypoint || (info && info.route && info.route.ok ? { x: info.route.destX, z: info.route.destZ } : null);
        if (dest) {
          const dx = Math.abs(dest.x - st.x) + 160, dz = Math.abs(dest.z - st.z) + 160;
          const ppm = Math.min((cw - 160) / dx, (ch - 190) / dz);
          view.zoom = Math.max(1, Math.min(view.zoom, ppm / fitPpm));
          view.cx = (dest.x + st.x) / 2;
          view.cz = (dest.z + st.z) / 2;
        }
        view.ppm = fitPpm * view.zoom;
        clampView();
      } else {
        view.cx = 0;
        view.cz = 0;
      }
      // With a destination its card is up, so CLEAR GPS is one tap away.
      if (waypoint) {
        const info = routeInfo ? routeInfo() : null;
        sel = { x: waypoint.x, z: waypoint.z, name: info && info.label && info.label !== 'Waypoint' ? info.label : 'Your GPS pin', kind: '', icon: 'target', color: '', dest: true };
      }
      paintRouteInfo();
      paintCard();
      if (!waypoint) showToast(MAP_HINT, 4500);
      render();
    },
    close,
    isOpen: () => opened,
    // The destination was cleared or changed outside the map (arrival).
    setWaypoint(p) { waypoint = p ? { x: p.x, z: p.z } : null; if (sel && sel.dest) sel = null; paintRouteInfo(); paintCard(); schedule(); },
    // Redraw (the route changed while open).
    refresh() { paintTurf(); paintRouteInfo(); schedule(); },
    // Zoom to a level (1 = fit) round the view center; tests and the zoom buttons.
    setZoom(z) { setZoom(z, cw / 2, ch / 2); schedule(); },
    centerOn(x, z) { view.cx = x; view.cz = z; clampView(); schedule(); },
    // What the last frame drew (tests): street names, route points, vector roads.
    getStats: () => ({ turfLabels: stats.turfLabels, labels: stats.labels, routePts: stats.routePts, roads: stats.roads, events: stats.events, eventsHidden: stats.eventsHidden, shopsMerged: stats.shopsMerged }),
    renderNow: () => { if (opened) render(); },
    // Read-only view info, handy for tests.
    getView: () => ({ cx: view.cx, cz: view.cz, ppm: view.ppm, zoom: view.zoom, width: cw, height: ch }),
  };
}
