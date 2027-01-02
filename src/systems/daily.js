// The Daily Three in the game (docs/LOOP.md section d). The phone's local
// date is read when the system is made and again by `refresh()` (called by
// the UI when the daily screen opens and when the page becomes visible
// again), through `opts.now` (a function returning a Date: injectable for
// tests). A refresh is deferred while an event run is active, so a challenge
// in flight is never reset. The simulation never looks at a clock. No
// network, no account.
import { dayKey, dailyThree, rollDay, completeDaily } from '../core/daily.js';
import { loopOf } from '../core/records.js';
import { storyHolds } from '../core/storyhost.js';
import { VEHICLE_SPECS } from '../entities/vehicle.js';

const TIME_SLACK = 1.5; // hours either side of the twist's hour
// Points for finishing all three of a day (docs/ECONOMY.md "Retention"), on
// top of each daily run's full medal pay: about 7 minutes of typical play.
// A missed day costs nothing.
export const DAILY_ALL_BONUS = 2500;

export function createDaily(game, opts = {}) {
  const now = typeof opts.now === 'function' ? opts.now : () => new Date();
  let day = dayKey(now());
  const se = game.streetEvents;
  const labels = {};
  for (const id of Object.keys(VEHICLE_SPECS)) labels[id] = VEHICLE_SPECS[id].label;
  const pickFor = (d) => (se ? dailyThree(se.list, d, se.slug, labels) : []);
  let picks = pickFor(day);
  const state = () => rollDay(loopOf(game.progress).daily, day);
  const toast = (text, s) => { if (game.hud && game.hud.toast) game.hud.toast(text, s, 'info'); };

  function twistOk(t, v) {
    if (t.kind === 'class') return !!v && v.spec && v.spec.id === t.value;
    if (t.kind === 'weather') return !!game.weather && game.weather.name === t.value;
    const d = Math.abs((((game.clock || 0) - t.value + 36) % 24) - 12);
    return d <= TIME_SLACK;
  }
  // The daily slot this event counts for when started in vehicle `v` now, or -1.
  function slotFor(ev, v) {
    for (const p of picks) if (p.ev === ev && !state().done[p.slot] && twistOk(p.twist, v)) return p.slot;
    return -1;
  }
  // Set the scene of a daily and put the player at its gate. Returns '' or why not.
  function go(slot) {
    const p = picks.find((q) => q.slot === slot);
    if (!p || !se) return 'No daily here';
    if ((game.police ? game.police.stars : game.player.wanted) > 0) return 'Lose the police first';
    if (storyHolds(game)) return 'Finish or quit the mission first';
    // Going to the gate would strand whatever runs (a job's car, a fare aboard, a race).
    if (game.jobs && game.jobs.active) return 'Finish or quit the job first';
    if (game.sidejobs && game.sidejobs.active) return 'Finish the odd job first';
    if (game.activities && game.activities.active) return 'Finish the race first';
    if (se && se.active) return 'Finish the event first';
    const t = p.twist;
    if (!se.stage(p.ev, t.kind === 'class' ? t.value : null)) return 'Get in a car first';
    if (t.kind === 'weather' && game.daynight && game.daynight.setWeather) game.daynight.setWeather(t.value, true);
    if (t.kind === 'time' && game.daynight && game.daynight.setHour) game.daynight.setHour(t.value);
    return '';
  }
  // The phone's date may have changed (a session left open overnight). Returns
  // true when the choices changed. Never while a run is active.
  function refresh() {
    if (se && se.active) return false;
    const d = dayKey(now());
    if (d === day) return false;
    day = d;
    picks = pickFor(d);
    return true;
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  }
  if (game.events) {
    game.events.on('streetEventEnd', (r) => {
      if (!r || !(r.daily >= 0) || !r.medal) return;
      const st = state();
      const how = completeDaily(st, day, r.daily);
      if (!how) return;
      const n = st.done.filter(Boolean).length;
      if (how === 'all' && game.wallet && game.wallet.pay) {
        const paid = game.wallet.pay(DAILY_ALL_BONUS, 'Daily Three');
        // The pause menu's Bonus screen may offer to double it for one optional video (ui/offers.js), once per day.
        if (paid > 0) game.events.emit('dailyBonus', day, paid);
      }
      toast(how === 'all' ? 'Daily Three done!  +' + DAILY_ALL_BONUS + ' points  Day ' + st.streak : 'Daily ' + n + ' of 3 done' + (how === 'first' ? '  Day ' + st.streak : ''), 3.5);
      if (game.loopSave) game.loopSave(); else game.events.emit('progress');
    });
  }
  return {
    name: 'daily',
    get day() { return day; },
    get picks() { return picks; },
    /** The three of another day (systems/reminders.js names tomorrow's in a reminder). */
    picksFor: pickFor,
    refresh,
    slotFor,
    go,
    get state() { return state(); },
    get doneCount() { return state().done.filter(Boolean).length; },
  };
}
