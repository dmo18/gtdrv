// South Beach opening check (v0.58 campaign, Agent 2): a first install in
// headless Chromium at phone size, with nothing in storage and no URL
// parameters. Measures the wait from page load to the title and from PLAY
// to the car moving under GAS, checks that nothing asks a question first,
// that the cold open (A1) is running and can be skipped, and that driving
// off to explore steps A1 aside so the jobs open. Then checks that a ?map=
// link to an unfinished map still opens on this test server (development
// access) and does not on a production-style origin.
//
// Headless timings are not phone timings: the owner's target (driving within
// 30 s of launch) is checked here as an upper bound only.
//
// usage: node scripts/sb-opening.mjs [--no-build] [--size=844x390]
// Writes dist/opening/opening.json, opening.md and two pictures.
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { buildGame, serve } from './build.mjs';
import { LOANER_SPEC } from '../src/core/loaner.js';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}

const TARGET_S = 30; // owner: driving within 30 s of launch
const WANDER_WAIT_S = 6; // A1 steps aside after 5 s away from its places (world/sbslice.js A1_WANDER_S)
const SHOT_MS = 90000;
const sizeArg = process.argv.find((a) => a.startsWith('--size='));
const [W, H] = sizeArg ? sizeArg.slice(7).split('x').map(Number) : [844, 390];
const OUT = 'dist/opening';

if (!process.argv.includes('--no-build')) await buildGame();
const server = await serve(0);
const origin = `http://127.0.0.1:${server.address().port}/`;
await mkdir(OUT, { recursive: true });

