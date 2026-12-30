// Points as currency in the running game (rules: core/wallet.js). Keeps the
// balance on the HUD, answers "is this weapon locked", sells weapons through
// a small buy panel, keeps a locked weapon out of the player's hand and
// remembers the weapon in hand in the save (wallet.hand, wallet.gun).
// The panel pauses the game while it is open (the pause menu's Shop tile
// opens it over the already paused menu).
// Cars have prices (core/wallet.js) but are sold by the showroom (D2).
//
// The logic runs in node tests: the panel is built only when `document`
// and a UI root exist, and only when it is first opened.
import { WEAPONS, WEAPON_IDS } from '../core/weapons.js';
import { ensureUiTokens, UI_ICON, backButton } from '../ui/tokens.js';
import { defaultWallet, balance, buy, owns, priceOf, weaponKey, BUY_OK, BUY_POOR, earn, spend, grantOwned, VIDEO_UNLOCK } from '../core/wallet.js';
import { offerFor } from '../core/offers.js';
import { topUpWallet } from '../core/testmode.js';
import { createRewardLedger, watchForReward, AD_OFF } from '../core/rewarded.js';
import { adOpts, adsOf } from './adctx.js';
import { guardCarriedTaps } from '../core/tapguard.js';

// A doubled reward pays at most this (a job tops out at 1800).
export const DOUBLE_MAX = 5000;

const fmt = (n) => Math.floor(n).toLocaleString('en-US');
const LOCK_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor"/><path d="M5.2 7V5a2.8 2.8 0 0 1 5.6 0v2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';

// Every touch target is at least 48 px, every text 16 px; the panel fits 640 x 360.
// The same two panes as the store panel (ui/shop.js): weapons left, the line
// that says what a tap did and CLOSE right. The look is ui/tokens.js.
const CAR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true">' + UI_ICON.car + '</svg>';
const CSS = `
.rw-shop { position: absolute; inset: 0; z-index: 45; display: none; align-items: center; justify-content: center;
  padding: calc(4px + var(--ui-st)) calc(8px + var(--ui-sr)) calc(4px + var(--ui-sb)) calc(8px + var(--ui-sl));
  background: rgba(4, 6, 10, 0.6); pointer-events: auto; touch-action: none; }
.rw-shop.rw-shop-open { display: flex; }
/* opened from the pause menu: the menu's words must not show through and around the sheet */
.rw-menu.rw-menu-open ~ .rw-shop, .rw-shop:has(~ .rw-menu.rw-menu-open) { background: rgba(8, 5, 20, 0.94); }
@media (prefers-reduced-motion: no-preference) { html:not([data-rw-calm="on"]) .rw-shop.rw-shop-open > .rw-shop-box { animation: rw-ui-pop-in var(--ui-open) var(--ui-ease); } }
.rw-shop-box { width: min(760px, 100%); max-height: 100%; display: flex; flex-direction: column; gap: var(--ui-s2); padding: var(--ui-s2) var(--ui-s3) var(--ui-s3); }
.rw-shop-head { flex: none; padding-left: var(--ui-s1); }
.rw-shop-cols { flex: 1 1 auto; min-height: 0; display: flex; gap: var(--ui-s3); }
.rw-shop-grid { flex: 1 1 auto; min-width: 0; min-height: 0; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y;
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ui-s2); align-content: start; padding: 2px; }
.rw-shop-item { position: relative; min-height: 58px; padding: 4px var(--ui-s3); border-radius: var(--ui-r-card); border: 0; box-shadow: inset 0 0 0 1px var(--ui-line), var(--ui-shadow-card);
  background: var(--ui-raise); color: inherit; font: inherit; text-align: left; overflow: hidden; display: flex; flex-direction: column; justify-content: center; gap: 2px; touch-action: manipulation; }
.rw-shop-item > span { font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: calc(100% - 28px); }
.rw-shop-item small { font-size: var(--ui-t-body); font-weight: 500; color: var(--ui-good); display: flex; align-items: center; gap: 6px; font-variant-numeric: tabular-nums; }
.rw-shop-item small i { position: absolute; right: 10px; top: 8px; display: flex; color: var(--ui-dim); }
.rw-shop-item small i svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.rw-shop-item small u { text-decoration: none; margin-left: auto; padding: 1px 10px; border-radius: 999px; background: var(--ui-accent); color: var(--ui-accent-ink); font-weight: 800; }
.rw-shop-item.rw-poor small u { background: var(--ui-raise-2); color: var(--ui-dim); }
.rw-shop-item.rw-hand { box-shadow: inset 0 0 0 2px var(--ui-good); }
.rw-shop-item small > svg { width: 16px; height: 16px; flex: none; }
.rw-shop-item.rw-locked { background: rgba(0, 0, 0, 0.3); }
.rw-shop-item.rw-locked small { color: var(--ui-warn); }
.rw-shop-item.rw-pick { background: var(--ui-accent-soft); box-shadow: inset 0 0 0 2px var(--ui-accent); }
.rw-shop-side { flex: 0 0 210px; min-height: 0; display: flex; flex-direction: column; gap: var(--ui-s2); }
.rw-shop-msg { flex: 1 1 auto; min-height: 0; overflow: hidden; font-weight: 500; font-size: var(--ui-t-body); line-height: 1.3; color: var(--ui-text); padding-top: var(--ui-s1); }
.rw-shop-key { flex: none; display: flex; align-items: center; gap: var(--ui-s2); margin: 0; color: var(--ui-dim); font-size: var(--ui-t-body); font-weight: 500; line-height: 1.2; }
.rw-shop-key svg { width: 22px; height: 22px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.rw-shop-btn { flex: none; width: 100%; }
@media (min-height: 400px) { .rw-shop-box { padding: var(--ui-s3) var(--ui-s4) var(--ui-s4); gap: var(--ui-s3); } .rw-shop-item { min-height: 64px; } }
/* narrow phones (568 to 640 wide): a weapon's name wraps to two lines rather than being cut (ui-sweep) */
@media (max-width: 640px) { .rw-shop-item > span { white-space: normal; line-height: 1.1; flex: none; } }
/* short screens (748x285, 690x280): the seven weapons in two rows of four, the line and CLOSE in a row under them */
@media (max-height: 300px) {
  .rw-shop-cols { flex-direction: column; gap: var(--ui-s2); }
  .rw-shop-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .rw-shop-item { padding: 4px var(--ui-s2); }
  .rw-shop-item > span { max-width: 100%; letter-spacing: -0.01em; }
  .rw-shop-item:has(small i) > span { max-width: calc(100% - 28px); }
  .rw-shop-side { flex: none; flex-direction: row; align-items: center; gap: var(--ui-s3); }
  .rw-shop-msg { flex: 1 1 0; max-height: 48px; padding-top: 0; line-height: 1.25; display: flex; align-items: center; }
  .rw-shop-key { flex: 0 1 190px; }
  .rw-shop-btn { width: 148px; }
}
`;

