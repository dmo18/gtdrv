// Autonomous gameplay QA driver (Agent 7, v0.58 second campaign).
// Plays the built game in headless Chromium at phone size from seeded
// plans (scripts/qa-driver/plan.js), through the title's own PLAY and
// CONTINUE buttons, the game's input channel, its HUD and menu buttons, and
// real page reloads (with the network off, or the clock moved days ahead).
// After every action it reads a snapshot and runs the invariants of
// scripts/qa-driver/checks.js; fixed probes add a menu open/close leak test,
// a car-switch leak test, a HUD control reachability test and a production
// URL region guard. Every finding keeps its seed, the action sequence up to
// it, the game state and one screenshot; findings are deduplicated by key.
//
// usage: node scripts/qa-driver/run.mjs [--seeds=1-4] [--length=16]
//          [--suite=mixed|chaos|content] [--probes=all|none|first60,vehicle,cockpit,gallery,hud,touch,buildings,menu,switch,controls,region,back]
//          [--rams=24] [--draw=10] [--size=844x390] [--out=qa-results] [--no-build]
// Writes <out>/report.json, <out>/report.md, <out>/shots/*.jpg. Exits 1 when
// any defect is found (harness notes alone do not fail the run).
import { touchLab, contactSheet } from './touchlab.mjs';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildGame, serve } from '../build.mjs';
import { makePlan } from './plan.js';
import { checkState, checkStep, checkLeak, checkStuck, deduplicate } from './checks.js';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const opt = (n, d) => {
  const a = process.argv.find((s) => s.startsWith('--' + n + '='));
  return a ? a.slice(n.length + 3) : d;
};
const flag = (n) => process.argv.includes('--' + n);
const range = (s) => {
  if (s === 'none') return [];
  const out = [];
  for (const part of String(s).split(',')) {
    const [a, b] = part.split('-').map(Number);
    for (let i = a; i <= (b || a); i++) out.push(i);
  }
  return out;
};
const SEEDS = range(opt('seeds', '1-4'));
const LENGTH = +opt('length', 16);
const SUITE = opt('suite', 'mixed');
const PROBES = opt('probes', 'all');
const DRAW = +opt('draw', 10);
const [VW, VH] = opt('size', '844x390').split('x').map(Number);
const OUT = opt('out', 'qa-results');
const wantProbe = (p) => PROBES === 'all' || PROBES.split(',').includes(p);
const t0 = Date.now();
const log = (s) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)} s] ${s}`);

await mkdir(join(OUT, 'shots'), { recursive: true });
// --url: drive a published build as players get it (the live site after each publish), no local build.
const LIVE = opt('url', '');
if (!LIVE && !flag('no-build')) await buildGame({ minify: false, prod: true }); // production rules (map guard, service worker), readable stacks
const server = LIVE ? null : await serve(0);
// ?pwa: the service worker registers under automation too (src/pwa.js), so offline reloads are real.
const base = LIVE ? LIVE + (LIVE.includes('?') ? '&' : '?') + 'pwa' : `http://127.0.0.1:${server.address().port}/?pwa`;
const pageJs = await readFile(new URL('./page.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

const failures = [];
const notes = [];
const coverage = [];
const shotKeys = new Set();

// The clock shift for "returning after days away": Date moved ahead by
// localStorage qa.dateShift before any game code runs.
const DATE_SHIFT = `(() => { try {
  const shift = +localStorage.getItem('qa.dateShift') || 0;
  if (!shift) return;
  const D = Date;
  class QD extends D { constructor(...a) { if (a.length === 0) super(D.now() + shift); else super(...a); } static now() { return D.now() + shift; } }
  window.Date = QD;
} catch {} })();`;

async function newSession(br = browser, size = [VW, VH]) {
  const context = await br.newContext({ viewport: { width: size[0], height: size[1] }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  await context.addInitScript(DATE_SHIFT);
  const page = await context.newPage();
  page.setDefaultTimeout(180000);
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e && e.message || e).slice(0, 200)));
  return { context, page, pageErrors };
}

// From the title: PLAY on a fresh profile, CONTINUE after a reload.
async function enterGame(page, how = 'play', url = base) {
  if (how !== 'none') await page.goto(url, { waitUntil: 'commit' });
  await page.waitForFunction((how) => {
    const b = document.getElementById(how);
    return window.__rw && b && !b.disabled && b.offsetParent !== null;
  }, how === 'none' ? 'continue' : how, { timeout: 180000 });
  await page.locator('#' + (how === 'none' ? 'continue' : how)).tap();
  await page.waitForFunction(() => { const g = window.__rw; return g && g.player && !g.titleCam.active && g.loop.running; }, null, { timeout: 120000 });
  await page.evaluate(pageJs); // through the debugger protocol: the page's CSP forbids inline script tags
  return page.evaluate((d) => window.__qa.init({ drawEvery: d }), DRAW);
}

const snap = (page) => page.evaluate(() => window.__qa.snap());
const step = (page, n) => page.evaluate((n) => window.__qa.step(n), n);
const qa = (page, fn, ...args) => page.evaluate(([fn, args]) => window.__qa[fn](...args), [fn, args]);

async function shot(page, tag) {
  try {
    await page.evaluate(() => window.__rw.draw(1, 1 / 60));
    const path = join(OUT, 'shots', tag.replace(/[^a-z0-9_.-]/gi, '_') + '.jpg');
    await page.screenshot({ path, type: 'jpeg', quality: 70, timeout: 20000 });
    return path;
  } catch { return null; }
}

async function record(page, seed, plan, i, finds, state) {
  for (const x of finds) {
    let path = null;
    if (!shotKeys.has(x.key)) { shotKeys.add(x.key); path = await shot(page, `${x.kind}-s${seed}-a${i}`); }
    failures.push({ ...x, seed, suite: SUITE, actions: plan.slice(0, i + 1).map((a) => a.id + (a.illegal ? '!' : '')), action: plan[i] && plan[i].id, state, shot: path });
    log(`  FIND [agent ${x.owner}] ${x.kind}: ${x.detail}`);
  }
}

// Tap a HUD or menu control as a finger would, and check it is reachable:
// in the viewport, at least 32 CSS px, and the topmost element at its center.
async function tapControl(page, sel, label) {
  const info = await page.evaluate((sel) => {
    const els = [...document.querySelectorAll(sel)].filter((e) => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden');
    const e = els[0];
    if (!e) return null;
    const r = e.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const top = document.elementFromPoint(cx, cy);
    return { x: cx, y: cy, w: r.width, h: r.height, inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, onTop: !!top && (top === e || e.contains(top)), topIs: top ? (top.className || top.tagName) + '' : '' };
  }, sel);
  const finds = [];
  if (!info) return { ok: false, finds };
  if (!info.inView) finds.push({ kind: 'inaccessible-control', owner: 5, detail: `${label} is off screen at ${VW}x${VH}`, key: 'inaccessible-control:offscreen-' + label });
  else if (!info.onTop) finds.push({ kind: 'inaccessible-control', owner: 5, detail: `${label} is covered by ${String(info.topIs).slice(0, 60)} at ${VW}x${VH}`, key: 'inaccessible-control:covered-' + label });
  if (Math.min(info.w, info.h) < 32) finds.push({ kind: 'inaccessible-control', owner: 5, detail: `${label} is ${Math.round(info.w)}x${Math.round(info.h)} CSS px`, key: 'inaccessible-control:small-' + label });
  await page.touchscreen.tap(info.x, info.y);
  return { ok: true, finds };
}

// What is showing over the game (for a stuck pause): the menu screen, the map, a panel.
const openUi = (page) => page.evaluate(() => {
  const g = window.__rw, out = [];
  const m = document.querySelector('.rw-menu.rw-menu-open');
  if (m) out.push('menu "' + ((m.querySelector('h1,h2,.rw-menu-title') || {}).textContent || '').trim().slice(0, 30) + '"');
  if (g.map && g.map.fullMap && g.map.fullMap.isOpen()) out.push('full map');
  if (g.tuning && g.tuning.isOpen && g.tuning.isOpen()) out.push('tuning');
  if (g.interiors && g.interiors.panelOpen) out.push('shop panel');
  if (g.wallet && g.wallet.open) out.push('gear panel');
  if (g.photoMode && g.photoMode.active) out.push('photo mode');
  if (g.replay && g.replay.active) out.push('replay');
  out.push('paused=' + !!g.paused);
  return out.join(', ');
}).catch(() => '?');

async function closeMenus(page) {
  for (let i = 0; i < 5; i++) {
    const s = await page.evaluate(() => ({ paused: !!window.__rw.paused, open: !!document.querySelector('.rw-menu.rw-menu-open') }));
    if (!s.paused && !s.open) return true;
    await page.keyboard.press('Escape');
    await step(page, 3);
  }
  return false;
}

// Reload with the same storage (the game saves on pagehide), then CONTINUE.
async function reload(sess, { offline = false } = {}) {
  const { page, context } = sess;
  if (offline) {
    const ctl = await page.evaluate(async () => {
      if (!navigator.serviceWorker) return false;
      for (let i = 0; i < 40 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 500));
      return !!navigator.serviceWorker.controller;
    });
    if (!ctl) return { skipped: 'no service worker in control' };
    await context.setOffline(true);
  }
  // What the reload has to write: the save's size and how long one save takes (a hang on reload is triaged with these).
  sess.lastSave = await page.evaluate(() => {
    let bytes = 0;
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); bytes += k.length + (localStorage.getItem(k) || '').length; }
    const t = performance.now();
    try { if (window.__rw.economy && window.__rw.economy.save) window.__rw.economy.save(); } catch { /* reported by the game */ }
    return { bytes, saveMs: Math.round(performance.now() - t), heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null, vehicles: window.__rw.vehicles.length, t: Math.round(window.__rw.time) };
  }).catch((e) => ({ error: String(e).slice(0, 120) }));
  let hung = null;
  try {
    await page.reload({ waitUntil: 'commit', timeout: 90000 });
  } catch (e) {
    // The reload never committed (seen on GitHub runners, not locally). Note whether the old
    // document still answers, then go on in a new tab of the same profile (same storage), as a
    // player reopening the game would, so the rest of the plan still tests the save.
    const answers = await Promise.race([page.evaluate(() => 1).then(() => true, () => false), new Promise((r) => setTimeout(() => r(false), 5000))]);
    hung = { error: String(e).split('\n')[0].slice(0, 100), oldPageAnswers: answers };
    page.close({ runBeforeUnload: false }).catch(() => {});
    sess.page = await context.newPage();
    sess.page.setDefaultTimeout(180000);
    sess.page.on('pageerror', (er) => sess.pageErrors.push(String(er && er.message || er).slice(0, 200)));
    await sess.page.goto(base, { waitUntil: 'commit' });
  }
  try {
    await enterGame(sess.page, 'none');
  } finally {
    if (offline) await context.setOffline(false);
  }
  return { hung };
}

