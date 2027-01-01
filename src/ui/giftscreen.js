// The pause menu's Gift screen (systems/gift.js; D 2026-12-30): the seven
// day ladder, today's gift and the one optional video that doubles it.
import { menuPic } from './menupics.js';
import { AD_REWARDED, AD_CLAIMED } from '../core/rewarded.js';
import { LOADING } from '../systems/adctx.js';
import { videoText } from './offers.js';

const fmt = (n) => Math.floor(n).toLocaleString('en-US');
const STYLE_ID = 'rw-gift-style';
const CSS = `
.rw-gift-row { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; margin: 2px 0 12px; }
.rw-gift-day { position: relative; border: 1.5px solid rgba(160,140,255,0.35); border-radius: 14px; padding: 6px 2px 7px; text-align: center; font-size: 12px; line-height: 1.3; color: #cfc8ee; }
.rw-gift-day small { display: block; font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.8; }
.rw-gift-day svg { width: 30px; height: 30px; margin: 3px auto 2px; display: block; fill: none; stroke: #b9a8ff; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.rw-gift-day b { display: block; font-size: 14px; color: #ffe08a; }
.rw-gift-day.rw-gift-done { border-color: rgba(94,230,224,0.5); background: rgba(94,230,224,0.08); }
.rw-gift-day.rw-gift-done svg { stroke: #5ee6e0; stroke-width: 2.4; }
.rw-gift-day.rw-gift-done b { color: #9adfd9; }
.rw-gift-day.rw-gift-now { border-color: #ffd34d; background: rgba(255,211,77,0.16); box-shadow: 0 0 14px rgba(255,211,77,0.35); }
.rw-gift-day.rw-gift-now svg { stroke: #ffd34d; }
.rw-gift-day.rw-gift-top svg { stroke: #19c3c0; fill: rgba(25,195,192,0.35); }
.rw-gift-day.rw-gift-top.rw-gift-done svg { fill: none; }
.rw-gift-acts { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
.rw-gift-acts .rw-menu-btn svg, .rw-gift-hint svg { width: 18px; height: 18px; vertical-align: -3px; margin-right: 6px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.rw-gift-hint { margin: 10px 0 0; font-size: 13px; color: var(--ui-dim, #b7b0d6); }
`;
// Small line pictures (the menu's own icon style).
const SVG = (d) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>';
export const PIC = {
  box: '<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13M3 13h18M12 8c-2-4-6-4-6-1s6 1 6 1 6 2 6-1-4-3-6 1"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  shirt: '<path d="M8 4l-5 3 2 4 2-1v10h10V10l2 1 2-4-5-3c-1 2-5 2-6 0z"/>',
  play: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9l5 3-5 3z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  star: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.3 6-5.4-3.1-5.4 3.1 1.3-6L3.4 9.3l6-.7z"/>',
  loop: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5v4h4"/>',
  lock: '<rect x="6" y="11" width="12" height="9" rx="2"/><path d="M9 11V8a3 3 0 0 1 6 0v3"/>',
  drop: '<path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z"/>',
  pump: '<path d="M5 20V5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v15M4 20h10M7 8h4M13 11h2a2 2 0 0 1 2 2v3a1.5 1.5 0 0 0 3 0V9l-3-3"/>',
  coin: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v9M9.5 10a2.5 1.8 0 0 1 5 0c0 2-5 2-5 4a2.5 1.8 0 0 0 5 0"/>',
  can: '<path d="M7 8h8l3 3v9H7zM9 8V5h4v3M10 13l5 5M15 13l-5 5"/>',
  gauge: '<path d="M4 16a8 8 0 1 1 16 0"/><path d="M12 16l4-5"/><circle cx="12" cy="16" r="1.2"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
  burst: '<path d="M12 2l2 6 6-3-3 6 5 2-6 2 2 6-6-4-5 4 1-6-6-1 5-4-3-5 6 2z"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  jump: '<path d="M3 19c3-9 8-13 12-13M15 6l-3.500.500M15 6l-.5 3.500"/><path d="M3 21h18"/>',
  flow: '<path d="M3 8c3-3 6 3 9 0s6 3 9 0M3 14c3-3 6 3 9 0s6 3 9 0"/>',
  car: '<path d="M3 15v-3l2.500-4.500h10L19 11l2 1v3h-2"/><path d="M9 15h6"/><circle cx="7" cy="15.5" r="2"/><circle cx="17" cy="15.5" r="2"/>',
  garage: '<path d="M3 10l9-6 9 6v10H3z"/><path d="M7 20v-6h10v6M7 17h10"/>',
  pin: '<path d="M12 21s-6-6.5-6-11a6 6 0 0 1 12 0c0 4.500-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/>',
};
export const pic = (name) => SVG(PIC[name] || '');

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
      const shirt = top && !gift.shirtOwned;
      const d = h('div', 'rw-gift-day' + (top ? ' rw-gift-top' : '') + (done ? ' rw-gift-done' : '') + (i === now && ready ? ' rw-gift-now' : ''), '');
      d.setAttribute('aria-label', 'Day ' + i + ': ' + fmt(gift.points(i)) + ' points' + (shirt ? ' and the ' + gift.exclusiveName : '') + (done ? ', taken' : ''));
      d.appendChild(h('small', '', 'Day ' + i));
      const art = h('span', '', '');
      art.innerHTML = menuPic(done ? 'done' : shirt ? 'shirt' : 'gift');
      d.appendChild(art);
      d.appendChild(h('b', '', '+' + fmt(gift.points(i))));
      row.appendChild(d);
    }
    body.appendChild(row);
    const acts = h('div', 'rw-gift-acts', '');
    body.appendChild(acts);
    const msg = h('p', 'rw-menu-dim', '');
    msg.dataset.role = 'gift-msg';
    const withPic = (b, name, text) => { b.innerHTML = menuPic(name) || pic(name); b.appendChild(document.createTextNode(text)); };
    if (ready) {
      const take = button('', 'rw-menu-btn rw-menu-primary', () => {
        const r = gift.claim();
        api.rerender();
        const m = body.querySelector('[data-role="gift-msg"]');
        if (m && r) m.textContent = '+' + fmt(r.points) + ' points.' + (r.exclusive ? ' The ' + gift.exclusiveName + ' is yours: wear it at Seagrape Threads or a safehouse.' : '');
      }, 'Take the day ' + now + ' gift: ' + fmt(gift.points(now)) + ' points');
      withPic(take, 'gift', 'Take  +' + fmt(gift.points(now)));
      take.dataset.role = 'gift-take';
      acts.appendChild(take);
    } else {
      const extra = gift.doubleOffer();
      if (extra) {
        const vid = button('', 'rw-menu-btn rw-menu-primary', () => {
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
        withPic(vid, 'play', 'Double it  +' + fmt(extra));
        vid.dataset.role = 'gift-video';
        acts.appendChild(vid);
      }
      const wait = h('span', 'rw-gift-hint', '');
      wait.style.margin = '0';
      wait.innerHTML = pic('clock');
      wait.appendChild(document.createTextNode('Day ' + gift.next + ' tomorrow'));
      wait.dataset.role = 'gift-wait';
      acts.appendChild(wait);
    }
    // The other half of Rewards: the season track.
    if (game.season && game.season.on) {
      const sb = button('', 'rw-menu-btn', () => api.go('season'), 'Season: step ' + game.season.reached + ' of ' + game.season.tiers.length);
      withPic(sb, 'star', 'Season  ' + game.season.reached + ' / ' + game.season.tiers.length);
      sb.dataset.role = 'gift-season';
      acts.appendChild(sb);
    }
    // Come-back reminders (systems/reminders.js): offered here once, after a first gift was taken, and only in
    // the Android app. Android's own question appears after this tap, never before it.
    const rem = game.reminders;
    if (rem && rem.canOffer && !ready) {
      const rb = button('', 'rw-menu-btn', () => {
        rb.disabled = true;
        rem.enable().then((ok) => {
          api.rerender();
          const m = body.querySelector('[data-role="gift-msg"]');
          if (m) m.textContent = ok ? 'Reminders are on: one a day at most. Turn them off in Settings, Game.' : 'Reminders stay off. You can turn them on in Settings, Game.';
        });
      }, 'Remind me when tomorrow\'s gift is ready');
      withPic(rb, 'clock', 'Remind me tomorrow');
      rb.dataset.role = 'gift-remind';
      acts.appendChild(rb);
    }
    const hint = h('p', 'rw-gift-hint', '');
    hint.innerHTML = pic('loop');
    hint.appendChild(document.createTextNode('Miss a day? The ladder waits. It never starts over.'));
    body.appendChild(hint);
    body.appendChild(msg);
  } });
  return true;
}
