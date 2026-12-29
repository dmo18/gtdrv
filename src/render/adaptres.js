// Adaptive render resolution: a pure controller (no three.js, no DOM, no
// clock). Feed it the real frame time `dt` (seconds) the loop measured for
// each drawn frame; it answers with the pixel ratio to draw at.
//
// How it decides:
// - A smoothed frame time (exponential average, single spikes clipped so
//   one garbage-collection pause does not drop the resolution).
// - Over budget (slower than about 54 fps): step down at once, bigger
//   steps when far over.
// - At budget (vsync-locked 60 fps, or faster on a 120 Hz screen): after
//   a calm wait, probe one small step up. If that probe soon has to be
//   undone, the wait before the next probe doubles (up to a minute of
//   play), so a level the device cannot hold is not retried every few
//   seconds. Long calm spells halve the wait again. Frames well under
//   budget (a 120 Hz screen with room to spare) climb faster.
// - After every change it lets a few frames settle before judging again,
//   and the resolution changes at most once in `minGap` seconds (each
//   change resizes every render target, a hitch of its own).
// - `good` is the highest level that held its budget for `goodAfter`
//   seconds: the caller keeps it and passes it back as `start` next time,
//   so a phone that holds 60 starts (and stays) at its full resolution
//   and one that cannot starts where it settled, without probing again.
// - Frames the main thread itself made late (the optional `work`, the
//   frame's JavaScript time before the draw is issued) are not the
//   resolution's fault: drawing fewer pixels would not have saved them, so
//   they count as on budget here (0.13.7: a fast phone with an occasional
//   slow step was walked down to the floor and never came back, a soft
//   picture that stayed laggy). Such a frame needs work of budget * cpuAt
//   or more AND at least cpuShare of the frame: a frame with some
//   JavaScript but mostly a GPU wait is the pixels' (0.13.7 render safety:
//   `work` used to run to the end of the draw calls, so a GPU stall inside
//   them, the bloom copy, counted as JavaScript and a GPU-bound phone
//   never stepped down).
// - The floor is 1.0 by default (one physical pixel per CSS pixel; below
//   that the picture goes soft and stair-stepped, docs/REVAMP.md section
//   2); a dense phone screen passes a higher one (floorFor, at most 1.25,
//   under the Low cap so Low can adapt too). When
//   the floor is reached and frames are still over budget for `shedAfter`
//   seconds, `shed` goes up by one (at most 2): the caller then drops
//   detail instead (graphics.js: smaller shadow map, lower draw tier).
//   It comes down one step after `shedCalm` seconds on budget (a try:
//   shed again soon after, the next try waits twice as long).
// All times are sums of the dt values given, never wall-clock reads.

export const BUDGET = 1 / 60;