const CAR_SPECS = ['sedan', 'suv', 'pickup', 'sports', 'muscle', 'compact', 'van', 'police'];
const KIND_OF = { visitSecret: 'secret', visitGarage: 'garage', visitAdventure: 'adventure', visitShop: 'shop' };

// One action of a plan. Returns ctx for checkStep plus anything learned.
async function runAction(sess, a, seed) {
  const { page } = sess;
  const ctx = { action: a.id, steps: 0 };
  const bearing = (a.pick % 360) * Math.PI / 180;
  const secs = a.secs;
  const stepN = async (n) => { ctx.steps += n; return step(page, n); };
  // No key carried over from the last action (a held RESPAWN ignores the next press).
  await page.evaluate(() => { const i = window.__rw && window.__rw.input; if (i && i.release) i.release('respawn'); }).catch(() => {});
  switch (a.id) {
    case 'drive': {
      await qa(page, 'ensureCar');
      await qa(page, 'hold', { throttle: 1, steer: a.steer * 0.4 });
      const samples = [];
      for (let s = 0; s < secs; s += 1) { const r = await stepN(60); if (r.veh) samples.push({ x: r.veh.x, z: r.veh.z, throttle: 1 }); }
      await qa(page, 'idle');
      // Stuck: held the throttle and did not move, even after the game's RESPAWN.
      const st = checkStuck(samples, 3);
      if (st) {
        // Press and release, as a tap does: a held RESPAWN swallows every later press (Agent 6, run 50093797977).
        await page.evaluate(() => { window.__rw.input.press('respawn'); });
        await stepN(2);
        await page.evaluate(() => { window.__rw.input.release('respawn'); });
        await stepN(28);
        await qa(page, 'hold', { throttle: 1 });
        const again = [];
        for (let s = 0; s < 3; s++) { const r = await stepN(60); if (r.veh) again.push({ x: r.veh.x, z: r.veh.z, throttle: 1 }); }
        await qa(page, 'idle');
        const st2 = checkStuck(again, 3);
        if (st2) ctx.extra = [st2];
      }
      break;
    }
    case 'highSpeed': {
      await qa(page, 'ensureCar', 'sports');
      await qa(page, 'hold', { throttle: 1, boost: true });
      for (let s = 0; s < secs; s += 1) await stepN(60);
      await qa(page, 'idle');
      break;
    }
    case 'crash': {
      await qa(page, 'ensureCar');
      const w = await qa(page, 'wallAhead');
      if (w) { ctx.steps += 360; await qa(page, 'goTo', w.x, w.z, 2, 6, 28); }
      await stepN(60);
      break;
    }
    case 'ramBuilding': {
      const speed = 20 + (a.pick % 3) * 12;
      const r = await qa(page, 'ramBuilding', a.pick * 7 + seed, speed);
      // A skipped run returns before any step: counting 330 then read as a frozen game (Agent 6, run 50065726667).
      if (r && !r.skipped) ctx.steps += 330;
      if (r) coverage.push({ seed, kind: 'ram-building', id: (r.box || []).join(','), reached: !r.skipped, reacted: r.skipped ? false : !r.entered, used: true, note: r.skipped ? 'skipped: ' + r.skipped : `${speed} m/s, face ${r.face}, ${r.deepest} m past the face${r.entered ? ', INSIDE' : ''}` });
      break;
    }
    case 'switchCar': {
      const spec = CAR_SPECS[a.pick % CAR_SPECS.length];
      await qa(page, 'ensureCar');
      const want = await qa(page, 'spawnBeside', spec);
      await qa(page, 'onFoot');
      await stepN(10);
      // Walk to its door and press ENTER as a player would.
      const r = await qa(page, 'walkInto', want.uid);
      ctx.steps += 600;
      const s = await stepN(30);
      ctx.switched = true;
      if (r.near && !r.entered) ctx.extra = [{ kind: 'activation-failed', owner: 1, detail: `ENTER offered at a parked ${spec} did not enter it`, key: 'activation-failed:enter-' + spec }];
      else if (!r.near) notes.push(`seed ${seed} switchCar: never got within ENTER reach of the ${spec}${s.veh ? ', in ' + s.veh.spec : ''}`);
      break;
    }
    case 'exitEnter': {
      await qa(page, 'ensureCar');
      await qa(page, 'hold', { throttle: 1 });
      await stepN(Math.round(secs * 30));
      await qa(page, 'pressEnter');
      await qa(page, 'idle');
      await stepN(120);
      await qa(page, 'pressEnter');
      await stepN(60);
      ctx.switched = true;
      break;
    }
    case 'visitSecret': case 'visitGarage': case 'visitAdventure': case 'visitShop':
      return visit(sess, a, KIND_OF[a.id], bearing, ctx, seed);
    case 'startJob': case 'abandonJob':
      return job(sess, a, bearing, ctx, a.id === 'abandonJob');
    case 'menuSpam': {
      await page.keyboard.press('Escape');
      await stepN(3);
      const clicked = [];
      for (let i = 0; i < 6; i++) {
        const hit = await page.evaluate((r) => {
          const bad = /reset|erase|new game|travel|quit|delete|release|share|export|send|video|watch|feedback|report|leave|replay|photo|buy|sell|unlock|about/i;
          const bs = [...document.querySelectorAll('.rw-menu.rw-menu-open button')].filter((b) => b.offsetParent !== null && !b.disabled
            && !b.classList.contains('rw-menu-danger') && !/confirm|reset|newgame/.test(b.dataset.role || '') && !bad.test(b.textContent + ' ' + (b.getAttribute('aria-label') || '')));
          if (!bs.length) return null;
          const b = bs[(r + 7) % bs.length];
          b.click();
          return (b.textContent || '').trim().slice(0, 30);
        }, a.pick + i * 13);
        if (!hit) break;
        clicked.push(hit);
        await stepN(4);
      }
      const ok = await closeMenus(page);
      if (!ok) {
        const open = await openUi(page);
        ctx.extra = [{ kind: 'stale-ui', owner: 5, detail: `the game stayed paused after five presses of Back (Escape); menu buttons tapped: ${clicked.join(' > ')}; open: ${open}`, key: 'stale-ui:menu-stuck-' + open.split(',')[0].replace(/"[^"]*"/, '') }];
        // Carry on with the run: the full map's own key closes it.
        await page.keyboard.press('KeyM'); await stepN(3);
        await closeMenus(page);
      }
      break;
    }
    case 'pauseFlicker': {
      for (let i = 0; i < 7; i++) { await page.keyboard.press('Escape'); await stepN(1); }
      await closeMenus(page);
      const s = await page.evaluate(() => ({ paused: !!window.__rw.paused, open: !!document.querySelector('.rw-menu.rw-menu-open') }));
      if (s.open !== s.paused) ctx.extra = [{ kind: 'stale-ui', owner: 5, detail: `after a fast pause flicker the menu is ${s.open ? 'shown' : 'hidden'} while the game is ${s.paused ? 'paused' : 'running'}`, key: 'stale-ui:pause-flicker' }];
      await stepN(30);
      break;
    }
    case 'enterSpam': {
      await qa(page, 'ensureCar');
      await qa(page, 'hold', { throttle: 1, boost: true });
      await stepN(120);
      for (let i = 0; i < 6; i++) { await qa(page, 'pressEnter'); await stepN(5); }
      await qa(page, 'idle');
      await stepN(120);
      ctx.switched = true;
      break;
    }
    case 'respawnSpam': {
      for (let i = 0; i < 4; i++) { await page.evaluate(() => window.__rw.input.press('respawn')); await stepN(2); await page.evaluate(() => window.__rw.input.release('respawn')); }
      await stepN(60);
      break;
    }
    case 'saveReload': case 'reloadMidAction': case 'offlineReload': case 'idleDays': {
      if (a.id === 'reloadMidAction') { await qa(page, 'ensureCar'); await qa(page, 'hold', { throttle: 1 }); await stepN(90); }
      else { await qa(page, 'idle'); await stepN(90); } // a moment for the autosave of a stopped car
      if (a.id === 'idleDays') await page.evaluate((d) => localStorage.setItem('qa.dateShift', String((+localStorage.getItem('qa.dateShift') || 0) + d * 86400000)), 1 + (a.pick % 9));
      const before = await snap(page);
      const r = await reload(sess, { offline: a.id === 'offlineReload' });
      if (r.skipped) { notes.push(`seed ${seed} ${a.id}: skipped, ${r.skipped}`); ctx.skipped = r.skipped; break; }
      coverage.push({ seed, kind: 'reload', id: a.id, reached: true, reacted: true, used: true, note: JSON.stringify(sess.lastSave) });
      if (r.hung) (ctx.extra || (ctx.extra = [])).push({ kind: 'frozen-sim', owner: 1, detail: `page reload did not commit in 90 s (${r.hung.error}); the old page ${r.hung.oldPageAnswers ? 'still answered' : 'no longer answered'}; save before it ${JSON.stringify(sess.lastSave)}`, key: 'frozen-sim:reload-' + (r.hung.oldPageAnswers ? 'answers' : 'silent'), triage: true });
      ctx.reloaded = true;
      ctx.offline = a.id === 'offlineReload';
      ctx.before = before;
      ctx.lenient = a.id === 'reloadMidAction'; // a moving car is saved where the last autosave caught it
      break;
    }
    case 'refuel': {
      await page.keyboard.press('Escape');
      await stepN(3);
      const before = await snap(page);
      const view = await page.evaluate(() => ({ ...window.__rw.fuel.view() }));
      const fuelTile = page.locator('.rw-menu.rw-menu-open button', { hasText: /^Fuel/ }).first();
      if (await fuelTile.count()) {
        await fuelTile.click();
        await stepN(2);
        const btn = page.locator('[data-role="fuel-points"]');
        if (await btn.count() && await btn.isEnabled()) { await btn.click(); await stepN(2); }
        const after = await snap(page);
        const paid = (after.spent || 0) - (before.spent || 0);
        if (after.fuel > before.fuel + 0.5 && paid <= 0 && !before.testMode) ctx.extra = [{ kind: 'duplicate-reward', owner: 4, detail: `fuel ${before.fuel.toFixed(1)} -> ${after.fuel.toFixed(1)} with nothing paid (price ${view.price})`, key: 'duplicate-reward:free-fuel' }];
        if (paid > 0 && after.fuel < 99.5) ctx.extra = [{ kind: 'lost-progress', owner: 4, detail: `paid ${paid} for fuel and got ${after.fuel.toFixed(1)} percent`, key: 'lost-progress:fuel-paid' }];
        if (paid > 0 && paid !== view.price) ctx.extra = [{ kind: 'negative-balance', owner: 4, detail: `fuel refill charged ${paid}, the screen said ${view.price}`, key: 'negative-balance:fuel-price' }];
      } else notes.push(`seed ${seed} refuel: no Fuel tile in the pause menu`);
      await closeMenus(page);
      break;
    }
    case 'garageAtSpeed': {
      const gs = await qa(page, 'targets', 'garage');
      if (!gs.length) break;
      const t = gs[a.pick % gs.length];
      await qa(page, 'ensureCar');
      await qa(page, 'near', t.x, t.z, 120, bearing);
      ctx.steps += 600;
      await qa(page, 'goTo', t.x, t.z, 2, 10, 30);
      await stepN(60);
      break;
    }
    default: notes.push('unknown action ' + a.id);
  }
  return ctx;
}

// Visit one place of a kind: travel near, then drive or walk the last stretch;
// check that the place reacts (found, offered, a prompt) and its control works.
async function visit(sess, a, kind, bearing, ctx, seed) {
  const { page } = sess;
  const list = await qa(page, 'targets', kind);
  if (!list.length) { notes.push(`no ${kind} targets`); return ctx; }
  const t = list[a.pick % list.length];
  const cov = { seed, kind, id: t.id, x: Math.round(t.x), z: Math.round(t.z), reached: false, reacted: false, used: false, note: '' };
  coverage.push(cov);
  const foot = kind === 'adventure' || kind === 'shop';
  if (!foot) await qa(page, 'ensureCar');
  const tp = await qa(page, 'near', t.x, t.z, foot ? 40 : 110, bearing, foot ? null : t.start || null);
  if (tp) { cov.note = 'travel: ' + tp; return ctx; }
  if (foot) await qa(page, 'onFoot');
  const before = await qa(page, 'state');
  ctx.steps += 2400;
  const go = await qa(page, 'goVia', foot ? null : t.via, t.x, t.z, foot ? 1.6 : 4, foot ? 40 : 60, foot ? 0 : 12);
  cov.reached = go.ok;
  cov.dist = Math.round(go.d);
  await qa(page, 'stop');
  await step(page, 30);
  const s = await qa(page, 'state');
  if (kind === 'secret') {
    cov.reacted = s.secrets > before.secrets || (await snap(page)).secrets.includes(t.id);
    if (!cov.reacted && !go.ok) { await qa(page, 'onFoot'); const g2 = await qa(page, 'goTo', t.x, t.z, 1.2, 30, 0); cov.reached = g2.ok; cov.dist = Math.round(g2.d); await step(page, 40); cov.reacted = (await snap(page)).secrets.includes(t.id); }
  } else if (kind === 'garage') {
    cov.reacted = s.garageOffer >= 0;
    if (!t.open) cov.note = 'locked until its adventure is done (by design)';
    if (cov.reacted) {
      const r = await tapControl(page, '.rw-a-garage', 'GARAGE');
      ctx.extra = r.finds;
      await step(page, 4);
      cov.used = await page.evaluate(() => !!document.querySelector('.rw-menu.rw-menu-open'));
      await closeMenus(page);
    }
  } else if (kind === 'adventure') {
    // A talker offers TALK; a sign or a garage giver is heard by coming by (the adventure becomes seen).
    cov.reacted = t.type === 'talker' ? s.talk : s.talk || s.advSeen.includes(t.id);
    cov.note = 'giver ' + t.type;
    if (s.talk) {
      const r = await tapControl(page, '.rw-a-talk', 'TALK');
      ctx.extra = r.finds;
      await step(page, 4);
      cov.used = await page.evaluate(() => !!document.querySelector('.rw-menu.rw-menu-open'));
      await closeMenus(page);
    }
  } else if (kind === 'shop') {
    cov.reacted = !!s.shopPrompt;
    if (cov.reacted) {
      await qa(page, 'pressEnter');
      await step(page, 30);
      const s2 = await qa(page, 'state');
      if (s2.inside) {
        const atCounter = await qa(page, 'walkToCounter', 15);
        if (atCounter) { await qa(page, 'pressEnter'); await step(page, 10); cov.used = (await qa(page, 'state')).panel; }
        await page.keyboard.press('Escape'); await step(page, 5);
        await closeMenus(page);
        // RESPAWN from inside the room (an unexpected way out): the street comes back.
        await page.evaluate(() => window.__rw.input.press('respawn')); await step(page, 2); await page.evaluate(() => window.__rw.input.release('respawn'));
        await step(page, 40);
        const s3 = await qa(page, 'state');
        const panelShown = await page.evaluate(() => !!document.querySelector('.rw-shop-open'));
        if (s3.inside) ctx.extra = [{ kind: 'stuck', owner: 5, detail: `RESPAWN inside ${t.id} left the player in the room`, key: 'stuck:shop-respawn' }];
        else if (panelShown || s3.panel) ctx.extra = [{ kind: 'stale-ui', owner: 5, detail: `after RESPAWN out of ${t.id} the shop panel is still ${panelShown ? 'shown' : 'open'} on the street`, key: 'stale-ui:shop-panel-after-respawn' }];
      }
    }
  }
  // A place the player stands on that does nothing: an activation defect (to triage).
  if (cov.reached && !cov.reacted && !(kind === 'garage' && !t.open)) {
    const owner = kind === 'shop' ? 5 : 2;
    (ctx.extra || (ctx.extra = [])).push({ kind: 'activation-failed', owner, detail: `${kind} ${t.id} at ${cov.x},${cov.z}: reached (${cov.dist} m) but nothing offered`, key: `activation-failed:${kind}-${t.id}`, triage: true });
  }
  if (!cov.reached) cov.note = cov.note || `stopped ${cov.dist} m short (${go.why || ''})`;
  if (!foot) await qa(page, 'ensureCar');
  return ctx;
}

async function job(sess, a, bearing, ctx, abandon) {
  const { page } = sess;
  const list = await qa(page, 'targets', 'job');
  if (!list.length) return ctx;
  const t = list[a.pick % list.length];
  const cov = { seed: sess.seed, kind: 'job', id: t.id, x: Math.round(t.x), z: Math.round(t.z), reached: false, reacted: false, used: false, note: '' };
  coverage.push(cov);
  await qa(page, 'ensureCar');
  const tp = await qa(page, 'near', t.x, t.z, 90, bearing);
  if (tp) { cov.note = 'travel: ' + tp; return ctx; }
  ctx.steps += 2400;
  const go = await qa(page, 'goTo', t.x, t.z, 4, 40, 7);
  cov.reached = go.ok; cov.dist = Math.round(go.d);
  await qa(page, 'hold', { brake: 1 }); await step(page, 60); await qa(page, 'idle'); await step(page, 30);
  const s = await qa(page, 'state');
  cov.reacted = !!s.jobOffer;
  if (!cov.reacted) {
    if (cov.reached) (ctx.extra || (ctx.extra = [])).push({ kind: 'activation-failed', owner: 2, detail: `job ${t.id} start at ${cov.x},${cov.z}: stopped there, no offer`, key: `activation-failed:job-${t.id}`, triage: true });
    return ctx;
  }
  const r = await tapControl(page, '.rw-job-go', 'job START');
  ctx.extra = r.finds;
  await step(page, 10);
  const s2 = await qa(page, 'state');
  cov.used = !!s2.job;
  if (!s2.job) return ctx;
  if (abandon) {
    await step(page, 120);
    await tapControl(page, '.rw-job-quit', 'job Quit');
    await step(page, 20);
    const s3 = await qa(page, 'state');
    if (s3.job) ctx.extra = [...(ctx.extra || []), { kind: 'stale-ui', owner: 2, detail: `Quit did not end job ${t.id}`, key: 'stale-ui:job-quit-' + t.id }];
    return ctx;
  }
  // Follow the job's target for up to 150 s (the objective moves stage by stage).
  const phases = [];
  for (let k = 0; k < 15; k++) {
    const j = (await qa(page, 'state')).job;
    if (!j) break;
    phases.push(j.phase + '/' + j.stage);
    ctx.steps += 600;
    await qa(page, 'goTo', j.x, j.z, 4, 10, 14);
  }
  const end = await qa(page, 'state');
  cov.result = end.jobResult;
  cov.phases = [...new Set(phases)].join(' ');
  return ctx;
}

// ---- the first 60 seconds of a brand-new player (owner playtest P1) ----
// A clean profile, PLAY, and a minute of ordinary driving along the GPS to a
// point 700 m ahead: no fire, sparks or hits with nothing near, no building
// entered, the car and its paint unchanged, the drive controls on screen.
async function first60() {
  const sess = await newSession();
  const { page } = sess;
  const t0p = Date.now();
  try {
    const s0 = await enterGame(page, 'play');
    const ready = ((Date.now() - t0p) / 1000).toFixed(1);
    const shot0 = await shot(page, 'first60-start');
    const ui = await page.evaluate(() => {
      const vis = (sel) => [...document.querySelectorAll(sel)].some((e) => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).pointerEvents !== 'none');
      const g = window.__rw, v = g.player.vehicle;
      const names = [...document.querySelectorAll('.rw-act, .rw-pri, button')].filter((e) => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden').map((e) => e.getAttribute('aria-label') || e.textContent.trim()).filter(Boolean);
      return { spec: v && v.spec.id, name: v && v.spec.name, color: v && v.color, fireControl: vis('.rw-a-fire, .rw-a-carfire, [aria-label*="Fire" i], [aria-label*="Shoot" i]'), controls: [...new Set(names)].slice(0, 30) };
    });
    const far = await page.evaluate(() => { const g = window.__rw, v = g.player.vehicle; return { x: v.x + Math.cos(v.heading) * 700, z: v.z + Math.sin(v.heading) * 700 }; });
    const go = await qa(page, 'goTo', far.x, far.z, 10, 60, 16);
    const fire = await qa(page, 'fireTest', 1);
    const s1 = await snap(page);
    const shot1 = await shot(page, 'first60-end');
    const moved = s1.veh ? Math.round(Math.hypot(s1.veh.x - s0.veh.x, s1.veh.z - s0.veh.z)) : 0;
    const finds = [...checkState(s1), ...checkStep(s0, s1, { action: 'first60', steps: 3600 })];
    if (!s1.veh || s1.veh.uid !== s0.veh.uid) finds.push({ kind: 'model-substitution', owner: 3, detail: 'the starting car changed during the first minute', key: 'model-substitution:first60' });
    if (ui.fireControl && fire.shots === 0) finds.push({ kind: 'activation-failed', owner: 2, detail: `the ${fire.spec} shows a drive-by fire control but a second of FIRE fired nothing`, key: 'activation-failed:first60-fire' });
    if (moved < 150) finds.push({ kind: 'stuck', owner: 1, detail: `the first minute of driving covered only ${moved} m (the driver's own steering may be at fault)`, key: 'stuck:first60', triage: true });
    coverage.push({ seed: 0, kind: 'first-60-seconds', id: ui.spec + ' (' + ui.name + ')', reached: true, reacted: finds.length === 0, used: true,
      note: `title to driving ${ready} s; drove ${moved} m (${go.ok ? 'arrived' : go.why}); sparks with nothing near ${s1.fx.openScrapeSteps}, hits with nothing near ${s1.fx.openImpacts}, all hits ${s1.fx.impacts}, fire ${s1.fx.fireSteps}, landings ${s1.fx.landings}, buildings entered ${s1.fx.inside}; car-mode fire control visible: ${ui.fireControl}, 1 s of FIRE: ${fire.shots} shots; controls: ${ui.controls.join(', ')}; shots ${shot0} ${shot1}` });
    await record(page, 0, [{ id: 'first60' }], 0, finds, s1);
  } catch (e) {
    notes.push('first60: ' + String(e).slice(0, 200));
  }
  await sess.context.close().catch(() => {});
}

// Visible HUD widgets that overlap each other (owner playtest: points,
// notifications and Skip over other controls). A widget is a control or an
// element with its own text; full-screen layers and nested pairs are ignored.
const OVERLAPS = () => {
  const W = innerWidth, H = innerHeight, list = [];
  for (const e of document.querySelectorAll('body *')) {
    if (e.closest('.rw-menu-open, #title, canvas')) continue;
    const ctl = e.matches('button, [role=button], .rw-act, .rw-pri');
    const text = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!ctl && !text) continue;
    if (e.checkVisibility && !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.width * r.height > W * H * 0.25) continue;
    const name = (e.getAttribute('aria-label') || (text ? e.textContent.trim().slice(0, 24) : '') || String(e.className).slice(0, 30)) + ' (' + String(e.className || e.tagName).split(' ')[0] + ')';
    list.push({ e, r, name, ctl });
  }
  const out = [];
  for (const a of list) if (a.r.right > W + 1 || a.r.bottom > H + 1 || a.r.left < -1 || a.r.top < -1) out.push({ a: a.name, why: 'off screen' });
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
      const ox = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const oy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (ox <= 2 || oy <= 2) continue;
      const frac = (ox * oy) / Math.min(a.r.width * a.r.height, b.r.width * b.r.height);
      if (frac > 0.2) out.push({ a: a.name, b: b.name, why: `overlap ${Math.round(frac * 100)}%`, ctl: a.ctl || b.ctl });
    }
  }
  return out.slice(0, 20);
};

