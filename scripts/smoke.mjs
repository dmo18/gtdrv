// Builds the game, opens it in headless Chromium at phone size, drives
// forward for a few seconds and fails on any error.
import { createRequire } from 'node:module';
import { mkdir, readFile } from 'node:fs/promises';
import { graphicsRun } from './play-lab/graphics.mjs';
import { buildGame, serve } from './build.mjs';
import { continueCheck } from './continue-check.mjs';
import { TIERS } from '../src/core/tiers.js';

// A screenshot waits for the next drawn frame. A frame of the whole city
// in software GL took about 3 s on a fast machine and has passed 30 s
// (Playwright's default) on a loaded 2-core CI runner, failing the run
// on a picture only. The game checks themselves do not wait on frames.
const SHOT_MS = 90000;

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}

await buildGame();
const server = await serve(0);
const port = server.address().port;
await mkdir('shots', { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
const requests = [];
page.on('request', (r) => requests.push(r.url()));

let failed = false;
const check = (ok, label) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`);
  if (!ok) failed = true;
};

try {
  // The default page (no parameters): the Miami map.
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${port}/?autostart`);
  await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 90000 });
  const loadMs = Date.now() - t0;
  console.log('PLAY_LAB_START ' + JSON.stringify(await page.evaluate(() => ({
    runningMs: window.__rwStartMs, cityMs: window.__rw.city.buildMs,
    warmMs: window.__rw.graphics.warmMs, modelWorker: performance.getEntriesByType('resource').some(e => e.name.endsWith('/fleetworker.js')),
  }))));
  await page.waitForTimeout(1500);
  const before = await page.evaluate(() => ({ x: window.__rw.player.x, z: window.__rw.player.z, cars: window.__rw.vehicles.length, map: window.__rw.city.map, cityMs: window.__rw.city.buildMs, meshMs: Math.round(window.__rw.cityMesh.userData.buildMs) }));
  check(before.map === 'miami', `the default page is the Miami map (${before.map}; loaded in ${loadMs} ms: city ${before.cityMs} ms, mesh ${before.meshMs} ms)`);
  check(before.cityMs + before.meshMs < 8000, `Miami build time within budget (${before.cityMs + before.meshMs} ms of 8000)`);
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    for (let i = 0; i < 300; i++) window.__rw.step(1 / 60);
  });
  await page.waitForTimeout(300);
  const mid = await page.evaluate(() => ({ x: window.__rw.player.x, z: window.__rw.player.z, speed: window.__rw.player.vehicle?.speed ?? 0, t: window.__rw.time, cars: window.__rw.vehicles.length }));
  await page.screenshot({ path: 'shots/drive.png', timeout: SHOT_MS });
  await page.keyboard.up('ArrowUp');
  const moved = Math.hypot(mid.x - before.x, mid.z - before.z);
  check(moved > 3, `car moved under throttle (${moved.toFixed(1)} m, sim time ${mid.t.toFixed(1)} s)`);
  // Counted after the 5 s drive: since the quiet start (0.16.1, core/quietstart.js) no
  // moving car is seeded at load, and the parked cars come in a car a step.
  check(mid.cars > 3, `parked cars spawned (${mid.cars} vehicles after 5 s)`);
  check(Number.isFinite(mid.x) && Number.isFinite(mid.speed), 'state is finite');
  // The 60 program budget of a Miami region (docs/PERF.md programs_start) through a fight: out of
  // the car, hold fire at the nearest person with draws between (the gun in the hand, the flash,
  // sparks, KO stars). 0.13.8: the gun's own material compiled a 61st program at the first shot.
  await page.waitForFunction(() => !window.__rw.graphics || window.__rw.graphics.warmDone !== false, null, { timeout: 60000 });
  const shots = await page.evaluate(() => {
    const g = window.__rw;
    const n = () => (g.renderer.info.programs ? g.renderer.info.programs.length : 0);
    if (g.player.vehicle) {
      const v = g.player.vehicle;
      v.vx = v.vz = 0; v.speed = 0; v.driver = null;
      g.player.vehicle = null;
      g.setPlayerMode('foot');
    }
    // Weapons are locked until bought (owner decision, D3): buy the pistol first, as a player would.
    // A new game holds no points since the launch plan: give the harness some, as earned play would.
    if (g.progress && g.progress.wallet) g.progress.wallet.grant += 100000;
    if (g.wallet && g.wallet.buy) g.wallet.buy('weapon-pistol');
    for (let i = 0; i < 30; i++) g.step(1 / 60);
    g.draw(1, 0);
    const p0 = n(), w = g.player.walker;
    const peds = g.peds && g.peds.slots ? g.peds.slots.map((s) => s.ped).filter((q) => q.active && q.life === 'ok') : [];
    peds.sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z));
    const ped = peds[0];
    let shot = 0;
    const off = g.events.on('shot', () => shot++);
    g.input.press('fire');
    for (let i = 0; i < 90; i++) {
      if (ped) {
        const dx = ped.x - w.x, dz = ped.z - w.z, l = Math.hypot(dx, dz) || 1;
        g.aim.dx = dx / l; g.aim.dy = 0; g.aim.dz = dz / l; g.aim.manual = true;
        w.heading = Math.atan2(dz, dx);
      }
      g.step(1 / 60);
      if (i % 10 === 0) g.draw(1, 0);
    }
    g.input.release('fire');
    g.aim.manual = false;
    for (let i = 0; i < 20; i++) g.step(1 / 60);
    g.draw(1, 0);
    off();
    return { p0, p1: n(), shot };
  });
  check(shots.shot > 0 && shots.p1 === shots.p0 && shots.p1 <= 60, `Miami: shots fired compile no shader program, at most 60 in all (${shots.shot} shots, ${shots.p0} -> ${shots.p1})`);
  // Use the built HUD, next WebGL draw, pause card and actual downloaded ZIP.
  const played = await page.evaluate(async () => {
    const g = window.__rw;
    g.loop.stop();
    const flag = document.querySelector('.rw-mark');
    for (let i = 0; i < 2; i++) {
      flag.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      g.draw(1, 0);
      // Return control to the browser between taps, as on a phone.
      if (!i) await new Promise(resolve => requestAnimationFrame(() => resolve()));
    }
    g.menu.open();
    document.querySelector('[data-role="head-feedback"], [data-role="feedback"]').click(); // reworked menu: Report in the head
    return g.flight.rec.total.frames;
  });
  await page.waitForSelector('[data-role="feedback-save"]:enabled', { state: 'attached', timeout: 30000 });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.evaluate(() => document.querySelector('[data-role="feedback-save"]').click()),
  ]);
  const zip = await readFile(await download.path());
  const archiveState = await page.evaluate(() => window.__rw.flight.flags.map(f => [f.id, f.image]));
  console.log('PLAY_LAB_REPORT ' + JSON.stringify({ played, flags: archiveState, entries: zip.readUInt16LE(zip.length - 12),
    bytes: zip.length, summary: zip.includes('Run flags: 2'), jpeg: zip.includes(Buffer.from([255, 216, 255])) }));
  check(played > 0 && zip.readUInt16LE(zip.length - 12) === 4 && zip.includes('Run flags: 2') &&
    zip.includes('flag-001.jpg') && zip.includes('flag-002.jpg') && zip.includes(Buffer.from([255, 216, 255])),
  'Report downloads two numbered game screenshots and session details in one ZIP');
  await page.evaluate(() => window.__rw.menu.close());
  await graphicsRun(page, check, { fixedWork: true });
  if (process.argv.includes('--extra')) {
    // The extra checks start on the procedural island (?map=island).
    await page.goto(`http://127.0.0.1:${port}/?autostart&map=island`);
    await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 60000 });
    await page.waitForTimeout(1500);
    check(await page.evaluate(() => !window.__rw.city.map), '?map=island opens the procedural island');
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      for (let i = 0; i < 240; i++) window.__rw.step(1 / 60);
    });
    await page.keyboard.up('ArrowUp');
    const mod = await import('./smoke-extra.mjs');
    failed = (await mod.default(page, check)) === false || failed;
  }
  {
    // A phone that boots at Low (the saved setting, as the first-run probe
    // stores it): the street view at the start place keeps to the Low row of
    // the tier table (src/core/tiers.js: calls, triangles, shader programs),
    // so new art scales down on Low or fails here.
    // (Last, on the same page loaded again: a second page beside the first ran two
    // games at once and timed out on the CI runner.)
    const low = page;
    await low.addInitScript(() => {
      if (!sessionStorage.getItem('smoke.low')) {
        sessionStorage.setItem('smoke.low', '1');
        localStorage.setItem('rustwater.save.v1', JSON.stringify({ settings: { quality: 0.75, qualityBenchmarked: true, qualityChosen: true } }));
      }
    });
    await low.goto(`http://127.0.0.1:${port}/?autostart`, { waitUntil: 'commit', timeout: 120000 });
    await low.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 120000 });
    await low.waitForFunction(() => !window.__rw.graphics || window.__rw.graphics.warmDone !== false, null, { timeout: 120000 });
    const lowView = await low.evaluate(() => {
      const g = window.__rw;
      for (let i = 0; i < 120; i++) g.step(1 / 60);
      g.draw(1, 0);
      g.draw(1, 0);
      const info = g.renderer.info;
      return { q: g.quality, calls: info.render.calls, tris: info.render.triangles, programs: info.programs ? info.programs.length : 0 };
    });
    const L = TIERS.Low;
    check(lowView.q < 1 && lowView.calls <= L.calls && lowView.tris <= L.triangles && lowView.programs <= L.programs,
      `Low boot keeps to the Low budget (quality ${lowView.q}: ${lowView.calls} of ${L.calls} calls, ${Math.round(lowView.tris / 1000)}k of ${L.triangles / 1000}k triangles, ${lowView.programs} of ${L.programs} programs)`);
  }
  // Continue after a real reload, during the opening and after it (scripts/continue-check.mjs).
  await continueCheck(page, `http://127.0.0.1:${port}/`, check);
  const external = requests.filter((u) => !u.startsWith(`http://127.0.0.1:${port}/`) && !u.startsWith('data:') && !u.startsWith('blob:'));
  check(external.length === 0, `no outside network requests (${external.length})`);
  check(errors.length === 0, `no page errors (${errors.length})`);
  for (const e of errors.slice(0, 10)) console.log('   ', e);
} catch (e) {
  console.log('FAIL', e.message);
  for (const er of errors.slice(0, 10)) console.log('   ', er);
  failed = true;
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
