// The pause menu's Gift screen (systems/gift.js; D 2026-12-30): the seven
// day ladder, today's gift and the one optional video that doubles it.
import { AD_REWARDED, AD_CLAIMED } from '../core/rewarded.js';
import { LOADING } from '../systems/adctx.js';
import { videoText } from './offers.js';

const fmt = (n) => Math.floor(n).toLocaleString('en-US');
const STYLE_ID = 'rw-gift-style';
const CSS = `
.rw-gift-row { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; margin: 4px 0 10px; }
.rw-gift-day { border: 1.5px solid rgba(160,140,255,0.35); border-radius: 12px; padding: 7px 2px; text-align: center; font-size: 12px; line-height: 1.35; color: #cfc8ee; }
.rw-gift-day b { display: block; font-size: 14px; color: #fff; }
.rw-gift-day.rw-gift-done { opacity: 0.5; }
.rw-gift-day.rw-gift-now { border-color: #ffd34d; background: rgba(255,211,77,0.14); color: #ffe9a6; }
.rw-gift-day.rw-gift-top b { color: #5ee6e0; }
`;

/** The subtitle of the hub's Gift tile. */
export function giftSub(gift) {
  if (gift.ready) return 'Day ' + gift.next + ' ready';
  const d = gift.doubleOffer();
  return d ? '2x +' + fmt(d) : 'Tomorrow';
}

export function registerGiftScreen(game, menu) {
  if (!menu || !menu.registerScreen || !game.gift) return false;
  if (typeof document !== 'undefined' && document.head && !document.getElementById(STYLE_ID)) {
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  menu.registerScreen({ id: 'gift', title: 'Daily gift', render(body, api) {
    const { h, button } = api;
    const gift = game.gift;
    const ready = gift.ready;
    // The place lit on the ladder: the one to take now, or the one taken today.
    const now = ready ? gift.next : gift.taken;
    const row = h('div', 'rw-gift-row', '');
    row.dataset.role = 'gift-row';
    for (let i = 1; i <= gift.days; i++) {
      const top = i === gift.days;
      const done = ready ? i < now : i <= now;
      const d = h('div', 'rw-gift-day' + (top ? ' rw-gift-top' : '') + (i === now ? ' rw-gift-now' : done ? ' rw-gift-done' : ''), '');
      d.appendChild(h('b', '', 'Day ' + i));
      d.appendChild(h('span', '', '+' + fmt(gift.points(i)) + (top && !gift.shirtOwned ? ' and the shirt' : '')));
      row.appendChild(d);
    }
    body.appendChild(row);
    const msg = h('p', 'rw-menu-dim', '');
    msg.dataset.role = 'gift-msg';
    if (ready) {
      const take = button('Take the day ' + now + ' gift: +' + fmt(gift.points(now)) + ' pts', 'rw-menu-btn rw-menu-primary', () => {
        const r = gift.claim();
        api.rerender();
        const m = body.querySelector('[data-role="gift-msg"]');
        if (m && r) m.textContent = '+' + fmt(r.points) + ' points.' + (r.exclusive ? ' The ' + gift.exclusiveName + ' is yours: wear it at Seagrape Threads or a safehouse.' : '');
      });
      take.dataset.role = 'gift-take';
      body.appendChild(take);
    } else {
      const extra = gift.doubleOffer();
      if (extra) {
        const vid = button('Watch a video: double it, +' + fmt(extra) + ' pts', 'rw-menu-btn rw-menu-primary', () => {
          vid.disabled = true;
          msg.textContent = LOADING;
          gift.double().then((r) => {
            vid.disabled = false;
            msg.textContent = videoText(r, 'Doubled. Thanks for watching.');
            if (r === AD_REWARDED || r === AD_CLAIMED) {
              api.rerender();
              const m = body.querySelector('[data-role="gift-msg"]');
              if (m) m.textContent = videoText(r, 'Doubled. Thanks for watching.');
            }
          });
        }, 'Watch a video to add ' + fmt(extra) + ' points');
        vid.dataset.role = 'gift-video';
        body.appendChild(vid);
      }
      const p = h('p', '', 'Today\u2019s gift is taken. Day ' + gift.next + ' is here tomorrow.');
      p.dataset.role = 'gift-wait';
      body.appendChild(p);
    }
    body.appendChild(h('p', 'rw-menu-dim', 'One gift each day you play. Miss a day and the ladder waits for you: it never starts over. After day 7 it goes around again.'));
    body.appendChild(msg);
    // The other half of Rewards: the season track.
    if (game.season && game.season.on) {
      const sb = button('Season: step ' + game.season.reached + ' of ' + game.season.tiers.length, 'rw-menu-btn', () => api.go('season'));
      sb.dataset.role = 'gift-season';
      body.appendChild(sb);
    }
  } });
  return true;
}
