// The shared fuel reserve in the running game (rules: core/fuel.js). The
// player's car draws from progress.fuel each fixed step; an empty reserve
// makes the car limp (entities/vehicle.js reads v.fuelLimp). Toasts as it
// falls past 25 and 10 percent and when it runs out; the gauge's REFUEL button
// (ui/fuelgauge.js) is the one-tap way there. Refills live in the
// pause menu's Fuel screen (points, an optional rewarded video, a free
// emergency can), never during driving. The testing profile
// (core/testmode.js) never burns and never shows videos.
//
// The logic runs in node tests: the menu screen is registered only when a
// menu exists.
import { pic } from '../ui/giftscreen.js';
import { menuPic } from '../ui/menupics.js';
import { defaultFuel, burn, isEmpty, percent, crossedLow, refillPrice, fillUp, canReady, useCan, FUEL_MAX, EMERGENCY_FILL, LOW_AT } from '../core/fuel.js';
import { createNoAds, createRewardLedger, watchForReward, stepAds, AD_REWARDED, AD_CANCELED, AD_OFF, AD_BUSY, AD_LIMIT } from '../core/rewarded.js';
import { adOpts, adLeft, videosOn, videoWait, LOADING } from './adctx.js';

const fmt = (n) => Math.floor(n).toLocaleString('en-US');