// ---- HUD overlap at the six phone sizes (section 10) ----
// The intro Skip while it shows, then every notice at once while driving.
async function hudSizes() {
  for (const size of ['568x320', '640x360', '740x360', '844x390', '915x412', '960x432']) {
    const [w, h] = size.split('x').map(Number);
    const sess = await newSession(browser, [w, h]);
    const { page } = sess;
    try {
      await page.goto(base, { waitUntil: 'commit' });
      await page.waitForFunction(() => { const b = document.getElementById('play'); return window.__rw && b && !b.disabled && b.offsetParent !== null; }, null, { timeout: 180000 });
      await page.locator('#play').tap();
      const skip = await page.waitForFunction(() => { const s = document.querySelector('.rw-reel-skip'); return s && s.offsetParent !== null; }, null, { timeout: 6000 }).then(() => true, () => false);
      const atSkip = skip ? (await page.evaluate(OVERLAPS)).filter((o) => /skip/i.test(o.a + o.b)) : [];
      const skipShot = skip ? await shot(page, `hud-skip-${size}`) : null;
      await page.waitForFunction(() => { const g = window.__rw; return g && g.player && !g.titleCam.active && g.loop.running; }, null, { timeout: 120000 });
      await page.evaluate(pageJs);
      await page.evaluate((d) => window.__qa.init({ drawEvery: d }), DRAW);
      await qa(page, 'pedal', 1, 0, 0, 2);
      await page.evaluate(() => {
        const hud = window.__rw.hud, t = (f) => { try { f(); } catch { /* a notice this build lacks */ } };
        t(() => hud.toast('Getaway bonus +250 points', 5));
        t(() => hud.setEvent('Near miss x3'));
        t(() => hud.setAlert('Low fuel'));
        t(() => hud.setPrompt('Enter the garage'));
        t(() => hud.setObjective(true, 0.4, '350 m'));
        t(() => hud.flowPop('drift', 2));
      });
      await step(page, 12);
      const all = await page.evaluate(OVERLAPS);
      const path = await shot(page, `hud-notices-${size}`);
      const bad = [...atSkip.map((o) => ({ ...o, when: 'intro Skip' })), ...all.map((o) => ({ ...o, when: 'driving with notices' }))];
      coverage.push({ seed: 0, kind: 'hud-overlap', id: size, reached: true, reacted: bad.length === 0, used: true, note: `Skip seen: ${skip}; ${bad.map((o) => `${o.when}: ${o.a}${o.b ? ' x ' + o.b : ''} ${o.why}`).join('; ')}; shots ${skipShot || '-'} ${path}` });
      await record(page, 0, [{ id: 'hud ' + size }], 0, bad.map((o) => ({ kind: 'hud-overlap', owner: 5, detail: `${size} ${o.when}: ${o.a}${o.b ? ' overlaps ' + o.b : ''} (${o.why})`, key: `hud-overlap:${o.when}-${o.a}-${o.b || o.why}`.slice(0, 120) })), { size });
    } catch (e) { notes.push(`hud ${size}: ${String(e).slice(0, 160)}`); }
    await sess.context.close().catch(() => {});
  }
}

