// The pause menu's two optional-reward screens (v0.58 Agent 5): Ammo (refill
// one gun or all owned guns with points, or all with one optional video) and
// Bonus (double the points of the last finished job with one optional video).
// Both read the economy's own calls and never change prices or limits:
// systems/ammo.js view/refill/refillAll/refillWithVideo and systems/wallet.js
// doubleReward. A video button shows only when a provider is available and
// the testing profile is off; the shipped game has no provider (core/rewarded.js
// createNoAds), so there it shows nothing and the points paths stay.
// Videos are only ever offered here, in a menu the player opened.
// The bonus tracking runs without a DOM (node tests); the screens need a menu.
import { WEAPONS } from '../core/weapons.js';
import { GUN_IDS } from '../core/ammo.js';
import { weaponKey } from '../core/wallet.js';
import { AD_REWARDED, AD_CANCELED, AD_OFF, AD_BUSY, AD_LIMIT, AD_CLAIMED } from '../core/rewarded.js';
import { adsOf } from '../systems/adctx.js';
import { DOUBLE_MAX } from '../systems/wallet.js';

const fmt = (n) => Math.floor(n).toLocaleString('en-US');

/** The one-time claim id of a job payout: the job and the lifetime total right after it (never repeats). */
export const bonusClaim = (id, total) => 'job-' + id + '-' + Math.round(total);

/** The message for a video result, shared by both screens. */
export function videoText(r, done) {
  if (r === AD_REWARDED) return done;
  if (r === AD_CANCELED) return 'Video closed early: nothing given, nothing charged.';
  if (r === AD_BUSY) return '';
  if (r === AD_OFF) return 'Videos are off right now. Points always work.';
  if (r === AD_LIMIT) return 'No more videos for this right now. Points always work.';
  if (r === AD_CLAIMED) return 'That bonus was already taken.';
  return 'No video right now. Points always work.';
}

const videosOn = (game) => !game.testMode && !!game.ads && typeof game.ads.available === 'function' && game.ads.available();

/**
 * Tracks the last paid job as game.bonus ({ claim, points, name } or null) and
 * says whether its doubling can be offered now. Works without a DOM.
 */
export function trackBonus(game) {
  game.bonus = null;
  if (game.events && game.events.on) {
    game.events.on('jobDone', (id, result) => {
      const paid = result && result.paid > 0 ? result.paid : 0;
      if (!paid) return;
      const p = game.progress;
      const total = p && p.score ? p.score.total : 0;
      game.bonus = { claim: bonusClaim(id, total), points: Math.min(DOUBLE_MAX, Math.round(paid)), name: (result && result.name) || 'Job' };
    });
    // The Daily Three bonus (systems/daily.js): one claim per day, so it doubles once at most.
    game.events.on('dailyBonus', (day, paid) => {
      if (!(paid > 0)) return;
      game.bonus = { claim: 'daily-' + day, points: Math.min(DOUBLE_MAX, Math.round(paid)), name: 'Daily Three' };
    });
  }
  return game;
}

/** True when the Bonus screen has something to offer: a job paid, not yet doubled, videos on. */
export function bonusOffered(game) {
  const b = game.bonus;
  if (!b || !game.wallet || !game.wallet.doubleReward || !videosOn(game)) return false;
  const a = adsOf(game);
  return !(a && Array.isArray(a.claimed) && a.claimed.includes(b.claim));
}

/** The guns the player owns that use ammo (the order of core/ammo.js GUN_IDS). */
export function ownedGuns(game, out = []) {
  out.length = 0;
  const w = game.wallet;
  for (const id of GUN_IDS) if (!w || !w.owns || w.owns(weaponKey(id))) out.push(id);
  return out;
}

