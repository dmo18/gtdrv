// Gameplay HUD overlap sweep (overnight campaign, Agent 4): the built game at
// six phone sizes, without and with display cutouts (32 px insets left and
// right), in busy moments: the new-game cold open with its SKIP, and driving
// with points earned, several notifications, low fuel, an objective and the
// full HUD, the hard mode's health meter and left-handed controls. Every visible HUD box (a control, or anything drawn with a
// background: the points pill, the fuel gauge, toasts, the minimap) is checked
// against every other: two that share screen space fail, and so does a box
// that leaves the screen or a control under 40 px. Writes
// build/hud-sweep/<size>-<inset>-<moment>.jpg and report.json (failures with
// both boxes named); scripts/ui-sweep-sheet.py makes contact sheets from it.
// Usage: node scripts/hud-sweep.mjs [--sizes 740x360] [--insets 0,32]
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { buildGame, serve } from './build.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const sizes = arg('--sizes', '568x320,640x360,740x360,844x390,915x412,960x432').split(',').map((s) => s.split('x').map(Number));
const insets = arg('--insets', '0,32').split(',').map(Number);
const out = 'build/hud-sweep';
const MIN_TARGET = 40;
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
await buildGame();
const server = await serve(0);
const port = server.address().port;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const report = { sizes: sizes.map(([w, h]) => `${w}x${h}`), insets, views: [], checks: [], fails: [] };
const check = (ok, label, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail && !ok ? ': ' + detail : ''}`);
  report.checks.push({ ok: !!ok, label, detail: ok ? '' : detail });
  if (!ok) report.fails.push(label + (detail ? ': ' + detail : ''));
};

// In the page: every visible HUD box and the pairs that share space.
function boxes({ min }) {
  const W = innerWidth, H = innerHeight;
  const shown = (e) => {
    for (let p = e; p && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false;
    }
    return true;
  };
  const isCtl = (e) => e.matches('button, [role=button], a[href], .rw-btn') && getComputedStyle(e).pointerEvents !== 'none'; // a display (the ammo panel) takes no taps
  const painted = (cs) => {
    const m = /rgba?\(([^)]+)\)/.exec(cs.backgroundColor);
    const a = m ? (m[1].split(',')[3] === undefined ? 1 : Number(m[1].split(',')[3])) : 0;
    return a > 0.15 || cs.backgroundImage !== 'none';
  };
  const name = (e) => (e.dataset.role || e.getAttribute('aria-label') || (e.textContent || '').trim() || e.className || e.tagName).toString().replace(/\s+/g, ' ').trim().slice(0, 40);
  const list = [];
  for (const e of document.querySelectorAll('body *')) {
    if (e.closest('#boot, .rw-menu, svg') || e.tagName === 'SCRIPT' || e.tagName === 'STYLE') continue;
    const r = e.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.width * r.height > W * H * 0.35) continue;
    const cs = getComputedStyle(e);
    const ctl = isCtl(e);
    if (!ctl && !painted(cs) && e.tagName !== 'CANVAS') continue;
    if (!shown(e)) continue;
    list.push({ e, r, ctl, n: name(e) });
  }
  // A box inside a control or inside another box belongs to it (the pill's label is part of the pill).
  const top = list.filter((a) => !list.some((b) => b !== a && b.e.contains(a.e)));
  const res = { boxes: top.length, overlap: [], off: [], small: [] };
  for (let i = 0; i < top.length; i++) {
    const a = top[i];
    if (a.r.left < -1 || a.r.top < -1 || a.r.right > W + 1 || a.r.bottom > H + 1) res.off.push(a.n);
    if (a.ctl && Math.min(a.r.width, a.r.height) < min) res.small.push(a.n + ` (${Math.round(a.r.width)}x${Math.round(a.r.height)})`);
    for (let j = i + 1; j < top.length; j++) {
      const b = top[j];
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (w > 2 && h > 2) res.overlap.push(`${a.n}${a.ctl ? ' [control]' : ''} / ${b.n}${b.ctl ? ' [control]' : ''} (${Math.round(w)}x${Math.round(h)})`);
    }
  }
  return res;
}

async function shoot(page, size, inset, moment) {
  const file = `${size}-i${inset}-${moment}.jpg`;
  await page.screenshot({ path: `${out}/${file}`, type: 'jpeg', quality: 76, animations: 'disabled' });
  const b = await page.evaluate(boxes, { min: MIN_TARGET });
  report.views.push({ size, inset, id: `i${inset}-${moment}`, file, ...b, inaccessible: b.off, clipped: [] });
  const tag = `${size} inset ${inset} ${moment}`;
  check(b.overlap.length === 0, `${tag}: no HUD boxes share space`, b.overlap.join('; '));
  check(b.off.length === 0, `${tag}: every HUD box on screen`, b.off.join('; '));
  check(b.small.length === 0, `${tag}: controls at least ${MIN_TARGET} px`, b.small.join('; '));
}

const setInset = (page, px) => page.evaluate((p) => {
  const s = document.documentElement.style;
  s.setProperty('--rw-test-sl', p + 'px'); s.setProperty('--rw-test-sr', p + 'px');
  window.dispatchEvent(new Event('resize'));
}, px);

// The busy street: moving, points earned, four notifications of different kinds, low fuel, an objective.
const busy = () => {
  const g = window.__rw, v = g.player.vehicle, h = g.hud;
  if (v) { v.speed = 18; }
  if (g.progress.fuel) g.progress.fuel.level *= 0.08;
  if (g.score && g.score.add) { g.score.add(250, 'Near miss', g.player.x, g.player.z); g.score.add(1200, 'Big air', g.player.x, g.player.z); }
  h.toast('Fuel 8 percent. Refill in the pause menu (Fuel).', 6, 'warn');
  h.toast('New record: Pine Tree Dr speed trap', 6, 'info');
  h.toast('Stage 2 of 3: drive to Lummus Landing on Ocean Drive', 6, 'objective');
  h.toast('Drag the wheel to steer. Other ways in Settings.', 6);
  if (h.flowPop) h.flowPop('wave', true);
  if (h.setObjective) h.setObjective(true, 0.6, '0.4 mi');
  return true;
};

try {
  for (const [w, h] of sizes) {
    const size = `${w}x${h}`;
    for (const inset of insets) {
      // The cold open of a new game: SKIP, the first hint, the points pill and fuel gauge.
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      page.setDefaultTimeout(120000);
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      await page.goto(`http://127.0.0.1:${port}/`);
      await page.waitForFunction(() => { const p = document.getElementById('play'); return p && !p.disabled; }, null, { timeout: 120000 });
      await setInset(page, inset);
      await page.click('#play');
      await page.waitForFunction(() => window.__rw && window.__rw.player && window.__rw.player.vehicle, null, { timeout: 60000 });
      const skip = await page.waitForFunction(() => { const s = document.querySelector('.rw-story-skip:not(.rw-story-off), .rw-reel-skip'); return !!s && s.getBoundingClientRect().width > 0 && getComputedStyle(s).visibility !== 'hidden'; }, null, { timeout: 30000 }).then(() => true, () => false);
      check(skip, `${size} inset ${inset}: the cold open shows SKIP`);
      await page.waitForTimeout(1200);
      await shoot(page, size, inset, 'coldopen');
      await page.evaluate(busy);
      await page.waitForTimeout(900);
      await shoot(page, size, inset, 'coldopen-busy');
      check(errors.length === 0, `${size} inset ${inset}: no page errors (cold open)`, errors.slice(0, 2).join(' | '));
      await ctx.close();

      // Free driving (no story), minimal and full HUD.
      const c2 = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
      const p2 = await c2.newPage();
      p2.setDefaultTimeout(120000);
      const err2 = [];
      p2.on('pageerror', (e) => err2.push(String(e)));
      await p2.goto(`http://127.0.0.1:${port}/?autostart`);
      await p2.waitForFunction(() => window.__rw && window.__rw.loop.running && window.__rw.player.vehicle, null, { timeout: 120000 });
      await setInset(p2, inset);
      await p2.waitForTimeout(1000);
      await p2.evaluate(busy);
      await p2.waitForTimeout(900);
      await shoot(p2, size, inset, 'drive-busy');
      await p2.evaluate(() => { const g = window.__rw; g.touch.setHudMode('full'); g.hud.setHudMode('full'); });
      await p2.waitForTimeout(600);
      await shoot(p2, size, inset, 'drive-busy-full');
      // Hard mode (Settings > Game): the health meter joins the speed panel and pushes the boost bar down.
      await p2.evaluate(() => { const g = window.__rw; g.progress.settings.mortal = true; g.touch.setHudMode('minimal'); g.hud.setHudMode('minimal'); });
      await p2.waitForTimeout(600);
      await shoot(p2, size, inset, 'drive-hard');
      // Left-handed (Settings > Controls): the controls mirror.
      await p2.evaluate(() => { const g = window.__rw; g.progress.settings.mortal = false; g.touch.setLeftHanded(true); });
      await p2.waitForTimeout(600);
      await shoot(p2, size, inset, 'drive-lefty');
      check(err2.length === 0, `${size} inset ${inset}: no page errors (driving)`, err2.slice(0, 2).join(' | '));
      await c2.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}
report.summary = { views: report.views.length, checks: report.checks.length, failed: report.fails.length };
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 1));
console.log(`${report.summary.views} views, ${report.summary.checks} checks, ${report.summary.failed} failed`);
process.exit(report.fails.length ? 1 : 0);