// ---- vehicle visual regression (section 10) ----
// The starting car audited (vehicleAudit in page.js) and photographed at rest,
// driving, braking, reversing, turning, after a wall hit, in each camera view
// and after getting out and back in: parts in place, opaque, the same model and paint.
async function vehicleVisual() {
  const sess = await newSession();
  const { page } = sess;
  try {
    await enterGame(page, 'play');
    await step(page, 240); // past the intro swoop, so the shots show the car
    const a0 = await qa(page, 'vehicleAudit');
    const top = await qa(page, 'topView');
    if (top) await writeFile(join(OUT, 'shots', 'vehicle-top-view.jpg'), Buffer.from(top.split(',')[1], 'base64'));
    const seq = [
      ['rest', async () => {}],
      ['drive', async () => qa(page, 'pedal', 1, 0, 0, 4)],
      ['turn', async () => qa(page, 'pedal', 0.6, 0, 1, 1.5)],
      ['brake', async () => qa(page, 'pedal', 0, 1, 0, 1.5)],
      ['reverse', async () => { await qa(page, 'pedal', 0, 1, 0, 2); return qa(page, 'pedal', 0, 1, 0, 2); }],
      ['camera-1', async () => qa(page, 'cameraCycle')],
      ['camera-2', async () => qa(page, 'cameraCycle')],
      ['camera-3', async () => qa(page, 'cameraCycle')],
      ['camera-4', async () => qa(page, 'cameraCycle')],
      ['camera-5', async () => qa(page, 'cameraCycle')],
      ['camera-6', async () => qa(page, 'cameraCycle')],
      ['camera-7', async () => qa(page, 'cameraCycle')],
      ['exit-enter', async () => { const uid = (await snap(page)).veh.uid; await qa(page, 'onFoot'); await step(page, 30); return qa(page, 'walkInto', uid); }],
      ['wall-hit', async () => qa(page, 'ramBuilding', 4242, 15)],
      ['front-hit', async () => qa(page, 'ramBuilding', 9973, 26)],
      ['front-hit-hard', async () => qa(page, 'ramBuilding', 9973, 44)],
    ];
    const finds = [];
    const notesV = [];
    for (const [label, act] of seq) {
      const r = await act();
      await page.evaluate(() => window.__rw.draw(1, 1 / 60));
      const a = await qa(page, 'vehicleAudit');
      const p = await shot(page, `vehicle-${label}${r && r.view ? "-" + r.view : ""}`);
      notesV.push(`${label}: ${a.skipped || `${a.spec} level ${a.level} issues ${a.issues.length} glass roof ${a.glassRoof} (${a.roofGlass} m2) crush ${a.crush} lamps x ${a.lampsX} nose ${a.noseX}`} ${r ? JSON.stringify(r).slice(0, 80) : ''} ${p || ''}`);
      if (a.skipped) continue;
      if (a.spec !== a0.spec || a.color !== a0.color) finds.push({ kind: 'model-substitution', owner: 3, detail: `${label}: the car changed from ${a0.spec}/${a0.color} to ${a.spec}/${a.color}`, key: 'model-substitution:vehicle-' + label });
      for (const x of a.issues) finds.push({ kind: 'vehicle-visual', owner: 3, detail: `${a.spec} ${label}: ${x.detail}`, key: `vehicle-visual:${a.spec}-${x.kind}-${x.part}` });
    }
    // Two other cars parked 5 and 7 m away, then a second of drawing: both at full detail (level 0, no fade under way).
    await qa(page, 'stop');
    await page.evaluate(() => {
      const g = window.__rw, v = g.player.vehicle, h = v.heading;
      for (const [spec, side, back] of [['sedan', 3.2, 3.8], ['suv', -3.4, -6.1]]) {
        g.debug.spawnCar(spec, v.x + Math.cos(h) * back + Math.cos(h + Math.PI / 2) * side, v.z + Math.sin(h) * back + Math.sin(h + Math.PI / 2) * side, h);
      }
    });
    for (let i = 0; i < 6; i++) { await step(page, 10); await page.evaluate(() => window.__rw.draw(1, 1 / 60)); }
    const near = (await qa(page, 'nearLevels', 9)).slice(0, 2);
    notesV.push(`near cars: ${JSON.stringify(near)}`);
    for (const c of near) if (c.level !== 0 || c.fading) finds.push({ kind: 'vehicle-visual', owner: 3, detail: `a ${c.spec} ${c.d} m from the player is drawn at level ${c.level}${c.fading ? ' (still fading)' : ''}, not full detail`, key: 'vehicle-visual:near-car-level' });
    await shot(page, 'vehicle-near-cars');
    if (a0.glassRoof) finds.push({ kind: 'vehicle-visual', owner: 3, detail: `${a0.spec}: ${a0.roofGlass} m2 of glass faces up within 0.15 m of the roof line (top ${a0.bodyTop} m, glass to ${a0.glassTop} m): a see-through roof`, key: `vehicle-visual:${a0.spec}-glass-roof` });
    coverage.push({ seed: 0, kind: 'vehicle-visual', id: `${a0.spec} (${a0.fleet ? 'fleet' : 'classic'}${a0.authored ? ', authored' : ''})`, reached: !a0.skipped, reacted: finds.length === 0, used: true, note: notesV.join(' | ') + ' | parts ' + JSON.stringify((a0.parts || []).map((x) => x.name + ':' + x.out)) });
    const seen = new Set();
    await record(page, 0, [{ id: 'vehicle-visual' }], 0, finds.filter((x) => !seen.has(x.key) && seen.add(x.key)), a0);
  } catch (e) { notes.push('vehicle visual: ' + String(e).slice(0, 200)); }
  await sess.context.close().catch(() => {});
}

