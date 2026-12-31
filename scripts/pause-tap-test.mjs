// One tap on PAUSE must show the pause hub, not Help (detail review 2026-12-30).
// usage: node scripts/pause-tap-test.mjs   (builds, then exit 1 when Help opens; THROTTLE=n sets the CPU slowdown)
// It sends a real touch through CDP (Input.dispatchTouchEvent touchStart, then touchEnd). The fault needs the
// touchstart to arrive NOT cancelable: Chrome sends it that way when the main thread is too busy to answer
// in time (swiftshader drawing here, a slow phone in play), so touch.js cannot preventDefault it and the
// lift's click is delivered to whatever lies under the finger, by then the pause menu's Help button.
// On a fast machine the touchstart is cancelable and the old code passes: THROTTLE (default 6) slows the
// CPU through CDP so the check does not depend on the machine. The event log is printed; look for
// touchstart with cancelable false, then click on rw-menu-headbtn.
import { createRequire } from 'node:module';
import { buildGame, serve } from './build.mjs';
await buildGame();
let chromium; try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
const srv = await serve(0);
const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const results = {};
const THROTTLE = Number(process.env.THROTTLE || 6);
for (const part of ['real-touch']) {
  const ctx = await br.newContext({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const pg = await ctx.newPage(); pg.setDefaultTimeout(300000);
  const cdp = await ctx.newCDPSession(pg);
  const tapAt = async (x, y) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  await pg.goto(`http://127.0.0.1:${srv.address().port}/?map=south-beach`); // a new game, no save
  await pg.waitForFunction(() => window.__rw && document.getElementById('play') && !document.getElementById('play').disabled);
  await pg.waitForTimeout(1000);
  const r = await pg.evaluate(() => { const e = document.getElementById('play').getBoundingClientRect(); return [e.x + e.width / 2, e.y + e.height / 2]; });
  await tapAt(r[0], r[1]); // Start
  await pg.waitForFunction(() => window.__rw.loop.running && (window.__rw.introReel.active || window.__rw.story.active));
  await pg.waitForFunction(() => !window.__rw.introReel.active && window.__rw.time > 3); // in the car, opening mission, loop running
  if (THROTTLE > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  const p = await pg.evaluate(() => { const b = document.querySelector('.rw-pause').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; });
  await pg.evaluate(() => { window.__log = []; for (const t of ['pointerdown', 'touchstart', 'pointerup', 'click']) document.addEventListener(t, (e) => window.__log.push([t, Math.round(performance.now()), String(e.target.className || '').slice(0, 28), e.cancelable]), true); });
  await tapAt(p[0], p[1]);
  await pg.waitForTimeout(1500 * Math.max(1, THROTTLE / 2));
  const seen = await pg.evaluate(() => ({ paused: window.__rw.paused, shown: [...document.querySelectorAll('button')].filter((b) => b.getBoundingClientRect().width > 0).map((b) => (b.textContent || '').trim()).filter(Boolean).slice(0, 8), log: window.__log }));
  const hub = seen.shown.includes('Resume'), help = seen.shown.includes('Open') && !hub;
  results[part] = { hub, help, shown: seen.shown, log: seen.log };
  await ctx.close();
}
await br.close(); srv.close();
console.log(JSON.stringify(results, null, 1));
process.exit(results['real-touch'].hub && !results['real-touch'].help ? 0 : 1);
