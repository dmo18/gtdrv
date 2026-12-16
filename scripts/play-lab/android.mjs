import { _android as android } from 'playwright';
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { graphicsRun } from './graphics.mjs';

const dir = 'play-lab-results';
const seconds = Number(process.env.PLAY_LAB_SECONDS || 300);
const report = {
  commit: process.env.GITHUB_SHA, api: process.env.ANDROID_API,
  profile: process.env.PHONE_PROFILE, checks: {}, samples: [], failures: [],
};
const check = (ok, name) => {
  report.checks[name] = Boolean(ok);
  if (!ok && !report.failures.includes(name)) report.failures.push(name);
};


let device, page;
try {
  if (!Number.isInteger(seconds) || seconds < 15 || seconds > 300) throw new Error('Sample length must be 15 to 300 seconds');
  [device] = await android.devices();
  if (!device) throw new Error('ADB did not find the running emulator');
  const webview = await device.webView({ pkg: 'com.ssi18.palmjacked', timeout: 40000 });
  page = await webview.page();
  report.url = page.url();
  report.consoleErrors = [];
  page.on('console', message => {
    if (message.type() === 'error' && report.consoleErrors.length < 15) report.consoleErrors.push(message.text().slice(0, 500));
  });
  const cdp = await page.context().newCDPSession(page);
  page.on('pageerror', error => check(false, error.message));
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
          execFileSync('adb', ['shell', 'input', 'keyevent', 'KEYCODE_BACK']);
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
  const touch = async (selector, hold = 0) => {
    const element = page.locator(selector).filter({ visible: true }).first();
    await element.waitFor({ state: 'visible', timeout: 30000 });
    const box = await element.boundingBox();
    if (hold) {
      const { x, y } = await element.evaluate((button, inset) => {
        const rect = button.getBoundingClientRect();
        for (const fraction of [0.5, 0.25, 0.75, 0.1, 0.9]) {
          const cx = Math.min(innerWidth - 5, rect.left + rect.width * fraction);
          const cy = Math.min(innerHeight - 5, rect.top + rect.height * fraction);
          if (button.contains(document.elementFromPoint(cx, cy))) {
            return { x: Math.round((cx + inset.x) * devicePixelRatio), y: Math.round((cy + inset.y) * devicePixelRatio) };
          }
        }
        throw new Error('No touch target for gas ' + JSON.stringify([rect, innerWidth, innerHeight,
          document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)?.outerHTML.slice(0, 150)]));
      }, await screenInset());
      execFileSync('adb', ['shell', 'input', 'swipe', x, y, x, y, hold].map(String));
      return;
    }
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
    });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const title = await snapshot();
  report.titleMs = Math.round(title.titleMs || title.atMs);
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
    await touch('.rw-gas[aria-label="Gas"]', 9000);
    moving = await snapshot();
    report.gasMeters = Math.round(Math.hypot(moving.x - report.play.x, moving.z - report.play.z) * 10) / 10;
    if (report.gasMeters > 3 || report.gasHolds >= 3) break;
  }
  report.moving = moving;
  await writeFile(dir + '/driving.png', execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 16000000 }));
  check(report.gasMeters > 3, 'touch gas moves the car');
  check(moving.dropped - title.dropped < 30, 'startup avoids repeated tile eviction');

  // Keep the native simulation and WebView renderer running throughout the sample.
  console.log('Drive started', JSON.stringify(report.viewport));
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    await touch('.rw-gas[aria-label="Gas"]', Math.min(5000, Math.max(0, end - Date.now())));
    report.samples.push(await snapshot());
  }
  check(report.samples.at(-1).frames > moving.frames, 'live simulation continued drawing');
  await touch('.rw-mark');
  await page.waitForFunction(() => window.__rw.flight.flags.at(-1)?.image, null, { timeout: 30000 });

  await page.evaluate(() => {
    const urls = new Map();
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = blob => {
      const url = create(blob);
      urls.set(url, blob);
      return url;
    };
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (!this.download.endsWith('.zip') || !this.href.startsWith('blob:')) return click.call(this);
      // Capture the exact bytes emitted by Save ZIP before Android handles the URL.
      window.labZip = urls.get(this.href).arrayBuffer().then(buffer => {
        const bytes = new Uint8Array(buffer);
        let data = '';
        for (let i = 0; i < bytes.length; i += 8192) data += String.fromCharCode(...bytes.subarray(i, i + 8192));
        return btoa(data);
      });
    };
    window.__rw.menu.open('feedback');
  });
  await touch('[data-role="feedback-save"]:enabled');
  await page.waitForFunction(() => !!window.labZip, null, { timeout: 15000 });
  const zip = Buffer.from(await page.evaluate(() => window.labZip), 'base64');
  await writeFile(dir + '/feedback.zip', zip);
  check(zip.includes('flags.json') && zip.includes('report.txt') && zip.includes('flag-001.jpg'), 'Save ZIP includes report, flag data and screenshot');
  await page.evaluate(() => window.__rw.menu.close());
  await page.evaluate(() => {
    const g = window.__rw;
    const { x, z } = g.city.spawn;
    g.cityMesh.userData.stream.flush({ position: { x, y: 3, z } });
  });
  report.graphics = await graphicsRun(page, check);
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
  await writeFile(dir + '/report.json', JSON.stringify(report, null, 2) + '\n');
  await device?.close();
}

console.log(JSON.stringify({ checks: report.checks, failures: report.failures, samples: report.samples.length }));
if (report.failures.length) process.exitCode = 1;
