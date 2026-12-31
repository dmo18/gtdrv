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
  // The page may still be fetching its own files: a route callback cut off by the close threw outside this try and ended the run with every check passed.
  await prodCtx.unrouteAll({ behavior: 'ignoreErrors' });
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
    const brake = await rect('.rw-touch .rw-brake');
    check(!!gas && !!wheel, 'touch: GAS and the wheel are on screen after a tap on PLAY', `${out.playTapToControlS.toFixed(1)} s after the tap`);
    if (!gas || !wheel) return out;

    // GAS held by one finger.
    const start = { x: s.x, z: s.z, heading: s.heading };
    await down(1, gas.x, gas.y);
    const tGas = Date.now();
    // (0.58.96) Both readings are waited for: with the Arcade punch a quick car passes 3 m/s
    // before it has covered the half meter, and leaving on speed alone read that as "never".
    while ((Date.now() - tGas) / 1000 < 30 && (out.gasToDriveS === null || out.gasToMoveS === null)) {
      s = await state();
      const t = (Date.now() - tGas) / 1000;
      if (s.ask) out.asked = true;
      if (out.gasToMoveS === null && Math.hypot(s.x - start.x, s.z - start.z) > 0.5) out.gasToMoveS = t;
      if (out.gasToDriveS === null && s.speed > 3) out.gasToDriveS = t;
      if (out.gasToDriveS === null || out.gasToMoveS === null) await page.waitForTimeout(50);
    }
    out.launchToMoveS = out.gasToMoveS === null ? null : titleS + out.playTapToControlS + out.gasToMoveS;
    check(out.gasToMoveS !== null, 'touch: the car moves under a finger on GAS', out.gasToMoveS === null ? 'never' : out.gasToMoveS.toFixed(2) + ' s after the touch');
    check(out.launchToMoveS !== null && out.launchToMoveS <= TARGET_S, `touch: moving within ${TARGET_S} s of launch (headless upper bound)`, out.launchToMoveS === null ? 'never' : out.launchToMoveS.toFixed(1) + ' s');

    // The wheel, by a second finger, GAS still held: right and left, from the
    // upper and the lower half, in both wheel modes of Settings (ui/wheel.js).
    // "Turn it" (the default) reads travel round the circle, clockwise is
    // right: a slide right steers right on the upper half and left on the
    // lower half. "Slide across" steers the way the finger slides in both.
    // From here the game's own clock is stepped by the script, 1/60 s at a
    // time, and the fingers are still real touches. A headless browser draws
    // too slowly to time a turn against the wall clock: by the time a reading
    // came back the car had swung 70 degrees and was heading for a wall.
    await up(1);
    await page.evaluate(() => window.__rw.loop.stop());
    // n steps, or fewer when `until` is met; returns the state and the heading turned (radians, summed step by step so half a circle cannot wrap).
    const steps = (n, until = '') => page.evaluate(([count, rule]) => {
      const g = window.__rw, i = g.input;
      const v0 = g.player.vehicle;
      let last = v0 ? v0.heading : 0, turned = 0, peak = 0, minThrottle = 1, done = 0, bad = 0;
      for (; done < count; done++) {
        g.step(1 / 60);
        const v = g.player.vehicle;
        if (!v) break;
        turned += Math.atan2(Math.sin(v.heading - last), Math.cos(v.heading - last));
        last = v.heading;
        if (Math.abs(i.steer) > Math.abs(peak)) peak = i.steer;
        if (i.throttle < minThrottle) minThrottle = i.throttle;
        if ((g.titleCam && g.titleCam.active) || g.paused || (g.menu && g.menu.isAsking && g.menu.isAsking())) bad++;
        if (rule === 'slow' && Math.abs(v.speed) < 1.5) break;
        if (rule === 'pace' && v.speed >= 4) break;
        if (rule === 'turned' && Math.abs(turned) >= 8 * Math.PI / 180) break;
      }
      const v = g.player.vehicle;
      return { done, turned, peak, minThrottle, bad, steer: i.steer, speed: v ? v.speed : 0 };
    }, [n, until]);
    const MODES = ['turn', 'slide'];
    // The mode is set the way Settings sets it (the saved setting, then applied), so nothing sets it back mid-test.
    const setMode = (m) => page.evaluate((id) => { const g = window.__rw; if (!g.touch || !g.economy) return null; g.progress.settings.wheelMode = id; g.economy.applySettings(); return g.touch.getSteering().wheelMode; }, m);
    const turns = [];
    for (const mode of MODES) for (const half of ['upper', 'lower']) for (const dir of [1, -1]) turns.push([mode, half, dir]);
    let modeNow = '';
    for (const [mode, half, dir] of turns) {
      if (mode !== modeNow) { modeNow = mode; const got = await setMode(mode); check(got === mode, `touch: the wheel takes the "${mode}" mode`, String(got)); }
      // The way the wheel must answer a slide to `dir`: +1 right, -1 left.
      const want = mode === 'turn' && half === 'lower' ? -dir : dir;
      const y0 = wheel.y + (half === 'upper' ? -1 : 1) * wheel.h * 0.3;
      const x0 = wheel.x - dir * 30;
      // Every turn starts from the same easy pace, the way a player lines up a
      // corner: BRAKE to a crawl, GAS to 4 m/s, then the wheel with GAS held.
      if (brake) {
        await down(3, brake.x, brake.y);
        await steps(600, 'slow');
        await up(3);
      }
      let pace, backedUp = 0, turned, peak, minThrottle, bad = 0, held, settled;
      const add = (r) => { turned += r.turned; if (Math.abs(r.peak) > Math.abs(peak)) peak = r.peak; minThrottle = Math.min(minThrottle, r.minThrottle); bad += r.bad; return r; };
      const backOff = async () => { backedUp++; await down(3, brake.x, brake.y); await steps(150); await up(3); };
      for (;;) {
        await down(1, gas.x, gas.y);
        pace = await steps(240, 'pace');
        // Something stands in the way (the earlier turns drove up to it): back off
        // on BRAKE for 2.5 s, as a player would, and take the run-up again.
        if (pace.speed < 4 && brake && backedUp < 4) { await up(1); await backOff(); continue; }
        turned = 0; peak = 0; minThrottle = 1;
        await down(2, x0, y0);
        for (let k = 1; k <= 8; k++) { await move(2, x0 + dir * k * 10, y0); add(await steps(1)); }
        // Held until the car has plainly answered (8 degrees, or 2 s of game time), then let go.
        held = Math.abs(turned) >= 8 * Math.PI / 180 ? null : add(await steps(120, 'turned'));
        await up(2);
        settled = await steps(30);
        await up(1);
        // Stopped dead against something during the turn: that is a wall, not the
        // steering. Back off and turn again. A car still rolling that did not
        // answer is a failure and is not tried again.
        if (held && Math.abs(turned) < 8 * Math.PI / 180 && Math.abs(held.speed) < 2 && brake && backedUp < 4) { await backOff(); continue; }
        break;
      }
      const g = {
        mode, half, dir: dir > 0 ? 'right' : 'left', want: want > 0 ? 'right' : 'left', startSpeed: Math.round(pace.speed * 10) / 10, peakSteer: Math.round(peak * 100) / 100,
        modeAfter: await page.evaluate(() => window.__rw.touch.getSteering().wheelMode), wrongWay: peak * want <= 0.2, gasHeld: minThrottle > 0, headingChangeDeg: Math.round(turned * 1800 / Math.PI) / 10,
        stepsHeld: 8 + (held ? held.done : 0), backedUp, steerAfterLift: Math.round(settled.steer * 100) / 100,
      };
      out.gestures.push(g);
      out.interruptions += bad;
      if (g.wrongWay) out.wrongWay++;
      if (!g.gasHeld) out.gasLost++;
    }
    await setMode('turn'); // the default again for the mission below
    const tell = out.gestures.map((g) => `${g.mode} ${g.half} slide ${g.dir} (must steer ${g.want}): from ${g.startSpeed} m/s, steer ${g.peakSteer}, heading ${g.headingChangeDeg} deg in ${g.stepsHeld} steps${g.backedUp ? ' (backed up ' + g.backedUp + 'x)' : ''}`).join('; ');
    check(out.wrongWay === 0, 'touch: the wheel steers by its rule in both modes (turn: round the circle; slide: the way the finger slides), upper and lower half, GAS held', tell);
    check(out.gasLost === 0, 'touch: GAS stays held while the second finger steers', `${out.gasLost} of ${out.gestures.length} turns lost it`);
    check(out.gestures.every((g) => Math.abs(g.steerAfterLift) < 0.2), 'touch: the wheel lets go when the finger lifts', out.gestures.map((g) => g.steerAfterLift).join(', '));
    check(out.gestures.every((g) => g.headingChangeDeg * (g.want === 'right' ? 1 : -1) > 0), 'touch: the car turns the way it is steered', tell);
    check(!out.asked && out.interruptions === 0, 'touch: no question, pause or title in the way of the first drive', `${out.interruptions} interruptions`);
    // The opening mission by fingers only (first corner, then as far as 100 s
    // of game time take it), then a crash and the way out of it. A thumb
    // driver decides what a player would do (follow the GPS line, slow for a
    // turn, back out when stuck: the driver of scripts/opening-film.mjs); the
    // script does it with real touches: one finger on the wheel, slid to the
    // lock wanted, one on GAS or BRAKE. The game clock is stepped 6 steps
    // (0.1 s) between finger moves.
    out.mission = await touchMission({ page, down, move, up, fingers, gas, brake, wheel, from: start });
    const ms = out.mission;
    check(ms.firstCorner >= 0, 'touch: the first corner is taken by fingers only', ms.firstCorner >= 0 ? `${ms.firstCorner.toFixed(1)} s of game time, ${ms.cornerDeg} deg` : `never; heading changed ${ms.cornerDeg} deg`);
    check(ms.stages.length >= 2, 'touch: the opening mission moves on under fingers only', `stages ${ms.stages.join(' > ') || 'none'} in ${ms.seconds} s; backed out ${ms.backOuts} times`);
    check(ms.maxStuckS < 6, 'touch: never stuck for 6 s in the mission', `longest ${ms.maxStuckS.toFixed(1)} s`);
    check(ms.crash.hit && ms.crash.backedM >= 1 && ms.crash.drivesAgain && ms.crash.health > 0, 'touch: after a crash, BRAKE backs the car out and GAS drives it again',
      `hit ${ms.crash.hit}, backed ${ms.crash.backedM.toFixed(1)} m, drives again ${ms.crash.drivesAgain}, health ${Math.round(ms.crash.health)}`);

    // Pause and resume by touch, with a finger still on GAS when Pause is
    // tapped: the game pauses, a held GAS does not survive into the menu or
    // out of it, Resume gives the game back, and GAS drives again.
    await page.evaluate(() => window.__rw.loop.start());
    const pauseBtn = await rect('.rw-touch .rw-pause');
    out.pause = { paused: false, resumed: false, stuckThrottle: null, drivesAgain: false };
    if (pauseBtn) {
      await down(1, gas.x, gas.y);
      await page.waitForTimeout(300);
      await down(2, pauseBtn.x, pauseBtn.y);
      await up(2);
      await up(1);
      await page.waitForFunction(() => window.__rw.paused, null, { timeout: 5000 }).catch(() => {});
      out.pause.paused = (await state()).paused;
      const resume = await rect('[data-role="resume"]');
      if (resume) {
        await down(1, resume.x, resume.y);
        await up(1);
        await page.waitForFunction(() => !window.__rw.paused, null, { timeout: 5000 }).catch(() => {});
      }
      await page.waitForTimeout(300);
      const back = await state();
      out.pause.resumed = !back.paused;
      out.pause.stuckThrottle = back.throttle;
      const gas2 = await rect('.rw-touch .rw-gas');
      if (gas2 && out.pause.resumed) {
        const p0 = await state();
        await down(1, gas2.x, gas2.y);
        for (let k = 0; k < 100 && !out.pause.drivesAgain; k++) {
          await page.waitForTimeout(50);
          const q = await state();
          out.pause.drivesAgain = q.throttle > 0 && Math.hypot(q.x - p0.x, q.z - p0.z) > 0.5;
        }
        await up(1);
      }
    }
    check(!!pauseBtn && out.pause.paused, 'touch: a tap on Pause pauses the game, GAS finger down', pauseBtn ? '' : 'no Pause button on screen');
    check(out.pause.resumed, 'touch: a tap on Resume gives the game back');
    check(out.pause.stuckThrottle === 0, 'touch: no GAS is left held after pause and resume', String(out.pause.stuckThrottle));
    check(out.pause.drivesAgain, 'touch: GAS drives again after resume');
    check(errors.length === 0, 'touch: no page errors', errors.slice(0, 3).join(' | '));
    await page.screenshot({ path: `${OUT}/3-touch-drive.jpg`, type: 'jpeg', quality: 70, timeout: SHOT_MS });
  } catch (e) {
    check(false, 'touch opening run', e.message);
  } finally {
    await ctx.close();
  }
  return out;
}

