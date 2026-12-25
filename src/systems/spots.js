// Shared spots (core/spotcode.js): the player shares the place they are at as
// a link and a code, and a friend who opens the link, or types the code in
// the Codes screen, lands there. The landing is the developer teleport's own
// (game.teleportPlayer, core/teleport.js): the nearest road, sidewalk or open
// water, clear of buildings and other vehicles. A code never opens a map and
// never reaches past the edge of the one being played (spotAllowed).
//
//   game.spots.here(x, z)   -> { code, link, text, place } for the player's place (or the point given), or null
//   game.spots.tryCode(t)   -> null (not a spot code) or { ok, message }: the trip, done (the Codes screen)
//   game.spots.waiting      -> a spot from the page's link is still to be gone to
//   game.spots.arrive(o)    -> go to the link's spot now (main.js, as play begins); true when the player moved.
//                              o.opening: a new game's opening mission plays first, the spot waits as the GPS pin
//
// The trip is refused, with a plain reason, while the police are after the
// player, during a mission, job, race or street event, indoors and while
// knocked out. A link's spot that cannot be gone to at the start (a new
// game's opening mission) becomes the GPS destination instead.
//
// Logic only: no three.js, no DOM (the map's SHARE SPOT button is ui/minimap.js).
import { decodeSpot, encodeSpot, looksLikeSpot, spotAllowed, spotFromSearch, searchWithoutSpot, spotLink, spotMessage, spotPlace, SPOT_SAYS } from '../core/spotcode.js';
import { storyHolds } from '../core/storyhost.js';
import { REFUSED_WANTED } from '../core/travel.js';

export const SPOT_BUSY = 'Finish what you are doing first';
export const SPOT_INDOORS = 'Step outside first';
export const SPOT_DOWN = 'Not right now';
export const SPOT_LABEL = 'Shared spot';
export const SPOT_PINNED = 'A friend shared a spot: it is on your map';

