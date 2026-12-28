// Glitch Lab (owner 2026-12-20, on 0.58.46: "me telling you this is a clear
// indication that you and your Labs have failed"). Five checks for the
// glitches the owner saw on the phone and no lab caught, each on the built
// game in headless Chromium at phone size, each with a pass line:
//
//   title    the title screen's pacing, on a played 60 Hz refresh (every
//            animation frame is one refresh, as scripts/feel-bench.mjs): it
//            draws at most every other refresh (an even 30 a second), the
//            sound bank runs at most one slice a refresh, and no single
//            main-thread task outside the frames (4x CPU) runs past
//            TITLE_TASK_MS (the map raster was one 0.4 s piece on a phone).
//   paint    the starter car's own paint on Low against Normal at the start
//            spot: its pixels' saturation on Low at least PAINT_SAT_K of
//            Normal's and their brightness at most PAINT_LUM_K of it (Low
//            mirrored the sky 2 to 3 times as strongly: a blue car read white).
//   glass    (0.58.51, owner: "it has no windshield and the window is just
//            white") the player's car from the chase camera, a front quarter
//            and the side, at 14 h and 18.9 h: its glass is at least
//            GLASS_SHARE_MIN of the car's pixels (Low drew none: panes were
//            baked opaque into the body), at most GLASS_LUM_MAX bright and
//            at most GLASS_WHITE_MAX near-white.
//   levels   (0.58.51; before, its test cars were parked 6 km off and gone)
//            a traffic car of each kind of body (fleet and plain) walked in
//            from 80 m; at each level change the car is drawn at one spot at
//            the old level and the new (the switch's hysteresis): at most
//            LEVEL_POP of its pixels change by over LEVEL_PX_DELTA and its
//            mean color by at most LEVEL_DELTA (no shade or skin change).
//   road     at the start street and along it, the detail a street tile
//            shows only when near (road paint, decals, contact and Low
//            building shadows) is switched on and off for every tile far
//            enough that the game could switch it: at most ROAD_PIXELS of the
//            picture may change (it should be faded out there already).
//
// Each check runs on Low (the owner's phone) and the levels and road checks
// also on Normal. Headless software drawing is not a phone's GPU: these
// check what is drawn and how work is spread, not milliseconds of the GPU.
//
// usage: node scripts/glitch-lab.mjs [--dist DIR] [--only title,paint,glass,levels,road]
//          [--out build/glitch-lab]
// --dist measures an existing build (e.g. the live release) instead of building.
// Exit code 1 when a check fails. Writes report.json, summary.md and pictures.
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { buildGame, serve } from './build.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const arg = (n, d) => {
  const i = process.argv.indexOf('--' + n);
  return i > 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : d;
};
export const TITLE_PICTURES_PER_REFRESH = 0.55, TITLE_SLICES_PER_REFRESH = 1, TITLE_TASK_MS = 150;
export const PAINT_SAT_K = 0.8, PAINT_LUM_K = 1.2;
export const LEVEL_DELTA = 24, LEVEL_PX_DELTA = 40, LEVEL_POP = 0.25;
export const ROAD_PIXELS = 0.0005;
export const GLASS_SHARE_MIN = 0.06, GLASS_LUM_MAX = 0.5, GLASS_WHITE_MAX = 0.1;
const W = 915, H = 412;
const out = arg('out', 'build/glitch-lab');
const only = arg('only', '') ? new Set(arg('only', '').split(',')) : null;
const want = (k) => (only ? only.has(k) : true);
const has = (k) => process.argv.includes('--' + k);
const GPU = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

// ---------------------------------------------------------------------------
// Page helpers (run in the page)
// ---------------------------------------------------------------------------
// Played refreshes: requestAnimationFrame callbacks wait for pump(ts).
function initVsync() {
  const q = new Map();
  let id = 0;
  const V = (window.__gl = { q, pumps: 0, manual: false, nraf: window.requestAnimationFrame.bind(window), long: [], frames: [], inFrame: false });
  window.requestAnimationFrame = (cb) => {
    // A frame the browser itself runs (one asked for before the played
    // refresh took over) is a frame too: its time is kept to tell it apart.
    if (!V.manual) {
      return V.nraf((ts) => {
        const a = performance.now();
        try { cb(ts); } finally { V.frames.push([a, performance.now() - a]); }
      });
    }
    q.set(++id, cb);
    return id;
  };
  const ncancel = window.cancelAnimationFrame.bind(window);
  window.cancelAnimationFrame = (i) => { q.delete(i); ncancel(i); };
  V.pump = (ts) => {
    const cbs = [...q.values()];
    q.clear();
    V.inFrame = true;
    for (const cb of cbs) cb(ts);
    V.inFrame = false;
    V.pumps++;
  };
  // Timer, idle and message callbacks over 40 ms, with the start of their source,
  // so a long task outside the frames names the code that ran it.
  V.slow = [];
  const timed = (cb) => function (...a) {
    const t0 = performance.now();
    try { return cb.apply(this, a); } finally {
      const ms = performance.now() - t0;
      if (ms > 40 && V.slow.length < 200) V.slow.push([t0, ms, String(cb).replace(/\s+/g, ' ').slice(0, 140)]);
    }
  };
  const nst = window.setTimeout.bind(window);
  window.setTimeout = (cb, ...a) => nst(typeof cb === 'function' ? timed(cb) : cb, ...a);
  if (window.requestIdleCallback) {
    const nic = window.requestIdleCallback.bind(window);
    window.requestIdleCallback = (cb, o) => nic(typeof cb === 'function' ? timed(cb) : cb, o);
  }
  const od = Object.getOwnPropertyDescriptor(MessagePort.prototype, 'onmessage');
  if (od && od.set) Object.defineProperty(MessagePort.prototype, 'onmessage', { configurable: true, get: od.get, set(f) { od.set.call(this, typeof f === 'function' ? timed(f) : f); } });
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) V.long.push([e.startTime, e.duration]); }).observe({ type: 'longtask' });
  } catch {
    /* no long task timing */
  }
}

