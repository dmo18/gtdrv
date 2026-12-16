// Browser check (v0.58 candidate): in Coral Motors, a video-unlockable car
// shows the "▶ Video n/m" button; an earned-only reward car shows its earn
// progress and no video button. usage: node scripts/qa/video-button-check.mjs [WxH]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { buildGame, serve } from '../build.mjs';
let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
const [w, h] = (process.argv[2] || '640x360').split('x').map(Number);
mkdirSync('build/qa', { recursive: true });
await buildGame();
const server = await serve(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = 0;
const check = (ok, label) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`); if (!ok) failed++; };
try {
  const page = await browser.newPage({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:${server.address().port}/?autostart`);
  await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 90000 });
  await page.waitForTimeout(1200);
  check(await page.evaluate(() => {
    const g = window.__rw, v = g.player.vehicle;
    if (v) { v.speed = v.vx = v.vz = 0; g.exitVehicle(); }
    if (!g.interiors || !g.interiors.enter('showroom')) return false;
    g.progress.wallet.grant = 0; g.progress.wallet.spent = 0;
    g.interiors.openPanel();
    return true;
  }), 'Coral Motors opens');
  await page.waitForTimeout(1500);
  const look = async (id) => {
    await page.evaluate((k) => { const b = document.querySelector(`.rw-store-item[data-item="${k}"]`); if (b) { b.scrollIntoView(); b.click(); } }, id);
    await page.waitForTimeout(500);
    return page.evaluate(() => {
      const v = document.querySelector('.rw-store-vid'), box = document.querySelector('.rw-store-vidon, .rw-store-earnedcar');
      const shown = (el) => !!el && el.offsetParent !== null && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden';
      return { vid: shown(v) ? v.textContent : null, vidon: !!document.querySelector('.rw-store-vidon'), earned: !!document.querySelector('.rw-store-earnedcar'), any: !!box };
    });
  };
  for (const id of ['causeway-xl', 'keyrunner']) {
    const r = await look(id);
    check(r.vidon && /^▶ Video \d+\/\d+$/.test(r.vid || ''), `${id}: video button shown (${r.vid})`);
  }
  await page.screenshot({ path: `build/qa/video-button-${w}x${h}.png` });
  for (const id of ['sunchaser', 'tidewinder', 'nightheron']) {
    const r = await look(id);
    check(r.earned && !r.vid, `${id}: earn progress, no video button (${r.vid})`);
  }
  await page.screenshot({ path: `build/qa/earned-car-${w}x${h}.png` });
  check(errors.length === 0, `no page errors (${errors.length}) ${errors.slice(0, 2).join(' | ')}`);
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
