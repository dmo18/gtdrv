// Car damage that stays, in the running game (rules: core/wear.js). Each
// fixed step the player's car and the saved damage of its model are held
// together: a crash raises the saved damage, and nothing but a repair
// lowers it (Respawn, a fresh delivery, a garage, a reload or another car
// of the model all wear the same damage). Cars the player does not own
// (stolen, lent, a mission's) are not tracked. A running story mission
// neither repairs nor damages the player's own car: what happens there is
// on the house. Repairs live in the pause menu's Repair screen (points, an
// optional rewarded video, a free patch-up for a player who cannot pay),
// with the car stopped and no stars. The testing profile repairs for nothing.
//
// The logic runs in node tests: the menu screen is registered only when a
// menu exists.
import { defaultWear, wearOf, setWear, stepWear, crossedWarn, conditionPercent, repairPrice, patchReady, MAX_WEAR, FINE_BELOW, PATCH_TO, PATCH_COOLDOWN_S } from '../core/wear.js';
import { carKey, listPrice } from '../core/wallet.js';
import { createNoAds, createRewardLedger, watchForReward, AD_REWARDED, AD_CANCELED, AD_OFF, AD_BUSY, AD_LIMIT } from '../core/rewarded.js';
import { adOpts, adLeft, videosOn, videoWait, LOADING } from './adctx.js';

const fmt = (n) => Math.floor(n).toLocaleString('en-US');
export const STOP_SPEED = 1.5; // m/s: slower than this is pulled over
const EPS = 0.5; // health points: under this the car and the record agree