// The thumb driver's wish for this instant, computed in the page (no input is
// written by it), and the mission's state.
function thumbInstall(from) {
  const g = window.__rw, v0 = g.player.vehicle;
  // Until the GPS line shows, the start street: from where and how the car stood at PLAY, not from
  // wherever the turns before this left it.
  const line = { x: from.x, z: from.z, dx: Math.cos(from.heading), dz: Math.sin(from.heading) };
  const td = (window.__td = { stuck: 0, rev: 0, revSteer: 0, maxStuck: 0, backOuts: 0, h0: v0.heading, turned: 0, last: v0.heading, t: 0, stages: [], firstCorner: -1 });
  td.tick = (n) => {
    for (let i = 0; i < n; i++) {
      g.step(1 / 60);
      td.t += 1 / 60;
      const v = g.player.vehicle;
      if (!v) continue;
      td.turned += Math.atan2(Math.sin(v.heading - td.last), Math.cos(v.heading - td.last));
      td.last = v.heading;
      const sp = Math.abs(v.speed);
      td.stuck = sp < 1 ? td.stuck + 1 / 60 : 0;
      if (td.stuck > td.maxStuck) td.maxStuck = td.stuck;
      if (td.rev > 0) td.rev -= 1 / 60;
      else if (td.stuck > 1.5) { td.rev = 1.6; td.backOuts++; td.stuck = 0; td.revSteer = 0; }
      // The first corner: turned a quarter circle from the start heading, rolling.
      if (td.firstCorner < 0 && Math.abs(td.turned) > 1.2 && sp > 3) td.firstCorner = td.t;
      const key = g.story && g.story.stage ? g.story.stage.key : '';
      if (key && td.stages[td.stages.length - 1] !== key) td.stages.push(key);
    }
  };
  td.want = () => {
    const v = g.player.vehicle;
    if (!v) return { steer: 0, gas: false, brake: false };
    const sp = Math.abs(v.speed);
    let pt = null;
    const tr = g.objective && g.objective.tracker;
    if (tr && tr.active && tr.route && tr.route.ok && tr.route.n >= 2) {
      const r = tr.route, want = Math.min(r.length, tr.along + Math.max(8, 5 + sp * 0.7));
      let i = Math.max(0, tr.seg);
      while (i + 2 < r.n && r.cum[i + 1] < want) i++;
      const l = r.cum[i + 1] - r.cum[i] || 1, t = Math.max(0, Math.min(1, (want - r.cum[i]) / l));
      pt = { x: r.x[i] + (r.x[i + 1] - r.x[i]) * t, z: r.z[i] + (r.z[i + 1] - r.z[i]) * t };
    }
    if (!pt) {
      const a = (v.x - line.x) * line.dx + (v.z - line.z) * line.dz + 14 + sp * 0.7;
      pt = { x: line.x + line.dx * a, z: line.z + line.dz * a };
    }
    let err = Math.atan2(pt.z - v.z, pt.x - v.x) - v.heading;
    err = Math.atan2(Math.sin(err), Math.cos(err));
    let want = 16;
    if (tr && tr.active && tr.route && tr.route.ok) {
      const t = tr.next();
      if (t && t.kind !== 'arrive' && t.kind !== 'depart' && tr.toTurn < 16 + sp * 2.2) want = 8;
    }
    want = Math.max(6, want - want * 0.6 * Math.min(1, Math.abs(err) / 0.7));
    if (td.rev > 0) {
      if (!td.revSteer) td.revSteer = err >= 0 ? -0.9 : 0.9;
      return { steer: td.revSteer, gas: false, brake: true };
    }
    return { steer: Math.max(-1, Math.min(1, err * 2.2)), gas: sp < want, brake: sp > want + 3 };
  };
  return true;
}