const checks = [];
const check = (ok, name, detail = '') => { checks.push({ name, ok: !!ok, detail: String(detail) }); console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail ? ': ' + detail : '')); };
const result = { size: `${W}x${H}`, checks };
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const t0 = Date.now();
  await page.goto(origin);
  await page.waitForFunction(() => { const p = document.getElementById('play'); return !!(window.__rw && p && !p.disabled && p.offsetParent); }, null, { timeout: 120000 });
  result.titleReadyS = (Date.now() - t0) / 1000;
  result.map = await page.evaluate(() => window.__rw.city && window.__rw.city.mapId);
  check(result.map === 'south-beach', 'a first install opens on South Beach', result.map);
  await page.screenshot({ path: `${OUT}/1-title.jpg`, type: 'jpeg', quality: 70, timeout: SHOT_MS });

  // PLAY, then GAS held (the keyboard's throttle: the same input as the GAS pedal).
  await page.locator('#play').click();
  const tPlay = Date.now();
  await page.keyboard.down('ArrowUp');
  let asked = false, controlS = null, driveS = null;
  while ((Date.now() - tPlay) / 1000 < 60 && driveS === null) {
    const s = await page.evaluate(() => {
      const g = window.__rw, v = g.player.vehicle;
      return { ask: !!(g.menu && g.menu.isAsking && g.menu.isAsking()), title: !!(g.titleCam && g.titleCam.active), paused: !!g.paused, speed: v ? v.speed : 0 };
    });
    const t = (Date.now() - tPlay) / 1000;
    if (s.ask) asked = true;
    if (controlS === null && !s.title && !s.paused) controlS = t;
    if (s.speed > 3) driveS = t;
    else await page.waitForTimeout(250);
  }
  await page.keyboard.up('ArrowUp');
  result.controlAfterPlayS = controlS;
  result.driveAfterPlayS = driveS;
  result.launchToDriveS = driveS === null ? null : result.titleReadyS + driveS;
  check(!asked, 'no question before the first drive');
  check(driveS !== null, 'the car moves under GAS after PLAY', driveS === null ? 'never' : driveS.toFixed(1) + ' s');
  check(result.launchToDriveS !== null && result.launchToDriveS <= TARGET_S, `driving within ${TARGET_S} s of launch (headless upper bound)`, result.launchToDriveS === null ? 'never' : result.launchToDriveS.toFixed(1) + ' s');
  await page.screenshot({ path: `${OUT}/2-first-drive.jpg`, type: 'jpeg', quality: 70, timeout: SHOT_MS });

  const cold = await page.evaluate(() => {
    const g = window.__rw, skip = document.querySelector('.rw-story-skip, [data-story-skip]');
    const v = g.player.vehicle;
    const fire = [...document.querySelectorAll('.rw-cmb')].some((b) => b.offsetParent && getComputedStyle(b).visibility !== 'hidden');
    return {
      active: g.story && g.story.active, skip: !!(skip && skip.offsetParent), jobs: g.jobs ? g.jobs.defs.map((d) => d.id) : [], car: v && v.spec ? v.spec.id : null, loan: !!(v && v.loan),
      health: v ? v.health : 0, fullHealth: v && v.spec ? v.spec.health : -1, burning: !!(v && (v.onFire || v.burning || v.crashWreck)), fire,
    };
  });
  result.coldOpen = cold;
  // Since 2026-12-22 the opening is driven in the car on loan from Coral Motors (core/loaner.js), not the starter.
  check(cold.car === LOANER_SPEC && cold.loan, 'the first car is the car on loan for the opening', cold.car + ' (on loan: ' + LOANER_SPEC + ')');
  check(cold.active === 'A1', 'the cold open (A1) runs', cold.active);
  check(cold.jobs.length === 6, 'six South Beach jobs built', cold.jobs.join(','));
  check(cold.health === cold.fullHealth && !cold.burning, 'the first car is undamaged and not burning after the first drive', `health ${cold.health} of ${cold.fullHealth}, burning ${cold.burning}`);
  check(cold.fire, 'a FIRE control shows in the first car (drive-by from the start)', String(cold.fire));

  // Drive off to explore: the car is put at the race job's start (far from
  // every A1 place), the game steps on its own clock.
  const away = await page.evaluate(([waitS]) => {
    const g = window.__rw, v = g.player.vehicle, d = g.jobs.defs.find((q) => q.id === 'race');
    if (!v || !d) return { error: 'no car or no race job' };
    v.x = v.px = d.start.x; v.z = v.pz = d.start.z; v.heading = v.pheading = d.start.heading; v.vx = v.vz = 0; v.speed = 0;
    g.player.x = d.start.x; g.player.z = d.start.z;
    g.snapCam();
    let offeredAt = -1;
    const n = Math.round(waitS * 60) + 120;
    for (let i = 0; i < n; i++) {
      g.step(1 / 60);
      if (offeredAt < 0 && g.jobs.offer === 'race') offeredAt = i / 60;
    }
    return { active: g.story.active, offeredAt, offer: g.jobs.offer };
  }, [WANDER_WAIT_S]);
  result.stepAside = away;
  check(!away.error && away.active === null, 'driving off steps the cold open aside', JSON.stringify(away));
  check(away.offeredAt >= 0, 'the race job is offered at its start after that', away.offeredAt >= 0 ? away.offeredAt.toFixed(1) + ' s' : 'never');
  check(errors.length === 0, 'no page errors', errors.slice(0, 3).join(' | '));
  await ctx.close();

  // The same first install with real touches (Director brief, first assignment
  // 2): PLAY is tapped, GAS is held by one finger and the wheel is turned by a
  // second one, both ways, from the upper and the lower half of the wheel. No
  // keyboard, no autostart, nothing placed by the script.
  result.touch = await touchRun();

  // Development access: ?map= on this loopback test server still opens another map.
  const dev = await browser.newPage({ viewport: { width: W, height: H } });
  await dev.goto(origin + '?autostart&map=miami-downtown');
  await dev.waitForFunction(() => window.__rw && window.__rw.city, null, { timeout: 120000 });
  const devMap = await dev.evaluate(() => window.__rw.city.mapId);
  check(devMap === 'miami-downtown', 'a ?map= link opens a development map on the test server', devMap);
  await dev.close();

  // Production-style origin: the same page served as https://palmjacked.test
  // (routed to this server) must ignore the link and play South Beach.
  const prodCtx = await browser.newContext({ viewport: { width: W, height: H }, ignoreHTTPSErrors: true });
  await prodCtx.route('https://palmjacked.test/**', async (route) => {
    const u = new URL(route.request().url());
    const r = await prodCtx.request.fetch(origin.replace(/\/$/, '') + u.pathname);
    await route.fulfill({ response: r });
  });
  const prod = await prodCtx.newPage();
  await prod.goto('https://palmjacked.test/?autostart&map=miami-downtown');
  await prod.waitForFunction(() => window.__rw && window.__rw.city, null, { timeout: 120000 });
  const prodMap = await prod.evaluate(() => window.__rw.city.mapId);
  check(prodMap === 'south-beach', 'a ?map= link to an unfinished map plays South Beach on a production origin', prodMap);
  await prodCtx.close();
} catch (e) {
  check(false, 'opening run', e.message);
} finally {
  await browser.close();
  server.close();
}