async function newPage(browser, url, vsync = false) {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  if (vsync) await page.addInitScript(initVsync);
  await page.goto(url);
  return { page, errors };
}

// ---------------------------------------------------------------------------
// title
// ---------------------------------------------------------------------------
// With `profile` (a second pass, run only after a failure and never
// part of the verdict): a sampling CPU profile of the same stretch, and
// for each long task outside the frames its heaviest functions (name and
// game.js line:column, to look up in a build of the same commit).
async function checkTitle(browser, base, profile = false) {
  const { page, errors } = await newPage(browser, base + '/', true);
  await page.waitForFunction(() => { const b = document.getElementById('play'); return window.__rw && b && !b.disabled && getComputedStyle(b).display !== 'none'; }, null, { timeout: 300000 });
  const cdp = await page.context().newCDPSession(page);
  // The played refresh from here on, at 4x CPU. The draw calls themselves
  // are left out (software raster is not a phone's GPU; their JavaScript stays).
  await page.evaluate(() => {
    const gl = window.__rw.renderer.getContext();
    for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) if (gl[k]) gl[k] = () => {};
  });
  let mark = 0;
  if (profile) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
    await cdp.send('Profiler.start');
    // A 20 ms busy loop of a known name ties profile time to page time.
    mark = await page.evaluate(() => { function glMarkFn() { const e = performance.now() + 20; while (performance.now() < e) { /* busy */ } } const a = performance.now(); glMarkFn(); return a; });
  }
  await page.evaluate(() => { window.__gl.manual = true; window.__gl.t = performance.now(); window.__gl.long.length = 0; });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const N = 420;
  const rows = [];
  for (let i = 0; i < N; i++) {
    // A refresh, then the page's own tasks until the next (a real 16.7 ms gap).
    const r = await page.evaluate((i) => {
      const g = window.__rw, V = window.__gl;
      const f0 = g.renderer.info.render.frame, p0 = g.renderer.info.programs.length, s0 = g.audio && g.audio.debug ? g.audio.debug.slices : 0;
      const t0 = performance.now();
      V.pump(V.t + i * (1000 / 60));
      return { t0, ms: performance.now() - t0, drew: g.renderer.info.render.frame - f0, compiled: g.renderer.info.programs.length - p0, s0, title: g.titleCam && g.titleCam.state === 'title', bench: !!g.benchActive };
    }, i);
    await page.waitForTimeout(17);
    r.slices = (await page.evaluate(() => (window.__rw.audio && window.__rw.audio.debug ? window.__rw.audio.debug.slices : 0))) - r.s0;
    rows.push(r);
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const prof = profile ? (await cdp.send('Profiler.stop')).profile : null;
  const long = await page.evaluate(() => window.__gl.long.slice());
  const native = await page.evaluate(() => window.__gl.frames.slice());
  const slowCbs = await page.evaluate(() => window.__gl.slow.slice());
  // The sound bank's slowest jobs here (name and ms at 4x), so a red
  // result names its cause without a profiler.
  const slowJobs = await page.evaluate(() => {
    const a = window.__rw.audio, st = a && a.debug ? a.debug.bankStats : null;
    if (!st || !st.jobMs) return [];
    return st.jobMs.map((ms, i) => [st.jobLabel[i] || 'job', ms]).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([l, ms]) => `${l} ${ms}`);
  });
  await page.close();
  const t = rows.filter((r) => r.title);
  // (Pace: not while the first-run quality probe times refreshes at full rate.)
  const paced = t.filter((r) => !r.bench);
  const pictures = paced.reduce((a, r) => a + r.drew, 0) / Math.max(1, paced.length);
  const maxSlices = Math.max(0, ...t.map((r) => r.slices));
  // Long tasks that are not a refresh's own callbacks (those are timed in rows).
  const frameMs = rows.map((r) => r.ms);
  // (A task that overlaps a refresh's own callbacks is that refresh.)
  // (So is a frame the browser ran itself, and a task begun before the
  // measured stretch: the long task timing reports them late.)
  const start = rows.length ? rows[0].t0 : 0;
  const outside = long.filter((l) => l[0] >= start && !rows.some((r) => r.t0 < l[0] + l[1] && r.t0 + r.ms > l[0]) &&
    !native.some((f) => f[0] < l[0] + l[1] && f[0] + f[1] > l[0])).map((l) => Math.round(l[1]));
  const worst = Math.max(0, ...outside);
  // The callbacks inside the long tasks counted above (what ran them).
  const longOut = long.filter((l) => outside.includes(Math.round(l[1])));
  const culprits = slowCbs.filter((c) => longOut.some((l) => c[0] < l[0] + l[1] && c[0] + c[1] > l[0])).map((c) => `${Math.round(c[1])} ms: ${c[2]}`).slice(0, 8);
  if (prof) return { profiled: profileTasks(prof, mark, longOut) };
  const res = {
    refreshes: t.length, pacedRefreshes: paced.length, picturesPerRefresh: +pictures.toFixed(3), maxSlicesPerRefresh: maxSlices,
    worstTaskMs: worst, longTasks: long.length, nativeFrames: native.length, tasksOver100: outside.filter((x) => x > 100).length,
    frameMsP95: pct(frameMs.filter((x, i) => rows[i].compiled === 0), 0.95), slowJobs, culprits, errors,
  };
  res.fails = [];
  if (paced.length < 60) res.fails.push(`only ${paced.length} title refreshes outside the quality probe (at least 60 needed)`);
  if (!(pictures <= TITLE_PICTURES_PER_REFRESH)) res.fails.push(`title draws ${pictures.toFixed(2)} pictures a refresh (at most ${TITLE_PICTURES_PER_REFRESH}: an even 30 a second)`);
  if (maxSlices > TITLE_SLICES_PER_REFRESH) res.fails.push(`sound bank ran ${maxSlices} slices between two refreshes (at most ${TITLE_SLICES_PER_REFRESH})`);
  if (worst > TITLE_TASK_MS) res.fails.push(`a ${worst} ms main-thread task behind the title at 4x CPU (at most ${TITLE_TASK_MS})${culprits.length ? `; it ran ${culprits[0]}` : ""}`);
  if (errors.length) res.fails.push('page errors: ' + errors.slice(0, 3).join(' | '));
  return res;
}
// Each long task's heaviest functions (inclusive samples, 1 ms apart).
function profileTasks(prof, mark, tasks) {
  const nodes = new Map(prof.nodes.map((n) => [n.id, n]));
  const parent = new Map();
  for (const n of prof.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const times = [];
  let t = prof.startTime;
  for (const d of prof.timeDeltas) { t += d; times.push(t / 1000); }
  const k0 = prof.samples.findIndex((id) => nodes.get(id).callFrame.functionName === 'glMarkFn');
  if (k0 < 0) return [];
  const shift = times[k0] - mark;
  const name = (id) => { const f = nodes.get(id).callFrame; return `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}:${f.columnNumber + 1}`; };
  return tasks.sort((a, b) => b[1] - a[1]).slice(0, 4).map(([s0, d]) => {
    const incl = new Map();
    let n = 0;
    prof.samples.forEach((id, k) => {
      const at = times[k] - shift;
      if (at < s0 || at > s0 + d) return;
      n++;
      const seen = new Set();
      for (let x = id; x != null; x = parent.get(x)) { const l = name(x); if (!seen.has(l)) { seen.add(l); incl.set(l, (incl.get(l) || 0) + 1); } }
    });
    return { ms: Math.round(d), samples: n, top: [...incl].filter(([l]) => !l.startsWith('(root)')).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([l, c]) => `${c} ${l}`) };
  });
}
function pct(a, p) {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  return Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))] * 10) / 10;
}

