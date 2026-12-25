// Connects the minimap and the full-screen map to the game: feeds them
// the player's position and blips, and handles the waypoint.
import { createMapRenderer, createMinimap, createFullMap } from '../ui/minimap.js';
import { storyTalking } from './tutorial.js';
import { formatDistance } from '../core/units.js';
import { devUnlocked } from '../core/devtools.js';
import { canChooseMap } from '../core/travel.js';

const ZOOM = { foot: 110, car: 190, boat: 260, plane: 620, heli: 420 };
const BLIP_COLORS = { car: '#f4efe6', boat: '#7fd3e6', plane: '#ffd166', heli: '#ffd166', tank: '#c9b98a' };
// The one-time line that says where the stores are, shown after this many steps of play.
export const STORE_HINT = 'Stores: pause, STORES, then ROUTE';
const STORE_HINT_AFTER = 45 * 60;
// The one-time line that points to the nearest boats, aircraft or tank
// (D 2026-12-10: "I don't see any helicopter anywhere"), a little after the
// store line; never while wanted, in a mission or already in a craft.
const CRAFT_HINT_AFTER = 100 * 60;
const CRAFT_WHAT = { marina: 'Boats', helipad: 'A helicopter', seaplane: 'A seaplane', airfield: 'Planes', backlot: 'A tank', depot: 'Tanks' };
const DIRS = ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast'];
// The line for a player at (x, z): the nearest craft place, how far and
// which way, or '' when the map has none. Pure.
export function craftHint(city, x, z) {
  let best = null, bd = Infinity;
  for (const p of (city && city.pois) || []) {
    if (!CRAFT_WHAT[p.type]) continue;
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < bd) { bd = d; best = p; }
  }
  if (!best) return '';
  const a = Math.atan2(best.z - z, best.x - x); // x east, z south
  const dir = DIRS[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
  const where = best.label ? ' at ' + best.label : '';
  return CRAFT_WHAT[best.type] + where + ', ' + formatDistance(bd) + ' ' + dir + '. More boats and aircraft on the map.';
}
const LAYER_REACH = 1.5; // minimap: a layer marker shows within this many zoom radii

// While wanted, every police unit on the chase is a blip that flashes red
// and blue (three times a second, by game time), however far it is: the
// minimap pins a far one to its rim, so the player sees where the chase
// comes from (docs/PLAYTEST.md 7; the owner: "Police don't chase u").
export const COP_RED = '#ff3b30', COP_BLUE = '#3a7bff';
export const COP_BLIPS_MAX = 8;
const COP_ROLES = { chase: true, block: true, out: true, blockOut: true, stage: true };
/**
 * Fills blips[n...] with the chasing police cars; returns the new count.
 * steady (Reduce motion): no flashing, all red. No allocation.
 */
export function copBlips(cars, blips, n, time, steady) {
  if (!cars) return n;
  const flash = !steady && (Math.floor((time || 0) * 3) & 1) === 1;
  let made = 0;
  for (let i = 0; i < cars.length && n < blips.length && made < COP_BLIPS_MAX; i++) {
    const v = cars[i];
    if (!v || v.removed || v.wrecked || COP_ROLES[v.role] !== true) continue;
    const b = blips[n++];
    b.x = v.x; b.z = v.z; b.type = 'police';
    b.color = !steady && (flash ? made % 2 === 0 : made % 2 === 1) ? COP_BLUE : COP_RED;
    b.h = 0; b.label = ''; b.r = 0; b.text = ''; b.dim = false; b.craft = false;
    made++;
  }
  return n;
}

