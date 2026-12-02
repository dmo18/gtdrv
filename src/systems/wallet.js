// Points as currency in the running game (rules: core/wallet.js). Keeps the
// balance on the HUD, answers "is this weapon locked", sells weapons through
// a small buy panel and keeps a locked weapon out of the player's hand.
// Cars have prices (core/wallet.js) but are sold by the showroom (D2).
//
// The logic runs in node tests: the panel is built only when `document`
// and a UI root exist, and only when it is first opened.
import { WEAPONS, WEAPON_IDS } from '../core/weapons.js';
import { defaultWallet, balance, buy, owns, priceOf, weaponKey, BUY_OK, BUY_POOR } from '../core/wallet.js';

const fmt = (n) => Math.floor(n).toLocaleString('en-US');
const LOCK_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor"/><path d="M5.2 7V5a2.8 2.8 0 0 1 5.6 0v2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';

// Every touch target is at least 48 px tall; the panel fits 690 x 280.
const CSS = `
.rw-shop { position: absolute; inset: 0; z-index: 45; display: none; align-items: center; justify-content: center;
  background: rgba(4, 6, 10, 0.55); pointer-events: auto; touch-action: none;
  font: 700 12px/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #f2f4f7; }
.rw-shop.rw-shop-open { display: flex; }
.rw-shop-box { width: min(520px, calc(100% - 32px)); max-height: calc(100% - 12px); box-sizing: border-box; padding: 8px 10px;
  background: rgba(12, 16, 22, 0.96); border: 1.5px solid rgba(255, 255, 255, 0.3); border-radius: 12px; }
.rw-shop-head { display: flex; justify-content: space-between; align-items: baseline; height: 22px; font-size: 13px; letter-spacing: 0.06em; }
.rw-shop-bal { font-size: 14px; }
.rw-shop-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin: 4px 0 6px; }
.rw-shop-item { min-height: 48px; padding: 4px 6px; border-radius: 9px; border: 2px solid rgba(255, 255, 255, 0.22);
  background: rgba(255, 255, 255, 0.07); color: inherit; font: inherit; text-align: left; display: flex; flex-direction: column; justify-content: center; gap: 3px; }
.rw-shop-item small { font-size: 11px; font-weight: 600; opacity: 0.85; display: flex; align-items: center; gap: 3px; }
.rw-shop-item svg { width: 12px; height: 12px; }
.rw-shop-item.rw-locked { background: rgba(0, 0, 0, 0.35); }
.rw-shop-item.rw-locked small { color: #ffc46b; opacity: 1; }
.rw-shop-item.rw-pick { border-color: #e2733a; box-shadow: 0 0 0 2px rgba(242, 141, 85, 0.4); }
.rw-shop-foot { display: flex; align-items: center; gap: 8px; }
.rw-shop-msg { flex: 1; font-weight: 600; font-size: 12px; }
.rw-shop-btn { min-width: 104px; height: 48px; border-radius: 10px; border: 1.5px solid rgba(255, 255, 255, 0.35);
  background: rgba(255, 255, 255, 0.1); color: inherit; font: inherit; font-size: 14px; letter-spacing: 0.05em; }
.rw-shop-buy { background: #e2733a; border-color: #ffd7bf; color: #14100c; }
.rw-shop-buy:disabled { background: rgba(255, 255, 255, 0.08); border-color: rgba(255, 255, 255, 0.18); color: rgba(255, 255, 255, 0.45); }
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

  // Put a weapon in the player's hand (on foot) or make it the drive-by gun.
  function equip(id) {
    const p = game.player;
    const w = p && p.walker;
    if (!w || !w.arms || weaponLocked(id)) return;
    if (!p.vehicle) {
      if (game.combat && game.combat.pickWeapon) game.combat.pickWeapon(id);
    } else if (WEAPONS[id].driveBy) w.arms.lastGun = id;
  }

  // ---- the buy panel (DOM, optional) ----
  let panel = null, balEl = null, msgEl = null, buyBtn = null, picked = '', open = false, shownBal = -1;
  const items = {};
  function paint() {
    if (!panel) return;
    const b = bal();
    shownBal = b;
    balEl.textContent = fmt(b) + ' POINTS';
    for (const id of WEAPON_IDS) {
      const locked = weaponLocked(id);
      const it = items[id];
      it.el.classList.toggle('rw-locked', locked);
      it.el.classList.toggle('rw-pick', id === picked);
      it.el.setAttribute('aria-label', WEAPONS[id].name + (locked ? ', locked, ' + fmt(priceOf(weaponKey(id))) + ' points' : ', owned'));
      const text = locked ? fmt(priceOf(weaponKey(id))) : 'OWNED';
      if (it.text !== text) {
        it.text = text;
        it.sub.innerHTML = (locked ? LOCK_SVG : '') + '<span>' + text + '</span>';
      }
    }
    const lockedPick = !!picked && weaponLocked(picked);
    const price = lockedPick ? priceOf(weaponKey(picked)) : 0;
    buyBtn.disabled = !lockedPick || price > b;
    buyBtn.textContent = lockedPick ? 'BUY ' + fmt(price) : 'BUY';
    if (lockedPick) msgEl.textContent = price > b ? 'Not enough points for the ' + WEAPONS[picked].name : WEAPONS[picked].name + ' is locked';
    else if (!msgEl.textContent) msgEl.textContent = 'Pick a locked weapon to buy it';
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
      b.addEventListener('click', () => {
        if (weaponLocked(id)) {
          picked = id;
          msgEl.textContent = '';
          paint();
        } else {
          equip(id);
          close();
        }
      });
    }
    const foot = mk('div', 'rw-shop-foot', box);
    msgEl = mk('div', 'rw-shop-msg', foot);
    msgEl.setAttribute('aria-live', 'polite');
    buyBtn = mk('button', 'rw-shop-btn rw-shop-buy', foot, 'BUY');
    buyBtn.type = 'button';
    buyBtn.addEventListener('click', () => {
      const id = picked;
      if (!id || !weaponLocked(id)) return;
      const r = purchase(weaponKey(id));
      if (r === BUY_OK) {
        equip(id);
        msgEl.textContent = 'Bought the ' + WEAPONS[id].name;
        if (game.hud && game.hud.toast) game.hud.toast('Bought: ' + WEAPONS[id].name, 2);
      } else msgEl.textContent = 'Not enough points';
      paint();
    });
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
    open = true;
    panel.classList.add('rw-shop-open');
    paint();
    return true;
  }
  function close() {
    open = false;
    if (panel) panel.classList.remove('rw-shop-open');
  }

  // The weapon wheel shows a lock and the price (ui/touch.js).
  if (game.touch && game.touch.setWeaponLock) game.touch.setWeaponLock(lockPrice);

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
    openShop,
    closeShop: close,
    fixedUpdate() {
      const b = bal();
      const hs = game.hudState;
      if (hs) hs.points = b;
      // A locked weapon never stays in the hand (a new game starts with the wrench).
      const p = game.player;
      const w = p && p.walker;
      if (w && w.arms && !p.vehicle && weaponLocked(w.arms.weapon)) {
        if (game.combat && game.combat.pickWeapon) game.combat.pickWeapon('wrench');
        else w.arms.weapon = 'wrench';
      }
      if (open && b !== shownBal) paint();
    },
  };
  game.wallet = sys;
  return sys;
}
