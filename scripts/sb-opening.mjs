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
    const brake = await rect('.rw-touch .rw-brake');
    check(!!gas && !!wheel, 'touch: GAS and the wheel are on screen after a tap on PLAY', `${out.playTapToControlS.toFixed(1)} s after the tap`);
    if (!gas || !wheel) return out;

    // GAS held by one finger.
    const start = { x: s.x, z: s.z };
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
    // upper and the lower half. A slide right must steer right in both halves.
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
    for (const [half, dir] of [['upper', 1], ['upper', -1], ['lower', 1], ['lower', -1]]) {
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
        half, dir: dir > 0 ? 'right' : 'left', startSpeed: Math.round(pace.speed * 10) / 10, peakSteer: Math.round(peak * 100) / 100,
        wrongWay: peak * dir <= 0.2, gasHeld: minThrottle > 0, headingChangeDeg: Math.round(turned * 1800 / Math.PI) / 10,
        stepsHeld: 8 + (held ? held.done : 0), backedUp, steerAfterLift: Math.round(settled.steer * 100) / 100,
      };
      out.gestures.push(g);
      out.interruptions += bad;
      if (g.wrongWay) out.wrongWay++;
      if (!g.gasHeld) out.gasLost++;
    }
    const tell = out.gestures.map((g) => `${g.half} ${g.dir}: from ${g.startSpeed} m/s, steer ${g.peakSteer}, heading ${g.headingChangeDeg} deg in ${g.stepsHeld} steps${g.backedUp ? ' (backed up ' + g.backedUp + 'x)' : ''}`).join('; ');
    check(out.wrongWay === 0, 'touch: the wheel steers the way the finger slides, upper and lower half, GAS held', tell);
    check(out.gasLost === 0, 'touch: GAS stays held while the second finger steers', `${out.gasLost} of 4 turns lost it`);
    check(out.gestures.every((g) => Math.abs(g.steerAfterLift) < 0.2), 'touch: the wheel lets go when the finger lifts', out.gestures.map((g) => g.steerAfterLift).join(', '));
    check(out.gestures.every((g) => g.headingChangeDeg * (g.dir === 'right' ? 1 : -1) > 0), 'touch: the car turns the way it is steered', tell);
    check(!out.asked && out.interruptions === 0, 'touch: no question, pause or title in the way of the first drive', `${out.interruptions} interruptions`);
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

function fmt(s) { return s === null || s === undefined ? 'n/a' : s.toFixed(1) + ' s'; }