export function createMapUi(game, uiRoot) {
  const renderer = createMapRenderer(game.city);
  const minimap = createMinimap(game.hud.minimapCanvas, renderer);
  const blips = [];
  for (let i = 0; i < 96; i++) blips.push({ x: 0, z: 0, type: 'dot', color: '#fff', h: 0, label: '', r: 0, text: '', dim: false, craft: false });
  // Other systems (races, deliveries) add their own markers here:
  // { x, z, type, color, label? }. The full map draws the same list.
  const markers = [];
  // Layers (addLayer): { id, markers() } where markers() returns a list of the same shape,
  // read every frame (explore markers: type 'explore-rumour', 'explore-garage', 'explore-ring' with r).
  const layers = [];
  // What the full map draws: the plain markers, then every layer's (rebuilt in place each frame).
  const all = [];
  const settings = () => (game.progress && game.progress.settings) || {};
  // route: the GPS route (src/core/route.js, followed by systems/objective.js) or null;
  // routeSeg its cursor. northUp: the minimap switch (heading-up by default).
  // turf: the story's district tint, numbers and line (systems/turf.js setTurf), or null.
  const state = { x: 0, z: 0, heading: 0, zoomMeters: 190, blips, blipCount: 0, waypoint: null, markers: all, route: null, routeSeg: 0, goal: null, northUp: false, legend: false, turf: null };
  const routeView = { route: null, seg: 0, remaining: 0, eta: 0, label: '' };
  const goalMark = { x: 0, z: 0 };
  let waypointLabel = '';
  // The route the full map draws (and its summary), read when it redraws.
  function routeInfo() {
    const o = game.objective;
    const tr = o && o.tracker;
    if (!o || !o.routing || !tr) return null;
    routeView.route = tr.route;
    routeView.seg = tr.seg;
    routeView.remaining = tr.remaining;
    routeView.eta = tr.eta;
    routeView.label = o.goalLabel ? o.goalLabel() : '';
    if (routeView.label === 'Waypoint' && waypointLabel) routeView.label = waypointLabel;
    return routeView;
  }
  let zoom = 190;
  // The minimap is drawn at most 30 times a second (Low since 0.34.2, every
  // tier since 0.58.25): its
  // canvas redraw (map image, route, blips) was about 1 ms of main thread a
  // frame at 4x CPU slowdown, every frame while moving.
  const LOW_MAP_DT = 1 / 30 - 0.002;
  let mapWait = 0;
  let craftHintAt = 0; // steps of play so far; -1 once the craft line is shown or not needed
  let storeHint = 0; // steps of play so far; -1 once the store hint is shown or not needed
  let pausedByMap = false;

  // The Travel list (PLAN_V2 3.4): only on a Miami region; returns the plain refusal or ''.
  const travel = game.city.region && canChooseMap(game.city.mapId, true)
    ? { current: game.city.mapId, go: (id) => (game.session && game.session.travelTo ? game.session.travelTo(id) : '') }
    : null;
  // The developer teleport (hidden unlock in About, core/devtools.js): on once unlocked on this phone.
  const localStore = () => {
    try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
  };
  const teleport = {
    on: () => devUnlocked(localStore()),
    go: (x, z) => (game.teleportPlayer ? game.teleportPlayer(x, z) : 'Teleport is not ready'),
  };
  // Share spot (systems/spots.js): the phone's own share sheet, or the message on the clipboard. Only on a tap.
  const share = {
    go(x, z) {
      const at = game.spots ? game.spots.here(x, z) : null;
      if (!at) return 'This place cannot be shared';
      const nav = typeof navigator !== 'undefined' ? navigator : null;
      try {
        if (nav && nav.share) {
          nav.share({ text: at.text }).catch(() => { /* closed without sending */ });
          return 'Spot code ' + at.code;
        }
        if (nav && nav.clipboard && nav.clipboard.writeText) {
          nav.clipboard.writeText(at.text).catch(() => { /* the code is on screen */ });
          return 'Link copied. Spot code ' + at.code;
        }
      } catch {
        // no share sheet and no clipboard: the code is on screen
      }
      return 'Spot code ' + at.code;
    },
  };
  const fullMap = createFullMap(uiRoot, renderer, {
    travel,
    teleport,
    share,
    routeInfo,
    northUp: settings().mapNorthUp === true,
    onNorthUp(on) {
      const st = game.progress && game.progress.settings;
      if (st) st.mapNorthUp = !!on;
      minimap.invalidate();
      game.events.emit('progress');
      game.events.emit('ui');
    },
    onWaypoint(p) {
      state.waypoint = p ? { x: p.x, z: p.z } : null;
      waypointLabel = p && p.label ? p.label : '';
      game.waypoint = state.waypoint;
      // Route now (the game is paused under the map) so the line shows at once.
      if (game.objective && game.objective.refresh) game.objective.refresh();
      game.events.emit('ui');
    },
    onClose() {
      if (pausedByMap) game.paused = false;
      pausedByMap = false;
      game.touch.setVisible(true);
    },
  });

  return {
    name: 'map',
    renderer,
    markers,
    fullMap,
    addMarker(m) {
      markers.push(m);
      return m;
    },
    // A named set of markers that follows its owner's list (adventures and garages add theirs
    // here so they show the question mark, ring and garage glyphs). Returns a handle.
    addLayer(layer) {
      if (!layer || typeof layer.markers !== 'function') return null;
      layers.push(layer);
      return { id: layer.id, remove() { const i = layers.indexOf(layer); if (i >= 0) layers.splice(i, 1); } };
    },
    // The turf view (systems/turf.js): { canvas (one texel per grid cell), x0, z0, x1, z1, rev, labels, line }.
    // Both maps draw it; a new rev redraws the minimap.
    setTurf(view) {
      state.turf = view || null;
      minimap.invalidate();
      if (fullMap.isOpen()) fullMap.refresh();
    },
    get turf() { return state.turf; },
    removeLayer(id) {
      for (let i = layers.length - 1; i >= 0; i--) if (layers[i].id === id) layers.splice(i, 1);
    },
    // The markers drawn on both maps, plain ones first.
    allMarkers: all,
    // The destination is gone (arrived): both maps forget the pin.
    clearWaypoint() {
      state.waypoint = null;
      waypointLabel = '';
      game.waypoint = null;
      fullMap.setWaypoint(null);
    },
    // Set the destination from outside the map (the Jobs panel): same as a tap on the map.
    setWaypoint(p) {
      const q = p ? { x: p.x, z: p.z, label: p.label } : null;
      fullMap.setWaypoint(q);
      waypointLabel = q && q.label ? q.label : '';
      state.waypoint = q ? { x: q.x, z: q.z } : null;
      game.waypoint = state.waypoint;
      if (game.objective && game.objective.refresh) game.objective.refresh();
      game.events.emit('ui');
    },
    routeInfo,
    removeMarker(m) {
      const i = markers.indexOf(m);
      if (i >= 0) markers.splice(i, 1);
    },
    // Runs even while paused, so the map button always works.
    always() {
      // Once, a little into play: where the stores are (docs/UI.md "Stores"). Asked once a second.
      if (storeHint >= 0 && !game.paused && ++storeHint >= STORE_HINT_AFTER && storeHint % 60 === 0) {
        const medals = game.progress && game.progress.medals;
        const pins = game.interiors && game.interiors.pins;
        if (!medals || medals.hint_stores === 'bronze' || !pins || !pins.length) storeHint = -1;
        else if (game.hud && game.hud.toast && (!game.hud.canHint || game.hud.canHint()) && !(game.story && game.story.active) && !storyTalking(game)) { // never in the middle of a mission
          game.hud.toast(STORE_HINT, 6, 'info');
          medals.hint_stores = 'bronze';
          game.events.emit('progress');
          storeHint = -1;
        }
      }
      if (craftHintAt >= 0 && !game.paused && ++craftHintAt >= CRAFT_HINT_AFTER && craftHintAt % 60 === 0) {
        const medals = game.progress && game.progress.medals;
        const p = game.player;
        const text = p ? craftHint(game.city, p.x, p.z) : '';
        if (!medals || medals.hint_craftmap === 'bronze' || !text) craftHintAt = -1;
        else if (p.mode === 'car' || p.mode === 'foot') {
          if (game.hud && game.hud.toast && (!game.hud.canHint || game.hud.canHint()) && !(game.story && game.story.active) && !storyTalking(game)) {
            game.hud.toast(text, 7, 'info');
            medals.hint_craftmap = 'bronze';
            game.events.emit('progress');
            craftHintAt = -1;
          }
        } else {
          // Already in a boat, plane or helicopter: found them without help.
          medals.hint_craftmap = 'bronze';
          craftHintAt = -1;
        }
      }
      if (game.input.consume('map')) {
        if (fullMap.isOpen()) fullMap.close();
        else {
          pausedByMap = !game.paused;
          game.paused = true;
          game.touch.setVisible(false);
          state.northUp = settings().mapNorthUp === true;
          // The first time the map opens its key is up; after that the key button shows it.
          const medals = game.progress && game.progress.medals;
          state.legend = !!medals && medals.hint_mapkey !== 'bronze';
          if (state.legend) { medals.hint_mapkey = 'bronze'; game.events.emit('progress'); }
          fullMap.open(state);
        }
      }
    },
    render(_alpha, dt) {
      const p = game.player;
      state.x = p.x;
      state.z = p.z;
      // Flying and driving: map turns with the craft. On foot: with the camera.
      state.heading = p.vehicle ? p.heading : game.camHeading;
      const target = (ZOOM[p.mode] || 190) + (p.y || 0) * 0.8;
      zoom += (target - zoom) * Math.min(1, dt * 2);
      state.zoomMeters = Math.round(zoom / 5) * 5;
      let n = 0;
      const vs = game.vehicles;
      const r2 = (state.zoomMeters * 1.1) ** 2;
      const pol = game.police;
      const wanted = !!pol && !!pol.heat && pol.heat.level > 0;
      if (wanted) n = copBlips(pol.cars, blips, n, game.time, settings().reduceMotion === true);
      for (let i = 0; i < vs.length && n < 30; i++) {
        const v = vs[i];
        if (v === p.vehicle) continue;
        if (v.kind === 'car' && v.parked) continue;
        if (wanted && v.police === true && COP_ROLES[v.role] === true && !v.wrecked) continue; // drawn above, as a police blip
        const dx = v.x - p.x, dz = v.z - p.z;
        if (dx * dx + dz * dz > r2 && v.kind === 'car') continue;
        const b = blips[n++];
        b.x = v.x;
        b.z = v.z;
        b.type = v.kind;
        b.color = BLIP_COLORS[v.kind] || '#fff';
        b.h = v.kind === 'tank' ? v.heading + (v.turretYaw || 0) : 0; // tank blip: barrel tick
        b.label = '';
        b.r = 0;
        b.text = '';
        b.dim = false;
        b.craft = !v.driver; // a craft waiting to be taken: drawn as its icon
      }
      // A far berth's craft is put away until the player comes near
      // (systems/fleet.js FLEET_LIVE_M): the map still shows it waiting.
      const berths = game.fleet && game.fleet.spots;
      for (let i = 0; berths && i < berths.length && n < 30; i++) {
        const s = berths[i];
        if (s.made || !BLIP_COLORS[s.kind] || s.kind === 'car') continue;
        const b = blips[n++];
        b.x = s.x;
        b.z = s.z;
        b.type = s.kind;
        b.color = BLIP_COLORS[s.kind];
        b.h = s.kind === 'tank' ? s.heading || 0 : 0;
        b.label = '';
        b.r = 0;
        b.text = '';
        b.dim = false;
        b.craft = true;
      }
      all.length = 0;
      for (let i = 0; i < markers.length; i++) all.push(markers[i]);
      const reach2 = (state.zoomMeters * LAYER_REACH) ** 2;
      for (let l = 0; l < layers.length; l++) {
        const list = layers[l].markers();
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const m = list[i];
          all.push(m);
          // the minimap shows the ones near enough, and the tracked ring and the story's gold pin always
          const dx = m.x - p.x, dz = m.z - p.z;
          if (n >= blips.length || (m.type !== 'explore-ring' && m.type !== 'story-next' && dx * dx + dz * dz > reach2)) continue;
          const b = blips[n++];
          b.x = m.x; b.z = m.z; b.type = m.type || 'marker'; b.color = m.color || '#FF8A2B'; b.label = m.label || ''; b.r = m.r || 0;
          b.text = m.text || ''; b.dim = m.dim === true; b.craft = false;
        }
      }
      for (let i = 0; i < markers.length && n < blips.length; i++) {
        const m = markers[i];
        const b = blips[n++];
        b.x = m.x;
        b.z = m.z;
        b.type = m.type || 'marker';
        b.color = m.color || '#FF8A2B';
        b.label = m.label || '';
        b.r = m.r || 0;
        b.text = m.text || '';
        b.dim = m.dim === true; // a gate or job pin in a district the story has not opened (systems/story.js)
        b.craft = false;
      }
      state.blipCount = n;
      // The GPS line and the north-up switch.
      const o = game.objective;
      if (o && o.routing && o.tracker) { state.route = o.tracker.route; state.routeSeg = o.tracker.seg; } else { state.route = null; state.routeSeg = 0; }
      // Where the GPS leads (a mission step, a gate, the pin): marked on the rim when off the map.
      const gp = o && o.goalPos ? o.goalPos() : null;
      if (gp) { state.goal = goalMark; goalMark.x = gp.x; goalMark.z = gp.z; } else state.goal = null;
      state.northUp = settings().mapNorthUp === true;
      // Under the title the HUD is hidden: the map raster waits for play (or main.js's idle build).
      if (uiRoot && uiRoot.style && uiRoot.style.visibility === 'hidden' && !renderer.built) return;
      // 30 redraws a second on every tier (was Low only): the round map's
      // canvas work was 3.5 % of the main thread in the 0.58.24 phone check
      // drive on High, the owner's tier.
      mapWait += dt > 0 ? dt : 0;
      if (mapWait < LOW_MAP_DT) return;
      mapWait = 0;
      minimap.draw(state);
    },
  };
}