// ---------------------------------------------------------------------------
// The driving page (paint, levels, road)
// ---------------------------------------------------------------------------
async function drivePage(browser, base, quality) {
  const { page, errors } = await newPage(browser, base + '/?autostart');
  await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 300000 });
  await page.addStyleTag({ content: 'body > :not(canvas) { visibility: hidden !important; }' });
  await page.evaluate((q) => {
    const g = window.__rw;
    if (g.graphics) g.graphics.adaptive = false;
    g.quality = q;
    for (const k of ['car', 'foot', 'boat', 'plane', 'heli', 'first']) g.progress.medals['hint_' + k] = 'bronze';
  }, quality);
  // The start car's own model first: a check that looks at it must see the real model, not the
  // stand-in body it wears until the model has streamed in (2026-12-27: the same commit passed and
  // failed the glass check, by which of the two the runner happened to draw). Only the player's
  // car is waited for (the whole street's models take minutes in software GL).
  await page.waitForFunction(() => {
    const ud = window.__rw.player.vehicle.mesh.userData;
    return !ud.labSpec || !!ud.modelFamily;
  }, null, { timeout: 120000 });
  // The car models first: a check that looks at the start car must see its real model, not the
  // stand-in body it wears until the model has streamed in (2026-12-27: the same commit passed and
  // failed the glass check, by which of the two the runner happened to draw).
  await page.waitForFunction(() => window.__rw.debug.modelsPending() === 0, null, { timeout: 300000 });
  // The tier change rebuilds the lighting: let it land, then stop the loop
  // and draw by hand.
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    const g = window.__rw;
    g.loop.stop();
    g.daynight.setWeather('clear', true);
    g.daynight.setHour(13.98);
    g.daynight.setHour(14);
    for (let i = 0; i < 60; i++) { g.step(1 / 60); g.draw(1, 1 / 60); }
  });
  return { page, errors };
}