export const DEFAULTS = {
  min: 1, // lowest pixel ratio it will go to (edge smoothing needs 1)
  max: 2, // highest (the device and quality cap, see maxRatioFor)
  start: 1.5, // first guess, clamped to [min, max]
  budget: BUDGET,
  downAt: 1.11, // smoothed frame time over budget * downAt: step down
  upAt: 1.045, // smoothed frame time under budget * upAt: may step up
  stepDown: 0.1,
  stepUp: 0.1, // (0.13.7: was 0.05, a lost level took a minute to come back)
  settle: 0.5, // seconds to wait after any change
  upWait: 5, // seconds of calm before the first probe up (at least minGap)
  upWaitMax: 20, // (0.13.7: was 60, a level lost to a busy spell came back too slowly)
  probeFail: 2.5, // a drop this soon after a probe may first change (minGap) counts against it
  calm: 30, // seconds without a drop that halve the probe wait
  smooth: 0.05, // weight of each new sample in the average
  roomAt: 0.8, // under budget * roomAt (a fast screen with room): bigger, quicker steps up
  shedAfter: 2, // seconds over budget at the floor before shedding detail
  shedCalm: 12, // seconds on budget (upAt) before one step of detail is tried again
  shedFail: 15, // shed again this soon after a step came back: the next try waits twice as long
  shedCalmMax: 192,
  shedMax: 2,
  minGap: 5, // seconds at least between two resolution changes
  holdWait: 45, // seconds of calm before a probe up goes ahead although held (holdUp)
  ceilWait: 60, // seconds a level whose probe failed is not tried again (doubles each failure, to ceilWaitMax)
  ceilWaitMax: 600,
  goodAfter: 10, // seconds a level must hold to count as good
  firstWait: 0, // probe wait to begin with (0: upWait); longer when start is a level known good
  cpuAt: 0.8, // a late frame whose own work took budget * cpuAt or more was the main thread's
  cpuShare: 0.5, // ... and at least this share of the frame (else mostly a GPU wait)
  // A main thread that stays far behind (0.54.3, the owner's High tier
  // report: 15 fps for 20 s, three steps every frame and 20 to 28 ms of
  // draw calls, never judged as the pixels' fault): after cpuShedAfter
  // seconds of real frames averaging over budget * cpuShedAt, one step of
  // detail goes (the Low tier's draw ranges, fewer draw calls and
  // triangles), whatever the pixel ratio. It comes back after cpuCalm
  // seconds averaging under budget * cpuCalmAt, and each time it has to go
  // again the wait doubles (to cpuCalmMax), so a phone that cannot hold it
  // does not swing back and forth.
  // Resize hitches (owner phone report 0.58.32: 67 to 125 ms freezes 1 to
  // 2 s after a change, with little JavaScript time: the GPU making the
  // drawing buffer again). A frame of hitchAt s or more within hitchWindow
  // s of a change, not the main thread's, is that hitch: it is not counted
  // as load (it would push the average over and cause the next change),
  // and the device turns resize-shy for the session: changes at least
  // shyGap s apart, probes up no sooner than shyWait s (to shyWaitMax).
  hitchAt: 0.05,
  hitchCalm: 1.3, // ... in otherwise smooth play since the change (a slow phone's every frame is no hitch)
  hitchWindow: 3,
  shyGap: 15,
  shyWait: 40,
  shyWaitMax: 160,
  cpuShedAt: 2.4,
  cpuShedAfter: 3,
  // A device that crawls (0.58.87, the Android 15 emulator on the High
  // start: 4 pictures a second at ratio 2.5, and nothing was shed): after
  // crawlRun drawn frames in a row of crawlAt seconds or more, every step
  // of detail goes at once and the ratio goes to its floor. Steps of 3 s
  // each would keep such a phone unplayable for its first half minute.
  // The detail comes back by the CPU shed's rules, the ratio by the probes.
  crawlAt: 0.2,
  crawlRun: 6,
  cpuCalmAt: 1.3,
  cpuCalm: 30,
  cpuCalmMax: 240,
  // Steps down that bought nothing (0.58.85, the owner's High tier report:
  // 42 fps with 15 ms of JavaScript a frame; the ratio went from 2.25 to
  // 1.45 in three minutes, a blurrier picture at the same frame rate, and
  // no detail was shed because the frames were far under cpuShedAt). When
  // a run of steps down has taken noGainDrop off the ratio and the real
  // frame time is still at least noGainKeep of what it was, while the
  // frame's JavaScript (steps and draw calls) averages budget * noGainJs
  // or more and at least cpuShare of the frame (less is mostly a GPU
  // wait), the pixels were not the cause: the ratio goes back to where
  // the run began, one step of detail goes instead (the CPU shed's step,
  // given back by its rules), and the ratio is not stepped down again for
  // noGainHold seconds (doubling to noGainHoldMax each further time).
  // If the frames stay over budget on a loaded main thread for noGainMore
  // seconds of that hold, the next step of detail goes too. The second
  // time either happens in a session, what is shed stays for the session.
  // (0.58.92, the owner's report: a warm phone held 27 to 44 fps for four
  // minutes at 2.25, on High, Normal and Low alike, and 60 only from 1.75
  // down. A screen draws on its 60 Hz beat, so fewer pixels show no gain
  // at all until a frame fits the beat: after 0.3 off the ratio the frame
  // time was the same and the verdict fell on the pixels' side wrongly.
  // Now a run must also have taken noGainPixels of the pixels off, about
  // half: 2.25 to 1.65. (0.58.93 also counted a late frame's work as for
  // one step. That hid the frames the main thread itself made late, 36 ms
  // of work in a 50 ms frame at a heavy plaza, and they were charged to
  // the pixels: the owner's 0.58.105 report, the ratio at its floor within
  // 47 s. Taken out again; the pixel share above is what the warm phone
  // needed.)
  noGainDrop: 0.3,
  noGainPixels: 0.55,
  noGainKeep: 0.92,
  noGainJs: 0.6,
  noGainHold: 120,
  noGainRun: 40, // seconds without a step down that end a run
  noGainMore: 10, // seconds still over budget in the hold before the next step of detail goes
  noGainHoldMax: 600,
};