export function createSpots(game, { location = null, history = null } = {}) {
  const city = () => game.city || null;
  const mapId = () => { const c = city(); return (c && (c.mapId || c.map)) || 'island'; };
  const toast = (text, t = 3) => { if (game.hud && game.hud.toast) game.hud.toast(text, t); };

  // The spot of the page's link, read once; the address loses it so a reload does not go there again.
  let waiting = null, linkBad = '';
  {
    const text = location ? spotFromSearch(location.search) : '';
    if (text) {
      const s = decodeSpot(text);
      const why = s.ok ? spotAllowed(s, city()) : s.reason === 'empty' ? 'bad' : s.reason;
      if (why) linkBad = SPOT_SAYS[why] || SPOT_SAYS.bad;
      else waiting = s;
      try {
        if (history && history.replaceState) history.replaceState(history.state, '', (location.pathname || '') + searchWithoutSpot(location.search) + (location.hash || ''));
      } catch {
        // an address that cannot be rewritten stays as it is
      }
    }
  }
  let pinned = false; // the link's spot became the GPS destination; said once the opening is over
  let later = 0; // s of play until that line

  /** Why the player cannot be taken anywhere now ('' when they can). */
  function refusal() {
    const p = game.player;
    if (!p) return SPOT_DOWN;
    if (game.interiors && game.interiors.world) return SPOT_INDOORS;
    if ((p.wanted || 0) > 0) return REFUSED_WANTED;
    if (p.walker && p.walker.life && p.walker.life !== 'ok' && !p.vehicle) return SPOT_DOWN;
    if (storyHolds(game) || (game.coldOpen && game.coldOpen.running)) return SPOT_BUSY;
    if ((game.jobs && game.jobs.active) || (game.sidejobs && game.sidejobs.active) || (game.activities && game.activities.active)
      || (game.streetEvents && game.streetEvents.active) || (game.introReel && game.introReel.active)
      || (game.carjack && game.carjack.busy) || game.phoneCheckRunning) return SPOT_BUSY;
    return '';
  }

  /** Take the player to a decoded spot. { ok, message }. */
  function go(spot) {
    const bad = spotAllowed(spot, city());
    if (bad) return { ok: false, message: SPOT_SAYS[bad] || SPOT_SAYS.bad };
    const why = refusal();
    if (why) return { ok: false, message: why };
    if (!game.teleportPlayer) return { ok: false, message: SPOT_DOWN };
    const p = game.player, onFoot = !p.vehicle;
    const msg = game.teleportPlayer(spot.x, spot.z, '');
    if (msg) return { ok: false, message: msg };
    // Named by where the player stands now (the landing may be a street away from the wish).
    const place = spotPlace(city(), p.x, p.z);
    const said = place ? 'Arrived: ' + place : 'Arrived at the shared spot';
    toast(said, 3);
    // On foot the player looks the way the friend did (a car takes its lane's direction).
    if (onFoot && p.walker) { p.walker.heading = spot.heading; if (p.walker.pheading !== undefined) p.walker.pheading = spot.heading; }
    // A GPS pin left on the spot itself is done with.
    const w = game.waypoint;
    if (w && Math.hypot(w.x - spot.x, w.z - spot.z) < 30 && game.map && game.map.clearWaypoint) game.map.clearWaypoint();
    if (game.events) game.events.emit('spot', spot.x, spot.z);
    return { ok: true, message: said };
  }

  // The link's spot as the GPS destination (the trip itself was refused).
  function pin(spot) {
    if (game.map && game.map.setWaypoint) game.map.setWaypoint({ x: spot.x, z: spot.z, label: SPOT_LABEL });
  }

  if (game.events) {
    // The opening mission is over: now say where the friend's spot is.
    game.events.on('storyResult', () => {
      if (!pinned) return;
      pinned = false;
      later = 4;
    });
  }

  return {
    name: 'spots',
    refusal,
    go,
    get waiting() { return !!waiting; },
    /** The line for the title screen when the page's link held a spot ('' with none). */
    get titleLine() { return !waiting ? '' : this.opensLater ? 'A friend shared a spot. It will be on your map.' : 'A friend shared a spot. Play to go there.'; },
    /** A new game would start with the opening mission: the link's spot waits on the map instead of taking its place. */
    get opensLater() { return !!waiting && !game.autostart && !!(game.coldOpen && game.coldOpen.ready && game.coldOpen.ready()); },

    here(x, z) {
      const p = game.player;
      if (!p) return null;
      const own = !(Number.isFinite(x) && Number.isFinite(z));
      if (own && game.interiors && game.interiors.world) return null;
      const px = own ? p.x : x, pz = own ? p.z : z;
      const facing = own ? (p.vehicle ? p.vehicle.heading : p.walker ? p.walker.heading : p.heading) || 0 : 0;
      const code = encodeSpot(mapId(), px, pz, facing);
      if (!code || spotAllowed(decodeSpot(code), city())) return null;
      const place = spotPlace(city(), px, pz);
      return { code, link: spotLink(code), text: spotMessage(place, code), place };
    },

    tryCode(text) {
      if (!looksLikeSpot(text)) return null;
      const s = decodeSpot(text);
      if (!s.ok) return { ok: false, message: SPOT_SAYS[s.reason] || SPOT_SAYS.bad };
      return go(s);
    },

    arrive({ opening = false } = {}) {
      if (linkBad && !opening) { toast(linkBad, 4); linkBad = ''; }
      if (!waiting) return false;
      const spot = waiting;
      waiting = null;
      // The opening says one thing at a time: the spot waits on the map and its line for the mission's end.
      if (opening) { pin(spot); pinned = true; return false; }
      const r = go(spot);
      if (r.ok) return true;
      pin(spot);
      toast(r.message + '. ' + SPOT_PINNED, 4);
      return false;
    },

    // The one line owed after the opening mission (counted in steps of play, not wall time).
    fixedUpdate(dt) {
      if (later <= 0) return;
      later -= dt;
      if (later <= 0) toast(SPOT_PINNED, 4);
    },
  };
}