// Mean color (0..255) of the pixels an object covers: drawn with and
// without it, the pixels that changed.
const MASK_FN = `(async (setVis) => {
  const g = window.__rw, c = g.renderer.domElement;
  const grab = () => { g.draw(1, 0); const k = document.createElement('canvas'); k.width = c.width; k.height = c.height; const x = k.getContext('2d'); x.drawImage(c, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
  setVis(true); const a = grab(); setVis(false); const b = grab(); setVis(true);
  let n = 0, r = 0, gg = 0, bb = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) { n++; r += a[i]; gg += a[i + 1]; bb += a[i + 2]; }
  }
  return n ? { n, r: r / n, g: gg / n, b: bb / n } : { n: 0 };
})`;
function hsv(c) {
  const r = c.r / 255, g = c.g / 255, b = c.b / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return { s: mx > 0 ? (mx - mn) / mx : 0, v: mx };
}

async function paintOf(page) {
  return page.evaluate(`(async () => {
    const g = window.__rw, v = g.player.vehicle;
    for (let i = 0; i < 30; i++) { g.step(1 / 60); g.draw(1, 1 / 60); }
    return (${MASK_FN})((on) => { v.mesh.visible = on; });
  })()`);
}

async function checkPaint(browser, base) {
  const res = { fails: [] };
  for (const [name, q] of [['low', 0.75], ['normal', 1]]) {
    const { page, errors } = await drivePage(browser, base, q);
    const c = await paintOf(page);
    await page.screenshot({ path: join(out, `paint-${name}.png`) });
    await page.close();
    res[name] = { ...c, ...hsv(c), errors };
    if (errors.length) res.fails.push(`${name}: page errors: ${errors[0]}`);
  }
  const lo = res.low, no = res.normal;
  if (!(lo.n > 200 && no.n > 200)) res.fails.push('the starter car was not found on screen');
  else {
    if (lo.s < no.s * PAINT_SAT_K) res.fails.push(`starter car washed out on Low: saturation ${lo.s.toFixed(2)} vs Normal ${no.s.toFixed(2)} (at least ${PAINT_SAT_K} of it)`);
    if (lo.v > no.v * PAINT_LUM_K) res.fails.push(`starter car too bright on Low: ${lo.v.toFixed(2)} vs Normal ${no.v.toFixed(2)} (at most ${PAINT_LUM_K}x)`);
  }
  return res;
}

// The player's car's windows, from the chase camera and from a front
// quarter: A everything drawn, B without the glass mesh, C without the car.
// The car's own pixels are B != C (body, cabin, wheels: not the contact
// shadow on the ground, which the glass mesh also draws, nor the car's
// shadow mesh, hidden in all three: at 18.9 h its long low-sun shadow was
// 70,000 pixels of "car" and halved the glass share); its glass is the
// part of them where A != B. Measured: the glass's share of the car, the
// glass's mean brightness (0..1) and its share of near-white pixels.
const GLASS_FN = `(async (view) => {
  const g = window.__rw, c = g.renderer.domElement, v = g.player.vehicle, ud = v.mesh.userData;
  for (let i = 0; i < 20; i++) { g.step(1 / 60); g.draw(1, 1 / 60); }
  let cam = null;
  if (view !== 'chase') {
    cam = g.camera.clone();
    const h = v.heading, fx = Math.cos(h), fz = Math.sin(h);
    const [a, s, y] = view === 'front' ? [5.5, 2.5, 1.4] : [0.3, 5.5, 1.3];
    cam.position.set(v.x + fx * a - fz * s, y, v.z + fz * a + fx * s);
    cam.lookAt(v.x, 0.9, v.z);
    cam.updateMatrixWorld();
  }
  const k = document.createElement('canvas'); k.width = c.width; k.height = c.height;
  const x = k.getContext('2d', { willReadFrequently: true });
  const grab = () => { g.draw(1, 0); if (cam) g.renderer.render(g.scene, cam); x.drawImage(c, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
  const gl = ud.glassLevels || [];
  const shadows = [];
  v.mesh.traverse((o) => { if (o.name === 'car-shadow' && o.visible) shadows.push(o); });
  for (const o of shadows) o.visible = false;
  const A = grab();
  const was = gl.map((m) => m.visible);
  for (const m of gl) m.visible = false;
  const B = grab();
  v.mesh.visible = false;
  const C = grab();
  v.mesh.visible = true;
  gl.forEach((m, i) => { m.visible = was[i]; });
  for (const o of shadows) o.visible = true;
  const diff = (P, Q, i) => Math.abs(P[i] - Q[i]) + Math.abs(P[i + 1] - Q[i + 1]) + Math.abs(P[i + 2] - Q[i + 2]);
  let car = 0, glass = 0, lum = 0, white = 0;
  for (let i = 0; i < A.length; i += 4) {
    if (diff(B, C, i) <= 12) continue;
    car++;
    if (diff(A, B, i) <= 12) continue;
    glass++;
    const L = (0.2126 * A[i] + 0.7152 * A[i + 1] + 0.0722 * A[i + 2]) / 255;
    lum += L;
    if (L > 0.75) white++;
  }
  if (view === 'chase' || view === 'front') { const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const ox = o.getContext('2d'); const im = ox.createImageData(c.width, c.height); im.data.set(A); ox.putImageData(im, 0, 0); window.__glassShot = o.toDataURL('image/jpeg', 0.85); }
  return { car, glass, share: car ? glass / car : 0, lum: glass ? lum / glass : 0, white: glass ? white / glass : 0 };
})`;

