import { _android as android } from 'playwright';
import { execFileSync } from 'node:child_process';
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { graphicsRun } from './graphics.mjs';
import { selectSuites, runSuites } from './suites.mjs';

const dir = 'play-lab-results';
const seconds = Number(process.env.PLAY_LAB_SECONDS || 300);
const suites = selectSuites(process.env.PLAY_LAB_SUITES || 'all');
const pkg = process.env.LAB_PACKAGE || 'com.ssi18.palmjacked';
const activity = pkg + '/com.ssi18.palmjacked.MainActivity';
const report = {
  commit: process.env.GITHUB_SHA, api: process.env.ANDROID_API,
  profile: process.env.PHONE_PROFILE, package: pkg, suites, checks: {}, samples: [], failures: [], results: [], pageErrors: 0,
};
const check = (ok, name) => {
  report.checks[name] = Boolean(ok);
  if (!ok && !report.failures.includes(name)) report.failures.push(name);
};


let device, page, webview, cdp;
const state = {};
try {
  if (!Number.isInteger(seconds) || seconds < 15 || seconds > 300) throw new Error('Sample length must be 15 to 300 seconds');
  [device] = await android.devices();
  if (!device) throw new Error('ADB did not find the running emulator');
  webview = await device.webView({ pkg, timeout: 40000 });
  page = await webview.page();
  report.url = page.url();
  report.consoleErrors = [];
  page.on('console', message => {
    if (message.type() === 'error' && report.consoleErrors.length < 15) report.consoleErrors.push(message.text().slice(0, 500));
  });
  cdp = await page.context().newCDPSession(page);
  const hookPage = p => p.on('pageerror', error => { report.pageErrors++; check(false, error.message); });
  hookPage(page);
  await page.waitForFunction(() => window.__rw && document.querySelector('#play:not(:disabled)'), null, { timeout: 300000, polling: 1000 });
  console.log('Title ready');
  const snapshot = () => page.evaluate(() => {
    const g = window.__rw, v = g.player.vehicle;
    const stats = g.cityMesh.userData.stream?.stats;
    return { atMs: performance.now(), titleMs: window.__rwStartMs, playTapMs: g.playTapMs,
      shadersMs: g.graphics.warmAt, frames: g.drawn, x: v?.x, z: v?.z, speed: v?.speed,
      built: stats?.built, dropped: stats?.dropped, behind: stats?.behind, pending: stats?.roadPending,
      graphics: g.graphics.tierNow(), performance: g.flight.summary(20) };
  });
  // Android 15 draws edge to edge, so the WebView can sit below a system
  // bar. Measure where one native tap lands in page coordinates once.
  let inset;
  const screenInset = async () => {
    if (inset) return inset;
    // A native tap can be swallowed while a slow emulator is still settling
    // (or by a system window). Retry the calibration tap, and record which
    // window held focus if it never arrives.
    let target, tap;
    // Keep crash and ANR boxes of other apps from covering the game.
    execFileSync('adb', ['shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1']);
    for (let attempt = 1; !tap && attempt <= 4; attempt++) {
      target = await page.evaluate(() => {
        window.labTap = null;
        window.labTapListener ||= event => {
          window.labTap = { x: event.touches[0].clientX, y: event.touches[0].clientY };
          removeEventListener('touchstart', window.labTapListener, true);
          event.stopImmediatePropagation();
          event.preventDefault();
        };
        addEventListener('touchstart', window.labTapListener, { capture: true, passive: false });
        return { x: Math.round(innerWidth / 2), y: Math.round(innerHeight / 2), dpr: devicePixelRatio };
      });
      execFileSync('adb', ['shell', 'input', 'tap', Math.round(target.x * target.dpr), Math.round(target.y * target.dpr)].map(String));
      tap = await page.waitForFunction(() => window.labTap, null, { timeout: 5000 })
        .then(handle => handle.jsonValue()).catch(() => null);
      report.calibrationTaps = attempt;
      if (!tap) {
        // A system dialog (seen: the emulator launcher's "not responding"
        // box) can hold focus over the game. Dismiss it before retrying.
        const focus = execFileSync('adb', ['shell', 'dumpsys window | grep mCurrentFocus'], { encoding: 'utf8' });
        if (!focus.includes('com.ssi18.palmjacked')) {
          report.dismissedWindow = focus.trim().slice(0, 200);
          // An emulator app's "not responding" box (seen: the launcher) survives Back: stop that app.
          const anr = focus.match(/Application Not Responding: ([\w.]+)/);
          if (anr) execFileSync('adb', ['shell', 'am', 'force-stop', anr[1]]);
          else execFileSync('adb', ['shell', 'input', 'keyevent', 'KEYCODE_BACK']);
          await page.waitForTimeout(1000);
        }
      }
    }
    if (!tap) {
      report.focus = execFileSync('adb', ['shell', 'dumpsys window | grep -E "mCurrentFocus|mFocusedApp"'], { encoding: 'utf8' }).trim();
      throw new Error('Native calibration tap never reached the WebView: ' + report.focus.replace(/\s+/g, ' ').slice(0, 300));
    }
    inset = { x: target.x - tap.x, y: target.y - tap.y };
    report.touchInset = inset;
    return inset;
  };
  // Where a finger lands on an element, in page (viewport) coordinates: the
  // middle of the points of a 4 px grid where hit testing returns the element.
  // Rectangles are no help here: under the HUD's CSS zoom both
  // getBoundingClientRect and the DevTools box come back in unzoomed space on
  // WebView 109 and 124 (GAS at x 937 of a 915 px screen, run 50033674289),
  // while elementFromPoint takes the viewport point a touch arrives at.
  const touchPoint = (element) => element.evaluate((el) => {
    let sx = 0, sy = 0, n = 0;
    for (let y = 2; y < innerHeight; y += 4) {
      for (let x = 2; x < innerWidth; x += 4) {
        const top = document.elementFromPoint(x, y);
        if (top && el.contains(top)) { sx += x; sy += y; n++; }
      }
    }
    if (!n) throw new Error('No point of the screen reaches ' + (el.id ? '#' + el.id : el.className) + ' (' + innerWidth + 'x' + innerHeight + ')');
    // The middle of the hit points, moved to the nearest hit point (a ring-shaped target has a hollow middle).
    let cx = sx / n, cy = sy / n;
    const top = document.elementFromPoint(cx, cy);
    if (!top || !el.contains(top)) {
      let best = null, bd = 1e18;
      for (let y = 2; y < innerHeight; y += 4) for (let x = 2; x < innerWidth; x += 4) {
        const d = (x - cx) ** 2 + (y - cy) ** 2;
        if (d < bd) { const t = document.elementFromPoint(x, y); if (t && el.contains(t)) { bd = d; best = [x, y]; } }
      }
      [cx, cy] = best;
    }
    return { x: cx, y: cy, points: n };
  });
  const touch = async (selector, hold = 0) => {
    const element = page.locator(selector).filter({ visible: true }).first();
    await element.waitFor({ state: 'visible', timeout: 30000 });
    const p = await touchPoint(element);
    if (hold) {
      const ins = await screenInset();
      const d = await page.evaluate(() => devicePixelRatio);
      const x = Math.round((p.x + ins.x) * d), y = Math.round((p.y + ins.y) * d);
      // Through the calibrated kernel touchscreen when it works (input swipe's position was off on Android 15
      // compact: the hold pressed EXIT and left the player on foot, run 50132145915). Record what it pressed.
      await installTapLog();
      const n0 = await page.evaluate(() => (window.__tapLog || []).length).catch(() => 0);
      if (await kernelReady()) { kernelDown(x, y); await sleep(hold); kernelUp(); } else execFileSync('adb', ['shell', 'input', 'swipe', x, y, x, y, hold].map(String));
      // Every press the page saw during the hold, in order (the first hold also carries the kernel
      // touchscreen's own probe tap, so the first press alone does not say where the hold landed; run
      // 52691931474 left the player on foot after it), and whether the player is still in the car.
      const seen = await page.evaluate((n) => ({
        downs: (window.__tapLog || []).slice(n).filter((e) => e.type === 'pointerdown').map((e) => ({ on: e.on, x: e.x, y: e.y, t: e.t, cls: e.cls || undefined })),
        mode: window.__rw && window.__rw.player ? window.__rw.player.mode : null,
      }), n0).catch(() => null);
      const downs = seen ? seen.downs : [], hit = downs.length ? downs[downs.length - 1] : null;
      (report.holds ||= []).push({ selector, how: kernel ? 'kernel' : 'swipe', page: [Math.round(p.x), Math.round(p.y)], screen: [x, y], hit: hit && { on: hit.on, x: hit.x, y: hit.y }, downs, modeAfter: seen && seen.mode });
      return;
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };

  // ---- the Android host for the lifecycle suite (adb) ----
  const adb = (...a) => execFileSync('adb', a.map(String), { encoding: 'utf8', timeout: 90000 });
  const pidof = () => { try { return adb('shell', 'pidof', pkg).trim(); } catch { return ''; } };
  const fatals = () => { try { return (adb('logcat', '-d', '-b', 'crash').match(new RegExp('FATAL EXCEPTION[\\s\\S]{0,400}' + pkg.replace(/\./g, '\\.'), 'g')) || []).length; } catch { return 0; } };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // An emulator app's "not responding" box can cover the game at any time: stop the app it names.
  function clearAnr() {
    const focus = adb('shell', 'dumpsys window | grep mCurrentFocus');
    const anr = focus.match(/Application Not Responding: ([\w.]+)/);
    if (anr) { adb('shell', 'am', 'force-stop', anr[1]); (report.anrCleared ||= []).push(anr[1]); }
  }
  async function nativeTap(selector) {
    clearAnr();
    const el = page.locator(selector).filter({ visible: true }).first();
    // Hit tested (right under CSS zoom on every WebView), and only once the layout holds still: the title
    // shows Continue a moment after Start enables, which moves Start right (run 50063590304 tapped the gap).
    let p = await touchPoint(el);
    for (let i = 0; i < 10; i++) {
      await sleep(500);
      const q = await touchPoint(el);
      if (Math.abs(q.x - p.x) < 2 && Math.abs(q.y - p.y) < 2) break;
      p = q;
    }
    const at = await page.evaluate(([inset, q]) => ({ x: Math.round((q.x + inset.x) * devicePixelRatio), y: Math.round((q.y + inset.y) * devicePixelRatio) }), [await screenInset(), p]);
    // What the tap became in the page (a down with no click: a cancel, a long press or a context menu?).
    await installTapLog();
    const t0 = Date.now();
    const how = await kernelReady() ? 'kernel' : 'input';
    if (how === 'kernel') kernelTap(at.x, at.y); else adb('shell', 'input', 'tap', at.x, at.y);
    (report.nativeTaps ||= []).push({ selector, how, page: [Math.round(p.x), Math.round(p.y)], screen: [at.x, at.y], adbMs: Date.now() - t0 });
  }
  // `input tap` on a slow emulator waits for the app to finish the DOWN before it injects the UP. On
  // Android 11 that gap passed the long-press time: the WebView fired contextmenu and no click (run
  // 50073341404). Touches written to the kernel touchscreen carry their own timing, as a finger's do.
  let kernel;
  function kernelAxes(x, y) {
    const k = kernel, W = k.natW, H = k.natH;
    let rx = x, ry = y;
    if (k.rot === 1) { rx = W - 1 - y; ry = x; } else if (k.rot === 2) { rx = W - 1 - x; ry = H - 1 - y; } else if (k.rot === 3) { rx = y; ry = H - 1 - x; }
    return [Math.min(k.maxX, Math.max(0, Math.round(rx * (k.maxX + 1) / W))), Math.min(k.maxY, Math.max(0, Math.round(ry * (k.maxY + 1) / H)))];
  }
  function kernelDown(x, y) {
    const [ax, ay] = kernelAxes(x, y), d = kernel.dev;
    adb('shell', [`sendevent ${d} 3 57 ${kernel.id++}`, `sendevent ${d} 3 53 ${ax}`, `sendevent ${d} 3 54 ${ay}`, `sendevent ${d} 3 58 50`, `sendevent ${d} 1 330 1`, `sendevent ${d} 0 0 0`].join('; '));
  }
  function kernelUp() {
    const d = kernel.dev;
    adb('shell', [`sendevent ${d} 3 57 4294967295`, `sendevent ${d} 1 330 0`, `sendevent ${d} 0 0 0`].join('; '));
  }
  function kernelTap(x, y) {
    const k = kernel, W = k.natW, H = k.natH;
    let rx = x, ry = y;
    if (k.rot === 1) { rx = W - 1 - y; ry = x; } else if (k.rot === 2) { rx = W - 1 - x; ry = H - 1 - y; } else if (k.rot === 3) { rx = y; ry = H - 1 - x; }
    const ax = Math.min(k.maxX, Math.max(0, Math.round(rx * (k.maxX + 1) / W))), ay = Math.min(k.maxY, Math.max(0, Math.round(ry * (k.maxY + 1) / H))), d = k.dev;
    adb('shell', [`sendevent ${d} 3 57 ${k.id++}`, `sendevent ${d} 3 53 ${ax}`, `sendevent ${d} 3 54 ${ay}`, `sendevent ${d} 3 58 50`, `sendevent ${d} 1 330 1`, `sendevent ${d} 0 0 0`,
      `sendevent ${d} 3 57 4294967295`, `sendevent ${d} 1 330 0`, `sendevent ${d} 0 0 0`].join('; '));
  }
  async function kernelReady() {
    if (kernel !== undefined) return !!kernel;
    kernel = null;
    try {
      const ev = adb('shell', 'getevent', '-lp');
      const blocks = ev.split(/\nadd device \d+: /);
      // The emulator lists one multitouch device per possible display (multi_touch_1 .. _11): display 0's is _1.
      const pads = blocks.filter((t) => /ABS_MT_POSITION_X/.test(t));
      const num = (t) => +((t.match(/\/dev\/input\/event(\d+)/) || [])[1] ?? 1e9);
      const b = pads.find((t) => /multi_touch_1"/.test(t)) || pads.sort((a, c) => num(a) - num(c))[0];
      const dev = b && (b.match(/(\/dev\/input\/event\d+)/) || [])[1];
      const maxX = b && +(b.match(/ABS_MT_POSITION_X[^\n]*max (\d+)/) || [])[1], maxY = b && +(b.match(/ABS_MT_POSITION_Y[^\n]*max (\d+)/) || [])[1];
      const wm = adb('shell', 'wm', 'size'); // touch maps onto the logical display: the override when one is set
      const size = (wm.match(/Override size: (\d+)x(\d+)/) || wm.match(/Physical size: (\d+)x(\d+)/) || []).slice(1).map(Number);
      // The lab fixes the rotation itself (android.sh: user_rotation 1, accelerometer off).
      const rot = +(adb('shell', 'settings', 'get', 'system', 'user_rotation').trim()) || 0;
      if (!dev || !(maxX > 0) || !(maxY > 0) || size.length !== 2) { report.kernelTouch = { ok: false, why: 'no multitouch device', dev, maxX, maxY, size }; return false; }
      kernel = { dev, maxX, maxY, natW: size[0], natH: size[1], rot, id: 100 };
      // Calibrate once on the title's open sky: the page must see the touch where it was aimed.
      await installTapLog();
      const aim = await page.evaluate(() => ({ x: Math.round(innerWidth / 2), y: Math.round(innerHeight * 0.3) }));
      const sc = await page.evaluate(([inset, q]) => ({ x: Math.round((q.x + inset.x) * devicePixelRatio), y: Math.round((q.y + inset.y) * devicePixelRatio) }), [await screenInset(), aim]);
      // The settings' rotation need not be the display's (the activity sets its own): try each in turn.
      const tries = [];
      let ok = false;
      for (const r of [rot, 1, 3, 0, 2].filter((x, i, a) => a.indexOf(x) === i)) {
        kernel.rot = r;
        const n0 = await page.evaluate(() => window.__tapLog.length);
        kernelTap(sc.x, sc.y);
        await sleep(2500);
        const seen = await page.evaluate((n) => window.__tapLog.slice(n).filter((e) => e.type === 'pointerdown' || e.type === 'contextmenu' || e.type === 'click'), n0);
        const down = seen.find((e) => e.type === 'pointerdown');
        tries.push({ rot: r, seen });
        if (down && Math.abs(down.x - aim.x) < 24 && Math.abs(down.y - aim.y) < 24 && !seen.some((e) => e.type === 'contextmenu')) { ok = true; break; }
        if (down) break; // a touch landed elsewhere: stop before it presses something real
      }
      report.kernelTouch = { ok, dev, devices: pads.map((t) => (t.match(/name:\s+"([^"]+)"/) || [])[1]), maxX, maxY, size, settingsRot: rot, rot: kernel.rot, aim, tries };
      if (!ok) kernel = null;
      return ok;
    } catch (e) {
      report.kernelTouch = { ok: false, why: String(e.message || e).slice(0, 200) };
      kernel = null;
      return false;
    }
  }
  async function installTapLog() {
    await page.evaluate(() => {
      if (window.__tapLog) return;
      const log = window.__tapLog = [];
      for (const type of ['touchstart', 'touchend', 'touchcancel', 'pointerdown', 'pointerup', 'pointercancel', 'click', 'contextmenu']) {
        document.addEventListener(type, (e) => {
          if (log.length < 40) log.push({ type, t: Math.round(e.timeStamp), on: (e.target && e.target.id) || (e.target && e.target.tagName) || '', prevented: e.defaultPrevented, x: e.clientX != null ? Math.round(e.clientX) : undefined, y: e.clientY != null ? Math.round(e.clientY) : undefined });
        }, { capture: true, passive: true });
      }
    }).catch(() => {});
  }
  // Which lifecycle events the page sees around HOME (a WebView that never reports hidden never saves on leave).
  const watchLifecycle = (pg) => pg.evaluate(() => {
    if (window.__visLog) return;
    const log = window.__visLog = [];
    for (const type of ['visibilitychange', 'pagehide', 'pageshow', 'freeze', 'resume', 'blur', 'focus']) {
      (type === 'visibilitychange' || type === 'freeze' || type === 'resume' ? document : window).addEventListener(type, () => {
        if (log.length < 30) log.push({ type, t: Math.round(performance.now()), hidden: document.hidden });
      }, { capture: true });
    }
  }).catch(() => {});
  // The title as a missed Play tap leaves it: did a pointerdown reach #play (main.js counts them), is it enabled, on top?
  const titleState = () => {
    const b = document.getElementById('play'), si = window.__rw && window.__rw.startInput;
    const r = b && b.getBoundingClientRect();
    return { shown: !!document.querySelector('#play:not(:disabled)'), w: innerWidth, h: innerHeight, presses: si ? si.presses : null, firstPressMs: si ? si.firstPressMs : null,
      playMs: si ? si.playMs ?? null : null, titleCam: !!(window.__rw && window.__rw.titleCam && window.__rw.titleCam.active), label: b && b.textContent.trim(),
      continueShown: !!document.querySelector('#continue:not([hidden])'), events: (window.__tapLog || []).slice(-12), onTopAtMiddle: r ? (document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) || {}).id || null : null };
  };
  async function waitPlay(p, timeout = 120000) {
    await p.waitForFunction(() => {
      const ask = document.querySelector('.rw-menu-ask [aria-checked="true"], .rw-menu-ask button');
      if (ask) ask.click();
      return window.__rw && window.__rw.player.vehicle && !window.__rw.titleCam.active && !window.__rw.paused;
    }, null, { timeout, polling: 1000 });
  }
  async function attach() {
    const old = webview;
    if (old) await Promise.race([new Promise(r => old.once('close', r)), sleep(15000)]);
    for (let i = 0; i < 60 && !adb('shell', 'cat', '/proc/net/unix').includes('webview_devtools_remote_'); i++) await sleep(1000);
    webview = await device.webView({ pkg, timeout: 60000 });
    page = await webview.page();
    hookPage(page);
    cdp = await page.context().newCDPSession(page);
    host.page = page;
    inset = undefined; // a new WebView may sit under different system bars: calibrate the native tap again
    await page.waitForFunction(() => window.__rw && document.querySelector('#play:not(:disabled)'), null, { timeout: 300000, polling: 1000 });
    return page;
  }
  // `resume`: tap Continue when the title offers it (a returning player's way back to the saved place).
  async function relaunch(play = true, resume = false) {
    adb('shell', 'am', 'start', '-W', '-n', activity);
    await attach();
    if (play) {
      // A tap that lands while the relaunched title is still settling can be lost
      // (seen on Android 15 after HOME and a kill). Tap again, record each miss.
      for (let tries = 1; ; tries++) {
        await page.waitForFunction(() => window.__rw && document.querySelector('#play:not(:disabled)'), null, { timeout: 120000, polling: 500 }).catch(() => {});
        await nativeTap(resume && await page.locator('#continue').waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false) ? '#continue' : '#play'); // Continue appears a moment after Play enables
        try { await waitPlay(page, tries < 3 ? 25000 : 120000); break; } catch (e) {
          if (tries >= 3) throw e;
          (report.relaunchMissedTaps ||= []).push({ tries, title: await page.evaluate(titleState).catch(() => null), inset });
          if (tries === 1) await writeFile(dir + '/relaunch-missed-tap.png', execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 16000000 }));
          inset = undefined;
        }
      }
    }
    return page;
  }
  const host = {
    page,
    async coldStart() {
      adb('shell', 'am', 'force-stop', pkg);
      const t0 = Date.now();
      const am = adb('shell', 'am', 'start', '-W', '-n', activity);
      const totalTime = Number((am.match(/TotalTime: (\d+)/) || [])[1]) || null;
      await attach();
      const titleMs = Date.now() - t0;
      // A person taps Play once the title answers. Right after a cold start the
      // software-rendered emulator can stall the page for seconds (shader and model
      // preparation); a tap landing in that stall was read as a long press in run
      // 50173474943 (contextmenu, no click). Wait, at most 30 s, until two frames
      // in a row arrive within 400 ms, and record the wait. The tap stays single.
      report.coldStartSettleMs = await page.evaluate(() => new Promise(resolve => {
        const t0 = performance.now();
        let last = t0, good = 0;
        const tick = now => {
          good = now - last < 400 ? good + 1 : 0;
          last = now;
          if (good >= 2 || now - t0 > 30000) resolve(Math.round(now - t0)); else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      })).catch(() => null);
      await nativeTap('#play');
      try { await waitPlay(page); } catch (e) {
        // Which half failed: the touch never reached the button (no pointerdown), or it did and Play did not start.
        report.coldStartMissedTap = await page.evaluate(titleState).catch((x) => 'page not reachable: ' + x.message);
        await writeFile(dir + '/cold-start-missed-tap.png', execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 16000000 }));
        throw new Error(e.message + ' ' + JSON.stringify(report.coldStartMissedTap), { cause: e });
      }
      const playMs = Date.now() - t0;
      const x0 = await page.evaluate(() => [window.__rw.player.x, window.__rw.player.z]);
      let holds = 0, s;
      do {
        holds++;
        await touch('.rw-gas[aria-label="Gas"]', 9000);
        s = await page.evaluate(() => ({ x: window.__rw.player.x, z: window.__rw.player.z, ...window.__rw.startInput }));
      } while (Math.hypot(s.x - x0[0], s.z - x0[1]) <= 3 && holds < 3);
      // Judged on the raw distance, the same test that ends the loop (3.04 m rounded to 3.0 once read as no drive).
      const dist = Math.hypot(s.x - x0[0], s.z - x0[1]), moved = Math.round(dist * 10) / 10;
      if (dist <= 3) await writeFile(dir + '/cold-start-no-drive.png', execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 16000000 }));
      const why = dist > 3 ? null : await page.evaluate(() => {
        const g = window.__rw, v = g.player.vehicle, b = document.querySelector('.rw-gas[aria-label="Gas"]');
        const r = b && b.getBoundingClientRect();
        const top = r && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { w: innerWidth, h: innerHeight, vw: visualViewport && Math.round(visualViewport.width), cw: document.documentElement.clientWidth,
          frames: g.drawn, paused: !!g.paused, running: g.loop.running, mode: g.player.mode, speed: v && v.speed, held: v && v.asleep,
          gas: r && { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), visible: b.offsetParent !== null }, onTop: top && (top.className || top.tagName) };
      });
      return { native: true, activityTotalMs: totalTime, titleMs, playMs, firstDriveMs: Date.now() - t0, holds, moved, drove: dist > 3,
        presses: s.presses, firstPressMs: s.firstPressMs, why, note: 'software-rendered emulator: not a phone timing' };
    },
    async restart(opt = {}) {
      if (!opt.hardKill) {
        await watchLifecycle(page);
        adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
        await sleep(4000);
        // What the page saw and saved while in the background (diagnoses lost progress).
        (report.backgroundSaves ||= []).push(await page.evaluate(() => {
          const raw = localStorage.getItem('rustwater.save.v1');
          let fuel = null;
          try { fuel = JSON.parse(raw).fuel; } catch { /* unreadable */ }
          return { hidden: document.hidden, visibility: document.visibilityState, events: window.__visLog || [], savedFuel: fuel, liveFuel: window.__rw.progress.fuel };
        }).catch(e => 'page not reachable: ' + e.message));
      }
      await sleep(3000); // let WebView commit local storage, as a phone does before the system reclaims a background app
      adb('shell', 'am', 'force-stop', pkg);
      return relaunch(true, !!opt.resume);
    },
    // Android takes the waiting app's memory and makes its screen again on return (the same
    // path as a screen remade by a wallpaper color change): HOME, kill the cached process
    // (not force-stop, which also throws the saved screen state away), start again.
    async remake() {
      await watchLifecycle(page);
      const pid0 = pidof();
      adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
      await sleep(7000); // the page saves on its way out; let the WebView commit local storage
      let pid1 = pid0;
      for (let i = 0; i < 10 && pid1 === pid0; i++) {
        adb('shell', 'am', 'kill', pkg);
        await sleep(1000);
        pid1 = pidof();
      }
      const killed = !!pid0 && pid1 !== pid0;
      adb('shell', 'am', 'start', '-W', '-n', activity);
      if (killed) await attach();
      else await sleep(3000);
      clearAnr();
      return { page, killed };
    },
    async background(ms) {
      await watchLifecycle(page);
      const pid0 = pidof();
      adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
      await sleep(ms);
      adb('shell', 'am', 'start', '-n', activity);
      await sleep(3000);
      clearAnr();
      const pid1 = pidof();
      const alive = await page.evaluate(() => 1).catch(() => 0);
      if (!alive) await relaunch(true);
      return { page, samePid: !!pid0 && pid0 === pid1 && !!alive };
    },
    async rotate(o) {
      adb('shell', 'settings', 'put', 'system', 'user_rotation', o === 'portrait' ? 0 : 1);
      return { native: true };
    },
    async back() {
      const f0 = fatals(), pid0 = pidof();
      adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
      await sleep(3000);
      clearAnr();
      const focus = adb('shell', 'dumpsys window | grep mCurrentFocus');
      let outcome = focus.includes(pkg) ? 'stayed in the game' : 'left the game';
      if (outcome === 'left the game') {
        adb('shell', 'am', 'start', '-n', activity);
        await sleep(4000);
        const alive = await page.evaluate(() => !!window.__rw).catch(() => false);
        if (!alive) { await attach(); await nativeTap('#play'); await waitPlay(page); outcome += ', the game reloaded on return'; }
        else outcome += ', the same session resumed';
      }
      return { page, outcome, crashed: fatals() > f0, samePid: pid0 === pidof() };
    },
    async offline() {
      try { adb('shell', 'ping', '-c', '1', '-W', '2', '8.8.8.8'); return false; } catch { return true; }
    },
  };
  if (suites.includes('core')) {
    const title = await snapshot();
    report.titleMs = Math.round(title.titleMs || title.atMs);
    // Android can make the activity twice at launch. A WebView that outlived the first
    // activity ran a second, unseen copy of the game with no size at all, and the lab was
    // attached to that one (0x0 on Android 13 large, runs 51332278979, 51339303930).
    // MainActivity now destroys it; two game pages are a failure of their own.
    report.gamePages = page.context().pages().filter(p => p.url() === page.url()).length;
    check(report.gamePages === 1, 'one copy of the game is running');
    // A page can also be ready a moment before its first layout: wait for a size, at most a
    // minute, and record the wait; what the size must be is judged as ever (0x0 still fails).
    const sized0 = Date.now();
    await page.waitForFunction(() => innerWidth > 0 && innerHeight > 0, null, { timeout: 60000, polling: 250 }).catch(() => {});
    report.viewportWaitMs = Date.now() - sized0;
    report.viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio, ua: navigator.userAgent }));
    check(report.viewport.width > report.viewport.height, 'landscape mobile viewport');
    await touch('#play');
    await page.waitForFunction(() => window.__rw.player.vehicle && !window.__rw.titleCam.active, null, { timeout: 60000 });
    report.play = await snapshot();
    report.startInput = await page.evaluate(() => window.__rw.startInput);
    console.log('LAB_INPUT', JSON.stringify({ calibrationTaps: report.calibrationTaps, ...report.startInput }));
    await page.waitForTimeout(4000);
    // Software-rendered emulators can draw at a few frames per second, which
    // slows the fixed-step simulation in wall time. Hold again (at most three
    // 9 s holds) before judging; the 3 m threshold itself is unchanged.
    let moving;
    for (report.gasHolds = 1; ; report.gasHolds++) {
      try { await touch('.rw-gas[aria-label="Gas"]', 9000); } catch (e) {
        // GAS gone mid-drive (seen on Android 15 compact: on foot, "Knocked out"): what put the player out of the car?
        report.gasLost = await page.evaluate(() => {
          const g = window.__rw, p = g.player, v = p.vehicle || p.lastVehicle;
          return { mode: p.mode, health: p.health, ko: p.ko ?? p.knockedOut ?? null, wanted: g.wanted && (g.wanted.level ?? g.wanted.stars), time: g.time,
            x: p.x, z: p.z, car: v ? { spec: v.spec && v.spec.id, x: v.x, z: v.z, speed: v.speed, health: v.health, wrecked: !!v.wrecked, onFire: !!v.onFire, driver: v.driver } : null,
            text: document.body.innerText.slice(0, 300) };
        }).catch((x) => 'page not reachable: ' + x.message);
        throw e;
      }
      moving = await snapshot();
      report.gasMeters = Math.round(Math.hypot(moving.x - report.play.x, moving.z - report.play.z) * 10) / 10;
      if (report.gasMeters > 3 || report.gasHolds >= 3) break;
    }
    report.moving = moving;
    await writeFile(dir + '/driving.png', execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 16000000 }));
    check(report.gasMeters > 3, 'touch gas moves the car');
    check(moving.dropped - title.dropped < 30, 'startup avoids repeated tile eviction');

    await cdp.send('HeapProfiler.collectGarbage').catch(() => {});
    report.heapStart = (await cdp.send('Runtime.getHeapUsage').catch(() => ({}))).usedSize;
    // Keep the native simulation and WebView renderer running throughout the sample.
    console.log('Drive started', JSON.stringify(report.viewport));
    const end = Date.now() + seconds * 1000;
    // Frame timing while driving, from the game's own flight recorder: each
    // frame's interval (ms) and its own main-thread work (work). Read only the
    // frames drawn since the last read, so the drive is covered once.
    const frameMs = [], workMs = [];
    let lastDrawn = (await snapshot()).frames;
    const readFrames = async () => {
      const got = await page.evaluate(since => {
        const g = window.__rw, rec = g.flight.rec, n = rec.ms.length;
        const k = Math.min(g.drawn - since, rec.count, n), ms = [], work = [];
        for (let j = k - 1; j >= 0; j--) {
          const i = (rec.head - 1 - j + n) % n;
          ms.push(rec.ms[i]);
          work.push(rec.work[i]);
        }
        return { drawn: g.drawn, ms, work };
      }, lastDrawn).catch(() => null);
      if (!got) return;
      lastDrawn = got.drawn;
      frameMs.push(...got.ms);
      workMs.push(...got.work);
    };
    while (Date.now() < end) {
      await touch('.rw-gas[aria-label="Gas"]', Math.min(5000, Math.max(0, end - Date.now())));
      await readFrames();
      report.samples.push(await snapshot());
    }
    const pct = (list, q) => {
      if (!list.length) return null;
      const sorted = Float64Array.from(list).sort();
      return Math.round(sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] * 10) / 10;
    };
    const share = (list, ms) => list.length ? Math.round(list.filter(x => x > ms).length / list.length * 1000) / 10 : null;
    // Metrics, not a pass/fail check: the emulator renders on the CPU
    // (llvmpipe), so absolute numbers compare profiles and commits, not phones.
    report.frameTiming = {
      frames: frameMs.length, seconds,
      frameMs: { p50: pct(frameMs, 0.5), p95: pct(frameMs, 0.95), p99: pct(frameMs, 0.99), over33Pct: share(frameMs, 1000 / 30) },
      workMs: { p50: pct(workMs, 0.5), p95: pct(workMs, 0.95), p99: pct(workMs, 0.99), over16Pct: share(workMs, 1000 / 60) },
      note: 'frameMs is the recorded frame interval (the recorder caps it); workMs is the frame\'s own main-thread work',
    };
    console.log('PLAY_LAB_FRAMES ' + JSON.stringify(report.frameTiming));
    check(report.samples.at(-1).frames > moving.frames, 'live simulation continued drawing');
    if (suites.includes('soak')) {
      // Item 20: every sample of the long drive drew new frames and moved the simulation on, with no page error.
      const frozen = report.samples.filter((x, k) => k > 0 && !(x.frames > report.samples[k - 1].frames)).length;
      await cdp.send('HeapProfiler.collectGarbage').catch(() => {});
      const heapEnd = await cdp.send('Runtime.getHeapUsage').catch(() => null);
      report.soak = { samples: report.samples.length, frozenSamples: frozen, pageErrors: report.pageErrors, heapStart: report.heapStart, heapEnd: heapEnd && heapEnd.usedSize,
        growthPct: report.heapStart && heapEnd ? Math.round((heapEnd.usedSize / report.heapStart - 1) * 1000) / 10 : null, seconds };
      check(report.samples.length >= 3 && frozen === 0 && report.pageErrors === 0, 'extended session keeps drawing with no errors');
    }
    await touch('.rw-mark');
    await page.waitForFunction(() => window.__rw.flight.flags.at(-1)?.image, null, { timeout: 30000 });

    await page.evaluate(() => window.__rw.menu.open('feedback'));
    await touch('[data-role="feedback-save"]:enabled');
    // The real outcome (D 2027-01-01: the app said "Check Downloads" and no file was there): the panel
    // must name the saved file, and that file is read back from the phone's own Download/Palmjacked.
    await page.waitForFunction(() => /Downloads\/Palmjacked: |Could not/.test(document.querySelector('[data-role="feedback-status"]')?.textContent || ''), null, { timeout: 30000 });
    const saved = await page.evaluate(() => document.querySelector('[data-role="feedback-status"]').textContent);
    const zipName = (saved.match(/Downloads\/Palmjacked: ([A-Za-z0-9._-]+\.zip)/) || [])[1];
    let zip = Buffer.alloc(0);
    if (zipName) {
      try { zip = execFileSync('adb', ['exec-out', 'cat', '/sdcard/Download/Palmjacked/' + zipName], { maxBuffer: 256 * 1024 * 1024, timeout: 60000 }); } catch { zip = Buffer.alloc(0); }
    }
    report.saveZip = { said: saved, file: zipName || null, bytesOnPhone: zip.length }; // an empty file fails the check below
    state.zip = zip;
    await writeFile(dir + '/feedback.zip', zip);
    check(zip.includes('flags.json') && zip.includes('report.txt') && zip.includes('flag-001.jpg'), 'Save ZIP includes report, flag data and screenshot');
    await page.evaluate(() => window.__rw.menu.close());
    // Come-back reminders (src/systems/reminders.js; D 2027-01-01): nothing is on the phone before the
    // player turns them on; then five wait with Android's alarm service, none of them exact; one shown
    // now carries the game's own icon; turning them off leaves nothing behind. Android's question is
    // answered ahead of time here (pm grant): the lab cannot tap a system dialog reliably.
    {
      const pending = () => page.evaluate(() => window.Capacitor.nativePromise('LocalNotifications', 'getPending', {}).then((r) => (r.notifications || []).map((n) => n.id)).catch(() => null));
      const rem = { available: await page.evaluate(() => !!(window.__rw.reminders && window.__rw.reminders.available)) };
      check(rem.available, 'Reminders are available in the app');
      rem.before = await pending();
      check(Array.isArray(rem.before) && rem.before.length === 0, 'No reminder is scheduled before the player turns them on');
      try { adb('shell', 'pm', 'grant', pkg, 'android.permission.POST_NOTIFICATIONS'); } catch { /* before Android 13 there is nothing to grant */ }
      rem.on = await page.evaluate(() => window.__rw.reminders.enable());
      rem.after = await pending();
      check(rem.on === true && Array.isArray(rem.after) && rem.after.length === 5, 'Turning reminders on schedules five (' + JSON.stringify(rem.after) + ')');
      // grep on the phone: the whole dumps are larger than one adb answer may be
      const count = (cmd) => { try { return Number(adb('shell', cmd + ' || true').trim()) || 0; } catch { return -1; } };
      rem.alarms = count('dumpsys alarm | grep -c TimedNotificationPublisher');
      check(rem.alarms > 0, 'Android holds the reminder alarms (' + rem.alarms + ' lines)');
      rem.exact = count('dumpsys package ' + pkg + ' | grep -c EXACT_ALARM');
      check(rem.exact === 0, 'The app holds no exact alarm permission');
      // One shown now, with the same icon and category as a real one.
      await page.evaluate(() => window.Capacitor.nativePromise('LocalNotifications', 'schedule', { notifications: [{
        id: 7199, title: 'Palmjacked lab reminder', body: 'Day 2 gift is ready', channelId: 'daily', smallIcon: 'ic_stat_palm', iconColor: '#19C3C0',
        isExactNotification: false, schedule: { at: new Date(Date.now() + 3000).toISOString(), allowWhileIdle: true }, extra: { open: 'gift' } }] }).catch(() => null));
      rem.shown = false;
      for (let i = 0; i < 60 && !rem.shown; i++) {
        await sleep(2000);
        rem.shown = count('dumpsys notification --noredact | grep -c "Palmjacked lab reminder"') > 0;
      }
      check(rem.shown, 'A reminder is shown by Android within two minutes of its time');
      await page.evaluate(() => window.Capacitor.nativePromise('LocalNotifications', 'removeAllDeliveredNotifications', {}).catch(() => null));
      await page.evaluate(() => window.__rw.reminders.disable());
      rem.off = await pending();
      check(Array.isArray(rem.off) && rem.off.length === 0, 'Turning reminders off leaves none on the phone');
      report.reminders = rem;
    }
    await page.evaluate(() => {
      const g = window.__rw;
      const { x, z } = g.city.spawn;
      g.cityMesh.userData.stream.flush({ position: { x, y: 3, z } });
    });
    report.graphics = await graphicsRun(page, check);
  } else {
    report.titleMs = Math.round((await snapshot()).titleMs || 0);
    report.viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio, ua: navigator.userAgent }));
    await nativeTap('#play');
    await waitPlay(page);
  }
  if (suites.some(x => x !== 'core' && x !== 'soak')) {
    const ctx = { page, host, state, results: report.results, titleMs: report.titleMs || 0 };
    await runSuites(ctx, suites, check);
    page = ctx.page;
  }
} catch (error) {
  check(false, error.message);
  if (page) {
    report.page = await page.evaluate(() => ({ url: location.href, body: document.body?.innerText.slice(0, 700),
      webgl2: !!document.createElement('canvas').getContext('webgl2') }), null)
      .catch(() => null);
    await page.screenshot({ path: dir + '/failure.png', timeout: 10000 }).catch(() => {});
  }
  console.log(JSON.stringify({ page: report.page, consoleErrors: report.consoleErrors }));
} finally {
  // The emulator's own system UI can crash under load (run 51346925831, Android 13 large:
  // FinalizerWatchdogDaemon in com.android.systemui). Android then reloads every app's
  // resources and makes the game's activity again, with a new WebView: the page the lab
  // holds is gone and every later check fails on it. That is the emulator, not the game:
  // once per job, leave no report so the workflow sets the emulator up again (it retries
  // only then). A second time the report is written and stands.
  const marker = '/tmp/play-lab-system-ui-retry';
  const log = await readFile(dir + '/app-log.txt', 'utf8').catch(() => '');
  report.systemUiCrashed = /FATAL EXCEPTION[^\n]*\n[^\n]*Process: com\.android\.systemui\b/.test(log);
  // Never silent: the attempt that follows carries the discarded one's failed checks in its
  // report, and the job summary names them, so a pattern would still be seen.
  const earlier = await readFile(marker, 'utf8').then(JSON.parse).catch(() => null);
  if (earlier) report.discardedAttempt = earlier;
  if (report.systemUiCrashed && report.failures.length && !earlier) {
    const note = { reason: 'emulator system UI crashed (com.android.systemui)', failures: report.failures.map(f => String(f).slice(0, 200)) };
    await writeFile(marker, JSON.stringify(note));
    const text = `First attempt discarded: the emulator system UI crashed (Android ${report.api}, ${report.profile}). Its failed checks: ${note.failures.join('; ')}`;
    console.log('::warning::' + text.replace(/\n/g, ' ').slice(0, 1500));
    if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `\n**${text.replace(/\n/g, ' ')}**\n`).catch(() => {});
    await device?.close();
    process.exit(1);
  }
  await writeFile(dir + '/report.json', JSON.stringify(report, null, 2) + '\n');
  await device?.close();
}

console.log(JSON.stringify({ checks: report.checks, failures: report.failures, samples: report.samples.length }));
if (report.failures.length) process.exitCode = 1;