export function createAdaptiveRes(opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const st = {
    crawl: 0, crawls: 0,
    scale: 0, avg: o.budget, sinceChange: 0, sinceUp: 1e9, sinceDrop: 0,
    wait: o.firstWait > 0 ? o.firstWait : o.upWait, samples: 0, changes: 0, shed: 0, overFloor: 0, calmFloor: 0,
    sinceScale: 1e9, held: 0, good: 0, cpuFrames: 0, shedWait: o.shedCalm, sinceShedBack: 1e9,
    // The CPU shed (cpuShedAt): the real frame time averaged (not the
    // masked one), seconds over and under, the step it holds, its wait.
    real: o.budget, sinceCpuBack: 1e9, cpuOver: 0, cpuUnder: 0, cpuShed: 0, cpuWait: o.cpuCalm, cpuShedN: 0,
    // A level a probe failed at (0.33.3): not tried again for ceilFor
    // seconds. On a 60 Hz screen the frame time cannot drop under the
    // budget, so the probe wait alone let it try the same level every 10
    // to 20 s forever: a resize hitch each time and 5 s of 30 fps frames.
    ceil: Infinity, ceilT: 0, ceilFor: 0,
    // Resize hitches seen (hitchAt), resize-shy since the first, and the
    // caller's hold on steps up (holdUp: fast driving, where a hitch hurts).
    hitches: 0, shy: false, holdUp: false,
    // Steps down that bought nothing (noGainDrop): where the run of steps
    // down began and the real frame time then, the frame's JavaScript
    // averaged, the hold on further steps down, and how often it happened.
    runFrom: 0, runReal: 0, runGood: 0, js: 0, overHold: 0, downHold: 0, downHoldFor: o.noGainHold, noGain: 0,
  };
  const q = (x) => Math.round(x * 20) / 20; // keep to steps of 0.05
  const clampS = (x) => Math.min(o.max, Math.max(Math.min(o.min, o.max), x));
  st.scale = clampS(q(o.start));

  // A step up, kept under a level whose probe failed lately.
  function up(step) {
    const to = st.scale + step;
    return st.ceilT >= st.ceilFor || q(to) < st.ceil ? to : st.scale;
  }
  function set(x) {
    const n = clampS(q(x));
    if (n === st.scale) return false;
    st.scale = n;
    st.sinceChange = 0;
    st.sinceScale = 0;
    st.held = 0;
    st.changes++;
    // Judge the new level on fresh samples.
    st.avg = o.budget;
    st.samples = 0;
    return true;
  }

  // The CPU shed: judged on every real frame, before the main thread's
  // late frames are counted as on budget below.
  function cpuWatch(dt) {
    st.real += (Math.min(dt, o.budget * 4) - st.real) * o.smooth;
    if (st.real > o.budget * o.cpuShedAt) {
      st.cpuUnder = 0;
      st.cpuOver += dt;
      if (st.cpuShed === 0 && st.cpuOver >= o.cpuShedAfter && st.shed < o.shedMax) {
        // (Shed again soon after it came back: wait longer next time.)
        if (st.cpuShedN > 0 && st.sinceCpuBack < st.cpuWait) st.cpuWait = Math.min(o.cpuCalmMax, st.cpuWait * 2);
        st.cpuShed = 1;
        st.cpuShedN++;
        st.shed++;
        st.cpuOver = 0;
        st.real = o.budget * 2; // judged on fresh frames
        st.changes++;
      }
    } else {
      st.cpuOver = 0;
      st.cpuUnder = st.real < o.budget * o.cpuCalmAt ? st.cpuUnder + dt : 0;
      if (st.cpuShed && st.cpuUnder >= st.cpuWait) {
        st.cpuShed--;
        if (st.shed > 0) st.shed--;
        st.cpuUnder = 0;
        st.sinceCpuBack = 0;
        st.changes++;
      }
    }
    st.sinceCpuBack += dt;
  }

  return {
    get scale() { return st.scale; },
    get average() { return st.avg; },
    get probeWait() { return st.wait; },
    get changes() { return st.changes; },
    // The level held back after a failed probe (Infinity: none).
    get ceiling() { return st.ceilT < st.ceilFor ? st.ceil : Infinity; },
    // Detail to shed (0 none, 1, 2): set while the floor cannot hold.
    get shed() { return st.shed; },
    // The frame time to hold (s). The picture rate picker (core/pacepick.js)
    // sets it when the loop is paced slower than 60 a second: a picture every
    // 25 ms on purpose is on budget, not a phone that cannot hold its pixels.
    get budget() { return o.budget; },
    setBudget(b) {
      if (!(b > 0) || Math.abs(b - o.budget) < 1e-6) return;
      const k = b / o.budget;
      o.budget = b;
      st.avg *= k;
      st.real *= k;
    },
    /** Resize hitches seen, and whether the device turned resize-shy (hitchAt). */
    get hitches() { return st.hitches; },
    get shy() { return st.shy; },
    /** Hold steps up (true) while a resize hitch would hurt most: fast driving. Steps down still happen. */
    holdUp(on) { st.holdUp = !!on; },
    // Highest level that held for goodAfter seconds (0: none yet).
    get good() { return st.good; },
    get max() { return o.max; },
    // New upper bound (device or quality setting changed).
    setMax(max) {
      o.max = Math.max(0.25, max);
      st.ceil = Infinity;
      st.ceilFor = 0;
      const n = clampS(st.scale);
      if (n !== st.scale) set(n);
      return st.scale;
    },
    // Frames counted as the main thread's (late, with work over budget * cpuAt).
    get cpuFrames() { return st.cpuFrames; },
    // Steps of detail shed because the main thread, not the pixels, was behind (0 to shedMax).
    get cpuShed() { return st.cpuShed; },
    // How many times that happened.
    get cpuShedCount() { return st.cpuShedN; },
    // Times a run of steps down was undone because it bought nothing.
    get noGain() { return st.noGain; },
    // Times a crawling device had everything shed at once (crawlAt).
    get crawls() { return st.crawls; },
    // One drawn frame of `dt` seconds; `work` (optional, seconds): the
    // frame's own JavaScript time up to issuing its draw (the steps and
    // the systems' updates, never the draw calls, where a GPU-bound phone
    // waits). `draw` (optional, seconds): the JavaScript time of the draw
    // calls themselves, used only for the no-gain rule (noGainJs).
    // Returns the scale to use.
    update(dt, work, draw) {
      // Pauses, hidden tabs and loading stalls tell nothing about load.
      if (!(dt > 0) || dt > 0.25) return st.scale;
      // A crawl (crawlAt): everything goes at once.
      if (dt >= o.crawlAt) {
        if (++st.crawl >= o.crawlRun) {
          st.crawl = 0;
          const floor = clampS(o.min);
          if (st.shed < o.shedMax || st.scale > floor) {
            st.crawls++;
            st.cpuShed += o.shedMax - st.shed;
            if (st.shed < o.shedMax) st.cpuShedN++;
            st.shed = o.shedMax;
            st.cpuOver = 0;
            st.cpuUnder = 0;
            st.good = 0;
            st.runFrom = 0;
            st.changes++;
            set(floor);
            return st.scale;
          }
        }
      } else st.crawl = 0;
      if (work >= 0) st.js += ((work + (draw > 0 ? draw : 0)) - st.js) * o.smooth;
      if (st.downHold > 0) st.downHold -= dt;
      // The GPU's hitch after a resize: not load (see hitchAt).
      if (st.sinceScale < o.hitchWindow && dt >= o.hitchAt && !(work >= dt * o.cpuShare) && st.samples >= 12 && st.avg <= o.budget * o.hitchCalm) {
        st.hitches++;
        if (!st.shy) {
          st.shy = true;
          o.minGap = Math.max(o.minGap, o.shyGap);
          o.upWait = Math.max(o.upWait, o.shyWait);
          o.upWaitMax = Math.max(o.upWaitMax, o.shyWaitMax);
          st.wait = Math.max(st.wait, o.shyWait);
        }
        st.sinceScale += dt;
        st.sinceChange += dt;
        return st.scale;
      }
      cpuWatch(dt);
      // Late because of its own JavaScript (a slow step, a tile build, a
      // collection): the pixels were not the cause.
      if (work >= o.budget * o.cpuAt && work >= dt * o.cpuShare && dt > o.budget * 1.2) {
        st.cpuFrames++;
        dt = o.budget;
      }
      st.sinceChange += dt;
      st.sinceScale += dt;
      st.sinceShedBack += dt;
      st.sinceUp += dt;
      st.sinceDrop += dt;
      st.ceilT += dt;
      const sample = Math.min(dt, o.budget * 2);
      st.avg += (sample - st.avg) * o.smooth;
      st.samples++;
      // A level that holds its budget for a while (nothing shed) is good.
      if (st.shed === 0 && st.avg <= o.budget * o.downAt) {
        st.held += dt;
        if (st.held >= o.goodAfter && st.scale !== st.good) st.good = st.scale;
      } else st.held = 0;
      if (st.sinceDrop > o.calm && st.wait > o.upWait) {
        st.wait = Math.max(o.upWait, st.wait / 2);
        st.sinceDrop = 0;
      }
      if (st.sinceChange < o.settle || st.samples < 12) return st.scale;
      const floor = Math.min(o.min, o.max);
      if (st.scale <= floor) {
        // At the floor: shed detail when it cannot hold, give it back
        // after a long calm spell.
        if (st.avg > o.budget * o.downAt) {
          st.overFloor += dt;
          st.calmFloor = 0;
          if (st.overFloor >= o.shedAfter && st.shed < o.shedMax) {
            if (st.sinceShedBack < o.shedFail) st.shedWait = Math.min(o.shedCalmMax, st.shedWait * 2);
            st.sinceShedBack = 1e9;
            st.shed++;
            st.overFloor = 0;
            st.sinceChange = 0;
            st.avg = o.budget;
            st.samples = 0;
            st.changes++;
            return st.scale;
          }
        } else {
          st.overFloor = 0;
          // (On budget is calm enough: a screen paced at 60 never shows a
          // frame under it, and until 0.58.105 this asked for frames well
          // under, so detail shed at the floor could not come back, nor
          // the ratio after it. One step is tried; shed again within
          // shedFail seconds, the next try waits twice as long.)
          st.calmFloor = st.avg < o.budget * o.upAt ? st.calmFloor + dt : 0;
          // (The step the CPU shed holds is its own to give back: cpuWatch.)
          if (st.shed > st.cpuShed && st.calmFloor >= st.shedWait) {
            st.shed--;
            st.sinceShedBack = 0;
            st.calmFloor = 0;
            st.sinceChange = 0;
            st.avg = o.budget;
            st.samples = 0;
            st.changes++;
            return st.scale;
          }
        }
        // Resolution goes up again only with all detail back.
        if (st.shed > 0) return st.scale;
      }
      if (st.sinceScale < o.minGap) return st.scale;
      if (!(st.avg > o.budget * o.downAt)) st.overHold = 0;
      if (st.avg > o.budget * o.downAt && st.scale > floor) {
        // (All the detail gone and still short: the hold ends, the pixels
        // are all that is left to give. Until 0.58.92 the ratio then stayed
        // for the rest of the hold, two minutes or more of slow frames.)
        if (st.downHold > 0 && st.shed >= o.shedMax) {
          st.overHold += dt;
          if (st.overHold >= o.noGainMore) { st.downHold = 0; st.overHold = 0; st.runFrom = 0; }
          else return st.scale;
        }
        if (st.downHold > 0) {
          // Held after a no-gain verdict and still short of the budget on
          // a loaded main thread: the next step of detail, the ratio stays.
          const mine = st.js >= o.budget * o.noGainJs && st.js >= st.real * o.cpuShare;
          st.overHold = mine ? st.overHold + dt : 0;
          if (st.overHold >= o.noGainMore && st.shed < o.shedMax) {
            st.overHold = 0;
            st.noGain++;
            st.cpuShed++;
            st.cpuShedN++;
            st.shed++;
            st.cpuUnder = 0;
            st.cpuWait = Infinity;
            st.sinceChange = 0;
            st.avg = o.budget;
            st.samples = 0;
            st.changes++;
          }
          return st.scale;
        }
        // (A run ends when the ratio has held for a while: what follows is a new one.)
        if (st.sinceDrop > o.noGainRun) st.runFrom = 0;
        // The steps down so far bought nothing and the main thread is
        // loaded: back to where the run began, a step of detail instead.
        if (st.runFrom > 0 && st.scale <= st.runFrom - o.noGainDrop + 1e-9 && st.scale * st.scale <= st.runFrom * st.runFrom * o.noGainPixels + 1e-9 && st.real >= st.runReal * o.noGainKeep && st.js >= o.budget * o.noGainJs && st.js >= st.real * o.cpuShare) {
          const back = st.runFrom;
          st.runFrom = 0;
          st.noGain++;
          st.downHold = st.downHoldFor;
          st.downHoldFor = Math.min(o.noGainHoldMax, st.downHoldFor * 2);
          if (st.cpuShed === 0 && st.shed < o.shedMax) {
            st.cpuShed = 1;
            st.cpuShedN++;
            st.shed++;
            st.cpuUnder = 0;
            st.changes++;
          }
          // Detail comes back no sooner than the ratio may move again; the
          // second time it stays for the session.
          st.cpuWait = st.noGain >= 2 ? Infinity : Math.max(st.cpuWait, st.downHold);
          set(back);
          // The levels in between were left for nothing: not a worse known good.
          if (st.runGood > st.good) st.good = st.runGood;
          return st.scale;
        }
        if (st.runFrom === 0) { st.runFrom = st.scale; st.runReal = st.real; st.runGood = st.good; }
        const far = st.avg > o.budget * 1.5;
        if (st.sinceUp < o.minGap + o.probeFail) {
          st.wait = Math.min(o.upWaitMax, st.wait * 2);
          // The level the probe reached held no better: leave it alone a while.
          // (Failing again soon after the last: longer; the lowest failed
          // level while it is held back.)
          const again = st.ceilFor > 0 && st.ceilT < st.ceilFor * 2;
          st.ceil = again && st.ceilT < st.ceilFor ? Math.min(st.ceil, st.scale) : st.scale;
          st.ceilFor = again ? Math.min(o.ceilWaitMax, st.ceilFor * 2) : o.ceilWait;
          st.ceilT = 0;
        }
        st.sinceDrop = 0;
        set(st.scale - (far ? o.stepDown * 2 : o.stepDown));
        // The level it had to leave is not good any more.
        if (st.good > st.scale) st.good = st.scale;
      } else if (st.holdUp && st.sinceChange < Math.max(st.wait, o.holdWait)) {
        // Steps up wait (holdUp): only a needed step down resizes now. (Not
        // for ever: a player who drives fast all session never had a probe,
        // and a ratio lost in the first minute stayed lost. After holdWait
        // calm seconds one goes ahead.)
      } else if (st.avg < o.budget * o.roomAt && st.sinceChange >= o.settle * 2 && st.scale < o.max) {
        // Clear headroom (frames well under budget): climb faster.
        if (set(up(o.stepDown))) { st.sinceUp = 0; st.runFrom = 0; }
      } else if (st.avg < o.budget * o.upAt && st.sinceChange >= st.wait && st.scale < o.max) {
        if (set(up(o.stepUp))) { st.sinceUp = 0; st.runFrom = 0; }
      }
      return st.scale;
    },
  };
}