async function checkGlass(browser, base) {
  const res = { fails: [] };
  for (const [name, q] of [['low', 0.75], ['normal', 1]]) {
    const { page, errors } = await drivePage(browser, base, q);
    await page.evaluate(STREET_FN);
    // Other cars out of the way (the front quarter camera stood in one).
    await page.evaluate(() => {
      const g = window.__rw, p = g.player.vehicle;
      for (const u of g.vehicles) if (u !== p && Math.hypot(u.x - p.x, u.z - p.z) < 60) { u.x += 4000; u.px = u.x; }
    });
    res[name] = { errors };
    for (const hour of [14, 18.9]) {
      await page.evaluate((h) => { const g = window.__rw; g.daynight.setHour(h - 0.02); g.daynight.setHour(h); for (let i = 0; i < 30; i++) { g.step(1 / 60); g.draw(1, 1 / 60); } }, hour);
      for (const view of ['chase', 'front', 'side']) {
        const r = await page.evaluate(`(${GLASS_FN})('${view}')`);
        if (view !== 'side') {
          const shot = await page.evaluate(() => window.__glassShot);
          await writeFile(join(out, `glass-${name}-${hour}-${view}.jpg`), Buffer.from(shot.split(',')[1], 'base64'));
        }
        const row = { car: r.car, glass: r.glass, share: +r.share.toFixed(3), lum: +r.lum.toFixed(3), white: +r.white.toFixed(3) };
        res[name][`${hour}-${view}`] = row;
        const at = `${name}, ${hour} h, ${view} view`;
        if (r.car < 2000) res.fails.push(`${at}: the car was not found on screen`);
        else if (r.share < GLASS_SHARE_MIN) res.fails.push(`${at}: no see-through windows: glass is ${(r.share * 100).toFixed(1)}% of the car (at least ${GLASS_SHARE_MIN * 100}%)`);
        else {
          if (r.lum > GLASS_LUM_MAX) res.fails.push(`${at}: windows too pale: brightness ${r.lum.toFixed(2)} (at most ${GLASS_LUM_MAX})`);
          if (r.white > GLASS_WHITE_MAX) res.fails.push(`${at}: windows read white: ${(r.white * 100).toFixed(0)}% near-white (at most ${GLASS_WHITE_MAX * 100}%)`);
        }
      }
    }
    if (errors.length) res.fails.push(`${name}: page errors: ${errors[0]}`);
    await page.close();
  }
  return res;
}

// A straight street near the start, the player's car on it, standing.
const STREET_FN = `(() => {
  const g = window.__rw, c = g.city, v = g.player.vehicle;
  let best = null, bs = -1;
  for (const e of c.edges) {
    if (e.bridge || e.ped || !(e.length > 160)) continue;
    const a = c.nodes[e.a], d = Math.hypot(a.x - v.x, a.z - v.z);
    if (d > 3000) continue;
    const s = e.length - d * 0.2;
    if (s > bs) { bs = s; best = e; }
  }
  const a = c.nodes[best.a], b = c.nodes[best.b], h = Math.atan2(b.z - a.z, b.x - a.x), o = (best.width || 8) / 4;
  const x = a.x + Math.cos(h) * 4 - Math.sin(h) * o, z = a.z + Math.sin(h) * 4 + Math.cos(h) * o;
  g.teleportPlayer(x, z);
  const p = g.player.vehicle;
  p.heading = p.pheading = h; p.vx = p.vz = p.speed = 0;
  window.__st = { h, x: p.x, z: p.z, len: best.length, name: best.name };
  return window.__st;
})()`;