export function createWallet(game, uiRoot) {
  const wal = () => {
    const p = game.progress;
    if (!p) return null;
    if (!p.wallet || !Array.isArray(p.wallet.owned)) p.wallet = defaultWallet();
    return p.wallet;
  };
  const total = () => {
    const p = game.progress;
    return p && p.score && p.score.total > 0 ? p.score.total : 0;
  };
  // Unlimited money (core/testmode.js): the testing profile's wallet is topped back up
  // after every purchase. Both flags are checked so a normal save is never touched.
  const unlimited = () => !!game.testMode && !!game.unlimitedMoney;
  const refill = () => { if (unlimited()) topUpWallet(wal()); };
  const bal = () => {
    const w = wal();
    return w ? balance(w, total()) : 0;
  };
  const weaponLocked = (id) => {
    const w = wal();
    return !!w && !!WEAPONS[id] && !owns(w, weaponKey(id));
  };
  // Price shown on a locked weapon, 0 for one that is owned.
  const lockPrice = (id) => (weaponLocked(id) ? priceOf(weaponKey(id)) : 0);

  function purchase(key) {
    const w = wal();
    if (!w) return BUY_POOR;
    const r = buy(w, total(), key);
    if (r === BUY_OK) {
      refill();
      if (game.events) {
        game.events.emit('bought', key, priceOf(key));
        game.events.emit('progress'); // saved now (systems/economy.js)
      }
    }
    return r;
  }

  const driving = () => { const v = game.player && game.player.vehicle; return !!v && (v.kind === 'car' || v.kind === 'boat'); };
  const toast = (text, t = 2.5) => { if (game.hud && game.hud.toast) game.hud.toast(text, t); };
  // Remember the weapon in hand and the drive-by gun in the save.
  function remember(arms, quiet) {
    const w = wal();
    if (!w) return;
    const hand = weaponLocked(arms.weapon) ? 'wrench' : arms.weapon;
    const gun = weaponLocked(arms.lastGun) ? '' : arms.lastGun;
    if (w.hand === hand && w.gun === gun) return;
    w.hand = hand;
    w.gun = gun;
    if (!quiet && game.events) game.events.emit('progress'); // saved now (systems/economy.js)
  }
  // Put a weapon in the player's hand. A drive-by weapon also becomes the
  // drive-by gun; in a car or boat any other weapon waits for the next step out.
  // Returns what happened: '' (nothing), 'hand', 'gun' or 'later'.
  function equip(id) {
    const p = game.player;
    const w = p && p.walker;
    if (!w || !w.arms || !WEAPONS[id] || weaponLocked(id)) return '';
    let r = 'hand';
    if (!p.vehicle && game.combat && game.combat.pickWeapon) game.combat.pickWeapon(id);
    else {
      w.arms.weapon = id;
      w.arms.reloadT = 0;
      w.arms.reloading = null;
      if (WEAPONS[id].driveBy) { w.arms.lastGun = id; r = 'gun'; } else if (driving()) r = 'later';
    }
    remember(w.arms);
    return r;
  }
  const boughtText = (id, r) => 'Bought the ' + WEAPONS[id].name + (r === 'later' ? '. On foot only: in your hand when you step out' : r === 'gun' && driving() ? '. It is your drive-by gun' : '. It is in your hand');
  // The wheel's pick in a car or boat of a weapon that cannot be fired from
  // the seat (ui/combathud.js): it goes to the hand for the next step out.
  function pickOnFootOnly(id) {
    if (!WEAPONS[id]) return false;
    if (weaponLocked(id)) { openShop(id); return false; }
    if (equip(id)) toast(WEAPONS[id].name + ': on foot only. In your hand when you step out', 3);
    return true;
  }

  // ---- the buy panel (DOM, optional) ----
  let panel = null, balEl = null, msgEl = null, picked = '', open = false, shownBal = -1, pausedHere = false, freshOpen = null;
  const items = {};
  function paint() {
    if (!panel) return;
    const b = bal();
    shownBal = b;
    balEl.textContent = fmt(b) + ' pts';
    const arms = game.player && game.player.walker && game.player.walker.arms;
    const hand = arms ? (driving() && !weaponLocked(arms.lastGun) ? arms.lastGun : arms.weapon) : '';
    for (const id of WEAPON_IDS) {
      const locked = weaponLocked(id);
      const price = priceOf(weaponKey(id));
      const it = items[id];
      it.el.classList.toggle('rw-locked', locked);
      it.el.classList.toggle('rw-poor', locked && price > b);
      it.el.classList.toggle('rw-pick', locked && id === picked);
      it.el.classList.toggle('rw-hand', !locked && id === hand);
      const state = locked ? fmt(price) : id === hand ? 'In hand' : 'Owned';
      it.el.setAttribute('aria-label', WEAPONS[id].name + (locked ? ', locked, buy for ' + fmt(price) + ' points' : ', ' + state.toLowerCase()) + ', ' + (WEAPONS[id].driveBy ? 'on foot and drive-by' : 'on foot only'));
      const text = state + (locked && price > b ? '!' : '');
      if (it.text !== text) {
        it.text = text;
        it.sub.innerHTML = (locked ? LOCK_SVG : '') + '<span>' + state + '</span>' + (locked ? '<u>Buy</u>' : '') + (WEAPONS[id].driveBy ? '<i>' + CAR_SVG + '</i>' : '');
      }
    }
    const lockedPick = !!picked && weaponLocked(picked);
    const price = lockedPick ? priceOf(weaponKey(picked)) : 0;
    if (lockedPick) msgEl.textContent = price > b ? 'Not enough points for the ' + WEAPONS[picked].name : 'Tap the ' + WEAPONS[picked].name + ' to buy it for ' + fmt(price);
    else if (!msgEl.textContent) msgEl.textContent = 'Tap a locked weapon to buy it, an owned one to hold it';
  }
  // A tap on a weapon line: buy a locked one, hold an owned one.
  function tapItem(id) {
    if (!weaponLocked(id)) {
      const r = equip(id);
      picked = '';
      msgEl.textContent = r === 'later' ? WEAPONS[id].name + ': on foot only, in your hand when you step out' : r === 'gun' && driving() ? WEAPONS[id].name + ' is your drive-by gun' : WEAPONS[id].name + ' is in your hand';
      paint();
      return;
    }
    const r = purchase(weaponKey(id));
    if (r === BUY_OK) {
      picked = '';
      msgEl.textContent = boughtText(id, equip(id));
      toast('Bought: ' + WEAPONS[id].name, 2);
    } else {
      picked = id;
      msgEl.textContent = '';
    }
    paint();
  }
  function build() {
    if (panel || !uiRoot || typeof document === 'undefined') return !!panel;
    const mk = (tag, cls, parent, text) => {
      const e = document.createElement(tag);
      e.className = cls;
      if (text) e.textContent = text;
      parent.appendChild(e);
      return e;
    };
    ensureUiTokens(document);
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    panel = mk('div', 'rw-shop', uiRoot);
    freshOpen = guardCarriedTaps(panel); // the tap that opens the sheet must not also press on it
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Buy weapons');
    const box = mk('div', 'rw-shop-box rw-ui-sheet', panel);
    const head = mk('div', 'rw-shop-head rw-ui-head', box);
    mk('h2', 'rw-ui-title', head, 'Weapons');
    balEl = mk('span', 'rw-shop-bal rw-ui-chip', head);
    const cols = mk('div', 'rw-shop-cols', box);
    const grid = mk('div', 'rw-shop-grid', cols);
    for (const id of WEAPON_IDS) {
      const b = mk('button', 'rw-shop-item', grid);
      b.type = 'button';
      b.dataset.weapon = id;
      mk('span', '', b, WEAPONS[id].name);
      items[id] = { el: b, sub: mk('small', '', b), text: '' };
      b.addEventListener('click', () => tapItem(id));
    }
    const side = mk('div', 'rw-shop-side', cols);
    msgEl = mk('div', 'rw-shop-msg', side);
    msgEl.setAttribute('aria-live', 'polite');
    const key = mk('p', 'rw-shop-key', side);
    key.innerHTML = CAR_SVG;
    mk('span', '', key, 'Also fires from a car or boat');
    // Back is first in the head, as in every panel (it was CLOSE under the list).
    const closeBtn = backButton(document, head, 'Back', close, 'Back: close the weapons shop');
    closeBtn.classList.add('rw-shop-close');
    // Touches on the panel never reach the game controls under it.
    for (const t of ['pointerdown', 'pointerup', 'touchstart']) panel.addEventListener(t, (e) => e.stopPropagation());
    return true;
  }
  function openShop(id) {
    if (!build()) return false;
    picked = typeof id === 'string' && WEAPONS[id] && weaponLocked(id) ? id : '';
    msgEl.textContent = '';
    // Nobody drives blind behind the panel: the game waits until CLOSE
    // (the pause menu's Shop tile comes here already paused).
    if (!open && !game.paused) {
      game.paused = true;
      pausedHere = true;
    }
    if (!open && freshOpen) freshOpen();
    open = true;
    panel.classList.add('rw-shop-open');
    paint();
    return true;
  }
  function close() {
    open = false;
    if (panel) panel.classList.remove('rw-shop-open');
    if (pausedHere && !(game.menu && game.menu.isOpen && game.menu.isOpen())) game.paused = false;
    pausedHere = false;
  }

  // The weapon wheel shows a lock and the price (ui/touch.js).
  if (game.touch && game.touch.setWeaponLock) game.touch.setWeaponLock(lockPrice);

  let seenArms = null, noGunT = 0;
  // One video at a time across every offer (fuel, ammo, unlocks, rewards).
  const ledger = game.adLedger || (game.adLedger = createRewardLedger());
  const videoBlocked = () => !!game.testMode || !game.ads || (game.player && game.player.wanted > 0);
  // Open by a medal or story reward (systems/custom.js sets game.custom.opensKey).
  const ctx = { ads: null, ex: null, granted: null, open: (key) => !!(game.custom && game.custom.opensKey && game.custom.opensKey(key)) };
  const sys = {
    name: 'wallet',
    game,
    get balance() { return bal(); },
    /** The shop state of one key (core/offers.js). `out` is reused when given. */
    offer(key, out = null) {
      ctx.ads = adsOf(game);
      ctx.ex = game.explore && game.explore.state ? game.explore.state : null;
      const st = game.progress && game.progress.story;
      ctx.granted = st && Array.isArray(st.granted) ? st.granted : null;
      return offerFor(wal(), total(), key, ctx, out);
    },
    purchase,
    /**
     * One optional video toward an advanced car or a look (VIDEO_UNLOCK;
     * never the three achievement cars, which only play earns). The item is
     * owned when enough videos are done; an owned item never shows another.
     * Resolves with an AD_ code, or 'owned'.
     */
    videoUnlock(key) {
      const w = wal();
      const need = Object.prototype.hasOwnProperty.call(VIDEO_UNLOCK, key) ? VIDEO_UNLOCK[key] : 0;
      if (!w || !need) return Promise.resolve(AD_OFF);
      if (owns(w, key) || ctx.open(key)) return Promise.resolve('owned');
      return watchForReward(ledger, game.ads, 'unlock', () => {
        const a = adsOf(game);
        const n = Math.min(need, (a.unlock[key] | 0) + 1);
        a.unlock[key] = n;
        if (n >= need && grantOwned(w, key) && game.events) game.events.emit('unlocked', key);
        if (game.events) game.events.emit('progress');
      }, videoBlocked(), adOpts(game));
    },
    /**
     * Doubles a reward just paid (a job, a fare streak) for one optional
     * video. `claim` names that reward once (a second claim is refused, also
     * after a reload). The extra goes to spendable points only: the
     * lifetime score, records and medals stay what play earned.
     */
    doubleReward(claim, points) {
      const w = wal();
      if (!w || typeof claim !== 'string' || !claim || !(points > 0)) return Promise.resolve(AD_OFF);
      const extra = Math.min(DOUBLE_MAX, Math.round(points));
      return watchForReward(ledger, game.ads, 'double-reward', () => {
        earn(w, extra);
        if (game.events) game.events.emit('progress');
      }, videoBlocked(), adOpts(game, claim));
    },
    get open() { return open; },
    owns: (key) => { const w = wal(); return !!w && owns(w, key); },
    priceOf,
    weaponLocked,
    lockPrice,
    buy: purchase,
    // Points for something with no fixed key (a tuning level, systems/tuning.js). False when short.
    spendPoints(points, reason = 'Tuning') {
      const w = wal();
      if (!w || !spend(w, total(), points)) return false;
      refill();
      if (game.events) {
        game.events.emit('bought', reason, points);
        game.events.emit('progress');
      }
      return true;
    },
    // Points earned by a job (systems/jobs.js). Banked through the score, whose lifetime
    // total the balance counts; straight into the wallet when no score system runs.
    // Returns how much the balance rose.
    pay(points, reason = 'Job', x = 0, z = 0) {
      const before = bal();
      if (game.score && game.score.add) game.score.add(points, reason, x, z, true);
      else { const w = wal(); if (w) earn(w, points); }
      if (game.events) game.events.emit('progress');
      return bal() - before;
    },
    openShop,
    closeShop: close,
    equip,
    pickOnFootOnly,
    weaponCount: WEAPON_IDS.length,
    ownedWeapons() { let n = 0; for (const id of WEAPON_IDS) if (!weaponLocked(id)) n++; return n; },
    get unlimited() { return unlimited(); },
    fixedUpdate() {
      refill(); // shops that buy through core/shopstock.js are caught here
      const b = bal();
      const hs = game.hudState;
      if (hs) hs.points = b;
      // A locked weapon never stays in the hand (a new game starts with the wrench).
      const p = game.player;
      const w = p && p.walker;
      const arms = w && w.arms;
      const fresh = !!arms && arms !== seenArms;
      if (fresh) {
        // New arms (a load, a respawn): back to the weapon the save remembers.
        seenArms = arms;
        const s = wal();
        if (s && s.hand && WEAPONS[s.hand] && !weaponLocked(s.hand)) arms.weapon = s.hand;
        if (s && s.gun && WEAPONS[s.gun] && WEAPONS[s.gun].driveBy && !weaponLocked(s.gun)) arms.lastGun = s.gun;
      }
      if (arms && !p.vehicle && weaponLocked(arms.weapon)) {
        if (game.combat && game.combat.pickWeapon) game.combat.pickWeapon('wrench');
        else arms.weapon = 'wrench';
      }
      if (arms) {
        // The drive-by gun is never a locked one while another is owned.
        if (weaponLocked(arms.lastGun)) {
          for (const id of WEAPON_IDS) if (WEAPONS[id].driveBy && !weaponLocked(id)) { arms.lastGun = id; break; }
        }
        remember(arms, fresh); // the first look at new arms is not a change worth a save
        // FIRE in a car or boat with no drive-by weapon owned: say why nothing happens.
        if (noGunT > 0) noGunT--;
        else if (driving() && weaponLocked(arms.lastGun) && game.input && game.input.held && game.input.held('fire')) {
          noGunT = 240;
          toast('No drive-by weapon yet. Buy one in the Shop (pause menu)', 3);
        }
      }
      if (open && b !== shownBal) paint();
    },
  };
  game.wallet = sys;
  return sys;
}