async function touchMission({ page, down, move, up, fingers, gas, brake, wheel, from }) {
  const FULL = 80; // px of wheel travel for full lock (ui/wheel.js)
  await page.evaluate(thumbInstall, from);
  const x0 = wheel.x, y0 = wheel.y - wheel.h * 0.38; // the upper rim: a slide and a turn of the wheel agree there
  const set = async (id, on, at) => {
    if (on && !fingers.has(id)) await down(id, at.x, at.y);
    else if (!on && fingers.has(id)) await up(id);
  };
  await down(2, x0, y0);
  const apply = async (w) => {
    await set(1, w.gas, gas);
    if (brake) await set(3, w.brake, brake);
    // A thumb slides, it does not jump: 10 px at most per step of the game.
    // (One big jump reads as a turn of the drawn wheel, not a slide, on the
    // small wheel of a 568 px screen, and steers nowhere.)
    const x = x0 + Math.max(-1, Math.min(1, w.steer)) * FULL;
    let used = 0;
    while (Math.abs(fingers.get(2).x - x) >= 1) {
      const cur = fingers.get(2).x;
      await move(2, cur + Math.max(-10, Math.min(10, x - cur)), y0);
      if (Math.abs(fingers.get(2).x - x) >= 1) { await page.evaluate(() => window.__td.tick(1)); used++; }
    }
    return used;
  };
  const SECONDS = 100;
  let used = 0;
  while (await page.evaluate(() => window.__td.t) < SECONDS) {
    const w = await page.evaluate((n) => { window.__td.tick(n); return window.__td.want(); }, Math.max(1, 6 - used));
    used = await apply(w);
  }
  const res = await page.evaluate(() => { const t = window.__td; return { firstCorner: t.firstCorner, cornerDeg: Math.round(t.turned * 180 / Math.PI), stages: t.stages, seconds: Math.round(t.t), backOuts: t.backOuts, maxStuckS: t.maxStuck }; });

  // A crash, and the way out: GAS with the wheel held over until the car has
  // stopped against something, then BRAKE alone to back out, then GAS alone.
  const st = () => page.evaluate(() => { const v = window.__rw.player.vehicle; return v ? { x: v.x, z: v.z, speed: v.speed, health: v.health } : { x: 0, z: 0, speed: 0, health: 0 }; });
  const crash = { hit: false, backedM: 0, drivesAgain: false, health: 0 };
  await set(3, false);
  await set(1, true, gas);
  await apply({ steer: 1, gas: true, brake: false });
  let moved = false, still = 0;
  for (let k = 0; k < 400 && !crash.hit; k++) {
    await page.evaluate(() => window.__td.tick(6));
    const q = await st();
    if (Math.abs(q.speed) > 5) moved = true;
    still = Math.abs(q.speed) < 0.7 ? still + 1 : 0;
    if (moved && still >= 5) crash.hit = true;
  }
  await apply({ steer: 0, gas: false, brake: false });
  const at = await st();
  if (brake) {
    await down(3, brake.x, brake.y);
    await page.evaluate(() => window.__td.tick(150));
    await up(3);
  }
  const back = await st();
  crash.backedM = Math.hypot(back.x - at.x, back.z - at.z);
  await set(1, true, gas);
  for (let k = 0; k < 60 && !crash.drivesAgain; k++) {
    await page.evaluate(() => window.__td.tick(6));
    crash.drivesAgain = (await st()).speed > 3;
  }
  crash.health = (await st()).health;
  await set(1, false);
  await up(2);
  return { ...res, crash };
}

function fmt(s) { return s === null || s === undefined ? 'n/a' : s.toFixed(1) + ' s'; }
