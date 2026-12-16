// The shared fuel reserve in the running game (rules: core/fuel.js). The
// player's car draws from progress.fuel each fixed step; an empty reserve
// makes the car limp (entities/vehicle.js reads v.fuelLimp). Toasts as it
// falls past 25 and 10 percent and when it runs out. Refills live in the
// pause menu's Fuel screen (points, an optional rewarded video, a free
// emergency can), never during driving. The testing profile
// (core/testmode.js) never burns and never shows videos.
//
// The logic runs in node tests: the menu screen is registered only when a
// menu exists.
import { defaultFuel, burn, isEmpty, percent, crossedLow, refillPrice, fillUp, canReady, useCan, FUEL_MAX, EMERGENCY_FILL } from '../core/fuel.js';
import { createNoAds, createRewardLedger, watchForReward, AD_REWARDED, AD_CANCELED, AD_OFF, AD_BUSY } from '../core/rewarded.js';

const fmt = (n) => Math.floor(n).toLocaleString('en-US');

export function createFuel(game) {
  const ledger = createRewardLedger();
  if (!game.ads) game.ads = createNoAds(); // the shipped game: no ad network (core/rewarded.js)
  const reserve = () => {
    const p = game.progress;
    if (!p) return null;
    if (!p.fuel || typeof p.fuel.level !== 'number') p.fuel = defaultFuel();
    return p.fuel;
  };
  const toast = (text, t = 3) => { if (game.hud && game.hud.toast) game.hud.toast(text, t); };
  const saved = () => { if (game.events) game.events.emit('progress'); };
  let limping = null; // the car marked v.fuelLimp, cleared when the player leaves it
  let emptyTold = false;

  function setLimp(v) {
    if (limping && limping !== v) limping.fuelLimp = false;
    limping = v;
    if (v) v.fuelLimp = true;
  }

  function refillWithPoints() {
    const f = reserve();
    if (!f) return 'none';
    if (game.testMode) { fillUp(f); return 'ok'; }
    const price = refillPrice(f);
    if (price <= 0) return 'full';
    if (!game.wallet || !game.wallet.spendPoints || !game.wallet.spendPoints(price, 'Fuel')) return 'poor';
    fillUp(f);
    emptyTold = false;
    saved();
    return 'ok';
  }
  // The same full refill as the points price, for one completed video.
  function refillWithVideo() {
    const f = reserve();
    const p = game.player;
    const blocked = !!game.testMode || !f || (p && p.wanted > 0);
    return watchForReward(ledger, game.ads, 'fuel-refill', () => { fillUp(f); emptyTold = false; saved(); }, blocked);
  }
  function emergencyCan() {
    const f = reserve();
    if (!f || !useCan(f)) return false;
    emptyTold = false;
    saved();
    return true;
  }

  const sys = {
    name: 'fuel',
    ledger,
    get level() { const f = reserve(); return f ? f.level : FUEL_MAX; },
    get percent() { return percent(reserve()); },
    get empty() { return isEmpty(reserve()); },
    get price() { const f = reserve(); return f ? refillPrice(f) : 0; },
    get canReady() { const f = reserve(); return !!f && canReady(f); },
    videoOffered: () => !game.testMode && !!game.ads && game.ads.available(),
    refillWithPoints,
    refillWithVideo,
    emergencyCan,
    fixedUpdate(dt) {
      const f = reserve();
      if (!f) return;
      const p = game.player;
      const v = p && p.vehicle;
      const car = v && v.kind === 'car' && !v.wrecked ? v : null;
      if (!car || game.testMode) {
        burn(f, 0, dt, false); // the free can's cooldown still runs
        if (limping && limping !== car) setLimp(null);
        if (car && game.testMode) { f.level = FUEL_MAX; car.fuelLimp = false; }
        return;
      }
      const meters = Math.hypot(car.x - car.px, car.z - car.pz);
      const before = burn(f, meters, dt, true);
      const mark = crossedLow(before, f.level);
      if (mark) { toast('Fuel ' + mark + ' percent. Refill in the pause menu (Fuel).', 3); saved(); }
      if (isEmpty(f)) {
        if (limping !== car) setLimp(car);
        if (!emptyTold) { emptyTold = true; toast('Out of fuel: the car crawls. Pause, Fuel: refill or take the free can.', 4); saved(); }
      } else if (limping) setLimp(null);
    },
  };
  game.fuel = sys;
  return sys;
}

// The pause menu screen: the level, the points refill, the optional video
// and the free can. A no-op without a menu (node tests).
export function registerFuelScreen(game) {
  const menu = game.menu;
  if (!menu || !menu.registerScreen || typeof document === 'undefined') return false;
  menu.registerScreen({ id: 'fuel', title: 'Fuel', render(body, api) {
    const { h, button } = api;
    const fuel = game.fuel;
    const msg = h('p', 'rw-menu-dim', '');
    msg.dataset.role = 'fuel-msg';
    const head = h('p', '', 'Fuel ' + fuel.percent + ' percent' + (game.testMode ? ' (testing: unlimited)' : ''));
    head.dataset.role = 'fuel-level';
    body.appendChild(head);
    body.appendChild(h('p', 'rw-menu-dim', 'One reserve for every car you drive, bought or borrowed.'));
    const price = fuel.price;
    const pts = button(price > 0 ? 'Fill up: ' + fmt(price) + ' pts' : 'Full', 'rw-menu-btn', () => {
      const r = fuel.refillWithPoints();
      msg.textContent = r === 'ok' ? 'Filled up.' : r === 'poor' ? 'Not enough points yet. Points come from driving, events and jobs.' : '';
      if (r === 'ok') api.rerender();
    });
    pts.dataset.role = 'fuel-points';
    if (price <= 0) pts.disabled = true;
    body.appendChild(pts);
    if (price > 0 && fuel.videoOffered()) {
      const vid = button('Watch a video: free fill up', 'rw-menu-btn', () => {
        vid.disabled = true;
        fuel.refillWithVideo().then((r) => {
          vid.disabled = false;
          msg.textContent = r === AD_REWARDED ? 'Filled up. Thanks for watching.' : r === AD_CANCELED ? 'Video closed early: no refill, nothing charged.' : r === AD_BUSY ? '' : r === AD_OFF ? 'Videos are off right now. Points always work.' : 'No video right now. Points always work.';
          if (r === AD_REWARDED) api.rerender();
        });
      });
      vid.dataset.role = 'fuel-video';
      body.appendChild(vid);
    }
    if (fuel.canReady) {
      const can = button('Free emergency can (' + EMERGENCY_FILL + ' percent)', 'rw-menu-btn', () => { if (fuel.emergencyCan()) api.rerender(); });
      can.dataset.role = 'fuel-can';
      body.appendChild(can);
    }
    body.appendChild(msg);
  } });
  return true;
}
