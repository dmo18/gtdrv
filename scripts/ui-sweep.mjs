// Every menu and gameplay screen of the built game at the four phone sizes
// (v0.58 Agent 5). Per view: a screenshot and the same layout checks:
//  - inaccessible: a control that cannot be brought on screen (scrolled into
//    view, it still lies outside the viewport) or whose center is covered by
//    another element (a tap there would not reach it);
//  - small: a touch target under MIN_TARGET px on a side;
//  - overlap: two controls whose boxes intersect;
//  - clipped: text cut by its own box (overflow hidden) or off the screen;
//  - page scroll: the document itself wider or taller than the screen.
// Plus stale-UI checks (the menu's points and the Fuel tile follow the
// economy, a refill updates the screen), the report ZIP (saved, opened,
// its files listed), the testing profile's About (isolated save keys), and a
// leak check: the menu opened, walked through every screen and closed 40
// times; DOM nodes, three.js geometries and textures and the JS heap after
// GC must come back to their warm level.
// Coral Motors keeps its own full sweep (scripts/showroom-shots.mjs, 104
// views); here only its grid is audited with the rest.
// Writes build/ui-sweep/<w>x<h>-<view>.jpg and build/ui-sweep/report.json
// (scripts/ui-sweep-sheet.py makes the contact sheets). Exits non-zero on a
// failed check. Usage: node scripts/ui-sweep.mjs [--sizes 844x390] [--no-leak]
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { buildGame, serve } from './build.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const ai = process.argv.indexOf('--sizes');
const sizes = (ai > 0 ? process.argv[ai + 1] : '568x320,640x360,844x390,915x412').split(',').map((s) => s.split('x').map(Number));
const leakOn = !process.argv.includes('--no-leak');
const out = 'build/ui-sweep';
const MIN_TARGET = 40; // px, CSS: the smallest side of a touch target (48 dp is the Android guide; 40 is the floor here)
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
await buildGame();
const server = await serve(0);
const port = server.address().port;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--js-flags=--expose-gc'] });
const report = { minTarget: MIN_TARGET, sizes: [], views: [], checks: [], leaks: [], fails: [] };
const check = (ok, label, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail && !ok ? ': ' + detail : ''}`);
  report.checks.push({ ok: !!ok, label, detail: ok ? '' : detail });
  if (!ok) report.fails.push(label + (detail ? ': ' + detail : ''));
};

// The layout audit, run in the page on one root element.
function audit({ sel, min }) {
  const root = document.querySelector(sel);
  if (!root) return { missing: true };
  { const r = root.getBoundingClientRect(); const cs = getComputedStyle(root); if (cs.display === 'none' || cs.visibility === 'hidden' || r.width < 1 || r.height < 1) return { missing: true }; }
  const W = innerWidth, H = innerHeight;
  const shown = (e) => {
    for (let p = e; p && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
    }
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const name = (e) => (e.dataset.role || e.getAttribute('aria-label') || e.textContent || e.id || e.className || e.tagName).replace(/\s+/g, ' ').trim().slice(0, 48);
  const scrollers = [];
  for (let p = root; p; p = p.parentElement) scrollers.push(p);
  root.querySelectorAll('*').forEach((e) => { const cs = getComputedStyle(e); if (/(auto|scroll)/.test(cs.overflowY + cs.overflowX)) scrollers.push(e); });
  const saved = scrollers.map((e) => [e, e.scrollTop, e.scrollLeft]);
  const ctrls = [...root.querySelectorAll('button, [role=button], [role=tab], [role=radio], [role=switch], [role=slider], input, select, textarea, a[href]')].filter(shown);
  const res = { controls: ctrls.length, minSide: Infinity, small: [], inaccessible: [], overlap: [], clipped: [], pageScroll: false };
  // Overlap at the current scroll, among controls on screen.
  const rects = ctrls.map((e) => e.getBoundingClientRect());
  for (let i = 0; i < ctrls.length; i++) {
    for (let j = i + 1; j < ctrls.length; j++) {
      if (ctrls[i].contains(ctrls[j]) || ctrls[j].contains(ctrls[i])) continue;
      const a = rects[i], b = rects[j];
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w > 2 && h > 2 && a.bottom > 0 && a.top < H && b.bottom > 0 && b.top < H) res.overlap.push(name(ctrls[i]) + ' / ' + name(ctrls[j]) + ` (${Math.round(w)}x${Math.round(h)})`);
    }
  }
  for (const e of ctrls) {
    if (e.type === 'range' || e.getAttribute('role') === 'slider' || e.tagName === 'TEXTAREA') continue; // a track or a text box: its box is not its target
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r = e.getBoundingClientRect();
    const side = Math.min(r.width, r.height);
    if (side < res.minSide) res.minSide = Math.round(side);
    if (side < min) res.small.push(name(e) + ` (${Math.round(r.width)}x${Math.round(r.height)})`);
    const cx = Math.min(Math.max(r.left + r.width / 2, r.left + 1), r.right - 1), cy = r.top + r.height / 2;
    if (r.right < 1 || r.left > W - 1 || r.bottom < 1 || r.top > H - 1 || cx < 0 || cx > W || cy < 0 || cy > H) { res.inaccessible.push(name(e) + ' (off screen)'); continue; }
    const hit = document.elementFromPoint(cx, cy);
    if (hit && hit !== e && !e.contains(hit) && !(hit.contains(e) && getComputedStyle(hit).pointerEvents === 'none')) res.inaccessible.push(name(e) + ' (covered by ' + name(hit) + ')');
  }
  // Text cut by its own box, or off the screen with nothing to scroll it in.
  for (const e of root.querySelectorAll('*')) {
    if (!shown(e) || e.tagName === 'svg' || e.closest('svg') || e.tagName === 'CANVAS' || e.tagName === 'TEXTAREA') continue;
    const hasText = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!hasText) continue;
    const cs = getComputedStyle(e);
    const cut = (e.scrollWidth > e.clientWidth + 1 && cs.overflowX !== 'visible' && !/(auto|scroll)/.test(cs.overflowX))
      || (e.scrollHeight > e.clientHeight + 2 && cs.overflowY === 'hidden');
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r = e.getBoundingClientRect();
    const off = r.right > W + 1 || r.left < -1;
    if (cut || off) res.clipped.push(name(e) + (cut ? ' (cut' + (cs.textOverflow === 'ellipsis' ? ', ellipsis' : '') + ')' : ' (off screen)'));
  }
  for (const [e, t, l] of saved) { e.scrollTop = t; e.scrollLeft = l; }
  const de = document.documentElement;
  res.pageScroll = de.scrollWidth > W + 1 || de.scrollHeight > H + 1;
  if (res.minSide === Infinity) res.minSide = 0;
  return res;
}

async function view(page, w, h, id, sel, setup, opts = {}) {
  if (setup) {
    const r = await page.evaluate(setup.fn, setup.arg);
    if (r === false) { check(false, `${w}x${h} ${id}: opens`); return null; }
  }
  await page.waitForTimeout(opts.wait ?? 350);
  const file = `${w}x${h}-${String(report.views.length % 1000).padStart(3, '0')}-${id}.jpg`;
  // Open animations jump to their end: a slow runner otherwise shoots a panel still at opacity 0 (CI 568x320, Weapons and Tuning).
  await page.screenshot({ path: `${out}/${file}`, type: 'jpeg', quality: 78, animations: 'disabled' });
  const a = await page.evaluate(audit, { sel, min: MIN_TARGET });
  const v = { size: `${w}x${h}`, id, file, ...a };
  report.views.push(v);
  if (a.missing) { check(false, `${w}x${h} ${id}: ${sel} shown (present and visible)`); return v; }
  const allow = opts.allowClipped || [];
  const clipped = a.clipped.filter((c) => !allow.some((p) => c.startsWith(p)));
  const small = a.small.filter((c) => !(opts.allowSmall || []).some((p) => c.startsWith(p)));
  check(a.inaccessible.length === 0, `${w}x${h} ${id}: every control reachable`, a.inaccessible.join('; '));
  check(small.length === 0, `${w}x${h} ${id}: touch targets at least ${MIN_TARGET} px`, small.join('; '));
  check(a.overlap.length === 0, `${w}x${h} ${id}: no overlapping controls`, a.overlap.join('; '));
  check(clipped.length === 0, `${w}x${h} ${id}: no clipped text`, clipped.join('; '));
  check(!a.pageScroll, `${w}x${h} ${id}: page does not scroll`);
  return v;
}

const menuTo = (id) => ({ fn: (s) => { const g = window.__rw; if (!g.menu.isOpen()) g.menu.open(s); else g.menu.open(s); return g.menu.screen() === s; }, arg: id });
const group = (gid) => ({ fn: (gn) => { const b = [...document.querySelectorAll('.rw-menu-groups [role=tab]')].find((e) => e.textContent.trim() === gn); if (!b) return false; b.click(); return true; }, arg: gid });
const SCREENS = ['stats', 'help', 'about', 'records', 'daily', 'fuel', 'ammo', 'bonus', 'garages', 'adventures', 'garage', 'stores', 'feedback', 'lastresult', 'newgame', 'mapchoice', 'access', 'soundtest'];

try {
  for (const [w, h] of sizes) {
    report.sizes.push(`${w}x${h}`);
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1, acceptDownloads: true });
    const page = await ctx.newPage();
    page.setDefaultTimeout(120000); // screenshots wait for a drawn frame: seconds apart on a CI runner's software GL
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));

    // ---- The opening screen and its About (no autostart). ----
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.waitForFunction(() => { const p = document.getElementById('play'); return p && !p.disabled; }, null, { timeout: 120000 });
    await view(page, w, h, 'title', '#boot', null, { wait: 800 });
    await view(page, w, h, 'title-about', '.rw-aboutwrap', { fn: () => { document.getElementById('aboutbtn').click(); return !!document.querySelector('.rw-aboutwrap'); } });
    // Play: driving within the opening (the clock from the tap to a moving car is the Play Lab's; here: the HUD comes up).
    await page.evaluate(() => { const c = document.querySelector('.rw-aboutclose'); if (c) c.click(); });
    const t0 = Date.now();
    await page.click('#play');
    const up = await page.waitForFunction(() => window.__rw && window.__rw.loop.running && window.__rw.player && window.__rw.player.vehicle && document.getElementById('ui').style.visibility !== 'hidden', null, { timeout: 60000 }).then(() => true, () => false);
    check(up, `${w}x${h}: Play puts the player in a car with the HUD up`, `after ${Date.now() - t0} ms`);

    // ---- In the game (autostart: no cold open), a player part way in. ----
    // Play above began the opening in its loaned car, and a reload now continues in that car
    // (0.58.118; scripts/continue-check.mjs checks it in the smoke test). The views below are a
    // player's with their own car (a loaned one cannot be tuned), so this one reload starts at
    // the start place, as it did before Continue covered a loaned car.
    await page.addInitScript(() => {
      try {
        if (sessionStorage.getItem('rw-sweep-own')) return;
        sessionStorage.setItem('rw-sweep-own', '1');
        const k = 'rustwater.save.v1', raw = localStorage.getItem(k), p = raw && JSON.parse(raw);
        if (p && p.session && p.session.loan) { p.session = null; localStorage.setItem(k, JSON.stringify(p)); }
      } catch { /* no save yet */ }
    });
    await page.goto(`http://127.0.0.1:${port}/?autostart`);
    await page.waitForFunction(() => window.__rw && window.__rw.loop.running && window.__rw.player.vehicle, null, { timeout: 120000 });
    await page.waitForTimeout(1500);
    await page.evaluate(() => {
      const g = window.__rw;
      const wl = g.progress.wallet;
      wl.grant = 20000; wl.spent = 0;
      if (!wl.owned.includes('weapon-pistol')) wl.owned.push('weapon-pistol');
      if (!wl.owned.includes('weapon-smg')) wl.owned.push('weapon-smg');
      if (g.progress.ammo) { g.progress.ammo.pistol = 30; g.progress.ammo.smg = 0; }
      // A scripted rewarded-video provider (as the Play Lab's fake): no network, always completes.
      g.ads = { available: () => true, show: () => Promise.resolve('rewarded') };
      g.adDay = () => '2026-12-16';
      g.events.emit('jobDone', 'valet', { name: 'Valet Rush', paid: 450 });
      g.events.emit('progress');
    });
    await view(page, w, h, 'hud-drive', '#ui', null, { wait: 600 });
    // One real tap on PAUSE shows the pause menu's first screen. PAUSE acts on finger down, and the
    // lift's click must not press what the menu puts under the finger (Help sits there; 0.58.118).
    {
      const pb = await page.evaluate(() => { const b = document.querySelector('.rw-pause'); const r = b && b.getBoundingClientRect(); return r && r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; });
      if (pb) {
        // Nothing may lie over PAUSE when the finger lands, and the menu is waited for, not timed:
        // a runner on software GL draws a picture every few seconds and the pause is taken up on a step.
        const top = await page.waitForFunction(([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && !!e.closest('.rw-pause'); }, [pb.x, pb.y], { timeout: 20000, polling: 200 }).then(() => 'pause', () => page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? String(e.className || e.tagName).slice(0, 60) : 'nothing'; }, [pb.x, pb.y]));
        await page.touchscreen.tap(pb.x, pb.y);
        await page.waitForFunction(() => window.__rw.menu.isOpen(), null, { timeout: 30000, polling: 200 }).catch(() => {});
        await page.waitForTimeout(700);
        const shown = await page.evaluate(() => { const g = window.__rw, hub = document.querySelector('.rw-hub2'); return { open: g.menu.isOpen(), hub: !!hub && hub.getClientRects().length > 0, title: (document.querySelector('.rw-menu-title, .rw-menu h2') || {}).textContent || '' }; });
        check(shown.open && shown.hub, `${w}x${h}: one tap on PAUSE shows the pause menu, not a screen under the finger`, JSON.stringify(shown) + ' under the finger before the tap: ' + top);
        // And a real tap on a button of the open menu still presses it.
        const hb = await page.$('.rw-menu-headbtn');
        if (hb) {
          await hb.tap();
          const gone = await page.waitForFunction(() => { const hub = document.querySelector('.rw-hub2'); return window.__rw.menu.isOpen() && !(hub && hub.getClientRects().length > 0); }, null, { timeout: 20000, polling: 200 }).then(() => true, () => false);
          check(gone, `${w}x${h}: a real tap on the open menu's Help button opens Help`);
        }
        await page.evaluate(() => window.__rw.menu.close());
        await page.waitForTimeout(500);
      } else check(false, `${w}x${h}: PAUSE button on screen for the tap check`);
    }
    // Fuel gauge low: the gauge must show the reserve's percent.
    await page.evaluate(() => { const g = window.__rw; if (g.progress.fuel) g.progress.fuel.level = g.progress.fuel.level * 0.08; });
    // The gauge reads the reserve each drawn frame: wait for frames, not a fixed time (a CI runner on software GL draws one every few seconds).
    await page.waitForFunction(() => { const e = document.querySelector('[data-role="fuel-gauge"] span'); return !!e && e.textContent === window.__rw.fuel.percent + '%'; }, null, { timeout: 20000 }).catch(() => {});
    const gauge = await page.evaluate(() => {
      const g = window.__rw;
      const e = [...document.querySelectorAll('#ui [class*="fuel"]')].find((x) => x.offsetParent && /\d/.test(x.textContent));
      return { pct: g.fuel ? g.fuel.percent : -1, text: e ? e.textContent : '', aria: e ? e.getAttribute('aria-label') || '' : '' };
    });
    check(gauge.pct >= 0 && (gauge.text + ' ' + gauge.aria).includes(String(gauge.pct)), `${w}x${h}: fuel gauge shows the reserve (${gauge.pct} percent)`, JSON.stringify(gauge));
    await view(page, w, h, 'hud-fuel-low', '#ui', null, { wait: 200 });

    // ---- The pause menu: the hub, the tabs, every screen. ----
    await view(page, w, h, 'menu-resume', '.rw-menu', menuTo('resume'));
    const stale = await page.evaluate(() => {
      const g = window.__rw;
      const pts = document.querySelector('.rw-menu-points, .rw-menu [class*="points"]');
      const fuelTile = document.querySelector('.rw-menu [data-role="fuel"] span');
      return { pts: pts ? pts.textContent.replace(/\D/g, '') : '', bal: String(Math.round(g.wallet.balance)), fuel: fuelTile ? fuelTile.textContent : '', pct: g.fuel.percent, bonus: !!document.querySelector('.rw-menu [data-role="bonus"]'), ammo: !!document.querySelector('.rw-menu [data-role="ammo"]') };
    });
    check(stale.pts === stale.bal, `${w}x${h}: menu points match the wallet`, JSON.stringify(stale));
    check(stale.fuel.includes(String(stale.pct)), `${w}x${h}: Fuel tile matches the reserve`, JSON.stringify(stale));
    check(stale.ammo && stale.bonus, `${w}x${h}: Ammo and Bonus tiles shown with a gun owned and a paid job`, JSON.stringify(stale));
    await view(page, w, h, 'menu-settings-controls', '.rw-menu', menuTo('settings'));
    for (const g of ['Sound', 'Game', 'Display']) await view(page, w, h, 'menu-settings-' + g.toLowerCase(), '.rw-menu', group(g));
    for (const s of SCREENS) {
      const ok = await page.evaluate((id) => { const g = window.__rw; g.menu.open(id); return g.menu.screen() === id; }, s);
      if (!ok) { report.views.push({ size: `${w}x${h}`, id: 'menu-' + s, skipped: 'screen not available here' }); continue; }
      await view(page, w, h, 'menu-' + s, '.rw-menu', null);
    }
    await view(page, w, h, 'menu-customize', '.rw-menu', menuTo('customize'));
    // The reworked menu (settings.newMenu, the default since 2026-12-18): no rail, three columns, Back in the head.
    await page.evaluate(() => { const g = window.__rw; delete g.progress.settings.newMenu; g.menu.close(); }); // stays on the default (reworked) menu
    await view(page, w, h, 'menu2-hub', '.rw-menu', menuTo('resume'));
    const hub2 = await page.evaluate(() => ({
      rail: !!document.querySelector('.rw-menu-side')?.offsetParent,
      cols: [...document.querySelectorAll('.rw-hub2-col')].map((c) => c.dataset.col + ':' + c.querySelectorAll('.rw-menu-tile').length),
      head: [...document.querySelectorAll('.rw-menu-hubhead button')].filter((b) => b.offsetParent).map((b) => b.dataset.role),
      intro: !!document.querySelector('.rw-hub2 [data-role="intro"]'),
    }));
    check(!hub2.rail && hub2.cols.length === 3 && hub2.head.includes('head-settings') && !hub2.intro, `${w}x${h}: reworked hub has three columns, Settings in its head, no rail`, JSON.stringify(hub2));
    await view(page, w, h, 'menu2-settings-game', '.rw-menu', { fn: () => { document.querySelector('[data-role="head-settings"]').click(); const b = [...document.querySelectorAll('.rw-menu-groups [role=tab]')].find((e) => e.textContent.trim() === 'Game'); b.click(); return !!document.querySelector('[data-role="head-back"]').offsetParent; } });
    const back2 = await page.evaluate(() => { document.querySelector('[data-role="head-back"]').click(); return window.__rw.menu.screen(); });
    check(back2 === 'resume', `${w}x${h}: reworked menu Back returns from Settings to the hub`, back2);
    await page.evaluate(() => { const g = window.__rw; delete g.progress.settings.newMenu; g.menu.close(); }); // stays on the default (reworked) menu
    // Refill screens do what they say and the screen follows (no stale levels).
    const fuelFill = await page.evaluate(async () => {
      const g = window.__rw; g.menu.open('fuel');
      const b = document.querySelector('[data-role="fuel-points"]'); if (!b) return 'no button';
      b.click(); await new Promise((r) => setTimeout(r, 50));
      const head = document.querySelector('[data-role="fuel-level"]');
      return g.fuel.percent === 100 && head && head.textContent.includes('100') ? 'ok' : head ? head.textContent : 'no level';
    });
    check(fuelFill === 'ok', `${w}x${h}: Fuel refill with points fills and the screen shows it`, fuelFill);
    const ammoFill = await page.evaluate(async () => {
      const g = window.__rw; g.menu.open('ammo');
      const v = document.querySelector('[data-role="ammo-video"]'); if (!v) return 'no video button';
      v.click(); await new Promise((r) => setTimeout(r, 80));
      const rows = [...document.querySelectorAll('.rw-menu [data-gun]')].map((r) => r.textContent);
      return rows.length && rows.every((t) => /(\d+) \/ \1/.test(t)) ? 'ok' : rows.join(' | ');
    });
    check(ammoFill === 'ok', `${w}x${h}: Ammo video refill fills every gun and the rows show it`, ammoFill);
    await view(page, w, h, 'menu-ammo-after', '.rw-menu', null);
    const bonus = await page.evaluate(async () => {
      const g = window.__rw; const before = g.wallet.balance; g.menu.open('bonus');
      const v = document.querySelector('[data-role="bonus-video"]'); if (!v) return 'no video button';
      v.click(); await new Promise((r) => setTimeout(r, 80));
      const gained = g.wallet.balance - before;
      g.menu.open('resume');
      const tile = !!document.querySelector('.rw-menu [data-role="bonus"]');
      return gained === 450 && !tile ? 'ok' : `gained ${gained}, tile ${tile}`;
    });
    check(bonus === 'ok', `${w}x${h}: Bonus doubles the last job once and the tile goes`, bonus);
    await view(page, w, h, 'menu-bonus-after', '.rw-menu', menuTo('bonus'));
    // The report and its ZIP: saved through a real download, opened, its files listed.
    await page.evaluate(() => window.__rw.menu.open('feedback'));
    const dl = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click('[data-role="feedback-save"]')]).then(([d]) => d, () => null);
    if (dl) {
      const zp = `${out}/${w}x${h}-report.zip`;
      await dl.saveAs(zp);
      let list = '';
      try { list = execFileSync('python3', ['-c', 'import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print("\\n".join(z.namelist()))', zp]).toString(); } catch (e) { list = 'BAD ' + e.message; }
      const names = list.trim().split('\n');
      check(!list.startsWith('BAD') && names.some((n) => /\.txt$/.test(n)), `${w}x${h}: report ZIP saves and opens (${names.length} files)`, list.slice(0, 200));
      report.zip = report.zip || {};
      report.zip[`${w}x${h}`] = names;
    } else check(false, `${w}x${h}: report ZIP download starts`);
    await page.evaluate(() => window.__rw.menu.close());

    // ---- Overlays over play: Coral Motors grid, Weapons, Tuning, a reward card. ----
    await view(page, w, h, 'weapons-shop', '.rw-shop', { fn: () => window.__rw.wallet.openShop() !== false });
    await page.evaluate(() => { window.__rw.wallet.closeShop(); window.__rw.menu.close(); });
    check(await page.evaluate(() => !document.querySelector('.rw-shop') || getComputedStyle(document.querySelector('.rw-shop')).display === 'none'), `${w}x${h}: Weapons closes`);
    await view(page, w, h, 'tuning', '.rw-tune', { fn: () => { const t = window.__rw.tuning; if (!t || !t.open) return false; t.open('menu'); return true; } });
    await page.evaluate(() => { const t = window.__rw.tuning; if (t && t.close) t.close(); window.__rw.menu.close(); });
    await view(page, w, h, 'reward-card', '.rw-story-result', { fn: () => {
      const g = window.__rw; const v = g.player.vehicle; if (v) { v.speed = v.vx = v.vz = 0; }
      return !!g.story && g.story.showCard({ title: 'Sunchaser earned', medal: 'gold', lines: ['Pastel Trail: all three marks found', 'Sunchaser waits at Coral Motors', '+1,500 pts'] });
    } }, { wait: 700 });
    await view(page, w, h, 'coral-motors', '.rw-store.rw-store-open', { fn: () => {
      const g = window.__rw; const v = g.player.vehicle; if (v) { v.speed = v.vx = v.vz = 0; g.exitVehicle(); }
      if (!g.interiors || !g.interiors.enter('showroom')) return false; g.interiors.openPanel(); return true;
    } }, { wait: 2500 });
    await page.evaluate(() => { const g = window.__rw; if (g.interiors) { g.interiors.closePanel(); if (g.interiors.leave) g.interiors.leave(); } });

    // ---- Leaks: the menu opened, every screen, closed; 20 times. ----
    if (leakOn) {
      const cdp = await ctx.newCDPSession(page);
      const sample = async () => {
        await cdp.send('HeapProfiler.collectGarbage');
        await cdp.send('HeapProfiler.collectGarbage');
        return page.evaluate(() => { const m = window.__rw.renderer.info.memory; return { nodes: document.getElementsByTagName('*').length, geo: m.geometries, tex: m.textures, heap: performance.memory ? performance.memory.usedJSHeapSize : 0 }; });
      };
      const cycle = (n) => page.evaluate(async ({ n, list }) => {
        const g = window.__rw;
        for (let i = 0; i < n; i++) {
          g.menu.open('resume');
          for (const s of list) g.menu.open(s);
          g.menu.open('settings');
          for (const b of document.querySelectorAll('.rw-menu-groups [role=tab]')) b.click();
          g.menu.close();
          g.paused = true; // close() resumes the game: hold it again at once, or people and cars recycle between samples (busier streets, 0.58.117) and their meshes count as the menu's
          await new Promise((r) => setTimeout(r, 30));
        }
        await new Promise((r) => setTimeout(r, 400)); // the close fade
      }, { n, list: SCREENS.concat(['customize']) });
      await page.evaluate(() => { const g = window.__rw; g.paused = true; }); // the world holds still: only the menu changes the counts
      await cycle(3);
      const a = await sample();
      await cycle(20);
      const b = await sample();
      await cycle(20);
      const c = await sample();
      await page.evaluate(() => { window.__rw.paused = false; });
      const heapGrow = c.heap - a.heap;
      report.leaks.push({ size: `${w}x${h}`, warm: a, after20: b, after40: c });
      check(c.nodes <= a.nodes + 5, `${w}x${h}: menu cycles leave no DOM nodes (${a.nodes} -> ${b.nodes} -> ${c.nodes})`);
      // A leak grows with every cycle: the last 20 must add none, and the first 20 at most one lazily made object of each kind.
      check(c.geo <= b.geo && c.tex <= b.tex && b.geo <= a.geo + 1 && b.tex <= a.tex + 1, `${w}x${h}: menu cycles leave no geometries or textures (${a.geo}/${a.tex} -> ${b.geo}/${b.tex} -> ${c.geo}/${c.tex})`);
      check(heapGrow < 1.5e6, `${w}x${h}: 40 menu cycles keep the heap after GC (${(heapGrow / 1e6).toFixed(2)} MB growth, under 1.5)`);
    }
    // ---- Android Back and Escape: what is on top closes first (QA driver PR 138). ----
    const backs = await page.evaluate(async () => {
      const g = window.__rw, r = [];
      const tick = () => new Promise((res) => setTimeout(res, 250));
      g.menu.close(); g.paused = false; await tick();
      r.push(['play', window.__rwBack(), g.menu.isOpen()]);
      g.menu.open('settings'); g.menu.open('access');
      r.push(['access', window.__rwBack(), g.menu.screen()]);
      r.push(['settings', window.__rwBack(), g.menu.screen()]);
      r.push(['hub', window.__rwBack(), g.menu.screen()]);
      g.menu.close(); await tick();
      // The map key is read on the next fixed step: poll for it (steps are seconds apart on a CI runner's software GL).
      const until = async (f) => { for (let t = 0; t < 80 && !f(); t++) await tick(); return f(); };
      g.input.press('map'); g.input.release('map');
      const opened = await until(() => g.map.fullMap.isOpen());
      r.push(['map', opened ? window.__rwBack() : 'not opened', g.map.fullMap.isOpen()]);
      g.input.press('map'); g.input.release('map');
      await until(() => g.map.fullMap.isOpen());
      return { r, opened };
    });
    const want = [['play', 'paused', true], ['access', 'paused', 'settings'], ['settings', 'paused', 'resume'], ['hub', 'leave', 'resume'], ['map', 'paused', false]];
    check(JSON.stringify(backs.r) === JSON.stringify(want), `${w}x${h}: Back closes the map and sub-screens first and leaves only from the pause hub`, JSON.stringify(backs.r));
    if (backs.opened) {
      await page.keyboard.press('Escape');
      // The key is read on the next fixed step: wait for steps, not a fixed time (seconds apart on a CI runner's software GL).
      const shut = await page.waitForFunction(() => !window.__rw.map.fullMap.isOpen(), null, { timeout: 20000 }).then(() => true, () => false);
      check(shut, `${w}x${h}: Escape closes the full map`);
    } else check(false, `${w}x${h}: the map key opens the full map`);
    await page.evaluate(() => { const g = window.__rw; if (g.map.fullMap.isOpen()) g.map.fullMap.close(); g.menu.close(); });
    check(errors.length === 0, `${w}x${h}: no page errors`, errors.slice(0, 3).join(' | '));
    await ctx.close();

    // ---- The testing profile: About says so, and the normal save keys stay untouched. ----
    const tctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
    const tp = await tctx.newPage();
    tp.setDefaultTimeout(120000);
    await tp.addInitScript(() => { if (!sessionStorage.getItem('rw-sweep')) { sessionStorage.setItem('rw-sweep', '1'); localStorage.setItem('rustwater.marker', 'normal'); localStorage.setItem('rustwater.devTools', '1'); localStorage.setItem('rustwater.testProfile', '1'); } });
    await tp.goto(`http://127.0.0.1:${port}/?autostart`);
    await tp.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 120000 });
    await tp.waitForTimeout(800);
    await view(tp, w, h, 'menu-about-testing', '.rw-menu', menuTo('about'));
    const iso = await tp.evaluate(() => {
      const t = document.querySelector('[data-role="about-test-toggle"]');
      const keys = Object.keys(localStorage);
      // rustwater.sbDefault: the one-time South Beach map migration flag (core/save.js SB_FLAG) on the shared map choice, written on any first start; no progress.
      return { test: !!window.__rw.testMode, toggle: t ? t.textContent : '', marker: localStorage.getItem('rustwater.marker'), plainSaves: keys.filter((k) => k.startsWith('rustwater.') && !k.startsWith('rustwater.test:') && !['rustwater.marker', 'rustwater.devTools', 'rustwater.testProfile', 'rustwater.sbDefault'].includes(k)) };
    });
    check(iso.test && /normal save/i.test(iso.toggle), `${w}x${h}: About in the testing profile offers the way back`, JSON.stringify(iso));
    check(iso.marker === 'normal' && iso.plainSaves.length === 0, `${w}x${h}: testing profile writes only its own keys`, JSON.stringify(iso.plainSaves));
    await tctx.close();
  }
} finally {
  await browser.close();
  server.close();
}
report.summary = { views: report.views.filter((v) => !v.skipped).length, skipped: report.views.filter((v) => v.skipped).map((v) => v.size + ' ' + v.id), checks: report.checks.length, failed: report.fails.length };
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 1));
console.log(`${report.summary.views} views, ${report.summary.checks} checks, ${report.summary.failed} failed`);
process.exit(report.fails.length ? 1 : 0);
