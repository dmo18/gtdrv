// The picture rate a device can really hold (pure).
//
// The loop draws 60 pictures a second (or every refresh on High). A device
// whose own code takes most of a 16.7 ms frame misses that by a little on
// many frames, and a picture that lands on 60 for some frames and on 30 or
// 40 for others judders worse than an even, slower one. (Owner reports
// 0.58.108 and 0.58.110: a browser running JavaScript without its optimizer,
// 13 to 16 ms of own work a frame at any graphics level, 49 to 59 pictures
// a second, uneven.) Detail and pixels do not relieve such a device, so the
// rate is the lever: when frames are late because of the main thread, the
// loop is paced to the next even rate the screen offers:
//   level 1: the fewest whole refreshes of at least `slow1` s
//            (120 Hz: 3 = 40 a second; 60 Hz: 2 = 30; 90 Hz: 45; 144 Hz: 48)
//   level 2: the fewest whole refreshes of at least `slow2` s (30 a second)
// It is judged from measured frames only, on any device: a fast phone never
// leaves level 0. A level comes back when the own work would fit the faster
// rate with room (`upAt`); a return that fails within `failWindow` s makes
// the next one wait twice as long, up to `upMax`.
//
// update(dt, work, vsync): dt the frame time (s), work the main thread's own
// time in it (s, steps and draw calls; < 0 unknown), vsync the screen's
// refresh interval (s, 0 unknown: taken as 1/60). Returns the pace (s
// between pictures; 0 = the loop's own).
export const PACE_DEFAULTS = {
  base: 1 / 60,
  slow1: 0.0195,
  slow2: 0.031,
  lateAt: 1.3, // a frame over budget * lateAt ...
  mine: 0.5, // ... with own work of at least this share of it is the main thread's
  lateShare: 0.1, // this share of late frames (smoothed) ...
  downAfter: 2, // ... for this long (s): one level down
  fullAt: 0.92, // or own work averaging this share of the budget for downAfter
  upAt: 0.6, // own work under the faster budget * upAt ...
  upAfter: 20, // ... for this long (s): one level up
  upMax: 320,
  failWindow: 30,
  smooth: 0.03,
  holdAt: 1.15, // frames averaging under the pace * holdAt: the pace is held ...
  holdLost: 1.35, // ... until they average over pace * holdLost
};

export function frameFor(level, vsync, o = PACE_DEFAULTS) {
  if (!(level > 0)) return 0;
  const v = vsync > 0.004 && vsync < 0.02 ? vsync : 1 / 60;
  const need = level >= 2 ? o.slow2 : o.slow1;
  return Math.ceil(need / v - 0.05) * v;
}

export function createPacePick(opts = {}) {
  const o = { ...PACE_DEFAULTS, ...opts };
  const st = { level: 0, js: 0, late: 0, over: 0, under: 0, wait: o.upAfter, sinceUp: 1e9, vsync: 0, downs: 0, dt: 0, holding: false };
  const budgetAt = (level) => (level > 0 ? frameFor(level, st.vsync, o) : o.base);
  const settle = () => { st.late = 0; st.over = 0; st.under = 0; st.holding = false; };
  return {
    get level() { return st.level; },
    get pace() { return frameFor(st.level, st.vsync, o); },
    /** Pictures a second at the level now (0 at level 0: the loop's own rate). */
    get fps() { const f = frameFor(st.level, st.vsync, o); return f > 0 ? Math.round(1 / f) : 0; },
    get downs() { return st.downs; },
    /**
     * True while pictures really arrive at the chosen slower pace. Only then
     * is that pace the frame time to judge pixels and detail by (adaptres
     * setBudget). A device far slower than any pace (an emulator at 4 a
     * second), or a harness that feeds a frame time of its own, is not
     * holding it: there everything is judged against 60 as before, so
     * detail is still shed (0.58.113, Android Play Lab: with the budget
     * raised regardless, a slow emulator kept its detail, each street tile
     * cost more to build and the first minute's drive met unbuilt tiles).
     */
    get holding() { return st.level > 0 && st.holding; },
    /**
     * The picker's own numbers, for the feedback report: the smoothed own
     * work and frame time (ms), the share of late frames, how often it
     * stepped down, and how a return to the faster rate stands (ms the own
     * work must stay under, s it has, s it needs). A new object: report time only.
     */
    describe() {
      return {
        level: st.level, downs: st.downs, workMs: st.js * 1000, frameMs: st.dt * 1000, late: st.late, holding: st.level > 0 && st.holding,
        upUnderMs: st.level > 0 ? budgetAt(st.level - 1) * o.upAt * 1000 : 0, upHeld: st.under, upNeeds: st.wait,
        downOverMs: budgetAt(st.level) * o.mine * 1000,
      };
    },
    reset() { st.level = 0; st.js = 0; st.dt = 0; st.wait = o.upAfter; st.sinceUp = 1e9; settle(); },
    update(dt, work, vsync) {
      if (!(dt > 0) || !(work >= 0)) return this.pace;
      if (vsync > 0) st.vsync = vsync;
      if (dt > 0.25) dt = 0.25;
      const budget = budgetAt(st.level);
      st.dt += (dt - st.dt) * o.smooth;
      if (st.level > 0) {
        if (st.dt < budget * o.holdAt) st.holding = true;
        else if (st.dt > budget * o.holdLost) st.holding = false;
      }
      st.js += (Math.min(work, 0.1) - st.js) * o.smooth;
      const late = dt > budget * o.lateAt && work >= dt * o.mine ? 1 : 0;
      st.late += (late - st.late) * o.smooth;
      st.sinceUp += dt;
      const top = budgetAt(2) > budgetAt(1) + 1e-6 ? 2 : 1;
      if (st.late > o.lateShare || st.js > budget * o.fullAt) st.over += dt; else st.over = 0;
      if (st.over >= o.downAfter && st.level < top) {
        if (st.sinceUp < o.failWindow) st.wait = Math.min(o.upMax, st.wait * 2);
        st.level++;
        st.downs++;
        settle();
        return this.pace;
      }
      if (st.level > 0) {
        st.under = st.js < budgetAt(st.level - 1) * o.upAt && st.late < o.lateShare / 2 ? st.under + dt : 0;
        if (st.under >= st.wait) {
          st.level--;
          st.sinceUp = 0;
          settle();
        }
      }
      return this.pace;
    },
  };
}