result.pass = checks.every((c) => c.ok);
await writeFile(`${OUT}/opening.json`, JSON.stringify(result, null, 2) + '\n');
const md = [
  `# South Beach opening (${result.size}, headless Chromium)`,
  '',
  `Title ready ${fmt(result.titleReadyS)}; control after PLAY ${fmt(result.controlAfterPlayS)}; moving under GAS ${fmt(result.driveAfterPlayS)} after PLAY; launch to driving ${fmt(result.launchToDriveS)} (target ${TARGET_S} s; headless, not a phone measurement).`,
  '',
  result.touch ? `Real touches: control ${fmt(result.touch.playTapToControlS)} after the tap on PLAY; moving ${fmt(result.touch.gasToMoveS)} after the finger on GAS; launch to moving ${fmt(result.touch.launchToMoveS)}; wrong-way turns ${result.touch.wrongWay} of 4; GAS lost ${result.touch.gasLost} of 4.` : 'Real touches: not run.',
  '',
  '| Check | Result | Detail |',
  '|---|---|---|',
  ...checks.map((c) => `| ${c.name} | ${c.ok ? 'pass' : 'FAIL'} | ${c.detail.replace(/\|/g, '/')} |`),
  '',
  result.pass ? 'PASS' : 'FAIL',
  '',
].join('\n');
await writeFile(`${OUT}/opening.md`, md);
console.log(result.pass ? 'OPENING PASSED' : 'OPENING FAILED');
process.exit(result.pass ? 0 : 1);

