// Glitch Lab (owner 2026-12-20, on 0.58.46: "me telling you this is a clear
// indication that you and your Labs have failed"). Four checks for the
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
//   levels   (only with --only levels: not yet reliable, see want())
//            a traffic car of each kind of body (fleet and plain) walked
//            through its distance levels a metre at a time: the car's mean
//            color either side of each level change differs by at most
//            LEVEL_DELTA (0 to 255 RGB distance): no shade or skin change.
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
// usage: node scripts/glitch-lab.mjs [--dist DIR] [--only title,paint,levels,road]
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
export const LEVEL_DELTA = 24;
export const ROAD_PIXELS = 0.0005;
const W = 915, H = 412;
const out = arg('out', 'build/glitch-lab');
const only = arg('only', '') ? new Set(arg('only', '').split(',')) : null;
// The levels check is not yet reliable (0.58.47: its walk saw no level
// change on the spawned cars): it runs only when asked for (--only levels).
const want = (k) => (only ? only.has(k) : k !== 'levels');
const GPU = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

// ---------------------------------------------------------------------------
// Page helpers (run in the page)
// ---------------------------------------------------------------------------
// Played refreshes: requestAnimationFrame callbacks wait for pump(ts).
function initVsync() {
  const q = new Map();
  let id = 0;
  const V = (window.__gl = { q, pumps: 0, manual: false, nraf: window.requestAnimationFrame.bind(window), long: [], inFrame: false });
  window.requestAnimationFrame = (cb) => {
    if (!V.manual) return V.nraf(cb);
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
async function checkTitle(browser, base) {
  const { page, errors } = await newPage(browser, base + '/', true);
  await page.waitForFunction(() => { const b = document.getElementById('play'); return window.__rw && b && !b.disabled && getComputedStyle(b).display !== 'none'; }, null, { timeout: 300000 });
  const cdp = await page.context().newCDPSession(page);
  // The played refresh from here on, at 4x CPU. The draw calls themselves
  // are left out (software raster is not a phone's GPU; their JavaScript stays).
  await page.evaluate(() => {
    const gl = window.__rw.renderer.getContext();
    for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) if (gl[k]) gl[k] = () => {};
  });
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
  const long = await page.evaluate(() => window.__gl.long.slice());
  await page.close();
  const t = rows.filter((r) => r.title);
  // (Pace: not while the first-run quality probe times refreshes at full rate.)
  const paced = t.filter((r) => !r.bench);
  const pictures = paced.reduce((a, r) => a + r.drew, 0) / Math.max(1, paced.length);
  const maxSlices = Math.max(0, ...t.map((r) => r.slices));
  // Long tasks that are not a refresh's own callbacks (those are timed in rows).
  const frameMs = rows.map((r) => r.ms);
  // (A task that overlaps a refresh's own callbacks is that refresh.)
  const outside = long.filter((l) => !rows.some((r) => r.t0 < l[0] + l[1] && r.t0 + r.ms > l[0])).map((l) => Math.round(l[1]));
  const worst = Math.max(0, ...outside);
  const res = {
    refreshes: t.length, pacedRefreshes: paced.length, picturesPerRefresh: +pictures.toFixed(3), maxSlicesPerRefresh: maxSlices,
    worstTaskMs: worst, tasksOver100: outside.filter((x) => x > 100).length,
    frameMsP95: pct(frameMs.filter((x, i) => rows[i].compiled === 0), 0.95), errors,
  };
  res.fails = [];
  if (paced.length < 60) res.fails.push(`only ${paced.length} title refreshes outside the quality probe (at least 60 needed)`);
  if (!(pictures <= TITLE_PICTURES_PER_REFRESH)) res.fails.push(`title draws ${pictures.toFixed(2)} pictures a refresh (at most ${TITLE_PICTURES_PER_REFRESH}: an even 30 a second)`);
  if (maxSlices > TITLE_SLICES_PER_REFRESH) res.fails.push(`sound bank ran ${maxSlices} slices between two refreshes (at most ${TITLE_SLICES_PER_REFRESH})`);
  if (worst > TITLE_TASK_MS) res.fails.push(`a ${worst} ms main-thread task behind the title at 4x CPU (at most ${TITLE_TASK_MS})`);
  if (errors.length) res.fails.push('page errors: ' + errors.slice(0, 3).join(' | '));
  return res;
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

async function checkLevels(browser, base) {
  const res = { fails: [] };
  for (const [name, q] of [['low', 0.75], ['normal', 1]]) {
    const { page, errors } = await drivePage(browser, base, q);
    const st = await page.evaluate(STREET_FN);
    // Cars of their own (game.debug.spawnCar, held on the brake): a fleet
    // sedan (most traffic) and a plain-bodied tow truck.
    const kinds = await page.evaluate((specs) => {
      const g = window.__rw, p = g.player.vehicle, T = window.__st, out = [];
      for (const u of g.vehicles) if (u !== p && Math.hypot(u.x - p.x, u.z - p.z) < 300) { u.x += 4000; u.px = u.x; }
      window.__cars = specs.map((id, k) => {
        const v = g.debug.spawnCar(id, T.x + 6000 + k * 50, T.z, T.h);
        v.controls = { steer: 0, throttle: 0, brake: 1, handbrake: true };
        return v;
      });
      for (const u of window.__cars) out.push({ spec: u.spec.id, fleet: !!(u.mesh && u.mesh.userData.fleet) });
      return out;
    }, ['sedan', 'towtruck']);
    const rows = [];
    // The car at d m ahead: its level and mean color.
    const at = (ci, d) => page.evaluate(`(async () => {
      const g = window.__rw, T = window.__st, p = g.player.vehicle, t = window.__cars[${ci}];
      if (!t || t.removed || !t.mesh) return { lvl: 'gone', n: 0 };
      for (const [k, u] of window.__cars.entries()) if (k !== ${ci}) { u.x = u.px = T.x + 6000 + k * 50; }
      const place = () => {
        t.x = t.px = T.x + Math.cos(T.h) * ${d}; t.z = t.pz = T.z + Math.sin(T.h) * ${d};
        t.heading = t.pheading = T.h + 0.6; t.vx = t.vz = t.speed = 0; t.asleep = false;
        p.x = p.px = T.x; p.z = p.pz = T.z; p.heading = p.pheading = T.h; p.vx = p.vz = p.speed = 0;
      };
      // Long enough for a level's cross-fade to finish.
      for (let i = 0; i < 40; i++) { place(); g.step(1 / 60); g.draw(1, 1 / 60); }
      const ud = t.mesh.userData;
      const lvl = (ud.lodFar ? 'far' : 'near' + ud.nearLevel) + (ud.heroNear ? '-hero' : '');
      const c = await (${MASK_FN})((on) => { t.mesh.visible = on; });
      return { lvl, ...c };
    })()`);
    for (let ci = 0; ci < kinds.length; ci++) {
      // Levels on a coarse walk in, then each change found to a metre and
      // the car's color taken a metre either side of it.
      const D = [80, 60, 45, 34, 26, 20, 15, 11, 8];
      let prev = { d: D[0], ...(await at(ci, D[0])) };
      for (let i = 1; i < D.length; i++) {
        const cur = { d: D[i], ...(await at(ci, D[i])) };
        if (cur.lvl !== prev.lvl && cur.lvl !== 'gone' && prev.lvl !== 'gone') {
          let hi = prev.d, lo = cur.d; // level of hi = prev.lvl
          while (hi - lo > 1) {
            const mid = Math.round((hi + lo) / 2);
            const m = await at(ci, mid);
            if (m.lvl === prev.lvl) hi = mid; else lo = mid;
          }
          const A = await at(ci, hi), B = await at(ci, lo);
          if (A.n > 30 && B.n > 30 && A.lvl !== B.lvl) {
            const delta = Math.hypot(A.r - B.r, A.g - B.g, A.b - B.b);
            rows.push({ car: kinds[ci].spec, fleet: kinds[ci].fleet, from: A.lvl, to: B.lvl, at: lo, delta: Math.round(delta) });
            if (delta > LEVEL_DELTA) res.fails.push(`${name}: ${kinds[ci].spec} (${kinds[ci].fleet ? 'fleet' : 'plain'}) changes color by ${Math.round(delta)} going ${A.lvl} to ${B.lvl} at ${lo} m (at most ${LEVEL_DELTA})`);
          }
        }
        prev = cur;
      }
    }
    await page.close();
    res[name] = { street: st.name, cars: kinds, changes: rows, errors };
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
        const KEYS = ${JSON.stringify(['paint', 'decal', 'ao'])};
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
    if (want('title')) report.title = await checkTitle(browser, base);
    if (want('paint')) report.paint = await checkPaint(browser, base);
    if (want('levels')) report.levels = await checkLevels(browser, base);
    if (want('road')) report.road = await checkRoad(browser, base);
  } finally {
    await browser.close();
    server.close();
  }
  const fails = [];
  for (const k of ['title', 'paint', 'levels', 'road']) if (report[k]) for (const f of report[k].fails) fails.push(`${k}: ${f}`);
  report.pass = fails.length === 0;
  await writeFile(join(out, 'report.json'), JSON.stringify(report, null, 1));
  const md = ['# Glitch Lab', '', `Build: ${dir}`, '', report.pass ? 'All checks passed.' : 'Failed:', '', ...fails.map((f) => '- ' + f), ''];
  await writeFile(join(out, 'summary.md'), md.join('\n'));
  console.log(md.join('\n'));
  process.exitCode = report.pass ? 0 : 1;
}
if (import.meta.url === `file://${process.argv[1]}`) await main();