// A traffic car of each kind of body walked in from 80 m. At each level
// change the car is drawn at the same spot twice: still at the old level
// (walked in) and at the new one (walked back out, inside the switch's
// hysteresis). The pictures differ only by the level: the share of the
// car's pixels that change by more than LEVEL_PX_DELTA is the visible pop.
const LEVEL_FN = `(async (d, keep) => {
  const g = window.__rw, T = window.__st, p = g.player.vehicle, t = window.__car;
  const place = (dd) => {
    t.x = t.px = T.x + Math.cos(T.h) * dd; t.z = t.pz = T.z + Math.sin(T.h) * dd;
    t.heading = t.pheading = T.h + 0.6; t.vx = t.vz = t.speed = 0; t.asleep = false;
    p.x = p.px = T.x; p.z = p.pz = T.z; p.heading = p.pheading = T.h; p.vx = p.vz = p.speed = 0;
  };
  // Long enough for a level's cross-fade to finish; nothing drawn meanwhile
  // (the levels and fades update all the same: the software GPU is slow).
  const r = g.renderer, real = r.render;
  r.render = () => {};
  try { for (let i = 0; i < 36; i++) { place(d); g.step(1 / 60); g.draw(1, 1 / 60); } } finally { r.render = real; }
  const ud = t.mesh.userData;
  const lvl = (ud.lodFar ? 'far' : ud.fleet ? 'near' + ud.nearLevel : 'near') + (ud.heroNear ? '-hero' : '');
  if (!keep) return { lvl };
  const c = g.renderer.domElement, k = document.createElement('canvas'); k.width = c.width; k.height = c.height;
  const x = k.getContext('2d', { willReadFrequently: true });
  const grab = () => { g.draw(1, 0); x.drawImage(c, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
  const A = grab(); t.mesh.visible = false; const B = grab(); t.mesh.visible = true;
  window.__lv = window.__lv || {};
  window.__lv[keep] = { A, B };
  return { lvl };
})`;
// Nobody walking in the picture: every draw takes the passers-by out first.
const NO_PEOPLE_FN = `(() => {
  const g = window.__rw, r = g.renderer, real = r.render;
  r.render = function (scene, camera) {
    if (g.peds && g.peds.slots) for (const s of g.peds.slots) if (s.mesh) s.mesh.visible = false;
    return real.call(this, scene, camera);
  };
})()`;
const LEVEL_CMP = `(() => {
  const P = window.__lv.a, Q = window.__lv.b;
  const dd = (X, Y, i) => Math.abs(X[i] - Y[i]) + Math.abs(X[i + 1] - Y[i + 1]) + Math.abs(X[i + 2] - Y[i + 2]);
  // The mean color over the same pixels in both pictures, the car's in
  // either: a tire over its dark shadow stands out at one level only, and
  // two different sets of pixels then compare as a color change.
  let n = 0, ch = 0, r = 0, g = 0, b = 0;
  for (let i = 0; i < P.A.length; i += 4) {
    if (dd(P.A, P.B, i) <= 30 && dd(Q.A, Q.B, i) <= 30) continue;
    n++;
    r += P.A[i] - Q.A[i]; g += P.A[i + 1] - Q.A[i + 1]; b += P.A[i + 2] - Q.A[i + 2];
    if (dd(P.A, Q.A, i) / 3 > ${LEVEL_PX_DELTA}) ch++;
  }
  const delta = n ? Math.hypot(r, g, b) / n : 0;
  // The two pictures side by side, cut to the car (evidence).
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  const W = window.__rw.renderer.domElement.width, H = window.__rw.renderer.domElement.height;
  for (let i = 0; i < P.A.length; i += 4) {
    if (dd(P.A, P.B, i) <= 30 && dd(Q.A, Q.B, i) <= 30) continue;
    const px = (i / 4) % W, py = Math.floor(i / 4 / W);
    if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py;
  }
  let shot = null;
  if (x1 >= 0) {
    const m = 12; x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(W - 1, x1 + m); y1 = Math.min(H - 1, y1 + m);
    const w = x1 - x0 + 1, h = y1 - y0 + 1, o = document.createElement('canvas'); o.width = w * 2; o.height = h;
    const ox = o.getContext('2d');
    for (const [k, X] of [[0, P.A], [1, Q.A]]) { const im = ox.createImageData(w, h); for (let yy = 0; yy < h; yy++) im.data.set(X.subarray(((y0 + yy) * W + x0) * 4, ((y0 + yy) * W + x0 + w) * 4), yy * w * 4); ox.putImageData(im, k * w, 0); }
    shot = o.toDataURL('image/png');
  }
  return { n, pop: n ? ch / n : 0, delta, shot };
})()`;

