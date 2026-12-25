// Developer helper: reports draw calls, triangles, shader programs and
// step/draw cost in a fixed daytime street view, a night view and the
// worst frame of the first seconds of play (first-time costs).
// usage: node scripts/perf.mjs [query]   (e.g. map=island)
// The two street views of the budget (docs/PERF.md, docs/PLAN_V3.md 7):
//   node scripts/perf.mjs                      the Beach start (default map)
//   node scripts/perf.mjs map=miami-downtown   Downtown
// RW_QUALITY=1.25 measures the High tier (0.75 Low, 1 Normal, the default);
// the last line says whether the day and night views keep to its budget.
import { createRequire } from 'node:module';
import { buildGame, serve } from './build.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
await buildGame();
const server = await serve(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 915, height: 412 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('pageerror', String(e)));
// Record every animation frame from the very start, to catch hitches.
await page.addInitScript(() => {
  const gaps = (window.__rwGaps = []);
  let last = 0;
  const tick = (t) => {
    if (last) gaps.push(t - last);
    last = t;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
// RW_QUALITY below 1: the saved setting says Low before the page loads,
// as on a phone that boots at Low (Low paint and crowd, no Normal shader
// programs compiled first and then switched).
if (process.env.RW_QUALITY && Number(process.env.RW_QUALITY) < 1) {
  await page.addInitScript((q) => {
    try {
      localStorage.setItem('rustwater.save.v1', JSON.stringify({ settings: { quality: q, qualityBenchmarked: true, qualityChosen: true } }));
    } catch {
      /* no storage: measured as set after load */
    }
  }, Number(process.env.RW_QUALITY));
}
// Optional extra query, e.g. `node scripts/perf.mjs map=island` (the
// default page is the Miami map).
const extra = process.argv[2] ? '&' + process.argv[2] : '';
await page.goto(`http://127.0.0.1:${server.address().port}/?autostart${extra}`);
await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 30000 });
// Worst single-call JS cost of each system and of the final draw (which
// includes any shader compiles) while the game runs for a few seconds.
const startGaps = await page.evaluate(() => {
  const g = window.__rw;
  const worst = (window.__rwWorst = {});
  const wrap = (obj, key, label) => {
    const f = obj[key];
    if (typeof f !== 'function') return;
    obj[key] = function (...a) {
      const t = performance.now();
      const r = f.apply(this, a);
      const d = performance.now() - t;
      if (!(worst[label] >= d)) worst[label] = d;
      return r;
    };
  };
  for (const s of g.systems) for (const k of ['update', 'render', 'always']) wrap(s, k, s.name + '.' + k);
  if (g.renderFrame) wrap(g, 'renderFrame', 'renderFrame');
  return window.__rwGaps.length;
});
await page.waitForTimeout(6000);
const quality = process.env.RW_QUALITY ? Number(process.env.RW_QUALITY) : 1;
const out = await page.evaluate(([startGaps, breakdown, service, quality, at]) => {
  const g = window.__rw;
  g.quality = quality;
  const gaps = window.__rwGaps.slice(startGaps);
  const sorted = gaps.slice().sort((a, b) => b - a);
  g.loop.stop();
  const info = g.renderer.info;
  const gl = g.renderer.getContext(), px = new Uint8Array(4);
  const programsAtStart = info.programs ? info.programs.length : 0;
  // Measure at a fixed pixel ratio of 1 so runs compare; report what the
  // adaptive controller had picked on this (software) renderer.
  const adaptiveScale = g.graphics && g.graphics.res ? g.graphics.res.scale : null;
  if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
  // Lazy lot collision cells (world/collision.js) the 300 steps fill.
  const lotLayer = g.cityMesh.userData.stream && g.cityMesh.userData.stream.lotLayer ? g.cityMesh.userData.stream.lotLayer() : null;
  const cells0 = lotLayer ? lotLayer.stats.cells : 0;
  let t0 = performance.now();
  for (let i = 0; i < 300; i++) g.step(1 / 60);
  const stepMs = (performance.now() - t0) / 300;
  const stepLotCells = lotLayer ? lotLayer.stats.cells - cells0 : null;
  t0 = performance.now();
  for (let i = 0; i < 300; i++) g.step(1 / 60);
  const stepMs2 = (performance.now() - t0) / 300;
  // A fixed street view: the player parking loted at the spawn point.
  const v = g.player.vehicle, c = g.city;
  if (v) { v.x = v.px = c.spawn.x; v.z = v.pz = c.spawn.z; v.heading = v.pheading = c.spawn.heading; v.vx = v.vz = 0; v.speed = 0; }
  // RW_AT=x,z,heading: the same view from another street (landmarks, docs/STATUS.md B1).
  if (v && at) { v.x = v.px = at[0]; v.z = v.pz = at[1]; v.heading = v.pheading = at[2] || 0; g.player.x = at[0]; g.player.z = at[1]; if (g.snapCam) g.snapCam(); }
  // RW_SERVICE=1: two service vehicles in view, lamps on (V1 budget check).
  if (service && v && g.debug) {
    const fx = Math.cos(v.heading), fz = Math.sin(v.heading), rx = -fz, rz = fx;
    const a = g.debug.spawnCar('firetruck', v.x + fx * 16 + rx * 3, v.z + fz * 16 + rz * 3, v.heading + Math.PI);
    const b = g.debug.spawnCar('ambulance', v.x + fx * 26 - rx * 3, v.z + fz * 26 - rz * 3, v.heading);
    a.siren = b.siren = true;
  }
  const view = (hour) => {
    g.daynight.setHour(hour);
    for (let i = 0; i < 30; i++) g.step(1 / 60);
    g.draw(1, 1 / 60);
    // A streamed map: every near tile at the view built first.
    const st = g.cityMesh.userData.stream;
    if (st) st.flush(g.camera);
    g.draw(1, 1 / 60);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const p0 = info.programs ? info.programs.length : 0;
    let cpu = 0;
    const t = performance.now();
    for (let i = 0; i < 20; i++) {
      const a = performance.now();
      g.draw(1, 1 / 60);
      cpu += performance.now() - a;
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    }
    const gr = g.graphics || {};
    // Far level triangles in the index buffers (before frustum culling).
    let farTris = 0;
    g.cityMesh.traverse((o) => { if (o.isMesh && o.name === 'far' && o.visible) farTris += Math.min(o.geometry.drawRange.count, o.geometry.index ? o.geometry.index.count : 0) / 3; });
    return { farTris: Math.round(farTris), calls: gr.calls || info.render.calls, triangles: gr.triangles || info.render.triangles, drawCpuMs: +(cpu / 20).toFixed(2), frameMs: +((performance.now() - t) / 20).toFixed(2), newPrograms: (info.programs ? info.programs.length : 0) - p0 };
  };
  const day = view(13);
  // Triangles by mesh name in the day view, main pass and shadow pass
  // (RW_BREAKDOWN=1 in the environment).
  if (breakdown) {
    const cat = {};
    const count = (o, pass) => {
      const geo = o.geometry;
      let n = geo.index ? Math.min(geo.index.count, geo.drawRange.count) : Math.min(geo.attributes.position.count, geo.drawRange.count);
      n /= 3;
      if (o.isInstancedMesh) n *= o.count;
      if (o.isBatchedMesh) { n = 0; for (let i = 0; i < o._multiDrawCount; i++) n += o._multiDrawCounts[i] / 3; }
      let p = o.parent, top = '';
      while (p) { if (p.name) top = p.name; p = p.parent; }
      const k = pass + ' ' + (o.name || o.material.name || o.material.type) + ' in ' + top;
      cat[k] = cat[k] || [0, 0];
      cat[k][0]++;
      cat[k][1] += n;
    };
    // Wrapped, not replaced: a batch (the trees) builds its draw list there.
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      const r = o.onBeforeRender, sh = o.onBeforeShadow;
      o.onBeforeRender = function (...a) { const x = r.apply(this, a); count(this, 'main'); return x; };
      o.onBeforeShadow = function (...a) { const x = sh.apply(this, a); count(this, 'shadow'); return x; };
    });
    g.draw(1, 1 / 60);
    day.breakdown = Object.entries(cat).sort((a, b) => b[1][1] - a[1][1]).slice(0, 16).map(([k, v]) => `${k}: ${v[0]} calls, ${Math.round(v[1])} tris`);
    g.scene.traverse((o) => { if (o.isMesh) { delete o.onBeforeRender; delete o.onBeforeShadow; } });
  }
  const night = view(23);
  const kinds = {};
  for (const x of g.vehicles) kinds[x.kind] = (kinds[x.kind] || 0) + 1;
  const worstJs = Object.entries(window.__rwWorst).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => k + ' ' + v.toFixed(1));
  return {
    day, night, worstJs, stepMs: +stepMs.toFixed(3), stepMsNext300: +stepMs2.toFixed(3), stepLotCells,
    pixelRatio: g.renderer.getPixelRatio(), adaptiveScale, warmMs: g.graphics && g.graphics.warmMs ? +g.graphics.warmMs.toFixed(0) : null,
    programs: info.programs ? info.programs.length : 0, programsAtStart,
    firstFrames: { count: gaps.length, worstMs: sorted.slice(0, 5).map((x) => +x.toFixed(0)), over50ms: gaps.filter((x) => x > 50).length },
    geometries: info.memory.geometries, textures: info.memory.textures, vehicles: kinds,
    map: g.city.map || 'island', cityMs: g.city.buildMs || null, meshMs: Math.round(g.cityMesh.userData.buildMs),
    lots: g.city.lots ? g.city.lots.length : 0,
    stream: g.cityMesh.userData.stream ? { ...g.cityMesh.userData.stream.stats, lotStats: g.cityMesh.userData.stream.lotStats, worstSliceMs: +g.cityMesh.userData.stream.stats.worstSliceMs.toFixed(1), buildMs: Math.round(g.cityMesh.userData.stream.stats.buildMs) } : null,
    heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null,
  };
}, [startGaps, !!process.env.RW_BREAKDOWN, !!process.env.RW_SERVICE, quality, process.env.RW_AT ? process.env.RW_AT.split(',').map(Number) : null]);
console.log(JSON.stringify(out, null, 1));
// Budget of the street view by tier (PLAN_V3 section 7, 0.9.0).
const BUDGET = { 0.75: { calls: 130, tris: 120000, name: 'Low' }, 1: { calls: 210, tris: 295000, name: 'Normal' }, 1.25: { calls: 270, tris: 425000, name: 'High' } }[quality];
if (BUDGET) {
  const ok = (v) => v.calls <= BUDGET.calls && v.triangles <= BUDGET.tris;
  console.log(`${BUDGET.name} budget ${BUDGET.calls} calls, ${BUDGET.tris / 1000}k triangles: day ${out.day.calls} / ${(out.day.triangles / 1000).toFixed(0)}k ${ok(out.day) ? 'ok' : 'OVER'}, night ${out.night.calls} / ${(out.night.triangles / 1000).toFixed(0)}k ${ok(out.night) ? 'ok' : 'OVER'}; ${out.programs} programs`);
}
await browser.close();
server.close();
