// Story rewards in the running game (docs/DESIGN_PLAY.md 3.3 and 4, package
// 7): every reward id of the table becomes a real thing when it is granted.
// Weapons are owned and in the hand at once, outfits owned and worn at once,
// the wallet marks them owned and charges nothing (core/wallet.js
// grantOwned). Cars, boats and the helicopter stand in the safehouses
// (systems/safehouses.js reads the granted list); looks open in Customize
// (systems/custom.js reads it); the zoom is read by the phone camera.
//
// A save from before this package can hold granted ids the wallet never
// marked (the bowling shirt of A1): they are marked on load, nothing is put
// on or charged. Runs with a fake game in node (no DOM, no scene).
import { rewardOf, rewardWalletKey, cameraZoom } from '../core/story.js';
import { grantOwned } from '../core/wallet.js';

export function createRewards(game) {
  const story = game.story;
  const on = !!(story && story.on);
  const wal = () => (game.progress && game.progress.wallet) || null;
  const st = () => (game.progress && game.progress.story) || null;

  // In the hand now: the wallet system's equip when there is one, else the arms.
  function toHand(weapon) {
    if (game.wallet && game.wallet.equip) { game.wallet.equip(weapon); return; }
    const w = wal();
    if (w) w.hand = weapon;
    const arms = game.player && game.player.walker && game.player.walker.arms;
    if (arms) arms.weapon = weapon;
  }

  /** Marks every granted reward the wallet can hold as owned (a load, an old save). Returns how many were new. */
  function reconcile() {
    const s = st(), w = wal();
    if (!s || !w || !Array.isArray(s.granted)) return 0;
    let n = 0;
    for (let i = 0; i < s.granted.length; i++) {
      const k = rewardWalletKey(s.granted[i]);
      if (k && grantOwned(w, k)) n++;
    }
    return n;
  }

  function onGrant(id) {
    const r = rewardOf(id), w = wal();
    if (!r) return;
    const key = rewardWalletKey(id);
    if (key && w) grantOwned(w, key);
    if (r.kind === 'weapon') toHand(r.weapon);
    else if (r.kind === 'outfit' && w) w.outfit = r.outfit; // worn at once (systems/interiors.js dresses the body)
    if (r.kind === 'car' || r.kind === 'boat' || r.kind === 'heli' || r.kind === 'safehouse') {
      if (game.safehouses && game.safehouses.kick) game.safehouses.kick();
    }
  }

  if (on) story.onGrant('', (id) => onGrant(id));
  const ev = game.events;
  if (on && ev && ev.on) ev.on('progressReset', () => reconcile());
  let seen = null; // the story state reconciled last (a load replaces it)
  if (on) { reconcile(); seen = st(); }

  const sys = {
    name: 'rewards',
    reconcile,
    /** A few times a second: a loaded save is reconciled once. */
    step() {
      if (!on || st() === seen) return;
      seen = st();
      reconcile();
    },
    /** The phone camera's top zoom now (3, or 5 with the D1 reward). */
    zoomMax: () => cameraZoom(st()),
    /** True when reward `id` was handed over. */
    has: (id) => { const s = st(); return !!(s && Array.isArray(s.granted) && s.granted.includes(id)); },
  };
  game.rewards = sys;
  return sys;
}
