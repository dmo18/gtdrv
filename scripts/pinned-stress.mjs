// Bounded stress test for the historical freeze with ~200 pinned cars
// (run 49686706254: debug-spawned cars are never swept, vehicles climbed
// 56 -> 237 and game time stopped at 2966 s). In headless Chromium on the
// built game, the loop stopped: N cars pinned by debug.spawnCar (home.craft,
// as the soak spawned them) are put down in a grid round the player on South
// Beach, awake, and the game is stepped in fixed 1/60 s steps for --seconds
// of game time, drawn every --draw steps. Then they are let go (home = null)
// and the player is taken 400 m away, and the sweep must clear them.
// Fails on a page error, on game time not advancing by the steps taken (a
// held pause), on a simulation step mean over --mean-ms or a worst step over
// --worst-ms, or on pinned cars left after the release. Writes a JSON summary.
// The draws are timed apart and only reported: in headless SwiftShader the
// GPU work of 250 cars queues up and one draw now and then waits 25 s for it
// (a CPU profile shows the main thread idle in native code, no new shader
// program, no JS), which says nothing about a phone's GPU.
//
//   node scripts/pinned-stress.mjs [--cars 200] [--seconds 60] [--draw 4]
//        [--mean-ms 12] [--worst-ms 250] [--json out.json] [--no-build]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { buildGame, serve } from './build.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const CARS = +arg('--cars', 200), SECONDS = +arg('--seconds', 60), DRAW = Math.max(1, +arg('--draw', 4));
const MEAN_MS = +arg('--mean-ms', 12), WORST_MS = +arg('--worst-ms', 250);
const JSON_OUT = arg('--json', null);
const t0 = Date.now();
const log = (m) => console.log(`[${((Date.now() - t0) / 1000) | 0} s] ${m}`);

if (!process.argv.includes('--no-build')) await buildGame({ minify: false });
const server = await serve(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + (e.stack || String(e))));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await page.goto(`http://127.0.0.1:${server.address().port}/?autostart&map=south-beach`);
await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 180000 });

const placed = await page.evaluate((n) => {
  const g = window.__rw;
  g.loop.stop();
  for (let k = 0; k < 60; k++) g.step(1 / 60);
  const specs = ['sedan', 'compact', 'suv', 'pickup', 'taxi', 'sports', 'van', 'midsize'];
  const p = g.player, cx = p.x, cz = p.z;
  // A grid of slots 6 m x 3.5 m round the player, nearest first; slots with
  // a wall or a building under them are skipped by the collision world's own test.
  const col = g.collision;
  const slots = [];
  for (let r = 1; slots.length < n * 3 && r < 60; r++) {
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
      const x = cx + i * 6, z = cz + j * 3.5;
      if (col && col.resolveCircle(x, z, 2.2).hit) continue;
      slots.push([x, z]);
    }
  }
  window.__ps = [];
  for (let k = 0; k < n && k < slots.length; k++) {
    const v = g.debug.spawnCar(specs[k % specs.length], slots[k][0], slots[k][1], (k * 0.7) % 6.28);
    v.asleep = false;
    window.__ps.push(v);
  }
  return { placed: window.__ps.length, vehicles: g.vehicles.length };
}, CARS);
log(`pinned ${placed.placed} cars, ${placed.vehicles} vehicles live`);