async function checkLevels(browser, base) {
  const res = { fails: [] };
  for (const [name, q] of [['low', 0.75], ['normal', 1]]) {
    const { page, errors } = await drivePage(browser, base, q);
    const st = await page.evaluate(STREET_FN);
    await page.evaluate(() => {
      const g = window.__rw, p = g.player.vehicle;
      for (const u of g.vehicles) if (u !== p && Math.hypot(u.x - p.x, u.z - p.z) < 300) { u.x += 4000; u.px = u.x; }
    });
    // Without the passers-by, as in checkRoad: two walking near the camera
    // counted as pixels of the car (2026-12-28, 435 for a car of 204).
    await page.evaluate(NO_PEOPLE_FN);
    const rows = [], cars = [];
    // A fleet sedan (most traffic) and a plain-bodied tow truck, one at a time.
    for (const spec of ['sedan', 'towtruck']) {
      const fleet = await page.evaluate((id) => {
        const g = window.__rw, T = window.__st;
        const v = g.debug.spawnCar(id, T.x + Math.cos(T.h) * 80, T.z + Math.sin(T.h) * 80, T.h);
        v.controls = { steer: 0, throttle: 0, brake: 1, handbrake: true };
        window.__car = v;
        return !!(v.mesh && v.mesh.userData.fleet);
      }, spec);
      cars.push({ spec, fleet });
      const at = (d, keep = '') => page.evaluate(`(${LEVEL_FN})(${d}, '${keep}')`);
      const D = [80, 60, 45, 34, 26, 20, 15, 11, 8, 5];
      let prev = { d: D[0], ...(await at(D[0])) };
      for (let i = 1; i < D.length; i++) {
        const cur = { d: D[i], ...(await at(D[i])) };
        if (cur.lvl !== prev.lvl) {
          // Walk in a metre at a time to the switch: lo is the first
          // distance at the new level.
          let lo = prev.d;
          let m = prev;
          while (lo > cur.d) { lo--; m = await at(lo); if (m.lvl !== prev.lvl) break; }
          // Old level one metre out (as walked in), then new level there
          // (walked back out from lo); without hysteresis the two pictures
          // are a metre apart instead.
          await at(prev.d); const A = await at(lo + 1, 'a');
          await at(lo); const B = await at(lo + 1, 'b');
          // Without hysteresis the pictures are a metre apart: the change a
          // metre makes at the old level is the baseline taken off.
          const hyst = B.lvl !== A.lvl;
          let base0 = 0;
          if (!hyst) {
            await at(prev.d); await at(lo + 2, 'b');
            base0 = (await page.evaluate(LEVEL_CMP)).pop;
            await at(prev.d); await at(lo + 1, 'a'); await at(lo, 'b');
          }
          const c = await page.evaluate(LEVEL_CMP);
          c.pop = Math.max(0, c.pop - base0);
          if (c.shot) await writeFile(join(out, `level-${name}-${spec}-${lo}m.png`), Buffer.from(c.shot.split(',')[1], 'base64'));
          const row = { car: spec, fleet, from: A.lvl, to: m.lvl, at: lo, hysteresis: hyst, pixels: c.n, pop: +c.pop.toFixed(3), delta: Math.round(c.delta) };
          rows.push(row);
          const what = `${name}: ${spec} (${fleet ? 'fleet' : 'plain'}) ${A.lvl} to ${m.lvl} at ${lo} m`;
          if (c.n < 150) res.fails.push(`${what}: the car was not found on screen`);
          else {
            if (c.pop > LEVEL_POP) res.fails.push(`${what}: ${(c.pop * 100).toFixed(0)}% of the car's pixels change (at most ${LEVEL_POP * 100}%)`);
            if (c.delta > LEVEL_DELTA) res.fails.push(`${what}: color changes by ${Math.round(c.delta)} (at most ${LEVEL_DELTA})`);
          }
          // Carry on inward from the new level.
          await at(lo);
        }
        prev = cur;
      }
      await page.evaluate(() => { window.__rw.removeVehicle(window.__car); window.__car = null; window.__lv = null; });
    }
    // A car parked right beside the driver draws full detail, also on Low
    // with its single close-car slot, and also with a car tailgating the
    // player under the chase camera (owner screenshot, 0.58.61: the yellow
    // car beside the starter showed its one-draw level, windows a black
    // jagged patch, while the slot went to the unseen car under the lens).
    const beside = await page.evaluate(() => {
      const g = window.__rw, T = window.__st, p = g.player.vehicle;
      const c = Math.cos(T.h), s = Math.sin(T.h);
      const a = g.debug.spawnCar('sedan', T.x - s * 3.1, T.z + c * 3.1, T.h);
      const b = g.debug.spawnCar('sedan', T.x - c * 5.6, T.z - s * 5.6, T.h);
      for (const v of [a, b]) v.controls = { steer: 0, throttle: 0, brake: 1, handbrake: true };
      const r = g.renderer, real = r.render;
      r.render = () => {};
      try {
        for (let i = 0; i < 60; i++) {
          p.x = p.px = T.x; p.z = p.pz = T.z; p.heading = p.pheading = T.h; p.vx = p.vz = p.speed = 0;
          a.x = a.px = T.x - s * 3.1; a.z = a.pz = T.z + c * 3.1; a.heading = a.pheading = T.h; a.vx = a.vz = a.speed = 0;
          b.x = b.px = T.x - c * 5.6; b.z = b.pz = T.z - s * 5.6; b.heading = b.pheading = T.h; b.vx = b.vz = b.speed = 0;
          g.step(1 / 60); g.draw(1, 1 / 60);
        }
      } finally { r.render = real; }
      const lvl = (v) => (v.mesh && v.mesh.userData.fleet ? v.mesh.userData.nearLevel : -1);
      const out = { beside: lvl(a), behind: lvl(b) };
      g.removeVehicle(a); g.removeVehicle(b);
      return out;
    });
    if (beside.beside !== 0) res.fails.push(`${name}: a car parked 3.1 m beside the driver draws level ${beside.beside} (full detail, 0, expected; a car tailgating under the camera draws ${beside.behind})`);
    await page.close();
    res[name] = { street: st.name, cars, changes: rows, beside, errors };
    if (!rows.length) res.fails.push(`${name}: no level change was seen (the walk found nothing to compare)`);
    if (errors.length) res.fails.push(`${name}: page errors: ${errors[0]}`);
  }
  return res;
}

