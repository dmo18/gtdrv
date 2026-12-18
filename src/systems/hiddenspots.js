// Hidden spots in the running game (world/hiddenspots.js): on foot at the
// door, with no wanted level, the prompt reads "Tap ENTER: step inside
// Shaare Ezra". ENTER plays the spot's minigame in a full-screen frame over
// the game; the game stops while it is open (no steps, no pictures, the
// sound suspended) and goes on where it was when the minigame says Leave.
// The first visit counts as a discovery: a toast and SPOT_BONUS points,
// saved under SPOTS_KEY. Records lists the spots found.
//
// The rules run in node tests: without `document` no frame is made, and
// `close()` ends the visit.
import { spotsIn, spotAt, loadSpots, saveSpots, enterSpot, SPOT_BONUS, HIDDEN_SPOTS } from '../world/hiddenspots.js';

const LOOK_EVERY = 6; // steps between looks at the doors
export const EXIT_MESSAGE = 'palmjacked-minigame-exit';

export function createHiddenSpots(game, storage) {
  const spots = spotsIn(game.city);
  const state = loadSpots(storage);
  let here = null, prompt = null, visit = null, t = 0;

  const wanted = () => (game.police && game.police.stars > 0) || (game.player && game.player.wanted > 0);
  function atDoor() {
    const p = game.player, w = p && p.walker;
    if (!spots.length || !p || p.vehicle || !w || (w.life && w.life !== 'ok')) return null;
    if (game.interiors && game.interiors.inside) return null;
    if (wanted()) return null;
    return spotAt(spots, w.x, w.z);
  }

  function pause(on) {
    game.paused = on;
    if (game.events && game.events.emit) game.events.emit('pause', on); // the sound follows; the menu stays shut while a visit is open
    if (game.loop) {
      if (on) game.loop.stop();
      else game.loop.start();
    }
  }

  function makeFrame(spot) {
    if (typeof document === 'undefined' || !document.body) return null;
    const box = document.createElement('div');
    box.className = 'rw-minigame';
    box.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#141b2d';
    const frame = document.createElement('iframe');
    frame.title = spot.def.game;
    frame.setAttribute('allow', 'autoplay');
    frame.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;display:block';
    frame.src = spot.def.page + (game.quality < 1 ? '?low' : '');
    box.appendChild(frame);
    const onMessage = (e) => {
      if (e.source !== frame.contentWindow || e.origin !== window.location.origin) return;
      if (e.data && e.data.type === EXIT_MESSAGE) sys.close();
    };
    window.addEventListener('message', onMessage);
    document.body.appendChild(box);
    frame.addEventListener('load', () => { try { frame.contentWindow.focus(); } catch { /* not ready */ } });
    return { box, frame, off: () => window.removeEventListener('message', onMessage) };
  }

  const sys = {
    name: 'hiddenspots',
    spots,
    /** The door line while the player stands at a spot, else null (game.js shows it and the ENTER button). */
    get prompt() { return prompt; },
    /** True while a minigame is open. */
    isOpen: () => !!visit,
    /** Ids of the spots found so far. */
    found: () => state.found.slice(),
    names: () => HIDDEN_SPOTS.filter((d) => state.found.includes(d.id)).map((d) => d.name),
    total: HIDDEN_SPOTS.length,
    plays: () => state.plays,
    /** ENTER at a door: plays its minigame. True when it took the key. */
    use() {
      if (visit) return true;
      const s = atDoor();
      if (!s) return false;
      sys.open(s);
      return true;
    },
    open(s) {
      if (visit) return;
      const first = enterSpot(state, s.def.id);
      saveSpots(storage, state);
      if (first) {
        const hud = game.hud;
        if (hud && hud.toast && s.def.page) hud.toast('Hidden spot found: ' + s.def.name + '  +' + SPOT_BONUS, 3.2);
        if (game.score && game.score.add) game.score.add(SPOT_BONUS, 'Hidden spot: ' + s.def.name, s.x, s.z, true);
        if (game.events && game.events.emit) { game.events.emit('hiddenSpot', s.def.id); game.events.emit('progress'); }
      }
      // A door with no minigame (world/hiddenspots.js `page` null): the
      // discovery line shows and play goes on.
      if (!s.def.page) {
        const hud = game.hud;
        if (hud && hud.toast) hud.toast((first ? 'Hidden spot found: ' + s.def.name + '  +' + SPOT_BONUS + '. ' : s.def.name + ': ') + s.def.note, first ? 6 : 4.5);
        return;
      }
      visit = { spot: s, ui: null };
      prompt = null;
      pause(true);
      visit.ui = makeFrame(s);
    },
    /** Ends the visit: the frame goes, the game goes on at the door. */
    close() {
      if (!visit) return;
      const v = visit;
      visit = null;
      if (v.ui) { v.ui.off(); v.ui.frame.src = 'about:blank'; v.ui.box.remove(); }
      pause(false);
      if (typeof window !== 'undefined' && window.focus) try { window.focus(); } catch { /* fine */ }
    },
    fixedUpdate() {
      if (visit || ++t < LOOK_EVERY) return;
      t = 0;
      here = atDoor();
      prompt = here ? here.def.prompt : null;
    },
    dispose() { sys.close(); },
  };
  game.hiddenSpots = sys;
  return sys;
}