export function registerOfferScreens(game) {
  trackBonus(game);
  const menu = game.menu;
  if (!menu || !menu.registerScreen || typeof document === 'undefined') return false;

  menu.registerScreen({ id: 'ammo', title: 'Ammo', render(body, api) {
    const { h, button } = api;
    const ammo = game.ammo;
    const msg = h('p', 'rw-menu-dim', '');
    msg.dataset.role = 'ammo-msg';
    const guns = ownedGuns(game);
    if (game.testMode) body.appendChild(h('p', 'rw-menu-dim', 'Testing profile: ammo is unlimited.'));
    if (!guns.length) {
      const p = h('p', '', 'No guns yet. The Weapons tile sells them; the wrench never runs out.');
      p.dataset.role = 'ammo-none';
      body.appendChild(p);
      return;
    }
    let all = null;
    for (const id of guns) {
      const v = ammo.view(id);
      const row = h('div', 'rw-menu-setting');
      row.dataset.gun = id;
      const label = h('span', '', (WEAPONS[id] ? WEAPONS[id].name : id) + ': ' + (game.testMode ? 'unlimited' : v.rounds + ' / ' + v.max));
      const b = button(v.price > 0 ? 'Fill: ' + fmt(v.price) + ' pts' : 'Full', 'rw-menu-go', () => {
        const r = ammo.refill(id);
        msg.textContent = r === 'ok' ? 'Filled.' : r === 'poor' ? 'Not enough points yet. Points come from driving, events and jobs.' : '';
        if (r === 'ok') api.rerender();
      }, v.price > 0 ? 'Fill ' + (WEAPONS[id] ? WEAPONS[id].name : id) + ' for ' + fmt(v.price) + ' points' : 'Full');
      b.dataset.role = 'ammo-fill';
      if (v.price <= 0) b.disabled = true;
      row.append(label, b);
      body.appendChild(row);
      all = v;
    }
    const allPrice = all ? all.allPrice : 0;
    const fill = button(allPrice > 0 ? 'Fill every gun: ' + fmt(allPrice) + ' pts' : 'Every gun is full', 'rw-menu-btn', () => {
      const r = ammo.refillAll();
      msg.textContent = r === 'ok' ? 'Every gun filled.' : r === 'poor' ? 'Not enough points yet. Points come from driving, events and jobs.' : '';
      if (r === 'ok') api.rerender();
    });
    fill.dataset.role = 'ammo-all';
    if (allPrice <= 0) fill.disabled = true;
    body.appendChild(fill);
    if (allPrice > 0 && all.video.offered) {
      const left = all.video.left > 0 && !(all.video.waitS > 0);
      const vid = button(left ? 'Watch a video: fill every gun free' : 'Video refill: ' + (all.video.left > 0 ? 'ready in ' + Math.ceil(all.video.waitS / 60) + ' min' : 'none left today'), 'rw-menu-btn', () => {
        vid.disabled = true;
        ammo.refillWithVideo().then((r) => {
          vid.disabled = false;
          msg.textContent = videoText(r, 'Every gun filled. Thanks for watching.');
          if (r === AD_REWARDED) api.rerender();
        });
      });
      vid.dataset.role = 'ammo-video';
      if (!left) vid.disabled = true;
      body.appendChild(vid);
    }
    body.appendChild(msg);
  } });

  menu.registerScreen({ id: 'bonus', title: 'Bonus', render(body, api) {
    const { h, button } = api;
    const b = game.bonus;
    const msg = h('p', 'rw-menu-dim', '');
    msg.dataset.role = 'bonus-msg';
    if (!b || !bonusOffered(game)) {
      const p = h('p', '', 'Finish a job, then come back here to double its points with an optional video.');
      p.dataset.role = 'bonus-none';
      body.appendChild(p);
      body.appendChild(msg);
      return;
    }
    const head = h('p', '', b.name + ' paid ' + fmt(b.points) + ' pts.');
    head.dataset.role = 'bonus-last';
    body.appendChild(head);
    body.appendChild(h('p', 'rw-menu-dim', 'Optional: one video adds the same again to your points. Records and medals stay as you earned them.'));
    const vid = button('Watch a video: +' + fmt(b.points) + ' pts', 'rw-menu-btn rw-menu-primary', () => {
      vid.disabled = true;
      game.wallet.doubleReward(b.claim, b.points).then((r) => {
        vid.disabled = false;
        msg.textContent = videoText(r, 'Doubled. Thanks for watching.');
        if (r === AD_REWARDED || r === AD_CLAIMED) {
          game.bonus = null;
          api.rerender();
          const m = body.querySelector('[data-role="bonus-msg"]');
          if (m) m.textContent = videoText(r, 'Doubled. Thanks for watching.');
        }
      });
    }, 'Watch a video to add ' + fmt(b.points) + ' points');
    vid.dataset.role = 'bonus-video';
    body.appendChild(vid);
    body.appendChild(msg);
  } });
  return true;
}