// Highest pixel ratio for a device and the Settings quality option
// (0.75 Low, 1 Normal, 1.25 High), never over the device's own ratio:
// High 2.5, Normal 2.25, Low 1.5 physical pixels per CSS pixel.
// (0.13.7: Normal was 1.6 and Low 1.2. A 3.5 ratio phone such as a
// 1440p flagship then showed each drawn pixel 2.2 times wide (Low: 2.9),
// a soft, smeared picture; about 2.25 is where it looks sharp.)
export const RATIO_CAPS = { low: 1.5, normal: 2.25, high: 2.5 };
export function maxRatioFor(devicePixelRatio, quality = 1) {
  const dpr = devicePixelRatio > 0 ? devicePixelRatio : 1;
  const q = Number.isFinite(quality) ? quality : 1;
  const cap = q >= 1.25 ? RATIO_CAPS.high : q >= 1 ? RATIO_CAPS.normal : RATIO_CAPS.low;
  return Math.round(Math.min(dpr, cap) * 20) / 20;
}

// Low draws at most 720 lines (docs/DESIGN_SB.md A2): the pixel ratio that
// keeps the short side of the drawing buffer at LOW_LINES for a screen of
// w by h CSS pixels. No limit on the other tiers.
export const LOW_LINES = 720;
export function linesCapFor(w, h, quality = 1) {
  if (!(Number.isFinite(quality) && quality < 1) || !(w > 0 && h > 0)) return Infinity;
  return Math.max(0.5, Math.floor((LOW_LINES / Math.min(w, h)) * 20) / 20);
}