const run = await page.evaluate(([seconds, draw]) => {
  const g = window.__rw, steps = Math.round(seconds * 60), times = new Float64Array(steps), drawT = [];
  const gt0 = g.time;
  const slow = []; // the steps over 250 ms: index, step ms, draw ms, vehicles
  for (let k = 0; k < steps; k++) {
    const a = performance.now();
    g.step(1 / 60);
    const b = performance.now();
    const info = g.renderer && g.renderer.info;
    const progs0 = info && info.programs ? info.programs.length : 0;
    if (k % draw === 0) g.draw(1, draw / 60);
    const c = performance.now();
    times[k] = b - a;
    if (k % draw === 0) drawT.push(c - b);
    if (c - a > 250 && slow.length < 20) {
      let wrecked = 0, burning = 0;
      for (const v of g.vehicles) { if (v.wrecked) wrecked++; if (v.fire || v.burning || v.onFire) burning++; }
      slow.push({ k, stepMs: +(b - a).toFixed(1), drawMs: +(c - b).toFixed(1), vehicles: g.vehicles.length, wrecked, burning,
        programs: [progs0, info && info.programs ? info.programs.length : 0], calls: info && info.render ? info.render.calls : 0, hour: g.clock });
    }
    // A held pause (a dialog) is the freeze: stop early so the summary says so.
    if (g.paused && k > 120) return { steps: k + 1, advanced: g.time - gt0, paused: true, slow, drawT, times: Array.from(times.subarray(0, k + 1)) };
  }
  return { steps, advanced: g.time - gt0, paused: !!g.paused, slow, drawT, times: Array.from(times) };
}, [SECONDS, DRAW]);
const sorted = run.times.slice().sort((a, b) => a - b);
const mean = run.times.reduce((a, b) => a + b, 0) / run.times.length;
const p95 = sorted[Math.floor(sorted.length * 0.95)], worst = sorted[sorted.length - 1];
const dSorted = run.drawT.slice().sort((a, b) => a - b);
const drawMedian = dSorted[Math.floor(dSorted.length / 2)] || 0, drawWorst = dSorted[dSorted.length - 1] || 0;
log(`stepped ${run.steps} (${run.advanced.toFixed(1)} s game time): simulation mean ${mean.toFixed(2)} ms, p95 ${p95.toFixed(2)} ms, worst ${worst.toFixed(1)} ms; draws (not judged) median ${drawMedian.toFixed(1)} ms, worst ${drawWorst.toFixed(0)} ms`);

const after = await page.evaluate(() => {
  const g = window.__rw, p = g.player;
  const pinnedLive = window.__ps.filter((v) => !v.removed).length;
  for (const v of window.__ps) if (v.home && v.home.craft === v) v.home = null;
  // Away from them (the sweep takes craft nobody uses past 300 m), then a few sweeps.
  const v = p.vehicle || null;
  const tx = p.x + 400, tz = p.z;
  if (v) { v.x = v.px = tx; v.z = v.pz = tz; v.vx = v.vz = v.speed = 0; } else { p.walker.x = p.walker.px = tx; p.walker.z = p.walker.pz = tz; }
  for (let k = 0; k < 60 * 4; k++) {
    if (v) { v.x = v.px = tx; v.z = v.pz = tz; v.vx = v.vz = v.speed = 0; }
    g.step(1 / 60);
  }
  return { pinnedLive, leftAfterRelease: window.__ps.filter((o) => !o.removed).length, vehicles: g.vehicles.length };
});
log(`after release: ${after.leftAfterRelease} of ${after.pinnedLive} left, ${after.vehicles} vehicles live`);

const fails = [];
if (errors.length) fails.push(`${errors.length} page errors: ${errors[0].slice(0, 300)}`);
if (run.paused) fails.push('the game paused during the run');
if (run.advanced < run.steps / 60 - 0.05) fails.push(`game time advanced ${run.advanced.toFixed(2)} s for ${run.steps} steps`);
if (mean > MEAN_MS) fails.push(`mean step ${mean.toFixed(2)} ms > ${MEAN_MS}`);
if (worst > WORST_MS) fails.push(`worst step ${worst.toFixed(1)} ms > ${WORST_MS}`);
if (placed.placed < CARS) fails.push(`only ${placed.placed} of ${CARS} cars placed`);
if (after.leftAfterRelease > 0) fails.push(`${after.leftAfterRelease} released cars not swept`);
if (run.slow.length) log('slow steps: ' + JSON.stringify(run.slow));
const summary = { drawMedianMs: +drawMedian.toFixed(2), drawWorstMs: +drawWorst.toFixed(1), slow: run.slow, cars: placed.placed, vehiclesLive: placed.vehicles, steps: run.steps, gameSeconds: +run.advanced.toFixed(2), meanMs: +mean.toFixed(3), p95Ms: +p95.toFixed(3), worstMs: +worst.toFixed(2), paused: run.paused, swept: after.pinnedLive - after.leftAfterRelease, left: after.leftAfterRelease, errors: errors.length, fails };
if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary));
await browser.close();
server.close();
process.exit(fails.length ? 1 : 0);