async function checkRoad(browser, base) {
  const res = { fails: [] };
  for (const [name, q] of [['low', 0.75], ['normal', 1]]) {
    const { page, errors } = await drivePage(browser, base, q);
    const st = await page.evaluate(STREET_FN);
    // No passers-by in these pictures: their walk moves on between two draws
    // of the same moment, so a pair near the camera was up to 300 changed
    // pixels with nothing switched, more on a slow runner (as the picture
    // captures: visual-regress/entry.js hidePeople).
    await page.evaluate(NO_PEOPLE_FN);
    const spots = [];
    for (const along of [0, 60, 120, 180, 240]) {
      const r = await page.evaluate(`(async () => {
        const g = window.__rw, T = window.__st, p = g.player.vehicle;
        const s = g.cityMesh && g.cityMesh.userData.stream;
        if (!s) return { none: true };
        p.x = p.px = T.x + Math.cos(T.h) * ${along}; p.z = p.pz = T.z + Math.sin(T.h) * ${along};
        p.heading = p.pheading = T.h; p.vx = p.vz = p.speed = 0;
        for (let i = 0; i < 40; i++) { g.step(1 / 60); g.draw(1, 1 / 60); s.flush(g.camera); }
        g.draw(1, 0);
        const cam = g.camera.position, tier = g.cityMesh.userData.tier ?? 1;
        // A tile's detail shows again within (middle distance - hysteresis/2) of
        // its edge: every tile at least that far is one the game may switch.
        const MID = [100, 170, 170][tier], show = MID - s.LOD.hyst / 2;
        const far = [];
        for (const t of s.tiles) {
          if (!t.group || !t.shown || !t.small) continue;
          const dx = cam.x < t.x0 ? t.x0 - cam.x : cam.x > t.x1 ? cam.x - t.x1 : 0;
          const dz = cam.z < t.z0 ? t.z0 - cam.z : cam.z > t.z1 ? cam.z - t.z1 : 0;
          if (Math.hypot(dx, dz) >= show) far.push(t);
        }
        const keep = far.map((t) => t.small.map((m) => m.visible));
        const c = g.renderer.domElement;
        const grab = () => { g.draw(1, 0); const k = document.createElement('canvas'); k.width = c.width; k.height = c.height; const x = k.getContext('2d'); x.drawImage(c, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
        // By kind of detail: the ground's own (road paint, decals, contact
        // and Low building shadows: ROAD_KEYS) and the rest (props, trim, glow).
        const share = (pick) => {
          const setVis = (on) => { for (const t of far) for (const m of t.small) if (pick(m.userData.key)) m.visible = on; };
          setVis(true); const a = grab(); setVis(false); const b = grab();
          far.forEach((t, i) => t.small.forEach((m, j) => { m.visible = keep[i][j]; }));
          let n = 0;
          for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++;
          return n / (a.length / 4);
        };
        const KEYS = ${JSON.stringify(['paint', 'decal', 'ao', 'aoCast'])};
        return { along: ${along}, tiles: far.length, changed: share((k) => KEYS.includes(k)), objects: share((k) => !KEYS.includes(k)) };
      })()`);
      spots.push(r);
      if (r.tiles > 0 && r.changed > ROAD_PIXELS) res.fails.push(`${name}: ${(r.changed * 100).toFixed(2)} % of the picture changes when ${r.tiles} far tiles switch their road surface detail, ${r.along} m along ${st.name} (at most ${(ROAD_PIXELS * 100).toFixed(2)} %)`);
    }
    await page.screenshot({ path: join(out, `road-${name}.png`) });
    await page.close();
    res[name] = { street: st.name, spots, errors };
    if (!spots.some((s) => s.tiles > 0)) res.fails.push(`${name}: no far tile with road detail was in view (nothing was tested)`);
    if (errors.length) res.fails.push(`${name}: page errors: ${errors[0]}`);
  }
  return res;
}

// ---------------------------------------------------------------------------
async function main() {
  await mkdir(out, { recursive: true });
  let dir = arg('dist', '');
  if (!dir) {
    dir = join(process.cwd(), 'build', 'glitch-lab-dist');
    await buildGame({ outDir: dir });
  }
  const server = await serve(0, resolve(dir));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ args: GPU });
  const report = { dist: dir, at: new Date().toISOString() };
  try {
    if (want('title')) {
      report.title = await checkTitle(browser, base);
      // A diagnostic second pass with a profiler (not part of the verdict).
      if (report.title.fails.length && !has('no-profile')) report.title.diagnosis = (await checkTitle(browser, base, true)).profiled;
    }
    if (want('paint')) report.paint = await checkPaint(browser, base);
    if (want('glass')) report.glass = await checkGlass(browser, base);
    if (want('levels')) report.levels = await checkLevels(browser, base);
    if (want('road')) report.road = await checkRoad(browser, base);
  } finally {
    await browser.close();
    server.close();
  }
  const fails = [];
  for (const k of ['title', 'paint', 'glass', 'levels', 'road']) if (report[k]) for (const f of report[k].fails) fails.push(`${k}: ${f}`);
  report.pass = fails.length === 0;
  await writeFile(join(out, 'report.json'), JSON.stringify(report, null, 1));
  const md = ['# Glitch Lab', '', `Build: ${dir}`, '', report.pass ? 'All checks passed.' : `Failed: ${fails.length} (${fails.map((f) => f.split(':')[0]).join(', ')})`, '', ...fails.map((f) => '- ' + f), ''];
  await writeFile(join(out, 'summary.md'), md.join('\n'));
  console.log(md.join('\n'));
  process.exitCode = report.pass ? 0 : 1;
}
if (import.meta.url === `file://${process.argv[1]}`) await main();