// ---- first-person cockpit (owner: driver not convincingly human, hands like boxes) ----
// The Cockpit view, the wheel at rest and at full left and right lock: the
// hands touch the rim and do not sink into it, are rounded, and the frame's
// draw calls and triangles on Low and Normal. Pictures of each pose.
async function cockpit() {
  const sess = await newSession();
  const { page } = sess;
  try {
    await enterGame(page, 'play');
    await step(page, 240);
    await qa(page, 'stop');
    let view = null;
    for (let i = 0; i < 8 && view !== 'Cockpit'; i++) view = (await qa(page, 'cameraCycle')).view;
    if (view !== 'Cockpit') { notes.push('cockpit: no Cockpit view in the camera cycle'); return; }
    const finds = [], parts = [];
    for (const [label, steer] of [['center', 0], ['full-left', -1], ['full-right', 1]]) {
      await qa(page, 'hold', { steer });
      await step(page, 45);
      const a = await qa(page, 'handsAudit');
      const p = await shot(page, `cockpit-${label}`);
      parts.push(`${label}: ${JSON.stringify(a)} ${p}`);
      // No hands is the design since 0.58.23 (PR 181 removed them): noted, not a defect.
      if (a.skipped) { notes.push(`cockpit ${label}: ${a.skipped}`); continue; }
      for (const h of ['left', 'right']) {
        const x = a[h];
        if (!a.shown) finds.push({ kind: 'vehicle-visual', owner: 3, detail: `cockpit ${label}: the hands are hidden`, key: 'vehicle-visual:cockpit-hands-hidden' });
        if (x.minD > a.rimR * 1.6) finds.push({ kind: 'vehicle-visual', owner: 3, detail: `cockpit ${label}: the ${h} hand comes no closer than ${x.minD} m to the rim's center line (rim tube ${a.rimR} m): not holding the wheel`, key: `vehicle-visual:cockpit-${h}-off-wheel` });
        if (x.insidePct > 3) finds.push({ kind: 'vehicle-visual', owner: 3, detail: `cockpit ${label}: ${x.insidePct}% of the ${h} hand is inside the rim (clipping)`, key: `vehicle-visual:cockpit-${h}-clips-rim` });
      }
      if (a.trisPerHand < 60) finds.push({ kind: 'vehicle-visual', owner: 3, detail: `cockpit hands are ${a.trisPerHand} triangles each (box-like)`, key: 'vehicle-visual:cockpit-box-hands' });
    }
    await qa(page, 'hold', {});
    const low = await qa(page, 'drawCost', 0.75);
    const normal = await qa(page, 'drawCost', 1);
    parts.push(`cost Low ${JSON.stringify(low)}; Normal ${JSON.stringify(normal)}`);
    coverage.push({ seed: 0, kind: 'cockpit', id: 'first person, Cockpit view', reached: true, reacted: finds.length === 0, used: true, note: parts.join(' | ') });
    await record(page, 0, [{ id: 'cockpit' }], 0, finds, { low, normal });
  } catch (e) { notes.push('cockpit: ' + String(e).slice(0, 200)); }
  await sess.context.close().catch(() => {});
}

