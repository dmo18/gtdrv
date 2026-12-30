// The pause menu's Season screen (systems/season.js; D 2026-12-30): the free
// track, how far play has come this season and what the last step hands over.
import { menuPic } from './menupics.js';
import { pic } from './giftscreen.js';

const fmt = (n) => Math.floor(n).toLocaleString('en-US');
const STYLE_ID = 'rw-season-style';
const CSS = `
.rw-season-top { display: flex; align-items: center; gap: 14px; margin: 0 0 8px; }
.rw-season-top b { font-size: 22px; color: #fff; }
.rw-season-top b small { font-size: 14px; font-weight: 500; color: #cfc8ee; }
.rw-season-left { margin-left: auto; display: flex; align-items: center; gap: 6px; font-size: 14px; color: #ffe08a; border: 1.5px solid rgba(255,211,77,0.45); border-radius: 999px; padding: 4px 12px; }
.rw-season-left svg, .rw-season-acts svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.rw-season-track { position: relative; height: 12px; border-radius: 6px; background: rgba(160,140,255,0.22); margin: 14px 12px 8px; }
.rw-season-track i { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 6px; background: linear-gradient(90deg, #ffd34d, #5ee6e0); }
.rw-season-row { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; margin: 0 0 12px; }
.rw-season-step { border: 1.5px solid rgba(160,140,255,0.35); border-radius: 14px; padding: 6px 2px 7px; text-align: center; font-size: 12px; line-height: 1.3; color: #cfc8ee; }
.rw-season-step svg { width: 28px; height: 28px; margin: 2px auto; display: block; fill: none; stroke: #b9a8ff; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.rw-season-step b { display: block; font-size: 14px; color: #ffe08a; }
.rw-season-step small { display: block; font-size: 11px; opacity: 0.8; }
.rw-season-step.rw-season-done { border-color: rgba(94,230,224,0.5); background: rgba(94,230,224,0.08); }
.rw-season-step.rw-season-done svg { stroke: #5ee6e0; stroke-width: 2.4; }
.rw-season-step.rw-season-next { border-color: #ffd34d; background: rgba(255,211,77,0.14); }
.rw-season-step.rw-season-next svg { stroke: #ffd34d; }
.rw-season-step.rw-season-paint svg { stroke: #fff; stroke-width: 1.4; }
.rw-season-acts { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
.rw-season-acts .rw-menu-btn svg { vertical-align: -3px; margin-right: 6px; }
.rw-season-hint { margin: 0; font-size: 13px; color: var(--ui-dim, #b7b0d6); }
`;

/** The subtitle of the hub's Season tile. */
export const seasonSub = (season) => season.reached + ' / ' + season.tiers.length;

export function registerSeasonScreen(game, menu) {
  if (!menu || !menu.registerScreen || !game.season) return false;
  if (typeof document !== 'undefined' && document.head && !document.getElementById(STYLE_ID)) {
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  menu.registerScreen({ id: 'season', title: 'Season', render(body, api) {
    const { h } = api;
    const s = game.season;
    s.settle();
    const tiers = s.tiers, n = tiers.length;
    const earned = s.earned, reached = s.reached;
    const next = reached < n ? tiers[reached] : null;
    // The count and the days left, as two badges.
    const top = h('div', 'rw-season-top', '');
    const count = h('b', '', next ? fmt(earned) : 'Complete');
    if (next) count.appendChild(h('small', '', '  / ' + fmt(next.need)));
    count.dataset.role = 'season-head';
    const left = h('span', 'rw-season-left', '');
    left.innerHTML = pic('clock');
    left.appendChild(document.createTextNode(s.daysLeft + (s.daysLeft === 1 ? ' day' : ' days')));
    left.setAttribute('aria-label', s.daysLeft + ' days left in this season');
    top.append(count, left);
    body.appendChild(top);
    // The track: every step is one cell wide, so the bar's end sits under the step it has reached.
    const prev = reached > 0 ? tiers[reached - 1].need : 0;
    const part = next ? Math.min(1, Math.max(0, (earned - prev) / (next.need - prev))) : 0;
    const track = h('div', 'rw-season-track', '');
    const fill = h('i', '', '');
    fill.style.width = Math.round(Math.min(1, (Math.max(0, reached - 0.5) + (reached > 0 ? part : part * 0.5)) / (n - 0.5)) * 100) + '%';
    track.appendChild(fill);
    body.appendChild(track);
    const row = h('div', 'rw-season-row', '');
    row.dataset.role = 'season-row';
    tiers.forEach((t, i) => {
      const last = i === n - 1, done = i < reached, paint = last && !s.paintOwned;
      const d = h('div', 'rw-season-step' + (done ? ' rw-season-done' : i === reached ? ' rw-season-next' : '') + (paint && !done ? ' rw-season-paint' : ''), '');
      d.setAttribute('aria-label', 'Step ' + (i + 1) + ' at ' + fmt(t.need) + ' points played: ' + fmt(t.points) + ' points' + (paint ? ' and the ' + s.paintName + ' car paint' : '') + (done ? ', reached' : ''));
      const art = h('span', '', '');
      art.innerHTML = menuPic(done ? 'done' : paint ? 'customize' : 'gift');
      if (paint && !done) art.firstChild.style.fill = '#' + s.paintRgb.toString(16).padStart(6, '0');
      d.appendChild(art);
      d.appendChild(h('b', '', '+' + fmt(t.points)));
      d.appendChild(h('small', '', paint ? s.paintName + ' paint' : fmt(t.need)));
      row.appendChild(d);
    });
    body.appendChild(row);
    const acts = h('div', 'rw-season-acts', '');
    // The other half of Rewards: the seven day gift.
    if (game.gift && !game.testMode) {
      const gb = api.button('', 'rw-menu-btn' + (game.gift.ready ? ' rw-menu-primary' : ''), () => api.go('gift'), game.gift.ready ? 'Daily gift: day ' + game.gift.next + ' is waiting' : 'Daily gift');
      gb.innerHTML = menuPic('gift');
      gb.appendChild(document.createTextNode(game.gift.ready ? 'Daily gift  Day ' + game.gift.next : 'Daily gift'));
      gb.dataset.role = 'season-gift';
      acts.appendChild(gb);
    }
    acts.appendChild(h('p', 'rw-season-hint', 'Just play. Every point you earn fills the track.'));
    body.appendChild(acts);
  } });
  return true;
}
