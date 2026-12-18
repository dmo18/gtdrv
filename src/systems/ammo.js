// The player's ammo reserves (core/ammo.js) in the game: the saved reserve
// (progress.ammo) is hung on the player's arms as `arms.reserve`, so the
// weapon rules (core/weapons.js) draw from it; the free pistol floor runs
// in simulated time; a bought gun comes with a full reserve. Refills are
// points (offline, always) or one optional video for every owned gun.
// The testing profile hangs no reserve: its guns stay unlimited.
// Without a player or progress (node tests of other systems) it does nothing.
import { defaultAmmo, stepAmmo, refillCost, refillAllCost, fillAll, usesAmmo, GUN_IDS, AMMO_MAX } from '../core/ammo.js';
import { weaponKey } from '../core/wallet.js';
import { watchForReward, createRewardLedger } from '../core/rewarded.js';
import { adOpts, adLeft } from './adctx.js';

export function createAmmo(game) {
  const ledger = game.adLedger || (game.adLedger = createRewardLedger());
  const reserve = () => {
    const p = game.progress;
    if (!p) return null;
    if (!p.ammo || typeof p.ammo.pistol !== 'number') p.ammo = defaultAmmo();
    return p.ammo;
  };
  const saved = () => { if (game.events) game.events.emit('progress'); };
  const owned = [];
  function ownedGuns() {
    owned.length = 0;
    const w = game.wallet;
    for (let i = 0; i < GUN_IDS.length; i++) if (!w || !w.owns || w.owns(weaponKey(GUN_IDS[i]))) owned.push(GUN_IDS[i]);
    return owned;
  }
  if (game.events) {
    game.events.on('bought', (key) => {
      const a = reserve();
      const id = typeof key === 'string' && key.startsWith('weapon-') ? key.slice(7) : '';
      if (a && usesAmmo(id)) { a[id] = AMMO_MAX[id]; saved(); }
    });
  }
  function pay(points) {
    return !!game.wallet && !!game.wallet.spendPoints && game.wallet.spendPoints(points, 'Ammo');
  }
  const VIEW = { rounds: 0, max: 0, price: 0, allPrice: 0, video: { offered: false, left: 0, waitS: 0 } };
  const sys = {
    name: 'ammo',
    ledger,
    rounds(id) { const a = reserve(); return a && usesAmmo(id) ? a[id] : Infinity; },
    /** One weapon's reserve and prices, filled in place (presentation reads it). */
    view(id) {
      const a = reserve();
      VIEW.rounds = a && usesAmmo(id) ? a[id] : 0;
      VIEW.max = usesAmmo(id) ? AMMO_MAX[id] : 0;
      VIEW.price = a && !game.testMode ? refillCost(a, id) : 0;
      VIEW.allPrice = a && !game.testMode ? refillAllCost(a, ownedGuns()) : 0;
      VIEW.video.offered = !game.testMode && !!game.ads && game.ads.available() && VIEW.allPrice > 0;
      adLeft(game, 'ammo-refill', VIEW.video);
      return VIEW;
    },
    /** Points refill of one weapon: 'ok', 'full', 'poor' or 'none'. */
    refill(id) {
      const a = reserve();
      if (!a || !usesAmmo(id)) return 'none';
      const price = refillCost(a, id);
      if (price <= 0) return 'full';
      if (!pay(price)) return 'poor';
      a[id] = AMMO_MAX[id];
      saved();
      return 'ok';
    },
    refillAll() {
      const a = reserve();
      if (!a) return 'none';
      const ids = ownedGuns();
      const price = refillAllCost(a, ids);
      if (price <= 0) return 'full';
      if (!pay(price)) return 'poor';
      fillAll(a, ids);
      saved();
      return 'ok';
    },
    /** Every owned gun filled for one completed video. Resolves with an AD_ code. */
    refillWithVideo() {
      const a = reserve();
      const blocked = !!game.testMode || !a || (game.player && game.player.wanted > 0);
      return watchForReward(ledger, game.ads, 'ammo-refill', () => { fillAll(a, ownedGuns()); saved(); }, blocked, adOpts(game));
    },
    fixedUpdate(dt) {
      const p = game.player;
      const arms = p && p.walker && p.walker.arms;
      if (!arms) return;
      if (game.testMode) { if (arms.reserve) arms.reserve = null; return; }
      const a = reserve();
      if (!a) return;
      if (arms.reserve !== a) arms.reserve = a; // new arms (a load, a respawn)
      stepAmmo(a, dt);
    },
  };
  game.ammo = sys;
  return sys;
}
