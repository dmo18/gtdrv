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
import { defaultWallet, balance, buy, owns, priceOf, weaponKey, BUY_OK, BUY_POOR, earn } from '../core/wallet.js';

const fmt = (n) => Math.floor(n).toLocaleString('en-US');
const LOCK_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor"/><path d="M5.2 7V5a2.8 2.8 0 0 1 5.6 0v2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';

// Every touch target is at least 48 px tall; the panel fits 690 x 280.
const CSS = `
.rw-shop { position: absolute; inset: 0; z-index: 45; display: none; align-items: center; justify-content: center;
  background: rgba(4, 6, 10, 0.55); pointer-events: auto; touch-action: none;
  font: 700 12px/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #f2f4f7; }
.rw-shop.rw-shop-open { display: flex; }
.rw-shop-box { width: min(600px, calc(100% - 32px)); max-height: calc(100% - 12px); box-sizing: border-box; padding: 8px 10px;
  background: rgba(12, 16, 22, 0.96); border: 1.5px solid rgba(255, 255, 255, 0.3); border-radius: 12px; }
.rw-shop-head { display: flex; justify-content: space-between; align-items: baseline; height: 22px; font-size: 13px; letter-spacing: 0.06em; }
.rw-shop-bal { font-size: 14px; }
.rw-shop-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin: 4px 0 6px; }
.rw-shop-item { min-height: 48px; padding: 4px 6px; border-radius: 9px; border: 2px solid rgba(255, 255, 255, 0.22);
  background: rgba(255, 255, 255, 0.07); color: inherit; font: inherit; text-align: left; overflow: hidden; display: flex; flex-direction: column; justify-content: center; gap: 3px; }
.rw-shop-item small { font-size: 11px; font-weight: 600; opacity: 0.85; display: flex; align-items: center; gap: 3px; }
.rw-shop-item small i { font-style: normal; margin-left: auto; padding-left: 4px; font-size: 9.5px; letter-spacing: 0.03em; color: #f2f4f7; opacity: 0.7; white-space: nowrap; }
.rw-shop-item small u { text-decoration: none; padding: 1px 5px; border-radius: 5px; background: #e2733a; color: #14100c; font-weight: 800; }
.rw-shop-item.rw-poor small u { background: rgba(255, 255, 255, 0.15); color: rgba(255, 255, 255, 0.55); }
.rw-shop-item.rw-hand { border-color: #8fd18a; }
.rw-shop-item svg { width: 12px; height: 12px; }
.rw-shop-item.rw-locked { background: rgba(0, 0, 0, 0.35); }
.rw-shop-item.rw-locked small { color: #ffc46b; opacity: 1; }
.rw-shop-item.rw-pick { border-color: #e2733a; box-shadow: 0 0 0 2px rgba(242, 141, 85, 0.4); }
.rw-shop-foot { display: flex; align-items: center; gap: 8px; }
.rw-shop-msg { flex: 1; font-weight: 600; font-size: 12px; }
.rw-shop-btn { min-width: 104px; height: 48px; border-radius: 10px; border: 1.5px solid rgba(255, 255, 255, 0.35);
  background: rgba(255, 255, 255, 0.1); color: inherit; font: inherit; font-size: 14px; letter-spacing: 0.05em; }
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
  const where = (id) => (WEAPONS[id].driveBy ? 'FOOT + DRIVE-BY' : 'FOOT ONLY');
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
  let panel = null, balEl = null, msgEl = null, picked = '', open = false, shownBal = -1, pausedHere = false;
  const items = {};
  function paint() {
    if (!panel) return;
    const b = bal();
    shownBal = b;
    balEl.textContent = fmt(b) + ' POINTS';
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
      const state = locked ? fmt(price) : id === hand ? 'IN HAND' : 'OWNED';
      it.el.setAttribute('aria-label', WEAPONS[id].name + (locked ? ', locked, buy for ' + fmt(price) + ' points' : ', ' + state.toLowerCase()) + ', ' + (WEAPONS[id].driveBy ? 'on foot and drive-by' : 'on foot only'));
      const text = state + (locked && price > b ? '!' : '');
      if (it.text !== text) {
        it.text = text;
        it.sub.innerHTML = (locked ? LOCK_SVG : '') + '<span>' + state + '</span>' + (locked ? '<u>BUY</u>' : '') + '<i>' + where(id) + '</i>';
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
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    panel = mk('div', 'rw-shop', uiRoot);
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Buy weapons');
    const box = mk('div', 'rw-shop-box', panel);
    const head = mk('div', 'rw-shop-head', box);
    mk('span', '', head, 'WEAPONS');
    balEl = mk('span', 'rw-shop-bal', head);
    const grid = mk('div', 'rw-shop-grid', box);
    for (const id of WEAPON_IDS) {
      const b = mk('button', 'rw-shop-item', grid);
      b.type = 'button';
      b.dataset.weapon = id;
      mk('span', '', b, WEAPONS[id].name);
      items[id] = { el: b, sub: mk('small', '', b), text: '' };
      b.addEventListener('click', () => tapItem(id));
    }
    const foot = mk('div', 'rw-shop-foot', box);
    msgEl = mk('div', 'rw-shop-msg', foot);
    msgEl.setAttribute('aria-live', 'polite');
    const closeBtn = mk('button', 'rw-shop-btn rw-shop-close', foot, 'CLOSE');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', close);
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
  const sys = {
    name: 'wallet',
    game,
    get balance() { return bal(); },
    get open() { return open; },
    owns: (key) => { const w = wal(); return !!w && owns(w, key); },
    priceOf,
    weaponLocked,
    lockPrice,
    buy: purchase,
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
    fixedUpdate() {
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