// The lowest pixel ratio the adaptive resolution may use on a screen:
// 1.0 on ordinary screens, more on dense ones (1.25 at a 3 ratio or over),
// where one drawn pixel to a CSS pixel is blown up three times or more and
// the picture turns to mush. Below it the controller sheds detail instead.
// (0.13.7 render safety: it was 1.5 at a 3.5 ratio, the Low cap itself, so
// Low could never step down there.)
export const FLOOR_MAX = 1.25;
export function floorFor(devicePixelRatio) {
  const dpr = devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.round(Math.max(1, Math.min(FLOOR_MAX, dpr * 0.43)) * 20) / 20;
}

// Drawing-buffer budget (pixels) by Settings quality: about 2.6 million
// at Normal and Low (the canvas drawing buffer then stays under about
// 60 MB), 3.2 million at High. A phone at
// 915x412 CSS px and 2.25 draws 1.9 million; a tablet or a desktop window
// would otherwise ask for 5 to 10 million.
export const PIXEL_BUDGET = { normal: 2.6e6, high: 3.2e6 };
export function pixelBudgetFor(quality = 1) {
  return Number.isFinite(quality) && quality >= 1.25 ? PIXEL_BUDGET.high : PIXEL_BUDGET.normal;
}

// The GPU's own size limits, read once from a WebGL context (any object
// with getParameter and the constants); missing or odd values read as
// "no limit" (Infinity), so a test or a broken driver never blocks a draw.
export function contextLimits(gl) {
  const lim = { renderbuffer: Infinity, viewportW: Infinity, viewportH: Infinity, texture: Infinity };
  if (!gl || typeof gl.getParameter !== 'function') return lim;
  const num = (v) => (Number.isFinite(v) && v > 0 ? v : Infinity);
  try {
    lim.renderbuffer = num(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    lim.texture = num(gl.getParameter(gl.MAX_TEXTURE_SIZE));
    const vp = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    if (vp && vp.length >= 2) {
      lim.viewportW = num(vp[0]);
      lim.viewportH = num(vp[1]);
    }
  } catch {
    /* a lost context answers nothing: no limit known */
  }
  return lim;
}

// Highest pixel ratio a canvas of w x h CSS px may draw at: the drawing
// buffer (w * ratio by h * ratio) within the renderbuffer, viewport and
// texture sizes (bloom copies the frame into a texture of that size) and
// within `budget` pixels. Rounded down to a 0.05 step, at least 0.25.
export function sizeCapFor(w, h, limits, budget = PIXEL_BUDGET.normal) {
  if (!(w > 0 && h > 0)) return Infinity;
  const l = limits || {};
  const side = Math.min(l.renderbuffer || Infinity, l.texture || Infinity);
  let r = Math.sqrt(budget / (w * h));
  r = Math.min(r, side / w, side / h, (l.viewportW || Infinity) / w, (l.viewportH || Infinity) / h);
  return Math.max(0.25, Math.floor(r * 20 + 1e-9) / 20);
}

// The WebGL context lost and restored events of a canvas (any object
// with addEventListener). A lost context is claimed (preventDefault, so
// the browser may restore it) and onLost runs; onRestored runs when it
// comes back. Returns { lost, losses, restores, detach }.
export function watchContext(canvas, { onLost = null, onRestored = null } = {}) {
  const st = { lost: false, losses: 0, restores: 0, detach: () => {} };
  if (!canvas || typeof canvas.addEventListener !== 'function') return st;
  const lost = (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    st.lost = true;
    st.losses++;
    if (onLost) onLost(e);
  };
  const restored = (e) => {
    st.lost = false;
    st.restores++;
    if (onRestored) onRestored(e);
  };
  canvas.addEventListener('webglcontextlost', lost, false);
  canvas.addEventListener('webglcontextrestored', restored, false);
  st.detach = () => {
    if (typeof canvas.removeEventListener !== 'function') return;
    canvas.removeEventListener('webglcontextlost', lost, false);
    canvas.removeEventListener('webglcontextrestored', restored, false);
  };
  return st;
}

// Multisampling (MSAA) on every device: the drawing pixel ratio runs
// from the 1.0 floor to at most 2.5 (maxRatioFor), where 4x MSAA is what
// smooths the edges, and on the phone's tile-based GPU the extra samples
// stay in on-chip tile memory (resolved once per frame), so the cost is
// small next to raising the resolution. Decided once when the context
// is made; the argument is kept for the caller.
export function wantsAntialias(devicePixelRatio) {
  void devicePixelRatio;
  return true;
}
