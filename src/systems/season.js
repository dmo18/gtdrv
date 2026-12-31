// Seasons at work (core/season.js; D 2026-12-30). Reads the calendar day at
// start and when the phone comes back; once a second of game time it pays
// the steps play has reached, with a short note that never stops the game.
// Step points are a gift into the wallet (spendable, never lifetime score:
// the track must not feed itself). The testing profile has no season.
import { dayKey } from '../core/daily.js';
import { defaultSeason, rollSeason, seasonEarned, tiersReached, claimTier, seasonDaysLeft, seasonPaint, TIERS, TIER_COUNT } from '../core/season.js';
import { SEASON_PAINTS } from '../core/custom.js';
import { earn } from '../core/wallet.js';

const fmt = (n) => Math.floor(n).toLocaleString('en-US');

export function createSeason(game, now = () => new Date()) {
  const day = () => (typeof game.adDay === 'function' ? game.adDay() : dayKey(now()));
  const state = () => {
    const p = game.progress;
    if (!p) return null;
    if (!p.season || typeof p.season !== 'object' || !Array.isArray(p.season.paints)) p.season = defaultSeason();
    return p.season;
  };
  const total = () => (game.progress && game.progress.score ? game.progress.score.total || 0 : 0);
  const save = () => { if (game.loopSave) game.loopSave(); else if (game.events) game.events.emit('progress'); };
  const res = {};
  let t = 0, left = 0;
  function refresh() {
    const s = state();
    if (!s || game.testMode) return false;
    const d = day();
    left = seasonDaysLeft(d);
    const began = rollSeason(s, d, total());
    if (began) save();
    return began;
  }
  /** Pay every step now due. Returns how many were paid. */
  function settle() {
    const s = state(), w = game.progress ? game.progress.wallet : null;
    if (!s || !w || game.testMode) return 0;
    let n = 0;
    for (let r = claimTier(s, total(), res); r; r = claimTier(s, total(), res)) {
      earn(w, r.points);
      n++;
      const paint = r.paint >= 0 ? SEASON_PAINTS[r.paint][0] : '';
      if (game.events) game.events.emit('seasonTier', r.tier, r.points, paint);
      if (game.hud && game.hud.toast) game.hud.toast('Season step ' + r.tier + ' of ' + TIER_COUNT + ': +' + fmt(r.points) + ' points' + (paint ? ' and the ' + paint + ' paint' : ''), 4, 'info');
    }
    if (n) save();
    return n;
  }
  refresh();
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  }
  return {
    name: 'season',
    update(dt) {
      t += dt;
      if (t < 1) return;
      t = 0;
      settle();
    },
    refresh,
    settle,
    get on() { const s = state(); return !!s && s.id > 0 && !game.testMode; },
    get earned() { const s = state(); return s ? seasonEarned(s, total()) : 0; },
    get reached() { const s = state(); return s ? tiersReached(s, total()) : 0; },
    get daysLeft() { return left; },
    /** The name of the paint this season ends in, and whether the player has it. */
    get paintName() { const s = state(); return s && s.id ? SEASON_PAINTS[seasonPaint(s.id)][0] : ''; },
    get paintRgb() { const s = state(); return s && s.id ? SEASON_PAINTS[seasonPaint(s.id)][1] : 0; },
    get paintOwned() { const s = state(); return !!s && s.id > 0 && s.paints.includes(seasonPaint(s.id)); },
    tiers: TIERS,
  };
}