async function touchRun() {
  const out = { playTapToControlS: null, gasToMoveS: null, gasToDriveS: null, launchToMoveS: null, asked: false, gestures: [], wrongWay: 0, gasLost: 0, interruptions: 0 };
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  try {
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const t0 = Date.now();
    await page.goto(origin);
    await page.waitForFunction(() => { const p = document.getElementById('play'); return !!(window.__rw && p && !p.disabled && p.offsetParent); }, null, { timeout: 120000 });
    const titleS = (Date.now() - t0) / 1000;
    const cdp = await ctx.newCDPSession(page);
    const fingers = new Map();
    const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts || [...fingers].map(([id, q]) => ({ x: q.x, y: q.y, id })) });
    const down = async (id, x, y) => { fingers.set(id, { x, y }); await send('touchStart'); };
    const move = async (id, x, y) => { fingers.set(id, { x, y }); await send('touchMove'); };
    const up = async (id) => { const q = fingers.get(id); fingers.delete(id); await send('touchEnd', [{ x: q.x, y: q.y, id }]); };
    const rect = (sel) => page.evaluate((q) => {
      const e = [...document.querySelectorAll(q)].find((n) => n.getBoundingClientRect().width > 0 && getComputedStyle(n).visibility !== 'hidden');
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
    }, sel);
    const state = () => page.evaluate(() => {
      const g = window.__rw, v = g.player.vehicle, i = g.input;
      return {
        ask: !!(g.menu && g.menu.isAsking && g.menu.isAsking()), title: !!(g.titleCam && g.titleCam.active), paused: !!g.paused,
        speed: v ? v.speed : 0, x: v ? v.x : 0, z: v ? v.z : 0, heading: v ? v.heading : 0, steer: i.steer, throttle: i.throttle,
      };
    });

    // PLAY, by a tap.
    const play = await rect('#play');
    await down(1, play.x, play.y);
    await up(1);
    const tPlay = Date.now();
    let s = await state();
    while ((Date.now() - tPlay) / 1000 < 60 && (s.title || s.paused || !(await rect('.rw-touch .rw-gas')))) {
      if (s.ask) out.asked = true;
      await page.waitForTimeout(100);
      s = await state();
    }
    out.playTapToControlS = (Date.now() - tPlay) / 1000;
    const gas = await rect('.rw-touch .rw-gas');
    const wheel = await rect('.rw-touch .rw-wheel');
    check(!!gas && !!wheel, 'touch: GAS and the wheel are on screen after a tap on PLAY', `${out.playTapToControlS.toFixed(1)} s after the tap`);
    if (!gas || !wheel) return out;

    // GAS held by one finger.
    const start = { x: s.x, z: s.z };
    await down(1, gas.x, gas.y);
    const tGas = Date.now();
    while ((Date.now() - tGas) / 1000 < 30 && out.gasToDriveS === null) {
      s = await state();
      const t = (Date.now() - tGas) / 1000;
      if (s.ask) out.asked = true;
      if (out.gasToMoveS === null && Math.hypot(s.x - start.x, s.z - start.z) > 0.5) out.gasToMoveS = t;
      if (s.speed > 3) out.gasToDriveS = t;
      else await page.waitForTimeout(50);
    }
    out.launchToMoveS = out.gasToMoveS === null ? null : titleS + out.playTapToControlS + out.gasToMoveS;
    check(out.gasToMoveS !== null, 'touch: the car moves under a finger on GAS', out.gasToMoveS === null ? 'never' : out.gasToMoveS.toFixed(2) + ' s after the touch');
    check(out.launchToMoveS !== null && out.launchToMoveS <= TARGET_S, `touch: moving within ${TARGET_S} s of launch (headless upper bound)`, out.launchToMoveS === null ? 'never' : out.launchToMoveS.toFixed(1) + ' s');

    // The wheel, by a second finger, GAS still held: right and left, from the
    // upper and the lower half. A slide right must steer right in both halves.
    for (const [half, dir] of [['upper', 1], ['upper', -1], ['lower', 1], ['lower', -1]]) {
      const y0 = wheel.y + (half === 'upper' ? -1 : 1) * wheel.h * 0.3;
      const x0 = wheel.x - dir * 30;
      const before = await state();
      await down(2, x0, y0);
      for (let k = 1; k <= 8; k++) { await move(2, x0 + dir * k * 10, y0); await page.waitForTimeout(16); }
      let peak = 0, wrong = false, lost = false;
      for (let k = 0; k < 10; k++) {
        await page.waitForTimeout(40);
        const q = await state();
        if (Math.abs(q.steer) > Math.abs(peak)) peak = q.steer;
        if (q.steer * dir < -0.05) wrong = true;
        if (!(q.throttle > 0)) lost = true;
        if (q.title || q.paused || q.ask) out.interruptions++;
      }
      const after = await state();
      await up(2);
      await page.waitForTimeout(400);
      const settled = await state();
      const turned = Math.atan2(Math.sin(after.heading - before.heading), Math.cos(after.heading - before.heading));
      const g = { half, dir: dir > 0 ? 'right' : 'left', peakSteer: Math.round(peak * 100) / 100, wrongWay: wrong || peak * dir <= 0.2, gasHeld: !lost, headingChangeDeg: Math.round(turned * 1800 / Math.PI) / 10, steerAfterLift: Math.round(settled.steer * 100) / 100, speed: Math.round(after.speed * 10) / 10 };
      out.gestures.push(g);
      if (g.wrongWay) out.wrongWay++;
      if (lost) out.gasLost++;
    }
    await up(1);
    const tell = out.gestures.map((g) => `${g.half} ${g.dir}: steer ${g.peakSteer}, heading ${g.headingChangeDeg} deg`).join('; ');
    check(out.wrongWay === 0, 'touch: the wheel steers the way the finger slides, upper and lower half, GAS held', tell);
    check(out.gasLost === 0, 'touch: GAS stays held while the second finger steers', `${out.gasLost} of 4 turns lost it`);
    check(out.gestures.every((g) => Math.abs(g.steerAfterLift) < 0.2), 'touch: the wheel lets go when the finger lifts', out.gestures.map((g) => g.steerAfterLift).join(', '));
    check(out.gestures.every((g) => g.headingChangeDeg * (g.dir === 'right' ? 1 : -1) > 0), 'touch: the car turns the way it is steered', tell);
    check(!out.asked && out.interruptions === 0, 'touch: no question, pause or title in the way of the first drive', `${out.interruptions} interruptions`);
    check(errors.length === 0, 'touch: no page errors', errors.slice(0, 3).join(' | '));
    await page.screenshot({ path: `${OUT}/3-touch-drive.jpg`, type: 'jpeg', quality: 70, timeout: SHOT_MS });
  } catch (e) {
    check(false, 'touch opening run', e.message);
  } finally {
    await ctx.close();
  }
  return out;
}

function fmt(s) { return s === null || s === undefined ? 'n/a' : s.toFixed(1) + ' s'; }