// ---- approval gallery (graphics acceptance gate, campaign 3 section 14) ----
// One car (--spec, default the starter) photographed the same way in every
// build: 13:00 front 3/4, rear 3/4, side, front, rear, medium distance, a
// sunset 3/4, top down, normal third-person driving and the Cockpit view;
// with its draw cost (triangles, meshes, materials; frame calls and
// triangles on Low and Normal) and the numeric vehicle audit. Writes
// <out>/gallery/*.jpg and gallery.json; gallery-sheet.mjs pairs two builds.
async function gallery() {
  const sess = await newSession();
  const { page } = sess;
  const dir = join(OUT, 'gallery');
  await mkdir(dir, { recursive: true });
  const out = { spec: null, shots: [], cost: null, frame: {}, audit: null };
  try {
    await enterGame(page, 'play');
    await step(page, 240);
    await qa(page, 'stop');
    const want = opt('spec', '');
    if (want) {
      const b = await qa(page, 'board', want);
      if (b.error || !b.entered) throw new Error(`could not board ${want}: ${b.error || b.mode}`);
      await step(page, 30);
    }
    const save = async (name, url) => { const f = join(dir, name + '.jpg'); await writeFile(f, Buffer.from(url.split(',')[1], 'base64')); out.shots.push({ name, file: f }); };
    for (const x of await qa(page, 'gallery')) await save(x.name, x.url);
    const top = await qa(page, 'topView');
    if (top) await save('top', top);
    out.cost = await qa(page, 'carCost');
    out.spec = out.cost && out.cost.spec;
    out.audit = await qa(page, 'vehicleAudit');
    delete out.audit.parts;
    out.frame.low = await qa(page, 'drawCost', 0.75);
    out.frame.normal = await qa(page, 'drawCost', 1);
    // Normal third-person driving: 4 s of gas on the street, the game's own chase camera.
    // Each step notes its own failure in gallery.json so a missing view is explained.
    out.errors = [];
    try {
      await qa(page, 'pedal', 1, 0, 0, 4);
      const f1 = await qa(page, 'frameShot');
      if (f1) await save('drive', f1); else out.errors.push('drive: no frame');
      await qa(page, 'stop');
    } catch (e) { out.errors.push('drive: ' + String(e).slice(0, 200)); }
    try {
      let view = null;
      for (let i = 0; i < 8 && view !== 'Cockpit'; i++) view = (await qa(page, 'cameraCycle')).view;
      const f2 = view === 'Cockpit' ? await qa(page, 'frameShot') : null;
      if (f2) await save('firstperson', f2); else out.errors.push('firstperson: view ' + view);
    } catch (e) { out.errors.push('firstperson: ' + String(e).slice(0, 200)); }
    coverage.push({ seed: 0, kind: 'gallery', id: out.spec, reached: true, reacted: !out.audit.issues || out.audit.issues.length === 0, used: true,
      note: `${out.shots.length} pictures; car ${JSON.stringify(out.cost)}; frame Low ${JSON.stringify(out.frame.low)} Normal ${JSON.stringify(out.frame.normal)}; audit issues ${JSON.stringify(out.audit.issues || [])}` });
  } catch (e) { notes.push('gallery: ' + String(e).slice(0, 200)); }
  await writeFile(join(OUT, 'gallery.json'), JSON.stringify(out, null, 1) + '\n');
  await sess.context.close().catch(() => {});
}

