// A2 Any Android phone: seen in the running game (docs/DESIGN_SB.md A2).
//   1. tiers: each of Low, Normal, High from a fresh start with the setting
//      saved: draw calls, triangles, shader programs, pixel ratio on a 3x
//      screen, shadow map on or off, traffic and people alive;
//   2. layout: five landscape sizes from small to an unfolded fold, in the
//      car and on foot: every touch button at least 44 px, everything inside
//      the screen, nothing overlapping; two portrait sizes show the rotate
//      message over the whole screen;
//   3. the slow phone: Low, CPU slowed 4 times (CDP), a drive with the real
//      loop: frame times median and 95th percentile, and the script and
//      simulation time of a 30 fps frame (two steps and a draw).
// Stated limit: headless Chromium draws on the CPU (SwiftShader), so the
// frame times here say what the script side costs, not what a phone GPU does.
import { TIERS } from '../../src/core/tiers.js';

export const item = 'a2';
const MIN_TARGET = 44;
const FLOOR_MS = 1000 / 30;
const SAVE_KEY = 'rustwater.save.v1';
const LANDSCAPE = [[640, 360], [780, 360], [915, 412], [1080, 480], [841, 673]];
const PORTRAIT = [[360, 800], [673, 841]];
const TIER_Q = [['Low', 0.75], ['Normal', 1], ['High', 1.25]];

const ready = (page) => page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 200000 });

async function open(h, { w, hgt, dpr = 1, touch = true, quality = null }) {
  const ctx = await h.page.context().browser().newContext({ viewport: { width: w, height: hgt }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch });
  if (quality !== null) {
    await ctx.addInitScript(([key, q]) => {
      localStorage.setItem(key, JSON.stringify({ version: 4, settings: { quality: q, qualityChosen: true } }));
    }, [SAVE_KEY, quality]);
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(300000);
  page.on('pageerror', (e) => h.errors.push(String(e)));
  await page.goto(h.page.url());
  return { ctx, page };
}

// Stop the loop and settle the view with fixed steps (no wall clock).
const settle = (page, n = 120) => page.evaluate((n) => {
  const g = window.__rw;
  g.loop.stop();
  for (const k of ['car', 'foot', 'boat', 'plane', 'heli', 'first']) g.progress.medals['hint_' + k] = 'bronze';
  g.daynight.setHour(13);
  for (let i = 0; i < n; i++) { g.step(1 / 60); if (i % 6 === 0) g.draw(1, 1 / 60); }
  g.draw(1, 1 / 60);
}, n);

async function shot(h, page, name) {
  const p = new URL(`../../docs/preview/seen-${h.item}-${name}.png`, import.meta.url).pathname;
  await page.screenshot({ path: p });
  h.pics.push(p);
}

const tierRead = (page) => page.evaluate(() => {
  const g = window.__rw, info = g.renderer.info, gr = g.graphics || {};
  g.draw(1, 1 / 60);
  const tn = gr.tierNow ? gr.tierNow() : {};
  let traffic = 0;
  for (const v of g.vehicles) if (v.traffic) traffic++;
  return {
    calls: gr.calls || info.render.calls, triangles: gr.triangles || info.render.triangles, programs: info.programs ? info.programs.length : 0,
    ratio: g.renderer.getPixelRatio(), lines: g.renderer.domElement.height, shadowMap: tn.shadowMap ? 1 : 0, tier: tn.name || '',
    traffic, people: g.peds ? g.peds.count : 0, quality: g.quality,
  };
});

// Every visible touch control and HUD block (the list scripts/ui-test.mjs uses).
const layout = (page, min) => page.evaluate((min) => {
  const out = [], bad = [];
  const add = (e, name) => {
    const r = e.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) out.push({ name, l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, btn: e.classList.contains('rw-btn') && !e.classList.contains('rw-ammo') });
  };
  for (const e of document.querySelectorAll('.rw-touch .rw-btn')) {
    if (e.offsetParent && getComputedStyle(e).visibility !== 'hidden') add(e, e.getAttribute('aria-label'));
  }
  for (const sel of ['.rw-wheel', '.rw-stick', '.rw-pad', '.rw-hud .rw-tl', '.rw-hud .rw-tr', '.rw-prompt', '.rw-speedbox', '.rw-chp']) {
    for (const e of document.querySelectorAll(sel)) if (e.offsetParent && getComputedStyle(e).display !== 'none') add(e, sel);
  }
  let buttons = 0, smallest = 1e9;
  for (const b of out) {
    if (b.l < -0.5 || b.t < -0.5 || b.r > innerWidth + 0.5 || b.b > innerHeight + 0.5) bad.push(`${b.name} off screen`);
    if (b.btn) {
      buttons++;
      smallest = Math.min(smallest, b.w, b.h);
      if (Math.min(b.w, b.h) < min) bad.push(`${b.name} ${Math.round(b.w)}x${Math.round(b.h)} under ${min}`);
    }
  }
  for (let i = 0; i < out.length; i++) {
    for (let j = i + 1; j < out.length; j++) {
      const a = out[i], b = out[j];
      if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1) bad.push(`${a.name} x ${b.name}`);
    }
  }
  return { blocks: out.length, buttons, smallest: buttons ? Math.round(smallest) : 0, bad };
}, min);