export function createRepair(game) {
  const ledger = game.adLedger || (game.adLedger = createRewardLedger()); // one video at a time, shared
  if (!game.ads) game.ads = createNoAds();
  const rec = () => {
    const p = game.progress;
    if (!p) return null;
    if (!p.wear || typeof p.wear.cars !== 'object' || p.wear.cars === null) p.wear = defaultWear();
    return p.wear;
  };
  const toast = (text, t = 3) => { if (game.hud && game.hud.toast) game.hud.toast(text, t); };
  const saved = () => { if (game.events) game.events.emit('progress'); };
  const maxOf = (v) => (v.spec && v.spec.health > 0 ? v.spec.health : 1);
  // A car a repair can be done on: the one the player sits in.
  const carOf = () => {
    const p = game.player;
    const v = p && p.vehicle;
    return v && (v.kind === 'car' || v.kind === 'bike') && v.spec && !v.removed ? v : null;
  };
  // Its damage is kept: a model the player owns, not a lent, mission or police car.
  const tracked = (v) => !v.loan && !v.storyCraft && !v.spec.police && !!game.wallet && !!game.wallet.owns && game.wallet.owns(carKey(v.spec.id));
  const missionOn = () => !!(game.story && game.story.active);
  const damageOf = (v) => (tracked(v) && !missionOn() ? Math.max(wearOf(rec(), v.spec.id), 1 - v.health / maxOf(v)) : 1 - v.health / maxOf(v));
  let dirty = false; // damage changed since the last save
  let wasMission = false;
  // A car that arrives damaged shows it (dents by the kept damage), once per car.
  let shown = null;
  const SHOW_FROM = 0.2;
  function showWear(v, d) {
    if (shown === v || !(d >= SHOW_FROM) || !v.mesh) return;
    const kind = game.kinds && game.kinds[v.kind];
    if (kind && kind.showWear) kind.showWear(v.mesh, d);
    shown = v;
  }

  function mend(v, left) {
    const w = rec();
    if (w && tracked(v)) setWear(w, v.spec.id, left);
    v.health = maxOf(v) * (1 - left);
    v.onFire = false;
    v.meshDirty = true;
    const kind = game.kinds && game.kinds[v.kind];
    if (v.mesh && kind && kind.clearDamage) kind.clearDamage(v.mesh);
    if (left > 0) shown = null; // patched up: the dents left are drawn again
    dirty = false;
    saved();
  }

  // Why a repair cannot be done now ('' = it can).
  function blocked() {
    const v = carOf();
    if (!v) return 'nocar';
    if (v.wrecked) return 'wrecked';
    if (v.loan || v.storyCraft || missionOn()) return 'mission';
    if (!(damageOf(v) >= FINE_BELOW)) return 'fine';
    if (Math.abs(v.speed || 0) > STOP_SPEED) return 'moving';
    const p = game.player;
    if ((game.police && game.police.stars > 0) || (p && p.wanted > 0)) return 'wanted';
    return '';
  }
  // The list price: the weekly special does not make that car's repairs cheaper.
  const priceNow = (v) => (game.testMode || !v ? 0 : repairPrice(damageOf(v), listPrice(carKey(v.spec.id))));
  const freeLeft = () => { const w = rec(); return w ? w.free : 0; };

  function repairWithPoints() {
    const why = blocked();
    if (why) return why;
    const v = carOf(), w = rec();
    const price = priceNow(v);
    if (game.testMode) { mend(v, 0); return 'ok'; }
    if (w.free > 0) { w.free--; mend(v, 0); return 'free'; }
    if (!game.wallet || !game.wallet.spendPoints || !game.wallet.spendPoints(price, 'Repair')) return 'poor';
    mend(v, 0);
    return 'ok';
  }
  // The same full repair as the points price, for one completed video.
  function repairWithVideo() {
    const v = carOf();
    const stop = !!game.testMode || !!blocked();
    return watchForReward(ledger, game.ads, 'repair', () => { if (v && !v.removed && !v.wrecked) mend(v, 0); }, stop, adOpts(game));
  }
  const canPay = (v) => !!game.testMode || freeLeft() > 0 || (!!game.wallet && game.wallet.balance >= priceNow(v));
  const patchOk = () => { const v = carOf(), w = rec(); return !!v && !!w && !blocked() && patchReady(w, damageOf(v), canPay(v)); };
  function patchUp() {
    if (!patchOk()) return false;
    rec().patchT = PATCH_COOLDOWN_S;
    mend(carOf(), PATCH_TO);
    return true;
  }

  // The menu's and the HUD's view: one object, filled in place.
  const VIEW = { car: false, label: '', condition: 100, damage: 0, price: 0, free: false, affordable: true, blocked: '', video: { offered: false, left: 0, waitS: 0 }, patch: { ready: false, waitS: 0, to: conditionPercent(PATCH_TO) } };
  function view() {
    const v = carOf(), w = rec();
    const d = v ? Math.max(0, Math.min(1, damageOf(v))) : 0;
    VIEW.car = !!v;
    VIEW.label = v ? v.spec.label || '' : '';
    VIEW.damage = d;
    VIEW.condition = conditionPercent(d);
    VIEW.blocked = blocked();
    VIEW.free = !!v && !game.testMode && freeLeft() > 0 && d >= FINE_BELOW;
    VIEW.price = VIEW.free ? 0 : priceNow(v);
    VIEW.affordable = VIEW.price <= 0 || (!!game.wallet && game.wallet.balance >= VIEW.price);
    VIEW.video.offered = videosOn(game) && VIEW.price > 0;
    adLeft(game, 'repair', VIEW.video);
    VIEW.patch.ready = patchOk();
    VIEW.patch.waitS = w ? Math.ceil(w.patchT) : 0;
    return VIEW;
  }

  // Getting in: the record decides (what hit the car while it stood empty is forgiven).
  if (game.events && game.events.on) game.events.on('enter', (v) => {
    const w = rec();
    if (!w || !v || v !== carOf() || v.wrecked || game.testMode || missionOn() || !tracked(v)) return;
    v.health = maxOf(v) * (1 - wearOf(w, v.spec.id));
  });
  if (game.events && game.events.on) game.events.on('exit', () => { if (dirty) { dirty = false; saved(); } });

  const sys = {
    name: 'repair',
    view,
    blocked,
    repairWithPoints,
    repairWithVideo,
    patchUp,
    get condition() { const v = carOf(); return v ? conditionPercent(damageOf(v)) : 100; },
    get hasCar() { return !!carOf(); },
    fixedUpdate(dt) {
      const w = rec();
      if (!w) return;
      stepWear(w, dt);
      const v = carOf();
      const mission = missionOn();
      if (!v || game.testMode || !tracked(v)) { wasMission = mission; return; }
      const max = maxOf(v), id = v.spec.id;
      const d = wearOf(w, id);
      const cap = max * (1 - d);
      if (mission) { wasMission = true; return; }
      if (wasMission) {
        // The mission is over: its dents are not the player's bill.
        wasMission = false;
        if (!v.wrecked) { v.health = cap; return; }
      }
      if (v.wrecked) {
        if (d < MAX_WEAR) { setWear(w, id, MAX_WEAR); saved(); }
        return;
      }
      showWear(v, d);
      if (v.health > cap + EPS) v.health = cap; // nothing but a repair mends it
      else if (v.health < cap - EPS) {
        const nd = Math.min(MAX_WEAR, 1 - v.health / max);
        setWear(w, id, nd);
        dirty = true;
        const mark = crossedWarn(d, nd);
        if (mark) {
          toast('Car ' + Math.round(mark * 100) + ' percent damaged. Pause to repair.', 4);
          dirty = false;
          saved();
        }
      }
    },
  };
  game.repair = sys;
  return sys;
}