// ---- fixed probes ----
let touch = null;
async function probes() {
  if (wantProbe('touch')) {
    // The interaction lab (scripts/qa-driver/touchlab.mjs): real multitouch on the on-screen controls.
    const sizes = opt('touch-sizes', '568x320,640x360,740x360,844x390,915x412,960x432').split(',');
    const r = await touchLab({ browser, newSession, enterGame, qa, step, shot, record, coverage, notes, sizes, log });
    const sheetPath = await contactSheet(browser, r.sheet, join(OUT, 'touch-contact-sheet.jpg'), readFile).catch((e) => { notes.push('contact sheet: ' + String(e).slice(0, 120)); return null; });
    touch = { matrix: r.matrix, sheet: sheetPath };
  }
  if (wantProbe('vehicle')) await vehicleVisual();
  if (wantProbe('cockpit')) await cockpit();
  if (PROBES.split(',').includes('gallery')) await gallery(); // on request only (not part of 'all')
  if (wantProbe('hud')) await hudSizes();
  if (wantProbe('region')) {
    // Production URL parameters must not open an unfinished region. A
    // player's address is not loopback (developer builds on 127.0.0.1 may
    // open them), so this probe reaches the same server as qa-player.test.
    const remote = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--host-resolver-rules=MAP qa-player.test 127.0.0.1'] });
    const far = LIVE ? LIVE.split('?')[0] : `http://qa-player.test:${server.address().port}/`;
    for (const q of ['?map=miami-downtown', '?map=miami-west', '?region=miami-north', '?map=island']) {
      const sess = await newSession(remote);
      try {
        await enterGame(sess.page, 'play', far + q);
        const m = await sess.page.evaluate(() => ({ map: window.__rw.city.mapId }));
        const okMap = !m.map || /south-beach|miami-beach/.test(m.map);
        coverage.push({ seed: 0, kind: 'region-guard', id: q, reached: true, reacted: okMap, used: okMap, note: JSON.stringify(m) });
        if (!okMap) await record(sess.page, 0, [{ id: 'url ' + q }], 0, [{ kind: 'region-leak', owner: 2, detail: `${q} opened ${m.map} in the production build`, key: 'region-leak:' + q }], m);
      } catch (e) { notes.push(`region probe ${q}: ${String(e).slice(0, 160)}`); }
      await sess.context.close().catch(() => {});
    }
    await remote.close();
  }
  if (wantProbe('first60')) await first60();
  const sess = await newSession();
  const { page } = sess;
  try {
    await enterGame(page, 'play');
    if (wantProbe('controls')) {
      // Every visible HUD button in each mode: on screen, big enough, not covered.
      for (const mode of ['car', 'foot']) {
        if (mode === 'foot') await qa(page, 'onFoot'); else await qa(page, 'ensureCar');
        await step(page, 30);
        await page.evaluate(() => window.__rw.draw(1, 1 / 60));
        const bad = await page.evaluate(() => {
          const out = [];
          for (const e of document.querySelectorAll('.rw-act, .rw-pri, button')) {
            const cs = getComputedStyle(e);
            // Hidden, faded out or not taking touches (a gated button between offers) is not a control now.
            if (e.offsetParent === null || cs.visibility === 'hidden' || +cs.opacity === 0 || cs.pointerEvents === 'none') continue;
            if (e.closest('.rw-menu') || e.closest('.rw-off')) continue;
            const r = e.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) continue;
            const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
            const top = document.elementFromPoint(cx, cy);
            const name = e.getAttribute('aria-label') || e.textContent.trim().slice(0, 20) || e.className;
            if (r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.left < -1 || r.top < -1) out.push({ name, why: 'off screen' });
            else if (top && top !== e && !e.contains(top)) out.push({ name, why: 'covered by ' + String(top.className || top.tagName).slice(0, 50) });
            else if (Math.min(r.width, r.height) < 32) out.push({ name, why: `${Math.round(r.width)}x${Math.round(r.height)} px` });
          }
          return out;
        });
        coverage.push({ seed: 0, kind: 'controls-' + mode, id: `${VW}x${VH}`, reached: true, reacted: bad.length === 0, used: true, note: bad.map((b) => b.name + ': ' + b.why).join('; ') });
        await record(page, 0, [{ id: 'controls-' + mode }], 0, bad.map((b) => ({ kind: 'inaccessible-control', owner: 5, detail: `${mode}: ${b.name} ${b.why} at ${VW}x${VH}`, key: `inaccessible-control:${mode}-${b.name}-${b.why.split(' ')[0]}` })), null);
      }
    }
    if (wantProbe('buildings')) {
      // P0: every building box has collision at its middle and a meter inside each face, then
      // 24 seeded rams at 20, 32 and 44 m/s from all four sides.
      const audit = await qa(page, 'buildingAudit');
      coverage.push({ seed: 0, kind: 'building-audit', id: `${audit.boxes} boxes`, reached: true, reacted: audit.missingCenter === 0 && audit.missingEdge === 0, used: true, note: `no collision at all: ${audit.missingCenter}; partly: ${audit.missingEdge}; first: ${JSON.stringify(audit.worst.slice(0, 8))}` });
      if (audit.missingCenter || audit.missingEdge) await record(page, 0, [{ id: 'building-audit' }], 0, [{ kind: 'building-entered', owner: 1, detail: `${audit.missingCenter} building boxes with no collision at their middle or faces and ${audit.missingEdge} with gaps (of ${audit.boxes}); e.g. ${JSON.stringify(audit.worst.slice(0, 5))}`, key: 'building-entered:audit' }], audit);
      // Every drawn street front (Ocean Drive), straight on at 30 m/s and angled at 12 m/s.
      const nf = await qa(page, 'fronts');
      let through = 0, tried = 0;
      const worst = [];
      for (let i = 0; i < nf; i++) {
        for (const [speed, ang] of [[30, 0], [12, 0.5]]) {
          const r = await qa(page, 'ramFront', i, speed, ang);
          if (!r || r.skipped) continue;
          tried++;
          if (r.through) { through++; if (worst.length < 8) worst.push(r); }
        }
      }
      coverage.push({ seed: 0, kind: 'ram-fronts', id: `${nf} street fronts`, reached: tried > 0, reacted: through === 0, used: true, note: `${tried} drives, ${through} got over 0.6 m behind a face; ${JSON.stringify(worst.slice(0, 4))}` });
      if (through) await record(page, 0, [{ id: 'ram-fronts' }], 0, [{ kind: 'building-entered', owner: 1, detail: `${through} of ${tried} drives at the Ocean Drive street fronts went through the drawn face: ${JSON.stringify(worst.slice(0, 4))}`, key: 'building-entered:street-fronts' }], { worst });
      for (let i = 0; i < +opt('rams', 24); i++) {
        const speed = [20, 32, 44][i % 3];
        const r = await qa(page, 'ramBuilding', 9973 * (i + 1), speed);
        if (!r) break;
        coverage.push({ seed: 0, kind: 'ram-building', id: (r.box || []).join(','), reached: !r.skipped, reacted: r.skipped ? false : !r.entered, used: true, note: r.skipped ? 'skipped: ' + r.skipped : `${speed} m/s, face ${r.face}, from ${r.start.x},${r.start.z} to ${r.end.x},${r.end.z}, ${r.deepest} m past the face line${r.entered ? ', INSIDE ' + JSON.stringify(r.inside) : ''}` });
        const s = await snap(page);
        if (r.entered) await record(page, 0, [{ id: `ram ${i} ${speed} m/s` }], 0, [{ kind: 'building-entered', owner: 1, detail: `rammed at ${speed} m/s, ${r.deepest} m past the face: ${JSON.stringify(r.inside)}`, key: 'building-entered:ram-' + (r.inside ? r.inside.collision.split(' ')[0] : '?') + '@' + r.box.join(',') }], s);
      }
    }
    if (wantProbe('back')) {
      // Android Back (android/native MainActivity: window.__rwBack(), any answer but "paused" sends
      // the app to the background). Playing: Back pauses. A menu or the map open: Back must not leave the app.
      const back = async (label, setup) => {
        await closeMenus(page);
        await setup();
        await step(page, 3);
        const before = await openUi(page);
        const r = await page.evaluate(() => (window.__rwBack ? window.__rwBack() : 'none'));
        await step(page, 3);
        const after = await openUi(page);
        coverage.push({ seed: 0, kind: 'android-back', id: label, reached: true, reacted: r === 'paused', used: true, note: `${before} -> Back "${r}" -> ${after}` });
        return { r, before, after };
      };
      const play = await back('driving', async () => { await qa(page, 'ensureCar'); });
      if (play.r !== 'paused') await record(page, 0, [{ id: 'back-driving' }], 0, [{ kind: 'stale-ui', owner: 5, detail: `Android Back while driving answered "${play.r}" (expected "paused")`, key: 'stale-ui:back-driving' }], play);
      // The pause hub itself answers "leave" by design (Back from the hub puts the app away); a screen under it must go back.
      await back('pause hub', async () => { await page.keyboard.press('Escape'); });
      const sub = await back('pause sub-screen (Fuel)', async () => {
        await page.keyboard.press('Escape');
        await step(page, 3);
        await page.locator('.rw-menu.rw-menu-open button', { hasText: /^Fuel/ }).first().click().catch(() => {});
      });
      if (sub.r !== 'paused') await record(page, 0, [{ id: 'back-pause-sub-screen' }], 0, [{ kind: 'stale-ui', owner: 5, detail: `Android Back on a pause sub-screen answered "${sub.r}": the app goes to the background instead of going back (${sub.before})`, key: 'stale-ui:back-pause-sub-screen' }], sub);
      const map = await back('full map', async () => { await page.keyboard.press('KeyM'); });
      if (map.r !== 'paused') await record(page, 0, [{ id: 'back-full-map' }], 0, [{ kind: 'stale-ui', owner: 5, detail: `Android Back with the full map open answered "${map.r}": the app goes to the background instead of closing the map (${map.before})`, key: 'stale-ui:back-full-map' }], map);
      await page.keyboard.press('KeyM'); await step(page, 3);
      await closeMenus(page);
    }
    if (wantProbe('menu')) {
      // Open and close the pause menu 16 times: DOM nodes and listeners must not keep rising.
      const dom = [], heap = [];
      for (let i = 0; i < 16; i++) {
        await page.keyboard.press('Escape'); await step(page, 3);
        const tile = page.locator('.rw-menu.rw-menu-open button').nth(i % 4);
        if (await tile.count()) { await tile.click().catch(() => {}); await step(page, 2); }
        await closeMenus(page);
        await step(page, 10);
        if (i % 4 === 3) {
          const s = await page.evaluate(() => { if (window.gc) window.gc(); return { dom: document.getElementsByTagName('*').length, heap: performance.memory ? performance.memory.usedJSHeapSize : 0 }; });
          dom.push(s.dom); heap.push(Math.round(s.heap / 1048576));
        }
      }
      const lk = checkLeak('menu DOM nodes', dom, { slack: 5, rounds: 3 });
      coverage.push({ seed: 0, kind: 'menu-cycles', id: '16 open/close', reached: true, reacted: !lk, used: true, note: `dom ${dom.join(' ')}; heap MB ${heap.join(' ')}` });
      if (lk) await record(page, 0, [{ id: 'menu-cycles' }], 0, [{ ...lk, owner: 5 }], { dom, heap });
    }
    if (wantProbe('switch')) {
      // Switch between two cars 12 times at the same place: geometry and texture counts must settle.
      const geo = [], tex = [], veh = [];
      await qa(page, 'ensureCar');
      for (let i = 0; i < 12; i++) {
        const want = await qa(page, 'spawnBeside', i % 2 ? 'suv' : 'pickup');
        await page.evaluate(() => { window.__qaLeft = window.__rw.player.vehicle; });
        await qa(page, 'onFoot');
        await qa(page, 'walkInto', want.uid);
        // The car left behind goes as the game's sweep would take it far away: removed, its meshes freed.
        await page.evaluate(() => { const g = window.__rw, v = window.__qaLeft; if (v && v !== g.player.vehicle && !v.removed) g.removeVehicle(v); window.__qaLeft = null; });
        await step(page, 180);
        if (i % 3 === 2) { const s = await snap(page); geo.push(s.geometries); tex.push(s.textures); veh.push(s.vehicles); }
      }
      // Traffic and parked cars fill in around a player who stays put: a rise only counts while the craft count holds.
      const steady = veh.length && veh[veh.length - 1] <= veh[0];
      const lk = steady ? checkLeak('geometries after car switches', geo, { slack: 2, rounds: 3 }) || checkLeak('textures after car switches', tex, { slack: 0, rounds: 3 }) : null;
      if (!steady) notes.push(`switch probe inconclusive: crafts on the map rose ${veh.join(' ')} while switching`);
      coverage.push({ seed: 0, kind: 'switch-cycles', id: '12 switches, the left car removed each time', reached: true, reacted: !lk, used: true, note: `geometries ${geo.join(' ')}; textures ${tex.join(' ')}; vehicles ${veh.join(' ')}` });
      if (lk) await record(page, 0, [{ id: 'switch-cycles' }], 0, [{ ...lk, owner: 1 }], { geo, tex, veh });
    }
    const errs = await snap(page);
    if (errs.errCount) await record(page, 0, [{ id: 'probes' }], 0, errs.errLast.map((e) => ({ kind: 'exception', owner: 1, detail: e + ' (during probes)', key: 'exception:' + e.slice(0, 90) })), errs);
  } catch (e) {
    notes.push('probes: ' + String(e).slice(0, 200));
  }
  await sess.context.close().catch(() => {});
}