// The real loop for `ms` with a gentle drive: the frame times the browser delivered.
const realLoop = (page, ms) => page.evaluate((ms) => new Promise((done) => {
  const g = window.__rw;
  const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
  const out = [];
  let first = 0, last = 0;
  g.loop.start();
  const tick = (now) => {
    if (!first) first = now;
    if (last) out.push(now - last);
    last = now;
    const v = g.player.vehicle;
    const sp = v ? Math.hypot(v.vx || 0, v.vz || 0) : 0;
    src.throttle = sp < 11 ? 0.8 : 0; src.brake = sp > 14 ? 0.5 : 0;
    if (now - first < ms) requestAnimationFrame(tick);
    else { g.loop.stop(); src.throttle = src.brake = 0; done(out); }
  };
  requestAnimationFrame(tick);
}), ms);

const pct = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : 0);
const r2 = (v) => Math.round(v * 100) / 100;

export async function run(h) {
  const numbers = {};
  const notes = [];
  let pass = true;
  const only = h.flags.only ? String(h.flags.only) : '';

  // ---- 1. tiers ----
  if (!only || only === 'tiers') {
    const rows = {};
    for (const [name, q] of TIER_Q) {
      const { ctx, page } = await open(h, { w: 780, hgt: 360, dpr: 3, touch: false, quality: q });
      await ready(page);
      await settle(page, 240);
      const r = await tierRead(page);
      await shot(h, page, 'tier-' + name.toLowerCase());
      await ctx.close();
      rows[name] = r;
      for (const k of ['calls', 'triangles', 'programs', 'ratio', 'lines', 'shadowMap', 'traffic', 'people']) numbers[`${name}_${k}`] = r[k];
      const t = TIERS[name];
      numbers[`${name}_inCalls`] = r.calls <= t.calls ? 1 : 0;
      numbers[`${name}_inTriangles`] = r.triangles <= t.triangles ? 1 : 0;
      numbers[`${name}_inPrograms`] = r.programs <= t.programs ? 1 : 0;
      if (r.tier !== name) { pass = false; notes.push(`${name}: drawn tier is ${r.tier}`); }
    }
    const L = rows.Low, N = rows.Normal, H = rows.High;
    // The tiers must change real cost.
    const real = L.ratio < N.ratio && N.ratio <= H.ratio && L.shadowMap === 0 && N.shadowMap === 1 && L.lines <= 720
      && L.triangles < N.triangles && N.triangles <= H.triangles && L.calls < N.calls && L.programs <= N.programs;
    numbers.tiersChangeCost = real ? 1 : 0;
    if (!real) pass = false;
    // The budgets of the table: reported; Low over its program budget fails the proof.
    for (const [name] of TIER_Q) if (!(numbers[`${name}_inCalls`] && numbers[`${name}_inTriangles`] && numbers[`${name}_inPrograms`])) pass = false;
  }

  // ---- 2. layout ----
  if (!only || only === 'layout') {
    let worst = 1e9, problems = 0;
    for (const [w, hgt] of LANDSCAPE) {
      const { ctx, page } = await open(h, { w, hgt });
      await ready(page);
      await settle(page, 90);
      await page.waitForTimeout(400);
      const car = await layout(page, MIN_TARGET);
      await shot(h, page, `layout-${w}x${hgt}`);
      await page.evaluate(() => {
        const g = window.__rw;
        g.input.press('enter');
        for (let i = 0; i < 90; i++) { g.step(1 / 60); if (i % 6 === 0) g.draw(1, 1 / 60); }
        g.input.release('enter');
        for (let i = 0; i < 30; i++) g.step(1 / 60);
        g.draw(1, 1 / 60);
      });
      await page.waitForTimeout(400);
      const foot = await layout(page, MIN_TARGET);
      const onFoot = await page.evaluate(() => window.__rw.player.mode === 'foot');
      await shot(h, page, `layout-${w}x${hgt}-foot`);
      const rotate = await page.evaluate(() => getComputedStyle(document.getElementById('rotate')).display !== 'none');
      await ctx.close();
      const tag = `s${w}x${hgt}`;
      numbers[`${tag}_carButtons`] = car.buttons; numbers[`${tag}_carSmallest`] = car.smallest; numbers[`${tag}_carProblems`] = car.bad.length;
      numbers[`${tag}_footButtons`] = foot.buttons; numbers[`${tag}_footSmallest`] = foot.smallest; numbers[`${tag}_footProblems`] = foot.bad.length;
      for (const b of car.bad) notes.push(`${tag} car: ${b}`);
      for (const b of foot.bad) notes.push(`${tag} foot: ${b}`);
      problems += car.bad.length + foot.bad.length;
      worst = Math.min(worst, car.smallest || 1e9, foot.smallest || 1e9);
      if (!(car.buttons >= 4 && foot.buttons >= 4 && onFoot && !rotate)) { pass = false; notes.push(`${tag}: buttons car ${car.buttons} foot ${foot.buttons}, on foot ${onFoot}, rotate cover ${rotate}`); }
    }
    for (const [w, hgt] of PORTRAIT) {
      const { ctx, page } = await open(h, { w, hgt });
      await ready(page);
      await page.waitForTimeout(600);
      const cover = await page.evaluate(() => {
        const e = document.getElementById('rotate'), r = e.getBoundingClientRect();
        const top = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
        return { shown: getComputedStyle(e).display !== 'none', full: r.left <= 0 && r.top <= 0 && r.right >= innerWidth && r.bottom >= innerHeight, onTop: top === e || e.contains(top), text: e.textContent.trim().length };
      });
      await shot(h, page, `portrait-${w}x${hgt}`);
      await ctx.close();
      const ok = cover.shown && cover.full && cover.onTop && cover.text > 0;
      numbers[`p${w}x${hgt}_rotateMessage`] = ok ? 1 : 0;
      if (!ok) { pass = false; notes.push(`portrait ${w}x${hgt}: ${JSON.stringify(cover)}`); }
    }
    numbers.layoutSizes = LANDSCAPE.length + PORTRAIT.length;
    numbers.layoutProblems = problems;
    numbers.smallestButton = worst === 1e9 ? 0 : worst;
    if (problems > 0 || !(worst >= MIN_TARGET)) pass = false;
  }

  // ---- 3. the slow phone ----
  if (!only || only === 'slow') {
    const { ctx, page } = await open(h, { w: 780, hgt: 360, dpr: 1, touch: false, quality: 0.75 });
    await ready(page);
    await settle(page, 240);
    const seconds = h.quick ? 12 : 30;
    // The same drive with no slowdown first: what this machine's software
    // renderer delivers on its own (the part CPU throttling does not explain).
    const base = (await realLoop(page, 8000)).slice(30).sort((a, b) => a - b);
    numbers.base_frameMedianMs = r2(pct(base, 0.5)); numbers.base_frameP95Ms = r2(pct(base, 0.95));
    await settle(page, 30);
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    // (a) script and simulation time of one 30 fps frame: two steps and a draw, driving.
    const work = await page.evaluate((frames) => {
      const g = window.__rw;
      const src = g.input.addSource({ steer: 0, throttle: 0.6, brake: 0, handbrake: false });
      const out = [];
      for (let i = 0; i < 60; i++) { g.step(1 / 60); if (i & 1) g.draw(1, 1 / 30); }
      for (let i = 0; i < frames; i++) {
        const v = g.player.vehicle;
        const sp = v ? Math.hypot(v.vx || 0, v.vz || 0) : 0;
        src.throttle = sp < 11 ? 0.8 : 0; src.brake = sp > 14 ? 0.5 : 0;
        const t = performance.now();
        g.step(1 / 60); g.step(1 / 60);
        const t1 = performance.now();
        g.draw(1, 1 / 30);
        const t2 = performance.now();
        out.push([t2 - t, t1 - t, t2 - t1]);
      }
      src.throttle = src.brake = 0;
      return out;
    }, h.quick ? 240 : 600);
    const col = (k) => work.map((r) => r[k]).sort((a, b) => a - b);
    const all = col(0), stepsMs = col(1), drawMs = col(2);
    numbers.slow_workMedianMs = r2(pct(all, 0.5)); numbers.slow_workP95Ms = r2(pct(all, 0.95)); numbers.slow_workWorstMs = r2(all[all.length - 1]);
    numbers.slow_twoStepsMedianMs = r2(pct(stepsMs, 0.5)); numbers.slow_twoStepsWorstMs = r2(stepsMs[stepsMs.length - 1]); numbers.slow_drawMedianMs = r2(pct(drawMs, 0.5));
    numbers.slow_workFrames = all.length;
    // (b) the real loop for `seconds`: the frame times the browser delivered.
    const frames = await realLoop(page, seconds * 1000);
    const read = await tierRead(page);
    const heap = await page.evaluate(() => (performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0));
    await shot(h, page, 'slow-phone');
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await ctx.close();
    const settled = frames.slice(Math.min(30, frames.length >> 2)).sort((a, b) => a - b);
    numbers.slow_frames = settled.length;
    numbers.slow_frameMedianMs = r2(pct(settled, 0.5)); numbers.slow_frameP95Ms = r2(pct(settled, 0.95)); numbers.slow_frameWorstMs = r2(settled[settled.length - 1] || 0);
    numbers.slow_fpsMedian = r2(1000 / (pct(settled, 0.5) || 1));
    numbers.slow_programs = read.programs; numbers.slow_ratio = read.ratio; numbers.slow_heapMB = r2(heap);
    numbers.slow_floorMs = r2(FLOOR_MS);
    // The floor that can be proven here: the script and simulation side of a
    // 30 fps frame (two steps and a draw) fits in one frame at the median and
    // the 95th percentile with the CPU slowed 4 times. The delivered frames
    // are reported beside it; they are bound by the software renderer.
    const floor = numbers.slow_workMedianMs <= FLOOR_MS && numbers.slow_workP95Ms <= FLOOR_MS;
    numbers.slow_floorHeld = floor ? 1 : 0;
    numbers.slow_deliveredFloorHeld = numbers.slow_frameMedianMs <= FLOOR_MS + 0.5 && numbers.slow_frameP95Ms <= FLOOR_MS + 0.5 ? 1 : 0;
    if (!floor) pass = false;
  }

  for (const n of notes) console.log('note:', n);
  return { numbers, pass };
}
