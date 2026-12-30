// The pause menu's Season screen (systems/season.js; D 2026-12-30): the free
// track, how far play has come this season and what the last step hands over.
const fmt = (n) => Math.floor(n).toLocaleString('en-US');
const STYLE_ID = 'rw-season-style';
const CSS = `
.rw-season-bar { height: 10px; border-radius: 6px; background: rgba(160,140,255,0.2); overflow: hidden; margin: 6px 0 10px; }
.rw-season-bar i { display: block; height: 100%; background: linear-gradient(90deg, #ffd34d, #5ee6e0); }
.rw-season-row { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; margin: 4px 0 10px; }
.rw-season-step { border: 1.5px solid rgba(160,140,255,0.35); border-radius: 12px; padding: 7px 2px; text-align: center; font-size: 12px; line-height: 1.35; color: #cfc8ee; }
.rw-season-step b { display: block; font-size: 13px; color: #fff; }
.rw-season-step.rw-season-done { border-color: #5ee6e0; background: rgba(94,230,224,0.12); }
.rw-season-step em { display: inline-block; width: 12px; height: 12px; border-radius: 50%; vertical-align: -1px; margin-right: 4px; border: 1px solid rgba(255,255,255,0.6); }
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
    const tiers = s.tiers, top = tiers[tiers.length - 1].need;
    const earned = s.earned, reached = s.reached;
    const next = reached < tiers.length ? tiers[reached] : null;
    const head = h('p', '', next
      ? fmt(earned) + ' of ' + fmt(next.need) + ' points played this season. ' + s.daysLeft + (s.daysLeft === 1 ? ' day left.' : ' days left.')
      : 'Season complete. A new one starts in ' + s.daysLeft + (s.daysLeft === 1 ? ' day.' : ' days.'));
    head.dataset.role = 'season-head';
    body.appendChild(head);
    const bar = h('div', 'rw-season-bar', '');
    const fill = h('i', '', '');
    fill.style.width = Math.round(Math.min(1, earned / top) * 100) + '%';
    bar.appendChild(fill);
    body.appendChild(bar);
    const row = h('div', 'rw-season-row', '');
    row.dataset.role = 'season-row';
    tiers.forEach((t, i) => {
      const last = i === tiers.length - 1;
      const d = h('div', 'rw-season-step' + (i < reached ? ' rw-season-done' : ''), '');
      d.appendChild(h('b', '', fmt(t.need)));
      const prize = h('span', '', '+' + fmt(t.points));
      d.appendChild(prize);
      if (last && !s.paintOwned) {
        const line = h('span', '', '');
        line.style.display = 'block';
        const dot = h('em', '', '');
        dot.style.backgroundColor = '#' + s.paintRgb.toString(16).padStart(6, '0');
        line.append(dot, s.paintName);
        d.appendChild(line);
      }
      row.appendChild(d);
    });
    body.appendChild(row);
    body.appendChild(h('p', 'rw-menu-dim', 'Free for everyone: every point you earn by playing moves you along. Each step pays spendable points; the last one hands over the ' + s.paintName + ' car paint, yours for good. A season lasts four weeks.'));
    // The other half of Rewards: the seven day gift.
    if (game.gift && !game.testMode) {
      const gb = api.button(game.gift.ready ? 'Daily gift: day ' + game.gift.next + ' is waiting' : 'Daily gift', 'rw-menu-btn' + (game.gift.ready ? ' rw-menu-primary' : ''), () => api.go('gift'));
      gb.dataset.role = 'season-gift';
      body.appendChild(gb);
    }
  } });
  return true;
}
