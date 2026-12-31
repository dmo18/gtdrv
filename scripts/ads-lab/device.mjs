// Ads Lab, on a running emulator with the test-ads app (docs/ADS.md): plays
// Google's sample rewarded video through the real pause menu button and
// checks that only a watched video pays. Run by scripts/play-lab/android.sh
// (LAB_SCRIPT), which boots the phone and installs app-debug.apk.
import { _android as android } from 'playwright';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const DIR = 'play-lab-results/';
const PKG = 'com.ssi18.palmjacked';
const report = { commit: process.env.GITHUB_SHA, api: process.env.ANDROID_API, checks: {}, failures: [], notes: {} };
const check = (ok, name) => { report.checks[name] = !!ok; if (!ok) report.failures.push(name); console.log((ok ? 'ok   ' : 'FAIL ') + name); };
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1 << 26 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (name) => { try { writeFileSync(DIR + name + '.png', execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 })); } catch { /* evidence only */ } };
const adUp = () => /mCurrentFocus.*AdActivity/.test(adb('shell', 'dumpsys', 'window'));
async function until(fn, ms, step = 500) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(step)) { const v = await fn(); if (v) return v; }
  return null;
}
/** Tap the ad's own close control (found by its accessible name), else Back. */
function closeAd() {
  let xml = '';
  try { adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml'); xml = adb('shell', 'cat', '/sdcard/ui.xml'); } catch { /* the ad may still be animating */ }
  report.notes.lastUi = xml.slice(0, 6000);
  for (const n of xml.match(/<node [^>]*>/g) || []) {
    if (!/(text|content-desc)="[^"]*(close|dismiss|skip)[^"]*"/i.test(n)) continue;
    const b = n.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if (b && +b[3] > +b[1]) { adb('shell', 'input', 'tap', String((+b[1] + +b[3]) >> 1), String((+b[2] + +b[4]) >> 1)); return 'close control'; }
  }
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
  return 'back';
}

try {
  const [device] = await android.devices();
  // Android can throw the first activity away at launch and make it again (Android 13: the
  // Play Lab's double start). MainActivity then destroys the first WebView, and a lab attached
  // to it lost its page ("Target page, context or browser has been closed"). Attach again, to
  // the WebView on screen; a page that closes once play began is still a failure.
  let page = null;
  for (let tries = 1; ; tries++) {
    try {
      page = await (await device.webView({ pkg: PKG }, { timeout: 120000 })).page();
      await page.waitForFunction(() => window.__rw && document.querySelector('#play:not(:disabled)'), null, { timeout: 300000, polling: 1000 });
      await page.evaluate(() => document.querySelector('#play').click());
      await page.waitForFunction(() => window.__rw.player.vehicle && window.__rw.loop.running, null, { timeout: 120000, polling: 1000 });
      break;
    } catch (e) {
      if (tries >= 3 || !/has been closed/.test(String(e && e.message))) throw e;
      report.notes.reattached = tries;
      await sleep(3000);
      // The app itself can be gone, not only its first WebView: on a fresh emulator Play services restarts
      // (its own update) and Android then kills every app bound to it, this one through the ads library.
      // Play has not begun yet here, so start the app again; a page that closes after Play is still a failure.
      if (!/topResumedActivity=.*com\.ssi18\.palmjacked/.test(adb('shell', 'dumpsys', 'activity', 'activities'))) {
        report.notes.relaunched = tries;
        adb('shell', 'am', 'start', '-W', '-n', PKG + '/.MainActivity');
      }
    }
  }
  page.on('pageerror', (e) => check(false, 'page error: ' + e.message));
  check(await page.evaluate(() => window.__rw.ads.ready), 'the app carries the ads plugin');
  // The real button in the real pause menu; the outcome of the ledger is read from the save.
  const ask = () => page.evaluate(() => {
    const g = window.__rw;
    g.progress.ads.cool['fuel-refill'] = 0;
    g.progress.fuel.level = 20;
    g.paused = true;
    g.events.emit('pause', true);
    g.menu.open('fuel');
    const b = document.querySelector('[data-role="fuel-video"]');
    if (b) b.click();
    return !!b && !b.textContent.includes('left');
  });
  const now = () => page.evaluate(() => { const g = window.__rw; return { level: Math.round(g.progress.fuel.level), used: g.progress.ads.used['fuel-refill'], pending: !!g.adLedger.pending, paused: g.paused, granted: g.adLedger.granted, canceled: g.adLedger.canceled, failed: g.adLedger.failed }; });
  const settled = (ms) => until(async () => { const s = await now(); return s.pending ? null : s; }, ms);

  // 1. Watch to the end.
  check(await ask(), 'the Fuel screen offers a video');
  let up = await until(adUp, 60000);
  if (!up) {
    // A cold first load can outlast the plugin's wait on a software-rendered phone: it must have failed cleanly, then one more tap.
    report.notes.firstTry = await now();
    check(!report.notes.firstTry.pending && report.notes.firstTry.level === 20, 'a load that takes too long gives nothing and frees the button');
    await ask();
    up = await until(adUp, 60000);
  }
  if (!up) report.notes.noAd = await now();
  check(up, 'the sample video opens');
  if (up) {
    await sleep(4000);
    shot('ad-playing');
    const mid = await now();
    check(mid.level === 20 && mid.used === 0 && mid.paused, 'nothing is paid while it plays, and the game is paused');
    await sleep(36000);
    shot('ad-finished');
    report.notes.closedBy = [];
    let s = null;
    for (let i = 0; i < 8 && !s; i++) { report.notes.closedBy.push(closeAd()); s = await settled(5000); }
    shot('after-ad');
    report.notes.watched = s;
    check(s && s.granted === 1 && s.level === 100 && s.used === 1, 'a watched video fills the tank once');
    check(s && s.paused, 'the game is still paused afterwards');
  }

  // 2. Close it at once.
  const before = await now();
  await ask();
  if (await until(adUp, 60000)) {
    // At once, as from the launcher: searching for the close control takes longer than the sample video needs to pay.
    adb('shell', 'am', 'start', '-n', PKG + '/.MainActivity');
    const s = await settled(20000);
    report.notes.early = s;
    check(s && s.granted === before.granted && s.level === 20 && s.used === before.used, 'a video left early pays nothing');
  } else check(false, 'a second video opens');

  // 3. Back to driving while it loads: it must never open over the game.
  await ask();
  await page.evaluate(() => { const g = window.__rw; g.menu.close(); });
  check(!(await until(adUp, 25000)), 'no video opens once the player is driving again');
  check(!(await now()).pending, 'the next offer is free again');

  // 4. No network.
  adb('shell', 'svc', 'wifi', 'disable'); adb('shell', 'svc', 'data', 'disable');
  await sleep(4000);
  const b4 = await now();
  await ask();
  await until(adUp, 8000);
  if (adUp()) { report.notes.offline = 'played the video already loaded'; adb('shell', 'am', 'start', '-n', PKG + '/.MainActivity'); }
  const off = await settled(45000);
  check(off && off.granted === b4.granted && off.level === 20, 'offline: nothing paid, nothing stuck');
  check(await page.evaluate(() => { const g = window.__rw; g.progress.fuel.level = 0; return g.fuel.price > 0 && (g.fuel.canReady || g.wallet.balance >= g.fuel.price); }), 'offline: points or the free can still refuel');
} catch (e) {
  check(false, 'lab error: ' + String(e && e.message).slice(0, 400));
  shot('error');
}
writeFileSync(DIR + 'report.json', JSON.stringify(report, null, 1));
console.log(JSON.stringify(report.notes.watched || report.notes.noAd || {}));
process.exit(report.failures.length ? 1 : 0);