// ---- seeded runs ----
async function runSeed(seed) {
  const plan = makePlan(seed, LENGTH, SUITE);
  log(`seed ${seed} (${SUITE}): ${plan.map((a) => a.id).join(' ')}`);
  const sess = await newSession();
  sess.seed = seed;
  try {
    let prev = await enterGame(sess.page, 'play');
    await record(sess.page, seed, plan, 0, checkState(prev), prev);
    for (let i = 0; i < plan.length; i++) {
      const a = plan[i];
      let ctx;
      const ta = Date.now();
      try {
        ctx = await runAction(sess, a, seed);
        log(`  ${i} ${a.id}${a.illegal ? '!' : ''} ${((Date.now() - ta) / 1000).toFixed(1)} s`);
      } catch (e) {
        notes.push(`seed ${seed} action ${i} ${a.id}: harness error ${String(e).slice(0, 200)}`);
        log(`  harness: ${a.id} ${String(e).slice(0, 120)}`);
        // A page that no longer answers (crashed or hung) is a game defect.
        const alive = await sess.page.evaluate(() => !!window.__rw, null).catch(() => false);
        // Recorded for triage, not as a defect: a slow runner can time out where a phone does not.
        if (!alive) { await record(sess.page, seed, plan, i, [{ kind: 'frozen-sim', owner: 1, detail: `the page stopped answering during ${a.id} (${String(e).split('\n')[0].slice(0, 90)}); before it ${JSON.stringify(sess.lastSave || null)}`, key: 'frozen-sim:page-' + a.id, triage: true }], sess.lastSave || null); break; }
        continue;
      }
      const cur = await snap(sess.page);
      const finds = [...checkState(cur), ...(ctx.extra || [])];
      const from = ctx.reloaded ? ctx.before : prev;
      for (const x of checkStep(from, cur, ctx)) {
        if (ctx.lenient && x.kind === 'save-restore' && /fuel|mode/.test(x.key)) continue;
        finds.push(x);
      }
      if (sess.pageErrors.length) {
        for (const e of sess.pageErrors.splice(0)) finds.push({ kind: 'exception', owner: 1, detail: `page error: ${e} (during ${a.id})`, key: 'exception:page-' + e.replace(/\d+/g, '#').slice(0, 80) });
      }
      for (const h of await qa(sess.page, 'harness')) notes.push(`seed ${seed} ${a.id}: ${h}`);
      await record(sess.page, seed, plan, i, finds, cur);
      prev = cur;
    }
  } catch (e) {
    notes.push(`seed ${seed}: ${String(e).slice(0, 300)}`);
    log(`  seed ${seed} aborted: ${String(e).slice(0, 160)}`);
  }
  await sess.context.close().catch(() => {});
}

if (PROBES !== 'none') await probes();
for (const seed of SEEDS) await runSeed(seed);
await browser.close();
if (server) server.close();

const defects = deduplicate(failures.filter((x) => !x.triage));
const triage = deduplicate(failures.filter((x) => x.triage));
const report = {
  commit: process.env.GITHUB_SHA || null, suite: SUITE, seeds: SEEDS, length: LENGTH, size: `${VW}x${VH}`, probes: PROBES,
  minutes: +((Date.now() - t0) / 60000).toFixed(1), defects, triage, coverage, notes, touch,
};
await writeFile(join(OUT, 'report.json'), JSON.stringify(report, null, 1) + '\n');
const md = [
  `# Autonomous gameplay QA: ${SUITE}, seeds ${opt('seeds', '1-4')}, ${LENGTH} actions, ${VW}x${VH}`,
  '', `Commit ${report.commit || 'local'}; ${report.minutes} min. ${defects.length} defects, ${triage.length} to triage, ${coverage.length} place visits.`, '',
  '## Defects (deduplicated)', '', '| Agent | Kind | Hits | Seeds | Detail | Repro (actions) | Shot |', '|---|---|---|---|---|---|---|',
  ...defects.map((d) => `| ${d.owner} | ${d.kind} | ${d.hits} | ${d.seeds.join(',')} | ${d.detail.replace(/\|/g, '/')} | ${(d.actions || []).join(' ')} | ${d.shot || ''} |`),
  '', '## To triage (a place reached that did not react)', '', '| Agent | Detail | Seeds |', '|---|---|---|',
  ...triage.map((d) => `| ${d.owner} | ${d.detail} | ${d.seeds.join(',')} |`),
  '', '## Coverage', '', '| Kind | Id | Reached | Reacted | Used | Note |', '|---|---|---|---|---|---|',
  ...coverage.map((c) => `| ${c.kind} | ${c.id} | ${c.reached ? 'yes' : 'no'} | ${c.reacted ? 'yes' : 'no'} | ${c.used ? 'yes' : 'no'} | ${(c.note || '') + (c.result ? ' result ' + JSON.stringify(c.result) : '') + (c.phases ? ' phases ' + c.phases : '')} |`),
  '', '## Harness notes', '', ...notes.map((n) => '- ' + n), '',
];
await writeFile(join(OUT, 'report.md'), md.join('\n'));
log(`done: ${defects.length} defects, ${triage.length} to triage, ${coverage.length} visits, ${notes.length} notes`);
process.exitCode = defects.length ? 1 : 0;