export function createFuel(game) {
  const ledger = game.adLedger || (game.adLedger = createRewardLedger()); // one video at a time, shared
  if (!game.ads) game.ads = createNoAds(); // no provider given: no videos (core/rewarded.js)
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
    return watchForReward(ledger, game.ads, 'fuel-refill', () => { fillUp(f); emptyTold = false; saved(); }, blocked, adOpts(game));
  }
  // Can the player pay for a full refill now? Then the free can is not offered (core/fuel.js canReady).
  const canPay = (f) => !game.testMode && !!game.wallet && game.wallet.balance >= refillPrice(f);
  function emergencyCan() {
    const f = reserve();
    if (!f || !useCan(f, canPay(f))) return false;
    emptyTold = false;
    saved();
    return true;
  }

  // The HUD's view (docs/ECONOMY.md interface): one object, filled in place.
  const VIEW = { percent: 100, low: false, critical: false, empty: false, price: 0, affordable: true, video: { offered: false, left: 0, waitS: 0 }, can: { ready: false, waitS: 0, fill: EMERGENCY_FILL } };
  let lastPct = -1;
  function view() {
    const f = reserve();
    const pct = percent(f);
    VIEW.percent = pct;
    VIEW.low = pct <= LOW_AT[0];
    VIEW.critical = pct <= LOW_AT[1];
    VIEW.empty = isEmpty(f);
    VIEW.price = game.testMode || !f ? 0 : refillPrice(f);
    VIEW.affordable = VIEW.price <= 0 || (!!game.wallet && game.wallet.balance >= VIEW.price);
    VIEW.video.offered = sys.videoOffered() && VIEW.price > 0;
    adLeft(game, 'fuel-refill', VIEW.video);
    VIEW.can.ready = !!f && canReady(f, canPay(f));
    VIEW.can.waitS = f ? Math.ceil(f.canT) : 0;
    return VIEW;
  }

  const sys = {
    name: 'fuel',
    ledger,
    view,
    get level() { const f = reserve(); return f ? f.level : FUEL_MAX; },
    get percent() { return percent(reserve()); },
    get empty() { return isEmpty(reserve()); },
    get price() { const f = reserve(); return f ? refillPrice(f) : 0; },
    get canReady() { const f = reserve(); return !!f && canReady(f, canPay(f)); },
    videoOffered: () => videosOn(game),
    refillWithPoints,
    refillWithVideo,
    /** A full reserve at no charge (a video the need-offer card showed: systems/needoffers.js). */
    fillFree() { const r = reserve(); if (r) { fillUp(r); emptyTold = false; saved(); } },
    emergencyCan,
    fixedUpdate(dt) {
      const f = reserve();
      if (!f) return;
      if (game.progress.ads) stepAds(game.progress.ads, dt); // the video cooldowns (core/rewarded.js), every placement
      if (game.ads && game.ads.tick) game.ads.tick(); // the game runs: a video still loading must not open over it
      const pc = percent(f);
      if (pc !== lastPct) { lastPct = pc; if (game.events) game.events.emit('fuel', pc); }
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
      if (mark) { toast('Fuel ' + mark + ' percent. Tap REFUEL to fill up.', 4); saved(); }
      if (isEmpty(f)) {
        if (limping !== car) setLimp(car);
        if (!emptyTold) { emptyTold = true; toast('Out of fuel. Tap REFUEL to fill up.', 6); saved(); }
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
    // The tank as a gauge, not a sentence (D 2026-12-30: "way too texty"): pump, bar, percent.
    if (!document.getElementById('rw-fuelscreen-style')) {
      const st = document.createElement('style');
      st.id = 'rw-fuelscreen-style';
      st.textContent = '.rw-fs-gauge{display:flex;align-items:center;gap:14px;margin:2px 0 6px}.rw-fs-gauge svg{width:40px;height:40px;fill:none;stroke:#5ee6e0;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;flex:0 0 auto}'
        + '.rw-fs-bar{flex:1 1 auto;height:22px;border-radius:11px;background:rgba(160,140,255,0.22);overflow:hidden}.rw-fs-bar i{display:block;height:100%;border-radius:11px;background:linear-gradient(90deg,#19c3c0,#5ee6e0)}'
        + '.rw-fs-bar[data-level="low"] i{background:#ff5e5b}.rw-fs-bar[data-level="mid"] i{background:#ffd34d}.rw-fs-gauge b{font-size:28px;color:#fff;min-width:84px;text-align:right}'
        + '.rw-fs-acts{display:flex;flex-wrap:wrap;gap:10px;margin-top:10px}.rw-fs-acts svg{width:18px;height:18px;vertical-align:-3px;margin-right:6px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}';
      document.head.appendChild(st);
    }
    const pct = Math.max(0, Math.min(100, fuel.percent));
    const head = h('div', 'rw-fs-gauge', '');
    head.dataset.role = 'fuel-level';
    head.setAttribute('role', 'img');
    head.setAttribute('aria-label', 'Fuel ' + fuel.percent + ' percent' + (game.testMode ? ' (testing: unlimited)' : ''));
    const pump = h('span', '', '');
    pump.innerHTML = menuPic('fuel');
    const bar = h('span', 'rw-fs-bar', ''), fillEl = h('i', '', '');
    bar.dataset.level = pct < 15 ? 'low' : pct < 40 ? 'mid' : 'ok';
    fillEl.style.width = pct + '%';
    bar.appendChild(fillEl);
    head.append(pump, bar, h('b', '', game.testMode ? 'Full' : fuel.percent + '%'));
    body.appendChild(head);
    body.appendChild(h('p', 'rw-menu-dim', 'One tank for every car you drive.'));
    const acts = h('div', 'rw-fs-acts', '');
    const withPic = (b, name, text) => { b.innerHTML = pic(name); b.appendChild(document.createTextNode(text)); };
    const price = fuel.price;
    const pts = button('', 'rw-menu-btn' + (price > 0 ? ' rw-menu-primary' : ''), () => {
      const r = fuel.refillWithPoints();
      msg.textContent = r === 'ok' ? 'Filled up.' : r === 'poor' ? 'Not enough points yet. Points come from driving, events and jobs.' : '';
      if (r === 'ok') api.rerender();
    }, price > 0 ? 'Fill up for ' + fmt(price) + ' points' : 'Full');
    withPic(pts, price > 0 ? 'coin' : 'check', price > 0 ? 'Fill up  ' + fmt(price) : 'Full');
    pts.dataset.role = 'fuel-points';
    if (price <= 0) pts.disabled = true;
    acts.appendChild(pts);
    body.appendChild(acts);
    if (price > 0 && fuel.videoOffered()) {
      const wait = videoWait(fuel.view().video);
      const vid = button('', 'rw-menu-btn', () => {
        vid.disabled = true;
        msg.textContent = LOADING;
        fuel.refillWithVideo().then((r) => {
          vid.disabled = false;
          msg.textContent = r === AD_REWARDED ? 'Filled up. Thanks for watching.' : r === AD_CANCELED ? 'Video closed early: no refill, nothing charged.' : r === AD_BUSY ? '' : r === AD_OFF ? 'Videos are off right now. Points always work.' : r === AD_LIMIT ? 'No more video refills for now. Points always work.' : 'No video right now. Points always work.';
          if (r === AD_REWARDED) api.rerender();
        });
      });
      vid.setAttribute('aria-label', wait ? 'Video refill: ' + wait : 'Watch a video: free fill up');
      withPic(vid, 'play', wait ? 'Free: ' + wait : 'Free fill up');
      vid.dataset.role = 'fuel-video';
      if (wait) vid.disabled = true;
      acts.appendChild(vid);
    }
    if (fuel.canReady) {
      const can = button('', 'rw-menu-btn', () => { if (fuel.emergencyCan()) api.rerender(); }, 'Free emergency can (' + EMERGENCY_FILL + ' percent)');
      withPic(can, 'can', 'Free can  +' + EMERGENCY_FILL + '%');
      can.dataset.role = 'fuel-can';
      acts.appendChild(can);
    }
    body.appendChild(msg);
  } });
  return true;
}