const WHY = {
  nocar: 'Get in a car to repair it.',
  wrecked: 'This one is a wreck. Your own cars are delivered at Coral Motors.',
  mission: 'No repairs on a mission or in a lent car: its damage is not on your bill.',
  fine: 'Nothing to repair.',
  moving: 'Pull over first: the car has to stand still.',
  wanted: 'Lose the stars first.',
};

// The pause menu screen: the car's condition, the points repair, the
// optional video and the free patch-up. A no-op without a menu (node tests).
export function registerRepairScreen(game) {
  const menu = game.menu;
  if (!menu || !menu.registerScreen || typeof document === 'undefined') return false;
  menu.registerScreen({ id: 'repair', title: 'Repair', render(body, api) {
    const { h, button } = api;
    const rep = game.repair;
    const vw = rep.view();
    const msg = h('p', 'rw-menu-dim', '');
    msg.dataset.role = 'repair-msg';
    const head = h('p', '', vw.car ? (vw.label ? vw.label + ': ' : '') + 'condition ' + vw.condition + ' percent' + (game.testMode ? ' (testing: free repairs)' : '') : 'No car');
    head.dataset.role = 'repair-level';
    body.appendChild(head);
    body.appendChild(h('p', 'rw-menu-dim', 'Damage stays with your car until it is repaired, and costs power. A new delivery or a respawn does not mend it.'));
    const stop = vw.blocked;
    const label = stop === 'fine' ? 'No damage' : vw.free ? 'Repair: free this once' : 'Repair: ' + fmt(vw.price) + ' pts';
    const pts = button(label, 'rw-menu-btn', () => {
      const r = rep.repairWithPoints();
      msg.textContent = r === 'ok' || r === 'free' ? 'Repaired.' : r === 'poor' ? 'Not enough points yet. Points come from driving, events and jobs.' : WHY[r] || '';
      if (r === 'ok' || r === 'free') api.rerender();
    });
    pts.dataset.role = 'repair-points';
    if (stop) pts.disabled = true;
    body.appendChild(pts);
    if (!stop && vw.video.offered) {
      const wait = videoWait(vw.video);
      const vid = button(wait ? 'Video repair: ' + wait : 'Watch a video: free repair', 'rw-menu-btn', () => {
        vid.disabled = true;
        msg.textContent = LOADING;
        rep.repairWithVideo().then((r) => {
          vid.disabled = false;
          msg.textContent = r === AD_REWARDED ? 'Repaired. Thanks for watching.' : r === AD_CANCELED ? 'Video closed early: no repair, nothing charged.' : r === AD_BUSY ? '' : r === AD_OFF ? 'Videos are off right now. Points always work.' : r === AD_LIMIT ? 'No more video repairs for now. Points always work.' : 'No video right now. Points always work.';
          if (r === AD_REWARDED) api.rerender();
        });
      });
      vid.dataset.role = 'repair-video';
      if (wait) vid.disabled = true;
      body.appendChild(vid);
    }
    if (vw.patch.ready) {
      const patch = button('Free patch-up (to ' + vw.patch.to + ' percent)', 'rw-menu-btn', () => { if (rep.patchUp()) api.rerender(); });
      patch.dataset.role = 'repair-patch';
      body.appendChild(patch);
    }
    if (stop && stop !== 'fine') msg.textContent = WHY[stop] || '';
    body.appendChild(msg);
  } });
  return true;
}
