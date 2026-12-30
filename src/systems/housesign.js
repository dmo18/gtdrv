// The game's own ad board at work (core/housead.js): takes turns between the
// weekly special and the waiting gift every TURN_S seconds of game time and
// redraws the board only when the words change. The board itself is made by
// `opts.createSign` (render/housesign.js); without it (node tests, no scene)
// the system still says what the board would show.
import { houseAds, adKey, boardPlan } from '../core/housead.js';

export const TURN_S = 8;

export function createHouseSignSystem(game, opts = {}) {
  const places = game.city && Array.isArray(game.city.places) ? game.city.places : [];
  const place = places.find((p) => p && p.id === 'showroom') || null;
  const front = place && game.city.fronts ? game.city.fronts.find((f) => f.id === place.front) || null : null;
  const plan = place && front ? boardPlan(place, front) : null;
  const sign = plan && opts.createSign && game.scene ? opts.createSign(game.scene, plan) : null;
  const ads = [];
  let turn = 0, t = 0, shown = '';
  function show() {
    houseAds(game.special || null, game.testMode ? null : game.gift || null, ads);
    const ad = ads[turn % ads.length];
    const k = adKey(ad);
    if (k === shown) return;
    shown = k;
    if (sign) sign.draw(ad);
  }
  show();
  return {
    name: 'houseSign',
    update(dt) {
      t += dt;
      if (t < TURN_S) return;
      t = 0;
      turn += 1;
      show();
    },
    get plan() { return plan; },
    /** The words on the board now (tag|big|line|foot). */
    get shown() { return shown; },
    dispose() { if (sign) sign.dispose(); },
  };
}
